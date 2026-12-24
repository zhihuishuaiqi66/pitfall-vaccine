# 案例与快照

## 一眼看懂

| 病例 | 护士的针（疫苗） | 坏快照来自 | 好快照 |
|---|---|---|---|
| 01 3V3 未完全连通 | `V001` | 健康快照 + 真实 D004 证据（16 pads / 11 groups） | `00-healthy.snapshot.json` |
| 02 BOOT0 悬空 | `V002` | 健康快照 + 最小故障注入（删 U1.44 的 BOOT0 连接） | 同上 |
| 03 GND 无铺铜 | `V003` | 实际 Rev2 工程的原样 capture | 同上（快照层加铺铜目标） |

## 快照是什么

`*.snapshot.json` 是从 `.eprj3` 文件夹工程**离线**算出来的一份小 JSON：

- `nets`：网表 → `["C2.1", "U1.44", ...]`
- `unconnectedPins`：未连接的引脚
- `pcb`：焊盘/走线/过孔/铺铜计数 + PCB 侧 pad-net 网表
- `drc`：DRC 的 score / findings（含 `D004`、`D006` 等）
- `sources`：项目文件与 design.json 的 SHA-256、使用的规则

它的 `schema` 是 `pitfall-vaccine.snapshot.v1`。真实 Rev2 快照是 22 个器件、13 个网络、
96 个焊盘、445 条走线、17 个过孔。可以通过 `node bin/vaccine.mjs snapshot …` 重新生成。

## 哪些是实际输出、哪些是派生

- **实际 capture**：`03-no-pour/bad.snapshot.json` 与 `fixtures/stm32f103-rev2/project/`。
  DRC 0 error、2 warning（D006 + D007），尚无铺铜。
- **健康参考**：`00-healthy.snapshot.json` = 实际快照 + 「GND 铺铜存在」的治疗（D006 移除、`pours=1`、score+4）。
- **派生坏快照**：`01` 的 bad 注入了一条真实的 D004 文本；`02` 的 bad 做了 BOOT0 的最小故障注入。
  两者都在各自的 `case.json` 的 `fixtureNote` 里写明。

每个快照里的 `fixture` 字段也记录了它是什么。**没有把派生快照当成原始 .eprj3 快照。**

## 运行

```bash
node bin/vaccine.mjs test
# 或只跑某个病例
node bin/vaccine.mjs test --case 01
```

`tests/run-tests.mjs` 还断言：坏快照只触发对应的那一支疫苗；健康快照三支全过。
