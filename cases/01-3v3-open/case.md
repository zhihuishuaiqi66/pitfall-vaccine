# 病例 01 · 3V3 未完全连通

**症状（本仓库的 bad 快照，真实 DRC 算出来的）**

```text
drc D004: net "3V3" is not fully routed (16 pads in 11 disconnected groups)
drc D006: no copper pour on the board (expected a ground plane)
drc score 84/100 (1 error(s), 1 warning(s))
```

`tracks = 435`、`vias = 17`、`pours = 0`。单看原理图网表，3V3 仍有 16 个引脚；
**少的是 PCB 铜的连通性** —— 16 个焊盘被走线分成 11 个互不相通的岛。

**这个 bad 是怎么来的（可复算）**

`scripts/build-cases.mjs` 在临时目录复制 `fixtures/stm32f103-rev2/project`，删除 `.epcb2` 里
10 条 `LINE`（3V3 走线）记录，再用 `captureSnapshot` 重算网表、DRC 与计数；
被删的行 id 写在 `bad.snapshot.json` 的 `fixture.deletedLineIds` 里。**不是往健康快照里手塞一条 D004 文本。**

**疫苗 V001：`3V3 电源网络必须全连通`**

- 读 `drc.findings`：找 `code=D004` 且 net 严格等于 `3V3`（优先用 `f.net`；无 `f.net` 才从
  `msg` 里解析并精确比较，`3V3A` 不算）。
- 如果 `pcb.tracks` 不是正整数，或 `drc.skipped` 包含 `D004` → 也是 FAIL（无法确认铜连通）。
- FAIL 时把 D004 原文、pads 计数列为证据。

**修复 / 健康对照**

`fixed.snapshot.json`（同 `00-healthy.snapshot.json`）是把上面的 10 条走线恢复回完整工程，
并在工程副本里加一条 GND POUR 记录后重 capture 的：tracks=445、vias=17、pours=1、
DRC 0 error / 0 warning、score 100。**加 POUR 是定稿脚本对副本的派生处理，不是 EDA GUI 填铜。**

**历史备注**

2026-12-23 19:14 的会话构建输出里，首次出现同类 D004（16 pads / 11 groups），
当时 tracks=339、vias=9；`fixtures/.../incident-2026-12-23-1914.md` 是当时摘录（原 build.log
被 19:28 最终日志覆盖）。那份历史记录与这里的回归副本组数/分数相同，但不是同一个文件状态。
