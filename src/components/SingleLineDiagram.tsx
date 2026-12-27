import React, { useRef, useState } from 'react';
import { Download, Minus, Plus, RotateCcw, Sun, Moon } from 'lucide-react';
import { formatNumber } from '../engine/nbr5410';
import { CalculatedCircuit, ElectricalProject, ProjectCalculationSummary } from '../engine/types';

interface Props {
  project: ElectricalProject;
  summary: ProjectCalculationSummary;
}

export const SingleLineDiagram: React.FC<Props> = ({ project, summary }) => {
  const [zoom, setZoom] = useState(1);
  const [blueprintDark, setBlueprintDark] = useState(false);
  const [selected, setSelected] = useState<CalculatedCircuit | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const rowHeight = 68;
  const headerHeight = 148;
  const footerHeight = 96;
  const width = 1080;
  const height = headerHeight + Math.max(summary.circuits.length, 1) * rowHeight + footerHeight;

  const busX = 335;
  const feederStartX = 64;
  const busTopY = headerHeight - 16;
  const busBottomY = headerHeight + Math.max(summary.circuits.length - 1, 0) * rowHeight + 28;

  const strokeMain = blueprintDark ? '#e2e8f0' : '#0f172a';
  const strokeSub = blueprintDark ? '#94a3b8' : '#475569';
  const strokeAccent = blueprintDark ? '#60a5fa' : '#1d4ed8';
  const strokeWarn = '#d97706';
  const strokeErr = '#dc2626';
  const strokeGround = '#16a34a';
  const textMain = blueprintDark ? '#f8fafc' : '#0f172a';
  const textMuted = blueprintDark ? '#94a3b8' : '#64748b';
  const panelFill = blueprintDark ? '#111c32' : '#f8fafc';
  const bgFill = blueprintDark ? '#0b1220' : '#fafbfc';

  const downloadSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgRef.current);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diagrama-unifilar-${project.name.toLowerCase().replace(/\s+/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface border border-line rounded-xl px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Diagrama Unifilar Automático</h2>
          <p className="text-xs text-ink-muted">
            QDC {summary.qdcRecommendedSize} módulos · Padrão {project.supplyType} {summary.phaseVoltage}/{summary.lineVoltage} V · Clique em um circuito para inspecionar
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center border border-line rounded-lg overflow-hidden bg-surface">
            <button onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))))} className="p-2 hover:bg-surface-muted" title="Reduzir">
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-2.5 text-xs font-mono tabular-nums text-ink border-x border-line">
              {Math.round(zoom * 100)}%
            </span>
            <button onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(1))))} className="p-2 hover:bg-surface-muted" title="Ampliar">
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => setZoom(1)} className="p-2 hover:bg-surface-muted border-l border-line" title="Resetar zoom">
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={() => setBlueprintDark((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line rounded-lg bg-surface hover:bg-surface-muted whitespace-nowrap shrink-0"
          >
            {blueprintDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {blueprintDark ? 'Papel Técnico' : 'Blueprint Escuro'}
          </button>

          <button
            onClick={downloadSvg}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blueprint rounded-lg hover:bg-blueprint-dark whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar SVG
          </button>
        </div>
      </div>

      {/* Canvas + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div
          className={`${selected ? 'xl:col-span-9' : 'xl:col-span-12'} border border-line rounded-xl overflow-auto max-h-[680px] ${
            blueprintDark ? 'drafting-grid-dark' : 'drafting-grid'
          }`}
        >
          <div style={{ width: `${width * zoom}px`, minWidth: '100%' }} className="p-4">
            <svg
              ref={svgRef}
              id="unifilar-svg-diagram"
              xmlns="http://www.w3.org/2000/svg"
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto block"
              style={{ fontFamily: "'IBM Plex Mono', monospace", backgroundColor: bgFill }}
            >
              {/* Outer technical sheet border */}
              <rect x="14" y="14" width={width - 28} height={height - 28} fill="none" stroke={strokeSub} strokeWidth="1.2" opacity="0.5" />

              {/* Title block top */}
              <text x="36" y="44" fill={textMain} fontSize="14" fontWeight="600">
                DIAGRAMA UNIFILAR — {project.name.toUpperCase()}
              </text>
              <text x="36" y="62" fill={textMuted} fontSize="10.5">
                {project.normReference}  |  Demanda: {formatNumber(summary.totalDemandVA / 1000, 2)} kVA  |  Instalada: {formatNumber(summary.totalInstalledVA / 1000, 2)} kVA  |  ΔV Total: {formatNumber(summary.totalWorstDropPct, 2)}%
              </text>

              {/* QDC Enclosure dashed boundary */}
              <rect
                x="212"
                y="98"
                width="315"
                height={busBottomY - 82}
                rx="4"
                fill={panelFill}
                fillOpacity="0.45"
                stroke={strokeAccent}
                strokeWidth="1.4"
                strokeDasharray="6 4"
              />
              <text x="224" y="116" fill={strokeAccent} fontSize="10.5" fontWeight="600">
                QDC ({summary.qdcRecommendedSize} MÓD. DIN)
              </text>

              {/* Concessionária / Medidor / Feeder */}
              <line x1={feederStartX} y1={170} x2={busX} y2={170} stroke={strokeMain} strokeWidth="2.5" />
              {/* Meter symbol (circle with kWh) */}
              <circle cx="96" cy="170" r="24" fill={bgFill} stroke={strokeMain} strokeWidth="2" />
              <text x="96" y="174" textAnchor="middle" fill={textMain} fontSize="10.5" fontWeight="600">kWh</text>
              <text x="96" y="138" textAnchor="middle" fill={textMuted} fontSize="9.5">MEDIDOR</text>
              <text x="96" y="210" textAnchor="middle" fill={textMuted} fontSize="9">{project.supplyType}</text>

              {/* Feeder wire notation ticks */}
              <g transform="translate(152, 170)">
                <line x1="-10" y1="8" x2="2" y2="-8" stroke={strokeMain} strokeWidth="1.4" />
                <line x1="-3" y1="8" x2="9" y2="-8" stroke={strokeMain} strokeWidth="1.4" />
                {summary.mainPoles >= 2 && (
                  <line x1="4" y1="8" x2="16" y2="-8" stroke={strokeMain} strokeWidth="1.4" />
                )}
                {summary.mainPoles === 3 && (
                  <line x1="11" y1="8" x2="23" y2="-8" stroke={strokeMain} strokeWidth="1.4" />
                )}
                {/* Neutral L-tick */}
                <path d="M 18 8 L 28 -8 L 32 -8" fill="none" stroke={strokeAccent} strokeWidth="1.3" />
                {/* PE T-tick */}
                <path d="M 26 8 L 36 -8 M 32 -8 L 40 -8" fill="none" stroke={strokeGround} strokeWidth="1.3" />
                <text x="12" y="-16" textAnchor="middle" fill={textMain} fontSize="9">
                  {summary.mainSectionMm2}mm²
                </text>
                <text x="12" y="22" textAnchor="middle" fill={textMuted} fontSize="8.5">
                  Ø{summary.mainConduitNominalMm}mm · {project.feederLengthM}m
                </text>
              </g>

              {/* Main Breaker Symbol */}
              <g transform="translate(248, 170)">
                <rect x="-14" y="-10" width="28" height="20" fill={bgFill} stroke={strokeMain} strokeWidth="1.8" />
                <path d="M -8 6 Q 0 -14 8 6" fill="none" stroke={strokeMain} strokeWidth="1.6" />
                <text x="0" y="-17" textAnchor="middle" fill={textMain} fontSize="9.5" fontWeight="600">
                  DG {summary.mainPoles}P {summary.mainBreakerA}A
                </text>
                <text x="0" y="23" textAnchor="middle" fill={textMuted} fontSize="8.5">
                  Curva C
                </text>
              </g>

              {/* IDR Symbol */}
              <g transform="translate(298, 170)">
                <circle cx="0" cy="0" r="10" fill={bgFill} stroke={strokeAccent} strokeWidth="1.6" />
                <text x="0" y="3.5" textAnchor="middle" fill={strokeAccent} fontSize="8" fontWeight="600">DR</text>
                <text x="0" y="-17" textAnchor="middle" fill={strokeAccent} fontSize="8.5">
                  {summary.idrMainRatingA}A
                </text>
                <text x="0" y="23" textAnchor="middle" fill={textMuted} fontSize="8">30mA</text>
              </g>

              {/* DPS branch off main bus */}
              <g transform={`translate(${busX}, ${busTopY + 12})`}>
                <line x1="0" y1="0" x2="-46" y2="0" stroke={strokeWarn} strokeWidth="1.4" />
                <rect x="-78" y="-9" width="32" height="18" fill={bgFill} stroke={strokeWarn} strokeWidth="1.4" />
                <text x="-62" y="3" textAnchor="middle" fill={strokeWarn} fontSize="8" fontWeight="600">DPS</text>
                <line x1="-78" y1="0" x2="-92" y2="0" stroke={strokeGround} strokeWidth="1.3" />
                {/* Ground symbol */}
                <line x1="-92" y1="-8" x2="-92" y2="8" stroke={strokeGround} strokeWidth="1.5" />
                <line x1="-96" y1="-5" x2="-96" y2="5" stroke={strokeGround} strokeWidth="1.5" />
                <line x1="-100" y1="-2" x2="-100" y2="2" stroke={strokeGround} strokeWidth="1.5" />
              </g>

              {/* Main Vertical Busbar */}
              <line x1={busX} y1={busTopY} x2={busX} y2={busBottomY} stroke={strokeMain} strokeWidth="4" />
              <text x={busX + 12} y={busTopY + 6} fill={textMain} fontSize="9.5" fontWeight="600">
                BARRAMENTO {project.supplyType === 'TRIFASICO' ? 'R/S/T' : project.supplyType === 'BIFASICO' ? 'R/S' : 'R'} + N + PE
              </text>

              {/* Circuit branches */}
              {summary.circuits.map((calc, idx) => {
                const c = calc.circuit;
                const y = headerHeight + idx * rowHeight + 24;
                const isSelected = selected?.circuit.id === c.id;
                const branchColor =
                  calc.status === 'CRITICO'
                    ? strokeErr
                    : calc.status === 'ATENCAO'
                      ? strokeWarn
                      : strokeMain;

                return (
                  <g
                    key={c.id}
                    onClick={() => setSelected(calc)}
                    style={{ cursor: 'pointer' }}
                  >
                    {/* Hover/selection highlight strip */}
                    <rect
                      x={busX + 4}
                      y={y - 26}
                      width={width - busX - 42}
                      height="52"
                      rx="4"
                      fill={isSelected ? (blueprintDark ? 'rgba(59,130,246,0.22)' : 'rgba(29,78,216,0.08)') : 'transparent'}
                      stroke={isSelected ? strokeAccent : 'transparent'}
                      strokeWidth="1"
                    />

                    {/* Horizontal branch line */}
                    <line x1={busX} y1={y} x2={720} y2={y} stroke={branchColor} strokeWidth={isSelected ? '2.2' : '1.5'} />

                    {/* Breaker symbol */}
                    <g transform={`translate(415, ${y})`}>
                      <rect x="-12" y="-8" width="24" height="16" fill={bgFill} stroke={branchColor} strokeWidth="1.5" />
                      <path d="M -6 5 Q 0 -10 6 5" fill="none" stroke={branchColor} strokeWidth="1.4" />
                      <text x="0" y="-12" textAnchor="middle" fill={textMain} fontSize="9.5" fontWeight="600">
                        {calc.poles}P {calc.breakerA}A {c.curve}
                      </text>
                      <text x="0" y="19" textAnchor="middle" fill={textMuted} fontSize="8">
                        Fase {c.phase}{c.hasDR ? ' · DR' : ''}
                      </text>
                    </g>

                    {/* Conductor & conduit notation */}
                    <g transform={`translate(565, ${y})`}>
                      {/* Phase tick */}
                      <line x1="-12" y1="6" x2="-4" y2="-6" stroke={branchColor} strokeWidth="1.2" />
                      {/* Neutral tick */}
                      <path d="M -2 6 L 6 -6 L 9 -6" fill="none" stroke={strokeAccent} strokeWidth="1.2" />
                      {/* Ground tick */}
                      <path d="M 8 6 L 16 -6 M 13 -6 L 19 -6" fill="none" stroke={strokeGround} strokeWidth="1.2" />
                      <text x="4" y="-11" textAnchor="middle" fill={textMain} fontSize="9">
                        #{calc.chosenSectionMm2}mm² (PE {calc.groundSectionMm2})
                      </text>
                      <text x="4" y="19" textAnchor="middle" fill={textMuted} fontSize="8.5">
                        Ø{calc.conduitNominalMm}mm · {c.lengthM}m · ΔV {formatNumber(calc.voltageDropPct, 2)}%
                      </text>
                    </g>

                    {/* Circuit Code Circle */}
                    <circle cx="728" cy={y} r="15" fill={bgFill} stroke={strokeAccent} strokeWidth="1.6" />
                    <text x="728" y={y + 3.5} textAnchor="middle" fill={strokeAccent} fontSize="9.5" fontWeight="600">
                      {c.code}
                    </text>

                    {/* Load description */}
                    <text x="754" y={y - 4} fill={textMain} fontSize="10.5" fontWeight="600">
                      {c.name.slice(0, 38)}
                    </text>
                    <text x="754" y={y + 12} fill={textMuted} fontSize="9">
                      {c.powerVA} VA ({Math.round(calc.powerW)} W) · {c.voltage}V · Ib {formatNumber(calc.ibA, 1)}A · {c.quantity} pt(s)
                    </text>
                  </g>
                );
              })}

              {/* Legend / Carimbo Footer */}
              <g transform={`translate(36, ${height - 76})`}>
                <line x1="0" y1="0" x2={width - 72} y2="0" stroke={strokeSub} strokeWidth="1" opacity="0.5" />
                <text x="0" y="20" fill={textMuted} fontSize="9.5">
                  LEGENDA:  / Fase   ┐ Neutro   ┬ Terra (PE)   DG Disjuntor Geral   DR Diferencial Residual 30mA   DPS Protetor de Surtos Classe II
                </text>
                <text x="0" y="38" fill={textMain} fontSize="9.5" fontWeight="600">
                  RESP. TÉCNICO: {project.engineerName} ({project.creaNumber})  |  CLIENTE: {project.clientName}  |  PROJETO: {project.name}
                </text>
              </g>
            </svg>
          </div>
        </div>

        {/* Selected Circuit Inspector Panel */}
        {selected && (
          <aside className="xl:col-span-3 bg-surface border border-line rounded-xl p-5 space-y-4 h-fit">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-line">
              <div>
                <p className="font-mono text-xs font-semibold text-blueprint">{selected.circuit.code}</p>
                <h3 className="text-sm font-semibold text-ink mt-0.5">{selected.circuit.name}</h3>
              </div>
              <button onClick={() => setSelected(null)} className="text-xs text-ink-muted hover:text-ink">
                Fechar
              </button>
            </div>

            <dl className="space-y-2 text-xs">
              <div className="flex justify-between"><dt className="text-ink-muted">Corrente Projeto (Ib)</dt><dd className="font-mono tabular-nums font-medium">{formatNumber(selected.ibA, 2)} A</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Ampacidade Corr. (Iz&apos;)</dt><dd className="font-mono tabular-nums font-medium">{formatNumber(selected.izCorrectedA, 1)} A</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Fatores FCT / FCA</dt><dd className="font-mono tabular-nums">{selected.fct} / {selected.fca}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Condutor / Terra</dt><dd className="font-mono tabular-nums font-medium">{selected.chosenSectionMm2} / {selected.groundSectionMm2} mm²</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Disjuntor DIN</dt><dd className="font-mono tabular-nums font-medium">{selected.poles}P {selected.breakerA}A ({selected.circuit.curve})</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Queda de Tensão</dt><dd className={`font-mono tabular-nums font-medium ${selected.voltageDropOk ? 'text-status-ok' : 'text-status-err'}`}>{formatNumber(selected.voltageDropV, 2)} V ({formatNumber(selected.voltageDropPct, 2)}%)</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Eletroduto</dt><dd className="font-mono tabular-nums">Ø{selected.conduitNominalMm} mm ({selected.conduitInch})</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Ocupação</dt><dd className="font-mono tabular-nums">{formatNumber(selected.conduitFillPct, 0)}% / máx {selected.conduitMaxFillPct}%</dd></div>
            </dl>

            <div className="pt-3 border-t border-line">
              <p className="text-[11px] font-medium text-ink-muted mb-1.5">Condutores no Eletroduto</p>
              <ul className="space-y-1 text-xs text-ink-secondary">
                {selected.wireColorLabels.map((lbl, i) => (
                  <li key={i}>{lbl}</li>
                ))}
              </ul>
            </div>

            {selected.alerts.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                {selected.alerts.map((a, i) => <p key={i}>• {a}</p>)}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
