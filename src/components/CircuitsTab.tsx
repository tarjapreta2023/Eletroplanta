import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Edit3,
  Plus,
  Scale,
  Trash2,
  AlertTriangle,
  XCircle,
  X,
} from 'lucide-react';
import { formatNumber, STANDARD_BREAKERS, STANDARD_SECTIONS } from '../engine/nbr5410';
import {
  Circuit,
  CircuitType,
  ElectricalProject,
  InstallationMethod,
  PhaseAssign,
  ProjectCalculationSummary,
  Room,
} from '../engine/types';

interface Props {
  project: ElectricalProject;
  summary: ProjectCalculationSummary;
  onUpdateCircuits: (circuits: Circuit[]) => void;
  onUpdateRooms: (rooms: Room[]) => void;
  onAutoBalance: () => void;
}

const CIRCUIT_TYPE_LABELS: Record<CircuitType, string> = {
  ILUMINACAO: 'Iluminação',
  TUG: 'TUG (Uso Geral)',
  COZINHA: 'Cozinha / Serviço',
  TUE: 'TUE (Uso Específico)',
  CHUVEIRO: 'Chuveiro',
  AR_CONDICIONADO: 'Ar-Condicionado',
  MOTOR: 'Motor / Bomba',
};

const ROOM_KIND_LABELS: Record<Room['kind'], string> = {
  SALA: 'Sala',
  QUARTO: 'Quarto',
  SUITE: 'Suíte',
  COZINHA: 'Cozinha',
  BANHEIRO: 'Banheiro',
  AREA_SERVICO: 'Área de Serviço',
  CORREDOR: 'Corredor',
  EXTERNO: 'Área Externa',
  GARAGEM: 'Garagem',
};

export const CircuitsTab: React.FC<Props> = ({
  project,
  summary,
  onUpdateCircuits,
  onUpdateRooms,
  onAutoBalance,
}) => {
  const [subView, setSubView] = useState<'circuits' | 'rooms'>('circuits');
  const [filterType, setFilterType] = useState<'ALL' | CircuitType>('ALL');
  const [editingCircuit, setEditingCircuit] = useState<Circuit | null>(null);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);

  const availablePhases: PhaseAssign[] =
    project.supplyType === 'MONOFASICO'
      ? ['R']
      : project.supplyType === 'BIFASICO'
        ? ['R', 'S', 'RS']
        : ['R', 'S', 'T', 'RS', 'ST', 'RT', 'RST'];

  const filtered =
    filterType === 'ALL'
      ? summary.circuits
      : summary.circuits.filter((c) => c.circuit.type === filterType);

  const openNewCircuit = () => {
    const nextIdx = project.circuits.length + 1;
    const code = `C${String(nextIdx).padStart(2, '0')}`;
    const defaultRoom = project.rooms[0]?.id ?? '';
    setEditingCircuit({
      id: `c-${Date.now().toString(36)}`,
      code,
      name: 'Novo Circuito',
      roomId: defaultRoom,
      type: 'TUG',
      voltage: project.voltageSystem === '220_380' ? 220 : 127,
      powerVA: 1200,
      powerFactor: 0.9,
      quantity: 4,
      lengthM: 12,
      phase: 'R',
      installationMethod: 'B1',
      groupingCount: 2,
      ambientTempC: project.ambientTempC,
      hasDR: false,
      isWetArea: false,
      demandFactor: 0.75,
      manualSectionMm2: null,
      manualBreakerA: null,
      curve: 'C',
    });
  };

  const saveCircuit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCircuit) return;
    const exists = project.circuits.some((c) => c.id === editingCircuit.id);
    const updated = exists
      ? project.circuits.map((c) => (c.id === editingCircuit.id ? editingCircuit : c))
      : [...project.circuits, editingCircuit];
    onUpdateCircuits(updated);
    setEditingCircuit(null);
  };

  const duplicateCircuit = (c: Circuit) => {
    const nextIdx = project.circuits.length + 1;
    const copy: Circuit = {
      ...c,
      id: `c-${Date.now().toString(36)}`,
      code: `C${String(nextIdx).padStart(2, '0')}`,
      name: `${c.name} (Cópia)`,
    };
    onUpdateCircuits([...project.circuits, copy]);
  };

  const deleteCircuit = (id: string) => {
    onUpdateCircuits(project.circuits.filter((c) => c.id !== id));
  };

  const openNewRoom = () => {
    const lastRoom = project.rooms[project.rooms.length - 1];
    setEditingRoom({
      id: `r-${Date.now().toString(36)}`,
      name: 'Novo Ambiente',
      kind: 'QUARTO',
      areaM2: 12,
      perimeterM: 14,
      x: lastRoom ? lastRoom.x + lastRoom.width : 0,
      z: lastRoom ? lastRoom.z : 0,
      width: 4,
      depth: 3,
      ceilingHeightM: 2.8,
    });
  };

  const saveRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoom) return;
    const autoArea = Number((editingRoom.width * editingRoom.depth).toFixed(1));
    const roomToSave: Room = {
      ...editingRoom,
      areaM2: editingRoom.areaM2 > 0 ? editingRoom.areaM2 : autoArea,
      perimeterM: editingRoom.perimeterM > 0 ? editingRoom.perimeterM : Number((2 * (editingRoom.width + editingRoom.depth)).toFixed(1)),
    };
    const exists = project.rooms.some((r) => r.id === roomToSave.id);
    const updated = exists
      ? project.rooms.map((r) => (r.id === roomToSave.id ? roomToSave : r))
      : [...project.rooms, roomToSave];
    onUpdateRooms(updated);
    setEditingRoom(null);
  };

  const deleteRoom = (id: string) => {
    onUpdateRooms(project.rooms.filter((r) => r.id !== id));
  };

  return (
    <div className="space-y-5">
      {/* Header + Segmented View Switch */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            onClick={() => setSubView('circuits')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subView === 'circuits'
                ? 'bg-white text-ink shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Quadro de Circuitos ({project.circuits.length})
          </button>
          <button
            onClick={() => setSubView('rooms')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subView === 'rooms'
                ? 'bg-white text-ink shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Ambientes NBR 5410 ({project.rooms.length})
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {subView === 'circuits' ? (
            <>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'ALL' | CircuitType)}
                className="px-3 py-2 text-xs bg-surface border border-line rounded-lg text-ink"
              >
                <option value="ALL">Todos os tipos</option>
                {Object.entries(CIRCUIT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              {project.supplyType !== 'MONOFASICO' && (
                <button
                  onClick={onAutoBalance}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-lg hover:bg-surface-muted whitespace-nowrap shrink-0"
                >
                  <Scale className="w-3.5 h-3.5" />
                  Balancear Fases
                </button>
              )}
              <button
                onClick={openNewCircuit}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blueprint rounded-lg hover:bg-blueprint-dark whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar Circuito
              </button>
            </>
          ) : (
            <button
              onClick={openNewRoom}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blueprint rounded-lg hover:bg-blueprint-dark whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Adicionar Ambiente
            </button>
          )}
        </div>
      </div>

      {/* Circuits Schedule Table */}
      {subView === 'circuits' && (
        <div className="bg-surface border border-line rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-surface-muted text-[11px] font-semibold text-ink-muted">
                  <th className="py-3 px-3 whitespace-nowrap">Cód.</th>
                  <th className="py-3 px-3 min-w-[200px]">Descrição / Ambiente</th>
                  <th className="py-3 px-2 whitespace-nowrap">Fase</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Tensão</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Potência</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Ib (A)</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Dist.</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Cabo / PE</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Disjuntor</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">ΔV (%)</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Eletroduto</th>
                  <th className="py-3 px-2 text-center whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {filtered.map((calc) => {
                  const c = calc.circuit;
                  const room = project.rooms.find((r) => r.id === c.roomId);
                  return (
                    <tr key={c.id} className="hover:bg-surface-muted/70 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-semibold text-ink whitespace-nowrap">
                        {c.code}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-ink">{c.name}</div>
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          {CIRCUIT_TYPE_LABELS[c.type]} · {room?.name ?? 'Geral'} · {c.quantity} pt(s) · Mét. {c.installationMethod} {c.hasDR ? '· DR 30mA' : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-mono font-medium text-ink whitespace-nowrap">
                        {c.phase}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                        {c.voltage} V
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                        {c.powerVA} VA
                        <div className="text-[10px] text-ink-muted">{Math.round(calc.powerW)} W</div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                        {formatNumber(calc.ibA, 1)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                        {c.lengthM} m
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                        {calc.chosenSectionMm2} mm²
                        <div className="text-[10px] text-ink-muted">
                          Iz&apos; {formatNumber(calc.izCorrectedA, 1)}A · PE {calc.groundSectionMm2}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                        {calc.poles}P {calc.breakerA}A
                        <div className="text-[10px] text-ink-muted">Curva {c.curve}</div>
                      </td>
                      <td className={`py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap font-medium ${calc.voltageDropOk ? 'text-status-ok' : 'text-status-err'}`}>
                        {formatNumber(calc.voltageDropPct, 2)}%
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                        Ø{calc.conduitNominalMm} mm
                        <div className="text-[10px] text-ink-muted">
                          {calc.conduitInch} · {formatNumber(calc.conduitFillPct, 0)}% ocup.
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        {calc.status === 'OK' ? (
                          <span className="inline-flex items-center gap-1 text-status-ok font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" /> OK
                          </span>
                        ) : calc.status === 'ATENCAO' ? (
                          <span title={calc.alerts.join('\n')} className="inline-flex items-center gap-1 text-status-warn font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" /> Atenção
                          </span>
                        ) : (
                          <span title={calc.alerts.join('\n')} className="inline-flex items-center gap-1 text-status-err font-medium">
                            <XCircle className="w-3.5 h-3.5" /> Crítico
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setEditingCircuit(c)}
                            title="Editar circuito"
                            className="p-1.5 text-ink-muted hover:text-blueprint rounded hover:bg-blue-50"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => duplicateCircuit(c)}
                            title="Duplicar circuito"
                            className="p-1.5 text-ink-muted hover:text-ink rounded hover:bg-slate-100"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => deleteCircuit(c.id)}
                            title="Excluir circuito"
                            className="p-1.5 text-ink-muted hover:text-status-err rounded hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-surface-muted border-t border-line text-xs font-semibold text-ink">
                  <td colSpan={4} className="py-3 px-3">
                    Total Geral ({filtered.length} circuitos exibidos) · Ramal: {summary.mainPoles}P {summary.mainBreakerA}A / {summary.mainSectionMm2} mm²
                  </td>
                  <td className="py-3 px-2 text-right font-mono tabular-nums">
                    {summary.totalInstalledVA.toLocaleString('pt-BR')} VA
                  </td>
                  <td className="py-3 px-2 text-right font-mono tabular-nums">
                    {formatNumber(summary.mainCurrentIbA, 1)}
                  </td>
                  <td colSpan={7} className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary">
                    Demanda: {Math.round(summary.totalDemandVA).toLocaleString('pt-BR')} VA · ΔV máx. total: {formatNumber(summary.totalWorstDropPct, 2)}%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Rooms NBR 5410 minimum loads */}
      {subView === 'rooms' && (
        <div className="bg-surface border border-line rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-surface-muted text-[11px] font-semibold text-ink-muted">
                  <th className="py-3 px-4">Ambiente</th>
                  <th className="py-3 px-3 text-right">Área (m²)</th>
                  <th className="py-3 px-3 text-right">Perímetro (m)</th>
                  <th className="py-3 px-3 text-right">Ilum. Mín. NBR</th>
                  <th className="py-3 px-3 text-right">TUGs Mín. NBR</th>
                  <th className="py-3 px-3 text-right">Dimensões 3D (m)</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {project.rooms.map((room) => {
                  const rec = summary.recommendedRoomLoads.find((x) => x.roomId === room.id);
                  return (
                    <tr key={room.id} className="hover:bg-surface-muted/70">
                      <td className="py-3 px-4">
                        <div className="font-medium text-ink">{room.name}</div>
                        <div className="text-[11px] text-ink-muted">{ROOM_KIND_LABELS[room.kind]} · Pé-direito {room.ceilingHeightM} m</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(room.areaM2, 1)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(room.perimeterM, 1)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-ink">{rec?.minLightingVA ?? 100} VA</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-ink">
                        {rec?.minTugCount ?? 1} pt(s) · {rec?.minTugVA ?? 100} VA
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary">
                        {room.width} × {room.depth} m (x:{room.x}, z:{room.z})
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => setEditingRoom(room)}
                          className="p-1.5 text-ink-muted hover:text-blueprint rounded hover:bg-blue-50 mr-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => deleteRoom(room.id)}
                          className="p-1.5 text-ink-muted hover:text-status-err rounded hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-3 text-[11px] text-ink-muted bg-surface-muted border-t border-line">
            Cálculo automático NBR 5410 (item 9.5.2): iluminação mínima de 100 VA nos primeiros 6 m² + 60 VA por 4 m² inteiros excedentes. TUGs: 1 ponto/3,5 m (cozinha/serviço, 600 VA nos 3 primeiros) ou 1 ponto/5 m (salas/quartos, 100 VA cada).
          </p>
        </div>
      )}

      {/* Circuit Edit Modal */}
      {editingCircuit && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <form
            onSubmit={saveCircuit}
            className="bg-surface border border-line rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-xl"
          >
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-line">
              <h3 className="text-base font-semibold text-ink">
                Configurar Circuito {editingCircuit.code}
              </h3>
              <button type="button" onClick={() => setEditingCircuit(null)} className="p-1 text-ink-muted hover:text-ink">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
              <label>
                <span className="block text-ink-muted mb-1">Código</span>
                <input
                  required
                  value={editingCircuit.code}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, code: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                />
              </label>
              <label className="sm:col-span-2">
                <span className="block text-ink-muted mb-1">Descrição do Circuito</span>
                <input
                  required
                  value={editingCircuit.name}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, name: e.target.value })}
                  className="w-full px-3 py-2 border border-line rounded-lg"
                />
              </label>

              <label>
                <span className="block text-ink-muted mb-1">Tipo</span>
                <select
                  value={editingCircuit.type}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, type: e.target.value as CircuitType })}
                  className="w-full px-3 py-2 border border-line rounded-lg"
                >
                  {Object.entries(CIRCUIT_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Ambiente Principal</span>
                <select
                  value={editingCircuit.roomId}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, roomId: e.target.value })}
                  className="w-full px-3 py-2 border border-line rounded-lg"
                >
                  {project.rooms.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Fase(s)</span>
                <select
                  value={editingCircuit.phase}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, phase: e.target.value as PhaseAssign })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                >
                  {availablePhases.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </label>

              <label>
                <span className="block text-ink-muted mb-1">Tensão (V)</span>
                <select
                  value={editingCircuit.voltage}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, voltage: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                >
                  <option value={127}>127 V</option>
                  <option value={220}>220 V</option>
                  <option value={380}>380 V</option>
                </select>
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Potência (VA)</span>
                <input
                  type="number"
                  min={20}
                  max={50000}
                  required
                  value={editingCircuit.powerVA}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, powerVA: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono tabular-nums"
                />
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Fator de Potência</span>
                <input
                  type="number"
                  step="0.01"
                  min={0.5}
                  max={1}
                  value={editingCircuit.powerFactor}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, powerFactor: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono tabular-nums"
                />
              </label>

              <label>
                <span className="block text-ink-muted mb-1">Qtd. Pontos</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={editingCircuit.quantity}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, quantity: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono tabular-nums"
                />
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Comprimento (m)</span>
                <input
                  type="number"
                  min={1}
                  max={250}
                  value={editingCircuit.lengthM}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, lengthM: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono tabular-nums"
                />
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Fator de Demanda</span>
                <input
                  type="number"
                  step="0.05"
                  min={0.1}
                  max={1}
                  value={editingCircuit.demandFactor}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, demandFactor: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono tabular-nums"
                />
              </label>

              <label>
                <span className="block text-ink-muted mb-1">Método Instalação</span>
                <select
                  value={editingCircuit.installationMethod}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, installationMethod: e.target.value as InstallationMethod })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                >
                  <option value="B1">B1 — Embutido Alvenaria</option>
                  <option value="B2">B2 — Drywall / Madeira</option>
                  <option value="A1">A1 — Isolante</option>
                  <option value="C">C — Aparente</option>
                  <option value="D">D — Enterrado</option>
                </select>
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Circuitos Agrupados</span>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={editingCircuit.groupingCount}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, groupingCount: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono tabular-nums"
                />
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Curva Disjuntor</span>
                <select
                  value={editingCircuit.curve}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, curve: e.target.value as 'B' | 'C' })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                >
                  <option value="B">Curva B (Resistiva/Ilum.)</option>
                  <option value="C">Curva C (Tomadas/Indut.)</option>
                </select>
              </label>

              <label>
                <span className="block text-ink-muted mb-1">Seção Manual (opcional)</span>
                <select
                  value={editingCircuit.manualSectionMm2 ?? ''}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, manualSectionMm2: e.target.value ? Number(e.target.value) : null })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                >
                  <option value="">Automático (NBR 5410)</option>
                  {STANDARD_SECTIONS.map((s) => (
                    <option key={s} value={s}>{s} mm²</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Disjuntor Manual (opc.)</span>
                <select
                  value={editingCircuit.manualBreakerA ?? ''}
                  onChange={(e) => setEditingCircuit({ ...editingCircuit, manualBreakerA: e.target.value ? Number(e.target.value) : null })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                >
                  <option value="">Automático (NBR 5410)</option>
                  {STANDARD_BREAKERS.map((b) => (
                    <option key={b} value={b}>{b} A</option>
                  ))}
                </select>
              </label>
              <div className="flex flex-col justify-end gap-2 pb-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingCircuit.isWetArea}
                    onChange={(e) => setEditingCircuit({ ...editingCircuit, isWetArea: e.target.checked })}
                    className="rounded border-line"
                  />
                  <span>Área molhada</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingCircuit.hasDR}
                    onChange={(e) => setEditingCircuit({ ...editingCircuit, hasDR: e.target.checked })}
                    className="rounded border-line"
                  />
                  <span>Proteção DR 30mA</span>
                </label>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-line flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingCircuit(null)}
                className="px-4 py-2 text-sm text-ink-secondary bg-surface border border-line rounded-lg hover:bg-surface-muted"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-blueprint rounded-lg hover:bg-blueprint-dark"
              >
                Salvar Circuito
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Room Edit Modal */}
      {editingRoom && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <form
            onSubmit={saveRoom}
            className="bg-surface border border-line rounded-xl w-full max-w-lg p-6 shadow-xl"
          >
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-line">
              <h3 className="text-base font-semibold text-ink">Editar Ambiente</h3>
              <button type="button" onClick={() => setEditingRoom(null)} className="p-1 text-ink-muted hover:text-ink">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3.5 text-xs">
              <label className="col-span-2">
                <span className="block text-ink-muted mb-1">Nome do Ambiente</span>
                <input
                  required
                  value={editingRoom.name}
                  onChange={(e) => setEditingRoom({ ...editingRoom, name: e.target.value })}
                  className="w-full px-3 py-2 border border-line rounded-lg"
                />
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Tipo</span>
                <select
                  value={editingRoom.kind}
                  onChange={(e) => setEditingRoom({ ...editingRoom, kind: e.target.value as Room['kind'] })}
                  className="w-full px-3 py-2 border border-line rounded-lg"
                >
                  {Object.entries(ROOM_KIND_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Pé-direito (m)</span>
                <input
                  type="number"
                  step="0.1"
                  value={editingRoom.ceilingHeightM}
                  onChange={(e) => setEditingRoom({ ...editingRoom, ceilingHeightM: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                />
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Largura 3D (m)</span>
                <input
                  type="number"
                  step="0.1"
                  value={editingRoom.width}
                  onChange={(e) => {
                    const w = Number(e.target.value);
                    setEditingRoom({ ...editingRoom, width: w, areaM2: Number((w * editingRoom.depth).toFixed(1)), perimeterM: Number((2 * (w + editingRoom.depth)).toFixed(1)) });
                  }}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                />
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Profundidade 3D (m)</span>
                <input
                  type="number"
                  step="0.1"
                  value={editingRoom.depth}
                  onChange={(e) => {
                    const d = Number(e.target.value);
                    setEditingRoom({ ...editingRoom, depth: d, areaM2: Number((editingRoom.width * d).toFixed(1)), perimeterM: Number((2 * (editingRoom.width + d)).toFixed(1)) });
                  }}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                />
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Posição X (m)</span>
                <input
                  type="number"
                  step="0.5"
                  value={editingRoom.x}
                  onChange={(e) => setEditingRoom({ ...editingRoom, x: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                />
              </label>
              <label>
                <span className="block text-ink-muted mb-1">Posição Z (m)</span>
                <input
                  type="number"
                  step="0.5"
                  value={editingRoom.z}
                  onChange={(e) => setEditingRoom({ ...editingRoom, z: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-line rounded-lg font-mono"
                />
              </label>
            </div>
            <div className="mt-6 pt-4 border-t border-line flex justify-end gap-2">
              <button type="button" onClick={() => setEditingRoom(null)} className="px-4 py-2 text-sm border border-line rounded-lg">
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-blueprint rounded-lg">
                Salvar Ambiente
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
