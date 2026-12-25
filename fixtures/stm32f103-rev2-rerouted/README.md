# fixtures/stm32f103-rev2-rerouted · 重排版独立 fixture（`w06` 最终版）

本目录存放 **STM32F103C8T6 最小系统 Rev2 手工重新布局/手工规划布线**后的独立成果，来自嘉立创EDA 专业版 **V4.1.128** 桌面客户端工程。

## 和旧 `fixtures/stm32f103-rev2/` 的关系（别混淆）

| 目录 | 定位 | 走线 / 过孔 / 铺铜 | 是否 6 病例哈希基线 |
|---|---|---|---|
| `fixtures/stm32f103-rev2/` | **旧板历史 fixture**：6 个疫苗病例（`expectedFailIds`）的绑定基线 | 445 / 17 / 0 POUR | **是**（逐字节不动） |
| `fixtures/stm32f103-rev2-rerouted/`（本目录） | **最新重排版独立成果**（最终 `w06`；中间里程碑 `w05` 为 74/41） | **78 / 43 / 2 块实心 GND POUR** | **否**，不进 `cases/` 的 `expectedFailIds` 体系 |

- 旧板的乱线是它作为“病例回归底板”的历史属性，不代表本项目的最新布线能力。
- 本工程 `project/` 目录由工作副本**逐字节原样复制**（未手工拼改 `.epcb2`）。未改原理图、未换器件/封装、未改板框、仍为 2 层板、未放宽 DRC 规则。
- 铺铜为 EDA 原生 `POUR`（`GND_TOP_SOLID` L1、`GND_BOT_SOLID` L2，`pourFillMethod="solid"`），`FILL=0`，**不是 FILL 冒充**。
- 写入方式为人工离线逐段规划坐标后调用 EDA 原生图元 API 写入客户端，**未使用任何自动布局/自动布线/Freerouting**，也不是鼠标在 GUI 里拖拽手拉。

## `design.json` 说明

`design.json` 逐字节复制自 `fixtures/stm32f103-rev2/design.json`（两者是同一电气设计，DRC 规则未改）。仓库离线 `lib/snapshot.mjs` 只读取其中 `pcb.rules` 作为 vendored DRC 间距/线宽参数，**不读取里面的历史 `place` 摆位坐标**。

## 复核命令（离线、只读）

```bash
npm run verify-reroute
# 或
node scripts/verify-reroute.mjs

# 用踩坑疫苗离线引擎对新板出快照与判卷（结果仅供参考，不进病例协议）：
node bin/vaccine.mjs snapshot --project fixtures/stm32f103-rev2-rerouted/project --design fixtures/stm32f103-rev2-rerouted/design.json --out .tmp/rerouted.snapshot.json
node bin/vaccine.mjs check .tmp/rerouted.snapshot.json
```

实测离线重判结果（vendored 离线 DRC + V001–V006）：**图元计数精确为 `pads=96, tracks=78, vias=43, pours=2`**；离线 vendored DRC 报 **`2 error / 0 warning`**，两条均为 `D004`（`3V3` 16 pads 被算成 2 组、`NRST` 5 pads 被算成 2 组），离线判卷为 **`V001` FAIL、`V002–V006` 5 支 PASS**。

**我们明确披露：这两条离线 `D004` 已证明是 vendored 离线引擎连接几何模型过窄的假阳性，而不是新板真断连**——但按仓库纪律我们不改旧病例协议、不把它洗成“离线 6/6 PASS”：
- `NRST` 的 `R1.2` 被竖直走线 `(1566.8882,503.937)→(1566.8882,720.4724)` **从焊盘正中穿过**，而 `drc.js` 原 `connected()` 只检查线段两端点是否落在焊盘矩形内，漏判了线段身体穿盘。
- `3V3` 被拆开的两组之间，最近的一对底层 L2 走线在拐角处中心线只差了 **`0.0015 mil`（约 38 nm）**（`(648.3961,1133.8583)` vs `(648.3976,1133.8583)`，为 mil 小数序列化舍入），而线宽为 `15.748 mil`（铜皮重叠 99.99%）；原 `connected()` 只判中心线线段相交 `G.segsIntersect`，因此判为未连。
- 我们曾试验把 `drc.js` 的 `connected()` 改成铜皮重叠判定，虽能让新板离线 D004 归零，但会导致 `node scripts/build-cases.mjs` 的硬断言失败（旧病例 01 坏板 `3V3` 分组从原发布的 `11 组` 变为 `9 组`，进而改变病例快照与模型证据哈希），故**已回退 `connected()`，只保留空体墓碑过滤补丁**（`build-cases` 恢复退出码 0、`cases/` 零 diff）。
- `scripts/verify-reroute.mjs` 用独立的**铜皮重叠并查集**对新板完整 96 焊盘复算：**13/13 个多焊盘网络全部为 1 个铜连通组**。此外，单文档流 `w06_src.txt` 不含 `FOOTPRINT` 库子文档，`pcbGeometry` 在其上解析出的 `pads=0`（空集假 PASS），因此它只用于活跃线体比对，从不用于 D004 连通证明。
- 原生电气结论仍以 EDA 保存重开回读快照 [`w06_drc.json`](../../evidence/reroute/snapshot/w06_drc.json)（`state="passed", totalCount=0`，8 组全 0，含 Connection Error=0）和飞线快照 [`w06_rat.json`](../../evidence/reroute/snapshot/w06_rat.json)（`total=0`）为准。

## 诚实边界（不夸大）

1. **本次接入时未在实时 EDA 会话里重新打开验证**：2026-12-25 接入核验时既有 invoke 会话已失效（`SESSION_NOT_FOUND`）。原生 DRC 0、飞线 0、器件/走线/过孔数与几何来自作者 2026-12-24 在客户端中“保存→关闭→重开”后采集的回读快照 `w06_*`、原生备份 `w06.epro2` 及逐文件 SHA-256 校验（`w06_stamp.json` 全部匹配），不是本次接入现场重开 EDA 的读数。
2. **磁盘 `.epcb2` 含空壳墓碑记录**：原生 `PCB1.epcb2` 主文档段除 78 条活跃 LINE、43 个活跃 VIA 外，还含 EDA 多轮删线留下的 **450 条空 body LINE 墓碑**（形如 `<head>|||`）与 **17 个空 body VIA 墓碑**。上游 `v2.2.13` 的 `vendor/easyeda-eprj3-skill/drc.js` 只判断 `r.body` 真值（空 `{}` 为真），会把墓碑误算成走线/过孔。本仓库已对 `drc.js` 打了最小本地补丁（要求真实坐标字段存在）并用合成墓碑记录做回归锁定，旧 fixture（墓碑数 0）与全部旧快照/模型证据哈希零变化。
3. **原生 BOM 的 `Value` 字段为空**：EDA 原生导出 BOM 中 `C1–C9/R1–R5` 的 `Value` 列原本就是空的；离线护栏读到的 `22pF / 100nF / 10uF / 10kΩ` 来自 `.esch2` 符号 `Name` 或厂商料号解码（`lib/snapshot.mjs` 的 `valueSource` 可追溯），重排过程未往 BOM 里填入新参数。
4. **辅助离线脚本未洗成零**：`w06` 上 `acute_angles` 为 `blocking=0, review=11`（10 直角 + 1 锐角接触），`fanout_gate` 为 `blocked=13, review=30`（其中 11 个在 0.2mm 阈值临界，另 2 个为 `w06` 新增 GND 短引线过孔判 `closer_sample`）。这些候选均通过 EDA 原生 DRC 净距（Clearance Error=0）与连接性检查，详见 [`docs/reroute-report.md`](../../docs/reroute-report.md)。
5. **未做电气仿真与打样实测**：未做 PDN/阻抗/EMC/SPICE 仿真，也未上电测试。

机器可读的来源与哈希见 [`provenance.json`](provenance.json) 与 [`../../evidence/reroute/manifest.json`](../../evidence/reroute/manifest.json)。仓库根目录下的 `work/` 原始交付目录保持原样未动，并通过 `.gitignore` 保持未跟踪。
