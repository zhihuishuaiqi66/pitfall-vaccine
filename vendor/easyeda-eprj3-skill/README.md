# 第三方解析库（MIT）

这里的 7 个 `.js` 文件逐字复制自：

- 项目：`easyeda-eprj3-skill` v2.2.13
- 上游：https://github.com/easyeda/easyeda-eprj3-skill
- 提交：`93c2598e19ca433f833a32ad727aaaf3543c37ac`
- 目录：`scripts/lib/` 中的 `eprj3.js`、`geom.js`、`parts.js`、`frame-a4.js`、
  `pcb-preamble.js`、`netlist.js`、`drc.js`
- 许可：MIT，原 `LICENSE` 保留在本目录。

踩坑疫苗只借用它们做两件确定性的事：

1. 从 `.eprj3` 文件夹工程离线还原网表（`netlist.js`）；
2. 计算 PCB 的 DRC（`drc.js`），得到 D004（网络未全连通）、D006（无铺铜）等事实。

“复盘 → 护栏 → 双测 → 接种”的流程、疫苗护栏、案例与测试均为本项目新写。
上游文档说 API 与格式可能随版本变化；本项目只使用了在 fixtures 工程上实测过的部分。
