# 《余烬灯塔 EMBERLIGHT》技术与策划规格书（SPEC v3.0 · 光雾肉鸽远征版）

> **唯一真相源**。v3.0 基于 [COMMERCIAL_AUDIT.md](./COMMERCIAL_AUDIT.md) 商业审计结果重构，取代 v2.0：确立**“光就是战场（Light is the Battlefield）”**核心机制，升级 **640×360 纯整数缩放**，压缩单局至 **40–55 分钟**，提纯内容并引入**塔 Lv3 觉醒分支、超载破格、雾潮战斗修正、i18n 与 Steam 新品节 Demo 构建**。
> 配套文档：
> - `docs/CONTENT.md`（v3.0）：全量内容数据表（4 位守夜人、~84 张精纯卡、12 塔×2 觉醒分支、光照塔/结构物、~40 件高规则占比遗物、12 种秘药、~31 种含光规则敌人、8 种词缀、23 张含 `specialTiles` 地图、6–8 种雾潮战斗修正、~18 个高抉择事件、20 级誓约、20 级灯塔解锁表、40 个成就、6 分钟内嵌引导战）及 **CR-06 删减/合并确认表**。
> - `docs/TICKETS.md`（v3.0）：按 M1 Demo / M2 抢先体验 / M3 1.0 重排的 `CR-01 ～ CR-11` 变更执行工单与发布检查清单。
>
> 冲突处理：代码与本文档冲突以本文档为准；本文档与 CONTENT.md 数值冲突以 CONTENT.md 为准；遗漏处按“最小实现 + 不破坏既有接口”处理并在交付报告注明。

**商业一句话定位（Pitch）**：
- **中文**：雾潮吞没海岸，你的光就是防线。**转动灯塔光束劈开迷雾，用卡牌在光里筑塔、在暗处设伏**，每一局都构筑出独一无二的光之杀阵。
- **English**：*A roguelite deckbuilding tower defense where light is your battlefield — steer the lighthouse beam, build in the light, ambush in the dark.*

**核心融合方向（已锁定）**：**光照视野博弈 × 卡牌驱动塔防 × 杀戮尖塔式肉鸽远征**。
- 战斗层：光雾塔防。每格具有确定性光照等级（暗/微光/明亮）；拖动**灯塔主光束**劈雾增伤，在光中出牌建塔、在暗处布设陷阱，Lv3 塔二选一觉醒，高充能触发超载破格。
- 远征层：7 层/章紧凑分支路线图（含节点级雾潮修正预告），卡组、遗物、秘药与灯芯生命在一局内延续。
- 局外层：灯塔等级（1–20，每级必解玩法内容）、守夜人熟练度（1–10）、余烬誓约（0–20）、成就（含外观奖励）与图鉴，4 位守夜人在 ≤ 4 小时内全数解锁。

---

# 第一章：技术选型与工程规范

## 1.1 候选方案评估与锁定

| 维度 | A. TS + Vite + Phaser 3 | B. TS + PixiJS + React UI | C. Godot 4 |
|---|---|---|---|
| AI 一次写对 | 高（强类型、语料多） | 中（双渲染体系同步易错） | 中低（GDScript 语料少、场景文件难手写） |
| 无头测试 | 优（纯 TS + Vitest） | 优 | 差 |
| 像素渲染/动画/粒子/相机 | 内置齐全 | 需自行组装 | 优 |
| 大量数据驱动内容 | JSON + zod 校验，编译期类型 | 同左 | Resource 文件，校验弱 |
| E2E 自动化 | Playwright + 调试钩子 | 同左 | 困难 |

**锁定：TypeScript（strict）+ Vite + Phaser 3.x + Vitest + zod + ESLint + Playwright。**
理由：单一渲染范式；`src/core` 纯 TS 且由独立 `tsconfig.core.json`（无 DOM lib）+ ESLint 在编译期强制分层；本版本内容量大（110 卡、48 遗物等），zod 运行时校验 + 交叉引用校验能让数据错误在 `npm run check` 阶段暴露。

## 1.2 依赖

| 包 | 约束 |
|---|---|
| `phaser` | `^3.80.0`（锁定 3.x） |
| `typescript` | `^5.5.0` |
| `vite`、`vitest`、`eslint`、`typescript-eslint`、`@playwright/test`、`tsx` | 最新稳定版 |
| `zod` | `^3.23.0` |

## 1.3 目录结构

```
emberlight/
├─ index.html  package.json  tsconfig.json  tsconfig.core.json
├─ vite.config.ts  vitest.config.ts  eslint.config.js  playwright.config.ts  .gitignore
├─ scripts/
│  ├─ scan-assets.mjs              # 生成 public/assets/available.json
│  └─ pacing-report.ts             # tsx 执行：无头机器人生成 docs/PACING.md（T-14）
├─ public/
│  ├─ fonts/                       # 可选 FusionPixel12 字体
│  └─ assets/ sprites/ audio/ available.json
├─ docs/ SPEC.md CONTENT.md TICKETS.md ASSETS.md BALANCE_LOG.md PACING.md
├─ src/
│  ├─ main.ts  styles.css
│  ├─ data/
│  │  ├─ balance.json   keepers.json   cards.json    towers.json   structures.json
│  │  ├─ enemies.json   affixes.json   maps.json     acts.json     relics.json
│  │  ├─ powers.json    consumables.json  events.json   ascension.json
│  │  ├─ unlocks.json   achievements.json prologue.json modifiers.json
│  │  └─ battleModifiers.json   contentFlags.json
│  ├─ locales/                     # ★ i18n（CR-09）：中/英/伪本地化文本
│  │  ├─ zh-CN.json   en.json   i18n.ts
│  ├─ core/                        # ★ 纯逻辑：禁止 phaser / DOM / render
│  │  ├─ types.ts  constants.ts  rng.ts  hash.ts  eventBus.ts  math.ts
│  │  ├─ config/ schemas.ts  validateRefs.ts  loadConfig.ts
│  │  ├─ sim/                      # 战斗仿真
│  │  │  ├─ battleMap.ts  light.ts  enemies.ts  enemyAbilities.ts  spawner.ts
│  │  │  ├─ statuses.ts  damage.ts  towers.ts  structures.ts  deck.ts
│  │  │  ├─ cards.ts  effects.ts  consumables.ts  hooks.ts  stats.ts
│  │  │  ├─ commands.ts  events.ts  checkpoint.ts  battleSim.ts
│  │  ├─ waves/waveGen.ts          # 程序化波次与雾潮修正
│  │  ├─ run/                      # 远征
│  │  │  ├─ mapGen.ts  runState.ts  runManager.ts  rewards.ts  shop.ts
│  │  │  ├─ rest.ts  treasure.ts  eventRunner.ts  runHooks.ts  score.ts
│  │  ├─ meta/                     # 局外
│  │  │  ├─ profile.ts  progression.ts  unlocks.ts  ascension.ts
│  │  │  ├─ achievements.ts  codex.ts  daily.ts  battleInit.ts
│  │  ├─ save/ storage.ts  checksum.ts  saveSchema.ts  defaults.ts  migrations.ts  sanitize.ts  saveManager.ts
│  │  ├─ flow/gameFlow.ts
│  │  └─ bot/ battleBot.ts  runBot.ts  pacing.ts
│  └─ render/
│     ├─ appContext.ts  layout.ts  zoom.ts  scaling.ts  palette.ts  theme.ts  text.ts  debugHook.ts
│     ├─ platform/ platformAdapter.ts  webPlatform.ts  steamPlatform.ts  gamepadCursor.ts
│     ├─ assets/ manifest.ts  placeholderFactory.ts  pixelGlyphs.ts  assetLoader.ts
│     ├─ audio/ audioManager.ts  synth.ts  musicSequencer.ts  recipes.ts
│     ├─ ui/ Button.ts Panel.ts Slider.ts Toggle.ts ConfirmDialog.ts Tooltip.ts CardView.ts
│     │      RelicIcon.ts TopBar.ts DeckViewer.ts CardPicker.ts SettingsPanel.ts Toast.ts ScrollList.ts
│     ├─ fx/ fxDirector.ts lighting.ts floatingText.ts particles.ts screenShake.ts
│     ├─ battle/ simLoop.ts mapView.ts enemyView.ts towerView.ts structureView.ts hudView.ts
│     │          handView.ts consumableBar.ts targeting.ts towerPanel.ts pauseOverlay.ts eventMapper.ts
│     └─ scenes/ BootScene PreloadScene MainMenuScene KeeperSelectScene RunMapScene BattleScene
│                RewardScene ShopScene EventScene RestScene TreasureScene RunSummaryScene
│                CodexScene ProfileScene   （均为 .ts；引导战内嵌于 BattleScene 第 0 层）
└─ tests/ boundary.test.ts  core/*.test.ts  e2e/*.spec.ts
```

## 1.4 npm scripts（必须一致）

```json
{
  "assets:scan": "node scripts/scan-assets.mjs",
  "predev": "npm run assets:scan",
  "dev": "vite",
  "prebuild": "npm run assets:scan",
  "build": "vite build",
  "build:demo": "cross-env VITE_BUILD_TARGET=demo vite build",
  "preview": "vite preview",
  "typecheck": "tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.core.json",
  "lint": "eslint .",
  "test": "vitest run",
  "test:e2e": "playwright test",
  "pacing": "tsx scripts/pacing-report.ts",
  "trailer:capture": "node scripts/capture-trailer.mjs",
  "check": "npm run typecheck && npm run lint && npm run test && npm run build"
}
```

## 1.5 代码规范
1. tsconfig：`strict`、`noUncheckedIndexedAccess`、`noImplicitOverride`、`resolveJsonModule`、`module ESNext`、`moduleResolution Bundler`、`target ES2022`。`tsconfig.core.json`：`include: ["src/core/**/*.ts"]`、`lib: ["ES2022"]`、`types: []`。
2. ESLint：`src/core/**` 禁止 import `phaser` 与 `**/render/**`；`no-explicit-any: error`；禁止 `console.log`。
3. **确定性**：`src/core` 禁止 `Math.random()`、`Date.now()`、`setTimeout`；时间戳由调用方传入；全部随机走 `Rng`，种子由 `hashSeed()` 派生。
4. 文件 camelCase，类 PascalCase，数据 ID snake_case。
5. **坐标**：逻辑单位 = 1 格；格 `(col,row)` 中心为 `(col+0.5,row+0.5)`。
6. **时间**：逻辑单位 tick = 50ms（20 ticks/秒）；JSON 时间字段一律 ticks（字段名以 `Ticks` 结尾）。文档写“秒”时 `ticks = 秒×20`。
7. 禁止 `TODO/FIXME`；注释写“为什么”。

## 1.6 像素风渲染规范（v3.0 · CR-02）

| 项 | 规定 |
|---|---|
| 基准分辨率 | **640×360**（720p=2×、1080p=3×、1440p=4×、4K=6×、Steam Deck 1280×800=2× 仅上下留细黑边） |
| 缩放 | `Scale.NONE` + **纯整数 zoom**：`max(1, floor(min(innerWidth/640, innerHeight/360)))`，取消非整数铺满插值，resize 时 `setZoom` |
| 抗锯齿 | `pixelArt:true, roundPixels:true, antialias:false`；CSS `image-rendering: pixelated` |
| 战场格 | **24×24**；地图 20×12（480×288，占画面宽度 **75% ≥ 70%**） |
| 调色板 | Sweetie-16（下表）+ 暖铜/深雾主题扩展（`render/theme.ts`），占位图只用 Sweetie-16 |
| 字体 | 中文 `FusionPixel12` / `FusionPixel10`（OFL），英文像素字体 + 系统回退；逻辑正文最小 **16px**（提供“大字体”无障碍开关），标题 24–32px；卡名动态缩字/双行折行（解除 4 汉字上限） |
| 坐标取整 | 所有 GameObject x/y `Math.round`；消除旧 v2 遗留的 480×270 / 960×540 双套坐标系漂移 |

| 名称 | Hex | 名称 | Hex | 名称 | Hex | 名称 | Hex |
|---|---|---|---|---|---|---|---|
| black | `#1a1c2c` | purple | `#5d275d` | red | `#b13e53` | orange | `#ef7d57` |
| yellow | `#ffcd75` | lime | `#a7f070` | green | `#38b764` | teal | `#257179` |
| navy | `#29366f` | blue | `#3b5dc9` | sky | `#41a6f6` | cyan | `#73eff7` |
| white | `#f4f4f4` | silver | `#94b0c2` | slate | `#566c86` | charcoal | `#333c57` |

## 1.7 屏幕布局（`render/layout.ts` · 640×360）

**战斗场景**
```
MAP_X=4 MAP_Y=4 TILE=24 MAP_COLS=20 MAP_ROWS=12        → 地图 x[4,484) y[4,292)，占屏宽 75%
PANEL_X=488 PANEL_Y=4 PANEL_W=148 PANEL_H=288          → 右侧 HUD
  HUD 内部：y 4–64 资源区（灯芯/护盾/物资/能量/充能+超载警示）+ 雾潮修正徽章 + 遗物行（12×12，触发闪烁）；
            y 68–212 塔面板（含目标模式/Lv3觉醒分支预览）/ 下一波分路径敌人情报；
            y 216–242 秘药栏（3 × 22×22，间距 6）；
            y 246–292 开始波次 / 提前发波 / 倍速(0.5x/1x/2x/8x) / 暂停
HAND_AREA: y[296,360) 底部扇形叠放手牌区（收起高度 64px，悬停/选中抬起并完整展示 88×120 卡牌，支持重铸[R]）
PILE_AREA: x[564,636) y[296,356)                       → 牌堆按钮 + 抽/弃/耗计数 + 显式重铸[R]按钮
```
**远征类场景**（地图/商店/事件/篝火/奖励/宝箱）
```
TOPBAR: y[0,28)  左→右：守夜人头像 24×24、灯芯 HP、余烬、遗物栏（16×16 图标，超出 12 个可横向滚动）、
                 秘药 3 格、牌组按钮、设置按钮
CONTENT: y[30,360)
```
渲染深度：地面 0、路径与地形装饰 1、结构物 5、塔 10+row、地面敌人 20+y、飞行敌人 60+y、投射物 70、光照遮罩与雾潮 75、特效 80、HUD 100、扇形抬起手牌 120、浮层与 Tooltip 200、对话框 300、Toast 400。

---

# 第二章：游戏设计文档（GDD）

## 2.1 游戏结构与时长预算（v3.0 · CR-04 / CR-05）

### 2.1.1 模式
| 模式 | 说明 | 解锁 |
|---|---|---|
| 内嵌引导战 Guided Floor 0 | 首局远征第 0 层的 **1 场 3 波引导战斗（≤ 6 分钟）**，教学转光束、光内建塔、升级与第 3 波“光束+冰火裂解”高伤连击，完成后直通第 1 层 | 初始首局自动进入；右上角可一键跳过 |
| 远征 Expedition | 主模式。选择守夜人 + 誓约等级，穿越 3 章（满足条件后 4 章） | 初始可用 |
| 每日雾潮 Daily | 以日期为种子，随机守夜人 + 2 个修正，支持平台排行榜与本地最高分 | 灯塔等级 3 |
| 自定义与种子分享 Custom | 自选/粘贴分享码种子、守夜人、誓约、任意修正组合（不计成就、熟练度、灯塔经验） | 灯塔等级 2 |

### 2.1.2 一局远征的结构
```mermaid
flowchart LR
  S["选择守夜人<br/>+ 誓约等级"] --> A1["第一章 雾岸<br/>7 层"]
  A1 --> A2["第二章 冰封港<br/>7 层"]
  A2 --> A3["第三章 腐殖林<br/>7 层"]
  A3 -->|"余烬之心已解锁"| A4["第四章 余烬之心<br/>篝火→商店→精英→终焉 Boss"]
  A3 -->|"未解锁或选择结束"| W["远征胜利"]
  A4 --> TE["真结局"]
```
每章 **7 层**：第 0–5 层为分支节点，第 6 层为 Boss（第 0 层必为战斗，第 2 层必为宝箱，第 5 层必为篝火，第 6 层为 Boss）。玩家每章约经过 3–4 场战斗、1 次事件、1 次商店、1 次宝箱、1 次篝火。

### 2.1.3 时长预算（设计目标，T-14 由无头模拟验证）
| 项 | 目标值 |
|---|---|
| 普通战斗（3 波，1x） | **1.5–2.5 分钟** |
| 精英战斗（4 波） | **2.5–3.5 分钟** |
| Boss 战斗（6 波） | **4.0–5.5 分钟** |
| 非战斗节点 | 0.5–1.0 分钟 |
| 一章 | 13–18 分钟（首个 Boss 约在第 15 分钟出现） |
| 一局胜利（3 章） | **40–55 分钟**；失败局平均 **15–30 分钟** |

### 2.1.4 进度路线（真结局 ≈ 20–32 小时，不靠压低经验拉时长）
| 阶段 | 累计时长 | 里程碑 |
|---|---|---|
| 黄金入门 | 0–1h | ≤ 6 分钟内嵌引导战（体验光束 + 冰火爆发）；灯塔 2 级解锁自定义与种子分享；约 15 分钟迎战首个 Boss，首次击败第 1 章 Boss 解锁**风暴术士** |
| 全角色速开 | 1–4h | 灯塔 3 级解锁**雾语者**与每日雾潮；灯塔 5 级解锁**铁卫**（**4 位守夜人 ≤ 4 小时全部解锁**） |
| 首胜与觉醒 | 4–8h | 第一次远征胜利（体验 Lv3 觉醒分支与超载连招） |
| 精通 | 8–18h | 四位守夜人各自至少胜利 1 次 → 解锁“余烬之心”（第四章）；灯塔 20 级满级（每级均为玩法内容） |
| 真结局 | 20–32h | 击败终焉 Boss“熄灯者”，观看真结局 |
| 长线重玩 | 32h–100h+ | 誓约 1–20（每位守夜人独立）、每日排行榜、40 个成就（含灯焰/边框外观奖励）、图鉴 100%、熟练度 10 级 |

**重玩性来源**：光照视野博弈 × 4 位守夜人（各自独特光照流派）× 12 塔 × 2 种 Lv3 觉醒分支（24 种质变形态）× 超载禁忌构筑 × ~40 件高规则占比遗物 × 雾潮战斗修正 × 程序化 7 层路线图 × 23 张含特殊地形地图（镜像 46 种）× 20 级誓约 × 12 种修正。

## 2.2 战斗规则

### 2.2.1 战斗参数来源
- 灯芯 HP：**来自远征**（跨战斗保留）。漏怪扣除；HP ≤ 0 → 战斗失败 = 远征失败（不死鸟之羽除外）。
- 灯芯护盾 Shield：**仅本场战斗**，漏怪伤害先扣护盾。战斗结束清零。
- 能量 Energy：上限 10（遗物可加），开局 5（遗物/誓约修正）。进入 build（第 1 波除外）+3；wave 中每 60 ticks +1。
- 物资 Supplies：每场战斗开局 30（遗物修正），击杀获得敌人 `supplies` 值，每波清空 +`10 + 2×波次序号(1起)`。用于升级塔与部分卡牌的额外费用（`supplyCost`）。战斗结束清零。
- 充能 Charge & **超载 Overload（CR-07）**：基础安全上限 10（部分禁忌遗物/风暴能力可突破至超载上限 16），**每打出一张法术牌 +1**。
  - **常规区间（0–9 层）**：法术伤害 ×`(1 + 0.04 × charge)`（上限 +36%）；
  - **超载区间（≥ 10 层）**：进入超载态，法术伤害 ×`(1 + 0.04 × 9 + 0.10 × (charge - 9))`（如 12 层为 +66%，16 层为 +106%），但每打出 1 张超载法术触发可见**过热代价**（灯芯受到 1 点护盾优先吸收的过热伤害，或核心光圈收缩 1 格持续 60 ticks）。战斗结束清零。

### 2.2.2 阶段（CR-03 布阵/战斗分离）
`build → wave → build → … → won | lost`
- **build**：无时限；可免费调整光束方向、出牌、重铸手牌、升级/觉醒、出售、使用秘药；“开始波次”进入 wave。
- **wave**：tick 推进；可随时拖动主光束、施放法术、使用秘药、升级/出售、提前呼叫下一波（`callNextWaveEarly`，获额外能量/物资奖励）。**为降低认知摩擦，wave 中打出 `tower` / `trap` / `barricade` 类部署牌费用 +1（`waveDeployCostAdd = 1`），法术与强化牌不加费**；且**暂停状态与瞄准 0.25x 子弹时间下均允许选牌与出牌**。
- 波次数（CR-04）：普通 **3**、精英 **4**、Boss **6**（由 waveGen 生成，见 §2.4）。

### 2.2.3 卡组与手牌
- 每场战斗开始：远征牌组全部洗入抽牌堆（Rng），抽 5 张（+遗物 `startDraw`）。
- 进入 build（第 1 波除外）：补抽至 5（`handSize`）。**v3.0（CR-03）取消 wave 中每 160 ticks 自动抽牌**（仅由过牌卡/遗物在 wave 中抽牌），减少实时读牌压力。
- **手牌重铸（`cycleCard`，对齐现网代码）**：`build` 与 `wave` 阶段均可花费 1 点能量，将指定 1 张手牌置入弃牌堆并立即抽 1 张（快捷键 `R` 或点击 HUD `重铸[R]` 按钮）。
- 手牌硬上限 8（遗物可加）。满时抽牌取消。抽牌堆空时洗入弃牌堆。
- 打出 → 弃牌堆；`exhaust` → 消耗堆（本场战斗内不再出现，战斗结束后仍在远征牌组）；**诅咒牌** `unplayable:true` 不能打出（特殊效果见 CONTENT §3.6）。
- **升级版卡牌**：牌组中以 `"<id>+"` 表示，使用 CONTENT 中“升级”列的覆盖值。

### 2.2.4 卡牌目标类型
| target | 合法条件 | 错误码 |
|---|---|---|
| `tile` | 在界内、非路径、非岩石、未被塔占用、**且该格当前光照等级 ≥ 1（微光或明亮，CR-01）** | `TILE_NOT_BUILDABLE` / `TILE_OCCUPIED` / `TILE_DARK` |
| `pathTile` | 是路径格、非出生点、非灯芯格、该格无结构物（**允许在暗格 `light===0` 放置陷阱/路障，CR-01**） | `TILE_NOT_PATH` / `TILE_OCCUPIED` |
| `point` | 点在 `[0,20)×[0,12)` | `INVALID_TARGET` |
| `tower` | 塔存在且满足附加条件（强化不能指向 aura 塔；未持有“无视强化上限”禁忌遗物时强化数 < 3；`upgradeTower`/`setTowerLevel` 不能指向 3 级塔） | `TOWER_NOT_FOUND` / `INVALID_TARGET` / `BOOST_LIMIT` / `MAX_LEVEL` |
| `none` | — | — |
另：能量不足 `NOT_ENOUGH_ENERGY`；物资不足 `NOT_ENOUGH_SUPPLIES`；诅咒 `UNPLAYABLE`；需要敌人的单体/链式效果在搜索半径内无敌人 `NO_ENEMY_IN_RANGE`；消耗充能的卡在充能为 0 时 `NO_CHARGE`；不可提前呼波 `CANNOT_CALL_EARLY`；Lv3 升级未选分支 `AWAKEN_BRANCH_REQUIRED`。**任何失败不消耗卡牌与资源。**

### 2.2.5 防御塔（含 Lv3 觉醒分支 · CR-07 与目标模式）
- 一格一塔，等级 1–3，升级消耗物资：`cost = round(upgradeCosts[level-1] × upgradeCostMul × upgradeCostBattleMul)`；`freeUpgrades > 0` 时费用为 0 并消耗 1 次。
- **Lv3 觉醒分支（CR-07）**：Lv2 升至 Lv3 时必须从该塔定义的 **`branch: 'A' | 'B'`** 二选一（12 塔共 24 种觉醒形态，见 CONTENT §4.1）；每条分支**必须改写攻击机制或触发规则**（例如单点→穿透、链跳→全屏感电、光环→聚能光束），不可仅做纯数值放大。`setTowerLevel(3)` 默认或由参数指定分支。
- 每级基础成长：伤害 ×`(1+0.4×(level−1))`，射程 +`0.25×(level−1)`，`slowPctAdd` 按塔定义；建于 `highground` 特殊地形的塔额外获得 **射程 +15%、伤害 +15%**；建于 `brazier_slot` 的塔自动点亮永久光源并附带周身微弱灼烧。
- 出售：返还 `floor(suppliesInvested × sellRefundRate)` 物资 + 1 能量；强化与觉醒随塔消失。
- 冷却：每 tick −1；≤0 且有合法可见目标时开火并重置；无目标停在 0。被**禁用**（`disabledTicks>0`）的塔不减冷却、不开火。
- 有效冷却 = `max(4, ceil(cooldownTicks × Π强化冷却倍率 × Π临时冷却倍率))`。
- 射程：塔格中心到敌人位置欧氏距离 ≤ 有效射程。
- **光照索敌约束（CR-01）**：防御塔只能选中**当前所在格光照 ≥ 1**，或**带有 ≥ 1 层咒印（雾语者显形）**、或处于瞬时照明范围内的存活敌人；暗格（`light===0`）中未显形敌人不可被塔选中。
- `hitsAir:false` 的塔不能以飞行敌人为目标，范围伤害也不影响飞行敌人。
- **目标选择（对齐 `setTowerTargetMode`）**：支持 `first`（progress 最大）/ `strong`（HP+护盾最大）/ `weak`（HP 最小）/ `air`（优先飞行）；快捷键 `T` 循环切换。**潜地**（burrowed）敌人不可被选中、不受任何伤害与状态。
- 攻击类型：`single`、`splash`、`pulse`、`chain`、`aura`、`pierce`（以及部分 Lv3 觉醒扩展的 `beam` / `nova` 行为）。
- `multishot`、`killGrowth`、`hexBonus`、命中即时结算、独立暴击判定保持不变。

### 2.2.6 结构物（陷阱与路障）
- 放置于 `pathTile`，一格一个。
- **陷阱**：**地面**敌人位置所在格 = 陷阱格时触发；每个陷阱对同一敌人只触发一次；每次触发消耗 1 次数（charges），用尽移除。`persistent` 陷阱不消耗次数，对格内地面敌人每 `intervalTicks` 生效，`durationTicks` 后移除。飞行与潜地敌人不触发。
- **路障**：拥有 HP。地面敌人 progress 抵达路障格中心进度时停止（`blockedBy = 路障 uid`），每 20 ticks 对路障造成 `attack` 伤害（多敌叠加）。HP ≤ 0 摧毁，敌人继续前进。`thorns`：每次被攻击对攻击者造成 thorns 点 physical 伤害；`blockedDamage`：对被阻挡敌人周期造成伤害。`invulnTicks>0` 时不掉血。不阻挡飞行与潜地敌人。
- 多路径共享的格子上的结构物对所有路径生效（以格坐标判定），路障中心进度按每条路径分别计算。

### 2.2.7 伤害公式（`core/sim/damage.ts`，严格按顺序 · v3.0 逐行写死）
```
raw = base
    × towerLevelMul × highgroundMul × awakenMul × boostDamageMul × (1 + auraBonus) × networkMul × hexBonusMul   // 非塔来源为 1
    × tempDamageMul                                    // tempBuff towerDamageMul（仅塔）
    × litMul                                           // 光照增伤：源塔或目标在明亮(light===2)时 ×1.25（CR-01）
    × relicElementMul[element] × relicGlobalMul        // 遗物/能力/誓约/雾潮修正
    × (source==='spell' ? chargeMul(charge) × target.spellResistMul : 1)  // charge<10: 1+0.04*c；charge>=10 超载: 1.36+0.10*(c-9)
    × (source==='structure' ? trapDamageMul × darkTrapMul : 1)            // 雾语者暗格陷阱额外乘区
    × (isCrit ? critMult : 1)
    × (target.shocked ? 1.15 : 1)
    × (element==='fire' && target.chilled ? 1.5 : 1)
    × fogDR                                            // 目标在暗格(light===0)且未显形、非无视迷雾法术时 ×0.5（CR-01）
    × (target.elementResist[element] ?? 1)             // phaseImmune 期间对应元素为 0
if element==='physical': raw = raw + physicalFlat − target.armor
raw = raw + target.hexStacks × 1
final = (element==='physical' && 未被免疫) ? max(1, round(raw)) : max(0, round(raw))
先扣 target.shield，再扣 hp
```
燃烧 DoT：base = 2×层数，fire，source `burn`，不暴击，无塔类乘区，享受遗物元素/全局修正（燃烧上限默认 5，可被炽热熔炉与禁忌遗物突破至无限）。

### 2.2.8 状态效果
| 状态 | 规则 |
|---|---|
| 冰冻 chill | 减速 `pct×(1−slowResist)`；重复施加取较大比例与较长时间；`chillDurationMul` 遗物乘持续；踏入 `mire` 泥沼格额外 -25% 移速 |
| 燃烧 burn | +层数（上限 5 + 遗物/能力，禁忌遗物可设为无限）；持续刷新为 60 ticks；每 20 ticks 结算；`burnNoExpire` 使其不过期 |
| 感电 shock | 受伤 ×1.15，40 ticks，刷新不叠加 |
| 咒印 hex | 上限 10 层；每层使每次受伤 +1；每 60 ticks 衰减 1 层；**带有 ≥1 层咒印的敌人无视迷雾隐匿（可被塔索敌且无 fogDR）** |
| 定身 root | 速度 0；Boss 持续 ×0.5；重复取较长 |
| 禁用（塔） | `disabledTicks` 内不冷却不开火；`towerFortify` 免疫 |
| 熄光（光源） | `extinguishedTicks` 内该塔/火盆不提供被动光照（CR-01 噬光蛾 / Boss 技能） |
`statusImmune` 中的状态对该敌人无效（施加返回 false，不产生事件）。`permanentChill`：所有敌人的减速取 `max(当前冰冻减速, value)`（受 slowResist 影响）。

### 2.2.9 敌人
- 地面敌人沿路径；**飞行敌人**沿“出生点格中心 → 灯芯格中心”直线飞行，progress 为已飞距离。
- 每 tick 前进 `speed × 0.05 × (1 − 有效减速) × mireMul × beamSlowMul × speedMul × 全局速度修正`（定身/被阻挡时为 0；明亮光束内 `beamSlowMul = 0.85`）。
- HP：`round(base.hp × act.hpMul × (1 + 0.04×floor) × (1 + 0.03×waveIndex) × enemyHpMul × (elite ? 2.5 : 1))`；Boss：`round(base.hp × bossHpMul)`；minion 使用召唤者所在战斗公式。
- 能力按 §3.2.2 `EnemyAbility`（v3.0 新增光规则能力：`fogStalker`、`extinguishLight`、`mirrorBeam`）；精英额外获得词缀（CONTENT §6）。
- 漏怪：先扣护盾后扣 HP，伤害 = `coreDamage + coreDamageAdd`。

### 2.2.10 Tick 更新顺序（确定性，禁止更改）
1. 刷怪器推进，生成敌人（uid 全局递增）。
2. 敌人状态与能力：燃烧 → 计时（冰冻/感电/定身/咒印衰减/潜地/相位免疫）→ 能力计时（召唤、治疗光环、护盾光环、闪现、禁用塔、**熄光**、再生、狂暴、分裂阈值、Boss 阶段检查）。
3. **光照与雾潮更新（`core/sim/light.ts` · CR-01）**：推进主光束定点数角（向 `beamTargetDeg10` 按转速上限收敛）、递减 `transientLights` 与光源 `extinguishedTicks`、重算 20×12 确定性整数光照场 `grid`（变更时发出 `lightChanged`）。
4. 塔禁用计时 −1；持续陷阱计时与生效；路障无敌计时。
5. 敌人移动（含路障阻挡与攻击、陷阱触发、泥沼减速与光束减速）；漏怪结算；灯芯 HP ≤ 0 → 不死鸟检查 → `lost`，本 tick 结束。
6. 塔按 uid 升序开火（仅索敌可见目标）；死亡立即标记、发放物资、触发 onDeath/孢子云与 `enemyKilled` 钩子。
7. 定时打击、临时增益计时、能量回复、`interval` 钩子（v3.0 移除 wave 自动抽牌计时）。
8. 移除死亡敌人、耗尽陷阱、被毁路障；本波清空（全部刷完且无存活敌人）→ 波次奖励物资 → `waveClear` 钩子 → 清除 `'wave'` 时长的临时增益 → 最后一波则 `won`，否则推进 `fogTideLevel` 并进入 `build`。

### 2.2.11 光照场、主光束、雾潮与特殊地形（`core/sim/light.ts` · CR-01 / CR-08）
1. **确定性整数光照网格**：20×12 每格光照 `light ∈ {0 暗, 1 微光, 2 明亮}`，由纯整数与定点数查表计算（严禁依赖 `Math.atan2` 或渲染层状态）：
   - 光束角 `beamAngleDeg10 ∈ [0, 3599]`（0.1° 精度），转速上限 `45`（4.5°/tick = 90°/秒；“灯塔过热”修正下减半）；
   - 预计算 3600 项整数三角表 `COS1000 / SIN1000`，以格子相对核心的整数向量点积判定锥角（默认半角 `22°`，射程 `12` 格），岩石格（`blocked`）沿射线投射确定性阴影遮挡；
   - 玩家在 `build` 或 `wave` 均可发送 `aimBeam` 命令拖拽转向光束。
2. **光源叠层规则（取最大）**：
   - 灯塔核心：基础微光半径 `4.5` 格、明亮半径 `2.2` 格；
   - 防御塔/结构物：携带 `lightRadius > 0` 且未被熄光时，提供对应半径微光（`ember_beacon` 与新光照塔中心区域提供明亮）；
   - 已点亮的 `brazier_slot` 火盆基座：建塔或被火系法术命中后永久点亮（半径 `2.5` 格微光 + 周身微弱灼烧）；
   - 瞬时光源（`transientLights`）：照明弹、风暴术士雷击落点等在持续 ticks 内点亮半径为明亮（`2`）。
3. **雾潮收缩（Fog Tide）**：每波开始时 `fogTideLevel += 1`，核心与被动塔光照半径按 `max(1.5, base - 0.35 × fogTideLevel)` 收缩（迫使玩家主动扩建光源或用光束救场）；第 3 章与 Boss 拥有主动“熄光”技能。
4. **4 位守夜人光照定位**：
   - **灯匠**：扩展光源网络（灯标、聚光镜、火盆协同，光圈越大越强）；
   - **风暴术士**：雷击落点自带瞬时强光（法术劈雾开视野 + 超载爆发）；
   - **雾语者**：反向利用黑暗（暗格陷阱伤害 +35%，咒印敌人无视雾潮显形）；
   - **铁卫**：光束推进配合路径路障（光束内路障减伤与反伤强化，把光束当推土机）。
5. **特殊地形（`specialTiles`，对齐现网代码并入规格）**：
   - `highground`（高地）：建造其上的塔射程 +15%、伤害 +15%；
   - `mire`（泥沼，位于路径）：经过的地面敌人移速 -25%；
   - `brazier_slot`（火盆基座）：建塔时自动点亮成为永久光源，且对周围 1.2 格敌人每 20t 附加 1 层燃烧。

## 2.3 远征规则

### 2.3.1 远征初始化
- 种子 `runSeed`（uint32）。牌组 = 守夜人初始牌组；遗物 = 初始遗物（熟练 8 后可选备选遗物）；秘药 3 空槽；HP = 守夜人 coreHp（誓约修正后）；余烬 99。
- 随机由 `hashSeed(runSeed, ...标签)` 派生独立 Rng：`hashSeed(seed,'map',act)`、`hashSeed(seed,'battle',nodeId)`、`hashSeed(seed,'reward',nodeId)`、`hashSeed(seed,'shop',nodeId)`、`hashSeed(seed,'event',nodeId)`、`hashSeed(seed,'boss',act)`。**同一节点读档重进结果完全相同（防 S/L）。**

### 2.3.2 路线图生成（`run/mapGen.ts`，第 1–3 章 · v3.0 压缩 7 层）
- 网格 **7 层 × 7 列**（`floorsPerAct = 7`）。第 6 层为单个 Boss 节点（列 3）。nodeId = `a{act}f{floor}c{col}`。
- 生成 6 条行走路径：第 0 层起点列 `rng.int(0,6)`，前两条起点必须不同列；之后每层 `col' = clamp(col + rng.int(−1,1), 0, 6)`；若新边与已有边交叉，依次重试其余候选；全部交叉则合并路径。
- 节点类型：第 0 层 `battle`；第 2 层 `treasure`；第 5 层 `rest`（誓约 19 改为 `battle`）；第 6 层 `boss`；其余按权重 battle 42、event 22、elite 16（floor ≥ 2，乘 `eliteWeightMul`）、rest 10（floor 3–4）、shop 10（floor ≥ 1）。约束：elite/rest/shop 不能与其任一父节点同类型；**每章至少 1 个 shop 且至少 1 个 rest**（若无 shop，将第 3–4 层按 (floor,col) 排序第一个 event 改为 shop）；违规重抽最多 10 次，仍违规设为 battle。
- **雾潮战斗修正预告（CR-08）**：每个 `battle`（35% 概率）与 `elite`（60% 概率）节点由 `hashSeed(seed, 'battleMod', nodeId)` 确定性抽取 1 个 `battleModifiers.json` 修正并直接记录在 `MapNode.battleMod` 上，路线图悬停/图标提前可见。
- 第 4 章固定线性：`a4f0 rest → a4f1 shop → a4f2 elite(固定 ember_guardian, 地图 a4_elite) → a4f3 boss(extinguisher, 地图 a4_boss)`。
- 玩家从第 0 层任意节点开始，此后只能沿边前进（`freeMapMove` 允许移动到下一层任意节点）。所有节点类型与雾潮修正全程可见。

### 2.3.3 节点
| 节点 | 内容 |
|---|---|
| battle | 地图从本章 6 张普通地图中随机（50% 水平镜像）；胜利奖励：余烬 15–20、卡牌三选一、40% 秘药 |
| elite | 同上地图池；精英出现于第 2 波与最后一波；奖励：余烬 30–40、遗物 1（common 50/uncommon 33/rare 17）、卡牌三选一（精英权重）、60% 秘药 |
| boss | 本章 2 个 Boss 中由 `hashSeed(seed,'boss',act)` 选 1（第 4 章固定）；奖励：余烬 80–100、稀有卡三选一、Boss 遗物三选一；进入下一章前恢复 75% 已损失 HP |
| event | 从本章事件池抽取本局未出现且已解锁的事件；池空时改为 battle |
| shop | 5 张卡（守夜人池 3 + 中立池 2，其中随机 1 张 5 折）、3 件遗物（2 件 common/uncommon/rare 按宝箱权重 + 1 件 shop 稀有度）、3 个秘药、移除卡牌服务（75 起，本局每用一次 +25，每个商店限 1 次） |
| rest | 二选一：休息（恢复 `30% + restHealAdd` 最大 HP）/ 锻造（升级 `forgeCount`(默认 1) 张卡）；`restHealDisabled` 时只能锻造 |
| treasure | 遗物 1 件（宝箱权重） |
| act4Choice | 击败第三章 Boss 且 `act4Unlocked` 时出现：进入余烬之心 / 结束远征（视为胜利） |

- 卡牌奖励：从“中立池 + 本守夜人专属池”中已解锁卡按稀有度加权抽 `3 + cardRewardChoices` 张不同卡（Boss 奖励只抽 rare）；可跳过。每张有 `upgradedRewardChance` 概率为升级版。
- 遗物不重复：已拥有的遗物不会再次出现在任何奖励/商店；对应池耗尽时降级到下一稀有度，全部耗尽给 50 余烬。
- 秘药栏满时获得新秘药需先丢弃一个或放弃。
- 战斗中见到的敌人、奖励/商店中出现的卡牌与遗物写入图鉴。

### 2.3.4 结算与分数
`score = floor((层数×5 + 精英×25 + Boss×100 + (胜利 ? 250 : 0) + (第4章胜利 ? 500 : 0)) × (1 + 0.05 × 誓约))`。分数 = 灯塔经验 = 该守夜人熟练度经验（custom 模式为 0）。

## 2.4 程序化波次与雾潮战斗修正（`waves/waveGen.ts`，纯函数 · CR-04 / CR-08）

输入：`act`、`floor`（0–6）、`nodeType`、`map`、`bossId`、`ascEffects`、`battleMod`、`seed`。
1. `battleBudget = act.baseBudget × (1 + act.floorGrowth × floor) × budgetMulByNode[nodeType]`。
2. 波次数 W = `wavesByNode[nodeType]`（v3.0：**battle 3、elite 4、boss 6**）。
3. 第 w 波（0 起）`waveBudget = battleBudget × (0.72 + 0.24 × w)`（结构性重拟合以压缩单场时长并提升紧凑感）。
4. 组数 `g = (w===0) ? 1 : rng.int(1, min(3, 1 + floor((w+1)/2)))`；每组预算 = waveBudget / g。
5. 每组选敌：候选 = `act.pool` 中 `minFloor ≤ floor` 且 `cost ≤ 组预算`，按 weight 加权；无候选时取 cost 最小者。`count = clamp(floor(组预算/cost), 1, 28)`；`intervalTicks = max(6, round(spawnIntervalTicks × (0.9 + 0.2×rng.next())))`；`delayTicks = 组序号 × 50`。
6. 出生点：按各路径长度加权随机；若本场激活 `tide_shift`（潮汐改道）修正，第 2 波起强制切换至次路径或镜像出生点。
7. 精英战：第 2 波与最后一波各追加 `count=1` 精英组：从 `act.elitePool` 加权选择，随机 `1 + eliteAffixAdd` 个不重复词缀，`delayTicks = 35`。
8. Boss 战：最后一波 = Boss（count 1，delay 0，出生点 0）+ 护卫组（预算 = waveBudget × 0.5，按步骤 5，delay 90）。
9. `doubleBossAct3`（誓约 20）：第三章 Boss 战最后一波同时出现本章两个 Boss，各 HP ×0.75。
10. 雾潮战斗修正（`battleMod`）由节点种子确定性传入并附加到 `BattleInit.hooks` 与 `BattleState.battleModId`。
11. 相同输入必须得到相同输出。

## 2.5 守夜人与光照流派（详表 CONTENT §1–§3）

| 守夜人 | 定位 | 光照机制 | 核心流派 | 灯芯 HP | 解锁（CR-05） |
|---|---|---|---|---|---|
| 灯匠 伊芙 | 塔防工程 | 扩展光源网络，光圈越广塔伤越高 | 冰火裂解 / 灯标高塔 / 熔炉觉醒 | 50 | 默认 |
| 风暴术士 卡伦 | 法术超载 | 雷击点产生瞬时强光开视野 + 超载爆发 | 超载电容 / 感电链 / 回响连发 | 50 | **首次击败第 1 章 Boss** |
| 雾语者 墨 | 暗影陷阱 | 暗格陷阱增伤 +35%，咒印敌无视雾潮显形 | 暗影陷阱阵 / 咒印引爆 / 控场拖延 | 52 | **灯塔 3 级** |
| 铁卫 格蕾塔 | 壁垒推进 | 光束内路障减伤与反伤强化，推土机推进 | 壁垒穿刺 / 物资经济 / 护盾反击 | 55 | **灯塔 5 级** |

## 2.6 局外成长（CR-05 重构）

### 2.6.1 灯塔等级 1–20（零纯外观填充）
- n 级升到 n+1 级所需经验 = `90 + 20×(n−1)`；**20 级满级**，每一级均解锁实质玩法内容（守夜人、模式、卡牌、规则型遗物、秘药、事件），不再用换色外观填充等级轨。
- 原 23–30 级外观（灯焰颜色、边框、称号）全部移至 **40 项成就奖励**。

### 2.6.2 守夜人熟练度 1–10
- 累计经验阈值 `[0,100,220,360,520,700,900,1120,1360,1620]`（第 i 项为达到 i+1 级）。
- 2–7 级：每级解锁 1 张该守夜人专属卡；8 级：解锁备选初始遗物；9 级：解锁换色外观；10 级：称号“<守夜人名>·大师”。

### 2.6.3 余烬誓约 0–20
- 每位守夜人独立；在誓约 N 胜利后解锁 N+1（上限 20）。誓约累积生效，详表 CONTENT §9（誓约 19 随 7 层地图指向第 5 层篝火）。

### 2.6.4 余烬之心与真结局
- 解锁：四位守夜人各至少胜利一次（任意誓约、standard 模式）。
- 击败熄灯者 → 真结局演出（6 段文字 + 灯塔逐层点亮动画）→ `trueEndingSeen = true`，结果记为 `trueEnding`，分数含第 4 章加成。

### 2.6.5 成就与图鉴
- 40 个成就（CONTENT §11，`big_hit_150` 升级为 `big_hit_1000` 并新增光照/觉醒成就），部分成就直接附带灯焰/边框外观解锁；达成弹 Toast + `sfx_achievement` + `PlatformAdapter.unlockAchievement`。
- 图鉴：卡牌、遗物、秘药、敌人、事件、觉醒形态；完成度 = 已记录条目 / 全部条目。

### 2.6.6 每日与自定义（种子分享）
- 每日（灯塔 3 级解锁）：种子 = `hashSeed('daily', YYYYMMDD)`；守夜人 = `keepers[seed % 4]`；全部内容视为解锁；随机 2 修正；通过 `PlatformAdapter` 对接排行榜并记录本地最高分。
- 自定义与种子分享（**灯塔 2 级解锁**）：支持一键复制/粘贴分享码（含种子/守夜人/誓约/修正）；不计成就、熟练度、灯塔经验。

## 2.7 `balance.json`（v3.0 基准）
```json
{
  "dataVersion": "3.0.0",
  "tickMs": 50,
  "battle": {
    "energyCap": 10, "startEnergy": 5, "energyRegenTicks": 60, "buildPhaseEnergyGain": 3,
    "waveDeployCostAdd": 1, "targetingTimeScale": 0.25,
    "handSize": 5, "maxHand": 8, "waveDrawTicks": 0,
    "startSupplies": 35, "waveClearSuppliesBase": 14, "waveClearSuppliesPerWave": 4,
    "boostLimit": 3, "sellRefundRate": 0.5, "sellEnergyRefund": 1,
    "minCooldownTicks": 4, "levelDamageMulPerLevel": 0.4, "levelRangeAddPerLevel": 0.25,
    "maxCharge": 10, "overloadMaxCharge": 16, "chargeSpellDamagePerCharge": 0.04, "overloadDamagePerCharge": 0.10,
    "maxConsumables": 3, "barricadeAttackIntervalTicks": 20, "pierceHalfWidth": 0.5,
    "beamHalfAngleDeg10": 220, "beamRangeTiles": 12, "beamTurnSpeedDeg10PerTick": 45,
    "beamDamageMul": 1.25, "beamEnemySpeedMul": 0.85, "fogDamageReduction": 0.5,
    "fogTideRadiusStep": 0.35, "coreDimRadius": 4.5, "coreBrightRadius": 2.2
  },
  "status": {
    "burn": { "damagePerStack": 2, "intervalTicks": 20, "durationTicks": 60, "maxStacks": 5 },
    "shock": { "damageTakenMul": 1.15, "durationTicks": 40 },
    "hex": { "flatPerStack": 1, "maxStacks": 10, "decayTicks": 60 },
    "root": { "bossDurationMul": 0.5 },
    "thermalShockMul": 1.5
  },
  "waveGen": {
    "waveBudgetBase": 0.72, "waveBudgetStep": 0.24, "maxGroups": 3, "maxGroupCount": 28,
    "groupDelayTicks": 50, "intervalJitter": 0.2, "minIntervalTicks": 6,
    "hpFloorGrowth": 0.06, "hpWaveGrowth": 0.04, "eliteHpMul": 2.5, "eliteDelayTicks": 35,
    "bossEscortBudgetMul": 0.5, "bossEscortDelayTicks": 90,
    "wavesByNode": { "battle": 3, "elite": 4, "boss": 6 },
    "budgetMulByNode": { "battle": 1.0, "elite": 1.25, "boss": 1.15 },
    "battleModChance": { "battle": 0.35, "elite": 0.60, "boss": 0.0 }
  },
  "run": {
    "startEmbers": 99, "floorsPerAct": 7, "mapColumns": 7, "mapWalks": 6,
    "treasureFloor": 2, "restFloor": 5,
    "nodeWeights": { "battle": 42, "event": 22, "elite": 16, "rest": 10, "shop": 10 },
    "eliteMinFloor": 2, "restMinFloor": 3, "restMaxFloor": 4, "shopMinFloor": 1,
    "restHealPct": 0.3, "actTransitionHealPct": 0.75, "cardRewardChoices": 3,
    "rarityWeights": {
      "battle": { "common": 58, "uncommon": 34, "rare": 8 },
      "elite": { "common": 45, "uncommon": 40, "rare": 15 }
    },
    "treasureWeights": { "common": 45, "uncommon": 35, "rare": 20 },
    "emberReward": { "battle": [18, 25], "elite": [35, 45], "boss": [85, 105] },
    "consumableDropChance": { "battle": 0.4, "elite": 0.65, "boss": 1.0 },
    "shop": {
      "keeperCards": 3, "neutralCards": 2, "relicCount": 3, "consumableCount": 3, "saleDiscount": 0.5,
      "cardPrice": { "common": [45, 55], "uncommon": [70, 80], "rare": [140, 160] },
      "relicPrice": { "common": [140, 160], "uncommon": [230, 260], "rare": [280, 320], "shop": [180, 200] },
      "consumablePrice": [40, 60], "removeBase": 75, "removeStep": 25
    }
  },
  "score": { "floor": 8, "elite": 25, "boss": 100, "win": 250, "act4Win": 500, "ascensionBonusPerLevel": 0.05 },
  "progression": {
    "accountXpBase": 90, "accountXpStep": 20, "accountMaxLevel": 20,
    "masteryThresholds": [0, 100, 220, 360, 520, 700, 900, 1120, 1360, 1620],
    "historyLimit": 50
  }
}
```
> **平衡调整权限（v3.0 更新）**：
> - 带 `CR-xx` 编号的**结构性调整**不受 ±30% 幅度限制，但必须全部记入 `docs/BALANCE_LOG.md` 并标注 `CR-xx 结构性调整`；
> - 日常平衡微调仍保持单项幅度 ≤ 文档值 ±30%，并记录于 `docs/BALANCE_LOG.md`。

## 2.8 主流程状态机（`core/flow/gameFlow.ts`）

```mermaid
stateDiagram-v2
  [*] --> boot
  boot --> mainMenu: BOOT_DONE
  mainMenu --> prologue: START_PROLOGUE
  prologue --> mainMenu: PROLOGUE_END
  mainMenu --> keeperSelect: NEW_RUN
  mainMenu --> runMap: CONTINUE_RUN
  mainMenu --> codex: OPEN_CODEX
  mainMenu --> profile: OPEN_PROFILE
  codex --> mainMenu: BACK
  profile --> mainMenu: BACK
  keeperSelect --> mainMenu: BACK
  keeperSelect --> runMap: START_RUN
  runMap --> battle: ENTER_BATTLE
  runMap --> event: ENTER_EVENT
  runMap --> shop: ENTER_SHOP
  runMap --> rest: ENTER_REST
  runMap --> treasure: ENTER_TREASURE
  battle --> reward: BATTLE_WON
  battle --> runSummary: RUN_LOST
  event --> battle: EVENT_BATTLE
  event --> runMap: NODE_DONE
  reward --> runMap: NODE_DONE
  shop --> runMap: NODE_DONE
  rest --> runMap: NODE_DONE
  treasure --> runMap: NODE_DONE
  reward --> runSummary: RUN_WON
  runMap --> runSummary: RUN_WON
  runMap --> mainMenu: QUIT_TO_MENU
  battle --> mainMenu: QUIT_TO_MENU
  runMap --> runSummary: ABANDON
  runSummary --> mainMenu: CONTINUE
```
非法转换抛 `FlowError`。`CONTINUE_RUN` 后若 `run.pending` 非空，RunMapScene 立即转入对应节点场景（battle 从检查点恢复；act4Choice 在地图场景弹窗）。

## 2.9 存档（v3 · CR-01 / CR-09）
- **存储抽象（`StorageAdapter`）**：Web 端使用 `localStorage`，桌面/Steam 端使用本地文件与 Steam Cloud；键名维持 `emberlight.profile`（主）、`emberlight.profile.bak`、`emberlight.profile.incompatible`。
- **v2 → v3 迁移（`migrateV2ToV3`）**：完整保留玩家 `account`（等级限制上限 20）、`keepers`、`unlocks`（清理已删内容 token）、`codex`、`achievements`、`history`、`totals`、`settings`（补齐新增无障碍默认值），仅将不兼容的旧 v2 进行中对局 `run` 置为 `null` 并弹出温和提示。
- **热更新检查点兜底**：`BattleCheckpoint` 记录 `dataVersion`，读档发现 `dataVersion !== config.balance.dataVersion` 时，优雅降级为从本场战斗第 1 波 `build` 重新开始，绝不炸档。
- 信封 `{payload, checksum}`（FNV-1a 32，8 位小写 hex）与自动保存时机维持不变。

## 2.10 构建目标与 Steam 新品节 Demo（CR-10）
- 环境变量 `VITE_BUILD_TARGET = 'full' | 'demo'`（默认 `full`），配合 `src/data/contentFlags.json` 在构建期与 `loadConfig.ts` 中裁剪内容：
  - **Demo 白名单**：守夜人 `lamplighter` + `stormcaller`、章节 `act1`（7 层 + 1 个 Boss）、约 40 张核心卡、14 件遗物、第 1 章全部敌人与精英；
  - 构建期裁剪确保 `dist/` 产物中不含第 2–4 章敌人或未开放卡牌 ID；
  - 击败第 1 章 Boss 后进入 Demo 结算与愿望单 CTA 界面，提供可导入正式版的**进度导出码**（无损继承熟练度、解锁与成就）。

---

# 第三章：系统架构与模块契约

## 3.1 模块划分

```mermaid
flowchart TB
  subgraph core["src/core（纯 TS）"]
    CFG["config"] --> SIM["sim/BattleSim"]
    CFG --> RUN["run/RunManager"]
    WG["waves/waveGen"] --> RUN
    RUN -->|"BattleInit"| SIM
    SIM -->|"BattleOutcome"| RUN
    HOOK["sim/hooks"] --> SIM
    RH["run/runHooks"] --> RUN
    META["meta/*"] --> RUN
    SAVE["save/SaveManager"] --> META
    FLOW["flow/GameFlow"]
    BOT["bot/*"] --> RUN
  end
  subgraph render["src/render（Phaser）"]
    SCN["Scenes"] --> RUN
    SCN --> SIM
    SCN --> FLOW
    SIM -->|"SimEvent[]"| MAP["eventMapper"] --> FX["fxDirector"]
    MAP --> AUD["AudioManager"]
  end
```

| 模块 | 职责 |
|---|---|
| `core/hash.ts` | `hashSeed(...parts)`：FNV-1a 32 于 `parts.join('|')`，返回 uint32 |
| `core/sim/*` | 战斗全部规则；`hooks.ts` 汇总遗物/能力/誓约/修正为 `BattleModifiers` 并处理触发型钩子 |
| `core/waves/waveGen` | §2.4 |
| `core/run/*` | 远征：路线图、节点、奖励、商店、篝火、宝箱、事件执行、分数、运行级钩子 |
| `core/meta/*` | 档案、经验与等级、解锁、誓约、成就、图鉴、每日种子、BattleInit 组装 |
| `core/save/*` | 存档读写、校验、迁移、清洗 |
| `core/bot/*` | 战斗机器人、远征机器人、节奏估算 |

## 3.2 关键类型（`src/core/types.ts`，原样实现，可增不可改）

> **效果书写约定**：CONTENT.md 中效果写作 `kind(参数1, 参数2, …)`，参数按下列类型定义中**字段出现顺序**对应（可选字段省略时不写；状态写作 `chill(0.5,80)`、`burn(2)`、`shock(40)`、`hex(3)`、`root(40)`）。多个效果以 `+` 连接。

### 3.2.1 基础
```ts
export type CardId = string; export type TowerId = string; export type StructureId = string;
export type EnemyId = string; export type RelicId = string; export type ConsumableId = string;
export type KeeperId = string; export type MapId = string; export type ActId = string;
export type EventId = string; export type PowerId = string; export type AffixId = string;
export type CardInstance = string;   // "fireball" 或升级版 "fireball+"

export type Element = 'physical' | 'fire' | 'frost' | 'lightning' | 'none';
export type CardType = 'tower' | 'spell' | 'boost' | 'trap' | 'barricade' | 'curse';
export type Rarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'curse';
export type RelicRarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'shop' | 'boss' | 'forbidden';
export type TargetType = 'tile' | 'pathTile' | 'point' | 'tower' | 'none';
export type AttackType = 'single' | 'splash' | 'pulse' | 'chain' | 'aura' | 'pierce' | 'beam';
export type Targeting = 'first' | 'strongest' | 'none';
export type TowerTargetMode = 'first' | 'strong' | 'weak' | 'air';
export type AwakenBranch = 'A' | 'B';
export type LightLevel = 0 | 1 | 2;  // 0=暗, 1=微光, 2=明亮
export type SpecialTileKind = 'highground' | 'mire' | 'brazier_slot';
export type StatusKind = 'chill' | 'burn' | 'shock' | 'hex' | 'root';
export type NodeType = 'battle' | 'elite' | 'boss' | 'event' | 'shop' | 'rest' | 'treasure';
export type UnlockRule =
  | { type: 'default' }
  | { type: 'account'; level: number }
  | { type: 'mastery'; level: number }
  | { type: 'bossClear'; act: number };
export interface Vec2 { x: number; y: number }
export interface TileCoord { col: number; row: number }
export interface SpecialTileDef { col: number; row: number; kind: SpecialTileKind }
```

### 3.2.2 战斗内容定义
```ts
export type StatusApply =
  | { type: 'chill'; slowPct: number; durationTicks: number }
  | { type: 'burn'; stacks: number }
  | { type: 'shock'; durationTicks: number }
  | { type: 'hex'; stacks: number }
  | { type: 'root'; durationTicks: number };

export type TempStat = 'towerDamageMul' | 'towerCooldownMul' | 'auraBonusMul' | 'killSupplies' | 'enemySpeedMul';

export type CardEffect =
  // —— 放置 ——
  | { kind: 'buildTower'; towerId: TowerId; level?: 1 | 2 | 3 }
  | { kind: 'buildStructure'; structureId: StructureId }
  // —— 伤害 ——
  | { kind: 'areaDamage'; damage: number; element: Element; radius: number; applyStatus?: StatusApply }
  | { kind: 'damageAll'; damage: number; element: Element; applyStatus?: StatusApply }
  | { kind: 'singleTarget'; damage: number; element: Element; searchRadius: number; applyStatus?: StatusApply }
  | { kind: 'chainDamage'; damage: number; element: Element; chains: number; falloff: number; searchRadius: number; applyStatus?: StatusApply }
  | { kind: 'randomHits'; hits: number; damage: number; element: Element }
  | { kind: 'consumeChargeDamage'; perCharge: number; element: Element; chains: number }   // 首目标 strongest，链跳衰减 0.8，搜索 1.5
  | { kind: 'chargeScaledDamageAll'; perCharge: number; element: Element }                // 不消耗充能
  | { kind: 'damageStatused'; damage: number; element: Element; status: StatusKind }
  | { kind: 'detonateHex'; perStack: number }                                               // none 元素，结算后清除咒印
  | { kind: 'shieldBash'; mul: number; radius: number }                                     // 目标点，伤害 = 护盾×mul，physical
  // —— 控制 ——
  | { kind: 'applyStatusAll'; status: StatusApply }
  | { kind: 'areaStatus'; radius: number; status: StatusApply }
  | { kind: 'spreadHex'; radius: number }                                                   // 半径内敌人咒印设为其中最大值
  | { kind: 'pushBack'; radius: number; distance: number; bossMul: number }                // radius=0 表示全体
  // —— 资源 ——
  | { kind: 'gainEnergy'; amount: number }
  | { kind: 'gainSupplies'; amount: number }
  | { kind: 'gainSuppliesPct'; pct: number; max: number }
  | { kind: 'suppliesFromHex'; perStack: number }
  | { kind: 'gainCharge'; amount: number }
  | { kind: 'convertCharge'; chargeCost: number; energyGain: number }
  | { kind: 'drawCards'; count: number }
  | { kind: 'drawByType'; cardType: CardType; count: number }     // 从抽牌堆按顺序抽该类型
  | { kind: 'returnFromDiscard'; count: number }                  // 随机
  | { kind: 'returnLastSpell' }                                    // 弃牌堆中最近进入的法术牌（不含自身）回手
  | { kind: 'healCore'; amount: number }
  | { kind: 'shieldCore'; amount: number }
  // —— 规则修改 ——
  | { kind: 'nextSpellRepeat'; count: number }
  | { kind: 'nextCardCostReduce'; cardType: CardType; amount: number; count: number }
  | { kind: 'freeUpgrades'; count: number }
  | { kind: 'upgradeCostBattleMul'; mul: number; floor: number }
  // —— 塔目标效果（target=tower） ——
  | { kind: 'upgradeTower' }
  | { kind: 'setTowerLevel'; level: 3; damageMul: number }
  | { kind: 'towerDamageMul'; mul: number }
  | { kind: 'towerRangeAdd'; add: number }
  | { kind: 'towerCooldownMul'; mul: number }
  | { kind: 'towerOnHitStatus'; status: StatusApply }
  | { kind: 'towerMultishot'; add: number }
  | { kind: 'towerChargeScaling'; perCharge: number }
  | { kind: 'towerKillSupplies'; amount: number }
  | { kind: 'towerFortify'; damageMul: number }
  | { kind: 'towerNetwork'; perTowerBonus: number; radius: number }
  // —— 结构物 ——
  | { kind: 'trapRecharge'; amount: number }
  | { kind: 'barricadeHeal'; amount: number }
  | { kind: 'barricadeInvuln'; durationTicks: number }
  // —— 持续 / 条件 ——
  | { kind: 'tempBuff'; stat: TempStat; value: number; durationTicks: number | 'wave'; element?: Element }
  | { kind: 'timedStrike'; everyTicks: number; durationTicks: number; damage: number; element: Element }
  | { kind: 'battlePower'; powerId: PowerId }
  | { kind: 'conditional'; coreHpBelowPct: number; then: CardEffect[] };

export interface CardStats { cost: number; supplyCost: number; effects: CardEffect[]; exhaust: boolean; description: string }
export interface CardDef extends CardStats {
  id: CardId; name: string; type: CardType; rarity: Rarity; target: TargetType;
  pool: 'neutral' | KeeperId | 'curse'; unplayable: boolean;
  curseEffect: 'loseEnergyOnDraw' | 'towerDamagePenaltyInHand' | 'loseEmbersAtBattleEnd' | 'none';
  upgraded: Partial<CardStats> & { description: string };
  iconFrame: number; unlock: UnlockRule;
}

export interface TowerAwakeningDef {
  branch: AwakenBranch; nameKey: string; descKey: string;
  attackOverride?: AttackType; ruleId: string;   // 必须改写攻击机制或触发规则（CR-07）
  damageMul?: number; rangeAdd?: number; cooldownMul?: number; lightRadiusAdd?: number;
}

export interface TowerDef {
  id: TowerId; name: string; nameKey?: string; element: Element; attack: AttackType;
  damage: number; range: number; cooldownTicks: number; targeting: Targeting; hitsAir: boolean;
  lightRadius: number;                           // CR-01：被动微光半径（0=无被动光）
  brightRadius?: number;                         // 中心明亮光半径（光照塔/灯标）
  splashRadius?: number; chainCount?: number; chainFalloff?: number; chainSearchRadius?: number;
  onHit: StatusApply[]; critChance: number; critMult: number;
  upgradeCosts: [number, number];
  perLevel: { damageMul: number; rangeAdd: number; slowPctAdd: number };
  awakenings: [TowerAwakeningDef, TowerAwakeningDef];   // CR-07：Lv3 二选一觉醒分支
  aura?: { radius: number; damageBonus: [number, number, number]; goldPerKill: number };
  killGrowth?: { damagePerKill: number; max: number };
  hexBonus?: { minStacks: number; damageMul: number };
  spriteKey: string;
}

export interface StructureDef {
  id: StructureId; name: string; nameKey?: string; kind: 'trap' | 'barricade' | 'lantern';
  lightRadius?: number;
  charges?: number; persistent?: { intervalTicks: number; durationTicks: number };
  trigger?: { damage: number; element: Element; applyStatus: StatusApply[]; pushBack?: { distance: number; bossMul: number }; darkDamageMul?: number };
  hp?: number; thorns?: number; blockedDamage?: { damage: number; intervalTicks: number };
  spriteKey: string;
}

export type EnemyAbility =
  | { kind: 'flying' }
  | { kind: 'onDeathSpawn'; enemy: EnemyId; count: number }
  | { kind: 'summon'; enemy: EnemyId; count: number; everyTicks: number }
  | { kind: 'healAura'; pct: number; radius: number; everyTicks: number }
  | { kind: 'shieldAura'; amount: number; radius: number; everyTicks: number; includeSelf: boolean }
  | { kind: 'burrow'; everyTicks: number; durationTicks: number }
  | { kind: 'blink'; everyTicks: number; distance: number }
  | { kind: 'disableTowers'; everyTicks: number; count: number; durationTicks: number; selection: 'random' | 'nearest' }
  | { kind: 'splitAtHp'; thresholdPct: number; enemy: EnemyId; count: number }
  | { kind: 'phaseImmune'; element: Element; everyTicks: number; durationTicks: number; summon?: { enemy: EnemyId; count: number } }
  | { kind: 'sporeCloud'; radius: number; cooldownMul: number; durationTicks: number }
  | { kind: 'regen'; pct: number; everyTicks: number }
  | { kind: 'enrage'; thresholdPct: number; speedMul: number }
  // —— CR-01 光规则能力 ——
  | { kind: 'fogStalker'; darkSpeedMul: number; darkRegenPct: number }          // 暗格加速+再生，入光显形减速
  | { kind: 'extinguishLight'; everyTicks: number; radius: number; durationTicks: number } // 熄灭附近塔/火盆光源
  | { kind: 'mirrorBeam'; deflectDamage: number }                               // 位于光束中时将光能折射伤及最近塔护盾/禁用或反弹
  | { kind: 'bossPhases'; phases: Array<{ atHpPct: number; speedMul: number; spellResistMul?: number; summonNow?: { enemy: EnemyId; count: number }; extinguishAllTicks?: number; addAbilities: EnemyAbility[] }> };

export interface EnemyDef {
  id: EnemyId; name: string; nameKey?: string; act: number; role: 'normal' | 'elite' | 'boss' | 'minion';
  hp: number; speed: number; armor: number; supplies: number; coreDamage: number; attack: number;
  cost: number; spawnIntervalTicks: number;
  slowResist: number; spellResistMul: number;
  elementResist: Partial<Record<Element, number>>;
  statusImmune: StatusKind[]; abilities: EnemyAbility[];
  size: 20 | 40; spriteKey: string; color: string; shape: 'blob' | 'quad' | 'wolf' | 'shell' | 'wing' | 'tall' | 'boss';
}

export interface AffixDef { id: AffixId; name: string; speedMul: number; armorAdd: number; spellResistMul: number; shieldPct: number; addAbilities: EnemyAbility[]; statusImmune: StatusKind[]; slowResistSet?: number }
export interface MapDef { id: MapId; act: number; kind: 'normal' | 'boss' | 'fixed'; name: string; paths: TileCoord[][]; blocked: TileCoord[]; specialTiles: SpecialTileDef[] }
export interface BattleModifierDef { id: string; name: string; nameKey?: string; description: string; descKey?: string; effects: HookEffect[]; iconFrame: number }
export interface ActDef {
  id: ActId; index: 1 | 2 | 3 | 4; name: string; bgm: string; bossBgm: string;
  palette: { ground: string; path: string };
  baseBudget: number; floorGrowth: number; hpMul: number;
  pool: Array<{ enemy: EnemyId; weight: number; minFloor: number }>;
  elitePool: Array<{ enemy: EnemyId; weight: number }>;
  bosses: EnemyId[]; normalMaps: MapId[]; bossMap: MapId; events: EventId[];
}
export interface PrologueDef { battles: Array<{ map: MapId; coreHp: number; deck: CardInstance[]; waves: WaveDef[]; tutorialSteps: Array<{ trigger: 'start' | 'firstCardDrawn' | 'firstTowerBuilt' | 'waveStarted' | 'waveCleared' | 'supplies30'; text: string; highlight: string | null }> }> }
```

### 3.2.3 统一钩子效果（遗物 / 能力 / 誓约 / 修正）
```ts
export type TriggerType = 'battleStart' | 'waveStart' | 'waveClear' | 'cardPlayed' | 'spellPlayed' | 'towerBuilt' | 'enemyKilled' | 'coreDamaged' | 'interval';

export type HookEffect =
  // —— 战斗静态修正 ——
  | { kind: 'startEnergy'; value: number } | { kind: 'energyCap'; value: number }
  | { kind: 'energyRegenTicks'; value: number }
  | { kind: 'startCharge'; value: number } | { kind: 'maxCharge'; value: number }
  | { kind: 'startSupplies'; value: number } | { kind: 'startShield'; value: number }
  | { kind: 'startDraw'; value: number } | { kind: 'maxHand'; value: number } | { kind: 'handSize'; value: number }
  | { kind: 'upgradeCostMul'; value: number }
  | { kind: 'elementDamageMul'; element: Element; value: number }
  | { kind: 'globalDamageMul'; value: number; when: 'always' | 'eliteOrBoss' | 'coreBelowHalf' }
  | { kind: 'level3DamageMul'; value: number } | { kind: 'physicalFlat'; value: number }
  | { kind: 'burnMaxStacks'; value: number } | { kind: 'burnNoExpire' }
  | { kind: 'chillDurationMul'; value: number }
  | { kind: 'towerRangeAdd'; value: number } | { kind: 'auraRadiusAdd'; value: number } | { kind: 'multishot'; value: number }
  | { kind: 'trapDamageMul'; value: number } | { kind: 'trapChargesAdd'; value: number } | { kind: 'barricadeHpMul'; value: number }
  | { kind: 'killSupplies'; value: number } | { kind: 'sellRefundRate'; value: number }
  | { kind: 'enemyHpMul'; value: number } | { kind: 'enemySpeedMul'; value: number }
  | { kind: 'enemySpawnStatus'; status: StatusApply } | { kind: 'firstWaveEnemySpeedMul'; value: number }
  | { kind: 'firstTowerBoost'; effect: CardEffect } | { kind: 'firstTowerCardDiscountPerWave'; value: number }
  | { kind: 'coreDamageAdd'; value: number } | { kind: 'permanentChill'; value: number }
  | { kind: 'spellCostDelta'; value: number } | { kind: 'towerCostDelta'; value: number }
  // —— 触发型 ——
  | { kind: 'trigger'; on: TriggerType; effects: CardEffect[]; chance?: number; everyN?: number;
      cooldownTicks?: number; everyTicks?: number; filter?: { cardType?: CardType; minHex?: number; firstOnly?: boolean } }
  // —— 远征级 ——
  | { kind: 'maxCoreHp'; value: number } | { kind: 'startHpPct'; value: number }
  | { kind: 'cardRewardChoices'; value: number } | { kind: 'upgradedRewardChance'; value: number }
  | { kind: 'shopPriceMul'; value: number } | { kind: 'shopItemCountDelta'; value: number }
  | { kind: 'restHealAdd'; value: number } | { kind: 'restHealDisabled' } | { kind: 'forgeCount'; value: number }
  | { kind: 'emberGainMul'; value: number } | { kind: 'battleEndEmbers'; value: number } | { kind: 'eliteEmberMul'; value: number }
  | { kind: 'freeMapMove' } | { kind: 'consumableDropMul'; value: number } | { kind: 'phoenix' }
  | { kind: 'onPickup'; heal?: number; addCurse?: CardId; embers?: number; randomRelics?: number }
  | { kind: 'eventDamageMul'; value: number } | { kind: 'startCurse'; card: CardId } | { kind: 'startRandomTraps'; count: number }
  | { kind: 'eliteAffixAdd'; value: number } | { kind: 'eliteWeightMul'; value: number } | { kind: 'bossHpMul'; value: number }
  | { kind: 'removePreBossRest' } | { kind: 'doubleBossAct3' } | { kind: 'noShops' } | { kind: 'allCardsUnlocked' };

export interface RelicDef { id: RelicId; name: string; nameKey?: string; description: string; descKey?: string; rarity: RelicRarity; tag: 'rule' | 'stat'; pool: 'neutral' | KeeperId; effects: HookEffect[]; iconFrame: number; unlock: UnlockRule }
export interface PowerDef { id: PowerId; name: string; description: string; effects: HookEffect[] }
export interface ConsumableDef { id: ConsumableId; name: string; description: string; target: TargetType; effects: CardEffect[]; iconFrame: number; color: string; unlock: UnlockRule }
export interface AscensionDef { level: number; description: string; effects: HookEffect[] }
export interface ModifierDef { id: string; name: string; description: string; effects: HookEffect[] }
```

### 3.2.4 守夜人、事件、解锁、成就
```ts
export interface KeeperDef {
  id: KeeperId; name: string; title: string; description: string; coreHp: number;
  starterDeck: Array<{ card: CardId; count: number }>;
  starterRelic: RelicId; altStarterRelic: RelicId;
  showCharge: boolean; color: string; portraitFrame: number;
  unlock: { type: 'default' } | { type: 'account'; level: number };
}

export type EventOutcome =
  | { kind: 'embers'; amount: number } | { kind: 'heal'; pct: number } | { kind: 'damage'; amount: number }
  | { kind: 'maxHp'; amount: number }
  | { kind: 'card'; card: CardId | 'randomCommon' | 'randomUncommon' | 'randomRare' }
  | { kind: 'chooseCard'; rarity: 'any' | 'rare'; count: number }
  | { kind: 'removeCard'; count: number } | { kind: 'upgradeCard'; count: number; random: boolean }
  | { kind: 'transformCard'; count: number } | { kind: 'duplicateCard' }
  | { kind: 'relic'; relic: RelicId | 'randomCommon' | 'randomUncommon' | 'randomRare' }
  | { kind: 'consumable'; consumable: ConsumableId | 'random' }
  | { kind: 'curse'; card: CardId } | { kind: 'battle'; nodeType: 'battle' | 'elite' }
  | { kind: 'chance'; p: number; success: EventOutcome[]; failure: EventOutcome[] };
export interface EventChoice { label: string; requires?: { embersAtLeast?: number; hpAbove?: number; hasCardType?: CardType }; outcomes: EventOutcome[]; resultText: string }
export interface EventDef { id: EventId; title: string; text: string; acts: number[]; choices: EventChoice[]; unlock: UnlockRule }

export type UnlockToken = `keeper:${string}` | `card:${string}` | `relic:${string}` | `consumable:${string}` | `event:${string}` | 'mode:daily' | 'mode:custom' | `cosmetic:${string}`;
export interface UnlockLevelDef { level: number; tokens: UnlockToken[]; title: string }

export type AchievementCondition =
  | { kind: 'winWithKeeper'; keeper: KeeperId | 'any' } | { kind: 'winAscension'; level: number; keeper: KeeperId | 'any' }
  | { kind: 'reachAct'; act: number } | { kind: 'defeatBoss'; boss: EnemyId }
  | { kind: 'winWithDeckAtMost'; size: number } | { kind: 'winWithDeckAtLeast'; size: number }
  | { kind: 'winWithRelicsAtLeast'; count: number } | { kind: 'winWithoutRest' } | { kind: 'winWithoutTowerCards' }
  | { kind: 'winFullHp' } | { kind: 'totalKills'; count: number } | { kind: 'totalRuns'; count: number }
  | { kind: 'killsInBattle'; count: number } | { kind: 'damageInHit'; amount: number } | { kind: 'maxChargeReached' }
  | { kind: 'hexStacksOnEnemy'; stacks: number } | { kind: 'barricadeBlockedDamage'; amount: number }
  | { kind: 'suppliesInBattle'; amount: number } | { kind: 'trueEnding' } | { kind: 'accountLevel'; level: number }
  | { kind: 'masteryLevel'; level: number; keeper: KeeperId | 'any' } | { kind: 'codexPercent'; pct: number }
  | { kind: 'dailyCompleted'; count: number };
export interface AchievementDef { id: string; name: string; description: string; condition: AchievementCondition; iconFrame: number }
```

### 3.2.5 战斗运行时
```ts
export type BattlePhase = 'build' | 'wave' | 'won' | 'lost';

export interface EnemyState {
  uid: number; defId: EnemyId; elite: boolean; affixes: AffixId[];
  hp: number; maxHp: number; shield: number; armor: number;
  pathIndex: number; progress: number; pos: Vec2; flying: boolean; alive: boolean;
  speedMul: number; spellResistMul: number; slowResist: number; statusImmune: StatusKind[];
  chill: { pct: number; ticks: number } | null;
  burn: { stacks: number; ticks: number; nextTickIn: number; sourceTowerUid: number | null } | null;
  shockTicks: number; hex: { stacks: number; decayIn: number } | null; rootTicks: number;
  burrowedTicks: number; phaseImmune: { element: Element; ticks: number } | null; blockedBy: number | null;
  abilities: EnemyAbility[];            // def.abilities + 词缀追加
  abilityTimers: number[];              // 与 abilities 同序
  phaseIndex: number; splitDone: boolean; enraged: boolean;
}
export interface BoostApplied { cardId: CardInstance; effect: CardEffect }
export interface TowerState {
  uid: number; defId: TowerId; tile: TileCoord; level: 1 | 2 | 3; awakening: AwakenBranch | null;
  targetMode: TowerTargetMode; cooldown: number;
  boosts: BoostApplied[]; suppliesInvested: number; disabledTicks: number; extinguishedTicks: number; killGrowth: number;
  stats: { damage: number; kills: number };
}
export interface TransientLight { x: number; y: number; radius: number; level: 1 | 2; remainingTicks: number }
export interface LightState {
  grid: LightLevel[];                    // 长度 240（row * 20 + col）
  beamAngleDeg10: number;                // 0..3599 定点数 0.1°
  beamTargetDeg10: number;
  beamTurnSpeedDeg10: number;
  fogTideLevel: number;
  litBraziers: string[];                 // 已点亮的 brazier_slot tileKey
  transientLights: TransientLight[];
}
export interface StructureState {
  uid: number; defId: StructureId; tile: TileCoord; charges: number; remainingTicks: number;
  intervalIn: number; hp: number; maxHp: number; invulnTicks: number; triggeredUids: number[];
}
export interface DeckState { drawPile: CardInstance[]; hand: CardInstance[]; discardPile: CardInstance[]; exhausted: CardInstance[] }

export interface BattleModifiers {
  startEnergy: number; energyCap: number; energyRegenTicks: number; startCharge: number; maxCharge: number;
  startSupplies: number; startShield: number; startDraw: number; maxHand: number; handSize: number;
  upgradeCostMul: number; elementDamageMul: Record<Element, number>;
  globalDamageMul: { always: number; eliteOrBoss: number; coreBelowHalf: number };
  level3DamageMul: number; physicalFlat: number; burnMaxStacks: number; burnNoExpire: boolean; chillDurationMul: number;
  towerRangeAdd: number; auraRadiusAdd: number; multishot: number; trapDamageMul: number; trapChargesAdd: number;
  barricadeHpMul: number; killSupplies: number; sellRefundRate: number; enemyHpMul: number; enemySpeedMul: number;
  enemySpawnStatus: StatusApply[]; firstWaveEnemySpeedMul: number; firstTowerBoost: CardEffect[];
  firstTowerCardDiscountPerWave: number; coreDamageAdd: number; permanentChill: number;
  spellCostDelta: number; towerCostDelta: number;
}

export interface BattleStats {
  ticks: number; kills: number; leaks: number; cardsPlayed: number; spellsPlayed: number; towerCardsPlayed: number;
  suppliesEarned: number; maxSupplies: number; energySpent: number; wavesCleared: number; maxHit: number;
  maxChargeReached: number; maxHexOnEnemy: number; barricadeDamageTaken: number;
  damageByTower: Record<TowerId, number>; damageBySpell: number; damageByStructure: number; coreDamageTaken: number;
}

export interface BattleState {
  phase: BattlePhase; waveIndex: number; totalWaves: number; tick: number;
  coreHp: number; maxCoreHp: number; shield: number;
  supplies: number; energy: number; energyCap: number; charge: number; maxCharge: number;
  deck: DeckState; consumables: (ConsumableId | null)[];
  towers: TowerState[]; structures: StructureState[]; enemies: EnemyState[];
  temps: Array<{ stat: TempStat; value: number; ticks: number | 'wave'; element?: Element }>;
  strikes: Array<{ everyTicks: number; in: number; ticks: number; damage: number; element: Element }>;
  powers: PowerId[]; pendingSpellRepeats: number;
  costReductions: Array<{ cardType: CardType; amount: number; count: number }>;
  freeUpgrades: number; upgradeCostBattleMul: number; firstTowerBuilt: boolean; towerCardsThisWave: number;
  hookCounters: Record<string, number>;
  energyTimer: number; phoenixAvailable: boolean; phoenixUsed: boolean;
  light: LightState;                     // CR-01 确定性光照状态
  battleModId: string | null;            // CR-08 本场雾潮战斗修正
  lastSpellPlayed: CardInstance | null; stats: BattleStats;
}

export interface SpawnGroup { enemy: EnemyId; count: number; intervalTicks: number; delayTicks: number; spawn: number; elite?: { affixes: AffixId[] }; hpMul?: number }
export interface WaveDef { groups: SpawnGroup[] }

export interface BattleInit {
  seed: number; map: MapDef; mirrored: boolean; waves: WaveDef[]; nodeType: 'battle' | 'elite' | 'boss' | 'prologue';
  act: number; floor: number; coreHp: number; maxCoreHp: number;
  deck: CardInstance[]; consumables: (ConsumableId | null)[];
  hooks: Array<{ sourceId: string; effects: HookEffect[] }>;
  phoenixAvailable: boolean;
}
export interface BattleOutcome { result: 'won' | 'lost'; coreHp: number; consumables: (ConsumableId | null)[]; phoenixUsed: boolean; stats: BattleStats; enemiesSeen: EnemyId[]; killedBy: EnemyId | null; embersPenalty: number }
export interface BattleCheckpoint { dataVersion: string; state: BattleState; rngState: number; nextUid: number; spawnCursor: number; enemiesSeen?: EnemyId[] }
```

### 3.2.6 命令、结果与事件
```ts
export type CardTarget =
  | { kind: 'tile'; col: number; row: number } | { kind: 'pathTile'; col: number; row: number }
  | { kind: 'point'; x: number; y: number } | { kind: 'tower'; uid: number };

export type BattleCommand =
  | { type: 'playCard'; handIndex: number; target?: CardTarget }
  | { type: 'cycleCard'; handIndex: number }
  | { type: 'useConsumable'; slot: number; target?: CardTarget }
  | { type: 'upgradeTower'; uid: number; branch?: AwakenBranch }
  | { type: 'sellTower'; uid: number }
  | { type: 'setTowerTargetMode'; uid: number; mode: TowerTargetMode }
  | { type: 'aimBeam'; targetAngleDeg10: number }
  | { type: 'startWave' }
  | { type: 'callNextWaveEarly' };

export type CommandErrorCode =
  | 'WRONG_PHASE' | 'INVALID_HAND_INDEX' | 'INVALID_SLOT' | 'NOT_ENOUGH_ENERGY' | 'NOT_ENOUGH_SUPPLIES'
  | 'INVALID_TARGET' | 'TILE_NOT_BUILDABLE' | 'TILE_NOT_PATH' | 'TILE_OCCUPIED' | 'TILE_DARK'
  | 'TOWER_NOT_FOUND' | 'MAX_LEVEL' | 'BOOST_LIMIT' | 'NO_ENEMY_IN_RANGE' | 'NO_CHARGE' | 'UNPLAYABLE'
  | 'CANNOT_CALL_EARLY' | 'AWAKEN_BRANCH_REQUIRED';

export type CommandResult = { ok: true; events: SimEvent[] } | { ok: false; error: CommandErrorCode };

export type SimEvent =
  | { type: 'phaseChanged'; from: BattlePhase; to: BattlePhase }
  | { type: 'waveStarted'; waveIndex: number; total: number }
  | { type: 'waveCleared'; waveIndex: number; bonusSupplies: number }
  | { type: 'enemySpawned'; uid: number; defId: EnemyId; pos: Vec2; boss: boolean; elite: boolean; flying: boolean; affixes: AffixId[] }
  | { type: 'enemyDamaged'; uid: number; amount: number; shieldAbsorbed: number; element: Element; crit: boolean; pos: Vec2; source: 'tower' | 'spell' | 'structure' | 'burn' | 'thorns' }
  | { type: 'enemyKilled'; uid: number; defId: EnemyId; pos: Vec2; supplies: number }
  | { type: 'enemyLeaked'; uid: number; coreDamage: number }
  | { type: 'enemyAbility'; uid: number; ability: EnemyAbility['kind']; pos: Vec2 }
  | { type: 'bossPhase'; uid: number; phaseIndex: number }
  | { type: 'statusApplied'; uid: number; status: StatusKind }
  | { type: 'towerFired'; towerUid: number; defId: TowerId; from: Vec2; targets: Vec2[] }
  | { type: 'towerBuilt'; uid: number; defId: TowerId; tile: TileCoord }
  | { type: 'towerUpgraded'; uid: number; level: 2 | 3 }
  | { type: 'towerSold'; uid: number; refund: number }
  | { type: 'towerBoosted'; uid: number; cardId: CardInstance }
  | { type: 'towerDisabled'; uid: number; ticks: number }
  | { type: 'structurePlaced'; uid: number; defId: StructureId; tile: TileCoord }
  | { type: 'structureTriggered'; uid: number; targetUid: number }
  | { type: 'structureDamaged'; uid: number; hp: number }
  | { type: 'structureRemoved'; uid: number; reason: 'depleted' | 'destroyed' | 'expired' }
  | { type: 'cardPlayed'; card: CardInstance; target?: CardTarget }
  | { type: 'spellCast'; card: CardInstance; pos: Vec2 | null; radius: number; element: Element }
  | { type: 'consumableUsed'; id: ConsumableId; slot: number }
  | { type: 'cardDrawn'; card: CardInstance }
  | { type: 'resourceChanged'; resource: 'supplies' | 'energy' | 'charge' | 'shield'; value: number; delta: number }
  | { type: 'coreDamaged'; hp: number; amount: number; absorbed: number }
  | { type: 'coreHealed'; hp: number; amount: number }
  | { type: 'hookTriggered'; sourceId: string }
  | { type: 'lightChanged'; beamAngleDeg10: number; fogTideLevel: number }
  | { type: 'towerAwakened'; uid: number; branch: AwakenBranch }
  | { type: 'overloadTriggered'; charge: number; coreDamage: number }
  | { type: 'phoenixRevive'; hp: number }
  | { type: 'battleEnded'; outcome: BattleOutcome };
```

### 3.2.7 远征与存档
```ts
export interface MapNode { id: string; floor: number; col: number; type: NodeType; next: string[]; battleMod?: string | null }
export interface RunMap { act: number; nodes: MapNode[] }

export type PendingNode =
  | { kind: 'battle'; nodeId: string; nodeType: 'battle' | 'elite' | 'boss'; checkpoint: BattleCheckpoint | null; fromEvent: EventId | null }
  | { kind: 'reward'; nodeId: string; embers: number; cards: CardInstance[]; relics: RelicId[]; relicIsChoice: boolean; consumable: ConsumableId | null; claimed: { embers: boolean; card: boolean; relic: boolean; consumable: boolean } }
  | { kind: 'shop'; nodeId: string; cards: Array<{ card: CardInstance; price: number; sold: boolean }>; relics: Array<{ relic: RelicId; price: number; sold: boolean }>; consumables: Array<{ id: ConsumableId; price: number; sold: boolean }>; removeUsed: boolean }
  | { kind: 'event'; nodeId: string; eventId: EventId; resolved: boolean; resultText: string | null }
  | { kind: 'rest'; nodeId: string; done: boolean }
  | { kind: 'treasure'; nodeId: string; relic: RelicId; claimed: boolean }
  | { kind: 'act4Choice' };

export interface RunStats {
  floorsClimbed: number; elitesKilled: number; bossesKilled: EnemyId[]; battles: number; kills: number;
  restsUsed: number; cardsAdded: number; maxHit: number; maxCharge: number; maxHex: number; barricadeDamage: number;
  maxSuppliesInBattle: number; maxKillsInBattle: number; towerCardsPlayed: number; playTicks: number; tookDamage: boolean;
}

export interface RunSave {
  seed: number; keeper: KeeperId; ascension: number; mode: 'standard' | 'daily' | 'custom'; modifiers: string[];
  act: number; map: RunMap; position: string | null; visited: string[];
  hp: number; maxHp: number; embers: number;
  deck: CardInstance[]; relics: Array<{ id: RelicId; counter: number; used: boolean }>;
  consumables: (ConsumableId | null)[]; removeCount: number; seenEvents: EventId[];
  act4Unlocked: boolean; inAct4: boolean; pending: PendingNode | null; stats: RunStats; startedAt: number;
}

export interface RunSummary { seed: number; keeper: KeeperId; ascension: number; mode: RunSave['mode']; result: 'won' | 'lost' | 'abandoned' | 'trueEnding'; act: number; floor: number; score: number; deck: CardInstance[]; relics: RelicId[]; endedAt: number; killedBy: EnemyId | null; stats: RunStats }

export interface Settings {
  masterVolume: number; musicVolume: number; sfxVolume: number; fullscreen: boolean;
  defaultSpeed: 0.5 | 1 | 2; screenShake: boolean; showDamageNumbers: boolean;
  locale: 'zh-CN' | 'en' | 'pseudo'; fontScale: 'normal' | 'large'; colorblindMode: boolean; holdToConfirm: boolean;
}

export interface ProfileV3 {
  version: 3; createdAt: number; updatedAt: number; settings: Settings;
  account: { level: number; xp: number };
  keepers: Record<KeeperId, { masteryXp: number; maxAscension: number; wins: number; runs: number; bestScore: number }>;
  unlocks: UnlockToken[];
  codex: { cardsSeen: CardId[]; cardsOwned: CardId[]; relicsSeen: RelicId[]; relicsOwned: RelicId[]; enemies: EnemyId[]; events: EventId[]; consumables: ConsumableId[]; awakenings: string[] };
  achievements: Record<string, number>;
  history: RunSummary[];
  daily: Record<string, number>;
  prologueDone: boolean; act4Unlocked: boolean; trueEndingSeen: boolean;
  totals: { runs: number; wins: number; kills: number; playTimeSec: number; dailyCompleted: number };
  run: RunSave | null;
}
```
默认 Profile：音量 0.8/0.6/0.8；`defaultSpeed 1`；`screenShake true`；`showDamageNumbers true`；`locale 'zh-CN'`；`fontScale 'normal'`；`colorblindMode false`；`holdToConfirm false`；account `{level:1,xp:0}`；`keepers` 含 4 位（全 0）；`unlocks: []`；`run null`。
v2 → v3 迁移（`migrateV2ToV3`）：完整保留 `account`（等级上限夹紧至 20）、`keepers`、`unlocks`（过滤已删条目）、`codex`、`achievements`、`history`、`totals`、`settings`（补全新增无障碍字段）；旧 v2 进行中的 `run` 置为 `null`。

## 3.3 核心类签名

```ts
// core/rng.ts & core/hash.ts
export class Rng { constructor(seed: number); next(): number; int(min: number, maxIncl: number): number; pick<T>(a: readonly T[]): T; shuffle<T>(a: T[]): T[]; weighted<T>(items: readonly T[], weight: (t: T) => number): T; getState(): number; setState(s: number): void }
export function hashSeed(...parts: Array<string | number>): number;

// core/config/loadConfig.ts
export interface GameConfig {
  balance: BalanceDef; keepers: ReadonlyMap<KeeperId, KeeperDef>; cards: ReadonlyMap<CardId, CardDef>;
  towers: ReadonlyMap<TowerId, TowerDef>; structures: ReadonlyMap<StructureId, StructureDef>;
  enemies: ReadonlyMap<EnemyId, EnemyDef>; affixes: ReadonlyMap<AffixId, AffixDef>;
  maps: ReadonlyMap<MapId, MapDef>; acts: readonly ActDef[]; relics: ReadonlyMap<RelicId, RelicDef>;
  powers: ReadonlyMap<PowerId, PowerDef>; consumables: ReadonlyMap<ConsumableId, ConsumableDef>;
  events: ReadonlyMap<EventId, EventDef>; ascension: readonly AscensionDef[]; modifiers: ReadonlyMap<string, ModifierDef>;
  unlocks: readonly UnlockLevelDef[]; achievements: readonly AchievementDef[]; prologue: PrologueDef;
}
export function loadGameConfig(raw?: RawConfigJson): GameConfig;     // 失败抛 ConfigError（含全部错误与定位路径）
export function resolveCard(config: GameConfig, inst: CardInstance): CardDef & { isUpgraded: boolean };

// core/sim/battleMap.ts
export class BattleMap {
  constructor(def: MapDef, mirrored: boolean);   // 镜像：col' = 19 − col，对路径与岩石同时生效
  readonly pathTiles: ReadonlySet<string>; readonly core: TileCoord; readonly spawns: TileCoord[];
  isBuildable(t: TileCoord): boolean; isPlaceablePath(t: TileCoord): boolean; inBounds(t: TileCoord): boolean;
  pathLength(i: number): number; positionAt(i: number, progress: number): Vec2;
  flightLength(i: number): number; flightPositionAt(i: number, progress: number): Vec2;
  progressOfTile(i: number, t: TileCoord): number | null;
}

// core/sim/battleSim.ts
export class BattleSim {
  constructor(config: GameConfig, init: BattleInit);
  static fromCheckpoint(config: GameConfig, init: BattleInit, cp: BattleCheckpoint): BattleSim;
  get state(): Readonly<BattleState>; get map(): BattleMap; get modifiers(): Readonly<BattleModifiers>;
  dispatch(cmd: BattleCommand): CommandResult;
  step(): SimEvent[];                          // 仅 wave 阶段推进 1 tick
  toCheckpoint(): BattleCheckpoint;            // 仅 build 阶段，否则抛错
  outcome(): BattleOutcome | null;
  getTowerStats(uid: number): { damage: number; range: number; cooldownTicks: number; upgradeCost: number | null; auraBonus: number; disabled: boolean };
  validatePlay(handIndex: number, target?: CardTarget): CommandErrorCode | null;
  effectiveCardCost(handIndex: number): { energy: number; supplies: number };
}

// core/waves/waveGen.ts
export function generateWaves(p: { config: GameConfig; act: ActDef; floor: number; nodeType: 'battle' | 'elite' | 'boss'; map: BattleMap; bossIds: EnemyId[]; ascEffects: HookEffect[]; seed: number }): WaveDef[];

// core/run/mapGen.ts
export function generateRunMap(config: GameConfig, act: number, seed: number, ascEffects: HookEffect[]): RunMap;

// core/run/runManager.ts —— 纯逻辑；内部持有 RunSave 的深拷贝
export class RunManager {
  constructor(config: GameConfig, profile: Readonly<ProfileV2>, run: RunSave);
  static newRun(config: GameConfig, profile: Readonly<ProfileV2>, p: { keeper: KeeperId; ascension: number; mode: RunSave['mode']; modifiers: string[]; seed: number; useAltRelic: boolean; now: number }): RunSave;
  get run(): Readonly<RunSave>;
  availableNodes(): MapNode[];
  enterNode(nodeId: string): { ok: true; pending: PendingNode } | { ok: false; error: 'NOT_REACHABLE' | 'NODE_PENDING' };
  buildBattleInit(): BattleInit;
  saveBattleCheckpoint(cp: BattleCheckpoint): void;
  applyBattleOutcome(o: BattleOutcome): { runOver: boolean };
  claimReward(part: 'embers' | 'consumable' | { card: number | 'skip' } | { relic: number }): { ok: boolean; error?: 'ALREADY_CLAIMED' | 'SLOTS_FULL' };
  shopBuy(item: { card: number } | { relic: number } | { consumable: number }): { ok: boolean; error?: 'NOT_ENOUGH_EMBERS' | 'SOLD' | 'SLOTS_FULL' };
  shopRemove(deckIndex: number): { ok: boolean; error?: 'NOT_ENOUGH_EMBERS' | 'USED' | 'INVALID' };
  rest(choice: 'heal' | { forge: number[] }): { ok: boolean; error?: 'DONE' | 'HEAL_DISABLED' | 'INVALID' };
  claimTreasure(): void;
  resolveEvent(choiceIndex: number, picks?: number[]): { ok: boolean; error?: 'REQUIREMENT_NOT_MET' | 'RESOLVED'; startsBattle: boolean; text: string };
  discardConsumable(slot: number): void;
  leaveNode(): { next: 'map' | 'act4Choice' | 'runWon' | 'trueEnding' };
  chooseAct4(enter: boolean): void;
  abandon(): void;
  isOver(): { over: false } | { over: true; result: RunSummary['result'] };
  summary(now: number): RunSummary;
}

// core/meta/progression.ts
export function accountLevelFromXp(xp: number, b: BalanceDef): { level: number; intoLevel: number; needed: number };
export function masteryLevelFromXp(xp: number, b: BalanceDef): number;
export function applyRunEnd(profile: ProfileV2, config: GameConfig, summary: RunSummary, now: number): { profile: ProfileV2; xpGained: number; levelUps: number[]; newUnlocks: UnlockToken[]; newAchievements: string[]; masteryUps: number[] };
export function isUnlocked(profile: Readonly<ProfileV2>, config: GameConfig, rule: UnlockRule, token: UnlockToken, keeper?: KeeperId): boolean;
export function cardPoolFor(profile: Readonly<ProfileV2>, config: GameConfig, keeper: KeeperId, mode: RunSave['mode']): CardId[];
export function relicPoolFor(profile: Readonly<ProfileV2>, config: GameConfig, keeper: KeeperId, mode: RunSave['mode']): RelicId[];
export function checkAchievements(profile: Readonly<ProfileV2>, config: GameConfig, ctx: { summary?: RunSummary }): string[];

// core/save/saveManager.ts
export class SaveManager { constructor(storage: StorageAdapter, config: GameConfig, now: () => number); load(): { data: ProfileV2; recovered: 'none' | 'backup' | 'default' }; save(p: ProfileV2): void; reset(): ProfileV2 }

// core/flow/gameFlow.ts —— 状态与事件见 §2.8
export class GameFlow { get state(): FlowState; can(e: FlowEvent): boolean; send(e: FlowEvent): FlowState; onChange(fn: (from: FlowState, to: FlowState, e: FlowEvent) => void): () => void }

// core/bot/*
export function playBattle(sim: BattleSim, policy: 'idle' | 'greedy', keeper: KeeperId, maxTicks?: number): BattleOutcome;
export function playRun(config: GameConfig, profile: Readonly<ProfileV2>, run: RunSave, maxNodes?: number): { summary: RunSummary; battleTicks: number; nodes: number; battles: Array<{ nodeType: string; ticks: number; result: string }> };
export interface PacingReport { runs: number; winRate: number; avgWinMinutes: number; avgLossMinutes: number; avgBattleMinutes: Record<'battle' | 'elite' | 'boss', number>; avgScore: number; estimatedHoursToLevel30: number; estimatedHoursToTrueEnding: number }
export function estimatePacing(config: GameConfig, seeds: number[], keeper: KeeperId, ascension: number): PacingReport;
```
节奏估算规则（`pacing.ts`）：战斗分钟 = 仿真 ticks / 20 / 60 × 1.25（人类操作与暂停系数）；每个非战斗节点计 1.0 分钟；每局额外 1.5 分钟（选人、结算）。`estimatedHoursToLevel30` = 8410 / avgScore × 平均每局分钟 / 60；`estimatedHoursToTrueEnding` = 解锁全部守夜人所需小时 + 4 × (1/winRate) × avgWinMinutes/60（winRate 以 0.25 为下限，模拟人类学习曲线）。

### 3.3.1 Render 层契约
```ts
export interface AppContext {
  config: GameConfig; saveManager: SaveManager; profile: ProfileV2; flow: GameFlow; audio: AudioManager;
  recovered: 'none' | 'backup' | 'default';
  commitProfile(mutator: (p: ProfileV2) => ProfileV2): void;
  runManager(): RunManager | null;
  commitRun(action: (rm: RunManager) => void): void;     // 执行后写回 profile.run 并保存
  toast(text: string, icon?: { key: string; frame: number }): void;
  buttons: Map<string, () => void>;
}
export interface PlatformAdapter {
  readonly id: 'web' | 'steam';
  unlockAchievement(id: string): Promise<void>;
  submitDailyScore(dateKey: string, score: number): Promise<void>;
  openStorePage(): void;
}
export class SimLoop { constructor(sim: BattleSim, onEvents: (e: SimEvent[]) => void); speed: 0.5 | 1 | 2 | 8; paused: boolean; timeScale: number; update(deltaMs: number): void; get alpha(): number }
// window.__EMBERLIGHT__（URL 含 ?debug=1 或 DEV）：
//   scene(), press(id), sim(), dispatch(cmd), run(), profile(), setSpeed(0.5|1|2|8), errors: string[],
//   debugGrant({ accountXp?: number; unlockAll?: boolean; embers?: number; relic?: string; card?: string; hp?: number }),
//   debugWinBattle()   —— 立即以当前状态判定胜利（仅 debug），用于 E2E 快速推进
// ?trailer=1（CR-11 演出模式）：隐藏全部 HUD 与调试元素，按固定剧本命令序列走正常 BattleSim 回放，支持镜头推拉与慢动作录制。
```
**Button ID 规范** `<scene>.<name>`：`menu.continue/newRun/prologue/codex/profile/settings`、`keeper.<id>`、`keeper.asc.inc/dec`、`keeper.altRelic`、`keeper.start`、`keeper.mode.standard/daily/custom`、`custom.seed/modifier.<id>`、`map.node.<nodeId>`、`map.deck`、`battle.startWave/pause/speed`、`battle.consumable.<slot>`、`reward.embers/consumable/card.<i>/card.skip/relic.<i>/continue`、`shop.card.<i>/relic.<i>/consumable.<i>/remove/leave`、`rest.heal/forge`、`event.choice.<i>/continue`、`treasure.open/continue`、`summary.continue`、`pause.resume/quit/abandon`、`picker.card.<i>/confirm/cancel`、`dialog.confirm/cancel`、`act4.enter/end`、`codex.tab.<name>`、`profile.tab.<name>`、`settings.close`。

## 3.4 钩子系统（`core/sim/hooks.ts`、`core/run/runHooks.ts`）
1. 来源：遗物、能力（`battlePower` 打出后加入）、誓约（1..N 累积）、远征修正（daily/custom）。`sourceId` 形如 `relic:oil_flask`、`power:workshop`、`asc:5`、`mod:glass_lighthouse`。
2. 战斗静态修正：构造时一次性汇总为 `BattleModifiers`；加法类相加；乘法类相乘；`energyRegenTicks` 取最小；布尔取或；`permanentChill` 取最大。能力在打出时增量合并。
3. 触发型：按来源登记顺序执行；`everyN` 计数存于 `hookCounters`；`chance` 用战斗 Rng；`cooldownTicks` 记录下次可触发 tick；`interval` 在 tick 第 6 步；`firstOnly` 每场仅一次。触发时发出 `hookTriggered`。
4. 触发效果复用 `effects.ts` 的 CardEffect 解析器，以“无指定目标”上下文执行：需要点位的效果使用 progress 最大的存活敌人位置，无敌人时跳过该效果；需要塔目标的效果使用累计伤害最高的非 aura 塔，无塔时跳过。
5. 远征级修正由 `runHooks.ts` 在对应时机读取：奖励生成、商店定价/数量、篝火、战斗结束余烬、地图移动、拾取、事件伤害、开局。

## 3.5 资源清单规范

### 3.5.1 双轨加载
`scan-assets.mjs` → `available.json` → Preload 只加载存在的文件 → 缺失 key 由 `PlaceholderFactory` 生成同 key、同帧规格 Canvas 纹理；缺失音频由合成器兜底。业务代码只认 key。

### 3.5.2 精灵清单（v3.0 正式美术规格 · 640×360 / TILE=24 方案 A）

| key | 帧尺寸 | 帧数 | 锚点 | 说明 / 动画 | 占位 recipe |
|---|---|---|---|---|---|
| `tileset_base` | **24×24** | 23 | 0,0 | 0–15 4-bit 自动路径瓦片、16–19 地面变体、20–21 岩石、22 出生点；运行时按章节调色生成 `tileset_a1..a4` | tileset24 |
| `core` | **24×48** | 2 | 0.5,1 | 正常/受损 | core24 |
| `tower_<id>` ×12(+光照塔) | **24×24** | 5 | 0.5,0.5 | 0:Lv1、1:Lv2、2:Lv3默认、3:Lv3觉醒A、4:Lv3觉醒B | tower24 |
| `structure_<id>` ×10 | **24×24** | 2 | 0.5,0.5 | 陷阱：待命/耗尽；路障：完好/破损；照明桩：亮/熄 | structure24 |
| `enemy_<id>` ×~31 | **20×20（Boss 40×40）** | 4 | 0.5,0.5 | `enemy_<id>_walk` 8fps 循环（速度 ≥1.8 的 12fps；速度 ≤0.5 的 4fps） | enemy20 |
| `card_frame` | **88×120** | 6 | 0,0 | tower / spell / boost / trap / barricade / curse | cardFrame88 |
| `card_icons` | 24×24 | ~84 | 0.5,0.5 | 帧序 = iconFrame（CR-06 连续重排） | cardIcons |
| `relic_icons` | 16×16 | ~40 | 0.5,0.5 | 帧序 = iconFrame（含 forbidden 红紫底） | relicIcons |
| `consumable_icons` | 16×16 | 12 | 0.5,0.5 | 瓶形 + `color` | consumableIcons |
| `keeper_portraits` | 48×48 | 4 | 0.5,0.5 | 帧序 = portraitFrame | portrait |
| `node_icons` | 16×16 | 8 | 0.5,0.5 | 0 战斗 1 精英 2 事件 3 篝火 4 商店 5 宝箱 6 Boss 7 已访问 | nodeIcons |
| `achievement_icons` | 16×16 | 40 | 0.5,0.5 | 帧序 = iconFrame | relicIcons 变体 |
| `status_icons` | **10×10** | 6 | 0.5,0.5 | 冰(菱形)/火(三角)/雷(闪电)/咒(六角)/定(锁链)/熄(暗月) — 兼顾色盲模式（CR-02/CR-09） | statusIcons |
| `ui_icons` | 12×12 | 16 | 0.5,0.5 | 资源/控制/光束/修正图标 | uiIcons |
| `ui_panel` | 16×16 | 1 | 0,0 | 九宫格边距 4 | nineSlice |
| `ui_button` | 16×16 | 3 | 0,0 | 常态/悬停/禁用 | nineSlice |
| `fx_dot`、`fx_ring`、`fx_burst`、`fx_arrow`、`fx_ball`、`fx_bolt`、`fx_rune` | — | — | 0.5,0.5 | 投射物与爆发特效 | fx |

占位绘制规则：Canvas 逐像素 `fillRect`，颜色只取调色板；`pixelGlyphs.ts` 提供 3×5 字形 A–Z、0–9；塔：12×12 base 方块 + 1px black 描边 + 顶部 8×4 top 色块 + glyph，第 n 帧上沿 n 个 2×1 yellow 等级点；敌人按 shape 绘制（blob 圆、quad 方、wolf 横椭圆+尖耳、shell 半圆壳+高光、wing 三角翼、tall 竖长矩形、boss 32px 大型轮廓），2 个 eye 色像素，帧 i 整体 y 偏移 `[0,-1,0,1][i]`；精英敌人运行时叠加 1px red 描边副本；飞行敌人下方 2px 处绘制 black alpha 0.4 椭圆阴影。

### 3.5.3 音频清单
v1 的 SFX（`sfx_click/error/card_play/draw/build/hit/crit/explosion/frost/zap/enemy_die/core_hit/gold/wave_start/wave_clear/upgrade/reward/victory/defeat`）参数沿用（`sfx_gold` 用于物资/余烬获得），并新增：

| key | kind | 占位参数 | 触发 |
|---|---|---|---|
| `sfx_trap` | synth | square 300→80, 90ms, 0.3 | 陷阱触发 |
| `sfx_barricade_hit` | synth | noise, 60ms, 0.2 | 路障受击（节流 100ms） |
| `sfx_barricade_break` | synth | noise, 300ms, 0.4 | 路障被毁 |
| `sfx_hex` | synth | sine 500→250, 120ms, 0.2 | 咒印施加（节流 100ms） |
| `sfx_charge` | synth | triangle 700→1400, 70ms, 0.2 | 充能增加 |
| `sfx_shield` | arp | sine [523,784], 80ms, 0.25 | 获得护盾 |
| `sfx_relic` | arp | triangle [784,1047,1319,1568], 90ms, 0.3 | 获得遗物 / 遗物触发（节流 300ms） |
| `sfx_buy` | arp | square [988,1319], 60ms, 0.25 | 商店购买 |
| `sfx_map_step` | synth | triangle 330→440, 60ms, 0.2 | 选择路线节点 |
| `sfx_disable` | synth | sawtooth 400→100, 200ms, 0.3 | 塔被禁用 |
| `sfx_achievement` | arp | square [659,880,1175,1760], 100ms, 0.3 | 成就达成 |
| `sfx_levelup` | arp | triangle [523,659,784,1047,1319], 90ms, 0.35 | 灯塔等级/熟练度提升 |

BGM（MusicRecipe：八分音符，`-` 休止）：

| key | bpm | lead | bass | 用途 |
|---|---|---|---|---|
| `bgm_menu` | 90 | triangle `A3 C4 E4 A4 G4 E4 C4 E4` | sine `A2 - - - F2 - - - C3 - - - G2 - - -` | 主菜单/图鉴/档案 |
| `bgm_map` | 80 | triangle `E4 G4 A4 B4 A4 G4 E4 D4` | sine `E2 - - - C2 - - - D2 - - - B1 - - -` | 远征地图/商店/事件/篝火/奖励 |
| `bgm_act1` | 128 | square `E4 G4 B4 E5 D5 B4 G4 B4 C5 A4 F4 A4 B4 G4 D4 G4` | triangle `E2 E2 E2 E2 C2 C2 D2 D2` | 第一章战斗、序章 |
| `bgm_act2` | 110 | triangle `B3 D4 F#4 B4 A4 F#4 D4 F#4` | sine `B1 - B1 - G1 - A1 -` | 第二章战斗 |
| `bgm_act3` | 100 | square `D4 F4 A4 C5 A4 F4 E4 F4` | triangle `D2 - - D2 A1 - C2 -` | 第三章战斗 |
| `bgm_act4` | 140 | sawtooth `C4 D#4 G4 C5 B4 G4 D#4 D4` | square `C2 C2 G1 G1 G#1 G#1 G1 G1` | 第四章精英 |
| `bgm_boss` | 150 | sawtooth `E4 F4 E4 D#4 E4 B3 C4 D4` | square `E2 - E2 - F2 - D#2 -` | 第 1–3 章 Boss |
| `bgm_final` | 160 | sawtooth `C5 B4 C5 G4 G#4 G4 F4 D#4` | square `C2 - C2 - G#1 - G1 -` | 熄灯者 |

音频总线 `master → music / sfx`；合成音乐 lookahead 100ms 调度；切 BGM 500ms 交叉淡入淡出；首屏“点击任意处开始”后 `context.resume()`。

### 3.5.4 Game Feel 规范
| 事件 | 表现 |
|---|---|
| enemyDamaged | 闪白 60ms；飘字（物理 white、火 orange、冰 cyan、雷 sky、none purple），上浮 12px/600ms；暴击 yellow + “!” 缩放 1.5→1；护盾吸收部分以 silver 显示 |
| enemyKilled | 6–10 个 fx_dot 粒子（敌人主色）；“+N” 物资飘字 lime |
| towerFired | arrow/repeater/ballista：fx_arrow 直线 100ms（ballista 拖尾 3 帧）；cannon：fx_ball 抛物线 200ms → fx_burst + 震屏(80ms,0.002)；frost/hex_obelisk：fx_ring（cyan/purple）；flame/forge：橙色火星 3 个；tesla/storm_spire：折线闪电 80ms；spirit_lantern：紫色光束 80ms |
| towerBuilt | 缩放 1.3→1.0（150ms，Back.Out）+ 4 尘土粒子 |
| towerUpgraded | 闪白 100ms + 8 个 yellow 上升粒子 |
| structurePlaced | 从上方 4px 落下 100ms + 2 尘土 |
| structureTriggered | 陷阱闪白 + 6 个元素色粒子 |
| structureDamaged | 抖动 ±1px 80ms；12×2 HP 条 |
| structureRemoved destroyed | 10 个 slate 碎片 + 震屏(60ms,0.002) |
| statusApplied hex | 敌人头顶紫色小点表示层数（1–10） |
| towerDisabled | 塔 tint slate + fx_rune（cyan）覆盖至恢复 |
| enemyAbility burrow / blink / heal / shield | 潜地 alpha 0.3 下沉 2px；闪现两端 fx_ring purple；治疗 lime “+” 粒子；护盾 silver 外圈 |
| bossPhase | `SimLoop.timeScale = 0.3` 持续 400ms 实时时间；横幅“第 N 形态！”；震屏(300ms,0.005) |
| coreDamaged | 震屏(120ms,0.004)；灯塔闪红；屏幕边缘红框 alpha 0.5→0（300ms） |
| shield 变化 | 灯塔外圈 silver 环，厚度随护盾值（0/≤10/>10） |
| waveStarted / Boss 生成 | 横幅“第 N / M 波”；Boss：震屏(400ms,0.006) + 横幅“<Boss 名> 来袭！” red + Boss 血条（地图顶部 200px） |
| cardPlayed | 卡牌飞向目标并缩小淡出 150ms |
| resourceChanged charge | 充能格逐格点亮；满格图标发光 |
| hookTriggered | HUD 遗物缩略图闪烁 2 次 |
| phoenixRevive | 全屏白闪 200ms + 30 金色粒子 + 横幅“不死鸟之羽燃尽” |
| 命令失败 | 卡牌抖动 ±2px ×3 + `sfx_error` + HUD 底部红字 1.5s |
| 远征地图 | 可达节点 1px 上下浮动；路线点线；已访问打勾；悬停节点显示类型名 |
| 获得遗物/卡牌 | 图标从奖励位置飞入顶栏对应位置 300ms |
限流：同屏飘字 ≤ 30；粒子 ≤ 250；`screenShake=false` 禁止所有震屏；`showDamageNumbers=false` 隐藏伤害飘字（保留物资飘字）。敌人位置以 `lerp(prev, cur, loop.alpha)` 插值。

### 3.5.5 战斗交互规范（v3.0 · CR-01 / CR-03）
- **主光束操控**：在战场空白处按住左键或右键拖动光束手柄（或按住 `A/D` / `←/→` 微调），实时发送 `aimBeam` 命令转动主光束（`build` 与 `wave` 均可操作）。
- **瞄准子弹时间 & 暂停出牌（CR-03）**：点击或按 `1–9` 选中手牌进入瞄准时，自动触发 `SimLoop.timeScale = 0.25` 慢动作，取消或打出后立即恢复；**暂停状态（`P`/`Esc`）下依然允许选牌、查看塔面板、瞄准并打出卡牌**。
- **手牌重铸（对齐现网）**：选中手牌后按 `R` 或点击右下角 `重铸[R]` 按钮，消耗 1 能量换抽 1 张牌。
- 瞄准 `tile`：高亮所有 `light >= 1` 的可建格（暗格标示暗紫禁建提示“需先照亮”）；`pathTile`：高亮所有可放置路径格（暗格允许布设陷阱）；`point`：半径圆；`tower`：可选塔描边。左键确认，右键/Esc 取消；触屏与手柄提供取消键。
- 点击已建塔：HUD 塔面板（名称、等级、伤害/射程/冷却、累计伤害与击杀、目标模式 `[T]`、强化列表、升级按钮；Lv2 升 Lv3 时弹出**觉醒 A/B 双分支选择卡**；出售按钮支持二次确认或长按确认）。
- 悬停敌人/结构物/特殊地形格（高地/泥沼/火盆基座）：在顶层 UI 弹出高可读 Tooltip。
- 快捷键：`1–9` 选牌、`R` 重铸、`Q/W/E` 秘药、`Space` 开始/提前呼波、`F` 倍速（0.5x/1x/2x/8x）、`P`/`Esc` 暂停、`U` 升级、`S` 出售、`T` 目标模式、`Tab` 查看牌组、`A/D` 转向光束。
- 失去焦点自动暂停；支持手柄虚拟光标完整通关（CR-09）。
