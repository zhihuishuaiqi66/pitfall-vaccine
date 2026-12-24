# 踩坑疫苗 · 把 AI 画板的翻车教训变成可执行护栏

> **#嘉立创EDA AI生态热身赛** ｜ AI Agent 赛道

一句话：**把一次真实翻车的现象、日志和工程快照，复盘成一条能运行的护栏；每条护栏必须经过「坏板 FAIL、修好板 PASS」双测，才能入库。**

AI 负责复盘（把现象归因成规则），确定性脚本负责判卷。它不是又一个 DRC 报告，也不是一份静态的规则清单：
每一次翻车都会留下一个**可回归、带证据、跨模型可复验**的「疫苗」。

---

## 现在就能跑（零依赖，只需 Node.js ≥ 20）

```bash
node bin/vaccine.mjs test
```

预期输出：

```text
PASS  病例 01 · 3V3 未完全连通
      坏快照 [FAIL] 命中 V001
      好快照 [PASS] 命中 (无)
PASS  病例 02 · BOOT0 悬空
      坏快照 [FAIL] 命中 V002
      好快照 [PASS] 命中 (无)
PASS  病例 03 · GND 无铺铜
      坏快照 [FAIL] 命中 V003
      好快照 [PASS] 命中 (无)

3/3 个病例通过「坏 FAIL → 修复 PASS」协议
```

```bash
node tests/run-tests.mjs     # 6/6 tests passed（含快照重算、误报、CLI 退出码）
node bin/vaccine.mjs check cases/01-3v3-open/bad.snapshot.json   # 退出码 1，命中 V001
node bin/vaccine.mjs check cases/00-healthy.snapshot.json        # 退出码 0，三支全过
```

不需要 npm install，不需要联网，也不需要打开 EDA。快照是从真实 `.eprj3` 工程离线算出来的。

---

## 三个可运行案例（坏了哪、为什么、修完怎样）

基础工程是我在 2026-12-23 用 AI 经过嘉立创EDA专业版 CLI 做的 **STM32F103 最小系统 Rev2**：
**22 个器件 / 13 个网络 / 136 个引脚 / 96 个焊盘 / 445 条走线 / 17 个过孔**。
真实工程在 [`fixtures/stm32f103-rev2/`](fixtures/stm32f103-rev2/)。

| 病例 | 症状（复盘卡） | 疫苗 | 坏快照 | 好快照 |
|---|---|---|---|---|
| [01 3V3 未完全连通](cases/01-3v3-open/case.md) | 真实构建输出 D004：`net "3V3" is not fully routed (16 pads in 11 disconnected groups)`。原理图 DRC 0 错、网表 65 引脚一致。修后 445 走线、17 过孔，0 error。 | **V001** 3V3 电源网络必须全连通 | 健康快照 + 注入那条真实 D004 | 健康参考 |
| [02 BOOT0 悬空](cases/02-boot0-floating/case.md) | `nets.BOOT0` 只有 `R2.1`、没有 `U1.44`；`unconnectedPins` 含 `U1.44`。正常接法是 U1.44 → R2 → GND。 | **V002** BOOT0 不得悬空（须有接地电阻） | 健康快照 + 最小故障注入 | 健康参考 |
| [03 GND 无铺铜](cases/03-no-pour/case.md) | 真实最终快照：D006 `no copper pour on the board`，`pcb.pours = 0`。 | **V003** GND 必须有铺铜 | 实际 Rev2 工程原样 capture | 快照层「加铺铜」修复目标 |

**实话说清数据来源**：病例 03 的 bad 是实际 capture；`00-healthy.snapshot.json` 是
「GND 铺铜存在」的健康参考（D006 移除、`pours=1`）；病例 01 的 bad 是把当时真实构建日志里的
D004 注回健康快照；病例 02 是 BOOT0 连接的最小故障注入。每份快照都有 `fixture` 字段，每个
`case.json` 都有 `fixtureNote`，没有把派生快照冒充成原始 `.eprj3`。细节见
[`cases/README.md`](cases/README.md)。

---

## 它是怎么工作的

```text
真实 .eprj3 文件夹工程
        │  vaccine snapshot（离线：网表 + PCB 网表 + DRC）
        ▼
snapshot.json  — 事实：nets / unconnectedPins / pcb counts / drc.findings
        │  复盘 Agent：只根据快照事实，说清「现象 → 根因 → 证据 → 怎么验证」
        ▼
一条疫苗护栏 guards/Vxxx.mjs（读快照，返回 PASS/FAIL + 证据）
        │  双测：坏快照必须 FAIL，且只命中这一支；健康对照必须三支全 PASS
        ▼
入库 → 新工程/改版前 `vaccine check` = 接种
```

**已入库的三支疫苗**

| ID | 护栏 | 判定依据 | 对应病例 |
|---|---|---|---|
| `V001` | 3V3 电源网络必须全连通 | `drc.findings` 不得有 `code=D004, net=3V3` | 01 |
| `V002` | BOOT0 不得悬空 | `nets.BOOT0` 含 `U1.44` 且有一个电阻的另一端在 `GND` | 02 |
| `V003` | GND 必须有铺铜 | 无 `D006` 且 `pcb.pours > 0` | 03 |

**与常见工具的不同**

- 不是固定规则包：每条护栏带 `learnedFrom`、来自一次具体的翻车，并有 bad/fixed 两个可跑快照。
- 不是让模型“自由发挥”：模型只做复盘与归纳；`check` 的判卷是纯函数，不调用模型，重复运行结果一致。
- 不是只报错：`check` 输出每支护栏的 PASS/FAIL、原因、证据（D004 原文、具体引脚、计数），FAIL 退出码 1。
- 不做自动改板、不使用自动布线、不原地修改工程；`snapshot` / `check` 都只读。

---

## 多模型验证（同一版本、同一组快照、同一提示词）

通过本机一个 OpenAI 兼容桥（默认 `http://127.0.0.1:8790/v1/chat/completions`）调用。
提示词见 [`prompts/review-v1.md`](prompts/review-v1.md)（sha256 `e70f91b34b14bff5712ddf5aded396287bb9a294fcb40279ffd5309211b4cce0`）。
同一份提示词 + 同一组 4 份快照摘要（3 个病例 + 1 个健康对照），模型要输出
`{"overall","hits","reason"}`，再与确定性引擎的答案逐项比对。

| 厂商 | 模型 ID（实测返回） | 病例 01 | 02 | 03 | 健康对照 | 汇总 |
|---|---|---|---|---|---|---|
| DeepSeek | `deepseek-v4.1-flash` | ✅ FAIL V001 | ✅ FAIL V002 | ✅ FAIL V003 | ✅ PASS | **4/4** |
| Moonshot AI（Kimi） | `kimi-k3` | ✅ FAIL V001 | ✅ FAIL V002 | ✅ FAIL V003 | ✅ PASS | **4/4** |

记录（含每次的请求参数、返回 model、耗时、token 用量、模型原文、复核 reason）：
[`evidence/model-runs/deepseek-v4.1-flash.json`](evidence/model-runs/deepseek-v4.1-flash.json)、
[`evidence/model-runs/kimi-k3.json`](evidence/model-runs/kimi-k3.json)、
[`evidence/model-runs/summary.json`](evidence/model-runs/summary.json)。

复跑：

```bash
node scripts/model-eval.mjs --models deepseek-v4.1-flash,kimi-k3
```

模型只用于「复盘 / 判断哪支疫苗命中」；判卷与回归测试永远是确定性脚本。
**只声称实际跑通的这两家厂商**，没有把没用过的模型写进结果。

---

## EDA 接入方式（诚实说明）

- **实际接入：`.eprj3` 文件夹工程离线读取**。使用 vendored 的 MIT 开源
  [`easyeda-eprj3-skill`](vendor/easyeda-eprj3-skill/) v2.2.13（commit `93c2598e…`）
  的 `netlist.js` / `drc.js` / `eprj3.js`，从这套真实工程文件算出：
  - 原理图网表（13 个网络、136 个引脚）；
  - PCB pad-net 网表、焊盘/走线/过孔/铺铜计数（96 pads、445 tracks、17 vias、0 pours）；
  - DRC findings（D004/D006 等）与 score。
- `vaccine snapshot --project ... --design ...` 可以重建
  `cases/03-no-pour/bad.snapshot.json`，测试会断言 `deepEqual`。
- **本机环境已实测**：`lceda-pro doctor` 在嘉立创EDA专业版 4.1.128 上返回 `connected:true`、
  `versionMatch:true`（2026-12-23 的报名前测试）。
- **未实现 / 边界**：本版不通过 `lceda-pro invoke` 做 live capture，也没有写 EDA 的自动
  修复/自动布线。只读快照路径已足够满足赛事“接入 CLI **或** `.eprj3`”的要求；live 采集
  列入 roadmap。仓库里 `fixtures/.../build.log` 是原始构建日志（当时忽略 D007，记 1 warning）；
  本仓库的离线 DRC 重算为 **0 error / 2 warning**（D006 + D007）。两者不矛盾，口径在
  [`docs/acceptance.md`](docs/acceptance.md) 写明。

---

## 目标验收表（对照立项目标）

| 编号 | 立项目标 | 怎么验收 | 结果 |
|---|---|---|---|
| G1 | 读真实 `.eprj3`，不是假数据 | `node tests/run-tests.mjs` 中「重新 capture == 已提交快照」；22 器件/136 引脚/445 走线等 | ✅ PASS |
| G2 | 至少 3 个可运行案例 | `node bin/vaccine.mjs test`：01/02/03 各一个 | ✅ 3/3 |
| G3 | 坏板 FAIL → 修复 PASS | `test` 协议：坏快照**只**命中对应那支疫苗，健康参考三支全过 | ✅ PASS |
| G4 | 误报控制 | 健康对照（D006 移除、pours=1）全部 PASS；另测 V001 不误认 `GND` 的 D004 | ✅ PASS |
| G5 | 判卷不靠模型 | `check` 与 `tests` 全程不调用任何模型/网络 | ✅ PASS |
| G6 | 多模型可复验 | 同一 prompt、同一 4 份快照，DeepSeek 4/4、Kimi 4/4；证据落盘 | ✅ PASS |
| G7 | 可运行、可回归、可换机 | 零第三方依赖（vendored 7 个 MIT 文件）；Node ≥20；退出码/`--json` | ✅ 6/6 tests |
| G8 | 真实翻车来源有交代 | case.md、fixtureNote、`cases/README.md`；派生快照明确标注 | ✅ PASS |
| G9 | 不自动改板、不自动布线、不改原工程 | `snapshot` / `check` 只读；没有写入 EDA 的代码 | ✅ 设计边界 |
| G10 | 中文 README、验收表、演示视频 | README + 本表 + 视频（见下） | 🟡 视频待补 |

详细逐项证据与未验证清单：[`docs/acceptance.md`](docs/acceptance.md)。

---

## 已知限制 / 未验证（不藏）

- **DRC 口径**：离线 DRC 是 `easyeda-eprj3-skill` 的实现（vendored 2.2.13），不是官方 EDA 客户端
  DRC 的逐字节复制。规则来自 `design.json` 的 `pcb.rules`（clearance 6 / trackWidth 8 /
  edgeClearance 10 / minDrill 12 / minRing 4 / minAngle 45）。能查 D004/D006 等，但不是
  完整 DFM/EMC/信号完整性验证。
- **多页 / 多 PCB**：本版会合并所有 schematic sheet 的网表，但只对 `all.pcb[0]` 做 DRC；
  多板工程需扩展。
- **健康参考是快照层修复**：`00-healthy.snapshot.json` 的 GND 铺铜是通过移除 D006、
  设置 `pcb.pours=1` 得到的；**没有声称已经在 EDA 客户端里真实填铜**。坏快照 01、02 也是
  派生回归题，不是“原始 .eprj3 的另一个历史版本”。实际 capture 是 03 bad。
- **3 支疫苗**是起步清单，不代表全板正确。`D007`（31 个未用引脚无网络）仍在 warning 中；
  未接的 MCU 引脚 DNP 是否需要逐脚豁免，留给使用者判断。
- **多模型验证的范围**：验证的是“给定已入库的疫苗条件 + 快照摘要，模型能否正确给出
  overall / hits / reason”。不等于任何模型都能自动写出一条新护栏。新护栏的编写/双测由
  宿主 Agent 按 `SKILL.md` 完成，并通过同一套 `node tests/run-tests.mjs` 验收。
- **没有做**：EDA 图形插件、SPICE、EMC/热仿真、自动改板、自动布线、在 EDA 里真铺铜。

---

## 仓库地图

```text
bin/vaccine.mjs                 CLI：snapshot / check / test / list / case
lib/snapshot.mjs                 .eprj3 → snapshot（只读）
lib/guards.mjs                  护栏加载与判卷
lib/cases.mjs                   坏→好协议
guards/                         V001 / V002 / V003
cases/                          3 个病例 + case.json/case.md + 快照
fixtures/stm32f103-rev2/        真实 STM32F103 Rev2 工程 + design.json + build.log
prompts/review-v1.md           多模型验证用的同一提示词
evidence/model-runs/           DeepSeek / Kimi 的实际返回与评分
tests/run-tests.mjs            6 项自测
scripts/build-cases.mjs        从真实 capture 重建病例快照
scripts/model-eval.mjs         多模型验证命令
vendor/easyeda-eprj3-skill/    vendored MIT 解析/DRC（7 文件 + LICENSE）
docs/acceptance.md             逐项验收证据与边界
SKILL.md                       Agent Skill（宿主怎么用它做复盘/种疫苗/接种）
```

## 许可证与致谢

本仓库原创代码采用 MIT（见 [`LICENSE`](LICENSE)）。`vendor/easyeda-eprj3-skill/` 的
7 个文件及 LICENSE 来自 [easyeda/easyeda-eprj3-skill](https://github.com/easyeda/easyeda-eprj3-skill)
v2.2.13（MIT，commit `93c2598e19ca433f833a32ad727aaaf3543c37ac`），详见
[`vendor/easyeda-eprj3-skill/README.md`](vendor/easyeda-eprj3-skill/README.md)。
真实工程 fixture 与设计数据为作者自己的 STM32F103 Rev2 工程。

**演示视频：待补（本 README 的“作品材料”部分在录制后更新链接）。**

> 外部审查请先看 [`REVIEW.md`](REVIEW.md)：30 秒跑法、重点挑错清单、已知缺口。
