import Phaser from 'phaser';
import { resolveCard } from '../../core/config/loadConfig';
import { buildPrologueBattleInit } from '../../core/meta/battleInit';
import { recordEnemySeen } from '../../core/meta/codex';
import { BattleSim } from '../../core/sim/battleSim';
import { angleDeg10Between, getPosLight } from '../../core/sim/light';
import type {
  BattleOutcome,
  BattlePhase,
  CommandErrorCode,
  EnemyState,
  RelicId,
  SimEvent,
  StructureState,
} from '../../core/types';
import { getAppContext } from '../appContext';
import type { BgmKey } from '../assets/manifest';
import { ConsumableBar } from '../battle/consumableBar';
import { formatEnemyTooltip } from '../battle/enemyLabels';
import { EnemyView } from '../battle/enemyView';
import {
  createEventMapperThrottle,
  mapSimEventsToFeedback,
} from '../battle/eventMapper';
import { HandView } from '../battle/handView';
import { HudView } from '../battle/hudView';
import { MapView } from '../battle/mapView';
import { PauseOverlay } from '../battle/pauseOverlay';
import { SimLoop } from '../battle/simLoop';
import { StructureView } from '../battle/structureView';
import { TargetingController } from '../battle/targeting';
import { TowerPanel } from '../battle/towerPanel';
import { TowerView } from '../battle/towerView';
import { TutorialCoach } from '../battle/tutorialCoach';
import { FxDirector } from '../fx/fxDirector';
import { AtmosphericLighting } from '../fx/lighting';
import { BattleGamepadController } from '../input/gamepad';
import {
  attachGlobalInputModeDetector,
  isTouchInputMode,
  isTouchPointer,
  subscribeInputMode,
} from '../input/inputMode';
import {
  DEPTH,
  MAP_H,
  MAP_W,
  MAP_X,
  MAP_Y,
  TILE,
  UI_HUD_INFO_H,
  UI_HUD_INFO_Y,
  UI_PANEL_W,
  UI_PANEL_X,
} from '../layout';
import { createPixelText } from '../text';
import { trackEvent } from '../telemetry';
import { THEME_HEX, THEME_NUM } from '../theme';
import {
  addToUiLayer,
  bindLayoutModeChange,
  getBattleWorldPointerPos,
  getUiMetrics,
  getUiPointerPos,
  isPortraitLayout,
  setupBattleUiCamera,
  worldToSceneUi,
} from '../uiCamera';
import { PORTRAIT_MAP_UI_Y } from '../viewport';
import { Button } from '../ui/Button';
import { buildCardTooltipText } from '../ui/CardView';
import { DeckViewer } from '../ui/DeckViewer';
import { GuideOverlay } from '../ui/GuideOverlay';
import { Panel } from '../ui/Panel';
import { Toast } from '../ui/Toast';
import { Tooltip } from '../ui/Tooltip';

const ERROR_MESSAGES: Readonly<Record<CommandErrorCode, string>> = {
  WRONG_PHASE: '当前阶段不可执行',
  INVALID_HAND_INDEX: '无效手牌索引',
  INVALID_SLOT: '无效秘药槽位',
  NOT_ENOUGH_ENERGY: '能量不足',
  NOT_ENOUGH_SUPPLIES: '物资不足',
  INVALID_TARGET: '无效目标',
  TILE_NOT_BUILDABLE: '此格不可建塔',
  TILE_NOT_PATH: '仅可放置在路径上',
  TILE_OCCUPIED: '此格已被占用',
  TILE_DARK: '此格在暗雾中，需先照亮',
  TOWER_NOT_FOUND: '未找到防御塔',
  MAX_LEVEL: '塔已满级',
  BOOST_LIMIT: '强化已达上限',
  NO_ENEMY_IN_RANGE: '范围内无敌人',
  NO_CHARGE: '充能不足',
  CANNOT_CALL_EARLY: '当前尚不可提前召波',
  UNPLAYABLE: '此牌无法打出',
  NO_CARDS_TO_CYCLE: '牌堆已空，无可换之牌',
};

export interface BattleSceneData {
  prologueIndex?: number;
}

export class BattleScene extends Phaser.Scene {
  private sim!: BattleSim;
  private simLoop!: SimLoop;
  private mapView!: MapView;
  private towerView!: TowerView;
  private structureView!: StructureView;
  private enemyView!: EnemyView;
  private hudView!: HudView;
  private handView!: HandView;
  private targeting!: TargetingController;
  private consumableBar!: ConsumableBar;
  private towerPanel!: TowerPanel;
  private fxDirector!: FxDirector;
  private lighting!: AtmosphericLighting;
  private tooltip!: Tooltip;
  private toastView!: Toast;
  private gamepad: BattleGamepadController | null = null;
  private trailerMode = false;

  private pauseOverlay: PauseOverlay | null = null;
  private deckViewer: DeckViewer | null = null;
  private guideOverlay: GuideOverlay | null = null;
  private tacticalPaused = false;
  private pinnedEnemyUid: number | null = null;
  private lastPinnedTipSig = '';
  private suppressMapClickMs = -1;
  private beamDragStart: { x: number; y: number } | null = null;
  private tutorialBanner: Phaser.GameObjects.Container | null = null;
  private tutorialHeader: Phaser.GameObjects.Text | null = null;
  private tutorialChecklistItems: Phaser.GameObjects.Text[] = [];
  private tutorialCoach: TutorialCoach | null = null;
  private touchBeamControls: Phaser.GameObjects.Container | null = null;
  private selectedInfoBanner: Phaser.GameObjects.Container | null = null;
  private selectedInfoSig = '';
  private unsubscribeInputMode: (() => void) | null = null;
  private battleRelicIds: RelicId[] = [];
  private battleShowCharge = false;
  private tutorialCurrentStep = 0;
  private lastTutorialStr = '';
  private prologueInitialBeamDeg10 = 0;
  private prologueBeamMoved = false;
  private prologueComboDone = false;
  private prologueLv3Done = false;
  private prologueComboSlowmoTriggered = false;
  private prologueComboSlowmoMs = 0;
  private slowmoOn = false;
  private lastBeamSfxDeg10 = 0;
  private lastBeamSfxMs = 0;
  private readonly prologueChilledUids = new Set<number>();
  private tacticalPauseBanner: Phaser.GameObjects.Container | null = null;
  private aimGesture: 'none' | 'dragFromHand' | 'touchHoldMap' = 'none';
  private draggingBeam = false;
  private hoverSpecialTile = false;

  private readonly throttle = createEventMapperThrottle();
  private lastPhase: BattlePhase = 'build';
  private battleEndedHandled = false;
  private prologueIndex: number | null = null;
  private keyHandler: ((ev: KeyboardEvent) => void) | null = null;
  private blurHandler: (() => void) | null = null;

  constructor() {
    super({ key: 'BattleScene' });
  }

  create(data?: BattleSceneData): void {
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    this.battleEndedHandled = false;
    this.pauseOverlay = null;
    this.deckViewer = null;
    this.tacticalPaused = false;
    this.pinnedEnemyUid = null;
    this.lastPinnedTipSig = '';
    this.suppressMapClickMs = -1;
    this.beamDragStart = null;
    this.draggingBeam = false;
    this.aimGesture = 'none';
    this.selectedInfoBanner = null;
    this.selectedInfoSig = '';
    attachGlobalInputModeDetector();
    this.prologueIndex =
      typeof data?.prologueIndex === 'number' ? data.prologueIndex : null;

    let relicIds: RelicId[] = [];
    let showCharge = false;
    let act = 1;
    let bgm: BgmKey = 'bgm_act1';

    if (this.prologueIndex !== null) {
      const init = buildPrologueBattleInit(ctx.config, this.prologueIndex);
      this.sim = new BattleSim(ctx.config, init);
      this.prologueInitialBeamDeg10 = this.sim.state.light.beamTargetDeg10;
      this.prologueBeamMoved = false;
      this.prologueComboDone = false;
      this.prologueLv3Done = false;
      this.prologueComboSlowmoTriggered = false;
      this.prologueComboSlowmoMs = 0;
      this.prologueChilledUids.clear();
      this.tutorialCurrentStep = 0;
      this.lastTutorialStr = '';
      bgm = 'bgm_act1';
    } else {
      const rm = ctx.runManager();
      if (!rm || rm.run.pending?.kind !== 'battle') {
        this.scene.start('RunMapScene');
        return;
      }
      const init = rm.buildBattleInit();
      const cp = rm.run.pending.checkpoint;
      this.sim = cp
        ? BattleSim.fromCheckpoint(ctx.config, init, cp)
        : new BattleSim(ctx.config, init);

      if (!cp && this.sim.state.phase === 'build') {
        ctx.commitRun((m) => m.saveBattleCheckpoint(this.sim.toCheckpoint()));
      }

      relicIds = rm.run.relics.map((r) => r.id);
      const kDef = ctx.config.keepers.get(rm.run.keeper);
      showCharge = Boolean(kDef?.showCharge);
      act = rm.run.act;

      if (act === 4 && init.nodeType === 'boss') {
        bgm = 'bgm_final';
      } else if (init.nodeType === 'boss') {
        bgm = 'bgm_boss';
      } else if (act === 4) {
        bgm = 'bgm_act4';
      } else {
        const actDef = ctx.config.acts.find((a) => a.index === act);
        bgm = (actDef?.bgm as BgmKey | undefined) ?? 'bgm_act1';
      }
    }

    this.battleRelicIds = relicIds;
    this.battleShowCharge = showCharge;
    ctx.audio.playBgm(bgm);
    ctx.audio.setAmbienceAct(act);
    ctx.audio.setCombatState(this.sim.state.phase === 'wave', false);
    setupBattleUiCamera(this);

    // CR-11: ?trailer=1 clean HUD-free showcase mode
    this.trailerMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('trailer') === '1';

    this.simLoop = new SimLoop(this.sim, (events) => this.handleSimEvents(events));
    this.simLoop.speed = ctx.profile.settings.defaultSpeed;

    this.mapView = new MapView(this, this.sim.map, act, this.prologueIndex !== null);
    this.towerView = new TowerView(this, ctx.config, (uid) => {
      // Targeting commits exclusively in scene pointer handlers to avoid double-dispatch
      if (this.targeting.current) return;
      this.suppressMapClickMs = this.time.now;
      this.clearPinnedEnemy();
      this.towerPanel.setSelected(uid);
      this.towerView.setSelected(uid);
    });
    this.structureView = new StructureView(this, ctx.config, (s, wx, wy) =>
      this.onHoverStructure(s, wx, wy),
    );
    this.enemyView = new EnemyView(
      this,
      ctx.config,
      (e, wx, wy) => this.onHoverEnemy(e, wx, wy),
      (e, wx, wy) => this.onTapEnemy(e, wx, wy),
    );
    this.lighting = new AtmosphericLighting(
      this,
      ctx.config,
      this.sim.map.core.col,
      this.sim.map.core.row,
      this.prologueIndex !== null ? 1 : act,
      this.sim.map,
    );

    this.buildResponsiveUi();

    this.fxDirector = new FxDirector({
      scene: this,
      config: ctx.config,
      getSettings: () => ctx.profile.settings,
      simLoop: this.simLoop,
      mapView: this.mapView,
      towerView: this.towerView,
      structureView: this.structureView,
      enemyView: this.enemyView,
      hudView: this.hudView,
      lighting: this.lighting,
    });

    bindLayoutModeChange(this, () => this.rebuildResponsiveUi());

    // CR-09: HTML5 Gamepad virtual cursor & combat shortcut controller
    this.gamepad = new BattleGamepadController(this, {
      onMoveCursor: (wx, wy) => {
        if (this.targeting.current) {
          this.targeting.updatePreview(wx, wy, this.sim);
        }
      },
      onConfirm: (wx, wy) => {
        if (this.targeting.current) {
          const tgt = this.targeting.screenToMapTarget(wx, wy, this.sim);
          if (tgt) this.commitTargeting(tgt);
        }
      },
      onCancel: () => this.cancelTargeting(),
      onRotateBeam: (deltaDeg10) => {
        this.sim.dispatch({
          type: 'aimBeam',
          targetAngleDeg10: this.sim.state.light.beamTargetDeg10 + deltaDeg10,
        });
      },
      onStartOrPause: () => {
        if (this.sim.state.phase === 'wave') this.toggleTacticalPause();
        else this.tryStartWave();
      },
      onCycleSpeed: () => this.cycleSpeed(),
    });

    // Pointer interaction for targeting, touch-hold fine tuning, drag-to-play & beam steering
    this.input.mouse?.disableContextMenu();
    this.input.on('pointermove', (ptr: Phaser.Input.Pointer) => {
      if (this.pauseOverlay || this.deckViewer || this.guideOverlay) return;
      if (this.beamDragStart && ptr.isDown) {
        const uiPt = getUiPointerPos(this, ptr);
        if (
          !this.draggingBeam &&
          Math.hypot(uiPt.x - this.beamDragStart.x, uiPt.y - this.beamDragStart.y) > 10
        ) {
          this.draggingBeam = true;
          if (this.hoverSpecialTile) {
            this.tooltip.hide();
            this.hoverSpecialTile = false;
          }
        }
        if (this.draggingBeam) {
          const wpt = ptr.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
          const tx = (wpt.x - MAP_X) / TILE;
          const ty = (wpt.y - MAP_Y) / TILE;
          const coreX = this.sim.map.core.col + 0.5;
          const coreY = this.sim.map.core.row + 0.5;
          this.sim.dispatch({
            type: 'aimBeam',
            targetAngleDeg10: angleDeg10Between(coreX, coreY, tx, ty),
          });
        }
        return;
      }

      const worldPt = getBattleWorldPointerPos(this, ptr);
      if (this.targeting.current) {
        if (this.hoverSpecialTile) {
          this.tooltip.hide();
          this.hoverSpecialTile = false;
        }
        if (!worldPt) {
          this.targeting.updatePreview(-100, -100, this.sim, false);
          return;
        }
        const useTouchOffset = this.aimGesture === 'dragFromHand' && isTouchPointer(ptr);
        this.targeting.updatePreview(worldPt.x, worldPt.y, this.sim, useTouchOffset);
        return;
      }

      if (isTouchPointer(ptr)) return;

      if (
        worldPt &&
        worldPt.x >= MAP_X &&
        worldPt.x < MAP_X + MAP_W &&
        worldPt.y >= MAP_Y &&
        worldPt.y < MAP_Y + MAP_H
      ) {
        this.tryShowSpecialTileTooltip(worldPt.x, worldPt.y);
      } else if (this.hoverSpecialTile) {
        this.tooltip.hide();
        this.hoverSpecialTile = false;
      }
    });

    this.input.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      const worldPt = getBattleWorldPointerPos(this, ptr);
      if (this.aimGesture === 'dragFromHand' && this.targeting.current) {
        if (worldPt) {
          const target = this.targeting.screenToMapTarget(
            worldPt.x,
            worldPt.y,
            this.sim,
            isTouchPointer(ptr),
          );
          if (target) {
            this.commitTargeting(target);
          }
        }
      } else if (this.aimGesture === 'touchHoldMap' && this.targeting.current) {
        if (worldPt) {
          // 0-offset exact placement on release after touch-hold fine-tuning
          const target = this.targeting.screenToMapTarget(worldPt.x, worldPt.y, this.sim, false);
          if (target) {
            this.commitTargeting(target);
          }
        } else {
          this.targeting.updatePreview(-100, -100, this.sim, false);
        }
      }
      this.aimGesture = 'none';
      this.beamDragStart = null;
      this.draggingBeam = false;
    });

    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      if (this.pauseOverlay || this.deckViewer || this.guideOverlay) return;
      if (this.suppressMapClickMs === this.time.now) {
        return;
      }
      if (ptr.rightButtonDown()) {
        this.aimGesture = 'none';
        this.beamDragStart = null;
        this.draggingBeam = false;
        this.cancelTargeting();
        return;
      }

      const worldPt = getBattleWorldPointerPos(this, ptr);
      if (!worldPt) {
        return;
      }
      if (
        worldPt.x < MAP_X ||
        worldPt.x >= MAP_X + MAP_W ||
        worldPt.y < MAP_Y ||
        worldPt.y >= MAP_Y + MAP_H
      ) {
        return;
      }

      if (this.targeting.current) {
        if (isTouchPointer(ptr)) {
          // Touch two-step placement: touch down previews at exact 0-offset; drag to refine, release to commit
          this.aimGesture = 'touchHoldMap';
          this.targeting.updatePreview(worldPt.x, worldPt.y, this.sim, false);
        } else {
          const target = this.targeting.screenToMapTarget(worldPt.x, worldPt.y, this.sim, false);
          if (target) {
            this.commitTargeting(target);
          }
        }
        return;
      }

      // Tapping empty map space deselects tower / pinned enemy; dragging >10 UI px steers lighthouse beam
      const col = Math.floor((worldPt.x - MAP_X) / TILE);
      const row = Math.floor((worldPt.y - MAP_Y) / TILE);
      const clickedTower = this.sim.state.towers.find(
        (tw) => tw.tile.col === col && tw.tile.row === row,
      );
      if (clickedTower) {
        this.clearPinnedEnemy();
        this.towerPanel.setSelected(clickedTower.uid);
        this.towerView.setSelected(clickedTower.uid);
      } else {
        if (this.towerPanel.getSelected() !== null) {
          this.towerPanel.setSelected(null);
          this.towerView.setSelected(null);
        }
        this.clearPinnedEnemy();
        this.beamDragStart = getUiPointerPos(this, ptr);
        this.draggingBeam = false;
        if (isTouchPointer(ptr)) {
          if (!this.tryShowSpecialTileTooltip(worldPt.x, worldPt.y) && this.hoverSpecialTile) {
            this.tooltip.hide();
            this.hoverSpecialTile = false;
          }
        }
      }
    });

    // Keyboard shortcuts
    this.keyHandler = (ev: KeyboardEvent): void => this.onKeyDown(ev);
    window.addEventListener('keydown', this.keyHandler);

    // Auto-pause on blur
    this.blurHandler = (): void => {
      if (this.sim.state.phase === 'wave' && !this.simLoop.paused && !this.battleEndedHandled) {
        this.openPause();
      }
    };
    window.addEventListener('blur', this.blurHandler);

    // Expose debug bridge
    ctx.activeBattle = {
      getSim: () => this.sim,
      setSpeed: (s) => {
        this.simLoop.speed = s;
      },
      getTimeScale: () => this.simLoop.timeScale,
      isPaused: () => this.simLoop.paused,
      debugWinBattle: () => this.forceDebugWin(),
    };

    this.lastPhase = this.sim.state.phase;
    this.slowmoOn = false;
    this.lastBeamSfxDeg10 = this.sim.state.light.beamTargetDeg10;
    this.syncAllViews();

    this.events.once('shutdown', () => {
      this.sys.settings.data = {};
      ctx.audio.setSlowMo(false);
      ctx.audio.setCombatState(false, false);
      ctx.activeBattle = null;
      if (this.keyHandler) {
        window.removeEventListener('keydown', this.keyHandler);
        this.keyHandler = null;
      }
      if (this.blurHandler) {
        window.removeEventListener('blur', this.blurHandler);
        this.blurHandler = null;
      }
      this.destroyResponsiveUi();
      this.enemyView.destroy();
      this.structureView.destroy();
      this.towerView.destroy();
      this.mapView.destroy();
      this.lighting.destroy();
      this.fxDirector.destroy();
      this.gamepad?.destroy();
      this.gamepad = null;
    });
  }

  override update(_time: number, delta: number): void {
    if (this.battleEndedHandled) return;
    this.gamepad?.update(delta);
    if (this.prologueComboSlowmoMs > 0 && !this.simLoop.paused && !this.targeting.current) {
      this.prologueComboSlowmoMs = Math.max(0, this.prologueComboSlowmoMs - delta);
      if (this.prologueComboSlowmoMs === 0) {
        this.updateTargetingTimeScale();
      }
    }
    this.simLoop.update(delta);
    this.mapView.update(delta);
    this.lighting.update(delta, this.sim.state.towers, this.sim.state.light);
    this.fxDirector.update(delta);
    this.checkPhaseTransition();
    this.syncAllViews();
    this.updateBeamSfx();
    if (this.tutorialCoach) {
      const targetHandIdx =
        this.targeting.current?.kind === 'card' ? this.targeting.current.handIndex : null;
      const targetingCardId =
        targetHandIdx !== null
          ? (this.sim.state.deck.hand[targetHandIdx]?.replace(/\+$/, '') ?? null)
          : null;
      this.tutorialCoach.update(delta, {
        sim: this.sim,
        stepIndex: this.tutorialCurrentStep,
        targetingCardId,
        handView: this.handView,
        hudView: this.hudView,
        towerPanel: this.towerPanel,
        pausedByOverlay: this.guideOverlay !== null || this.pauseOverlay !== null,
      });
    }

    const out = this.sim.outcome();
    if (out) {
      this.finishBattle(out);
    }
  }

  /** Soft low hum while the player steers the lighthouse beam (rate-limited). */
  private updateBeamSfx(): void {
    const target = this.sim.state.light.beamTargetDeg10;
    if (target === this.lastBeamSfxDeg10) return;
    this.lastBeamSfxDeg10 = target;
    const now = this.time.now;
    if (now - this.lastBeamSfxMs < 150) return;
    this.lastBeamSfxMs = now;
    getAppContext(this).audio.playSfx('sfx_beam_turn');
  }

  private buildResponsiveUi(): void {
    const ctx = getAppContext(this);
    this.tooltip = new Tooltip(this);
    this.toastView = addToUiLayer(this, new Toast(this));

    this.hudView = new HudView(
      this,
      ctx.config,
      this.battleRelicIds,
      this.battleShowCharge,
      this.tooltip,
      {
        onStartWave: () => this.tryStartWave(),
        onToggleSpeed: () => this.cycleSpeed(),
        onTogglePause: () => this.toggleTacticalPause(),
        onOpenDeck: () => this.toggleDeckViewer(),
        onOpenGuide: () => this.toggleGuideOverlay(),
        onOpenMenu: () => this.openPause(),
        onSortHand: () => this.onSortHandClicked(),
        onNudgeBeam: (deltaDeg10) => this.nudgeBeam(deltaDeg10),
        onCycleSelected: () => {
          if (this.targeting.current?.kind === 'card') {
            this.onCycleCard(this.targeting.current.handIndex, false);
          }
        },
      },
    );
    this.handView = new HandView(
      this,
      ctx.config,
      this.tooltip,
      (idx) => this.onCardClicked(idx),
      (idx) => this.onCycleCard(idx, true),
    );
    this.targeting = new TargetingController(this, ctx.config);
    this.consumableBar = new ConsumableBar(this, ctx.config, this.tooltip, (slot) =>
      this.onConsumableClicked(slot),
    );
    this.towerPanel = new TowerPanel(
      this,
      ctx.config,
      {
        onUpgrade: (uid, branch) =>
          this.dispatchCommand({ type: 'upgradeTower', uid, ...(branch ? { branch } : {}) }),
        onSell: (uid) => this.dispatchCommand({ type: 'sellTower', uid }),
        onCycleTargetMode: (uid, mode) =>
          this.dispatchCommand({ type: 'setTowerTargetMode', uid, mode }),
      },
      this.tooltip,
    );

    if (this.prologueIndex !== null) {
      this.setupTutorialBanner();
    }
    this.setupTacticalPauseBanner();
    this.createTouchBeamControls();

    if (this.trailerMode) {
      this.tacticalPauseBanner?.setVisible(false);
    }
  }

  private destroyResponsiveUi(): void {
    this.pauseOverlay?.destroy();
    this.pauseOverlay = null;
    this.deckViewer?.destroy();
    this.deckViewer = null;
    this.guideOverlay?.destroy();
    this.guideOverlay = null;
    this.selectedInfoBanner?.destroy(true);
    this.selectedInfoBanner = null;
    this.selectedInfoSig = '';
    this.tutorialBanner?.destroy(true);
    this.tutorialBanner = null;
    this.tutorialHeader = null;
    this.tutorialChecklistItems = [];
    this.lastTutorialStr = '';
    this.tutorialCoach?.destroy();
    this.tutorialCoach = null;
    this.unsubscribeInputMode?.();
    this.unsubscribeInputMode = null;
    this.touchBeamControls?.destroy(true);
    this.touchBeamControls = null;
    this.tacticalPauseBanner?.destroy(true);
    this.tacticalPauseBanner = null;
    this.targeting?.destroy();
    this.handView?.destroy();
    this.consumableBar?.destroy();
    this.towerPanel?.destroy();
    this.hudView?.destroy();
    this.tooltip?.destroy();
    this.toastView?.destroy();
  }

  /** Live portrait <-> landscape reflow without losing active BattleSim wave/tower state! */
  private rebuildResponsiveUi(): void {
    if (this.battleEndedHandled || !this.sim) return;
    const prevTower = this.towerPanel?.getSelected() ?? null;
    const wasPauseOpen = this.pauseOverlay !== null;
    const wasGuideOpen = this.guideOverlay !== null;
    const wasDeckOpen = this.deckViewer !== null;
    this.aimGesture = 'none';
    this.beamDragStart = null;
    this.draggingBeam = false;
    this.clearPinnedEnemy();

    this.destroyResponsiveUi();
    this.buildResponsiveUi();
    this.fxDirector?.setHudView(this.hudView);

    if (prevTower !== null) {
      this.towerPanel.setSelected(prevTower);
      this.towerView.setSelected(prevTower);
    }
    if (wasPauseOpen) this.openPause();
    else if (wasGuideOpen) this.toggleGuideOverlay();
    else if (wasDeckOpen) this.toggleDeckViewer();
    else this.syncPauseState();

    this.syncAllViews();
  }

  private tryShowSpecialTileTooltip(wx: number, wy: number): boolean {
    const tile = {
      col: Math.floor((wx - MAP_X) / TILE),
      row: Math.floor((wy - MAP_Y) / TILE),
    };
    const occupied =
      this.sim.state.towers.some((tw) => tw.tile.col === tile.col && tw.tile.row === tile.row) ||
      this.sim.state.structures.some((st) => st.tile.col === tile.col && st.tile.row === tile.row) ||
      this.sim.state.enemies.some(
        (en) => Math.abs(en.pos.x - (tile.col + 0.5)) < 0.6 && Math.abs(en.pos.y - (tile.row + 0.5)) < 0.6,
      );
    const sp = !occupied ? this.sim.map.getSpecialTile(tile) : undefined;
    if (!sp) return false;
    const info =
      sp === 'highground'
        ? { title: '高地', desc: '射程 +0.6格 · 伤害 +15%\n适合建造远程防御塔' }
        : sp === 'mire'
          ? { title: '泥沼', desc: '踏入的敌人移动速度 -25%\n适合铺设陷阱或集中火力' }
          : { title: '火盆基座', desc: '建塔自动点亮 · 永久扩光 · 塔攻速 +14%' };
    const uiPos = worldToSceneUi(this, wx, wy);
    this.tooltip.show(uiPos.x, uiPos.y, info.title, info.desc);
    this.hoverSpecialTile = true;
    return true;
  }

  private nudgeBeam(deltaDeg10: number): void {
    this.suppressMapClickMs = this.time.now;
    if (this.pauseOverlay !== null || this.battleEndedHandled) return;
    this.sim.dispatch({
      type: 'aimBeam',
      targetAngleDeg10: this.sim.state.light.beamTargetDeg10 + deltaDeg10,
    });
  }

  private setupTutorialBanner(): void {
    const ctx = getAppContext(this);
    if (this.prologueIndex === null) return;
    const bDef = ctx.config.prologue.battles[this.prologueIndex];
    if (!bDef || bDef.tutorialSteps.length === 0) return;

    const portrait = isPortraitLayout(this);
    const bx = portrait ? 12 : UI_PANEL_X + 6;
    const by = portrait ? 412 : UI_HUD_INFO_Y + 6;
    const panelW = portrait ? 516 : UI_PANEL_W - 12;
    const panelH = portrait ? 148 : UI_HUD_INFO_H - 12;

    const c = addToUiLayer(this, this.add.container(bx, by).setDepth(DEPTH.HUD + 2));
    const panel = new Panel(this, 0, 0, panelW, panelH, {
      bgColor: THEME_NUM.bgMid,
      innerBorderColor: THEME_NUM.emberOrange,
    });
    const hdr = createPixelText(this, 10, 8, `【实战引导 1/${bDef.tutorialSteps.length}】`, {
      size: 12,
      color: THEME_HEX.emberYellow,
    });

    const checklistLabels = [
      '1. 旋转灯束照亮暗雾',
      '2. 建箭塔 + 霜冻图腾',
      '3. 开启第一波雾潮',
      '4. 冰火热震 2.0× 连招',
      '5. 防御塔 Lv.3 觉醒',
      '6. 清完剩余波次通关',
    ];
    this.tutorialChecklistItems = checklistLabels.map((lbl, idx) => {
      const lx = portrait ? 12 + (idx % 2) * 252 : 10;
      const ly = portrait ? 34 + Math.floor(idx / 2) * 24 : 30 + idx * 21;
      return createPixelText(this, lx, ly, `○ ${lbl}`, {
        size: portrait ? 11 : 10,
        color: THEME_HEX.textMuted,
      });
    });

    const halfBtnW = Math.floor((panelW - 26) / 2);
    const guideBtn = new Button(
      this,
      portrait ? panelW - 224 : 10,
      portrait ? 6 : panelH - 32,
      {
        id: 'battle.tutorialGuide',
        label: portrait ? '指南' : '玩法指南 [H]',
        width: portrait ? 96 : halfBtnW,
        height: 24,
        fontSize: 10,
        variant: 'secondary',
        onClick: () => this.toggleGuideOverlay(),
      },
    );
    const skipBtn = new Button(
      this,
      portrait ? panelW - 120 : 16 + halfBtnW,
      portrait ? 6 : panelH - 32,
      {
        id: 'battle.skipPrologue',
        label: '跳过引导 →',
        width: portrait ? 110 : halfBtnW,
        height: 24,
        fontSize: 10,
        variant: 'primary',
        onClick: () => {
          ctx.commitProfile((p) => (p.prologueDone ? p : { ...p, prologueDone: true }));
          if (ctx.flow.can('PROLOGUE_END')) ctx.flow.send('PROLOGUE_END');
          if (ctx.flow.can('NEW_RUN')) ctx.flow.send('NEW_RUN');
          this.scene.start('KeeperSelectScene');
        },
      },
    );
    c.add([panel, hdr, ...this.tutorialChecklistItems, guideBtn, skipBtn]);
    this.tutorialBanner = c;
    this.tutorialHeader = hdr;
    this.tutorialCoach = new TutorialCoach(this);
  }

  private updateTutorialHint(): void {
    if (this.prologueIndex === null || !this.tutorialBanner) return;
    const showSelectedCard = this.selectedInfoBanner !== null;
    // Hide checklist while inspecting a selected tower or reading a selected card in portrait
    const showBanner = this.towerPanel.getSelected() === null && !(isPortraitLayout(this) && showSelectedCard);
    this.tutorialBanner.setVisible(showBanner);

    const ctx = getAppContext(this);
    const steps = ctx.config.prologue.battles[this.prologueIndex]?.tutorialSteps ?? [];
    if (steps.length === 0) return;

    if (
      !this.prologueBeamMoved &&
      this.sim.state.light.beamTargetDeg10 !== this.prologueInitialBeamDeg10
    ) {
      this.prologueBeamMoved = true;
      ctx.audio.playSfx('sfx_levelup');
      this.toastView.enqueue({ text: '✓ 掌握光束操控！' });
    }
    if (!this.prologueLv3Done && this.sim.state.towers.some((t) => t.level >= 3)) {
      this.prologueLv3Done = true;
      ctx.audio.playSfx('sfx_levelup');
      this.toastView.enqueue({ text: '★ 防御塔 Lv.3 觉醒达成！' });
    }

    let currentIdx = 0;
    const towerCount = this.sim.state.towers.length;
    const hasTower = towerCount > 0;
    const waveEverStarted = this.sim.state.phase === 'wave' || this.sim.state.waveIndex >= 1;

    for (let i = 0; i < steps.length; i++) {
      const s = steps[i]!;
      let met = false;
      if (s.trigger === 'start') met = true;
      else if (s.trigger === 'beamMoved')
        met = this.prologueBeamMoved || towerCount >= 2 || waveEverStarted;
      else if (s.trigger === 'firstCardDrawn') met = this.sim.state.deck.hand.length > 0;
      else if (s.trigger === 'firstTowerBuilt') met = hasTower;
      else if (s.trigger === 'twoTowersBuilt') met = towerCount >= 2 || waveEverStarted;
      else if (s.trigger === 'waveStarted') met = waveEverStarted;
      else if (s.trigger === 'comboTriggered')
        met = this.prologueComboDone || this.prologueLv3Done || this.sim.state.waveIndex >= 2;
      else if (s.trigger === 'waveCleared') met = this.sim.state.waveIndex >= 1;
      else if (s.trigger === 'towerLv3') met = this.prologueLv3Done;
      else if (s.trigger === 'supplies30') met = hasTower && this.sim.state.supplies >= 30;

      if (met) {
        currentIdx = i;
      } else {
        break; // Strict sequential step progression
      }
    }

    this.tutorialCurrentStep = currentIdx;
    const sig = `${currentIdx}:${Math.min(2, towerCount)}`;
    if (sig !== this.lastTutorialStr) {
      this.lastTutorialStr = sig;
      this.tutorialHeader?.setText(`【实战引导 ${currentIdx + 1}/${steps.length}】`);
      const baseLabels = [
        '1. 旋转灯束照亮暗雾',
        `2. 建箭塔+霜冻图腾 (${Math.min(2, towerCount)}/2)`,
        '3. 开启第一波雾潮',
        '4. 冰火热震 2.0× 连招',
        '5. 防御塔 Lv.3 觉醒',
        '6. 清完剩余波次通关',
      ];
      for (let i = 0; i < this.tutorialChecklistItems.length; i++) {
        const item = this.tutorialChecklistItems[i]!;
        const label = baseLabels[i] ?? '';
        if (i < currentIdx) {
          item.setText(`✓ ${label}`);
          item.setColor(THEME_HEX.sporeLime);
        } else if (i === currentIdx) {
          item.setText(`▶ ${label}`);
          item.setColor(THEME_HEX.emberYellow);
        } else {
          item.setText(`○ ${label}`);
          item.setColor(THEME_HEX.textMuted);
        }
      }
    }
  }

  private createTouchBeamControls(): void {
    // In portrait mode, thumb beam steer buttons are already integrated into the bottom action dock
    if (isPortraitLayout(this)) {
      this.touchBeamControls = null;
      return;
    }
    const c = addToUiLayer(this, this.add.container(0, 0).setDepth(DEPTH.HUD + 8));
    const ccwBtn = new Button(this, 632, 392, {
      id: 'battle.touchBeamCcw',
      label: '⟲',
      width: 40,
      height: 36,
      fontSize: 16,
      variant: 'secondary',
      onClick: () => this.nudgeBeam(-180),
    });
    const cwBtn = new Button(this, 678, 392, {
      id: 'battle.touchBeamCw',
      label: '⟳',
      width: 40,
      height: 36,
      fontSize: 16,
      variant: 'secondary',
      onClick: () => this.nudgeBeam(180),
    });
    c.add([ccwBtn, cwBtn]);
    c.setAlpha(0.86);
    c.setVisible(!this.trailerMode && isTouchInputMode());
    this.touchBeamControls = c;
    this.unsubscribeInputMode = subscribeInputMode((mode) => {
      if (this.touchBeamControls && this.touchBeamControls.scene) {
        this.touchBeamControls.setVisible(!this.trailerMode && mode === 'touch');
      }
      this.syncSelectedInfoBanner();
    });
  }

  private syncSelectedInfoBanner(): void {
    const src = this.targeting.current;
    const portrait = isPortraitLayout(this);
    const shouldShow = src !== null && (portrait || isTouchInputMode());
    if (!shouldShow || !src) {
      if (this.selectedInfoBanner) {
        this.selectedInfoBanner.destroy(true);
        this.selectedInfoBanner = null;
        this.selectedInfoSig = '';
      }
      return;
    }

    const ctx = getAppContext(this);
    let title = '';
    let desc = '';
    if (src.kind === 'card') {
      const inst = this.sim.state.deck.hand[src.handIndex];
      if (!inst) return;
      const card = resolveCard(ctx.config, inst);
      const cost = this.sim.effectiveCardCost(src.handIndex);
      const costStr = `${cost.energy}能${cost.supplies > 0 ? ` ${cost.supplies}资` : ''}`;
      title = `${card.isUpgraded ? `${card.name}+` : card.name} (${costStr})`;
      desc = buildCardTooltipText(card.description, card.exhaust);
    } else {
      const cid = this.sim.state.consumables[src.slot];
      const def = cid ? ctx.config.consumables.get(cid) : undefined;
      if (!def) return;
      title = `秘药 · ${def.name}`;
      desc = def.description;
    }

    const sig = `${portrait ? 'P' : 'L'}|${title}|${desc}`;
    if (sig === this.selectedInfoSig && this.selectedInfoBanner) return;
    this.selectedInfoSig = sig;
    this.selectedInfoBanner?.destroy(true);

    const bx = portrait ? 12 : 10;
    const by = portrait ? 412 : 10;
    const bw = portrait ? 516 : 410;
    const bh = portrait ? 148 : 84;
    const c = addToUiLayer(this, this.add.container(bx, by).setDepth(DEPTH.HUD + 18));
    c.add(
      new Panel(this, 0, 0, bw, bh, {
        bgColor: THEME_NUM.bgDark,
        innerBorderColor: THEME_NUM.emberOrange,
      }),
    );
    c.add(
      createPixelText(this, 12, 8, title, {
        size: portrait ? 14 : 12,
        color: THEME_HEX.emberYellow,
      }),
    );
    c.add(
      createPixelText(this, 12, portrait ? 32 : 26, desc, {
        size: portrait ? 12 : 10,
        color: THEME_HEX.textPrimary,
        wordWrapWidth: bw - 24,
        lineSpacing: portrait ? 4 : 2,
      }),
    );
    c.add(
      createPixelText(
        this,
        12,
        bh - 20,
        '在战场按住滑动微调目标，松手确认放置（拖出地图外松手不消耗）',
        {
          size: 10,
          color: THEME_HEX.frostBright,
        },
      ),
    );
    this.selectedInfoBanner = c;
  }

  private toggleGuideOverlay(): void {
    this.clearPinnedEnemy();
    this.tooltip.hide();
    if (this.guideOverlay) {
      this.guideOverlay.destroy();
      this.guideOverlay = null;
      this.syncPauseState();
      return;
    }
    this.guideOverlay = new GuideOverlay(this, {
      onClose: () => this.toggleGuideOverlay(),
    });
    this.syncPauseState();
  }

  private syncAllViews(): void {
    const st = this.sim.state;
    const activeLinks = this.sim.getActiveTowerLinks();
    this.mapView.syncCore(st.coreHp, st.maxCoreHp, st.shield);
    this.towerView.sync(
      st.towers,
      (uid) => this.sim.getTowerStats(uid).range,
      activeLinks,
    );
    this.structureView.sync(st.structures);
    const ctx = getAppContext(this);
    this.enemyView.sync(
      st.enemies,
      this.simLoop.alpha,
      (wx, wy) => getPosLight(st, (wx - MAP_X) / TILE, (wy - MAP_Y) / TILE) === 2,
      Boolean(ctx.profile.settings.colorblindMode),
    );
    this.syncPinnedEnemyTooltip();
    this.hudView.sync(st, this.simLoop.speed, this.simLoop.paused, this.sim);
    this.consumableBar.sync(st.consumables);
    this.towerPanel.sync(this.sim, activeLinks);
    this.syncSelectedInfoBanner();
    const hideIntelForCard = isPortraitLayout(this) && this.selectedInfoBanner !== null;
    this.hudView.setWaveIntelVisible(
      this.towerPanel.getSelected() === null && this.tutorialBanner === null && !hideIntelForCard,
    );
    ctx.audio.setCombatState(st.phase === 'wave', st.coreHp <= st.maxCoreHp * 0.3);
    const nextWave = this.sim.getWaveDef(st.waveIndex);
    const hasFlyingNextWave = Boolean(
      nextWave?.groups.some((g) =>
        ctx.config.enemies.get(g.enemy)?.abilities.some((a) => a.kind === 'flying'),
      ),
    );
    this.mapView.setRoutePreview(st.phase === 'build', hasFlyingNextWave);
    if (
      ctx.profile.settings.autoSortHand &&
      this.prologueIndex === null &&
      this.targeting.current?.kind !== 'card'
    ) {
      this.sim.sortHand();
    }
    const selHand =
      this.targeting.current?.kind === 'card' ? this.targeting.current.handIndex : null;
    this.handView.sync(this.sim, selHand);
    this.hudView.setRecycleEnabled(selHand !== null && st.energy >= 1);
    this.updateTutorialHint();
  }

  private onSortHandClicked(): void {
    if (this.battleEndedHandled) return;
    if (this.targeting.current?.kind === 'card') {
      this.cancelTargeting();
    }
    const changed = this.sim.sortHand();
    if (changed) {
      getAppContext(this).audio.playSfx('sfx_draw');
      this.handView.invalidate();
      this.syncAllViews();
    } else {
      getAppContext(this).toast('手牌已按类别与费用排齐');
    }
  }

  private checkPhaseTransition(): void {
    const cur = this.sim.state.phase;
    if (cur !== this.lastPhase) {
      this.cancelTargeting();
      if (cur !== 'wave') {
        this.tacticalPaused = false;
        this.syncPauseState();
      }
      this.lastPhase = cur;
      if (cur === 'build' && this.prologueIndex === null) {
        const ctx = getAppContext(this);
        ctx.commitRun((rm) => rm.saveBattleCheckpoint(this.sim.toCheckpoint()));
      }
    }
  }

  private handleSimEvents(events: SimEvent[]): void {
    const ctx = getAppContext(this);
    if (this.prologueIndex !== null) {
      for (const ev of events) {
        if (ev.type === 'statusApplied' && ev.status === 'chill') {
          this.prologueChilledUids.add(ev.uid);
          if (
            !this.prologueComboDone &&
            !this.prologueComboSlowmoTriggered &&
            this.handView.getCardUiBounds('fireball') !== null
          ) {
            this.prologueComboSlowmoTriggered = true;
            this.prologueComboSlowmoMs = 1500;
            this.updateTargetingTimeScale();
          }
        } else if (
          !this.prologueComboDone &&
          ev.type === 'enemyDamaged' &&
          ev.reaction === 'thermalShock'
        ) {
          this.prologueComboDone = true;
          this.prologueComboSlowmoMs = 0;
          this.updateTargetingTimeScale();
          ctx.audio.playSfx('sfx_levelup');
          this.toastView.enqueue({ text: '★ 组合技达成：冰火热震（2.0× 破甲爆发）！' });
          this.tutorialCoach?.spawnComboPop(
            MAP_X + ev.pos.x * TILE,
            MAP_Y + ev.pos.y * TILE,
            '★ 冰火热震 2.0×!',
          );
        } else if (!this.prologueLv3Done && ev.type === 'towerUpgraded' && ev.level === 3) {
          this.prologueLv3Done = true;
          ctx.audio.playSfx('sfx_levelup');
          this.toastView.enqueue({ text: '★ 防御塔 Lv.3 觉醒达成！' });
        }
      }
    }
    const mapped = mapSimEventsToFeedback(events, this.time.now, this.throttle);
    const comboPitch = mapped.comboPitchMul ?? 1.0;
    for (const key of mapped.sfx) {
      const pitch =
        comboPitch > 1.0 &&
        (key === 'sfx_explosion' ||
          key === 'sfx_thermal' ||
          key === 'sfx_zap' ||
          key === 'sfx_hex' ||
          key === 'sfx_trap' ||
          key === 'sfx_charge' ||
          key === 'sfx_recast')
          ? comboPitch
          : 1.0;
      ctx.audio.playSfx(key, pitch);
    }
    this.fxDirector.execute(mapped.fx);
  }

  private dispatchCommand(cmd: Parameters<BattleSim['dispatch']>[0]): boolean {
    const res = this.sim.dispatch(cmd);
    if (!res.ok) {
      const ctx = getAppContext(this);
      ctx.audio.playSfx('sfx_error');
      this.hudView.showError(ERROR_MESSAGES[res.error] ?? res.error);
      return false;
    }
    this.handleSimEvents(res.events);
    this.handView.invalidate();
    this.checkPhaseTransition();
    this.syncAllViews();
    return true;
  }

  private setupTacticalPauseBanner(): void {
    const metrics = getUiMetrics(this);
    const bw = metrics.isPortrait ? 430 : 380;
    const bh = 28;
    const bx = metrics.isPortrait
      ? Math.round((metrics.width - bw) / 2)
      : Math.round((UI_PANEL_X - bw) / 2);
    const by = metrics.isPortrait ? PORTRAIT_MAP_UI_Y + 6 : 10;
    const bg = this.add.graphics();
    bg.fillStyle(THEME_NUM.bgDark, 0.92);
    bg.fillRect(0, 0, bw, bh);
    bg.lineStyle(1, THEME_NUM.emberOrange, 0.9);
    bg.strokeRect(0, 0, bw, bh);
    const txt = createPixelText(
      this,
      bw / 2,
      bh / 2,
      metrics.isPortrait
        ? '战术暂停 · 仍可出牌、建塔与转向灯束'
        : '战术暂停 · 仍可出牌、建塔与转向灯束（Space / P 继续）',
      {
        size: 10,
        color: THEME_HEX.emberYellow,
        originX: 0.5,
        originY: 0.5,
      },
    );
    this.tacticalPauseBanner = this.add
      .container(bx, by, [bg, txt])
      .setDepth(DEPTH.HUD + 20)
      .setVisible(false);
    addToUiLayer(this, this.tacticalPauseBanner);
  }

  private updateTargetingTimeScale(): void {
    const ctx = getAppContext(this);
    if (this.targeting.current && this.sim.state.phase === 'wave') {
      this.simLoop.inputScale = ctx.config.balance.battle.targetingTimeScale;
    } else if (this.prologueComboSlowmoMs > 0 && this.sim.state.phase === 'wave') {
      this.simLoop.inputScale = 0.35;
    } else {
      this.simLoop.inputScale = 1;
    }
    // Bullet-time audio cue tracks inputScale independently from FX hitstop / boss slow-mo
    const slow = this.simLoop.inputScale < 0.6;
    if (slow !== this.slowmoOn) {
      this.slowmoOn = slow;
      ctx.audio.playSfx(slow ? 'sfx_slowmo_in' : 'sfx_slowmo_out');
      ctx.audio.setSlowMo(slow);
    }
  }

  private syncPauseState(): void {
    this.simLoop.paused =
      this.tacticalPaused || this.pauseOverlay !== null || this.guideOverlay !== null;
    this.tacticalPauseBanner?.setVisible(
      !this.trailerMode &&
        this.tacticalPaused &&
        this.sim.state.phase === 'wave' &&
        this.pauseOverlay === null &&
        this.guideOverlay === null,
    );
  }

  private toggleTacticalPause(): void {
    if (this.pauseOverlay) {
      this.closePause();
      return;
    }
    if (this.sim.state.phase !== 'wave') {
      return;
    }
    if (!this.tacticalPaused) {
      if (this.sim.maxTacticalPausesPerWave === 0) {
        getAppContext(this).audio.playSfx('sfx_error');
        this.hudView.showError('当前模式禁止战术暂停（瞄准仍可免费慢放）');
        return;
      }
      if (!this.sim.consumeTacticalPause()) {
        getAppContext(this).audio.playSfx('sfx_error');
        this.hudView.showError('本波凝滞次数已用完（瞄准选牌仍可免费慢放）');
        return;
      }
      this.tacticalPaused = true;
    } else {
      this.tacticalPaused = false;
    }
    this.syncPauseState();
    this.syncAllViews();
  }

  private onCardClicked(handIndex: number): void {
    if (this.pauseOverlay !== null || this.battleEndedHandled) return;
    this.tooltip.hide();
    const inst = this.sim.state.deck.hand[handIndex];
    if (!inst) return;
    const ctx = getAppContext(this);
    const card = resolveCard(ctx.config, inst);

    if (card.unplayable || card.type === 'curse') {
      this.handView.shakeCard(handIndex);
      ctx.audio.playSfx('sfx_error');
      this.hudView.showError(ERROR_MESSAGES.UNPLAYABLE);
      return;
    }

    const cost = this.sim.effectiveCardCost(handIndex);
    if (this.sim.state.energy < cost.energy) {
      this.handView.shakeCard(handIndex);
      ctx.audio.playSfx('sfx_error');
      this.hudView.showError(ERROR_MESSAGES.NOT_ENOUGH_ENERGY);
      return;
    }
    if (this.sim.state.supplies < cost.supplies) {
      this.handView.shakeCard(handIndex);
      ctx.audio.playSfx('sfx_error');
      this.hudView.showError(ERROR_MESSAGES.NOT_ENOUGH_SUPPLIES);
      return;
    }

    if (card.target === 'none') {
      this.cancelTargeting();
      this.dispatchCommand({ type: 'playCard', handIndex });
      return;
    }

    if (
      this.targeting.current?.kind === 'card' &&
      this.targeting.current.handIndex === handIndex
    ) {
      this.cancelTargeting();
      return;
    }

    this.suppressMapClickMs = this.time.now;
    this.clearPinnedEnemy();
    this.aimGesture = this.input.activePointer.isDown ? 'dragFromHand' : 'none';
    this.targeting.start(
      { kind: 'card', handIndex, targetType: card.target },
      this.sim,
      () => {
        this.suppressMapClickMs = this.time.now;
        this.cancelTargeting();
      },
    );
    this.updateTargetingTimeScale();
    this.handView.invalidate();
    this.syncAllViews();
  }

  private onConsumableClicked(slot: number): void {
    if (this.pauseOverlay !== null || this.battleEndedHandled) return;
    const cid = this.sim.state.consumables[slot];
    if (!cid) return;
    const ctx = getAppContext(this);
    const def = ctx.config.consumables.get(cid);
    if (!def) return;

    if (def.target === 'none') {
      this.cancelTargeting();
      this.dispatchCommand({ type: 'useConsumable', slot });
      return;
    }

    this.suppressMapClickMs = this.time.now;
    this.clearPinnedEnemy();
    this.aimGesture = 'none';
    this.targeting.start(
      { kind: 'consumable', slot, targetType: def.target },
      this.sim,
      () => {
        this.suppressMapClickMs = this.time.now;
        this.cancelTargeting();
      },
    );
    this.updateTargetingTimeScale();
    this.syncAllViews();
  }

  private commitTargeting(target: NonNullable<ReturnType<TargetingController['screenToMapTarget']>>): void {
    const src = this.targeting.current;
    if (!src) return;

    if (src.kind === 'card') {
      const ok = this.dispatchCommand({
        type: 'playCard',
        handIndex: src.handIndex,
        target,
      });
      if (ok) this.cancelTargeting();
    } else {
      const ok = this.dispatchCommand({
        type: 'useConsumable',
        slot: src.slot,
        target,
      });
      if (ok) this.cancelTargeting();
    }
  }

  private cancelTargeting(): void {
    this.aimGesture = 'none';
    if (this.targeting.current) {
      this.targeting.cancel();
      this.handView.invalidate();
    }
    this.syncSelectedInfoBanner();
    this.updateTargetingTimeScale();
  }

  private onCycleCard(handIndex: number, viaRightClick = false): void {
    if (
      this.pauseOverlay !== null ||
      this.guideOverlay !== null ||
      this.deckViewer !== null ||
      this.battleEndedHandled
    ) {
      return;
    }
    this.tooltip.hide();
    // When currently targeting/aiming a card, right-clicking any card cancels targeting instead of accidentally recasting
    if (viaRightClick && this.targeting.current !== null) {
      this.cancelTargeting();
      return;
    }
    this.cancelTargeting();
    const ok = this.dispatchCommand({ type: 'cycleCard', handIndex });
    if (!ok) {
      this.handView.shakeCard(handIndex);
    } else {
      getAppContext(this).audio.playSfx('sfx_recast');
    }
  }

  private tryStartWave(): void {
    if (this.pauseOverlay !== null || this.battleEndedHandled) return;
    if (this.tacticalPaused) {
      this.tacticalPaused = false;
      this.syncPauseState();
    }
    this.cancelTargeting();
    if (this.sim.state.phase === 'wave' && this.sim.canCallNextWaveEarly()) {
      this.dispatchCommand({ type: 'callNextWaveEarly' });
    } else {
      this.dispatchCommand({ type: 'startWave' });
    }
  }

  private cycleSpeed(): void {
    this.simLoop.speed = this.simLoop.speed === 1 ? 2 : this.simLoop.speed === 2 ? 0.5 : 1;
    this.syncAllViews();
  }

  private togglePause(): void {
    if (this.pauseOverlay) {
      this.closePause();
    } else {
      this.openPause();
    }
  }

  private openPause(): void {
    if (this.pauseOverlay) return;
    this.clearPinnedEnemy();
    this.tooltip.hide();
    this.cancelTargeting();
    const ctx = getAppContext(this);
    this.pauseOverlay = new PauseOverlay(this, {
      inWave: this.sim.state.phase === 'wave',
      isPrologue: this.prologueIndex !== null,
      onResume: () => this.closePause(),
      onQuitToMenu: () => {
        if (this.prologueIndex !== null) {
          if (ctx.flow.can('PROLOGUE_END')) ctx.flow.send('PROLOGUE_END');
        } else if (ctx.flow.can('QUIT_TO_MENU')) {
          ctx.flow.send('QUIT_TO_MENU');
        }
        this.scene.start('MainMenuScene');
      },
      onAbandonRun: () => {
        if (this.prologueIndex !== null) {
          if (ctx.flow.can('PROLOGUE_END')) ctx.flow.send('PROLOGUE_END');
          this.scene.start('MainMenuScene');
          return;
        }
        ctx.commitRun((rm) => rm.abandon());
        if (ctx.flow.can('ABANDON')) ctx.flow.send('ABANDON');
        this.scene.start('RunSummaryScene');
      },
    });
    this.syncPauseState();
    this.syncAllViews();
  }

  private closePause(): void {
    this.pauseOverlay?.destroy();
    this.pauseOverlay = null;
    this.syncPauseState();
    this.syncAllViews();
  }

  private toggleDeckViewer(): void {
    this.tooltip.hide();
    if (this.deckViewer) {
      this.deckViewer.destroy();
      this.deckViewer = null;
      return;
    }
    const ctx = getAppContext(this);
    this.deckViewer = new DeckViewer(this, {
      config: ctx.config,
      title: '战斗牌堆',
      battlePiles: {
        drawPile: this.sim.state.deck.drawPile,
        discardPile: this.sim.state.deck.discardPile,
        exhausted: this.sim.state.deck.exhausted,
      },
      onClose: () => {
        this.deckViewer = null;
      },
    });
  }

  private onKeyDown(ev: KeyboardEvent): void {
    if (this.battleEndedHandled) return;
    if (ev.key === 'Tab') {
      ev.preventDefault();
      this.toggleDeckViewer();
      return;
    }
    if (ev.key === 'h' || ev.key === 'H') {
      this.toggleGuideOverlay();
      return;
    }
    if (ev.key === 'Escape') {
      if (this.guideOverlay) {
        this.toggleGuideOverlay();
      } else if (this.deckViewer) {
        this.toggleDeckViewer();
      } else if (this.targeting.current) {
        this.cancelTargeting();
      } else {
        this.togglePause();
      }
      return;
    }
    if (this.guideOverlay !== null) return;
    if (ev.key === 'p' || ev.key === 'P') {
      this.toggleTacticalPause();
      return;
    }
    if (this.pauseOverlay !== null) return;

    if (ev.key >= '1' && ev.key <= '9') {
      const idx = Number(ev.key) - 1;
      if (idx < this.sim.state.deck.hand.length) {
        this.onCardClicked(idx);
      }
      return;
    }
    const k = ev.key.toLowerCase();
    if (k === 'z') this.onConsumableClicked(0);
    else if (k === 'x') this.onConsumableClicked(1);
    else if (k === 'c') this.onConsumableClicked(2);
    else if (ev.code === 'Space') {
      ev.preventDefault();
      if (this.sim.state.phase === 'wave') {
        this.toggleTacticalPause();
      } else {
        this.tryStartWave();
      }
    } else if (k === 'n') {
      if (this.sim.state.phase === 'wave' && this.sim.canCallNextWaveEarly()) {
        this.tryStartWave();
      }
    } else if (k === 'f') {
      this.cycleSpeed();
    } else if (k === 'u') {
      const uid = this.towerPanel.getSelected();
      if (uid !== null) {
        const ctx = getAppContext(this);
        const tower = this.sim.state.towers.find((tw) => tw.uid === uid);
        const tDef = tower ? ctx.config.towers.get(tower.defId) : undefined;
        if (
          tower &&
          tower.level === 2 &&
          tDef?.awakenings &&
          this.sim.modifiers.dualAwakeningCostHp <= 0
        ) {
          this.towerPanel.focusAwakenPreview();
          this.toastView.enqueue({ text: 'Lv.2 觉醒请点击选择分支 A 或 B' });
        } else {
          this.dispatchCommand({ type: 'upgradeTower', uid });
        }
      }
    } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
      this.towerPanel.requestSell();
      this.syncAllViews();
    } else if (k === 't') {
      const uid = this.towerPanel.getSelected();
      if (uid !== null) {
        const tower = this.sim.state.towers.find((tw) => tw.uid === uid);
        if (tower) {
          const modes: Array<'first' | 'strong' | 'weak' | 'air'> = ['first', 'strong', 'weak', 'air'];
          const cur = tower.targetMode ?? 'first';
          const next = modes[(modes.indexOf(cur) + 1) % modes.length]!;
          this.dispatchCommand({ type: 'setTowerTargetMode', uid, mode: next });
        }
      }
    } else if (k === 'r') {
      if (this.targeting.current?.kind === 'card') {
        this.onCycleCard(this.targeting.current.handIndex, false);
      }
    } else if (k === 'a' || ev.key === 'ArrowLeft') {
      this.sim.dispatch({
        type: 'aimBeam',
        targetAngleDeg10: this.sim.state.light.beamTargetDeg10 - 150,
      });
    } else if (k === 'd' || ev.key === 'ArrowRight') {
      this.sim.dispatch({
        type: 'aimBeam',
        targetAngleDeg10: this.sim.state.light.beamTargetDeg10 + 150,
      });
    }
  }

  private clearPinnedEnemy(): void {
    if (this.pinnedEnemyUid !== null) {
      this.pinnedEnemyUid = null;
      this.lastPinnedTipSig = '';
      this.tooltip.hide();
    }
  }

  private onTapEnemy(e: EnemyState, _wx: number, _wy: number): void {
    if (this.targeting.current || this.pauseOverlay || this.guideOverlay || this.battleEndedHandled) {
      return;
    }
    this.suppressMapClickMs = this.time.now;
    if (this.pinnedEnemyUid === e.uid) {
      this.clearPinnedEnemy();
      return;
    }
    this.pinnedEnemyUid = e.uid;
    this.lastPinnedTipSig = '';
    this.syncPinnedEnemyTooltip();
  }

  private syncPinnedEnemyTooltip(): void {
    if (this.pinnedEnemyUid === null) return;
    if (this.targeting.current || this.pauseOverlay || this.guideOverlay) {
      this.clearPinnedEnemy();
      return;
    }
    const enemy = this.sim.state.enemies.find(
      (en) => en.uid === this.pinnedEnemyUid && en.alive && en.hp > 0,
    );
    if (!enemy) {
      this.clearPinnedEnemy();
      return;
    }
    const ctx = getAppContext(this);
    const tip = formatEnemyTooltip(enemy, ctx.config);
    const sig = `${enemy.uid}|${tip.title}|${tip.body}`;
    if (sig !== this.lastPinnedTipSig) {
      this.lastPinnedTipSig = sig;
      // Fixed non-obscuring top-left UI box inside active map viewport for touch inspection
      const pinY = isPortraitLayout(this) ? PORTRAIT_MAP_UI_Y + 6 : 10;
      this.tooltip.show(8, pinY, `${tip.title} [点空白关闭]`, tip.body);
    }
  }

  private onHoverEnemy(e: EnemyState | null, wx: number, wy: number): void {
    if (!e) {
      if (this.pinnedEnemyUid === null) {
        this.tooltip.hide();
      }
      return;
    }
    if (this.pinnedEnemyUid !== null) {
      return;
    }
    const ctx = getAppContext(this);
    const tip = formatEnemyTooltip(e, ctx.config);
    const uiPos = worldToSceneUi(this, wx, wy);
    this.tooltip.show(uiPos.x, uiPos.y, tip.title, tip.body);
  }

  private onHoverStructure(s: StructureState | null, wx: number, wy: number): void {
    if (!s) {
      this.tooltip.hide();
      return;
    }
    const ctx = getAppContext(this);
    const def = ctx.config.structures.get(s.defId);
    const info =
      def?.kind === 'barricade'
        ? `耐久 ${Math.ceil(s.hp)}/${s.maxHp}`
        : s.charges > 0
          ? `剩余触发次数: ${s.charges}`
          : `持续剩余: ${Math.ceil(s.remainingTicks / 20)}s`;
    const uiPos = worldToSceneUi(this, wx, wy);
    this.tooltip.show(uiPos.x, uiPos.y, def?.name ?? s.defId, info);
  }

  private forceDebugWin(): void {
    if (this.battleEndedHandled) return;
    const st = this.sim.state;
    const outcome: BattleOutcome = {
      result: 'won',
      coreHp: Math.max(1, st.coreHp),
      consumables: [...st.consumables],
      phoenixUsed: st.phoenixUsed,
      embersPenalty: 0,
      killedBy: null,
      enemiesSeen: Array.from(new Set(st.enemies.map((e) => e.defId))),
      stats: { ...st.stats, wavesCleared: st.totalWaves },
    };
    this.finishBattle(outcome);
  }

  private finishBattle(outcome: BattleOutcome): void {
    if (this.battleEndedHandled) return;
    this.battleEndedHandled = true;
    this.cancelTargeting();

    const ctx = getAppContext(this);
    ctx.audio.playSfx(outcome.result === 'won' ? 'sfx_victory' : 'sfx_defeat');

    // Update seen enemies in codex
    if (outcome.enemiesSeen.length > 0) {
      ctx.commitProfile((p) => {
        const next = { ...p, codex: { ...p.codex, enemies: [...p.codex.enemies] } };
        for (const eid of outcome.enemiesSeen) {
          recordEnemySeen(next, eid);
        }
        return next;
      });
    }

    if (this.prologueIndex !== null) {
      this.scene.start('PrologueScene', {
        completedIndex: this.prologueIndex,
        won: outcome.result === 'won',
      });
      return;
    }

    let runOver = false;
    let battleAct = 1;
    let battleFloor = 0;
    ctx.commitRun((rm) => {
      battleAct = rm.run.act;
      battleFloor =
        rm.run.map.nodes.find((n) => n.id === rm.run.position)?.floor ?? rm.run.visited.length;
      runOver = rm.applyBattleOutcome(outcome).runOver;
    });
    trackEvent('battle_end', {
      act: battleAct,
      floor: battleFloor,
      result: outcome.result,
      killedBy: outcome.killedBy,
    });

    if (runOver) {
      if (ctx.flow.can('RUN_LOST')) ctx.flow.send('RUN_LOST');
      this.scene.start('RunSummaryScene');
    } else {
      if (ctx.flow.can('BATTLE_WON')) ctx.flow.send('BATTLE_WON');
      this.scene.start('RewardScene');
    }
  }
}
