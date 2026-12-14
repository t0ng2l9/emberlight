import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import type { BattleSim } from '../../core/sim/battleSim';
import {
  DEPTH,
  UI_CARD_GAP,
  UI_CARD_H,
  UI_CARD_STEP_COMPACT,
  UI_CARD_W,
  UI_HAND_X,
  UI_HAND_Y,
} from '../layout';
import { addToUiLayer, getUiMetrics } from '../uiCamera';
import { CardView } from '../ui/CardView';
import type { Tooltip } from '../ui/Tooltip';

export class HandView {
  private readonly scene: Phaser.Scene;
  private readonly config: GameConfig;
  private readonly tooltip: Tooltip;
  private readonly onSelectCard: (handIndex: number) => void;
  private readonly onCycleCard?: (handIndex: number) => void;
  private readonly container: Phaser.GameObjects.Container;
  private views: CardView[] = [];
  private lastDeckSig = '';
  private lastStateSig = '';

  constructor(
    scene: Phaser.Scene,
    config: GameConfig,
    tooltip: Tooltip,
    onSelectCard: (handIndex: number) => void,
    onCycleCard?: (handIndex: number) => void,
  ) {
    this.scene = scene;
    this.config = config;
    this.tooltip = tooltip;
    this.onSelectCard = onSelectCard;
    this.onCycleCard = onCycleCard;
    this.container = addToUiLayer(scene, scene.add.container(0, 0).setDepth(DEPTH.HUD + 1));
  }

  private computeSlotPos(
    i: number,
    count: number,
    isSelected: boolean,
    isPortrait: boolean,
    uiWidth: number,
  ): { x: number; y: number; depth: number } {
    if (isPortrait) {
      const gap = 8;
      if (count <= 5) {
        const totalW = count * UI_CARD_W + Math.max(0, count - 1) * gap;
        const startX = Math.max(8, Math.round((uiWidth - totalW) / 2));
        const baseY = 736;
        const cy = isSelected ? baseY - 18 : baseY;
        const depth = DEPTH.HUD + (isSelected ? 15 : 1) + i * 0.01;
        return { x: startX + i * (UI_CARD_W + gap), y: cy, depth };
      }
      // Clean 2-row non-overlapping thumb grid for 6..10 cards
      const row = i < 5 ? 0 : 1;
      const col = i < 5 ? i : i - 5;
      const rowCount = row === 0 ? 5 : count - 5;
      const maxSpan = uiWidth - 16;
      const step =
        rowCount <= 1
          ? 0
          : Math.min(UI_CARD_W + gap, Math.floor((maxSpan - UI_CARD_W) / Math.max(1, rowCount - 1)));
      const totalW = UI_CARD_W + (rowCount - 1) * step;
      const startX = Math.max(8, Math.round((uiWidth - totalW) / 2));
      const baseY = row === 0 ? 684 : 806;
      const cy = isSelected ? baseY - 14 : baseY;
      const depth = DEPTH.HUD + (isSelected ? 15 : 1 + row * 2) + col * 0.01;
      return { x: startX + col * step, y: cy, depth };
    }

    const maxSpan = 824;
    const idealStep = count > 7 ? UI_CARD_STEP_COMPACT : UI_CARD_W + UI_CARD_GAP;
    const step =
      count <= 1
        ? 0
        : Math.min(idealStep, Math.floor((maxSpan - UI_CARD_W) / Math.max(1, count - 1)));
    const totalW = count > 0 ? UI_CARD_W + (count - 1) * step : 0;
    const startX = Math.max(UI_HAND_X, Math.round((844 - totalW) / 2));
    const mid = (count - 1) / 2;
    const offset = i - mid;
    const archY = Math.round(Math.abs(offset) * 1.0);
    const cx = startX + i * step;
    const cy = isSelected ? UI_HAND_Y - 22 : UI_HAND_Y + archY;
    const depth = DEPTH.HUD + (isSelected ? 15 : 1) + i * 0.01;
    return { x: cx, y: cy, depth };
  }

  sync(sim: BattleSim, selectedIndex: number | null): void {
    const metrics = getUiMetrics(this.scene);
    const hand = sim.state.deck.hand;
    const costs = hand.map((_, i) => sim.effectiveCardCost(i));
    const deckSig = `${metrics.mode}|${hand.join(',')}`;
    const stateSig = `${deckSig}|${selectedIndex ?? -1}|${sim.state.energy}|${sim.state.supplies}|${costs.map((c) => `${c.energy}:${c.supplies}`).join(',')}`;
    if (stateSig === this.lastStateSig) return;
    this.lastStateSig = stateSig;

    const count = hand.length;

    // Fast path: card instances & layout mode unchanged — update in place
    if (deckSig === this.lastDeckSig && this.views.length === count) {
      hand.forEach((_card, i) => {
        const view = this.views[i]!;
        const cost = costs[i]!;
        const notEnoughEnergy = sim.state.energy < cost.energy;
        const notEnoughSupplies = sim.state.supplies < cost.supplies;
        const affordable = !notEnoughEnergy && !notEnoughSupplies;
        const isSelected = selectedIndex === i;
        const pos = this.computeSlotPos(i, count, isSelected, metrics.isPortrait, metrics.width);
        view.updateDynamicState({
          x: pos.x,
          y: pos.y,
          depth: pos.depth,
          effectiveEnergy: cost.energy,
          effectiveSupplies: cost.supplies,
          notEnoughEnergy,
          notEnoughSupplies,
          selected: isSelected,
          disabled: !affordable,
        });
      });
      return;
    }

    this.lastDeckSig = deckSig;
    this.tooltip.hide();

    for (const v of this.views) v.destroy();
    this.views = [];

    hand.forEach((card, i) => {
      const cost = costs[i]!;
      const notEnoughEnergy = sim.state.energy < cost.energy;
      const notEnoughSupplies = sim.state.supplies < cost.supplies;
      const affordable = !notEnoughEnergy && !notEnoughSupplies;
      const isSelected = selectedIndex === i;
      const pos = this.computeSlotPos(i, count, isSelected, metrics.isPortrait, metrics.width);

      const view = new CardView(this.scene, pos.x, pos.y, {
        id: `battle.card.${i}`,
        config: this.config,
        card,
        effectiveEnergy: cost.energy,
        effectiveSupplies: cost.supplies,
        notEnoughEnergy,
        notEnoughSupplies,
        selected: isSelected,
        disabled: !affordable,
        hoverLiftY: metrics.isPortrait ? 12 : 24,
        tooltip: this.tooltip,
        onClick: () => this.onSelectCard(i),
        onCycle: this.onCycleCard ? () => this.onCycleCard!(i) : undefined,
      });
      view.setDepth(pos.depth);
      this.container.add(view);
      this.views.push(view);
    });
  }

  getCardUiBounds(
    cardId: string,
  ): { x: number; y: number; w: number; h: number; index: number } | null {
    for (let i = 0; i < this.views.length; i++) {
      const v = this.views[i]!;
      const base = v.cardInstance.endsWith('+') ? v.cardInstance.slice(0, -1) : v.cardInstance;
      if (base === cardId) {
        return { x: v.x, y: v.y, w: UI_CARD_W, h: UI_CARD_H, index: i };
      }
    }
    return null;
  }

  shakeCard(handIndex: number): void {
    const v = this.views[handIndex];
    if (!v) return;
    const baseX = v.x;
    this.scene.tweens.add({
      targets: v,
      x: baseX + 2,
      duration: 40,
      yoyo: true,
      repeat: 2,
      onComplete: () => {
        if (v.scene) v.x = baseX;
      },
    });
  }

  invalidate(): void {
    this.lastStateSig = '';
  }

  destroy(): void {
    for (const v of this.views) v.destroy();
    this.views = [];
    this.container.destroy(true);
  }
}
