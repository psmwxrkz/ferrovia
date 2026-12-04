import React, { useState, useRef } from 'react';
import {
  Scale,
  Upload,
  CheckCircle2,
  AlertTriangle,
  X,
  FileSpreadsheet,
  ArrowRight,
  RefreshCw,
  Info,
} from 'lucide-react';
import { WagonItem } from '../types';
import {
  parseBalancaDinamicaFile,
  DynamicScaleParseResult,
  getPlateMatchKeys,
} from '../utils/balancaDinamicaParser';

interface ImportBalancaDinamicaModalProps {
  isOpen: boolean;
  onClose: () => void;
  trainCode: string;
  terminalUnit?: string;
  wagons: WagonItem[];
  onApplyWeights: (
    targetField: 'grossTerminalWeightKg' | 'tareTerminalKg',
    updatedWagons: WagonItem[],
    stats: { matchedCount: number; unmatchedCount: number }
  ) => void;
}

export const ImportBalancaDinamicaModal: React.FC<ImportBalancaDinamicaModalProps> = ({
  isOpen,
  onClose,
  trainCode,
  terminalUnit,
  wagons,
  onApplyWeights,
}) => {
  const [targetType, setTargetType] = useState<'CHEIO' | 'VAZIO'>('CHEIO');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [parseResult, setParseResult] = useState<DynamicScaleParseResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const targetField =
    targetType === 'CHEIO' ? 'grossTerminalWeightKg' : 'tareTerminalKg';
  const targetLabel =
    targetType === 'CHEIO' ? 'PESO BRUTO TERMINAL' : 'PESO TARA TERMINAL';

  const handleReset = () => {
    setSelectedFile(null);
    setParseResult(null);
    setErrorMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileProcess = async (file: File) => {
    setIsLoading(true);
    setErrorMessage(null);
    setSelectedFile(file);

    try {
      const result = await parseBalancaDinamicaFile(file);
      if (result.error) {
        setErrorMessage(result.error);
        setParseResult(null);
      } else {
        setParseResult(result);
      }
    } catch (err: any) {
      setErrorMessage(
        'Erro ao processar planilha da balança: ' + (err?.message || 'Arquivo inválido')
      );
      setParseResult(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileProcess(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFileProcess(file);
    }
  };

  // Mapeamento em camadas de prioridade para correspondência exata das placas (Coluna E -> Coluna W)
  const exactPlateMap = new Map<string, number>();
  const basePlateMap = new Map<string, number>();
  const exactDigitsMap = new Map<string, number>();
  const baseDigitsMap = new Map<string, number>();

  if (parseResult) {
    parseResult.wagons.forEach((w) => {
      if (!w.cleanPlate || w.capturedWeightKg <= 0) return;

      const keys = getPlateMatchKeys(w.rawPlate);

      if (keys.exact) {
        exactPlateMap.set(keys.exact, w.capturedWeightKg);
      }
      if (keys.exactNoLeadingZeros && !exactPlateMap.has(keys.exactNoLeadingZeros)) {
        exactPlateMap.set(keys.exactNoLeadingZeros, w.capturedWeightKg);
      }

      if (keys.base && !basePlateMap.has(keys.base)) {
        basePlateMap.set(keys.base, w.capturedWeightKg);
      }
      if (keys.baseNoLeadingZeros && !basePlateMap.has(keys.baseNoLeadingZeros)) {
        basePlateMap.set(keys.baseNoLeadingZeros, w.capturedWeightKg);
      }

      if (keys.exactDigits.length >= 5 && !exactDigitsMap.has(keys.exactDigits)) {
        exactDigitsMap.set(keys.exactDigits, w.capturedWeightKg);
      }
      if (keys.digitsNoLeadingZeros.length >= 5 && !exactDigitsMap.has(keys.digitsNoLeadingZeros)) {
        exactDigitsMap.set(keys.digitsNoLeadingZeros, w.capturedWeightKg);
      }

      if (keys.baseDigits.length >= 5 && !baseDigitsMap.has(keys.baseDigits)) {
        baseDigitsMap.set(keys.baseDigits, w.capturedWeightKg);
      }
      if (keys.baseDigitsNoLeadingZeros.length >= 5 && !baseDigitsMap.has(keys.baseDigitsNoLeadingZeros)) {
        baseDigitsMap.set(keys.baseDigitsNoLeadingZeros, w.capturedWeightKg);
      }
    });
  }

  // Compara com os vagões do comparativo seguindo prioridade estrita
  const matchedList: Array<{
    wagon: WagonItem;
    matchedPlate: string;
    newWeight: number;
    prevWeight?: number;
  }> = [];

  const unmatchedWagonsInTrain: WagonItem[] = [];

  if (parseResult) {
    wagons.forEach((w) => {
      const wKeys = getPlateMatchKeys(w.wagonNumber);

      let foundWeight: number | undefined = undefined;
      let matchedKey = '';

      // 1. Correspondência exata com prefixo + número + dígito verificador
      if (wKeys.exact && exactPlateMap.has(wKeys.exact)) {
        foundWeight = exactPlateMap.get(wKeys.exact);
        matchedKey = wKeys.exact;
      } else if (wKeys.exactNoLeadingZeros && exactPlateMap.has(wKeys.exactNoLeadingZeros)) {
        foundWeight = exactPlateMap.get(wKeys.exactNoLeadingZeros);
        matchedKey = wKeys.exactNoLeadingZeros;
      }
      // 2. Correspondência com prefixo + número base (ignorando eventual ausência/presença do dígito verificador)
      else if (wKeys.base && basePlateMap.has(wKeys.base)) {
        foundWeight = basePlateMap.get(wKeys.base);
        matchedKey = wKeys.base;
      } else if (wKeys.exact && basePlateMap.has(wKeys.exact)) {
        foundWeight = basePlateMap.get(wKeys.exact);
        matchedKey = wKeys.exact;
      } else if (wKeys.base && exactPlateMap.has(wKeys.base)) {
        foundWeight = exactPlateMap.get(wKeys.base);
        matchedKey = wKeys.base;
      } else if (wKeys.baseNoLeadingZeros && basePlateMap.has(wKeys.baseNoLeadingZeros)) {
        foundWeight = basePlateMap.get(wKeys.baseNoLeadingZeros);
        matchedKey = wKeys.baseNoLeadingZeros;
      }
      // 3. Correspondência pela numeração completa (quando o prefixo difere ou está ausente)
      else if (wKeys.exactDigits.length >= 5 && exactDigitsMap.has(wKeys.exactDigits)) {
        foundWeight = exactDigitsMap.get(wKeys.exactDigits);
        matchedKey = wKeys.exactDigits;
      } else if (wKeys.digitsNoLeadingZeros.length >= 5 && exactDigitsMap.has(wKeys.digitsNoLeadingZeros)) {
        foundWeight = exactDigitsMap.get(wKeys.digitsNoLeadingZeros);
        matchedKey = wKeys.digitsNoLeadingZeros;
      }
      // 4. Correspondência pela numeração base sem dígito verificador
      else if (wKeys.baseDigits.length >= 5 && baseDigitsMap.has(wKeys.baseDigits)) {
        foundWeight = baseDigitsMap.get(wKeys.baseDigits);
        matchedKey = wKeys.baseDigits;
      } else if (wKeys.exactDigits.length >= 5 && baseDigitsMap.has(wKeys.exactDigits)) {
        foundWeight = baseDigitsMap.get(wKeys.exactDigits);
        matchedKey = wKeys.exactDigits;
      } else if (wKeys.baseDigits.length >= 5 && exactDigitsMap.has(wKeys.baseDigits)) {
        foundWeight = exactDigitsMap.get(wKeys.baseDigits);
        matchedKey = wKeys.baseDigits;
      } else if (wKeys.baseDigitsNoLeadingZeros.length >= 5 && baseDigitsMap.has(wKeys.baseDigitsNoLeadingZeros)) {
        foundWeight = baseDigitsMap.get(wKeys.baseDigitsNoLeadingZeros);
        matchedKey = wKeys.baseDigitsNoLeadingZeros;
      }

      if (foundWeight !== undefined && foundWeight > 0) {
        matchedList.push({
          wagon: w,
          matchedPlate: matchedKey,
          newWeight: foundWeight,
          prevWeight: w[targetField],
        });
      } else {
        unmatchedWagonsInTrain.push(w);
      }
    });
  }

  const handleConfirmImport = () => {
    if (!parseResult || matchedList.length === 0) return;

    // Atualiza os vagões
    const matchedMap = new Map<string, number>();
    matchedList.forEach((m) => {
      matchedMap.set(m.wagon.id, m.newWeight);
    });

    const updatedWagons = wagons.map((w) => {
      if (matchedMap.has(w.id)) {
        const newWeight = matchedMap.get(w.id)!;
        const newGross = targetType === 'CHEIO' ? newWeight : w.grossTerminalWeightKg;
        const newTareTerminal = targetType === 'VAZIO' ? newWeight : w.tareTerminalKg;

        const effectiveTare = newTareTerminal || w.tareOriginKg || w.tareKg || 0;
        let netWeightKg: number | undefined = undefined;
        if (newGross && newGross > 0) {
          netWeightKg = Math.max(0, newGross - effectiveTare);
        }

        let varianceKg: number | undefined = undefined;
        if (newGross && w.grossOriginWeightKg) {
          varianceKg = newGross - w.grossOriginWeightKg;
        }

        return {
          ...w,
          [targetField]: newWeight,
          grossTerminalWeightKg: newGross,
          tareTerminalKg: newTareTerminal,
          netWeightKg,
          varianceKg,
        };
      }
      return w;
    });

    onApplyWeights(targetField, updatedWagons, {
      matchedCount: matchedList.length,
      unmatchedCount: unmatchedWagonsInTrain.length,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-150 font-mono">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full border-2 border-slate-700 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-[#1e293b] text-white p-4 flex items-center justify-between border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600 text-white rounded-lg shadow-xs">
              <Scale className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-wide uppercase">
                Importar Planilha da Balança Dinâmica
              </h2>
              <p className="text-[11px] text-slate-300 font-sans">
                Composição <strong className="text-amber-300">{trainCode}</strong> • {terminalUnit || 'Terminal'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-slate-800 text-xs">
          {/* 1. SELEÇÃO DO TIPO DE PESAGEM (CHEIO X VAZIO) */}
          <div className="bg-slate-50 border border-slate-300 rounded-lg p-3.5 space-y-2">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 flex items-center justify-between">
              <span>Tipo de Pesagem:</span>
              <span className="text-blue-700 font-bold">
                Preencherá: <strong>{targetLabel}</strong>
              </span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTargetType('CHEIO')}
                className={`p-3 rounded-lg border-2 text-left transition-all cursor-pointer flex flex-col gap-1 ${
                  targetType === 'CHEIO'
                    ? 'border-blue-600 bg-blue-50/80 text-blue-950 shadow-xs ring-1 ring-blue-500'
                    : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-600'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-sm">Pesagem de Cheio</span>
                  <span
                    className={`w-3 h-3 rounded-full border-2 ${
                      targetType === 'CHEIO'
                        ? 'border-blue-600 bg-blue-600'
                        : 'border-slate-400'
                    }`}
                  />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTargetType('VAZIO')}
                className={`p-3 rounded-lg border-2 text-left transition-all cursor-pointer flex flex-col gap-1 ${
                  targetType === 'VAZIO'
                    ? 'border-amber-600 bg-amber-50/80 text-amber-950 shadow-xs ring-1 ring-amber-500'
                    : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-600'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-sm">Pesagem de Vazio</span>
                  <span
                    className={`w-3 h-3 rounded-full border-2 ${
                      targetType === 'VAZIO'
                        ? 'border-amber-600 bg-amber-600'
                        : 'border-slate-400'
                    }`}
                  />
                </div>
              </button>
            </div>
          </div>

          {/* 3. DROPZONE DA PLANILHA */}
          {!selectedFile ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-3 ${
                isDragOver
                  ? 'border-blue-600 bg-blue-50 scale-[1.01]'
                  : 'border-slate-300 hover:border-blue-500 hover:bg-slate-50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={handleFileChange}
              />
              <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center text-blue-700">
                <Upload className="w-6 h-6 stroke-[2.2]" />
              </div>
              <div>
                <p className="font-bold text-slate-800 text-sm">
                  Clique ou arraste a planilha da Balança Dinâmica aqui
                </p>
                <p className="text-[11px] text-slate-500 font-sans mt-0.5">
                  Formatos suportados: Excel (.xlsx, .xls)
                </p>
              </div>
            </div>
          ) : (
            /* ARQUIVO SELECIONADO & RESULTADOS */
            <div className="space-y-3">
              <div className="bg-slate-100 border border-slate-300 rounded-lg p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="w-6 h-6 text-emerald-700 shrink-0" />
                  <div className="truncate">
                    <p className="font-black text-slate-900 truncate">{selectedFile.name}</p>
                    <p className="text-[10px] text-slate-500 font-sans">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-2.5 py-1 text-slate-600 hover:text-red-700 hover:bg-white rounded border border-slate-300 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Trocar Arquivo</span>
                </button>
              </div>

              {isLoading && (
                <div className="py-6 text-center text-slate-500 flex flex-col items-center gap-2">
                  <RefreshCw className="w-6 h-6 animate-spin text-blue-600" />
                  <span>Lendo dados e localizando pesos na coluna W...</span>
                </div>
              )}

              {errorMessage && (
                <div className="bg-red-50 border border-red-300 rounded-lg p-3 text-red-800 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block font-black">Falha no processamento:</strong>
                    <span className="text-[11px] font-sans">{errorMessage}</span>
                  </div>
                </div>
              )}

              {parseResult && !isLoading && (
                <div className="space-y-3">
                  {/* Resumo da Leitura */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="bg-slate-50 border border-slate-200 rounded p-2 text-center">
                      <span className="text-[9px] text-slate-500 block uppercase font-bold">Vagões Lidos</span>
                      <strong className="text-base font-black text-slate-900">
                        {parseResult.wagons.length}
                      </strong>
                    </div>

                    <div className="bg-emerald-50 border border-emerald-200 rounded p-2 text-center">
                      <span className="text-[9px] text-emerald-700 block uppercase font-bold">Localizados no Trem</span>
                      <strong className="text-base font-black text-emerald-800">
                        {matchedList.length} de {wagons.length}
                      </strong>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded p-2 text-center">
                      <span className="text-[9px] text-slate-500 block uppercase font-bold">Locomotivas Ignoradas</span>
                      <strong className="text-base font-black text-slate-700">
                        {parseResult.locomotivesIgnoredCount}
                      </strong>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded p-2 text-center">
                      <span className="text-[9px] text-slate-500 block uppercase font-bold">Sem Correspondência</span>
                      <strong className={`text-base font-black ${unmatchedWagonsInTrain.length > 0 ? 'text-amber-700' : 'text-slate-700'}`}>
                        {unmatchedWagonsInTrain.length}
                      </strong>
                    </div>
                  </div>

                  {parseResult.compositionTitle && (
                    <div className="bg-blue-50/70 border border-blue-200 rounded p-2 text-[11px] font-mono text-slate-700 flex justify-between">
                      <span>Cabeçalho identificado: <strong>{parseResult.compositionTitle}</strong></span>
                      {parseResult.initialDate && (
                        <span className="text-slate-500">{parseResult.initialDate}</span>
                      )}
                    </div>
                  )}

                  {/* Prévia dos Vagões que serão atualizados */}
                  <div className="border border-slate-300 rounded-lg overflow-hidden">
                    <div className="bg-slate-200/80 px-3 py-1.5 font-bold text-slate-800 text-[11px] flex justify-between items-center">
                      <span>PRÉVIA DOS PESOS A SEREM LANÇADOS ({matchedList.length} VAGÕES)</span>
                      <span className="text-[10px] text-blue-900 font-bold uppercase">{targetLabel}</span>
                    </div>
                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 text-[11px]">
                      {matchedList.slice(0, 50).map((item, idx) => (
                        <div key={idx} className="p-2 flex items-center justify-between hover:bg-slate-50 font-mono">
                          <div className="flex items-center gap-2">
                            <span className="text-slate-400 text-[10px] w-6">#{item.wagon.sequence}</span>
                            <strong className="text-blue-950 font-black">{item.wagon.wagonNumber}</strong>
                          </div>
                          <div className="flex items-center gap-2 font-bold">
                            {item.prevWeight !== undefined && item.prevWeight > 0 && (
                              <span className="text-slate-400 line-through text-[10px]">
                                {item.prevWeight.toLocaleString('pt-BR')} kg
                              </span>
                            )}
                            <span className="text-emerald-700 font-black">
                              {item.newWeight.toLocaleString('pt-BR')} kg
                            </span>
                          </div>
                        </div>
                      ))}
                      {matchedList.length > 50 && (
                        <div className="p-2 text-center text-slate-500 text-[10px] bg-slate-50 italic">
                          ... e mais {matchedList.length - 50} vagões
                        </div>
                      )}
                      {matchedList.length === 0 && (
                        <div className="p-4 text-center text-amber-800 bg-amber-50">
                          Nenhum vagão da planilha coincidiu com as placas da composição atual ({trainCode}).
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-100 px-4 py-3 border-t border-slate-300 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-bold transition-all cursor-pointer"
          >
            Cancelar
          </button>

          <button
            type="button"
            disabled={!parseResult || matchedList.length === 0}
            onClick={handleConfirmImport}
            className={`px-4 py-2 rounded-lg text-xs font-black flex items-center gap-2 transition-all shadow-sm ${
              parseResult && matchedList.length > 0
                ? 'bg-blue-800 hover:bg-blue-900 text-white cursor-pointer active:scale-95'
                : 'bg-slate-300 text-slate-500 cursor-not-allowed'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
            <span>
              Lançar Pesos no Comparativo ({matchedList.length} Vagões)
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
