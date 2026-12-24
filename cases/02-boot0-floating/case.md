# 病例 02 · BOOT0 未完全连通（铜断开）

**症状（本仓库的 bad 快照，真实 DRC 算出来的）**

```text
drc D004: net "BOOT0" is not fully routed (2 pads in 2 disconnected groups)
drc score 84/100 (1 error(s), 1 warning(s) D006)
tracks = 441, vias = 17, pours = 0
```

注意：**原理图网表 `nets.BOOT0` 仍是 `R2.1, U1.44`，PCB 的 pad-net 也仍是这两个**。
如果只看「有没有 U1.44、有没有下拉电阻」，会错误地以为下拉正常；
真正的事实是铜上两个焊盘彼此孤立（D004）。

**这个 bad 是怎么来的（可复算）**

`scripts/build-cases.mjs` 在临时目录复制真实 fixture，删除 `.epcb2` 里全部 4 条 `netName=BOOT0`
的 `LINE` 记录，再 `captureSnapshot`：去掉 4 条走线（445→441），DRC 产生
`D004 BOOT0 (2 pads / 2 groups)`。被删 id 在 `bad.snapshot.json` 的
`fixture.deletedLineIds`。**不是从健康快照删网表节点。**

**疫苗 V002：`BOOT0 不得悬空（须有接地电阻）`**

1. 配置的 MCU BOOT0 引脚（默认 `U1.44`；`snapshot.config.boot0Pin` 或 guard 的 `config.boot0Pin`
   可覆盖，例如 STM32F103C8T6 LQFP48 板级规则）必须在该网络；
2. `nets.BOOT0` 与 `nets.GND` 不得有公共节点（有就是**短路**，不是下拉）；
3. 遍历 BOOT0 上**所有**电阻候选，至少一颗的**不同编号**的另一脚在 GND（R1 上拉不能遮蔽 R2 下拉）；
4. 若快照带 `pcb.nets`：BOOT0 的 PCB 网表也要含 MCU 脚、电阻脚、另一端在 PCB GND；
5. 若 DRC 有 `D004 net=BOOT0`（未完全连通）或 `skipped` 含 D004 → FAIL，不把网表拓扑当成物理可靠。

**修复 / 健康对照**

`fixed.snapshot.json`：恢复 445 条走线 + 工程副本追加 GND POUR 的健康 capture
（0 error / 0 warning，score 100）。
