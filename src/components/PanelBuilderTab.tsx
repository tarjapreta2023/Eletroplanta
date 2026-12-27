import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wand2,
  XCircle,
} from 'lucide-react';
import { formatBRL, formatNumber, STANDARD_BREAKERS, STANDARD_SECTIONS } from '../engine/nbr5410';
import {
  BreakerCurve,
  ElectricalProject,
  PhaseAssign,
  ProjectCalculationSummary,
} from '../engine/types';

export type QdcDeviceKind =
  | 'MCB'
  | 'MAIN_MCB'
  | 'IDR'
  | 'RCBO'
  | 'DPS'
  | 'CONTACTOR'
  | 'SPACER';

export interface QdcDevice {
  id: string;
  kind: QdcDeviceKind;
  railIndex: number;
  label: string;
  sublabel?: string;
  circuitId?: string;
  poles: 1 | 2 | 3 | 4;
  ratingA: number;
  curve?: BreakerCurve;
  sensitivityMa?: 30 | 300;
  kaRating?: number; // 4.5, 6, 10, 20, 45
  phase: PhaseAssign | 'N' | 'PE';
  cableMm2: number;
  isOn: boolean;
  isTripped?: boolean;
  unitPrice: number;
  voltageSpec?: string;
}

interface QdcState {
  enclosureModules: 12 | 18 | 24 | 36 | 48;
  busbarRatingA: number;
  devices: QdcDevice[];
}

interface Props {
  project: ElectricalProject;
  summary: ProjectCalculationSummary;
}

const ENCLOSURE_CONFIG: Record<12 | 18 | 24 | 36 | 48, { rails: number; perRail: number; price: number }> = {
  12: { rails: 1, perRail: 12, price: 118 },
  18: { rails: 2, perRail: 9, price: 168 },
  24: { rails: 2, perRail: 12, price: 235 },
  36: { rails: 3, perRail: 12, price: 345 },
  48: { rails: 4, perRail: 12, price: 480 },
};

const PHASE_WIRE_COLOR: Record<string, string> = {
  R: '#1e293b',
  S: '#b91c1c',
  T: '#92400e',
  RS: '#b91c1c',
  ST: '#92400e',
  RT: '#1e293b',
  RST: '#0f172a',
  N: '#2563eb',
  PE: '#16a34a',
};

function getDeviceModules(d: QdcDevice): number {
  if (d.kind === 'SPACER') return 1;
  if (d.kind === 'RCBO') return 2;
  if (d.kind === 'CONTACTOR') return 2;
  if (d.kind === 'DPS') return 1;
  return d.poles;
}

function estimateHeatLossW(d: QdcDevice): number {
  if (!d.isOn || d.isTripped || d.kind === 'SPACER' || d.kind === 'DPS') return 0;
  if (d.kind === 'IDR' || d.kind === 'RCBO') return 1.8 + d.ratingA * 0.04;
  if (d.kind === 'CONTACTOR') return 2.4;
  // Standard DIN MCB dissipation ~ 1.5 - 3.5 W per pole at rated current
  return d.poles * (0.8 + d.ratingA * 0.032);
}

function buildAutoQdcFromProject(
  project: ElectricalProject,
  summary: ProjectCalculationSummary
): QdcState {
  const recSize = (
    [12, 18, 24, 36, 48].find((s) => s >= summary.qdcRecommendedSize) ?? 48
  ) as 12 | 18 | 24 | 36 | 48;
  const cfg = ENCLOSURE_CONFIG[recSize];

  const devices: QdcDevice[] = [];
  let uid = 1;
  const nextId = () => `dev-${Date.now().toString(36)}-${uid++}`;

  // Rail 0: Main Breaker + Main IDR + DPS kit
  devices.push({
    id: nextId(),
    kind: 'MAIN_MCB',
    railIndex: 0,
    label: 'DG',
    sublabel: 'Geral',
    poles: summary.mainPoles,
    ratingA: summary.mainBreakerA,
    curve: 'C',
    kaRating: 6,
    phase: summary.mainPoles === 3 ? 'RST' : summary.mainPoles === 2 ? 'RS' : 'R',
    cableMm2: summary.mainSectionMm2,
    isOn: true,
    unitPrice: 28 * summary.mainPoles + 14,
  });

  devices.push({
    id: nextId(),
    kind: 'IDR',
    railIndex: 0,
    label: 'IDR',
    sublabel: 'Geral',
    poles: summary.mainPoles === 1 ? 2 : 4,
    ratingA: summary.idrMainRatingA,
    sensitivityMa: 30,
    kaRating: 6,
    phase: summary.mainPoles === 3 ? 'RST' : summary.mainPoles === 2 ? 'RS' : 'R',
    cableMm2: summary.mainSectionMm2,
    isOn: true,
    unitPrice: summary.mainPoles === 1 ? 132 : 228,
  });

  const dpsPhases: Array<'R' | 'S' | 'T' | 'N'> =
    project.supplyType === 'TRIFASICO'
      ? ['R', 'S', 'T', 'N']
      : project.supplyType === 'BIFASICO'
        ? ['R', 'S', 'N']
        : ['R', 'N'];

  dpsPhases.forEach((p) => {
    devices.push({
      id: nextId(),
      kind: 'DPS',
      railIndex: 0,
      label: `DPS ${p}`,
      sublabel: p === 'N' ? 'Neutro' : 'Fase',
      poles: 1,
      ratingA: project.supplyType === 'TRIFASICO' ? 45 : 20, // stored as kA visually
      kaRating: project.supplyType === 'TRIFASICO' ? 45 : 20,
      phase: p,
      cableMm2: Math.max(4, Math.min(10, summary.mainGroundSectionMm2)),
      isOn: true,
      voltageSpec: '275V',
      unitPrice: 62,
    });
  });

  // Pack terminal circuits into rails cleanly
  const usedPerRail = new Array<number>(cfg.rails).fill(0);
  for (const d of devices) {
    usedPerRail[d.railIndex] += getDeviceModules(d);
  }

  let currentRail = cfg.rails > 1 ? 1 : 0;

  summary.circuits.forEach((calc) => {
    const c = calc.circuit;
    const modCount = calc.poles;
    while (currentRail < cfg.rails - 1 && usedPerRail[currentRail] + modCount > cfg.perRail) {
      currentRail += 1;
    }
    if (usedPerRail[currentRail] + modCount > cfg.perRail) {
      // fallback to any rail with room
      const freeIdx = usedPerRail.findIndex((u) => u + modCount <= cfg.perRail);
      if (freeIdx >= 0) currentRail = freeIdx;
    }

    devices.push({
      id: nextId(),
      kind: 'MCB',
      railIndex: currentRail,
      label: c.code,
      sublabel: c.name.slice(0, 14),
      circuitId: c.id,
      poles: calc.poles,
      ratingA: calc.breakerA,
      curve: c.curve,
      kaRating: 4.5,
      phase: c.phase,
      cableMm2: calc.chosenSectionMm2,
      isOn: true,
      unitPrice: calc.breakerA <= 32 ? 22 * calc.poles : 34 * calc.poles,
    });
    usedPerRail[currentRail] += modCount;
  });

  return {
    enclosureModules: recSize,
    busbarRatingA: Math.max(63, summary.mainBreakerA >= 63 ? 80 : 63),
    devices,
  };
}

const STORAGE_PREFIX = 'eletroplanta_qdc_v1_';

export const PanelBuilderTab: React.FC<Props> = ({ project, summary }) => {
  const [state, setState] = useState<QdcState>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_PREFIX}${project.id}`);
      if (saved) {
        const parsed = JSON.parse(saved) as QdcState;
        if (parsed && Array.isArray(parsed.devices) && parsed.enclosureModules) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return buildAutoQdcFromProject(project, summary);
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showWiring, setShowWiring] = useState(true);
  const [coverClosed, setCoverClosed] = useState(false);
  const [activeRail, setActiveRail] = useState(0);
  const [dragId, setDragId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Switch stored layout when project switches
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_PREFIX}${project.id}`);
      if (saved) {
        const parsed = JSON.parse(saved) as QdcState;
        if (parsed && Array.isArray(parsed.devices)) {
          setState(parsed);
          setSelectedId(null);
          return;
        }
      }
    } catch {
      // ignore
    }
    setState(buildAutoQdcFromProject(project, summary));
    setSelectedId(null);
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist layout changes locally
  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${project.id}`, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [project.id, state]);

  const cfg = ENCLOSURE_CONFIG[state.enclosureModules];
  const selected = state.devices.find((d) => d.id === selectedId) ?? null;

  const autoAssemble = () => {
    const built = buildAutoQdcFromProject(project, summary);
    setState(built);
    setSelectedId(null);
    setActiveRail(0);
    setNotice('Quadro remontado automaticamente com base nos cálculos NBR 5410 do projeto.');
  };

  const addDeviceFromPalette = (preset: Omit<QdcDevice, 'id' | 'railIndex'>) => {
    const targetRail = Math.min(activeRail, cfg.rails - 1);
    const newDev: QdcDevice = {
      ...preset,
      id: `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      railIndex: targetRail,
    };
    setState((prev) => ({ ...prev, devices: [...prev.devices, newDev] }));
    setSelectedId(newDev.id);
    setNotice(null);
  };

  const updateDevice = (id: string, patch: Partial<QdcDevice>) => {
    setState((prev) => ({
      ...prev,
      devices: prev.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  };

  const removeDevice = (id: string) => {
    setState((prev) => ({
      ...prev,
      devices: prev.devices.filter((d) => d.id !== id),
    }));
    if (selectedId === id) setSelectedId(null);
  };

  const duplicateDevice = (d: QdcDevice) => {
    const copy: QdcDevice = {
      ...d,
      id: `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      label: `${d.label}*`,
    };
    setState((prev) => ({ ...prev, devices: [...prev.devices, copy] }));
    setSelectedId(copy.id);
  };

  const moveDeviceOrder = (id: string, direction: -1 | 1) => {
    setState((prev) => {
      const idx = prev.devices.findIndex((d) => d.id === id);
      if (idx < 0) return prev;
      const dev = prev.devices[idx];
      const sameRailIndices = prev.devices
        .map((x, i) => (x.railIndex === dev.railIndex ? i : -1))
        .filter((i) => i >= 0);
      const posInRail = sameRailIndices.indexOf(idx);
      const swapRailPos = posInRail + direction;
      if (swapRailPos < 0 || swapRailPos >= sameRailIndices.length) return prev;
      const swapIdx = sameRailIndices[swapRailPos];
      const next = [...prev.devices];
      const tmp = next[idx];
      next[idx] = next[swapIdx];
      next[swapIdx] = tmp;
      return { ...prev, devices: next };
    });
  };

  const moveDeviceRail = (id: string, targetRail: number) => {
    if (targetRail < 0 || targetRail >= cfg.rails) return;
    updateDevice(id, { railIndex: targetRail });
  };

  const handleDropOnRail = (targetRail: number, beforeId?: string) => {
    if (!dragId) return;
    setState((prev) => {
      const moving = prev.devices.find((d) => d.id === dragId);
      if (!moving) return prev;
      const without = prev.devices.filter((d) => d.id !== dragId);
      const updatedMoving = { ...moving, railIndex: targetRail };
      if (!beforeId) {
        return { ...prev, devices: [...without, updatedMoving] };
      }
      const insertIdx = without.findIndex((d) => d.id === beforeId);
      if (insertIdx < 0) return { ...prev, devices: [...without, updatedMoving] };
      const next = [...without];
      next.splice(insertIdx, 0, updatedMoving);
      return { ...prev, devices: next };
    });
    setDragId(null);
  };

  const triggerIdrTest = (id: string) => {
    const dev = state.devices.find((d) => d.id === id);
    if (!dev) return;
    updateDevice(id, { isOn: false, isTripped: true });
    setNotice(`Teste residual disparado em ${dev.label} (${dev.sensitivityMa ?? 30} mA). Rearme o dispositivo após inspeção.`);
  };

  // Live Sizing & Engineering Audit
  const audit = useMemo(() => {
    const usedModules = state.devices.reduce((s, d) => s + getDeviceModules(d), 0);
    const freeModules = state.enclosureModules - usedModules;
    const reservePct = state.enclosureModules > 0 ? (freeModules / state.enclosureModules) * 100 : 0;

    const railCounts = new Array<number>(cfg.rails).fill(0);
    for (const d of state.devices) {
      const r = Math.min(d.railIndex, cfg.rails - 1);
      railCounts[r] += getDeviceModules(d);
    }
    const overflowRail = railCounts.findIndex((c) => c > cfg.perRail);

    const mainBreakers = state.devices.filter((d) => d.kind === 'MAIN_MCB');
    const idrs = state.devices.filter((d) => d.kind === 'IDR');
    const rcbos = state.devices.filter((d) => d.kind === 'RCBO');
    const dpsList = state.devices.filter((d) => d.kind === 'DPS');
    const totalHeatW = state.devices.reduce((s, d) => s + estimateHeatLossW(d), 0);
    const totalPartsCost =
      ENCLOSURE_CONFIG[state.enclosureModules].price +
      state.devices.reduce((s, d) => s + (d.unitPrice || 0), 0) +
      45; // barramentos N/PE + pente

    const checks: Array<{ level: 'OK' | 'WARN' | 'ERR'; msg: string }> = [];

    if (overflowRail >= 0) {
      checks.push({
        level: 'ERR',
        msg: `Trilho ${overflowRail + 1} excede a capacidade (${railCounts[overflowRail]}/${cfg.perRail} módulos). Amplie o quadro ou redistribua.`,
      });
    } else if (usedModules > state.enclosureModules) {
      checks.push({
        level: 'ERR',
        msg: `Quadro sobrecarregado: ${usedModules} de ${state.enclosureModules} módulos utilizados.`,
      });
    } else if (reservePct < 20) {
      checks.push({
        level: 'WARN',
        msg: `Reserva técnica de ${formatNumber(reservePct, 0)}% (${freeModules} mód.). NBR 5410 recomenda ≥ 20–25% de espaço livre.`,
      });
    } else {
      checks.push({
        level: 'OK',
        msg: `Ocupação adequada: ${usedModules}/${state.enclosureModules} módulos (${formatNumber(reservePct, 0)}% de reserva).`,
      });
    }

    if (mainBreakers.length === 0) {
      checks.push({ level: 'ERR', msg: 'Adicione um Disjuntor Geral (DG) para seccionamento principal.' });
    } else {
      const dg = mainBreakers[0];
      if (state.busbarRatingA < dg.ratingA) {
        checks.push({
          level: 'ERR',
          msg: `Barramento pente (${state.busbarRatingA}A) inferior ao Disjuntor Geral (${dg.ratingA}A).`,
        });
      }
      if (idrs.length > 0 && idrs[0].ratingA < dg.ratingA) {
        checks.push({
          level: 'ERR',
          msg: `IDR Principal (${idrs[0].ratingA}A) menor que o Disjuntor Geral (${dg.ratingA}A) — risco de queima térmica.`,
        });
      } else if (idrs.length > 0) {
        checks.push({
          level: 'OK',
          msg: `Coordenação DG (${dg.ratingA}A) × IDR (${idrs[0].ratingA}A) aprovada.`,
        });
      }
    }

    const requiredDpsCount =
      project.supplyType === 'TRIFASICO' ? 4 : project.supplyType === 'BIFASICO' ? 3 : 2;
    if (dpsList.length === 0) {
      checks.push({ level: 'WARN', msg: 'Sem proteção contra surtos (DPS Classe II). Recomendado pela NBR 5410.' });
    } else if (dpsList.length < requiredDpsCount) {
      checks.push({
        level: 'WARN',
        msg: `DPS parcial: ${dpsList.length} polo(s) para rede ${project.supplyType} (ideal: ${requiredDpsCount} polos incluindo Neutro).`,
      });
    } else {
      checks.push({ level: 'OK', msg: `Proteção contra surtos completa (${dpsList.length} polos DPS Classe II).` });
    }

    if (idrs.length === 0 && rcbos.length === 0) {
      checks.push({ level: 'ERR', msg: 'Nenhuma proteção DR/IDR 30mA encontrada no quadro (obrigatória em áreas molhadas).' });
    } else {
      const has30mA = [...idrs, ...rcbos].some((d) => (d.sensitivityMa ?? 30) <= 30);
      if (!has30mA) {
        checks.push({ level: 'WARN', msg: 'Recomenda-se alta sensibilidade (30 mA) para proteção contra choques.' });
      }
    }

    // Check individual linked circuit sizing
    const trippedCount = state.devices.filter((d) => d.isTripped).length;
    if (trippedCount > 0) {
      checks.push({ level: 'WARN', msg: `${trippedCount} dispositivo(s) desarmado(s) por teste/falha.` });
    }

    for (const d of state.devices) {
      if (d.circuitId) {
        const calc = summary.circuits.find((c) => c.circuit.id === d.circuitId);
        if (calc && d.ratingA < calc.ibA) {
          checks.push({
            level: 'ERR',
            msg: `${d.label}: disjuntor ${d.ratingA}A abaixo da corrente de projeto (${formatNumber(calc.ibA, 1)}A).`,
          });
        } else if (calc && d.ratingA > calc.izCorrectedA) {
          checks.push({
            level: 'ERR',
            msg: `${d.label}: disjuntor ${d.ratingA}A acima da ampacidade do cabo (${formatNumber(calc.izCorrectedA, 1)}A).`,
          });
        }
      }
    }

    const errors = checks.filter((c) => c.level === 'ERR').length;
    const warns = checks.filter((c) => c.level === 'WARN').length;

    return {
      usedModules,
      freeModules,
      reservePct,
      railCounts,
      totalHeatW,
      totalPartsCost,
      checks,
      errors,
      warns,
    };
  }, [state, cfg, project.supplyType, summary.circuits]);

  // Check if main IDR or DG is OFF/tripped to visually dim energized state
  const mainBreaker = state.devices.find((d) => d.kind === 'MAIN_MCB');
  const mainIdr = state.devices.find((d) => d.kind === 'IDR');
  const isBoardEnergized = (!mainBreaker || (mainBreaker.isOn && !mainBreaker.isTripped));
  const isDownstreamEnergized = isBoardEnergized && (!mainIdr || (mainIdr.isOn && !mainIdr.isTripped));

  const renderDeviceVisual = (d: QdcDevice) => {
    const mods = getDeviceModules(d);
    const widthPx = mods * 46;
    const isSel = selectedId === d.id;
    const energized =
      d.kind === 'MAIN_MCB' || d.kind === 'DPS'
        ? isBoardEnergized && d.isOn
        : d.kind === 'IDR'
          ? isBoardEnergized && d.isOn && !d.isTripped
          : isDownstreamEnergized && d.isOn && !d.isTripped;

    const leverColor =
      d.isTripped
        ? 'bg-red-600'
        : d.kind === 'MAIN_MCB'
          ? 'bg-blue-700'
          : d.kind === 'IDR' || d.kind === 'RCBO'
            ? 'bg-amber-600'
            : d.kind === 'CONTACTOR'
              ? 'bg-teal-700'
              : 'bg-slate-800';

    const dpsColor = d.phase === 'N' ? 'bg-blue-600' : 'bg-red-600';

    return (
      <div
        key={d.id}
        draggable
        onDragStart={() => setDragId(d.id)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.stopPropagation();
          handleDropOnRail(d.railIndex, d.id);
        }}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedId(d.id);
        }}
        style={{ width: `${widthPx}px` }}
        className={`relative h-[132px] shrink-0 select-none rounded-[5px] border transition-all cursor-pointer flex flex-col justify-between p-1.5 ${
          d.kind === 'SPACER'
            ? 'bg-slate-200/70 border-slate-300'
            : 'bg-slate-50 border-slate-300 shadow-sm'
        } ${isSel ? 'ring-2 ring-blueprint border-blueprint z-10' : 'hover:border-slate-500'}`}
      >
        {/* Top Screw Terminals */}
        {d.kind !== 'SPACER' && (
          <div className="flex justify-around items-center px-0.5 pt-0.5">
            {Array.from({ length: Math.min(mods, 4) }).map((_, i) => (
              <span
                key={i}
                className="w-3 h-3 rounded-full bg-slate-300 border border-slate-400 flex items-center justify-center"
              >
                <span className="w-1.5 h-px bg-slate-600 rotate-45 block" />
              </span>
            ))}
          </div>
        )}

        {/* Body Content */}
        {d.kind === 'SPACER' ? (
          <div className="flex-1 flex items-center justify-center">
            <span className="text-[9px] font-mono text-slate-500 rotate-90 whitespace-nowrap">
              RESERVA
            </span>
          </div>
        ) : d.kind === 'DPS' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-1">
            <div className="text-[9px] font-mono font-bold text-slate-800">{d.label}</div>
            <div className={`w-7 h-10 rounded-[3px] border border-slate-400 flex flex-col items-center justify-between py-1 ${d.isTripped ? 'bg-red-100' : 'bg-white'}`}>
              <span className={`w-4 h-2.5 rounded-[1px] ${d.isTripped ? 'bg-red-600' : 'bg-emerald-500'}`} title={d.isTripped ? 'Cartucho danificado' : 'Cartucho OK'} />
              <span className={`w-5 h-1.5 ${dpsColor}`} />
            </div>
            <div className="text-[8px] font-mono text-slate-600">{d.kaRating ?? d.ratingA}kA</div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-between py-1">
            {/* Label + Status Flag */}
            <div className="w-full flex items-center justify-between px-0.5 gap-0.5">
              <span className="text-[9px] font-mono font-bold text-slate-900 truncate">
                {d.label}
              </span>
              <span
                className={`w-2 h-2 rounded-[2px] shrink-0 ${energized ? 'bg-emerald-500' : 'bg-slate-300'}`}
                title={energized ? 'Energizado' : 'Desligado / Sem tensão'}
              />
            </div>

            {/* Rating + Curve */}
            <div className="text-center leading-tight">
              <div className="text-[11px] font-mono font-bold tabular-nums text-slate-900">
                {d.kind === 'IDR' || d.kind === 'RCBO'
                  ? `${d.ratingA}A`
                  : `${d.curve ?? 'C'}${d.ratingA}`}
              </div>
              <div className="text-[8px] font-mono text-slate-500">
                {d.kind === 'IDR' || d.kind === 'RCBO'
                  ? `${d.sensitivityMa ?? 30}mA`
                  : `${d.voltageSpec ?? (d.poles === 1 ? '230V' : '400V')}`}
              </div>
            </div>

            {/* Interactive Toggle Lever + Optional Test Button */}
            <div className="w-full flex items-center justify-center gap-1 px-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateDevice(d.id, { isOn: !d.isOn, isTripped: false });
                }}
                title={d.isOn ? 'Desligar chave' : 'Ligar chave'}
                className="flex-1 h-7 rounded-[3px] bg-slate-200 border border-slate-400 p-[2px] flex items-center justify-center"
              >
                <span
                  className={`w-full h-3 rounded-[2px] transition-transform duration-150 ${leverColor} ${
                    d.isOn && !d.isTripped ? '-translate-y-1' : 'translate-y-1'
                  }`}
                />
              </button>

              {(d.kind === 'IDR' || d.kind === 'RCBO') && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerIdrTest(d.id);
                  }}
                  title="Botão de Teste (T) — Dispara proteção residual"
                  className="w-5 h-5 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-[9px] font-bold flex items-center justify-center shrink-0"
                >
                  T
                </button>
              )}
            </div>
          </div>
        )}

        {/* Bottom Screw Terminals */}
        {d.kind !== 'SPACER' && (
          <div className="flex justify-around items-center px-0.5 pb-0.5">
            {Array.from({ length: Math.min(mods, 4) }).map((_, i) => (
              <span
                key={i}
                className="w-3 h-3 rounded-full bg-slate-300 border border-slate-400 flex items-center justify-center"
              >
                <span className="w-1.5 h-px bg-slate-600 rotate-45 block" />
              </span>
            ))}
          </div>
        )}

        {/* Phase Indicator Stripe */}
        {d.kind !== 'SPACER' && (
          <div
            className="absolute -bottom-0.5 left-1 right-1 h-1 rounded-b"
            style={{ backgroundColor: PHASE_WIRE_COLOR[d.phase] ?? '#475569' }}
            title={`Fase: ${d.phase}`}
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-surface border border-line rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Simulador de Montagem de Quadro de Força (QDC)
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Arraste ou adicione disjuntores DIN, IDR, RCBO e DPS nos trilhos. Teste manípulos, botão &quot;T&quot; do DR e valide o dimensionamento em tempo real.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={state.enclosureModules}
            onChange={(e) => {
              const size = Number(e.target.value) as 12 | 18 | 24 | 36 | 48;
              const newRails = ENCLOSURE_CONFIG[size].rails;
              setState((prev) => ({
                ...prev,
                enclosureModules: size,
                devices: prev.devices.map((d) => ({
                  ...d,
                  railIndex: Math.min(d.railIndex, newRails - 1),
                })),
              }));
            }}
            className="px-3 py-2 text-xs font-medium bg-surface border border-line rounded-lg text-ink"
          >
            <option value={12}>Quadro 12 Módulos (1 trilho)</option>
            <option value={18}>Quadro 18 Módulos (2 trilhos)</option>
            <option value={24}>Quadro 24 Módulos (2 trilhos)</option>
            <option value={36}>Quadro 36 Módulos (3 trilhos)</option>
            <option value={48}>Quadro 48 Módulos (4 trilhos)</option>
          </select>

          <button
            onClick={() => setShowWiring((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
              showWiring ? 'bg-slate-900 text-white border-slate-900' : 'bg-surface text-ink border-line'
            }`}
          >
            {showWiring ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            Fiação
          </button>

          <button
            onClick={() => setCoverClosed((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-surface border border-line rounded-lg hover:bg-surface-muted whitespace-nowrap shrink-0"
          >
            {coverClosed ? 'Abrir Tampa' : 'Fechar Tampa'}
          </button>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-surface border border-line rounded-lg hover:bg-surface-muted whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Etiquetas
          </button>

          <button
            onClick={autoAssemble}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blueprint rounded-lg hover:bg-blueprint-dark whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Auto-Montar NBR 5410
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-blue-700 hover:underline">
            Fechar
          </button>
        </div>
      )}

      {/* Compact Sizing KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Ocupação DIN</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-ink">
            {audit.usedModules} / {state.enclosureModules} <span className="text-xs font-sans font-normal text-ink-muted">mód.</span>
          </p>
          <p className={`text-[11px] mt-0.5 font-mono tabular-nums ${audit.reservePct < 20 ? 'text-status-warn' : 'text-status-ok'}`}>
            Reserva livre: {audit.freeModules} mód. ({formatNumber(audit.reservePct, 0)}%)
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Barramento Pente</p>
          <div className="mt-1 flex items-center gap-2">
            <select
              value={state.busbarRatingA}
              onChange={(e) => setState((prev) => ({ ...prev, busbarRatingA: Number(e.target.value) }))}
              className="text-sm font-mono font-semibold bg-surface border border-line rounded px-2 py-0.5 text-ink"
            >
              <option value={63}>63 A</option>
              <option value={80}>80 A</option>
              <option value={100}>100 A</option>
              <option value={125}>125 A</option>
            </select>
            <span className="text-[11px] text-ink-muted">
              {project.supplyType === 'TRIFASICO' ? '3F' : project.supplyType === 'BIFASICO' ? '2F' : '1F'}
            </span>
          </div>
          <p className="text-[11px] text-ink-muted mt-1">
            Entrada recomendada: {summary.mainSectionMm2} mm²
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Dissipação Térmica Est.</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-ink">
            {formatNumber(audit.totalHeatW, 1)} <span className="text-xs font-sans font-normal text-ink-muted">W</span>
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">
            Regime contínuo (disj. + IDR + relés)
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Custo dos Componentes</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-ink">
            {formatBRL(audit.totalPartsCost)}
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">
            Quadro + {state.devices.length} elem. + barramentos
          </p>
        </div>
      </div>

      {/* Main 3-Column Engineering Workbench: Palette | DIN Enclosure | Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Device Library */}
        <aside className="xl:col-span-3 bg-surface border border-line rounded-xl p-4 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">Biblioteca de Componentes</h3>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Inserir no Trilho {activeRail + 1} (clique no trilho para mudar)
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-ink-muted">Proteção Geral e Surtos</p>
            <button
              onClick={() =>
                addDeviceFromPalette({
                  kind: 'MAIN_MCB',
                  label: 'DG',
                  sublabel: 'Geral',
                  poles: summary.mainPoles,
                  ratingA: summary.mainBreakerA,
                  curve: 'C',
                  kaRating: 6,
                  phase: summary.mainPoles === 3 ? 'RST' : summary.mainPoles === 2 ? 'RS' : 'R',
                  cableMm2: summary.mainSectionMm2,
                  isOn: true,
                  unitPrice: 28 * summary.mainPoles + 14,
                })
              }
              className="w-full text-left px-3 py-2 rounded-lg border border-line bg-surface-muted hover:border-blueprint transition-colors text-xs flex justify-between items-center"
            >
              <span>Disj. Geral {summary.mainPoles}P {summary.mainBreakerA}A</span>
              <Plus className="w-3.5 h-3.5 text-ink-muted" />
            </button>

            <button
              onClick={() =>
                addDeviceFromPalette({
                  kind: 'IDR',
                  label: 'IDR',
                  sublabel: '30mA',
                  poles: 2,
                  ratingA: 40,
                  sensitivityMa: 30,
                  phase: 'RS',
                  cableMm2: 6,
                  isOn: true,
                  unitPrice: 132,
                })
              }
              className="w-full text-left px-3 py-2 rounded-lg border border-line bg-surface-muted hover:border-blueprint transition-colors text-xs flex justify-between items-center"
            >
              <span>IDR Bipolar 2P 40A 30mA</span>
              <Plus className="w-3.5 h-3.5 text-ink-muted" />
            </button>

            <button
              onClick={() =>
                addDeviceFromPalette({
                  kind: 'IDR',
                  label: 'IDR',
                  sublabel: '30mA',
                  poles: 4,
                  ratingA: 63,
                  sensitivityMa: 30,
                  phase: 'RST',
                  cableMm2: 10,
                  isOn: true,
                  unitPrice: 228,
                })
              }
              className="w-full text-left px-3 py-2 rounded-lg border border-line bg-surface-muted hover:border-blueprint transition-colors text-xs flex justify-between items-center"
            >
              <span>IDR Tetrapolar 4P 63A 30mA</span>
              <Plus className="w-3.5 h-3.5 text-ink-muted" />
            </button>

            <button
              onClick={() =>
                addDeviceFromPalette({
                  kind: 'RCBO',
                  label: 'DR',
                  sublabel: 'RCBO',
                  poles: 2,
                  ratingA: 25,
                  curve: 'C',
                  sensitivityMa: 30,
                  phase: 'R',
                  cableMm2: 4,
                  isOn: true,
                  unitPrice: 165,
                })
              }
              className="w-full text-left px-3 py-2 rounded-lg border border-line bg-surface-muted hover:border-blueprint transition-colors text-xs flex justify-between items-center"
            >
              <span>Disjuntor-DR (RCBO) 25A</span>
              <Plus className="w-3.5 h-3.5 text-ink-muted" />
            </button>

            <button
              onClick={() =>
                addDeviceFromPalette({
                  kind: 'DPS',
                  label: 'DPS',
                  sublabel: 'Classe II',
                  poles: 1,
                  ratingA: 45,
                  kaRating: 45,
                  voltageSpec: '275V',
                  phase: 'R',
                  cableMm2: 6,
                  isOn: true,
                  unitPrice: 62,
                })
              }
              className="w-full text-left px-3 py-2 rounded-lg border border-line bg-surface-muted hover:border-blueprint transition-colors text-xs flex justify-between items-center"
            >
              <span>DPS Classe II 275V 45kA</span>
              <Plus className="w-3.5 h-3.5 text-ink-muted" />
            </button>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-line">
            <p className="text-[11px] font-semibold text-ink-muted">Disjuntores DIN (Termomagnéticos)</p>
            {[
              { poles: 1 as const, ratingA: 10, curve: 'B' as const, cableMm2: 1.5, price: 20 },
              { poles: 1 as const, ratingA: 16, curve: 'C' as const, cableMm2: 2.5, price: 22 },
              { poles: 1 as const, ratingA: 20, curve: 'C' as const, cableMm2: 2.5, price: 22 },
              { poles: 2 as const, ratingA: 32, curve: 'B' as const, cableMm2: 6, price: 48 },
              { poles: 2 as const, ratingA: 40, curve: 'B' as const, cableMm2: 10, price: 58 },
              { poles: 3 as const, ratingA: 32, curve: 'C' as const, cableMm2: 6, price: 78 },
            ].map((b) => (
              <button
                key={`${b.poles}P_${b.ratingA}_${b.curve}`}
                onClick={() =>
                  addDeviceFromPalette({
                    kind: 'MCB',
                    label: `C${String(state.devices.length + 1).padStart(2, '0')}`,
                    sublabel: 'Circuito',
                    poles: b.poles,
                    ratingA: b.ratingA,
                    curve: b.curve,
                    kaRating: 4.5,
                    phase: b.poles === 3 ? 'RST' : b.poles === 2 ? 'RS' : 'R',
                    cableMm2: b.cableMm2,
                    isOn: true,
                    unitPrice: b.price,
                  })
                }
                className="w-full text-left px-3 py-1.5 rounded-lg border border-line bg-surface hover:border-blueprint transition-colors text-xs flex justify-between items-center font-mono"
              >
                <span>{b.poles}P {b.ratingA}A ({b.curve}) · {b.cableMm2}mm²</span>
                <Plus className="w-3.5 h-3.5 text-ink-muted" />
              </button>
            ))}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-line">
            <p className="text-[11px] font-semibold text-ink-muted">Auxiliares</p>
            <button
              onClick={() =>
                addDeviceFromPalette({
                  kind: 'CONTACTOR',
                  label: 'K1',
                  sublabel: 'Contator',
                  poles: 2,
                  ratingA: 25,
                  phase: 'R',
                  cableMm2: 4,
                  isOn: true,
                  unitPrice: 112,
                })
              }
              className="w-full text-left px-3 py-1.5 rounded-lg border border-line bg-surface hover:border-blueprint text-xs flex justify-between items-center"
            >
              <span>Contator Modular 25A</span>
              <Plus className="w-3.5 h-3.5 text-ink-muted" />
            </button>
            <button
              onClick={() =>
                addDeviceFromPalette({
                  kind: 'SPACER',
                  label: 'RES',
                  poles: 1,
                  ratingA: 0,
                  phase: 'R',
                  cableMm2: 0,
                  isOn: false,
                  unitPrice: 4,
                })
              }
              className="w-full text-left px-3 py-1.5 rounded-lg border border-line bg-surface hover:border-blueprint text-xs flex justify-between items-center"
            >
              <span>Tampa Cega (Espaço Reserva)</span>
              <Plus className="w-3.5 h-3.5 text-ink-muted" />
            </button>
          </div>
        </aside>

        {/* Center: Interactive QDC DIN Enclosure */}
        <section className="xl:col-span-6 space-y-4">
          <div className="relative bg-slate-900 border-4 border-slate-700 rounded-2xl p-5 shadow-lg overflow-x-auto">
            {/* Enclosure Header Label */}
            <div className="flex items-center justify-between text-slate-300 text-xs mb-3 pb-2 border-b border-slate-700">
              <div className="flex items-center gap-2 font-mono">
                <ShieldCheck className="w-4 h-4 text-blue-400" />
                <span>QDC — {state.enclosureModules} MÓDULOS DIN</span>
              </div>
              <span className={`font-mono text-[11px] font-medium ${isDownstreamEnergized ? 'text-emerald-400' : 'text-amber-400'}`}>
                {!isBoardEnergized
                  ? 'ENTRADA DESLIGADA'
                  : !isDownstreamEnergized
                    ? 'IDR DESARMADO'
                    : 'QUADRO ENERGIZADO'}
              </span>
            </div>

            {/* Top Busbars: Neutral (Blue) & Ground PE (Green) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              <div className="bg-slate-800 border border-blue-500/40 rounded-lg px-3 py-1.5 flex items-center justify-between">
                <span className="text-[10px] font-mono font-semibold text-blue-300">BARRAMENTO NEUTRO (N)</span>
                <div className="flex gap-1.5">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <span key={i} className="w-2 h-2 rounded-full bg-blue-500/80 border border-blue-300" />
                  ))}
                </div>
              </div>
              <div className="bg-slate-800 border border-emerald-500/40 rounded-lg px-3 py-1.5 flex items-center justify-between">
                <span className="text-[10px] font-mono font-semibold text-emerald-300">BARRAMENTO TERRA (PE)</span>
                <div className="flex gap-1.5">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <span key={i} className="w-2 h-2 rounded-full bg-emerald-500/80 border border-emerald-300" />
                  ))}
                </div>
              </div>
            </div>

            {/* DIN Rails Stack */}
            <div className="space-y-5 relative">
              {Array.from({ length: cfg.rails }).map((_, railIdx) => {
                const railDevices = state.devices.filter((d) => d.railIndex === railIdx);
                const railUsed = audit.railCounts[railIdx] ?? 0;
                const isRailActive = activeRail === railIdx;

                return (
                  <div
                    key={railIdx}
                    onClick={() => setActiveRail(railIdx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropOnRail(railIdx)}
                    className={`relative rounded-lg border p-3 transition-colors ${
                      isRailActive
                        ? 'border-blue-500/70 bg-slate-800/80'
                        : 'border-slate-700 bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-2">
                      <span>TRILHO DIN {railIdx + 1}</span>
                      <span className={railUsed > cfg.perRail ? 'text-red-400 font-bold' : ''}>
                        {railUsed} / {cfg.perRail} mód.
                      </span>
                    </div>

                    {/* Visual Phase Busbar Jumper / Wiring Strip above rail */}
                    {showWiring && !coverClosed && (
                      <div className="h-3 mb-1.5 flex items-center gap-1 px-1">
                        <div className="flex-1 h-1 bg-slate-950 border border-slate-600 rounded-full relative overflow-hidden">
                          <div className="absolute inset-0 bg-gradient-to-r from-slate-800 via-red-700 to-amber-600 opacity-90" />
                        </div>
                        <span className="text-[8px] font-mono text-slate-400">
                          PENTE {state.busbarRatingA}A
                        </span>
                      </div>
                    )}

                    {/* Metallic DIN 35mm Track behind devices */}
                    <div className="relative min-h-[144px] flex items-center gap-1.5 flex-wrap py-1.5 px-1">
                      <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-10 bg-gradient-to-b from-slate-500 via-slate-300 to-slate-500 opacity-35 rounded-sm border-y border-slate-400" />
                      {railDevices.length === 0 ? (
                        <div className="w-full h-28 flex items-center justify-center border border-dashed border-slate-600 rounded text-xs text-slate-500">
                          Arraste ou adicione dispositivos neste trilho
                        </div>
                      ) : (
                        railDevices.map(renderDeviceVisual)
                      )}
                    </div>

                    {/* Bottom color-coded wire harness hint */}
                    {showWiring && !coverClosed && railDevices.length > 0 && (
                      <div className="mt-2 pt-1.5 border-t border-slate-700/70 flex flex-wrap gap-x-3 gap-y-1 text-[9px] font-mono text-slate-400">
                        {railDevices
                          .filter((d) => d.kind !== 'SPACER')
                          .map((d) => (
                            <span key={d.id} className="inline-flex items-center gap-1">
                              <span
                                className="w-2 h-2 rounded-full inline-block"
                                style={{ backgroundColor: PHASE_WIRE_COLOR[d.phase] ?? '#475569' }}
                              />
                              {d.label}: #{d.cableMm2}mm²
                            </span>
                          ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Frosted Smoked Bezel Overlay when cover is closed */}
              {coverClosed && (
                <div className="pointer-events-none absolute inset-0 rounded-xl bg-slate-900/55 border-2 border-slate-500 flex items-center justify-center">
                  <div className="bg-white/95 text-slate-900 px-5 py-3 rounded-lg border border-slate-300 shadow-lg text-center">
                    <p className="text-xs font-semibold">Espelho Frontal Fechado — Grau IP40</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {project.name} · {project.supplyType === 'TRIFASICO' ? '3F' : project.supplyType === 'BIFASICO' ? '2F' : '1F'} {summary.phaseVoltage}/{summary.lineVoltage}V
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Wire Legend */}
            <div className="mt-4 pt-3 border-t border-slate-700 flex flex-wrap items-center gap-4 text-[10px] font-mono text-slate-300">
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-slate-800 border border-slate-500 inline-block" /> Fase R</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-red-700 inline-block" /> Fase S</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-amber-800 inline-block" /> Fase T</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" /> Neutro</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" /> Terra (PE)</span>
            </div>
          </div>

          {/* Printable QDC Identification Labels */}
          <div className="bg-surface border border-line rounded-xl p-4">
            <h4 className="text-xs font-semibold text-ink mb-2.5">
              Etiqueta de Identificação dos Circuitos (Frente do QDC)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {state.devices
                .filter((d) => d.kind !== 'SPACER')
                .map((d) => (
                  <div key={d.id} className="border border-line-strong rounded p-2 text-[10px] bg-surface-muted">
                    <div className="font-mono font-bold text-ink flex justify-between">
                      <span>{d.label}</span>
                      <span>{d.kind === 'DPS' ? `${d.kaRating ?? d.ratingA}kA` : `${d.ratingA}A`}</span>
                    </div>
                    <div className="text-ink-secondary truncate mt-0.5">{d.sublabel || d.kind}</div>
                    <div className="text-[9px] font-mono text-ink-muted">
                      F:{d.phase} · #{d.cableMm2}mm²
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </section>

        {/* Right: Device Inspector & NBR 5410 Audit */}
        <aside className="xl:col-span-3 space-y-4">
          {/* Selected Device Editor */}
          <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <h3 className="text-sm font-semibold text-ink">
                {selected ? `Editar ${selected.label}` : 'Inspetor de Dispositivo'}
              </h3>
              {selected && (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => duplicateDevice(selected)}
                    className="p-1 text-ink-muted hover:text-ink rounded hover:bg-surface-muted"
                    title="Duplicar"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => removeDevice(selected.id)}
                    className="p-1 text-ink-muted hover:text-status-err rounded hover:bg-red-50"
                    title="Remover"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {!selected ? (
              <p className="text-xs text-ink-muted py-4 text-center">
                Clique em qualquer disjuntor, IDR, RCBO ou DPS no quadro para ajustar amperagem, curva, polos, fase e bitola.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => moveDeviceOrder(selected.id, -1)}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 border border-line rounded bg-surface-muted hover:bg-slate-200"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Esq.
                  </button>
                  <button
                    onClick={() => moveDeviceOrder(selected.id, 1)}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 border border-line rounded bg-surface-muted hover:bg-slate-200"
                  >
                    Dir. <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <label className="block">
                  <span className="text-ink-muted block mb-1">Trilho DIN</span>
                  <select
                    value={selected.railIndex}
                    onChange={(e) => moveDeviceRail(selected.id, Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-line rounded bg-surface font-mono"
                  >
                    {Array.from({ length: cfg.rails }).map((_, i) => (
                      <option key={i} value={i}>Trilho {i + 1}</option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label>
                    <span className="text-ink-muted block mb-1">Rótulo</span>
                    <input
                      value={selected.label}
                      onChange={(e) => updateDevice(selected.id, { label: e.target.value.slice(0, 12) })}
                      className="w-full px-2.5 py-1.5 border border-line rounded font-mono"
                    />
                  </label>
                  <label>
                    <span className="text-ink-muted block mb-1">Polos</span>
                    <select
                      value={selected.poles}
                      onChange={(e) => updateDevice(selected.id, { poles: Number(e.target.value) as 1 | 2 | 3 | 4 })}
                      className="w-full px-2.5 py-1.5 border border-line rounded font-mono"
                    >
                      <option value={1}>1P</option>
                      <option value={2}>2P</option>
                      <option value={3}>3P</option>
                      <option value={4}>4P</option>
                    </select>
                  </label>
                </div>

                <label className="block">
                  <span className="text-ink-muted block mb-1">Identificação</span>
                  <input
                    value={selected.sublabel ?? ''}
                    onChange={(e) => updateDevice(selected.id, { sublabel: e.target.value.slice(0, 28) })}
                    className="w-full px-2.5 py-1.5 border border-line rounded"
                  />
                </label>

                {selected.kind !== 'SPACER' && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <label>
                        <span className="text-ink-muted block mb-1">
                          {selected.kind === 'DPS' ? 'Surto (kA)' : 'Corrente (A)'}
                        </span>
                        {selected.kind === 'DPS' ? (
                          <select
                            value={selected.kaRating ?? 20}
                            onChange={(e) =>
                              updateDevice(selected.id, {
                                kaRating: Number(e.target.value),
                                ratingA: Number(e.target.value),
                              })
                            }
                            className="w-full px-2.5 py-1.5 border border-line rounded font-mono"
                          >
                            <option value={20}>20 kA</option>
                            <option value={45}>45 kA</option>
                            <option value={60}>60 kA</option>
                          </select>
                        ) : (
                          <select
                            value={selected.ratingA}
                            onChange={(e) => updateDevice(selected.id, { ratingA: Number(e.target.value) })}
                            className="w-full px-2.5 py-1.5 border border-line rounded font-mono"
                          >
                            {STANDARD_BREAKERS.map((b) => (
                              <option key={b} value={b}>{b} A</option>
                            ))}
                          </select>
                        )}
                      </label>

                      {(selected.kind === 'MCB' || selected.kind === 'MAIN_MCB' || selected.kind === 'RCBO') && (
                        <label>
                          <span className="text-ink-muted block mb-1">Curva</span>
                          <select
                            value={selected.curve ?? 'C'}
                            onChange={(e) => updateDevice(selected.id, { curve: e.target.value as BreakerCurve })}
                            className="w-full px-2.5 py-1.5 border border-line rounded font-mono"
                          >
                            <option value="B">Curva B</option>
                            <option value="C">Curva C</option>
                          </select>
                        </label>
                      )}

                      {(selected.kind === 'IDR' || selected.kind === 'RCBO') && (
                        <label>
                          <span className="text-ink-muted block mb-1">Sensibilidade</span>
                          <select
                            value={selected.sensitivityMa ?? 30}
                            onChange={(e) =>
                              updateDevice(selected.id, { sensitivityMa: Number(e.target.value) as 30 | 300 })
                            }
                            className="w-full px-2.5 py-1.5 border border-line rounded font-mono"
                          >
                            <option value={30}>30 mA</option>
                            <option value={300}>300 mA</option>
                          </select>
                        </label>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label>
                        <span className="text-ink-muted block mb-1">Fase</span>
                        <select
                          value={selected.phase}
                          onChange={(e) => updateDevice(selected.id, { phase: e.target.value as PhaseAssign | 'N' | 'PE' })}
                          className="w-full px-2.5 py-1.5 border border-line rounded font-mono"
                        >
                          <option value="R">R</option>
                          <option value="S">S</option>
                          <option value="T">T</option>
                          <option value="RS">RS</option>
                          <option value="ST">ST</option>
                          <option value="RT">RT</option>
                          <option value="RST">RST</option>
                          <option value="N">Neutro</option>
                          <option value="PE">Terra</option>
                        </select>
                      </label>
                      <label>
                        <span className="text-ink-muted block mb-1">Cabo (mm²)</span>
                        <select
                          value={selected.cableMm2}
                          onChange={(e) => updateDevice(selected.id, { cableMm2: Number(e.target.value) })}
                          className="w-full px-2.5 py-1.5 border border-line rounded font-mono"
                        >
                          {STANDARD_SECTIONS.map((s) => (
                            <option key={s} value={s}>{s} mm²</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="block">
                      <span className="text-ink-muted block mb-1">Vincular a Circuito do Projeto</span>
                      <select
                        value={selected.circuitId ?? ''}
                        onChange={(e) => updateDevice(selected.id, { circuitId: e.target.value || undefined })}
                        className="w-full px-2.5 py-1.5 border border-line rounded text-xs"
                      >
                        <option value="">Sem vínculo direto</option>
                        {project.circuits.map((c) => (
                          <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-ink-muted block mb-1">Preço Unitário (R$)</span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={selected.unitPrice}
                        onChange={(e) => updateDevice(selected.id, { unitPrice: Number(e.target.value) || 0 })}
                        className="w-full px-2.5 py-1.5 border border-line rounded font-mono tabular-nums"
                      />
                    </label>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Real-time Engineering Validation Audit */}
          <div className="bg-surface border border-line rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">Dimensionamento do Quadro</h3>
              <span className="text-[11px] font-mono text-ink-muted">
                {audit.errors} erro(s) · {audit.warns} aviso(s)
              </span>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {audit.checks.map((ch, idx) => (
                <div
                  key={idx}
                  className={`p-2.5 rounded-lg border text-[11px] flex items-start gap-2 ${
                    ch.level === 'ERR'
                      ? 'bg-red-50/70 border-red-200 text-red-900'
                      : ch.level === 'WARN'
                        ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                        : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  }`}
                >
                  {ch.level === 'ERR' ? (
                    <XCircle className="w-3.5 h-3.5 text-status-err shrink-0 mt-0.5" />
                  ) : ch.level === 'WARN' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-status-warn shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-status-ok shrink-0 mt-0.5" />
                  )}
                  <span>{ch.msg}</span>
                </div>
              ))}
            </div>

            <button
              onClick={() => {
                setState((prev) => ({
                  ...prev,
                  devices: prev.devices.map((d) => ({ ...d, isOn: d.kind !== 'SPACER', isTripped: false })),
                }));
                setNotice('Todos os dispositivos do quadro foram rearmados e ligados.');
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-line rounded-lg hover:bg-surface-muted"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Rearmar Todos os Disjuntores
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
