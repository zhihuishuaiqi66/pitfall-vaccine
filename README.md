# 踩坑疫苗 · 把 AI 画板的翻车教训变成可执行护栏

> **#嘉立创EDA AI生态热身赛** ｜ AI Agent 赛道

一句话：**把一次真实翻车的现象、日志和工程快照，复盘成一条能运行的护栏；每条护栏必须经过「坏板 FAIL、修好板 PASS」双测，才能入库。**

AI 负责复盘（把现象归因成规则），确定性脚本负责判卷。它不是又一个 DRC 报告，也不是一份静态的规则清单：
每一次翻车都会留下一个**可回归、带证据、跨模型可复验**的「疫苗」。

---

## 现在就能跑（零依赖，Node.js ≥ 20）

```bash
git clone <上传 GitHub 后填入仓库地址>     # 尚未上传；本地就是 D:\pitfall-vaccine
cd pitfall-vaccine
node --version                            # v20 或更高（本机 v24.19.0）
npm test                                  # 21/21 单元测试 + 7/7 模型评测 mock 测试
node bin/vaccine.mjs test                 # 3/3 个病例通过「坏 FAIL → 修复 PASS」协议
```

实际输出（节选）：

```text
21/21 tests passed
7/7 model-eval mock tests passed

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

`npm test` 同时包含一个纯本地 HTTP mock 对 `scripts/model-eval.mjs` 的测试（不开网络、不调用任何付费模型）。

本仓库有 [`.gitattributes`](.gitattributes)：`* -text`，Git 不改写任何文件的换行符。因此 Windows
默认 `core.autocrlf=true` 的干净 clone 与 `core.autocrlf=false` 的干净 clone 都会得到逐字节相同的
工程原文和快照（快照对源文件做 SHA-256）。两种干净 clone 的实测记录见
[`docs/acceptance.md`](docs/acceptance.md)。

`check` 的退出码：全过 `0` / 有 FAIL `1` / 有护栏 ERROR `2`。`test` 同样 0、1、2。

---

## 三个可运行案例（都从同一个真实 Rev2 工程派生，重新 capture）

基础工程是我在 2026-12-23 用 AI 经过嘉立创EDA专业版 CLI 做的 **STM32F103 最小系统 Rev2**：
**22 个器件 / 13 个网络 / 96 个物理器件引脚（65 已连网 + 31 NC）+ 40 个电源符号引脚 / 96 个焊盘 / 445 条走线 / 17 个过孔**。
真实工程原样在 [`fixtures/stm32f103-rev2/`](fixtures/stm32f103-rev2/)。

| 病例 | 本仓库 bad 快照里重新算出的症状 | 疫苗 | bad 怎么来 | fixed |
|---|---|---|---|---|
| [01 3V3 未完全连通](cases/01-3v3-open/case.md) | `D004 net "3V3" is not fully routed (16 pads in 11 disconnected groups)`；同时有 D006；tracks 435、vias 17、score 84（1 error，1 warning） | **V001** 3V3 电源网络必须全连通 | 临时副本删 10 条 3V3 走线后重 capture（`derived-fault`） | `fixed.snapshot.json` |
| [02 BOOT0 未完全连通](cases/02-boot0-floating/case.md) | `D004 net "BOOT0" is not fully routed (2 pads in 2 disconnected groups)`；同时有 D006；tracks 441、vias 17、score 84 | **V002** BOOT0 不得悬空（须有接地电阻） | 临时副本删全部 4 条 BOOT0 走线后重 capture（`derived-fault`）；网表看着仍连接，铜上断开 | `fixed.snapshot.json` |
| [03 GND 无铺铜](cases/03-no-pour/case.md) | 实际最终工程原样：D006 `no copper pour on the board`；`pours=0`、`pourDetails=[]`；tracks 445、vias 17、0 error / 1 warning / 96 分 | **V003** GND 必须有铺铜 | **实际 capture**（`actual-capture`） | `fixed.snapshot.json`（`derived-treatment`） |

每个病例目录都有自己的 `bad.snapshot.json` 和 `fixed.snapshot.json`，`case.json` 的 `fixed` 不再指向
共享路径；`cases/00-healthy.snapshot.json` 是全局健康对照（与各病例的 fixed 内容相同）。

**数据来源，如实说：**

- **03 bad 是实际工程的原样 capture**（`fixture.kind = actual-capture`）。
- **01 bad**：`scripts/build-cases.mjs` 在系统临时目录复制工程，删掉 10 条 `netName=3V3` 的 LINE 记录
  （id 写在 `bad.snapshot.json > fixture.deletedLineIds`），重算得到真正的 D004 16 pads / 11 groups；
  tracks 445→435。**不再是把一段 D004 文本塞进健康快照。** 19:14 的历史事故是另一份被覆盖的构建
  日志摘录（当时 tracks 339、vias 9），见
  [`fixtures/stm32f103-rev2/incident-2026-12-23-1914.md`](fixtures/stm32f103-rev2/incident-2026-12-23-1914.md)。
- **02 bad**：临时副本删掉全部 4 条 BOOT0 LINE 后重 capture。`nets.BOOT0` 与 `pcb.nets.BOOT0`
  仍然是 `R2.1, U1.44`（旧 V002 只看网表会误判 PASS），但 DRC 真实报 D004 BOOT0；新 V002 会看铜连通。
- **healthy / 所有 fixed**：在临时副本的 `.epcb2` 末尾追加一条 GND POUR 记录（layer 2，SOLID，
  矩形 path，4 个有效顶点）后重新 `captureSnapshot` → `pours=1`、`pourDetails` 有 1 条 GND 有效多边形、
  tracks 445、vias 17、DRC 0 error / 0 warning / score 100。这是 `derived-treatment`（派生处理），
  **不是 EDA GUI 填铜**，没有改原 fixture。
- **每份快照都有 `fixture` 字段**；数值请直接看每个 `*.snapshot.json` 的 `stats`、`drc`、`pcb.pourDetails`。

---

## 它是怎么工作的

```text
真实 .eprj3 文件夹工程
        │  vaccine snapshot（离线：网表 + NO_CONNECT 解析 + PCB 网表 + DRC）
        ▼
snapshot.json  — 事实：nets / noConnectPins / unconnectedPins / pcb / drc.findings
        │  复盘 Agent：只根据快照事实，说清「现象 → 根因 → 证据 → 怎么验证」
        ▼
一条疫苗护栏 guards/Vxxx-*.mjs（读快照，返回 PASS/FAIL + 证据）
        │  双测：bad 的目标疫苗必须 FAIL、且没有任何护栏 ERROR；
        │        fixed/健康对照必须全 PASS。bad 可同时命中其它真实故障。
        ▼
入库 → 新工程/改版前 `vaccine check` = 接种
```

**已入库的三支疫苗**（实际文件名）

| ID | 实际文件 | 判定依据 | 对应病例 |
|---|---|---|---|
| `V001` | [`guards/V001-3v3-fully-connected.mjs`](guards/V001-3v3-fully-connected.mjs) | `pcb.tracks` 非正整数或 `drc.skipped` 含 D004 → 保护性 FAIL；`code=D004` 的 net 严格等于 `3V3`（有 `f.net` 用字段，无 `f.net` 才精确解析 msg；`3V3A` 不算）→ FAIL | 01 |
| `V002` | [`guards/V002-boot0-not-floating.mjs`](guards/V002-boot0-not-floating.mjs) | 配置的 BOOT0 脚（默认 `U1.44`，可用 `snapshot.config.boot0Pin` 覆盖）在 BOOT0；BOOT0∩GND 为空；**遍历所有** `R` 候选，至少一颗的两个**不同**引脚分别接 BOOT0 与 GND；若 `pcb.nets` 存在则核查 PCB 侧关键焊盘；D004 BOOT0 或 skipped D004 → FAIL | 02 |
| `V003` | [`guards/V003-gnd-pour-required.mjs`](guards/V003-gnd-pour-required.mjs) | 有 D006 → FAIL；`pcb.pours` 必须是正整数（`0/-1/null/undefined/小数/字符串` 都 FAIL）；`pcb.pourDetails` 可用时必须有 `net=GND` 且 `hasValidPolygon=true` 的对象（pours>0 但全是其它网络也 FAIL）；pourDetails 不可用时 summary 明说未核对网络 | 03 |

**错误处理**：护栏抛异常 → `status='ERROR'`，`overall='ERROR'`，`errorIds` 单列，**不计入 `failIds`**；
case 协议要求 `errorIds` 为空。`check`/`test` 存在 ERROR 时退出码 `2`，普通 FAIL 为 `1`。
bad 快照允许同时命中多个真实故障（01/02 的 bad 本来就还有 D006，因此 failIds 分别是 `[V001,V003]`、
`[V002,V003]`）；误报控制靠健康对照和 20 个左右负样本单测，而不是禁止 bad 上的其它真实命中。

**与常见工具的不同**

- 不是固定规则包：每条护栏带 `learnedFrom`、来自一次具体的翻车，并有 bad/fixed 两个可跑快照。
- 不是让模型“自由发挥”：模型只做复盘判断；`check` 的判卷是纯函数，不调用模型，重复运行结果一致。
- 不是只报错：`check` 输出每支护栏的 PASS/FAIL、原因、证据（D004 原文、具体引脚、计数），FAIL 退出码 1。
- 不做自动改板、不使用自动布线、不原地修改工程；`snapshot` / `check` 都只读。

---

## 多模型验证（同一版本、同一组快照、同一提示词）

2026-12-24 17:47（Asia/Shanghai）通过本机 OpenAI 兼容桥（默认 `http://127.0.0.1:8790/v1/chat/completions`）
真实重跑了 DeepSeek 与 Kimi。两家都看到同一组 **21/21 测试通过后的** 4 份快照摘要、同一个
[`prompts/review-v1.md`](prompts/review-v1.md)（sha256 `52deb26947a355b3c8e287fabecac6d461aa917df2acfbbffdee7518dd8874ce`），
输出 `{"overall","hits","reason"}` 后与**确定性引擎实际运行结果**逐项比对。

| 厂商 | 响应里的 `model` | 病例 01 | 02 | 03 | 健康对照 | 汇总 |
|---|---|---|---|---|---|---|
| DeepSeek | `deepseek-v4.1-flash` | FAIL `V001,V003` | FAIL `V002,V003` | FAIL `V003` | PASS | **4/4** |
| Moonshot AI（Kimi） | `kimi-k3` | FAIL `V001,V003` | FAIL `V002,V003` | FAIL `V003` | PASS | **4/4** |

记录（每次请求的原始 `content`、`responseModel`、耗时、`usage`、`parsed`、`parseError`、`modelMismatch`、引擎答案）：
[`evidence/model-runs/deepseek-v4.1-flash.json`](evidence/model-runs/deepseek-v4.1-flash.json)、
[`evidence/model-runs/kimi-k3.json`](evidence/model-runs/kimi-k3.json)、
[`evidence/model-runs/summary.json`](evidence/model-runs/summary.json)。

证据绑定：

- 每条记录带 `gitCommit`（实跑时 `af67712…`，当时 `gitDirty:false`）、`promptSha256`、
  每个病例的 `snapshotSha256` / `snapshotContentHash` / `snapshotFileSha256`、3 个
  guard 文件的 `guardHashes`。
- 每条 `ok` 要求：JSON 合法、`hits` 已排序且无重复、全部是合法疫苗 ID、`overall` 与 `hits` 自洽、
  `reason` 非空且 `reason.length <= 120`、响应 `raw.model` 与请求 `model` 一致、与引擎的
  `overall` + `failIds` 完全对齐。
- 旧 prompt/旧快照的原始 DeepSeek/Kimi 4/4 记录被脚本自动移到
  `evidence/model-runs/archive/2026-12-24T05-14-…Z/`；新证据的 promptSha256 与当前 prompt 一致。
- `scripts/model-eval.mjs` 的本地 mock HTTP 测试覆盖：正常 JSON、markdown 围栏 JSON、空 reason、
  121 字 reason、错 hits、未知 id、响应 model 不一致、summary 按 model 合并、旧记录归档。
  这些测试**不调用真实模型**，输出只写临时目录。

模型只用于「复盘 / 判断哪支疫苗命中」；判卷与回归测试永远是确定性脚本。
**只声称实际跑通的这两家厂商**，没有把没用过的模型写进结果。这个验证不等于“模型能自动写出新护栏”。

---

## EDA 接入方式（诚实说明）

- **实际接入：`.eprj3` 文件夹工程离线读取**。使用 vendored 的 MIT 开源
  [`easyeda-eprj3-skill`](vendor/easyeda-eprj3-skill/) v2.2.13（commit `93c2598e…`）
  的 `netlist.js` / `drc.js` / `eprj3.js`，从真实工程文件算出：
  - **NC 不再当孤儿**：在 `.esch2` 的 SCH_PAGE 里解析 31 条 `ATTR key=NO_CONNECT value=yes`，
    通过 `parentId = <componentId>-<pinElementId>` → 该元件 Symbol 文档的 `Pin Number` 映射成
    `U1.3, U1.4, …`。得到 `noConnectPins` 31 个、`unconnectedPins` **0** 个；把 `noConnect` 集合传给
    `runDrc`，并在 `drc` 保留上游 `skipped` 数组。`NO_CONNECT` 是“设计上不连接”，不是 DNP（不贴装）。
  - **引脚口径**：`stats.pinCount = 136`（兼容旧字段 `stats.pins=136`）= `componentPins=96`
    （物理器件引脚，65 已连网 + 31 NC）+ `powerFlagPins=40`（电源符号的引脚）。96 个物理器件引脚 = 96 个 PCB 焊盘。
  - **DRC**：`runDrc(..., { placedOnly: false, noConnect })`，显式关闭 placed-only 以免 D004/D006 被静默跳过。
    真实最终工程是 **0 error / 1 warning（D006）/ score 96**，与 `build.log` 的最终构建统计一致；
    之前的 D007 是缺传 `noConnect` 造成的假警告，已修复。
  - **铺铜细节**：`pcb.pourDetails` 从 `.epcb2` 主 PCB 文档的 POUR 记录提取 `net / layer / name / pourType /
    hasValidPolygon / pointCount`，并记录带 `netName` 的 FILL 铜几何。真实 Rev2 是 `[]`；健康副本有 1 条
    GND POUR（4 个有效顶点）。
- `vaccine snapshot --project ... --design ...` 可以重建
  `cases/03-no-pour/bad.snapshot.json`（测试断言 `deepEqual`）。
- **本机 `lceda-pro doctor` 的原始回执已存档**：[`evidence/lceda-doctor.json`](evidence/lceda-doctor.json)。
  2026-12-24 09:45:57.830Z–09:45:58.416Z（UTC）只读运行 `lceda-pro doctor`，退出码 0，
  stdout `{"ok":true,"value":{"endpoint":"JLCEDAPro505af9f5","connected":false,"bridgeVersion":null,
  "versionMatch":null,"resultChannel":null},"logs":[],"durationMs":88}`，stderr 空。`connected:false`
  表示当时没有已连接的编辑器桥，不是命令失败。2026-12-23 报名前曾观察到 `connected:true、versionMatch:true`，
  但**原始回执未存档**，不作为文件证据。
- **未实现 / 边界**：本版不通过 `lceda-pro invoke` 做 live capture，也没有写 EDA 的自动修复/自动布线。
  只读快照路径满足赛事“接入 CLI **或** `.eprj3`”的要求；live 采集列入 roadmap。

---

## 目标验收表（对照立项目标）

| 编号 | 立项目标 | 怎么验收 | 结果 |
|---|---|---|---|
| G1 | 读真实 `.eprj3`，不是假数据 | `node tests/run-tests.mjs`「重新 capture == 已提交快照」；22 器件 / 96 物理引脚 / 445 走线等 | ✅ PASS |
| G2 | 至少 3 个可运行案例 | `node bin/vaccine.mjs test`：01/02/03 各一个 | ✅ 3/3 |
| G3 | 坏板 FAIL → 修复 PASS | 坏快照的目标疫苗必须在 `failIds`、`errorIds=[]`；fixed 三支全 PASS | ✅ PASS |
| G4 | 误报控制 | 健康对照全 PASS；V001 的 GND / 3V3A 负样本、V002 的 R1 上拉 + R2 下拉、V003 的非法 pours / 非 GND pour 等单测 | ✅ 21/21 |
| G5 | 判卷不靠模型 | `check` 与 `tests/run-tests.mjs` 全程不调用模型/网络 | ✅ PASS |
| G6 | 同版本同案例多模型验证 | 同一 prompt + 4 快照 + 同一 guard 源（guardHashes），DeepSeek 4/4、Kimi 4/4，证据绑定 `gitCommit=af67712…`、`gitDirty:false` | ✅ PASS |
| G7 | 可运行、可回归、可换机 | 零 npm 第三方依赖；Node ≥20；`npm test` 28/28；Windows `core.autocrlf=true/false` 两个干净 clone 均复测通过；`--json`/退出码 0/1/2 | ✅ 28/28 |
| G8 | 真实翻车来源有交代 | `fixture` 字段、`fixtureNote`、case.md、`cases/README.md`；派生快照标 `derived-fault` / `derived-treatment` | ✅ PASS |
| G9 | 不自动改板、不自动布线、不改原工程 | `snapshot` / `check` 只读；没有写 EDA 的代码 | ✅ 设计边界 |
| G10 | 中文 README、目标验收表、演示视频 | README + 本表 + [`docs/acceptance.md`](docs/acceptance.md)；视频待录 | 🟡 视频待补 |

更细的逐项证据、命令输出与换行 clone 结果见 [`docs/acceptance.md`](docs/acceptance.md)。

---

## 已知限制 / 未验证（不藏）

- **DRC 口径**：离线 DRC 是 `easyeda-eprj3-skill` 的 vendored 实现 2.2.13，不是官方 EDA 客户端
  DRC 的逐字节复制。规则来自 `design.json` 的 `pcb.rules`。能查 D004/D006 等，但不是完整
  DFM/EMC/信号完整性验证。`D007` 假警告已修；当前真实坏状态只命中 D006。
- **多页 / 多 PCB**：本版合并所有 schematic sheet 的网表与 NO_CONNECT，但只对 `all.pcb[0]` 做 DRC；
  多板工程需扩展。
- **健康参考是派生处理**：`00-healthy.snapshot.json` 及各 `fixed.snapshot.json` 来自“临时工程副本追加一条
  GND POUR 记录后重新 capture”，`fixture.kind=derived-treatment`；**没有声称已经在 EDA 客户端里实际填铜**。
- **01 / 02 bad 是派生故障**：它们从最终真实工程副本删 3V3 / BOOT0 的走线后**真实重算 DRC**，
  不是 19:14 原始 `.eprj3` 的另一个历史存档；历史 D004 只有会话摘录。
- **3 支疫苗**是起步清单，不代表全板正确。未接的 MCU 引脚中，31 个有 `NO_CONNECT=yes`；
  不算 DNP（那是“不贴装”），只是设计上不连接。
- **多模型验证的范围**：验证的是“给定已入库疫苗条件 + 快照摘要，模型能否正确给出 overall/hits/reason”；
  ≠ 任意模型都能自动写出一条新护栏。新护栏由宿主 Agent 按 [`SKILL.md`](SKILL.md) 编写、按双测验收。
- **没有做**：EDA 图形插件、SPICE、EMC/热仿真、自动改板、自动布线、在 EDA 里真铺铜、`lceda-pro invoke` live capture。
- **待补赛事材料**：GitHub 公开仓库还没上传、演示视频还没录、作品还没提交。

---

## 仓库地图

```text
bin/vaccine.mjs                 CLI：snapshot / check / test / list / case
lib/snapshot.mjs                 .eprj3 → snapshot（只读；NO_CONNECT、pourDetails、contentHash）
lib/guards.mjs                  护栏加载、判卷、PASS/FAIL/ERROR 与 failIds/errorIds
lib/cases.mjs                   坏→好协议（允许坏快照有其它真实命中，禁止 ERROR）
guards/V001-3v3-fully-connected.mjs
guards/V002-boot0-not-floating.mjs
guards/V003-gnd-pour-required.mjs
cases/                          3 个病例（各自 bad/fixed）+ case.json/case.md
cases/00-healthy.snapshot.json  全局健康对照（derived-treatment）
fixtures/stm32f103-rev2/        真实 STM32F103 Rev2 工程 + design.json + build.log + 历史摘录
prompts/review-v1.md            多模型验证用的同一提示词（当前 sha256 52deb269…）
evidence/model-runs/            DeepSeek / Kimi 新实测 + summary + archive/ 旧 prompt 证据
evidence/lceda-doctor.json      2026-12-24 实际只读 doctor 原始 stdout/stderr/退出码
tests/run-tests.mjs             21 项核心与对抗单测
tests/model-eval.test.mjs       7 项本地 mock HTTP 测试（不调真实模型）
scripts/build-cases.mjs         从真实 capture 确定性重建 bad/fixed
scripts/model-eval.mjs          与确定性引擎对齐的多模型验证命令（--outdir、归档、哈希绑定）
vendor/easyeda-eprj3-skill/     vendored MIT 解析/DRC（7 文件 + LICENSE）
docs/acceptance.md              逐项验收证据与边界
SKILL.md                       Agent Skill（宿主怎么用它做复盘/种疫苗/接种）
REVIEW.md                      外审速览：重点挑错清单与已知缺口
```

## 许可证与致谢

本仓库原创代码采用 MIT（见 [`LICENSE`](LICENSE)）。`vendor/easyeda-eprj3-skill/` 的
7 个文件及 LICENSE 来自 [easyeda/easyeda-eprj3-skill](https://github.com/easyeda/easyeda-eprj3-skill)
v2.2.13（MIT，commit `93c2598e19ca433f833a32ad727aaaf3543c37ac`），详见
[`vendor/easyeda-eprj3-skill/README.md`](vendor/easyeda-eprj3-skill/README.md)。
真实工程 fixture 与设计数据为作者自己的 STM32F103 Rev2 工程。

**演示视频：待补（本 README 的“作品材料”部分在录制后更新链接）。**

> 外部审查请先看 [`REVIEW.md`](REVIEW.md)：30 秒跑法、重点挑错清单、已知缺口。
