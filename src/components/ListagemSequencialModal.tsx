import React, { useState } from 'react';
import { useRailway } from '../context/RailwayContext';
import { WagonItem, Locomotive } from '../types';
import {
  X,
  Layers,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  Train,
  Tag,
  AlertTriangle,
  Info,
  Building2,
  Save,
} from 'lucide-react';

interface ListagemSequencialModalProps {
  trainId: string;
  onClose: () => void;
}

export const ListagemSequencialModal: React.FC<ListagemSequencialModalProps> = ({
  trainId,
  onClose,
}) => {
  const { trains, role, updateTrainSequence, giveOkList } = useRailway();

  const train = trains.find((t) => t.id === trainId);

  if (!train) return null;

  const [locomotives, setLocomotives] = useState<Locomotive[]>(train.locomotives || []);
  const [wagons, setWagons] = useState<WagonItem[]>(train.wagons || []);
  const [newLocCode, setNewLocCode] = useState('');
  const [newLocModel, setNewLocModel] = useState('DASH-9');
  const [newLocPos, setNewLocPos] = useState<'CABECEIRA' | 'INTERMEDIARIA' | 'REMOTA'>('CABECEIRA');

  // Insert Caco/Madrinha form
  const [specialWagonNumber, setSpecialWagonNumber] = useState('');
  const [specialPosition, setSpecialPosition] = useState<number>(1);
  const [specialType, setSpecialType] = useState<'CACO' | 'MADRINHA'>('CACO');

  // Batch generator
  const [batchPrefix, setBatchPrefix] = useState('FAD');
  const [batchStart, setBatchStart] = useState(101);
  const [batchCount, setBatchCount] = useState(20);

  // Locomotive handlers
  const handleAddLocomotive = () => {
    if (!newLocCode.trim()) return;
    const newLoc: Locomotive = {
      id: `loc-${Date.now()}`,
      code: newLocCode.toUpperCase().trim(),
      model: newLocModel,
      position: newLocPos,
    };
    setLocomotives([...locomotives, newLoc]);
    setNewLocCode('');
  };

  const handleRemoveLocomotive = (id: string) => {
    setLocomotives(locomotives.filter((l) => l.id !== id));
  };

  // Wagon ordering
  const handleMoveWagon = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= wagons.length) return;

    const copy = [...wagons];
    const temp = copy[index];
    copy[index] = copy[targetIndex];
    copy[targetIndex] = temp;

    // reindex
    const reindexed = copy.map((w, i) => ({ ...w, sequence: i + 1 }));
    setWagons(reindexed);
  };

  const handleRemoveWagon = (id: string) => {
    const filtered = wagons.filter((w) => w.id !== id);
    const reindexed = filtered.map((w, i) => ({ ...w, sequence: i + 1 }));
    setWagons(reindexed);
  };

  // Add Caco or Madrinha
  const handleInsertSpecialWagon = () => {
    const pos = Math.max(1, Math.min(wagons.length + 1, Number(specialPosition)));
    const code =
      specialWagonNumber.trim().toUpperCase() ||
      `${specialType}-${Math.floor(100000 + Math.random() * 900000)}`;

    const newWagon: WagonItem = {
      id: `special-${Date.now()}`,
      sequence: pos,
      wagonNumber: code,
      wagonType: specialType,
      commodity: specialType === 'CACO' ? 'VAZIO (CACO)' : 'MADRINHA DE ACOPLAMENTO',
      nominalWeightKg: specialType === 'CACO' ? 0 : 25000,
      tareKg: 22000,
      isDischarged: false,
      hasDeparted: false,
      inspectionStatus: 'OK',
      inspectionNote: specialType === 'CACO' ? 'Inclusão de Caco' : 'Inclusão de Madrinha',
    };

    const copy = [...wagons];
    copy.splice(pos - 1, 0, newWagon);
    const reindexed = copy.map((w, i) => ({ ...w, sequence: i + 1 }));
    setWagons(reindexed);
    setSpecialWagonNumber('');
  };

  // Batch append
  const handleBatchAppend = () => {
    const count = Number(batchCount);
    if (count <= 0) return;

    const appended: WagonItem[] = [];
    for (let i = 0; i < count; i++) {
      const num = batchStart + i;
      appended.push({
        id: `batch-${Date.now()}-${i}`,
        sequence: wagons.length + i + 1,
        wagonNumber: `${batchPrefix}-${num}`,
        wagonType: 'PADRAO',
        commodity: train.commodity,
        nominalWeightKg: 100000,
        tareKg: 22000,
        isDischarged: false,
        hasDeparted: false,
        inspectionStatus: 'OK',
      });
    }

    const newWagons = [...wagons, ...appended].map((w, i) => ({ ...w, sequence: i + 1 }));
    setWagons(newWagons);
  };

  const handleSave = () => {
    updateTrainSequence(train.id, locomotives, wagons);
    onClose();
  };

  const handleSaveAndApproveBalanca = () => {
    updateTrainSequence(train.id, locomotives, wagons);
    giveOkList(train.id, 'Operador Balança');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-300 rounded w-full max-w-5xl my-6 shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-[#1e293b] px-5 py-3 border-b border-slate-700 flex items-center justify-between text-white">
          <div className="flex items-center gap-3">
            <div className="bg-orange-500 text-white p-2 rounded font-mono font-bold">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-white font-mono tracking-tight">
                  LISTAGEM SEQUENCIAL - TREM {train.trainCode}
                </h3>
                <span className="bg-orange-500/20 text-orange-400 border border-orange-500/40 text-[10px] font-black px-2 py-0.5 rounded font-mono">
                  FIPS / BALANÇA
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Ordene a composição, inclua locomotivas e adicione vagões Cacos ou Madrinha.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Top Train Summary Card */}
          <div className="bg-slate-50 p-3 rounded border border-slate-300 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <span className="text-slate-500 text-[10px] uppercase font-bold block">Ferrovia / Linha</span>
              <span className="text-xs font-black text-slate-800 font-mono">{train.railroad}</span>
            </div>
            <div>
              <span className="text-slate-500 text-[10px] uppercase font-bold block">Terminal</span>
              <span className="text-xs font-black text-orange-600">{train.terminalName}</span>
            </div>
            <div>
              <span className="text-slate-500 text-[10px] uppercase font-bold block">Total de Vagões</span>
              <span className="text-xs font-black text-green-700 font-mono">{wagons.length} vagões</span>
            </div>
            <div>
              <span className="text-slate-500 text-[10px] uppercase font-bold block">Locomotivas</span>
              <span className="text-xs font-black text-sky-700 font-mono">{locomotives.length} unidades</span>
            </div>
          </div>

          {/* Section 1: Locomotives Config */}
          <div className="space-y-2.5 bg-slate-50 p-3 rounded border border-slate-300">
            <h4 className="text-xs font-black text-slate-900 uppercase flex items-center gap-1.5">
              <Train className="w-4 h-4 text-orange-500" />
              1. COMPOSIÇÃO DE LOCOMOTIVAS DE CABEÇALHO / HELPER
            </h4>

            {/* List current locomotives */}
            <div className="flex flex-wrap gap-2">
              {locomotives.length === 0 ? (
                <p className="text-slate-500 italic text-xs">Nenhuma locomotiva inserida.</p>
              ) : (
                locomotives.map((loc) => (
                  <div
                    key={loc.id}
                    className="bg-white border border-slate-300 px-2.5 py-1 rounded flex items-center gap-2 text-slate-800 font-mono"
                  >
                    <span className="font-black text-orange-600">{loc.code}</span>
                    <span className="text-[10px] text-slate-500">({loc.model})</span>
                    <span className="bg-slate-100 border border-slate-300 text-sky-800 font-bold px-1.5 py-0.2 rounded text-[10px]">
                      {loc.position}
                    </span>
                    <button
                      onClick={() => handleRemoveLocomotive(loc.id)}
                      className="text-slate-400 hover:text-red-600 transition-colors ml-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Add locomotive row */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
              <input
                type="text"
                placeholder="Código Locomotiva (ex: BB40-9 #9022)"
                value={newLocCode}
                onChange={(e) => setNewLocCode(e.target.value)}
                className="bg-white border border-slate-300 text-slate-900 px-2.5 py-1 rounded text-xs flex-1 min-w-[180px] focus:outline-none focus:border-orange-500"
              />
              <select
                value={newLocModel}
                onChange={(e) => setNewLocModel(e.target.value)}
                className="bg-white border border-slate-300 text-slate-800 px-2 py-1 rounded text-xs focus:outline-none cursor-pointer font-bold"
              >
                <option value="DASH-9">DASH-9</option>
                <option value="BB40-9">BB40-9</option>
                <option value="AC44i">AC44i</option>
                <option value="ES43BBi">ES43BBi</option>
                <option value="C30-7">C30-7</option>
              </select>
              <select
                value={newLocPos}
                onChange={(e) => setNewLocPos(e.target.value as any)}
                className="bg-white border border-slate-300 text-slate-800 px-2 py-1 rounded text-xs focus:outline-none cursor-pointer font-bold"
              >
                <option value="CABECEIRA">Cabeceira (Líder)</option>
                <option value="INTERMEDIARIA">Intermediária (Helper)</option>
                <option value="REMOTA">Remota (Cauda)</option>
              </select>
              <button
                onClick={handleAddLocomotive}
                className="px-3 py-1 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded text-xs flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar
              </button>
            </div>
          </div>

          {/* Section 2: Special Elements (Cacos & Madrinhas) Insertion */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-slate-50 p-3 rounded border border-slate-300 space-y-2">
              <h4 className="text-xs font-black text-slate-900 uppercase flex items-center gap-1.5">
                <Tag className="w-4 h-4 text-orange-500" />
                2. INSERIR CACO OU MADRINHA
              </h4>
              <p className="text-[11px] text-slate-500">
                FIPS pode inserir vagão vazio (&quot;Caco&quot;) ou vagão adaptador (&quot;Madrinha&quot;) na posição exata da composição.
              </p>

              <div className="space-y-2">
                <div className="flex gap-2">
                  <select
                    value={specialType}
                    onChange={(e) => setSpecialType(e.target.value as any)}
                    className="bg-white border border-slate-300 text-slate-900 px-2 py-1 rounded text-xs focus:outline-none cursor-pointer font-bold"
                  >
                    <option value="CACO">CACO (Vagão Vazio)</option>
                    <option value="MADRINHA">MADRINHA (Acoplamento)</option>
                  </select>

                  <input
                    type="number"
                    min="1"
                    max={wagons.length + 1}
                    value={specialPosition}
                    onChange={(e) => setSpecialPosition(Number(e.target.value))}
                    placeholder="Posição #"
                    className="w-20 bg-white border border-slate-300 text-slate-900 px-2 py-1 rounded text-xs focus:outline-none font-mono font-bold"
                  />
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Identificação do Vagão (ex: FAD-99881)"
                    value={specialWagonNumber}
                    onChange={(e) => setSpecialWagonNumber(e.target.value)}
                    className="flex-1 bg-white border border-slate-300 text-slate-900 px-2.5 py-1 rounded text-xs focus:outline-none font-mono"
                  />
                  <button
                    onClick={handleInsertSpecialWagon}
                    className="px-3 py-1 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded text-xs flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Inserir
                  </button>
                </div>
              </div>
            </div>

            {/* Batch Append */}
            <div className="bg-slate-50 p-3 rounded border border-slate-300 space-y-2">
              <h4 className="text-xs font-black text-slate-900 uppercase flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-sky-600" />
                LOTE DE VAGÕES
              </h4>
              <p className="text-[11px] text-slate-500">
                Gerar lote sequencial rápido de vagões para inclusão no final da composição.
              </p>

              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={batchPrefix}
                  onChange={(e) => setBatchPrefix(e.target.value)}
                  placeholder="Prefixo (FAD)"
                  className="w-20 bg-white border border-slate-300 text-slate-900 px-2 py-1 rounded text-xs font-mono font-bold"
                />
                <input
                  type="number"
                  value={batchStart}
                  onChange={(e) => setBatchStart(Number(e.target.value))}
                  placeholder="Início #"
                  className="w-20 bg-white border border-slate-300 text-slate-900 px-2 py-1 rounded text-xs font-mono font-bold"
                />
                <input
                  type="number"
                  value={batchCount}
                  onChange={(e) => setBatchCount(Number(e.target.value))}
                  placeholder="Qtd"
                  className="w-16 bg-white border border-slate-300 text-slate-900 px-2 py-1 rounded text-xs font-mono font-bold"
                />
                <button
                  onClick={handleBatchAppend}
                  className="px-3 py-1 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded text-xs transition-colors cursor-pointer"
                >
                  + Anexar Lote
                </button>
              </div>
            </div>
          </div>

          {/* Section 3: Wagon Sequence Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black text-slate-900 uppercase flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-orange-500" />
                3. ORDENAÇÃO SEQUENCIAL DOS VAGÕES ({wagons.length} VAGÕES)
              </h4>
              <span className="text-[11px] text-slate-500">
                Ordene os vagões da cabeceira até a cauda do trem
              </span>
            </div>

            <div className="bg-white rounded border border-slate-300 overflow-hidden max-h-[280px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#1e293b] text-slate-200 uppercase text-[10px] tracking-wider sticky top-0 z-10 font-bold">
                  <tr className="border-b border-slate-700">
                    <th className="p-2 text-center w-10">Seq</th>
                    <th className="p-2">Identificação / Prefixo</th>
                    <th className="p-2">Tipo FIPS</th>
                    <th className="p-2">Carga / Mercadoria</th>
                    <th className="p-2">Peso Tabela</th>
                    <th className="p-2 text-center w-24">Mover</th>
                    <th className="p-2 text-right w-14">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
                  {wagons.map((wagon, idx) => (
                    <tr
                      key={wagon.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        wagon.wagonType === 'MADRINHA'
                          ? 'bg-orange-50/70'
                          : wagon.wagonType === 'CACO'
                          ? 'bg-amber-50/70'
                          : ''
                      }`}
                    >
                      <td className="p-2 text-center font-bold text-slate-500">
                        {wagon.sequence}
                      </td>

                      <td className="p-2 font-black text-slate-900">
                        {wagon.wagonNumber}
                      </td>

                      <td className="p-2 font-sans">
                        {wagon.wagonType === 'MADRINHA' ? (
                          <span className="bg-orange-100 text-orange-800 border border-orange-200 px-1.5 py-0.5 rounded font-black text-[10px]">
                            MADRINHA
                          </span>
                        ) : wagon.wagonType === 'CACO' ? (
                          <span className="bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded font-black text-[10px]">
                            CACO (VAZIO)
                          </span>
                        ) : (
                          <span className="text-slate-500 text-[11px]">PADRÃO</span>
                        )}
                      </td>

                      <td className="p-2 text-slate-700 font-sans">{wagon.commodity}</td>

                      <td className="p-2 text-slate-700 font-bold">
                        {wagon.nominalWeightKg ? `${(wagon.nominalWeightKg / 1000).toFixed(0)} t` : '-'}
                      </td>

                      <td className="p-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            disabled={idx === 0}
                            onClick={() => handleMoveWagon(idx, 'up')}
                            className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-200 rounded disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            disabled={idx === wagons.length - 1}
                            onClick={() => handleMoveWagon(idx, 'down')}
                            className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-200 rounded disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      <td className="p-2 text-right">
                        <button
                          onClick={() => handleRemoveWagon(wagon.id)}
                          className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="bg-slate-100 px-5 py-3 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded font-bold text-xs transition-colors cursor-pointer"
          >
            Cancelar
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handleSave}
              className="px-4 py-1.5 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Salvar Listagem FIPS</span>
            </button>

            <button
              onClick={handleSaveAndApproveBalanca}
              className="px-4 py-1.5 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs rounded flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Aprovar OK Listagem (Balança)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
