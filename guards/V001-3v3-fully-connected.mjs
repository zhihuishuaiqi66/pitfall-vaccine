// V001 — learned from case 01: 3V3 had 16 pads in 11 disconnected groups.
// The DRC already says D004; this vaccine turns that specific failure into a
// permanent regression check with the concrete net as evidence.

const NET = '3V3';

export default {
  id: 'V001',
  title: '3V3 电源网络必须全连通',
  severity: 'error',
  learnedFrom: 'cases/01-3v3-open/',
  check(snapshot) {
    const pins = snapshot.nets?.[NET] || [];
    if (pins.length < 2) {
      return {
        status: 'FAIL',
        summary: `快照里找不到可用的 ${NET} 网络（只有 ${pins.length} 个引脚）`,
        evidence: [`nets["${NET}"] = ${JSON.stringify(pins)}`],
      };
    }
    const hits = (snapshot.drc?.findings || []).filter(
      (f) => f.code === 'D004' && (f.net === NET || String(f.msg || '').includes(`"${NET}"`)),
    );
    if (hits.length) {
      return {
        status: 'FAIL',
        summary: `${NET} 不是一张连通的铜网：${hits[0].msg}`,
        evidence: hits.map((f) => `${f.code} ${f.msg}（pads=${f.pads ?? '?'}）`),
        detail: { net: NET, pads: pins.length, findings: hits },
      };
    }
    return {
      status: 'PASS',
      summary: `${NET} 网络 ${pins.length} 个引脚；DRC 没有 D004`,
      evidence: [`${NET} = ${pins.join(' ')}`],
    };
  },
};
