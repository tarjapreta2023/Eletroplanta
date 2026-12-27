import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FolderPlus,
  Layers,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatBRL,
  formatNumber,
  generateBillOfMaterials,
} from '../engine/nbr5410';
import {
  AppTab,
  ElectricalProject,
  ProjectCalculationSummary,
  SupplyType,
} from '../engine/types';

interface Props {
  projects: ElectricalProject[];
  activeProject: ElectricalProject;
  summary: ProjectCalculationSummary;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string, supplyType: SupplyType) => void;
  onDeleteProject: (id: string) => void;
  onUpdateProjectMeta: (patch: Partial<ElectricalProject>) => void;
  onNavigateTab: (tab: AppTab) => void;
  onAutoBalance: () => void;
}

const PHASE_COLORS: Record<string, string> = {
  R: '#1e293b',
  S: '#b91c1c',
  T: '#b45309',
};

export const OverviewTab: React.FC<Props> = ({
  projects,
  activeProject,
  summary,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onUpdateProjectMeta,
  onNavigateTab,
  onAutoBalance,
}) => {
  const [newName, setNewName] = useState('');
  const [newSupply, setNewSupply] = useState<SupplyType>('BIFASICO');
  const [showNewForm, setShowNewForm] = useState(false);

  const budgetTotals = useMemo(() => {
    const bom = generateBillOfMaterials(activeProject, summary);
    const material = bom.reduce((s, i) => s + i.totalPrice, 0);
    const labor = activeProject.budget.useFixedLabor
      ? activeProject.budget.laborFixedBRL
      : material * (activeProject.budget.laborPercent / 100);
    const subtotal = material + labor;
    const bdi = subtotal * (activeProject.budget.bdiPercent / 100);
    return { material, labor, bdi, grandTotal: subtotal + bdi };
  }, [activeProject, summary]);

  const phaseChartData = summary.phaseLoads.map((pl) => ({
    name: `Fase ${pl.phase}`,
    phase: pl.phase,
    correnteA: Number(pl.currentA.toFixed(1)),
    potenciaVA: Math.round(pl.powerVA),
    circuitos: pl.circuitCount,
  }));

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreateProject(newName.trim(), newSupply);
    setNewName('');
    setShowNewForm(false);
  };

  const alerts = summary.circuits.flatMap((c) =>
    c.alerts.map((msg) => ({
      code: c.circuit.code,
      name: c.circuit.name,
      status: c.status,
      msg,
    }))
  );

  return (
    <div className="space-y-6">
      {/* Header row with project title and quick actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-line">
        <div>
          <p className="text-xs text-ink-muted mb-1">
            {activeProject.normReference} · {activeProject.supplyType === 'TRIFASICO' ? 'Trifásico' : activeProject.supplyType === 'BIFASICO' ? 'Bifásico' : 'Monofásico'} {activeProject.voltageSystem === '220_380' ? '220/380 V' : '127/220 V'} · {activeProject.address}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            {activeProject.name}
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Cliente: {activeProject.clientName} · Resp. Técnico: {activeProject.engineerName} ({activeProject.creaNumber})
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => onNavigateTab('diagram')}
            className="px-4 py-2 text-sm font-medium text-ink bg-surface border border-line rounded-lg hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0"
          >
            Ver Diagrama Unifilar
          </button>
          <button
            onClick={() => onNavigateTab('view3d')}
            className="px-4 py-2 text-sm font-medium text-white bg-blueprint rounded-lg hover:bg-blueprint-dark transition-colors whitespace-nowrap shrink-0"
          >
            Abrir Modelo 3D
          </button>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface border border-line rounded-xl p-5">
          <p className="text-xs font-medium text-ink-muted">Potência Instalada / Demanda</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-ink">
            {formatNumber(summary.totalInstalledVA / 1000, 2)} <span className="text-sm font-sans font-normal text-ink-muted">kVA</span>
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-secondary">
            Demanda: {formatNumber(summary.totalDemandVA / 1000, 2)} kVA · FD {formatNumber(summary.demandFactorOverall * 100, 0)}%
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-5">
          <p className="text-xs font-medium text-ink-muted">Entrada & Quadro (QDC)</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-ink">
            {summary.mainPoles}P {summary.mainBreakerA}A
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-secondary">
            Cabo {summary.mainSectionMm2} mm² · Eletrod. Ø{summary.mainConduitNominalMm} mm · {summary.qdcRecommendedSize} mód.
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-5">
          <p className="text-xs font-medium text-ink-muted">Queda de Tensão Máxima</p>
          <p className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${summary.totalWorstDropPct > activeProject.maxVoltageDropTotalPct ? 'text-status-err' : 'text-ink'}`}>
            {formatNumber(summary.totalWorstDropPct, 2)}%
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-secondary">
            Ramal {formatNumber(summary.feederDropPct, 2)}% + Circuito {formatNumber(summary.maxCircuitDropPct, 2)}% (lim. {activeProject.maxVoltageDropTotalPct}%)
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-5">
          <p className="text-xs font-medium text-ink-muted">Orçamento Total Estimado</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-ink">
            {formatBRL(budgetTotals.grandTotal)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-secondary">
            Mat. {formatBRL(budgetTotals.material)} · M.O. {formatBRL(budgetTotals.labor)}
          </p>
        </div>
      </div>

      {/* Main 2-column grid: Phase Balancing & Project Portfolio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Phase Balance Chart */}
        <section className="xl:col-span-7 bg-surface border border-line rounded-xl p-5">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Equilíbrio de Cargas por Fase</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Corrente demandada por fase ({summary.phaseVoltage} V) · Desequilíbrio atual:{' '}
                <span className={`font-mono font-medium tabular-nums ${summary.unbalancePct > 15 ? 'text-status-warn' : 'text-status-ok'}`}>
                  {formatNumber(summary.unbalancePct, 1)}%
                </span>
              </p>
            </div>
            {activeProject.supplyType !== 'MONOFASICO' && (
              <button
                onClick={onAutoBalance}
                className="px-3 py-1.5 text-xs font-medium text-blueprint bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
              >
                Auto-Balancear Fases
              </button>
            )}
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={phaseChartData} margin={{ top: 12, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#334155', fontSize: 12 }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} unit=" A" />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                  formatter={(value: unknown, _name: unknown, props: { payload?: { potenciaVA?: number; circuitos?: number } }) => [
                    `${value} A (${props.payload?.potenciaVA ?? 0} VA · ${props.payload?.circuitos ?? 0} circ.)`,
                    'Carga demandada',
                  ]}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="correnteA" radius={[6, 6, 0, 0]} maxBarSize={72}>
                  {phaseChartData.map((entry) => (
                    <Cell key={entry.phase} fill={PHASE_COLORS[entry.phase] ?? '#1d4ed8'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-4 border-t border-line grid grid-cols-3 gap-4">
            {summary.phaseLoads.map((pl) => (
              <div key={pl.phase}>
                <p className="text-xs text-ink-muted">Fase {pl.phase} · {pl.circuitCount} circuitos</p>
                <p className="font-mono text-sm font-semibold tabular-nums text-ink mt-0.5">
                  {formatNumber(pl.currentA, 1)} A · {formatNumber(pl.powerVA / 1000, 2)} kVA
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Compliance Audit */}
        <section className="xl:col-span-5 bg-surface border border-line rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Verificação NBR 5410</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {summary.circuits.length} circuitos avaliados · {summary.totalAlerts} alertas ativos
              </p>
            </div>
            <span className="text-sm font-mono font-semibold tabular-nums text-ink">
              {summary.complianceScore}% conformes
            </span>
          </div>

          <div className="space-y-2.5 flex-1 overflow-y-auto max-h-64 pr-1">
            {alerts.length === 0 ? (
              <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-status-ok shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-emerald-900">Todos os circuitos em conformidade</p>
                  <p className="text-xs text-emerald-800 mt-1">
                    Capacidade de condução, proteção por disjuntor, queda de tensão, ocupação de eletrodutos e DR em áreas molhadas atendem à NBR 5410.
                  </p>
                </div>
              </div>
            ) : (
              alerts.map((a, i) => (
                <div
                  key={`${a.code}-${i}`}
                  className={`p-3 rounded-lg border flex items-start gap-2.5 text-xs ${
                    a.status === 'CRITICO'
                      ? 'bg-red-50/70 border-red-200 text-red-900'
                      : 'bg-amber-50/70 border-amber-200 text-amber-900'
                  }`}
                >
                  {a.status === 'CRITICO' ? (
                    <XCircle className="w-4 h-4 text-status-err shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-status-warn shrink-0 mt-0.5" />
                  )}
                  <div>
                    <span className="font-mono font-semibold">{a.code}</span> — {a.name}
                    <p className="mt-0.5 opacity-90">{a.msg}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-line flex items-center justify-between">
            <span className="text-xs text-ink-muted">DPS: {summary.dpsRating} · IDR: {summary.idrMainRatingA}A 30mA</span>
            <button
              onClick={() => onNavigateTab('circuits')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blueprint hover:underline whitespace-nowrap shrink-0"
            >
              Revisar circuitos
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      </div>

      {/* Multi-project manager & Metadata editing */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-surface border border-line rounded-xl p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-ink-muted" />
              <h2 className="text-base font-semibold text-ink">Portfólio de Projetos ({projects.length})</h2>
            </div>
            <button
              onClick={() => setShowNewForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-ink rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Novo Projeto
            </button>
          </div>

          {showNewForm && (
            <form onSubmit={handleCreate} className="mb-4 p-4 bg-surface-muted border border-line rounded-lg flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                placeholder="Nome da residência / projeto..."
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                className="flex-1 px-3 py-2 text-sm bg-surface border border-line rounded-lg focus:outline-none focus:ring-2 focus:ring-blueprint/30 focus:border-blueprint"
              />
              <select
                value={newSupply}
                onChange={(e) => setNewSupply(e.target.value as SupplyType)}
                className="px-3 py-2 text-sm bg-surface border border-line rounded-lg"
              >
                <option value="MONOFASICO">Monofásico</option>
                <option value="BIFASICO">Bifásico</option>
                <option value="TRIFASICO">Trifásico</option>
              </select>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-blueprint rounded-lg hover:bg-blueprint-dark whitespace-nowrap shrink-0"
              >
                Criar
              </button>
            </form>
          )}

          <div className="divide-y divide-line">
            {projects.map((p) => {
              const isSelected = p.id === activeProject.id;
              return (
                <div
                  key={p.id}
                  onClick={() => onSelectProject(p.id)}
                  className={`py-3.5 px-3 -mx-3 rounded-lg cursor-pointer flex items-center justify-between gap-4 transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-surface-muted'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-semibold truncate ${isSelected ? 'text-blueprint' : 'text-ink'}`}>
                        {p.name}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5 truncate">
                      {p.clientName} · {p.supplyType === 'TRIFASICO' ? 'Trifásico' : p.supplyType === 'BIFASICO' ? 'Bifásico' : 'Monofásico'} · {p.circuits.length} circuitos · {p.rooms.length} ambientes · Status: {p.status.replace('_', ' ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono tabular-nums text-ink-secondary">
                      {formatNumber(p.circuits.reduce((s, c) => s + c.powerVA, 0) / 1000, 1)} kVA
                    </span>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteProject(p.id);
                        }}
                        title="Excluir projeto"
                        className="p-1.5 text-ink-muted hover:text-status-err rounded-md hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Editable Project Metadata & Supply Params */}
        <section className="xl:col-span-5 bg-surface border border-line rounded-xl p-5">
          <h2 className="text-base font-semibold text-ink mb-4">Dados Técnicos e ART</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
            <label className="sm:col-span-2">
              <span className="block text-xs text-ink-muted mb-1">Nome do Projeto</span>
              <input
                value={activeProject.name}
                onChange={(e) => onUpdateProjectMeta({ name: e.target.value })}
                className="w-full px-3 py-1.5 border border-line rounded-lg bg-surface text-ink focus:outline-none focus:border-blueprint"
              />
            </label>
            <label>
              <span className="block text-xs text-ink-muted mb-1">Cliente</span>
              <input
                value={activeProject.clientName}
                onChange={(e) => onUpdateProjectMeta({ clientName: e.target.value })}
                className="w-full px-3 py-1.5 border border-line rounded-lg bg-surface text-ink"
              />
            </label>
            <label>
              <span className="block text-xs text-ink-muted mb-1">Status</span>
              <select
                value={activeProject.status}
                onChange={(e) => onUpdateProjectMeta({ status: e.target.value as ElectricalProject['status'] })}
                className="w-full px-3 py-1.5 border border-line rounded-lg bg-surface text-ink"
              >
                <option value="RASCUNHO">Rascunho</option>
                <option value="EM_REVISAO">Em Revisão</option>
                <option value="APROVADO">Aprovado</option>
                <option value="EXECUTADO">Executado</option>
              </select>
            </label>
            <label>
              <span className="block text-xs text-ink-muted mb-1">Engenheiro Responsável</span>
              <input
                value={activeProject.engineerName}
                onChange={(e) => onUpdateProjectMeta({ engineerName: e.target.value })}
                className="w-full px-3 py-1.5 border border-line rounded-lg bg-surface text-ink"
              />
            </label>
            <label>
              <span className="block text-xs text-ink-muted mb-1">CREA / ART</span>
              <input
                value={activeProject.creaNumber}
                onChange={(e) => onUpdateProjectMeta({ creaNumber: e.target.value })}
                className="w-full px-3 py-1.5 border border-line rounded-lg bg-surface text-ink font-mono text-xs"
              />
            </label>
            <label>
              <span className="block text-xs text-ink-muted mb-1">Fornecimento</span>
              <select
                value={activeProject.supplyType}
                onChange={(e) => onUpdateProjectMeta({ supplyType: e.target.value as SupplyType })}
                className="w-full px-3 py-1.5 border border-line rounded-lg bg-surface text-ink"
              >
                <option value="MONOFASICO">Monofásico (F+N+PE)</option>
                <option value="BIFASICO">Bifásico (2F+N+PE)</option>
                <option value="TRIFASICO">Trifásico (3F+N+PE)</option>
              </select>
            </label>
            <label>
              <span className="block text-xs text-ink-muted mb-1">Sistema de Tensão</span>
              <select
                value={activeProject.voltageSystem}
                onChange={(e) => onUpdateProjectMeta({ voltageSystem: e.target.value as ElectricalProject['voltageSystem'] })}
                className="w-full px-3 py-1.5 border border-line rounded-lg bg-surface text-ink"
              >
                <option value="127_220">127 / 220 V</option>
                <option value="220_380">220 / 380 V</option>
              </select>
            </label>
            <label>
              <span className="block text-xs text-ink-muted mb-1">Ramal Principal (m)</span>
              <input
                type="number"
                min={1}
                max={200}
                value={activeProject.feederLengthM}
                onChange={(e) => onUpdateProjectMeta({ feederLengthM: Number(e.target.value) || 1 })}
                className="w-full px-3 py-1.5 border border-line rounded-lg bg-surface text-ink font-mono tabular-nums"
              />
            </label>
            <label>
              <span className="block text-xs text-ink-muted mb-1">Temp. Ambiente (°C)</span>
              <input
                type="number"
                min={10}
                max={55}
                value={activeProject.ambientTempC}
                onChange={(e) => onUpdateProjectMeta({ ambientTempC: Number(e.target.value) || 30 })}
                className="w-full px-3 py-1.5 border border-line rounded-lg bg-surface text-ink font-mono tabular-nums"
              />
            </label>
          </div>
        </section>
      </div>
    </div>
  );
};
