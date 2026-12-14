import './styles.css';
import Phaser from 'phaser';
import { attachAppContext, createAppContext } from './render/appContext';
import { installDebugHook } from './render/debugHook';
import { attachGlobalInputModeDetector } from './render/input/inputMode';
import { attachIntegerScaling } from './render/scaling';
import { THEME_HEX } from './render/theme';
import { computeViewportMetrics, measureAvailableViewport } from './render/viewport';
import { BattleScene } from './render/scenes/BattleScene';
import { BootScene } from './render/scenes/BootScene';
import { CodexScene } from './render/scenes/CodexScene';
import { EventScene } from './render/scenes/EventScene';
import { KeeperSelectScene } from './render/scenes/KeeperSelectScene';
import { MainMenuScene } from './render/scenes/MainMenuScene';
import { PreloadScene } from './render/scenes/PreloadScene';
import { ProfileScene } from './render/scenes/ProfileScene';
import { PrologueScene } from './render/scenes/PrologueScene';
import { RestScene } from './render/scenes/RestScene';
import { RewardScene } from './render/scenes/RewardScene';
import { RunMapScene } from './render/scenes/RunMapScene';
import { RunSummaryScene } from './render/scenes/RunSummaryScene';
import { ShopScene } from './render/scenes/ShopScene';
import { TreasureScene } from './render/scenes/TreasureScene';

const appContext = createAppContext();
attachGlobalInputModeDetector();
const initialAvail = measureAvailableViewport();
const initialViewport = computeViewportMetrics(initialAvail.width, initialAvail.height);

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'app',
  width: initialViewport.backingWidth,
  height: initialViewport.backingHeight,
  backgroundColor: THEME_HEX.bgDeepest,
  pixelArt: true,
  roundPixels: true,
  antialias: false,
  fps: {
    panicMax: 500,
    smoothStep: false,
  },
  scale: {
    mode: Phaser.Scale.NONE,
    zoom: initialViewport.scaleZoom,
  },
  scene: [
    BootScene,
    PreloadScene,
    MainMenuScene,
    KeeperSelectScene,
    CodexScene,
    ProfileScene,
    RunMapScene,
    BattleScene,
    RewardScene,
    ShopScene,
    RestScene,
    TreasureScene,
    EventScene,
    RunSummaryScene,
    PrologueScene,
  ],
};

const game = new Phaser.Game(config);
game.registry.set('layoutMode', initialViewport.mode);
game.registry.set('viewportMetrics', initialViewport);
attachAppContext(game, appContext);
installDebugHook(game, appContext);
attachIntegerScaling(game);
