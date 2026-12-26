# 交接文档 · 踩坑疫苗（pitfall-vaccine）

> 交接时间：2026-12-25（Asia/Shanghai）  
> 仓库：<https://github.com/zhihuishuaiqi66/pitfall-vaccine>（public）  
> 写入本文件前的已验证 HEAD：`933c0ce`，工作区干净；CI（Node 22/24）通过。之后新增本文件只改文档，不改代码、fixture、evidence。

## 0. 先看这五处（按顺序）

1. [PROJECT_SUMMARY.md](PROJECT_SUMMARY.md)：一页看懂项目、成果、不能说的大话。
2. [README.md](README.md)：主入口与完整验收表。
3. [docs/reroute-report.md](docs/reroute-report.md)：新板 `w06` 的报告。
4. [docs/acceptance.md](docs/acceptance.md)：真实验收命令与原始输出。
5. `.github/workflows/ci.yml` 和 GitHub Actions 最近一次 `main` 运行。

不要把旧上下文里的“布局还是乱线”当现状：**最新重排版是 `w06`，在独立 fixture 里；旧 fixture 的乱线只保留作 6 个病例的历史基线。**

## 1. 一分钟状态

| 项 | 当前状态 |
|---|---|
| 公开 GitHub 仓库 | ✅ 已上线，main 已推送 |
| GitHub Actions | ✅ Node 22.x 与 24.x 最近主干运行全绿；含新增 `verify-reroute` |
| 旧 6 病例 | ✅ `node bin/vaccine.mjs test` = 6/6，62 项单测/mock 全过 |
| 离线证据复核 | ✅ `verify-evidence --include-archive` = PASS |
| 新重排版 | ✅ `w06`：78 走线 / 43 过孔 / 2 POUR；原生 DRC passed(0)、飞线 0 |
| 新板独立核验 | ✅ `npm run verify-reroute` = PASS；旧 fixture 8 项 SHA 未动 |
| 演示视频 | ✅ 已完成并公开（126.13 s / 1080p30 / 中文字幕）；作品已提交，赛事页显示「作品审核中」——见 [docs/submission.md](docs/submission.md) 与 README G10 |
| 实时 invoke 病例采集 | ❌ 未接入（存档 `lceda-pro doctor` 是 `connected:false`） |
| 硬件实测/SPICE/SI/PI | ❌ 未做 |

不要为了“看起来全绿”动旧数据。项目可信度来自**边界写清、旧证据可复算**，不是宣称零瑕疵。

## 2. 硬约束（下一位不要踩）

1. **禁止使用自动布线/自动布局**：不得调用嘉立创EDA 的 `autoRouting()` / `autoLayout()`、GUI 自动布线、Freerouting、`easyeda-agent pcb autoroute`。新板是人工规划坐标 + 原生 API 逐段写入，不是自动布线；也不是鼠标手拉录屏。
2. **旧 fixture 是病例哈希基线，勿覆盖**：`fixtures/stm32f103-rev2/` 的 8 个文件与 `cases/`、旧 evidence/report 均锁定。新板在 `fixtures/stm32f103-rev2-rerouted/`，两者不要合并。改旧 fixture 会打碎 case 快照、模型证据和 report 的哈希链。
3. **不要为洗绿改阈值/改旧证据**：新板 `w06` 在离线 vendored DRC 上有 2 条 D004 假阳性，导致离线 V001 FAIL、V002–V006 PASS。这是已披露口径差异；改 `connected()` 会改变旧病例 01 的分组哈希，已回退。新板也不属于 6/6 病例体系。
4. **`work/` 是原始重排交付物，保留不删不动**：`work/` 已加入 `.gitignore`，约 315 个文件；里面有原始报告、运行快照和 `backups\pitfall-vaccine-before-email-rewrite-20261225.bundle`。该 bundle 是邮箱隐私改写前的本地回退备份，含旧邮箱元数据，**不要公开、不要推送**。
5. **当前本机 OpenCode Go 桥只允许 `deepseek-v4.1-flash`**；历史三模型证据是历史记录，不要为了复刻它调用/添加其他模型，不要改旧 evidence。
6. **不要把 API Key / 邮箱 / 本机个人路径写进仓库文档**。提交作者邮箱已经是 GitHub noreply 隐私地址；公开仓库不得重新换回私人邮箱。
7. **GitHub 推送经验**：`gh` token 有 repo 权限但**没有 workflow scope**，用它的 credential helper 推含 `.github/workflows/` 的提交会被拒；本机 **普通 `git push`（Git Credential Manager）可以成功**。暂时网络 reset 就重试，别改历史去删 CI 躲错。仓库已配置 origin，分支 main。
8. **所有文件都是纯文本/证据，不装第三方 npm 依赖**；项目使用 Node.js ≥ 20，当前主验证是 Node v24.19.0。不要为了简单任务引入新依赖或常驻服务。

## 3. 关键路径地图

| 需求 | 看哪里 / 改哪里 |
|---|---|
| 主入口 | [README.md](README.md) |
| 一句话总览 | [PROJECT_SUMMARY.md](PROJECT_SUMMARY.md) |
| 6 支规则护栏 | `guards/V001–V003(.mjs)`、`guards/V004–V006(.json)` |
| JSON 规则引擎 | `lib/rule-dsl.mjs` |
| 快照/BOM/Net/PCB/DRC | `lib/snapshot.mjs`、`vendor/easyeda-eprj3-skill/` |
| 6 病例 | `cases/01…06`、`cases/00-healthy.snapshot.json` |
| 新板工程 | `fixtures/stm32f103-rev2-rerouted/` |
| 新板报告与截图 | `docs/reroute-report.md`、`docs/assets/reroute/` |
| 新板证据/回执/哈希清单 | `evidence/reroute/`、`evidence/reroute/manifest.json` |
| 新板核验 | `scripts/verify-reroute.mjs`、`npm run verify-reroute` |
| 模型实测证据 | `evidence/model-runs/`、[README.md](README.md) 的 AI Agent 验证 |
| Flow B 合成证据 | `evidence/agent-synthesis/` |
| 跨板评估 | `docs/cross-board-report.md`、`evidence/cross-board/`、`scripts/cross-board-eval.mjs` |
| 验收/限制 | `docs/acceptance.md`、`README.md` 已知限制节、`REVIEW.md` |
| CI | `.github/workflows/ci.yml` |
| 视频脚本 | `docs/video-script.md`（早期分镜草稿；成片已按 w06 最新状态重做，见 README「演示视频」节） |
| 工作副本（不入库） | `work/stm32f103-rev2-reroute/project/`、`work/reroute-report.md`、`work/runs/` |

## 4. 已验证命令与结果

在仓库根目录：

```bash
npm test
# 40/40 + 10/10 + 12/12 = 62/62，exit 0

node bin/vaccine.mjs test
# 6/6 个病例通过“坏 FAIL → 修复 PASS”，exit 0

node bin/vaccine.mjs verify-evidence --include-archive
# 活跃模型记录 3 份、用例判定 21 条；归档 6 份；Flow B 2 份；PASS，exit 0

npm run verify-reroute
# 新证据 52 项 SHA、旧 fixture 8/8、原生回执、铜连通、文档链接；PASS，exit 0

node scripts/build-cases.mjs && git diff --exit-code -- cases/
# 重建 6 病例哈希零差异，exit 0（CI 也执行）
```

在 GitHub Actions 的 Node 22.x / 24.x 两档，这些检查（含跨板 fixture-only 冒烟）均通过。CI 链接：<https://github.com/zhihuishuaiqi66/pitfall-vaccine/actions>。写文档前主干的验收基线是 `933c0ce`。

## 5. 不能歪曲的边界（给下一位的“反夸大清单”）

- **旧板图不是最新成果**：旧 fixture 是 445 段乱线的 6 病例坏底板；最新布局是独立 `w06`，README 首屏已换成新板真实客户端截图。旧图保留且明确标“旧 fixture 历史”。
- **新板 `w06` 的原生 DRC=0 有证据，但不是本轮实时重开**：`lceda-pro invoke` 接入时返回 `SESSION_NOT_FOUND`；证据是作者保存重开的 w05/w06 `stamp`（7/7 文件哈希自洽）、回执快照、`.epro2` 备份哈希（w06 = `cbb190d0…`），以及本轮对 `.epcb2` 的离线复算。用 `npm run verify-reroute` 复核。
- **离线疫苗判卷与原生 DRC 是两回事**：`w06` 离线 `V001 FAIL / V002–V006 PASS`，不是板子断线。独立铜皮重叠并查集证明 13/13 多焊盘网络连通。只可写“新板属于独立质量/布局成果，不进旧病例 6/6”。
- **辅助脚本非零读数是真实的**：`w06` 上 `acute_angles`: blocking=0、review=11（exit 3）；`fanout_gate`: blocked=13、review=30（exit 2），其中 11 个在 0.2mm 阈值临界、2 个为 w06 新的 GND 孔。禁止改阈值凑 0；要改必须先单列回归并解释，不能动旧病例哈希。
- **去耦路径**：5 个供电脚到最近电容的铜路径 3.05–4.12mm 来自作者验证 JSON，接入人已核 SHA 但未独立重写脚本重算；欧氏直线距离反而平均远约 0.73mm，已在 README 披露。不要把“铜路径短”说成“所有指标都更好”。
- **多模型结果非当前配置**：历史 3 家实测（DeepSeek 6/7、Kimi 7/7、Qwen 7/7；FlowB Level2 pass@1 1/4、1/4、2/4，pass≤3 均 4/4）是存档证据；当前桥只准 `deepseek-v4.1-flash`。不要把历史证据当“当前三家在线可用”。
- **未做**：SPICE/信号/电源/热仿真、打样上电、EMC、鼠标 GUI 逐段手拉录屏、实时 invoke 采集病例、旧病例 GUI 真正铺铜（旧病例是 derived treatment）。`w06` 的 POUR 是 EDA 原生对象，但不能把它说成 6 个病例也是 GUI 真实铺铜。
- **许可证**：原创代码 MIT；`vendor/easyeda-eprj3-skill/` 是 MIT 的 easyeda/easyeda-eprj3-skill v2.2.13（commit `93c2598e…`），本地对 `drc.js` 有墓碑过滤补丁，保留上游 LICENSE。不要把外部项目/竞赛友商视频的数据写成我们自己的测试结果。

## 6. 下一步建议（已按 ROI 排好）

### P1 · 演示视频（✅ 2026-12-26 已完成并提交；以下为当初要求，保留备查）

> **2026-12-26 状态**：已完成 126.13 秒 1080p30 中文字幕成片，公开在 <https://zhihuishuaiqi66.github.io/pitfall-vaccine-demo/>（GitHub Pages，平台不限）；作品已提交，赛事页显示「作品审核中」。记录见 [docs/submission.md](docs/submission.md)。未在 B 站发布（无可用登录态）；如需分享/点赞奖励需另行补发。

1. 先读 `docs/video-script.md`，但它是为旧状态写的：**开场应改为新板 w06**，在报告/截图之前先对比旧乱板与 `docs/assets/reroute/01-client-default-full-board.png`。保留旧病例作为“参数坑”案例，不要说新板也通过 6/6。
2. 官方要求：公开视频不少于 60 秒，**有真实操作过程和最终效果**，不能纯宣传拼图；公开可访问，核验期保持；发布带话题 `#嘉立创EDA AI生态热身赛`。若要拿分享/点赞奖励，截止 2027-01-15（主赛 2027-02-12）。
3. 建议实操镜头（4.5–6 分钟或短版 90–120 秒均可，先保真再保短）：
   - 打开仓库 README 新板大图（真实客户端截图，非渲染）；
   - 终端跑 `npm test`、`node bin/vaccine.mjs test`、`verify-evidence`、`verify-reroute`，展示退出码 0；
   - 打开 `docs/reports/case-04.html`（22uF vs 22pF 参数坑）和新板报告/对比图；
   - 用一句话讲清“旧板是历史病例基线，新板独立；离线 V001 已知误报与原生 DRC 区别”；
   - 结尾给公开仓库 URL `https://github.com/zhihuishuaiqi66/pitfall-vaccine`。
4. 录完本地用播放器检查：≥60s、有声音、文字可读、确有命令执行；上传 B 站等公开后把链接回填 README G10 / 报名表。

> 配音：本机有 MamboTTS（曼波音色）；如用，调用后必须看返回 `ok=true && duration_sec>0.5`。如果不用配音，至少配清晰字幕；不要跑本地 OCR/ASR。

### P2 · 可选改进（不要把主待办挤掉）

- 离线 DRC 在 `w06` 的 2 条中心线假阳性：要修先写独立回归，保证旧 01 病例分组与证据不变；否则维持现状。
- 实时 invoke 病例采集 / 旧病例 GUI 铺铜：工作量大、会动旧哈希链，提交前不必要。
- 要增强“AI Agent”展示可把 FlowB 与报告串成一键 demo；没做前不要对外宣称有 `demo --open`（那是友商视频，不是我们）。

## 7. 失败时的恢复/回退

- 公开仓库修复：先 `git status --short`，确认无本地脏改；CI 失败时读 GitHub Actions 日志，只改真正原因，不删测试。
- 本地旧历史（邮箱改写前）：`work\backups\pitfall-vaccine-before-email-rewrite-20261225.bundle` 可 `git clone <bundle>` 到临时目录查看；**不得推送/公开**，包含私人邮箱元数据。当前公开仓库的历史是 noreply 邮箱。
- 工作副本：`work/` 是原始材料和中间产物，保留；别在排错时 `git clean -fdx`（会删掉 work 和临时目录），别 `reset --hard` 跨过关键 commit。
- 如果只是网络失败：重试 `git push`（GCM）或稍后跑 `gh run list -R zhihuishuaiqi66/pitfall-vaccine -L 3`；不要用重写历史绕网络。
- 新板核验失败：先 `npm run verify-reroute` 看是哪一项 SHA/链接/回读异常，不要批量重写 evidence；对照 `docs/reroute-report.md` 和 `evidence/reroute/manifest.json` 逐项定位。

## 8. 完成判据

当且仅当：

- `git status --short` 干净，`git log -1` 为已验证提交；
- GitHub Actions 最近一次 `main` 的 Node 22/24 两档均绿；
- `npm test`、`node bin/vaccine.mjs test`、`verify-evidence --include-archive`、`npm run verify-reroute` 退出码均 0；
- 视频已公开（GitHub Pages）、真实操作可复现、README G10 与 `docs/submission.md` 已回填、作品已提交；
则可向用户报“提交材料齐备”。**2026-12-26 已全部满足**（作品状态：官方页面「作品审核中」）。
