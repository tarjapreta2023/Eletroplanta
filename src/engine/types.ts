export type SupplyType = 'MONOFASICO' | 'BIFASICO' | 'TRIFASICO';
export type VoltageSystem = '127_220' | '220_380';
export type InstallationMethod = 'B1' | 'B2' | 'A1' | 'C' | 'D';
export type CircuitType =
  | 'ILUMINACAO'
  | 'TUG'
  | 'TUE'
  | 'CHUVEIRO'
  | 'AR_CONDICIONADO'
  | 'COZINHA'
  | 'MOTOR';

export type PhaseAssign = 'R' | 'S' | 'T' | 'RS' | 'ST' | 'RT' | 'RST';
export type BreakerCurve = 'B' | 'C';
export type ProjectStatus = 'RASCUNHO' | 'EM_REVISAO' | 'APROVADO' | 'EXECUTADO';

export interface Room {
  id: string;
  name: string;
  kind: 'SALA' | 'QUARTO' | 'SUITE' | 'COZINHA' | 'BANHEIRO' | 'AREA_SERVICO' | 'CORREDOR' | 'EXTERNO' | 'GARAGEM';
  areaM2: number;
  perimeterM: number;
  // Floorplan coordinates in meters for automatic 3D rendering
  x: number;
  z: number;
  width: number;
  depth: number;
  ceilingHeightM: number;
}

export interface Circuit {
  id: string;
  code: string; // e.g. "C01"
  name: string;
  roomId: string;
  type: CircuitType;
  voltage: number; // 127 or 220 or 380
  powerVA: number;
  powerFactor: number; // 0.8 to 1.0
  quantity: number; // number of points (lights, outlets, appliances)
  lengthM: number; // distance from QDC in meters
  phase: PhaseAssign;
  installationMethod: InstallationMethod;
  groupingCount: number; // circuits sharing same conduit
  ambientTempC: number;
  hasDR: boolean;
  isWetArea: boolean;
  demandFactor: number; // 0.1 - 1.0
  manualSectionMm2?: number | null;
  manualBreakerA?: number | null;
  curve: BreakerCurve;
  notes?: string;
}

export interface BudgetLineOverride {
  unitPrice?: number;
  supplier?: string;
  purchased?: boolean;
}

export interface ProjectBudgetConfig {
  targetBudgetBRL: number;
  laborPercent: number; // e.g., 35% of material or fixed
  laborFixedBRL: number;
  useFixedLabor: boolean;
  bdiPercent: number; // engenharia / impostos / margem
  energyTariffBRL: number; // R$/kWh for simulator
  overrides: Record<string, BudgetLineOverride>;
}

export interface ElectricalProject {
  id: string;
  ownerId: string;
  name: string;
  clientName: string;
  address: string;
  engineerName: string;
  creaNumber: string;
  artNumber: string;
  normReference: string;
  status: ProjectStatus;
  supplyType: SupplyType;
  voltageSystem: VoltageSystem;
  feederLengthM: number;
  ambientTempC: number;
  maxVoltageDropCircuitPct: number; // default 4%
  maxVoltageDropTotalPct: number; // default 7%
  rooms: Room[];
  circuits: Circuit[];
  budget: ProjectBudgetConfig;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface CalculatedCircuit {
  circuit: Circuit;
  powerW: number;
  ibA: number; // design current
  fct: number; // temperature correction factor
  fca: number; // grouping correction factor
  requiredIzA: number; // Ib / (FCT * FCA)
  minSectionByNormMm2: number;
  sectionByAmpacityMm2: number;
  sectionByVoltageDropMm2: number;
  chosenSectionMm2: number;
  groundSectionMm2: number;
  izCorrectedA: number; // Iz * FCT * FCA
  breakerA: number;
  poles: 1 | 2 | 3;
  voltageDropV: number;
  voltageDropPct: number;
  voltageDropOk: boolean;
  overloadOk: boolean;
  conductorCount: number; // total wires in conduit (phases + neutral + PE)
  conduitNominalMm: number;
  conduitInch: string;
  conduitFillPct: number;
  conduitMaxFillPct: number;
  wireColorLabels: string[];
  alerts: string[];
  status: 'OK' | 'ATENCAO' | 'CRITICO';
}

export interface PhaseLoadSummary {
  phase: 'R' | 'S' | 'T';
  powerVA: number;
  powerW: number;
  currentA: number;
  circuitCount: number;
}

export interface ProjectCalculationSummary {
  circuits: CalculatedCircuit[];
  totalInstalledVA: number;
  totalInstalledW: number;
  totalDemandVA: number;
  totalDemandW: number;
  demandFactorOverall: number;
  phaseLoads: PhaseLoadSummary[];
  unbalancePct: number;
  phaseVoltage: number;
  lineVoltage: number;
  mainCurrentIbA: number;
  mainBreakerA: number;
  mainPoles: 1 | 2 | 3;
  mainSectionMm2: number;
  mainGroundSectionMm2: number;
  mainConduitNominalMm: number;
  mainConduitInch: string;
  feederDropPct: number;
  maxCircuitDropPct: number;
  totalWorstDropPct: number;
  dpsRating: string;
  idrMainRatingA: number;
  qdcModulesRequired: number;
  qdcRecommendedSize: number;
  complianceScore: number;
  totalAlerts: number;
  criticalAlerts: number;
  recommendedRoomLoads: Array<{
    roomId: string;
    roomName: string;
    minLightingVA: number;
    minTugCount: number;
    minTugVA: number;
    actualLightingVA: number;
    actualTugVA: number;
    lightingOk: boolean;
    tugOk: boolean;
  }>;
}

export interface MaterialItem {
  id: string;
  category: 'CONDUTORES' | 'ELETRODUTOS' | 'PROTECAO' | 'CAIXAS_ACABAMENTOS' | 'ATERRAMENTO';
  description: string;
  spec: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  supplier: string;
  purchased: boolean;
}

export type AppTab =
  | 'overview'
  | 'circuits'
  | 'diagram'
  | 'panel'
  | 'view3d'
  | 'simulator'
  | 'budget'
  | 'report';
