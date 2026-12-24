# 病例 05 · BOOT0 下拉电阻 10MΩ（过 V002 拓扑检查，被 V005 抓出）

**症状（快照实测）**

- `nets.BOOT0` 仍含 `U1.44, R2.1`，`nets.GND` 仍含 `R2.2`；`pcb.nets` 与 D004 均正常；DRC `0 error / 0 warning / score 100`。
- `bom` 中 `R2` 变为 `value = "10M"`（`valueSource = "schematic.Value"`）。
- `V001/V002/V003/V004/V006` **全部 PASS**（特别是 V002 认为下拉存在），只有 `V005` FAIL：`failIds = ["V005"]`。

**根因与阈值说明**

下拉拓扑正确 ≠ 下拉强度足够。10MΩ 节点对漏电和寄生耦合极敏感：
I×R 下 0.3µA 漏电在 10MΩ 上产生 3V（足以接近逻辑高电平），在 10kΩ 上仅 3mV。
V005 用 DSL `pull_resistor` 算子要求 BOOT0→GND 阻值落在 `[1kΩ, 100kΩ]`（默认 `minCount=1`，且 `U1.44` 在 BOOT0、不直连 GND、BOOT0∩GND 为空）。
**这是可配置的工程经验区间，不是国标硬规定**；改 `guards/V005-boot0-pulldown-value.json` 即可调整阈值或目标芯片 BOOT0 脚。

**修复与复算**

在同一坏工程副本上恢复原始 `P1.esch2`（撤销 `Value=10M` 覆盖）后重抓，R2 回到 `10k`（`design.parts`），V005 转为 PASS。

复算：`node bin/vaccine.mjs test --case 05`。
