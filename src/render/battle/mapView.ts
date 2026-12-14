import Phaser from 'phaser';
import type { BattleMap } from '../../core/sim/battleMap';
import { tileKey } from '../../core/math';
import {
  DEPTH,
  MAP_COLS,
  MAP_ROWS,
  MAP_W,
  MAP_H,
  MAP_X,
  MAP_Y,
  TILE,
  tileCenterToScreen,
  tileToScreen,
} from '../layout';
import { getActTheme, THEME_NUM } from '../theme';

function deterministicHash(col: number, row: number, seed: number): number {
  let h = (col * 374761393 + row * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

export class MapView {
  private readonly scene: Phaser.Scene;
  private readonly container: Phaser.GameObjects.Container;
  private readonly decorGfx: Phaser.GameObjects.Graphics;
  private readonly routePreviewGfx: Phaser.GameObjects.Graphics;
  private readonly mapRef: BattleMap;
  private readonly coreSprite: Phaser.GameObjects.Image;
  private readonly shieldGfx: Phaser.GameObjects.Graphics;
  private readonly coreScreenPos: { x: number; y: number };
  private readonly borderWaves: Phaser.GameObjects.Rectangle[] = [];
  private showRoutePreview = false;
  private hasFlyingNextWave = false;
  private elapsedMs = 0;
  private lastRouteRedrawMs = -100;
  private lastCoreSig = '';

  constructor(scene: Phaser.Scene, map: BattleMap, act: number, isPrologue = false) {
    this.scene = scene;
    this.mapRef = map;
    this.container = scene.add.container(0, 0).setDepth(DEPTH.GROUND);
    const theme = getActTheme(isPrologue ? 1 : act);

    const autoKey = isPrologue
      ? 'tileset_auto_prologue'
      : scene.textures.exists(`tileset_auto_a${act}`)
        ? `tileset_auto_a${act}`
        : null;
    const fallbackKey = isPrologue
      ? 'tileset_prologue'
      : scene.textures.exists(`tileset_a${act}`)
        ? `tileset_a${act}`
        : 'tileset_base';

    const spawnKeys = new Set(map.spawns.map((s) => tileKey(s)));
    const envWaterNum = Phaser.Display.Color.HexStringToColor(theme.envWater).color;
    const envAccentNum = Phaser.Display.Color.HexStringToColor(theme.envAccent).color;

    // 1. Natural outer Act frame (dark shoreline/cliff/abyss + aged copper border)
    const outerRim = scene.add.graphics();
    outerRim.fillStyle(envWaterNum, 0.95);
    outerRim.fillRect(MAP_X - 4, MAP_Y - 4, MAP_W + 8, MAP_H + 8);
    outerRim.lineStyle(2, THEME_NUM.copperMid, 1);
    outerRim.strokeRect(MAP_X - 2, MAP_Y - 2, MAP_W + 4, MAP_H + 4);
    outerRim.lineStyle(1, THEME_NUM.copperDark, 1);
    outerRim.strokeRect(MAP_X - 3, MAP_Y - 3, MAP_W + 6, MAP_H + 6);
    this.container.add(outerRim);

    // 2. Render 20x12 map with 4-bit Autotile paths + deterministic 55/25/15/5 ground variants
    const mapSeed = map.def.id.split('').reduce((a: number, ch: string) => a + ch.charCodeAt(0), 17);
    const rareUsed: Array<{ c: number; r: number }> = [];

    for (let row = 0; row < MAP_ROWS; row++) {
      for (let col = 0; col < MAP_COLS; col++) {
        const key = tileKey({ col, row });
        const pos = tileToScreen(col, row);

        if (autoKey) {
          let frame = 16; // pure ground default
          if (spawnKeys.has(key)) {
            frame = 22;
          } else if (map.pathTiles.has(key)) {
            // 4-bit N=1, E=2, S=4, W=8 mask
            let mask = 0;
            if (row > 0 && map.pathTiles.has(tileKey({ col, row: row - 1 }))) mask |= 1;
            if (col < MAP_COLS - 1 && map.pathTiles.has(tileKey({ col: col + 1, row }))) mask |= 2;
            if (row < MAP_ROWS - 1 && map.pathTiles.has(tileKey({ col, row: row + 1 }))) mask |= 4;
            if (col > 0 && map.pathTiles.has(tileKey({ col: col - 1, row }))) mask |= 8;
            frame = mask;
          } else if (map.blockedTiles.has(key)) {
            frame = (col + row) % 2 === 0 ? 20 : 21;
          } else {
            const roll = deterministicHash(col, row, mapSeed);
            if (roll < 0.55) {
              frame = 16;
            } else if (roll < 0.8) {
              frame = 17;
            } else if (roll < 0.95) {
              frame = 18;
            } else {
              const tooClose = rareUsed.some(
                (p) => Math.abs(p.c - col) + Math.abs(p.r - row) < 4,
              );
              if (!tooClose) {
                frame = 19;
                rareUsed.push({ c: col, r: row });
              } else {
                frame = 17;
              }
            }
          }
          const img = scene.add.image(pos.x, pos.y, autoKey, frame).setOrigin(0, 0);
          this.container.add(img);
        } else {
          let frame = (col + row) % 5 === 0 ? 6 : 0;
          if (spawnKeys.has(key)) frame = 3;
          else if (map.pathTiles.has(key)) frame = (col + row) % 4 === 0 ? 7 : 1;
          else if (map.blockedTiles.has(key)) frame = 2;
          const img = scene.add.image(pos.x, pos.y, fallbackKey, frame).setOrigin(0, 0);
          this.container.add(img);
        }
      }
    }

    // 3. Subtle coastal foam / cliff accents along outer rim + sparse deterministic ground props
    this.decorGfx = scene.add.graphics().setDepth(DEPTH.PATH_DECOR);
    this.routePreviewGfx = scene.add.graphics().setDepth(DEPTH.PATH_DECOR + 1);

    for (let row = 0; row < MAP_ROWS; row++) {
      for (let col = 0; col < MAP_COLS; col++) {
        const key = tileKey({ col, row });
        if (
          spawnKeys.has(key) ||
          map.pathTiles.has(key) ||
          map.blockedTiles.has(key) ||
          (col === map.core.col && row === map.core.row) ||
          map.getSpecialTile({ col, row })
        ) {
          continue;
        }
        const propRoll = deterministicHash(col, row, mapSeed + 91);
        const p = tileToScreen(col, row);
        if (propRoll < 0.13) {
          // Sparse coastal pebbles
          const ox = 3 + ((col * 7 + row * 3) % 8);
          const oy = 3 + ((row * 5 + col * 11) % 8);
          this.decorGfx.fillStyle(THEME_NUM.bgMid, 0.7);
          this.decorGfx.fillRect(p.x + ox, p.y + oy, 2, 2);
          this.decorGfx.fillStyle(THEME_NUM.textSecondary, 0.35);
          this.decorGfx.fillRect(p.x + ox, p.y + oy, 1, 1);
          this.decorGfx.fillStyle(THEME_NUM.bgMid, 0.55);
          this.decorGfx.fillRect(p.x + ((ox + 5) % 12) + 1, p.y + ((oy + 4) % 12) + 1, 1, 1);
        } else if (propRoll < 0.23) {
          // Sparse dry grass tufts / moss flecks
          const ox = 2 + ((col * 13 + row * 5) % 9);
          const oy = 4 + ((row * 9 + col * 3) % 8);
          const tuftColor = act === 2 ? THEME_NUM.frostMain : THEME_NUM.hpMain;
          this.decorGfx.fillStyle(tuftColor, 0.32);
          this.decorGfx.fillRect(p.x + ox, p.y + oy, 1, 2);
          this.decorGfx.fillRect(p.x + ox + 2, p.y + oy - 1, 1, 3);
        }
      }
    }

    // Special interactive terrain markers (highground / mire / brazier_slot)
    for (const st of map.specialTiles) {
      const p = tileToScreen(st.col, st.row);
      const c = tileCenterToScreen(st.col, st.row);
      if (st.kind === 'highground') {
        // Raised stone terrace corners + warm brass highlight + small elevation chevron
        this.decorGfx.lineStyle(1, THEME_NUM.copperHighlight, 0.9);
        this.decorGfx.strokeRect(p.x + 1, p.y + 1, TILE - 2, TILE - 2);
        this.decorGfx.fillStyle(THEME_NUM.emberOrange, 0.55);
        this.decorGfx.fillRect(p.x + 2, p.y + 2, 3, 1);
        this.decorGfx.fillRect(p.x + TILE - 5, p.y + 2, 3, 1);
        this.decorGfx.fillRect(p.x + 2, p.y + TILE - 3, 2, 1);
        this.decorGfx.fillRect(p.x + TILE - 4, p.y + TILE - 3, 2, 1);
        this.decorGfx.fillStyle(THEME_NUM.emberYellow, 0.95);
        this.decorGfx.fillRect(c.x, p.y + 2, 1, 1);
        this.decorGfx.fillRect(c.x - 1, p.y + 3, 3, 1);
      } else if (st.kind === 'mire') {
        // Damp sunken mire puddles inside path with subtle rim sheen
        this.decorGfx.fillStyle(THEME_NUM.bgDeepest, 0.65);
        this.decorGfx.fillRect(p.x + 3, p.y + 4, 6, 3);
        this.decorGfx.fillRect(p.x + 7, p.y + 9, 6, 4);
        this.decorGfx.fillStyle(THEME_NUM.frostDark, 0.6);
        this.decorGfx.fillRect(p.x + 4, p.y + 5, 4, 1);
        this.decorGfx.fillRect(p.x + 8, p.y + 10, 4, 1);
        this.decorGfx.fillStyle(THEME_NUM.frostMain, 0.45);
        this.decorGfx.fillRect(p.x + 5, p.y + 5, 1, 1);
        this.decorGfx.fillRect(p.x + 10, p.y + 11, 1, 1);
      } else {
        // Ancient brazier pedestal ring + corner stone brackets + warm center spark
        this.decorGfx.lineStyle(1, THEME_NUM.copperMid, 0.95);
        this.decorGfx.strokeCircle(c.x, c.y, 5);
        this.decorGfx.fillStyle(THEME_NUM.copperHighlight, 0.65);
        this.decorGfx.fillRect(c.x - 5, c.y - 5, 2, 1);
        this.decorGfx.fillRect(c.x + 4, c.y - 5, 2, 1);
        this.decorGfx.fillRect(c.x - 5, c.y + 5, 2, 1);
        this.decorGfx.fillRect(c.x + 4, c.y + 5, 2, 1);
        this.decorGfx.fillStyle(THEME_NUM.emberOrange, 0.8);
        this.decorGfx.fillRect(c.x - 1, c.y - 1, 3, 3);
        this.decorGfx.fillStyle(THEME_NUM.emberYellow, 0.95);
        this.decorGfx.fillRect(c.x, c.y, 1, 1);
      }
    }
    for (let i = 0; i < 14; i++) {
      const side = i % 4;
      const rx = side < 2 ? MAP_X + 12 + ((i * 29) % (MAP_W - 24)) : side === 2 ? MAP_X - 3 : MAP_X + MAP_W + 1;
      const ry = side < 2 ? (side === 0 ? MAP_Y - 3 : MAP_Y + MAP_H + 1) : MAP_Y + 12 + ((i * 23) % (MAP_H - 24));
      const foam = scene.add
        .rectangle(rx, ry, side < 2 ? 6 : 2, side < 2 ? 2 : 6, envAccentNum, 0.25)
        .setDepth(DEPTH.GROUND + 1);
      this.borderWaves.push(foam);
    }

    // Spawn directional indicator arrows pointing inward along path
    for (const sp of map.spawns) {
      const center = tileCenterToScreen(sp.col, sp.row);
      let dx = 0;
      let dy = 0;
      if (sp.col === 0) dx = 1;
      else if (sp.col === MAP_COLS - 1) dx = -1;
      else if (sp.row === 0) dy = 1;
      else if (sp.row === MAP_ROWS - 1) dy = -1;
      else if (map.pathTiles.has(tileKey({ col: sp.col + 1, row: sp.row }))) dx = 1;
      else if (map.pathTiles.has(tileKey({ col: sp.col - 1, row: sp.row }))) dx = -1;
      else if (map.pathTiles.has(tileKey({ col: sp.col, row: sp.row + 1 }))) dy = 1;
      else dy = -1;

      const ax = center.x + dx * 10;
      const ay = center.y + dy * 10;
      this.decorGfx.fillStyle(THEME_NUM.emberOrange, 0.85);
      this.decorGfx.fillRect(ax - 1, ay - 1, 3, 3);
      this.decorGfx.fillStyle(THEME_NUM.emberYellow, 0.95);
      this.decorGfx.fillRect(ax + dx * 2, ay + dy * 2, 1, 1);
    }

    // 4. Lighthouse hero core sprite (2 tiles tall + soft base shadow)
    this.coreScreenPos = tileCenterToScreen(map.core.col, map.core.row);
    const coreShadow = scene.add
      .ellipse(this.coreScreenPos.x, this.coreScreenPos.y + 6, 16, 6, THEME_NUM.bgDeepest, 0.55)
      .setDepth(DEPTH.TOWER_BASE + 4);
    this.container.add(coreShadow);

    this.coreSprite = scene.add
      .image(this.coreScreenPos.x, this.coreScreenPos.y + 8, 'core', 0)
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.TOWER_BASE + 5);

    this.shieldGfx = scene.add.graphics().setDepth(DEPTH.TOWER_BASE + 6);
  }

  setRoutePreview(visible: boolean, hasFlying = false): void {
    this.showRoutePreview = visible;
    this.hasFlyingNextWave = hasFlying;
    if (!visible) {
      this.routePreviewGfx.clear();
    }
  }

  update(deltaMs: number): void {
    this.elapsedMs += deltaMs;
    const waveAlpha = 0.16 + 0.16 * Math.sin(this.elapsedMs * 0.0022);
    for (let i = 0; i < this.borderWaves.length; i++) {
      this.borderWaves[i]!.setAlpha(Math.max(0.06, waveAlpha + ((i % 3) - 1) * 0.05));
    }

    if (this.showRoutePreview && this.elapsedMs - this.lastRouteRedrawMs >= 50) {
      this.lastRouteRedrawMs = this.elapsedMs;
      this.redrawRoutePreview();
    }
  }

  private redrawRoutePreview(): void {
    this.routePreviewGfx.clear();
    const scroll = (this.elapsedMs * 0.025) % 10;
    const pulse = 0.45 + 0.25 * Math.sin(this.elapsedMs * 0.005);

    // Ground dashed path chevrons
    this.routePreviewGfx.fillStyle(THEME_NUM.emberYellow, pulse);
    for (const wpList of this.mapRef.def.paths) {
      for (let i = 1; i < wpList.length; i++) {
        const a = tileCenterToScreen(wpList[i - 1]!.col, wpList[i - 1]!.row);
        const b = tileCenterToScreen(wpList[i]!.col, wpList[i]!.row);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) continue;
        const ux = dx / len;
        const uy = dy / len;
        for (let d = scroll; d < len; d += 10) {
          const px = Math.round(a.x + ux * d);
          const py = Math.round(a.y + uy * d);
          this.routePreviewGfx.fillRect(px, py, 2, 2);
        }
      }
    }

    // Flying direct trajectory preview when next wave includes flying enemies
    if (this.hasFlyingNextWave) {
      const corePt = this.coreScreenPos;
      this.routePreviewGfx.fillStyle(THEME_NUM.frostMain, pulse * 0.9);
      for (const sp of this.mapRef.spawns) {
        const start = tileCenterToScreen(sp.col, sp.row);
        const dx = corePt.x - start.x;
        const dy = corePt.y - start.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) continue;
        const ux = dx / len;
        const uy = dy / len;
        for (let d = scroll; d < len; d += 12) {
          const px = Math.round(start.x + ux * d);
          const py = Math.round(start.y + uy * d);
          this.routePreviewGfx.fillRect(px, py, 3, 1);
        }
      }
    }
  }

  syncCore(hp: number, maxHp: number, shield: number): void {
    const sig = `${hp <= maxHp * 0.5 ? 1 : 0}|${shield}`;
    if (sig === this.lastCoreSig) return;
    this.lastCoreSig = sig;
    this.coreSprite.setFrame(hp <= maxHp * 0.5 ? 1 : 0);
    this.shieldGfx.clear();
    if (shield > 0) {
      const thickness = shield > 10 ? 2 : 1;
      this.shieldGfx.lineStyle(thickness, THEME_NUM.shieldMain, 0.85);
      this.shieldGfx.strokeCircle(this.coreScreenPos.x, this.coreScreenPos.y - 4, 12);
    }
  }

  flashCoreDamage(): void {
    this.coreSprite.setTint(THEME_NUM.hpMain);
    this.scene.time.delayedCall(120, () => {
      if (this.coreSprite.scene) {
        this.coreSprite.clearTint();
      }
    });
  }

  destroy(): void {
    for (const w of this.borderWaves) w.destroy();
    this.routePreviewGfx.destroy();
    this.decorGfx.destroy();
    this.container.destroy(true);
    this.coreSprite.destroy();
    this.shieldGfx.destroy();
  }
}
