// V002 — BOOT0 must not float. On the real board U1.44 sits on BOOT0 and
// R2.1 is the same net; R2.2 ties the other end to GND. This checks topology:
// a different pin of the same resistor must be on GND, and the PCB has to
// agree the path through copper exists.
//
// Config: snapshot.config.boot0Pin or this.config.boot0Pin selects the MCU
// BOOT0 pin. Default U1.44 is the STM32F103C8T6 LQFP48 board rule.

const DEFAULT_BOOT0_PIN = 'U1.44';

function findingNet(finding) {
  if (Object.prototype.hasOwnProperty.call(finding, 'net')) return finding.net;
  const m = /net\s+(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_+\-]+))/.exec(String(finding.msg || ''));
  return m ? (m[1] || m[2] || m[3]) : null;
}

export default {
  id: 'V002',
  title: 'BOOT0 不得悬空（须有接地电阻）',
  severity: 'error',
  ruleText: 'V002（BOOT0 不得悬空）命中 FAIL 条件（满足任一）：nets.BOOT0 不含目标脚（默认 U1.44，可由 snapshot.config.boot0Pin 覆盖）；或 nets.BOOT0 与 nets.GND 有公共节点（短路）；或 nets.BOOT0 的所有 R 开头电阻候选中没有任何一颗的两个不同引脚分别落在 BOOT0 与 GND；或 pcb.nets 存在时 pcb.nets.BOOT0 缺 U1.44/下拉电阻 BOOT0 脚或 pcb.nets.GND 缺下拉电阻 GND 脚；或 drc.findings 有 code=="D004" 且网络严格为 BOOT0；或 drc.skipped 含 "D004"。其余情况 PASS。',
  learnedFrom: 'cases/02-boot0-floating/',
  config: { boot0Pin: DEFAULT_BOOT0_PIN },
  check(snapshot) {
    const mcuPin = snapshot.config?.boot0Pin || this?.config?.boot0Pin || DEFAULT_BOOT0_PIN;
    const boot = snapshot.nets?.BOOT0 || [];
    const gnd = snapshot.nets?.GND || [];
    const evidence = [`BOOT0 = ${boot.join(' ') || '(empty)'}`, `MCU BOOT0 pin = ${mcuPin}`];

    if (!boot.includes(mcuPin)) {
      if ((snapshot.unconnectedPins || []).includes(mcuPin)) evidence.push(`unconnectedPins 含 ${mcuPin}`);
      return {
        status: 'FAIL',
        summary: `${mcuPin} (BOOT0) 不在 BOOT0 网络里——启动脚悬空`,
        evidence,
        detail: { missingPin: mcuPin },
      };
    }

    // Any node common to BOOT0 and GND is a short, not a valid pull-down.
    const common = boot.filter((p) => gnd.includes(p));
    if (common.length) {
      evidence.push(`BOOT0 ∩ GND = ${common.join(' ')}`);
      return {
        status: 'FAIL',
        summary: `BOOT0 与 GND 直接短路（公共节点 ${common.join(' ')}）`,
        evidence,
        detail: { shorted: common },
      };
    }

    // Iterate *every* resistor candidate; a pull-up R1 must not shadow the
    // pull-down R2. A resistor only works when its other, different pin is GND.
    const candidates = boot.filter((p) => /^R\d+\./.test(p));
    const reasons = [];
    let pullDown = null;
    for (const pin of candidates) {
      const ref = pin.slice(0, pin.indexOf('.'));
      const pinNo = pin.slice(pin.indexOf('.') + 1);
      const mates = gnd.filter((g) => g.startsWith(`${ref}.`) && g.slice(ref.length + 1) !== pinNo);
      if (mates.length) {
        pullDown = { pin, mate: mates[0], ref };
        break;
      }
      reasons.push(`${pin} 的同一电阻没有另一引脚在 GND`);
    }
    if (!pullDown) {
      if (!candidates.length) reasons.push('BOOT0 网络上没有电阻引脚（R?.?）');
      return {
        status: 'FAIL',
        summary: 'BOOT0 没有合格的接地电阻（需要一个不同引脚在 GND）',
        evidence: [...evidence, ...reasons],
      };
    }
    evidence.push(`${pullDown.pin} 的同一电阻另一脚 ${pullDown.mate} 在 GND`);

    // If the snapshot carries the PCB pad-net netlist, check the physical side
    // too. A correct schematic with a missing/unconnected PCB pad is not a
    // reliable pull-down.
    const pcbNets = snapshot.pcb?.nets;
    if (pcbNets && typeof pcbNets === 'object') {
      const pBoot = pcbNets.BOOT0 || [];
      const pGnd = pcbNets.GND || [];
      const missing = [];
      if (!pBoot.includes(mcuPin)) missing.push(`PCB BOOT0 缺 ${mcuPin}`);
      if (!pBoot.includes(pullDown.pin)) missing.push(`PCB BOOT0 缺 ${pullDown.pin}`);
      if (!pGnd.includes(pullDown.mate)) missing.push(`PCB GND 缺 ${pullDown.mate}`);
      if (missing.length) {
        return {
          status: 'FAIL',
          summary: `网表有下拉，但 PCB 侧关键焊盘不齐：${missing.join('；')}`,
          evidence: [...evidence, ...missing],
          detail: { missing },
        };
      }
    }
    if ((snapshot.drc?.findings || []).some((f) => f.code === 'D004' && findingNet(f) === 'BOOT0')) {
      return {
        status: 'FAIL',
        summary: 'BOOT0 在 DRC 里是 D004 未完全连通，网表拓扑不能当作物理可靠下拉',
        evidence,
      };
    }
    if ((snapshot.drc?.skipped || []).includes('D004')) {
      return {
        status: 'FAIL',
        summary: 'DRC 跳过了 D004，无法确认 BOOT0 的铜连通',
        evidence: [`drc.skipped = ${JSON.stringify(snapshot.drc.skipped)}`],
      };
    }

    return {
      status: 'PASS',
      summary: `BOOT0 有下拉：${mcuPin} → ${pullDown.pin} → ${pullDown.mate}（GND）`,
      evidence,
    };
  },
};
