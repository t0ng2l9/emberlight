import Phaser from 'phaser';
import { formatAscensionCompactSummary } from '../../core/meta/ascension';
import { getAppContext } from '../appContext';
import { DEPTH } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { getUiMetrics, getUiPointerPos } from '../uiCamera';
import { AscensionSummaryModal } from './AscensionSummaryModal';
import { Button } from './Button';
import { DeckViewer } from './DeckViewer';
import { RelicIcon } from './RelicIcon';
import { SettingsPanel } from './SettingsPanel';
import { Tooltip } from './Tooltip';

export class TopBar extends Phaser.GameObjects.Container {
  private readonly tooltip: Tooltip;
  private readonly infoText: Phaser.GameObjects.Text;
  private readonly relicContainer: Phaser.GameObjects.Container;
  private readonly isPortrait: boolean;
  private relicPageOffset = 0;
  private relicIcons: RelicIcon[] = [];
  private leftArrow: Button | null = null;
  private rightArrow: Button | null = null;
  private ascBtn: Button | null = null;
  private ascBtnLevel = 0;

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0);
    this.setDepth(DEPTH.HUD);

    const m = getUiMetrics(scene);
    this.isPortrait = m.isPortrait;

    const bg = scene.add.graphics();
    bg.fillStyle(THEME_NUM.bgDark, 0.96);
    bg.fillRect(0, 0, m.width, m.topBarH);
    if (this.isPortrait) {
      bg.fillStyle(THEME_NUM.bgMid, 0.9);
      bg.fillRect(0, 34, m.width, 1);
    }
    bg.fillStyle(THEME_NUM.copperMid, 1);
    bg.fillRect(0, m.topBarH - 2, m.width, 1);
    bg.fillStyle(THEME_NUM.copperDark, 1);
    bg.fillRect(0, m.topBarH - 1, m.width, 1);

    this.tooltip = new Tooltip(scene);
    this.infoText = createPixelText(scene, this.isPortrait ? 10 : 14, 10, '', {
      size: this.isPortrait ? 11 : 10,
      color: THEME_HEX.textPrimary,
    });
    this.relicContainer = scene.add.container(
      this.isPortrait ? 10 : 390,
      this.isPortrait ? 39 : 6,
    );

    const btnW = this.isPortrait ? 68 : 80;
    const btnH = this.isPortrait ? 26 : 24;
    const deckBtn = new Button(scene, m.width - btnW * 2 - 16, 4, {
      id: 'map.deck',
      label: '牌组',
      width: btnW,
      height: btnH,
      fontSize: 10,
      onClick: () => {
        const ctx = getAppContext(scene);
        if (!ctx.profile.run) return;
        new DeckViewer(scene, {
          config: ctx.config,
          title: `当前牌组 (${ctx.profile.run.deck.length})`,
          cards: ctx.profile.run.deck,
        });
      },
    });

    const settingsBtn = new Button(scene, m.width - btnW - 8, 4, {
      id: 'topbar.settings',
      label: '设置',
      width: btnW,
      height: btnH,
      fontSize: 10,
      onClick: () => {
        new SettingsPanel(scene);
      },
    });

    this.add([bg, this.infoText, this.relicContainer, deckBtn, settingsBtn]);
    scene.add.existing(this);
    this.refresh();
  }

  refresh(): void {
    const ctx = getAppContext(this.scene);
    const run = ctx.profile.run;
    if (!run) {
      this.infoText.setText('余烬灯塔');
      return;
    }

    const keeper = ctx.config.keepers.get(run.keeper);
    const curNode = run.position
      ? run.map.nodes.find((n) => n.id === run.position)
      : undefined;
    const floorText = curNode ? `${curNode.floor + 1}层` : '起点';
    const info = this.isPortrait
      ? `${keeper?.title ?? run.keeper} ♥${run.hp}/${run.maxHp} 烬${run.embers} ${run.act}章${floorText}`
      : `${keeper?.title ?? run.keeper} ♥${run.hp}/${run.maxHp} 烬${run.embers} 第${run.act}章${floorText}`;
    this.infoText.setText(info);

    this.rebuildAscensionBadge(run.ascension);
    this.rebuildRelics();
  }

  private rebuildAscensionBadge(ascension: number): void {
    const ctx = getAppContext(this.scene);
    if (ascension <= 0) {
      if (this.ascBtn) {
        this.ascBtn.destroy();
        this.ascBtn = null;
        this.ascBtnLevel = 0;
      }
      return;
    }
    const maxBadgeX = this.isPortrait ? 344 : 336;
    const badgeX = Math.min(maxBadgeX, Math.round(this.infoText.x + this.infoText.width + 6));
    const badgeW = ascension >= 10 ? 48 : 42;
    if (!this.ascBtn || this.ascBtnLevel !== ascension) {
      this.ascBtn?.destroy();
      this.ascBtnLevel = ascension;
      this.ascBtn = new Button(this.scene, badgeX, 5, {
        id: 'topbar.ascension',
        label: `誓${ascension}`,
        width: badgeW,
        height: 22,
        fontSize: 10,
        variant: 'secondary',
        textColor: THEME_HEX.emberYellow,
        onHover: (ptr) => {
          const p = getUiPointerPos(this.scene, ptr);
          this.tooltip.show(
            p.x,
            p.y + 18,
            `誓约 ${ascension}（1~${ascension} 级累计）`,
            `${formatAscensionCompactSummary(ctx.config, ascension, 12)}\n[点击查看完整清单]`,
          );
        },
        onHoverOut: () => this.tooltip.hide(),
        onClick: () => {
          this.tooltip.hide();
          new AscensionSummaryModal(this.scene, ascension, 20);
        },
      });
      this.add(this.ascBtn);
    } else {
      this.ascBtn.setPosition(badgeX, 5);
    }
  }

  private rebuildRelics(): void {
    const ctx = getAppContext(this.scene);
    const run = ctx.profile.run;
    for (const ic of this.relicIcons) ic.destroy();
    this.relicIcons = [];
    if (this.leftArrow) {
      this.leftArrow.destroy();
      this.leftArrow = null;
    }
    if (this.rightArrow) {
      this.rightArrow.destroy();
      this.rightArrow = null;
    }
    if (!run) return;

    const maxVisible = this.isPortrait ? 15 : 11;
    const step = this.isPortrait ? 30 : 28;
    const total = run.relics.length;
    if (this.relicPageOffset > Math.max(0, total - maxVisible)) {
      this.relicPageOffset = Math.max(0, total - maxVisible);
    }

    const hasArrows = total > maxVisible;
    const startX = hasArrows ? 26 : 0;

    if (hasArrows) {
      this.leftArrow = new Button(this.scene, 0, 1, {
        label: '<',
        width: 22,
        height: 22,
        fontSize: 10,
        disabled: this.relicPageOffset === 0,
        onClick: () => {
          this.relicPageOffset = Math.max(0, this.relicPageOffset - 1);
          this.rebuildRelics();
        },
      });
      this.relicContainer.add(this.leftArrow);
    }

    const slice = run.relics.slice(this.relicPageOffset, this.relicPageOffset + maxVisible);
    slice.forEach((rel, i) => {
      const def = ctx.config.relics.get(rel.id);
      if (!def) return;
      const icon = new RelicIcon(this.scene, startX + i * step, 0, {
        relic: def,
        counter: rel.counter,
        used: rel.used,
        scale: 1.5,
        tooltip: this.tooltip,
      });
      this.relicContainer.add(icon);
      this.relicIcons.push(icon);
    });

    if (hasArrows) {
      this.rightArrow = new Button(this.scene, startX + maxVisible * step + 4, 1, {
        label: '>',
        width: 22,
        height: 22,
        fontSize: 10,
        disabled: this.relicPageOffset + maxVisible >= total,
        onClick: () => {
          this.relicPageOffset = Math.min(total - maxVisible, this.relicPageOffset + 1);
          this.rebuildRelics();
        },
      });
      this.relicContainer.add(this.rightArrow);
    }
  }

  override destroy(fromScene?: boolean): void {
    this.tooltip.destroy();
    super.destroy(fromScene);
  }
}
