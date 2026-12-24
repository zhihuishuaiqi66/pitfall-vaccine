// V002 — BOOT0 must not float. On the real board U1.44 sits on BOOT0 and
// R2.1 is the same net; R2.2 ties the other end to GND. This checks the
// topology, not just the presence of a label.

export default {
  id: 'V002',
  title: 'BOOT0 不得悬空（须有接地电阻）',
  severity: 'error',
  learnedFrom: 'cases/02-boot0-floating/',
  check(snapshot) {
    const boot = snapshot.nets?.BOOT0 || [];
    const gnd = snapshot.nets?.GND || [];
    const evidence = [`BOOT0 = ${boot.join(' ') || '(empty)'}`];

    if (!boot.includes('U1.44')) {
      if ((snapshot.unconnectedPins || []).includes('U1.44')) evidence.push('unconnectedPins 含 U1.44');
      return {
        status: 'FAIL',
        summary: 'U1.44 (BOOT0) 不在 BOOT0 网络里——启动脚悬空',
        evidence,
        detail: { missingPin: 'U1.44' },
      };
    }
    const rPin = boot.find((p) => /^R\d+\.\d+$/.test(p));
    if (!rPin) {
      return { status: 'FAIL', summary: 'BOOT0 没有下拉电阻', evidence };
    }
    const ref = rPin.split('.')[0];
    if (!gnd.some((p) => p.startsWith(`${ref}.`))) {
      return {
        status: 'FAIL',
        summary: `BOOT0 上的电阻 ${ref} 另一端没有接到 GND`,
        evidence: [...evidence, `${ref} 不在 GND 网络上`],
      };
    }
    return {
      status: 'PASS',
      summary: `BOOT0 有下拉：U1.44 → ${rPin} → ${ref} 另一端在 GND`,
      evidence: [...evidence, `GND 含 ${gnd.filter((p) => p.startsWith(`${ref}.`)).join(' ')}`],
    };
  },
};
