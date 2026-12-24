# 演示视频分镜脚本（建议时长 4.5–6 分钟，16:9，1080p）

> 目的：把赛事要求的 7 个要素一次录全——①目标用户 ②真实输入 ③Agent 过程 ④可核验结果 ⑤条件变化或异常处理 ⑥目标对照与限制 ⑦复现方式。
> **官方直播回放补充（2026-12-24，详见 [official-live-2026-12-24.md](official-live-2026-12-24.md)）**：发布视频不少于 60 秒；必须包含实际操作过程与最终效果，不接受纯宣传素材拼接；发布时加话题 `#嘉立创EDA AI生态热身赛`；公开可访问、核验期保持公开。若有心领分享/点赞奖励，作品发布截止 **2027-01-15**（早于主赛 2027-02-12），不能混用。
> 录制前请把 PowerShell 字体调到 20–22pt、窗口宽度 110–120 列，提前清掉终端无关历史；**不要把 API Key 环境变量打印进镜头**。
> 建议全屏录制 + 真人旁白；每段命令提前敲好命令或粘贴运行，避免现场打字卡顿。

---

## 镜头 1（0:00–0:35）· 目标用户与痛点

**画面**：README 顶部 + 立项目标一句话 + 打开 `docs/reports/case-04.html`（晶振 22uF 案例）。
**旁白**：
> 本项目面向使用嘉立创EDA / `.eprj3` 画板的硬件初学者与打样前自查者，目标是把 AI 画板踩过的坑，沉淀成下次画图前能自动跑的“踩坑疫苗”。
> 常见的坑分两类：一类像 3V3 断线、没铺铜，DRC 能报错；另一类像晶振负载电容把 22pF 写成 22uF，DRC 几何检查是 **0 error / 0 warning、100 分**，但板子上电就是不振。这就是“DRC 满分的参数坑”。
> 我们的原则是：AI 负责复盘和提议规则，**确定性脚本负责判卷**，不让模型给自己的答案打分。

## 镜头 2（0:35–1:25）· 真实输入与真实工程接入（`.eprj3` + 真实 DRC）

**画面**：终端执行以下命令：

```powershell
node --version
node bin/vaccine.mjs snapshot --project fixtures/stm32f103-rev2/project --design fixtures/stm32f103-rev2/design.json --out .tmp/demo-snapshot.json
node bin/vaccine.mjs check .tmp/demo-snapshot.json
echo "exit=$LASTEXITCODE"
```

**旁白**：
> 真实输入是嘉立创EDA专业版的文件夹工程 `.eprj3`（以及原理图 `.esch2`、PCB `.epcb2` 和设计文件 `design.json`）。我们解析真实原理图网络、`NO_CONNECT` 标记、BOM 参数、PCB 走线/焊盘/铺铜多边形，并调用项目内 vendored 的真实 DRC 引擎重算。
> 大家看：这份 Rev2 原板实际重抓后是 22 个物理器件、96 个物理引脚（65 连网 + 31 个 NO_CONNECT）、445 条走线，DRC 0 error / 1 warning（只有 GND 无铺铜 D006）、96 分。所以 V003 命中，其余 5 支全 PASS，进程退出码是 1。

## 镜头 3（1:25–2:20）· Agent 核心过程：坏 FAIL → 修复 PASS，6 个病例全跑

**画面**：终端依次执行：

```powershell
node bin/vaccine.mjs test
npm test
```

（`npm test` 可只展示最后三行 `40/40 tests passed` / `10/10 model-eval mock tests passed` / `12/12 agent-synth tests passed`，中间可倍速。）
**旁白**：
> 现在跑 6 个可运行病例的验收协议。每条都要求：坏快照命中目标疫苗且 `failIds` 精确等于 `case.json.expectedFailIds`、零护栏异常；修复后快照 6 支疫苗全 PASS。注意 01、02 同时命中 V003，是因为工程本身确实没有 GND 铺铜。
> 重点看 04、05、06：这三个病例在带 GND 铺铜的健康副本上只改一个器件参数，DRC 全是 100 分，拓扑护栏 V002 在 05 的 10MΩ 弱下拉上照样 PASS，而我们的参数疫苗 V004/V005/V006 精准各抓各的，fixed 上全部恢复 PASS。
> 全量 `npm test` 包含 62 个零网络单测/mock 测试，覆盖 CRLF、NO_CONNECT、上拉下拉并存、GND 短路、铺铜 FILL 冒充 POUR、料号参数解析、跨页注入、规则引擎默认值死分支、边界探针准入和证据篡改检测。

## 镜头 4（2:20–3:20）· 多模型实测与离线证据复核（AI Agent 赛道）

**画面**：
1. 打开 `evidence/model-runs/summary.json`（展示三家模型 `passed/total` 与 `failedCases`）。
2. 终端运行离线复核（确定性、不联网）：

```powershell
node bin/vaccine.mjs verify-evidence --include-archive
```

3. 打开 `evidence/agent-synthesis/synthesis-runs.json` 和 `synthesis-evidence-runs.json` 展示两组 `summaryByModel`（pass@1 与 pass≤3）。
**旁白**（**按你录视频时文件里的真实数字改口播**，不要念死模板）：
> AI Agent 验证我们做了两层，且全部如实记录失败。
> 第一层是目录驱动判定：同一提示词 `review-v2.md`、同一组 7 份快照（1 健康对照 + 6 病例坏快照），测了三家模型。提示词里**不发 `fixture.method`、不发故障答案**，只发护栏中文规则目录和电气/BOM/DRC 摘要。实测结果是 Kimi 7/7、Qwen 7/7，DeepSeek 6/7——它第 2 例 hits 判对了，但 `reason` 写了 125 个字超过了 120 字硬上限，被我们严格 schema 判为 `ok=false`。
> 第二层是规则合成（Flow B），我们刻意分了两档，防止“题目给太透导致全员满分”：
> 第一档 Level-1 直接在提示词里给出目标网络和区间规格，三家模型 pass@1 确实都是 4/4 全过，说明按规格翻译 DSL 对现在的模型不难。
> 第二档 Level-2 加大难度：只给健康参考板和待检板的 BOM 差异，不给目标网络名和区间，系统提示词里的数值示例也换成中性的；判卷除 bad/healthy/非目标器件扰动负样本外，再加 4 个边界探针（上下含端点要 PASS、区间外侧邻值要 FAIL）。结果三家 pass@1 盲写只有 DeepSeek 1/4、Kimi 1/4、Qwen 2/4——比如把 NRST 上拉盲猜成 1k–100kΩ、LED 限流上限猜成 4.7kΩ，全被探针抓出来。但允许看离线测试失败原因改写后，三家 pass≤3 全部达到 4/4。这就是“AI 提议规则、确定性测试判卷并反馈”的直接证据，而且我们绝不把 pass≤3 冒充一次过。
> 最后这条 `verify-evidence` 不联网，它会重算 prompt/快照/护栏/引擎哈希、请求体哈希、重新解析原始响应并本地重跑护栏。改一个字符或把 `ok` 从 false 改成 true，这里都会报 FAIL。

## 镜头 5（3:20–4:15）· 可视化报告与跨工程实测（条件变化）

**画面**：
1. 浏览器并排或依次打开 `docs/reports/case-01.html` 与 `docs/reports/case-04.html`（左右对比图：左边坏板、右边修复板；指给评委看 435 条真实走线、D004 网络标红、橙色 BOM 差异行，以及顶部橙色的 `derived-fault` 徽章）。
2. 终端运行 `Get-Content docs/cross-board-report.md | Select-Object -First 40` 或展示报告表格。
**旁白**：
> 我们还做了零依赖离线 HTML 报告。注意报告不是画示意图：01 左图按快照里记录的 10 条被删线 ID，精确画出剩下的 **435 条真实走线**，顶部橙色徽章直接写明这是“派生故障快照，非 EDA GUI 实时截图”。
> 条件变化方面，我们拿仓库基准板之外的**另外 3 块本机真实 LCEDA-Pro 工程**（ESP32-C3 迷你板、LED 小板、另一块 STM32 最小系统板）跑了跨工程误报检查，全程只读、前后全文件 SHA-256 校验未改动。
> 这个过程真抓出了我们自己的两个 BOM 提取 bug：真实板子的电容电阻值写在厂商料号里（比如 `CL10C220JB8NNNC` 代表 22pF），还有 `Netport` 的位号是 `?` 混进了 BOM。修掉这两个 bug 后，那块 STM32 板的 22pF 晶振负载电容正确识别、参数护栏不再误报。
> 报告里我们**同时**列出原始 FAIL 数和按芯片/网络适用域过滤后的域内数——比如 ESP32-C3 模组内置晶振、没有 BOOT0 网络，直接套 STM32 的 BOOT0/晶振规则会误报，所以我们绝不把适用域条件藏着掖着。

## 镜头 6（4:15–5:10）· 目标对照、限制与异常处理（诚实声明）

**画面**：打开 `README.md`「已知限制与诚实声明」与 `evidence/lceda-doctor.json`。
**旁白**（照实说，不回避）：
> 最后讲清边界：
> 第一，对接嘉立创EDA 的方式走的是官方规则明确允许的 **`.eprj3` 工程解析 + 确定性 DRC** 路线。我们没有做 `lceda-pro invoke` 编辑器实时桥采集——本地存档的 `lceda-pro doctor` 回执是 `connected:false`，我们没有连接成功的证据就不写连接成功。
> 第二，健康板和各病例 fixed 里的铺铜，是在临时工程副本 `.epcb2` 里追加一条 GND POUR 记录后重新 capture 的 `derived-treatment`，**不是在 EDA GUI 里真执行铺铜命令**，但它经过了同一份真实 DRC 引擎验证（0E/0W/100 分、pours=1、多边形有效）。
> 第三，异常处理上：护栏自己抛错会判 `ERROR` 并退出码 2，绝不混成 PASS 或正常 FAIL；模型响应里如果 `model` 字段缺失或与请求不符，记 `modelMismatch` 直接判无效；几何走线数或 DRC 跳过了检查也会触发保护性 FAIL。
> 第四，跨工程泛化有明确适用域限制：V001/V006 假定电源叫 `3V3`，V002/V005 针对 STM32 类 `BOOT0` 和 `U1.44` 引脚，V004 针对独立外置晶振，V006 的“至少 2 颗 10nF–1uF”对模组集成方案偏严。而且 5pF–47pF、1k–100kΩ 这些都是**项目工程经验阈值，不是国标强制值**。

## 镜头 7（5:10–5:45）· 复现方式与结尾

**画面**：GitHub 仓库页面（上传后补录此镜头或把仓库 URL 打在字幕里）+ `README.md` 快速开始命令块。
**旁白**：
> 复现只需要 Node.js 20 以上，零 npm 第三方依赖。把仓库 clone 下来，依次跑 `npm test`、`node bin/vaccine.mjs test`、`node bin/vaccine.mjs verify-evidence --include-archive` 就能在完全断网的环境下核验我们的全部病例与已存档模型证据；连上你自己的 OpenAI 兼容接口也能复跑多模型评测。谢谢观看。

---

### 录制前检查清单
- [ ] 口播里的模型通过率与 `evidence/model-runs/summary.json`、`synthesis-runs.json` 完全一致（特别是 DeepSeek 6/7 的原因如实讲）。
- [ ] 视频文件能正常播放、有声音；官方最低 ≥60 秒，本稿建议 4.5–6 分钟，实际录出来后**不要剪到短于 60 秒**；代码字体清晰可读。
- [ ] 正片必须包含**实际命令操作过程**和**最终效果**（报告/截图/退出码），不能做成只有口号的纯宣传素材拼接；上传到 B 站等平台后设置公开可访问，并把链接写进 README 与报名表。
- [ ] 视频字幕或描述加上话题 `#嘉立创EDA AI生态热身赛`（以官方要求为准），发布后按活动页要求提交发布链接与账号信息；核验期内保持公开。
- [ ] 若要领分享/点赞奖励：确认在 **2027-01-15** 前发布并提交链接（主赛提交期到 2027-02-12，两个截止日不要混）；每位用户最多一份作品奖励，多平台发布取最高奖励的一条。
