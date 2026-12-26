# 目标验收表 · 实测证据明细（2026-12-24，v0.2.0 更新）

环境：Windows 11 / 豆包运行时 Node.js **v22.23.2**、机器官方 Node.js（`D:\node.exe`）**v24.19.0** / 零 npm 第三方依赖。
原则：只记实际执行过的命令与结果；未跑过的写「未验证/待补」。下文代码块为程序 stdout 节选，**退出码单独从 PowerShell `$LASTEXITCODE` 读取，不写在 stdout 内**。

## 一、命令与真实输出

### 1. 全量离线测试 `npm test`

`package.json` 的 `test` 串跑 3 个测试文件（不联网、不调真实模型，API 请求用本地 mock）：

```text
> node tests/run-tests.mjs && node tests/model-eval.test.mjs && node tests/agent-synth.test.mjs
...（逐项 PASS 略）...
40/40 tests passed
10/10 model-eval mock tests passed
12/12 agent-synth tests passed
```

- **实测退出码：0**（共 **62/62** 通过）。
- 单跑等价：`node tests/run-tests.mjs`（40/40）、`node tests/model-eval.test.mjs`（10/10）、`node tests/agent-synth.test.mjs`（12/12）。

测试覆盖要点（含本轮修真实 bug 留下的回归锁）：
- 原工程重抓与 `cases/03-no-pour/bad.snapshot.json` `deepEqual`；31 条 `NO_CONNECT=yes` 映射、31 NC + 65 连网 = 96 物理脚、`136=96+40` 引脚口径、`unconnectedPins=[]`；
- CRLF/文件哈希、`contentHash` 排除元数据而 `snapshotHash` 不排除；6 病例协议与 `expectedFailIds` 精确匹配（`judgeCaseReports` 多报/少报额外 FAIL 都判不过）；
- 护栏抛异常 → `status=ERROR`、`overall=ERROR`、`errorIds` 单列不计 `failIds`，CLI `check`/`test` 退出码为 2；
- V001：`tracks` 0/-1/1.5/'445'/null/undefined 全 FAIL、`skipped` 含 D004 FAIL、`f.net='GND'` 但 msg 提到 3V3 不误报、`3V3A` 不误报、端到端删光全部 445 条 LINE 必 FAIL；
- V002：R1 上拉 + R2 下拉并存 PASS（不被字母序 R1 带偏）、同脚同时进 BOOT0/GND 短路 FAIL、BOOT0 全部节点都在 GND 短路 FAIL、`R2.2` 离开 GND FAIL、自定义 `boot0Pin` 检查、PCB 侧缺 U1.44 不凭网表 PASS；
- V003：非整数 `pours` FAIL、`5V POUR + GND FILL` 不算 GND POUR（必须 `kind==='POUR'`）、`pours>0` 但只有 3V3 铺铜 FAIL 且 summary 不谎称 GND 铺铜；
- 单位解析：电容裸数字字符串拒绝、IEEE754 15 位归一化（`10uF == 10e-6`）、电阻区分 `m` 与 `M`；DSL 严格校验拒绝 `mincount` 拼写错误、嵌套深度/节点数上限；
- DSL 原子语义与默认值回归：`cap_between_nets`/`bom_count` 缺省 `minCount=1`（防 `not(...)` 死分支）；05 bad 上 `V002` PASS 而 `V005` FAIL（证明参数盲区独立于拓扑盲区）；04–06 参数扰动上下界与非目标网络负样本不误报；
- `injectSchValue` 跨页查找并把 `Value` 插进所属 `SCH_PAGE` 块末尾（不插到下一个 DOCHEAD 之后）；`inferValueFromPartNumber` 只解码确定格式且不污染显式 `Value`；`domainApplicability` 不改 `raw failIds`；
- 离线报告：病例 01 SVG 精确画 **435** 条走线（数量断言）、XSS 标题转义、不含外部 URL、来源徽章齐全；`verifyCaseSnapshots` 离线核验通过；
- `model-eval` 10 项 mock：正常 JSON、围栏 JSON、120 字边界 vs 121 字拒绝、`model` 字段缺失判 `modelMismatch`、响应模型不符判无效、按模型合并 summary、guardHashes 变化自动归档、**`verifyModelEvidence` 正例与两类篡改（改响应内容、翻转 `ok`）检出**；
- `agent-synth` 12 项 mock/单测：held-out 参考规则可解、复杂括号/代码块 JSON 提取、误报/拼写拦截、第 2 轮测试反馈自纠、轮内传输重试不耗逻辑轮次、端到端落盘与篡改检测、**`defaultCallModel` 缺省 endpoint 回归（防 `Failed to parse URL from undefined`）**、持续传输失败立即 `transportAborted` 中止且不计模型通过率分母、`responseModel` 不符判 `pass=false`、Level-2 提示词不含答案区间与单变量差异校验、多轮 `promptSha256` 绑定与篡改检测、**边界探针拦截宽区间规则（10nF–470nF / 1k–100kΩ）**。

### 2. 病例协议 `node bin/vaccine.mjs test`

```text
PASS  病例 01 · 3V3 未完全连通
      坏快照 总体=FAIL · 命中=V001, V003 · ERROR=(无)
      好快照 总体=PASS · 命中=(无) · ERROR=(无)
PASS  病例 02 · BOOT0 未完全连通（铜断开）
      坏快照 总体=FAIL · 命中=V002, V003 · ERROR=(无)
      好快照 总体=PASS · 命中=(无) · ERROR=(无)
PASS  病例 03 · GND 无铺铜
      坏快照 总体=FAIL · 命中=V003 · ERROR=(无)
      好快照 总体=PASS · 命中=(无) · ERROR=(无)
PASS  病例 04 · 晶振负载电容单位写错（22pF 变 22uF，DRC=0）
      坏快照 总体=FAIL · 命中=V004 · ERROR=(无)
      好快照 总体=PASS · 命中=(无) · ERROR=(无)
PASS  病例 05 · BOOT0 下拉电阻弱到 10MΩ（拓扑正常但抗干扰失效，DRC=0）
      坏快照 总体=FAIL · 命中=V005 · ERROR=(无)
      好快照 总体=PASS · 命中=(无) · ERROR=(无)
PASS  病例 06 · 3V3 去耦储能电容被换小（10uF 变 1nF，DRC=0）
      坏快照 总体=FAIL · 命中=V006 · ERROR=(无)
      好快照 总体=PASS · 命中=(无) · ERROR=(无)

6/6 个病例通过「坏 FAIL → 修复 PASS」协议
```

**实测退出码：0**。注：`lib/cases.mjs` 的 `judgeCaseReports` 已升级为要求 `bad.failIds` 排序后精确等于 `case.json.expectedFailIds`（原先只检查“目标疫苗在 failIds 中”，与 `verifyCaseSnapshots` 已做精确比对不一致；现已对齐）。

### 3. 单份快照 `check` 输出与退出码

`node bin/vaccine.mjs check cases/04-crystal-cap-unit/bad.snapshot.json`（节选关键段）：

```text
踩坑疫苗 · 接种结果：FAIL
快照 STM32F103_MinSystem_Rev2 · b5e59a4e66f8
  [PASS] V001 3V3 电源网络必须全连通
  [PASS] V002 BOOT0 不得悬空（须有接地电阻）
         BOOT0 有下拉：U1.44 → R2.1 → R2.2（GND）
  [PASS] V003 GND 必须有铺铜
         GND 铺铜对象存在（1 条有效多边形，pours=1），DRC 没有 D006
  [FAIL] V004 晶振负载电容容值必须在 5pF–47pF
         - OSC_IN ↔ GND 合格电容 0 个（数量 ∈ [1, ∞]）
         - C8（1–2）值 22µF 超出要求区间 [5pF, 47pF]（原始值 "22uF"）
  [PASS] V005 BOOT0 下拉电阻阻值须在 1kΩ–100kΩ
  [PASS] V006 3V3 去耦电容须兼顾高频段与储能段
合计：5 通过，1 命中，0 异常
```

- **实测退出码：1**（病例 04 离线 DRC 0E/0W/100 分，唯独 V004 参数护栏命中）。
- `node bin/vaccine.mjs check cases/00-healthy.snapshot.json` → `快照 STM32F103_MinSystem_Rev2 · 3d8df19682c6`，`合计：6 通过，0 命中，0 异常`，**实测退出码：0**。

### 4. 离线证据复核 `node bin/vaccine.mjs verify-evidence --include-archive`

实际完整输出（2026-12-24 最终代码冻结后）：

```text
病例快照与期望核验：PASS（6 个病例 / 12 份快照）
模型实测证据离线核验：PASS（活跃模型记录 3 份，用例判定 21 条，归档文件内部一致性 6 份）
Flow B 合成实验离线重判：PASS（2 个证据文件）
说明：模型证据核验重算了 prompt/snapshot/guard/engine 哈希、请求体哈希、严格 parseAnswer、重跑 checkSnapshot 与 ok/passed 计数；不联网、不调模型。
```

**实测退出码：0**。

### 5. 干净克隆与跨 Node 版本验证（在 `fcbcea9b3b81a056bc51e7cc16cf06fecd185c15` 上实测）

执行方式（日志输出重定向到克隆目录**外部**，避免未跟踪日志文件被误计入 `git status`）：

```powershell
git -c core.autocrlf=true  clone --no-local D:\pitfall-vaccine <临时目录A>
git -c core.autocrlf=false clone --no-local D:\pitfall-vaccine <临时目录B>
```

在 A、B 内分别实测：

| 检查项 | `core.autocrlf=true` 克隆 | `core.autocrlf=false` 克隆 |
|---|---|---|
| clone 命令退出码 | 0 | 0 |
| 默认 PATH Node 版本 | v22.23.2 | v22.23.2 |
| `npm test`（40+10+12） | 62/62 通过，退出码 0 | 62/62 通过，退出码 0 |
| `node bin/vaccine.mjs test` | 6/6 通过，退出码 0 | 6/6 通过，退出码 0 |
| `node bin/vaccine.mjs verify-evidence --include-archive` | 全 PASS，退出码 0 | 全 PASS，退出码 0 |
| `node scripts/build-cases.mjs` 后 `git status --porcelain` | **0 行**（字节级零差异） | **0 行** |
| 紧接着 `node scripts/build-reports.mjs` 后 `git status --porcelain` | **0 行**（6 份 HTML 逐字节复现） | **0 行** |
| `design.json` 内 CR (`0x0D`) 字节数 | 0 | 0 |
| `D:\node.exe`（**v24.19.0**）跑 `run-tests.mjs` / `vaccine.mjs test` | 40/40、6/6 通过 | 40/40、6/6 通过 |

`.gitattributes` 为 `* -text`，`git check-attr text` 对设计文件返回 `text: unset`，Git 不改写换行。所有临时克隆目录与外部日志均已删除。另单独验证 `npm run report`（CLI 自动匹配病例默认标题与 `fixedPath`）与 `build-reports.mjs` 对 `docs/reports/case-01.html` 输出字节完全一致（`git diff --exit-code` 为 0）。

CI：已提交 `.github/workflows/ci.yml`（Node 22.x / 24.x 矩阵：`npm test`、`vaccine test`、`verify-evidence --include-archive`、`build-cases` 后 `git diff --exit-code -- cases/`、跨板脚本在无外部板环境 smoke；2026-12-25 已增加 `npm run verify-reroute`）。最初本地记录时仓库尚未上传；公开 GitHub 仓库上线后 **Node 22.x / 24.x 两档均已真实跑绿**，见仓库 Actions 页面与 2026-12-25 的运行记录。

---

## 二、多模型与 Flow B 证据来源绑定明细

### 1. 目录驱动判定（`evidence/model-runs/`）

- 运行命令：`node scripts/model-eval.mjs --models deepseek-v4.1-flash,kimi-k3,qwen3.8-max --outdir evidence/model-runs`。
- 运行时间：2026-12-24（`startedAt` 记录于各模型 JSON；summary `generatedAt = 2026-12-24T11:17:06.728Z`）。
- 绑定元数据：3 份模型记录共同记录 `gitCommit = 3dc42e89adf4ff849322c001be0ae9a87907c036`、**`gitDirty = false`**（运行前 `git status --porcelain` 为空）。
  - 说明：评测进程启动后我们并行修改过 `lib/cases.mjs` 的 `judgeCaseReports`（仅病例 CLI 判定期望，不进模型 payload 或 `checkSnapshot`）和文档/测试；`model-eval` 的进程内模块早已加载，且离线复核确认当前磁盘上的 `promptSha256`、`snapshotHashes`、`guardHashes`、`engineHashes`（`lib/guards.mjs`、`lib/rule-dsl.mjs`、`lib/snapshot.mjs`）与记录完全一致——以内容哈希为准复核通过。
- 提示词：`prompts/review-v2.md`，sha256 `03f6d9e9e8fb9ca47ecad0e2f13b40ba8c0139a55d5847fac3ecff9a859fcd5f`；旧 `review-v1` 记录由脚本自动移入 `evidence/model-runs/archive/2026-12-24T09-47-…Z/`。
- `maxTokens = 6000`（兼容推理模型 reasoning token 占用，防止 64 token 截断导致空 `content`）、`temperature = 0`。
- 结果汇总：
  - `deepseek-v4.1-flash`：`passed=6, total=7, allPassed=false`；00/01/03/04/05/06 PASS（reason 长度 103/108/65/72/66/112），02 为 `parseError: "'reason' is 125 JS chars, must be <= 120"`，`parsed=null`，`ok=false`。脚本因此按设计返回退出码 1（有模型非满分）。
  - `kimi-k3`：`7/7`，`allPassed=true`；`qwen3.8-max`：`7/7`，`allPassed=true`。三份记录全部 `responseModel` 与请求模型一致、`modelMismatch=false`。

### 2. Flow B 规则合成实验（`evidence/agent-synthesis/`）

- 两份结果文件：
  - `synthesis-runs.json`（`mode: "spec"`，Level-1 规格→规则）：三家 `oneShotPass=4/4`、`passAtMost3=4/4`、`transportAborted=0`、`anyModelMismatch=false`。
  - `synthesis-evidence-runs.json`（`mode: "evidence"`，Level-2 盲证据反推）：
    - `deepseek-v4.1-flash`：`oneShotPass=1/4 (0.25)`，`passAtMost3=4/4`，`avgRoundsToOutcome=1.75`，`totalTokens=28916`（T1/T2/T4 第 2 轮过，T3 第 1 轮过）；
    - `kimi-k3`：`oneShotPass=1/4 (0.25)`，`passAtMost3=4/4`，`avgRoundsToOutcome=2`，`totalTokens=32012`（T4 第 3 轮过，T1/T2 第 2 轮过，T3 第 1 轮过）；
    - `qwen3.8-max`：`oneShotPass=2/4 (0.5)`，`passAtMost3=4/4`，`avgRoundsToOutcome=1.5`，`totalTokens=45066`（T2/T3 第 1 轮过，T1/T4 第 2 轮过）。
- 元数据透明披露：这两次真模型重跑时的 `gitCommit` 字段是运行开始时的 HEAD `3dc42e89…`、`gitDirty` 字段为 `true`（因为当时 `SKILL.md`、`package.json` 等未提交文档改动正在工作区中，未做任何回滚掩盖）。内容级绑定由 `promptSha256`（按模式系统提示词）、逐轮 `promptSha256`（按重解析历史重建）、`dslEngineSha256`、`scorerSha256`、`snapshotHashes` 与存盘原始响应保证，`node scripts/agent-synth.mjs --mode spec --verify` 与 `--mode evidence --verify` 均已实测退出码 0。
- **开发过程中我们自己的两处实验脚本缺陷（主动交代，不当成没发生）**：
  1. 首次启动 Flow B 时 `runChain` 未把 `endpoint/apiKey` 传给 `defaultCallModel`，且默认值缺失，导致 `fetch(undefined)` 报 `Failed to parse URL from undefined`（一次真实模型请求都没发出去），并且旧代码在持续传输失败后仍空烧 3 个逻辑轮次，产生了 36 行“假 fail”记录。我们检查落盘记录当场发现并拦截，**未将其作为模型失败统计**（原文件移到本地 `.tmp/`，不入库；`scripts/agent-synth.mjs` 已加默认参数、传输中止单独计数及回归测试，随后才真实调模型重跑）。
  2. 早期无边界探针的 `scoreCandidate` 曾让模型在旧 Level-2 跑出 12/12 全过，但抽查发现 Kimi 把区间放宽到 `10nF–470nF` 也通过了（会漏掉 330nF 超规格电容）。为此我们给 `scoreCandidate` 增加了边界探针（`probesPass`）和 `scorerSha256` 绑定，把当时那两份 12/12 结果移入 `.tmp/` 弃用，**按更严标准重新真实调用模型跑出当前提交的两份文件**。

---

## 三、EDA 真实事实与派生快照逐项口径

`cases/03-no-pour/bad.snapshot.json`（原工程实际 capture）：

| 指标 | 数值 |
|---|---|
| 物理器件 / BOM 数 | 22 / 22 |
| 网络数 | 13 |
| `stats.pinCount` / `pins` | 136（= `componentPins` 96 + `powerFlagPins` 40） |
| 物理器件引脚 | 65 已连网 + 31 `NO_CONNECT` = 96（对应 96 PCB 焊盘） |
| `noConnectPins` / `unconnectedPins` | 31 个 / `[]`（0 个） |
| tracks / vias / pours | 445 / 17 / 0（`pourDetails=[]`） |
| DRC | 0 error / 1 warning（仅 D006）/ score 96，`skipped=[]` |
| `nets.BOOT0` 与 `pcb.nets.BOOT0` | 均含 `R2.1`、`U1.44`；`R2.2` 在 GND |

派生关系（全部由 `scripts/build-cases.mjs` 在系统临时目录生成，原 `fixtures/` 零改动）：
- `00-healthy` 与 6 个 `fixed`：临时副本 `.epcb2` 追加 GND POUR（layer 2、SOLID、R 矩形 4 顶点）后重抓，`snapshotHash` 均为 `3d8df19682c6731c867a996d85c69bbd7095ad2f44854d7598649e095e4497f5`，`fixture.kind='derived-treatment'`。
- 01 bad 删 10 条 3V3 `LINE`（`snapshotHash` 前缀 `35499d26fc45`）；02 bad 删 4 条 BOOT0 `LINE`（`10ed6280afee`）；03 bad `7f383eccfd76`；04–06 在带 GND POUR 副本 `.esch2` 给目标器件注入 `Value`（`b5e59a4e66f8`、`004cd1e3b693`、`85b9ec5f705a`），均只精确命中 `expectedFailIds`。

## 四、`lceda-pro` 与未做事项回执

- `evidence/lceda-doctor.json`：只读执行 `E:\lceda-pro-v4\lceda-pro.exe doctor`，2026-12-24T09:45:57.830Z 开始、09:45:58.416Z 结束，`exitCode: 0`，stdout 原文：
  ```text
  {"ok":true,"value":{"endpoint":"JLCEDAPro505af9f5","connected":false,"bridgeVersion":null,"versionMatch":null,"resultChannel":null},"logs":[],"durationMs":88}
  ```
- 未验证 / 未做（截至最初记录）：演示视频录制与上传、`lceda-pro invoke` 实时采集、EDA GUI 真铺铜、实物上电/SPICE/EMC 验证、多板（多 PCB）工程 DRC 实测。**公开 GitHub 与线上 CI 已于 2026-12-25 后补完成，见第六节。**

## 五、官方直播回放（2026-12-24）补充核对

- 来源：[嘉立创EDA 官方 B 站回放 BV1u6S4zeE26](https://www.bilibili.com/video/BV1u6S4zeE26/)，
  18:14，2026-12-24 发布。用 `video-study-notes` 学习模式读 13 段 / 71 帧分镜图，**未做音频转写**；
  具体原文/数字与“未读清”项见 [official-live-2026-12-24.md](official-live-2026-12-24.md)。
- **已对齐**：比赛名称、AI Agent 赛道（独立 Agent / Agent Skill / Workflow / 鼓励多模型验证）、
  以 `.eprj3`/CLI 为起点、真实工程与派生证据区分、实际场景与差异化在 README 有交代；
  3 家模型的记录在本仓库 `evidence/model-runs/` 与 `evidence/agent-synthesis/`，未把官方演示的
  “42 器件 / 369 段走线 / 19 生产文件 / 62.5 MB”写成本仓库的数据。
- **直播明确写“以下选题不予立项”**：只加按钮/换界面、简单复刻、缺实际场景、
  未实质接入嘉立创EDA工程或用预设结果代替实际运行、改名换壳、高度同质化。
  本项目对应的自查是：`.eprj3` 真实 capture + vendored DRC 重算；01/02/04–06 是临时副本派生故障后
  **重新 capture / DRC**，03 才是 actual-capture；没有把预设 PASS/FAIL 当运行结果。
- **两个截止日必须在提交材料里写清**：主赛报名立项/作品提交 **2027-02-12**；分享活动页的
  “作品发布截止” **2027-01-15**（更早，只影响分享/点赞奖励）。发布视频/图文须 ≥60 秒、
  含实际操作过程与最终效果、非纯宣传素材拼接、加 `#嘉立创EDA AI生态热身赛`、公开可访问；
  [video-script.md](video-script.md) 已按此补充录制清单。
- **2026-12-24 时待办、2026-12-26 已补齐**：演示视频已完成并公开在 <https://zhihuishuaiqi66.github.io/pitfall-vaccine-demo/>（126.13 秒 / 1080p30 / 中文字幕），作品已提交，官方页面显示「作品审核中」（见 [submission.md](submission.md)）；公开 GitHub 仓库已上线且 Node 22/24 CI 跑通。若领取分享/点赞奖励，仍需在 2027-01-15 前在抖音/B站/小红书/微信发布并提交链接——**本次未在这些平台发布**；最终规则以官方页面为准。

---

## 六、重排版独立核验（2026-12-25，接入独立新板 `w06`）

本节记录把新完成的手工重新布局/布线工程正式接入 Git 前的独立核验。完整报告见 [reroute-report.md](reroute-report.md)，独立工程 fixture 见 [../fixtures/stm32f103-rev2-rerouted/README.md](../fixtures/stm32f103-rev2-rerouted/README.md)，核验脚本为 [../scripts/verify-reroute.mjs](../scripts/verify-reroute.mjs)（命令 `npm run verify-reroute`）。

### 6.1 接入前保护性检查与旧基线零改动

- 接入前 `git status --short` 仅 `?? work/`，HEAD = `18b2fbed4a93b91bf1f4e8e84377bd7605f1f977`。全程未使用 `git checkout/reset` 清理或覆盖 `work/`，未移动、删除或改写 `work/` 原始交付物（仅在 `.gitignore` 忽略 `work/`）。
- 旧板 fixture `fixtures/stm32f103-rev2/` 8 个基线文件逐字节未动（SHA-256 锁定在 `evidence/reroute/manifest.json` 的 `oldFixtureProtectedSha256`，并由核验脚本断言 **8/8 匹配**）；`cases/`、旧 `evidence/`、`docs/assets/case-01..06*.png` 与旧病例报告均零修改。

### 6.2 版本分叉核实：用户拍板接入 `w06` 而非提示词原写的 `w05`

1. 原任务提示词指定 `w05`（74 线/41 孔/总长 252.156mm）。核验中发现作者平台在 `work/reroute-report.md` 写完后又做过一次增量修改：
   - 触发原因：用户批评「3V3 之间要接电容滤波、差分信号要等长」。
   - 原理图事实核查：`VDDA`(U1.9) 与 `VBAT`(U1.1) 在 `.esch2` 原理图中已与 `VDD` 并接在 `3V3` 网络，`VSSA`(U1.8) 接 GND，无独立磁珠/滤波器件位置；受「不改原理图/BOM」约束不能新增滤波器件。EDA 原生 `getAllDifferentialPairs()` 返回 `[]`，SWD 为单端、晶振非差分对，因此未做无意义的绕线等长。
   - `w05 → w06` 增量：通过 EDA 原生图元 API 新增 **4 段 L1 短线 + 2 颗 GND 过孔**（6 个图元 ID 在 `docs/reroute-report.md` 第 2 节列出），重铺 GND 保存重开得到 `w06`（**78 线 / 43 孔 / 257.285mm**）。
   - `work/_evidence/screenshots/` 下 7 张 PNG 已于 `2026-12-24 22:50–22:53` 被重拍覆盖为 `w06`（`2560×1600`），原 `w05` 客户端截图无单独留存。
2. 经向用户说明并询问，**用户明确选择接入 `w06`**，`w05` 作为中间里程碑在报告中并列展示。`w05` 自身的备份（SHA `c4afcf51…`）与快照证据同样自洽，一并复制到 `evidence/reroute/` 备查。
3. **本次未在实时 EDA 会话中重新打开验证**：核验时旧 `lceda-pro invoke` 会话已失效（`SESSION_NOT_FOUND`，rc=3）。原生 DRC `passed/0` 与飞线 `0` 核对的是作者保存重开后采集的回读 JSON（`w05` 与 `w06` 的 `stamp.json` 各 **7/7** 文件 SHA-256 自洽）及 `.epro2` 备份 SHA（`w06.epro2` SHA-256 = `cbb190d0bd36b169c3990e128916229e50255bbaa84b1b2d2b16eec27c5119c6`）。新板图元计数与几何连通由本次接入对原生磁盘 `PCB1.epcb2` 离线解析独立复算确认。

### 6.3 原报告三处口径/路径勘误（已在 `docs/reroute-report.md` 修正）

| 原口径 | 独立复核结果 |
|---|---|
| 「20 个 90° review」 | 混淆了两个指标：`20` 是 `w05` 的 90° 折弯数（`w06` 为 **19**，45° 为 **21**）；`acute_angles.py` 在 `w06` 的 `review` 实为 **11**（10 `right-angle` + 1 `acute-contact`，`blocking=0`） |
| `w06` `fanout_gate` blocked=11 | `11` 是 `w05` 的数字；在 `w06` 保存重开快照上实跑（`ring_gap_mm=0.2`）为 **`blocked=13`（4 `insufficient_gap` + 9 `closer_sample`）+ `review=30`**：11 个既有孔卡在 `0.19894–0.20224mm` 临界，另 2 个为 `w06` 新增 GND 引线孔 `closer_sample`（gap 0.26975 / 0.22022mm），原生 Clearance Error 均为 0 |
| 报告引用 `runs\w03_acute\` | 磁盘不存在该目录；`w05` 的 acute 原始结果实际保存在 `work/_evidence/w02-acute-angles.json` 第 0 项（提取摘要入库为 `evidence/reroute/tool-outputs/w05-angle-summary.json`） |

### 6.4 离线 `drc.js` 墓碑 bug 修复与保留边界（不改旧病例哈希）

1. **墓碑 bug 根治**：原生磁盘 `PCB1.epcb2` 主 PCB 段含 528 个 LINE 头、60 个 VIA 头，其中 **450 个 LINE、17 个 VIA 是 `<head>|||` 空 body `{}` 的删除墓碑**。上游 `drc.js` 用 `if (r.body)` 判断，空对象 `{}` 为真值，导致离线重抓误算为 `528 tracks / 60 vias` 及 **469 条伪 `D003` 越界**。本地最小补丁仅要求 LINE/VIA 具备真实坐标字段（过滤空墓碑），`lib/` 与 `engineHashes` 未动；合成墓碑单元测试（2 实线+1 墓碑、1 实孔+1 墓碑 → `tracks=2, vias=1`）通过。旧 fixture 墓碑数为 0。
2. **为什么不改 `connected()` 去「消掉」离线 `D004`**：在完整库子文档的原生磁盘 `.epcb2`（`pads=96`）上，vendored 离线 DRC 报 **2 error（均为 `D004`：`3V3`、`NRST`）/ 0 warning**，对应离线 6 护栏为 **`overall='FAIL'`、`failIds=['V001']`（V002–V006 PASS）**。坐标级根因：① `NRST` 走线 `(1566.8882,503.937)→(1566.8882,720.4724)` 中段穿过 `R1.2` 焊盘中心，而 `connected()` 只看线段两端点是否在盘内；② `3V3` 两条 L2 走线拐角中心线相差 **`0.0015 mil`（约 38 nm）**，而线宽 `15.748 mil`（铜皮重叠 >99.99%），`G.segsIntersect` 只判中心线相交漏连。曾试验把 `connected()` 改成铜皮重叠判定（离线 D004 可归零），但 `node scripts/build-cases.mjs` 立即因旧病例 01 坏板 `3V3` 分组从原发布 `11 groups` 变成 `9 groups` 硬断言失败（`build-cases.mjs:114`，exit 1，未污染仓库 `cases/`）。为守住旧病例快照哈希与模型证据哈希链，**回退 `connected()` 保持上游原版**。
3. **识破 `w06_src.txt` 的「空集假 PASS」**：单文档流 `w06_src.txt` 只含主 PCB 文档、无 FOOTPRINT 库子文档，`drc.js` 解析出 `pads=0`（走线 `78`），D004 因 `pads.length < 2` 直接跳过而显示 `0 error / 6/6 PASS`。它只可用于比对 78 条活跃 LINE 几何（与磁盘 78 条线 100% 一致），**禁止**用来声称离线 DRC 全过。
4. **独立铜皮重叠并查集复算连通**：在不改动 `connected()` 的前提下，`verify-reroute.mjs` 在含完整库的磁盘 `.epcb2`（96 焊盘 + POUR 铜皮几何）上用铜皮实际重叠并查集计算，证明全部 **13/13 个多焊盘网络均为 1 个铜连通组**（含 `GND` 21p/1 组、`3V3` 16p/1 组、`NRST` 5p/1 组），与原生 DRC `Connection Error=0`、原生飞线 `0` 相互印证。离线 `V001` FAIL 原样披露，**不宣称新板离线 6/6 PASS**，新板也不进入旧 `cases/` 的 `expectedFailIds` 体系。

### 6.5 辅助脚本在 `w06` 保存重开快照上的真实输出

使用 `easyeda-enhanced-pcb-skill` 自带脚本离线跑 `w06`（不连 EDA、不写仓库工程；配置取 `work/runs/w01_job.json` 的 `fanout` 参数），原始输出入库于 `evidence/reroute/tool-outputs/` 与回执 `aux-run-receipt.json`：

- `acute_angles.py`：stdout 末行 `angles 0 review 11 unsupported 0`，**退出码 `3`**（脚本设计：blocking>0 返回 2；blocking=0 但 review>0 返回 3）。JSON 汇总 `traces=78, blocking=0, review=11, unsupported=0`。
- `fanout_gate.py`：stdout 首行 `blocked {'insufficient_gap': 4, 'closer_sample': 9} review 30`，**退出码 `2`**（JSON 顶层即 gate 对象，非包在 `gate` 键下），`blocked=13, review=30`。两项均未修改阈值凑零，且全部相关位置通过 EDA 原生 Clearance DRC。

### 6.6 最终验证命令真实 stdout 与退出码（2026-12-25 实跑）

以下命令均在 `D:\pitfall-vaccine` 本机顺序执行并记录 `$LASTEXITCODE`；完整日志原文件留存于本地 `.tmp/final-logs/`（gitignored 不入库）。退出码全部实测为 **0**：

`npm test` → `$LASTEXITCODE = 0`：

```text
> node tests/run-tests.mjs && node tests/model-eval.test.mjs && node tests/agent-synth.test.mjs
40/40 tests passed
10/10 model-eval mock tests passed
12/12 agent-synth tests passed
```

`node bin/vaccine.mjs test` → `$LASTEXITCODE = 0`（6 条病例 `PASS` 块后末行）：

```text
6/6 个病例通过「坏 FAIL → 修复 PASS」协议
```

`node bin/vaccine.mjs verify-evidence --include-archive` → `$LASTEXITCODE = 0`：

```text
病例快照与期望核验：PASS（6 个病例 / 12 份快照）
模型实测证据离线核验：PASS（活跃模型记录 3 份，用例判定 21 条，归档文件内部一致性 6 份）
Flow B 合成实验离线重判：PASS（2 个证据文件）
说明：模型证据核验重算了 prompt/snapshot/guard/engine 哈希、请求体哈希、严格 parseAnswer、重跑 checkSnapshot 与 ok/passed 计数；不联网、不调模型。
```

`node scripts/verify-reroute.mjs`（即 `npm run verify-reroute`）→ `$LASTEXITCODE = 0`（末行摘要）：

```text
重排版独立 fixture 离线核验：PASS（所有检查退出码 0；未写 EDA、未改仓库文件）。
```

`node scripts/build-cases.mjs`（额外零回归核对）→ `$LASTEXITCODE = 0`：

```text
engine verdict self-check passed for healthy + all 6 bad cases
cases rebuilt in <系统临时目录>
```

执行后 `git status --short cases evidence fixtures/stm32f103-rev2` 仅输出 `?? evidence/reroute/`（新增的独立重排版证据目录），旧 `cases/`、旧 evidence 与旧 fixture 均无任何改动。

### 6.7 重排版仍未闭合的边界（写入验收防夸大）

- 未做电气仿真（SPICE/信号完整性/电源完整性）与打样上电；`w06` 的 43 颗过孔与地平面回流仅经几何与 DRC/飞线验证。
- 原生 BOM 的 `Value` 字段在原工程中即为空，离线快照阻容值来自 `.esch2` 符号名称/料号解析，因此未把 BOM Value 规则强加于新板病例化。
- 写入方式为「人工规划坐标 + 原生 API 写入」，非鼠标 GUI 手拉；`w01` 初次批量 `write_plan` 因 mil 量化容差（`0.001–0.0023mm` 超出默认 `tol=0.002mm`）与共线合并丢段返回 `REWORK`，后续靠原生增量补线收敛，未重跑全流程 `write_plan` 取得 `verify_readback=MATCH`。
- 欧氏直线距离等「不好看」指标一并披露（5 个供电脚到最近电容焊盘直线距离平均 `3.352mm` 大于旧原板 `2.624mm`）。
- **公开 GitHub 仓库与线上 CI 已上线；演示视频已完成并公开（GitHub Pages），作品已于 2026-12-26 提交（官方页面「作品审核中」）；6 病例链路仍未做 `lceda-pro invoke` 实时采集**（见 README 目标验收表 G10、[docs/submission.md](submission.md) 与 README 已知限制）。
