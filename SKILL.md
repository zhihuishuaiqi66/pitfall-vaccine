---
name: pitfall-vaccine
description: >-
  踩坑疫苗（pitfall-vaccine）：把一次嘉立创EDA / .eprj3 画板翻车复盘成确定性可执行护栏
  （拓扑护栏 .mjs 或声明式 JSON DSL 护栏 .json）；每条护栏必须过「坏快照命中目标、
  好快照全过、扰动负样本不误报」才入库。用于用户说"复盘这次翻车"、"把这个问题做成检查/护栏/疫苗"、
  "给这块板打疫苗/接种"、"检查 3V3 通没通 / BOOT0 悬没悬空 / 有没有铺铜 / 容值阻值对不对"。
---

# 踩坑疫苗（pitfall-vaccine）Agent Skill

核心原则：**AI 负责复盘与提议规则，确定性引擎负责判卷。**
`check` / `test` / 离线复核都不调用任何模型；模型只在「规则合成（Flow B）」和「目录驱动判定对照实验」中出现。

## 何时用

- 用户刚经历一次 EDA 翻车（DRC 报错、某网络没连通、BOOT0 悬空、无铺铜、容值/阻值参数写错）。
- 用户要给一块 `.eprj3` 文件夹工程做「改版前体检 / 接种」。
- 用户想把新发现的坑变成声明式 JSON 规则或 `.mjs` 纯函数护栏并跑双测入库。

## 边界（先读）

- **只读**：不改用户原工程、不改原 `fixtures/`；不在用户原板上改铜或布线。
- **别编**：只用快照里能查到的事实；没有证据就写「未知 / 未验证」。
- **别放水**：不能为了 PASS 去弱化断言、放宽 120 字 `reason` 上限或篡改 `ok`；`verify-evidence` 会从原始响应离线重判抓篡改。
- **派生快照标清楚**：派生快照必须带 `fixture.kind`（`derived-fault` / `derived-treatment`）与 `derivedFrom`/`treatment`/`injection`；`cases/00-healthy.snapshot.json` 与 `03-no-pour/bad.snapshot.json` 的关系见 `cases/README.md`。
- **适用域透明**：V001/V006 针对 `3V3` 命名的电源网络；V002/V005 针对 BOOT0（默认 `U1.44`）；V004 针对独立外置晶振 `OSC_IN`/`OSC_OUT`（MCU 模组内置晶振或载板无 `OSC_IN` 网络时不适用）。跨板评估时同时报告 raw `failIds` 和 `domainApplicability` 过滤后的 in-domain 结果，绝不拿过滤后数字掩盖原始 FAIL。

## 命令速查

```bash
# 只读快照与接种（check 退出码：0=PASS，1=FAIL，2=护栏 ERROR 或参数错误）
node bin/vaccine.mjs snapshot --project <文件夹工程> --design <design.json> --out .tmp/current.snapshot.json
node bin/vaccine.mjs check <snapshot.json> [--guard V001] [--json]
node bin/vaccine.mjs test [--case 01] [--json]
node bin/vaccine.mjs list
node bin/vaccine.mjs case 04

# 离线证据复核与报告（零网络、零模型）
node bin/vaccine.mjs verify-evidence --include-archive
node bin/vaccine.mjs report --case 04                  # 生成 .tmp/report-04.html
npm run report-all                                     # 生成 docs/reports/case-01..06.html
node scripts/agent-synth.mjs --verify                  # 从存盘原始响应离线重判 Flow B 合成实验

# 测试与真实实验
npm test                                               # 40 项核心单测 + 10 项 model-eval mock + 12 项 agent-synth mock（共 62 项）
node scripts/model-eval.mjs --models deepseek-v4.1-flash,kimi-k3,qwen3.8-max
node scripts/agent-synth.mjs --models deepseek-v4.1-flash,kimi-k3,qwen3.8-max            # Flow B Level-1 规格→规则
node scripts/agent-synth.mjs --mode evidence --models deepseek-v4.1-flash,kimi-k3,qwen3.8-max # Level-2 盲证据反推
node scripts/cross-board-eval.mjs                      # 默认只读扫描本机 LCEDA-Pro 工程目录（不存在时只测仓库基准板）
```

`test` 要求：坏快照 `errorIds` 为空、目标疫苗在 `failIds` 中，且 `failIds` **精确等于** `case.json.expectedFailIds`（多报/少报都判不过）；好快照所有护栏全 PASS。退出码全过 0、有 FAIL 1、有 ERROR 2。

## 流程 A：给一个工程「接种」现有疫苗（只读）

1. `node bin/vaccine.mjs snapshot --project <工程目录> --design <design.json> --out .tmp/current.snapshot.json`。
   注意：不带 `--design` 时 DRC 不读工程的 `pcb.rules`，会按默认间距规则产生大量 `D001` 间距告警/错误——解读时先区分默认规则差异与 `D004` 未连通。
2. `node bin/vaccine.mjs check .tmp/current.snapshot.json --json`，或需要时生成左右对比 HTML 报告。
3. 向用户说明：
   - 命中的疫苗（FAIL）及其 `summary` / `evidence`；
   - 该板是否属于某条护栏的适用域（如模组板没有 `OSC_IN` 就不该套用 V004）；
   - 未命中 ≠ 板子全对（本工具只覆盖已入库规则，不做 EMC/热/SPICE/上电验证）。

## 流程 B：复盘一次新翻车 → 种一条新疫苗

### 路线 1（推荐）：声明式 JSON DSL 护栏 `guards/V<编号>-<slug>.json`

格式 `pitfall-vaccine.rule.v1`，`when` 描述**故障条件**（为 `true` 时判 FAIL）：

```json
{
  "schema": "pitfall-vaccine.rule.v1",
  "id": "V004",
  "title": "晶振负载电容容值必须在 5pF–47pF",
  "severity": "error",
  "learnedFrom": "cases/04-crystal-cap-unit/",
  "failMessage": "晶振 OSC_IN/OSC_OUT 负载电容缺失或容值超出 [5pF, 47pF]",
  "when": { "op": "not", "of": { "op": "cap_between_nets", "netA": "OSC_IN", "netB": "GND", "min": "5pF", "max": "47pF", "minCount": 1 } }
}
```

可用算子（严格校验：拒绝未声明字段、嵌套 ≤8 层、节点 ≤64）：

- 组合：`all{of:[]}`、`any{of:[]}`、`not{of:单节点}`；
- DRC/走线/铺铜：`drc_has{code,net?}`、`drc_clean{code,net?}`、`tracks_min{value}`、`pour_on_net{net}`（只认 `POUR`，不认 `FILL`）；
- 网络/引脚：`pin_in_net{pin,net}`、`pin_connected{pin}`、`nets_disjoint{netA,netB}`、`pcb_pins_present{net,pins}`；
- BOM 参数：
  - `pull_resistor{net,toNet,min?,max?,minCount?,maxCount?,targetPin?}`（上拉 `toNet` 是电源网络如 `3V3`，下拉 `toNet` 才是 `GND`；`minCount` 默认 1）；
  - `cap_between_nets{netA,netB,min?,max?,minCount?,maxCount?}`（字符串阈值必须带单位如 `"22pF"`，裸数字 `"22"` 非法；`minCount` 默认 1）；
  - `bom_count{kind?,refPrefix?,net?,minCount?,maxCount?}`（`minCount` 默认 1）。

参数值来源与优先级（`snapshot.bom[]` 的 `valueSource`）：
`schematic.Value` > `schematic.Name`（非 CAP/RES/IND/LED 泛型） > `design.parts` > `schematic.DeviceName`（非 CAP/RES 泛型） > `mpn-pattern`（限定三星/国巨阻容料号格式解码） > `none`（`value:null`）。
`readBom` 排除位号含 `?` 的占位符（如 Netport）及 `Add into BOM === 'no'` / `Convert to PCB === 'no'` 的项。

### 路线 2：复杂拓扑纯函数护栏 `guards/V<编号>-<slug>.mjs`

默认导出 `{ id, title, severity, learnedFrom, ruleText, check(snapshot) }`（`ruleText` 是给模型看的精确判定规则文本）。`check` 必须只读纯函数，返回 `{ status: 'PASS'|'FAIL', summary, evidence }`；抛异常会被记为 `ERROR` 而不是命中。

### 双测与回归（必须全过）

1. 病例目录 `cases/<编号>-<slug>/`：`case.json`（含 `vaccine` 与 `expectedFailIds`）、`case.md`、`bad.snapshot.json`、`fixed.snapshot.json`。
2. 跑 `node bin/vaccine.mjs test --case <编号>` 与 `npm test`。
3. 扰动负样本（写在 `tests/run-tests.mjs`）：至少覆盖非目标网络同类扰动不误报、边界值两侧、无 BOM 值（`value:null`）行为。
4. 可选多模型实验：
   - 目录驱动判定对照：`node scripts/model-eval.mjs`（默认 `prompts/review-v2.md` + 7 用例：健康对照 + 6 病例 bad；**不会把 `fixture.method`/`rootCause` 发给模型**，只发护栏目录 `ruleCatalog` 与电气/BOM/DRC 快照摘要）。严格校验 `model` 响应字段、JSON schema、`reason.length<=120`、与本地引擎 `overall/hits` 完全一致。旧哈希证据自动移入 `evidence/model-runs/archive/`。
   - Flow B 规则合成实验：`node scripts/agent-synth.mjs`（Level-1 规格→规则）与 `node scripts/agent-synth.mjs --mode evidence`（Level-2 盲证据反推：只给健康参考板与待检板 BOM 差异，不给目标网络名与区间，系统提示词中的目标数值示例也已中性化）。4 个库外任务 T1–T4 均用 5 项确定性准入判卷：DSL schema 合法、bad 命中、healthy 不误报、非目标网络扰动负样本不误报、4 个边界探针（上下含端点应 PASS、外侧邻值应 FAIL）全过。区分 pass@1 盲写与 pass≤3 离线测试反馈迭代；传输失败重试耗尽标 `transportAborted` 单独计数不进模型通过率分母，`responseModel` 不符判 `pass=false`，离线复核绑定 `dslEngineSha256`/`scorerSha256`/`promptSha256` 与逐轮提示词哈希。
5. 汇报时写清哪些是实际 capture、哪些是派生快照，给出证据文件路径与复跑命令；API Key、绝对用户目录、真实姓名电话绝不入库。
