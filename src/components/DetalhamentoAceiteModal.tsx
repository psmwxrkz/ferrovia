import React, { useState, useEffect } from 'react';
import { X, Plus, Trash2, CheckCircle, FileSpreadsheet, Database, AlertTriangle, Lock } from 'lucide-react';
import { TrainAcceptanceLot, RailwayShiftTrainItem, TerminalUnit } from '../types';
import { DeleteConfirmButton } from './DeleteConfirmButton';
import { formatTimeHHMM, normalizeTimeHHMM, formatDateBR } from '../utils/formatters';
import { buildAndSaveAcceptanceLotsWorkbook } from '../utils/exportAcceptanceExcel';
import {
  findOriginNameByCNPJ,
  findCNPJByOriginName,
  getStoredCnpjOriginList,
  formatCNPJ,
  CnpjOriginItem,
} from '../utils/cnpjDataSource';
import { CnpjDataSourceModal } from './CnpjDataSourceModal';
import { useRailway } from '../context/RailwayContext';

interface DetalhamentoAceiteModalProps {
  isOpen: boolean;
  onClose: () => void;
  acceptanceLots: TrainAcceptanceLot[];
  onChangeLots?: (lots: TrainAcceptanceLot[]) => void;
  acceptedTrains?: RailwayShiftTrainItem[];
  readOnly?: boolean;
  reportTitle?: string;
  defaultDate?: string;
  tegTrainProduct?: 'SOJA' | 'MILHO';
  teagTrainProduct?: 'SOJA' | 'MILHO' | 'AÇÚCAR';
}

export const DetalhamentoAceiteModal: React.FC<DetalhamentoAceiteModalProps> = ({
  isOpen,
  onClose,
  acceptanceLots,
  onChangeLots,
  acceptedTrains = [],
  readOnly = false,
  reportTitle,
  defaultDate,
  tegTrainProduct,
  teagTrainProduct,
}) => {
  const { clientOptions, trains } = useRailway();
  const [activeTerminal, setActiveTerminal] = useState<TerminalUnit>('TEG');
  const [isCnpjModalOpen, setIsCnpjModalOpen] = useState(false);
  const [storedCnpjList, setStoredCnpjList] = useState<CnpjOriginItem[]>([]);

  // Busca o horário de aceite autoritativo do Comparativo para o prefixo do trem
  const getComparativeAcceptanceInfo = (trainCode?: string) => {
    const codeUpper = (trainCode || '').trim().toUpperCase();
    if (!codeUpper) return { time: '', isLocked: false };
    const matchedTrain = (trains || []).find(
      (t) => !t.archivedFromDeletedReport && (t.trainCode || '').trim().toUpperCase() === codeUpper
    );
    const time = matchedTrain?.acceptanceTime?.trim() || '';
    const isAcceptedTrain = Boolean(
      matchedTrain &&
        (matchedTrain.trainStatus === 'EM_DESCARGA' ||
          matchedTrain.trainStatus === 'CONCLUIDO' ||
          matchedTrain.shiftDocStatus === 'ACEITE' ||
          Boolean(time))
    );
    return {
      time,
      isLocked: Boolean(isAcceptedTrain && time),
    };
  };

  useEffect(() => {
    const loadList = () => setStoredCnpjList(getStoredCnpjOriginList());
    loadList();

    window.addEventListener('railway_cnpj_datasource_updated', loadList);
    return () => {
      window.removeEventListener('railway_cnpj_datasource_updated', loadList);
    };
  }, []);

  // Garante que todo lote tenha o produto preenchido e formatado corretamente de acordo com o terminal e dados do trem
  useEffect(() => {
    if (readOnly || !onChangeLots || !isOpen) return;

    let hasChange = false;
    const sanitizedLots = acceptanceLots.map((lot) => {
      const term = lot.terminalUnit || activeTerminal || 'TEG';
      let currentProd = (lot.product || '').trim().toUpperCase();

      if (!currentProd) {
        if (term === 'TEAG') {
          currentProd = teagTrainProduct === 'MILHO' ? 'MILHO EM GRÃOS' : teagTrainProduct === 'SOJA' ? 'SOJA EM GRÃOS' : 'AÇÚCAR VHP';
        } else {
          currentProd = tegTrainProduct === 'MILHO' ? 'MILHO EM GRÃOS' : 'SOJA EM GRÃOS';
        }
        hasChange = true;
      } else {
        if (currentProd.includes('MILHO') && currentProd !== 'MILHO EM GRÃOS') {
          currentProd = 'MILHO EM GRÃOS';
          hasChange = true;
        } else if ((currentProd.includes('AÇÚCAR') || currentProd.includes('ACUCAR') || currentProd.includes('VHP')) && currentProd !== 'AÇÚCAR VHP') {
          currentProd = 'AÇÚCAR VHP';
          hasChange = true;
        } else if (currentProd.includes('SOJA') && currentProd !== 'SOJA EM GRÃOS') {
          currentProd = 'SOJA EM GRÃOS';
          hasChange = true;
        }
      }

      let currentRailroad = (lot.railroad || '').trim().toUpperCase();
      if (!currentRailroad && lot.trainCode) {
        const matched = acceptedTrains.find(
          (t) => (t.trainCode || '').trim().toUpperCase() === lot.trainCode.trim().toUpperCase()
        );
        if (matched?.railroad?.trim()) {
          currentRailroad = matched.railroad.trim().toUpperCase();
          hasChange = true;
        }
      }

      const comparativeInfo = getComparativeAcceptanceInfo(lot.trainCode);
      const syncedAcceptanceTime =
        comparativeInfo.isLocked && comparativeInfo.time
          ? comparativeInfo.time
          : lot.acceptanceTime;

      if (
        lot.product !== currentProd ||
        (currentRailroad && lot.railroad !== currentRailroad) ||
        syncedAcceptanceTime !== lot.acceptanceTime
      ) {
        hasChange = true;
        return {
          ...lot,
          product: currentProd,
          railroad: currentRailroad || lot.railroad,
          acceptanceTime: syncedAcceptanceTime,
        };
      }
      return lot;
    });

    if (hasChange) {
      onChangeLots(sanitizedLots);
    }
  }, [isOpen, acceptanceLots, readOnly, onChangeLots, activeTerminal, tegTrainProduct, teagTrainProduct, acceptedTrains, trains]);

  if (!isOpen) return null;

  const handleAddLot = (terminal: TerminalUnit = activeTerminal) => {
    if (readOnly || !onChangeLots) return;

    const matchedTrain = acceptedTrains.find((t) => t.terminalUnit === terminal) || acceptedTrains[0];
    const defaultCode = matchedTrain?.trainCode || '';
    const defaultRailroad = matchedTrain?.railroad ? matchedTrain.railroad.toUpperCase() : '';

    let defaultProd = terminal === 'TEG' ? 'SOJA EM GRÃOS' : 'AÇÚCAR VHP';
    if (terminal === 'TEG' && tegTrainProduct) {
      if (tegTrainProduct === 'MILHO') defaultProd = 'MILHO EM GRÃOS';
      else if (tegTrainProduct === 'SOJA') defaultProd = 'SOJA EM GRÃOS';
    } else if (terminal === 'TEAG' && teagTrainProduct) {
      if (teagTrainProduct === 'AÇÚCAR') defaultProd = 'AÇÚCAR VHP';
      else if (teagTrainProduct === 'MILHO') defaultProd = 'MILHO EM GRÃOS';
      else if (teagTrainProduct === 'SOJA') defaultProd = 'SOJA EM GRÃOS';
    } else if (matchedTrain?.commodity) {
      const cUpper = matchedTrain.commodity.toUpperCase();
      if (cUpper.includes('MILHO')) defaultProd = 'MILHO EM GRÃOS';
      else if (cUpper.includes('AÇÚCAR') || cUpper.includes('ACUCAR')) defaultProd = 'AÇÚCAR VHP';
      else if (cUpper.includes('SOJA')) defaultProd = 'SOJA EM GRÃOS';
      else defaultProd = cUpper;
    }

    const comparativeInfo = getComparativeAcceptanceInfo(defaultCode);
    const defaultAcceptanceTime = comparativeInfo.time || matchedTrain?.dockingTime || '';

    const newLot: TrainAcceptanceLot = {
      id: `lot-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      terminalUnit: terminal,
      trainCode: defaultCode.toUpperCase(),
      date: defaultDate || new Date().toLocaleDateString('pt-BR'),
      wagonsCount: 0,
      product: defaultProd,
      acceptanceTime: defaultAcceptanceTime,
      railroad: defaultRailroad,
      client: '',
      cnpjTransbordo: '',
      originName: '',
    };

    onChangeLots([...acceptanceLots, newLot]);
  };

  const handleUpdateLot = (lotId: string, field: keyof TrainAcceptanceLot, value: any) => {
    if (readOnly || !onChangeLots) return;

    const updated = acceptanceLots.map((lot) => {
      if (lot.id === lotId) {
        if (field === 'acceptanceTime') {
          const comparativeInfo = getComparativeAcceptanceInfo(lot.trainCode);
          if (comparativeInfo.isLocked) {
            return { ...lot, acceptanceTime: comparativeInfo.time };
          }
        }

        let finalValue = value;
        if (field === 'cnpjTransbordo' && typeof value === 'string') {
          finalValue = formatCNPJ(value);
          const matchedOrigin = findOriginNameByCNPJ(finalValue);
          if (matchedOrigin) {
            return { ...lot, cnpjTransbordo: finalValue, originName: matchedOrigin };
          }
        } else if (field === 'originName' && typeof value === 'string') {
          const upperVal = value.toUpperCase();
          const matchedCnpj = findCNPJByOriginName(upperVal);
          if (matchedCnpj) {
            return { ...lot, originName: upperVal, cnpjTransbordo: matchedCnpj };
          }
          return { ...lot, originName: upperVal };
        } else if (field === 'trainCode' && typeof value === 'string') {
          const upperCode = value.toUpperCase();
          const matchedTrain = acceptedTrains.find(
            (t) => (t.trainCode || '').trim().toUpperCase() === upperCode.trim()
          );
          const comparativeInfo = getComparativeAcceptanceInfo(upperCode);
          return {
            ...lot,
            trainCode: upperCode,
            railroad: !lot.railroad && matchedTrain?.railroad ? matchedTrain.railroad.toUpperCase() : lot.railroad,
            acceptanceTime: comparativeInfo.isLocked ? comparativeInfo.time : lot.acceptanceTime,
          };
        } else if (
          (field === 'product' || field === 'railroad' || field === 'client') &&
          typeof value === 'string'
        ) {
          finalValue = value.toUpperCase();
        }
        return { ...lot, [field]: finalValue };
      }
      return lot;
    });

    onChangeLots(updated);
  };

  const handleRemoveLot = (lotId: string) => {
    if (readOnly || !onChangeLots) return;
    onChangeLots(acceptanceLots.filter((l) => l.id !== lotId));
  };

  // Filter lots by active terminal tab (fallback to TEG if terminalUnit is missing)
  const filteredLots = acceptanceLots.filter((l) => (l.terminalUnit || 'TEG') === activeTerminal);

  const tegCount = acceptanceLots.filter((l) => (l.terminalUnit || 'TEG') === 'TEG').length;
  const teagCount = acceptanceLots.filter((l) => l.terminalUnit === 'TEAG').length;

  const isTEG = activeTerminal === 'TEG';

  const handleExportModalExcel = () => {
    if (acceptanceLots.length === 0) {
      alert('Não há dados para baixar');
      return;
    }
    buildAndSaveAcceptanceLotsWorkbook(
      acceptanceLots,
      `Detalhamento_Aceite_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const pendingLotsCount = acceptanceLots.filter((lot) => {
    return (
      !lot.date?.trim() ||
      !lot.wagonsCount ||
      Number(lot.wagonsCount) <= 0 ||
      !lot.product?.trim() ||
      !lot.acceptanceTime?.trim() ||
      !lot.trainCode?.trim() ||
      !lot.railroad?.trim() ||
      !lot.client?.trim() ||
      !lot.cnpjTransbordo?.trim() ||
      !lot.originName?.trim()
    );
  }).length;

  const pendingRailroadCount = acceptanceLots.filter((lot) => !lot.railroad?.trim()).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto animate-fadeIn">
      <div className="bg-white border border-slate-300 rounded-lg w-full max-w-6xl my-4 shadow-xl overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Minimalist Header */}
        <div className="bg-slate-900 px-4 py-2.5 flex items-center justify-between text-white">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-black font-mono tracking-wide uppercase text-slate-100">
              DETALHAMENTO DE ACEITE DOS TRENS
            </h3>
            {reportTitle && (
              <span className="text-[11px] text-slate-400 font-mono hidden sm:inline">
                ({reportTitle})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsCnpjModalOpen(true)}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-xs font-bold rounded uppercase flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-700 shadow-2xs"
              title="Gerenciar banco de dados de CNPJs e Nomes de Origem"
            >
              <Database className="w-3.5 h-3.5 text-orange-400" />
              <span className="hidden sm:inline">FONTE DE DADOS</span>
            </button>

            <button
              type="button"
              onClick={handleExportModalExcel}
              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-mono font-bold text-xs rounded uppercase flex items-center gap-1.5 transition-colors cursor-pointer border border-emerald-400 shadow-2xs"
              title="Baixar planilha Excel com este detalhamento de aceite"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-200" />
              <span>BAIXAR PLANILHA</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white rounded transition-colors cursor-pointer ml-1"
              title="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Terminal Selector Tabs Bar */}
        <div className="bg-slate-100 border-b border-slate-300 px-4 py-2 flex items-center justify-between gap-3">
          {/* Terminal Tabs */}
          <div className="flex items-center gap-1.5 bg-slate-200 p-1 rounded-md border border-slate-300">
            <button
              type="button"
              onClick={() => setActiveTerminal('TEG')}
              className={`px-3 py-1 rounded font-mono font-black text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
                isTEG
                  ? 'bg-orange-600 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-300/70'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isTEG ? 'bg-white' : 'bg-orange-500'}`}></span>
              <span>TERMINAL TEG</span>
              <span className={`px-1.5 py-0.2 text-[10px] rounded ${isTEG ? 'bg-orange-700 text-white' : 'bg-slate-300 text-slate-800'}`}>
                {tegCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTerminal('TEAG')}
              className={`px-3 py-1 rounded font-mono font-black text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
                !isTEG
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-300/70'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${!isTEG ? 'bg-white' : 'bg-sky-500'}`}></span>
              <span>TERMINAL TEAG</span>
              <span className={`px-1.5 py-0.2 text-[10px] rounded ${!isTEG ? 'bg-sky-700 text-white' : 'bg-slate-300 text-slate-800'}`}>
                {teagCount}
              </span>
            </button>
          </div>

          {/* Add Row Button */}
          {!readOnly && onChangeLots && (
            <button
              type="button"
              onClick={() => handleAddLot(activeTerminal)}
              className={`px-3 py-1.5 text-white rounded text-xs font-bold font-mono flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs uppercase ${
                isTEG ? 'bg-orange-600 hover:bg-orange-700' : 'bg-sky-600 hover:bg-sky-700'
              }`}
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span>ADICIONAR LINHA ({activeTerminal})</span>
            </button>
          )}
        </div>

        {/* Pure Input Table Area */}
        <div className="p-3 overflow-y-auto flex-1 bg-white">
          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-left border-collapse text-xs font-sans">
              <thead>
                <tr className="bg-slate-800 text-white font-mono text-[10px] uppercase border-b border-slate-700 divide-x divide-slate-700">
                  <th className="p-1.5 font-black text-center w-28">DATA</th>
                  <th className="p-1.5 font-black text-center w-20">QTDE VAGÕES</th>
                  <th className="p-1.5 font-black text-center w-28">PRODUTO</th>
                  <th className="p-1.5 font-black text-center w-20">HORA ACEITE</th>
                  <th className="p-1.5 font-black text-center w-24">PREFIXO TREM</th>
                  <th className="p-1.5 font-black text-center w-24">
                    <span>FERROVIA</span>
                  </th>
                  <th className="p-1.5 font-black text-center">CLIENTE</th>
                  <th className="p-1.5 font-black text-center w-36">CNPJ TRANSBORDO</th>
                  <th className="p-1.5 font-black text-center">NOME DA ORIGEM</th>
                  {!readOnly && <th className="p-1.5 font-black text-center w-8"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredLots.length === 0 ? (
                  <tr>
                    <td colSpan={readOnly ? 9 : 10} className="p-6 text-center text-slate-400 italic">
                      Nenhum trem aceite no terminal {activeTerminal}.
                      {!readOnly && ''}
                    </td>
                  </tr>
                ) : (
                  filteredLots.map((lot) => (
                    <tr
                      key={lot.id}
                      className={`divide-x divide-slate-200 transition-colors ${
                        isTEG ? 'hover:bg-orange-50/50' : 'hover:bg-sky-50/50'
                      }`}
                    >
                      {/* DATA */}
                      <td className="p-1">
                        {readOnly ? (
                          <div className="px-1.5 py-1 font-mono font-bold text-center text-slate-800">{formatDateBR(lot.date)}</div>
                        ) : (
                          <input
                            type="text"
                            value={lot.date || ''}
                            onChange={(e) => handleUpdateLot(lot.id, 'date', formatDateBR(e.target.value))}
                            placeholder="DD/MM/AAAA"
                            maxLength={10}
                            inputMode="numeric"
                            className="w-full bg-white border border-slate-300 font-mono text-[11px] px-1.5 py-1 rounded text-slate-900 focus:outline-none focus:border-slate-500 text-center font-bold"
                          />
                        )}
                      </td>

                      {/* QTDE VAGÕES */}
                      <td className="p-1">
                        {readOnly ? (
                          <div className="px-1.5 py-1 font-mono font-black text-center text-slate-900">{lot.wagonsCount}</div>
                        ) : (
                          <input
                            type="number"
                            min="1"
                            value={lot.wagonsCount || ''}
                            onChange={(e) => handleUpdateLot(lot.id, 'wagonsCount', Number(e.target.value))}
                            placeholder=""
                            className="w-full bg-white border border-slate-300 font-mono text-xs px-1.5 py-1 rounded text-slate-900 font-black focus:outline-none text-center"
                          />
                        )}
                      </td>

                      {/* PRODUTO */}
                      <td className="p-1">
                        {(() => {
                          const lotTerm = lot.terminalUnit || activeTerminal || 'TEG';
                          const defaultProd =
                            lotTerm === 'TEAG'
                              ? teagTrainProduct === 'MILHO'
                                ? 'MILHO EM GRÃOS'
                                : teagTrainProduct === 'SOJA'
                                ? 'SOJA EM GRÃOS'
                                : 'AÇÚCAR VHP'
                              : tegTrainProduct === 'MILHO'
                              ? 'MILHO EM GRÃOS'
                              : 'SOJA EM GRÃOS';
                          const currentVal =
                            lot.product && lot.product.trim()
                              ? lot.product.trim().toUpperCase()
                              : defaultProd;

                          return readOnly ? (
                            <div className="px-1.5 py-1 font-bold text-slate-800 uppercase text-[11px]">{currentVal}</div>
                          ) : (
                            <select
                              value={currentVal}
                              onChange={(e) => handleUpdateLot(lot.id, 'product', e.target.value.toUpperCase())}
                              className="w-full bg-white border border-slate-300 font-bold px-1.5 py-1 rounded text-slate-900 focus:outline-none text-xs uppercase cursor-pointer"
                            >
                              <option value="SOJA EM GRÃOS">SOJA EM GRÃOS</option>
                              <option value="MILHO EM GRÃOS">MILHO EM GRÃOS</option>
                              <option value="AÇÚCAR VHP">AÇÚCAR VHP</option>
                              {currentVal &&
                                !['SOJA EM GRÃOS', 'MILHO EM GRÃOS', 'AÇÚCAR VHP'].includes(currentVal) && (
                                  <option value={currentVal}>{currentVal}</option>
                                )}
                            </select>
                          );
                        })()}
                      </td>

                      {/* HORA DE ACEITE */}
                      <td className="p-1 relative">
                        {(() => {
                          const comparativeInfo = getComparativeAcceptanceInfo(lot.trainCode);
                          const displayTime = comparativeInfo.isLocked
                            ? comparativeInfo.time
                            : lot.acceptanceTime || '';

                          if (readOnly) {
                            return (
                              <div className="px-1.5 py-1 font-mono font-bold text-center text-slate-800">
                                {displayTime}
                              </div>
                            );
                          }

                          if (comparativeInfo.isLocked) {
                            return (
                              <div
                                className="relative"
                                title="Horário sincronizado com o Comparativo. Para alterar, edite diretamente no Comparativo do trem."
                              >
                                <input
                                  type="text"
                                  value={displayTime}
                                  readOnly
                                  disabled
                                  className="w-full bg-emerald-50/80 border border-emerald-300 font-mono text-[11px] pl-5 pr-1.5 py-1 rounded text-emerald-950 focus:outline-none text-center font-bold cursor-not-allowed"
                                />
                                <Lock className="w-2.5 h-2.5 text-emerald-800 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                              </div>
                            );
                          }

                          return (
                            <input
                              type="text"
                              value={displayTime}
                              onChange={(e) => handleUpdateLot(lot.id, 'acceptanceTime', formatTimeHHMM(e.target.value))}
                              onBlur={(e) => handleUpdateLot(lot.id, 'acceptanceTime', normalizeTimeHHMM(e.target.value))}
                              placeholder="HH:MM"
                              maxLength={5}
                              inputMode="numeric"
                              className="w-full bg-white border border-slate-300 font-mono text-[11px] px-1.5 py-1 rounded text-slate-900 focus:outline-none text-center font-bold"
                            />
                          );
                        })()}
                      </td>

                      {/* PREFIXO DO TREM */}
                      <td className="p-1">
                        {readOnly ? (
                          <div
                            className={`px-1.5 py-1 font-mono font-black text-center text-[11px] rounded border ${
                              isTEG ? 'bg-orange-50 text-orange-950 border-orange-200' : 'bg-sky-50 text-sky-950 border-sky-200'
                            }`}
                          >
                            {lot.trainCode}
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={lot.trainCode || ''}
                            onChange={(e) => handleUpdateLot(lot.id, 'trainCode', e.target.value)}
                            placeholder=""
                            className={`w-full font-mono font-black px-1.5 py-1 rounded text-center text-xs focus:outline-none uppercase ${
                              isTEG ? 'bg-orange-50 border border-orange-300 text-orange-950' : 'bg-sky-50 border border-sky-300 text-sky-950'
                            }`}
                          />
                        )}
                      </td>

                      {/* FERROVIA DO TREM */}
                      <td className="p-1">
                        {readOnly ? (
                          <div className="px-1.5 py-1 font-bold text-slate-800 uppercase text-[11px] text-center">
                            {lot.railroad || '-'}
                          </div>
                        ) : (
                          <input
                            type="text"
                            list="railroads-list"
                            value={lot.railroad || ''}
                            onChange={(e) => handleUpdateLot(lot.id, 'railroad', e.target.value)}
                            placeholder=""
                            className={`w-full font-bold px-1.5 py-1 rounded text-xs uppercase text-center focus:outline-none transition-all ${
                              !lot.railroad || !lot.railroad.trim()
                                ? 'w-full bg-white border border-slate-300 font-mono text-[11px] px-1.5 py-1 rounded text-slate-900 focus:outline-none text-center font-bold'
                                : 'bg-white border border-slate-300 text-slate-900 focus:border-slate-500'
                            }`}
                          />
                        )}
                      </td>

                      {/* CLIENTE */}
                      <td className="p-1">
                        {readOnly ? (
                          <div className="px-1.5 py-1 font-bold text-slate-800 uppercase text-[11px]">{lot.client || '-'}</div>
                        ) : (
                          <select
                            value={lot.client || ''}
                            onChange={(e) => handleUpdateLot(lot.id, 'client', e.target.value)}
                            className="w-full bg-white border border-slate-300 font-bold px-1.5 py-1 rounded text-slate-900 focus:outline-none text-xs uppercase cursor-pointer"
                          >
                            <option value="">SELECIONE...</option>
                            {(() => {
                              const term = ((lot.terminal || activeTerminal) === 'TEAG' ? 'TEAG' : 'TEG') as 'TEG' | 'TEAG';
                              const list = clientOptions?.[term] || [];
                              return (
                                <>
                                  {list.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                  {lot.client && !list.includes(lot.client) && (
                                    <option value={lot.client}>{lot.client}</option>
                                  )}
                                </>
                              );
                            })()}
                          </select>
                        )}
                      </td>

                      {/* CNPJ TRANSBORDO */}
                      <td className="p-1">
                        {readOnly ? (
                          <div className="px-1.5 py-1 font-mono font-bold text-center text-slate-800 text-[11px]">
                            {lot.cnpjTransbordo || '-'}
                          </div>
                        ) : (
                          <input
                            type="text"
                            list="cnpj-transbordo-list"
                            value={lot.cnpjTransbordo || ''}
                            onChange={(e) => handleUpdateLot(lot.id, 'cnpjTransbordo', e.target.value)}
                            placeholder=""
                            className="w-full bg-white border border-slate-300 font-mono text-[11px] px-1.5 py-1 rounded text-slate-900 focus:outline-none text-center font-bold"
                          />
                        )}
                      </td>

                      {/* NOME DA ORIGEM */}
                      <td className="p-1">
                        {readOnly ? (
                          <div className="px-1.5 py-1 font-medium text-slate-800 text-xs">{lot.originName || '-'}</div>
                        ) : (
                          <input
                            type="text"
                            list="origin-name-list"
                            value={lot.originName || ''}
                            onChange={(e) => handleUpdateLot(lot.id, 'originName', e.target.value)}
                            placeholder="Terminal Origem"
                            className="w-full bg-white border border-slate-300 font-medium px-1.5 py-1 rounded text-slate-900 focus:outline-none text-xs"
                          />
                        )}
                      </td>

                      {/* AÇÃO */}
                      {!readOnly && (
                        <td className="p-1 text-center">
                          <DeleteConfirmButton onDelete={() => handleRemoveLot(lot.id)} />
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Minimal Footer */}
        <div className="bg-slate-50 px-4 py-2 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-mono font-bold text-xs rounded uppercase tracking-wide transition-colors shadow-2xs cursor-pointer flex items-center gap-1.5"
          >
            <CheckCircle className="w-4 h-4" />
            <span>Concluir</span>
          </button>
        </div>

        {/* Global Datalists for CNPJ and Origem auto-complete */}
        <datalist id="cnpj-transbordo-list">
          {storedCnpjList.map((item) => (
            <option key={item.cnpj} value={item.cnpj}>
              {item.originName}
            </option>
          ))}
        </datalist>

        <datalist id="origin-name-list">
          {storedCnpjList.map((item) => (
            <option key={item.cnpj} value={item.originName}>
              {item.cnpj}
            </option>
          ))}
        </datalist>

        <datalist id="railroads-list">
          <option value="RUMO">RUMO</option>
          <option value="VLI">VLI</option>
          <option value="MRS">MRS</option>
        </datalist>

        {/* CNPJ Data Source Modal */}
        <CnpjDataSourceModal
          isOpen={isCnpjModalOpen}
          onClose={() => setIsCnpjModalOpen(false)}
        />
      </div>
    </div>
  );
};
