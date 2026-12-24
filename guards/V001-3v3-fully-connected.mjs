// V001 — learned from case 01: 3V3 was not a single copper net.
// The DRC reports D004; this vaccine turns that specific failure into a
// permanent regression check with the concrete net as evidence.

const NET = '3V3';

function findingNet(finding) {
  if (Object.prototype.hasOwnProperty.call(finding, 'net')) return finding.net;
  const m = /net\s+(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_+\-]+))/.exec(String(finding.msg || ''));
  return m ? (m[1] || m[2] || m[3]) : null;
}

export default {
  id: 'V001',
  title: '3V3 电源网络必须全连通',
  severity: 'error',
  ruleText: 'V001（3V3 电源网络必须全连通）命中 FAIL 条件（满足任一）：nets["3V3"] 引脚数 < 2；或 pcb.tracks 不是正整数；或 drc.skipped 包含 "D004"；或 drc.findings 中存在 code=="D004" 且网络名（优先 finding.net 字段，缺失时才从 msg 精确解析）严格等于 "3V3"（"3V3A"、"GND" 不算）。其余情况 PASS。',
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

    // Fail closed: a placed-only / zero-track snapshot cannot establish that
    // copper is connected. Never let an empty board look "all clear".
    const tracks = snapshot.pcb?.tracks;
    if (!Number.isInteger(tracks) || tracks <= 0) {
      return {
        status: 'FAIL',
        summary: `PCB 没有可用的走线（tracks=${JSON.stringify(tracks)}），无法确认 ${NET} 铜连通`,
        evidence: [`pcb.tracks = ${JSON.stringify(tracks)}`, '保护性 FAIL：没有铜就谈不上连通'],
        detail: { tracks },
      };
    }
    if ((snapshot.drc?.skipped || []).includes('D004')) {
      return {
        status: 'FAIL',
        summary: 'DRC 跳过了 D004（placed-only），无法确认 3V3 铜连通',
        evidence: [`drc.skipped = ${JSON.stringify(snapshot.drc.skipped)}`],
        detail: { skipped: snapshot.drc.skipped },
      };
    }

    // Prefer the structured net field. Only parse msg for old findings that
    // have no net field, and compare the extracted name exactly (3V3A is not 3V3).
    const hits = (snapshot.drc?.findings || []).filter(
      (f) => f.code === 'D004' && findingNet(f) === NET,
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
