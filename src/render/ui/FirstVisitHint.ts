import Phaser from 'phaser';
import { DEPTH } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { getUiMetrics } from '../uiCamera';
import { Button } from './Button';

const STORAGE_KEY = 'emberlight_hints_v1';

function readSeenHints(): Set<string> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return new Set();
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function markHintSeen(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const set = readSeenHints();
    set.add(key);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage quota / private mode
  }
}

/**
 * Displays a compact, non-blocking one-time hint banner at the top or bottom of a UI scene
 * on the player's first visit to key out-of-combat screens (RunMap, Reward, Shop, Rest).
 */
export function showFirstVisitHint(
  scene: Phaser.Scene,
  hintKey: string,
  text: string,
  y = 44,
): Phaser.GameObjects.Container | null {
  if (readSeenHints().has(hintKey)) return null;

  const m = getUiMetrics(scene);
  const bw = m.isPortrait ? m.width - 20 : 820;
  const bh = m.isPortrait ? 52 : 32;
  const bx = Math.round((m.width - bw) / 2);
  const resolvedY = m.isPortrait
    ? y > 400
      ? m.height - bh - 12
      : m.height - bh - 82
    : y;

  const c = scene.add.container(bx, resolvedY).setDepth(DEPTH.TOAST - 1);
  const bg = scene.add.graphics();
  bg.fillStyle(THEME_NUM.bgDark, 0.94);
  bg.fillRoundedRect(0, 0, bw, bh, 4);
  bg.lineStyle(1.5, THEME_NUM.emberOrange, 0.95);
  bg.strokeRoundedRect(0, 0, bw, bh, 4);

  const lbl = createPixelText(scene, 12, Math.round(bh / 2), `💡 ${text}`, {
    size: 11,
    color: THEME_HEX.emberYellow,
    wordWrapWidth: m.isPortrait ? bw - 96 : bw - 102,
    lineSpacing: 2,
    originX: 0,
    originY: 0.5,
  });

  const dismiss = new Button(scene, bw - 78, Math.round((bh - 28) / 2), {
    id: `hint.dismiss.${hintKey}`,
    label: '知道了',
    width: 70,
    height: 28,
    fontSize: 10,
    variant: 'secondary',
    onClick: () => {
      markHintSeen(hintKey);
      c.destroy(true);
    },
  });

  c.add([bg, lbl, dismiss]);
  return c;
}
