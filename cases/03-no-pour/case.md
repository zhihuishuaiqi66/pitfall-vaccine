# 病例 03 · GND 无铺铜

**症状（真实工程快照，原样 capture）**

```text
drc D006: no copper pour on the board (expected a ground plane)
pcb.pours = 0
pcb.pourDetails = []
tracks = 445, vias = 17
drc score 96/100 (0 error(s), 1 warning(s))
```

**复盘**

- 走线/连通已经修好（0 error），31 个 NC 引脚也已经由 `NO_CONNECT=yes` 标成 noConnect，
  不再报 D007；剩下的唯一 warning 是 D006：没有铺铜。
- 修复目标：工程副本里加一条 GND POUR 后重 capture（pours=1、pourDetails 含 GND 有效多边形、
  DRC 0 error/0 warning、score 100）。

**疫苗 V003：`GND 必须有铺铜`**

- 有 `D006` → FAIL；
- `pcb.pours` 必须是**正整数**（`undefined`、`null`、`-1` 都 FAIL）；
- 当 `pcb.pourDetails` 可用（数组）时，必须存在 `net === GND`（可通过
  `snapshot.config.pourNet` / guard config 改）且 `hasValidPolygon === true` 的铺铜对象；
  若 pours>0 但全是别的网络 → FAIL，summary 不会乱说「GND 铺铜存在」。
- `pourDetails` 不可用（老快照）时只做计数判断，并在 summary 明说未能核对网络。

**数据来源 / 边界**

- `bad.snapshot.json` 是 **实际 Rev2 工程** 的原样 capture（fixture.kind=actual-capture）。
- `fixed.snapshot.json` 是 `derived-treatment`：在临时工程副本 `.epcb2` 末尾追加一条
  GND POUR 记录（layer 2、SOLID、path `[['R',20,20,2360,1460,0,0]]`）后重新
  `captureSnapshot`。**不是 EDA GUI 真铺铜**；没有改动原 fixture。
