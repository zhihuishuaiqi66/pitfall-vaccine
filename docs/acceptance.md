# 目标验收表 · 实测证据（2026-12-24）

环境：Windows / Node.js **v24.19.0** / 零 npm 依赖。
本文件只记实际跑过的结果；未跑过的写「未验证」。

## 一、命令与实测输出

### 1. 全量自测

```text
$ node tests/run-tests.mjs
PASS  重新 capture 的真实 Rev2 与 cases/03 bad 完全一致
PASS  Rev2 关键事实：22 器件 / 13 网络 / 445 走线 / 17 过孔
PASS  三个病例：坏 FAIL → 修复 PASS，且只命中目标疫苗
PASS  V001 不会把其他网络名字的 D004 当成 3V3
PASS  V002 在 BOOT0 没有下拉电阻时 FAIL
PASS  CLI：坏快照退出码 1，健康快照退出码 0，test 退出码 0

6/6 tests passed
```

### 2. 三个病例的验收协议

```text
$ node bin/vaccine.mjs test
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

### 3. 单份快照的接种输出

```text
$ node bin/vaccine.mjs check cases/01-3v3-open/bad.snapshot.json
踩坑疫苗 · 接种结果：FAIL
快照 STM32F103_MinSystem_Rev2 · cc5a20152687
  [FAIL] V001 3V3 电源网络必须全连通
         3V3 不是一张连通的铜网：net "3V3" is not fully routed (16 pads in 11 disconnected groups)
         - D004 net "3V3" is not fully routed (16 pads in 11 disconnected groups)（pads=16）
  [PASS] V002 BOOT0 不得悬空（须有接地电阻）
  [PASS] V003 GND 必须有铺铜
合计：2 通过，1 命中，0 异常
exit=1

$ node bin/vaccine.mjs check cases/00-healthy.snapshot.json
踩坑疫苗 · 接种结果：PASS
... 三支全部 PASS ...
exit=0
```

### 4. 多模型验证（同一版本 / 同一组样例 / 同一提示词）

```text
$ node scripts/model-eval.mjs --models deepseek-v4.1-flash,kimi-k3
PASS deepseek-v4.1-flash · 01 3V3-open → FAIL V001 (1655ms)
PASS deepseek-v4.1-flash · 02 BOOT0-floating → FAIL V002 (3288ms)
PASS deepseek-v4.1-flash · 03 no-pour → FAIL V003 (2823ms)
PASS deepseek-v4.1-flash · 00 healthy-control → PASS - (2222ms)
PASS kimi-k3 · 01 3V3-open → FAIL V001 (2636ms)
PASS kimi-k3 · 02 BOOT0-floating → FAIL V002 (2769ms)
PASS kimi-k3 · 03 no-pour → FAIL V003 (2508ms)
PASS kimi-k3 · 00 healthy-control → PASS - (2213ms)
```

| 厂商 | 模型 ID（响应里的 `model`） | 通过 | 记录 |
|---|---|---|---|
| DeepSeek | `deepseek-v4.1-flash` | 4/4 | `evidence/model-runs/deepseek-v4.1-flash.json` |
| Moonshot AI（Kimi） | `kimi-k3` | 4/4 | `evidence/model-runs/kimi-k3.json` |

- 提示词：`prompts/review-v1.md`，sha256 `e70f91b34b14bff5712ddf5aded396287bb9a294fcb40279ffd5309211b4cce0`
- 调用：本机 OpenAI 兼容桥 `127.0.0.1:8790/v1/chat/completions`，`temperature:0`，`max_tokens:2500`
- 任务：对 4 份快照摘要（3 个病例 bad + 1 个健康对照）判断 `overall / hits / reason`；
  与确定性引擎输出的 `overall / failedIds` 逐项比对。
- **范围**：验证的是「模型能不能正确做复盘判断并照格式回答」，不是「模型能自动写出新护栏」。

### 5. 真实工程算出来的事实

`cases/03-no-pour/bad.snapshot.json`（实际 capture，由 `node bin/vaccine.mjs snapshot` 重建要求 deepEqual）：

| 指标 | 数值 |
|---|---|
| 器件 | 22 |
| 网络 / 引脚 | 13 / 136 |
| PCB 焊盘 / 走线 / 过孔 / 铺铜 | 96 / 445 / 17 / 0 |
| 原理图 unconnectedPins | 31 |
| DRC | 0 error，2 warning：D006（无铺铜）+ D007（31 pad no net） |
| `nets["3V3"]` | 16 pins |
| `nets.BOOT0` | `R2.1`, `U1.44`；`R2.2` 在 GND |

**关于 DRC 口径的差异（提前说明）**：`fixtures/stm32f103-rev2/build.log` 是昨天构建时的原日志，
它只记了 1 条 warning（D006）、score 96；本仓库用 vendored DRC 重算得到 2 条 warning
（多一条 D007：未使用的 31 个引脚没有 net），score 94。**两者不矛盾：只是 D007 的计数口径不同。**
本案只用 D004、D006 与网表/计数事实，不依赖 score 数值。

### 6. 回放证据的边界（不藏）

- 03 bad 是实际 capture；
- 00 healthy 是**快照层**治疗目标：移除 D006、`pcb.pours=1`、score +4。**没有声称已在 EDA 里实际填铜**；
- 01 bad 是健康快照 + 一条真实历史 D004 文本（16 pads / 11 groups）；
- 02 bad 是健康快照 + BOOT0 连接的最小故障注入（移除 U1.44，加入 unconnectedPins）；
- 所有派生都在每份快照的 `fixture` 字段和每个 `case.json` 的 `fixtureNote` 里写明。

历史 D004 来源：2026-12-23 19:14 的构建输出（当时的 `build.log`）：

```text
drc D004: net "3V3" is not fully routed (16 pads in 11 disconnected groups)
drc D006: no copper pour on the board (expected a ground plane)
drc score 84/100 (1 error(s), 1 warning(s))
sch drc (client): 0 fatal / 0 error / 0 warn
netcheck: OK — schematic ↔ PCB netlists match (65 pins)
```

19:28 之后修复为 445 走线 / 17 过孔 / 0 error（当前 fixture 与 `build.log`）。

## 二、逐项验收（对照立项简述的 4 段）

| 编号 | 立项目标 | 验收命令/证据 | 结果 |
|---|---|---|---|
| G1 | 用真实 `.eprj3`、真实 DRC，不走假数据 | `node tests/run-tests.mjs` 第 1、2 项；`cases/03.../bad.snapshot.json` 从头重算 deepEqual | ✅ |
| G2 | 至少 3 个可运行案例 | `node bin/vaccine.mjs test`；`cases/01` `02` `03` | ✅ 3/3 |
| G3 | 坏 FAIL → 修复 PASS | `runCases()` 断言 `bad.failedIds == [vaccine]` 且 `fixed.overall == PASS` | ✅ |
| G4 | 误报控制 | `tests` 第 4 项：V001 不误认 GND 的 D004；第 5 项：BOOT0 无下拉时 FAIL；健康对照全 PASS | ✅ |
| G5 | 判卷不靠模型 | `check` / `tests` 全文件离线，无 fetch/LLM 调用 | ✅ |
| G6 | 同版本同样例多模型验证 ≥1 家 | DeepSeek `deepseek-v4.1-flash` 4/4；Kimi `kimi-k3` 4/4；原文与 usage 在 `evidence/model-runs/` | ✅ 2 家 |
| G7 | 可运行、可复跑、可换机 | Node ≥20；无 npm 依赖；`--json`；退出码 0/1/2 | ✅ |
| G8 | 数据来源如实 | case.md、fixtureNote、`fixture` 字段、`cases/README.md` | ✅ |
| G9 | 不自动改板/布线/改原工程 | `snapshot` 只读；没有写 `.eprj3` 或调用 EDA 写入的代码 | ✅ |
| G10 | 中文 README + 目标验收表 + 演示视频 | README 已包含参赛话题；本文件；视频待录 | 🟡 视频待补 |
| — | 额外：模型只填实际用过的两家（DeepSeek、Kimi） | 报名表与本地 evidence 一致；没有虚构其他厂商 | ✅ |

## 三、未验证 / 不在本验收内

- 没有用 `lceda-pro invoke` 做 live capture（本版接入走官方允许的 `.eprj3` 离线路径）。
- 没有在 EDA 客户端里为健康参考实际重建铜皮；03 的 fixed 只是快照层目标。
- 没有多页/多 PCB 的实测；没有测 EDA 4.1.128 之外的版本。
- 没有做自动修复、自动重布线、SPICE、EMC/热仿真。
- `D007`（未用引脚无网络）保留为 warning；没有判为 FAIL，是否豁免由使用者判断。
- 模型测试只覆盖给定三条已入库疫苗的判断；≠ 模型能自动归纳任意新护栏。
