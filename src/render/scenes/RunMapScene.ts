import Phaser from 'phaser';
import type { MapNode, NodeType, PendingNode } from '../../core/types';
import { getAppContext } from '../appContext';
import { isTouchPointer } from '../input/inputMode';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import {
  bindLayoutModeChange,
  enableFullUiScene,
  getUiMetrics,
  getUiPointerPos,
} from '../uiCamera';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { showFirstVisitHint } from '../ui/FirstVisitHint';
import { ScrollList } from '../ui/ScrollList';
import { Toast } from '../ui/Toast';
import { Tooltip } from '../ui/Tooltip';
import { TopBar } from '../ui/TopBar';

const NODE_ICON_FRAME: Readonly<Record<NodeType, number>> = {
  battle: 0,
  elite: 1,
  event: 2,
  rest: 3,
  shop: 4,
  treasure: 5,
  boss: 6,
};

const NODE_LABEL: Readonly<Record<NodeType, string>> = {
  battle: '普通战斗',
  elite: '精英战斗',
  event: '未知事件',
  rest: '灯塔篝火',
  shop: '雾中商栈',
  treasure: '远古宝箱',
  boss: '章节 Boss',
};

export class RunMapScene extends Phaser.Scene {
  private topBar: TopBar | null = null;
  private root: Phaser.GameObjects.Container | null = null;
  private scroll: ScrollList | null = null;
  private tooltip: Tooltip | null = null;
  private toastView: Toast | null = null;
  private hintBanner: Phaser.GameObjects.Container | null = null;
  private registeredNodeIds: string[] = [];

  constructor() {
    super({ key: 'RunMapScene' });
  }

  create(): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();

    if (!rm) {
      this.scene.start('MainMenuScene');
      return;
    }

    if (rm.isOver().over) {
      if (ctx.flow.can('RUN_WON')) ctx.flow.send('RUN_WON');
      this.scene.start('RunSummaryScene');
      return;
    }

    if (rm.run.pending && rm.run.pending.kind !== 'act4Choice') {
      this.routeToPending(rm.run.pending);
      return;
    }

    ctx.audio.playBgm('bgm_map');
    this.rebuildUi();

    if (rm.run.pending?.kind === 'act4Choice') {
      new ConfirmDialog(this, {
        title: '余烬之心已开启',
        message: '你已击退第三章守卫。是否踏入第四章「余烬之心」直面熄灯者？',
        confirmLabel: '进入第四章',
        cancelLabel: '结束远征',
        confirmId: 'act4.enter',
        cancelId: 'act4.end',
        onConfirm: () => {
          ctx.commitRun((m) => m.chooseAct4(true));
          this.scene.restart();
        },
        onCancel: () => {
          ctx.commitRun((m) => m.chooseAct4(false));
          if (ctx.flow.can('RUN_WON')) ctx.flow.send('RUN_WON');
          this.scene.start('RunSummaryScene');
        },
      });
    }

    bindLayoutModeChange(this, () => this.rebuildUi());

    this.events.once('shutdown', () => {
      this.clearUi();
    });
  }

  private clearUi(): void {
    const ctx = getAppContext(this);
    for (const id of this.registeredNodeIds) {
      ctx.buttons.delete(id);
    }
    this.registeredNodeIds = [];
    this.scroll?.destroy();
    this.scroll = null;
    this.root?.destroy(true);
    this.root = null;
    this.hintBanner?.destroy(true);
    this.hintBanner = null;
    this.topBar?.destroy();
    this.topBar = null;
    this.tooltip?.destroy();
    this.tooltip = null;
    this.toastView?.destroy();
    this.toastView = null;
  }

  private rebuildUi(): void {
    this.clearUi();
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm) return;
    const m = getUiMetrics(this);

    const root = this.add.container(0, 0);
    this.root = root;

    const padX = m.isPortrait ? 10 : 16;
    const mapTopOffset = m.isPortrait ? 44 : 36;
    const bgGfx = this.add.graphics();
    bgGfx.fillStyle(THEME_NUM.parchmentDark, 1);
    bgGfx.fillRect(padX, m.contentY + mapTopOffset, m.width - padX * 2, m.contentH - mapTopOffset - 8);
    bgGfx.fillStyle(THEME_NUM.parchmentMid, 0.65);
    bgGfx.fillRect(
      padX + 12,
      m.contentY + mapTopOffset + 10,
      m.width - (padX + 12) * 2,
      m.contentH - mapTopOffset - 28,
    );
    bgGfx.lineStyle(2, THEME_NUM.copperMid, 0.85);
    bgGfx.strokeRect(padX, m.contentY + mapTopOffset, m.width - padX * 2, m.contentH - mapTopOffset - 8);

    const cx = m.width - (m.isPortrait ? 72 : 104);
    const cy = m.contentY + m.contentH - 76;
    bgGfx.lineStyle(1, THEME_NUM.copperBright, 0.14);
    bgGfx.strokeCircle(cx, cy, 44);
    bgGfx.strokeCircle(cx, cy, 24);
    bgGfx.lineBetween(cx - 50, cy, cx + 50, cy);
    bgGfx.lineBetween(cx, cy - 50, cx, cy + 50);
    root.add(bgGfx);

    this.topBar = new TopBar(this);
    this.tooltip = new Tooltip(this);
    this.toastView = new Toast(this);
    this.hintBanner = showFirstVisitHint(
      this,
      'runmap',
      '航海图：上下滑动查看路线，从下往上逐层推进，顶部为本幕 Boss。',
      502,
    );

    const actDef = ctx.config.acts.find((a) => a.index === rm.run.act);
    root.add(
      createPixelText(
        this,
        m.isPortrait ? 12 : 20,
        m.contentY + (m.isPortrait ? 8 : 6),
        `第 ${rm.run.act} 章 · ${actDef?.name ?? ''}`,
        {
          size: m.isPortrait ? 17 : 20,
          color: THEME_HEX.emberYellow,
        },
      ),
    );

    const btnW = m.isPortrait ? 90 : 120;
    const btnH = m.isPortrait ? 32 : 28;
    root.add(
      new Button(this, m.width - btnW - (m.isPortrait ? 10 : 16), m.contentY + 4, {
        id: 'map.abandon',
        label: '放弃远征',
        width: btnW,
        height: btnH,
        fontSize: 10,
        variant: 'danger',
        onClick: () => {
          new ConfirmDialog(this, {
            title: '放弃远征',
            message: '确定放弃当前远征并进入结算吗？',
            onConfirm: () => {
              ctx.commitRun((rm2) => rm2.abandon());
              if (ctx.flow.can('ABANDON')) ctx.flow.send('ABANDON');
              this.scene.start('RunSummaryScene');
            },
          });
        },
      }),
    );

    root.add(
      new Button(this, m.width - btnW * 2 - (m.isPortrait ? 18 : 28), m.contentY + 4, {
        id: 'map.quitMenu',
        label: '主菜单',
        width: btnW,
        height: btnH,
        fontSize: 10,
        variant: 'secondary',
        onClick: () => {
          if (ctx.flow.can('QUIT_TO_MENU')) ctx.flow.send('QUIT_TO_MENU');
          this.scene.start('MainMenuScene');
        },
      }),
    );

    this.renderMapGraph();
  }

  private renderMapGraph(): void {
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm) return;
    const m = getUiMetrics(this);

    const nodes = rm.run.map.nodes;
    const availSet = new Set(rm.availableNodes().map((n) => n.id));
    const visitedSet = new Set(rm.run.visited);

    const maxFloor = nodes.reduce((acc, n) => Math.max(acc, n.floor), 0);
    const floorStep = m.isPortrait ? 80 : maxFloor <= 6 ? 60 : 68;
    const padTop = m.isPortrait ? 48 : maxFloor <= 6 ? 34 : 48;
    const padBot = m.isPortrait ? 64 : maxFloor <= 6 ? 40 : 56;
    const totalH = padTop + maxFloor * floorStep + padBot;
    const listX = m.isPortrait ? 12 : 20;
    const listY = m.contentY + (m.isPortrait ? 46 : 40);
    const viewW = m.width - listX * 2;
    const viewH = m.height - listY - 10;

    this.scroll = new ScrollList(this, listX, listY, viewW, viewH);

    const maxCol = nodes.reduce((acc, n) => Math.max(acc, n.col), 0);
    const posOf = (n: MapNode): { x: number; y: number } => {
      let x: number;
      if (rm.run.act === 4 || maxCol === 0) {
        x = Math.round((viewW - 32) / 2);
      } else if (m.isPortrait) {
        const leftMargin = 54;
        const usableW = Math.max(120, viewW - 36 - leftMargin - 28);
        const colStep = Math.min(68, Math.floor(usableW / Math.max(1, maxCol)));
        x = Math.round(leftMargin + n.col * colStep);
      } else {
        x = Math.round(92 + n.col * 112);
      }
      const y = padTop + (maxFloor - n.floor) * floorStep;
      return { x, y };
    };

    const edgeGfx = this.add.graphics();
    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const n of nodes) {
      const from = posOf(n);
      for (const nextId of n.next) {
        const target = byId.get(nextId);
        if (!target) continue;
        const to = posOf(target);
        const bothVisited = visitedSet.has(n.id) && visitedSet.has(target.id);
        const toAvail = visitedSet.has(n.id) && availSet.has(target.id);

        if (bothVisited || toAvail) {
          edgeGfx.lineStyle(
            toAvail ? 2 : 1.5,
            toAvail ? THEME_NUM.emberOrange : THEME_NUM.copperBright,
            toAvail ? 0.95 : 0.78,
          );
          edgeGfx.beginPath();
          edgeGfx.moveTo(from.x, from.y);
          edgeGfx.lineTo(to.x, to.y);
          edgeGfx.strokePath();
        } else {
          const dist = Math.hypot(to.x - from.x, to.y - from.y);
          const steps = Math.max(2, Math.floor(dist / 8));
          edgeGfx.lineStyle(1, THEME_NUM.copperMid, 0.52);
          for (let s = 0; s < steps; s++) {
            const t0 = s / steps;
            const t1 = Math.min(1, (s + 0.55) / steps);
            edgeGfx.beginPath();
            edgeGfx.moveTo(from.x + (to.x - from.x) * t0, from.y + (to.y - from.y) * t0);
            edgeGfx.lineTo(from.x + (to.x - from.x) * t1, from.y + (to.y - from.y) * t1);
            edgeGfx.strokePath();
          }
        }
      }
    }
    this.scroll.content.add(edgeGfx);

    const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
    const tickGfx = this.add.graphics();
    tickGfx.lineStyle(1, THEME_NUM.copperMid, 0.4);
    for (let f = 0; f <= maxFloor; f++) {
      const fy = padTop + (maxFloor - f) * floorStep;
      const tickX = m.isPortrait ? 28 : 40;
      tickGfx.lineBetween(tickX, fy, tickX + 8, fy);
      this.scroll.content.add(
        createPixelText(this, m.isPortrait ? 6 : 12, fy - 7, roman[f] ?? `${f + 1}`, {
          size: 10,
          color: THEME_HEX.textMuted,
          stroke: false,
        }),
      );
    }
    this.scroll.content.add(tickGfx);

    for (const n of nodes) {
      const p = posOf(n);
      const isAvail = availSet.has(n.id);
      const isVisited = visitedSet.has(n.id);
      const frame = isVisited ? 7 : NODE_ICON_FRAME[n.type];

      if (isAvail) {
        const halo = this.add.circle(p.x, p.y, 26, THEME_NUM.emberOrange, 0.22);
        const ring = this.add.graphics();
        ring.lineStyle(2, THEME_NUM.emberYellow, 0.95);
        ring.strokeCircle(p.x, p.y, 22);
        this.scroll.content.add([halo, ring]);
        this.tweens.add({
          targets: halo,
          scaleX: 1.25,
          scaleY: 1.25,
          alpha: 0.08,
          duration: 750,
          yoyo: true,
          repeat: -1,
        });
      }

      const img = this.add.image(p.x, p.y, 'node_icons', frame).setOrigin(0.5, 0.5);
      if (n.type === 'boss') {
        img.setScale(2.8);
      } else if (n.type === 'elite') {
        img.setScale(2.3);
      } else {
        img.setScale(2.1);
      }
      if (!isAvail && !isVisited) {
        img.setAlpha(0.45);
      }

      if (isAvail) {
        this.tweens.add({
          targets: img,
          y: p.y - 4,
          duration: 500,
          yoyo: true,
          repeat: -1,
        });
      }

      const bmDef = n.battleModifierId ? ctx.config.battleModifiers.get(n.battleModifierId) : undefined;
      if (bmDef && !isVisited) {
        const pip = this.add.circle(p.x + 14, p.y - 14, 5, THEME_NUM.hexMain, 0.95);
        this.scroll.content.add(pip);
      }

      // Generous circular/box tap area around each node so thumbs hit cleanly without stealing drags
      const hitRadius = isAvail ? 26 : 18;
      const hit = this.add
        .rectangle(p.x, p.y, hitRadius * 2, hitRadius * 2, 0x000000, 0)
        .setInteractive({ useHandCursor: isAvail });

      hit.on('pointerover', (ptr: Phaser.Input.Pointer) => {
        if (isTouchPointer(ptr)) return;
        const pt = getUiPointerPos(this, ptr);
        if (!this.scroll?.isPointInside(pt.x, pt.y)) return;
        const baseDesc = isVisited ? '已访问' : isAvail ? '点击前往' : '尚未抵达';
        const modDesc = bmDef ? `\n雾潮修正【${bmDef.name}】:${bmDef.description}` : '';
        this.tooltip?.show(
          pt.x,
          pt.y,
          `${NODE_LABEL[n.type]} (第${n.floor + 1}层)`,
          `${baseDesc}${modDesc}`,
        );
      });
      hit.on('pointerout', () => this.tooltip?.hide());

      if (isAvail) {
        const enterAction = (): void => this.enterMapNode(n.id);
        let downPt: { x: number; y: number } | null = null;
        hit.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
          const pt = getUiPointerPos(this, ptr);
          if (!this.scroll?.isPointInside(pt.x, pt.y)) return;
          if (!isTouchPointer(ptr)) {
            enterAction();
            return;
          }
          downPt = pt;
        });
        hit.on('pointerup', (ptr: Phaser.Input.Pointer) => {
          if (!downPt) return;
          const pt = getUiPointerPos(this, ptr);
          const dist = Math.hypot(pt.x - downPt.x, pt.y - downPt.y);
          downPt = null;
          if (dist > 10 || this.scroll?.wasRecentlyDragged()) return;
          if (!this.scroll?.isPointInside(pt.x, pt.y)) return;
          enterAction();
        });
        const btnId = `map.node.${n.id}`;
        ctx.buttons.set(btnId, enterAction);
        this.registeredNodeIds.push(btnId);
      } else {
        // Touch tap on unvisited/visited nodes shows node tooltip cleanly
        let downPt: { x: number; y: number } | null = null;
        hit.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
          if (!isTouchPointer(ptr)) return;
          const pt = getUiPointerPos(this, ptr);
          if (!this.scroll?.isPointInside(pt.x, pt.y)) return;
          downPt = pt;
        });
        hit.on('pointerup', (ptr: Phaser.Input.Pointer) => {
          if (!downPt) return;
          const pt = getUiPointerPos(this, ptr);
          const dist = Math.hypot(pt.x - downPt.x, pt.y - downPt.y);
          downPt = null;
          if (dist > 10 || this.scroll?.wasRecentlyDragged()) return;
          const baseDesc = isVisited ? '已访问' : '尚未抵达';
          const modDesc = bmDef ? `\n雾潮修正【${bmDef.name}】:${bmDef.description}` : '';
          this.tooltip?.show(
            pt.x,
            pt.y,
            `${NODE_LABEL[n.type]} (第${n.floor + 1}层)`,
            `${baseDesc}${modDesc}`,
          );
        });
      }

      this.scroll.content.add([img, hit]);
    }

    this.scroll.setContentHeight(totalH);

    const curNode = rm.run.position ? byId.get(rm.run.position) : null;
    const curFloor = curNode ? curNode.floor : 0;
    const focusY = padTop + (maxFloor - curFloor) * floorStep - viewH * 0.65;
    this.scroll.setScroll(Math.max(0, focusY));
  }

  private enterMapNode(nodeId: string): void {
    const ctx = getAppContext(this);
    let entered: PendingNode | null = null;
    ctx.commitRun((rm) => {
      const res = rm.enterNode(nodeId);
      if (res.ok) entered = res.pending;
    });
    if (!entered) return;
    ctx.audio.playSfx('sfx_map_step');
    this.routeToPending(entered);
  }

  private routeToPending(pending: PendingNode): void {
    const ctx = getAppContext(this);
    switch (pending.kind) {
      case 'battle':
        if (ctx.flow.can('ENTER_BATTLE')) ctx.flow.send('ENTER_BATTLE');
        this.scene.start('BattleScene', {});
        break;
      case 'reward':
        if (ctx.flow.can('ENTER_REWARD')) ctx.flow.send('ENTER_REWARD');
        this.scene.start('RewardScene');
        break;
      case 'shop':
        if (ctx.flow.can('ENTER_SHOP')) ctx.flow.send('ENTER_SHOP');
        this.scene.start('ShopScene');
        break;
      case 'event':
        if (ctx.flow.can('ENTER_EVENT')) ctx.flow.send('ENTER_EVENT');
        this.scene.start('EventScene');
        break;
      case 'rest':
        if (ctx.flow.can('ENTER_REST')) ctx.flow.send('ENTER_REST');
        this.scene.start('RestScene');
        break;
      case 'treasure':
        if (ctx.flow.can('ENTER_TREASURE')) ctx.flow.send('ENTER_TREASURE');
        this.scene.start('TreasureScene');
        break;
      case 'act4Choice':
        break;
    }
  }
}
