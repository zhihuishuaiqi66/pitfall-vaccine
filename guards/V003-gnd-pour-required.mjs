// V003 — the board must have a GND POUR record with a valid polygon (not just a FILL). The real Rev2 board had
// copper but no pour (DRC D006). The healthy reference snapshot represents
// the repaired copy (pours = 1, a valid GND POUR record, D006 removed).
//
// Config: snapshot.config.pourNet or this.config.pourNet (default GND).

export default {
  id: 'V003',
  title: 'GND 必须有铺铜',
  severity: 'error',
  ruleText: 'V003（GND 必须有铺铜）命中 FAIL 条件（满足任一）：drc.findings 有 code=="D006"；或 pcb.pours 不是正整数；或 pcb.pourDetails 是数组但其中没有 kind=="POUR"（FILL 不算）且 net 等于目标铺铜网络（默认 "GND"，可由 snapshot.config.pourNet 覆盖）且 hasValidPolygon===true 的条目。仅当 pcb.pourDetails 缺失（非数组）时退化为只查前两条（此种情况 PASS 但 summary 注明未核对网络）。其余情况 PASS。',
  learnedFrom: 'cases/03-no-pour/',
  config: { pourNet: 'GND' },
  check(snapshot) {
    const target = snapshot.config?.pourNet || this?.config?.pourNet || 'GND';
    const findings = (snapshot.drc?.findings || []).filter((f) => f.code === 'D006');
    const pours = snapshot.pcb?.pours;
    if (findings.length) {
      return {
        status: 'FAIL',
        summary: findings[0].msg,
        evidence: findings.map((f) => `${f.code} ${f.msg}`),
        detail: { pours },
      };
    }
    if (!Number.isInteger(pours) || pours <= 0) {
      return {
        status: 'FAIL',
        summary: `pcb.pours=${JSON.stringify(pours)} 不是正整数，不能证明有铺铜`,
        evidence: [`pcb.pours = ${JSON.stringify(pours)}`],
        detail: { pours },
      };
    }
    // pourDetails is optional for old snapshots. When present, it must show an
    // actual target-net pour with a valid polygon; a total count alone is not
    // enough (all pours could belong to another net).
    const details = snapshot.pcb?.pourDetails;
    if (Array.isArray(details)) {
      const targetPours = details.filter((p) => p && p.kind === 'POUR' && p.net === target && p.hasValidPolygon === true);
      if (!targetPours.length) {
        const others = [...new Set(details.map((p) => p && p.net).filter(Boolean))];
        return {
          status: 'FAIL',
          summary: `pourDetails 中没有有效的 ${target} 铺铜对象${others.length ? `（现有网络：${others.join(', ')}）` : ''}`,
          evidence: [`pourDetails 共 ${details.length} 条；${target} 有效铺铜 0 条`],
          detail: { pours, details },
        };
      }
      return {
        status: 'PASS',
        summary: `${target} 铺铜对象存在（${targetPours.length} 条有效多边形，pours=${pours}），DRC 没有 D006`,
        evidence: [`pcb.pours = ${pours}`, `pourDetails[${target}] = ${targetPours.length}`],
      };
    }
    // No pourDetails: we cannot verify the net, so do not claim it either.
    return {
      status: 'PASS',
      summary: `pcb.pours=${pours} 为正整数且 DRC 无 D006；但快照无 pourDetails，未能核对铺铜网络`,
      evidence: [`pcb.pours = ${pours}`, 'pourDetails 不可用'],
    };
  },
};
