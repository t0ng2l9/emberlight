import Phaser from 'phaser';
import { DEPTH } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiMetrics } from '../uiCamera';
import { Button } from './Button';
import { Panel } from './Panel';
import { ScrollList } from './ScrollList';

export interface GuideOverlayOptions {
  onClose: () => void;
}

const CORE_CARDS: ReadonlyArray<{
  title: string;
  accent: number;
  titleColor: string;
  iconKey: string;
  iconFrame: number;
  iconScale: number;
  lines: string[];
}> = [
  {
    title: '一、光雾博弈与炽光聚焦',
    accent: THEME_NUM.emberOrange,
    titleColor: THEME_HEX.emberYellow,
    iconKey: 'core',
    iconFrame: 0,
    iconScale: 0.62,
    lines: [
      '·暗雾格禁建；暗雾怪无法被塔锁定且法术减伤50%。',
      '·拖地图/⟲⟳/AD转主光束：强光区塔伤+25%、敌速-15%。',
      '·炽光聚焦：主光束持续照塔2秒，暴击+20%且攻速+15%。',
      '·礁石挡光，每波雾潮收缩，需靠转光束/灯座/照明桩扩光。',
    ],
  },
  {
    title: '二、双资源与双阶段节奏',
    accent: THEME_NUM.energyMain,
    titleColor: THEME_HEX.energyBright,
    iconKey: 'ui_icons',
    iconFrame: 2,
    iconScale: 1.7,
    lines: [
      '·蓝色【能量】用于打牌，整备期回满，波次中缓慢回复。',
      '·橙色【物资】靠杀怪和清波获取，用于建塔与升级防御塔。',
      '·整备期建塔原价；开波后建塔/陷阱/路障临时+1能量。',
      '·出怪毕可提前召波(+6物资/+1能量)，残怪清完领清波奖。',
    ],
  },
  {
    title: '三、子弹时间与战术暂停',
    accent: THEME_NUM.frostMain,
    titleColor: THEME_HEX.frostBright,
    iconKey: 'card_icons',
    iconFrame: 4,
    iconScale: 1.5,
    lines: [
      '·波次中选牌/拖牌瞄准自动触发0.25×免费子弹时间。',
      '·战术暂停每波2次（高攀升收紧），暂停中照常操作。',
      '·选中手牌点【重铸】(R)花1能量换牌，防止卡手。',
      '·支持拖牌防遮挡放置，或点选后在战场按住微调松手确认。',
    ],
  },
  {
    title: '四、特殊地形与 Lv.3 觉醒',
    accent: THEME_NUM.copperBright,
    titleColor: THEME_HEX.emberOrange,
    iconKey: 'tower_arrow_tower',
    iconFrame: 2,
    iconScale: 1.35,
    lines: [
      '·高台：射程+0.6格·伤害+15%；泥沼：敌人移速-25%。',
      '·古灯座：建塔自动点亮，永久扩光·塔攻速+14%。',
      '·点已建防御塔花物资升级；Lv.3解锁A/B双路线觉醒！',
      '·搭配核心遗物、法术与觉醒分支，打出高额连招爆发。',
    ],
  },
  {
    title: '五、6大空间塔联携（2.8格内）',
    accent: THEME_NUM.hexMain,
    titleColor: THEME_HEX.hexBright,
    iconKey: 'status_icons',
    iconFrame: 2,
    iconScale: 1.6,
    lines: [
      '·余烬附魔(火+速射):3击附燃 ｜ 冷热共振(冰+火):速+12%',
      '·导雷回路(电+友塔):施法时连线双塔额外齐射电弧',
      '·火力交叉网(重火+路障/陷阱):对受阻/控/冰目标+30%伤',
      '·索魂标记(咒+单体):破40%甲必暴 ｜ 充能链(光/电+快):6击+1充',
    ],
  },
  {
    title: '六、怪物反制机制',
    accent: THEME_NUM.emberRed,
    titleColor: THEME_HEX.hpBright,
    iconKey: 'ui_icons',
    iconFrame: 4,
    iconScale: 1.7,
    lines: [
      '·棱镜次盾：多段速射塔可快速剥除次盾层数。',
      '·2.5s红条蓄力：强伤/控制/连招打断→破防+40%易伤！',
      '·暗影潜行：主光束或照明照亮即显形失衡并易伤。',
      '·破障冲锋：陷阱、冰冻或定身可截停冲锋使其摔倒。',
    ],
  },
];

const GLOSSARY_ENTRIES: ReadonlyArray<{
  frame: number;
  name: string;
  color: string;
  desc: string;
}> = [
  { frame: 0, name: '冰冻/热震', color: THEME_HEX.frostBright, desc: '减速敌人，受火伤触发2.0×热震破50%盾甲并溅射。' },
  { frame: 1, name: '燃烧/爆燃', color: THEME_HEX.emberOrange, desc: '每秒火伤，叠满5层自动范围爆燃并扩散燃烧。' },
  { frame: 2, name: '感电/传导', color: THEME_HEX.energyBright, desc: '全伤害+25%，法术/雷击触发50%导电弹跳。' },
  { frame: 3, name: '咒印/坍缩', color: THEME_HEX.hexBright, desc: '叠层增伤+破暗雾显形，≥8层坍缩6%真伤，死后传染。' },
  { frame: 4, name: '定身/控制', color: THEME_HEX.hpBright, desc: '使目标暂时无法移动，克制疾行与破障冲锋怪。' },
  { frame: 5, name: '充能/超载', color: THEME_HEX.emberYellow, desc: '每层法术+4%，满格超载下张法术×2并触发3塔齐射。' },
];

const SHORTCUTS: ReadonlyArray<[string, string]> = [
  ['拖动地图 / ⟲⟳ / A D', '转动灯塔主光束'],
  ['拖牌 / 点牌+按住微调', '出牌建塔（松手确认，拖出地图取消）'],
  ['Space / P / N', '整备开波 · 战术暂停 · 提前召波'],
  ['F', '切换战斗倍速（0.5× / 1× / 2×）'],
  ['R / 重铸按钮', '选中手牌时花 1 能量重铸换牌'],
  ['Z / X / C / 秘药槽', '使用 1~3 号槽位秘药'],
  ['U / T / 双击 Delete', '选中塔后：升级/觉醒预览 · 切索敌 · 出售'],
  ['Tab / H / ☰ 菜单', '看牌堆 / 玩法指南 / 系统设置'],
];

export class GuideOverlay {
  private readonly scene: Phaser.Scene;
  private readonly container: Phaser.GameObjects.Container;
  private readonly bodyContainer: Phaser.GameObjects.Container;
  private readonly onClose: () => void;
  private readonly isPortrait: boolean;
  private scrollList: ScrollList | null = null;
  private tab: 'core' | 'glossary' = 'core';

  constructor(scene: Phaser.Scene, opts: GuideOverlayOptions) {
    this.scene = scene;
    this.onClose = opts.onClose;
    const m = getUiMetrics(scene);
    this.isPortrait = m.isPortrait;
    this.container = addToUiLayer(scene, scene.add.container(0, 0).setDepth(DEPTH.DIALOG + 10));

    const scrim = scene.add
      .rectangle(m.width / 2, m.height / 2, m.width, m.height, THEME_NUM.scrimDark, 0.82)
      .setInteractive();
    this.container.add(scrim);

    const pw = this.isPortrait ? m.width - 24 : 860;
    const ph = this.isPortrait ? m.height - 80 : 476;
    const px = Math.round((m.width - pw) / 2);
    const py = Math.round((m.height - ph) / 2);

    this.container.add(
      new Panel(scene, px, py, pw, ph, {
        bgColor: THEME_NUM.bgDark,
        innerBorderColor: THEME_NUM.emberOrange,
      }),
    );

    this.container.add(
      createPixelText(
        scene,
        px + 18,
        py + 16,
        this.isPortrait ? '核心玩法与词条指南' : '余烬灯塔 · 核心玩法与词条指南',
        {
          size: this.isPortrait ? 16 : 18,
          color: THEME_HEX.emberYellow,
        },
      ),
    );

    const closeBtn = new Button(scene, px + pw - (this.isPortrait ? 96 : 110), py + 12, {
      id: 'guide.close',
      label: this.isPortrait ? '关闭' : '关闭 [H]',
      width: this.isPortrait ? 82 : 92,
      height: this.isPortrait ? 32 : 30,
      fontSize: 12,
      variant: 'secondary',
      onClick: () => this.onClose(),
    });
    this.container.add(closeBtn);

    this.bodyContainer = scene.add.container(0, 0);
    this.container.add(this.bodyContainer);
    this.renderBody(px, py, pw, ph);
  }

  private renderBody(px: number, py: number, pw: number, ph: number): void {
    this.scrollList?.destroy();
    this.scrollList = null;
    this.bodyContainer.removeAll(true);

    if (this.isPortrait) {
      const tabW = Math.floor((pw - 44) / 2);
      const tabCoreBtn = new Button(this.scene, px + 16, py + 52, {
        id: 'guide.tab.core',
        label: '核心机制',
        width: tabW,
        height: 36,
        fontSize: 13,
        variant: this.tab === 'core' ? 'primary' : 'secondary',
        onClick: () => {
          if (this.tab === 'core') return;
          this.tab = 'core';
          this.renderBody(px, py, pw, ph);
        },
      });
      const tabGlossaryBtn = new Button(this.scene, px + 28 + tabW, py + 52, {
        id: 'guide.tab.glossary',
        label: '词条与操作',
        width: tabW,
        height: 36,
        fontSize: 13,
        variant: this.tab === 'glossary' ? 'primary' : 'secondary',
        onClick: () => {
          if (this.tab === 'glossary') return;
          this.tab = 'glossary';
          this.renderBody(px, py, pw, ph);
        },
      });
      this.bodyContainer.add([tabCoreBtn, tabGlossaryBtn]);

      const listW = pw - 24;
      const listH = ph - 106;
      const scroll = new ScrollList(this.scene, px + 12, py + 96, listW, listH);
      this.scrollList = scroll;
      this.bodyContainer.add(scroll);
      const innerW = listW - 34;

      if (this.tab === 'core') {
        let curY = 6;
        for (const c of CORE_CARDS) {
          const cardH = 176;
          scroll.content.add(
            new Panel(this.scene, 4, curY, innerW, cardH, {
              bgColor: THEME_NUM.bgMid,
              innerBorderColor: c.accent,
            }),
          );
          if (this.scene.textures.exists(c.iconKey)) {
            scroll.content.add(
              this.scene.add
                .image(30, curY + 26, c.iconKey, c.iconFrame)
                .setScale(c.iconScale)
                .setOrigin(0.5, 0.5),
            );
          }
          scroll.content.add(
            createPixelText(this.scene, 54, curY + 16, c.title, {
              size: 14,
              color: c.titleColor,
            }),
          );
          scroll.content.add(
            createPixelText(this.scene, 16, curY + 46, c.lines.join('\n'), {
              size: 12,
              color: THEME_HEX.textPrimary,
              wordWrapWidth: innerW - 28,
              lineSpacing: 5,
            }),
          );
          curY += cardH + 12;
        }
        scroll.setContentHeight(curY + 8);
      } else {
        let curY = 6;
        const glossH = 414;
        scroll.content.add(
          new Panel(this.scene, 4, curY, innerW, glossH, {
            bgColor: THEME_NUM.bgMid,
            innerBorderColor: THEME_NUM.frostMain,
          }),
        );
        scroll.content.add(
          createPixelText(this.scene, 18, curY + 12, '异常状态与核心词条', {
            size: 14,
            color: THEME_HEX.frostBright,
          }),
        );
        const hasIcons = this.scene.textures.exists('status_icons');
        GLOSSARY_ENTRIES.forEach((g, idx) => {
          const gy = curY + 44 + idx * 60;
          if (hasIcons) {
            scroll.content.add(
              this.scene.add
                .image(28, gy + 14, 'status_icons', g.frame)
                .setScale(1.8)
                .setOrigin(0.5, 0.5),
            );
          }
          scroll.content.add(
            createPixelText(this.scene, 50, gy, g.name, { size: 13, color: g.color }),
          );
          scroll.content.add(
            createPixelText(this.scene, 50, gy + 19, g.desc, {
              size: 11,
              color: THEME_HEX.textSecondary,
              wordWrapWidth: innerW - 62,
              lineSpacing: 2,
            }),
          );
        });
        curY += glossH + 12;

        const ctrlH = 384;
        scroll.content.add(
          new Panel(this.scene, 4, curY, innerW, ctrlH, {
            bgColor: THEME_NUM.bgMid,
            innerBorderColor: THEME_NUM.emberOrange,
          }),
        );
        scroll.content.add(
          createPixelText(this.scene, 18, curY + 12, '触控与快捷键一览', {
            size: 14,
            color: THEME_HEX.emberYellow,
          }),
        );
        SHORTCUTS.forEach(([key, desc], idx) => {
          const sy = curY + 44 + idx * 41;
          scroll.content.add(
            createPixelText(this.scene, 18, sy, key, {
              size: 12,
              color: THEME_HEX.emberYellow,
            }),
          );
          scroll.content.add(
            createPixelText(this.scene, 18, sy + 18, desc, {
              size: 11,
              color: THEME_HEX.textPrimary,
            }),
          );
        });
        curY += ctrlH + 12;
        scroll.setContentHeight(curY + 8);
      }
      return;
    }

    const tabCoreBtn = new Button(this.scene, px + 360, py + 12, {
      id: 'guide.tab.core',
      label: '核心机制',
      width: 120,
      height: 30,
      fontSize: 12,
      variant: this.tab === 'core' ? 'primary' : 'secondary',
      onClick: () => {
        if (this.tab === 'core') return;
        this.tab = 'core';
        this.renderBody(px, py, pw, ph);
      },
    });
    const tabGlossaryBtn = new Button(this.scene, px + 492, py + 12, {
      id: 'guide.tab.glossary',
      label: '词条与快捷键',
      width: 136,
      height: 30,
      fontSize: 12,
      variant: this.tab === 'glossary' ? 'primary' : 'secondary',
      onClick: () => {
        if (this.tab === 'glossary') return;
        this.tab = 'glossary';
        this.renderBody(px, py, pw, ph);
      },
    });
    this.bodyContainer.add([tabCoreBtn, tabGlossaryBtn]);

    const topY = py + 54;
    if (this.tab === 'core') {
      const cardW = 402;
      const cardH = 128;
      CORE_CARDS.forEach((c, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = px + 20 + col * (cardW + 16);
        const cy = topY + row * (cardH + 10);
        this.bodyContainer.add(
          new Panel(this.scene, cx, cy, cardW, cardH, {
            bgColor: THEME_NUM.bgMid,
            innerBorderColor: c.accent,
          }),
        );
        if (this.scene.textures.exists(c.iconKey)) {
          this.bodyContainer.add(
            this.scene.add
              .image(cx + 24, cy + 20, c.iconKey, c.iconFrame)
              .setScale(c.iconScale)
              .setOrigin(0.5, 0.5),
          );
        }
        this.bodyContainer.add(
          createPixelText(this.scene, cx + 44, cy + 12, c.title, {
            size: 13,
            color: c.titleColor,
          }),
        );
        this.bodyContainer.add(
          createPixelText(this.scene, cx + 14, cy + 35, c.lines.join('\n'), {
            size: 11,
            color: THEME_HEX.textPrimary,
            wordWrapWidth: cardW - 28,
            lineSpacing: 4,
          }),
        );
      });
    } else {
      const leftW = 420;
      const rightW = pw - 56 - leftW;
      const panelH = 404;
      this.bodyContainer.add(
        new Panel(this.scene, px + 20, topY, leftW, panelH, {
          bgColor: THEME_NUM.bgMid,
          innerBorderColor: THEME_NUM.frostMain,
        }),
      );
      this.bodyContainer.add(
        createPixelText(this.scene, px + 36, topY + 12, '异常状态与 6 大核心引擎词条', {
          size: 14,
          color: THEME_HEX.frostBright,
        }),
      );
      const hasIcons = this.scene.textures.exists('status_icons');
      GLOSSARY_ENTRIES.forEach((g, idx) => {
        const gy = topY + 44 + idx * 59;
        if (hasIcons) {
          this.bodyContainer.add(
            this.scene.add
              .image(px + 44, gy + 14, 'status_icons', g.frame)
              .setScale(1.8)
              .setOrigin(0.5, 0.5),
          );
        }
        this.bodyContainer.add(
          createPixelText(this.scene, px + 66, gy, g.name, {
            size: 13,
            color: g.color,
          }),
        );
        this.bodyContainer.add(
          createPixelText(this.scene, px + 66, gy + 19, g.desc, {
            size: 11,
            color: THEME_HEX.textSecondary,
            wordWrapWidth: leftW - 78,
            lineSpacing: 2,
          }),
        );
      });

      const rx = px + 36 + leftW;
      this.bodyContainer.add(
        new Panel(this.scene, rx, topY, rightW, panelH, {
          bgColor: THEME_NUM.bgMid,
          innerBorderColor: THEME_NUM.emberOrange,
        }),
      );
      this.bodyContainer.add(
        createPixelText(this.scene, rx + 16, topY + 12, '操作与快捷键一览', {
          size: 14,
          color: THEME_HEX.emberYellow,
        }),
      );
      SHORTCUTS.forEach(([key, desc], idx) => {
        const sy = topY + 44 + idx * 43;
        this.bodyContainer.add(
          createPixelText(this.scene, rx + 16, sy, key, {
            size: 12,
            color: THEME_HEX.emberYellow,
          }),
        );
        this.bodyContainer.add(
          createPixelText(this.scene, rx + 16, sy + 18, desc, {
            size: 11,
            color: THEME_HEX.textPrimary,
            wordWrapWidth: rightW - 30,
          }),
        );
      });
    }
  }

  destroy(): void {
    this.scrollList?.destroy();
    this.scrollList = null;
    this.container.destroy(true);
  }
}
