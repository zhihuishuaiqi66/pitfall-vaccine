# 病例 03 · GND 无铺铜

**症状（真实工程快照）**

```
drc D006: no copper pour on the board (expected a ground plane)
pcb.pours = 0
```

**复盘**

- 走线/连通已经修好（0 error），但 GND 仍未形成铺铜。
- 之前试过加铺铜，返回 `filled:false`；最终 capture 仍是 `pours = 0`，D006 还在。
- 修复目标：GND 铺铜存在（`pours = 1`，D006 消失）。

**疫苗 V003：`GND 必须有铺铜`**

护栏先看 `drc.findings` 里是否还有 `D006`；没有 D006 时还要求 `pcb.pours > 0`。
任何一项不满足就 FAIL，并在证据里保留原始 D006 文案。

**数据来源 / 边界**

- `bad.snapshot.json` 是 **实际 Rev2 工程** 的原样 capture。
- `../00-healthy.snapshot.json` 是「GND 铺铜存在」的**快照层**修复目标（移除 D006，pours 记为 1）。
- 本仓库的自动测试只证明护栏能从坏快照识别、在健康目标上通过；**在 EDA 里真正填铜不是这三条测试的断言内容**。
