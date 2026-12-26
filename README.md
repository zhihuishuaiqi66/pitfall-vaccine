# 踩坑疫苗（pitfall-vaccine）· 把 AI 画板的翻车教训变成可执行护栏

[![CI](https://github.com/zhihuishuaiqi66/pitfall-vaccine/actions/workflows/ci.yml/badge.svg)](https://github.com/zhihuishuaiqi66/pitfall-vaccine/actions/workflows/ci.yml) · [公开仓库](https://github.com/zhihuishuaiqi66/pitfall-vaccine)

> **#嘉立创EDA AI生态热身赛** ｜ AI Agent 赛道
> 当前状态：**公开 GitHub 仓库已上线，Node 22/24 CI 全绿，证据可离线复核；演示视频已完成并公开，赛事作品已提交（官方页面显示「作品审核中」）。** 提交记录见 [docs/submission.md](docs/submission.md)。
> 快速阅读：[PROJECT_SUMMARY.md](PROJECT_SUMMARY.md)（一页项目说明） · [HANDOFF.md](HANDOFF.md)（交接与恢复）

一句话：**把一次真实翻车的现象、日志和 `.eprj3` 工程事实，复盘成一条能跑的护栏；每条护栏必须通过「坏板精确命中、修好板全过」双测，才准入库。**

核心分工：**AI 负责复盘、提议规则和按规则复核；确定性脚本负责判卷。** 它针对两类坑：
1. **几何 DRC 能抓到的坑**：3V3 断线、BOOT0 铜断开、GND 无铺铜（V001–V003）；
2. **几何 DRC 满分的参数坑**：22pF 晶振电容写成 22uF、BOOT0 下拉弱到 10MΩ（拓扑护栏 V002 仍判 PASS）、3V3 储能电容换成 1nF——这类故障 **DRC 0 error / 0 warning / 100 分**，只能靠读 BOM 参数与支路关系的护栏（V004–V006，声明式 JSON 规则）抓出来。

### 官方直播回放核对（2026-12-24）

嘉立创EDA 官方 B 站 2026-12-24 的 18:14 直播回放
[BV1u6S4zeE26](https://www.bilibili.com/video/BV1u6S4zeE26/) 讲了赛制、赛道、选题红线与奖励。
我们用 `video-study-notes` 只读画面（13 段 / 71 帧，不做音频转写）提取了对本项目最有用的部分；
详细窗口对照与原文见 [docs/official-live-2026-12-24.md](docs/official-live-2026-12-24.md)：

- **赛道**：工具生态赛道 = EDA 插件 / CLI·SDK·MCP / CI 脚本·转换器（**不强制接入大模型**，重精确度、性能边界与行业复用）；AI Agent 赛道 = 独立 Agent / Agent Skill / Workflow，并**鼓励多模型验证**。我们的 Agent Skill + 确定性判卷 + 3 家模型验证对上了 AI Agent 赛道。
- **不予立项红线**（画面原文节选）：只加按钮/换界面、简单复刻已有工具、缺实际场景、**未实质接入嘉立创 EDA 工程或用预设结果代替实际运行**、改名换壳、高度同质化。我们以真实 `.eprj3` capture + DRC 重算应对，派生快照都标 `derived-*`，没有把预设结果当 actual-capture。
- **时间别混**：主赛报名立项/作品提交到 **2027-02-12**；分享领券/发布作品的“作品发布截止”是 **2027-01-15**（更早）。若要领分享/点赞奖励，需在此前在抖音/B站/小红书/微信发布、公开并提交链接；主赛截止不能当作奖励截止。
- **发布要求**：视频 ≥60 秒；必须包含实际操作过程和最终效果，不接受纯宣传素材拼接；加 `#嘉立创EDA AI生态热身赛`；公开可访问；每人最多一份作品奖励、多平台取最高一条。已按官方要求完成 **126.13 秒**演示视频并公开（见下节）；主赛作品已提交，当前「作品审核中」。

## 演示视频（2026-12-26 完成并公开）

- **在线观看**：<https://zhihuishuaiqi66.github.io/pitfall-vaccine-demo/>（GitHub Pages 公开观看页，可直接播放；赛事规则发布平台不限）
- **说明页**：<https://github.com/zhihuishuaiqi66/pitfall-vaccine/releases/tag/demo-video-v1>
- **规格**：126.133 秒 · 1920×1080 · 30 fps · H.264 High + AAC LC 48 kHz 立体声；画内中文字幕 + 外挂 SRT
- **内容**：开场与面向初学者的痛点 → 病例 04（22pF 写成 22uF，几何 DRC 仍 100 分、V004 命中）→ 判卷原则与四道准入 → 四条真实后台命令（`npm test` 62/62、`vaccine test` 6/6、`verify-evidence`、`verify-reroute`，退出码均 0）→ 最新重排版 w06 与边界声明 → 三家模型历史实测存档 → 公开仓库 / Node 22–24 CI → 话题与仓库地址收尾
- **制作**：全程后台——无头 Chromium 逐帧渲染 3784 帧 + 真实后台命令 stdout 回放 + 真实客户端截图 + 云端 Edge 神经语音配音（`zh-CN-XiaoxiaoNeural`，+4%）；无桌面录制。`work/demo-video/`（gitignored）保留成片、字幕、封面、`ffprobe-receipt.json`、`RECEIPT.md` 与 118/118 声明审计；成片未作为二进制入库，公开播放走上面的 Pages 页面。
- **边界**：w06 是独立重排版成果，不进入旧 6 病例判卷体系；视频与回执均写明 w06 上离线 V001 的已知 D004 假阳性。CI 画面为真实 GitHub Actions API 响应渲染，不是页面截图；模型结果为历史存档（2026-12-24）。

---

## 30 秒跑起来（零 npm 第三方依赖，Node.js ≥ 20）

```bash
git clone https://github.com/zhihuishuaiqi66/pitfall-vaccine.git
cd pitfall-vaccine
npm test                                    # 40/40 + 10/10 + 12/12 = 62 项离线单测/mock（不调模型）
node bin/vaccine.mjs test                   # 6/6 个病例通过「坏 FAIL → 修复 PASS」协议
node bin/vaccine.mjs verify-evidence --include-archive   # 不联网离线重判已存档模型证据与快照期望
```

实测输出（退出码均为 `0`）：

```text
40/40 tests passed
10/10 model-eval mock tests passed
12/12 agent-synth tests passed

6/6 个病例通过「坏 FAIL → 修复 PASS」协议
病例快照与期望核验：PASS（6 个病例 / 12 份快照）
模型实测证据离线核验：PASS（活跃模型记录 3 份，用例判定 21 条，归档文件内部一致性 6 份）
Flow B 合成实验离线重判：PASS（2 个证据文件）
```

常用命令（全部只读用户工程）：

```bash
node bin/vaccine.mjs snapshot --project fixtures/stm32f103-rev2/project --design fixtures/stm32f103-rev2/design.json --out .tmp/snap.json
node bin/vaccine.mjs check .tmp/snap.json            # 全过 0 / 有命中 1 / 护栏 ERROR 2
node bin/vaccine.mjs check cases/04-crystal-cap-unit/bad.snapshot.json
npm run report-all                                  # 生成 docs/reports/case-01.html … case-06.html（离线 HTML+SVG 对比）
node scripts/cross-board-eval.mjs                   # 只读扫描本机 LCEDA-Pro 工程目录做跨板评估（不存在时只测基准板）
npm run model-eval                                  # 真实调模型：3 家 × 7 用例（OpenAI 兼容端点，环境变量见下）
npm run agent-synth                                 # Flow B Level-1 规则合成实验
npm run agent-synth:evidence                        # Flow B Level-2 盲证据反推实验
npm run verify-reroute                              # 独立重排版（新板 w06）离线只读核验：证据哈希、原生 DRC 回执、铜皮连通与截图链接
```

真实调模型的端点配置（只从环境变量读，Key 绝不入库）：默认 `http://127.0.0.1:8790/v1/chat/completions`（可用 `PITFALL_EVAL_ENDPOINT` 覆盖，Key 用 `PITFALL_EVAL_API_KEY`，默认本机桥占位值 `local-bridge`）。

---

## 最新重排版（独立）· 78 走线 / 43 过孔 / 双层实心 GND 铺铜（`w06`）

![最新重排版 w06 嘉立创EDA客户端整板真实截图](docs/assets/reroute/01-client-default-full-board.png)

上图是嘉立创EDA 专业版 **V4.1.128** 桌面客户端在 `w06` 状态下的**真实窗口截图**（`2560×1600`），不是渲染示意图。更多视角：
[L1 顶层铜单层](docs/assets/reroute/02-client-L1-top-copper.png) ·
[L2 底层铜单层](docs/assets/reroute/03-client-L2-bottom-copper.png) ·
[晶振与去耦特写](docs/assets/reroute/04-client-closeup-crystal.png) ·
[电源模块特写](docs/assets/reroute/05-client-closeup-power.png) ·
[SWD 局部特写](docs/assets/reroute/06-client-closeup-swd.png) ·
[复位与 BOOT 局部特写](docs/assets/reroute/07-client-closeup-reset-boot.png)。
完整说明、Gerber 辅助渲染图（明确标注非客户端截图）与原始证据链接见 [docs/reroute-report.md](docs/reroute-report.md)。

- **这是什么**：在独立工作副本上由人工规划模块摆位与逐段 45° 走线坐标后，调用嘉立创EDA **原生图元 API** 写入桌面客户端完成重新布局与布线（**零自动布局、零自动布线、零 Freerouting**，但不是鼠标 GUI 手拉拖拽）。器件从原板 445 段乱线 + GND 细线绕板，改为 78 段短直/45° 走线 + **L1/L2 两块 `GND` `solid` 实心 POUR**（非 FILL 冒充）+ 43 个过孔。未改原理图/封装/BOM/板框/2 层结构，未放宽 DRC 规则。
- **版本口径**：旧原板 `r00`（即下方 6 病例旧 fixture）→ 中间里程碑 `w05`（74 线/41 孔）→ 最终正式接入 **`w06`**（78 线/43 孔，经用户拍板）。`w05 → w06` 是在用户批评“3V3 滤波/去耦支路、差分等长”后做的增量：核实 `VDDA`/`VBAT` 在原理图已与 `3V3` 并接且无独立磁珠（受不改原理图约束未加器件）、全板原生 `getAllDifferentialPairs()` 为 `[]`（无 USB D+/D− 差分对，不做无意义绕线）后，用 EDA 原生 API 增补 **4 段短线 + 2 颗 GND 过孔**改善去耦铜路径与地回流。
- **独立存放、不顶替旧病例基线**：新工程入库在 [`fixtures/stm32f103-rev2-rerouted/`](fixtures/stm32f103-rev2-rerouted/)（逐字节复制自保存工作工程），证据与哈希清单在 [`evidence/reroute/`](evidence/reroute/)。**它不进 `cases/` 的 `expectedFailIds` 病例协议，也不宣称它通过 6 支疫苗护栏**（见下方离线引擎边界）。

### 旧原板 / 中间版 / 最新重排版定量对照

数据来源：保存重开快照 `r00_*` / `w05_*` / `w06_*` 实测汇总 [`board-metrics.json`](evidence/reroute/board-metrics.json)（原生 DRC 来自 EDA 客户端 `R.checkDetailed`，非离线引擎分数）：

| 指标 | 旧原板 `r00` | 中间里程碑 `w05` | **最新重排版 `w06`** | `w06` 相比 `r00` |
|---|---:|---:|---:|---:|
| 走线段数（LINE） | 445 | 74 | **78** | **-82.5%** |
| 走线总长（mm） | 368.023 | 252.156 | **257.285** | **-110.738 mm（-30.1%）** |
| GND 显式细线长度（mm） | 141.803 | 5.122 | **7.122** | **-95.0%**（GND 改由双层铜皮承载） |
| 过孔 / 铺铜 POUR / FILL | 17 / 0 / 0 | 41 / 2 / 0 | **43 / 2 / 0** | GND 过孔 36 颗、3V3 7 颗 |
| 90° 折弯 / 45° 折弯（0.03mm 聚类度=2 节点口径） | 333 / 0（另 11 个回头小段等 other） | 20 / 19 | **19 / 21** | 90° 折弯减少 **94.3%**，无其他角度拐点 |
| 原生 DRC / 原生飞线 | `passed` (0) / `0` | `passed` (0) / `0` | **`passed` (0) / `0`** | Connection/Clearance/Netlist Error 全 0 |

- **去耦拓扑改善（看铜皮路径，不吹直线距离）**：5 个供电脚 `U1.1/9/24/36/48` 到最近电容的**铜路径距离**全部在 **`3.05–4.12 mm`**（`w05` 时 `U1.1`(VBAT) 最近为 `9.63 mm`，`w06` 到 C6 缩至 **`3.79 mm`**）；电容 GND 端到最近地孔距离 `C5.2` `5.74→1.0 mm`、`C6.2` `5.08→1.0 mm`，5 颗 3V3 电容地端全部 ≤`2.06 mm`。**反面指标也如实给**：5 个供电脚到最近电容焊盘的**欧氏直线距离**平均 `3.352 mm` 比旧原板 `2.624 mm` 略大约 `0.73 mm`（摆位在 `w05/w06` 未变，改善在铜皮拓扑与地平面回流）。
- **未独立验证/边界必须知道**：
  1. **本次接入未在实时 EDA 会话里重开验证**：2026-12-25 接入核验时旧 invoke 会话已失效（`SESSION_NOT_FOUND`）；原生 DRC=0、飞线=0 核对的是作者保存重开回读快照（`stamp` 内 7 个文件 SHA-256 **7/7 自洽**）与 `.epro2` 备份哈希（`w06.epro2` SHA `cbb190d0…`），加上本次对磁盘原生 `.epcb2` 的离线解析复算。
  2. **辅助脚本保留非零读数不洗绿**：在 `w06` 上实跑 `acute_angles` 为 `blocking=0, review=11`（10 直角+1 锐角接触，**退出码 3**）；`fanout_gate` 为 **`blocked=13, review=30`**（**退出码 2**：其中 11 个既有孔在 `0.2mm` 阈值临界，另 2 个是 `w06` 新增 GND 孔的 `closer_sample`）。这些均通过原生 DRC 净距（Clearance Error=0），但我们没有改阈值凑 0。
  3. **离线疫苗引擎结果与新板不同口径**：修复 `drc.js` 把空 body 删除墓碑当走线/过孔的 bug 后，离线重抓图元精确为 `96 pads / 78 tracks / 43 vias / 2 pours`；但 vendored 离线 DRC 的中心线连接模型窄，误报 `3V3`（38nm 中心线序列化微差、铜皮重叠 99.99%）与 `NRST`（走线穿焊盘中段但端点在外）共 **2 条 `D004`**，离线判卷 **`V001` FAIL、`V002–V006` PASS**。我们回退了会改变旧病例 01 分组哈希的 `connected()` 修改（只保留墓碑过滤），在核验脚本里用独立**铜皮重叠并查集**证明全部 **13/13 个多焊盘网络均为 1 个铜连通组**（且揭示单文档流 `w06_src.txt` 无 FOOTPRINT 子文档导致 `pads=0` 的“空集假 0 error”不能作证据）。
- **一键复核新板（离线、只读、退出码 0）**：

```bash
npm run verify-reroute    # 检查 52 项新证据 SHA、旧 fixture 8 项 SHA 不变、原生 DRC/飞线回执、铜皮连通与文档链接
```

---

## 6 个可运行病例（全部来自同一个真实 `.eprj3` 工程）

基础工程是作者 2026-12-23 用嘉立创EDA专业版构建的 **STM32F103 最小系统 Rev2**：22 个物理器件、13 个网络、96 个物理器件引脚（65 连网 + 31 个 `NO_CONNECT`）+ 40 个电源符号引脚、96 个 PCB 焊盘、445 条走线、17 个过孔。原工程只读存放在 [`fixtures/stm32f103-rev2/`](fixtures/stm32f103-rev2/)。

> **新旧板关系说明**：本节“6 个可运行病例全部来自同一个真实 `.eprj3` 工程”仍然成立，指的是上面的**旧板历史 fixture** `fixtures/stm32f103-rev2/`——旧板 445 段乱线是病例回归所绑定的历史“坏底板/故障注入基线”，不代表本项目的最新布局布线能力。最新重排版单独存放在 `fixtures/stm32f103-rev2-rerouted/`，**不是**当前 6 病例的哈希基线。

| 病例 | 故障类型 | 坏快照实际结果（真实重抓 + DRC 重算） | 目标疫苗 | 好快照 |
|---|---|---|---|---|
| [01 3V3 未完全连通](cases/01-3v3-open/case.md) | 铜连通 | 删 10 条 3V3 走线：tracks 435，D004 `3V3`（16 pads / 11 groups）+ D006，score 84，`failIds=[V001,V003]` | **V001** | `fixed.snapshot.json` 全 PASS |
| [02 BOOT0 铜断开](cases/02-boot0-floating/case.md) | 铜连通 | 删全部 4 条 BOOT0 走线：tracks 441，D004 `BOOT0`（2 pads/2 groups）+ D006，score 84，网表仍有 R2.1/U1.44，`failIds=[V002,V003]` | **V002** | 同上 |
| [03 GND 无铺铜](cases/03-no-pour/case.md) | 铺铜 | **原工程原样 capture**：D006、`pours=0`、tracks 445、0E/1W/score 96，`failIds=[V003]` | **V003** | 同上 |
| [04 晶振电容 22pF→22uF](cases/04-crystal-cap-unit/case.md) | 参数（DRC 盲区） | `.esch2` 给 C8 注入 `Value="22uF"`：**DRC 0E/0W/100 分**、tracks 445、pours=1，只命中 `V004` | **V004**（JSON DSL） | 同上 |
| [05 BOOT0 下拉 10k→10MΩ](cases/05-boot0-pull-strength/case.md) | 参数（DRC 盲区） | 给 R2 注入 `Value="10M"`：**DRC 100 分、拓扑护栏 V002 仍 PASS**，只命中 `V005` | **V005**（JSON DSL） | 同上 |
| [06 储能电容 10uF→1nF](cases/06-decoupling-bulk-value/case.md) | 参数（DRC 盲区） | 把 3V3 上的储能电容 C2 从 10uF 注成 1nF：**DRC 100 分**，只命中 `V006` | **V006**（JSON DSL） | 同上 |

**快照来源诚实标注（每份快照自带 `fixture` 字段）：**
- **实际 capture**：只有 `03-no-pour/bad.snapshot.json` 是 `fixture.kind = actual-capture`。
- **派生故障 `derived-fault`**：01/02 在临时工程副本删走线后重抓；04–06 在带健康铺铜的临时副本 `.esch2` 里给目标器件追加/覆盖 `Value` ATTR 后重抓（等价于在 EDA 属性面板改参数值），`fixture` 记录被删线 ID 或注入参数。
- **派生处理 `derived-treatment`**：`cases/00-healthy.snapshot.json` 与各病例 `fixed.snapshot.json` 是在临时副本 `.epcb2` 追加一条 GND `POUR` 记录后重抓的，经真实 DRC 验证（0E/0W/100 分、多边形 4 顶点有效）。**它不是 EDA GUI 里的真实铺铜操作，也没有改动原 fixture。**
- 历史 2026-12-23 19:14 那次事故（tracks 339 / vias 9）只有会话摘录 [`fixtures/stm32f103-rev2/incident-2026-12-23-1914.md`](fixtures/stm32f103-rev2/incident-2026-12-23-1914.md)，和 01 的回归副本不是同一文件状态，本仓库不混为一谈。

### 旧 fixture 历史报告截图（病例坏板/修复对照，仅用于规则回归，不是最新布线成果）

> **旧 fixture 历史提醒**：下面两张截图来自**旧板 fixture 的病例 01 坏板/修复对照**与**病例 04 参数坑回归**，仅用于展示护栏判卷与几何还原报告能力，**不是本项目最新重排版的布线成果**。最新布线成果请看上方「最新重排版（独立）」客户端截图。

病例 01 左图按 `fixture.deletedLineIds` 精确绘制 **435** 条剩余真实走线（不是拿健康图冒充坏板），D004 涉及 3V3 的走线标红，右侧为修复后 445 条走线全通的对比：

![病例 01 报告](docs/assets/case-01-report.png)

病例 04 两块 PCB 图几何完全一样（都是 445 线、DRC 100 分），差异在下方 BOM 表橙色高亮行（C8 22uF vs 22pF）与 V004 单护栏 FAIL：

![病例 04 报告](docs/assets/case-04-report.png)

---

## 6 支护栏与 JSON 规则引擎

| ID | 文件 | 类型 | 判定要点 | 主要适用域 |
|---|---|---|---|---|
| `V001` | [`guards/V001-3v3-fully-connected.mjs`](guards/V001-3v3-fully-connected.mjs) | JS 纯函数 | `tracks` 非正整数或 D004 被跳过 → 保护性 FAIL；D004 优先看 `f.net === '3V3'`（无 `net` 才解析 msg，`3V3A`/GND 不误报） | 有 `3V3` 网络的设计 |
| `V002` | [`guards/V002-boot0-not-floating.mjs`](guards/V002-boot0-not-floating.mjs) | JS 纯函数 | 遍历所有 R 候选，要求同一电阻不同脚分别接目标启动脚（默认 `U1.44`，可 `config.boot0Pin` 改）与 GND；拒绝 BOOT0∩GND 短路；查 `pcb.nets` 与 D004 BOOT0 | 有 BOOT0 的 MCU 设计 |
| `V003` | [`guards/V003-gnd-pour-required.mjs`](guards/V003-gnd-pour-required.mjs) | JS 纯函数 | D006 或 `pours` 非正整数 → FAIL；有 `pourDetails` 时要求存在 `kind==='POUR'`（`FILL` 不算）且 `net=GND`、`hasValidPolygon=true` | 通用铺铜规范（非致命电气故障） |
| `V004` | [`guards/V004-crystal-load-cap.json`](guards/V004-crystal-load-cap.json) | JSON DSL | `OSC_IN`/`OSC_OUT` 到 `GND` 各至少有 1 颗 `[5pF, 47pF]` 负载电容 | **独立外置晶振**设计（模组内置晶振板域外） |
| `V005` | [`guards/V005-boot0-pulldown-value.json`](guards/V005-boot0-pulldown-value.json) | JSON DSL | BOOT0 到 GND 有 `[1kΩ, 100kΩ]` 下拉电阻，`targetPin=U1.44`、未直连对端短路（补 V002 不查阻值盲区） | BOOT0 / STM32 启动电路 |
| `V006` | [`guards/V006-3v3-decoupling-bands.json`](guards/V006-3v3-decoupling-bands.json) | JSON DSL | `3V3↔GND` 至少 2 颗 `[10nF,1uF]` + 至少 1 颗 `[1uF,47uF]` | 3V3 去耦（模组集成去耦场景阈值偏严，见跨板实测） |

**经验阈值声明**：5pF–47pF、4.7k–47kΩ、1k–100kΩ 等数值均为**项目工程经验阈值**（写在规则 JSON 的 `min`/`max` 中可调），**不是国标强制值**。

### 声明式 JSON 规则引擎（`lib/rule-dsl.mjs`）

- `when` 描述**故障条件**，求值为 `true` 判 FAIL。支持 `all / any / not` 组合与 `drc_has / drc_clean / tracks_min / pour_on_net / pin_in_net / pin_connected / nets_disjoint / pcb_pins_present / pull_resistor / cap_between_nets / bom_count` 原子算子。
- 严格 schema：拒绝拼错字段（如把 `minCount` 写成 `mincount`）；嵌套 ≤8 层、节点 ≤64；电阻阻值区分大小写 `m`/`M`，电容字符串阈值**必须带单位**（禁止裸 `"22"`）；IEEE754 15 位有效数字归一化消除 `10uF == 10e-6` 浮点毛刺；`cap_between_nets` 与 `bom_count` 缺省 `minCount=1`（修过“描述写默认 1、底层按 0 算导致 `not(...)` 恒 false”的真实 bug，已写回归测试）。

### BOM 参数提取与料号兜底（`lib/snapshot.mjs`）

`readBom` 排除位号含 `?` 的占位符（如 `Netport`）和 `Add into BOM=no` / `Convert to PCB=no` 的项。参数值 `valueSource` 优先级：
`schematic.Value`（.esch2 实例覆盖） > `schematic.Name`（非 CAP/RES/IND/LED 泛型） > `design.parts` > `schematic.DeviceName`（非泛型） > **`mpn-pattern`**（保守解码三星/国巨常见阻容料号，如 `CL10C220JB8NNNC`=22pF、`CC0603KRX7R9BB104`=100nF、0603WAF 电阻码） > `none`（`value=null`）。

---

## EDA 接入方式（按官方规则允许的 `.eprj3` 实质接入）

- 实质解析嘉立创EDA专业版 `.eprj3` 文件夹工程（`.esch2` / `.epcb2` / `design.json`），使用 vendored MIT 开源 [`easyeda-eprj3-skill`](vendor/easyeda-eprj3-skill/) v2.2.13（commit `93c2598e…`）的 `netlist.js` / `drc.js` / `eprj3.js` 计算网表与离线 DRC。
- **NC 口径**：解析 `.esch2` 的 31 条 `ATTR NO_CONNECT=yes` 映射为 `U1.x`，传入 `runDrc(..., { placedOnly: false, noConnect })`，消除假 D007 警告。`NO_CONNECT` 是设计不连接，不等于 DNP 不贴装。`stats.pinCount = 136 = 96（物理引脚） + 40（电源符号引脚）`，96 物理引脚 = 96 焊盘。原样工程重抓与 `cases/03-no-pour/bad.snapshot.json` `deepEqual`（测试第 1 项锁定）。
- **不带 `--design` 的注意点**：若用户工程目录没有 `design.json`，vendored DRC 使用默认间距规则（`clearance=10mil`）会报大量 `D001` 间距问题；跨板报告已专门区分 `D001` 默认间距差异与 `D004` 真未连通。
- **`lceda-pro doctor` 原始回执已存档**：[`evidence/lceda-doctor.json`](evidence/lceda-doctor.json)（2026-12-24 运行，`exitCode=0`，stdout `{"ok":true,"value":{"endpoint":"JLCEDAPro505af9f5","connected":false,...},"durationMs":88}`）。`connected:false` 表示当时编辑器桥未连上；2026-12-23 报名前那次 `connected:true` 没有存档原始回执，本仓库**不作为证据声称**。

---

## AI Agent 验证（真实跑了 3 家模型，如实报告非满分结果）

验证全部通过本机 OpenAI 兼容桥真实调用，记录原始 `content`、`responseModel`、`usage`、延迟、解析错误、引擎答案与哈希绑定，且支持**不联网离线复核**。判卷从不由模型完成。

### 一、目录驱动判定对照实验（`scripts/model-eval.mjs` + `prompts/review-v2.md`）

与早期 `review-v1` 的关键区别：
- **防答案泄漏**：发给模型的 `snapshot` 摘要**剔除了 `fixture`（含注入方法、被删线 ID）、`sources` 和 `project.source`**；旧版把含故障答案的 `fixture.method` 发给模型属于标签泄漏，已修复。模型只能看护栏目录 `ruleCatalog`（由各护栏 `ruleText` / `describeRule` 生成）与电气/BOM/DRC 事实。
- **7 个用例**：1 份健康对照 + 6 份病例 bad（覆盖全部 6 支护栏）。
- 严格契约：`overall` 与 `hits`（字典序、无重复、合法 ID）必须与本地 `checkSnapshot` 完全一致；`reason` 非空且 JS 长度 `≤120`；响应 `model` 字段必须存在且等于请求模型（缺失或不符均 `modelMismatch=true` 判 `ok:false`）。
- 本次跑测绑定：代码里程碑 `3dc42e8`，`gitDirty:false`，`prompts/review-v2.md` SHA-256 `03f6d9e9e8fb9ca47ecad0e2f13b40ba8c0139a55d5847fac3ecff9a859fcd5f`。

| 模型 | 响应 `model` | 00 健康 | 01 | 02 | 03 | 04 | 05 | 06 | 汇总 |
|---|---|---|---|---|---|---|---|---|---|
| `deepseek-v4.1-flash` | 一致 | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | **6/7** |
| `kimi-k3` | 一致 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **7/7** |
| `qwen3.8-max` | 一致 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **7/7** |

**DeepSeek 失败的真相（不掩饰）**：第 `02` 例它的 `hits` 判断是 `["V002","V003"]`（方向正确），但 `reason` 写了 **125 个 JS 字符，超过 120 上限**，被 `parseAnswer` 判为 `parseError`（`'reason' is 125 JS chars, must be <= 120`），该例 `ok=false`，导致 `model-eval` 脚本按规则退出码 1。我们没有放宽 120 字上限凑全过、也没有重抽直到过——原始响应保留在 [`evidence/model-runs/deepseek-v4.1-flash.json`](evidence/model-runs/deepseek-v4.1-flash.json)。这说明：模型懂规则不等于稳定遵守输出格式契约。旧版 v1 证据已被脚本自动归档进 `evidence/model-runs/archive/`。

### 二、Flow B 规则合成对照实验（模型自己写护栏，`scripts/agent-synth.mjs`）

4 个库外新任务（不让模型照抄 V001–V006 原题）：T1 NRST 上拉电阻（4.7k–47kΩ）、T2 NRST 复位电容（47nF–220nF）、T3 BOOT1 下拉电阻（1k–100kΩ）、T4 LED 限流电阻（100Ω–10kΩ）。坏样本分别把目标电阻/电容改成 `1M` / `1uF` / `0Ω` / `10Ω`，干扰负样本把**另一颗无关器件**改成同样异常值。判卷 5 项全过才算 PASS：DSL schema 严格合法、bad 命中（`when=true`）、healthy 不触发、干扰负样本不触发、**4 个边界探针**全过（上下含端点值应 PASS、区间外侧邻值应 FAIL）。

**为什么加边界探针**：实测发现只测“极端 bad + healthy + negative”时，模型会写出比参考区间宽得多/窄得多但刚好括住极端值的规则（例如把 NRST 电容写成 10nF–470nF 或上拉写成 1k–100kΩ），也能蒙混过关。加入边界探针后，这类“过宽阈值括弧”会被当场抓出并触发修正反馈。本地测试反馈闭环是公开披露的（第 2–3 轮输入附带离线测试失败原因，**`pass≤3` 绝不冒充盲写一次过**）。

**实测结果（3 家真实模型，`max_tokens=6000`，`temperature=0`）：**

| 实验档位 | 给模型的信息 | 指标 | DeepSeek `v4.1-flash` | Kimi `k3` | Qwen `3.8-max` |
|---|---|---|---|---|---|
| **Level-1 规格→规则** | 明确给出目标网络、合格区间规格 + DSL 规范（含范例数值） | **pass@1 盲写一次过** | **4/4 (100%)** | **4/4 (100%)** | **4/4 (100%)** |
| 同上 | 同上（上限效应明显） | pass≤3（测试反馈 ≤3 轮） | 4/4 (100%) | 4/4 (100%) | 4/4 (100%) |
| **Level-2 盲证据反推** | 只给健康参考板与待检板 BOM + 一句通用症状；不给目标网络名与区间，系统提示词示例中性化 | **pass@1 盲写一次过** | **1/4 (25%)** | **1/4 (25%)** | **2/4 (50%)** |
| 同上 | 第 2–3 轮允许收到具体未通过的探针值与期望反馈 | **pass≤3（测试反馈 ≤3 轮）** | **4/4 (100%)** | **4/4 (100%)** | **4/4 (100%)** |

Level-2 真实失败原因举例（全部原样存盘于 [`evidence/agent-synthesis/synthesis-evidence-runs.json`](evidence/agent-synthesis/synthesis-evidence-runs.json)）：
- DeepSeek T1 首轮写 `min=1000Ω, max=100000Ω`（1k–100kΩ 太宽），被 `2.2kΩ`、`100kΩ` 两个应触发探针拦截，第 2 轮改对；
- Kimi T4 首轮写 `220Ω–4.7kΩ`（上限太窄），被 `100Ω`、`10kΩ` 两个应正常探针拦截，第 2 轮仍未改对，**第 3 轮才 PASS**；
- Qwen T1 首轮上限写 `100000Ω` 过宽，第 2 轮改对。

**这组结果说明了什么（以及没说明什么）**：
1. **证明了**：给定真实工程 BOM 证据，模型确实能自己找到异常器件、认出 `pinNets` 对应网络并生成合法 JSON 护栏（Level-2 全部在 ≤3 轮内成功）；同时，**盲写一次命中率只有 25%–50%，确定性测试判卷 + 失败反馈闭环对收敛至关重要**——这是项目“AI 提议、脚本判卷”架构的直接实证。
2. **没有证明（诚实边界）**：Level-2 仍提供了“健康参考板 BOM 做对比”，且每块 bad 板只有 1 个参数被改。它没有测“多块故障交织、无健康参考板、连参考阈值都要模型自己查手册决定”的开放式现场诊断；而且 Level-2 的 `pass≤3` 三家最终都收敛到 100%，**在 4 题小样本下不足以排出三家模型规则归纳能力的稳定高低名次**。样本量小（每档 4 题）也是统计局限。

### 证据防篡改与离线复核（`lib/verify-evidence.mjs`）

`node bin/vaccine.mjs verify-evidence --include-archive` **完全不联网、不调模型**，执行：
- 病例：重算 12 份 bad/fixed 快照的引擎结果与 `case.json` 的 `expectedFailIds` 精确相等、fixed 全 PASS、`00-healthy` 文件字节哈希一致；
- 目录驱动模型证据：重算 `promptSha256`、7 个 `snapshotSha256`、6 个 `guardHashes`、3 个 `engineHashes`、逐例 `requestBodySha256`（用当前 `ruleCatalog` 重建请求体比对），重新 `parseAnswer`、重跑 `checkSnapshot` 核对 `ok` 与 `passed` 汇总；`archive/` 内历史证据只查内部自洽不强行套新哈希；
- Flow B 证据：校验 `dslEngineSha256`、`scorerSha256`、系统/逐轮提示词 `promptSha256`（用重解析的历史候选重建多轮请求）与快照哈希，从原始 `content` 重新提取 JSON 并用 `scoreCandidate`（含边界探针）重判，核对 `modelMismatch` 约束、`oneShotPass`/`passAtMost3` 与 `summaryByModel`。
篡改测试已证明改 `content`、改 `extractedRule`、翻转 `ok` 都会报错。

---

## 跨工程误报与故障迁移验证（4 块真实板，`scripts/cross-board-eval.mjs`）

除仓库基准板外，对本机 `Documents/LCEDA-Pro/projects` 下另外 3 个真实 LCEDA-Pro 工程做了**只读**测试（运行前后全文件 SHA-256 校验一致，`readOnlyVerified=true`；报告只存聚合结果、通用引脚/网络名与文件哈希，不存用户绝对路径和私有几何快照）。完整报告：[`docs/cross-board-report.md`](docs/cross-board-report.md)，证据 JSON：[`evidence/cross-board/cross-board-results.json`](evidence/cross-board/cross-board-results.json)（绑定 `gitCommit=fcbcea9b…`，`gitDirty=false`）。

| 工程 | 物理 BOM / tracks / pours | 原始 raw `failIds` | 适用域内 in-domain `failIds` |
|---|---|---|---|
| 基准 STM32F103 Rev2 | 22 / 445 / 0 | `V003` | `V003` |
| `DSH_ESP32-C3迷你板` | 20 / 1145 / 0 | `V002,V003,V004,V005,V006` | `V003, V006` |
| `DSH_LED板`（仅 3 器件小灯板） | 3 / 49 / 0 | `V001`–`V006` 全触发 | `V003` |
| `DSH_STM32最小系统` | 23 / 5025 / 0 | `V001, V002, V003` | `V001, V002, V003` |

**这次跨工程测试真抓出并修好了我们自己的 2 个 BOM bug**：
1. 无 `design.json` 的真实工程把参数放在厂商料号名里（如 `CL10C220JB8NNNC` 22pF），原提取器读出 `value=null` 导致 V004 在健康的 22pF 晶振电容上误报——加入保守 `mpn-pattern` 解码后修复；
2. `Netport` 的位号 `?` 被混进 BOM 当物理器件——过滤含 `?` 位号并尊重 `Add into BOM`/`Convert to PCB` 标志后修复（那块 STM32 板 `BOM=23 == 网表器件=23`，参数护栏 V004–V006 全部 PASS，剩下的 V001/V002/V003 是该板真实的 3V3 两铜皮孤岛、BOOT0 D004 和无铺铜问题）。

**跨板故障迁移探针 4/4 通过**：不写死位号、按目标板自身 BOM 网络定位——在基准板 C8 注 22uF、另一块 STM32 板 C1 注 22uF（触发 V004），在两块板各自 BOOT0-GND 下拉 R2 注 10MΩ（触发 V005），坏快照命中且修好后全 PASS（注意非基准板因无 `design.json` 使用默认 10mil 间距规则，DRC 总分基数含大量 D001，探针关注的是 V004/V005 在 bad→fixed 的变化）。

**暴露出的真实泛化局限（同时报告 raw 与 in-domain，绝不拿过滤后数字掩盖原始 FAIL）**：
- V004/V005 假定 STM32 风格的 `OSC_IN/OSC_OUT` 网络名与 BOOT0/`U1.44`，ESP32-C3 模组内置晶振、无 BOOT0 网络，套上去就 raw FAIL（因此 `domainApplicability` 只作为透明的分层参考）；
- V001/V006 假定电源网络名叫 `3V3`（LED 小板电源叫 `VCC`）；
- V006 的“≥2 颗 10nF–1uF”对模组已内置去耦的 ESP32-C3 方案偏严（外部只有 1×10uF + 1×100nF 也判不达标）；
- `domainApplicability` 是作者按网络/器件特征写的启发式（见 `scripts/cross-board-eval.mjs` 并有单测），不是自动真值。

---

## 目标验收表（对照立项与赛事规则）

| 编号 | 目标 | 验收证据 | 状态 |
|---|---|---|---|
| G1 | 实质接入嘉立创EDA 工程（`.eprj3`） | 真实解析 `.esch2`/`.epcb2`/`design.json` + vendored DRC；原板重抓与 03 bad `deepEqual`；跨 4 块真实板测试 | ✅ 完成 |
| G2 | 接入大模型（AI Agent 赛道） | 目录驱动判定模型实验 + Flow B 规则合成实验（模型真实写规则入库前测试），3 家模型实测记录落盘 | ✅ 完成（DeepSeek/Kimi/Qwen） |
| G3 | ≥3 个可运行案例，坏 FAIL→修复 PASS | `node bin/vaccine.mjs test` **6/6** 通过；`expectedFailIds` 精确匹配；`verify-evidence` 离线复核通过 | ✅ 完成（6 个） |
| G4 | 同版本、同案例至少 1 家模型实测 | 同 `review-v2.md`（sha256 `03f6d9e9…`）+ 同 7 快照哈希 + 同 6 护栏哈希实测 3 家：DeepSeek **6/7**、Kimi **7/7**、Qwen **7/7**；满足 ≥1 家实测要求 | ✅ 完成 |
| G5 | 判卷确定性、异常隔离、误报控制 | 判卷纯函数零网络；护栏异常 `ERROR` 退出码 2 不计 `failIds`；62 项单测/mock 全过 | ✅ 完成 |
| G6 | 可复现、跨机、字节确定性 | `.gitattributes` `* -text`；`autocrlf=true/false` 干净克隆在 Node v22.23.2 与 v24.19.0 下全过，重建病例和 HTML 报告后 `git status` 0 差异；GitHub Actions 已上线，Node 22/24 两档 CI 全绿（含重排版核验） | ✅ 完成 |
| G7 | 中文 README + 目标验收表 | 本 README + 本表 + [`docs/acceptance.md`](docs/acceptance.md)（含命令原始输出与退出码） | ✅ 完成 |
| G8 | 诚实标注派生快照、不夸大模型能力 | `fixture.kind` 徽章、README 数据来源节、报告顶部声明、跨板 raw/in-domain 双列、DeepSeek 6/7 如实保留 | ✅ 完成 |
| G9 | 公开 GitHub 仓库 + 连续真实 commit | 已上线公开仓库 [zhihuishuaiqi66/pitfall-vaccine](https://github.com/zhihuishuaiqi66/pitfall-vaccine)；连续主题 commit 已推送，Node 22/24 CI 全绿；推送前仅将提交邮箱换为 GitHub noreply，未改文件内容和主题顺序 | ✅ 完成 |
| G10 | 演示视频 | **已完成并公开**：126.13 秒 1080p30 中文字幕成片，公开观看页 <https://zhihuishuaiqi66.github.io/pitfall-vaccine-demo/>；含真实后台命令回放、真实客户端截图、病例 04 / w06、模型实测与边界声明；制作包 `work/demo-video/`（gitignored） | ✅ 完成 |

官方赛事规则链接：[活动主页](https://oshwhub.com/activities/ai-hardware-tool-ecosystem)、[规则说明文章](https://oshwhub.com/article/article_lmhssouw)（截止日期 2027-02-12；参赛作品需带话题 `#嘉立创EDA AI生态热身赛`）、[2026-12-24 官方直播回放要点与对照](docs/official-live-2026-12-24.md)。请提交前自行核对立项审核通过时间与报名要求。

---

## 已知限制与未验证项（不藏）

1. **未做 `lceda-pro invoke` 实时采集（指 6 个病例采集链路）**：当前 6 病例走官方允许的 `.eprj3` 离线文件解析路径；`lceda-pro doctor` 存档回执为 `connected:false`。独立重排版 `w06` 的重排与铺铜过程本身是在桌面客户端里通过官方 `lceda-pro invoke` + 原生 API 完成的，但其病例级 `vaccine` 采集未接入实时 invoke。
2. **6 个病例的健康对照与 `fixed` 未在 EDA GUI 里真实铺铜**：病例 `derived-treatment` 快照是脚本在临时副本 `.epcb2` 加一条 POUR 记录后重抓的派生快照，不是 GUI 铺铜命令产出。注意这与上方独立重排版 `w06` 区分：新板的 `GND_TOP_SOLID/GND_BOT_SOLID` 是 EDA 客户端原生 `POUR` 铺铜对象（`pourFillMethod="solid"`，回读 `primitiveType="Pour"`）。
3. **离线 DRC 不是官方客户端 DRC 的逐字节替代**：使用 vendored `easyeda-eprj3-skill` 2.2.13（`drc.js` 含本地空 body 删除墓碑过滤补丁），不含完整 DFM/EMC/信号完整性/电源完整性分析，也不做 SPICE 或上电实测。其 D004 连接模型只看中心线/端点，在新板 `w06` 上误报 2 条 `D004`（已在「最新重排版」节与报告中定量证明并保留边界，不改旧病例哈希洗绿）。
4. **多页/多 PCB 范围**：`readBom` 与 `injectSchValue` 已支持跨 `.esch2` 页面查找，`NO_CONNECT` 跨 sheet 合并；但离线 DRC 只对主 PCB `all.pcb[0]` 跑，多板工程未实测。
5. **V001/V002/V003 的残余边界**：V001/V006 依赖 `3V3` 命名；V002/V005 默认 `U1.44`（可通过 `config.boot0Pin` 配置脚位但 V005 JSON 的 `targetPin` 是固定字段需同步改规则）；V003 只验证 GND 存在有效铺铜多边形与无 D006，不验证铺铜面积是否覆盖每一个 GND 焊盘。
6. **DSL PASS 分支的 evidence 噪音**：`not(...)` 判 PASS 时会把内部不合格的候选器件也列在子条件 notes 里（如 V006 PASS 时列出“C3 100nF 超出 [1uF,47uF]”），阅读 summary 以首行总结为准，后续可把 PASS 分支 evidence 精简（P2 美化项）。
7. **Flow B 实验规模**：每档 4 个任务、样本少；Level-2 提供健康参考 BOM 且单变量注入；多轮修正依赖离线测试反馈，不等于开箱即全自动运维 Agent。
8. **跨板证据可移植性**：仓库已提交 4 块板的聚合报告与哈希供离线阅读；在其他电脑重跑 `node scripts/cross-board-eval.mjs` 时，若本机没有那 3 块私有板，只会测仓库自带基准板（原始 4 板证据已提交存档）。
9. **AI Agent 赛道定位说明**：本项目的 Agent 属性体现在「宿主 Agent 读快照/故障复盘 → 提议 JSON DSL 或 `.mjs` 规则（`SKILL.md` 流程 B）→ 确定性双测与扰动/探针准入 → 入库接种」工作流，以及 Flow B 可复现的模型规则生成与自纠实验；而不是聊天框里裸模型直接给板子打 PASS/FAIL。这一点在提交材料中已如实降调说明。
10. **赛事提交状态（2026-12-26）**：公开 GitHub 仓库、Node 22/24 CI、演示视频与作品提交均已完成——视频公开在 <https://zhihuishuaiqi66.github.io/pitfall-vaccine-demo/>，作品已提交，官方页面显示「作品审核中」（提交记录见 [docs/submission.md](docs/submission.md)）。若要领官方的分享/点赞奖励，发布作品截止 **2027-01-15**（早于主赛 2027-02-12）；视频目前发布在 GitHub Pages，**尚未在抖音/B站/小红书/微信发布**，如需分享/点赞奖励需另行在这些平台发布并提交链接。

## 作品差异化（相对常见公开检查类项目）

同类公开项目如 [boardproof-agent](https://github.com/minrbook/boardproof-agent)、[assertboard](https://github.com/hyr106/assertboard)、[lceda-guard](https://github.com/wangpeng3177/lceda-guard)、[jlc-guard](https://github.com/z1749922757/jlc-guard)、[eprj3-eco-pilot](https://github.com/aidileide/eprj3-eco-pilot) 各自覆盖 EDA 检查/断言/Agent 方向。本项目不跟别人拼规则数量，差异点集中在四件可核验的事：
1. **专攻 DRC 满分的参数盲区**（V004–V006）并证明拓扑护栏 V002 对 10MΩ 弱下拉失盲；
2. **JSON DSL + 扰动负样本 + 边界探针准入**，用 Level-1/Level-2 实测证明模型盲写只有 25%–50% 一次过、离线测试反馈闭环把三家都拉到 4/4；
3. **离线零网络证据复核器**（重算哈希链、请求体与多轮提示词、重判原始响应）+ 精确还原 435 条真实走线的 SVG 对比报告；
4. **拿多块真实非配套工程做只读跨板压测**，公开 raw 与 in-domain 差异、抓出并修复自身 BOM 提取缺陷、承认经验阈值在模组板上的过严边界。

## 仓库地图

```text
PROJECT_SUMMARY.md              一页项目说明：对象、成果、不能夸大与仍待办
HANDOFF.md                      交接文档：硬约束、路径地图、已验证基线、故障恢复
bin/vaccine.mjs                  CLI：snapshot / check / test / list / case / report / verify-evidence
lib/snapshot.mjs                 .eprj3 → 快照（NO_CONNECT、BOM 与料号解码、pourDetails、哈希）
lib/rule-dsl.mjs                 声明式 JSON 规则引擎（严格 schema、单位解析、中文描述生成）
lib/guards.mjs                   .mjs 与 .json 护栏混合加载、PASS/FAIL/ERROR 判卷
lib/cases.mjs                    病例协议（failIds 精确等于 expectedFailIds）
lib/verify-evidence.mjs          零网络证据复核器（病例、模型实测）
lib/report.mjs                   零依赖 HTML + 内嵌 SVG 真实走线对比报告生成器
guards/                          V001–V003(.mjs) + V004–V006(.json)
cases/                           6 个病例目录（case.json/case.md/bad/fixed）+ 00-healthy 对照
prompts/review-v1.md, review-v2.md  历史提示词与当前去泄漏目录驱动提示词
scripts/build-cases.mjs          确定性重建 6 病例快照（跨页注入、copyDirSafe）
scripts/model-eval.mjs           多模型目录判定实验（防标签泄漏、哈希绑定、旧证据自动归档）
scripts/agent-synth.mjs          Flow B Level-1/Level-2 规则合成实验与离线重判（边界探针准入）
scripts/cross-board-eval.mjs     跨工程只读误报、适用域分层与故障迁移探针
scripts/build-reports.mjs        批量生成 docs/reports/case-01..06.html
scripts/verify-reroute.mjs       独立重排版离线只读核验（SHA 清单/原生回执/墓碑单测/铜皮连通/截图与链接）
fixtures/stm32f103-rev2-rerouted/ 最新重排版独立 fixture（w06 工程 + design.json + provenance + README）
fixtures/stm32f103-rev2/         旧板历史 fixture（6 病例哈希基线，逐字节未动）
evidence/reroute/                新板快照回读、.epro2 备份、辅助脚本输出、board-metrics 与 SHA manifest
docs/acceptance.md               目标验收详细命令输出与干净克隆记录
docs/reroute-report.md           新板重排/重布独立报告（r00/w05/w06 三版对照与边界披露）
docs/assets/reroute/             新板 7 张真实客户端截图 + Gerber 渲染辅助图（分开标注）
docs/official-live-2026-12-24.md 官方直播回放要点、原文与对本项目的逐项对照
docs/video-script.md             演示视频分镜脚本（按 7 项官方要素设计）
docs/cross-board-report.md       4 块真实板跨工程评估报告
docs/reports/                    6 份离线 HTML 报告
evidence/model-runs/             3 家模型 review-v2 实测原始记录 + summary + archive/
evidence/agent-synthesis/        Flow B 两种模式快照 manifest 与实测原始记录
evidence/cross-board/            跨工程评估 JSON 证据
.github/workflows/ci.yml         GitHub Actions 离线 CI（Node 22/24 矩阵）
tests/                           run-tests.mjs（40）+ model-eval.test.mjs（10）+ agent-synth.test.mjs（12）
vendor/easyeda-eprj3-skill/      vendored MIT 解析/DRC 引擎与 LICENSE
SKILL.md                         宿主 Agent 使用的接种/种疫苗流程说明
REVIEW.md                        外审速览与自查遗留问题清单
```

## 许可证与致谢

本仓库原创代码采用 MIT（见 [`LICENSE`](LICENSE)）。`vendor/easyeda-eprj3-skill/` 内文件及 [`LICENSE`](vendor/easyeda-eprj3-skill/LICENSE) 来自 [easyeda/easyeda-eprj3-skill](https://github.com/easyeda/easyeda-eprj3-skill) v2.2.13（MIT，commit `93c2598e19ca433f833a32ad727aaaf3543c37ac`）。**本地修改说明**：`vendor/easyeda-eprj3-skill/drc.js` 含有本地最小补丁（过滤 EDA 保存文件 `<head>|||` 形式的空 body 删除墓碑 LINE/VIA，详见 [`docs/reroute-report.md`](docs/reroute-report.md) 第 7.3 节），上游 `LICENSE` 与版权声明原样保留，`connected()` 连接判定与旧病例协议未改。基准工程 fixture 与跨板测试工程为作者自己的工程。
