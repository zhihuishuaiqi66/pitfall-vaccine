# 踩坑疫苗（pitfall-vaccine）· 项目说明

> 更新：2026-12-25｜公开仓库：<https://github.com/zhihuishuaiqi66/pitfall-vaccine>  
> 本文是一次性总览，方便评委、朋友和新接手的 AI 快速知道**项目是什么、已经做到哪、哪些话不能乱说**。详细命令与原始证据仍以 [README.md](README.md)、[docs/acceptance.md](docs/acceptance.md) 为准。

## 一句话

**把 AI 画板的真实翻车教训，做成能运行、能判卷、能复现的“踩坑疫苗”。**

面向嘉立创EDA / `.eprj3` 的初学者和打样前自查者：AI 负责从翻车记录里复盘、提议检查规则；**确定性脚本负责判卷**。一条规则只有通过“坏板精确命中、修好板全过”及干扰/边界测试，才准入库。

## 解决的是什么问题

画板有两类不同风险：

1. **几何/连接问题**：3V3 没连完整、BOOT0 铜没接通、GND 没铺铜。这类 EDA 的 DRC/连通性检查能报出来。
2. **DRC 满分的参数与支路问题**：晶振负载电容 22pF 写成 22uF、BOOT0 下拉 10kΩ 写成 10MΩ、3V3 储能电容 10uF 写成 1nF。它们的几何 DRC 可以是 **0 error / 0 warning / 100 分**，但电路行为已经不对。

本项目重点补第二类盲区，同时保留第一类作为基础护栏；不靠聊天框里的模型直接拍 PASS/FAIL。

## 现在有什么

### 1. 6 支护栏与 6 个可运行病例

全部基于旧历史 fixture `fixtures/stm32f103-rev2/` 的同一个真实 STM32F103 最小系统 Rev2 工程（22 个物理器件，96 个物理引脚，13 个网络）。

| 疫苗 | 检查什么 | 病例（坏 → 修） | 类型 |
|---|---|---|---:|
| V001 | 3V3 的真实铜连接 + DRC D004 | 删 10 条 3V3 走线 → 恢复 | JS 纯函数 |
| V002 | BOOT0 是否真有到 GND 的物理连接 | 删 4 条 BOOT0 走线 → 恢复 | JS 纯函数 |
| V003 | GND 是否有有效 POUR 铺铜，不接受 FILL 冒充 | 原板 GND 无铺铜 → 补有效 POUR | JS 纯函数 |
| V004 | 晶振两侧负载电容是否在 5pF–47pF | C8 22pF → 22uF，DRC 100 分 | JSON DSL |
| V005 | BOOT0 下拉电阻是否在 1kΩ–100kΩ | R2 10kΩ → 10MΩ，拓扑 V002 仍 PASS | JSON DSL |
| V006 | 3V3 去耦是否满足 2 颗 10nF–1uF + 1 颗 1uF–47uF | C2 10uF → 1nF，DRC 100 分 | JSON DSL |

对每个病例，`node bin/vaccine.mjs test` 要求：坏快照的 `failIds` **精确等于** `expectedFailIds`、没有护栏异常；修好快照 6 支全部 PASS。当前结果为 **6/6**。阈值是项目经验值、可在 JSON 修改，**不是国标强制值**。

### 2. 最新重排版：`w06`（独立成果，不顶替旧病例）

由另一个平台先规划坐标，再通过嘉立创EDA专业版 V4.1.128 的原生图元 API 写入（未使用自动布局、自动布线或 Freerouting）。**这是独立重排版，不是 6 个病例的新基线。**

- 器件 22、层数 2、板框/原理图/BOM/封装未改，DRC 规则没放宽。
- **78 条走线 / 43 个过孔 / 2 块双层实心 GND POUR / 0 FILL**。
- 原生 DRC：`passed`、`totalCount=0`；原生飞线：0；13/13 个多焊盘网络在铜皮重叠并查集下均连通。
- 与旧版 `r00` 对比：

| 指标 | `r00` 旧原板 | `w06` 最新重排版 |
|---|---:|---:|
| 走线段数 | 445 | **78（−82.5%）** |
| 走线总长 | 368.023 mm | **257.285 mm（−30.1%）** |
| GND 显式细线长 | 141.803 mm | **7.122 mm（−95.0%）** |
| 90° / 45° 折弯 | 约 333 / 0 | **19 / 21** |
| 过孔 / POUR | 17 / 0 | **43 / 2** |
| 原生 DRC / 飞线 | passed (0) / 0 | **passed (0) / 0** |

- 独立 fixture：`fixtures/stm32f103-rev2-rerouted/`；报告：[docs/reroute-report.md](docs/reroute-report.md)；真实客户端截图：[docs/assets/reroute/](docs/assets/reroute/)。
- 复核命令：`npm run verify-reroute`。它检查 52 项新证据 SHA、旧 fixture 8/8 保持不变、原生回执、铜连通与文档链接；当前退出码 0。

> **旧板 → 新板的边界必须说清**：旧 fixture 仍是 6 个病例的哈希基线；README 里的旧乱线截图只代表历史病例底图，**不是最新布线成果**。新 `w06` 不进 `cases/` 的 6/6 病例体系，也不能宣称通过了 6 支疫苗。

### 3. AI Agent 实跑记录（历史证据，不是“全满分”）

- 目录驱动判定 `review-v2.md`，同一套 7 张快照（1 健康 + 6 病例坏快照）：
  - DeepSeek `deepseek-v4.1-flash`：**6/7**（一条 `hits` 判对但 `reason` 超 120 字，被严格 schema 判无效）；
  - Kimi `kimi-k3`：**7/7**；
  - Qwen `qwen3.8-max`：**7/7**。
- Flow B 规则合成：
  - Level-1 直接给规格：三家 **4/4 一次过**；
  - Level-2 只给健康/待检 BOM 差异、不给目标网络和区间：一次过 DeepSeek **1/4**、Kimi **1/4**、Qwen **2/4**；看离线测试失败后可改写到 pass≤3，三家都 **4/4**。边界探针能抓出过宽区间。
- `node bin/vaccine.mjs verify-evidence --include-archive` 离线重算 prompt、快照、护栏、DOM/文件哈希并重判原始响应，当前退出码 0。

> 这些是已落盘的历史证据（当时的环境）。**当前本机 OpenCode 桥只允许 `deepseek-v4.1-flash`**，不要用其他模型重跑，也不要修改旧模型证据来追求“全绿”。

### 4. 可复现与线上状态

- 仓库：[zhihuishuaiqi66/pitfall-vaccine](https://github.com/zhihuishuaiqi66/pitfall-vaccine)（公开）
- 主分支 CI：[Actions](https://github.com/zhihuishuaiqi66/pitfall-vaccine/actions)。Node **22.x / 24.x** 两档均通过；CI 包含单测、6/6 疫苗协议、证据复核、病例重建字节一致、跨板只读冒烟、`verify-reroute`。
- 零 npm 第三方依赖，Node.js ≥ 20。

```bash
npm test
node bin/vaccine.mjs test
node bin/vaccine.mjs verify-evidence --include-archive
npm run verify-reroute
```

## 现在还不能说什么

- **不能说新板通过了 6 支疫苗。** 离线 vendored DRC 的中心线连接模型在 `w06` 上误报 2 条 D004，离线判卷是 **V001 FAIL、V002–V006 PASS**。这是已知误报：`3V3` 拐角有约 38nm 序列化微差但铜皮重叠 99.99%；`NRST` 走线穿焊盘中段但端点判断漏连。改中心线 `connected()` 会改变旧病例 01 的分组哈希，所以保留旧证据，不改阈值“洗绿”。
- **不能说 `w06` 是当场在 EDA 客户端里重开复核的。** 接入时旧 `lceda-pro invoke` 会话已失效（`SESSION_NOT_FOUND`）；核验的是作者保存重开后的 `w05/w06` 回读快照哈希、原生回执与 `.epro2` 备份，加上本轮对磁盘 `.epcb2` 的离线复算。
- **不能说新板全无辅助检查提示。** `w06` 上 `acute_angles` 是 `blocking=0, review=11`（退出码 3）；`fanout_gate` 是 `blocked=13, review=30`（退出码 2），其中 11 个是旧孔卡 0.2mm 量化阈值，2 个是新 GND 孔的 `closer_sample`。原生 DRC 净距均为 0；但辅助脚本非零读数如实保留。
- **不能说 6 个病例全来自实时 GUI 操作。** 6 个病例的健康/`fixed` 快照是派生处理（在临时 `.epcb2` 加入 GND POUR 记录后重抓），只有 `03-no-pour/bad` 是原样实际 capture；`lceda-pro doctor` 存档回执是 `connected:false`。新板 `w06` 的原生 POUR 与这些病例的派生处理是两回事。
- **不能说已做电气/热/EMC 或打样实测。** 没有 SPICE、SI/PI、热仿真或上电测试；它是打样前参数/连通风险筛查，不是完整硬件验收。
- **不能访问旧的模型结果来宣称当前桥也支持其他模型。** 三个模型是历史实测记录，不等于当前配置。

## 赛事提交状态（2026-12-26）

1. **演示视频（G10）**：✅ 已完成并公开——126.13 秒 1080p30 中文字幕成片，公开观看页 <https://zhihuishuaiqi66.github.io/pitfall-vaccine-demo/>（GitHub Pages，平台不限；未在 B 站/抖音/小红书发布）。
2. **作品提交**：✅ 2026-12-26 已提交，官方活动页显示「作品审核中」；README 与 `docs/submission.md` 已回填链接与提交记录。核验期保持仓库、CI 与视频页公开。
3. **仍可选（非提交必需）**：修离线 DRC 在 `w06` 上 2 条假阳性（不能破坏旧病例哈希）、实时 invoke 病例采集、GUI 实操铺铜视频；若要领分享/点赞奖励，需在 2027-01-15 前到抖音/B站/小红书/微信发布并提交链接（目前未做）。

## 相关文档

- [README.md](README.md)：完整介绍、安装、命令、验收表
- [HANDOFF.md](HANDOFF.md)：**给下一位维护者/AI 的交接操作手册**
- [docs/reroute-report.md](docs/reroute-report.md)：新板重排/重布完整报告
- [docs/acceptance.md](docs/acceptance.md)：原始命令输出与干净克隆验收
- [REVIEW.md](REVIEW.md)：外部审查速览与遗留问题
- [SKILL.md](SKILL.md)：宿主 Agent 使用本项目“接种疫苗”的流程
