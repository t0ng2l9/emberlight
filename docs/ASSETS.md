# 《余烬灯塔 EMBERLIGHT》美术与音频资源替换规格表

本项目采用 **双轨资源加载（Dual-Track Asset Pipeline）**：
1. 构建/启动前自动运行 `npm run assets:scan` (`scripts/scan-assets.mjs`)，扫描 `public/assets/sprites/*.png` 与 `public/assets/audio/*.ogg` 并写入 `public/assets/available.json`。
2. `PreloadScene` 仅加载 `available.json` 中真实存在的外部资源文件；所有缺失的 key 自动由 `PlaceholderFactory`（像素画占位）与 `AudioManager`（WebAudio 合成器）补齐。
3. **无侵入替换**：放入任意符合下方路径、尺寸与帧数规格的文件后，重启 `npm run dev` 或重新 `npm run build` 即可自动启用正式资源，无需改动业务代码。

## 一、精灵表规格（`public/assets/sprites/<key>.png`，水平精灵条）

| Key | 文件路径 | 单帧尺寸 | 帧数 | 整图尺寸 | 锚点 | 说明 / 动画 |
|---|---|---:|---:|---:|---|---|
| `tileset_base` | `public/assets/sprites/tileset_base.png` | 16×16 | 8 | 128×16 | 0, 0 | 0 地面 / 1 路径 / 2 岩石 / 3 出生点 / 4 可建高亮 / 5 不可建高亮 / 6 地面变体 / 7 路径变体；运行时按章节调色生成 `tileset_a1..a4` 与 `tileset_prologue` |
| `core` | `public/assets/sprites/core.png` | 16×32 | 2 | 32×32 | 0.5, 1 | 帧 0 正常 / 帧 1 受损 |
| `tower_<id>` (×12) | `public/assets/sprites/tower_<id>.png` | 16×16 | 3 | 48×16 | 0.5, 0.5 | 帧 0–2 对应 1–3 级；id 列表见 `src/data/towers.json` |
| `structure_<id>` (×9) | `public/assets/sprites/structure_<id>.png` | 16×16 | 2 | 32×16 | 0.5, 0.5 | 陷阱：待命/耗尽；路障：完好/破损；id 列表见 `src/data/structures.json` |
| `enemy_<id>` (×24 普通/精英) | `public/assets/sprites/enemy_<id>.png` | 16×16 | 4 | 64×16 | 0.5, 0.5 | 行走循环动画 `enemy_<id>_walk`（4/8/12fps） |
| `enemy_<bossId>` (×7 Boss) | `public/assets/sprites/enemy_<bossId>.png` | 32×32 | 4 | 128×32 | 0.5, 0.5 | Boss 行走循环动画；id 列表见 `src/data/enemies.json` |
| `card_frame` | `public/assets/sprites/card_frame.png` | 48×62 | 6 | 288×62 | 0, 0 | 0 塔(蓝) / 1 法术(红) / 2 强化(黄) / 3 陷阱(紫) / 4 路障(灰蓝) / 5 诅咒(黑) |
| `card_icons` | `public/assets/sprites/card_icons.png` | 24×24 | 110 | 2640×24 | 0.5, 0.5 | 帧序对应 `cards.json` 中的 `iconFrame` (0–109) |
| `relic_icons` | `public/assets/sprites/relic_icons.png` | 16×16 | 48 | 768×16 | 0.5, 0.5 | 帧序对应 `relics.json` 中的 `iconFrame` (0–47) |
| `consumable_icons` | `public/assets/sprites/consumable_icons.png` | 16×16 | 12 | 192×16 | 0.5, 0.5 | 帧序对应 `consumables.json` 中的 `iconFrame` (0–11) |
| `keeper_portraits` | `public/assets/sprites/keeper_portraits.png` | 48×48 | 4 | 192×48 | 0.5, 0.5 | 0 灯匠 / 1 风暴术士 / 2 雾语者 / 3 铁卫 |
| `node_icons` | `public/assets/sprites/node_icons.png` | 16×16 | 8 | 128×16 | 0.5, 0.5 | 0 战斗 / 1 精英 / 2 事件 / 3 篝火 / 4 商店 / 5 宝箱 / 6 Boss / 7 已访问 |
| `achievement_icons` | `public/assets/sprites/achievement_icons.png` | 16×16 | 40 | 640×16 | 0.5, 0.5 | 帧序对应 `achievements.json` 中的 `iconFrame` (0–39) |
| `ui_icons` | `public/assets/sprites/ui_icons.png` | 8×8 | 14 | 112×8 | 0.5, 0.5 | 0 心 / 1 物资 / 2 能量 / 3 余烬 / 4 波次 / 5 倍速 / 6 暂停 / 7 星 / 8 充能 / 9 护盾 / 10 牌组 / 11 地图 / 12 设置 / 13 锁 |
| `ui_panel` | `public/assets/sprites/ui_panel.png` | 16×16 | 1 | 16×16 | 0, 0 | 九宫格边距 4px |
| `ui_button` | `public/assets/sprites/ui_button.png` | 16×16 | 3 | 48×16 | 0, 0 | 0 常态 / 1 悬停 / 2 禁用 |
| `fx_dot` | `public/assets/sprites/fx_dot.png` | 2×2 | 1 | 2×2 | 0.5, 0.5 | 粒子像素点（染色） |
| `fx_ring` | `public/assets/sprites/fx_ring.png` | 32×32 | 4 | 128×32 | 0.5, 0.5 | 扩散光环 `fx_ring_play` (16fps) |
| `fx_burst` | `public/assets/sprites/fx_burst.png` | 32×32 | 5 | 160×32 | 0.5, 0.5 | 爆炸冲击 `fx_burst_play` (20fps) |
| `fx_arrow` | `public/assets/sprites/fx_arrow.png` | 8×8 | 1 | 8×8 | 0.5, 0.5 | 箭矢/弩箭抛射物 |
| `fx_ball` | `public/assets/sprites/fx_ball.png` | 8×8 | 1 | 8×8 | 0.5, 0.5 | 炮弹/火球抛射物 |
| `fx_bolt` | `public/assets/sprites/fx_bolt.png` | 8×8 | 1 | 8×8 | 0.5, 0.5 | 雷电弹抛射物 |
| `fx_rune` | `public/assets/sprites/fx_rune.png` | 16×16 | 4 | 64×16 | 0.5, 0.5 | 禁用符文 `fx_rune_spin` (8fps) |

## 二、音频规格（`public/assets/audio/<key>.ogg`）

### 音效 SFX（31 个）
`sfx_click`, `sfx_error`, `sfx_card_play`, `sfx_draw`, `sfx_build`, `sfx_hit`, `sfx_crit`, `sfx_explosion`, `sfx_frost`, `sfx_zap`, `sfx_enemy_die`, `sfx_core_hit`, `sfx_gold`, `sfx_wave_start`, `sfx_wave_clear`, `sfx_upgrade`, `sfx_reward`, `sfx_victory`, `sfx_defeat`, `sfx_trap`, `sfx_barricade_hit`, `sfx_barricade_break`, `sfx_hex`, `sfx_charge`, `sfx_shield`, `sfx_relic`, `sfx_buy`, `sfx_map_step`, `sfx_disable`, `sfx_achievement`, `sfx_levelup`

### 背景音乐 BGM（8 首，无缝循环）
`bgm_menu`（主菜单/图鉴/档案）、`bgm_map`（路线图/商店/事件/篝火/奖励）、`bgm_act1`（第 1 章与序章）、`bgm_act2`（第 2 章）、`bgm_act3`（第 3 章）、`bgm_act4`（第 4 章精英）、`bgm_boss`（第 1–3 章 Boss）、`bgm_final`（第 4 章熄灯者）。

## 三、色彩规范（Sweetie-16）
所有像素画须使用 Sweetie-16 调色板（定义见 `src/render/palette.ts`），禁用平滑抗锯齿缩放。

## 四、当前内置资源与版权说明
- **音效 SFX（31 个 `.ogg`）**：采用 Kenney 开源音频包（Interface Sounds、Impact Sounds、RPG Audio、Sci-Fi Sounds、Casino Audio、Digital Audio），授权协议为 **CC0 1.0 Universal（公有领域）**。
- **背景音乐 BGM（8 首 `.ogg`）**：项目原创多声部无缝循环编曲（Vorbis 编码），可自由替换。
- **像素精灵表（v3.0 升级至 `24×24` 基准规格）**：严格遵循 Sweetie-16 调色板，覆盖灯塔 `24×48`、13 种防御塔 `24×24`（含 `prism_relay`）、10 种陷阱/路障/照明桩 `24×24`（含 `flare_pylon`）、31 种敌人（`20×20` 普通 / `40×40` Boss）、85 张卡牌图标、40 枚遗物图标（含 5 件禁忌遗物）、12 瓶秘药图标、4 位守夜人 48×48 肖像、8 种地图节点图标、`10×10×6` 色盲形状编码状态图标及 40 枚成就徽章。

## 五、Steam 商业发行与外包规格（CR-11）

### 1. Steam 商店胶囊图规格（Capsule Art）
- **Header Capsule**: `920×430` px（PNG，主构图：左侧孤崖灯塔射出金白光束劈开深蓝雾海，右侧放置高对比中文/英文标题 Logo，安全边距 48px）。
- **Small Capsule**: `462×174` px（极简构图：灯塔光束 + 清晰大号主标题，确保缩略图 1 秒可辨）。
- **Main Capsule**: `1232×706` px（含 4 位守夜人剪影 + 冰火雷元素塔光环 + 雾鲸轮廓）。
- **Library Hero**: `3840×1240` px（无文字纯景深海岸灯塔全景） + **Library Logo**: `1280×720` px 透明 PNG。

### 2. 光束与雾潮渲染参数参考
- 主光束：3 层叠层加色锥（外层 `#f77622` α=0.06 / 22°、中层 `#feae34` α=0.075 / 14°、核心 `#ffffff` α=0.085 / 6°），岩石遮挡投射 2D 暗影楔形。
- 雾潮遮罩：4×4 Bayer 抖动圆盘 `fx_soft_light_disc`（128×128），随 `sim.state.light.grid` 状态变更按需重绘（零稳态每帧分配）。

### 3. 商用 BGM 外包需求单（4 首核心曲目，48kHz / 24-bit WAV + 无缝 OGG）
1. **Main Theme（灯塔守夜，90 BPM）**：大提琴 + 竖琴 + 远海风声，孤寂而温暖的余烬基调，1:45 无缝循环。
2. **Act 1–2 Combat（劈雾防线，124 BPM）**：打击乐 + 弦乐断奏 + 铜管脉冲，支持建塔期（低频铺底）与波次期（全编曲）双轨无缝切换。
3. **Act 3–4 Combat（深渊雾潮，136 BPM）**：工业节奏 + 管风琴 + 低音合成器，营造紧迫高压氛围。
4. **Boss & Final（熄灯者决战，155 BPM）**：交响史诗 + 合唱点缀，二阶段触发升调加速。

### 4. 预告片实机录制命令
- 运行 `npm run build` 后执行 `npm run trailer:capture`，自动通过 `?trailer=1` 隐藏非必要界面并在 `artifacts/trailer/` 生成 1080p 高光帧序列。
