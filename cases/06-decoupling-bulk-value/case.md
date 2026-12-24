# 病例 06 · 3V3 储能电容被换小（10uF → 1nF，DRC=0）

**症状（快照实测）**

- 原理图网络连接完全没变：`nets["3V3"]` 仍是 16 脚、`nets.GND` 不变；DRC `0 error / 0 warning / score 100`。
- `bom` 里 `C2.value = "1nF"`（`schematic.Value`），而 `C3–C6` 仍是 `100nF`。
- `failIds = ["V006"]`，其余 5 支疫苗全 PASS。

**根因与护栏逻辑**

只数“电源和地之间有几颗电容”会漏掉频段失衡：坏板上仍有 5 颗电容跨在 3V3–GND，但全都是小容量（10nF/1nF 级），没有储能段。
V006（`guards/V006-3v3-decoupling-bands.json`）要求两个频段**同时**满足，任一缺失即 FAIL：
- 高频去耦段 `[10nF, 1uF]`：`minCount = 2`（健康板 C3–C6 共 4 颗满足）
- 低频储能段 `[1uF, 47uF]`：`minCount = 1`（健康板 C2 = 10uF 满足；坏板 0 颗触发 FAIL）

阈值同样是可配置工程经验值。所有电容值解析都走 `parseUnitValue`（严格单位后缀，禁止裸数字 `"22"` 这种含糊写法，避免把单位判断又交给运气）。

**修复与复算**

在同一坏副本上恢复原始 `P1.esch2` 后重抓，C2 回到 `10uF`，V006 转为 PASS。

复算：`node bin/vaccine.mjs test --case 06`。
