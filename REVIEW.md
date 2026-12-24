# 外审速览（2026-12-24 修复后版）

> 本仓库仍是本地开发版：**尚未上传 GitHub、尚未录演示视频、尚未提交作品**。
> GitHub 公开仓库 + 视频以后再补链接。

## 30 秒确认它能跑

在仓库根目录（Windows，Node ≥ 20；`node --version`）：

```bash
npm test                                                           # 21/21 + 7/7 全过
node bin/vaccine.mjs test                                          # 3/3 个病例通过
node bin/vaccine.mjs check cases/01-3v3-open/bad.snapshot.json     # FAIL，退出码 1
node bin/vaccine.mjs check cases/00-healthy.snapshot.json          # PASS，退出码 0
```

`check` / `test` 的退出码：全过 `0`；有 FAIL `1`；有护栏 ERROR `2`。

## 先看哪几份

1. `README.md` —— 它是什么、怎么跑、三病例、模型验证、已知限制。
2. `docs/acceptance.md` —— 逐项验收、输出节选、两种 autocrlf 干净 clone 结果、证据绑定。
3. `cases/README.md` 与三个 `case.md` —— 哪些是实际 capture、哪些是 `derived-fault` / `derived-treatment`。
4. `guards/V001-3v3-fully-connected.mjs`、`V002-boot0-not-floating.mjs`、`V003-gnd-pour-required.mjs`
   —— 三条护栏实际文件名与判定逻辑。
5. `lib/snapshot.mjs`（NO_CONNECT、pourDetails、contentHash）、`lib/cases.mjs`、`lib/guards.mjs`。
6. `scripts/model-eval.mjs`、`prompts/review-v1.md`、`evidence/model-runs/`、`tests/model-eval.test.mjs`。

## 请重点帮我挑（P0/P1/P2，尽量带文件行号或命令输出）

### A. 逻辑正确性

- `V001` 现在会因 `pcb.tracks` 非正整数或 `drc.skipped` 含 D004 保护性 FAIL；finding 有 `f.net` 时严格按
  `f.net==='3V3'`，没有才解析 msg。还有缺口吗？
- `V002` 遍历所有 `R` 候选、要求同一电阻的**不同**脚一在 BOOT0 一在 GND、显式拒绝 BOOT0∩GND 短路、
  查 `pcb.nets`，并看 D004 BOOT0。配置 `snapshot.config.boot0Pin` 可换脚。还有误判场景吗？
- `V003` 要求整数 `pours>0`，且 `pourDetails` 有 GND 有效多边形。它 **没有验证铺铜几何真的覆盖所有 GND 焊盘**
  （只验证存在有效多边形 + DRC 无 D006），这算不算必须补的 P1？
- `lib/cases.mjs` 允许 bad 同时命中其它真实疫苗（01/02 的 D006）；误报控制转移到健康对照和单测。
  协议会不会仍然过松？
- `scripts/build-cases.mjs`：01 bad 删 10 条 3V3 LINE（选 id 的贪心搜索），02 bad 删 4 条 BOOT0 LINE，
  healthy 是临时副本加一条 GND POUR 记录后 capture。这是否足以自洽、可复算？

### B. 诚实性与可复现

- 01 的 D004（16 pads / 11 groups）来自真实 DRC 重算，但不是 19:14 原始文件的同一状态
  （tracks 435 vs 历史 339）；`incident-2026-12-23-1914.md` 明确是会话摘录。
- 03 bad 是唯一 actual-capture；healthy/fixed 是 `derived-treatment`（追加 POUR 记录，不是 EDA GUI 填铜）。
  这些边界够不够清楚？
- NO_CONNECT：31 条 `ATTR NO_CONNECT=yes` 映射 `U1.x`；`noConnectPins=31`、`unconnectedPins=0`；
  `pinCount=136=componentPins 96 + powerFlagPins 40`；真实 DRC 0 error / 1 warning D006 / 96 分。口径对吗？
- 模型证据是否真的绑定住了？`gitCommit=af67712…`、`gitDirty:false`、新 promptSha256
  `52deb269…`、4 个快照哈希、3 个 guardHashes；旧 `e70f91b3…` 记录自动归档到 archive。

### C. 赛事要求对照

- AI Agent 赛道须接大模型；须实质接嘉立创EDA CLI 或 `.eprj3`；至少 3 个可运行案例；同版本同案例至少
  1 家模型实测；中文 README/验收表；公开 GitHub、连续 commit；视频；话题
  `#嘉立创EDA AI生态热身赛`。
- 现在还有哪个硬门槛过不了？
- 多模型验证只验证“给定三支疫苗条件和快照摘要 → 输出 overall/hits/reason”（新版两家各 4/4）；
  不是“模型自动写新护栏”。这个范围是否需要在 README 再降调？
- 本作作为 AI Agent 赛道成立吗？（AI 复盘归纳规则；确定性 guard 判卷，check 不调模型。）

### D. 其他

- README / acceptance 有无数字、措辞、前后不一致；有没有 AI 味、看不懂的地方。
- 有没有隐私或凭证；有没有不实承诺。

## 已知缺口（不必再当新发现）

- 未上传 GitHub；未录演示视频。
- 未做 `lceda-pro invoke` 实时采集；`lceda-pro doctor` 2026-12-24 的原始回执为
  `connected:false`（已存档 `evidence/lceda-doctor.json`），12-23 的 connected:true 未存档。
- healthy/fixed 是临时副本加 POUR 记录的派生 capture，不是 EDA GUI 真填铜。
- 未做多页/多 PCB 实测；未做 SPICE/EMC；未做自动修复/自动布线。
- 目前只有 DeepSeek 与 Kimi 两家的实测证据（未虚构其它厂商）。
