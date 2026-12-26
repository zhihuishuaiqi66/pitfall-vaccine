# 外审速览与自查遗留清单（2026-12-24 · v0.2.0；2026-12-25 补充独立重排版接入说明）

> 面向评审/挑错者的快速入口。公开 GitHub 仓库已上线、Node 22/24 CI 全绿；**演示视频已公开、赛事作品已提交（2026-12-26，官方页面显示「作品审核中」）**，提交记录见 [docs/submission.md](docs/submission.md)。模型实测、离线复核、跨板测试均已真实运行并落盘。2026-12-25 新增「独立重排版」成果（`w06`，单独 fixture 与证据，不顶替旧病例基线），详见下文专节与 [docs/reroute-report.md](docs/reroute-report.md)。

## 30 秒复核（断网也能跑）

在仓库根目录（Windows / macOS / Linux，Node ≥ 20）：

```bash
npm test                                          # 40/40 + 10/10 + 12/12 = 62/62
node bin/vaccine.mjs test                         # 6/6 病例「坏精确命中 → 修复全 PASS」
node bin/vaccine.mjs verify-evidence --include-archive   # 零网络重判模型与合成实验原始响应
npm run verify-reroute                            # 独立重排版 w06 离线只读核验（哈希/原生回执/铜皮连通/链接）
```

预期全部退出码 `0`。如需复跑真实模型（会产生你自己的模型调用费用/额度消耗），配置 OpenAI 兼容端点（`PITFALL_EVAL_ENDPOINT`、`PITFALL_EVAL_API_KEY`）后运行 `npm run model-eval` / `npm run agent-synth` / `npm run agent-synth:evidence`。真实重跑前脚本会把与当前哈希不符的旧记录归档到 `evidence/model-runs/archive/`。

## 推荐重点看哪几份

1. `README.md` —— 6 病例、6 护栏、去泄漏后的模型验证（DeepSeek 6/7 真因）、Flow B Level-1/Level-2、跨板 raw vs in-domain 全量说明。
2. `docs/acceptance.md` —— 真实命令 stdout 与 `$LASTEXITCODE`、两种 `autocrlf` 干净克隆测试、Flow B 绑定的 `gitDirty:true` 解释、我们自己在开发期抓出并修复的脚本 bug 记录。
3. `cases/README.md` + 6 个 `case.json` —— `expectedFailIds`、`actual-capture` vs `derived-fault` vs `derived-treatment` 边界。
4. `lib/rule-dsl.mjs`、`lib/snapshot.mjs` —— 声明式规则引擎严格 schema/单位解析/默认 `minCount=1`；BOM 优先级与 `mpn-pattern` 料号解码。
5. `scripts/model-eval.mjs` + `lib/verify-evidence.mjs` —— `summaryOf` 去泄漏字段、严格 `parseAnswer`、离线哈希与响应重判逻辑。
6. `scripts/agent-synth.mjs` —— 边界探针准入、传输失败中止不计模型分母、`responseModel` 一致性要求、多轮提示词哈希重建。
7. `docs/reroute-report.md` + `fixtures/stm32f103-rev2-rerouted/README.md` —— 最新重排版（`w06`）三版定量对照、原生重开回执与哈希、去耦铜路径改善、辅助脚本非零项与离线 D004 模型边界。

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
| vendored `drc.js` 用 `if (r.body)` 判断 LINE/VIA，把原生 `.epcb2` 里 `<head>|||` 形式的空 body `{}` 删除墓碑当真图元 | 重排版磁盘工程含 450 个空 LINE 墓碑 + 17 个空 VIA 墓碑，离线重抓被算成 528 线 / 60 孔并冒出 469 条伪 D003 越界 | 最小补丁要求真实坐标字段存在（只过滤墓碑，不改 `connected()` 与 lib 哈希）；合成墓碑单测锁定；旧 fixture 墓碑为 0，`npm test`/`vaccine test`/`verify-evidence`/`build-cases` 全部退出码 0 零回归 |
| 单文档快照流 `w06_src.txt` 曾离线测出“0 error / 6/6 PASS” | 它只含主 PCB 文档、无 FOOTPRINT 库子文档，`drc.js` 解析出 `pads=0`，D004 属**空集假 PASS** | 废弃该口径作为连通证据；只在含完整库子文档的原生磁盘 `.epcb2`（96 焊盘）上核验，并在 `verify-reroute.mjs` 固化 `pads=0` 事实与铜皮重叠 13 网连通复算 |

## 旧 fixture 与最新重排版的分工说明（2026-12-25）

- **旧 fixture `fixtures/stm32f103-rev2/` 是 6 个病例、模型实测证据、跨板报告与旧报告截图共同绑定的历史基线**：它保留了 445 条走线、17 个过孔、0 铺铜的原始状态（原板布线质量差是这块历史 fixture 的既定属性，**不代表本项目的最新布局布线能力**）。它的 8 个受保护文件 SHA-256 已逐字节核对未变（写入 `evidence/reroute/manifest.json` 的 `oldFixtureProtectedSha256` 并由 `verify-reroute.mjs` 每次重核）。
- **最新重排版独立存放在 `fixtures/stm32f103-rev2-rerouted/`（最终 `w06`）**：人工规划坐标 + EDA 原生图元 API 重排/重布，78 条走线（L1 64 + L2 14）、43 个过孔、2 块 GND 实心 POUR（`FILL=0`），总长 `368.023→257.285mm`（-30.1%）、GND 显式细线 `141.803→7.122mm`、90° 折弯 `333→19`。真实客户端截图在 `docs/assets/reroute/` 与 README「最新重排版（独立）」。
- **新板不进入 `cases/` 的 `expectedFailIds` 体系**，也不在没有离线通过的情况下宣称它过了 6 支护栏。它的诚实边界（全部在 `docs/reroute-report.md` 定量披露）：
  1. 本次接入核对的是作者保存重开后采集的 `w05_*`/`w06_*` 回读快照（stamp SHA 7/7 自洽）与 `.epro2` 备份哈希，**未在实时 EDA 会话中重开验证**（旧会话 `SESSION_NOT_FOUND`）。
  2. 辅助脚本非零读数原样保留：`acute_angles` `review=11`（blocking=0，退出码 3）、`fanout_gate` `blocked=13` + `review=30`（退出码 2，含 11 个 0.2mm 临界既有孔 + 2 个新增 GND 孔 `closer_sample`）。
  3. 离线疫苗判卷在新板上为 `V001` FAIL（vendored 中心线 D004 模型报 `3V3`/`NRST` 2 条假阳性：`3V3` 拐角中心线差 0.0015mil≈38nm 而线宽 15.748mil，`NRST` 走线穿盘身体但端点在盘外）与 `V002–V006` PASS；独立铜皮重叠复算 13/13 个多焊盘网络全为 1 组连通，原生 DRC `Connection Error=0`、飞线 0。曾试验改 `connected()` 按铜皮重叠判连通，但因旧病例 01 坏板 `3V3` 分组从原发布 11 组变为 9 组导致 `build-cases` 硬断言失败，已回退，不改旧病例哈希。
  4. 未做电气仿真与打样；原生 BOM `Value` 列原本为空；非 GUI 鼠标拖拽写入，初次 `write_plan` 返回 `REWORK` 后走原生增量修补，未重跑全流程 `verify_readback=MATCH`。

## 已知仍未修的边界 / 留给评委重点挑的点（不藏）

### P1（提交作品前仍必须补齐的外部材料，代码内无法替代）
- **公开 GitHub 仓库**：✅ 已完成。公开仓库 [zhihuishuaiqi66/pitfall-vaccine](https://github.com/zhihuishuaiqi66/pitfall-vaccine) 已上线，Node 22/24 CI 全绿；推送前提交邮箱已统一改为 GitHub noreply 隐私地址，未改文件内容。
- **演示视频**：✅ 已完成并公开——126.13 秒 1080p30 中文字幕成片，公开观看页 <https://zhihuishuaiqi66.github.io/pitfall-vaccine-demo/>（GitHub Pages；发布平台不限，未在 B 站/抖音/小红书发布）；README G10 与 [docs/submission.md](docs/submission.md) 已回填，作品已于 2026-12-26 提交，官方页面显示「作品审核中」。
- **赛事流程核对**：官方 FAQ 要求立项审核通过后再正式开发，本工程 `.eprj3` 内 `created_at` 为 `2026-12-23 19:27:23`（本地仓库首次 commit 也在 12-23）。请作者自行确认立项审核通过时间与 commit 时间线不存在冲突，提交前核对赛事最新细则。另外本地 git 提交集中在开发时段内分主题小步提交，与“跨多天分散 commit”不同，但每条都是真实工作产物提交，未 backdate、未改写历史。

### P2（代码层面的可改进项，不影响当前正确性结论）
1. **V005 的 `targetPin` 配置耦合**：V002 支持 `snapshot.config.boot0Pin` 改目标启动脚，但 V005 是声明式 JSON 规则，`targetPin` 写死为 `"U1.44"`；换非 STM32F103 标准脚位的板子需要改规则 JSON 的 `targetPin` 或评估时按板适配。README 已写明。
2. **DSL PASS 分支 evidence 噪音**：`not(...)` 判 PASS 时内部子条件（如超出该区间的电容）的 notes 也会出现在 `evidence` 列表中（见 `check` 健康对照输出），不影响 PASS/FAIL 判卷正确性，只影响可读性。
3. **V003 几何覆盖深度**：只验证 GND 有效铺铜多边形存在与 DRC 无 D006，未逐焊盘验证铺铜与所有 GND 焊盘的实际覆盖/连接热焊盘有效性（依赖离线 DRC 能力边界）。
4. **跨工程规则命名耦合**：V001/V006 针对 `3V3` 网络命名、V004 针对 `OSC_IN`/`OSC_OUT` 命名，非标准命名板需要规则参数化或按板映射；`domainApplicability` 为人工启发式分层，因此报告强制同时给出 raw 与 in-domain。
5. **模型验证规模**：目录驱动判定 7 例，Flow B 每档 4 题；样本量小，Flow B `pass≤3` 三家最终全收敛到 100%，不宜在报名材料中宣称“证明某模型规则归纳能力第一”。准确表述为：实证了盲写一次过率仅 25%–50%、离线测试反馈闭环收敛到全对，且三家模型接口在本提示词/契约下可复现调用（同时暴露 DeepSeek 一例输出超长契约违规）。
6. **病例链路的 4 项硬缺口仍未做**：`lceda-pro invoke` 实时采集（指 6 病例 snapshot 采集）、EDA GUI 真实铺铜（指病例 `fixed` 仍为派生 `derived-treatment`）——本仓库 6 病例已明确选择并只声称 `.eprj3` 离线路径合规。独立重排版 `w06` 虽然是在桌面客户端内经 invoke + 原生 API 完成了真实重排和 POUR 铺铜，但未把它改造成第 7 个病例、也未用 live invoke 做病例采集，因此不拿新板去冲销病例链路的这两项缺口。

## 赛事规则对照自查

参考：[活动主页](https://oshwhub.com/activities/ai-hardware-tool-ecosystem)、[规则说明](https://oshwhub.com/article/article_lmhssouw)（截止 2027-02-12）、[2026-12-24 官方直播回放要点与对照](docs/official-live-2026-12-24.md)。直播里另有两条提交时要注意：官方明确“**未实质接入嘉立创EDA工程，或用预设结果代替实际运行**”等六类选题不予立项（我们按真实 capture/派生口径自查）；分享活动的**作品发布截止是 2027-01-15**，早于主赛 2027-02-12。代码与证据层面已满足：AI Agent 接入大模型（含可复现运行记录）、实质接入 `.eprj3`、≥3 可运行案例（现有 6 个）、同版本同案例 ≥1 家模型实测（现有 3 家记录）、中文 README 与目标验收表、公开 GitHub 仓库与线上 CI。**2026-12-26 已完成**：演示视频公开（GitHub Pages）、话题原样写入 README 与视频页、作品提交并进入「作品审核中」；详见 [docs/submission.md](docs/submission.md)。**未做**：B 站/抖音/小红书/微信发布与分享/点赞奖励提交（如需该奖励须在 2027-01-15 前自行补发）。
