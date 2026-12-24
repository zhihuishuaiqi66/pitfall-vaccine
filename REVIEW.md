# 外审速览（审查这份仓库时可以按这个顺序看）

> 本仓库是 2026-12-24 的本地开发版，**尚未上传 GitHub、尚未录演示视频、尚未提交作品**。
> GitHub 公开仓库 + 视频提交后再补链接。

## 30 秒确认它能跑

在仓库根目录（Windows，Node ≥ 20）：

```bash
node tests/run-tests.mjs          # 期望 6/6 tests passed
node bin/vaccine.mjs test         # 期望 3/3 个病例通过「坏 FAIL → 修复 PASS」协议
node bin/vaccine.mjs check cases/01-3v3-open/bad.snapshot.json   # 期望退出码 1，命中 V001
node bin/vaccine.mjs check cases/00-healthy.snapshot.json        # 期望退出码 0，三支全 PASS
```

## 先看哪几份

1. `README.md` —— 它是什么、怎么跑、三个病例、模型验证、已知限制。
2. `docs/acceptance.md` —— 逐项验收与实测输出、数据来源、DRC 口径差异。
3. `cases/README.md` —— **哪些快照是实际 capture，哪些是派生 / 故障注入**。
4. `guards/V001…V003` —— 三条护栏的判定代码，很短。
5. `lib/snapshot.mjs` —— 从 `.eprj3` 算快照的入口（含 vendored MIT 解析器）。
6. `scripts/model-eval.mjs` + `prompts/review-v1.md` + `evidence/model-runs/` —— 多模型验证。

## 请重点帮我挑这些问题

### A. 逻辑正确性

- `guards/V001`：只看 `D004 && net=3V3` 够不够？有没有漏 / 误报场景？
- `guards/V002`：`U1.44` + BOOT0 上找电阻 + 电阻另一端在 GND，这个拓扑判断有没有漏洞？
- `guards/V003`：`D006` / `pours` 的口径是否合理？健康参考的 pours=1 是快照层推导，会不会
  被误读成“已经在 EDA 里真铺铜”？
- `lib/cases.mjs`：`bad.failedIds == [vaccine]` 的「只命中目标」断言是否过强 / 会不会误判？
- 有没有明显不在“已知限制”里的 bug、边界或夸大表述？

### B. 诚实性与可复现

- `cases/01` 的 bad 注入了真实 D004 文本；`02` 的 bad 是最小故障注入；
  `03` 的 bad 是实际 capture；`00-healthy` 是**快照层**加铺铜目标。
  这种写法会不会被认为是“假数据”？说明是否足够清楚？
- README / acceptance 的数字（22 器件、13 网络、136 引脚、96 焊盘、445 走线、17 过孔、
  3V3 16 pins、0 error/2 warning）和快照/测试是否一致？
- `fixtures/stm32f103-rev2/incident-2026-12-23-1914.md` 标注了是会话摘录（原 build.log
  已被覆盖）；这个边界标注是否足够？
- `vendor/easyeda-eprj3-skill` 的 MIT 来源、commit 和 LICENSE 是否完整？

### C. 赛事要求对照（重要）

赛题要点：AI Agent 赛道须接入大模型；须真正接入嘉立创EDA CLI 或 `.eprj3` 工程；
至少 3 个可运行测试案例；坏板→修复验证；同版本同案例至少验证 1 家模型厂商；
README 和目标验收表；公开 GitHub 仓库 + 连续 commit；演示视频；README/视频含
`#嘉立创EDA AI生态热身赛`。

- 这份仓库目前有没有哪个硬门槛会过不了？
- **多模型验证的深度**够不够？我们只验证了“给定已入库疫苗条件 + 快照摘要 → 输出
  overall/hits/reason”，不是“模型自动写新护栏”。这个范围是否需要在 README 里降调？
- 项目作为 **AI Agent 赛道**是否成立？还是更像「工具生态赛道」？
  （当前说法：AI 做复盘与归纳，确定性脚本判卷；check 本身不调用模型。）
- 有没有必要在提交前补：`lceda-pro invoke` live capture、真在 EDA 里铺铜、更真实的新案例？

### D. 其他请直接说的

- README 太长/太啰嗦、措辞有 AI 味、看不懂的地方。
- 文案里有没有不实承诺、无法验证的话、隐私或凭证。
- 你建议的下一步排序（距离 2027-02-12 截止还有约 7 周）。

## 已知缺口（不必再提醒，除非有解决办法）

- 尚未上传 GitHub；GitHub 登录凭据过期。
- 尚未录演示视频。
- 未做 `lceda-pro invoke` 实时采集；用 `.eprj3` 离线路径。
- 未在 EDA 里实际重建 GND 铺铜（healthy 是快照层目标）。
- 未做多页/多 PCB 实测；未做自动修复/自动布线/SPICE。
- 仅有 DeepSeek、Kimi 两家实际可用的模型，未虚构其它厂商。

最新本地 commit：见 `git log -1`。
