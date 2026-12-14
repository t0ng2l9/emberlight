# 《余烬灯塔 EMBERLIGHT》开发工单与发布检查清单（v3.0 · 商业化三里程碑版）

> 依赖：`docs/SPEC.md`（v3.0）、`docs/CONTENT.md`（v3.0）、`docs/COMMERCIAL_AUDIT.md`。
> v2.0 全部 24 张基础工单（T-01 ～ T-24）已交付验收；v3.0 在其地基上按 **M1 Demo / M2 抢先体验 / M3 1.0** 三个里程碑排布 **`D0` 与 `CR-01 ～ CR-11`**，每张 CR 单独提交、独立通过 `npm run check && npm run test:e2e`（涉及机制改动必跑 `npm run pacing`）。
> 引用记法：`SPEC §x.y`、`CONTENT §x.y`。

## v3.0 里程碑与 CR 依赖总览

```mermaid
flowchart LR
  D0["D0 文档v3.0与漂移对齐"] --> CR02["CR-02 640×360与24px贴图"]
  CR02 --> CR01["CR-01 光照场/雾潮/主光束"]
  CR01 --> CR03["CR-03 布阵分离与子弹时间"]
  CR03 --> CR04["CR-04 7层/3-4-6波节奏压缩"]
  CR04 --> CR06["CR-06 内容提纯(待确认表)"]
  CR06 --> CR07["CR-07 Lv3觉醒与超载破格"]
  CR07 --> CR08["CR-08 雾潮修正与地形正式化"]
  CR08 --> CR05["CR-05 6分钟引导与20级解锁"]
  CR05 --> CR09["CR-09 i18n/Steam/无障碍/手柄"]
  CR09 --> CR10["CR-10 新品节Demo构建"]
  CR10 --> CR11["CR-11 预告片素材线"]
```

### 里程碑切分
- **M1 · Steam 新品节 Demo 闭环（核心卖点与首小时体验）**：`D0` → `CR-02` → `CR-01` → `CR-03` → `CR-04` → `CR-05`（可与 M2 衔接）→ `CR-10`
- **M2 · 抢先体验 EA（内容提纯、构筑爆点与发行设施）**：`CR-06`（须先确认 `CONTENT §3.0` 删减表）→ `CR-07` → `CR-08` → `CR-09`
- **M3 · 正式版 1.0（商店页素材与第四章终极打磨）**：`CR-11` + 余烬之心视听打磨 + 商用 BGM/SFX 替换

---

# v3.0 商业化变更工单（D0 / CR-01 ～ CR-11）

## D0：文档升级 v3.0、代码漂移对齐与 CR-06 清单产出（已完成 · Phase 0）
- **状态**：已完成。
- **交付物**：`docs/COMMERCIAL_AUDIT.md`、`docs/SPEC.md`（v3.0）、`docs/CONTENT.md`（v3.0，含 §3.0 CR-06 待确认表、24 种觉醒、23 图 `specialTiles`）、`docs/TICKETS.md`（v3.0）。

## CR-02：基准分辨率 640×360、TILE=24（方案 A）与可读性重构
- **前置依赖**：D0
- **对应诊断**：P0-4、P2-3
- **涉及文件**：`src/render/layout.ts`、`zoom.ts`、`scaling.ts`、`uiCamera.ts`、`text.ts`、`ui/CardView.ts`、`battle/handView.ts`、`battle/enemyView.ts`、`assets/manifest.ts`、`assets/placeholderFactory.ts`、`public/assets/sprites/*`（24×24/20×20/40×40/88×120 新规格生成）、全场景坐标、`tests/core/constants.test.ts`
- **验收标准**：
  - [ ] 1280×720（2×）、1920×1080（3×）、2560×1440（4×）、1280×800（2×）四档纯整数缩放截图无模糊、无截断；
  - [ ] 战场占屏宽 75%（≥70%），底部扇形手牌悬停完整展开，敌人状态改为图标+数字；
  - [ ] 1.6 倍长度英文伪本地化卡名在 `CardView` 内完整显示不溢出。
- **自检命令**：`npm run check && npm run test:e2e`

## CR-01：“光就是战场”——确定性光照场 / 雾潮 / 主光束 + 存档 v3 迁移
- **前置依赖**：CR-02
- **对应诊断**：P0-1、P1-4
- **涉及文件**：新增 `src/core/sim/light.ts`；修改 `types.ts`、`battleSim.ts`、`towers.ts`、`damage.ts`、`commands.ts`、`checkpoint.ts`、`save/migrations.ts`（`ProfileV3` + `migrateV2ToV3`）、`bot/battleBot.ts`（自动转光束策略）、`render/fx/lighting.ts`（改为只读 `sim.state.light`）、`scenes/BattleScene.ts`（拖动光束交互）；新增光照塔/结构物/光规则敌人/光照卡数据与单测。
- **验收标准**：
  - [ ] 同种子 + 同命令（含 `aimBeam`）两次运行产出 `SimEvent[]` JSON 完全一致；
  - [ ] 单测覆盖：暗格禁建返回 `TILE_DARK`、暗敌不可被塔索敌、光束内伤 ×1.25、雾潮逐波收缩；
  - [ ] 无头 `greedy` 机器人“转光束”胜率显著高于“固定光束”；
  - [ ] `migrateV2ToV3` 保留账号/成就/图鉴且安全清空旧 v2 进行中对局。
- **自检命令**：`npm run check && npm run test:e2e && npm run pacing`

## CR-03：降认知摩擦——布阵/战斗分离 + 0.25x 瞄准子弹时间
- **前置依赖**：CR-01
- **对应诊断**：P1-1
- **涉及文件**：`src/data/balance.json`、`core/sim/deck.ts`、`core/sim/cards.ts`、`core/sim/battleSim.ts`、`render/battle/simLoop.ts`、`render/battle/hudView.ts`、`render/scenes/BattleScene.ts`
- **验收标准**：
  - [ ] 单测验证：`wave` 中不自动抽牌、`wave` 中塔/结构部署牌费用 +1（法术不加费）；
  - [ ] E2E 验证：`wave` 中选牌 `SimLoop.timeScale === 0.25`，取消后恢复 `1.0`；暂停状态下可完整出牌；
  - [ ] HUD 波次情报按路径预告下一波敌人与飞行路线。
- **自检命令**：`npm run check && npm run test:e2e && npm run pacing`

## CR-04：单局压缩（7 层/章、3/4/6 波）与节奏重构
- **前置依赖**：CR-03
- **对应诊断**：P0-2
- **涉及文件**：`src/data/balance.json`、`docs/BALANCE_LOG.md`（标注 `CR-04 结构性调整`）、`core/run/mapGen.ts`、`core/waves/waveGen.ts`、`tests/core/mapGen.test.ts`、`tests/core/balance.test.ts`
- **验收标准**：
  - [ ] `mapGen.test.ts` 150 张 7 层地图全部通过（第 0 层战、第 2 层宝箱、第 5 层篝火、第 6 层 Boss、每章 ≥1 商店 ≥1 篝火）；
  - [ ] `docs/PACING.md` 胜局均时 ∈ [40, 55] 分钟、败局均时 ∈ [15, 30] 分钟、普通战 ∈ [1.5, 2.5] 分钟。
- **自检命令**：`npm run check && npm run test:e2e && npm run pacing`

## CR-06：内容提纯（执行前须确认 `CONTENT §3.0` 删减表）
- **前置依赖**：CR-04 + 人工拍板 `CONTENT §3.0`
- **对应诊断**：P1-2
- **涉及文件**：`src/data/cards.json`（→84）、`relics.json`（→40，补 `tag: 'rule'|'stat'`）、`events.json`（→18）、`achievements.json`、`unlocks.json`、`public/assets/sprites/card_icons.png` & `relic_icons.png`（连续重排）、`tests/core/config.test.ts`、`tests/core/manifest.test.ts`
- **验收标准**：
  - [ ] `validateRefs` 零悬空；`config.test.ts` 与 `manifest.test.ts` 新计数全绿；
  - [ ] 自动化测试断言：零重复卡牌效果签名，规则型遗物占比 ≥ 45%。
- **自检命令**：`npm run check && npm run test:e2e && npm run pacing`

## CR-07：破格时刻——Lv3 塔觉醒分支（24 种）与超载机制
- **前置依赖**：CR-06
- **对应诊断**：P1-3
- **涉及文件**：`src/data/towers.json`、`relics.json`（5 件禁忌遗物）、`achievements.json`（`big_hit_1000`）、`core/sim/towers.ts`、`damage.ts`、`statuses.ts`、`commands.ts`、`render/battle/towerPanel.ts`、`towerView.ts`、`fx/fxDirector.ts`
- **验收标准**：
  - [ ] 单测覆盖全部 24 种 Lv3 觉醒分支的规则差异与过热代价；
  - [ ] 无头构造超载测试可打出 ≥ 1000 单次伤害且零 NaN/Infinity；
  - [ ] 誓约 0 全守夜人平衡门槛保持通过。
- **自检命令**：`npm run check && npm run test:e2e && npm run pacing`

## CR-08：战斗变奏——雾潮修正与地图特殊地形正式校验
- **前置依赖**：CR-07
- **对应诊断**：P1-4、P2-6
- **涉及文件**：新增 `src/data/battleModifiers.json`；更新 `core/run/mapGen.ts`、`core/waves/waveGen.ts`、`core/sim/battleSim.ts`、`render/scenes/RunMapScene.ts`（节点修正图标）、`render/battle/hudView.ts`（修正横幅）
- **验收标准**：
  - [ ] 防 S/L：同一节点刷新后雾潮修正不变；6 种修正均有独立单测；
  - [ ] 全量代码与 `SPEC v3.0` / `CONTENT v3.0` 零漂移。
- **自检命令**：`npm run check && npm run test:e2e`

## CR-05：黄金前 30 分钟——6 分钟内嵌引导战与 20 级解锁重构
- **前置依赖**：CR-08（确保引导战展示最终光束/连击操作）
- **对应诊断**：P0-3
- **涉及文件**：`src/data/prologue.json`、`unlocks.json`（2–20 级）、`balance.json`（撤销人工经验下调并记入 `BALANCE_LOG.md`）、`core/meta/progression.ts`、`core/meta/unlocks.ts`、`core/bot/pacing.ts`、`render/scenes/BattleScene.ts`（第 0 层内嵌引导）、`tests/e2e/summaryPrologue.spec.ts`
- **验收标准**：
  - [ ] `docs/PACING.md` 新增“4 守夜人全解锁预估时长 ≤ 4 小时”，真结局时长 ∈ [20, 32] 小时且不靠压低经验；
  - [ ] E2E：新档完成第 0 层内嵌引导战（含光束+冰火连击提示）后无缝进入远征第 1 层。
- **自检命令**：`npm run check && npm run test:e2e && npm run pacing`

## CR-09：商业基础设施——i18n、平台/存储适配、无障碍与手柄光标
- **前置依赖**：CR-05
- **对应诊断**：P2-1 ～ P2-5
- **涉及文件**：新增 `src/locales/{zh-CN,en}.json`、`i18n.ts`、`src/render/platform/*`、`eslint.config.js`（禁止 render 层硬编码中文规则）；修改 `core/save/*`（`StorageAdapter` + `dataVersion` 检查点回退）、`render/ui/SettingsPanel.ts`（大字体/色盲形状图标/0.5x/长按确认/种子分享码）
- **验收标准**：
  - [ ] 伪本地化（+60% 长度）截图全场景零溢出；ESLint 零硬编码中文；
  - [ ] 纯手柄光标 E2E 跑通完整对局；色盲模式状态图标形状互异；`dataVersion` 不匹配优雅降级至本战开局。
- **自检命令**：`npm run check && npm run test:e2e`

## CR-10：Steam 新品节 Demo 构建目标
- **前置依赖**：CR-09
- **对应诊断**：P0-3、P2-1
- **涉及文件**：新增 `src/data/contentFlags.json`；修改 `vite.config.ts`、`core/config/loadConfig.ts`、`render/scenes/MainMenuScene.ts`、`RunSummaryScene.ts`（愿望单 CTA + 进度导出码）
- **验收标准**：
  - [ ] `npm run build:demo` 产物中搜不到第 2–4 章敌人或未开放卡牌 ID；
  - [ ] Demo E2E 跑通“新档 → 引导 → 第 1 章 Boss → 愿望单 CTA + 导出码”；首局均时 ∈ [30, 45] 分钟。
- **自检命令**：`npm run check && npm run build:demo && npm run test:e2e`

## CR-11：商店页素材生产线与商用音频外包规格
- **前置依赖**：CR-10
- **对应诊断**：P0-1、P1-5
- **涉及文件**：`scripts/capture-trailer.mjs`、`src/render/debugHook.ts`（`?trailer=1` 剧本回放）、`render/fx/fxDirector.ts`（镜头推拉）、`docs/ASSETS.md`（Shader/胶囊图/4 首 BGM 外包需求单/SFX 选型清单）
- **验收标准**：
  - [ ] `npm run trailer:capture` 产出 3 段 1080p 高光片段（劈雾一扫/觉醒连锁/吞光反杀），画面零 HUD 与调试元素；
  - [ ] 剧本完全经由正常 `BattleSim` 命令通道执行。
- **自检命令**：`npm run check && npm run trailer:capture`

---

# 附录：v2.0 基础工单归档（T-01 ～ T-24 · 已完成）

## T-01：项目脚手架、分层约束与测试环境

- **前置依赖**：无
- **工单目标**：建立可运行、可测试、可构建的工程骨架，在编译期和单测期强制核心层与渲染层隔离。
- **涉及文件**：`package.json`、`index.html`、`tsconfig.json`、`tsconfig.core.json`、`vite.config.ts`、`vitest.config.ts`、`eslint.config.js`、`.gitignore`、`scripts/scan-assets.mjs`、`public/assets/sprites/.gitkeep`、`public/assets/audio/.gitkeep`、`src/main.ts`、`src/styles.css`、`src/core/constants.ts`、`src/render/layout.ts`、`src/render/palette.ts`、`src/render/zoom.ts`、`src/render/scaling.ts`、`src/render/scenes/BootScene.ts`、`tests/boundary.test.ts`、`tests/core/constants.test.ts`、`docs/BALANCE_LOG.md`
- **实现规格与边界条件**：
  1. 依赖与 scripts 严格按 `SPEC §1.2`、`§1.4`；tsconfig 按 `§1.5`。`tsconfig.core.json` 仅包含 `src/core/**/*.ts`，`lib: ["ES2022"]`、`types: []`、`resolveJsonModule: true`。
  2. ESLint flat config：`src/core/**` 禁止 import `phaser` 和 `**/render/**`；禁止 `any` 与 `console.log`；忽略 `dist/`、`public/`、`playwright-report/`、`test-results/`。
  3. `scan-assets.mjs`：扫描 `public/assets/sprites` 与 `public/assets/audio`，生成按字母排序、正斜杠相对路径的 `public/assets/available.json`；目录不存在时自动创建，排除 `.gitkeep` 与 `available.json`。
  4. `constants.ts`：`TICK_MS=50`、`TICKS_PER_SEC=20`、`CURRENT_SAVE_VERSION=2`、`PROFILE_KEY='emberlight.profile'`、`PROFILE_BACKUP_KEY='emberlight.profile.bak'`、`PROFILE_INCOMPATIBLE_KEY='emberlight.profile.incompatible'`、`LEGACY_V1_KEY='emberlight.save'`。
  5. `layout.ts`、`palette.ts`（Sweetie-16 的 hex 与 0x 数值双表 + `paletteColor(name)` 未知抛错）、`zoom.ts`（无任何 import 的纯函数 `computeZoom(w,h)`）、`scaling.ts`（监听 resize 整数倍缩放）。
  6. `main.ts` + `BootScene.ts`：Phaser 480×270、`pixelArt:true, roundPixels:true, antialias:false, backgroundColor:'#1a1c2c'`，居中显示标题“余烬灯塔 EMBERLIGHT”。
  7. `boundary.test.ts`：递归扫描 `src/core/**/*.ts`，断言不含 `phaser`、`../render`、`window.`、`document.`、`Math.random(`、`Date.now(`、`setTimeout(`。
- **验收标准**：
  - [ ] `npm run check` 全绿，零告警。
  - [ ] `computeZoom(1920,1080)=4`、`computeZoom(1000,600)=2`、`computeZoom(300,200)=1` 断言通过。
  - [ ] 在 `src/core/constants.ts` 临时引入 `phaser` 时 `npm run lint` 与 `npm test` 均失败（验证后撤销）。
- **自检命令**：`npm run check`

---

## T-02：核心基础工具（类型、Rng、hashSeed、EventBus、数学）

- **前置依赖**：T-01
- **工单目标**：全部共享类型与确定性底层工具就位并通过严格单元测试。
- **涉及文件**：`src/core/types.ts`、`src/core/rng.ts`、`src/core/hash.ts`、`src/core/eventBus.ts`、`src/core/math.ts`、`tests/core/rng.test.ts`、`tests/core/eventBus.test.ts`、`tests/core/math.test.ts`
- **实现规格与边界条件**：
  1. `types.ts` 原样实现 `SPEC §3.2` 全部类型（`BalanceDef` 字段完整定义，无 `any`）。
  2. `hash.ts`：`hashSeed(...parts)` 对 `parts.join('|')` 计算 FNV-1a 32 位无符号整数（offset `0x811c9dc5`，prime `0x01000193`，UTF-16 code unit）。
  3. `rng.ts`：mulberry32；`int(min,max)` 含两端，`min>max` 抛 `RangeError`；`pick([])` 抛错；`weighted(items,w)` 总权重 ≤0 抛错；`shuffle` 原地 Fisher-Yates；`getState/setState`。
  4. `eventBus.ts`：泛型发布订阅；回调内退订不影响本次剩余监听；`clear()` 清空。
  5. `math.ts`：`dist`、`distPointToSegment`（供穿透射线判定）、`clamp`、`lerp`、`tileCenter`、`tileKey`、`polylineLength`、`pointOnPolyline`（负值取首点、超长取末点）。
- **验收标准**：
  - [ ] 同种子两 Rng 连续 1000 次 `next()` 一致；`getState/setState` 可无缝恢复；`weighted` 10000 次采样频率与权重误差 < 0.02。
  - [ ] `hashSeed('battle','a1f0c2')` 稳定返回同一 uint32 且与 `hashSeed('battle','a1f0c3')` 不同。
  - [ ] `distPointToSegment` 端点、垂足在线段内/外、退化线段（零长）均准确。
- **自检命令**：`npm run check`

---

## T-03：全量数据表 JSON、zod Schema 与跨表引用校验

- **前置依赖**：T-02
- **工单目标**：`CONTENT.md` 与 `SPEC §2.7` 的全部 18 个 JSON 数据文件落地，并通过严格的 schema 与跨表引用校验。
- **涉及文件**：`src/data/balance.json`、`keepers.json`、`cards.json`、`towers.json`、`structures.json`、`enemies.json`、`affixes.json`、`maps.json`、`acts.json`、`relics.json`、`powers.json`、`consumables.json`、`events.json`、`ascension.json`、`unlocks.json`、`achievements.json`、`prologue.json`、`modifiers.json`、`src/core/config/schemas.ts`、`src/core/config/validateRefs.ts`、`src/core/config/loadConfig.ts`、`tests/core/config.test.ts`
- **实现规格与边界条件**：
  1. 逐条准确录入 `CONTENT §1–§12` 全部数据：4 守夜人、110 卡、12 塔、9 结构物、8 能力、48 遗物、12 秘药、31 敌人、8 词缀、23 地图、4 章节、24 事件、20 誓约、29 条解锁等级（2–30）、40 成就、12 修正、3 场序章。
  2. `schemas.ts`：每份 JSON 使用 `.strict()` 的 zod schema。
  3. `validateRefs.ts` 校验并输出带路径的错误清单：
     - 卡牌：`name.length <= 4`；`iconFrame` 0..109 唯一；`buildTower.towerId` / `buildStructure.structureId` / `battlePower.powerId` / `curse` 引用存在；初始卡池无缺失。
     - 守夜人：初始牌组总张数=10，卡牌与遗物存在；熟练 2–7 级每位守夜人恰好各有 1 张解锁卡。
     - 敌人：所有 `onDeathSpawn`/`summon`/`splitAtHp`/`bossPhases.summonNow` 引用的敌人存在。
     - 地图：全部 23 张路径正交无重合、在 `[0,19]×[0,11]` 内、同图多路径终点一致、岩石不压路不重复。
     - 章节：4 章 index 1–4 连续，pool/elitePool/bosses/maps/events 全部引用存在。
     - 解锁表：`unlocks.json` 中每个 `account` 级解锁 token 与对应条目的 `unlock: {type:'account',level}` 双向一致！
     - 遗物/秘药/成就：`iconFrame` 连续且唯一；成就引用的 boss/keeper 存在。
  4. `loadGameConfig(raw?)` + `resolveCard(config, inst)`（处理 `"id+"` 升级合并，禁止升级诅咒）。
- **验收标准**：
  - [ ] `loadGameConfig()` 无错通过，断言数量精确为：4 守夜人、110 卡、12 塔、9 结构物、31 敌人、8 词缀、23 地图、4 章、48 遗物、8 能力、12 秘药、24 事件、20 誓约、40 成就、12 修正、3 场序章。
  - [ ] 负例测试分别触发：未知 towerId、卡名 5 字、斜向路径、岩石压路、未知字段、双向解锁不一致、重复 iconFrame —— 全部抛 `ConfigError` 且包含定位路径。
  - [ ] `resolveCard(cfg, 'fireball+')` 返回升级后伤害 42、半径 1.5、`isUpgraded:true`。
- **自检命令**：`npm run check`

---

## T-04：战场地图（含镜像/飞行）、敌人移动、基础状态与刷怪器

- **前置依赖**：T-03
- **工单目标**：完成战场空间模型与刷怪驱动，地面与飞行敌人能按波次生成、受冰冻/定身影响并漏怪。
- **涉及文件**：`src/core/sim/battleMap.ts`、`src/core/sim/spawner.ts`、`src/core/sim/enemies.ts`、`src/core/sim/statuses.ts`（基础部分）、`tests/core/battleMap.test.ts`、`tests/core/spawner.test.ts`、`tests/core/enemies.test.ts`
- **实现规格与边界条件**：
  1. `BattleMap`：实现 `SPEC §3.3` 全部方法；`mirrored=true` 时对所有路径点和岩石执行 `col' = 19 - col`；`isPlaceablePath(t)` = 是路径格 ∧ 非任一出生点 ∧ 非灯芯格；`progressOfTile(pathIndex, t)` 精确返回该格中心沿路径 i 的距离（不在路径上返回 null）。
  2. `WaveSpawner`：支持 `delayTicks`、`intervalTicks`（0 时同 tick 全刷）、`elite` 词缀与 `hpMul` 透传；第 0 tick 即可刷 `delayTicks=0` 首只。
  3. `createEnemy`：按 `SPEC §2.2.9` 计算 HP（普通/精英/Boss/minion 区分）并叠加词缀（`armorAdd`、`speedMul`、`spellResistMul`、`shieldPct`、`statusImmune`、`slowResistSet`、`addAbilities`）。
  4. 地面敌人沿 `positionAt`，飞行敌人沿 `flightPositionAt`；`moveEnemy` 考虑冰冻减速（与 `permanentChill` 取大）、定身、被路障阻挡（本工单先预留 `blockedBy` 判断）。
- **验收标准**：
  - [ ] `a1_m1` 非镜像与镜像后 `pathLength(0)=28` 一致；镜像后出生点 `(19,5)`、灯芯 `(0,8)`、`isPlaceablePath(0,5)=false`。
  - [ ] 飞行敌人沿直线从出生点到灯芯移动，路程等于欧氏距离而非路径折线长。
  - [ ] 精英词缀 `armored`/`shielded`/`unstoppable` 正确修改护甲、初始护盾、免疫列表。
  - [ ] 刷怪器精准验证 `delayTicks`、`intervalTicks=0` 与 `done` 状态。
- **自检命令**：`npm run check`

---

## T-05：敌人能力系统与 Boss 多阶段

- **前置依赖**：T-04
- **工单目标**：全部 14 种 `EnemyAbility` 均按规范在 tick 中生效，包含 Boss 阶段切换与召唤。
- **涉及文件**：`src/core/sim/enemyAbilities.ts`、`src/core/sim/enemies.ts`（扩展）、`tests/core/enemyAbilities.test.ts`
- **实现规格与边界条件**：
  1. 逐一实现 `SPEC §3.2.2` 的 14 种能力：`flying`、`onDeathSpawn`、`summon`、`healAura`（不超过 maxHp）、`shieldAura`（覆盖式取 max 而非无限叠加，避免护盾膨胀）、`burrow`（期间不可选中/免疫伤害与状态/不触发陷阱/不被路障阻挡）、`blink`（沿路径前跳 `distance`，不超过总长减 0.1，避免直接跳进灯芯无预警）、`disableTowers`（`nearest` 或 `random`，跳过已带 `towerFortify` 的塔）、`splitAtHp`（只触发一次，`splitDone=true`）、`phaseImmune`（循环开启元素免疫）、`sporeCloud`（死亡时给半径内塔施加临时攻速惩罚，走塔冷却倍率或独立计时）、`regen`、`enrage`（只触发一次）、`bossPhases`（按血量阈值顺序触发，一次高伤害跨过两阶段时依次全部触发，附加 `addAbilities` 并立即执行 `summonNow`）。
  2. 所有召唤/分裂以 `SpawnRequest` 返回，由上层按确定顺序分配 uid。
- **验收标准**：
  - [ ] 14 种能力每种至少 1 个独立单元测试。
  - [ ] `extinguisher`（熄灯者）从满血掉到 30% 时，第 1 阶段（70%）与第 2 阶段（35%）依次触发且不重复触发。
  - [ ] `disableTowers` 无法禁用拥有 `towerFortify` 的塔；`burrow` 中的敌人无法被任何攻击选中。
- **自检命令**：`npm run check`

---

## T-06：防御塔、伤害管线与全状态系统

- **前置依赖**：T-05
- **工单目标**：12 座防御塔的 6 种攻击模式、完整伤害公式与 5 种状态效果全部可用且通过数值精确验证。
- **涉及文件**：`src/core/sim/damage.ts`、`src/core/sim/statuses.ts`（补全 burn/shock/hex/root）、`src/core/sim/towers.ts`、`tests/core/damage.test.ts`、`tests/core/statuses.test.ts`、`tests/core/towers.test.ts`
- **实现规格与边界条件**：
  1. `damage.ts` 严格按 `SPEC §2.2.7` 公式顺序计算，先扣 `shield` 再扣 `hp`，返回 `{ hpLost, shieldAbsorbed, total }`。
  2. `statuses.ts`：完整实现 chill/burn/shock/hex/root，支持 `burnMaxStacks`、`burnNoExpire`、`chillDurationMul`、`statusImmune`、`root.bossDurationMul`、hex 每 60t 衰减 1 层。
  3. `towers.ts`：
     - 支持 `single`（含 `multishot` 多目标）、`splash`、`pulse`、`chain`、`aura`、`pierce`（用 `distPointToSegment ≤ 0.5`）。
     - 支持 `hitsAir:false` 过滤飞行敌人（含 splash 范围过滤）。
     - 支持 `killGrowth`（熔炉炮台）、`hexBonus`（灵灯）、`towerNetwork`（电网互联）、`towerChargeScaling`（电容增幅）、`towerKillSupplies`（悬赏令）、`towerFortify`（工事加固）。
     - 同一 tick 内死亡的敌人立即 `alive=false`，不被后续塔选中；燃烧 DoT 击杀按 `sourceTowerUid` 结算光环物资。
- **验收标准**：
  - [ ] 伤害公式手算对照测试：护甲减免与下限 1、冰火裂解 ×1.5、感电 ×1.15、咒印每层 +1、充能法术加成、物理平伤、护盾优先吸收、相位免疫归 0。
  - [ ] `ballista_tower`（pierce）穿透共线 3 个敌人；`cannon_tower` 不命中 `fog_bat`（飞行）；`spirit_lantern` 对 3 层咒印敌人伤害 ×2；`forge_cannon` 击杀增长且不超过上限 25。
  - [ ] `multishot(1)` 让 `arrow_tower` 同 tick 打 2 个不同目标。
- **自检命令**：`npm run check`

---

## T-07：结构物系统（陷阱与路障）

- **前置依赖**：T-06
- **工单目标**：9 种陷阱与路障在路径上正确触发、阻挡、反伤、灼烧、充能与销毁。
- **涉及文件**：`src/core/sim/structures.ts`、`src/core/sim/enemies.ts`（接入路障阻挡）、`tests/core/structures.test.ts`
- **实现规格与边界条件**：
  1. 陷阱：地面非潜地敌人进入陷阱格时触发；`triggeredUids` 防重复触发；普通陷阱 `charges--` 归零移除；`persistent`（瘴气池）每 `intervalTicks` 对格内全部地面非潜地敌人触发，`remainingTicks` 归零移除。支持 `pushBack`（弹射板，Boss 乘 `bossMul`，进度下限 0）。
  2. 路障：地面非潜地敌人抵达路障在当前路径的中心进度时停止并标记 `blockedBy`；每 20t 造成 `enemy.attack` 伤害（`invulnTicks>0` 时免疫）；`thorns` 对攻击者反伤；`blockedDamage`（余烬火墙）每 20t 灼烧被阻挡敌人；路障被毁时解除所有对应敌人的 `blockedBy`。
  3. 飞行与潜地敌人不受陷阱与路障影响；路障血量受 `barricadeHpMul` 修正，陷阱次数受 `trapChargesAdd` 修正。
- **验收标准**：
  - [ ] 尖刺陷阱触发 4 次后移除，同一敌人停留不会连续触发 2 次。
  - [ ] 瘴气池持续 200t，每 20t 对格内所有地面敌人施加 1 层咒印与 5 伤害，200t 后移除。
  - [ ] 荆棘壁垒阻挡 2 只爬行者，每 20t 掉 20 血并各反伤 8（受护甲影响）；壁垒摧毁后两怪继续前进；雾蝠直接飞越。
  - [ ] `barricadeInvuln` 期间路障不掉血但反伤仍生效；`trapRecharge(2)` 给所有非持久陷阱加次数。
- **自检命令**：`npm run check`

---

## T-08：卡组、战斗经济、全卡牌效果、秘药与诅咒

- **前置依赖**：T-07
- **工单目标**：全部 110 张卡与 12 种秘药的 `CardEffect` 均可解析执行，校验严格且失败不扣费。
- **涉及文件**：`src/core/sim/deck.ts`、`src/core/sim/effects.ts`、`src/core/sim/cards.ts`、`src/core/sim/consumables.ts`、`src/core/sim/commands.ts`、`tests/core/deck.test.ts`、`tests/core/cards.test.ts`、`tests/core/consumables.test.ts`
- **实现规格与边界条件**：
  1. `deck.ts`：抽牌、弃牌洗回、手牌上限、`drawByType`、`returnFromDiscard`、`returnLastSpell`、抽到 `curse_fog_rot` 时自动扣 1 能量（下限 0）。
  2. `effects.ts`：实现 `SPEC §3.2.2` 全部 40 种 `CardEffect`（含 `nextSpellRepeat` 重复结算、`nextCardCostReduce`、`freeUpgrades`、`upgradeCostBattleMul`、`tempBuff`、`timedStrike`、`battlePower`、`conditional` 等）。
  3. 充能规则：法术伤害读取当前 `charge` 后，该法术牌结算完毕才 `charge = min(maxCharge, charge + 1)`；`nextSpellRepeat` 额外结算不额外 +1 充能。
  4. 诅咒：`curse_rust` 在手牌中每张使塔伤 ×0.9（多张叠乘）；`curse_greed` 战斗结束时在牌组任意区每张计 `embersPenalty += 10`；`unplayable` 返回 `UNPLAYABLE`。
  5. `consumables.ts`：按槽位 0–2 校验与消耗，执行同套 `effects.ts`，不增加法术充能。
- **验收标准**：
  - [ ] 覆盖全部 `CardEffect` 种类的单元测试通过（重点测试：`consumeChargeDamage`、`detonateHex`、`shieldBash`、`spreadHex`、`nextSpellRepeat`、`returnLastSpell`、`pay_to_win` 双费用、`curse_fog_rot/rust/greed`）。
  - [ ] 任意校验失败（能量不足、物资不足、无目标、无充能、诅咒、越界、已占用）均返回准确错误码且 `BattleState` 深比较零变更。
- **自检命令**：`npm run check`

---

## T-09：战斗钩子、BattleSim 总编排与检查点

- **前置依赖**：T-08
- **工单目标**：遗物/能力/誓约/修正钩子接入战斗，`BattleSim` 完成全流程仿真、确定性回放与检查点存取。
- **涉及文件**：`src/core/sim/hooks.ts`、`src/core/sim/stats.ts`、`src/core/sim/checkpoint.ts`、`src/core/sim/events.ts`、`src/core/sim/battleSim.ts`、`tests/core/hooks.test.ts`、`tests/core/battleSim.test.ts`
- **实现规格与边界条件**：
  1. `hooks.ts`：汇总静态修正 `BattleModifiers`；管理 9 种 `TriggerType`（含 `everyN`、`chance`、`cooldownTicks`、`everyTicks`、`firstOnly`、`filter`）；`battlePower` 打出时动态叠加。
  2. `battleSim.ts`：严格按 `SPEC §2.2.10` 七步执行 `step()`；实现 `startRandomTraps` 开局放陷阱、`phoenix` 灯芯归零复活至 50% 血并清空当前漏怪继续、`toCheckpoint/fromCheckpoint`、`getTowerStats`、`effectiveCardCost`、`validatePlay`。
  3. 战斗结束产出完整 `BattleOutcome`（含 `enemiesSeen`、`killedBy`、`embersPenalty`、`phoenixUsed`）。
- **验收标准**：
  - [ ] 钩子测试覆盖：静态叠加（`oil_flask`+`workshop`）、`everyN`（`storm_crown` 每 3 张法术）、`interval`（`static_field`）、`firstTowerBoost`（`master_wrench`）、`phoenix_feather` 复活且同局只触发 1 次。
  - [ ] 确定性测试：同 seed + 同命令跑完 5 波，两次 `SimEvent[]` JSON 完全相同。
  - [ ] 检查点测试：第 3 波 build 存档 → `fromCheckpoint` → 执行相同后续命令，最终 `BattleOutcome` 深相等。
- **自检命令**：`npm run check`

---

## T-10：程序化波次生成器与远征路线图生成器

- **前置依赖**：T-09
- **工单目标**：四章的程序化波次与分支路线图可确定性生成，满足全部拓扑和预算约束。
- **涉及文件**：`src/core/waves/waveGen.ts`、`src/core/run/mapGen.ts`、`tests/core/waveGen.test.ts`、`tests/core/mapGen.test.ts`
- **实现规格与边界条件**：
  1. `waveGen.ts`：严格按 `SPEC §2.4` 10 步实现，处理普通/精英/Boss、多路径按长度加权、精英 1 或 2 个不重复词缀、誓约 20 第三章双 Boss（`hpMul: 0.75`）。
  2. `mapGen.ts`：严格按 `SPEC §2.3.2` 实现第 1–3 章 11 层×7 列无交叉 DAG 与第 4 章 4 节点线性图；支持 `removePreBossRest`（誓约 19）、`noShops`（修正）、`eliteWeightMul`。
- **验收标准**：
  - [ ] 对 seed 1..50 生成第 1–3 章共 150 张地图，全部断言：无边交叉、第 0 层至少 2 个不同起点、所有节点可达 Boss、无连续父子同类型（elite/rest/shop）、每章至少 1 个 shop（非 `noShops`）、第 4 层全 treasure、第 9 层全 rest（非誓约 19）。
  - [ ] 波次测试：同输入同输出；精英战第 2 波和第 6 波各有精英；誓约 10 精英有 2 个不同词缀；誓约 20 第 3 章 Boss 战末波有 2 个 Boss 且各 `hpMul=0.75`；第 1–4 章全节点生成波次均能喂给 `BattleSim` 无错运行。
- **自检命令**：`npm run check`

---

## T-11：远征状态机（RunManager）与全部节点逻辑

- **前置依赖**：T-10
- **工单目标**：完整远征（4 章、7 种节点、奖励/商店/篝火/宝箱/24 事件、防 S/L、分数与第四章分支）纯逻辑全部可跑通。
- **涉及文件**：`src/core/run/runHooks.ts`、`src/core/run/rewards.ts`、`src/core/run/shop.ts`、`src/core/run/rest.ts`、`src/core/run/treasure.ts`、`src/core/run/eventRunner.ts`、`src/core/run/runState.ts`、`src/core/run/score.ts`、`src/core/run/runManager.ts`、`tests/core/runManager.test.ts`、`tests/core/events.test.ts`
- **实现规格与边界条件**：
  1. `RunManager` 严格按 `SPEC §3.3` 签名实现；所有子系统随机由 `hashSeed(runSeed, ...)` 派生，重进同节点结果完全一致。
  2. `rewards.ts`：余烬、卡牌奖励（尊重 `cardRewardChoices`、`upgradedRewardChance`、守夜人+中立解锁池、Boss 只出 rare）、遗物（去重 + 耗尽降级 + 兜底 50 余烬）、秘药。
  3. `shop.ts`：5 卡（1 张 5 折）、3 遗物（含 1 件 shop 稀有）、3 秘药、移除卡牌（75 起每次 +25），尊重 `shopPriceMul` 与 `shopItemCountDelta`。
  4. `rest.ts`：休息回复 `30% + restHealAdd`（`restHealDisabled` 返回错误）；锻造升级 `forgeCount` 张非诅咒未升级卡。
  5. `eventRunner.ts`：完整支持 `SPEC §3.2.4` 全部 14 种 `EventOutcome`（含 `chance`、`battle`、`transformCard`、`duplicateCard`、`eventDamageMul`、扣除 HP 致死时立即判远征失败）。
  6. 切章逻辑：第 1/2 章 Boss 奖励领取后恢复 75% 已损 HP 并生成下一章地图；第 3 章 Boss 后若 `act4Unlocked` 进入 `act4Choice`，否则远征胜利；第 4 章击败熄灯者判 `trueEnding`。
- **验收标准**：
  - [ ] 24 个事件每个选项均有单元测试覆盖，无未处理 outcome。
  - [ ] 完整模拟从第 1 章第 0 层到第 3 章 Boss 胜利、以及第 4 章真结局的 `RunManager` 端到端单测。
  - [ ] 遗物不重复、商店折扣/移除递增、誓约 19/20 生效、防 S/L（同 seed 重进同一商店商品与价格完全一致）全部断言通过。
- **自检命令**：`npm run check`

---

## T-12：局外成长、解锁、誓约、40 成就、图鉴与每日/自定义

- **前置依赖**：T-11
- **工单目标**：账号 1–30 级、守夜人熟练 1–10 级、誓约 0–20、内容解锁池、40 成就判定、图鉴与每日种子全部可测。
- **涉及文件**：`src/core/meta/profile.ts`、`src/core/meta/progression.ts`、`src/core/meta/unlocks.ts`、`src/core/meta/ascension.ts`、`src/core/meta/achievements.ts`、`src/core/meta/codex.ts`、`src/core/meta/daily.ts`、`src/core/meta/battleInit.ts`、`tests/core/progression.test.ts`、`tests/core/achievements.test.ts`、`tests/core/daily.test.ts`
- **实现规格与边界条件**：
  1. `progression.ts`：按 `SPEC §2.6` 计算灯塔等级（上限 30）与熟练度（上限 10）；`applyRunEnd` 更新经验、等级、解锁 token、守夜人最高誓约（当前誓约胜利时 `maxAscension = max(cur, asc+1)`，上限 20）、四守夜人全胜后 `act4Unlocked = true`、图鉴、历史记录（上限 50）、`custom` 模式不加经验/解锁/成就。
  2. `achievements.ts`：完整实现 23 种 `AchievementCondition`，覆盖全部 40 个成就；不重复发放。
  3. `daily.ts`：`dailyConfig(yyyymmdd, config)` 确定性返回 `{ seed, keeper, modifiers: [m1, m2] }`（两修正不同）。
- **验收标准**：
  - [ ] 经验边界：0 xp → 1 级；80 xp → 2 级；8410 xp → 30 级；熟练度 1620 → 10 级。
  - [ ] 4 位守夜人各胜 1 次后 `act4Unlocked` 自动变为 true；誓约 0 胜后解锁誓约 1。
  - [ ] 40 个成就通过参数化测试逐一触发并验证。
  - [ ] `dailyConfig(20261205)` 两次调用完全一致；`cardPoolFor` 在 daily 模式包含未解锁卡，standard 模式仅含已解锁卡。
- **自检命令**：`npm run check`

---

## T-13：ProfileV2 存档系统与主流程状态机

- **前置依赖**：T-12
- **工单目标**：可靠的持久化存档（校验、双份备份、v1→v2 迁移、越界清洗）与完整 `GameFlow` 状态机。
- **涉及文件**：`src/core/save/storage.ts`、`checksum.ts`、`saveSchema.ts`、`defaults.ts`、`migrations.ts`、`sanitize.ts`、`saveManager.ts`、`src/core/flow/gameFlow.ts`、`tests/core/save.test.ts`、`tests/core/gameFlow.test.ts`
- **实现规格与边界条件**：
  1. 按 `SPEC §2.9` 实现 `SaveManager`：写入前把旧主键备份到 `.bak`；校验失败读 `.bak`；主备皆坏返回默认并标 `recovered:'default'`；`version > 2` 隔离到 `.incompatible`；检测到旧键 `emberlight.save`（v1）自动迁移到 v2 并删除旧键。
  2. `sanitize.ts`：剔除未知 ID、钳制数值与音量、校验 `run`（损坏则置 null 保留账号进度，绝不丢账号档）。
  3. `gameFlow.ts`：完整实现 `SPEC §2.8` 转换表，非法转换抛 `FlowError`。
- **验收标准**：
  - [ ] 往返读写深相等（含复杂 `RunSave` + `BattleCheckpoint`）；篡改 1 字符触发备份恢复；主备全毁回默认；v1 存档自动迁移保留 settings 与 `prologueDone`。
  - [ ] 损坏的 `run` 被置 null 但 `account`/`achievements`/`codex` 完整保留。
  - [ ] `GameFlow` 全部合法边通过，非法边抛 `FlowError`。
- **自检命令**：`npm run check`

---

## T-14：无头机器人、全流派平衡验证与 30 小时节奏报告

- **前置依赖**：T-13
- **工单目标**：通过无头机器人跑完多局完整远征，验证 4 位守夜人可玩性、难度曲线与 30 小时节奏，生成 `docs/PACING.md`。
- **涉及文件**：`src/core/bot/battleBot.ts`、`src/core/bot/runBot.ts`、`src/core/bot/pacing.ts`、`scripts/pacing-report.ts`、`tests/core/balance.test.ts`、`docs/PACING.md`、（如需调参）`src/data/*.json` 与 `docs/BALANCE_LOG.md`
- **实现规格与边界条件**：
  1. `battleBot.ts`：支持 `idle` 与 `greedy`（按守夜人适配：灯匠优先塔+升级、风暴优先充能+法术、雾语者优先陷阱/咒印、铁卫优先路障/护盾/穿刺塔；使用秘药救场）。
  2. `runBot.ts`：自动选路径（血量低优先篝火、否则平衡战斗/精英/商店）、领奖励、买卡/遗物、选事件安全项、推进至结束。
  3. `pacing.ts` + `scripts/pacing-report.ts`：对 4 位守夜人各跑种子 1–5（誓约 0，全解锁与渐进解锁各跑），输出详细表格至 `docs/PACING.md`（胜率、各类型战斗均时、单局均时、至 30 级预估时长、至真结局预估时长）。
  4. **平衡门槛**（`balance.test.ts`）：
     - `idle` 打第 1 章第 0 层必败。
     - `greedy` 4 位守夜人在誓约 0（seed 1–5）各自至少赢 2/5 局（证明 4 种玩法都能通关），且不全部 5/5 碾压过头（或第 1 章普通战斗均时 ∈ [1.8, 5.0] 分钟）。
     - 誓约 10 胜率低于誓约 0；任何对局不得出现 `timeout`、NaN 或负资源。
     - `estimatedHoursToTrueEnding` ∈ [18, 42] 小时（偏离时在 ±30% 权限内调整经验/预算并记录 `BALANCE_LOG.md`）。
- **验收标准**：
  - [ ] `npm run pacing` 成功生成 `docs/PACING.md` 且数据合理。
  - [ ] `npm run check` 全绿（含 `balance.test.ts`）。
- **自检命令**：`npm run check && npm run pacing`

---

## T-15：渲染基础：资源清单、占位像素、音频合成、基础 UI 与 E2E 冒烟

- **前置依赖**：T-01、T-13
- **工单目标**：零外部资源下 Preload 自动生成全套占位像素纹理（含 110 卡、48 遗物、31 敌人等）与合成音频/BGM，E2E 冒烟通过。
- **涉及文件**：`src/render/assets/manifest.ts`、`placeholderFactory.ts`、`pixelGlyphs.ts`、`assetLoader.ts`、`src/render/audio/audioManager.ts`、`synth.ts`、`musicSequencer.ts`、`recipes.ts`、`src/render/ui/Button.ts`、`Panel.ts`、`Slider.ts`、`Toggle.ts`、`ConfirmDialog.ts`、`Tooltip.ts`、`src/render/text.ts`、`src/render/appContext.ts`、`src/render/debugHook.ts`、`src/render/scenes/BootScene.ts`（改）、`src/render/scenes/PreloadScene.ts`、`src/render/scenes/MainMenuScene.ts`（占位）、`src/main.ts`（改）、`playwright.config.ts`、`tests/core/manifest.test.ts`、`tests/e2e/smoke.spec.ts`、`docs/ASSETS.md`
- **实现规格与边界条件**：
  1. `manifest.ts`（纯数据不 import Phaser）完整列出 `SPEC §3.5.2` 与 `§3.5.3` 全部条目。
  2. `placeholderFactory.ts` + `pixelGlyphs.ts`：逐像素生成全部占位精灵表，包括 12 塔、9 结构物、31 敌人（按 shape/color/size）、110 卡图标、48 遗物图标、12 秘药、40 成就、4 守夜人头像、8 节点图标、14 UI 图标与运行时章节地块 `tileset_a1..a4`。
  3. `AudioManager`：支持所有 30 个 SFX 与 8 首 BGM，WebAudio 不存在时安全空操作，切 BGM 500ms 淡入淡出。
  4. `Button` 注册 `ctx.buttons`，`destroy` 自动注销；`debugHook.ts` 按 `SPEC §3.3.1` 完整实现含 `debugGrant` 与 `debugWinBattle`。
  5. `docs/ASSETS.md` 写明完整替换规格表。
- **验收标准**：
  - [ ] `tests/core/manifest.test.ts` 断言：全部 12 塔、9 结构物、31 敌人、110 卡、48 遗物、12 秘药、40 成就与全部音频 key 完整无遗漏、无重名。
  - [ ] E2E 冒烟通过：`/?debug=1` 进入 MainMenuScene，零控制台错误、全部 manifest 纹理存在且帧数匹配。
- **自检命令**：`npm run check && npm run test:e2e`

---

## T-16：局外与战斗通用 UI 组件库

- **前置依赖**：T-15
- **工单目标**：补齐游戏所需的全部复用 UI 组件（卡牌视图、遗物栏、顶栏、牌组查看器、选卡器、设置、Toast、滚动列表）。
- **涉及文件**：`src/render/ui/CardView.ts`、`RelicIcon.ts`、`TopBar.ts`、`DeckViewer.ts`、`CardPicker.ts`、`SettingsPanel.ts`、`Toast.ts`、`ScrollList.ts`
- **实现规格与边界条件**：
  1. `CardView`：支持原版与升级版（升级版标题 lime 颜色加 `+`、数值高亮）、双费用显示（能量左上蓝底、物资右上橙底）、悬停 Tooltip（含完整描述与关键词说明：冰冻/燃烧/感电/咒印/定身/充能/消耗）。
  2. `RelicIcon`：16×16 图标 + 计数角标 + 悬停 Tooltip + `flash()` 触发闪烁。
  3. `TopBar`：按 `SPEC §1.7` 固定 y[0,18)，超出 12 件遗物时提供左右箭头滚动；点牌组打开 `DeckViewer`，点设置打开 `SettingsPanel`。
  4. `CardPicker`：复用于锻造选卡、商店删卡、事件复制/转化选卡；支持单选/多选（`count`）与过滤谓词（如排除诅咒或已升级卡），按钮 ID `picker.card.<i>`/`picker.confirm`/`picker.cancel`。
  5. `Toast`：顶部滑入队列，用于成就达成、升级解锁与存档恢复提示，不阻塞输入。
  6. `ScrollList`：基于 Phaser GeometryMask 的像素裁切滚动容器（支持滚轮与上下按钮）。
- **验收标准**：
  - [ ] 所有组件在销毁时清理 mask、监听与按钮注册，无悬空回调。
  - [ ] `npm run check` 与 `npm run test:e2e` 通过。
- **自检命令**：`npm run check && npm run test:e2e`

---

## T-17：主菜单、守夜人选择、图鉴与档案成就场景

- **前置依赖**：T-16
- **工单目标**：所有局外场景完整可用，支持标准远征、每日雾潮、自定义模式开局以及图鉴/成就/历史查看。
- **涉及文件**：`src/render/scenes/MainMenuScene.ts`、`KeeperSelectScene.ts`、`CodexScene.ts`、`ProfileScene.ts`、`src/render/scenes/RunMapScene.ts`（占位）、`src/render/scenes/PrologueScene.ts`（占位）、`tests/e2e/menus.spec.ts`
- **实现规格与边界条件**：
  1. `MainMenuScene`：首屏点击解锁音频；菜单按钮 `menu.continue`（仅 `profile.run!=null` 时启用）、`menu.newRun`（未完成序章时提示“建议先游玩序章”但允许直接进入）、`menu.prologue`、`menu.codex`、`menu.profile`、`menu.settings`；漂浮雾粒子背景 + 存档恢复 Toast。
  2. `KeeperSelectScene`：顶部模式切换（标准 / 每日[灯5解锁] / 自定义[灯15解锁]）；4 位守夜人卡片（锁定显示解锁等级，解锁显示头像、熟练度等级与经验条、初始遗物，熟练 8 可切换备选遗物）；誓约调节器（`0..maxAscension` + 实时显示当前级描述）；自定义模式显示种子输入与 12 修正勾选列表；每日模式展示当日日期、锁定守夜人与 2 个修正及今日最高分；`keeper.start` 调用 `RunManager.newRun` 写入存档并进入 `RunMapScene`。
  3. `CodexScene`：标签页（卡牌 110 / 遗物 48 / 敌人 31 / 秘药 12 / 事件 24），未见过显示剪影与“???”，顶部显示收集进度百分比。
  4. `ProfileScene`：标签页（灯塔等级 1–30 解锁轨 / 成就 40 / 远征历史最近 50 场 / 全局统计）。
- **验收标准**：
  - [ ] E2E：新档打开主菜单 → 进入守夜人选择 → 选择灯匠开始远征 → 进入 `RunMapScene` 且 `localStorage` 写入 `profile.run`。
  - [ ] E2E：`debugGrant({accountXp:9000})` 后验证 4 位守夜人、每日与自定义模式全部解锁可切换，图鉴与档案场景切换无报错。
- **自检命令**：`npm run check && npm run test:e2e`

---

## T-18：战斗场景渲染（地图、实体、结构物、HUD 与 SimLoop）

- **前置依赖**：T-16
- **工单目标**：战斗画面完整呈现（四章调色地图、镜像、12 塔、9 结构物、31 地面/飞行敌人、精英描边、Boss 血条与完整 HUD）。
- **涉及文件**：`src/render/battle/simLoop.ts`、`mapView.ts`、`towerView.ts`、`structureView.ts`、`enemyView.ts`、`hudView.ts`、`src/render/scenes/BattleScene.ts`、`tests/core/simLoop.test.ts`
- **实现规格与边界条件**：
  1. `SimLoop`（不 import Phaser）：支持 `speed: 1|2|8`、`paused`、`timeScale`（Boss 转阶段慢动作 0.3），单帧最多 10 步。
  2. `mapView`：使用对应章节 `tileset_a{act}`，精确绘制镜像地图、岩石、出生点、灯塔（含护盾外环厚度变化）。
  3. `enemyView`：地面/飞行深度分层（20+y / 60+y）、飞行阴影、精英红描边、血条+护盾条（silver）、冰冻/燃烧/感电/咒印层数点/潜地半透明状态视觉、顶部 Boss 血条（双 Boss 时并排显示 2 条）。
  4. `structureView`：陷阱次数角标、瘴气池波纹、路障 HP 条。
  5. `hudView`：按 `SPEC §1.7` 显示全部资源、充能格（按 `showCharge` 或 `charge>0`）、遗物缩略行、波次、倍速/暂停/开始波次按钮。
- **验收标准**：
  - [ ] `simLoop.test.ts` 覆盖 1x/2x/8x、`timeScale=0.3`、单帧步数上限 10 与暂停。
  - [ ] 单元测试与现有 E2E 全绿。
- **自检命令**：`npm run check && npm run test:e2e`

---

## T-19：战斗完整交互（手牌、4 种瞄准、秘药栏、塔面板、暂停与检查点）

- **前置依赖**：T-18
- **工单目标**：战斗内所有玩家操作（出牌、4 种目标预览、秘药、塔升级/出售、牌组查看、悬停详情、快捷键、暂停与自动检查点）完整可用。
- **涉及文件**：`src/render/battle/handView.ts`、`targeting.ts`、`consumableBar.ts`、`towerPanel.ts`、`pauseOverlay.ts`、`src/render/scenes/BattleScene.ts`（改）、`tests/e2e/battle.spec.ts`
- **实现规格与边界条件**：
  1. 严格实现 `SPEC §3.5.5` 全部交互与快捷键（`1–9`、`Q/W/E`、`Space`、`F`、`P/Esc`、`U`、`S`、`Tab`）。
  2. `targeting.ts` 支持 `tile`、`pathTile`、`point`、`tower` 四种预览与实时合法性着色（调用 `sim.validatePlay`）；触屏显示“取消”按钮；阶段切换自动取消瞄准。
  3. 悬停敌人显示属性浮层（名称/HP/护盾/护甲/词缀/状态）；悬停结构物显示剩余次数/HP。
  4. 每次进入 `build` 自动调用 `commitRun(rm => rm.saveBattleCheckpoint(sim.toCheckpoint()))`。
  5. `pauseOverlay`：继续、设置、退出到主菜单（wave 中确认退回本波开始前检查点）、放弃远征（二次确认）。切页自动暂停。
- **验收标准**：
  - [ ] E2E（`battle.spec.ts`）：进入第 1 场战斗 → 建塔 → 升级塔 → 打法术 → 过第 1 波后刷新页面 → 继续远征回到第 2 波 build 且塔/等级/物资一致。
  - [ ] E2E：使用秘药（通过 `debugGrant` 给予）正确生效并清空槽位。
- **自检命令**：`npm run check && npm run test:e2e`

---

## T-20：游戏手感与音频联动（Juice）

- **前置依赖**：T-19
- **工单目标**：全部战斗事件映射到对应音效与像素视觉反馈，满足 `SPEC §3.5.3–§3.5.4`。
- **涉及文件**：`src/render/battle/eventMapper.ts`、`src/render/fx/fxDirector.ts`、`floatingText.ts`、`particles.ts`、`screenShake.ts`、`src/render/scenes/BattleScene.ts`（改）、`tests/core/eventMapper.test.ts`
- **实现规格与边界条件**：
  1. `eventMapper.ts`（纯函数，不 import Phaser）：完整映射所有 `SimEvent` 到 SFX（带节流）与 FX 指令。
  2. `fxDirector.ts`：实现 `SPEC §3.5.4` 全部条目，含对象池（飘字 ≤30、粒子 ≤250）、12 塔各自弹道/特效、Boss 转阶段慢动作、遗物触发闪烁、不死鸟全屏白闪、尊重 `screenShake` 与 `showDamageNumbers` 设置。
- **验收标准**：
  - [ ] `eventMapper.test.ts` 覆盖每一种 `SimEvent` 类型与高频音效节流。
  - [ ] 2x 速度下战斗运行流畅无报错，关闭震屏/伤害数字设置即时生效。
- **自检命令**：`npm run check && npm run test:e2e`

---

## T-21：远征地图场景（RunMapScene）与第四章选择

- **前置依赖**：T-17、T-20
- **工单目标**：可视化分支路线图可滚动浏览、选点进入全部 7 种节点、处理读档恢复 pending 与第四章抉择。
- **涉及文件**：`src/render/scenes/RunMapScene.ts`、`src/render/scenes/RewardScene.ts`（占位）、`ShopScene.ts`（占位）、`EventScene.ts`（占位）、`RestScene.ts`（占位）、`TreasureScene.ts`（占位）、`RunSummaryScene.ts`（占位）、`tests/e2e/runMap.spec.ts`
- **实现规格与边界条件**：
  1. 渲染 11 层×7 列节点与点线连边（支持垂直平滑滚动，默认定位到当前层附近）；第 4 章渲染 4 节点垂直图。
  2. 可达节点上下浮动高亮并注册 `map.node.<nodeId>`；已访问打勾；悬停显示节点类型名；顶部挂载 `TopBar`；右上角“放弃远征”按钮（二次确认）。
  3. `create` 时检查 `run.pending`：若非空则直接跳转到对应节点场景；若为 `act4Choice` 则弹出“进入余烬之心 / 结束远征”对话框（`act4.enter`/`act4.end`）。
- **验收标准**：
  - [ ] E2E：从地图点击第 0 层战斗节点 → 进入 BattleScene → `debugWinBattle()` → 进 RewardScene 占位；刷新后继续远征仍能正确回到当前 pending 场景。
- **自检命令**：`npm run check && npm run test:e2e`

---

## T-22：远征节点场景群（奖励、商店、篝火、宝箱、事件）

- **前置依赖**：T-21
- **工单目标**：5 类非战斗远征场景全部实现，串起完整的构筑与资源决策循环。
- **涉及文件**：`src/render/scenes/RewardScene.ts`、`ShopScene.ts`、`RestScene.ts`、`TreasureScene.ts`、`EventScene.ts`、`tests/e2e/nodes.spec.ts`
- **实现规格与边界条件**：
  1. `RewardScene`：逐项列出余烬、秘药、遗物（Boss 时三选一）、卡牌三选一（支持跳过）；图标领取飞向 TopBar；全部领取或点 `reward.continue` 后调用 `leaveNode()` 推进层数/切章/进入 `act4Choice` 或 `RunSummaryScene`。秘药栏满时允许在 TopBar 右键或点丢弃。
  2. `ShopScene`：5 张卡（特价标红色 5 折）、3 遗物、3 秘药、删卡按钮（打开 `CardPicker`）；余额不足灰显；购买播 `sfx_buy` 并立即存档。
  3. `RestScene`：篝火粒子动画 + `rest.heal`（`restHealDisabled` 禁用）+ `rest.forge`（打开 `CardPicker` 选 `forgeCount` 张升级并播 `sfx_upgrade`）。
  4. `TreasureScene`：宝箱像素画，点 `treasure.open` 弹出遗物与描述，`treasure.continue` 返回地图。
  5. `EventScene`：事件标题、氛围文本、选项列表（不满足 `requires` 灰显并标原因）；需要选卡的 outcome 自动串联 `CardPicker`；触发 `battle` 的选项直接发 `EVENT_BATTLE` 进入战斗；结束后显示 `resultText` 与 `event.continue`。
- **验收标准**：
  - [ ] E2E（`nodes.spec.ts`）：覆盖战后领奖励（余烬+选卡）、商店买卡与删卡、篝火锻造、宝箱开遗物、事件选择，并验证每步刷新页面均不丢进度且不改变同节点商品（防 S/L）。
- **自检命令**：`npm run check && npm run test:e2e`

---

## T-23：远征结算、真结局演出与序章教学模式

- **前置依赖**：T-22
- **工单目标**：远征结束结算（经验/升级/解锁/熟练度/成就/真结局演出）与 3 场固定序章教学全部落地。
- **涉及文件**：`src/render/scenes/RunSummaryScene.ts`、`src/render/scenes/PrologueScene.ts`、`src/render/scenes/BattleScene.ts`（接入教学提示横幅与序章流转）、`tests/e2e/summaryPrologue.spec.ts`
- **实现规格与边界条件**：
  1. `RunSummaryScene`：调用 `applyRunEnd`（防重入，只执行一次）并清空 `profile.run`；展示胜负/真结局标题、分数明细滚动动画、灯塔经验条（升级时逐级播 `sfx_levelup` 并列出新解锁项）、守夜人熟练度条、本次新达成的成就徽章、最终牌组与遗物一览。
  2. 真结局演出：`result==='trueEnding'` 时先播放 6 段文字与灯塔逐层点亮动画（可点击跳过），再显示结算面板。
  3. `PrologueScene`：按 `prologue.json` 依次推进 3 场教学战斗（右上角“跳过序章”按钮）；战斗内按 `tutorialSteps` 触发底部高亮指引条；3 场全胜设置 `prologueDone=true` 并奖励 80 灯塔经验（弹出 2 级解锁提示）返回主菜单。
- **验收标准**：
  - [ ] E2E：完成序章（用 `debugWinBattle` 过 3 场）→ `prologueDone===true` 且灯塔升至 2 级。
  - [ ] E2E：跑完一局远征（含失败与胜利两种结局）→ 分数、经验、历史记录、成就正确持久化，返回主菜单后“继续游戏”禁用。
- **自检命令**：`npm run check && npm run test:e2e`

---

## T-24：全量回归、性能优化、生产构建与文档收尾

- **前置依赖**：T-23
- **工单目标**：项目达到可发布质量标准：全系统回归与 E2E 全绿、内存无泄漏、构建体积达标、文档齐全。
- **涉及文件**：`tests/core/regression.test.ts`、`tests/e2e/fullFlow.spec.ts`、`README.md`、`docs/ASSETS.md`（终检）、`vite.config.ts`（如需拆 chunk）、全项目缺陷修复
- **实现规格与边界条件**：
  1. `regression.test.ts`：4 位守夜人 × 3 个种子跑完整无头远征（含第 4 章），断言零异常、零 NaN、资源从不为负、图鉴与成就无未知 ID；额外跑 1 局每日雾潮与 1 局自定义（全修正组合抽测）。
  2. `fullFlow.spec.ts`：端到端覆盖“新档 → 跳过序章 → 选灯匠 → 经战斗/奖励/地图 → 放弃/失败结算 → 解锁后进入图鉴与档案”。
  3. 内存与监听审计：所有场景在 `shutdown` 事件销毁监听、EventBus 退订、按钮注销、几何遮罩销毁；全仓库搜索 `TODO|FIXME|console.log` 为 0。
  4. `README.md`：玩法介绍、操作与快捷键、开发/测试/节奏报告命令、目录说明、美术/音频替换指引、数据调参指南。
- **验收标准**：
  - [ ] `npm run check`、`npm run test:e2e`、`npm run pacing` 全绿，零 skipped。
  - [ ] `dist/` 体积（不含可选字体/外部美术，gzip 前）≤ 3.5MB。
  - [ ] 第五章发布检查清单逐项验收通过并在交付报告列明结果。
- **自检命令**：`npm run check && npm run test:e2e && npm run pacing`

---

# 第五章：全局联调与发布检查清单

> 在 `npm run build && npm run preview` 生产构建上，使用全新浏览器上下文（清空 `localStorage`）执行。

## 5.1 启动与设置
- [ ] 加载进度条走完，零控制台报错；零外部资源时画面均为清晰 Sweetie-16 像素占位。
- [ ] 首屏“点击任意处开始”，点击后菜单 BGM 响起；整数倍缩放清晰无模糊。
- [ ] 设置面板：三路音量即时生效；全屏、默认倍速、震屏、伤害数字开关生效且刷新后持久化。

## 5.2 内嵌引导与 640×360 可读性（v3.0）
- [ ] 新档直接进入第 0 层内嵌引导战（≤ 6 分钟），第 3 波完成“光束 + 冰火裂解”连击教学后无缝衔接第 1 层；右上角一键跳过生效。
- [ ] 1280×720、1920×1080、2560×1440、1280×800 四档纯整数缩放清晰，战场占比 75%，英文伪本地化无截断。

## 5.3 守夜人、光照与远征开局（v3.0）
- [ ] 首章 7 层分支无交叉（第 0 层战、第 2 层宝箱、第 5 层篝火、第 6 层 Boss），战斗节点提前展示雾潮修正图标；自定义/种子分享于灯 2 解锁，风暴术士由首次击败第 1 章 Boss 解锁，4 位守夜人 ≤ 4 小时全部解锁。

## 5.4 光雾战斗核心、觉醒与超载（v3.0）
- [ ] 拖动主光束平滑转向；暗格禁建塔（允许放陷阱）、暗敌不可被塔索敌、光束内塔伤 ×1.25；雾潮逐波收缩。
- [ ] `wave` 中选牌触发 0.25x 子弹时间且暂停可出牌；`wave` 中部署塔/结构费用 +1 且不自动抽牌；重铸 `[R]` 与目标模式 `[T]` 正常。
- [ ] Lv2 → Lv3 弹出 A/B 双觉醒分支并改变攻击规则；充能 ≥10 触发超载增伤与可见过热代价；单次爆发可突破 1000 伤害。

## 5.5 远征节点与构筑闭环
- [ ] 奖励界面领取余烬/卡牌/遗物/秘药；商店 5 折商品、购卡与递增删卡；篝火休息与锻造；宝箱与事件（含事件战斗、选卡复制/转化）。
- [ ] 同一商店刷新页面后商品与价格完全不变（防 S/L）。

## 5.6 4 位守夜人流派抽检（可用 `?debug=1` 预置全解锁）
- [ ] 风暴术士：HUD 显示充能条，施法 +1 充能，`arc_discharge` 消耗充能链跳爆发。
- [ ] 雾语者：陷阱触发次数递减、瘴气池持续叠咒印、`hex_detonate` 引爆清层。
- [ ] 铁卫：路障阻挡并反伤、`ballista_tower` 直线穿透、`shield_bash` 按护盾值爆发。

## 5.7 长线成长、第四章与模式
- [ ] 四位守夜人各胜 1 次后解锁余烬之心；击败第 3 章 Boss 弹出进入第四章选项；击败熄灯者播放真结局演出。
- [ ] 誓约 1–20 可逐级解锁，誓约 20 第 3 章 Boss 战出现双 Boss。
- [ ] 每日雾潮（同日期固定种子与 2 修正）与自定义模式（不计经验成就）正常。
- [ ] 图鉴进度百分比准确；40 成就达成弹 Toast 与音效；历史记录保留最近 50 局。

## 5.8 存档迁移、Demo 与素材线（v3.0）
- [ ] `ProfileV2` 自动迁移至 `ProfileV3`（账号/成就/图鉴保留，旧进行中对局清空）；`dataVersion` 变更时检查点平滑回退至本战开局。
- [ ] `npm run build:demo` 裁剪干净（无第 2–4 章内容），Demo 结束展示愿望单 CTA 与进度导出码；`npm run trailer:capture` 产出零 HUD 1080p 预告素材。

## 5.9 质量与节奏门槛（v3.0）
- [ ] `npm run check`、`npm run test:e2e`、`npm run pacing` 全绿；仓库无 `TODO|FIXME|console.log`，render 层无硬编码中文。
- [ ] `docs/PACING.md` 胜局 40–55 分钟、败局 15–30 分钟、4 角色全解锁 ≤ 4 小时、真结局 20–32 小时（无人工压低经验）。
