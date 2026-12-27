import {
  CalculatedCircuit,
  Circuit,
  ElectricalProject,
  InstallationMethod,
  MaterialItem,
  PhaseLoadSummary,
  ProjectCalculationSummary,
  Room,
} from './types';

// Standard copper cable sections per NBR 5410 (mm²)
export const STANDARD_SECTIONS = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70] as const;

// NBR 5410 Tabela 36 - Capacidade de condução de corrente (A), Cobre, PVC 70°C, 30°C ambiente
// [2 condutores carregados, 3 condutores carregados]
const AMPACITY_TABLE: Record<InstallationMethod, Record<number, [number, number]>> = {
  B1: {
    1.5: [17.5, 15.5],
    2.5: [24, 21],
    4: [32, 28],
    6: [41, 36],
    10: [57, 50],
    16: [76, 68],
    25: [101, 89],
    35: [125, 110],
    50: [151, 134],
    70: [192, 171],
  },
  B2: {
    1.5: [16.5, 15],
    2.5: [23, 20],
    4: [30, 27],
    6: [38, 34],
    10: [52, 46],
    16: [69, 62],
    25: [90, 80],
    35: [111, 99],
    50: [133, 118],
    70: [168, 149],
  },
  A1: {
    1.5: [14.5, 13.5],
    2.5: [19.5, 18],
    4: [26, 24],
    6: [34, 31],
    10: [46, 42],
    16: [61, 56],
    25: [80, 73],
    35: [99, 89],
    50: [119, 108],
    70: [151, 136],
  },
  C: {
    1.5: [19.5, 17.5],
    2.5: [27, 24],
    4: [36, 32],
    6: [46, 41],
    10: [63, 57],
    16: [85, 76],
    25: [112, 96],
    35: [138, 119],
    50: [168, 144],
    70: [213, 184],
  },
  D: {
    1.5: [22, 18],
    2.5: [29, 24],
    4: [38, 31],
    6: [47, 39],
    10: [63, 52],
    16: [81, 67],
    25: [104, 86],
    35: [125, 103],
    50: [148, 122],
    70: [183, 151],
  },
};

// NBR 5410 Tabela 40 - Fator de correção de temperatura (PVC 70°C)
export function getTempCorrectionFactor(tempC: number): number {
  if (tempC <= 10) return 1.22;
  if (tempC <= 15) return 1.17;
  if (tempC <= 20) return 1.12;
  if (tempC <= 25) return 1.06;
  if (tempC <= 30) return 1.0;
  if (tempC <= 35) return 0.94;
  if (tempC <= 40) return 0.87;
  if (tempC <= 45) return 0.79;
  if (tempC <= 50) return 0.71;
  if (tempC <= 55) return 0.61;
  return 0.5;
}

// NBR 5410 Tabela 42 - Fator de correção de agrupamento (feixe em eletroduto)
export function getGroupingFactor(count: number): number {
  if (count <= 1) return 1.0;
  if (count === 2) return 0.8;
  if (count === 3) return 0.7;
  if (count === 4) return 0.65;
  if (count === 5) return 0.6;
  if (count === 6) return 0.57;
  if (count === 7) return 0.54;
  if (count === 8) return 0.52;
  if (count <= 11) return 0.48;
  if (count <= 15) return 0.43;
  return 0.38;
}

// DIN MCB standard current ratings (A)
export const STANDARD_BREAKERS = [6, 10, 16, 20, 25, 32, 40, 50, 63, 70, 80, 100, 125] as const;

// External cross-section area of PVC 450/750V flexible cable (mm²) - typical NBR NM 247-3
export const WIRE_OUTER_AREA_MM2: Record<number, number> = {
  1.5: 8.6,
  2.5: 12.6,
  4: 17.3,
  6: 22.1,
  10: 32.2,
  16: 45.4,
  25: 69.4,
  35: 88.2,
  50: 121.0,
  70: 162.8,
};

// Corrugated / rigid PVC conduits (NBR 15465) - nominal mm, inch label, internal area mm²
export const CONDUIT_SIZES = [
  { nominalMm: 20, inch: '1/2"', internalAreaMm2: 196 },
  { nominalMm: 25, inch: '3/4"', internalAreaMm2: 314 },
  { nominalMm: 32, inch: '1"', internalAreaMm2: 530 },
  { nominalMm: 40, inch: '1.1/4"', internalAreaMm2: 865 },
  { nominalMm: 50, inch: '1.1/2"', internalAreaMm2: 1418 },
  { nominalMm: 63, inch: '2"', internalAreaMm2: 2290 },
  { nominalMm: 75, inch: '2.1/2"', internalAreaMm2: 3217 },
] as const;

// Resistivity of copper at 70°C PVC operating temp (Ω·mm²/m)
export const COPPER_RHO_70C = 0.0225;

// NBR 5410 Tabela 58 - Protective conductor (PE) minimum section
export function getGroundSection(phaseSectionMm2: number): number {
  if (phaseSectionMm2 <= 16) return phaseSectionMm2;
  if (phaseSectionMm2 <= 35) return 16;
  return phaseSectionMm2 / 2;
}

// Minimum section by circuit purpose (NBR 5410 Tabela 47)
export function getMinNormSection(type: Circuit['type']): number {
  if (type === 'ILUMINACAO') return 1.5;
  return 2.5;
}

// Conductor count inside circuit conduit
export function getConductorCount(circuit: Circuit): {
  phases: number;
  neutral: number;
  ground: number;
  loaded: 2 | 3;
  total: number;
  labels: string[];
} {
  const isThreePhase = circuit.phase === 'RST';
  const isTwoPhase = circuit.phase === 'RS' || circuit.phase === 'ST' || circuit.phase === 'RT';

  if (isThreePhase) {
    return {
      phases: 3,
      neutral: 1,
      ground: 1,
      loaded: 3,
      total: 5,
      labels: ['Fase R (Preto)', 'Fase S (Vermelho)', 'Fase T (Marrom)', 'Neutro (Azul)', 'Terra (Verde)'],
    };
  }
  if (isTwoPhase) {
    const needsNeutral = circuit.type === 'TUG' || circuit.voltage === 127;
    const labels = ['Fase (Preto)', 'Fase (Vermelho)'];
    if (needsNeutral) labels.push('Neutro (Azul)');
    labels.push('Terra (Verde)');
    return {
      phases: 2,
      neutral: needsNeutral ? 1 : 0,
      ground: 1,
      loaded: 2,
      total: 2 + (needsNeutral ? 1 : 0) + 1,
      labels,
    };
  }
  // Single phase + Neutral + PE
  return {
    phases: 1,
    neutral: 1,
    ground: 1,
    loaded: 2,
    total: 3,
    labels: ['Fase (Preto)', 'Neutro (Azul)', 'Terra (Verde)'],
  };
}

export function sizeConduit(
  conductorSections: number[]
): { nominalMm: number; inch: string; fillPct: number; maxFillPct: number } {
  const count = conductorSections.length;
  // NBR 5410 item 6.2.11.1.6
  const maxFillPct = count <= 1 ? 53 : count === 2 ? 31 : 40;
  const occupiedArea = conductorSections.reduce(
    (sum, s) => sum + (WIRE_OUTER_AREA_MM2[s] ?? s * 4.5),
    0
  );
  const minInternalArea = occupiedArea / (maxFillPct / 100);

  for (const c of CONDUIT_SIZES) {
    if (c.internalAreaMm2 >= minInternalArea) {
      return {
        nominalMm: c.nominalMm,
        inch: c.inch,
        fillPct: (occupiedArea / c.internalAreaMm2) * 100,
        maxFillPct,
      };
    }
  }
  const largest = CONDUIT_SIZES[CONDUIT_SIZES.length - 1];
  return {
    nominalMm: largest.nominalMm,
    inch: largest.inch,
    fillPct: (occupiedArea / largest.internalAreaMm2) * 100,
    maxFillPct,
  };
}

export function calculateVoltageDrop(
  currentA: number,
  lengthM: number,
  voltage: number,
  sectionMm2: number,
  isThreePhase: boolean
): { dropV: number; dropPct: number } {
  if (sectionMm2 <= 0 || voltage <= 0) return { dropV: 0, dropPct: 0 };
  const factor = isThreePhase ? Math.sqrt(3) : 2;
  const dropV = (factor * COPPER_RHO_70C * lengthM * currentA) / sectionMm2;
  return {
    dropV,
    dropPct: (dropV / voltage) * 100,
  };
}

export function getRoomMinRequirements(room: Room): {
  minLightingVA: number;
  minTugCount: number;
  minTugVA: number;
} {
  // NBR 5410 9.5.2.1.2 — Iluminação
  let minLightingVA = 100;
  if (room.areaM2 > 6) {
    const extraBlocks = Math.floor((room.areaM2 - 6) / 4);
    minLightingVA += extraBlocks * 60;
  }

  // NBR 5410 9.5.2.2 — TUGs
  const isWet =
    room.kind === 'COZINHA' || room.kind === 'AREA_SERVICO';
  if (room.kind === 'BANHEIRO') {
    return { minLightingVA, minTugCount: 1, minTugVA: 600 };
  }
  if (isWet) {
    const count = Math.max(1, Math.ceil(room.perimeterM / 3.5));
    const va = count <= 3 ? count * 600 : 3 * 600 + (count - 3) * 100;
    return { minLightingVA, minTugCount: count, minTugVA: va };
  }
  if (room.kind === 'CORREDOR' || room.kind === 'GARAGEM' || room.kind === 'EXTERNO') {
    return { minLightingVA, minTugCount: 1, minTugVA: 100 };
  }
  const count = Math.max(1, Math.ceil(room.perimeterM / 5));
  return { minLightingVA, minTugCount: count, minTugVA: count * 100 };
}

export function calculateCircuit(
  circuit: Circuit,
  project: ElectricalProject
): CalculatedCircuit {
  const isThreePhase = circuit.phase === 'RST';
  const powerW = circuit.powerVA * circuit.powerFactor;
  const ibA = isThreePhase
    ? circuit.powerVA / (Math.sqrt(3) * circuit.voltage)
    : circuit.powerVA / circuit.voltage;

  const fct = getTempCorrectionFactor(circuit.ambientTempC || project.ambientTempC || 30);
  const fca = getGroupingFactor(circuit.groupingCount || 1);
  const requiredIzA = ibA / (fct * fca);

  const wireInfo = getConductorCount(circuit);
  const minSectionByNormMm2 = getMinNormSection(circuit.type);

  // Pick section by ampacity
  const table = AMPACITY_TABLE[circuit.installationMethod] ?? AMPACITY_TABLE.B1;
  let sectionByAmpacityMm2 = STANDARD_SECTIONS[STANDARD_SECTIONS.length - 1];
  for (const s of STANDARD_SECTIONS) {
    if (s < minSectionByNormMm2) continue;
    const iz = table[s][wireInfo.loaded === 3 ? 1 : 0];
    if (iz >= requiredIzA) {
      sectionByAmpacityMm2 = s;
      break;
    }
  }

  // Pick section by voltage drop limit
  const maxDropPct = project.maxVoltageDropCircuitPct || 4;
  let sectionByVoltageDropMm2 = STANDARD_SECTIONS[STANDARD_SECTIONS.length - 1];
  for (const s of STANDARD_SECTIONS) {
    if (s < minSectionByNormMm2) continue;
    const { dropPct } = calculateVoltageDrop(ibA, circuit.lengthM, circuit.voltage, s, isThreePhase);
    if (dropPct <= maxDropPct) {
      sectionByVoltageDropMm2 = s;
      break;
    }
  }

  const autoSection = Math.max(
    minSectionByNormMm2,
    sectionByAmpacityMm2,
    sectionByVoltageDropMm2
  );
  const chosenSectionMm2 = circuit.manualSectionMm2 || autoSection;
  const groundSectionMm2 = getGroundSection(chosenSectionMm2);

  const izBase = (table[chosenSectionMm2] ?? table[50])[wireInfo.loaded === 3 ? 1 : 0];
  const izCorrectedA = izBase * fct * fca;

  // Breaker sizing: Ib <= In <= Iz'
  const autoBreaker =
    STANDARD_BREAKERS.find((b) => b >= ibA && b <= izCorrectedA) ??
    STANDARD_BREAKERS.find((b) => b >= ibA) ??
    STANDARD_BREAKERS[STANDARD_BREAKERS.length - 1];
  const breakerA = circuit.manualBreakerA || autoBreaker;
  const poles: 1 | 2 | 3 = isThreePhase
    ? 3
    : circuit.phase === 'RS' || circuit.phase === 'ST' || circuit.phase === 'RT'
      ? 2
      : 1;

  const { dropV: voltageDropV, dropPct: voltageDropPct } = calculateVoltageDrop(
    ibA,
    circuit.lengthM,
    circuit.voltage,
    chosenSectionMm2,
    isThreePhase
  );

  const conduitSections: number[] = [];
  for (let i = 0; i < wireInfo.phases + wireInfo.neutral; i++) {
    conduitSections.push(chosenSectionMm2);
  }
  conduitSections.push(groundSectionMm2);
  const conduit = sizeConduit(conduitSections);

  const alerts: string[] = [];
  const voltageDropOk = voltageDropPct <= maxDropPct;
  const overloadOk = breakerA >= ibA - 0.05 && breakerA <= izCorrectedA + 0.05;

  if (!voltageDropOk) {
    alerts.push(`Queda de tensão ${voltageDropPct.toFixed(2)}% excede limite de ${maxDropPct}%`);
  }
  if (breakerA < ibA) {
    alerts.push(`Disjuntor (${breakerA}A) inferior à corrente de projeto (${ibA.toFixed(1)}A)`);
  }
  if (breakerA > izCorrectedA) {
    alerts.push(`Disjuntor (${breakerA}A) acima da ampacidade corrigida (${izCorrectedA.toFixed(1)}A)`);
  }
  if (circuit.isWetArea && !circuit.hasDR) {
    alerts.push('NBR 5410 exige proteção DR 30mA em áreas molhadas');
  }
  if (chosenSectionMm2 < minSectionByNormMm2) {
    alerts.push(`Seção mínima pela norma é ${minSectionByNormMm2} mm²`);
  }
  if (conduit.fillPct > conduit.maxFillPct) {
    alerts.push(`Taxa de ocupação do eletroduto (${conduit.fillPct.toFixed(0)}%) acima de ${conduit.maxFillPct}%`);
  }

  let status: CalculatedCircuit['status'] = 'OK';
  if (!overloadOk || chosenSectionMm2 < minSectionByNormMm2 || voltageDropPct > maxDropPct + 1.5) {
    status = 'CRITICO';
  } else if (alerts.length > 0) {
    status = 'ATENCAO';
  }

  return {
    circuit,
    powerW,
    ibA,
    fct,
    fca,
    requiredIzA,
    minSectionByNormMm2,
    sectionByAmpacityMm2,
    sectionByVoltageDropMm2,
    chosenSectionMm2,
    groundSectionMm2,
    izCorrectedA,
    breakerA,
    poles,
    voltageDropV,
    voltageDropPct,
    voltageDropOk,
    overloadOk,
    conductorCount: wireInfo.total,
    conduitNominalMm: conduit.nominalMm,
    conduitInch: conduit.inch,
    conduitFillPct: conduit.fillPct,
    conduitMaxFillPct: conduit.maxFillPct,
    wireColorLabels: wireInfo.labels,
    alerts,
    status,
  };
}

export function calculateProject(project: ElectricalProject): ProjectCalculationSummary {
  const circuits = project.circuits.map((c) => calculateCircuit(c, project));

  const phaseVoltage = project.voltageSystem === '220_380' ? 220 : 127;
  const lineVoltage = project.voltageSystem === '220_380' ? 380 : 220;

  let totalInstalledVA = 0;
  let totalInstalledW = 0;
  let totalDemandVA = 0;
  let totalDemandW = 0;

  const phaseMap: Record<'R' | 'S' | 'T', PhaseLoadSummary> = {
    R: { phase: 'R', powerVA: 0, powerW: 0, currentA: 0, circuitCount: 0 },
    S: { phase: 'S', powerVA: 0, powerW: 0, currentA: 0, circuitCount: 0 },
    T: { phase: 'T', powerVA: 0, powerW: 0, currentA: 0, circuitCount: 0 },
  };

  for (const calc of circuits) {
    const c = calc.circuit;
    totalInstalledVA += c.powerVA;
    totalInstalledW += calc.powerW;
    const df = Math.max(0.1, Math.min(1, c.demandFactor || 1));
    totalDemandVA += c.powerVA * df;
    totalDemandW += calc.powerW * df;

    const phases = c.phase.split('') as Array<'R' | 'S' | 'T'>;
    const vaPerPhase = (c.powerVA * df) / phases.length;
    const wPerPhase = (calc.powerW * df) / phases.length;
    for (const p of phases) {
      if (phaseMap[p]) {
        phaseMap[p].powerVA += vaPerPhase;
        phaseMap[p].powerW += wPerPhase;
        phaseMap[p].currentA += vaPerPhase / phaseVoltage;
        phaseMap[p].circuitCount += 1;
      }
    }
  }

  const activePhases: Array<'R' | 'S' | 'T'> =
    project.supplyType === 'MONOFASICO'
      ? ['R']
      : project.supplyType === 'BIFASICO'
        ? ['R', 'S']
        : ['R', 'S', 'T'];

  const phaseLoads = activePhases.map((p) => phaseMap[p]);
  const maxPhaseI = Math.max(...phaseLoads.map((p) => p.currentA), 0);
  const avgPhaseI = phaseLoads.reduce((s, p) => s + p.currentA, 0) / activePhases.length;
  const unbalancePct =
    avgPhaseI > 0 && activePhases.length > 1
      ? ((maxPhaseI - Math.min(...phaseLoads.map((p) => p.currentA))) / avgPhaseI) * 100
      : 0;

  const mainCurrentIbA =
    project.supplyType === 'TRIFASICO'
      ? totalDemandVA / (Math.sqrt(3) * lineVoltage)
      : project.supplyType === 'BIFASICO'
        ? Math.max(phaseMap.R.currentA, phaseMap.S.currentA)
        : totalDemandVA / phaseVoltage;

  const mainPoles: 1 | 2 | 3 =
    project.supplyType === 'TRIFASICO' ? 3 : project.supplyType === 'BIFASICO' ? 2 : 1;

  const mainBreakerA =
    STANDARD_BREAKERS.find((b) => b >= Math.max(mainCurrentIbA * 1.1, 25)) ?? 125;

  const mainTable = AMPACITY_TABLE.B1;
  const loadedIdx = project.supplyType === 'TRIFASICO' ? 1 : 0;
  let mainSectionMm2 = 6;
  for (const s of STANDARD_SECTIONS) {
    if (s < 6) continue;
    if (mainTable[s][loadedIdx] >= mainBreakerA) {
      mainSectionMm2 = s;
      break;
    }
  }
  // Check feeder voltage drop (<= 2% target)
  const feederV = project.supplyType === 'MONOFASICO' ? phaseVoltage : lineVoltage;
  let feederDropPct = calculateVoltageDrop(
    mainCurrentIbA,
    project.feederLengthM,
    feederV,
    mainSectionMm2,
    project.supplyType === 'TRIFASICO'
  ).dropPct;

  while (feederDropPct > 2.0 && mainSectionMm2 < 70) {
    const idx = STANDARD_SECTIONS.indexOf(mainSectionMm2 as typeof STANDARD_SECTIONS[number]);
    if (idx < 0 || idx >= STANDARD_SECTIONS.length - 1) break;
    mainSectionMm2 = STANDARD_SECTIONS[idx + 1];
    feederDropPct = calculateVoltageDrop(
      mainCurrentIbA,
      project.feederLengthM,
      feederV,
      mainSectionMm2,
      project.supplyType === 'TRIFASICO'
    ).dropPct;
  }

  const mainGroundSectionMm2 = getGroundSection(mainSectionMm2);
  const mainWireCount = mainPoles + 1; // phases + neutral
  const mainConduitSections = Array(mainWireCount).fill(mainSectionMm2).concat(mainGroundSectionMm2);
  const mainConduit = sizeConduit(mainConduitSections);

  const maxCircuitDropPct = Math.max(...circuits.map((c) => c.voltageDropPct), 0);
  const totalWorstDropPct = feederDropPct + maxCircuitDropPct;

  // Modules in QDC (DIN rails): main breaker + DPS + IDR + circuit breakers + 20% spare
  const rawModules =
    mainPoles +
    (mainPoles + 1) + // DPS (phases + neutral)
    (mainPoles === 1 ? 2 : 4) + // IDR
    circuits.reduce((s, c) => s + c.poles, 0);
  const qdcModulesRequired = Math.ceil(rawModules * 1.25);
  const qdcSizes = [12, 18, 24, 36, 48, 60];
  const qdcRecommendedSize = qdcSizes.find((sz) => sz >= qdcModulesRequired) ?? 60;

  const totalAlerts = circuits.reduce((s, c) => s + c.alerts.length, 0);
  const criticalAlerts = circuits.filter((c) => c.status === 'CRITICO').length;
  const okCount = circuits.filter((c) => c.status === 'OK').length;
  const complianceScore =
    circuits.length > 0 ? Math.round((okCount / circuits.length) * 100) : 100;

  // Room compliance check
  const recommendedRoomLoads = project.rooms.map((room) => {
    const req = getRoomMinRequirements(room);
    const roomCircuits = project.circuits.filter((c) => c.roomId === room.id);
    const actualLightingVA = roomCircuits
      .filter((c) => c.type === 'ILUMINACAO')
      .reduce((s, c) => s + c.powerVA, 0);
    const actualTugVA = roomCircuits
      .filter((c) => c.type === 'TUG' || c.type === 'COZINHA')
      .reduce((s, c) => s + c.powerVA, 0);
    return {
      roomId: room.id,
      roomName: room.name,
      ...req,
      actualLightingVA,
      actualTugVA,
      lightingOk: actualLightingVA >= req.minLightingVA || actualLightingVA === 0,
      tugOk: actualTugVA >= req.minTugVA || actualTugVA === 0,
    };
  });

  return {
    circuits,
    totalInstalledVA,
    totalInstalledW,
    totalDemandVA,
    totalDemandW,
    demandFactorOverall: totalInstalledVA > 0 ? totalDemandVA / totalInstalledVA : 0,
    phaseLoads,
    unbalancePct,
    phaseVoltage,
    lineVoltage,
    mainCurrentIbA,
    mainBreakerA,
    mainPoles,
    mainSectionMm2,
    mainGroundSectionMm2,
    mainConduitNominalMm: mainConduit.nominalMm,
    mainConduitInch: mainConduit.inch,
    feederDropPct,
    maxCircuitDropPct,
    totalWorstDropPct,
    dpsRating: project.supplyType === 'TRIFASICO' ? '3P+N 275V 45kA' : '2P+N 275V 20kA',
    idrMainRatingA: [25, 40, 63, 80, 100].find((v) => v >= mainBreakerA) ?? 100,
    qdcModulesRequired,
    qdcRecommendedSize,
    complianceScore,
    totalAlerts,
    criticalAlerts,
    recommendedRoomLoads,
  };
}

// Greedy LPT phase balancing across available supply phases
export function autoBalancePhases(project: ElectricalProject): Circuit[] {
  const isMono = project.supplyType === 'MONOFASICO';
  const isBi = project.supplyType === 'BIFASICO';

  if (isMono) {
    return project.circuits.map((c) => ({ ...c, phase: 'R' }));
  }

  const singlePhases: Array<'R' | 'S' | 'T'> = isBi ? ['R', 'S'] : ['R', 'S', 'T'];
  const biCombos: Array<'RS' | 'ST' | 'RT'> = isBi ? ['RS'] : ['RS', 'ST', 'RT'];

  const load: Record<'R' | 'S' | 'T', number> = { R: 0, S: 0, T: 0 };

  // Sort by highest demand VA first
  const sorted = [...project.circuits].sort(
    (a, b) => b.powerVA * (b.demandFactor || 1) - a.powerVA * (a.demandFactor || 1)
  );

  const assignment = new Map<string, Circuit['phase']>();

  for (const c of sorted) {
    const dVA = c.powerVA * (c.demandFactor || 1);
    if (c.phase === 'RST' && !isBi) {
      assignment.set(c.id, 'RST');
      load.R += dVA / 3;
      load.S += dVA / 3;
      load.T += dVA / 3;
    } else if (c.voltage >= 220 && project.voltageSystem === '127_220') {
      // Pick pair with lowest combined load
      let best = biCombos[0];
      let bestSum = Infinity;
      for (const pair of biCombos) {
        const [p1, p2] = pair.split('') as ['R' | 'S' | 'T', 'R' | 'S' | 'T'];
        const sum = load[p1] + load[p2];
        if (sum < bestSum) {
          bestSum = sum;
          best = pair;
        }
      }
      assignment.set(c.id, best);
      const [p1, p2] = best.split('') as ['R' | 'S' | 'T', 'R' | 'S' | 'T'];
      load[p1] += dVA / 2;
      load[p2] += dVA / 2;
    } else {
      // Pick single phase with lowest load
      let best = singlePhases[0];
      let minVal = Infinity;
      for (const p of singlePhases) {
        if (load[p] < minVal) {
          minVal = load[p];
          best = p;
        }
      }
      assignment.set(c.id, best);
      load[best] += dVA;
    }
  }

  return project.circuits.map((c) => ({
    ...c,
    phase: assignment.get(c.id) ?? c.phase,
  }));
}

// Default Brazilian market unit prices (R$)
const WIRE_UNIT_PRICE_PER_M: Record<number, number> = {
  1.5: 1.95,
  2.5: 2.95,
  4: 4.65,
  6: 6.95,
  10: 11.9,
  16: 18.8,
  25: 29.5,
  35: 41.2,
  50: 59.0,
  70: 82.0,
};

const CONDUIT_UNIT_PRICE_PER_M: Record<number, number> = {
  20: 4.2,
  25: 5.8,
  32: 9.5,
  40: 14.2,
  50: 19.8,
  63: 27.5,
  75: 36.0,
};

const BREAKER_UNIT_PRICE = (poles: number, amps: number): number => {
  const base = amps <= 32 ? 22 : amps <= 63 ? 34 : 78;
  return base * poles + (poles > 1 ? 14 : 0);
};

export function generateBillOfMaterials(
  project: ElectricalProject,
  summary: ProjectCalculationSummary
): MaterialItem[] {
  const items: MaterialItem[] = [];
  const slack = 1.15; // 15% technical slack for terminations/curves

  const add = (
    id: string,
    category: MaterialItem['category'],
    description: string,
    spec: string,
    unit: string,
    quantity: number,
    defaultUnitPrice: number
  ) => {
    const ov = project.budget.overrides?.[id];
    const unitPrice = ov?.unitPrice ?? defaultUnitPrice;
    items.push({
      id,
      category,
      description,
      spec,
      unit,
      quantity: Math.round(quantity * 10) / 10,
      unitPrice,
      totalPrice: Math.round(quantity * unitPrice * 100) / 100,
      supplier: ov?.supplier ?? '',
      purchased: ov?.purchased ?? false,
    });
  };

  // 1. Condutores agrupados por bitola e cor
  const phaseWireTotals: Record<number, number> = {};
  const neutralWireTotals: Record<number, number> = {};
  const groundWireTotals: Record<number, number> = {};

  // Main feeder
  phaseWireTotals[summary.mainSectionMm2] =
    (phaseWireTotals[summary.mainSectionMm2] || 0) +
    project.feederLengthM * summary.mainPoles * slack;
  neutralWireTotals[summary.mainSectionMm2] =
    (neutralWireTotals[summary.mainSectionMm2] || 0) + project.feederLengthM * slack;
  groundWireTotals[summary.mainGroundSectionMm2] =
    (groundWireTotals[summary.mainGroundSectionMm2] || 0) + project.feederLengthM * slack;

  for (const calc of summary.circuits) {
    const info = getConductorCount(calc.circuit);
    const len = calc.circuit.lengthM * slack;
    phaseWireTotals[calc.chosenSectionMm2] =
      (phaseWireTotals[calc.chosenSectionMm2] || 0) + len * info.phases;
    if (info.neutral > 0) {
      neutralWireTotals[calc.chosenSectionMm2] =
        (neutralWireTotals[calc.chosenSectionMm2] || 0) + len * info.neutral;
    }
    groundWireTotals[calc.groundSectionMm2] =
      (groundWireTotals[calc.groundSectionMm2] || 0) + len * info.ground;
  }

  for (const [secStr, meters] of Object.entries(phaseWireTotals).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const sec = Number(secStr);
    add(
      `wire_phase_${sec}`,
      'CONDUTORES',
      `Cabo Flexível PVC 750V Fase ${sec} mm²`,
      'NBR NM 247-3 · Preto/Vermelho',
      'm',
      Math.ceil(meters),
      WIRE_UNIT_PRICE_PER_M[sec] ?? 5
    );
  }
  for (const [secStr, meters] of Object.entries(neutralWireTotals).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const sec = Number(secStr);
    add(
      `wire_neutral_${sec}`,
      'CONDUTORES',
      `Cabo Flexível PVC 750V Neutro ${sec} mm²`,
      'NBR NM 247-3 · Azul Claro',
      'm',
      Math.ceil(meters),
      WIRE_UNIT_PRICE_PER_M[sec] ?? 5
    );
  }
  for (const [secStr, meters] of Object.entries(groundWireTotals).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const sec = Number(secStr);
    add(
      `wire_ground_${sec}`,
      'CONDUTORES',
      `Cabo Flexível PVC 750V Terra (PE) ${sec} mm²`,
      'NBR NM 247-3 · Verde/Amarelo',
      'm',
      Math.ceil(meters),
      WIRE_UNIT_PRICE_PER_M[sec] ?? 5
    );
  }

  // 2. Eletrodutos agrupados por diâmetro nominal
  const conduitTotals: Record<number, number> = {};
  conduitTotals[summary.mainConduitNominalMm] =
    (conduitTotals[summary.mainConduitNominalMm] || 0) + project.feederLengthM * 1.1;
  for (const calc of summary.circuits) {
    conduitTotals[calc.conduitNominalMm] =
      (conduitTotals[calc.conduitNominalMm] || 0) + calc.circuit.lengthM * 0.85;
  }
  for (const [diaStr, meters] of Object.entries(conduitTotals).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const dia = Number(diaStr);
    const info = CONDUIT_SIZES.find((c) => c.nominalMm === dia);
    add(
      `conduit_${dia}`,
      'ELETRODUTOS',
      `Eletroduto Corrugado PVC Ø${dia} mm (${info?.inch ?? ''})`,
      'NBR 15465 · Embutido',
      'm',
      Math.ceil(meters),
      CONDUIT_UNIT_PRICE_PER_M[dia] ?? 7.5
    );
  }

  // 3. Proteção & Quadro (QDC)
  add(
    'qdc_enclosure',
    'PROTECAO',
    `Quadro de Distribuição Embutir ${summary.qdcRecommendedSize} Módulos DIN`,
    'Com barramento pente N/PE',
    'un',
    1,
    summary.qdcRecommendedSize <= 18 ? 165 : summary.qdcRecommendedSize <= 24 ? 235 : 340
  );
  add(
    'breaker_main',
    'PROTECAO',
    `Disjuntor Geral DIN ${summary.mainPoles}P ${summary.mainBreakerA}A Curva C`,
    'NBR NM 60898 · 6 kA',
    'un',
    1,
    BREAKER_UNIT_PRICE(summary.mainPoles, summary.mainBreakerA)
  );
  add(
    'idr_main',
    'PROTECAO',
    `Interruptor Diferencial Residual (IDR) ${summary.mainPoles === 1 ? '2P' : '4P'} ${summary.idrMainRatingA}A 30mA`,
    'Classe AC · NBR NM 61008',
    'un',
    1,
    summary.mainPoles === 1 ? 128 : 225
  );
  add(
    'dps_set',
    'PROTECAO',
    `Kit DPS Classe II ${summary.dpsRating}`,
    'Protetor de surtos 275V',
    'cj',
    1,
    summary.mainPoles === 3 ? 260 : 185
  );

  // Group circuit breakers
  const breakerGroups: Record<string, { poles: number; amps: number; curve: string; qty: number }> = {};
  for (const calc of summary.circuits) {
    const key = `${calc.poles}P_${calc.breakerA}A_${calc.circuit.curve}`;
    if (!breakerGroups[key]) {
      breakerGroups[key] = { poles: calc.poles, amps: calc.breakerA, curve: calc.circuit.curve, qty: 0 };
    }
    breakerGroups[key].qty += 1;
  }
  for (const [key, g] of Object.entries(breakerGroups)) {
    add(
      `mcb_${key}`,
      'PROTECAO',
      `Disjuntor DIN ${g.poles}P ${g.amps}A Curva ${g.curve}`,
      'NBR NM 60898',
      'un',
      g.qty,
      BREAKER_UNIT_PRICE(g.poles, g.amps)
    );
  }

  // 4. Caixas e Acabamentos
  const lightPoints = project.circuits
    .filter((c) => c.type === 'ILUMINACAO')
    .reduce((s, c) => s + c.quantity, 0);
  const outletPoints = project.circuits
    .filter((c) => c.type !== 'ILUMINACAO')
    .reduce((s, c) => s + c.quantity, 0);

  if (lightPoints > 0) {
    add('box_oct', 'CAIXAS_ACABAMENTOS', 'Caixa Octogonal de Teto 4x4 PVC', 'Fixação laje', 'un', lightPoints, 4.8);
    add('lum_led', 'CAIXAS_ACABAMENTOS', 'Luminária Painel LED Embutir 18W', '4000K Bivolt', 'un', lightPoints, 34.9);
  }
  if (outletPoints > 0) {
    add('box_4x2', 'CAIXAS_ACABAMENTOS', 'Caixa de Passagem / Tomada 4x2 PVC', 'Embutir alvenaria', 'un', outletPoints + project.rooms.length, 3.2);
    add('outlet_set', 'CAIXAS_ACABAMENTOS', 'Conjunto Tomada 10A/20A 2P+T NBR 14136', 'Placa + módulo', 'cj', outletPoints, 19.5);
    add('switch_set', 'CAIXAS_ACABAMENTOS', 'Conjunto Interruptor Simples/Paralelo', 'Placa + tecla', 'cj', Math.max(project.rooms.length, Math.ceil(lightPoints * 0.7)), 18.0);
  }
  add('connectors_wago', 'CAIXAS_ACABAMENTOS', 'Kit Conectores de Derivação Rápida + Fita Isolante', 'Wago 221 + Scotch 33+', 'cj', 1, 115);

  // 5. Aterramento
  add('ground_rod', 'ATERRAMENTO', 'Haste de Aterramento Cobreada 2,40m Ø5/8"', 'Com grampo conector', 'un', 3, 68);
  add('ground_box', 'ATERRAMENTO', 'Caixa de Inspeção de Aterramento PVC', 'Tampa removível', 'un', 3, 24);
  add('ground_bare', 'ATERRAMENTO', 'Cabo Cobre Nu 16 mm² (Malha Terra)', 'NBR 6524', 'm', 12, 16.5);

  return items;
}

export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatNumber(value: number, decimals = 1): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
