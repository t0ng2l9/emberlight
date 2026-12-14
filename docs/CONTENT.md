# 《余烬灯塔 EMBERLIGHT》内容数据圣经（CONTENT v3.0）

> 本文档与 `docs/SPEC.md`（v3.0）配套，是 `src/data/*.json` 全部内容的**唯一数据源**。
> 执行者生成 JSON 文件时必须逐条录入，严禁省略或擅自改名。
>
> **简写约定（v3.0 更新）**（严格对应 `SPEC.md §3.2` 字段顺序）：
> - 状态：`chill(slowPct, ticks)`、`burn(stacks)`、`shock(ticks)`、`hex(stacks)`、`root(ticks)`、`extinguish(ticks)`。
> - 效果：`kind(arg1, arg2, ...)`，多个效果用 `+` 连接；升级栏仅写变更字段。
> - 解锁：`默认` → `{type:'default'}`；`灯N` → `{type:'account',level:N}`；`熟N` → `{type:'mastery',level:N}`；`首章Boss` → `{type:'bossClear',act:1}`。
> - **解除 v2.0 “卡名 ≤ 4 汉字”限制（CR-02）**：`CardView`（88×120）支持自动缩字与双行折行；CR-09 起所有文本外置至 `src/locales/{zh-CN,en}.json`，以 `nameKey`/`descKey` 引用并保留中文回退。
> - **方式 A 纪律**：下文 `§3.0` 列出全部 CR-06 删减/合并/改造清单，须经人工审阅拍板后方可在 CR-06 阶段改动 `src/data/*.json`。

---

# §1 守夜人 `keepers.json`（4 位 · 光照轴重构）

| id | 名称 | 称号 | 灯芯 HP | 显充能 | 主色 | 头像帧 | 初始遗物 | 备选遗物(熟8) | 解锁（CR-05） | 光照核心特性 | 初始牌组（10 张） |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `lamplighter` | 伊芙 | 灯匠 | 50 | 否 | yellow | 0 | `oil_flask` | `master_wrench` | 默认 | 扩展光源网络，光圈越广塔伤越高 | `arrow_tower`×3、`frost_totem`×1、`flame_brazier`×1、`fireball`×2、`sharpen`×1、`quick_draw`×1、`field_repair`×1 |
| `stormcaller` | 卡伦 | 风暴术士 | 50 | 是 | sky | 1 | `copper_rod` | `arc_capacitor` | **首章Boss** | 雷击落点产生瞬时强光开视野 + 超载爆发 | `arrow_tower`×2、`tesla_coil`×1、`spark_bolt`×3、`charge_cell`×2、`chain_lightning`×1、`quick_draw`×1 |
| `mistweaver` | 墨 | 雾语者 | 52 | 否 | purple | 2 | `fog_bell` | `curse_idol` | **灯3** | 暗格陷阱伤 +35%，咒印敌人无视雾潮显形 | `arrow_tower`×2、`hex_obelisk`×1、`spike_trap`×2、`hex_bolt`×2、`frost_mine`×1、`push_gust`×1、`quick_draw`×1 |
| `ironwarden` | 格蕾塔 | 铁卫 | 55 | 否 | orange | 3 | `iron_buckler` | `guild_ledger` | **灯5** | 光束内路障减伤与反伤强化，推土机推进 | `arrow_tower`×2、`ballista_tower`×1、`wood_barricade`×3、`brace_shield`×2、`gold_rush`×1、`sharpen`×1 |

- 简介 `description`：
  - `lamplighter`：“以光源网络与精巧工程构筑光之防线。”
  - `stormcaller`：“雷击劈雾开视野，积蓄超载充能倾泻毁灭风暴。”
  - `mistweaver`：“于暗雾中埋伏陷阱，借咒印破雾收割猎物。”
  - `ironwarden`：“以光束为锋、铁壁为盾，稳步碾碎雾潮。”

---

# §2 12 条核心流派速查（v3.0 光雾与觉醒版）

| 守夜人 | 流派 A | 流派 B | 流派 C |
|---|---|---|---|
| 灯匠 | **冰火裂解**：霜冻图腾 + 焰火盆 + 光束增伤 + 炽热熔炉 | **灯标光网**：余烬灯标 + 聚光折射塔 + 电网互联 + 工坊蓝图 | **熔炉觉醒**：熔炉炮台(Lv3觉醒) + 大师锻造 + 极限齿轮 |
| 风暴术士 | **超载电容**：充能电池 + 风暴导管 + 超载区间(≥10) + 苍穹雷暴 | **雷光开图**：风暴尖塔 + 连锁闪电 + 雷击瞬时照明 + 静电场 | **回响连发**：法术回响 + 记忆回溯 + 魔力折减 |
| 雾语者 | **暗影陷阱阵**：暗格增伤陷阱(地雷/套索/瘴气/弹射) + 陷阱重置 | **破雾咒印**：咒印方尖 + 灵灯(显形增伤) + 扩散/引爆 | **控场拖延**：推回烈风 + 缚足藤蔓 + 迷雾帷幕 |
| 铁卫 | **光束铁壁**：光束强化路障 + 重弩/连弩穿透 + 壁垒加固 | **物资经济**：军资库 + 悬赏令 + 复利清算 + 重金火力 | **护盾反击**：举盾/堡垒誓言 + 盾击猛撞 + 绝境反攻 |

---

# §3.0 CR-06 内容提纯与 CR-01/CR-07 增删确认表（方式 A · 待审核）

> 本表汇总 v2.0 → v3.0 全部内容结构变动，**CR-06 阶段执行前须经人工确认**：
> - **卡牌总量**：v2.0 `110` 张 → 删除/合并 `38` 张同质卡 + 新增 `12` 张 CR-01 光照联动卡 = **目标 `84` 张**（中立 24 + 4 守夜人各 14 + 诅咒 4，零重复效果签名）。
> - **遗物总量**：v2.0 `48` 件 → 移除 `13` 件纯数值凑数遗物 + 改造 `6` 件 Common 为规则型 + 新增 `5` 件 CR-07 禁忌遗物 = **目标 `40` 件**（规则型占比 **≥ 55% > 45%**）。
> - **事件总量**：v2.0 `24` 个 → 精简 `6` 个纯模板事件 = **目标 `18` 个**（100% 含独特赌局/变形/契约/延迟回报）。

### A. 待合并/删除的同质卡牌（38 张 → 提纯至 84 张）
| 归属池 | 原卡 ID | 处置 | 合并去向 / 删除理由 |
|---|---|---|---|
| neutral | `rapid_gears` | **合并** | 并入 `overdrive_gear`（统一保留 1 张攻速齿轮强化卡，转中立池） |
| neutral | `emergency_shield` | **合并** | 并入 `brace_shield`（转中立池，解除与铁卫初始卡重复） |
| neutral | `recycle` | **合并** | 经济/过牌与 `gold_rush` + 现网 `cycleCard` 重铸功能重叠，保留 `gold_rush` 与 `compound_fund` |
| neutral | `extend_lens` | **改造/替换** | 与灯匠 `frost_lens` 同质，替换为光照强化卡 `prism_lens_card`（+0.5 射程且自带 +2 格微光） |
| neutral | `sharpen` | **保留** | 中立唯一纯增伤强化，后续专属卡不再重复纯增伤模板 |
| lamplighter | `oil_splash` | **删除** | 与 `fireball` 同属火焰区域伤害，灯匠已有 `ember_flare` 全场灼烧 |
| lamplighter | `lighthouse_beam` | **重做→光照卡** | 原为高费火球换皮；重做为**光束聚焦**：3 秒内主光束宽度翻倍且光束内塔伤再 ×1.4 |
| lamplighter | `double_frame` | **删除** | 直接建 2 级箭塔，与 `quick_build`/`field_repair` 定位重叠 |
| lamplighter | `blaze_oil` | **删除** | 与中立 `thermal_core` + `sharpen` 组合完全重合 |
| lamplighter | `discount_order` | **删除** | 与 `workshop` 能力升级折扣同质 |
| lamplighter | `ember_flare` | **重做→光照卡** | 改为**照明弹**（无视迷雾减伤 + 区域 3.5 格永久点亮 8 秒 + 燃烧） |
| stormcaller | `thunder_clap` | **删除** | 与 `spark_bolt`/`binding_vines` 定位重复（纯区域雷伤+短定身） |
| stormcaller | `forked_bolt` | **删除** | 与 `chain_lightning` 同为链式雷伤，仅衰减系数不同 |
| stormcaller | `overload_surge` | **删除** | 与 `arc_discharge`、`tempest_fury` 均属充能雷伤，保留耗充爆发与不耗充能力差异 |
| stormcaller | `shock_burst` | **重做→光照卡** | 改为**闪光雷暴**：点亮全部感电敌人所在区域为明亮 5 秒并造成雷伤 |
| stormcaller | `ball_lightning` | **重做→光照卡** | 每次随机雷击落点生成 2 格瞬时明亮光源（持续 4 秒），成为风暴“以雷开图”核心牌 |
| stormcaller | `supercharge` | **保留(升级)** | 配合 CR-07 允许充能突破至超载区间（≥10） |
| mistweaver | `fog_choke` | **删除** | 与 `mist_veil`、`binding_vines` 控场重叠 |
| mistweaver | `exploit_weak` | **删除** | 与 `hex_detonate` 状态结算爆发重叠 |
| mistweaver | `curse_edge` | **删除** | 与 `hex_obelisk`/`hex_bolt` 叠层重叠，且中立已有元素附魔位 |
| mistweaver | `doom_mark` | **重做→光照卡** | 改为**破雾印记**：单体 5 层咒印 + 使其周围 2.5 格暗雾中敌人全部显形并受暗影陷阱双倍伤害 |
| mistweaver | `tide_push` | **保留** | 配合暗格陷阱二次触发的独有击退王牌 |
| ironwarden | `fortify_post` | **删除** | 与 `sharpen` 同为 +25% 伤害强化，免疫禁用效果并入铁卫光束路障体系 |
| ironwarden | `siege_volley` | **删除** | 与中立 `overclock` 限时攻速/伤害增益高度同质 |
| ironwarden | `golden_wall` | **删除** | 与 `wall_repair` + `brace_shield` 功能重叠 |
| ironwarden | `tax_wave` | **删除** | 与 `war_chest`、`bounty_mark` 击杀得物资三连重复 |
| ironwarden | `pay_to_win` | **保留** | 铁卫独有物资直伤特色牌 |
| 新增（CR-01） | **12 张光照专属/中立卡** | **新增** | 中立 4 张（`flare_pylon_card` 照明桩、`prism_relay_card` 聚光塔、`signal_flare` 信号弹、`beam_sweep` 急转光束）+ 4 守夜人各 2 张光雾核心牌（`solar_focus`、`brazier_ignite`、`lightning_beacon`、`overload_arc`、`shadow_ambush`、`gloom_lantern`、`beam_bulwark`、`radiant_ram`），总计精准收口至 **84 张** |

### B. 待移除/改造的纯数值遗物与新增禁忌遗物（48 → 40 件，规则型 ≥ 55%）
- **保留的 Common 纯数值遗物（上限 6 件）**：`flint_stone`、`frost_shard`、`amber_battery`、`whetstone`、`spyglass`、`lantern_oil`。
- **移除的纯数值凑数遗物（13 件）**：`salvage_hook`、`coin_pouch`、`herbal_tea`、`supply_crate`、`lucky_dice`、`trophy_horn`、`alchemist_belt`、`crown_of_mastery`、`golden_compass`、`upgrade_coupon`、`prism_lens`、`merchant_badge`、`velvet_pouch`（部分能力拆入事件或升级效果）。
- **改造为规则型的 6 件光照/机制遗物（tag: `rule`）**：
  1. `quick_satchel` → **灯芯火柴**：每打出 3 张塔牌，下一座建成的塔自带半径 2.5 格永久微光；
  2. `war_drum` → **逐雾号角**：每波开局主光束自动高速扫过全场 1 圈（显形全图 2 秒）；
  3. `silver_gear` → **暗影捕兽夹**：敌人在暗格（`light===0`）被陷阱或法术击杀时，返还 1 点能量（每波最多 3 次）；
  4. `blood_lantern` → **孤光灯笼**：场上只有 1 个额外光源时，主光束伤害加成翻倍（+50%）；
  5. `pocket_furnace` → **余烬传火**：每次塔觉醒或升级时，永久点亮最近 1 个未点亮的火盆基座；
  6. `chrono_sand` → **稳光沙漏**：前 2 波免疫雾潮收缩，能量回复加快至 2.5 秒。
- **新增 5 件禁忌遗物（`rarity: 'forbidden'`, `tag: 'rule'`，CR-07）**：
  1. `unbounded_wrench`（禁忌扳手）：**移除所有塔的强化上限（`boostLimit = ∞`）**；代价：塔牌费用 +1；
  2. `eternal_pyre`（永燃柴堆）：**燃烧层数无上限**；代价：每波开始灯芯 -1 HP（护盾不吸收）；
  3. `overdrive_core`（超载反应堆）：**充能上限 +6（直达 16 层超载），超载每层增伤提升至 +15%**；代价：每次超载额外熄灭最近 1 座光源 4 秒；
  4. `abyssal_prism`（深渊棱镜）：**主光束内塔伤害改为 ×1.65**；代价：主光束宽度减半且无法自动回复被动光圈；
  5. `blood_beacon`（血祭灯标）：**Lv3 觉醒塔可同时激活 A+B 两条分支**；代价：每次觉醒消耗 6 点灯芯生命。

### C. 待精简的模板事件（24 → 18 个）
- **精简移除（6 个同质三选一模板）**：`ev_beacon_ruin`、`ev_icicle_trap`、`ev_frozen_sentinel`、`ev_rot_arena`、`ev_forgotten_cache`、`ev_ember_echo`（其独特选项整合入剩余 18 个事件，确保每个事件均保留明确赌局、卡组变形、延迟跨战回报或光雾抉择）。

---

# §3 卡牌 `cards.json`（v2.0 基线 110 张 · CR-06 确认后按 §3.0 收口至 84 张）

> 字段顺序：`frame | id | 名称 | 类型 | 费(+物资) | 稀有 | 目标 | 消耗 | 解锁 | 效果 | 升级变更 | 描述`

## §3.1 中立池 `pool: "neutral"`（26 张，iconFrame 0–25）

| 帧 | id | 名称 | 类型 | 费 | 稀有 | 目标 | 消 | 解锁 | 效果 | 升级变更 | 描述 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | `arrow_tower` | 箭塔 | tower | 2 | common | tile | 否 | 默认 | `buildTower(arrow_tower)` | `cost:1` | 建造箭塔。快速单体物理攻击。 |
| 1 | `frost_totem` | 霜冻图腾 | tower | 3 | common | tile | 否 | 默认 | `buildTower(frost_totem)` | `cost:2` | 建造霜冻图腾。周期冰冻范围敌人。 |
| 2 | `flame_brazier` | 焰火盆 | tower | 3 | common | tile | 否 | 默认 | `buildTower(flame_brazier)` | `cost:2` | 建造焰火盆。攻击叠加燃烧。 |
| 3 | `cannon_tower` | 炮塔 | tower | 4 | uncommon | tile | 否 | 默认 | `buildTower(cannon_tower)` | `cost:3` | 建造炮塔。缓慢范围物理轰击。 |
| 4 | `tesla_coil` | 雷电塔 | tower | 4 | uncommon | tile | 否 | 默认 | `buildTower(tesla_coil)` | `cost:3` | 建造雷电塔。闪电跳跃并感电。 |
| 5 | `ember_beacon` | 余烬灯标 | tower | 3 | rare | tile | 否 | 默认 | `buildTower(ember_beacon)` | `cost:2` | 建造灯标。周围塔增伤且击杀得物资。 |
| 6 | `fireball` | 火球术 | spell | 2 | common | point | 否 | 默认 | `areaDamage(30,fire,1.2)` | `damage:42, radius:1.5` | 对区域造成30点火焰伤害。 |
| 7 | `frost_nova` | 霜冻新星 | spell | 2 | uncommon | point | 否 | 默认 | `areaDamage(6,frost,2.0,chill(0.5,80))` | `damage:12, chill(0.6,100)` | 区域6点冰伤并强力冰冻。 |
| 8 | `chain_lightning` | 连锁闪电 | spell | 3 | uncommon | point | 否 | 默认 | `chainDamage(38,lightning,5,0.8,1.5,shock(40))` | `damage:50, chains:6` | 38点雷伤，跳跃5敌并感电。 |
| 9 | `gold_rush` | 物资补给 | spell | 1 | common | none | 否 | 默认 | `gainSupplies(18)` | `amount:26` | 获得18点战场物资。 |
| 10 | `quick_draw` | 速抽 | spell | 1 | common | none | 否 | 默认 | `drawCards(2)` | `count:3` | 抽2张牌。 |
| 11 | `overclock` | 超频 | spell | 2 | rare | none | 否 | 默认 | `tempBuff(towerCooldownMul,0.67,120)` | `cost:1, duration:160` | 所有塔攻速+50%，持续6秒。 |
| 12 | `mend_core` | 修补灯芯 | spell | 3 | rare | none | 是 | 默认 | `healCore(5)` | `amount:8` | 恢复5点灯芯生命。消耗。 |
| 13 | `ember_surge` | 余烬涌动 | spell | 0 | uncommon | none | 是 | 默认 | `gainEnergy(2)` | `amount:3` | 获得2点能量。消耗。 |
| 14 | `sharpen` | 磨砺 | boost | 1 | common | tower | 否 | 默认 | `towerDamageMul(1.25)` | `mul:1.4` | 目标塔伤害+25%。 |
| 15 | `extend_lens` | 聚焦透镜 | boost | 1 | common | tower | 否 | 默认 | `towerRangeAdd(0.5)` | `add:0.85` | 目标塔射程+0.5。 |
| 16 | `rapid_gears` | 急速齿轮 | boost | 2 | uncommon | tower | 否 | 默认 | `towerCooldownMul(0.85)` | `cost:1` | 目标塔攻击间隔-15%。 |
| 17 | `thermal_core` | 热能核心 | boost | 2 | rare | tower | 否 | 灯2 | `towerOnHitStatus(burn(1))` | `burn(2)` | 目标塔攻击附加1层燃烧。 |
| 18 | `conductor` | 导电线圈 | boost | 2 | rare | tower | 否 | 灯2 | `towerOnHitStatus(shock(40))` | `cost:1, shock(60)` | 目标塔攻击附加感电。 |
| 19 | `spike_trap` | 尖刺陷阱 | trap | 1 | common | pathTile | 否 | 默认 | `buildStructure(spike_trap)` | `cost:0` | 在路径布设尖刺陷阱(4次)。 |
| 20 | `wood_barricade` | 木栅栏 | barricade | 1 | common | pathTile | 否 | 默认 | `buildStructure(wood_barricade)` | `cost:0` | 在路径建木栅栏阻挡地面敌人。 |
| 21 | `emergency_shield` | 应急护盾 | spell | 1 | common | none | 否 | 灯4 | `shieldCore(5)` | `amount:8` | 获得5点本场灯芯护盾。 |
| 22 | `recycle` | 拆解回收 | spell | 0 | common | none | 否 | 灯4 | `gainSupplies(10)+drawCards(1)` | `gainSupplies(16)+drawCards(1)` | 获得10物资并抽1张牌。 |
| 23 | `tactical_shift` | 战术调遣 | spell | 1 | uncommon | none | 否 | 灯6 | `returnFromDiscard(1)+gainEnergy(1)` | `returnFromDiscard(2)+gainEnergy(1)` | 从弃牌堆随机回手1张并+1能量。 |
| 24 | `split_shot` | 散射组件 | boost | 2 | uncommon | tower | 否 | 灯8 | `towerMultishot(1)` | `cost:1` | 单体塔额外攻击1个目标。 |
| 25 | `last_stand` | 背水一战 | spell | 2 | rare | none | 是 | 灯10 | `tempBuff(towerDamageMul,1.35,wave)+conditional(0.5,[shieldCore(8)])` | `cost:1, value:1.5` | 本波塔伤+35%；血量半下+8护盾。消耗。 |

## §3.2 灯匠专属 `pool: "lamplighter"`（20 张，iconFrame 26–45）

| 帧 | id | 名称 | 类型 | 费 | 稀有 | 目标 | 消 | 解锁 | 效果 | 升级变更 | 描述 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 26 | `field_repair` | 现场检修 | spell | 1 | starter | tower | 否 | 默认 | `upgradeTower()` | `cost:0` | 免费将目标塔升1级。 |
| 27 | `forge_cannon` | 熔炉炮台 | tower | 4 | uncommon | tile | 否 | 默认 | `buildTower(forge_cannon)` | `cost:3` | 建造熔炉炮台。每次击杀永久增伤。 |
| 28 | `blueprints` | 蓝图筹备 | spell | 1 | common | none | 否 | 默认 | `freeUpgrades(1)+drawCards(1)` | `freeUpgrades(2)+drawCards(1)` | 下1次升级免费并抽1张牌。 |
| 29 | `oil_splash` | 灯油泼洒 | spell | 1 | common | point | 否 | 默认 | `areaDamage(12,fire,1.6,burn(2))` | `damage:18, burn(3)` | 区域12火伤并附加2层燃烧。 |
| 30 | `flash_freeze` | 急冻液 | spell | 1 | common | point | 否 | 默认 | `areaStatus(1.8,chill(0.45,80))` | `radius:2.4, chill(0.55,100)` | 区域敌人强力冰冻4秒。 |
| 31 | `discount_order` | 批量采购 | spell | 1 | common | none | 否 | 默认 | `upgradeCostBattleMul(0.85,0.5)+gainSupplies(10)` | `mul:0.8, gainSupplies(15)` | 本场升级费-15%并得10物资。 |
| 32 | `thermal_blast` | 热震爆破 | spell | 2 | common | none | 否 | 默认 | `damageStatused(28,fire,chill)` | `damage:40` | 所有冰冻敌人受28点火焰伤害。 |
| 33 | `beacon_pulse` | 灯标增幅 | spell | 1 | common | none | 否 | 默认 | `tempBuff(auraBonusMul,2.0,120)` | `cost:0, duration:160` | 灯标光环效果翻倍6秒。 |
| 34 | `quick_build` | 速建支架 | spell | 1 | common | none | 否 | 默认 | `nextCardCostReduce(tower,2,1)+drawByType(tower,1)` | `cost:0` | 抽1张塔牌且其费用-2。 |
| 35 | `blaze_oil` | 炽油涂装 | boost | 1 | uncommon | tower | 否 | 默认 | `towerDamageMul(1.2)+towerOnHitStatus(burn(1))` | `mul:1.35, burn(2)` | 目标塔伤+20%且附1层燃烧。 |
| 36 | `frost_lens` | 寒晶镜片 | boost | 1 | uncommon | tower | 否 | 默认 | `towerRangeAdd(0.4)+towerOnHitStatus(chill(0.3,40))` | `add:0.6, chill(0.4,60)` | 目标塔射程+0.4并附冰冻。 |
| 37 | `tower_grid` | 电网互联 | boost | 2 | uncommon | tower | 否 | 默认 | `towerNetwork(0.12,2.0)` | `perTowerBonus:0.18` | 2格内每座其他塔使其伤+12%。 |
| 38 | `stoke_fires` | 鼓风助燃 | spell | 2 | uncommon | none | 否 | 默认 | `applyStatusAll(burn(2))+damageStatused(14,fire,burn)` | `burn(3)+damage:22` | 全场+2燃烧，再对燃烧敌造14火伤。 |
| 39 | `master_upgrade` | 大师锻造 | spell | 3 | rare | tower | 是 | 默认 | `setTowerLevel(3,1.2)` | `cost:2, damageMul:1.35` | 目标塔直达3级且伤+20%。消耗。 |
| 40 | `workshop` | 工坊蓝图 | spell | 2 | rare | none | 是 | 熟2 | `battlePower(workshop)` | `cost:1` | 能力：升级费-15%，建塔+5物资。消耗。 |
| 41 | `blaze_furnace` | 炽热熔炉 | spell | 2 | rare | none | 是 | 熟3 | `battlePower(blaze_furnace)` | `cost:1` | 能力：火伤+25%，燃烧上限+2。消耗。 |
| 42 | `double_frame` | 预制构件 | spell | 2 | uncommon | tile | 否 | 熟4 | `buildTower(arrow_tower,2)` | `cost:1` | 直接建造1座2级箭塔。 |
| 43 | `overdrive_gear` | 极限齿轮 | boost | 2 | uncommon | tower | 否 | 熟5 | `towerCooldownMul(0.75)` | `cost:1` | 目标塔攻击间隔-25%。 |
| 44 | `ember_flare` | 余烬照明 | spell | 1 | uncommon | none | 否 | 熟6 | `damageAll(10,fire,burn(1))+drawCards(1)` | `damage:16, burn(2)` | 全场10火伤+1燃烧并抽1牌。 |
| 45 | `lighthouse_beam` | 巨塔光束 | spell | 3 | rare | point | 否 | 熟7 | `areaDamage(65,fire,1.8,burn(3))` | `damage:85, radius:2.2` | 区域65火伤并附加3层燃烧。 |

## §3.3 风暴术士专属 `pool: "stormcaller"`（20 张，iconFrame 46–65）

| 帧 | id | 名称 | 类型 | 费 | 稀有 | 目标 | 消 | 解锁 | 效果 | 升级变更 | 描述 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 46 | `spark_bolt` | 电弧箭 | spell | 1 | starter | point | 否 | 默认 | `singleTarget(16,lightning,1.5,shock(40))` | `damage:24` | 对最近敌造成16雷伤并感电。 |
| 47 | `charge_cell` | 充能电池 | spell | 0 | starter | none | 否 | 默认 | `gainCharge(2)` | `amount:3` | 获得2点充能。 |
| 48 | `storm_spire` | 风暴尖塔 | tower | 4 | uncommon | tile | 否 | 默认 | `buildTower(storm_spire)` | `cost:3` | 建造风暴尖塔。高频多链闪电。 |
| 49 | `arc_discharge` | 电弧释放 | spell | 2 | common | none | 否 | 默认 | `consumeChargeDamage(14,lightning,4)` | `perCharge:18, chains:5` | 消耗全部充能，每点14雷伤链4敌。 |
| 50 | `static_pulse` | 静电脉冲 | spell | 1 | common | none | 否 | 默认 | `damageAll(8,lightning,shock(40))` | `damage:13` | 全场8雷伤并附加感电。 |
| 51 | `energy_tap` | 导能分流 | spell | 0 | common | none | 否 | 默认 | `convertCharge(2,2)` | `energyGain:3` | 消耗2充能，获得2能量。 |
| 52 | `spell_echo` | 法术回响 | spell | 1 | common | none | 否 | 默认 | `nextSpellRepeat(1)` | `cost:0` | 下一张法术牌额外结算1次。 |
| 53 | `thunder_clap` | 惊雷击 | spell | 2 | common | point | 否 | 默认 | `areaDamage(24,lightning,1.6,root(30))` | `damage:34, root(45)` | 区域24雷伤并定身1.5秒。 |
| 54 | `mana_flow` | 魔力折减 | spell | 1 | common | none | 否 | 默认 | `nextCardCostReduce(spell,1,2)+drawCards(1)` | `count:3, drawCards(1)` | 下2张法术费-1并抽1牌。 |
| 55 | `charge_coil` | 电容增幅 | boost | 1 | uncommon | tower | 否 | 默认 | `towerChargeScaling(1.5)` | `perCharge:2.5` | 目标塔每点充能+1.5基础伤害。 |
| 56 | `storm_call` | 唤雷术 | spell | 2 | uncommon | none | 否 | 默认 | `timedStrike(20,120,18,lightning)` | `damage:25, duration:160` | 6秒内每秒随机雷击造成18雷伤。 |
| 57 | `recall_spell` | 记忆回溯 | spell | 1 | uncommon | none | 否 | 默认 | `returnLastSpell()+gainCharge(1)` | `cost:0` | 将上张打出的法术回手并+1充能。 |
| 58 | `overload_surge` | 过载冲击 | spell | 2 | uncommon | none | 否 | 默认 | `chargeScaledDamageAll(6,lightning)` | `perCharge:9` | 不消耗充能，每点对全场造6雷伤。 |
| 59 | `ball_lightning` | 球状闪电 | spell | 3 | rare | none | 否 | 默认 | `randomHits(8,16,lightning)` | `hits:11, damage:18` | 随机8次雷击，每次16雷伤。 |
| 60 | `storm_conduit` | 风暴导管 | spell | 2 | rare | none | 是 | 熟2 | `battlePower(storm_conduit)` | `cost:1` | 能力：施法额外+1充能，上限+4。消耗。 |
| 61 | `static_field` | 静电场 | spell | 2 | rare | none | 是 | 熟3 | `battlePower(static_field)` | `cost:1` | 能力：每3秒随机2次10点雷击。消耗。 |
| 62 | `forked_bolt` | 分叉雷枪 | spell | 2 | uncommon | point | 否 | 熟4 | `chainDamage(26,lightning,4,0.9,2.0,shock(50))` | `damage:35, chains:5` | 26雷伤跳跃4敌(仅衰减10%)。 |
| 63 | `supercharge` | 极限蓄能 | spell | 1 | uncommon | none | 是 | 熟5 | `gainCharge(5)+drawByType(spell,1)` | `cost:0, gainCharge(6)` | 获得5充能并抽1张法术。消耗。 |
| 64 | `shock_burst` | 感电引爆 | spell | 2 | uncommon | none | 否 | 熟6 | `damageStatused(32,lightning,shock)` | `damage:45` | 所有感电敌人受32雷伤。 |
| 65 | `tempest_fury` | 苍穹雷暴 | spell | 4 | rare | none | 是 | 熟7 | `consumeChargeDamage(22,lightning,8)+applyStatusAll(shock(80))` | `cost:3, perCharge:28` | 消耗全部充能，每点22雷伤链8敌。消耗。 |

## §3.4 雾语者专属 `pool: "mistweaver"`（20 张，iconFrame 66–85）

| 帧 | id | 名称 | 类型 | 费 | 稀有 | 目标 | 消 | 解锁 | 效果 | 升级变更 | 描述 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 66 | `hex_bolt` | 咒印弹 | spell | 1 | starter | point | 否 | 默认 | `singleTarget(10,none,1.5,hex(2))` | `damage:15, hex(3)` | 造成10伤害并附加2层咒印。 |
| 67 | `push_gust` | 雾风退敌 | spell | 1 | starter | point | 否 | 默认 | `pushBack(1.8,1.2,0.4)` | `radius:2.3, distance:1.6` | 将区域敌人推回1.2格。 |
| 68 | `hex_obelisk` | 咒印方尖 | tower | 3 | common | tile | 否 | 默认 | `buildTower(hex_obelisk)` | `cost:2` | 建造方尖塔。范围脉冲叠加咒印。 |
| 69 | `frost_mine` | 寒冰地雷 | trap | 1 | common | pathTile | 否 | 默认 | `buildStructure(frost_mine)` | `cost:0` | 路径布设寒冰地雷(2次冰冻)。 |
| 70 | `hex_snare` | 咒印套索 | trap | 1 | common | pathTile | 否 | 默认 | `buildStructure(hex_snare)` | `cost:0` | 路径布设套索(3次咒印+定身)。 |
| 71 | `spring_pad` | 弹射板 | trap | 2 | common | pathTile | 否 | 默认 | `buildStructure(spring_pad)` | `cost:1` | 路径布设弹射板(3次击退2格)。 |
| 72 | `miasma_pool` | 瘴气池 | trap | 2 | uncommon | pathTile | 否 | 默认 | `buildStructure(miasma_pool)` | `cost:1` | 持续10秒的瘴气，每秒叠咒印。 |
| 73 | `spirit_lantern` | 灵灯 | tower | 3 | uncommon | tile | 否 | 默认 | `buildTower(spirit_lantern)` | `cost:2` | 建造灵灯。对3层以上咒印敌伤×2。 |
| 74 | `hex_spread` | 咒印扩散 | spell | 1 | common | point | 否 | 默认 | `spreadHex(2.5)+areaStatus(2.5,hex(1))` | `cost:0, radius:3.0` | 区域咒印取最高层传播并+1层。 |
| 75 | `hex_detonate` | 咒印引爆 | spell | 2 | uncommon | none | 否 | 默认 | `detonateHex(9)` | `perStack:13` | 清除所有咒印，每层造成9点伤害。 |
| 76 | `trap_reset` | 陷阱重置 | spell | 1 | common | none | 否 | 默认 | `trapRecharge(2)+drawByType(trap,1)` | `amount:3, drawByType(trap,1)` | 所有陷阱次数+2并抽1张陷阱。 |
| 77 | `binding_vines` | 缚足藤蔓 | spell | 2 | common | point | 否 | 默认 | `areaStatus(2.0,root(50))+areaDamage(8,none,2.0)` | `root(70)+damage:14` | 区域敌人定身2.5秒并造8伤。 |
| 78 | `hex_harvest` | 咒印收割 | spell | 1 | uncommon | none | 否 | 默认 | `suppliesFromHex(2)+drawCards(1)` | `perStack:3` | 场上每层咒印得2物资并抽1牌。 |
| 79 | `exploit_weak` | 趁虚而入 | spell | 2 | uncommon | none | 否 | 默认 | `damageStatused(24,none,root)+damageStatused(18,none,chill)` | `34 / 26` | 定身敌受24伤，冰冻敌受18伤。 |
| 80 | `hex_ritual` | 咒印仪式 | spell | 2 | rare | none | 是 | 熟2 | `battlePower(hex_ritual)` | `cost:1` | 能力：每波开局全场+1咒印，陷阱伤+25%。消耗。 |
| 81 | `mist_veil` | 迷雾帷幕 | spell | 2 | rare | none | 是 | 熟3 | `battlePower(mist_veil)` | `cost:1` | 能力：全场常驻15%减速，击杀3层咒印+3物资。消耗。 |
| 82 | `curse_edge` | 诅咒淬刃 | boost | 1 | uncommon | tower | 否 | 熟4 | `towerOnHitStatus(hex(1))` | `hex(2)` | 目标塔攻击附加1层咒印。 |
| 83 | `tide_push` | 潮汐倒卷 | spell | 3 | rare | none | 否 | 熟5 | `pushBack(0,2.0,0.4)+applyStatusAll(chill(0.35,60))` | `cost:2, distance:2.5` | 全场敌人击退2格并冰冻3秒。 |
| 84 | `fog_choke` | 浓雾窒息 | spell | 2 | uncommon | none | 否 | 熟6 | `tempBuff(enemySpeedMul,0.6,120)+applyStatusAll(hex(1))` | `value:0.5, duration:160` | 全场减速40%持续6秒并+1咒印。 |
| 85 | `doom_mark` | 厄运烙印 | spell | 2 | rare | point | 否 | 熟7 | `singleTarget(20,none,2.0,hex(5))` | `cost:1, damage:30, hex(6)` | 单体20伤并直接施加5层咒印。 |

## §3.5 铁卫专属 `pool: "ironwarden"`（20 张，iconFrame 86–105）

| 帧 | id | 名称 | 类型 | 费 | 稀有 | 目标 | 消 | 解锁 | 效果 | 升级变更 | 描述 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 86 | `brace_shield` | 举盾戒备 | spell | 1 | starter | none | 否 | 默认 | `shieldCore(6)` | `amount:9` | 获得6点本场灯芯护盾。 |
| 87 | `ballista_tower` | 重弩塔 | tower | 3 | common | tile | 否 | 默认 | `buildTower(ballista_tower)` | `cost:2` | 建造重弩塔。直线穿透物理攻击。 |
| 88 | `repeater_tower` | 连弩塔 | tower | 3 | common | tile | 否 | 默认 | `buildTower(repeater_tower)` | `cost:2` | 建造连弩塔。极高射速物理塔。 |
| 89 | `thorn_wall` | 荆棘壁垒 | barricade | 2 | common | pathTile | 否 | 默认 | `buildStructure(thorn_wall)` | `cost:1` | 建荆棘壁垒(120血，反伤8)。 |
| 90 | `iron_bastion` | 铁壁堡垒 | barricade | 3 | uncommon | pathTile | 否 | 默认 | `buildStructure(iron_bastion)` | `cost:2` | 建铁壁堡垒(220血，反伤4)。 |
| 91 | `ember_wall` | 余烬火墙 | barricade | 2 | uncommon | pathTile | 否 | 默认 | `buildStructure(ember_wall)` | `cost:1` | 建余烬火墙(140血，灼烧受阻敌)。 |
| 92 | `wall_repair` | 紧急修筑 | spell | 1 | common | none | 否 | 默认 | `barricadeHeal(60)+shieldCore(3)` | `barricadeHeal(95)+shieldCore(5)` | 所有路障回60血并得3护盾。 |
| 93 | `shield_bash` | 盾击猛撞 | spell | 2 | common | point | 否 | 默认 | `shieldBash(4,1.8)` | `mul:6, radius:2.2` | 区域造成护盾×4的物理伤害。 |
| 94 | `bounty_mark` | 悬赏令 | boost | 1 | common | tower | 否 | 默认 | `towerKillSupplies(3)` | `amount:5` | 目标塔每次击杀额外+3物资。 |
| 95 | `fortify_post` | 工事加固 | boost | 1 | common | tower | 否 | 默认 | `towerFortify(1.25)` | `damageMul:1.4` | 目标塔免疫禁用且伤+25%。 |
| 96 | `iron_aegis` | 铁壁无敌 | spell | 2 | uncommon | none | 否 | 默认 | `barricadeInvuln(100)+shieldCore(4)` | `cost:1, duration:140` | 所有路障5秒无敌并+4护盾。 |
| 97 | `compound_fund` | 复利清算 | spell | 1 | uncommon | none | 否 | 默认 | `gainSuppliesPct(0.4,50)` | `pct:0.6, max:80` | 获得当前物资40%(上限50)。 |
| 98 | `pay_to_win` | 重金火力 | spell | 1+20 | uncommon | point | 否 | 默认 | `areaDamage(55,physical,2.0)` | `damage:75, radius:2.4` | 耗1能20物资，区域55物理伤害。 |
| 99 | `tax_wave` | 战时征税 | spell | 1 | common | none | 否 | 默认 | `tempBuff(killSupplies,2,wave)` | `value:3` | 本波每次击杀额外+2物资。 |
| 100 | `war_chest` | 军资库 | spell | 2 | rare | none | 是 | 熟2 | `battlePower(war_chest)` | `cost:1` | 能力：击杀+2物资，清波+3护盾。消耗。 |
| 101 | `bastion_oath` | 堡垒誓言 | spell | 2 | rare | none | 是 | 熟3 | `battlePower(bastion_oath)` | `cost:1` | 能力：路障血+30%，每4秒回15血。消耗。 |
| 102 | `rally_guard` | 集结防线 | spell | 1 | uncommon | none | 否 | 熟4 | `drawByType(barricade,1)+shieldCore(5)` | `cost:0, shieldCore(7)` | 抽1张路障并获得5护盾。 |
| 103 | `siege_volley` | 齐射指令 | spell | 2 | uncommon | none | 否 | 熟5 | `tempBuff(towerDamageMul,1.3,120,physical)+tempBuff(towerCooldownMul,0.8,120)` | `cost:1` | 6秒内物理塔伤+30%且攻速+25%。 |
| 104 | `golden_wall` | 黄金堡垒 | spell | 2+30 | rare | none | 是 | 熟6 | `shieldCore(18)+barricadeHeal(150)` | `shieldCore(25)+barricadeHeal(220)` | 耗2能30物资，得18护盾并大修路障。消耗。 |
| 105 | `desperate_vow` | 绝境反攻 | spell | 2 | rare | none | 否 | 熟7 | `shieldCore(10)+conditional(0.5,[gainEnergy(2),drawCards(2)])` | `cost:1, shieldCore(14)` | 得10护盾；半血下+2能并抽2牌。 |

## §3.6 诅咒池 `pool: "curse"`（4 张，iconFrame 106–109，`unplayable: true`，`cost: 0`，`target: "none"`）

| 帧 | id | 名称 | curseEffect | 描述 |
|---|---|---|---|---|
| 106 | `curse_fog_rot` | 雾蚀 | `loseEnergyOnDraw` | 不可打出。抽到时-1能量(不低于0)。 |
| 107 | `curse_rust` | 锈蚀 | `towerDamagePenaltyInHand` | 不可打出。在手牌时所有塔伤-10%。 |
| 108 | `curse_greed` | 贪婪 | `loseEmbersAtBattleEnd` | 不可打出。战后在牌组中则-10余烬。 |
| 109 | `curse_dread` | 恐惧 | `none` | 不可打出。占据手牌空间。 |

*(注：诅咒牌 `upgraded` 填 `{ description: 原描述 }`；不会出现在锻造/升级候选列表。)*

---

# §4 防御塔、结构物与战斗能力

## §4.1 防御塔 `towers.json`（12 座核心塔 + 1 座光照折射塔 · CR-01/CR-07）

| id | 名称 | 元素 | 攻击 | 伤 | 射程 | 冷却t | 光照半径 | 目标 | 对空 | 特殊 | 暴击 | 升级费 | 占位(base/top/glyph) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `arrow_tower` | 箭塔 | physical | single | 6 | 3.0 | 12 | 1.2 | first | 是 | — | 0.1/2 | [25,50] | slate/yellow/A |
| `cannon_tower` | 炮塔 | physical | splash | 14 | 2.5 | 30 | 0 | first | 否 | splashRadius 1.0 | 0.05/2 | [40,80] | slate/charcoal/C |
| `frost_totem` | 霜冻图腾 | frost | pulse | 2 | 2.0 | 20 | 1.5 | none | 是 | chill(0.35,40)；每级减速+0.05 | 0/1 | [30,60] | navy/cyan/F |
| `flame_brazier` | 焰火盆 | fire | single | 3 | 2.0 | 16 | **2.8** | first | 是 | burn(1)；中心 1.5 格明亮 | 0.05/2 | [30,60] | charcoal/orange/B |
| `tesla_coil` | 雷电塔 | lightning | chain | 8 | 2.5 | 24 | 1.5 | first | 是 | chain 3 / 0.7 / r1.5，shock(40)；雷击落点瞬时照明 1.2 格 | 0.05/2 | [40,80] | navy/sky/T |
| `ember_beacon` | 余烬灯标 | none | aura | 0 | 0 | 0 | **3.5** | none | 否 | aura r1.5，bonus[0.2,0.3,0.4]，goldPerKill 1；中心 2.0 格明亮 | 0/1 | [35,70] | purple/yellow/L |
| `forge_cannon` | 熔炉炮台 | fire | splash | 10 | 2.4 | 26 | 2.2 | first | 否 | splashRadius 0.9，killGrowth +0.5/杀(上限25) | 0.05/2 | [40,80] | red/orange/G |
| `storm_spire` | 风暴尖塔 | lightning | chain | 7 | 2.8 | 18 | 1.8 | first | 是 | chain 4 / 0.75 / r1.8，shock(40)；雷击落点瞬时照明 1.5 格 | 0.1/2 | [45,90] | blue/cyan/S |
| `hex_obelisk` | 咒印方尖 | none | pulse | 2 | 2.2 | 26 | 0 | none | 是 | hex(1)；咒印使暗格敌人显形 | 0/1 | [30,60] | purple/silver/H |
| `spirit_lantern` | 灵灯 | none | single | 8 | 3.0 | 18 | 2.0 | strongest | 是 | hexBonus: minStacks 3, damageMul 2.0 | 0.1/2 | [35,70] | teal/lime/P |
| `ballista_tower` | 重弩塔 | physical | pierce | 12 | 3.5 | 26 | 0 | first | 是 | 射线穿透 | 0.15/2 | [35,70] | orange/yellow/X |
| `repeater_tower` | 连弩塔 | physical | single | 4 | 2.6 | 7 | 0 | first | 是 | 高射速吃平伤加成 | 0.05/2 | [30,60] | silver/orange/R |
| `prism_relay` | 聚光折射塔 | fire | aura/beam | 0 | 3.0 | 0 | **3.0** | none | 是 | **CR-01 新增**：当处于主光束内时，向最近敌人/次光源折射一道次级明亮光束（+25% 塔伤并持续灼烧） | 0/1 | [35,70] | yellow/cyan/M |

### §4.1.1 Lv3 觉醒分支表（CR-07 · 12 核心塔 × A/B 共 24 种改规则形态 + `prism_relay`）

| 塔 ID | 分支 A（规则质变） | 分支 B（规则质变） |
|---|---|---|
| `arrow_tower` | **追光狙击**：改为超长距直线穿透，且对明亮格内敌人必暴击 | **乱箭连发**：改为 3 目标散射，每次命中返还 1 点物资（每波上限 15） |
| `cannon_tower` | **震荡迫击炮**：炮弹落点留下 4 秒燃烧熔岩区并瞬间照明 2 格 | **破城重炮**：攻击变为单点破甲斩杀，无视护甲且对 Boss/精英伤 ×1.8 |
| `frost_totem` | **绝对零度**：每第 3 次脉冲冻结射程内全部敌人（定身 1.5s） | **冰镜折射**：射程内所有冰冻敌人死亡时向周围 2 格溅射 25% 最大生命冰爆 |
| `flame_brazier` | **太阳炉**：光照半径增至 4.5 格且中心 3 格常驻明亮，光内敌人每秒自动 +1 燃烧 | **爆燃喷口**：改为范围扇形喷火，立即引爆目标身上燃烧造成双倍剩余伤害 |
| `tesla_coil` | **高压电弧**：改为直线穿透雷枪，击穿所有感电敌人且每穿 1 敌伤害 +20% | **雷云矩阵**：每次攻击消耗 1 充能时链跳数翻倍（6 跳）并全额照亮落点 |
| `ember_beacon` | **聚能光柱**：由纯光环转为发射持续灼烧激光，每秒对最近敌造成周围塔总伤 20% 的火焰伤 | **圣火网络**：光环范围增至 3.0 格，所有受光环塔均免疫熄光与禁用 |
| `forge_cannon` | **无尽熔核**：移除 `killGrowth` 25 层上限，每次击杀额外回复 1 点灯芯护盾 | **余烬弹幕**：改为同时轰击 3 个随机可见目标并各附加 2 层燃烧 |
| `storm_spire` | **雷暴君主**：超载状态（充能 ≥10）下无视距离全图链跳 8 敌，必暴击 | **静电立场**：改为脉冲攻击，每 18t 使 3.5 格内全敌感电并每秒触发 1 次落雷 |
| `hex_obelisk` | **暗夜圣碑**：暗格中脉冲伤害 ×3 且令 4 格内全部暗雾敌人显形 | **连锁诅咒**：目标咒印达到 8 层时自动引爆 50% 层数并将剩余层数扩散至周围 |
| `spirit_lantern` | **幽魂收割**：改为穿透光束，击杀 ≥3 层咒印敌人时立即抽 1 张牌（每波限 3 次） | **魂火双生**：攻击同时对血量最高与进度最前的 2 名敌人双发，各自判定咒印翻倍 |
| `ballista_tower` | **穿云弩炮**：射线穿透全图路径，每穿透 1 名敌人伤害递增 +15% | **钉桩重弩**：命中同时击退 1.2 格并对被路障阻挡的目标造成双倍伤害 |
| `repeater_tower` | **加特林过载**：连续命中同一目标时攻速逐次提升至 4t 下限，每 10 箭触发 1 次范围火爆 | **流光弹雨**：处于明亮光束内时改为双目标散射且每箭附加 1 层咒印或燃烧 |
| `prism_relay` | **全向棱镜**：在主光束内时向四周散射 360° 半径 4 格明亮光域 | **灼光聚束**：折射光束宽度收窄为灼热射线，对光束内敌人每秒造成 40 点无视护甲火伤 |

公共 `perLevel: { damageMul: 0.4, rangeAdd: 0.25, slowPctAdd: 0 }`（仅 `frost_totem` `slowPctAdd: 0.05`）；`spriteKey = "tower_" + id`。

## §4.2 结构物 `structures.json`（9 种 + 1 种光照结构物）

| id | 名称 | kind | 参数 | 占位色/glyph |
|---|---|---|---|---|
| `spike_trap` | 尖刺陷阱 | trap | charges 4；trigger: dmg 18 physical；暗格伤 ×1.35 | silver / V |
| `frost_mine` | 寒冰地雷 | trap | charges 2；trigger: dmg 10 frost + chill(0.45,80)；暗格伤 ×1.35 | cyan / I |
| `hex_snare` | 咒印套索 | trap | charges 3；trigger: dmg 6 none + hex(2) + root(30) | purple / N |
| `miasma_pool` | 瘴气池 | trap | persistent: interval 20t, dur 200t；trigger: dmg 5 none + hex(1) | green / M |
| `spring_pad` | 弹射板 | trap | charges 3；trigger: dmg 5 physical + pushBack(2.0, 0.5) | yellow / J |
| `wood_barricade` | 木栅栏 | barricade | hp 80, thorns 0；光束内受击减伤 25% | orange / W |
| `thorn_wall` | 荆棘壁垒 | barricade | hp 120, thorns 8；光束内反伤翻倍 | green / K |
| `iron_bastion` | 铁壁堡垒 | barricade | hp 220, thorns 4；光束内每秒自回 10 HP | slate / D |
| `ember_wall` | 余烬火墙 | barricade | hp 140, thorns 4, blockedDamage: 6 fire / 20t；自带半径 2.0 格微光 | red / E |
| `flare_pylon` | **照明桩(CR-01)** | lantern | 可建于路径或空地；半径 3.0 格微光（中心 1.5 明亮），持续 2 波，可被噬光蛾熄灭 | yellow / O |

`spriteKey = "structure_" + id`。

## §4.3 战斗能力 `powers.json`（8 种）

| id | 名称 | 效果（HookEffect[]） | 描述 |
|---|---|---|---|
| `workshop` | 工坊蓝图 | `upgradeCostMul(0.85)` + `trigger(towerBuilt, [gainSupplies(5)])` | 升级费-15%；建塔+5物资。 |
| `blaze_furnace` | 炽热熔炉 | `elementDamageMul(fire,1.25)` + `burnMaxStacks(2)` | 火焰伤害+25%；燃烧上限+2。 |
| `storm_conduit` | 风暴导管 | `trigger(spellPlayed, [gainCharge(1)])` + `maxCharge(4)` | 打出法术额外+1充能；充能上限+4。 |
| `static_field` | 静电场 | `trigger(interval everyTicks:60, [randomHits(2,10,lightning)])` | 每3秒随机2次10点雷击。 |
| `hex_ritual` | 咒印仪式 | `trigger(waveStart, [applyStatusAll(hex(1))])` + `trapDamageMul(1.25)` | 每波开局全场+1咒印；陷阱伤+25%。 |
| `mist_veil` | 迷雾帷幕 | `permanentChill(0.15)` + `trigger(enemyKilled filter:{minHex:3}, [gainSupplies(3)])` | 敌人常驻15%减速；击杀3层咒印敌+3物资。 |
| `war_chest` | 军资库 | `killSupplies(2)` + `trigger(waveClear, [shieldCore(3)])` | 击杀额外+2物资；清波+3护盾。 |
| `bastion_oath` | 堡垒誓言 | `barricadeHpMul(1.3)` + `trigger(interval everyTicks:80, [barricadeHeal(15)])` | 路障血+30%；每4秒路障回15血。 |

---

# §5 遗物 `relics.json`（48 件）与秘药 `consumables.json`（12 种）

## §5.1 遗物（iconFrame 0–47）

| 帧 | id | 名称 | 稀有 | 池 | 解锁 | 效果（HookEffect[]） | 描述 |
|---|---|---|---|---|---|---|---|
| 0 | `oil_flask` | 灯油瓶 | starter | lamplighter | 默认 | `upgradeCostMul(0.85)` + `startSupplies(10)` | 升级费-15%，战斗开局+10物资。 |
| 1 | `master_wrench` | 匠师扳手 | starter | lamplighter | 熟8 | `firstTowerBoost(towerDamageMul(1.3))` + `trigger(battleStart,[freeUpgrades(1)])` | 首座塔伤+30%，每场1次免费升级。 |
| 2 | `copper_rod` | 避雷铜杆 | starter | stormcaller | 默认 | `startCharge(2)` + `elementDamageMul(lightning,1.15)` | 开局+2充能，雷伤+15%。 |
| 3 | `arc_capacitor` | 电弧电容 | starter | stormcaller | 熟8 | `maxCharge(5)` + `trigger(waveStart,[gainCharge(2)])` | 充能上限+5，每波开始+2充能。 |
| 4 | `fog_bell` | 雾铃 | starter | mistweaver | 默认 | `enemySpawnStatus(hex(1))` + `trapDamageMul(1.2)` | 敌人出生带1层咒印，陷阱伤+20%。 |
| 5 | `curse_idol` | 咒偶 | starter | mistweaver | 熟8 | `trigger(waveStart,[applyStatusAll(hex(2))])` + `trapChargesAdd(1)` | 每波全场+2咒印，陷阱次数+1。 |
| 6 | `iron_buckler` | 铁盾徽 | starter | ironwarden | 默认 | `startShield(5)` + `barricadeHpMul(1.25)` | 每场开局+5护盾，路障血+25%。 |
| 7 | `guild_ledger` | 商会账本 | starter | ironwarden | 熟8 | `killSupplies(1)` + `battleEndEmbers(12)` | 击杀+1物资，战后额外+12余烬。 |
| 8 | `flint_stone` | 燧石 | common | neutral | 默认 | `elementDamageMul(fire,1.2)` | 火焰伤害+20%。 |
| 9 | `frost_shard` | 冰晶碎片 | common | neutral | 默认 | `chillDurationMul(1.35)` | 冰冻持续时间+35%。 |
| 10 | `amber_battery` | 琥珀电池 | common | neutral | 默认 | `startEnergy(1)` | 战斗开局+1能量。 |
| 11 | `salvage_hook` | 打捞钩 | common | neutral | 默认 | `sellRefundRate(0.8)` | 出售塔返还80%物资。 |
| 12 | `whetstone` | 磨刀石 | common | neutral | 默认 | `physicalFlat(2)` | 物理伤害+2(护甲前)。 |
| 13 | `coin_pouch` | 余烬袋 | common | neutral | 默认 | `emberGainMul(1.2)` | 获得余烬+20%。 |
| 14 | `spyglass` | 望远镜 | common | neutral | 默认 | `towerRangeAdd(0.3)` | 所有塔射程+0.3。 |
| 15 | `herbal_tea` | 草药茶 | common | neutral | 默认 | `restHealAdd(0.15)` | 篝火休息额外回15%血。 |
| 16 | `supply_crate` | 补给箱 | common | neutral | 默认 | `startSupplies(20)` | 战斗开局+20物资。 |
| 17 | `lantern_oil` | 亮灯油 | common | neutral | 默认 | `maxCoreHp(8)` + `onPickup(heal:8)` | 灯芯上限+8并回8血。 |
| 18 | `quick_satchel` | 速抽囊 | common | neutral | 灯4 | `startDraw(2)` | 每场开局多抽2张牌。 |
| 19 | `lucky_dice` | 幸运骰 | common | neutral | 灯6 | `consumableDropMul(1.5)` | 秘药掉落率×1.5。 |
| 20 | `prism_lens` | 棱镜 | uncommon | neutral | 默认 | `auraRadiusAdd(0.5)` | 光环范围+0.5。 |
| 21 | `everburning_coal` | 不熄炭 | uncommon | neutral | 默认 | `burnNoExpire()` | 燃烧状态永不过期。 |
| 22 | `war_drum` | 战鼓 | uncommon | neutral | 默认 | `trigger(waveStart,[tempBuff(towerCooldownMul,0.8,80)])` | 每波前4秒全塔攻速+25%。 |
| 23 | `anvil_charm` | 铁砧护符 | uncommon | neutral | 默认 | `forgeCount(2)` | 篝火锻造可升级2张卡。 |
| 24 | `merchant_badge` | 商队徽章 | uncommon | neutral | 默认 | `shopPriceMul(0.8)` | 商店全场8折。 |
| 25 | `trophy_horn` | 猎手号角 | uncommon | neutral | 灯8 | `globalDamageMul(1.2,eliteOrBoss)` + `eliteEmberMul(1.3)` | 精英与Boss战伤+20%、余烬+30%。 |
| 26 | `blood_lantern` | 血色灯笼 | uncommon | neutral | 灯10 | `globalDamageMul(1.3,coreBelowHalf)` | 灯芯半血以下全伤害+30%。 |
| 27 | `silver_gear` | 秘银齿轮 | uncommon | neutral | 灯11 | `firstTowerCardDiscountPerWave(1)` | 每波首张塔牌费-1。 |
| 28 | `alchemist_belt` | 炼金腰带 | uncommon | neutral | 灯13 | `trigger(battleStart,[gainSupplies(12),shieldCore(3)])` | 开局+12物资、+3护盾。 |
| 29 | `trap_kit` | 机关盒 | uncommon | neutral | 灯14 | `startRandomTraps(2)` + `trapChargesAdd(1)` | 战初随机放2尖刺陷阱，陷阱+1次。 |
| 30 | `phoenix_feather` | 不死鸟之羽 | rare | neutral | 默认 | `phoenix()` | 灯芯归零时恢复至50%血(限1次)。 |
| 31 | `void_compass` | 虚空罗盘 | rare | neutral | 默认 | `freeMapMove()` | 地图可前往下一层任意节点。 |
| 32 | `twin_barrel` | 双管枪管 | rare | neutral | 默认 | `multishot(1)` | 所有单体塔额外攻击1目标。 |
| 33 | `crown_of_mastery` | 宗师冠冕 | rare | neutral | 灯16 | `level3DamageMul(1.35)` | 3级塔伤害+35%。 |
| 34 | `frost_heart` | 永冬之心 | rare | neutral | 灯18 | `permanentChill(0.2)` | 所有敌人常驻20%减速。 |
| 35 | `storm_crown` | 风暴之冠 | rare | stormcaller | 灯19 | `trigger(spellPlayed everyN:3,[gainEnergy(1),drawCards(1)])` | 每打出3张法术+1能量并抽1牌。 |
| 36 | `mirror_shard` | 魔镜碎片 | rare | neutral | 灯20 | `cardRewardChoices(1)` + `upgradedRewardChance(0.25)` | 奖励多1选项，25%为升级卡。 |
| 37 | `chrono_sand` | 时之沙 | rare | neutral | 灯22 | `firstWaveEnemySpeedMul(0.7)` + `energyRegenTicks(50)` | 首波敌速-30%，能量回复加快至2.5秒。 |
| 38 | `golden_compass` | 黄金罗盘 | shop | neutral | 默认 | `battleEndEmbers(15)` | 每场战后额外+15余烬。 |
| 39 | `velvet_pouch` | 丝绒袋 | shop | neutral | 默认 | `maxHand(2)` + `handSize(1)` | 手牌上限+2，每波补抽+1。 |
| 40 | `upgrade_coupon` | 锻造券 | shop | neutral | 灯9 | `upgradedRewardChance(0.5)` | 奖励卡牌50%为升级版。 |
| 41 | `pocket_furnace` | 袖珍熔炉 | shop | neutral | 灯17 | `trigger(waveClear,[gainSupplies(12),healCore(1)])` | 每清1波+12物资并回1灯芯血。 |
| 42 | `cursed_engine` | 诅咒引擎 | boss | neutral | 默认 | `startEnergy(2)` + `energyCap(2)` + `onPickup(addCurse:curse_fog_rot)` | 开局/上限+2能；拾取加1张雾蚀。 |
| 43 | `abyssal_lens` | 深渊透镜 | boss | neutral | 默认 | `globalDamageMul(1.3,always)` + `restHealDisabled()` | 全伤害+30%；篝火不可休息。 |
| 44 | `ember_core` | 余烬核心 | boss | neutral | 默认 | `energyRegenTicks(40)` + `enemySpeedMul(1.15)` | 能量2秒回1；敌人移速+15%。 |
| 45 | `merchants_crown` | 暴君商冠 | boss | neutral | 默认 | `emberGainMul(1.6)` + `onPickup(embers:150)` + `shopPriceMul(1.25)` | 余烬+60%并立得150；商店贵25%。 |
| 46 | `overclock_heart` | 超频心脏 | boss | neutral | 灯21 | `spellCostDelta(-1)` + `towerCostDelta(1)` | 法术费-1(最低0)，塔牌费+1。 |
| 47 | `architect_seal` | 匠神印玺 | boss | neutral | 灯24 | `towerCostDelta(-1)` + `upgradeCostMul(0.75)` + `onPickup(addCurse:curse_rust)` | 塔费-1、升级-25%；加1张锈蚀。 |

## §5.2 秘药 `consumables.json`（12 种，iconFrame 0–11）

| 帧 | id | 名称 | 目标 | 颜色 | 解锁 | 效果 | 描述 |
|---|---|---|---|---|---|---|---|
| 0 | `pot_energy` | 能量合剂 | none | yellow | 默认 | `gainEnergy(4)` | 获得4点能量。 |
| 1 | `pot_fire` | 烈焰瓶 | point | orange | 默认 | `areaDamage(45,fire,1.8,burn(2))` | 区域45火伤+2层燃烧。 |
| 2 | `pot_frost` | 寒冰瓶 | none | cyan | 默认 | `applyStatusAll(chill(0.5,100))` | 全场强力冰冻5秒。 |
| 3 | `pot_shield` | 铁壁药水 | none | silver | 默认 | `shieldCore(10)` | 获得10点本场护盾。 |
| 4 | `pot_supplies` | 物资包 | none | lime | 默认 | `gainSupplies(45)` | 获得45点战场物资。 |
| 5 | `pot_heal` | 灯油药膏 | none | red | 默认 | `healCore(8)` | 恢复8点灯芯生命。 |
| 6 | `pot_upgrade` | 锻造锤 | tower | orange | 默认 | `upgradeTower()` | 免费将目标塔升1级。 |
| 7 | `pot_charge` | 雷电瓶 | none | sky | 默认 | `gainCharge(5)` | 获得5点充能。 |
| 8 | `pot_draw` | 灵感药水 | none | blue | 灯6 | `drawCards(3)` | 抽3张牌。 |
| 9 | `pot_haste` | 急速合剂 | none | yellow | 灯10 | `tempBuff(towerCooldownMul,0.6,160)` | 全塔攻速+67%持续8秒。 |
| 10 | `pot_hex` | 咒毒瓶 | point | purple | 灯14 | `areaStatus(2.2,hex(4))` | 区域施加4层咒印。 |
| 11 | `pot_rewind` | 退潮瓶 | none | teal | 灯18 | `pushBack(0,2.5,0.5)` | 全场敌人击退2.5格。 |

---

# §6 敌人 `enemies.json`（31 种）与词缀 `affixes.json`（8 种）

## §6.1 敌人表

> 字段：`id | 名称 | 章 | 角色 | HP | 速 | 甲 | 物资 | 漏伤 | 拆障 | 预算cost | 间隔t | 抗减 | 法抗 | 免疫 | 能力 | 尺/色/形`

| id | 名称 | 章 | 角色 | HP | 速 | 甲 | 物 | 漏 | 拆 | cost | 间隔t | 抗减 | 法抗 | 免疫 | 能力 | 尺/色/形 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `wisp` | 雾灵 | 1 | normal | 20 | 1.2 | 0 | 2 | 1 | 6 | 1 | 20 | 0 | 1 | — | — | 16/silver/blob |
| `crawler` | 爬行者 | 1 | normal | 48 | 0.8 | 2 | 3 | 1 | 10 | 2 | 28 | 0 | 1 | — | — | 16/slate/quad |
| `runner` | 疾行狼 | 1 | normal | 30 | 2.0 | 0 | 3 | 1 | 8 | 2 | 18 | 0 | 1 | — | — | 16/orange/wolf |
| `fog_bat` | 雾蝠 | 1 | normal | 24 | 1.6 | 0 | 3 | 1 | 0 | 2 | 20 | 0 | 1 | — | `flying` | 16/purple/wing |
| `mire_slime` | 泥沼怪 | 1 | normal | 65 | 0.7 | 0 | 4 | 1 | 10 | 3 | 34 | 0 | 1 | — | `onDeathSpawn(wisp,2)` | 16/green/blob |
| `barnacle_hulk` | 藤壶巨怪 | 1 | elite | 220 | 0.5 | 6 | 14 | 3 | 25 | 10 | 40 | 0.3 | 1 | — | `shieldAura(25,2.0,120,true)` | 16/teal/shell |
| `tide_weaver` | 潮汐织者 | 1 | elite | 170 | 0.7 | 1 | 14 | 3 | 15 | 10 | 40 | 0 | 0.8 | — | `healAura(0.08,2.2,100)` + `summon(wisp,2,140)` | 16/blue/tall |
| `fog_leviathan` | 雾鲸 | 1 | boss | 950 | 0.35 | 4 | 50 | 10 | 50 | 30 | 0 | 0.5 | 1 | — | `summon(wisp,2,160)` + `bossPhases([0.5, speedMul 1.25, summonNow(fog_bat,4), add:[shieldAura(40,2.5,160,true)]])` | 32/navy/boss |
| `drowned_captain` | 溺亡船长 | 1 | boss | 850 | 0.45 | 3 | 50 | 10 | 45 | 30 | 0 | 0.5 | 0.9 | — | `disableTowers(160,1,60,nearest)` + `bossPhases([0.5, speedMul 1.2, summonNow(crawler,4), add:[disableTowers(140,2,60,random)]])` | 32/teal/boss |
| `frostborn` | 寒霜卫 | 2 | normal | 85 | 0.95 | 2 | 4 | 1 | 12 | 3 | 26 | 1 | 1 | chill | — | 16/cyan/quad |
| `shellback` | 甲壳兽 | 2 | normal | 140 | 0.55 | 6 | 6 | 2 | 18 | 4 | 42 | 0 | 1 | — | — | 16/teal/shell |
| `ice_hare` | 冰原兔 | 2 | normal | 42 | 2.3 | 0 | 4 | 1 | 8 | 3 | 16 | 0.5 | 1 | — | — | 16/white/wolf |
| `glacier_gull` | 冰鸥 | 2 | normal | 52 | 1.7 | 1 | 4 | 1 | 0 | 3 | 22 | 1 | 1 | chill | `flying` | 16/sky/wing |
| `hoarfrost_mage` | 霜冻法师 | 2 | normal | 75 | 0.85 | 0 | 5 | 1 | 10 | 4 | 38 | 0.5 | 0.8 | — | `disableTowers(180,1,50,nearest)` | 16/blue/tall |
| `frost_colossus` | 寒冰巨像 | 2 | elite | 340 | 0.45 | 7 | 18 | 3 | 35 | 12 | 40 | 1 | 1 | chill | `phaseImmune(fire,200,80)` | 16/cyan/shell |
| `blizzard_wraith` | 暴雪幽灵 | 2 | elite | 240 | 1.1 | 0 | 18 | 3 | 0 | 12 | 40 | 1 | 0.7 | chill | `flying` + `blink(140,1.6)` + `shieldAura(30,2.0,120,true)` | 16/white/wing |
| `glacier_wyrm` | 冰川巨龙 | 2 | boss | 1850 | 0.4 | 5 | 70 | 12 | 65 | 40 | 0 | 0.7 | 1 | — | `burrow(200,60)` + `phaseImmune(frost,180,60)` + `bossPhases([0.5, speedMul 1.3, summonNow(glacier_gull,4), add:[summon(ice_hare,3,160)]])` | 32/sky/boss |
| `winter_sovereign` | 凛冬君主 | 2 | boss | 1650 | 0.42 | 4 | 70 | 12 | 55 | 40 | 0 | 1 | 0.8 | chill | `disableTowers(150,2,60,nearest)` + `shieldAura(50,3.0,140,true)` + `bossPhases([0.5, speedMul 1.2, spellResistMul 0.7, summonNow(frostborn,4), add:[summon(hoarfrost_mage,2,200)]])` | 32/cyan/boss |
| `splitter` | 裂生者 | 3 | normal | 95 | 0.9 | 0 | 5 | 1 | 14 | 4 | 30 | 0 | 1 | — | `onDeathSpawn(wisp,2)` | 16/purple/blob |
| `spore_walker` | 孢子行者 | 3 | normal | 110 | 0.85 | 1 | 5 | 1 | 14 | 4 | 30 | 0 | 1 | — | `sporeCloud(1.8,1.35,80)` | 16/lime/tall |
| `burrow_worm` | 钻地虫 | 3 | normal | 90 | 1.1 | 2 | 5 | 1 | 16 | 4 | 28 | 0 | 1 | — | `burrow(140,50)` | 16/orange/quad |
| `thorn_stalker` | 荆棘潜行 | 3 | normal | 120 | 1.2 | 2 | 6 | 2 | 18 | 5 | 32 | 0 | 1 | — | `blink(160,1.5)` + `regen(0.03,40)` | 16/green/wolf |
| `rot_moth` | 腐翼蛾 | 3 | normal | 80 | 1.5 | 1 | 5 | 1 | 0 | 4 | 24 | 0 | 0.6 | — | `flying` | 16/purple/wing |
| `elder_treant` | 古树守卫 | 3 | elite | 480 | 0.45 | 6 | 22 | 4 | 40 | 14 | 40 | 0.4 | 1 | root | `regen(0.04,40)` + `healAura(0.08,2.5,120)` + `enrage(0.4,1.5)` | 16/green/tall |
| `blight_hydra` | 疫病九头 | 3 | elite | 420 | 0.65 | 3 | 22 | 4 | 30 | 14 | 40 | 0.2 | 0.85 | — | `splitAtHp(0.5,splitter,2)` + `sporeCloud(2.0,1.4,100)` | 16/purple/boss |
| `rot_monarch` | 腐殖之王 | 3 | boss | 3000 | 0.38 | 5 | 90 | 15 | 75 | 50 | 0 | 0.5 | 0.9 | — | `sporeCloud(2.5,1.4,100)` + `summon(spore_walker,2,160)` + `bossPhases([0.6, speedMul 1.2, summonNow(rot_moth,4), add:[regen(0.02,40)]],[0.3, speedMul 1.4, summonNow(splitter,4), add:[disableTowers(160,2,60,random)]])` | 32/green/boss |
| `mycelium_heart` | 菌丝母体 | 3 | boss | 2700 | 0.35 | 4 | 90 | 15 | 65 | 50 | 0 | 0.5 | 0.85 | root | `regen(0.025,40)` + `disableTowers(160,1,60,random)` + `bossPhases([0.5, speedMul 1.25, summonNow(burrow_worm,4), add:[splitAtHp(0.25,splitter,3),healAura(0.06,3.0,120)]])` | 32/purple/boss |
| `ember_spark` | 烬火小鬼 | 4 | minion | 55 | 1.9 | 0 | 3 | 1 | 10 | 2 | 16 | 0 | 1 | burn | — | 16/orange/blob |
| `ash_hound` | 灰烬猎犬 | 4 | minion | 110 | 1.4 | 4 | 4 | 1 | 18 | 4 | 22 | 0.3 | 1 | — | — | 16/red/wolf |
| `ember_guardian` | 余烬守卫 | 4 | elite | 780 | 0.5 | 8 | 30 | 5 | 55 | 20 | 40 | 0.5 | 0.8 | — | `shieldAura(60,2.5,120,true)` + `phaseImmune(physical,180,60)` + `enrage(0.35,1.5)` | 32/orange/boss |
| `extinguisher` | 熄灯者 | 4 | boss | 4600 | 0.34 | 6 | 120 | 20 | 95 | 60 | 0 | 0.6 | 0.85 | — | `shieldAura(80,3.0,160,true)` + `summon(ember_spark,3,150)` + `bossPhases([0.7, extinguishAllTicks:100, speedMul 1.15, summonNow(ash_hound,4), add:[disableTowers(150,2,60,nearest)]],[0.35, extinguishAllTicks:140, speedMul 1.35, spellResistMul 0.7, summonNow(ember_spark,6), add:[phaseImmune(fire,180,60),summon(ash_hound,2,180)]])` | 40/red/boss |
| `fog_stalker` | **雾行者(CR-01)** | 1 | normal | 52 | 1.3 | 1 | 4 | 1 | 10 | 3 | 28 | 0 | 1 | — | `fogStalker(1.35, 0.03)`（暗格加速+再生，入光显形减速） | 20/purple/wolf |
| `mirror_shell` | **镜甲兽(CR-01)** | 2 | normal | 125 | 0.75 | 5 | 6 | 2 | 16 | 4 | 36 | 0.3 | 0.85 | — | `mirrorBeam(12)`（在主光束内时折射光能使最近 1 座塔短暂过热禁用 30t） | 20/silver/shell |
| `gloom_moth` | **噬光蛾(CR-01)** | 3 | normal | 95 | 1.4 | 0 | 6 | 1 | 0 | 4 | 26 | 0 | 0.8 | — | `flying` + `extinguishLight(120, 2.5, 100)`（熄灭 2.5 格内非核心光源 5 秒） | 20/navy/wing |
| `eclipse_herald` | **蚀光使者(CR-01)** | 4 | minion | 160 | 0.9 | 3 | 8 | 2 | 22 | 6 | 30 | 0.3 | 0.8 | — | `extinguishLight(100, 3.0, 120)` + `fogStalker(1.25, 0.02)` | 20/black/tall |

公共：`elementResist` 默认 `{}`（`ember_spark` `{fire:0.5}`）；`spriteKey = "enemy_" + id`；v3.0 敌人尺寸升级为 `20`（普通/精英）与 `40`（Boss）。

## §6.2 精英词缀 `affixes.json`（8 种）

| id | 名称 | speedMul | armorAdd | spellResistMul | shieldPct | statusImmune | slowResistSet | addAbilities |
|---|---|---|---|---|---|---|---|---|
| `swift` | 迅捷 | 1.35 | 0 | 1 | 0 | [] | — | [] |
| `armored` | 重甲 | 1 | 5 | 1 | 0 | [] | — | [] |
| `warded` | 魔抗 | 1 | 0 | 0.5 | 0 | [] | — | [] |
| `shielded` | 护盾 | 1 | 0 | 1 | 0.4 | [] | — | [] |
| `regenerating` | 再生 | 1 | 0 | 1 | 0 | [] | — | `[regen(0.03,40)]` |
| `blinking` | 闪现 | 1 | 0 | 1 | 0 | [] | — | `[blink(140,1.5)]` |
| `unstoppable` | 不可阻挡 | 1 | 0 | 1 | 0 | `[chill,root]` | 1 | [] |
| `disrupting` | 干扰 | 1 | 0 | 1 | 0 | [] | — | `[disableTowers(160,1,50,nearest)]` |

---

# §7 战场地图 `maps.json`（23 张）与章节 `acts.json`（4 章）

## §7.1 地图（全部已通过正交、终点一致、无岩石压路校验 · 正式收录 `specialTiles` 对齐现网 `maps.json`）

> `specialTiles` 简写：`M` = `mire`（泥沼 -25% 移速）、`H` = `highground`（高地 +15% 射程/+15% 伤害）、`B` = `brazier_slot`（火盆基座，点亮成永久光源+微弱灼烧）。

| id | 章 | kind | 名称 | 路径（col,row） | 岩石 | 特殊地形 `specialTiles` |
|---|---|---|---|---|---|---|
| `a1_m1` | 1 | normal | 灯塔码头 | P0:(0,5)→(6,5)→(6,2)→(13,2)→(13,8)→(19,8) | (3,9)(10,6)(16,3) | M(7,2) M(13,5) H(4,4) B(7,3) H(11,3) |
| `a1_m2` | 1 | normal | 潮汐栈道 | P0:(0,1)→(4,1)→(4,9)→(9,9)→(9,3)→(15,3)→(15,10)→(19,10) | (7,6)(12,1)(17,7) | M(6,9) M(14,3) H(2,2) B(5,7) H(8,8) |
| `a1_m3` | 1 | normal | 回潮湾 | P0:(0,2)→(16,2)→(16,5)→(3,5)→(3,9)→(19,9) | (8,0)(10,7)(18,4) | M(16,4) M(3,9) H(14,3) B(4,7) H(4,3) |
| `a1_m4` | 1 | normal | 礁石堤岸 | P0:(0,10)→(5,10)→(5,3)→(10,3)→(10,8)→(15,8)→(15,1)→(19,1) | (2,6)(12,5)(17,10) | M(6,3) M(14,8) H(3,9) B(6,4) H(9,5) |
| `a1_m5` | 1 | normal | 双岔滩 | P0:(0,3)→(9,3)→(9,6)→(19,6)；P1:(0,9)→(9,9)→(9,6)→(19,6) | (4,6)(14,3)(14,9) | M(8,3) M(12,6) H(8,5) B(10,7) H(7,8) |
| `a1_m6` | 1 | normal | 北岸哨口 | P0:(10,0)→(10,4)→(4,4)→(4,8)→(12,8)→(12,6)→(19,6) | (7,6)(15,3)(2,10) | M(4,5) M(12,8) H(5,6) B(8,3) H(10,7) |
| `a1_boss` | 1 | boss | 雾海崖口 | P0:(0,6)→(3,6)→(3,1)→(9,1)→(9,10)→(15,10)→(15,3)→(19,3) | (6,5)(12,6)(18,8) | M(9,1) M(14,10) H(2,4) B(4,2) H(8,2) |
| `a2_m1` | 2 | normal | 碎冰湾 | P0:(0,2)→(8,2)→(8,6)→(19,6)；P1:(0,10)→(8,10)→(8,6)→(19,6) | (4,6)(14,9)(14,3) | M(8,2) M(12,6) H(9,5) B(6,3) H(6,9) |
| `a2_m2` | 2 | normal | 冻港航道 | P0:(0,6)→(5,6)→(5,1)→(14,1)→(14,10)→(19,10) | (9,6)(2,2)(17,5) | M(7,1) M(14,5) H(3,5) B(6,2) H(12,2) |
| `a2_m3` | 2 | normal | 螺旋冰涡 | P0:(0,0)→(18,0)→(18,10)→(2,10)→(2,3)→(14,3)→(14,7)→(8,7) | (6,5)(10,5)(16,8) | M(18,8) M(2,3) H(13,5) B(3,1) H(6,2) |
| `a2_m4` | 2 | normal | 三冰裂口 | P0:(0,1)→(7,1)→(7,6)→(19,6)；P1:(0,11)→(7,11)→(7,6)→(19,6)；P2:(13,11)→(13,6)→(19,6) | (3,6)(11,3)(16,9) | M(7,3) M(12,6) H(8,5) B(12,7) H(5,2) |
| `a2_m5` | 2 | normal | 逆流冰渠 | P0:(19,1)→(2,1)→(2,6)→(17,6)→(17,10)→(0,10) | (9,3)(9,8)(19,4) | M(2,4) M(17,9) H(16,8) B(3,2) H(4,5) |
| `a2_m6` | 2 | normal | 锯齿冰脊 | P0:(0,8)→(4,8)→(4,2)→(8,2)→(8,9)→(12,9)→(12,2)→(16,2)→(16,8)→(19,8) | (6,5)(14,5)(10,11) | M(8,4) M(12,3) H(6,3) B(10,8) H(14,3) |
| `a2_boss` | 2 | boss | 霜冠祭坛 | P0:(0,2)→(10,2)→(10,9)；P1:(19,2)→(10,2)→(10,9) | (5,6)(15,6)(10,0) | M(6,2) M(10,4) H(9,3) B(11,1) H(2,1) |
| `a3_m1` | 3 | normal | 裂生林 | P0:(0,3)→(5,3)→(5,8)→(11,8)→(11,5)→(19,5)；P1:(14,0)→(14,5)→(19,5) | (8,10)(16,8)(2,6) | M(5,8) M(11,5) H(13,4) B(3,4) H(6,6) |
| `a3_m2` | 3 | normal | 枯藤迷径 | P0:(0,1)→(3,1)→(3,10)→(7,10)→(7,1)→(11,1)→(11,10)→(15,10)→(15,1)→(19,1) | (5,5)(9,6)(13,5) | M(7,7) M(11,10) H(5,9) B(9,2) H(13,9) |
| `a3_m3` | 3 | normal | 孢子河谷 | P0:(0,6)→(6,6)→(6,2)→(13,2)→(13,6)→(19,6)；P1:(6,11)→(6,6)→(6,2)→(13,2)→(13,6)→(19,6) | (9,5)(3,9)(16,3) | M(6,2) M(13,4) H(5,5) B(7,3) H(11,3) |
| `a3_m4` | 3 | normal | 幽菌双径 | P0:(2,0)→(2,9)→(8,9)→(8,3)→(14,3)→(14,9)→(19,9)；P1:(19,0)→(17,0)→(17,9)→(19,9) | (5,5)(11,6)(11,0) | M(6,9) M(13,3) H(15,7) B(16,4) H(3,7) |
| `a3_m5` | 3 | normal | 树心围廊 | P0:(0,5)→(4,5)→(4,1)→(15,1)→(15,10)→(4,10)→(4,7)→(9,7) | (9,4)(12,7)(1,9) | M(13,1) M(10,10) H(6,8) B(3,6) H(5,2) |
| `a3_m6` | 3 | normal | 腐泥汇道 | P0:(0,2)→(12,2)→(12,9)→(19,9)；P1:(0,9)→(7,9)→(7,5)→(12,5)→(12,9)→(19,9) | (3,5)(16,5)(9,11) | M(9,2) M(12,8) H(10,3) B(11,6) H(5,8) |
| `a3_boss` | 3 | boss | 母树王座 | P0:(0,1)→(9,1)→(9,5)→(19,5)；P1:(0,10)→(9,10)→(9,5)→(19,5)；P2:(15,11)→(15,5)→(19,5) | (4,5)(13,2)(12,8) | M(8,1) M(12,5) H(10,4) B(14,6) H(7,2) |
| `a4_elite` | 4 | fixed | 余烬长廊 | P0:(0,1)→(17,1)→(17,4)→(2,4)→(2,7)→(17,7)→(17,10)→(0,10) | (9,2)(9,9)(19,6) | M(11,4) M(15,7) H(4,5) B(15,2) H(15,8) |
| `a4_boss` | 4 | fixed | 熄灯圣殿 | P0:(0,0)→(9,0)→(9,6)；P1:(19,11)→(9,11)→(9,6)；P2:(19,0)→(19,6)→(9,6)；P3:(0,11)→(0,6)→(9,6) | (4,3)(14,3)(4,9)(14,9) | M(5,0) M(9,1) H(8,5) B(10,7) H(1,7) |

## §7.3 雾潮战斗修正 `battleModifiers.json`（6 种 · CR-08）

| id | 名称 | 描述 | 效果 |
|---|---|---|---|
| `dense_fog` | 浓雾压境 | 初始光照半径 -1，但暗格陷阱与法术暴击率 +20% | `fogTideStartAdd(1)` + `darkCritAdd(0.2)` |
| `tide_shift` | 潮汐改道 | 第 2 波起刷怪切换至次路径/镜像入口，清波额外 +10 物资 | `tideShiftSpawn()` + `waveClearSuppliesAdd(10)` |
| `blood_moon` | 血月潮汐 | 敌人移速 +20%，每次击杀额外 +2 物资 | `enemySpeedMul(1.2)` + `killSupplies(2)` |
| `lighthouse_overheat` | 灯塔过热 | 主光束转速减半，但光束内塔伤害加成提升至 +40% | `beamTurnMul(0.5)` + `beamDamageMulSet(1.4)` |
| `ember_gale` | 余烬狂风 | 所有飞行敌人速度 +15%，火/雷元素伤害 +20% | `flyingSpeedMul(1.15)` + `elementDamageMul(fire,1.2)` + `elementDamageMul(lightning,1.2)` |
| `shattered_braziers` | 熄火遗迹 | 地图所有火盆基座开局自动点亮，但敌人生命 +15% | `startLitBraziers()` + `enemyHpMul(1.15)` |

## §7.2 章节 `acts.json`（4 章）

| id | index | 名称 | bgm / bossBgm | palette(ground/path) | baseBudget | floorGrowth | hpMul | pool (enemy:weight:minFloor) | elitePool | bosses |
|---|---|---|---|---|---|---|---|---|---|---|
| `act1` | 1 | 雾岸 | bgm_act1 / bgm_boss | green / yellow | 12 | 0.12 | 1.0 | wisp:35:0, crawler:25:0, runner:20:2, fog_bat:12:3, mire_slime:15:4 | barnacle_hulk:50, tide_weaver:50 | fog_leviathan, drowned_captain |
| `act2` | 2 | 冰封港 | bgm_act2 / bgm_boss | silver / sky | 22 | 0.12 | 1.2 | frostborn:30:0, shellback:20:0, ice_hare:25:1, glacier_gull:18:2, hoarfrost_mage:15:4 | frost_colossus:50, blizzard_wraith:50 | glacier_wyrm, winter_sovereign |
| `act3` | 3 | 腐殖林 | bgm_act3 / bgm_boss | teal / purple | 34 | 0.13 | 1.4 | splitter:28:0, spore_walker:25:0, burrow_worm:22:1, rot_moth:18:2, thorn_stalker:18:3 | elder_treant:50, blight_hydra:50 | rot_monarch, mycelium_heart |
| `act4` | 4 | 余烬之心 | bgm_act4 / bgm_final | navy / charcoal | 48 | 0.10 | 1.6 | ember_spark:35:0, ash_hound:35:0, shellback:15:0, rot_moth:15:0 | ember_guardian:100 | extinguisher |

`normalMaps`：`a{index}_m1..a{index}_m6`（act4 为 `[a4_elite]`）；`bossMap`：`a{index}_boss`；`events`：从 §8 对应章节事件列出。

---

# §8 随机事件 `events.json`（24 个）

| id | 标题 | 章节 | 解锁 | 选项与结果（选项label → outcomes） |
|---|---|---|---|---|
| `ev_shrine` | 废弃灯龛 | 1,2 | 默认 | ① 祈祷 → `heal(0.25)`；② 献祭60余烬(req embers≥60) → `embers(-60)+relic(randomCommon)`；③ 离开 → 无 |
| `ev_scrapyard` | 沉船残骸 | 1 | 默认 | ① 搜寻零件 → `chance(0.6,[relic(randomCommon)],[damage(6)])`；② 搬走箱子 → `embers(55)`；③ 离开 → 无 |
| `ev_wandering_smith` | 流浪铁匠 | 1,2,3 | 默认 | ① 锻造1张卡(req embers≥50) → `embers(-50)+upgradeCard(1,false)`；② 免费随机锻造2张 → `upgradeCard(2,true)+damage(5)`；③ 离开 → 无 |
| `ev_fog_merchant` | 雾中商贩 | 1,2 | 默认 | ① 75余烬买随机秘药×2(req embers≥75) → `embers(-75)+consumable(random)+consumable(random)`；② 变卖随机1卡 → `removeCard(1)+embers(60)`；③ 离开 → 无 |
| `ev_lost_keeper` | 迷途守夜人 | 1 | 默认 | ① 分给口粮(req hp>10) → `damage(5)+chooseCard(rare,3)`；② 拿走他的遗物 → `relic(randomCommon)+curse(curse_dread)`；③ 道别 → 无 |
| `ev_tidal_chest` | 潮汐宝箱 | 1 | 默认 | ① 强行撬开 → `relic(randomUncommon)+battle(battle)`；② 取走外围余烬 → `embers(45)`；③ 离开 → 无 |
| `ev_mirror_pool` | 镜面水洼 | 1,2,3 | 默认 | ① 复制1张卡 → `duplicateCard()+damage(5)`；② 净化1张卡 → `removeCard(1)`；③ 离开 → 无 |
| `ev_beacon_ruin` | 倒塌灯塔 | 1 | 灯5 | ① 修复基座 → `maxHp(6)+heal(0.15)`；② 拆解透镜 → `card(extend_lens)+embers(30)`；③ 离开 → 无 |
| `ev_frozen_altar` | 冰封祭坛 | 2 | 默认 | ① 献血8点(req hp>12) → `damage(8)+relic(randomRare)`；② 冥想 → `upgradeCard(1,false)`；③ 离开 → 无 |
| `ev_ice_cave` | 冰窟避难 | 2 | 默认 | ① 生火取暖 → `heal(0.35)`；② 深入探险 → `battle(elite)`；③ 离开 → 无 |
| `ev_frost_transmute` | 霜晶熔炉 | 2,3 | 默认 | ① 转化2张卡 → `transformCard(2)`；② 熔炼换余烬 → `removeCard(1)+embers(75)`；③ 离开 → 无 |
| `ev_shipwreck_vault` | 冰船金库 | 2 | 默认 | ① 拿走全部 → `embers(140)+curse(curse_greed)`；② 只拿一小袋 → `embers(60)`；③ 离开 → 无 |
| `ev_frozen_library` | 冻土书库 | 2 | 默认 | ① 研读法典 → `chooseCard(any,3)+chooseCard(any,3)`；② 撕下残页 → `card(randomRare)+damage(6)`；③ 离开 → 无 |
| `ev_icicle_trap` | 冰棱机关 | 2 | 灯8 | ① 拆除机关 → `chance(0.7,[relic(randomUncommon)],[damage(10)])`；② 绕行 → 无 |
| `ev_snow_alchemist` | 雪地炼金师 | 2,3 | 默认 | ① 试喝未知药剂 → `chance(0.5,[maxHp(10),heal(0.3)],[damage(8)])`；② 购买秘药(req embers≥40) → `embers(-40)+consumable(random)`；③ 离开 → 无 |
| `ev_frozen_sentinel` | 冰封哨兵 | 2 | 灯12 | ① 唤醒挑战 → `battle(elite)`；② 回收零件 → `embers(50)+card(randomUncommon)`；③ 离开 → 无 |
| `ev_spore_grove` | 孢子林地 | 3 | 默认 | ① 采集菌核 → `relic(randomRare)+curse(curse_fog_rot)`；② 焚烧净化 → `heal(0.25)+removeCard(1)`；③ 离开 → 无 |
| `ev_ancient_root` | 古树根须 | 3 | 默认 | ① 献祭10血(req hp>14) → `damage(10)+upgradeCard(2,false)`；② 汲取汁液 → `maxHp(8)`；③ 离开 → 无 |
| `ev_dark_pact` | 幽暗契约 | 3 | 默认 | ① 签下契约 → `relic(randomRare)+relic(randomUncommon)+curse(curse_rust)`；② 撕毁契约 → `embers(80)`；③ 离开 → 无 |
| `ev_rot_arena` | 腐殖斗技场 | 3 | 默认 | ① 迎战精英 → `battle(elite)`；② 潜行离开 → `damage(4)` |
| `ev_whispering_well` | 低语之井 | 3 | 默认 | ① 投掷50余烬(req embers≥50) → `embers(-50)+chooseCard(rare,3)`；② 投掷1张卡 → `transformCard(1)+heal(0.2)`；③ 离开 → 无 |
| `ev_mycelium_web` | 菌丝网络 | 3 | 灯14 | ① 接入网络 → `duplicateCard()+upgradeCard(1,true)+damage(8)`；② 切断离开 → 无 |
| `ev_forgotten_cache` | 遗忘补给站 | 1,2,3 | 灯16 | ① 取走秘药 → `consumable(random)+consumable(random)`；② 取走余烬 → `embers(85)`；③ 全拿 → `embers(85)+consumable(random)+curse(curse_greed)` |
| `ev_ember_echo` | 余烬回音 | 3 | 灯20 | ① 铭记过去 → `upgradeCard(3,true)`；② 重塑未来 → `relic(randomRare)+damage(10)`；③ 离开 → 无 |

*(所有事件 `text` 由执行者按标题写 1–2 句氛围中文描述，不超过 45 字；`resultText` 写简明结果反馈。)*

---

# §9 余烬誓约 `ascension.json`（1–20 级，累积生效）

| 级 | 描述 | 效果（HookEffect[]） |
|---|---|---|
| 1 | 精英出现频率提升 | `eliteWeightMul(1.5)` |
| 2 | 普通敌人生命 +10% | `enemyHpMul(1.1)` |
| 3 | Boss 生命 +12% | `bossHpMul(1.12)` |
| 4 | 开局血量变为 90% | `startHpPct(0.9)` |
| 5 | 敌人移速 +6% | `enemySpeedMul(1.06)` |
| 6 | 商店物价 +15% | `shopPriceMul(1.15)` |
| 7 | 战斗开局物资 -5 | `startSupplies(-5)` |
| 8 | 奖励卡牌选项 -1（至少 2） | `cardRewardChoices(-1)` |
| 9 | 事件负面伤害 +30% | `eventDamageMul(1.3)` |
| 10 | 精英拥有 2 个词缀 | `eliteAffixAdd(1)` |
| 11 | 普通敌人生命再 +10% | `enemyHpMul(1.1)` |
| 12 | 篝火休息回复 -10% | `restHealAdd(-0.1)` |
| 13 | 开局牌组加入 1 张「恐惧」 | `startCurse(curse_dread)` |
| 14 | 战斗开局能量 -1 | `startEnergy(-1)` |
| 15 | Boss 生命再 +15% | `bossHpMul(1.15)` |
| 16 | 商店商品槽位各 -1 | `shopItemCountDelta(-1)` |
| 17 | 塔升级费用 +15% | `upgradeCostMul(1.15)` |
| 18 | 漏怪伤害 +1 | `coreDamageAdd(1)` |
| 19 | Boss 前篝火（第 5 层）改为战斗节点 | `removePreBossRest()` |
| 20 | 第三章 Boss 战双 Boss 齐出 | `doubleBossAct3()` |

---

# §10 灯塔等级解锁表 `unlocks.json`（2–20 级 · CR-05 零外观填充）

> 风暴术士（`stormcaller`）由**首次击败第 1 章 Boss**直接解锁；以下 2–20 级每一级均解锁实质玩法内容；原 23–30 级外观全部移至 §11 成就奖励。

| 级 | 标题 | tokens |
|---|---|---|
| 2 | 种子工坊 | `mode:custom`, `card:thermal_core`, `card:conductor` |
| 3 | 雾中低语 | `keeper:mistweaver`, `mode:daily` |
| 4 | 逐光引路 | `card:flare_pylon_card`, `relic:quick_satchel`, `consumable:pot_draw` |
| 5 | 钢铁壁垒 | `keeper:ironwarden`, `card:prism_relay_card` |
| 6 | 机动战术 | `card:tactical_shift`, `card:signal_flare` |
| 7 | 猎手散射 | `card:split_shot`, `relic:war_drum` |
| 8 | 暗影捕猎 | `relic:silver_gear`, `consumable:pot_haste` |
| 9 | 绝境之力 | `card:last_stand`, `relic:blood_lantern` |
| 10 | 幽林机关 | `relic:trap_kit`, `consumable:pot_hex`, `event:ev_mycelium_web` |
| 11 | 余烬传火 | `relic:pocket_furnace`, `card:beam_sweep` |
| 12 | 永冬掌控 | `relic:frost_heart`, `consumable:pot_rewind` |
| 13 | 雷霆王冠 | `relic:storm_crown` |
| 14 | 魔镜余音 | `relic:mirror_shard` |
| 15 | 超频核心 | `relic:overclock_heart` |
| 16 | 稳光沙漏 | `relic:chrono_sand` |
| 17 | 匠神印玺 | `relic:architect_seal` |
| 18 | 禁忌扳手 | `relic:unbounded_wrench`, `relic:eternal_pyre` |
| 19 | 深渊棱镜 | `relic:overdrive_core`, `relic:abyssal_prism` |
| 20 | 血祭觉醒 | `relic:blood_beacon` |

---

# §11 成就 `achievements.json`（40 个，iconFrame 0–39）

| 帧 | id | 名称 | 描述 | condition |
|---|---|---|---|---|
| 0 | `first_win` | 黎明微光 | 首次远征胜利 | `winWithKeeper('any')` |
| 1 | `win_lamp` | 灯火不熄 | 使用灯匠远征胜利 | `winWithKeeper('lamplighter')` |
| 2 | `win_storm` | 雷鸣海岸 | 使用风暴术士远征胜利 | `winWithKeeper('stormcaller')` |
| 3 | `win_mist` | 雾中主宰 | 使用雾语者远征胜利 | `winWithKeeper('mistweaver')` |
| 4 | `win_iron` | 固若金汤 | 使用铁卫远征胜利 | `winWithKeeper('ironwarden')` |
| 5 | `reach_act2` | 踏入冻港 | 抵达第二章 | `reachAct(2)` |
| 6 | `reach_act3` | 深入腐林 | 抵达第三章 | `reachAct(3)` |
| 7 | `reach_act4` | 直面余烬 | 抵达第四章 | `reachAct(4)` |
| 8 | `true_ending` | 重燃灯塔 | 达成真结局 | `trueEnding` |
| 9 | `kill_leviathan` | 捕鲸者 | 击败雾鲸 | `defeatBoss('fog_leviathan')` |
| 10 | `kill_captain` | 沉船终章 | 击败溺亡船长 | `defeatBoss('drowned_captain')` |
| 11 | `kill_wyrm` | 屠龙霜刃 | 击败冰川巨龙 | `defeatBoss('glacier_wyrm')` |
| 12 | `kill_sovereign` | 破冬者 | 击败凛冬君主 | `defeatBoss('winter_sovereign')` |
| 13 | `kill_monarch` | 净化腐潮 | 击败腐殖之王 | `defeatBoss('rot_monarch')` |
| 14 | `kill_mycelium` | 断根除菌 | 击败菌丝母体 | `defeatBoss('mycelium_heart')` |
| 15 | `kill_extinguisher` | 永夜终结 | 击败熄灯者 | `defeatBoss('extinguisher')` |
| 16 | `asc_1` | 初立誓约 | 誓约 1 胜利 | `winAscension(1,'any')` |
| 17 | `asc_5` | 严峻考验 | 誓约 5 胜利 | `winAscension(5,'any')` |
| 18 | `asc_10` | 逆风而行 | 誓约 10 胜利 | `winAscension(10,'any')` |
| 19 | `asc_15` | 极夜行者 | 誓约 15 胜利 | `winAscension(15,'any')` |
| 20 | `asc_20` | 誓约之巅 | 誓约 20 胜利 | `winAscension(20,'any')` |
| 21 | `thin_deck` | 精简牌组 | 牌组 ≤ 15 张胜利 | `winWithDeckAtMost(15)` |
| 22 | `thick_deck` | 满载而归 | 牌组 ≥ 35 张胜利 | `winWithDeckAtLeast(35)` |
| 23 | `relic_hoarder` | 收藏家 | 拥有 ≥ 12 件遗物胜利 | `winWithRelicsAtLeast(12)` |
| 24 | `no_rest` | 彻夜未眠 | 不使用篝火休息胜利 | `winWithoutRest` |
| 25 | `no_towers` | 禁塔挑战 | 不打出塔牌胜利 | `winWithoutTowerCards` |
| 26 | `full_hp` | 毫发无损 | 满灯芯血量胜利 | `winFullHp` |
| 27 | `kills_500` | 雾兽克星 | 累计击杀 500 敌人 | `totalKills(500)` |
| 28 | `kills_5000` | 海岸清道夫 | 累计击杀 5000 敌人 | `totalKills(5000)` |
| 29 | `runs_10` | 资深守夜 | 完成 10 局远征 | `totalRuns(10)` |
| 30 | `battle_kills_120` | 大丰收 | 单场击杀 ≥ 120 敌人 | `killsInBattle(120)` |
| 31 | `big_hit_1000` | 破格重击 | 单次伤害 ≥ 1000（奖励 `cosmetic:flame_crimson`） | `damageInHit(1000)` |
| 32 | `max_charge` | 满载超载 | 战斗中进入超载充能（≥ 10 层；奖励 `cosmetic:flame_violet`） | `maxChargeReached` |
| 33 | `hex_10` | 厄运缠身 | 单敌人叠加 10 层咒印（奖励 `cosmetic:flame_emerald`） | `hexStacksOnEnemy(10)` |
| 34 | `wall_tank` | 铜墙铁壁 | 单场路障承伤 ≥ 500（奖励 `cosmetic:frame_frost`） | `barricadeBlockedDamage(500)` |
| 35 | `rich_battle` | 物资大亨 | 单场累计获 250 物资（奖励 `cosmetic:frame_gold`） | `suppliesInBattle(250)` |
| 36 | `account_10` | 高塔长明 | 灯塔达到 10 级（奖励 `cosmetic:flame_pale`） | `accountLevel(10)` |
| 37 | `account_20` | 永恒灯塔 | 灯塔达到 20 级（奖励 `cosmetic:title_eternal`） | `accountLevel(20)` |
| 38 | `mastery_10` | 守夜大师 | 任一守夜人熟练 10 级 | `masteryLevel(10,'any')` |
| 39 | `daily_3` | 每日守望 | 完成 3 次每日雾潮 | `dailyCompleted(3)` |

---

# §12 每日/自定义修正 `modifiers.json`（12 种）与序章 `prologue.json`

## §12.1 修正（12 种）

| id | 名称 | 描述 | 效果（HookEffect[]） |
|---|---|---|---|
| `mod_hyper` | 极速节拍 | 敌速+25%，能量回复加快至40t | `enemySpeedMul(1.25)` + `energyRegenTicks(40)` |
| `mod_glass` | 玻璃灯塔 | 灯芯上限-20，全伤害+40% | `maxCoreHp(-20)` + `globalDamageMul(1.4,always)` |
| `mod_rich` | 黄金浪潮 | 余烬+50%，商店涨价30% | `emberGainMul(1.5)` + `shopPriceMul(1.3)` |
| `mod_hoard` | 宝藏猎人 | 开局随机2件普通遗物，敌血+20% | `onPickup(randomRelics:2)` + `enemyHpMul(1.2)` |
| `mod_elite` | 精英狩猎 | 精英率×2，精英余烬+50% | `eliteWeightMul(2.0)` + `eliteEmberMul(1.5)` |
| `mod_cheap_spells` | 魔力狂潮 | 法术费-1，敌血+15% | `spellCostDelta(-1)` + `enemyHpMul(1.15)` |
| `mod_cheap_towers` | 大兴土木 | 塔牌费-1，升级费+30% | `towerCostDelta(-1)` + `upgradeCostMul(1.3)` |
| `mod_no_shop` | 荒野求生 | 商店全改为事件，战后额外+20余烬 | `noShops()` + `battleEndEmbers(20)` |
| `mod_cursed` | 诅咒之潮 | 开局加2诅咒，全伤害+25% | `startCurse(curse_dread)` + `startCurse(curse_rust)` + `globalDamageMul(1.25,always)` |
| `mod_all_upgraded` | 精良武装 | 奖励卡100%升级，敌血+25% | `upgradedRewardChance(1.0)` + `enemyHpMul(1.25)` |
| `mod_frostbite` | 凛冬降临 | 敌人常驻15%减速，敌血+15% | `permanentChill(0.15)` + `enemyHpMul(1.15)` |
| `mod_free_map` | 迷雾罗盘 | 地图可任意跳跃，精英+1词缀 | `freeMapMove()` + `eliteAffixAdd(1)` |

## §12.2 内嵌首局第 0 层引导战 `prologue.json`（1 场 · ≤ 6 分钟 · CR-05）

> 取消旧 v2.0 耗时 20 分钟的 3 场独立序章；新档开启首次远征时自动在第 1 章第 0 层进入本场引导战（右上角支持一键“跳过引导”），打完直接领取战利品进入第 1 层！每条引导提示 ≤ 20 字并附带高亮指示箭头：
>
> - **地图 `a1_m1`，灯芯 50**；牌组：`arrow_tower`×2、`frost_totem`×1、`flame_brazier`×1、`fireball`×2、`sharpen`×1、`quick_draw`×1、`field_repair`×1、`flare_pylon_card`×1。
> - **第 1 波**（`[wisp×6 @22t]`）：提示 `start` → “拖动光束照亮敌人，在光内建造箭塔”；`firstTowerBuilt` → “点击开始波次迎击雾潮”。
> - **第 2 波**（`[crawler×3 @30t, fog_stalker×2 @28t +40t]`）：提示 `waveCleared` → “用物资升级塔，点亮火盆扩大光圈”。
> - **第 3 波高光收尾**（`[barnacle_hulk×1 @0t, wisp×8 @18t +30t]`）：强制引导玩家用**霜冻图腾冰冻 + 主光束照射 + 火球术**亲手打出一次**光束 × 冰火裂解高伤爆发**！胜利后标记 `prologueDone = true`，直接弹出战后奖励并衔接远征第 1 层。
