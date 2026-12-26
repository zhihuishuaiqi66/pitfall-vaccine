# 赛事提交记录（2026-12-26）

> 赛事：嘉立创EDA AI驱动硬件开发工具生态热身赛 · **AI Agent 赛道**  
> 记录时间：2026-12-26（Asia/Shanghai）  
> 本文件只记录可公开的提交事实与链接，不含账号、手机号等个人信息。

## 结果

| 项 | 状态 |
|---|---|
| 报名立项 | ✅ 已完成（赛事页登录后状态进入「提交作品」） |
| 作品提交 | ✅ **2026-12-26 约 14:53 CST 已提交** |
| 官方页面状态 | **「作品审核中」**（2026-12-26 14:56 CST 回读：按钮 `data-status="reviewing"`、`aria-disabled="true"`，正文含「作品审核中」） |
| 公开 GitHub 仓库 | <https://github.com/zhihuishuaiqi66/pitfall-vaccine>（`main`，public） |
| 演示视频（公开观看页） | <https://zhihuishuaiqi66.github.io/pitfall-vaccine-demo/> |
| 视频备选说明页 | <https://github.com/zhihuishuaiqi66/pitfall-vaccine/releases/tag/demo-video-v1> |

## 提交表单（实际提交值）

| 字段 | 提交内容 |
|---|---|
| 赛道 | AI Agent 赛道（Agent / Skill / Workflow）— 报名时已定，表单只读 |
| 项目名称 | 踩坑疫苗 · 把 AI 画板的翻车教训变成可执行护栏 |
| GitHub 公开仓库地址 | `https://github.com/zhihuishuaiqi66/pitfall-vaccine` |
| 项目演示视频 | `https://zhihuishuaiqi66.github.io/pitfall-vaccine-demo/` |
| 已验证的全球模型厂商 | DeepSeek · Kimi · Qwen（3 家；均为历史实测存档证据） |
| 参赛话题确认 | 已勾选（README 与视频观看页均原样含 `#嘉立创EDA AI生态热身赛`） |
| 立项目标完成情况简述 | 见下（907 字，≤2000 上限） |

### 立项目标完成情况简述（提交原文）

```text
对照立项目标，当前完成情况如下（均以仓库真实证据为准）：

1. 实质接入嘉立创EDA工程：直接解析 .eprj3 的 .esch2/.epcb2/design.json 并离线重算 DRC；覆盖 4 块真实工程板；另有独立重排版 w06（原生 POUR 与 DRC 回读）。
2. AI Agent 定位：AI 负责读快照、复盘故障、提议 JSON DSL/.mjs 规则；确定性脚本负责判卷；规则须通过「坏板精确命中、修复板全过、干扰样本、边界探针」四道准入才入库（现有疫苗 V001–V006）。
3. 可运行案例：6 个病例均满足「坏 FAIL→修复 PASS」；node bin/vaccine.mjs test 6/6；npm test 62/62；跨板故障迁移探针 4/4。
4. 模型实测：3 家模型同题实测，DeepSeek 6/7（1 例因 reason 125 字 > 120 字上限被严格 schema 判无效，如实保留）、Kimi 7/7、Qwen 7/7；Level-2 盲测一次过 25%/25%/50%，离线反馈后均 4/4（历史存档，当前桥仅配置 deepseek-v4.1-flash）。
5. 可复现与 CI：Node 22/24 两档 GitHub Actions 全绿（run #51802044284，12/12 步）；证据哈希与离线重判通过；零 npm 第三方依赖，Node.js ≥ 20 可跑。
6. 演示视频：126.13 秒 1080p30 中文字幕成片，含真实后台命令 stdout 回放、真实客户端截图、病例 04 与 w06 实测、模型实测与边界声明。

边界与未完成项（如实说明）：6 病例未做实时 invoke 采集与 GUI 铺铜，走官方允许的离线 .eprj3 解析（w06 的铺铜为客户端原生对象、已回读）；离线 DRC 非官方客户端逐字节替代，在 w06 上有已知 D004 中心线假阳性（V001 FAIL，V002–V006 PASS），未改阈值洗绿；w06 是独立重排版成果，不进入旧 6 病例判卷体系，旧乱线板 r00 只是历史基线。
```

## 演示视频公开页

- 观看页：<https://zhihuishuaiqi66.github.io/pitfall-vaccine-demo/>（GitHub Pages；仓库 `zhihuishuaiqi66/pitfall-vaccine-demo`，public）
- 页面标题 / meta description / 正文均含 `#嘉立创EDA AI生态热身赛`；页面内嵌 `<video controls>` 直接播放成片。
- 视频文件：`pitfall-vaccine-demo-1080p.mp4`，**126.133 秒 / 1920×1080 / 30 fps / H.264 High + AAC LC 48 kHz 立体声 / 38,484,345 B**，sha256 `a902b7278acfca039080144c3a19d6a98cb6042218acf8eda70812001aef8983`。
- 公开访问实测（2026-12-26）：页面 HTTP 200；视频响应 `Content-Type: video/mp4`、`Content-Length: 38484345`、`Accept-Ranges: bytes`，Range 请求返回 HTTP 206；无头浏览器加载公开页后 `video.duration=126.133333`、`videoWidth=1920`、`videoHeight=1080`，可 seek 到 60 s，控制台 0 错误。
- 外挂字幕、封面与制作回执也在该 Pages 站点内（`pitfall-vaccine-demo.srt`、`cover.png`、`RECEIPT.md`、`ffprobe-receipt.json`）。

### 关于发布平台与分享/点赞奖励（如实说明）

- 官方作品提交要求「视频发布平台不限」；本次主赛作品使用 **GitHub Pages 公开观看页** 作为视频链接，公开、可播放、评审核验期保持可访问，页面含必填话题。
- **未在 B 站 / 抖音 / 小红书 / 微信发布**：本机没有可用的 B 站登录态，扫码登录两次未在有效期内完成，因此采用了不依赖登录的 GitHub Pages 方案先把主赛作品提交。**这不影响主赛提交有效性判断，但不符合「发布作品奖励」的四平台要求**；如需参与分享/点赞奖励（发布截止 2027-01-15），需另行在这些平台发布并提交链接。
- 若之后补发 B 站，可将新链接补充到本文件与 README G10；是否可修改已提交表单以官方页面为准。

## 回填与证据文件

- README 已回填：顶部状态、发布要求段、独立「演示视频」节、目标验收表 G10、已知限制第 10 条。
- 本记录：`docs/submission.md`（本文件）。
- 过程截图与回读（gitignored，位于 `work/demo-video/submission/`）：
  - `osh_submit_before_click.png` — 提交前表单（含视频链接、勾选话题）
  - `osh_submit_after_click.png` — 提交后页面（按钮变「作品审核中」）
  - `osh_submitted_page.png` — 2026-12-26 14:56 CST 复核截图
  - `osh_pre_submit_state.json` / `osh_submitted_state.json` — 字段与状态回读
  - `video_site_public.png` — 公开观看页渲染截图
- 成片与制作取证原件（gitignored）：`work/demo-video/pitfall-vaccine-demo-1080p.mp4`、`ffprobe-receipt.json`、`RECEIPT.md`、`build/claims-audit.json`（118/118 通过）。
