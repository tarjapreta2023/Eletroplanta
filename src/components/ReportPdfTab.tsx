import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Download, FileJson, FileText, Printer, Upload } from 'lucide-react';
import {
  formatBRL,
  formatNumber,
  generateBillOfMaterials,
} from '../engine/nbr5410';
import { ElectricalProject, ProjectCalculationSummary } from '../engine/types';

interface Props {
  project: ElectricalProject;
  summary: ProjectCalculationSummary;
  onImportProjectJson: (proj: ElectricalProject) => void;
}

export const ReportPdfTab: React.FC<Props> = ({
  project,
  summary,
  onImportProjectJson,
}) => {
  const [generating, setGenerating] = useState(false);
  const [lastMsg, setLastMsg] = useState<string | null>(null);

  const bom = useMemo(() => generateBillOfMaterials(project, summary), [project, summary]);
  const materialTotal = bom.reduce((s, i) => s + i.totalPrice, 0);
  const laborTotal = project.budget.useFixedLabor
    ? project.budget.laborFixedBRL
    : materialTotal * (project.budget.laborPercent / 100);
  const bdiTotal = (materialTotal + laborTotal) * (project.budget.bdiPercent / 100);
  const grandTotal = materialTotal + laborTotal + bdiTotal;

  const generatePdf = async () => {
    setGenerating(true);
    setLastMsg(null);
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();

      // Header Banner
      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, pageW, 34, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('MEMORIAL TÉCNICO — PROJETO ELÉTRICO RESIDENCIAL', 14, 15);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text(`${project.name}  |  ${project.normReference}`, 14, 22);
      doc.text(`Emitido em ${new Date().toLocaleDateString('pt-BR')}  |  EletroPlanta`, 14, 28);

      // Project metadata table
      doc.setTextColor(15, 23, 42);
      autoTable(doc, {
        startY: 42,
        theme: 'grid',
        headStyles: { fillColor: [29, 78, 216], fontSize: 9 },
        bodyStyles: { fontSize: 8.5, cellPadding: 2.5 },
        head: [['Campo', 'Informação', 'Parâmetro Técnico', 'Valor']],
        body: [
          ['Cliente', project.clientName, 'Fornecimento', `${project.supplyType} (${summary.phaseVoltage}/${summary.lineVoltage} V)`],
          ['Endereço', project.address, 'Potência Instalada', `${formatNumber(summary.totalInstalledVA / 1000, 2)} kVA (${Math.round(summary.totalInstalledW)} W)`],
          ['Eng. Responsável', project.engineerName, 'Demanda Calculada', `${formatNumber(summary.totalDemandVA / 1000, 2)} kVA (FD ${formatNumber(summary.demandFactorOverall * 100, 0)}%)`],
          ['CREA / ART', `${project.creaNumber} / ${project.artNumber || '—'}`, 'Disjuntor Geral / Cabo', `${summary.mainPoles}P ${summary.mainBreakerA}A / ${summary.mainSectionMm2} mm² (PE ${summary.mainGroundSectionMm2})`],
          ['Status', project.status.replace('_', ' '), 'Queda de Tensão Máx.', `${formatNumber(summary.totalWorstDropPct, 2)}% (Ramal ${formatNumber(summary.feederDropPct, 2)}%)`],
          ['QDC Recomendado', `${summary.qdcRecommendedSize} módulos DIN`, 'DPS / IDR Geral', `${summary.dpsRating} / ${summary.idrMainRatingA}A 30mA`],
        ],
      });

      // Load Schedule Table
      const afterMetaY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('1. Quadro de Cargas, Condutores, Eletrodutos e Queda de Tensão', 14, afterMetaY);

      autoTable(doc, {
        startY: afterMetaY + 3,
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42], fontSize: 7.5 },
        bodyStyles: { fontSize: 7.2, cellPadding: 1.8 },
        head: [['Cód', 'Descrição', 'Fase', 'V', 'VA', 'Ib(A)', 'Dist(m)', 'Cabo/PE', 'Disj.', 'ΔV(%)', 'Eletrod.', 'DR']],
        body: summary.circuits.map((calc) => [
          calc.circuit.code,
          calc.circuit.name,
          calc.circuit.phase,
          calc.circuit.voltage,
          calc.circuit.powerVA,
          formatNumber(calc.ibA, 1),
          calc.circuit.lengthM,
          `${calc.chosenSectionMm2}/${calc.groundSectionMm2}`,
          `${calc.poles}P ${calc.breakerA}A ${calc.circuit.curve}`,
          formatNumber(calc.voltageDropPct, 2),
          `Ø${calc.conduitNominalMm}`,
          calc.circuit.hasDR ? 'Sim' : 'Não',
        ]),
      });

      // Phase Balance Summary
      const afterCircY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('2. Balanceamento de Fases', 14, afterCircY);

      autoTable(doc, {
        startY: afterCircY + 3,
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], fontSize: 8.5 },
        bodyStyles: { fontSize: 8.5 },
        head: [['Fase', 'Circuitos', 'Potência Demandada (VA)', 'Corrente (A)']],
        body: [
          ...summary.phaseLoads.map((pl) => [
            `Fase ${pl.phase}`,
            pl.circuitCount,
            Math.round(pl.powerVA),
            formatNumber(pl.currentA, 1),
          ]),
          ['Desequilíbrio', '—', '—', `${formatNumber(summary.unbalancePct, 1)}%`],
        ],
      });

      // Page 2: Bill of Materials & Budget
      doc.addPage();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text('3. Lista Automática de Materiais e Orçamento Estimado', 14, 18);

      autoTable(doc, {
        startY: 23,
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42], fontSize: 7.5 },
        bodyStyles: { fontSize: 7.2, cellPadding: 1.8 },
        head: [['Descrição', 'Especificação', 'Qtd.', 'Un.', 'Unit. (R$)', 'Subtotal (R$)']],
        body: bom.map((item) => [
          item.description,
          item.spec,
          formatNumber(item.quantity, item.unit === 'un' || item.unit === 'cj' ? 0 : 1),
          item.unit,
          formatBRL(item.unitPrice),
          formatBRL(item.totalPrice),
        ]),
      });

      const afterBomY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
      autoTable(doc, {
        startY: afterBomY,
        theme: 'grid',
        headStyles: { fillColor: [29, 78, 216], fontSize: 9 },
        bodyStyles: { fontSize: 9 },
        head: [['Resumo Financeiro', 'Valor (R$)']],
        body: [
          ['Subtotal Materiais (inclui +15% reserva técnica nos cabos)', formatBRL(materialTotal)],
          ['Mão de Obra Estimada', formatBRL(laborTotal)],
          [`BDI / Engenharia / Impostos (${project.budget.bdiPercent}%)`, formatBRL(bdiTotal)],
          ['TOTAL GERAL DO PROJETO', formatBRL(grandTotal)],
        ],
      });

      // Technical disclaimer + signature line
      const sigY = Math.min(268, (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24);
      doc.setDrawColor(100, 116, 139);
      doc.line(60, sigY, pageW - 60, sigY);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(`${project.engineerName} — ${project.creaNumber}`, pageW / 2, sigY + 5, { align: 'center' });
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'Documento gerado automaticamente com base na ABNT NBR 5410. Deve ser revisado e assinado pelo engenheiro eletricista responsável antes da execução.',
        pageW / 2,
        sigY + 12,
        { align: 'center' }
      );

      doc.save(`memorial-${project.name.toLowerCase().replace(/\s+/g, '-')}.pdf`);
      setLastMsg('PDF técnico gerado e baixado com sucesso.');
    } catch (err) {
      console.error('PDF generation failed:', err);
      setLastMsg('Não foi possível gerar o PDF. Tente novamente.');
    } finally {
      setGenerating(false);
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `projeto-${project.name.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ElectricalProject;
        if (parsed && Array.isArray(parsed.circuits) && Array.isArray(parsed.rooms)) {
          onImportProjectJson({
            ...parsed,
            id: `proj-${Date.now().toString(36)}`,
          });
          setLastMsg('Backup JSON importado para o seu portfólio.');
        } else {
          setLastMsg('Arquivo JSON inválido.');
        }
      } catch {
        setLastMsg('Erro ao ler arquivo JSON.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      {/* Export Actions Card */}
      <div className="bg-surface border border-line rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">Relatório de Engenharia & Exportação em PDF</h2>
          <p className="text-sm text-ink-secondary mt-1">
            Gere o memorial técnico completo com capa, quadro de cargas NBR 5410, dimensionamento de condutores/eletrodutos, queda de tensão, balanceamento de fases, lista de materiais e orçamento.
          </p>
          {lastMsg && <p className="mt-2 text-xs font-medium text-status-ok">{lastMsg}</p>}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            onClick={generatePdf}
            disabled={generating}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blueprint rounded-lg hover:bg-blueprint-dark disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {generating ? 'Gerando PDF...' : 'Baixar Memorial PDF'}
          </button>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-ink bg-surface border border-line rounded-lg hover:bg-surface-muted whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            Imprimir
          </button>

          <button
            onClick={exportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-ink bg-surface border border-line rounded-lg hover:bg-surface-muted whitespace-nowrap shrink-0"
          >
            <FileJson className="w-4 h-4" />
            Backup JSON
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-ink bg-surface border border-line rounded-lg hover:bg-surface-muted cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-4 h-4" />
            Importar
            <input type="file" accept="application/json" onChange={handleImportJson} className="hidden" />
          </label>
        </div>
      </div>

      {/* Live Print Preview Sheet */}
      <div className="bg-surface border border-line rounded-xl p-8 space-y-6">
        <div className="flex items-start justify-between border-b-2 border-ink pb-4">
          <div>
            <p className="text-xs font-mono text-ink-muted">{project.normReference}</p>
            <h3 className="text-xl font-bold text-ink mt-1">{project.name}</h3>
            <p className="text-xs text-ink-secondary mt-0.5">{project.address}</p>
          </div>
          <div className="text-right text-xs">
            <FileText className="w-6 h-6 text-blueprint ml-auto mb-1" />
            <p className="font-semibold text-ink">{project.engineerName}</p>
            <p className="font-mono text-ink-muted">{project.creaNumber}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div>
            <p className="text-ink-muted">Alimentação</p>
            <p className="font-mono font-semibold text-ink mt-0.5">{project.supplyType} {summary.phaseVoltage}/{summary.lineVoltage}V</p>
          </div>
          <div>
            <p className="text-ink-muted">Demanda Total</p>
            <p className="font-mono font-semibold text-ink mt-0.5">{formatNumber(summary.totalDemandVA / 1000, 2)} kVA</p>
          </div>
          <div>
            <p className="text-ink-muted">Entrada Principal</p>
            <p className="font-mono font-semibold text-ink mt-0.5">{summary.mainPoles}P {summary.mainBreakerA}A · {summary.mainSectionMm2} mm²</p>
          </div>
          <div>
            <p className="text-ink-muted">Orçamento Global</p>
            <p className="font-mono font-semibold text-ink mt-0.5">{formatBRL(grandTotal)}</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-y border-line-strong bg-surface-muted font-semibold text-ink">
                <th className="py-2 px-2">Cód.</th>
                <th className="py-2 px-2">Circuito</th>
                <th className="py-2 px-2">Fase</th>
                <th className="py-2 px-2 text-right">VA</th>
                <th className="py-2 px-2 text-right">Ib (A)</th>
                <th className="py-2 px-2 text-right">Cabo/PE</th>
                <th className="py-2 px-2 text-right">Disjuntor</th>
                <th className="py-2 px-2 text-right">ΔV (%)</th>
                <th className="py-2 px-2 text-right">Eletroduto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line font-mono tabular-nums">
              {summary.circuits.map((c) => (
                <tr key={c.circuit.id}>
                  <td className="py-1.5 px-2 font-semibold">{c.circuit.code}</td>
                  <td className="py-1.5 px-2 font-sans">{c.circuit.name}</td>
                  <td className="py-1.5 px-2">{c.circuit.phase}</td>
                  <td className="py-1.5 px-2 text-right">{c.circuit.powerVA}</td>
                  <td className="py-1.5 px-2 text-right">{formatNumber(c.ibA, 1)}</td>
                  <td className="py-1.5 px-2 text-right">{c.chosenSectionMm2}/{c.groundSectionMm2} mm²</td>
                  <td className="py-1.5 px-2 text-right">{c.poles}P {c.breakerA}A {c.circuit.curve}</td>
                  <td className="py-1.5 px-2 text-right">{formatNumber(c.voltageDropPct, 2)}%</td>
                  <td className="py-1.5 px-2 text-right">Ø{c.conduitNominalMm} mm</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
