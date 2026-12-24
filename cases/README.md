# 案例与快照（6 个病例 + 1 份健康对照）

## 一眼看懂

| 病例 | 目标疫苗 | 故障类型 | `bad.snapshot.json` 怎么来的 | bad 实际 `failIds` / DRC | 好快照 | `fixture.kind` |
|---|---|---|---|---|---|---|
| 01 3V3 未完全连通 | `V001` | 铜连通（拓扑） | 临时工程副本删 10 条 3V3 `LINE`（tracks 445→435）后重抓 | `["V001","V003"]`（D004 3V3 + D006，score 84） | `fixed.snapshot.json`（6/6 PASS） | `derived-fault` |
| 02 BOOT0 未完全连通（铜断开） | `V002` | 铜连通（拓扑） | 临时副本删全部 4 条 BOOT0 `LINE`（tracks 445→441）后重抓 | `["V002","V003"]`（D004 BOOT0 + D006，score 84） | 同上 | `derived-fault` |
| 03 GND 无铺铜 | `V003` | 铺铜 | `fixtures/stm32f103-rev2/project` **原样实际 capture**（tracks 445、pours=0） | `["V003"]`（D006，0 error / 1 warning / 96 分） | 同上 | `actual-capture` |
| 04 晶振负载电容单位写错（22pF→22uF） | `V004` | 参数（DRC 盲区） | 带 GND POUR 的临时副本在 `.esch2` 给 `C8` 注入 `Value="22uF"` 后重抓 | `["V004"]`（**DRC 0E/0W / 100 分**、findings 空、tracks 445、pours 1） | 同上 | `derived-fault` |
| 05 BOOT0 下拉弱到 10MΩ（V002 仍 PASS） | `V005` | 参数（DRC 盲区） | 带 GND POUR 的临时副本给 `R2`（BOOT0-GND）注入 `Value="10M"` 后重抓 | `["V005"]`（**DRC 0E/0W / 100 分**，拓扑护栏 `V002` **PASS**） | 同上 | `derived-fault` |
| 06 3V3 储能电容换小（10uF→1nF） | `V006` | 参数（DRC 盲区） | 带 GND POUR 的临时副本把 3V3 上 10uF 电容注入 `Value="1nF"` 后重抓 | `["V006"]`（**DRC 0E/0W / 100 分**） | 同上 | `derived-fault` |

每病例的 `fixed.snapshot.json` 都与 `cases/00-healthy.snapshot.json` 电气内容完全一致（`contentHash` 前缀 `223aed0c5c70`，快照 `snapshotHash` 前缀 `3d8df19682c6`）：
在临时工程副本 `.epcb2` 追加 1 条 GND POUR（layer 2、SOLID、R 矩形 path）后重抓，`fixture.kind = derived-treatment`。
**它不是 EDA GUI 里执行的真实铺铜，也没有改原 `fixtures/` 一个字节。**

## 快照结构（`pitfall-vaccine.snapshot.v1`）

- `nets`：网表网络 → 引脚列表；`pcb.nets`：PCB 焊盘侧网络。
- `bom`：物理器件数组，每项含 `ref`、`kind`（resistor/capacitor/…）、`value`、`valueSource`、`pins`、`pinNets`。
  - 排除位号含 `?` 的占位符（如 `Netport`）与 `Add into BOM='no'` / `Convert to PCB='no'` 的项。
  - `valueSource` 优先级：`schematic.Value` > `schematic.Name`（非泛型） > `design.parts` > `schematic.DeviceName`（非 CAP/RES 泛型） > `mpn-pattern`（三星/国巨常见阻容料号确定性解码） > `none`（`value:null`）。
  - Rev2 基准板 BOM 为 22 个物理器件，`value` 不依赖 `mpn-pattern` 兜底。
- `noConnectPins`：31 条 `ATTR NO_CONNECT=yes` 映射出的 `U1.x`（设计不连接，不等于 DNP）；`unconnectedPins` 为真孤儿（Rev2 上是 `[]`）。
- `pcb`：`pads=96`、`tracks`、`vias=17`、`pours`、`pourDetails`（含 `kind` 区分 `POUR`/`FILL`、`hasValidPolygon`）。
- `drc`：`score`、`errors`、`warnings`、`skipped`、`findings`（`runDrc` 显式接收 `noConnect`，所以原板不再报 D007）。
- `stats`：`pinCount=136 = componentPins(96) + powerFlagPins(40)`，96 物理引脚 = 65 已连网 + 31 NC。
- `sources`：工程文件与 `design.json` 的 SHA-256、`bomValuePolicy`、`pourNet` 等；快照内**不含本机绝对路径**（`project.source` 在 `captureSnapshot` 内固定为相对描述字符串）。
- `fixture`：来源标记（`actual-capture` / `derived-fault` / `derived-treatment`），记录 `derivedFrom`、`deletedLineIds` 或 `treatment`/`injection`。
- 哈希：`snapshotHash` 覆盖全部内容；`contentHash` 排除 `sources` 与 `fixture` 等元数据，用于比较电气内容是否相同。

## 协议与误报控制

- **病例验收（`node bin/vaccine.mjs test` 与 `verify-evidence`）**：
  - `bad`：`errorIds=[]`、目标疫苗在 `failIds` 中，且 `failIds` 排序后**严格等于** `case.json.expectedFailIds`（多报额外疫苗或少报都判不过）。
  - `fixed`：全部 6 支护栏 PASS，`overall='PASS'`。
- **为什么不禁止 bad 同时命中其它真实护栏**：01/02 删线时工程本来就没有 GND 铺铜（D006），`V003` 同时命中是事实。04–06 特意先补上 GND POUR 隔离铺铜干扰，用来证明「参数坑可以单独命中某支参数疫苗，且 DRC 满分、拓扑护栏不误报」。
- **对抗负样本**：`tests/run-tests.mjs` 覆盖非目标网络同类扰动不误报（如把非 BOOT0 电阻注成 `10M` 不触发 V005、非晶振位置电阻容值不误触发 V004 等）、上下限边界值、`value:null` 行为、`not`/`cap_between_nets` 默认 `minCount=1` 死分支回归等。

## 复现与报告

```bash
node scripts/build-cases.mjs        # 在临时目录重建全部病例与 00-healthy，不碰原 fixture
node bin/vaccine.mjs test
npm run report-all                  # 离线生成 docs/reports/case-01.html … case-06.html（按 deletedLineIds 还原真实走线）
node bin/vaccine.mjs verify-evidence --include-archive
```
