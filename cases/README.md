# 案例与快照

## 一眼看懂

| 病例 | 疫苗 | 自己的 bad.snapshot.json | 自己的 fixed.snapshot.json | bad 的 `fixture.kind` |
|---|---|---|---|---|
| 01 3V3 未完全连通 | `V001` | 临时副本删 10 条 3V3 LINE 后重 capture：D004 3V3 16 pads/11 groups、D006，tracks 435、score 84 | 与 `00-healthy` 同内容 | `derived-fault` |
| 02 BOOT0 未完全连通（铜断开） | `V002` | 临时副本删全部 4 条 BOOT0 LINE 后重 capture：D004 BOOT0 2 pads/2 groups、D006，tracks 441、score 84 | 与 `00-healthy` 同内容 | `derived-fault` |
| 03 GND 无铺铜 | `V003` | 实际 Rev2 工程原样 capture：D006、pours 0、tracks 445、score 96 | 与 `00-healthy` 同内容 | `actual-capture` |

`cases/00-healthy.snapshot.json` 是全局健康对照，内容和每病例的 `fixed.snapshot.json` 相同：
在临时工程副本里追加一条 GND POUR 记录后重新 capture，`pours=1`、`pourDetails` 有 GND 有效多边形、
DRC 0 error / 0 warning / 100 分、tracks 445/vias 17。`fixture.kind` 是 `derived-treatment`。
**不是 EDA GUI 填铜，也没有改原 fixture。**

## 快照里有什么（`pitfall-vaccine.snapshot.v1`）

- `nets`：网表 → `["C2.1", "U1.44", ...]`
- `noConnectPins`：从 `.esch2` 的 `ATTR NO_CONNECT=yes`（31 条）映射出来的 `U1.x` 列表；
  这些是设计上不连接（NC），**不是 DNP（不贴装）**
- `unconnectedPins`：真正未连接且非 NC 的引脚；真实 Rev2 上是 `[]`
- `pcb`：焊盘/走线/过孔/铺铜计数、`pcb.nets`、`pcb.pourDetails`
  （POUR/FILL 的 net/layer/name/多边形是否有效/顶点数）
- `drc`：`mode` / `skipped` / `score` / `errors` / `warnings` / `findings`
- `stats`：`pinCount=136`（兼容 `pins=136`）= `componentPins=96` + `powerFlagPins=40`；
  `componentPins` 里 65 已连网 + 31 NC；`pads=96`；`tracks=445`；`vias=17`；`pours=0`（真实最终工程）；
  `drcErrors=0`、`drcWarnings=1`、`drcScore=96`
- `sources`：工程文件与 design.json 的 SHA-256、使用的规则、`pourNet`
- `fixture`：证据来源；**每份快照都有**
- `contentHash`（由函数算出）不入快照，只用于忽略 sources/fixture 的电气内容哈希

真实最终工程：22 器件、13 网络、96 物理器件引脚、96 焊盘、445 走线、17 过孔、0 铺铜、
DRC **0 error / 1 warning（D006）/ 96 分**。D007 不再是警告——31 个 NC 已正确传给 DRC。
`node bin/vaccine.mjs snapshot --project fixtures/stm32f103-rev2/project --design fixtures/stm32f103-rev2/design.json`
可以重建 `03-no-pour/bad.snapshot.json`，测试断言逐字段 `deepEqual`。

## 哪些是实际输出、哪些是派生

- **实际 capture**：`03-no-pour/bad.snapshot.json` ← `fixtures/stm32f103-rev2/project/` 原样。
- **派生治疗（derived-treatment）**：`00-healthy.snapshot.json` 与三个 fixeds ←
  临时工程副本 `.epcb2` 末尾追加一条 GND POUR 记录（layer 2、SOLID、`[['R',20,20,2360,1460,0,0]]`）后
  重新 `captureSnapshot`。`fixture.treatment` 写明来源。
- **派生故障（derived-fault）**：01 的 bad 是临时副本删 10 条 3V3 LINE（`fixture.deletedLineIds` 10 个 id）；
  02 的 bad 是删全部 4 条 BOOT0 LINE。两者都重新 `captureSnapshot`，所以 `tracks/score/findings`
  自洽。01 的 D004 文本（16 pads / 11 groups）来自真实 DRC 重算，不是把历史文本塞进快照。
- **没有原始历史多版本**：19:14 的 D004 事故见
  `fixtures/.../incident-2026-12-23-1914.md` 的会话摘录（原 log 被覆盖；当时 tracks 339、vias 9），
  与 01 的回归副本不是同一个文件状态。

## 协议

- bad：`errorIds` 必须为空，目标疫苗在 `failIds`。**允许同时命中其它真实故障**
  （01/02 的 bad 还有真实 D006，所以 01 的 failIds 是 `[V001,V003]`、02 是 `[V002,V003]`、03 是 `[V003]`）。
- fixed：所有疫苗 PASS，没有 FAIL / ERROR。
- 误报控制放在健康对照和 21 项对抗单测里，而不是靠“坏快照只能有一支 FAIL”。

## 运行

```bash
node bin/vaccine.mjs test
node bin/vaccine.mjs test --case 01
node bin/vaccine.mjs check cases/01-3v3-open/bad.snapshot.json
node bin/vaccine.mjs check cases/00-healthy.snapshot.json
```

`node tests/run-tests.mjs`（21 项）验证以上数字；`node scripts/build-cases.mjs` 从真实 fixture
在临时目录重建所有快照（原 fixture 不变）。
