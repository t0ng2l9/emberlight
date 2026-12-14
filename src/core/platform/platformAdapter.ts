export interface PlatformAdapter {
  readonly kind: 'web' | 'steam';
  unlockAchievement(achievementId: string): void;
  syncCloudSave(serializedProfile: string): Promise<boolean>;
  submitDailyScore(dateKey: string, score: number): Promise<boolean>;
  openStoreWishlist(): void;
}

export const STEAM_STORE_URL = 'https://store.steampowered.com/';

export class WebPlatformAdapter implements PlatformAdapter {
  readonly kind = 'web' as const;
  private readonly openUrl: ((url: string) => void) | undefined;

  constructor(openUrl?: (url: string) => void) {
    this.openUrl = openUrl;
  }

  unlockAchievement(_achievementId: string): void {
    // Web no-op; desktop/Steam wrapper overrides via Steamworks API
  }

  async syncCloudSave(_serializedProfile: string): Promise<boolean> {
    return true;
  }

  async submitDailyScore(_dateKey: string, _score: number): Promise<boolean> {
    return true;
  }

  openStoreWishlist(): void {
    this.openUrl?.(STEAM_STORE_URL);
  }
}
