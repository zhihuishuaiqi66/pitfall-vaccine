# 病例 04 · 晶振负载电容单位写错（22pF → 22uF，DRC=0）

**症状（快照实测）**

- `bom` 中 `C8`：`value = "22uF"`（`valueSource = "schematic.Value"`），引脚仍跨接在 `OSC_IN`（`C8.1`）与 `GND`（`C8.2`）。
- `drc`：`errors=0, warnings=0, score=100, findings=[]`；`tracks=445, pours=1`（板上有有效 GND POUR，避免 D006 共触发干扰归因）。
- 旧疫苗 `V001/V002/V003` **全部 PASS**——它们只查铜连通、BOOT0 下拉拓扑、铺铜；只有 `V004` 命中：`failIds = ["V004"]`。

**根因**

22pF 负载电容被写/选成了 22uF（差 1000 倍的单位错误）。离线几何 DRC 不读取元件容值，
所以“DRC 100 分”对这类参数坑完全无感。STM32 HSE 晶振两侧挂 22µF 在物理上无法起振或频率严重异常。

**疫苗 V004（JSON 规则 DSL，非 JS 文件）**

文件：`guards/V004-crystal-load-cap.json`。
规则 `when`：OSC_IN↔GND **或** OSC_OUT↔GND 之间，容值落在 `[5pF, 47pF]` 的电容不足 1 颗（含值无法解析、超出区间、无 BOM 值）。
阈值是本项目可配置的工程经验范围（改 `guards/V004-*.json` 里的 `min/max` 即可），不冒充国标强制值。

**修复与复算**

`fixed` 是在同一坏工程副本上恢复原始 `P1.esch2`（撤销 Value 覆盖）、保留 GND POUR 后重抓，
DRC 0/0/100，`bom` 中 C8 回到 22pF（`valueSource = "design.parts"`），全部疫苗 PASS。

复算：`node bin/vaccine.mjs test --case 04`，或 `node bin/vaccine.mjs check cases/04-crystal-cap-unit/bad.snapshot.json`。
