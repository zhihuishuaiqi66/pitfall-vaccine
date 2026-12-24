// V003 — the board must have a filled GND pour. The real Rev2 board had
// copper but no pour (DRC D006). The healthy reference snapshot represents
// the repaired copy (pours = 1, D006 removed).

export default {
  id: 'V003',
  title: 'GND 必须有铺铜',
  severity: 'error',
  learnedFrom: 'cases/03-no-pour/',
  check(snapshot) {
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
    if (pours === 0) {
      return {
        status: 'FAIL',
        summary: 'DRC 没有 D006，但 PCB 的 pours = 0',
        evidence: ['pcb.pours = 0'],
        detail: { pours },
      };
    }
    return {
      status: 'PASS',
      summary: `GND 铺铜存在（pours=${pours}），DRC 没有 D006`,
      evidence: [`pcb.pours = ${pours}`],
    };
  },
};
