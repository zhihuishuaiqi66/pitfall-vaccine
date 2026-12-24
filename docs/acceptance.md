# 目标验收表 · 实测证据（2026-12-24，修复后）

环境：Windows / Node.js **v24.19.0** / 零 npm 第三方依赖。
本文件只记实际跑过的结果；未跑过的写「未验证」。

## 一、命令与输出节选

> 说明：下面输出均为程序 stdout 的节选；**退出码不在 stdout 里**，是另取 PowerShell 的
> `$LASTEXITCODE`，在代码块外单列。

### 1. 全量测试 `npm test`

`npm test` = `node tests/run-tests.mjs && node tests/model-eval.test.mjs`

```text
... 21 项单测逐项 PASS ...
21/21 tests passed
... 7 项本地 mock 测试逐项 PASS ...
7/7 model-eval mock tests passed
```

**实测退出码：0**。

单个命令等价：

```text
node tests/run-tests.mjs          -> 21/21 tests passed
node tests/model-eval.test.mjs    -> 7/7 model-eval mock tests passed
```

### 2. 三个病例的验收协议

```text
$ node bin/vaccine.mjs test
PASS  病例 01 · 3V3 未完全连通
      坏快照 [FAIL] FAIL V001, V003 · ERROR (无)
      好快照 [PASS] FAIL (无) · ERROR (无)
PASS  病例 02 · BOOT0 未完全连通（铜断开）
      坏快照 [FAIL] FAIL V002, V003 · ERROR (无)
      好快照 [PASS] FAIL (无) · ERROR (无)
PASS  病例 03 · GND 无铺铜
      坏快照 [FAIL] FAIL V003 · ERROR (无)
      好快照 [PASS] FAIL (无) · ERROR (无)

3/3 个病例通过「坏 FAIL → 修复 PASS」协议
```

**实测退出码：0**。

### 3. 单份快照的接种输出（节选）

`node bin/vaccine.mjs check cases/01-3v3-open/bad.snapshot.json`

```text
踩坑疫苗 · 接种结果：FAIL
快照 STM32F103_MinSystem_Rev2 · 4d683a3c7d2f
  [FAIL] V001 3V3 电源网络必须全连通
         3V3 不是一张连通的铜网：net "3V3" is not fully routed (16 pads in 11 disconnected groups)
         - D004 net "3V3" is not fully routed (16 pads in 11 disconnected groups)（pads=16）
  [PASS] V002 BOOT0 不得悬空（须有接地电阻）
  [FAIL] V003 GND 必须有铺铜
         no copper pour on the board (expected a ground plane)
         - D006 no copper pour on the board (expected a ground plane)
合计：1 通过，2 命中，0 异常
```

**实测退出码：1**。

`node bin/vaccine.mjs check cases/00-healthy.snapshot.json`

```text
踩坑疫苗 · 接种结果：PASS
快照 STM32F103_MinSystem_Rev2 · 05ffd567864c
  [PASS] V001 3V3 电源网络必须全连通
  [PASS] V002 BOOT0 不得悬空（须有接地电阻）
  [PASS] V003 GND 必须有铺铜
         GND 铺铜对象存在（1 条有效多边形，pours=1），DRC 没有 D006
合计：3 通过，0 命中，0 异常
```

**实测退出码：0**。

### 4. Windows 换行符干净 clone 复测

在提交 `af67712`（包含全部修复代码/测试/快照）上执行：

```powershell
git -c core.autocrlf=true  clone --no-local D:\pitfall-vaccine <$env:TEMP 下的临时目录>
git -c core.autocrlf=false clone --no-local D:\pitfall-vaccine <$env:TEMP 下的临时目录>
```

两个 clone 均成功，并在各自目录里运行：

| 干净 clone | clone 退出码 | `node tests/run-tests.mjs` | `node bin/vaccine.mjs test` | `node tests/model-eval.test.mjs` | 设计文件里 CR 字节 |
|---|---:|---|---|---|---:|
| `core.autocrlf=true` | 0 | 21/21，退出码 0 | 3/3，退出码 0 | 7/7，退出码 0 | 0 |
| `core.autocrlf=false` | 0 | 21/21，退出码 0 | 3/3，退出码 0 | 7/7，退出码 0 | 0 |

`git check-attr text -- fixtures/stm32f103-rev2/design.json fixtures/stm32f103-rev2/project/pcb/PCB1.epcb2`
在两个 clone 中均返回 `text: unset`（`.gitattributes` 的 `* -text`），所以 Git 不改写换行符。
两个 `$env:TEMP` 临时目录在测试后已删除。

### 5. 多模型验证（当前 prompt / 当前快照，真实重跑）

本机 `http://127.0.0.1:8790/health` 返回 `200 opencode-go bridge ok`，`/v1/models` 同时列出
`deepseek-v4.1-flash` 与 `kimi-k3` 后，运行：

```text
node scripts/model-eval.mjs --models deepseek-v4.1-flash,kimi-k3
archived stale summary.json -> archive/2026-12-24T05-14-26-571Z/summary.json
archived stale deepseek-v4.1-flash.json -> archive/2026-12-24T05-14-06-447Z/deepseek-v4.1-flash.json
archived stale kimi-k3.json -> archive/2026-12-24T05-14-16-442Z/kimi-k3.json
PASS deepseek-v4.1-flash · 01 3V3-open FAIL V001,V003 (2234ms)
PASS deepseek-v4.1-flash · 02 BOOT0-floating FAIL V002,V003 (3174ms)
PASS deepseek-v4.1-flash · 03 no-pour FAIL V003 (2150ms)
PASS deepseek-v4.1-flash · 00 healthy-control PASS - (3400ms)
PASS kimi-k3 · 01 3V3-open FAIL V001,V003 (5667ms)
PASS kimi-k3 · 02 BOOT0-floating FAIL V002,V003 (5715ms)
PASS kimi-k3 · 03 no-pour FAIL V003 (3679ms)
PASS kimi-k3 · 00 healthy-control PASS - (2826ms)
```

**实测退出码：0**。

| 项目 | 实测值 |
|---|---|
| prompt | `prompts/review-v1.md`，sha256 `52deb26947a355b3c8e287fabecac6d461aa917df2acfbbffdee7518dd8874ce` |
| 证据里 `promptSha256` | 两家都等于上述值（匹配） |
| 实跑时 `gitCommit` / `gitDirty` | `af67712bab95957799419cfd8f6e30cfdeefcec5` / `false` |
| DeepSeek | 4/4；`response.responseModel = deepseek-v4.1-flash`；各 reason 长度 109 / 73 / 77 / 100 |
| Kimi | 4/4；`response.responseModel = kimi-k3`；各 reason 长度 68 / 65 / 63 / 89 |
| `modelMismatch` | 8 个 case 全为 `false`；8 个 `parseError` 全为 `null` |
| 输入绑定 | 每个 record 有 4 个 `snapshotSha256` / `snapshotContentHash` / `snapshotFileSha256`、3 个 `guardHashes` |
| 旧证据 | 旧 prompt `e70f91b3…` 的 DeepSeek / Kimi / summary 已由脚本归档到 `evidence/model-runs/archive/`，未手工改写 |

**评分逻辑**：`model-eval.mjs` 先对每份快照实际运行 `checkSnapshot`（真实 guard 文件）得到
`engine={overall, failedIds}`，并与声明期望核对；声明不一致就退出 2，不调用模型。模型答案的
`overall` 与排序后的 `hits` 必须与 engine 完全一致。`parseAnswer` 强制：
`overall∈{PASS,FAIL}`、`hits` 只含合法疫苗 ID、无重复、升序、与 `overall` 自洽、`reason` 非空字符串且
`reason.length<=120`。`raw.model` 存在且与请求 `model` 不同时，记 `modelMismatch:true` 且该 case `ok:false`。

**本地 mock 测试**（`tests/model-eval.test.mjs`，7/7，全在临时目录，不调用真实模型）：

| mock 场景 | 断言 |
|---|---|
| 正常 JSON（4/4 正确） | 退出 0；`gitCommit`/`promptSha256`/`snapshotSha256`/`guardHashes` 都写入；`parsed` 与 engine、声明对齐 |
| markdown 围栏 JSON；reason 恰好 120 字符 | 退出 0；围栏可剥离；边界长度通过 |
| 空 reason / 121 字 reason | 退出 1；该 case `parsed=null`，`parseError` 写明 non-empty / <=120，其余 3 个通过 |
| 少报 hits（01 只回 V001，漏 V003） | 退出 1；`parseError=null`、`ok=false`，engine 仍是确定性引擎的 `[V001,V003]` |
| 未知 vaccine id（V999） | 退出 1；`parseError` 写 unknown hit |
| 响应 `model=other-model-v0` | 退出 1；`modelMismatch=true`、该 case `ok=false`，stdout 有 `MODEL MISMATCH` |
| 先后单跑 mock-a、mock-b | 两次退出 0；`summary.json` 按 model 合并保留两家 |
| 旧 prompt/旧时间戳记录 | 自动移到 `archive/2026-01-02T03-04-05-000Z/` 等旧时间戳目录，再写新记录 |

### 6. 真实工程算出来的事实（重构后的口径）

`cases/03-no-pour/bad.snapshot.json` 是 `fixtures/stm32f103-rev2/project` 的原样 capture
（`node tests/run-tests.mjs` 第 1 项断言重新 capture 与该文件 `deepEqual`）：

| 指标 | 数值 |
|---|--- |
| 器件 / 网络 | 22 / 13 |
| `stats.pinCount`（兼容旧 `stats.pins`） | 136 |
| `componentPins` / `powerFlagPins` | 96 / 40（96+40=136） |
| 物理器件引脚构成 | 65 已连网 + 31 NO_CONNECT = 96，对应 96 个 PCB 焊盘 |
| `noConnectPins` | 31 个（U1.3, U1.4, U1.10 …，来自 31 条 `ATTR NO_CONNECT=yes`） |
| `unconnectedPins` | 0 |
| PCB 焊盘 / 走线 / 过孔 / 铺铜 | 96 / 445 / 17 / 0 |
| `pcb.pourDetails` | `[]` |
| DRC | 0 error / 1 warning（仅 D006）/ score 96 |
| `drc.skipped` | `[]`（`runDrc` 显式 `placedOnly:false`、`noConnect` 已传） |
| `nets["3V3"]` | 16 pins |
| `nets.BOOT0` / `pcb.nets.BOOT0` | 均含 `R2.1`、`U1.44`；`R2.2` 在 GND；无公共节点 |
| `fixture` | `{"kind":"actual-capture"}` |

**D007 说明**：原 vendored netlist 不识别 `NO_CONNECT`，曾把这些脚当未连接并让 DRC 报 D007。
现在 `lib/snapshot.mjs` 的 `readNoConnectPins` 解析 `.esch2` 的 NO_CONNECT ATTR，经
`parentId=<componentId>-<pinElementId>` → 对应 Symbol 文档 `Pin Number` 映射成位号脚号；
`noConnectPins` 31 个、`unconnectedPins` 0 个，`runDrc` 收到 `noConnect` 后不再报 D007。
**NO_CONNECT 不是 DNP（不贴装器件）**，只是设计上不连接。最终 DRC 统计与 `build.log` 最终构建
（0 error / 1 warning）一致。

### 7. 对抗样本 / 回归单测（21/21）

`node tests/run-tests.mjs` 实际覆盖并全部 PASS：

- 真实 capture deepEqual、31 个 NC 映射、136=96+40 口径、`unconnectedPins=[]`、fixture 字段；
- 3 病例独立 `fixed.snapshot.json`、`00-healthy.sha256.txt` 是**文件字节 SHA-256**；
- `contentHash` 排除 `sources`/`fixture` 元数据而 `snapshotHash` 不排除；
- case 协议：01 bad failIds `[V001,V003]`、02 `[V002,V003]`、03 `[V003]`，errorIds 为空，fixed 全 PASS；
- 抛异常的 guard → status `ERROR`、`overall=ERROR`、`errorIds=['X999']`、不在 `failIds`；
  `runCases` 判不过；CLI `check` 与 `test` 遇 ERROR 的退出码都是 **2**；
- **V001**：`pcb.tracks` = 0 / -1 / 1.5 / '445' / null / undefined 全 FAIL；`drc.skipped=['D004']` FAIL；
  有 `f.net='GND'` 且 msg 提到 3V3 → PASS；`f.net='3V3A'` 且 msg 有 "3V3" → PASS；无 f.net 时用 msg
  精确解析 3V3 → FAIL；3V3A msg → PASS；
- **V001 端到端**：复制 fixture 到临时目录、删掉全部 **445 条 LINE**（tracks=0）→ `captureSnapshot`
  → `checkSnapshot(guard V001)` 必 FAIL；临时目录删除；
- **V002**：R1 上拉到 3V3（R1.1 在 3V3）+ R2 下拉到 GND 并存 → PASS（遍历候选，不被 R1 带偏）；
  `R2.1` 同时在 BOOT0/GND 而 `R2.2` 不在 GND → FAIL（含“短路”）；BOOT0 全部节点也在 GND → FAIL；
  `R2.2` 离开 GND → FAIL；`config.boot0Pin='U3.5'` 未接入 → FAIL，接入后 → PASS；
  `pcb.nets.BOOT0` 缺 U1.44 → FAIL；真实 case02 的 D004 BOOT0 → FAIL；
- **V003**：真实 D006 → FAIL，healthy → PASS；`pours` = 0 / -1 / null / undefined / '1' / 1.5 全 FAIL；
  pours=1 但只有 `3V3` pour → FAIL 且 summary 不声称 GND 铺铜存在；`hasValidPolygon=false` → FAIL；
  `pourDetails=[]` → FAIL。

### 8. `lceda-pro doctor` 的原始回执

`evidence/lceda-doctor.json` 记录：命令 `lceda-pro doctor`、解析出的 exe `E:\lceda-pro-v4\lceda-pro.exe`、
开始 `2026-12-24T09:45:57.830Z`、结束 `2026-12-24T09:45:58.416Z`、`exitCode:0`、原始 stdout、stderr 空。
stdout 原文：

```text
{"ok":true,"value":{"endpoint":"JLCEDAPro505af9f5","connected":false,"bridgeVersion":null,"versionMatch":null,"resultChannel":null},"logs":[],"durationMs":88}
```

`connected:false` 表示当时没有 editor bridge 连接，不是命令失败；`ok:true`、退出码 0。2026-12-23
报名前那次 `connected:true / versionMatch:true` 是当时观察，但**原始回执未存档**，这里不作为文件证据。

### 9. 数据来源与边界（重构后）

- **03 bad = 实际 capture**（原样 fixture；`fixture.kind=actual-capture`）。
- **healthy / 各 fixed = 临时工程副本追加 1 条 GND POUR 记录后重 capture**：
  `fixture.kind=derived-treatment`，`treatment` 写明 layer 2、SOLID、R 矩形 path；不是 EDA GUI 填铜。
  得到 `pours=1`、`pcb.pourDetails[0] = {kind:'POUR',net:'GND',layer:2,...,hasValidPolygon:true,pointCount:4}`、
  DRC 0 error/0 warning/100 分、tracks 445/vias 17。
- **01 bad = 临时副本删 10 条 3V3 LINE**（`fixture.kind=derived-fault`，`fixture.deletedLineIds` 有 10 个 id）：
  tracks 435、vias 17、pours 0、1 error D004 (3V3, 16 pads/11 groups) + 1 warning D006、score 84。
- **02 bad = 临时副本删 4 条 BOOT0 LINE**：tracks 441、vias 17、pours 0、1 error D004 (BOOT0, 2 pads/2 groups)
  + 1 warning D006、score 84；`nets.BOOT0` 与 `pcb.nets.BOOT0` 都仍是 `R2.1, U1.44`。
- 历史 19:14 事故（tracks 339、vias 9、D004 16/11、score 84）的记录是
  `fixtures/stm32f103-rev2/incident-2026-12-23-1914.md` 的**会话摘录**，原 `build.log` 已被最终版覆盖；
  与 01 回归副本不是同一文件状态（01 的 tracks=435）。
- `scripts/build-cases.mjs` 顶部注释也已按上述来源写，并生成每病例独立的 `fixed.snapshot.json`。
- `00-healthy.sha256.txt` 已恢复为标准文件字节 SHA-256，格式可给 `sha256sum -c` 用（测试也直接核对）。

## 二、逐项验收

| 编号 | 立项目标 | 验收命令/证据 | 结果 |
|---|---|---|---|
| G1 | 用真实 `.eprj3`、真实 DRC，不走假数据 | `node tests/run-tests.mjs` 第 1、2 项；`cases/03.../bad.snapshot.json` 从头重算 deepEqual | ✅ |
| G2 | 至少 3 个可运行案例 | `node bin/vaccine.mjs test`；`cases/01` `02` `03` | ✅ 3/3 |
| G3 | 坏 FAIL → 修复 PASS | `runCases()`：目标在 `bad.failIds`、`errorIds=[]`、`fixed.overall=PASS` | ✅ |
| G4 | 误报控制 | 健康对照全 PASS；V001 GND/3V3A 负样本；V002 上拉+下拉并存；V003 非 GND pour 等 | ✅ 21/21 |
| G5 | 判卷不靠模型 | `check` / `tests/run-tests.mjs` 不调用 fetch/LLM | ✅ |
| G6 | 多模型验证 | 新 prompt 下 DeepSeek 4/4、Kimi 4/4；证据绑定 prompt/snapshot/guard/git；mock 测试 7/7 | ✅ 2 家 |
| G7 | 可运行、可换机 | Node ≥20，无 npm 依赖；`npm test` 28/28；两种 autocrlf 干净 clone 都通过 | ✅ |
| G8 | 数据来源如实 | `fixture` 字段、`fixtureNote`、case.md、本文件第 9 节 | ✅ |
| G9 | 不自动改板/布线/改原工程 | `snapshot`/`check` 只读；没有写 EDA 的代码 | ✅ |
| G10 | 中文 README + 验收表 + 演示视频 | README + 本文件 + 视频待录 | 🟡 视频待补 |
| — | 模型只填实际用过的两家 | 报名表 DeepSeek、Kimi；本地证据一致 | ✅ |

## 三、未验证 / 不在本验收内

- 未用 `lceda-pro invoke` 做 live capture（本版接入走官方允许的 `.eprj3` 离线路径）。
- 未在 EDA 客户端里为健康对照真正填铜；healthy/fixed 是临时副本加一条 POUR 记录后 capture 的
  `derived-treatment`；`lceda-pro doctor` 当前回执是 `connected:false`。
- 未多页/多 PCB 实测；未测 EDA 4.1.128 之外版本；未贴片/上电/实物验证。
- 未做自动修复、自动布线、SPICE、EMC/热仿真。
- 多模型验证只证明“给定三支已入库疫苗条件和快照摘要，模型能按契约输出 overall/hits/reason 并与
  引擎对齐”；不等于模型能自动归纳任意新护栏。
- GitHub 公开仓库、演示视频、提交作品：**待补**。
