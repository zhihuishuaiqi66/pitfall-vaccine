---
name: pitfall-vaccine
description: >-
  踩坑疫苗（pitfall-vaccine）：把一次嘉立创EDA / .eprj3 的 AI 画板翻车
  （DRC、构建日志、真实工程快照）复盘成一条确定性可执行护栏；每条护栏
  必须通过「坏快照 FAIL、修好的快照 PASS」双测才入库。用于用户说
  "复盘这次翻车"、"把这个问题做成检查/护栏/疫苗"、"给这块板打疫苗/接种"、
  "检查 3V3 通没通 / BOOT0 悬没悬空 / 有没有铺铜"。
---

# 踩坑疫苗（pitfall-vaccine）Agent Skill

核心原则：**AI 负责复盘，脚本负责判卷。**
模型把「现象 → 根因 → 证据」说清楚；护栏 `check(snapshot)` 是纯函数，不调用模型。

## 何时用

- 用户刚经历一次 EDA 翻车（如 DRC 报错、某网络没连通、BOOT0 悬空、无铺铜），想「别再犯」。
- 用户要给一块 `.eprj3` 工程做「改版前体检 / 打疫苗」。
- 用户想把已有案例的复盘，变成团队可重复跑的回归检查。

## 边界（先读）

- **只读**：不改用户原工程、不改 `.eprj3`；不自动改板、不用自动布线。
- **别编**：只用快照/日志里能查到的事实；没有证据就写「未知 / 未验证」。
- **别放水**：不能为了 PASS 去弱化断言或改期望。护栏不过，就说明它坏了。
- **不要动原始快照**：每个病例的坏快照归自己的 `bad.snapshot.json`，修好的归自己的
  `fixed.snapshot.json`；`cases/00-healthy.snapshot.json` 是全局健康对照。派生快照要在
  `fixture` 字段（`derived-fault` / `derived-treatment`）和 case.json 的 `fixtureNote` 写明来源。
- **秘密不进仓库**：API Key / 真实姓名 / 电话 / token 都不要写进提示词、README、git。

## 命令速查

```bash
node bin/vaccine.mjs snapshot --project <文件夹工程> --design <design.json> --out <file>
node bin/vaccine.mjs check <snapshot.json> [--guard V001] [--json]
node bin/vaccine.mjs test [--case 01] [--json]
node bin/vaccine.mjs list
node bin/vaccine.mjs case 01
npm test                                                        # 21 项单测 + 7 项 model-eval mock
node scripts/model-eval.mjs --models deepseek-v4.1-flash,kimi-k3
```

`check` 的退出码：`0` = PASS，`1` = FAIL（有疫苗命中），`2` = 护栏 ERROR 或参数/运行错误。
`test` 同样：全过 0、有 FAIL 1、有 ERROR 2。`overall` 也有三种：`PASS` / `FAIL` / `ERROR`；
`failIds` 只含 status=FAIL，`errorIds` 含 status=ERROR，崩溃护栏不算命中。
`--json` 输出 `pitfall-vaccine.report.v1`，可直接存档当证据。

## 流程 A：给一个工程「接种」现有疫苗（只读）

1. 如果用户给的是 `.eprj3` 文件夹工程，先生成只读快照：

   ```bash
   node bin/vaccine.mjs snapshot --project <工程目录> --design <design.json> --out .tmp/current.snapshot.json
   ```

   只想信封/看结果时，也可以不落盘直接 `check` 已有快照。
2. `node bin/vaccine.mjs check <snapshot> --json`（或逐支 `--guard V001`）。
3. 对用户说清楚：
   - 哪些疫苗命中（FAIL）：给出 `id`、`summary` 和 `evidence` 的原文（如 D004、具体引脚）。
   - 未命中不代表板子全对：明确「只覆盖这三支疫苗，不等于全板验证」。
   - 若要修复：只给建议；改只能在副本上做，并请用户确认；本轮不自动写 EDA。

## 流程 B：复盘一次新翻车 → 种一条新疫苗

1. **收集证据**
   - 现象（用户原话 / DRC / build.log / 截图）
   - `vaccine snapshot` 的 `drc.findings`、`nets`、`noConnectPins`、`unconnectedPins`、`pcb.pourDetails` 等
   - 修好后的对照快照（没有就写明是「修复目标」，不要假装是实测修好）
2. **写病例卡** `cases/<编号>-<slug>/case.md` + `case.json`
   - 必须包含：症状、证据原文、根因、修复、`bad`/`fixed` 路径、`fixtureNote`。
   - 原始快照与派生快照要区分：派生快照在 `fixture` 字段写清 `derivedFrom`、`method` /
     `treatment`，以及被删走线的 `deletedLineIds` 等。
3. **写护栏** `guards/V<编号>-<slug>.mjs`，默认导出：

   ```js
   export default {
     id: 'V004',
     title: '一句话说明凭什么算坏',
     severity: 'error',
     learnedFrom: 'cases/04-xxx/',
     check(snapshot) {
       // 只读 snapshot.nets / snapshot.drc.findings / snapshot.pcb ...
       // 命中：返回 { status: 'FAIL', summary: '…', evidence: ['…'] }
       // 未命中：返回 { status: 'PASS', summary: '…', evidence: ['…'] }
     },
   };
   ```

   要求：只读、纯函数、不讲客套话；FAIL 的 `evidence` 要能直接指回快照字段/原文；
   不要用「模型说它是错的」当证据。
4. **双测（must pass）**

   ```bash
   node bin/vaccine.mjs check cases/04-xxx/bad.snapshot.json     # 目标 V004 必须在 failIds，且 errorIds 为空
   node bin/vaccine.mjs check cases/04-xxx/fixed.snapshot.json   # 必须 PASS
   node bin/vaccine.mjs test --case 04                           # bad FAIL→fixed PASS
   npm test                                                      # 全仓回归
   ```

   若失败：先检查快照/断言本身。不要为了变绿去改测试期望或降低标准。
5. **多模型复核**（可选但推荐）

   ```bash
   node scripts/model-eval.mjs --models deepseek-v4.1-flash,kimi-k3
   ```

   这会调用 OpenAI 兼容接口（默认本机 8790 桥），同一提示词、同一组快照；脚本先实际运行
   `checkSnapshot` 得到引擎的 `overall/failedIds`，再与模型答案逐项对齐，并校验 JSON schema、
   合法/去重/排序 hits、非空且 `reason.length<=120`、`responseModel` 与请求一致。
   证据落 `evidence/model-runs/`，绑定 gitCommit、promptSha256、snapshotSha256、guardHashes。
   重跑旧 prompt/快照前自动归档到 `archive/`；测试用 `--outdir <临时目录>` + 本地 mock，不覆盖真实证据。
   没实际跑过的厂商不要写进结果；不要打印 API Key。
6. **汇报**
   - 改了哪些文件
   - 坏/fixed 各自判定结果与证据
   - 哪些是实测、哪些是派生/未验证
   - 证据路径和复跑命令

## 现有三个示例

| 编号 | 症状 | 疫苗 |
|---|---|---|
| 01 | 3V3 未完全连通（16 pads / 11 groups） | `V001` 看 DRC 的 D004 + net=3V3 |
| 02 | BOOT0 铜断开（网表仍有 U1.44/R2，D004 BOOT0 2 pads/2 groups） | `V002` 看 U1.44/所有电阻候选/GND 拓扑 + PCB 侧 + D004 BOOT0 |
| 03 | GND 无铺铜（D006、pours=0） | `V003` 看 D006 + 正整数 pours + `pourDetails` 的 GND 有效多边形 |

先读 `cases/01-3v3-open/case.md` 和 `guards/V001-3v3-fully-connected.mjs` 作为模板。
对 01/02 的 bad 可以同时命中 V003（D006 是真实并存的第二个故障），协议允许；
误报控制由健康对照和单测负责（例如 `R1 上拉 + R2 下拉并存` 必 PASS、`GND` 的 D004 不能被算成 3V3）。
