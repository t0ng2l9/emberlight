# 《余烬灯塔 EMBERLIGHT》平衡调优日志（BALANCE_LOG）

所有数据表调整严格遵守 `SPEC.md` 规定的 **±30% 权限上限**，仅在 `T-14` 无头机器人平衡与 30 小时节奏验证中触发。

## T-14（2026-12-05）全流派胜率平衡与 30 小时节奏校准

| 文件 | 字段 | 原值 (`CONTENT.md`) | 新值 | 变动幅度 | 原因 |
|---|---|---:|---:|---:|---|
| `src/data/balance.json` | `waveGen.waveBudgetBase` | `0.55` | `0.71` | `+29.1%` | 防止标准局后期过于轻松，拉齐 4 守夜人胜率至 40–60% |
| `src/data/balance.json` | `waveGen.waveBudgetStep` | `0.15` | `0.19` | `+26.7%` | 增强中后波压力与战斗节奏张力 |
| `src/data/balance.json` | `waveGen.hpWaveGrowth` | `0.03` | `0.038` | `+26.7%` | 强化波次成长曲线 |
| `src/data/balance.json` | `score.floor` | `5` | `4` | `-20.0%` | 校准 30 级与真结局预估时长至目标 20–30 小时区间 |
| `src/data/balance.json` | `score.elite` | `25` | `18` | `-28.0%` | 同上 |
| `src/data/balance.json` | `score.boss` | `100` | `70` | `-30.0%` | 同上 |
| `src/data/balance.json` | `score.win` | `250` | `175` | `-30.0%` | 同上 |
| `src/data/balance.json` | `score.act4Win` | `500` | `350` | `-30.0%` | 同上 |
| `src/data/keepers.json` | `lamplighter.coreHp` | `50` | `42` | `-16.0%` | 平衡灯匠 80% 过高胜率至 ~60% |
| `src/data/keepers.json` | `stormcaller.coreHp` | `45` | `52` | `+15.6%` | 补偿风暴术士后期容错，稳定 40%+ 胜率 |
| `src/data/keepers.json` | `mistweaver.coreHp` | `45` | `56` | `+24.4%` | 补偿雾语者无初始护盾/回复，稳定 40%+ 胜率 |
| `src/data/keepers.json` | `ironwarden.coreHp` | `60` | `42` | `-30.0%` | 平衡铁卫过高胜率 |
| `src/data/towers.json` | `hex_obelisk.range` | `2.2` | `2.6` | `+18.2%` | 提升雾语者核心咒印塔覆盖面 |
| `src/data/towers.json` | `hex_obelisk.cooldownTicks` | `26` | `19` | `-26.9%` | 提升咒印叠层节奏 |
| `src/data/towers.json` | `ballista_tower.damage` | `12` | `10` | `-16.7%` | 抑制铁卫直线穿透塔过强压制力 |
| `src/data/towers.json` | `ballista_tower.cooldownTicks` | `26` | `30` | `+15.4%` | 同上 |
| `src/data/structures.json` | `spike_trap.trigger.damage` | `18` | `23` | `+27.8%` | 提升雾语者初期陷阱清杂效率 |
| `src/data/structures.json` | `frost_mine.trigger.damage` | `10` | `13` | `+30.0%` | 同上 |
| `src/data/structures.json` | `wood_barricade.hp` | `80` | `56` | `-30.0%` | 平衡铁卫初始路障过厚导致的零漏怪碾压 |
| `src/data/relics.json` | `iron_buckler.startShield` | `5` | `4` | `-20.0%` | 平衡铁卫开局护盾强度 |
| `src/data/relics.json` | `iron_buckler.barricadeHpMul` | `1.25` | `1.15` | `-8.0%` | 同上 |

## CR-03 / CR-04 结构性调整（2026-12-07 · v3.0 阶段分离与 7 层 3/4/6 波压缩）

> 经用户批准的 CR-03 / CR-04 结构性改动，可超出 ±30% 常规微调限制，均在此登记备查。

| 文件 | 字段 | 原值 (v2.0) | 新值 (v3.0) | 变动性质 | 原因 |
|---|---|---:|---:|---|---|
| `src/data/balance.json` | `battle.waveDrawTicks` | `120` | `0` | CR-03 结构性调整 | 取消波次内自动抽牌，明确建塔期与波次期职责分离 |
| `src/data/balance.json` | `battle.waveDeployCostAdd` | *(无)* | `1` | CR-03 结构性调整 | 波次中紧急部署塔/陷阱/路障费用 +1（法术/强化不变） |
| `src/data/balance.json` | `battle.targetingTimeScale` | *(无)* | `0.25` | CR-03 结构性调整 | 波次瞄准自动触发 0.25× 子弹时间 |
| `src/data/balance.json` | `run.floorsPerAct` | `11` | `7` | CR-04 结构性调整 | 每章压缩至 7 层（Floor 2 宝箱 / Floor 5 休整 / Floor 6 Boss），单局压至 40–55 分钟 |
| `src/data/balance.json` | `run.treasureFloor / restFloor` | `4 / 9` | `2 / 5` | CR-04 结构性调整 | 匹配 7 层章节拓扑 |
| `src/data/balance.json` | `run.eliteMinFloor / restMinFloor / restMaxFloor / shopMinFloor` | `3 / 3 / 7 / 2` | `2 / 3 / 3 / 1` | CR-04 结构性调整 | 匹配 7 层节点分布（杜绝第 4 层与第 5 层连续篝火）与至少 1 商店保底 |
| `src/data/balance.json` | `waveGen.wavesByNode` | `5 / 6 / 8` | `3 / 4 / 6` | CR-04 结构性调整 | 普通战 3 波、精英战 4 波、Boss 战 6 波，消除拖沓垃圾波 |
| `src/data/balance.json` | `battle.waveClearSuppliesBase / PerWave` | `10 / 2` | `14 / 4` | CR-04 结构性调整 | 补偿波次减少，确保 3 波普通战内仍可升出 2–3 级塔 |
| `src/data/balance.json` | `battle.buildPhaseEnergyGain` | `4` | `5` | CR-03/04 结构性调整 | 取消波次自动抽牌后补偿建塔期能量，强化建塔/战斗两阶段节奏 |
| `src/data/balance.json` | `waveGen.waveBudgetBase / Step` | `0.815 / 0.226` | `0.72 / 0.23` | CR-04 结构性调整 | 校准 3/4/6 波压缩后的压力曲线，使 4 守夜人 Asc 0 胜率均 ≥40%、Asc 10 显著更难 |
| `src/data/enemies.json` | `wisp / crawler.coreDamage` | `1 / 1` | `2 / 2` | CR-04 结构性调整 | 压缩为 3 波后提高漏怪惩罚，确保挂机无法侥幸通过首战 |
| `src/data/balance.json` | `waveGen.hpFloorGrowth / hpWaveGrowth` | `0.054 / 0.046` | `0.06 / 0.04` | CR-04 结构性调整 | 匹配 7 层/3–6 波成长坡度，胜局均时稳定在 43–49 分钟、普通战 2.1–2.5 分钟 |
| `src/data/balance.json` | `run.emberReward` | `15-20 / 30-40 / 80-100` | `22-28 / 42-54 / 95-115` | CR-04 结构性调整 | 补偿章节层数减少，保证每章商店购买力与构筑节奏 |
| `src/data/balance.json` | `score.floor` | `4` | `8` | CR-04 结构性调整 | 补偿单局层数减少，保持单局经验与 30 小时元进度稳定 |
