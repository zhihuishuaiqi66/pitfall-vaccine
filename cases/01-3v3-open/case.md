# 病例 01 · 3V3 未完全连通

**症状（来自真实构建输出）**

```
drc D004: net "3V3" is not fully routed (16 pads in 11 disconnected groups)
drc score 84/100 (1 error(s), 1 warning(s))
sch drc (client): 0 fatal / 0 error / 0 warn
netcheck: OK — schematic ↔ PCB netlists match (65 pins)
```

**复盘**

- 原理图 DRC 是 0 错，网表也对得上；这说明**不是少连了引脚**。
- 问题出在 PCB 铜上：3V3 的 16 个焊盘被走线分成了 11 个互不相通的岛。
- 后来补线重布：走线 339→445，过孔 9→17，rats 1→0，D004 消失，DRC 0 error。

**疫苗 V001：`3V3 电源网络必须全连通`**

护栏读取快照里的 `drc.findings`，只要还有 `code=D004` 且 `net=3V3` 的条目就 FAIL，
并把条目的 `msg` 原样列为证据；修复后的快照没有这条 D004 就 PASS。

**数据来源 / 边界**

`bad.snapshot.json` 是在健康参考快照上注入当时构建输出里的那条 D004（`16 pads / 11 groups`），
`fixed` 指向 `../00-healthy.snapshot.json`。这是快照层的回归测试，不是把原 .eprj3 再改坏一次。
