# 外审速览与自查遗留清单（2026-12-24 · v0.2.0）

> 面向评审/挑错者的快速入口。本仓库**当前尚未上传公开 GitHub、尚未录演示视频、尚未提交作品**；模型实测、离线复核、跨板测试均已真实运行并落盘。

## 30 秒复核（断网也能跑）

在仓库根目录（Windows / macOS / Linux，Node ≥ 20）：

```bash
npm test                                          # 40/40 + 10/10 + 12/12 = 62/62
node bin/vaccine.mjs test                         # 6/6 病例「坏精确命中 → 修复全 PASS」
node bin/vaccine.mjs verify-evidence --include-archive   # 零网络重判模型与合成实验原始响应
```

预期全部退出码 `0`。如需复跑真实模型（会产生你自己的模型调用费用/额度消耗），配置 OpenAI 兼容端点（`PITFALL_EVAL_ENDPOINT`、`PITFALL_EVAL_API_KEY`）后运行 `npm run model-eval` / `npm run agent-synth` / `npm run agent-synth:evidence`。真实重跑前脚本会把与当前哈希不符的旧记录归档到 `evidence/model-runs/archive/`。

## 推荐重点看哪几份

1. `README.md` —— 6 病例、6 护栏、去泄漏后的模型验证（DeepSeek 6/7 真因）、Flow B Level-1/Level-2、跨板 raw vs in-domain 全量说明。
2. `docs/acceptance.md` —— 真实命令 stdout 与 `$LASTEXITCODE`、两种 `autocrlf` 干净克隆测试、Flow B 绑定的 `gitDirty:true` 解释、我们自己在开发期抓出并修复的脚本 bug 记录。
3. `cases/README.md` + 6 个 `case.json` —— `expectedFailIds`、`actual-capture` vs `derived-fault` vs `derived-treatment` 边界。
4. `lib/rule-dsl.mjs`、`lib/snapshot.mjs` —— 声明式规则引擎严格 schema/单位解析/默认 `minCount=1`；BOM 优先级与 `mpn-pattern` 料号解码。
5. `scripts/model-eval.mjs` + `lib/verify-evidence.mjs` —— `summaryOf` 去泄漏字段、严格 `parseAnswer`、离线哈希与响应重判逻辑。
6. `scripts/agent-synth.mjs` —— 边界探针准入、传输失败中止不计模型分母、`responseModel` 一致性要求、多轮提示词哈希重建。

## 我们主动交代：本轮自查抓出并修掉的自身问题（可复查 git log）

| 问题 | 为什么严重 | 处理与防回归 |
|---|---|---|
| `review-v1` 发给模型的摘要含 `fixture.method`（写明“删了哪条线/注了什么值”） | **标签/答案泄漏**，4/4 成绩水分大 | 新增 `review-v2.md` 与 `ruleCatalog` 规则目录，彻底从 `summaryOf` 剔除 `fixture`/`sources`/`project.source`；旧证据自动归档 |
| Flow B 首次跑 `defaultCallModel` 没拿到 `endpoint` | `fetch(undefined)` 报 `Failed to parse URL from undefined`，**0 次真实模型请求却产出了 12 条全 fail 链** | 抓落盘 `transportError` 当场拦截、未当模型结果引用；补默认参数、持续传输失败标 `transportAborted` 并退出循环、不进模型通过率分母，加 mock 回归测试 |
| Flow B 无边界探针时评分只看极端 bad/healthy/negative | 模型写 `10nF–470nF` 这种过宽区间也 12/12 满分（上限/括弧效应） | 增加 4 个边界探针（含端点正常 + 外侧邻值异常）作为第 5 项准入；弃用旧 12/12 文件并**重新真跑**，得到 Level-2 真实 `pass@1 = 25%/25%/50%` → `pass≤3 = 100%` |
| DSL `cap_between_nets`/`bom_count` 描述写默认 `minCount=1`，代码漏传默认值 | 底层按 0 算使 `not(cap_between_nets(...))` 恒 false（死分支） | 统一默认 `minCount=1` 写入 `DSL_SPEC_TEXT` 并加单测锁定 |
| `case.json` 声明 `expectedFailIds` 但 `judgeCaseReports`（`vaccine test`）没校验 | 坏板意外多触发一支误报护栏时 `vaccine test` 仍可能判过 | `judgeCaseReports` 已强制排序后精确相等，加单测与 CLI 双测 |
| `readBom` 把参数藏在料号名的真实阻容读出 `value=null`，并把 `Netport` 的 `?` 位号当器件 | 跨真实工程测出 V004 在健康 22pF 晶振电容上误报 | 加保守 `mpn-pattern` 解码（标 `valueSource='mpn-pattern'`）与 `?`/`BOM=no`/`PCB=no` 过滤；4 板只读回归 + 4 个迁移探针 4/4 |
| `fs.cpSync` 在特定多层中文目录结构上触发本机 Node v22 原生崩溃（退出码 `-1073740791`） | 跨板脚本中途无声退出（PowerShell 后续命令覆盖 `$LASTEXITCODE` 掩盖了失败） | 改用迭代式非递归 `copyDirSafe` 并在每步显式检查 `$LASTEXITCODE`；病例跨页注入 `injectSchValue` 替代写死 `P1` |
| `bin/vaccine.mjs report` 默认标题/对照与 `npm run report-all` 不一致 | 同一份 HTML 两个命令产出字节不同 | CLI 自动匹配病例 `fixedPath` 与标题，`npm run report` 与 `build-reports.mjs` 已实测零 diff |

## 已知仍未修的边界 / 留给评委重点挑的点（不藏）

### P1（提交作品前必须补齐的外部材料，代码内无法替代）
- **公开 GitHub 仓库**：当前只有本地 git 提交链（未 rebase、连续主题 commit）；需推送到公开 GitHub、确认 GitHub Actions 首次跑通、检查 commit 作者邮箱是否介意公开（当前 git author 含 QQ 邮箱，可在 GitHub 隐私设置用 noreply 邮箱——注意不要改写历史强迫推送，后续新提交可用干净邮箱）。
- **演示视频**：已备好按官方 7 项要素写的分镜脚本 `docs/video-script.md`，尚未实际录制、上传并回填链接。
- **赛事流程核对**：官方 FAQ 要求立项审核通过后再正式开发，本工程 `.eprj3` 内 `created_at` 为 `2026-12-23 19:27:23`（本地仓库首次 commit 也在 12-23）。请作者自行确认立项审核通过时间与 commit 时间线不存在冲突，提交前核对赛事最新细则。另外本地 git 提交集中在开发时段内分主题小步提交，与“跨多天分散 commit”不同，但每条都是真实工作产物提交，未 backdate、未改写历史。

### P2（代码层面的可改进项，不影响当前正确性结论）
1. **V005 的 `targetPin` 配置耦合**：V002 支持 `snapshot.config.boot0Pin` 改目标启动脚，但 V005 是声明式 JSON 规则，`targetPin` 写死为 `"U1.44"`；换非 STM32F103 标准脚位的板子需要改规则 JSON 的 `targetPin` 或评估时按板适配。README 已写明。
2. **DSL PASS 分支 evidence 噪音**：`not(...)` 判 PASS 时内部子条件（如超出该区间的电容）的 notes 也会出现在 `evidence` 列表中（见 `check` 健康对照输出），不影响 PASS/FAIL 判卷正确性，只影响可读性。
3. **V003 几何覆盖深度**：只验证 GND 有效铺铜多边形存在与 DRC 无 D006，未逐焊盘验证铺铜与所有 GND 焊盘的实际覆盖/连接热焊盘有效性（依赖离线 DRC 能力边界）。
4. **跨工程规则命名耦合**：V001/V006 针对 `3V3` 网络命名、V004 针对 `OSC_IN`/`OSC_OUT` 命名，非标准命名板需要规则参数化或按板映射；`domainApplicability` 为人工启发式分层，因此报告强制同时给出 raw 与 in-domain。
5. **模型验证规模**：目录驱动判定 7 例，Flow B 每档 4 题；样本量小，Flow B `pass≤3` 三家最终全收敛到 100%，不宜在报名材料中宣称“证明某模型规则归纳能力第一”。准确表述为：实证了盲写一次过率仅 25%–50%、离线测试反馈闭环收敛到全对，且三家模型接口在本提示词/契约下可复现调用（同时暴露 DeepSeek 一例输出超长契约违规）。
6. **4 硬缺口仍未做**：`lceda-pro invoke` 实时采集、EDA GUI 真实铺铜（fixed 为派生 `derived-treatment`）——本仓库已明确选择并只声称 `.eprj3` 离线路径合规。

## 赛事规则对照自查

参考：[活动主页](https://oshwhub.com/activities/ai-hardware-tool-ecosystem)、[规则说明](https://oshwhub.com/article/article_lmhssouw)（截止 2027-02-12）、[2026-12-24 官方直播回放要点与对照](docs/official-live-2026-12-24.md)。直播里另有两条提交时要注意：官方明确“**未实质接入嘉立创EDA工程，或用预设结果代替实际运行**”等六类选题不予立项（我们按真实 capture/派生口径自查）；分享活动的**作品发布截止是 2027-01-15**，早于主赛 2027-02-12。代码与证据层面已满足：AI Agent 接入大模型（含可复现运行记录）、实质接入 `.eprj3`、≥3 可运行案例（现有 6 个）、同版本同案例 ≥1 家模型实测（现有 3 家记录）、中文 README 与目标验收表。**尚未完成**：公开 GitHub、演示视频、话题标签填写与最终报名提交。
