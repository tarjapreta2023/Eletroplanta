import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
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
  BudgetLineOverride,
  ElectricalProject,
  MaterialItem,
  ProjectCalculationSummary,
} from '../engine/types';

interface Props {
  project: ElectricalProject;
  summary: ProjectCalculationSummary;
  onUpdateBudget: (patch: Partial<ElectricalProject['budget']>) => void;
  onUpdateOverride: (itemId: string, override: BudgetLineOverride) => void;
}

const CAT_LABELS: Record<MaterialItem['category'], string> = {
  CONDUTORES: 'Condutores e Cabos',
  ELETRODUTOS: 'Eletrodutos',
  PROTECAO: 'Proteção e QDC',
  CAIXAS_ACABAMENTOS: 'Caixas e Acabamentos',
  ATERRAMENTO: 'Aterramento',
};

const CAT_COLORS: Record<MaterialItem['category'], string> = {
  CONDUTORES: '#1d4ed8',
  ELETRODUTOS: '#475569',
  PROTECAO: '#b45309',
  CAIXAS_ACABAMENTOS: '#0f766e',
  ATERRAMENTO: '#15803d',
};

export const BudgetMaterialsTab: React.FC<Props> = ({
  project,
  summary,
  onUpdateBudget,
  onUpdateOverride,
}) => {
  const [catFilter, setCatFilter] = useState<'ALL' | MaterialItem['category']>('ALL');

  const bom = useMemo(() => generateBillOfMaterials(project, summary), [project, summary]);

  const totals = useMemo(() => {
    const material = bom.reduce((s, i) => s + i.totalPrice, 0);
    const purchasedTotal = bom.filter((i) => i.purchased).reduce((s, i) => s + i.totalPrice, 0);
    const labor = project.budget.useFixedLabor
      ? project.budget.laborFixedBRL
      : material * (project.budget.laborPercent / 100);
    const subtotal = material + labor;
    const bdi = subtotal * (project.budget.bdiPercent / 100);
    const grandTotal = subtotal + bdi;
    const variance = project.budget.targetBudgetBRL - grandTotal;

    const byCategory = (Object.keys(CAT_LABELS) as MaterialItem['category'][]).map((cat) => ({
      cat,
      name: CAT_LABELS[cat],
      total: Math.round(bom.filter((i) => i.category === cat).reduce((s, i) => s + i.totalPrice, 0)),
    }));

    return { material, purchasedTotal, labor, bdi, grandTotal, variance, byCategory };
  }, [bom, project.budget]);

  const filtered = catFilter === 'ALL' ? bom : bom.filter((i) => i.category === catFilter);

  const exportCsv = () => {
    const header = ['Categoria', 'Descrição', 'Especificação', 'Un', 'Quantidade', 'Preço Unit (R$)', 'Total (R$)', 'Fornecedor', 'Comprado'];
    const rows = bom.map((i) => [
      CAT_LABELS[i.category],
      `"${i.description}"`,
      `"${i.spec}"`,
      i.unit,
      i.quantity.toFixed(1),
      i.unitPrice.toFixed(2),
      i.totalPrice.toFixed(2),
      `"${i.supplier}"`,
      i.purchased ? 'Sim' : 'Não',
    ]);
    const csv = [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `materiais-${project.name.toLowerCase().replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Budget KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-surface border border-line rounded-xl p-5">
          <p className="text-xs text-ink-muted">Materiais (BOM Automática)</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-ink">
            {formatBRL(totals.material)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-secondary">
            {bom.length} itens · Comprado: {formatBRL(totals.purchasedTotal)}
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-5">
          <p className="text-xs text-ink-muted">Mão de Obra & BDI</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-ink">
            {formatBRL(totals.labor + totals.bdi)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-secondary">
            M.O. {formatBRL(totals.labor)} · BDI {formatBRL(totals.bdi)}
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-5">
          <p className="text-xs text-ink-muted">Valor Global do Orçamento</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-blueprint">
            {formatBRL(totals.grandTotal)}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-ink-secondary">
            Meta: {formatBRL(project.budget.targetBudgetBRL)}
          </p>
        </div>

        <div className="bg-surface border border-line rounded-xl p-5">
          <p className="text-xs text-ink-muted">Saldo em Relação à Meta</p>
          <p className={`mt-1.5 text-2xl font-mono font-semibold tabular-nums ${totals.variance >= 0 ? 'text-status-ok' : 'text-status-err'}`}>
            {totals.variance >= 0 ? '+' : ''}{formatBRL(totals.variance)}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            {totals.variance >= 0 ? 'Dentro do orçamento previsto' : 'Acima da meta — revise itens'}
          </p>
        </div>
      </div>

      {/* Parameters + Cost Distribution Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-5 bg-surface border border-line rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-ink">Parâmetros de Orçamento</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <label>
              <span className="block text-ink-muted mb-1">Meta de Orçamento (R$)</span>
              <input
                type="number"
                min={0}
                step={500}
                value={project.budget.targetBudgetBRL}
                onChange={(e) => onUpdateBudget({ targetBudgetBRL: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 border border-line rounded-lg font-mono tabular-nums"
              />
            </label>
            <label>
              <span className="block text-ink-muted mb-1">BDI / Margem / Impostos (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                value={project.budget.bdiPercent}
                onChange={(e) => onUpdateBudget({ bdiPercent: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 border border-line rounded-lg font-mono tabular-nums"
              />
            </label>

            <label className="sm:col-span-2 flex items-center gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={project.budget.useFixedLabor}
                onChange={(e) => onUpdateBudget({ useFixedLabor: e.target.checked })}
                className="rounded border-line"
              />
              <span>Usar valor fixo para mão de obra</span>
            </label>

            {project.budget.useFixedLabor ? (
              <label className="sm:col-span-2">
                <span className="block text-ink-muted mb-1">Mão de Obra Fixa (R$)</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={project.budget.laborFixedBRL}
                  onChange={(e) => onUpdateBudget({ laborFixedBRL: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono tabular-nums"
                />
              </label>
            ) : (
              <label className="sm:col-span-2">
                <span className="block text-ink-muted mb-1">Mão de Obra (% sobre materiais)</span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={project.budget.laborPercent}
                  onChange={(e) => onUpdateBudget({ laborPercent: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono tabular-nums"
                />
              </label>
            )}
          </div>
          <p className="text-[11px] text-ink-muted pt-2 border-t border-line">
            Quantitativos de cabos incluem +15% de reserva técnica para curvas, emendas e terminações no QDC. Edite qualquer preço unitário ou fornecedor diretamente na tabela.
          </p>
        </section>

        <section className="xl:col-span-7 bg-surface border border-line rounded-xl p-5">
          <h2 className="text-base font-semibold text-ink mb-4">Distribuição de Custos por Categoria</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={totals.byCategory} layout="vertical" margin={{ top: 4, right: 24, left: 24, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#64748b', fontSize: 11 }} tickFormatter={(v) => `R$ ${v}`} />
                <YAxis type="category" dataKey="name" width={140} tick={{ fill: '#334155', fontSize: 11 }} />
                <Tooltip
                  formatter={(v: unknown) => [formatBRL(Number(v)), 'Subtotal']}
                  contentStyle={{ backgroundColor: '#fff', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 12 }}
                />
                <Bar dataKey="total" radius={[0, 6, 6, 0]} maxBarSize={28}>
                  {totals.byCategory.map((row) => (
                    <Cell key={row.cat} fill={CAT_COLORS[row.cat]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Bill of Materials Table */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-line bg-surface-muted flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              onClick={() => setCatFilter('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                catFilter === 'ALL' ? 'bg-white text-ink shadow-sm border border-line' : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Todos ({bom.length})
            </button>
            {(Object.keys(CAT_LABELS) as MaterialItem['category'][]).map((cat) => (
              <button
                key={cat}
                onClick={() => setCatFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  catFilter === cat ? 'bg-white text-ink shadow-sm border border-line' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {CAT_LABELS[cat]}
              </button>
            ))}
          </div>

          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line bg-surface-muted/60 text-[11px] font-semibold text-ink-muted">
                <th className="py-2.5 px-3 text-center w-10">Ok</th>
                <th className="py-2.5 px-3 min-w-[230px]">Material / Especificação</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Qtd.</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Unit. (R$)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Subtotal</th>
                <th className="py-2.5 px-3 min-w-[140px]">Fornecedor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-xs">
              {filtered.map((item) => (
                <tr key={item.id} className={`hover:bg-surface-muted/60 ${item.purchased ? 'bg-emerald-50/35' : ''}`}>
                  <td className="py-2.5 px-3 text-center">
                    <input
                      type="checkbox"
                      checked={item.purchased}
                      onChange={(e) =>
                        onUpdateOverride(item.id, {
                          ...project.budget.overrides?.[item.id],
                          purchased: e.target.checked,
                        })
                      }
                      className="rounded border-line accent-status-ok"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <div className={`font-medium ${item.purchased ? 'line-through text-ink-muted' : 'text-ink'}`}>
                      {item.description}
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      {CAT_LABELS[item.category]} · {item.spec}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                    {formatNumber(item.quantity, item.unit === 'un' || item.unit === 'cj' ? 0 : 1)} {item.unit}
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <input
                      type="number"
                      step="0.10"
                      min="0"
                      value={item.unitPrice}
                      onChange={(e) =>
                        onUpdateOverride(item.id, {
                          ...project.budget.overrides?.[item.id],
                          unitPrice: Number(e.target.value) || 0,
                        })
                      }
                      className="w-24 px-2 py-1 text-right font-mono tabular-nums border border-line rounded bg-surface focus:outline-none focus:border-blueprint"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-medium tabular-nums text-ink whitespace-nowrap">
                    {formatBRL(item.totalPrice)}
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      placeholder="Definir loja..."
                      value={item.supplier}
                      onChange={(e) =>
                        onUpdateOverride(item.id, {
                          ...project.budget.overrides?.[item.id],
                          supplier: e.target.value,
                        })
                      }
                      className="w-full px-2 py-1 text-xs border border-line rounded bg-surface focus:outline-none focus:border-blueprint"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
