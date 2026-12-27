import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Power, RotateCcw, Sun, Sunset, Zap } from 'lucide-react';
import {
  calculateVoltageDrop,
  formatBRL,
  formatNumber,
} from '../engine/nbr5410';
import { ElectricalProject, ProjectCalculationSummary } from '../engine/types';

interface Props {
  project: ElectricalProject;
  summary: ProjectCalculationSummary;
  activeLoads: Record<string, number>;
  onChangeLoad: (circuitId: string, ratio: number) => void;
  onApplyScenario: (loads: Record<string, number>) => void;
  onUpdateTariff: (tariff: number) => void;
}

export const LoadSimulatorTab: React.FC<Props> = ({
  project,
  summary,
  activeLoads,
  onChangeLoad,
  onApplyScenario,
  onUpdateTariff,
}) => {
  const applyPreset = (mode: 'morning' | 'summer' | 'peak' | 'max' | 'off') => {
    const next: Record<string, number> = {};
    for (const c of project.circuits) {
      if (mode === 'off') {
        next[c.id] = 0;
      } else if (mode === 'max') {
        next[c.id] = 1;
      } else if (mode === 'morning') {
        if (c.type === 'ILUMINACAO') next[c.id] = 0.25;
        else if (c.type === 'CHUVEIRO') next[c.id] = 0.85;
        else if (c.type === 'COZINHA') next[c.id] = 0.55;
        else if (c.type === 'TUG') next[c.id] = 0.35;
        else next[c.id] = 0.1;
      } else if (mode === 'summer') {
        if (c.type === 'AR_CONDICIONADO') next[c.id] = 1;
        else if (c.type === 'TUG') next[c.id] = 0.45;
        else if (c.type === 'COZINHA') next[c.id] = 0.4;
        else if (c.type === 'ILUMINACAO') next[c.id] = 0.3;
        else next[c.id] = 0.15;
      } else {
        // Peak evening
        if (c.type === 'ILUMINACAO') next[c.id] = 0.9;
        else if (c.type === 'CHUVEIRO') next[c.id] = 1.0;
        else if (c.type === 'AR_CONDICIONADO') next[c.id] = 0.9;
        else if (c.type === 'COZINHA' || c.type === 'TUE') next[c.id] = 0.75;
        else next[c.id] = 0.6;
      }
    }
    onApplyScenario(next);
  };

  const sim = useMemo(() => {
    let totalW = 0;
    let totalVA = 0;
    const phaseI: Record<'R' | 'S' | 'T', number> = { R: 0, S: 0, T: 0 };
    const overloadedCircuits: string[] = [];

    const circuitLive = summary.circuits.map((calc) => {
      const c = calc.circuit;
      const ratio = activeLoads[c.id] ?? 0;
      const liveVA = c.powerVA * ratio;
      const liveW = calc.powerW * ratio;
      const liveI = calc.ibA * ratio;
      const { dropPct } = calculateVoltageDrop(
        liveI,
        c.lengthM,
        c.voltage,
        calc.chosenSectionMm2,
        c.phase === 'RST'
      );

      totalVA += liveVA;
      totalW += liveW;

      const phases = c.phase.split('') as Array<'R' | 'S' | 'T'>;
      const vaPerPhase = liveVA / phases.length;
      for (const p of phases) {
        if (phaseI[p] !== undefined) {
          phaseI[p] += vaPerPhase / summary.phaseVoltage;
        }
      }

      const breakerUtilPct = calc.breakerA > 0 ? (liveI / calc.breakerA) * 100 : 0;
      if (breakerUtilPct > 100) overloadedCircuits.push(c.code);

      return {
        calc,
        ratio,
        liveVA,
        liveW,
        liveI,
        dropPct,
        breakerUtilPct,
      };
    });

    const activePhaseKeys: Array<'R' | 'S' | 'T'> =
      project.supplyType === 'MONOFASICO'
        ? ['R']
        : project.supplyType === 'BIFASICO'
          ? ['R', 'S']
          : ['R', 'S', 'T'];

    const maxPhaseCurrent = Math.max(...activePhaseKeys.map((p) => phaseI[p]), 0);
    const mainUtilPct = summary.mainBreakerA > 0 ? (maxPhaseCurrent / summary.mainBreakerA) * 100 : 0;
    const isMainTripped = mainUtilPct > 100;
    const kwhPerHour = totalW / 1000;
    const estCostHour = kwhPerHour * (project.budget.energyTariffBRL || 0.92);
    // Project monthly if this average lasts 4h equivalent/day
    const estCostMonth = estCostHour * 4 * 30;

    return {
      totalW,
      totalVA,
      phaseI,
      activePhaseKeys,
      maxPhaseCurrent,
      mainUtilPct,
      isMainTripped,
      overloadedCircuits,
      kwhPerHour,
      estCostHour,
      estCostMonth,
      circuitLive,
    };
  }, [project, summary, activeLoads]);

  return (
    <div className="space-y-5">
      {/* Scenario Presets Toolbar */}
      <div className="bg-surface border border-line rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-ink">Simulador de Carga em Tempo Real</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Ajuste os circuitos abaixo para testar simultaneidade, sobrecarga do disjuntor geral e fluxo animado no modelo 3D.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => applyPreset('morning')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-surface border border-line rounded-lg hover:bg-surface-muted whitespace-nowrap shrink-0"
          >
            <Sun className="w-3.5 h-3.5 text-amber-600" /> Manhã
          </button>
          <button
            onClick={() => applyPreset('summer')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-surface border border-line rounded-lg hover:bg-surface-muted whitespace-nowrap shrink-0"
          >
            <Zap className="w-3.5 h-3.5 text-cyan-600" /> Verão (AC)
          </button>
          <button
            onClick={() => applyPreset('peak')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-surface border border-line rounded-lg hover:bg-surface-muted whitespace-nowrap shrink-0"
          >
            <Sunset className="w-3.5 h-3.5 text-orange-600" /> Pico Noturno
          </button>
          <button
            onClick={() => applyPreset('max')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-ink rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            100% Carga
          </button>
          <button
            onClick={() => applyPreset('off')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-surface border border-line rounded-lg hover:bg-surface-muted whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Zerar
          </button>
        </div>
      </div>

      {/* Live Telemetry Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-surface border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Potência Instantânea Ativa</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-ink">
            {formatNumber(sim.totalW / 1000, 2)} <span className="text-sm font-sans font-normal text-ink-muted">kW</span>
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-secondary">
            Aparente: {formatNumber(sim.totalVA / 1000, 2)} kVA
          </p>
        </div>

        <div className={`border rounded-xl p-4 ${sim.isMainTripped ? 'bg-red-50 border-red-300' : 'bg-surface border-line'}`}>
          <p className="text-xs text-ink-muted">Disjuntor Geral ({summary.mainPoles}P {summary.mainBreakerA}A)</p>
          <p className={`mt-1.5 text-2xl font-mono font-semibold tabular-nums ${sim.isMainTripped ? 'text-status-err' : 'text-ink'}`}>
            {formatNumber(sim.mainUtilPct, 0)}%
          </p>
          <p className="mt-1 text-xs flex items-center gap-1 font-medium">
            {sim.isMainTripped ? (
              <span className="text-status-err inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Desarme por sobrecarga
              </span>
            ) : (
              <span className="text-status-ok inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Operação nominal
              </span>
            )}
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Corrente Máxima na Fase</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-ink">
            {formatNumber(sim.maxPhaseCurrent, 1)} <span className="text-sm font-sans font-normal text-ink-muted">A</span>
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-secondary">
            {sim.activePhaseKeys.map((p) => `${p}: ${formatNumber(sim.phaseI[p], 1)}A`).join(' · ')}
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-muted">Custo Energético Estimado</p>
            <label className="text-[10px] text-ink-muted inline-flex items-center gap-1">
              R$/kWh
              <input
                type="number"
                step="0.05"
                min="0.2"
                max="5"
                value={project.budget.energyTariffBRL}
                onChange={(e) => onUpdateTariff(Number(e.target.value) || 0.92)}
                className="w-14 px-1 py-0.5 text-right font-mono border border-line rounded text-ink bg-surface"
              />
            </label>
          </div>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-ink">
            {formatBRL(sim.estCostHour)}<span className="text-xs font-sans font-normal text-ink-muted"> /h</span>
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-secondary">
            Projeção (4h/dia): {formatBRL(sim.estCostMonth)} /mês
          </p>
        </div>
      </div>

      {/* Phase Thermal Load Bars */}
      <div className="bg-surface border border-line rounded-xl p-5 space-y-3.5">
        <h3 className="text-sm font-semibold text-ink">Carregamento Térmico das Fases</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {sim.activePhaseKeys.map((p) => {
            const current = sim.phaseI[p];
            const pct = summary.mainBreakerA > 0 ? Math.min(125, (current / summary.mainBreakerA) * 100) : 0;
            const barColor = pct > 100 ? 'bg-red-600' : pct > 80 ? 'bg-amber-500' : p === 'R' ? 'bg-slate-800' : p === 'S' ? 'bg-red-700' : 'bg-amber-700';
            return (
              <div key={p} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-ink">Fase {p} ({summary.phaseVoltage} V)</span>
                  <span className="font-mono tabular-nums text-ink-secondary">
                    {formatNumber(current, 1)} A / {summary.mainBreakerA} A ({formatNumber(pct, 0)}%)
                  </span>
                </div>
                <div className="h-3 bg-slate-100 border border-line rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${barColor}`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive Per-Circuit Controls */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-line bg-surface-muted flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">Acionamento Individual dos Circuitos</h3>
          <span className="text-xs text-ink-muted">
            {sim.circuitLive.filter((x) => x.ratio > 0).length} de {sim.circuitLive.length} ligados
          </span>
        </div>

        <div className="divide-y divide-line">
          {sim.circuitLive.map(({ calc, ratio, liveW, liveI, dropPct, breakerUtilPct }) => {
            const c = calc.circuit;
            const isOn = ratio > 0.01;
            return (
              <div key={c.id} className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center gap-4">
                <div className="flex items-center gap-3 lg:w-80 shrink-0">
                  <button
                    onClick={() => onChangeLoad(c.id, isOn ? 0 : 1)}
                    className={`p-2 rounded-lg border transition-colors shrink-0 ${
                      isOn
                        ? 'bg-blueprint text-white border-blueprint'
                        : 'bg-surface text-ink-muted border-line hover:text-ink'
                    }`}
                    title={isOn ? 'Desligar circuito' : 'Ligar circuito'}
                  >
                    <Power className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-ink truncate">
                      <span className="font-mono font-semibold mr-1.5">{c.code}</span>
                      {c.name}
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Fase {c.phase} · {c.voltage}V · Disjuntor {calc.breakerA}A · {calc.chosenSectionMm2} mm²
                    </div>
                  </div>
                </div>

                <div className="flex-1 flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={ratio}
                    onChange={(e) => onChangeLoad(c.id, Number(e.target.value))}
                    className="flex-1 accent-blueprint"
                  />
                  <span className="w-12 text-right font-mono text-xs tabular-nums font-medium text-ink">
                    {Math.round(ratio * 100)}%
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-4 text-right text-xs font-mono tabular-nums lg:w-72 shrink-0">
                  <div>
                    <div className="text-ink font-semibold">{Math.round(liveW)} W</div>
                    <div className="text-[10px] text-ink-muted">Potência</div>
                  </div>
                  <div>
                    <div className={breakerUtilPct > 100 ? 'text-status-err font-semibold' : 'text-ink font-semibold'}>
                      {formatNumber(liveI, 1)} A
                    </div>
                    <div className="text-[10px] text-ink-muted">{Math.round(breakerUtilPct)}% disj.</div>
                  </div>
                  <div>
                    <div className={dropPct > project.maxVoltageDropCircuitPct ? 'text-status-err font-semibold' : 'text-status-ok'}>
                      {formatNumber(dropPct, 2)}%
                    </div>
                    <div className="text-[10px] text-ink-muted">ΔV inst.</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
