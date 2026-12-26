# STM32F103C8T6 最小系统板重新布局与手工规划布线 · 仓库接入报告

- 原布线/重排完成日期：**2026-12-24**（工作文件在作者本机未跟踪目录 `work/`，本报告整理入库日期为 **2026-12-25**）。
- EDA 环境：嘉立创EDA 专业版 **V4.1.128** 桌面客户端（`E:\lceda-pro-v4\lceda-pro.exe`，半离线模式），官方 `lceda-pro.exe invoke` CLI + 原生图元 API。
- 正式接入版本：**`w06`**（用户拍板），中间里程碑为 **`w05`**，历史基线为旧 fixture 原板 **`r00`**。
- 独立 fixture 目录：[`fixtures/stm32f103-rev2-rerouted/`](../fixtures/stm32f103-rev2-rerouted/)（来源与边界见 [`provenance.json`](../fixtures/stm32f103-rev2-rerouted/provenance.json)）。
- 旧 fixture `fixtures/stm32f103-rev2/` **逐字节未改**，仍是 `cases/` 6 个病例和既有模型证据的哈希基线；新板**不进入** `cases/` 的 `expectedFailIds` 协议。
- 原始未入库交付物（含中间脚本、原始快照、`work/reroute-report.md` 原件）保留在仓库本地未跟踪目录 `work/`（相对仓库根目录的行内路径写法，不入 git），原件路径见 [`provenance.json`](../fixtures/stm32f103-rev2-rerouted/provenance.json) 与本文第 10 节；正式复核只需本仓库已跟踪文件与 `npm run verify-reroute`。
- 作者原 `w05` 版报告中的本地绝对路径引用，已在本仓库版全部替换为已入库文件的相对链接；原 `w05` 报告未覆盖 `w06` 增量，本文补齐 `w05 → w06` 的来龙去脉与实测差异，并对三处数字/路径口径做了勘误（第 9 节）。

---

## 1. 工程身份、版本分叉与为什么最终接入 `w06`

### 1.1 板与工程身份

- Project UUID：`442d8ba669c332d3770ba1fcd65be250739330c8aef52f0b94aa57721fe59194`
- PCB：`PCB1` / UUID `99d76bc1064b33be`（板名 `Board1`），**2 层铜板**，22 个器件全部在顶层 L1。
- 板框不变：`x∈[0, 60.96] mm`、`y∈[0, 38.1] mm`（2400×1500 mil，四角原板自带 45° 切角）。
- 未改原理图（新 fixture 的 `P1.esch2`、`Schematic1.ecfg`、`Schematic1.evar` 与旧 fixture 的 SHA-256 **逐字节相同**，见 [`integration-audit.json`](../evidence/reroute/integration-audit.json)）、未换器件/封装、未改 BOM、未改板框、**未放宽 DRC 规则**（原生规则 Track–Track 净距 `0.102mm`、焊盘净距 `0.152mm`、线宽下限 `0.127mm`）。
- 磁盘工程文件由工作副本**逐字节复制**进 `fixtures/stm32f103-rev2-rerouted/project/`，未手工拼接 `.epcb2`。`design.json` 逐字节复制自旧 fixture（仅供离线引擎读 `pcb.rules` 规则，忽略其中历史 `place` 字段）。

### 1.2 版本分叉（`w05` 不是最后落盘状态）

1. 2026-12-24 白天至晚间完成了重排主版 `w05`（74 条走线 / 41 过孔 / 2 块实心 POUR），并生成了 `work/reroute-report.md`。
2. 当晚用户审片后批评两点：“**三伏三（3V3）之间，不是要接一个电容滤波？而且差分信号线要等长。**”
3. 先核原理图事实（不凭猜改板）：
   - **3V3 滤波**：`U1.1` 是 `VBAT` 引脚、`U1.9` 是 `VDDA` 引脚，它们在原理图里都与 `VDD`（`U1.24/36/48`）**并接在同一个 `3V3` 网络**上；`VSSA`（`U1.8`）已接 `GND`。原工程原理图里**没有独立的磁珠/RC 模拟电源滤波支路**。受“不改原理图、不换/不加器件、不改 BOM”的硬约束，不能新增磁珠或独立 VDDA 滤波电容；能改善的是在已有电容与 `3V3` 支路之间缩短**铜皮连接路径**、让电容 GND 端更短地回地平面。
   - **差分等长**：对全板调用 EDA 原生 `getAllDifferentialPairs()` 返回 **`[]`**——这块最小系统板**没有 USB D+/D− 或以太网等差分对**，SWD（`SWDIO/SWCLK`）是两根独立单端 JTAG/SWD 信号、晶振 `OSC_IN/OSC_OUT` 也不是差分对。给不存在的差分对绕蛇形等长属于无意义装饰，因此未做；晶振两臂电容走线保持对称短直。
4. 为回应去耦支路拓扑短板，在 `w05` 基础上通过 EDA 原生图元 API **只新增 6 个图元**（不删改既有线）：
   - 2 段 L1 `3V3` 短桥：ID `9341483b8eda4d99`、`7411d2dbfb119cc9`（把 `C6` 供电端短路径并入 `3V3` 主干）；
   - 2 段 L1 `GND` 短引线：ID `454e94ce8331d7c2`、`3cbf95b6143f2a3d`；
   - 2 颗 GND 过孔：ID `b235ecc427082577`、`8dbd703eddab6db6`（分别为 `C6.2` 与 `C5.2` 就近入地孔）。
   - 原生调用 `eda.pcb_PrimitivePour.rebuildAllCopperRegions()` 重铺，保存→关闭→重开，生成最终版 **`w06`**（原生 `R.checkDetailed` DRC `passed/0`、飞线 `total=0`）。回执与路径复算见 [`decap-patch-receipt.json`](../evidence/reroute/tool-outputs/decap-patch-receipt.json) 与 [`decap-w05-vs-w06-verify.json`](../evidence/reroute/tool-outputs/decap-w05-vs-w06-verify.json)。
5. **证据覆盖事实**：`work/_evidence/screenshots/` 下 7 张客户端截图于 `2026-12-24 22:50–22:53` 在 `w06` 保存后重拍覆盖，`w05` 时代原截图未留副本。因此当前入库的 7 张截图全部对应 **`w06`**；`w05` 的状态由 `w05_*` 重开快照与 [`w05.epro2`](../evidence/reroute/backups/w05.epro2)（SHA-256 `c4afcf51…`）证明。接入前 `w05` 与 `w06` 选型曾出现报告口径不一致，经用户明确选择，**正式接入 `w06`**，`w05` 作为对照列保留。

### 1.3 备份与原生回读文件

| 文件 | 仓库相对路径 | 核验 |
|---|---|---|
| 最终 `w06` 原生 `.epro2` 备份 | [`w06.epro2`](../evidence/reroute/backups/w06.epro2)（附 [`identity.json`](../evidence/reroute/backups/w06.epro2.identity.json)） | SHA-256 `cbb190d0bd36b169c3990e128916229e50255bbaa84b1b2d2b16eec27c5119c6`，与 identity 回执一致 |
| 中间里程碑 `w05` 原生备份 | [`w05.epro2`](../evidence/reroute/backups/w05.epro2) | SHA-256 `c4afcf51dc002276a002b6adf1d822c715d7d522c7af152a371160bccc88522e` |
| `w06` 保存重开回读快照（8 件） | `evidence/reroute/snapshot/w06_*`：[`meta`](../evidence/reroute/snapshot/w06_meta.json) · [`padmap`](../evidence/reroute/snapshot/w06_padmap.json) · [`rules`](../evidence/reroute/snapshot/w06_rules.json) · [`drc`](../evidence/reroute/snapshot/w06_drc.json) · [`rat`](../evidence/reroute/snapshot/w06_rat.json) · [`ger.zip`](../evidence/reroute/snapshot/w06_ger.zip) · [`src.txt`](../evidence/reroute/snapshot/w06_src.txt) · [`stamp.json`](../evidence/reroute/snapshot/w06_stamp.json) | `stamp` 内 7 个文件 SHA-256 实测 **7/7 自洽**；原生 DRC `passed/0`、飞线 `0` |
| `w05` 保存重开回读快照（8 件） | `evidence/reroute/snapshot/w05_*`（[`stamp.json`](../evidence/reroute/snapshot/w05_stamp.json)） | `stamp` 内 7 个文件 SHA-256 实测 **7/7 自洽**；原生 DRC `passed/0`、飞线 `0` |

> **本次接入未在实时 EDA 会话里重新打开验证（如实声明）**：2026-12-25 接入核验时，之前保存的 invoke 会话 ID（`64b00fdd-…`）已失效，调用返回 `rc=3: SESSION_NOT_FOUND`。因此本文关于原生 DRC=0、飞线=0 的结论，来自核对作者保存并关闭重开后采集的 `w05_*` / `w06_*` 回读快照、`stamp` SHA 自洽与 `.epro2` 备份哈希，以及本次对磁盘原生 `PCB1.epcb2` 的独立离线解析复算；**没有声称本次接入已在实时 EDA 会话中重开验证**。

---

## 2. 硬性禁令与写入方式（准确口径，不吹成鼠标手拉）

1. **零自动布局、零自动布线**：未调用 `autoRouting` / `startAutoRouting` / `autoLayout` / `startAutoLayout`，未用 GUI 自动布线/布局菜单，未用 Freerouting 或第三方自动布线器，也未自写 A* 等自动寻路。
2. **人工逐段规划坐标 + EDA 原生 API 写入**：器件摆位、每段走线的 net/layer/起止点/45° 转角/线宽由人工离线规划确定（少量 GND 过孔点位曾用 `near_fanout.propose` 做几何候选采样后人工筛选）；通过 `pcb_PrimitiveComponent.modify`、`pcb_PrimitiveLine.create`（逐段直线）、`pcb_PrimitiveVia.create`、`pcb_PrimitivePour`、`pcb_PrimitiveAttribute.modify` 写入。**不是鼠标在 GUI 里逐段拖拽，也没有录制鼠标手拉视频**，本文不把它表述成 GUI 手拉。
3. **全部删旧重布，不照搬旧线**：新布局删除了原板全部 445 条旧线并重布；`w06` 的 78 条走线全部是本方案新建线段。
4. **真实 `POUR` 实心铺铜，非 `FILL` 冒充**：顶层 `GND_TOP_SOLID`（L1）与底层 `GND_BOT_SOLID`（L2）均为 `primitiveType="Pour"`、`pourFillMethod="solid"`、`net="GND"`；全板 **`FILL = 0`**。

---

## 3. 执行过程复盘（含未一次通过的 `w01` REWORK）

初次全量方案 `w01` 离线预检通过，但批量 `write_plan` 并保存重开后，`verify_readback.verify` 返回 **`REWORK`**（20 条差异：14 条 `land` 差异即 7 对 missing/extra、4 组 `line missing`、2 条原生连接项）：

- `land` 差异为封装局部 mil 取整与旋转平移造成的 `0.001–0.0023 mm` 差（如 `C8.1` x 差 `0.00226 mm`），略超 `verify_readback` 默认 `tol=0.002 mm`；22 个器件中心 `component` 项全部一致。
- 少量重叠共线段/T 接段在批量写入时被 EDA 合并或未保留，重开后剩 3 条 `3V3` 飞线与 1 段 `OSC_OUT` 缺失。后续**未重放 `w01_plan`**，而是在已写入的新布局上用原生 API 单段探针验证后做精确对齐既有端点/过孔中心的增量桥接，并重铺、保存重开收敛到 DRC=0、飞线=0。
- 位号 `R5` 起初漏在构建脚本 `labels` 字典里，已在 EDA 内补放；`C3` 位号经两轮移动与放大目检，最终落在 `(36.6, 11.6) mm` 干净地铜空区（文字框离顶层走线净空约 `0.42mm`），Gerber 检查 `text-mask=0`、`text-shape=0`。
- **`verify_readback.verify` 全流程 `MATCH` 未重跑**：后续增量修补与 `w05→w06` 去耦补线后，没有再重放一遍 `write_plan` 去博全流程 `MATCH`（重放会覆盖现有走线）。最终验收依据是**保存→关闭→重开的回读快照（原生 DRC、飞线、Gerber、图元计数）+ 独立离线复算 + 客户端真实截图目检**。

---

## 4. 三版定量对照（`r00` 旧原板 / `w05` 中间里程碑 / `w06` 正式接入版）

数据来源：统一存于 [`board-metrics.json`](../evidence/reroute/board-metrics.json)，由保存重开快照（`r00_*` / `w05_*` / `w06_*`）实测提取。`r00` 原生 DRC 为 `passed/0`；仓库离线 vendored DRC 对旧原板报 `0 error / 1 warning(D006) / score 96`（无 GND 铺铜），两者口径不同不混写。

### 4.1 总体指标

| 指标 | `r00`（旧原板基线） | `w05`（中间里程碑） | **`w06`（正式接入）** | `w06` 相对 `r00` |
|---|---:|---:|---:|---:|
| 器件数 / 铜层数 | 22 / 2 | 22 / 2 | **22 / 2** | 不变 |
| 活跃 LINE 走线段数 | 445（L1 352 + L2 93） | 74（L1 60 + L2 14） | **78（L1 64 + L2 14）** | **-82.5%**（减少 367 段） |
| 走线总长度（mm） | 368.022911 | 252.155881 | **257.284831** | **-110.738 mm（-30.1%）** |
| — GND 显式走线长度（mm） | 141.803450 | 5.122281 | **7.122282** | **-94.98%**（GND 主要由双层 POUR 承载） |
| — 非 GND 显式走线长度（mm） | 226.219461 | 247.033600 | **250.162549** | **+10.6%**（原因见第 6 节诚实说明） |
| — `3V3` 显式走线长度（mm） | 111.772065 | 140.509881 | **143.638831** | +28.6% |
| 过孔 VIA 总数 | 17 | 41 | **43**（GND 36 + 3V3 7） | +26 颗（接地/缝合孔为主） |
| 铺铜 POUR / FILL | 0 / 0 | 2（实心 GND）/ 0 | **2（实心 GND）/ 0** | 新增双层 GND 铜平面 |
| 线宽档位（mm） | 全部 `0.254` | `0.254–0.6` 共 7 档 | **`0.254/0.3/0.35/0.4/0.45/0.5/0.6`** | 电源主干按支路加粗 |
| 90° 折弯数（0.03mm 聚类纯二段折弯口径 B） | **333**（另 `other_bends=11`） | 20 | **19** | **-94.3%**；旧线 11 个重叠回头小段清零 |
| 90° 折弯数（链式口径 A，仅 `r00`/`w05` 原报告口径） | 344（另原链式非 45/90 顶点 9） | 20 | —（未单列口径 A） | 两种口径方向一致 |
| 45° 折弯数（口径 B） | 0 | 19 | **21** | 采用规范 45° 倒角转弯 |
| 共线直连节点（口径 B `straight_joins`） | 13（发布值） | 4 | **4** | 中间碎段接头减少 |
| T 型/多线节点（口径 B） | 19（发布值） | 4 | **5** | 支线多在焊盘/过孔处直接汇聚 |
| 器件丝印外框重叠对数 | 2 对（`C4–C7`、`C7–R1`） | 0 对 | **0 对** | 外框重叠消除 |
| 原生 DRC（`R.checkDetailed`） | `passed` / `totalCount=0` | `passed` / `totalCount=0` | **`passed` / `totalCount=0`** | 8 个违规组全 0（含 Connection/Clearance/Netlist Error=0） |
| 飞线 / 未连通网络（重开后 `getRatlines`） | 0 / 0 | 0 / 0 | **0 / 0** | 0 飞线 |

**口径提示**：
- 原生 `R.checkDetailed` 只返回 `state/totalCount/groups` 等字段，**没有 DRC 得分（Score）字段**，因此不编造原生分数；仓库离线 vendored DRC 的 `score`（如 96/100）是另一套离线评分，已单独注明。
- 旧提示词提到的“122 条路径 / 445 段线 / 323 个 90° 拐点”中，`445` 段 LINE 经核实完全吻合；`323` 与复算出的 `333`（口径 B）或 `344`（口径 A）略有差异，源于多线交汇点/共线点归并规则不同，表中同时给出可复现口径数值。

### 4.2 分网络走线长度（mm）

| 网络 | `r00` | `w05` | `w06` | `w06` vs `r00` |
|---|---:|---:|---:|---:|
| `GND` | 141.803 | 5.122 | **7.122** | **-134.681（-95.0%）** |
| `3V3` | 111.772 | 140.510 | **143.639** | +31.867（+28.5%） |
| `NRST` | 20.209 | 35.740 | **35.740** | +15.531（+76.9%，按键置右侧板边取舍） |
| `5V` | 15.902 | 6.331 | **6.331** | **-9.571（-60.2%）** |
| `PC13_LED` | 14.610 | 2.061 | **2.061** | **-12.549（-85.9%）** |
| `SWCLK` | 14.590 | 13.064 | **13.064** | -1.526（-10.5%） |
| `SWDIO` | 13.558 | 10.892 | **10.892** | -2.666（-19.7%） |
| `OSC_IN` | 12.588 | 10.967 | **10.967** | -1.621（-12.9%） |
| `OSC_OUT` | 12.580 | 9.326 | **9.326** | **-3.254（-25.9%）** |
| `BOOT1` | 3.645 | 3.396 | **3.396** | -0.248（-6.8%） |
| `BOOT0` | 2.375 | 3.396 | **3.396** | +1.022（+43.0%，绝对长仍仅 3.4mm） |
| `LED_PWR_A` | 2.323 | 2.356 | **2.356** | +0.033（+1.4%） |
| `LED_STAT_A` | 2.069 | 8.996 | **8.996** | +6.927（+334.8%，给 C6/晶振通道让位的代价） |
| **合计** | **368.023** | **252.156** | **257.285** | **-110.738（-30.1%）** |

`w05 → w06` 只有 `GND`（+2.000mm）与 `3V3`（+3.129mm）两段网络线长变化（+4 段短线，总长 +5.129mm），其余 11 个网络线长**一字不差**（新增 GND 过孔无多余绕行）。

---

## 5. 两套摆位方案对比与选型（A vs B）

- **方案 A（采用）**：电源左进右出（`J2 (4.2,20.969)` → `C1` → `U2 (13.5,22.0)` 旋转 180° → `C2` → 中央 MCU `U1 (32.0,20.5)`）；SWD 排针 `J1` 放顶板边 `(25.5,34.2)`；晶振 `X1` 与 `C8/C9` 放 U1 正下方水平线；去耦 `C3–C6` 四边分组；复位 RC 在 U1 右下、按键 `SW1` 放右侧板边 `(52.5,11.0)`。
- **方案 B（弃用）**：电源从左下进、`U1` 旋转 90°、SWD 放左板边、晶振移到 MCU 右侧、复位与按键放右侧。
- 22 个器件最终坐标（mm, °）：
  `U1 (32.0,20.5,0)`、`J2 (4.2,20.969,0)`、`U2 (13.5,22.0,180)`、`C1 (7.0,18.998,270)`、`C2 (20.8,22.0,0)`、`R4 (14.5,28.8,0)`、`D1 (18.4,28.8,180)`、`J1 (25.5,34.2,90)`、`C5 (28.0,28.8,180)`、`C4 (40.0,23.251,0)`、`R3 (40.4,21.249,0)`、`R2 (23.6,19.75,180)`、`X1 (30.227,9.7,0)`、`C8 (25.227,9.7,180)`、`C9 (35.227,9.7,0)`、`C6 (25.6,15.2,270)`、`D2 (29.75,13.4,270)`、`R5 (20.0,12.61,0)`、`C3 (36.6,14.6,0)`、`C7 (40.5,12.8,0)`、`R1 (40.5,15.8,180)`、`SW1 (52.5,11.0,0)`。`w05 → w06` 摆位未再变动。

### 5.1 HPWL 与几何冲突对比

对早期中间文件 `placement-comparison.json` 的勘误已在原报告中完成：早期记的 B 方案 `conflict=2` 是混合口径误算；原 `SCHEME_B` 字典只有 20 个键（漏 `D2`、`R5`）且 `placement_conflicts=0`。下表是**补齐 `D2 (22.0,27.5,0)`、`R5 (18.5,27.5,0)` 后同一 22 器件、同一 12 个非 GND 网络**的 HPWL 对比（半周长包围盒，非实际走线长）：

| 对比项 | 原板 `r00` | 方案 A（实装） | 方案 B（补全 22 件） |
|---|---:|---:|---:|
| `placement_conflicts`（body_gap=0.3, edge_margin=0.6, silk_gap=0.12） | — | **0** | **0** |
| 12 个非 GND 网络 HPWL 总和（mm） | 153.628 | **152.189** | **227.687**（比 A 高 **49.6%**） |
| `3V3` / `5V` HPWL | 53.000 / 15.824 | **52.311 / 6.332** | 65.254 / 10.763 |
| `SWDIO` / `SWCLK` HPWL | 7.407 / 13.945 | 12.931 / 14.470 | **26.472 / 27.929** |
| `NRST` HPWL | 13.467 | 24.737 | 31.268 |
| `OSC_IN` / `OSC_OUT` HPWL | 12.588 / 12.570 | **11.875 / 9.327** | 13.202 / 9.927 |
| `PC13_LED` HPWL | 14.554 | **2.060** | 24.290 |

**HPWL 局限说明**：HPWL 只看焊盘包围盒半周长，对多引脚网络极值敏感。例如 A 的 `SWDIO` HPWL（`12.931`）虽高于原板（`7.407`），但实际布完的 `SWDIO` 走线总长从 `13.558` 降到 `10.892 mm`。因此 HPWL 只用于摆位选型，不拿来冒充实测走线长度。

---

## 6. 关键模块说明与取舍（含不美化的指标）

1. **电源入口 → LDO → 3V3**（截图 05）：
   - `U2` 旋转 180° 后输入脚 `U2.3` 在左侧 `(10.531,19.7)` 正对 `J2/C1`，输出大焊盘 `U2.4` 在右侧 `(16.469,21.999)` 正对 `C2`。
   - `5V` 线长 `15.902 → 6.331 mm`（-60.2%）；`C2.1` 到 `U2.4` 直线距离 `8.819 → 3.630 mm`（-58.8%）。
   - 代价：`C1.1` 到 `U2.3` 直线距离 `3.531 mm`，比原板 `2.426 mm` 略大 `1.1mm`；`U2.2` 脚位于两侧焊盘夹持处需先径向引出。
2. **去耦电容与 3V3 滤波拓扑改善**（`w05 → w06` 的核心改动，截图 04、05）：
   - 摆位未变，因此**欧氏直线距离指标不变也不吹**：5 个供电脚 `U1.1/9/24/36/48` 到最近电容 `.1` 焊盘的欧氏直线距离，原板 `min/avg/max = 1.615/2.624/3.405 mm`，新板为 **`2.835/3.352/4.089 mm`**（平均比原板大 `0.73mm`）。不能宣称“电容离芯片直线距离更近”。
   - **真正改善的是铜皮路径距离**（沿真实 `3V3` 走线/过孔铜网络计算到最近电容供电端的距离，脚本实测存于 [`decap-w05-vs-w06-verify.json`](../evidence/reroute/tool-outputs/decap-w05-vs-w06-verify.json)）：

     | 供电脚（引脚角色） | `w05` 到最近电容铜路径 | `w06` 到最近电容铜路径 | `w05→w06` 变化 |
     |---|---:|---:|---|
     | `U1.1`（VBAT，原理图并入 3V3） | 9.63 mm（到 C3；到 C6 为 40.69 mm） | **3.79 mm**（到 C6） | **缩短 5.84 mm** |
     | `U1.9`（VDDA，原理图并入 3V3） | 4.01 mm（到 C3） | **4.01 mm**（到 C3） | 不变（本就近） |
     | `U1.24`（VDD） | 3.05 mm（到 C4） | **3.05 mm**（到 C4） | 不变 |
     | `U1.36`（VDD） | 4.12 mm（到 C5） | **4.12 mm**（到 C5） | 不变 |
     | `U1.48`（VDD） | 3.67 mm（到 C6） | **3.67 mm**（到 C6） | 不变 |

     5 个供电脚到最近电容的铜路径距离全部落入 **`3.05–4.12 mm`**（`w05` 时最大为 `9.63mm`）。
   - 电容 GND 端到最近 GND 过孔的铜连接距离：`C5.2` **`5.74 → 1.0 mm`**、`C6.2` **`5.08 → 1.0 mm`**（新增的 2 颗 GND 过孔直接服务 C5/C6）；5 颗 3V3 电容 GND 端到地孔距离全部 ≤ **`2.06 mm`**（`C2.2` 2.06、`C3.2` 1.3、`C4.2` 1.5、`C5.2` 1.0、`C6.2` 1.0 mm）。
   - 原理图层面 `VDDA` 与 `3V3` 已并接且无磁珠，独立 RC/磁珠滤波未加（受不改原理图/BOM 约束），此处改善的是已有电容的铜皮接入距离与地回流。未做 PDN 仿真，不能宣称电源完整性指标已达标。
3. **晶振 `X1` 与 `C8/C9`**（截图 04）：`X1 (30.227,9.7)`、`C8 (25.227,9.7)`、`C9 (35.227,9.7)` 同一水平线左右 ±5.0mm 对称。原板 `C8.1–X1.1` 与 `C9.1–X1.2` 本来就等长 `2.868mm`（不写成“把不等长改等长”）；新板水平直距均为 **`2.776 mm`**，且不再斜穿。`OSC_IN` 12.588→10.967mm（-12.9%），`OSC_OUT` 12.580→9.326mm（-25.9%）。
4. **复位 `NRST` 与 `BOOT`**（截图 06、07）：`C7/R1` 成组，按键 `SW1` 置右侧板边便于按压导致 `NRST` 线长 `20.209 → 35.740 mm`（+76.9%，低速静态信号，板边人机取舍）。`R2/R3` 下拉贴近对应引脚，`BOOT0/BOOT1` 走线均在 `3.4mm` 左右。
5. **SWD 与 LED**（截图 05、06、07）：`J1` 4Pin 通孔排针在顶板边，`SWDIO` -19.7%、`SWCLK` -10.5%。`PC13_LED` -85.9%，代价是 `LED_STAT_A` 从 `2.069` 增至 `8.996 mm`（给 `C6` 与晶振回路让位）。
6. **GND 回流与非 GND 线长 +10.6% 的原因**：原板没有铺铜，`GND` 靠 `141.803 mm` 的 `0.254mm` 蛇形细线绕板；新板双层实心 POUR 承担地平面（GND 显式线仅 `7.122mm`，含 C5/C6 两颗地孔各 `1mm` 短引线），36 颗 GND 过孔负责就近接地与上下层缝合。非 GND 线长增加是因为 LQFP-48 NC 焊盘阻挡要求径向引出后转弯、`3V3` 分配主干按 0.4–0.6mm 加粗规范走线、以及 `NRST`/`LED_STAT_A` 的人机与通道取舍。

---

## 7. 原生验收结果、辅助脚本非零项与离线引擎边界

### 7.1 EDA 原生验收（`w06` 保存→关闭重开回读快照）

- **原生 DRC**：[`w06_drc.json`](../evidence/reroute/snapshot/w06_drc.json) 实测 `state="passed"`, `totalCount=0`；8 个分组计数全 0：`Clearance Error (0)`、`Clearance Error in the same footprint (0)`、`Physical Error (0)`、`Differential Pair Error (0)`、`Connection Error (0)`、`Netlist Error (0)`、`Panel Interference (0)`、`Creepage Error (0)`。
- **飞线**：[`w06_rat.json`](../evidence/reroute/snapshot/w06_rat.json) 为 `[{"items":[],"hasMore":false,"total":0}]`，即飞线 **0**、未连通网络 **0**。
- **图元计数（本次对原生磁盘 `PCB1.epcb2` 独立复算一致）**：器件 **22**、活跃走线 **78**（L1 64 + L2 14）、活跃过孔 **43**、POUR **2**（GND 实心）、FILL **0**。
- **丝印**（Gerber 检查文件 [`w06-silk-check.txt`](../evidence/reroute/tool-outputs/w06-silk-check.txt) / [`.csv`](../evidence/reroute/tool-outputs/w06-silk-check.csv)）：`text-mask=0`、`text-shape=0`；外框重叠 `outline_pairs=0`。`shape-mask touching=2` 为库封装自带丝印线固有项（非新增文字）；`silk_outlines` 对 `J1/J2/SW1/X1` 报“无可用层 3 封装丝印”的非阻断提示。

### 7.2 辅助离线脚本实测非零项（保留原始 review/blocked，不放宽阈值洗绿）

以下均为 `easyeda-enhanced-pcb-skill` 自带的**辅助几何筛查脚本**结果，在 `w06` 保存重开快照上于 2026-12-25 实跑（完整命令、stdout、退出码与含义见 [`aux-run-receipt.json`](../evidence/reroute/tool-outputs/aux-run-receipt.json)，**未连接或写入 EDA**）：

1. **`acute_angles.py`**（结果文件 [`w06-angle-summary.json`](../evidence/reroute/tool-outputs/w06-angle-summary.json) / [`w06-acute-angles.csv`](../evidence/reroute/tool-outputs/w06-acute-angles.csv)）：
   - 原始 stdout：`angles 0 review 11 unsupported 0`
   - 退出码：**`3`**（脚本设计：`blocking>0` 返回 2；无 blocking 但 review/unsupported 非零返回 3；全 0 返回 0）。
   - 明细：`traces=78, blocking=0, review=11`（`right-angle: 10`、`acute-contact: 1`），`unsupported=0`。整板 90° 折弯已压到 19 处（占 `r00` 的不到 6%），其余 11 处 review 不构成脚本定义的阻断项，且全部通过原生 DRC。
2. **`fanout_gate.py`**（配置沿用 `w01_job.json` 的 `fanout` 参数即 `ring_gap_mm=0.2`；结果文件 [`w06-fanout-gate.json`](../evidence/reroute/tool-outputs/w06-fanout-gate.json) / [`.csv`](../evidence/reroute/tool-outputs/w06-fanout-gate.csv)）：
   - 原始 stdout：`blocked {'insufficient_gap': 4, 'closer_sample': 9} review 30`
   - 退出码：**`2`**（脚本设计：`blocked>0` 返回非零）。
   - 明细：**`blocked = 13`**（`insufficient_gap: 4`、`closer_sample: 9`），**`review = 30`**（无显式短线的 GND 平面孔被判 `plane_or_unresolved` review）。
   - 13 个 `blocked` 的精确构成（**与 `w05` 旧数字不同**）：
     - **11 个既有换层孔**的 `ring_gap_mm` 在 **`0.1989392–0.2022386 mm`**（卡在 `0.2mm` 阈值 ±0.0011mm 临界，系整数 mil 网格吸附量化所致）；
     - **另 2 个正是 `w06` 新增的 GND 短引线过孔**：`C6.2` 下方 `(25.60066, 13.50086)`（`closer_sample`，`ring_gap_mm=0.26975mm`）与 `C5.2` 上方 `(27.29992, 29.80106)`（`closer_sample`，`ring_gap_mm=0.22022mm`），距电容 GND 焊盘中心均约 `1.0mm` 短直连，被脚本“焊盘旁最近过孔选择”规则判为 `closer_sample`。
   - 这 13 个过孔所在网络**全部通过 EDA 原生 DRC 净距检查（Clearance Error = 0）**和连接性检查（Connection Error = 0）。我们**不修改辅助脚本阈值把它洗成 blocked=0**，保留 13 blocked / 30 review 的真实读数与退出码 2。

### 7.3 接入重排版时发现并根治的 `drc.js` 空 body 墓碑 bug（重要工程发现）

- **现象**：磁盘原生 `PCB1.epcb2` 由 41 个拼接子文档组成（40 个 SYMBOL/FOOTPRINT/DEVICE 库文档 + 1 个主 `docType:"PCB"` 文档），主段含 528 条 `type:"LINE"` 记录与 60 条 `type:"VIA"` 记录，但其中 **450 条 LINE、17 个 VIA 是 EDA 迭代删线留下的删除墓碑**：正文为空 `{}`（文本形如 `<head>|||`）。真正的活跃图元只有 **78 条 LINE + 43 个 VIA**。
- **上游 bug**：`vendor/easyeda-eprj3-skill/drc.js` 第 170/178 行原来写 `if (r.type === 'LINE' && r.body)`——JS 中空对象 `{}` 为真值，导致 450 条墓碑被当成走线（坐标 `undefined`）、17 条墓碑被当过孔，离线重抓得到 `tracks=528, vias=60` 和 469 条坐标为 `null` 的伪 `D003 crosses the board outline` 错误。
- **最小修复（保留墓碑过滤，不动 `connected()` 与 `engineHashes` 覆盖的 lib 文件）**：将条件改为要求 LINE 有 `startX/startY/endX/endY`、VIA 有 `centerX`（或 `x`）坐标字段，并加英文注释说明 EDA tombstone。
- **验证结果**：
  - 合成墓碑单元测试通过（2 实线+1 墓碑 → `tracks=2`；1 实孔+1 墓碑 → `vias=1`）；
  - 旧 fixture `PCB1.epcb2` 墓碑数为 **0**，补丁后 `npm test`（62/62）、`node bin/vaccine.mjs test`（6/6）、`verify-evidence --include-archive`、`node scripts/build-cases.mjs`（`cases/` 零 diff）**全部实测退出码 0**；
  - 新板离线 `captureSnapshot` 图元计数精确恢复为 **`pads=96, tracks=78, vias=43, pours=2`**（无 469 条伪 D003）。

### 7.4 离线 `V001` 的 2 条 `D004` 假阳性（不隐瞒、不洗绿，也不乱改旧病例协议）

在原生磁盘 `PCB1.epcb2`（含完整 40 个库子文档，`pads=96`）上跑仓库离线 `captureSnapshot` + `checkSnapshot` 的真实结果是：
- 离线 DRC：`2 error / 0 warning / score 76`，两条 error 均为 **`D004`**：
  - `net "3V3" is not fully routed (16 pads in 2 disconnected groups)`
  - `net "NRST" is not fully routed (5 pads in 2 disconnected groups)`
- 离线 6 支护栏：`V001` **FAIL**（命中上述 3V3 D004），`V002 / V003 / V004 / V005 / V006` **全部 PASS**（`pass=5, fail=1, error=0`）。

**根因核查（已用坐标级几何证据证实为离线模型误报，非新板断连）**：

`drc.js` 第 518–530 行的 `connected()` 只看中心线与端点：
1. 走线—焊盘要求线段**端点**落在 `padRect` 内；走线—过孔要求过孔中心到走线中心线距离 `< 0.001 mil`；走线—走线要求中心线 `G.segsIntersect` 相交（忽略铜皮宽度）。

   - **`NRST` 假断连原因**：`R1.2` 被竖直走线 L1 `(1566.8882, 503.937) → (1566.8882, 720.4724)` **从焊盘正中穿过**（焊盘矩形 x∈`[1548.95, 1580.70]`、y∈`[605.04, 639.06]`），但两个线段端点 y 为 `503.94` 与 `720.47` 都不在焊盘 y 区间内，于是离线把 `R1.2` 单独分一组；EDA 原生连接性当然认为焊盘被铜线穿过即已导通（`Connection Error=0`）。
   - **`3V3` 假断连原因**：两组间最近的一对 L2 走线为 `(648.3961, 1133.8583)→(648.3961, 774.4256)` 与 `(648.3976, 1133.8583)→(1153.937, 1133.8583)`，中心线在拐角处只差 **`0.0015 mil`（约 `0.000038 mm` = 38 nm）**——这是 mil 浮点序列化舍入造成的端点微差；而两根线宽均为 **`15.748 mil`**（铜皮重叠 99.99%），EDA 原生按铜皮合并，离线 `segsIntersect` 因中心线不相交判未连。
2. **为什么不顺手改 `connected()` 凑离线全过？**
   - 我们试验把 `connected()` 改成按铜皮重叠判定后，新板离线 D004 确实会归零；但接着跑 `node scripts/build-cases.mjs`（CI 同款脚本）**立刻在硬断言处报错退出（exit 1）**：旧病例 01 坏板的 `3V3` 分组数从原发布的 **`11 组` 变成 `9 组`**——说明旧病例 01 当年的“11 组”也含有窄模型的成分。
   - 若改病例期望值，会改变病例快照哈希及绑定它的模型证据哈希链。为守住“旧证据原封不动”的红线，**已回退 `connected()`，只保留 7.3 的墓碑过滤补丁**（回退后 `build-cases` 恢复 exit 0、`cases/` 零 diff）。新板离线 `V001 FAIL` 的 2 条假阳性在 [`scripts/verify-reroute.mjs`](../scripts/verify-reroute.mjs) 中被**显式断言为其已知的精确形态**，不谎报成 `0 error` 或“6/6 PASS”。
3. **独立铜皮重叠连通证明（本仓库可复跑）**：
   - `verify-reroute.mjs` 用独立的铜皮重叠并查集（考虑走线半宽、焊盘矩形与过孔圆盘重叠、同层/跨层关系及 GND POUR 平面覆盖）在原生 `.epcb2` 全部 96 个焊盘上复算：**13/13 个多焊盘网络全部为 1 个铜连通组**（`GND(21p/1组), 3V3(16p/1组), NRST(5p/1组), 5V(3p/1组), OSC_IN/OSC_OUT(3p/1组), 其余 8 个信号网(2p/1组)`），与原生 DRC `Connection Error=0`、飞线 `0` 一致。
   - **顺带揭穿一个容易骗人的“假 0 error”**：单文档流快照 `w06_src.txt` 只含主 PCB 文档、不含 `FOOTPRINT` 库子文档，`drc.js` 的 `pcbGeometry` 在它上面解析出的 **`pads=[]`（0 个焊盘）**！对它跑离线 DRC 会得到“0 error”，但那是 `pads` 空集跳过 D004 的**空集假 PASS**，不能作为连通证据。本仓库所有新板连通核验只基于含完整库子文档的原生磁盘 `.epcb2`（96 焊盘）与 EDA 原生重开 DRC/飞线。

---

## 8. 真实客户端截图（`w06` 状态，非渲染示意图）

以下 7 张均为嘉立创EDA 专业版 V4.1.128 **桌面客户端真实窗口截图**，尺寸均为 **`2560×1600` PNG**（位于 `docs/assets/reroute/`，已入库；不含右侧 `work/` 路径依赖）。正常亮度下顶层 GND 铺铜显示为红色铜面，覆盖其上的顶层走线显示为蓝色，底层铺铜/底层走线显示为蓝色；图层单层视图只开对应铜层眼睛。每张均已逐张打开目检（无遮挡、无悬停 tooltip 残留）。

| 编号 | 文件 | 视图内容与检查点 |
|---|---|---|
| 01 | [01-client-default-full-board.png](assets/reroute/01-client-default-full-board.png) | **整板默认视图**：22 个器件布局、顶层 GND 实心铺铜、位号与板框全貌（供 README 首屏嵌入） |
| 02 | [02-client-L1-top-copper.png](assets/reroute/02-client-L1-top-copper.png) | **L1 顶层铜单层**：顶层实心 GND 铜皮与 64 条顶层走线拓扑 |
| 03 | [03-client-L2-bottom-copper.png](assets/reroute/03-client-L2-bottom-copper.png) | **L2 底层铜单层**：底层大面积 GND 实心铜皮与 14 条底层跨接走线 |
| 04 | [04-client-closeup-crystal.png](assets/reroute/04-client-closeup-crystal.png) | **晶振与去耦特写**：`X1` 与水平对称的 `C8/C9`、45° `OSC` 回路，及 `w06` 新增的 3V3 短桥与就近地孔 |
| 05 | [05-client-closeup-power.png](assets/reroute/05-client-closeup-power.png) | **电源模块特写**：`J2→C1→U2→C2` 左进右出、`U2.4` 加粗输出与上方 `R4/D1`、`C6` |
| 06 | [06-client-closeup-swd.png](assets/reroute/06-client-closeup-swd.png) | **SWD 与去耦特写**：顶板边 `J1` 4Pin 通孔排针、`SWDIO/SWCLK` 与 `C5` 去耦 |
| 07 | [07-client-closeup-reset-boot.png](assets/reroute/07-client-closeup-reset-boot.png) | **复位/BOOT 特写**：`R1/C7`、右侧板边按键 `SW1` 与 `BOOT` 下拉支路 |

- 整板默认视图：
  ![w06 客户端整板默认视图](assets/reroute/01-client-default-full-board.png)
- L1 顶层铜单层：
  ![w06 L1 顶层铜](assets/reroute/02-client-L1-top-copper.png)
- L2 底层铜单层：
  ![w06 L2 底层铜](assets/reroute/03-client-L2-bottom-copper.png)
- 晶振与去耦特写（可见 `w06` 新增 3V3 短桥与地孔）：
  ![w06 晶振与去耦特写](assets/reroute/04-client-closeup-crystal.png)
- 电源模块特写：
  ![w06 电源模块特写](assets/reroute/05-client-closeup-power.png)
- SWD 局部特写：
  ![w06 SWD 局部特写](assets/reroute/06-client-closeup-swd.png)
- 复位与 BOOT 局部特写：
  ![w06 复位与 BOOT 特写](assets/reroute/07-client-closeup-reset-boot.png)

### 8.1 Gerber 渲染辅助图（**非客户端窗口截图**，只作铜皮几何对照）

以下 4 张是用 `gerber_view.py` 直接从保存重开导出的 Gerber 压缩包（`r00_ger.zip` 与 `w06_ger.zip`）渲染的几何图，用于无铺铜色块遮挡地看清“旧板 GND 蛇形细线 vs 新板底层 GND 平面与走线”。**它们是 Gerber 渲染图，不能当作 EDA 客户端实时截图**；最终丝印对应 `w06_ger.zip` 本身，未使用早期 `w03` 旧丝印图冒充 `w06`。

- 旧原板 `r00` 顶层铜（可见 141.8mm GND 蛇形细线，0 铺铜）：
  ![r00 顶层铜 Gerber 渲染辅助图](assets/reroute/gerber/r00-GTL.png)
- `w06` 顶层铜 GTL：
  ![w06 GTL Gerber 渲染辅助图](assets/reroute/gerber/w06-GTL.png)
- `w06` 底层铜 GBL：
  ![w06 GBL Gerber 渲染辅助图](assets/reroute/gerber/w06-GBL.png)
- `w06` 顶层丝印 GTO（含最终 C3 位号位置）：
  ![w06 GTO Gerber 渲染辅助图](assets/reroute/gerber/w06-GTO.png)

---

## 9. 与原报告/接入提示词的口径差异勘误汇总（如实交代）

1. **接入版本 `w05 → w06`**：接入提示词原指定 `w05`（74 线 / 41 孔 / 总长 252.156mm），核验发现磁盘工程与客户端截图已是用户审片后增补去耦拓扑的 `w06`（78 线 / 43 孔 / 257.285mm）。`w05` 报告正文未更新到 `w06`，`w05` 截图已被 `w06` 覆盖。经用户拍板接入 `w06`，`w05` 作为中间里程碑并列对照。
2. **“20 个 90° review”勘误**：`acute_angles` 的 `review` 实测在 `w05` 与 `w06` 上**均为 11**（10 `right-angle` + 1 `acute-contact`，`blocking=0`）。`20` 是 **`w05` 的 90° 折弯数**（`w06` 为 **19**），不是 review 条数。
3. **“fanout_gate blocked = 11”勘误**：`11 blocked` 是 `w05` 时代的旧值；在 `w06` 快照上重跑实测为 **`13 blocked`（11 个 0.2mm 临界既有孔 + 2 个 `w06` 新增 GND 孔 `closer_sample`）+ `30 review`**，脚本退出码为 **`2`**（`acute_angles` 退出码为 **`3`**）。
4. **原报告失效证据路径勘误**：原报告 §7.2/§10 引用的 `runs\w03_acute\` 目录在磁盘上不存在；`w05` 的 11 条 `acute_angles` review 原始证据实际保存在 `work/_evidence/w02-acute-angles.json`（列表第 0 项为 summary），已提取摘要入库为 [`w05-angle-summary.json`](../evidence/reroute/tool-outputs/w05-angle-summary.json)。`w06` 角度数据为本次在 `w06` 快照上实跑新生成。

---

## 10. 未完成项、未验证项与复核命令

### 10.1 边界与未完成项（一条不删）

1. **本次接入未在实时 EDA 会话中重开验证**（旧会话 `SESSION_NOT_FOUND`）；原生结论依据作者保存的重开回读快照与备份哈希 + 本次磁盘文件离线独立复算。
2. **辅助脚本未全绿**：`acute_angles` 有 11 条 `review`（0 blocking，退出码 3）；`fanout_gate` 有 13 条 `blocked` + 30 条 `review`（退出码 2）；`silk_check` 有 2 处库封装自带 `shape-mask` 接触（非新增文字）。
3. **离线仓库护栏未宣称 6/6 PASS**：离线 `V001` 因 vendored `drc.js` 中心线连接模型窄报 2 条 `D004` 假阳性而 FAIL（`V002–V006` PASS）；已通过独立铜皮重叠模型（13/13 网 1 组）和原生 DRC（Connection Error=0）交叉证实非断连。新板不进 `cases/` 的 `expectedFailIds` 体系。
4. **原生 BOM `Value` 列为空**：EDA 原生导出 BOM 中 `C1–C9/R1–R5` 的 `Value` 原本就为空（画布器件内部显示网络名属原工程数据特征）。离线快照里读到的阻容值来自 `.esch2` 符号 `Name` 或料号解码（`valueSource` 可追溯），未往工程里虚构填入参数；晶振负载电容 `C8/C9` 实际标称容值是否与晶振 `CL` 匹配无法从工程核实。
5. **写入方式与全流程 MATCH**：非鼠标 GUI 手拉（人工规划坐标 + 原生 API 逐段写入，无鼠标拖拽视频）；初次 `write_plan` 返回 `REWORK` 后改为原生增量修补，未重跑全流程 `verify_readback.verify = MATCH`。
6. **未做电气仿真、未打样上电**：无 PDN/阻抗/EMC/晶振负性阻抗裕量/LDO 瞬态仿真，也无实物焊接与上电测试；全部验证均限于 EDA 原生 DRC/连接性/Gerber/几何与客户端窗口截图。
7. **既有病例链路的缺口仍未变**：6 个病例的实时 `lceda-pro invoke` 采集未做、病例 `fixed` 铺铜仍是派生 `derived-treatment`（与新板独立原生客户端铺铜是两回事，不要混为一谈）。公开 GitHub 仓库、演示视频与作品提交已于 2026-12-26 完成（见 [submission.md](submission.md)）；本项仅指病例链路的技术缺口。

### 10.2 一键离线复核（不联网、不写 EDA、不改仓库文件）

在仓库根目录执行：

```bash
npm run verify-reroute
# 等价于
node scripts/verify-reroute.mjs
```

该脚本会检查：新板文件与证据的 52 项 SHA-256 清单、旧 fixture 8 个受保护文件 SHA 未变、原生 `.epcb2` 主段 22/78/43/2/0 图元与 450/17 墓碑计数、`w05`/`w06` stamp 自洽与原生 DRC/飞线读数、`.epro2` SHA、离线 `captureSnapshot` 精确计数与已披露 `2 D004` 边界、单文档流 `pads=0` 事实、独立铜皮重叠 13 网连通复算、合成墓碑单测、7 张 2560×1600 PNG 尺寸，以及 README/本报告/fixture README 的所有本地相对链接存在且无任何指向 `work/` 的 Markdown 链接。脚本预期退出码 `0`。

若只想用仓库 CLI 查看新板离线快照和 6 护栏原始判卷输出（结果如上所述，`V001` 因离线模型边界 FAIL、`V002–V006` PASS）：

```bash
node bin/vaccine.mjs snapshot --project fixtures/stm32f103-rev2-rerouted/project --design fixtures/stm32f103-rev2-rerouted/design.json --out .tmp/rerouted.snapshot.json
node bin/vaccine.mjs check .tmp/rerouted.snapshot.json
```

（`check` 有护栏命中时按设计返回退出码 `1`，属 CLI 正常语义，不是脚本崩溃。）

### 10.3 本地未入库原始物位置说明（仅作文字记录，不做链接）

作者机器上 `work/` 目录原样保留未动（`.gitignore` 已忽略 `work/`）：
- 原工作工程：`work/stm32f103-rev2-reroute/project/`（SHA 与入库 fixture 的 `project/` 一致）；
- 作者原版 `w05` 报告原件：`work/reroute-report.md`；
- 原始运行与回执文件：`work/runs/`（`w05*`、`w06*`、`r00*`、`.epro2` 等）、`work/_evidence/`（原始脚本验证 JSON、客户端原图等）；
- 如在外部干净克隆中查看本仓库，所有复核所需证据与截图均已入库，不依赖 `work/` 存在。
