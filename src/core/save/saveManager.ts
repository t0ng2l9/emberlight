import type { GameConfig } from '../config/loadConfig';
import {
  CURRENT_SAVE_VERSION,
  LEGACY_V1_KEY,
  PROFILE_BACKUP_KEY,
  PROFILE_INCOMPATIBLE_KEY,
  PROFILE_KEY,
} from '../constants';
import type { ProfileV2 } from '../types';
import { unwrapEnvelope, wrapEnvelope } from './checksum';
import { createDefaultProfile } from './defaults';
import { migrateV1ToV2, migrateV2ToV3 } from './migrations';
import { sanitizeProfile } from './sanitize';
import { profileV2Schema } from './saveSchema';
import type { StorageAdapter } from './storage';

export class SaveManager {
  private readonly storage: StorageAdapter;
  private readonly config: GameConfig;
  private readonly now: () => number;

  constructor(storage: StorageAdapter, config: GameConfig, now: () => number) {
    this.storage = storage;
    this.config = config;
    this.now = now;
  }

  private tryParseProfile(
    raw: string | null,
  ): { status: 'ok'; profile: ProfileV2 } | { status: 'incompatible' } | { status: 'invalid' } {
    if (raw === null) return { status: 'invalid' };
    const unwrapped = unwrapEnvelope(raw);
    if (!unwrapped.ok) return { status: 'invalid' };

    const data = unwrapped.data as { version?: unknown };
    if (
      typeof data === 'object' &&
      data !== null &&
      typeof data.version === 'number' &&
      data.version > CURRENT_SAVE_VERSION
    ) {
      return { status: 'incompatible' };
    }

    const parsed = profileV2Schema.safeParse(unwrapped.data);
    if (!parsed.success) {
      return { status: 'invalid' };
    }

    const rawObj = parsed.data as unknown as Record<string, unknown>;
    const migrated =
      rawObj.version === 2
        ? migrateV2ToV3(rawObj, this.config, this.now())
        : (rawObj as unknown as ProfileV2);

    return {
      status: 'ok',
      profile: sanitizeProfile(migrated, this.config, this.now()),
    };
  }

  load(): { data: ProfileV2; recovered: 'none' | 'backup' | 'default' } {
    const primaryRaw = this.storage.getItem(PROFILE_KEY);

    if (primaryRaw !== null) {
      const primaryRes = this.tryParseProfile(primaryRaw);
      if (primaryRes.status === 'ok') {
        return { data: primaryRes.profile, recovered: 'none' };
      }
      if (primaryRes.status === 'incompatible') {
        this.storage.setItem(PROFILE_INCOMPATIBLE_KEY, primaryRaw);
        const def = createDefaultProfile(this.config, this.now());
        this.save(def);
        return { data: def, recovered: 'default' };
      }

      // Primary corrupted -> try backup
      const backupRaw = this.storage.getItem(PROFILE_BACKUP_KEY);
      const backupRes = this.tryParseProfile(backupRaw);
      if (backupRes.status === 'ok') {
        this.storage.setItem(PROFILE_KEY, wrapEnvelope(backupRes.profile));
        return { data: backupRes.profile, recovered: 'backup' };
      }

      // Both primary and backup corrupted -> default
      const def = createDefaultProfile(this.config, this.now());
      this.save(def);
      return { data: def, recovered: 'default' };
    }

    // No primary key -> check backup before legacy v1
    const backupRaw = this.storage.getItem(PROFILE_BACKUP_KEY);
    if (backupRaw !== null) {
      const backupRes = this.tryParseProfile(backupRaw);
      if (backupRes.status === 'ok') {
        this.storage.setItem(PROFILE_KEY, wrapEnvelope(backupRes.profile));
        return { data: backupRes.profile, recovered: 'backup' };
      }
    }

    // Check legacy v1 key
    const legacyRaw = this.storage.getItem(LEGACY_V1_KEY);
    if (legacyRaw !== null) {
      try {
        const parsedLegacy = JSON.parse(legacyRaw) as unknown;
        const migrated = sanitizeProfile(
          migrateV1ToV2(parsedLegacy, this.config, this.now()),
          this.config,
          this.now(),
        );
        this.save(migrated);
        this.storage.removeItem(LEGACY_V1_KEY);
        return { data: migrated, recovered: 'none' };
      } catch {
        // Corrupt legacy save -> fall through to default
      }
    }

    // Fresh profile
    const def = createDefaultProfile(this.config, this.now());
    this.save(def);
    return { data: def, recovered: 'none' };
  }

  save(p: ProfileV2): void {
    const existingPrimary = this.storage.getItem(PROFILE_KEY);
    if (existingPrimary !== null) {
      this.storage.setItem(PROFILE_BACKUP_KEY, existingPrimary);
    }
    const sanitized = sanitizeProfile(p, this.config, this.now());
    sanitized.updatedAt = this.now();
    this.storage.setItem(PROFILE_KEY, wrapEnvelope(sanitized));
  }

  reset(): ProfileV2 {
    const def = createDefaultProfile(this.config, this.now());
    this.storage.removeItem(PROFILE_KEY);
    this.storage.removeItem(PROFILE_BACKUP_KEY);
    this.save(def);
    return def;
  }
}
