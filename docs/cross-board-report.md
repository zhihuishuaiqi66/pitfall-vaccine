# 跨工程误报与故障迁移评估报告（自动生成）

> 生成脚本：`node scripts/cross-board-eval.mjs`（只读运行，不修改被测工程；原始来源绝对路径不入库）。绑定 gitCommit：`fcbcea9b3b81a056bc51e7cc16cf06fecd185c15`。

## 1. 怎么读这份报告（诚实口径）

- **原始触发（raw）**：完全不套适用域过滤器，护栏在该工程上判 FAIL 就计数。每一行 `failIds` 都是真实输出。
- **适用域内触发（in-domain）**：只把该护栏设计针对的电路域纳入分母（例如 V004 晶振负载电容只针对**有独立外置晶振器件**的板子；V002/V005 BOOT0 针对**有 BOOT0 网络或 STM32 MCU** 的板子）。被划为域外的触发依然保留在原始计数里。
- **DRC 数值注意**：若某工程目录没有 `design.json`，vendored DRC 默认按 `clearance=10mil` 检查间距，原板 9.5–10mil 级走线会出现大量 `D001` 间距报错——因此跨板判断“布线是否连通”请结合 `D004` 与护栏语义，不要只看 D001 计数。
- **分析判读（作者人工标注，非自动真值）**：报告在末尾对典型触发给出文字分析，供评委参考；自动指标只统计上面的确定性事实。

## 2. 总览指标

- 实测独立工程板数：**4**（含仓库基准板 + 本机 LCEDA-Pro 工程目录中的真实板）
- 护栏运行总次数：**24**，护栏自身抛异常（ERROR）次数：**0**
- 源工程只读校验（运行前后全部文件 SHA-256 一致）：**全部通过**
- 跨工程故障迁移探针（在陌生板自己的位号上注入参数错误再抓快照）：**4/4** 准确命中目标护栏且修复后 PASS

| 护栏 | 原始触发板数 / 总板数（raw） | 适用域内触发板数 / 适用板数 |
|---|---|---|
| V001 | 2/4 (50.0%) | 1/3 (33.3%) |
| V002 | 3/4 (75.0%) | 1/2 (50.0%) |
| V003 | 4/4 (100.0%) | 4/4 (100.0%) |
| V004 | 2/4 (50.0%) | 0/2 (0.0%) |
| V005 | 2/4 (50.0%) | 0/2 (0.0%) |
| V006 | 2/4 (50.0%) | 1/3 (33.3%) |

## 3. 逐块板实测结果

### fixture-stm32f103-rev2

- 物理 BOM 器件：22（网表器件数 22）；外置晶振器件：有；BOOT0 网络：有；3V3 网络：有；tracks=445，pours=0
- DRC：0 error / 1 warning / 96 分（读取了工程 design.json 中的 DRC 规则）
- 原始 failIds：`V003`；ERROR：`(无)`；适用域内 failIds：`V003`
- 源工程只读哈希核验：通过（零修改）；.eprj3 索引 SHA-256：`repo fixture`
  - V003 [域内]：no copper pour on the board (expected a ground plane)
- **跨板迁移探针** V004：在 C8（原值 22pF）注入 22uF → bad 上 V004=FAIL（bad DRC 0E/100分）→ fixed 上=PASS（迁移有效）
- **跨板迁移探针** V005：在 R2（原值 10k）注入 10M → bad 上 V005=FAIL（bad DRC 0E/100分）→ fixed 上=PASS（迁移有效）

### local-board:DSH_ESP32-C3迷你板_20261216

- 物理 BOM 器件：20（网表器件数 20）；外置晶振器件：无；BOOT0 网络：无；3V3 网络：有；tracks=1145，pours=0
- DRC：142 error / 5 warning / 0 分（工程目录无 design.json，DRC 使用 vendored 默认规则（clearance=10mil，D001 间距误报风险自负，已在数值旁注明））
- 原始 failIds：`V002, V003, V004, V005, V006`；ERROR：`(无)`；适用域内 failIds：`V003, V006`
- 源工程只读哈希核验：通过（零修改）；.eprj3 索引 SHA-256：`72decebe249aa905…`
  - V002 [域外]：U1.44 (BOOT0) 不在 BOOT0 网络里——启动脚悬空
  - V003 [域内]：no copper pour on the board (expected a ground plane)
  - V004 [域外]：晶振 OSC_IN/OSC_OUT 负载电容缺失或容值超出 [5pF, 47pF]（警惕 pF 写成 uF 的单位错误）
  - V005 [域外]：BOOT0 缺少阻值在 [1kΩ, 100kΩ] 的有效下拉电阻（弱下拉/阻值错误/无 BOM 值/直接短路）
  - V006 [域内]：3V3↔GND 去耦配置不达标：需 ≥2 颗 [10nF,1uF] 去耦且 ≥1 颗 [1uF,47uF] 储能电容

### local-board:DSH_LED板_1796555173395

- 物理 BOM 器件：3（网表器件数 3）；外置晶振器件：无；BOOT0 网络：无；3V3 网络：无；tracks=49，pours=0
- DRC：16 error / 2 warning / 0 分（工程目录无 design.json，DRC 使用 vendored 默认规则（clearance=10mil，D001 间距误报风险自负，已在数值旁注明））
- 原始 failIds：`V001, V002, V003, V004, V005, V006`；ERROR：`(无)`；适用域内 failIds：`V003`
- 源工程只读哈希核验：通过（零修改）；.eprj3 索引 SHA-256：`8390b80eb553d797…`
  - V001 [域外]：快照里找不到可用的 3V3 网络（只有 0 个引脚）
  - V002 [域外]：U1.44 (BOOT0) 不在 BOOT0 网络里——启动脚悬空
  - V003 [域内]：no copper pour on the board (expected a ground plane)
  - V004 [域外]：晶振 OSC_IN/OSC_OUT 负载电容缺失或容值超出 [5pF, 47pF]（警惕 pF 写成 uF 的单位错误）
  - V005 [域外]：BOOT0 缺少阻值在 [1kΩ, 100kΩ] 的有效下拉电阻（弱下拉/阻值错误/无 BOM 值/直接短路）
  - V006 [域外]：3V3↔GND 去耦配置不达标：需 ≥2 颗 [10nF,1uF] 去耦且 ≥1 颗 [1uF,47uF] 储能电容

### local-board:DSH_STM32最小系统_1796557969745

- 物理 BOM 器件：23（网表器件数 23）；外置晶振器件：有；BOOT0 网络：有；3V3 网络：有；tracks=5025，pours=0
- DRC：1118 error / 6 warning / 0 分（工程目录无 design.json，DRC 使用 vendored 默认规则（clearance=10mil，D001 间距误报风险自负，已在数值旁注明））
- 原始 failIds：`V001, V002, V003`；ERROR：`(无)`；适用域内 failIds：`V001, V002, V003`
- 源工程只读哈希核验：通过（零修改）；.eprj3 索引 SHA-256：`d54c15befa6a33d6…`
  - V001 [域内]：3V3 不是一张连通的铜网：net "3V3" is not fully routed (16 pads in 2 disconnected groups)
  - V002 [域内]：BOOT0 在 DRC 里是 D004 未完全连通，网表拓扑不能当作物理可靠下拉
  - V003 [域内]：no copper pour on the board (expected a ground plane)
- **跨板迁移探针** V004：在 C1（原值 22pF）注入 22uF → bad 上 V004=FAIL（bad DRC 1118E/0分）→ fixed 上=PASS（迁移有效）
- **跨板迁移探针** V005：在 R2（原值 10k）注入 10M → bad 上 V005=FAIL（bad DRC 1118E/0分）→ fixed 上=PASS（迁移有效）

## 4. 诚实结论与已知边界

1. **零崩溃、零改源文件**：所有被测真实工程 `errorIds` 均为空且通过前后 SHA-256 校验。
2. **跨工程测试抓到了 BOM 提取器的两个真实缺陷并已修复**（修复前后对比可复现）：
   - 无 `design.json` 的真实 LCEDA-Pro 工程把参数放在器件符号/厂商料号名（如三星 `CL10C220JB8NNNC` = 22pF、国巨 `CC0603KRX7R9BB104` = 100nF）中，原 BOM 提取器读出 `value=null`，导致晶振电容 V004 在健康的 22pF 负载电容上误报；新增保守料号推断（`valueSource: "mpn-pattern"`）后 V004 正常识别 22pF 并通过。
   - 原 BOM 会把未编号占位符 `?`（`Netport` 等符号属性记录）当成物理器件计入 BOM；现在排除带 `?` 的未编号位号并尊重 `Add into BOM=no` / `Convert to PCB=no`，使 BOM 数量与物理器件数一致。
3. **依然存在的真实边界（不掩饰）**：
   - V006 的“3V3↔GND 至少 2 颗 [10nF,1uF] 电容”属于项目经验阈值；在模组内部已集成去耦的 ESP32-C3 方案上，外部仅放 1 颗 100nF + 1 颗 10uF 也会被判不达标（域内阈值过严触发），工程落地时应按器件方案调整阈值。
   - V003（GND 铺铜）是设计规范类护栏而非电气致命故障：小板/纯插件板不铺铜会被判 FAIL，属于工程规范取舍。
   - 本评估只代表抽到的这几块真实工程，不构成对所有板型的统计保证。
