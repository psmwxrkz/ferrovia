import React, { useState, useEffect, useRef } from 'react';
import { useRailway } from '../context/RailwayContext';
import { TrainForecast, WagonItem } from '../types';
import { FormalizarComparativoModal } from './FormalizarComparativoModal';
import { ImportBalancaDinamicaModal } from './ImportBalancaDinamicaModal';
import {
  ArrowLeft,
  Undo2,
  Redo2,
  Download,
  Save,
  Zap,
  Printer,
  FileSpreadsheet,
  CheckCircle2,
  Filter,
  Search,
  Plus,
  RefreshCw,
  Edit3,
  Eye,
  Lock,
  Unlock,
  ShieldCheck,
  Check,
  RotateCcw,
  CheckSquare,
  Clock,
  AlertCircle,
  AlertTriangle,
  Upload,
  ChevronUp,
  ChevronDown,
  Eraser,
  Trash2,
  KeyRound,
  Building2,
  MapPin,
  Layers,
  ExternalLink,
  Scale,
  Tag,
  Siren,
} from 'lucide-react';
import { downloadPlanilhaBaseComparativo } from '../utils/exportPlanilhaBaseComparativo';
import { MonogramaFA } from './LogoFerroviaAtiva';
import { playSimilarPlatesVoiceAlert } from '../utils/audioAlerts';
import { formatTimeHHMM, normalizeTimeHHMM, formatDateBR } from '../utils/formatters';

interface ComparativoDigitalProps {
  trainId: string;
  onBack: () => void;
  isStandalone?: boolean;
}

import {
  OPTION_CODE_MAP,
  isRecognizedClient,
  getCleanClientCode,
  parseWagonOriginString,
  resolveWagonClientAndOrigin,
  getCleanOriginCity,
  isOriginCityReadOrValid,
  isWagonClientPending,
  isWagonOriginPending,
  getWagonOriginAnalysis,
  isTrainComparativoOk,
} from '../utils/wagonAnalysis';
import type { WagonPendingAnalysis, ParsedWagonOrigin } from '../utils/wagonAnalysis';

export {
  OPTION_CODE_MAP,
  isRecognizedClient,
  getCleanClientCode,
  parseWagonOriginString,
  resolveWagonClientAndOrigin,
  getCleanOriginCity,
  isOriginCityReadOrValid,
  isWagonClientPending,
  isWagonOriginPending,
  getWagonOriginAnalysis,
  isTrainComparativoOk,
};
export type { WagonPendingAnalysis, ParsedWagonOrigin };

export const renderOriginWithRedAnalise = (
  originName?: string,
  wagonClient?: string,
  railroad?: string
) => {
  const parsed = parseWagonOriginString(originName, wagonClient);

  // Sem pendência: exibição regular
  if (!parsed.isPending) {
    return <span className="text-slate-900 font-bold">{parsed.formattedOriginName || originName}</span>;
  }

  // Pendência de Ambos ou completamente (ANALISAR)
  if (parsed.isClientPending && parsed.isOriginPending) {
    return (
      <span className="text-red-600 font-black bg-red-100/90 px-1.5 py-0.5 rounded border border-red-300 animate-pulse tracking-wide">
        (ANALISAR)
      </span>
    );
  }

  // Pendência apenas de Cliente (Origem conhecida, ex: "(ANALISAR) RONDONOPOLIS")
  if (parsed.isClientPending && !parsed.isOriginPending) {
    return (
      <span className="inline-flex items-center flex-wrap gap-1">
        <span className="text-red-600 font-black bg-red-100/90 px-1.5 py-0.5 rounded border border-red-300 animate-pulse tracking-wide">
          (ANALISAR)
        </span>
        <span className="text-slate-950 font-black">{parsed.originCity}</span>
      </span>
    );
  }

  // Pendência apenas de Origem (Cliente conhecido, ex: "CGL (ANALISAR)")
  if (!parsed.isClientPending && parsed.isOriginPending) {
    return (
      <span className="inline-flex items-center flex-wrap gap-1">
        <span className="text-slate-900 font-bold">{parsed.client}</span>
        <span className="text-red-600 font-black bg-red-100/90 px-1.5 py-0.5 rounded border border-red-300 animate-pulse tracking-wide">
          (ANALISAR)
        </span>
      </span>
    );
  }

  return <span className="text-slate-900 font-bold">{parsed.formattedOriginName || originName}</span>;
};

/**
 * Normaliza e extrai os 4 últimos dígitos numéricos da placa do vagão.
 * Se a placa contiver um dígito verificador isolado (ex: -3 ou /3 no final),
 * analisa tanto a base sem o dígito verificador quanto os dígitos gerais.
 */
export function getPlateLast4Digits(wagonNumber?: string): string | null {
  if (!wagonNumber) return null;
  const str = wagonNumber.trim();
  if (!str) return null;

  // Se tem dígito verificador isolado ao final após hífen, ponto, barra ou espaço (ex: HPT-048752-3)
  const withoutCheckDigit = str.replace(/[-/.\s]\d$/, '');
  const digitsWithoutCheck = withoutCheckDigit.replace(/\D/g, '');
  if (digitsWithoutCheck.length >= 4) {
    return digitsWithoutCheck.slice(-4);
  }

  // Dígitos brutos caso não tenha formato padrão de dígito verificador
  const rawDigits = str.replace(/\D/g, '');
  if (rawDigits.length >= 4) {
    return rawDigits.slice(-4);
  }

  return null;
}

export const ComparativoDigital: React.FC<ComparativoDigitalProps> = ({
  trainId,
  onBack,
  isStandalone = false,
}) => {
  const {
    trains,
    shiftReports,
    updateWagonComparativoCell,
    batchUpdateWagons,
    quickSimulateDischarge,
    updateTrainStatus,
    updateTrainForecast,
    showToast,
  } = useRailway();

  const train = trains.find((t) => t.id === trainId);
  const isTrainFinalized = train?.trainStatus === 'CONCLUIDO';

  // Atualiza título da aba do navegador para identificar a composição facilmente
  useEffect(() => {
    if (train?.trainCode) {
      const prevTitle = document.title;
      document.title = `Comparativo ${train.trainCode} - Ferrovia Ativa`;
      return () => {
        document.title = prevTitle;
      };
    }
  }, [train?.trainCode]);

  // Helper to find the latest shift report item for this train code
  const reportItem = (() => {
    if (!train || !shiftReports || shiftReports.length === 0) return null;
    const code = train.trainCode.trim().toUpperCase();
    for (let i = shiftReports.length - 1; i >= 0; i--) {
      const rep = shiftReports[i];
      if (rep.railwayItems) {
        const match = rep.railwayItems.find(
          (item) => item.trainCode.trim().toUpperCase() === code
        );
        if (match) return match;
      }
    }
    return null;
  })();

  const effectiveShiftDocStatus = reportItem?.docStatus || train?.shiftDocStatus;
  const isAntecipacao =
    effectiveShiftDocStatus === 'ANTECIPAÇÃO' ||
    (train?.trainStatus !== 'EM_DESCARGA' && train?.trainStatus !== 'CONCLUIDO' && !train?.acceptanceTime);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterYellow, setFilterYellow] = useState<'ALL' | 'FINALIZADO' | 'PENDENTE'>('ALL');
  const [filterOnlyAnalise, setFilterOnlyAnalise] = useState<boolean>(false);
  const [selectedWagonIds, setSelectedWagonIds] = useState<string[]>([]);
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(null);

  const isCacoTrain = Boolean(
    train?.origin?.toUpperCase().includes('CACO') ||
    train?.origin?.toUpperCase().includes('RETORNO') ||
    train?.id?.toLowerCase().includes('caco') ||
    train?.trainCode?.toUpperCase().includes('CACO') ||
    train?.trainCode?.toUpperCase().includes('RETORNO') ||
    train?.commodity?.toUpperCase().includes('CACO') ||
    train?.commodity?.toUpperCase().includes('RETORNO') ||
    train?.wagons?.some((w) => w.wagonType === 'CACO') ||
    reportItem?.id?.toLowerCase().includes('caco') ||
    reportItem?.commodity?.toUpperCase().includes('CACO') ||
    reportItem?.commodity?.toUpperCase().includes('RETORNO')
  );

  const hasNoWagonsImputed = Boolean(
    !train?.wagons ||
    train.wagons.length === 0 ||
    train.wagons.every((w) => !w.wagonNumber || !w.wagonNumber.trim() || w.wagonNumber.startsWith('WAG-C'))
  );

  const [isEditMode, setIsEditMode] = useState<boolean>(() => {
    // Começa no modo de acompanhamento se houver vagões imputados;
    // Caso não tenha vagão nenhum imputado, inicia no modo de edição.
    return hasNoWagonsImputed;
  });

  useEffect(() => {
    // Ao alternar entre trens, inicializa no modo correto:
    // Acompanhamento caso já tenha vagões, ou Edição caso não tenha nenhum vagão imputado.
    const noWagons = Boolean(
      !train?.wagons ||
      train.wagons.length === 0 ||
      train.wagons.every((w) => !w.wagonNumber || !w.wagonNumber.trim() || w.wagonNumber.startsWith('WAG-C'))
    );
    setIsEditMode(noWagons);
    setPastSnapshots([]);
    setFutureSnapshots([]);
    lastTypedEditRef.current = null;
  }, [trainId]);
  const [isFormalizeModalOpen, setIsFormalizeModalOpen] = useState<boolean>(false);
  const [isFinalizeModalOpen, setIsFinalizeModalOpen] = useState<boolean>(false);
  const [isBalancaModalOpen, setIsBalancaModalOpen] = useState<boolean>(false);

  // Modal de Confirmação de Talhe (ao baixar todos os vagões como saída)
  const [isTalheModalOpen, setIsTalheModalOpen] = useState<boolean>(false);
  const [pendingTalheWagons, setPendingTalheWagons] = useState<WagonItem[] | null>(null);
  const [pendingTalheAffectedCount, setPendingTalheAffectedCount] = useState<number>(0);

  // Exclusão de linhas de vagão com confirmação por senha (0000) no Modo Edição
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [wagonIdsToDelete, setWagonIdsToDelete] = useState<string[]>([]);
  const [deletePasswordInput, setDeletePasswordInput] = useState<string>('');
  const [deleteError, setDeleteError] = useState<string>('');

  // Batch edit modals/inputs
  const [batchOrigin, setBatchOrigin] = useState('');
  const [isBatchOriginOpen, setIsBatchOriginOpen] = useState(false);
  const [batchClient, setBatchClient] = useState('');
  const [isBatchClientOpen, setIsBatchClientOpen] = useState(false);

  const [editingCell, setEditingCell] = useState<{ wagonId: string; field: string; text: string } | null>(null);

  // Editable header fields state (initialized from train object)
  const isAceite = !isAntecipacao && (train?.trainStatus === 'EM_DESCARGA' || train?.trainStatus === 'CONCLUIDO' || !!train?.acceptanceTime);
  const terminalTitle = train?.terminalUnit === 'TEAG' || train?.terminalName?.includes('TEAG') ? 'COMPARATIVO TEAG' : 'COMPARATIVO TEG';

  const [headerData, setHeaderData] = useState({
    date: train?.acceptanceDate || train?.date || new Date().toLocaleDateString('pt-BR'),
    hora: train?.acceptanceTime || train?.dockingTime || '',
    turno: '07x13',
    produto: train?.commodity || 'SOJA',
    ferrovia: train?.railroad || 'RUMO',
    prefixo: train?.trainCode || '',
  });

  // Histórico de alterações (Retroceder / Avançar) do Comparativo Digital
  type ComparativoSnapshot = {
    wagons: WagonItem[];
    headerData: {
      date: string;
      hora: string;
      turno: string;
      produto: string;
      ferrovia: string;
      prefixo: string;
    };
    trainStatus: TrainForecast['trainStatus'];
  };

  const MAX_HISTORY_ENTRIES = 50;
  const [pastSnapshots, setPastSnapshots] = useState<ComparativoSnapshot[]>([]);
  const [futureSnapshots, setFutureSnapshots] = useState<ComparativoSnapshot[]>([]);
  const lastTypedEditRef = useRef<{ key: string; timestamp: number } | null>(null);
  const undoRedoHandlersRef = useRef<{ handleUndo: () => void; handleRedo: () => void }>({
    handleUndo: () => {},
    handleRedo: () => {},
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          undoRedoHandlersRef.current.handleUndo();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          undoRedoHandlersRef.current.handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!train) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-400 space-y-4">
        <FileSpreadsheet className="w-12 h-12 text-slate-600 mx-auto" />
        <p>Composição/Trem não encontrado.</p>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-slate-800 text-white font-bold rounded-xl text-xs"
        >
          Voltar para Gestão
        </button>
      </div>
    );
  }

  const wagons = train.wagons || [];

  const captureSnapshot = (): ComparativoSnapshot => ({
    wagons: wagons.map((w) => ({ ...w })),
    headerData: { ...headerData },
    trainStatus: train.trainStatus,
  });

  const pushHistorySnapshot = (coalesceKey?: string) => {
    const now = Date.now();
    if (
      coalesceKey &&
      lastTypedEditRef.current &&
      lastTypedEditRef.current.key === coalesceKey &&
      now - lastTypedEditRef.current.timestamp < 1000
    ) {
      lastTypedEditRef.current = { key: coalesceKey, timestamp: now };
      return;
    }

    const snap = captureSnapshot();
    setPastSnapshots((prev) => {
      const next = [...prev, snap];
      return next.length > MAX_HISTORY_ENTRIES
        ? next.slice(next.length - MAX_HISTORY_ENTRIES)
        : next;
    });
    setFutureSnapshots([]);

    if (coalesceKey) {
      lastTypedEditRef.current = { key: coalesceKey, timestamp: now };
    } else {
      lastTypedEditRef.current = null;
    }
  };

  const applySnapshot = (snap: ComparativoSnapshot) => {
    setEditingCell(null);
    lastTypedEditRef.current = null;

    batchUpdateWagons(
      train.id,
      snap.wagons.map((w) => ({ ...w }))
    );

    setHeaderData({ ...snap.headerData });

    const headerUpdates: Partial<TrainForecast> = {};
    if (snap.headerData.prefixo !== (train.trainCode || '')) {
      headerUpdates.trainCode = snap.headerData.prefixo;
    }
    if (snap.headerData.produto !== (train.commodity || '')) {
      headerUpdates.commodity = snap.headerData.produto;
    }
    if (snap.headerData.ferrovia !== (train.railroad || '')) {
      headerUpdates.railroad = snap.headerData.ferrovia;
    }
    if (snap.headerData.date !== (train.acceptanceDate || train.date || '')) {
      headerUpdates.acceptanceDate = snap.headerData.date;
    }
    if (snap.headerData.hora !== (train.acceptanceTime || train.dockingTime || '')) {
      headerUpdates.acceptanceTime = snap.headerData.hora;
      headerUpdates.dockingTime = snap.headerData.hora;
    }
    if (Object.keys(headerUpdates).length > 0) {
      updateTrainForecast(train.id, headerUpdates);
    }

    if (snap.trainStatus !== train.trainStatus) {
      updateTrainStatus(train.id, snap.trainStatus);
    }
  };

  const handleUndo = () => {
    if (pastSnapshots.length === 0) return;
    const previous = pastSnapshots[pastSnapshots.length - 1];
    const current = captureSnapshot();

    setPastSnapshots((prev) => prev.slice(0, -1));
    setFutureSnapshots((prev) => {
      const next = [current, ...prev];
      return next.length > MAX_HISTORY_ENTRIES ? next.slice(0, MAX_HISTORY_ENTRIES) : next;
    });

    applySnapshot(previous);
    showToast('Última alteração retrocedida.', 'info');
  };

  const handleRedo = () => {
    if (futureSnapshots.length === 0) return;
    const nextSnap = futureSnapshots[0];
    const current = captureSnapshot();

    setFutureSnapshots((prev) => prev.slice(1));
    setPastSnapshots((prev) => {
      const next = [...prev, current];
      return next.length > MAX_HISTORY_ENTRIES
        ? next.slice(next.length - MAX_HISTORY_ENTRIES)
        : next;
    });

    applySnapshot(nextSnap);
    showToast('Alteração avançada novamente.', 'info');
  };

  undoRedoHandlersRef.current = { handleUndo, handleRedo };

  // Sincronizar cabeçalho caso dados do trem sejam alterados externamente (ex: no relatório de turno em aberto)
  useEffect(() => {
    if (train) {
      setHeaderData((prev) => ({
        ...prev,
        prefixo: train.trainCode !== undefined ? train.trainCode : prev.prefixo,
        produto: train.commodity !== undefined ? train.commodity : prev.produto,
        ferrovia: train.railroad !== undefined ? train.railroad : prev.ferrovia,
        date: train.acceptanceDate || train.date || prev.date,
        hora: train.acceptanceTime || prev.hora,
      }));
    }
  }, [train?.trainCode, train?.commodity, train?.railroad, train?.acceptanceDate, train?.acceptanceTime]);

  const handleUpdatePrefixo = (val: string) => {
    const upperVal = val.toUpperCase();
    if (upperVal !== headerData.prefixo) {
      pushHistorySnapshot('header:prefixo');
    }
    setHeaderData((prev) => ({ ...prev, prefixo: upperVal }));
    if (train?.id) {
      updateTrainForecast(train.id, { trainCode: upperVal });
    }
  };

  const handleUpdateProduto = (val: string) => {
    if (val !== headerData.produto) {
      pushHistorySnapshot('header:produto');
    }
    setHeaderData((prev) => ({ ...prev, produto: val }));
    if (train?.id) {
      updateTrainForecast(train.id, { commodity: val });
    }
  };

  const handleUpdateFerrovia = (val: string) => {
    const upperVal = val.toUpperCase();
    if (upperVal !== headerData.ferrovia) {
      pushHistorySnapshot('header:ferrovia');
    }
    setHeaderData((prev) => ({ ...prev, ferrovia: upperVal }));
    if (train?.id) {
      updateTrainForecast(train.id, { railroad: upperVal });
    }
  };

  const handleUpdateHora = (val: string) => {
    const formatted = formatTimeHHMM(val);
    if (formatted !== headerData.hora) {
      pushHistorySnapshot('header:hora');
    }
    setHeaderData((prev) => ({ ...prev, hora: formatted }));
    if (train?.id && /^\d{2}:\d{2}$/.test(formatted)) {
      updateTrainForecast(train.id, { acceptanceTime: formatted, dockingTime: formatted });
    }
  };

  const handleBlurHora = (val: string) => {
    const normalized = normalizeTimeHHMM(val);
    if (normalized !== headerData.hora) {
      pushHistorySnapshot('header:hora');
    }
    setHeaderData((prev) => ({ ...prev, hora: normalized }));
    if (train?.id && normalized) {
      updateTrainForecast(train.id, { acceptanceTime: normalized, dockingTime: normalized });
    }
  };

  const handleUpdateDate = (val: string) => {
    const formatted = formatDateBR(val);
    if (formatted !== headerData.date) {
      pushHistorySnapshot('header:date');
    }
    setHeaderData((prev) => ({ ...prev, date: formatted }));
    if (train?.id && /^\d{2}\/\d{2}\/\d{4}$/.test(formatted)) {
      updateTrainForecast(train.id, { acceptanceDate: formatted });
    }
  };

  const handleUpdateTurno = (val: string) => {
    if (val !== headerData.turno) {
      pushHistorySnapshot('header:turno');
    }
    setHeaderData((prev) => ({ ...prev, turno: val }));
  };

  const isWagonFinalized = (w: WagonItem) => Boolean(w.hasDeparted);

  // Verificação se o comparativo/trem está em descarga ou finalizado
  const dischargedWagonsCount = wagons.filter((w) => Boolean(w.hasDeparted || w.isDischarged)).length;
  const isFullyDischarged = wagons.length > 0 && dischargedWagonsCount === wagons.length;
  const isFinalizado = train.trainStatus === 'CONCLUIDO' || isFullyDischarged;
  const isEmDescarga =
    !isAntecipacao &&
    (train.trainStatus === 'EM_DESCARGA' ||
      train.shiftDocStatus === 'ACEITE' ||
      train.docStatus === 'OK_DOCUMENTACAO' ||
      !!train.acceptanceTime);

  const isDescargaOrFinalizado = isFinalizado || isEmDescarga;

  // Verificar se há origens divergentes nos trens MRS
  const isMRS = (train?.railroad || '').toUpperCase().includes('MRS');
  const isRumo = (train?.railroad || '').toUpperCase().includes('RUMO');
  const mrsOrigins = isMRS
    ? Array.from(
        new Set(
          wagons
            .map((w) => parseWagonOriginString(w.originName, w.client, train?.client).originCity)
            .filter((o) => Boolean(o) && o !== 'ANALISAR' && o !== '(ANALISAR)')
        )
      )
    : [];
  const hasDivergentOriginsMRS = isMRS && mrsOrigins.length > 1;

  // Análise de pendências de Origem / Cliente nos vagões segundo as regras do usuário
  const checkWagonAnalysis = (w: WagonItem) =>
    getWagonOriginAnalysis(w.originName, w.client, train?.railroad, train?.client, hasDivergentOriginsMRS);

  const pendingAnaliseWagons = wagons.filter((w) => checkWagonAnalysis(w).isPending);
  const pendingAnaliseCount = pendingAnaliseWagons.length;
  const pendingClientWagons = pendingAnaliseWagons.filter((w) => checkWagonAnalysis(w).pendingClient);
  const pendingOriginWagons = pendingAnaliseWagons.filter((w) => checkWagonAnalysis(w).pendingOrigin);
  const pendingClientCount = pendingClientWagons.length;
  const pendingOriginCount = pendingOriginWagons.length;

  // Verificação de quebra acima do limite (1.000 kg para VLI e 700 kg para MRS/RUMO) sem Nº Opção em vagões de saída
  const isVLI = (train?.railroad || '').toUpperCase().includes('VLI');
  const quebraVistoriaLimit = isVLI ? -1000 : -700;

  const checkWagonMissingOption = (w: WagonItem) => {
    const isFichaFinalized = isWagonFinalized(w);
    const brutoOrigem = w.grossOriginWeightKg;
    const brutoTerminal = w.grossTerminalWeightKg;
    const diffBruto =
      brutoTerminal !== undefined && brutoOrigem !== undefined
        ? brutoTerminal - brutoOrigem
        : undefined;
    const isQuebraVistoria = diffBruto !== undefined && diffBruto <= quebraVistoriaLimit;
    const hasOption =
      w.optionNumber !== undefined &&
      w.optionNumber !== null &&
      w.optionNumber !== ('' as any);
    return isFichaFinalized && isQuebraVistoria && !hasOption;
  };

  const wagonsMissingOption = wagons.filter(checkWagonMissingOption);
  const wagonsMissingOptionCount = wagonsMissingOption.length;

  // Mapeamento de vagões com finais de placas parecidas (4 últimos dígitos iguais)
  // Avisar discretamente para acompanhamento na pesagem e evitar a troca de etiquetas
  const similarPlatesMap = React.useMemo(() => {
    const map = new Map<string, WagonItem[]>();
    for (const w of wagons) {
      const last4 = getPlateLast4Digits(w.wagonNumber);
      if (!last4) continue;
      const list = map.get(last4) || [];
      list.push(w);
      map.set(last4, list);
    }

    const duplicates = new Map<string, WagonItem[]>();
    for (const [last4, list] of map.entries()) {
      if (list.length > 1) {
        duplicates.set(last4, list);
      }
    }
    return duplicates;
  }, [wagons]);

  const similarPlatesWagonsCount = React.useMemo(() => {
    let count = 0;
    for (const list of similarPlatesMap.values()) {
      count += list.length;
    }
    return count;
  }, [similarPlatesMap]);

  // REGRA DO USUÁRIO:
  // Caso os vagões que possuem placas parecidas já tenham sido marcados como saída (pintados de amarelo),
  // ao abrir a tela do comparativo a primeira vez, o alerta sonoro NÃO deve ser acionado.
  // Apenas tocar o alerta sonoro caso os vagões de placas parecidas ainda não estejam todos marcados como saída.
  const areAllSimilarPlatesWagonsDeparted = React.useMemo(() => {
    if (similarPlatesMap.size === 0) return false;
    for (const list of similarPlatesMap.values()) {
      for (const w of list) {
        if (!isWagonFinalized(w)) {
          return false;
        }
      }
    }
    return true;
  }, [similarPlatesMap, isWagonFinalized]);

  // Alerta sonoro de voz feminina na abertura do comparativo quando houver placas parecidas
  // REGRA DO USUÁRIO:
  // 1. Acionar apenas em comparativos em 'antecipação' e em 'aceite' (NUNCA em finalizados)
  // 2. Não acionar caso os vagões de placas parecidas já tenham sido todos marcados como saída (amarelo)
  const hasAnnouncedTrainIdRef = React.useRef<string | null>(null);

  useEffect(() => {
    const isEmAntecipacaoOuAceite = !isFinalizado && !isTrainFinalized && train?.trainStatus !== 'CONCLUIDO';
    const shouldPlaySound =
      isEmAntecipacaoOuAceite &&
      similarPlatesWagonsCount > 0 &&
      !areAllSimilarPlatesWagonsDeparted;

    if (shouldPlaySound && hasAnnouncedTrainIdRef.current !== train.id) {
      hasAnnouncedTrainIdRef.current = train.id;
      playSimilarPlatesVoiceAlert('ATENÇÃO! Há vagões com placas parecidas no comparativo. Fique atento na OCR');
    }
  }, [
    similarPlatesWagonsCount,
    areAllSimilarPlatesWagonsDeparted,
    train?.id,
    train?.trainStatus,
    isFinalizado,
    isTrainFinalized,
  ]);

  // Filtered wagons list
  const filteredWagons = wagons.filter((w) => {
    const matchesSearch =
      w.wagonNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (w.originName && w.originName.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (w.observation && w.observation.toLowerCase().includes(searchTerm.toLowerCase()));

    const isFinalized = isWagonFinalized(w);
    const matchesYellow =
      filterYellow === 'ALL' ||
      (filterYellow === 'FINALIZADO' && isFinalized) ||
      (filterYellow === 'PENDENTE' && !isFinalized);

    const matchesAnalise = !filterOnlyAnalise || checkWagonAnalysis(w).isPending;

    return (
      matchesSearch &&
      matchesYellow &&
      matchesAnalise
    );
  });

  // Number formatting helper (e.g. 126000 -> "126.000")
  const formatKg = (val?: number) => {
    if (val === undefined || val === null || isNaN(val) || val <= 0) return '';
    return val.toLocaleString('pt-BR');
  };

  const getWeightInputValue = (wagonId: string, field: string, numVal?: number) => {
    if (editingCell && editingCell.wagonId === wagonId && editingCell.field === field) {
      return editingCell.text;
    }
    return formatKg(numVal);
  };

  const parseKgInput = (valStr: any): number | undefined => {
    if (valStr === undefined || valStr === null) return undefined;
    const str = String(valStr).trim();
    if (!str || str === '-' || str === '--') return undefined;

    // Remove quotes, letters (like 'kg', 'ton', 't'), spaces
    const filtered = str.replace(/["'R$\s]/g, '').replace(/kg|ton|t/gi, '').trim();
    if (!filtered || filtered === '-' || filtered === '--') return undefined;

    let cleaned = filtered;
    if (cleaned.includes('.') && cleaned.includes(',')) {
      if (cleaned.indexOf('.') < cleaned.indexOf(',')) {
        // PT-BR: 126.540,00 -> 126540
        cleaned = cleaned.replace(/\./g, '').split(',')[0];
      } else {
        // US: 126,540.00 -> 126540
        cleaned = cleaned.replace(/,/g, '').split('.')[0];
      }
    } else if (cleaned.includes('.')) {
      const parts = cleaned.split('.');
      if (parts.length > 2) {
        cleaned = cleaned.replace(/\./g, '');
      } else if (parts.length === 2) {
        if (parts[1].length === 3) {
          cleaned = cleaned.replace(/\./g, '');
        } else {
          const floatVal = parseFloat(cleaned);
          if (!isNaN(floatVal) && floatVal > 0 && floatVal <= 300) {
            return Math.round(floatVal * 1000);
          }
          cleaned = cleaned.replace(/\./g, '');
        }
      }
    } else if (cleaned.includes(',')) {
      const parts = cleaned.split(',');
      if (parts.length > 2) {
        cleaned = cleaned.replace(/,/g, '');
      } else if (parts.length === 2) {
        if (parts[1].length === 3) {
          cleaned = cleaned.replace(/,/g, '');
        } else {
          const floatVal = parseFloat(cleaned.replace(',', '.'));
          if (!isNaN(floatVal) && floatVal > 0 && floatVal <= 300) {
            return Math.round(floatVal * 1000);
          }
          cleaned = cleaned.replace(/,/g, '');
        }
      }
    }

    const digitsOnly = cleaned.replace(/[^\d-]/g, '');
    if (!digitsOnly || digitsOnly === '-') return undefined;

    const num = parseInt(digitsOnly, 10);
    if (isNaN(num) || num <= 0) return undefined;

    // Se o usuário digitou peso em toneladas (ex: 120, 126, 130), converte para kg
    if (num > 0 && num <= 300) {
      return num * 1000;
    }

    return num;
  };

  const commitWeightCell = (
    wagonId: string,
    field: 'grossTerminalWeightKg' | 'grossOriginWeightKg' | 'tareOriginKg' | 'tareTerminalKg',
    forcedVal?: string
  ) => {
    const textVal =
      forcedVal !== undefined
        ? forcedVal
        : editingCell && editingCell.wagonId === wagonId && editingCell.field === field
        ? editingCell.text
        : undefined;

    if (textVal !== undefined) {
      const numVal = parseKgInput(textVal);
      const currentWagon = wagons.find((w) => w.id === wagonId);
      const prevVal = currentWagon ? currentWagon[field] : undefined;
      if (prevVal !== numVal) {
        pushHistorySnapshot();
        updateWagonComparativoCell(train.id, wagonId, { [field]: numVal });
      }
    }
    setEditingCell(null);
  };

  // Excel-like Bulk Paste Handler across consecutive rows
  const handleBulkPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    startFilteredIndex: number,
    targetField: 'grossTerminalWeightKg' | 'tareTerminalKg' | 'grossOriginWeightKg' | 'tareOriginKg'
  ) => {
    const rawClipboard = e.clipboardData.getData('text');
    if (!rawClipboard) return;

    const lines = rawClipboard
      .split(/\r\n|\n|\r/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const hasMultipleColumns = lines.length > 0 && (lines[0].includes('\t') || lines[0].includes(';'));
    if (lines.length <= 1 && !hasMultipleColumns) {
      return;
    }

    e.preventDefault();

    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const updatedWagons = [...wagons];
    let appliedCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const targetFilteredWagon = filteredWagons[startFilteredIndex + i];
      if (!targetFilteredWagon) break;

      const line = lines[i];
      const delimiter = line.includes('\t') ? '\t' : line.includes(';') ? ';' : '\t';
      const cols = line.split(delimiter).map((c) => c.replace(/["']/g, '').trim());

      const wagonRealIndex = updatedWagons.findIndex((w) => w.id === targetFilteredWagon.id);
      if (wagonRealIndex === -1) continue;

      const currentW = updatedWagons[wagonRealIndex];
      let newGrossTerminal = currentW.grossTerminalWeightKg;
      let newTareTerminal = currentW.tareTerminalKg;
      let newGrossOrigin = currentW.grossOriginWeightKg;
      let newTareOrigin = currentW.tareOriginKg;

      if (targetField === 'grossTerminalWeightKg') {
        const val1 = parseKgInput(cols[0]);
        if (val1 !== undefined) {
          newGrossTerminal = val1;
        }
        if (cols.length > 1) {
          const val2 = parseKgInput(cols[1]);
          if (val2 !== undefined) {
            newTareTerminal = val2;
          }
        }
      } else if (targetField === 'tareTerminalKg') {
        const val1 = parseKgInput(cols[0]);
        if (val1 !== undefined) {
          newTareTerminal = val1;
        }
      } else if (targetField === 'grossOriginWeightKg') {
        const val1 = parseKgInput(cols[0]);
        if (val1 !== undefined) {
          newGrossOrigin = val1;
        }
      } else if (targetField === 'tareOriginKg') {
        const val1 = parseKgInput(cols[0]);
        if (val1 !== undefined) {
          newTareOrigin = val1;
        }
      }

      const tareUsed = newTareTerminal || newTareOrigin || currentW.tareKg;
      let netWeightKg = currentW.netWeightKg;
      if (newGrossTerminal !== undefined && newGrossTerminal > 0) {
        netWeightKg = Math.max(0, newGrossTerminal - tareUsed);
      }

      let varianceKg = currentW.varianceKg;
      const originWeight = newGrossOrigin !== undefined ? newGrossOrigin : currentW.grossOriginWeightKg;
      if (newGrossTerminal !== undefined && originWeight !== undefined) {
        varianceKg = newGrossTerminal - originWeight;
      }

      updatedWagons[wagonRealIndex] = {
        ...currentW,
        grossTerminalWeightKg: newGrossTerminal,
        tareTerminalKg: newTareTerminal,
        grossOriginWeightKg: newGrossOrigin,
        tareOriginKg: newTareOrigin,
        netWeightKg,
        varianceKg,
      };

      appliedCount++;
    }

    if (appliedCount > 0) {
      pushHistorySnapshot();
      batchUpdateWagons(train.id, updatedWagons);
      const fieldLabel =
        targetField === 'grossTerminalWeightKg'
          ? 'Bruto Terminal'
          : targetField === 'tareTerminalKg'
          ? 'Tara Terminal'
          : targetField === 'grossOriginWeightKg'
          ? 'Bruto Origem'
          : 'Tara Origem';
      showToast(
        `Colagem em massa: ${appliedCount} linha(s) de ${fieldLabel} atualizada(s) a partir da linha ${startFilteredIndex + 1}!`,
        'success'
      );
    }
  };

  // Keyboard navigation between cells
  const handleInputKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    currentIndex: number,
    field: string,
    wagonId?: string
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      if (wagonId && (field === 'grossTerminalWeightKg' || field === 'grossOriginWeightKg' || field === 'tareOriginKg' || field === 'tareTerminalKg')) {
        commitWeightCell(wagonId, field as any);
      }
      const nextInput = document.querySelector<HTMLInputElement>(
        `input[data-row="${currentIndex + 1}"][data-field="${field}"]`
      );
      if (nextInput) {
        e.preventDefault();
        nextInput.focus();
        nextInput.select();
      }
    } else if (e.key === 'ArrowUp') {
      if (wagonId && (field === 'grossTerminalWeightKg' || field === 'grossOriginWeightKg' || field === 'tareOriginKg' || field === 'tareTerminalKg')) {
        commitWeightCell(wagonId, field as any);
      }
      const prevInput = document.querySelector<HTMLInputElement>(
        `input[data-row="${currentIndex - 1}"][data-field="${field}"]`
      );
      if (prevInput) {
        e.preventDefault();
        prevInput.focus();
        prevInput.select();
      }
    }
  };

  // Cell handlers
  const handleCellChange = (wagonId: string, field: keyof WagonItem, rawValue: any) => {
    let updates: Partial<WagonItem> = {};

    if (field === 'client') {
      const val = (rawValue || '').toString().toUpperCase().trim();
      updates.client = getCleanClientCode(val) || val;
      const curWagon = wagons.find((w) => w.id === wagonId);
      if (curWagon?.originName) {
        const cleanOrigin = getCleanOriginCity(curWagon.originName);
        if (cleanOrigin && cleanOrigin !== curWagon.originName) {
          updates.originName = cleanOrigin;
        }
      }
    } else if (field === 'originName') {
      const val = (rawValue || '').toString().toUpperCase().trim();
      // If user typed e.g. "CGL RONDONOPOLIS" into the origin cell, gracefully separate into client and origin:
      if (val.includes(' ')) {
        const parts = val.split(/\s+/);
        if (isRecognizedClient(parts[0])) {
          updates.client = getCleanClientCode(parts[0]);
          updates.originName = parts.slice(1).join(' ').trim();
        } else {
          updates.originName = val;
        }
      } else {
        updates.originName = val;
      }
    } else if (field === 'grossTerminalWeightKg' || field === 'grossOriginWeightKg' || field === 'tareOriginKg' || field === 'tareTerminalKg') {
      const numVal = parseKgInput(rawValue);
      updates[field] = numVal as any;
    } else if (field === 'optionNumber') {
      if (rawValue === '' || rawValue === undefined || rawValue === null) {
        updates.optionNumber = undefined;
      } else {
        const optNum = parseInt(rawValue, 10);
        updates.optionNumber = isNaN(optNum) ? undefined : optNum;
      }
    } else {
      (updates as Record<string, any>)[field] = rawValue;
    }

    const currentWagon = wagons.find((w) => w.id === wagonId);
    const hasChanged =
      !currentWagon ||
      (Object.keys(updates) as Array<keyof WagonItem>).some(
        (key) => currentWagon[key] !== updates[key]
      );

    if (hasChanged) {
      const coalesceKey =
        field === 'optionNumber' ? undefined : `cell:${wagonId}:${String(field)}`;
      pushHistorySnapshot(coalesceKey);
      updateWagonComparativoCell(train.id, wagonId, updates);
    }
  };

  const handleConfirmFormalize = (newWagons: WagonItem[]) => {
    pushHistorySnapshot();
    batchUpdateWagons(train.id, newWagons);
    setIsFormalizeModalOpen(false);
    showToast(`Comparativo formalizado com sucesso! ${newWagons.length} vagões carregados.`, 'success');
  };

  const handleApplyBalancaWeights = (
    targetField: 'grossTerminalWeightKg' | 'tareTerminalKg',
    updatedWagons: WagonItem[],
    stats: { matchedCount: number; unmatchedCount: number }
  ) => {
    pushHistorySnapshot();
    batchUpdateWagons(train.id, updatedWagons);
    const fieldName = targetField === 'grossTerminalWeightKg' ? 'Bruto Terminal' : 'Tara Terminal';
    showToast(
      `Pesos da Balança Dinâmica importados com sucesso! ${stats.matchedCount} vagões atualizados em ${fieldName}.`,
      'success'
    );
  };

  // Shift-range selection handler (supports checkbox Shift+click, double-click row, Shift+double-click)
  const handleSelectWagon = (idx: number, isShiftKey: boolean) => {
    const currentWagon = filteredWagons[idx];
    if (!currentWagon) return;

    if (isShiftKey) {
      let anchor = lastSelectedIndex;
      if (anchor === null && selectedWagonIds.length > 0) {
        const found = filteredWagons.findIndex((w) => selectedWagonIds.includes(w.id));
        if (found !== -1) anchor = found;
      }

      if (anchor !== null && anchor !== idx) {
        const start = Math.min(anchor, idx);
        const end = Math.max(anchor, idx);
        const rangeIds = filteredWagons.slice(start, end + 1).map((w) => w.id);

        setSelectedWagonIds((prev) => {
          const newSet = new Set(prev);
          rangeIds.forEach((id) => newSet.add(id));
          return Array.from(newSet);
        });
        return;
      }
    }

    setSelectedWagonIds((prev) => {
      if (prev.includes(currentWagon.id)) {
        return prev.filter((id) => id !== currentWagon.id);
      } else {
        return [...prev, currentWagon.id];
      }
    });
    setLastSelectedIndex(idx);
  };

  // Toggle selection for single wagon (backward compatibility)
  const toggleSelectWagon = (id: string) => {
    const idx = filteredWagons.findIndex((w) => w.id === id);
    if (idx !== -1) {
      handleSelectWagon(idx, false);
    } else {
      setSelectedWagonIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      );
    }
  };

  const toggleSelectAll = () => {
    if (selectedWagonIds.length === filteredWagons.length) {
      setSelectedWagonIds([]);
      setLastSelectedIndex(null);
    } else {
      setSelectedWagonIds(filteredWagons.map((w) => w.id));
      setLastSelectedIndex(0);
    }
  };

  // Action to mark selected wagons as SAÍDA (Pintar toda a linha do vagão de amarelo)
  const handleMarkSelectedAsDeparted = (markDeparted: boolean = true) => {
    if (isAntecipacao && markDeparted) {
      showToast(
        'Composição em ANTECIPAÇÃO: não é possível marcar saída de vagões antes de REGISTRAR ENCOSTE.',
        'warning'
      );
      return;
    }
    if (selectedWagonIds.length === 0) {
      showToast('Selecione os vagões pelas caixas de seleção para marcar como Saída.', 'warning');
      return;
    }
    const affectedCount = selectedWagonIds.length;
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const updated = wagons.map((w) => {
      if (selectedWagonIds.includes(w.id)) {
        if (markDeparted) {
          return {
            ...w,
            hasDeparted: true,
            isDischarged: true,
            dischargedAt: w.dischargedAt || nowStr,
          };
        } else {
          return {
            ...w,
            hasDeparted: false,
            isDischarged: false,
            dischargedAt: undefined,
          };
        }
      }
      return w;
    });

    if (markDeparted) {
      const willAllBeDeparted = updated.length > 0 && updated.every((w) => Boolean(w.hasDeparted));
      if (willAllBeDeparted) {
        // EXATO REQUISITO DO USUÁRIO: Ao marcar todos os vagões como saída, NÃO baixa imediatamente e NÃO move para finalizados.
        // Abre o modal de Confirmação de Talhe.
        // Caso o usuário cancele, os vagões NÃO são baixados como saída e o trem permanece em descarga/aceite.
        setPendingTalheWagons(updated);
        setPendingTalheAffectedCount(affectedCount);
        setIsTalheModalOpen(true);
        return;
      }

      // Saída parcial (apenas uma parte dos vagões está sendo baixada)
      pushHistorySnapshot();
      batchUpdateWagons(train.id, updated);
      setSelectedWagonIds([]);
      setLastSelectedIndex(null);
      showToast(
        `${affectedCount} ${affectedCount === 1 ? 'vagão marcado' : 'vagões marcados'} como SAÍDA!`,
        'success'
      );
    } else {
      // Desmarcar saída
      pushHistorySnapshot();
      batchUpdateWagons(train.id, updated);
      setSelectedWagonIds([]);
      setLastSelectedIndex(null);
      showToast(
        `${affectedCount} ${affectedCount === 1 ? 'vagão desmarcado' : 'vagões desmarcados'} de SAÍDA.`,
        'info'
      );
    }
  };

  // Toggle Saída individualmente para 1 vagão (sem afetar outros campos nem pesos)
  const handleToggleSingleWagonDeparted = (wagonId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (isAntecipacao) {
      showToast(
        'Composição em ANTECIPAÇÃO: não é possível marcar saída de vagões antes de REGISTRAR ENCOSTE.',
        'warning'
      );
      return;
    }
    const target = wagons.find((w) => w.id === wagonId);
    if (!target) return;
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const willDepart = !target.hasDeparted;
    const updated = wagons.map((w) => {
      if (w.id === wagonId) {
        return {
          ...w,
          hasDeparted: willDepart,
          isDischarged: willDepart ? true : false,
          dischargedAt: willDepart ? (w.dischargedAt || nowStr) : undefined,
        };
      }
      return w;
    });

    if (willDepart) {
      const willAllBeDeparted = updated.length > 0 && updated.every((w) => Boolean(w.hasDeparted));
      if (willAllBeDeparted) {
        // Intercepta e requer confirmação de talhe
        setPendingTalheWagons(updated);
        setPendingTalheAffectedCount(1);
        setIsTalheModalOpen(true);
        return;
      }
      pushHistorySnapshot();
      batchUpdateWagons(train.id, updated);
      showToast(
        `Vagão ${target.wagonNumber || target.sequence} marcado como SAÍDA!`,
        'success'
      );
    } else {
      pushHistorySnapshot();
      batchUpdateWagons(train.id, updated);
      showToast(
        `Vagão ${target.wagonNumber || target.sequence} desmarcado de SAÍDA.`,
        'info'
      );
    }
  };

  const selectedDepartedCount = selectedWagonIds.filter((id) => {
    const target = wagons.find((w) => w.id === id);
    return target ? isWagonFinalized(target) : false;
  }).length;

  const allSelectedAreDeparted = selectedWagonIds.length > 0 && selectedDepartedCount === selectedWagonIds.length;
  const anySelectedIsDeparted = selectedDepartedCount > 0;
  const hasUndepartedSelected = selectedWagonIds.length > selectedDepartedCount;

  // Batch actions: Cliente e Origem separados
  const handleApplyBatchClient = () => {
    if (!batchClient.trim()) return;
    const inputVal = batchClient.toUpperCase().trim();
    const effectiveClient = getCleanClientCode(inputVal) || inputVal;

    const targets = selectedWagonIds.length > 0
      ? selectedWagonIds
      : (filterOnlyAnalise && pendingClientWagons.length > 0 ? pendingClientWagons.map((w) => w.id) : wagons.map((w) => w.id));

    const updated = wagons.map((w) => {
      if (targets.includes(w.id)) {
        return {
          ...w,
          client: effectiveClient,
        };
      }
      return w;
    });

    pushHistorySnapshot();
    batchUpdateWagons(train.id, updated);
    setIsBatchClientOpen(false);
    setBatchClient('');
    setSelectedWagonIds([]);
    setLastSelectedIndex(null);
    setFilterOnlyAnalise(false);
    showToast(
      `Cliente "${effectiveClient}" aplicado com sucesso a ${targets.length} ${targets.length === 1 ? 'vagão' : 'vagões'}!`,
      'success'
    );
  };

  const handleApplyBatchOrigin = () => {
    if (!batchOrigin.trim()) return;
    const inputVal = batchOrigin.toUpperCase().trim();

    let targetOrigin = inputVal;
    let targetClient: string | undefined = undefined;
    if (inputVal.includes(' ')) {
      const parts = inputVal.split(/\s+/);
      if (isRecognizedClient(parts[0])) {
        targetClient = getCleanClientCode(parts[0]);
        targetOrigin = parts.slice(1).join(' ').trim();
      }
    }

    const targets = selectedWagonIds.length > 0
      ? selectedWagonIds
      : (filterOnlyAnalise && pendingOriginWagons.length > 0 ? pendingOriginWagons.map((w) => w.id) : wagons.map((w) => w.id));

    const updated = wagons.map((w) => {
      if (targets.includes(w.id)) {
        return {
          ...w,
          originName: targetOrigin,
          ...(targetClient ? { client: targetClient } : {}),
        };
      }
      return w;
    });

    pushHistorySnapshot();
    batchUpdateWagons(train.id, updated);
    setIsBatchOriginOpen(false);
    setBatchOrigin('');
    setSelectedWagonIds([]);
    setLastSelectedIndex(null);
    setFilterOnlyAnalise(false);
    showToast(
      `Origem "${targetOrigin}" aplicada com sucesso a ${targets.length} ${targets.length === 1 ? 'vagão' : 'vagões'}!`,
      'success'
    );
  };

  const handleApplyBatchOption = (optCode: number) => {
    const targets = selectedWagonIds.length > 0 ? selectedWagonIds : wagons.map((w) => w.id);
    const updated = wagons.map((w) => {
      if (targets.includes(w.id)) {
        return { ...w, optionNumber: optCode };
      }
      return w;
    });
    pushHistorySnapshot();
    batchUpdateWagons(train.id, updated);
    setSelectedWagonIds([]);
    setLastSelectedIndex(null);
    showToast(`Status Opção ${optCode} aplicado a ${targets.length} vagões!`, 'info');
  };

  const handleSaveSpreadsheet = () => {
    showToast(`Comparativo ${terminalTitle} salvo com sucesso!`, 'success');
  };

  // Limpar pesos brutos terminais dos vagões selecionados (Modo Edição)
  const handleClearSelectedGrossWeights = () => {
    if (selectedWagonIds.length === 0) {
      showToast('Selecione os vagões pelas caixas de seleção para limpar seus pesos brutos.', 'warning');
      return;
    }

    const selectedSet = new Set(selectedWagonIds);
    let clearedCount = 0;
    const updated = wagons.map((w) => {
      if (selectedSet.has(w.id)) {
        clearedCount++;
        return {
          ...w,
          grossTerminalWeightKg: undefined,
          netWeightKg: 0,
          varianceKg: undefined,
        };
      }
      return w;
    });

    pushHistorySnapshot();
    batchUpdateWagons(train.id, updated);
    setSelectedWagonIds([]);
    setLastSelectedIndex(null);
    showToast(`Peso bruto limpo com sucesso de ${clearedCount} vagões selecionados.`, 'success');
  };

  // Abertura do modal de exclusão de vagão(ões) com senha de confirmação (Modo Edição)
  const handleOpenDeleteModal = (wagonIds?: string[]) => {
    const ids = wagonIds && wagonIds.length > 0 ? wagonIds : selectedWagonIds;
    if (ids.length === 0) {
      showToast('Selecione ao menos um vagão para excluir do comparativo.', 'warning');
      return;
    }
    setWagonIdsToDelete(ids);
    setDeletePasswordInput('');
    setDeleteError('');
    setIsDeleteModalOpen(true);
  };

  // Confirmação com senha "0000" para exclusão definitiva
  const handleConfirmDeleteWagons = (e: React.FormEvent) => {
    e.preventDefault();
    if (deletePasswordInput.trim() !== '0000') {
      setDeleteError('Senha incorreta! Digite a senha 0000 para confirmar.');
      return;
    }

    if (!train || wagonIdsToDelete.length === 0) {
      setIsDeleteModalOpen(false);
      return;
    }

    const deleteSet = new Set(wagonIdsToDelete);
    const count = deleteSet.size;
    const remaining = wagons
      .filter((w) => !deleteSet.has(w.id))
      .map((w, index) => ({
        ...w,
        sequence: index + 1,
      }));

    pushHistorySnapshot();
    batchUpdateWagons(train.id, remaining);
    setSelectedWagonIds((prev) => prev.filter((id) => !deleteSet.has(id)));
    setWagonIdsToDelete([]);
    setIsDeleteModalOpen(false);
    setDeletePasswordInput('');
    setDeleteError('');
    showToast(
      count === 1
        ? 'Vagão excluído com sucesso do comparativo.'
        : `${count} Vagões excluídos com sucesso do comparativo.`,
      'success'
    );
  };

  // Adicionar linha em branco no final da composição (Modo Edição)
  const handleAddBlankWagon = () => {
    const nextSeq = wagons.length + 1;
    const isMRS = (train.railroad || '').toUpperCase().includes('MRS');

    // Regra do Usuário:
    // apenas copiar origem (caso seja MRS), cliente vem como 'ANALISAR'
    let initialOriginName = 'ANALISAR';
    if (isMRS) {
      let mrsCity = '';
      for (const w of wagons) {
        if (w.originName && w.originName.trim()) {
          const parts = w.originName.trim().split(/\s+/);
          if (parts.length > 1) {
            mrsCity = parts.slice(1).join(' ').trim();
          } else if (parts[0].toUpperCase() !== 'ANALISAR') {
            mrsCity = parts[0].trim();
          }
          if (mrsCity) break;
        }
      }
      if (!mrsCity && train.origin) {
        mrsCity = train.origin.replace(/^ANALISAR\s*/i, '').trim();
      }
      if (mrsCity) {
        initialOriginName = mrsCity.toUpperCase();
      }
    }

    const newWagon: WagonItem = {
      id: `wagon-manual-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      sequence: nextSeq,
      wagonNumber: '',
      wagonType: 'PADRAO',
      commodity: '',
      nominalWeightKg: 0,
      tareKg: 0,
      grossOriginWeightKg: undefined,
      tareOriginKg: undefined,
      grossTerminalWeightKg: undefined,
      tareTerminalKg: undefined,
      netWeightKg: 0,
      varianceKg: undefined,
      isDischarged: false,
      hasDeparted: false,
      dischargedAt: undefined,
      inspectionStatus: 'OK',
      inspectionNote: '', // observação de vistoria deve vir em branco, nada pré-definido
      observation: '', // observação livre em branco
      originName: initialOriginName,
      optionNumber: undefined, // nada pré-definido
      client: 'ANALISAR',
    };

    const updated = [...wagons, newWagon];
    pushHistorySnapshot();
    batchUpdateWagons(train.id, updated);
    showToast(`Linha em branco (#${nextSeq}) adicionada na última posição! Digite a placa e os dados do vagão.`, 'success');

    // Scroll to bottom so user immediately sees the new row and can start typing
    setTimeout(() => {
      const rows = document.querySelectorAll('tr[data-wagon-row]');
      const lastRow = rows[rows.length - 1];
      if (lastRow) {
        lastRow.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      const newPlateInput = document.querySelector<HTMLInputElement>(
        `input[data-row="${updated.length - 1}"][data-field="wagonNumber"]`
      );
      if (newPlateInput) {
        newPlateInput.focus();
      }
    }, 100);
  };

  // Mover levas ou vagões selecionados de lugar para cima ou para baixo em bloco
  const handleMoveSelectedWagons = (direction: 'up' | 'down') => {
    if (selectedWagonIds.length === 0) {
      showToast('Selecione os vagões que deseja mover de lugar.', 'warning');
      return;
    }
    const selectedSet = new Set(selectedWagonIds);
    const updated = [...wagons];

    if (direction === 'up') {
      const firstIdx = updated.findIndex((w) => selectedSet.has(w.id));
      if (firstIdx <= 0) return;

      for (let i = 1; i < updated.length; i++) {
        if (selectedSet.has(updated[i].id) && !selectedSet.has(updated[i - 1].id)) {
          const temp = updated[i];
          updated[i] = updated[i - 1];
          updated[i - 1] = temp;
        }
      }
    } else {
      let lastIdx = -1;
      for (let i = updated.length - 1; i >= 0; i--) {
        if (selectedSet.has(updated[i].id)) {
          lastIdx = i;
          break;
        }
      }
      if (lastIdx === -1 || lastIdx >= updated.length - 1) return;

      for (let i = updated.length - 2; i >= 0; i--) {
        if (selectedSet.has(updated[i].id) && !selectedSet.has(updated[i + 1].id)) {
          const temp = updated[i];
          updated[i] = updated[i + 1];
          updated[i + 1] = temp;
        }
      }
    }

    const reindexed = updated.map((w, i) => ({
      ...w,
      sequence: i + 1,
    }));

    pushHistorySnapshot();
    batchUpdateWagons(train.id, reindexed);
    showToast(
      `${selectedWagonIds.length} ${selectedWagonIds.length === 1 ? 'vagão movido' : 'vagões movidos'} para ${direction === 'up' ? 'cima' : 'baixo'}!`,
      'info'
    );
  };

  // CSV Export helper
  const handleExportCSV = () => {
    const headers = [
      'Nº',
      'PLACA VAGÃO',
      'ORIGEM/TRANSBORDO',
      'BRUTO ORIGEM',
      'BRUTO TERMINAL',
      'DIFERENÇA BRUTO',
      'STATUS',
      'Nº OPÇÃO',
      'TARA ORIGEM',
      'TARA TERMINAL',
      'DIFERENÇA TARA',
    ];

    const rows = wagons.map((w) => {
      const brutoOrigem = w.grossOriginWeightKg || 0;
      const brutoTerm = w.grossTerminalWeightKg || 0;
      const diffBruto = brutoTerm > 0 ? brutoTerm - brutoOrigem : '';
      const taraOrigem = w.tareOriginKg || w.tareKg || 0;
      const taraTerm = w.tareTerminalKg || '';
      const diffTara = typeof taraTerm === 'number' ? taraTerm - taraOrigem : '';
      const statusLabel = OPTION_CODE_MAP[w.optionNumber ?? 1]?.label || 'CARGA COMPLETA';

      return [
        w.sequence,
        w.wagonNumber,
        w.originName || '',
        brutoOrigem,
        brutoTerm || '',
        diffBruto,
        statusLabel,
        w.optionNumber ?? 1,
        w.observation || '',
        taraOrigem,
        taraTerm,
        diffTara,
      ].join(';');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(';'), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `COMPARATIVO_${headerData.prefixo}_${headerData.date.replace(/\//g, '-')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Finalizar Comparativo - Mover para Finalizados
  const handleConfirmFinalize = () => {
    if (!train) return;
    pushHistorySnapshot();
    updateTrainStatus(train.id, 'CONCLUIDO');
    showToast(`Comparativo da composição ${train.trainCode} movido para Finalizados com sucesso!`, 'success');
    setIsFinalizeModalOpen(false);
  };

  // Cancelar baixa de talhe (os vagões NÃO são baixados e o trem permanece em descarga/aceite)
  const handleCancelTalhe = () => {
    setIsTalheModalOpen(false);
    setPendingTalheWagons(null);
    setPendingTalheAffectedCount(0);
    showToast(
      'Operação cancelada: os vagões não foram baixados como saída e a composição permanece em descarga/aceite.',
      'info'
    );
  };

  // Confirmar baixa de talhe (baixa todos os vagões como saída e move a composição para finalizados)
  const handleConfirmTalhe = () => {
    if (!train || !pendingTalheWagons) return;

    pushHistorySnapshot();

    // 1. Atualizar todos os vagões com a baixa de saída
    batchUpdateWagons(train.id, pendingTalheWagons);

    // 2. Mover a composição para o status Finalizados
    updateTrainStatus(train.id, 'CONCLUIDO');

    // 3. Limpar seleções e fechar o modal
    setSelectedWagonIds([]);
    setLastSelectedIndex(null);
    setIsTalheModalOpen(false);
    setPendingTalheWagons(null);
    setPendingTalheAffectedCount(0);

    // Verificar se há vistorias pendentes
    const missingVistoria = pendingTalheWagons.filter((w) => {
      const brutoOrigem = w.grossOriginWeightKg;
      const brutoTerminal = w.grossTerminalWeightKg;
      const diffBruto =
        brutoTerminal !== undefined && brutoOrigem !== undefined
          ? brutoTerminal - brutoOrigem
          : undefined;
      const isQuebraVistoria = diffBruto !== undefined && diffBruto <= quebraVistoriaLimit;
      const hasOption =
        w.optionNumber !== undefined &&
        w.optionNumber !== null &&
        w.optionNumber !== ('' as any);
      return isQuebraVistoria && !hasOption;
    });

    if (missingVistoria.length > 0) {
      showToast(
        `⚠️ Talhe confirmado com alertas: ${missingVistoria.length === 1 ? '1 vagão' : `${missingVistoria.length} vagões`} com vistoria pendente. A composição foi movida para Finalizados.`,
        'warning'
      );
    } else {
      showToast(
        `✅ Talhe confirmado com sucesso! Todos os vagões foram baixados como saída e a composição foi movida para Finalizados.`,
        'success'
      );
    }
  };

  // Total Summary Calculations
  const totalWagonsCount = wagons.length;
  const finalizedWagonsCount = wagons.filter(isWagonFinalized).length;
  const isComparativoTalhado = totalWagonsCount > 0 && finalizedWagonsCount === totalWagonsCount;
  const missingOptionWagonPlates = wagonsMissingOption.map(
    (w) => w.wagonNumber || `#${w.sequence}`
  );

  // Weight Sum Totals for prominent display
  const totalBrutoOrigemKg = wagons.reduce((acc, w) => acc + (w.grossOriginWeightKg || 0), 0);
  const totalBrutoTerminalKg = wagons.reduce((acc, w) => acc + (w.grossTerminalWeightKg || 0), 0);
  const totalDiffBrutoKg = totalBrutoTerminalKg > 0 && totalBrutoOrigemKg > 0 ? totalBrutoTerminalKg - totalBrutoOrigemKg : 0;
  const totalDiffPercent = totalBrutoOrigemKg > 0 ? (totalDiffBrutoKg / totalBrutoOrigemKg) * 100 : 0;
  const totalTaraOrigemKg = wagons.reduce((acc, w) => acc + (w.tareOriginKg || w.tareKg || 0), 0);
  const totalTaraTerminalKg = wagons.reduce((acc, w) => acc + (w.tareTerminalKg || 0), 0);

  return (
    <div className="space-y-4 select-none">
      {/* Top Toolbar / Back button & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-white rounded font-mono text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isStandalone ? 'Voltar' : 'Voltar ao inicio'}</span>
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <MonogramaFA className="w-5 h-5 shrink-0" idSuffix="comp-top" />
              <h1 className="text-sm sm:text-base font-black font-mono text-slate-900 tracking-tight">
                ACOMPANHAMENTO DE DESCARGA
              </h1>
              {isStandalone && (
                <span className="bg-purple-100 text-purple-950 border border-purple-300 px-2.5 py-0.5 rounded text-[10px] font-mono font-black uppercase inline-flex items-center gap-1 shadow-2xs">
                  <ExternalLink className="w-3 h-3 text-purple-700 shrink-0" />
                  <span>ABA INDEPENDENTE</span>
                </span>
              )}
              {isAntecipacao && (
                <span className="bg-amber-100 text-amber-950 border border-amber-300 px-2.5 py-0.5 rounded text-[10px] font-mono font-black uppercase inline-flex items-center gap-1 shadow-2xs">
                  <Clock className="w-3 h-3 text-amber-700 shrink-0" />
                  <span>ANTECIPAÇÃO (AGUARDANDO ENCOSTE)</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Mode Switcher & Export Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Setas de Retroceder e Avançar (exibidas sempre que algum dado for atualizado no comparativo) */}
          {(pastSnapshots.length > 0 || futureSnapshots.length > 0) && (
            <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-300 shadow-2xs font-mono text-xs gap-0.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={pastSnapshots.length === 0}
                title={
                  pastSnapshots.length > 0
                    ? `Retroceder última alteração (${pastSnapshots.length})`
                    : 'Nenhuma alteração para retroceder'
                }
                aria-label="Retroceder alteração"
                className={`p-1.5 rounded flex items-center justify-center transition-all ${
                  pastSnapshots.length > 0
                    ? 'bg-white text-slate-800 hover:bg-blue-50 hover:text-blue-800 shadow-2xs cursor-pointer active:scale-95'
                    : 'text-slate-400 cursor-not-allowed opacity-50'
                }`}
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <div className="w-px h-4 bg-slate-300 mx-0.5" />
              <button
                type="button"
                onClick={handleRedo}
                disabled={futureSnapshots.length === 0}
                title={
                  futureSnapshots.length > 0
                    ? `Avançar alteração (${futureSnapshots.length})`
                    : 'Nenhuma alteração para avançar'
                }
                aria-label="Avançar alteração"
                className={`p-1.5 rounded flex items-center justify-center transition-all ${
                  futureSnapshots.length > 0
                    ? 'bg-white text-slate-800 hover:bg-blue-50 hover:text-blue-800 shadow-2xs cursor-pointer active:scale-95'
                    : 'text-slate-400 cursor-not-allowed opacity-50'
                }`}
              >
                <Redo2 className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* MODO ACOMPANHAMENTO / MODO EDIÇÃO TOGGLE */}
          <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-300 shadow-2xs font-mono text-xs">
            <button
              type="button"
              onClick={() => {
                setIsEditMode(false);
                setIsBatchOriginOpen(false);
                showToast('Modo de Acompanhamento Ativo.', 'info');
              }}
              className={`px-3 py-1.5 rounded font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                !isEditMode
                  ? 'bg-blue-800 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Modo Acompanhamento</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsEditMode(true);
                showToast('MODO EDIÇÃO ATIVO: Todos os campos cadastrais e cabeçalhos liberados.', 'info');
              }}
              className={`px-3 py-1.5 rounded font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                isEditMode
                  ? 'bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-400/80 animate-pulse'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Modo Edição</span>
            </button>
          </div>

          {wagons.length === 0 && !isCacoTrain && (
            <>
              <button
                type="button"
                onClick={() => setIsFormalizeModalOpen(true)}
                className="px-3 py-1.5 font-mono font-black text-xs rounded shadow-xs flex items-center gap-1.5 transition-all cursor-pointer bg-blue-800 hover:bg-blue-900 text-white ring-2 ring-blue-400/60 animate-pulse"
              >
                <Upload className="w-3.5 h-3.5 text-amber-300" />
                <span>Iniciar Formalização</span>
              </button>
            </>
          )}

          {wagons.length === 0 && isCacoTrain && (
            <button
              type="button"
              onClick={handleAddBlankWagon}
              className="px-3 py-1.5 font-mono font-black text-xs rounded shadow-xs flex items-center gap-1.5 transition-all cursor-pointer bg-emerald-700 hover:bg-emerald-800 text-white shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5 text-white" />
              <span>Incluir Vagão CACO</span>
            </button>
          )}

          {wagons.length > 0 && (
            <button
              type="button"
              onClick={() => setIsBalancaModalOpen(true)}
              className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-mono font-black text-xs rounded shadow-xs flex items-center gap-1.5 transition-all cursor-pointer border border-blue-800 active:scale-95 shadow-sm"
              title="Importar planilha da Balança Dinâmica com placas e pesos (Bruto ou Tara)"
            >
              <Scale className="w-4 h-4 text-amber-300 shrink-0" />
              <span>Balança Dinâmica</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-mono font-bold text-xs rounded shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Baixar Excel</span>
          </button>

          {/* Botão de Abrir Comparativo em Nova Aba (quando não estiver em modo standalone) */}
          {!isStandalone && (
            <a
              href={`${window.location.origin}${window.location.pathname}?comparativo=${encodeURIComponent(train.id)}&standalone=1`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 bg-purple-700 hover:bg-purple-800 text-white font-mono font-extrabold text-xs rounded shadow-xs flex items-center gap-1.5 transition-all cursor-pointer border border-purple-800 active:scale-95 shadow-sm"
              title="Abrir este comparativo em uma nova aba independente do navegador"
            >
              <ExternalLink className="w-4 h-4 text-purple-200 shrink-0" />
              <span>Nova Aba</span>
            </a>
          )}

          {/* Botão Finalizar Comparativo (Mover para Finalizados) */}
          {isTrainFinalized ? (
            <div
              className="px-3 py-1.5 bg-emerald-100 text-emerald-800 border border-emerald-300 font-mono font-black text-xs rounded shadow-xs flex items-center gap-1.5 select-none"
              title="Este comparativo já foi finalizado e movido para Finalizados"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Comparativo Finalizado</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsFinalizeModalOpen(true)}
              className="px-3 py-1.5 bg-blue-900 hover:bg-blue-950 text-white font-mono font-black text-xs rounded shadow-xs flex items-center gap-1.5 transition-all cursor-pointer border border-blue-950 active:scale-95 shadow-sm"
              title="Finalizar o comparativo e mover a composição para Finalizados"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>Finalizar Comparativo</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Excel Card Container */}
      <div className="w-full space-y-3">
        {/* Main Excel Card Container */}
        <div className="bg-white border-2 border-blue-900/40 rounded-lg shadow-md overflow-hidden">
            {/* Blue Excel Banner Header (Identical to Screenshot) */}
            <div className="bg-[#2d529a] text-white p-3 flex items-center justify-center border-b-2 border-blue-950">
              <h2 className="text-xl sm:text-2xl font-black font-mono tracking-wider uppercase text-center drop-shadow-sm">
                {terminalTitle}
              </h2>
            </div>

            {/* Sub-Header Banner (Form Metadata Header) */}
            <div className="bg-blue-50/80 border-b border-blue-200 p-2.5 font-mono text-xs font-bold text-slate-800">
              {isAceite ? (
                /* EM DESCARGA (ACEITE) HEADER */
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-center uppercase">
                  <div className="bg-white border border-slate-300 rounded p-1.5 shadow-2xs">
                    <span className="text-[9px] text-slate-500 font-bold block">DATA</span>
                    <input
                      type="text"
                      readOnly={!isEditMode}
                      value={headerData.date}
                      onChange={(e) => handleUpdateDate(e.target.value)}
                      placeholder="DD/MM/AAAA"
                      maxLength={10}
                      inputMode="numeric"
                      className={`w-full text-center font-bold text-slate-900 bg-transparent ${
                        isEditMode ? 'focus:outline-none focus:ring-1 focus:ring-blue-600' : 'cursor-default select-none'
                      }`}
                    />
                  </div>
                  <div
                    className="bg-white border border-slate-300 rounded p-1.5 shadow-2xs"
                    title="Alterar a hora de aceite no Modo Edição atualiza automaticamente Gestão Ferroviária, Relatório de Turno e Detalhamento de Aceite"
                  >
                    <span className="text-[9px] text-slate-500 font-bold block">HORA ACEITE</span>
                    <input
                      type="text"
                      readOnly={!isEditMode}
                      value={headerData.hora}
                      onChange={(e) => handleUpdateHora(e.target.value)}
                      onBlur={(e) => handleBlurHora(e.target.value)}
                      placeholder="HH:MM"
                      maxLength={5}
                      inputMode="numeric"
                      className={`w-full text-center font-bold text-slate-900 bg-transparent ${
                        isEditMode ? 'focus:outline-none focus:ring-1 focus:ring-blue-600' : 'cursor-default select-none'
                      }`}
                    />
                  </div>
                  <div className="bg-white border border-slate-300 rounded p-1.5 shadow-2xs">
                    <span className="text-[9px] text-slate-500 font-bold block">TURNO</span>
                    <input
                      type="text"
                      readOnly={!isEditMode}
                      value={headerData.turno}
                      onChange={(e) => handleUpdateTurno(e.target.value)}
                      className={`w-full text-center font-bold text-slate-900 bg-transparent ${
                        isEditMode ? 'focus:outline-none focus:ring-1 focus:ring-blue-600' : 'cursor-default select-none'
                      }`}
                    />
                  </div>
                  <div className="bg-white border border-slate-300 rounded p-1.5 shadow-2xs">
                    <span className="text-[9px] text-slate-500 font-bold block">PRODUTO</span>
                    <input
                      type="text"
                      readOnly={!isEditMode}
                      value={headerData.produto}
                      onChange={(e) => handleUpdateProduto(e.target.value)}
                      className={`w-full text-center font-bold text-slate-900 uppercase bg-transparent ${
                        isEditMode ? 'focus:outline-none focus:ring-1 focus:ring-blue-600' : 'cursor-default select-none'
                      }`}
                    />
                  </div>
                  <div className="bg-white border border-slate-300 rounded p-1.5 shadow-2xs">
                    <span className="text-[9px] text-slate-500 font-bold block">FERROVIA</span>
                    <input
                      type="text"
                      readOnly={!isEditMode}
                      value={headerData.ferrovia}
                      onChange={(e) => handleUpdateFerrovia(e.target.value)}
                      className={`w-full text-center font-bold text-slate-900 uppercase bg-transparent ${
                        isEditMode ? 'focus:outline-none focus:ring-1 focus:ring-blue-600' : 'cursor-default select-none'
                      }`}
                    />
                  </div>
                  <div className="bg-white border border-slate-300 rounded p-1.5 shadow-2xs">
                    <span className="text-[9px] text-slate-500 font-bold block">TREM / PREFIXO</span>
                    <input
                      type="text"
                      readOnly={!isEditMode}
                      value={headerData.prefixo}
                      onChange={(e) => handleUpdatePrefixo(e.target.value)}
                      className={`w-full text-center font-black text-blue-900 uppercase bg-transparent ${
                        isEditMode ? 'focus:outline-none focus:ring-1 focus:ring-blue-600' : 'cursor-default select-none'
                      }`}
                    />
                  </div>
                </div>
              ) : (
                /* ANTECIPAÇÃO (PREVISÃO) HEADER */
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center uppercase">
                  <div className="bg-white border border-slate-300 rounded p-2 shadow-2xs">
                    <span className="text-[9px] text-slate-500 font-bold block">PREFIXO / TREM</span>
                    <input
                      type="text"
                      readOnly={!isEditMode}
                      value={headerData.prefixo}
                      onChange={(e) => handleUpdatePrefixo(e.target.value)}
                      className={`w-full text-center font-black text-blue-900 uppercase bg-transparent text-sm ${
                        isEditMode ? 'focus:outline-none focus:ring-1 focus:ring-blue-600' : 'cursor-default select-none'
                      }`}
                    />
                  </div>
                  <div className="bg-white border border-slate-300 rounded p-2 shadow-2xs">
                    <span className="text-[9px] text-slate-500 font-bold block">PRODUTO</span>
                    <input
                      type="text"
                      readOnly={!isEditMode}
                      value={headerData.produto}
                      onChange={(e) => handleUpdateProduto(e.target.value)}
                      className={`w-full text-center font-bold text-slate-900 uppercase bg-transparent text-sm ${
                        isEditMode ? 'focus:outline-none focus:ring-1 focus:ring-blue-600' : 'cursor-default select-none'
                      }`}
                    />
                  </div>
                  <div className="bg-white border border-slate-300 rounded p-2 shadow-2xs">
                    <span className="text-[9px] text-slate-500 font-bold block">FERROVIA</span>
                    <input
                      type="text"
                      readOnly={!isEditMode}
                      value={headerData.ferrovia}
                      onChange={(e) => handleUpdateFerrovia(e.target.value)}
                      className={`w-full text-center font-bold text-slate-900 uppercase bg-transparent text-sm ${
                        isEditMode ? 'focus:outline-none focus:ring-1 focus:ring-blue-600' : 'cursor-default select-none'
                      }`}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Grid Controls & Filters Bar */}
            <div className="bg-slate-100 border-b border-slate-300 p-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs font-mono">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
                <div className="relative min-w-[180px] flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    placeholder="Buscar por vagão, origem ou obs..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full bg-white border border-slate-300 text-slate-900 text-xs rounded pl-8 pr-2 py-1 focus:outline-none focus:border-blue-600 shadow-2xs"
                  />
                </div>

                {/* Filter Selector Tabs */}
                <div className="flex items-center bg-white border border-slate-300 rounded p-0.5 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterYellow('ALL');
                      setFilterOnlyAnalise(false);
                    }}
                    className={`px-2 py-1 rounded text-[11px] font-bold transition-all cursor-pointer ${
                      filterYellow === 'ALL' && !filterOnlyAnalise ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Todos ({wagons.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterYellow('FINALIZADO');
                      setFilterOnlyAnalise(false);
                    }}
                    className={`px-2 py-1 rounded text-[11px] font-black flex items-center gap-1 transition-all cursor-pointer ${
                      filterYellow === 'FINALIZADO' && !filterOnlyAnalise
                        ? 'bg-[#ffff00] text-slate-950 shadow-xs border border-yellow-500 font-black'
                        : 'text-slate-700 hover:bg-yellow-50'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-yellow-500 inline-block"></span>
                    <span>Saída ({finalizedWagonsCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterYellow('PENDENTE');
                      setFilterOnlyAnalise(false);
                    }}
                    className={`px-2 py-1 rounded text-[11px] font-bold transition-all cursor-pointer ${
                      filterYellow === 'PENDENTE' && !filterOnlyAnalise ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Pendentes ({wagons.length - finalizedWagonsCount})
                  </button>

                  {pendingAnaliseCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterOnlyAnalise((prev) => !prev);
                      }}
                      title="Filtrar apenas vagões com Cliente ou Origem pendente (ANALISAR)"
                      className={`px-2 py-1 rounded text-[11px] font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                        filterOnlyAnalise
                          ? 'bg-red-600 text-white shadow-xs border border-red-700 animate-pulse'
                          : 'text-red-700 bg-red-50 hover:bg-red-100 border border-red-200'
                      }`}
                    >
                      <AlertCircle className="w-3 h-3 text-red-600 shrink-0" />
                      <span>ANALISAR ({pendingAnaliseCount})</span>
                    </button>
                  )}
                </div>
              </div>

              {/* ACTION: Marcar como Saída (Amarelo) & Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {/* If selected wagons are all departed -> ONLY Desmarcar Saída appears */}
                {allSelectedAreDeparted && (
                  <button
                    id="btn-unmark-departed-all"
                    type="button"
                    onClick={() => handleMarkSelectedAsDeparted(false)}
                    title="Desmarcar status de Saída dos vagões selecionados"
                    className="px-3 py-1.5 bg-amber-200 hover:bg-amber-300 text-amber-950 font-mono font-black text-xs rounded flex items-center gap-1.5 cursor-pointer transition-all border border-amber-400 shadow-xs active:scale-95"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-900" />
                    <span>
                      Desmarcar Saída
                      {selectedWagonIds.length > 0 ? ` [${selectedWagonIds.length}]` : ''}
                    </span>
                  </button>
                )}

                {/* If there are selected wagons not yet departed -> Show Marcar Saída (Amarelo), bloqueado se em antecipação */}
                {hasUndepartedSelected && (
                  <button
                    id="btn-mark-departed-batch"
                    type="button"
                    disabled={isAntecipacao}
                    onClick={() => {
                      if (isAntecipacao) return;
                      handleMarkSelectedAsDeparted(true);
                    }}
                    title={
                      isAntecipacao
                        ? "Marcação de saída bloqueada: composição em antecipação (aguardando encoste)."
                        : "Marcar vagões selecionados para 'SAÍDA'"
                    }
                    className={`px-3 py-1.5 rounded font-mono font-black text-xs flex items-center gap-1.5 transition-all shadow-xs border ${
                      isAntecipacao
                        ? 'bg-slate-200 text-slate-400 border-slate-300 cursor-not-allowed opacity-60 select-none'
                        : 'cursor-pointer bg-[#ffff00] hover:bg-[#f0f000] text-slate-950 border-yellow-500 ring-2 ring-yellow-400/60 active:scale-95'
                    }`}
                  >
                    <CheckCircle2 className={`w-3.5 h-3.5 ${isAntecipacao ? 'text-slate-400' : 'text-slate-950'} shrink-0`} />
                    <span>
                      Marcar Saída
                      {` [${selectedWagonIds.length}]`}
                    </span>
                  </button>
                )}

                {/* If multiple wagons selected with mixed status (some departed, some not) */}
                {hasUndepartedSelected && anySelectedIsDeparted && !isAntecipacao && (
                  <button
                    id="btn-unmark-departed-mixed"
                    type="button"
                    onClick={() => handleMarkSelectedAsDeparted(false)}
                    title="Desmarcar status de Saída dos vagões selecionados"
                    className="px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded font-mono font-bold text-xs flex items-center gap-1 cursor-pointer transition-all border border-slate-300 shadow-2xs active:scale-95"
                  >
                    <RotateCcw className="w-3 h-3 text-slate-600" />
                    <span>Desmarcar Saída ({selectedDepartedCount})</span>
                  </button>
                )}

                {/* Clear selection button */}
                {selectedWagonIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWagonIds([]);
                      setLastSelectedIndex(null);
                    }}
                    className="px-2 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded font-mono font-bold text-xs flex items-center gap-1 cursor-pointer transition-all border border-slate-300 shadow-2xs"
                    title="Desmarcar todos os vagões selecionados"
                  >
                    <span>Desmarcar Seleções({selectedWagonIds.length})</span>
                  </button>
                )}

                {/* Contextual actions in Edit Mode */}
                {isEditMode && (
                  <>
                    {/* Botão: Adicionar Linha em Branco */}
                    <button
                      type="button"
                      onClick={handleAddBlankWagon}
                      title="Adicionar uma nova linha em branco na última linha do comparativo para inserção manual de vagão"
                      className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded font-mono font-bold text-xs cursor-pointer flex items-center gap-1.5 transition-all shadow-2xs border border-emerald-800"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>Adicionar Linha em Branco</span>
                    </button>

                    {/* Clear Gross Weights button for selected wagons */}
                    {selectedWagonIds.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearSelectedGrossWeights}
                        title="Limpar pesos brutos terminais dos vagões marcados com a caixa de seleção"
                        className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded font-mono font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all border border-rose-700 shadow-2xs"
                      >
                        <Eraser className="w-3.5 h-3.5 text-rose-100 shrink-0" />
                        <span>Limpar Pesos Brutos ({selectedWagonIds.length})</span>
                      </button>
                    )}

                    {/* Botão: Excluir Linha(s) do Vagão Selecionado (Modo Edição com Senha 0000) */}
                    {selectedWagonIds.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => handleOpenDeleteModal()}
                        title="Excluir a linha do vagão selecionado no comparativo"
                        className="px-2.5 py-1.5 bg-red-700 hover:bg-red-800 text-white rounded font-mono font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all border border-red-800 shadow-2xs"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-red-200 shrink-0" />
                        <span>Excluir Vagão ({selectedWagonIds.length})</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenDeleteModal([])}
                        title="Selecione um ou mais vagões pela caixa de seleção para excluir do comparativo"
                        className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded font-mono font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all border border-slate-300 shadow-2xs"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Excluir Vagão</span>
                      </button>
                    )}

                    {/* Move selected wagons up/down minimalist controls */}
                    {selectedWagonIds.length > 0 && (
                      <div
                        className="flex items-center bg-slate-200 border border-slate-300 rounded p-0.5 shadow-2xs font-mono text-xs"
                        title="Mover vagões selecionados de lugar na composição"
                      >
                        <button
                          type="button"
                          onClick={() => handleMoveSelectedWagons('up')}
                          title="Mover vagões selecionados para cima (↑)"
                          className="px-2 py-1 bg-white hover:bg-slate-100 text-slate-800 rounded font-bold flex items-center gap-1 cursor-pointer transition-all shadow-2xs"
                        >
                          <ChevronUp className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                          <span className="hidden sm:inline text-[11px]">Mover Acima</span>
                        </button>
                        <div className="w-px h-3.5 bg-slate-300 mx-0.5" />
                        <button
                          type="button"
                          onClick={() => handleMoveSelectedWagons('down')}
                          title="Mover vagões selecionados para baixo (↓)"
                          className="px-2 py-1 bg-white hover:bg-slate-100 text-slate-800 rounded font-bold flex items-center gap-1 cursor-pointer transition-all shadow-2xs"
                        >
                          <ChevronDown className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                          <span className="hidden sm:inline text-[11px]">Mover Abaixo</span>
                        </button>
                      </div>
                    )}

                    <button
                      id="btn-batch-client-toggle"
                      type="button"
                      onClick={() => {
                        setIsBatchClientOpen(!isBatchClientOpen);
                        if (!isBatchClientOpen) setIsBatchOriginOpen(false);
                      }}
                      className="px-2.5 py-1.5 bg-indigo-800 hover:bg-indigo-900 text-white rounded font-mono font-bold text-xs cursor-pointer flex items-center gap-1 transition-all shadow-2xs active:scale-95"
                    >
                      <Building2 className="w-3 h-3" />
                      <span>Atribuir Cliente em Lote</span>
                    </button>

                    <button
                      id="btn-batch-origin-toggle"
                      type="button"
                      onClick={() => {
                        setIsBatchOriginOpen(!isBatchOriginOpen);
                        if (!isBatchOriginOpen) setIsBatchClientOpen(false);
                      }}
                      className="px-2.5 py-1.5 bg-blue-800 hover:bg-blue-900 text-white rounded font-mono font-bold text-xs cursor-pointer flex items-center gap-1 transition-all shadow-2xs active:scale-95"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>Atribuir Origem em Lote</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Visual Alert Banner for Talhar o Comparativo com Vistoria em Branco nas quebras abaixo do limite */}
            {isComparativoTalhado && wagonsMissingOptionCount > 0 && (
              <div className="bg-red-600 text-white border-b-2 border-red-800 p-3.5 px-4 flex flex-wrap items-center justify-between gap-3 text-xs font-mono shadow-md transition-all animate-pulse">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="p-2 bg-white text-red-600 rounded-lg shadow-2xs shrink-0">
                    <AlertTriangle className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-black text-white uppercase tracking-wide text-xs sm:text-sm">
                        ALERTA: {wagonsMissingOptionCount} {wagonsMissingOptionCount === 1 ? 'VAGÃO' : 'VAGÕES'} SEM STATUS DE VISTORIA
                      </span>
                    </div>
                    <p className="text-[11px] text-red-100 mt-1 font-sans">
                      <strong>Comparativo talhou, porém há {wagonsMissingOptionCount} {wagonsMissingOptionCount === 1 ? 'vagão' : 'vagões'} sem preenchimento do Status de Vistoria.</strong>
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Visual Confirmation Banner quando comparativo talhado 100% regular */}
            {isComparativoTalhado && wagonsMissingOptionCount === 0 && (
              <div className="bg-emerald-700 text-white border-b-2 border-emerald-800 p-2.5 px-4 flex items-center justify-between gap-3 text-xs font-mono shadow-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
                  <span className="font-bold">
                    COMPARATIVO TALHADO: Todos os {wagons.length} vagões estão marcados como SAÍDA e todas as vistorias de quebra foram devidamente preenchidas.
                  </span>
                </div>
              </div>
            )}

            {/* Visual Alert Banner for Pending Origin / Client (ANALISAR) */}
            {pendingAnaliseCount > 0 && (
              <div className="bg-gradient-to-r from-red-50 via-amber-50 to-red-50 border-b-2 border-red-400 p-3 px-4 flex flex-wrap items-center justify-between gap-3 text-xs font-mono shadow-xs transition-all">
                <div className="flex items-start sm:items-center gap-2.5">
                  <div className="p-1.5 bg-red-600 text-white rounded-lg shadow-2xs animate-pulse shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-black text-red-700 uppercase tracking-wide text-xs">
                        Atenção: {pendingAnaliseCount} {pendingAnaliseCount === 1 ? 'VAGÃO' : 'VAGÕES'} com pendência de{' '}
                        {pendingClientCount > 0 && pendingOriginCount > 0
                          ? 'CLIENTE E ORIGEM'
                          : pendingClientCount > 0
                          ? 'CLIENTE'
                          : 'ORIGEM'}
                      </span>
                      {pendingClientCount > 0 && pendingOriginCount > 0 && (
                        <>
                          <span className="bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider">
                            {pendingClientCount} sem Cliente
                          </span>
                          <span className="bg-orange-100 text-orange-900 border border-orange-300 font-bold text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider">
                            {pendingOriginCount} sem Origem
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-700 mt-0.5 font-sans">
                      {isCacoTrain && wagons.every((w) => !w.wagonNumber) ? (
                        <>
                          Comparativo CACO gerado. Insira os dados manualmente abaixo.
                        </>
                      ) : pendingClientCount > 0 && pendingOriginCount > 0 ? (
                        <>
                          Identificamos pendências nos vagões: <strong>{pendingClientCount} {pendingClientCount === 1 ? 'vagão' : 'vagões'}</strong> com pendência de <strong>Cliente</strong> e <strong>{pendingOriginCount} {pendingOriginCount === 1 ? 'vagão' : 'vagões'}</strong> com pendência de <strong>Origem</strong>. Atribua os dados em lote ou edite os vagões individualmente.
                        </>
                      ) : pendingClientCount > 0 ? (
                        <>
                          {pendingAnaliseCount === 1 ? 'O vagão possui pendência de' : 'Vagões com pendência de'}{' '}
                          <strong>Cliente</strong> - aguardando atribuição.
                        </>
                      ) : isMRS && hasDivergentOriginsMRS ? (
                        <>
                          Foram identificadas origens divergentes entre os vagões do trem MRS. Defina a origem nos vagões.
                        </>
                      ) : (
                        <>
                          {pendingAnaliseCount === 1 ? 'O vagão possui pendência de' : 'Vagões com pendência de'}{' '}
                          <strong>Origem</strong>: origem não identificada na leitura dos PDF's. Atribua a origem aos vagões.
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setFilterOnlyAnalise((prev) => !prev)}
                    className={`px-3 py-1.5 rounded text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs ${
                      filterOnlyAnalise
                        ? 'bg-red-600 text-white hover:bg-red-700'
                        : 'bg-white text-red-700 border border-red-300 hover:bg-red-50'
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    <span>{filterOnlyAnalise ? 'Exibir Todos' : `Ver Apenas Pendentes (${pendingAnaliseCount})`}</span>
                  </button>

                  {pendingClientCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!isEditMode) setIsEditMode(true);
                        setIsBatchClientOpen(true);
                        setIsBatchOriginOpen(false);
                      }}
                      className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs active:scale-95"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Atribuir Cliente ({pendingClientCount})</span>
                    </button>
                  )}

                  {pendingOriginCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!isEditMode) setIsEditMode(true);
                        setIsBatchOriginOpen(true);
                        setIsBatchClientOpen(false);
                      }}
                      className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs active:scale-95"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Atribuir Origem ({pendingOriginCount})</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Batch Client Modal Drawer inline */}
            {isBatchClientOpen && (
              <div className="bg-indigo-50 border-b-2 border-indigo-300 p-3 flex flex-col gap-2.5 font-mono text-xs shadow-inner">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-indigo-700" />
                      <span>Atribuir Cliente em Lote:</span>
                    </span>
                    <span className="text-[10px] text-indigo-900 bg-indigo-100 px-2 py-0.5 rounded border border-indigo-300 font-medium">
                      Define a empresa cliente dos vagões
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] text-slate-700 font-sans font-medium">Clientes Comuns:</span>
                    {['CGL', 'LDC', 'CGL/LDC', 'SUISSE', 'RAIZEN'].map((cli) => (
                      <button
                        key={cli}
                        type="button"
                        onClick={() => setBatchClient(cli)}
                        className="px-2.5 py-0.5 bg-white border border-indigo-300 hover:border-indigo-600 rounded text-[11px] font-bold text-slate-900 hover:bg-indigo-100 transition-colors cursor-pointer shadow-2xs active:scale-95"
                      >
                        {cli}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative flex-1 min-w-[280px]">
                    <input
                      id="input-batch-client"
                      type="text"
                      placeholder="Ex: CGL, LDC, CARGILL ou (ANALISAR)"
                      value={batchClient}
                      onChange={(e) => setBatchClient(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleApplyBatchClient();
                      }}
                      className="w-full bg-white border border-indigo-400 px-3 py-1.5 rounded text-xs font-bold uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-2xs"
                    />
                  </div>
                  <button
                    id="btn-apply-batch-client-confirm"
                    type="button"
                    onClick={handleApplyBatchClient}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded text-xs transition-all cursor-pointer active:scale-95 shadow-xs"
                  >
                    Aplicar ({selectedWagonIds.length > 0 ? `${selectedWagonIds.length} selecionados` : (filterOnlyAnalise && pendingClientWagons.length > 0 ? `${pendingClientWagons.length} com pendência` : 'Todos os vagões')})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsBatchClientOpen(false);
                      setBatchClient('');
                    }}
                    className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            {/* Batch Origin Modal Drawer inline */}
            {isBatchOriginOpen && (
              <div className="bg-amber-50 border-b-2 border-amber-300 p-3 flex flex-col gap-2.5 font-mono text-xs shadow-inner">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-amber-950 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-amber-700" />
                      <span>Atribuir Origem / Transbordo em Lote:</span>
                    </span>
                    <span className="text-[10px] text-amber-900 bg-amber-100 px-2 py-0.5 rounded border border-amber-300 font-medium">
                      Insira a cidade ou terminal de transbordo (Ex: RONDONÓPOLIS)
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative flex-1 min-w-[280px]">
                    <input
                      id="input-batch-origin"
                      type="text"
                      placeholder="Ex: RONDONOPOLIS ou CHAPADAO DO SUL"
                      value={batchOrigin}
                      onChange={(e) => setBatchOrigin(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleApplyBatchOrigin();
                      }}
                      className="w-full bg-white border border-amber-400 px-3 py-1.5 rounded text-xs font-bold uppercase focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-2xs"
                    />
                  </div>
                  <button
                    id="btn-apply-batch-origin-confirm"
                    type="button"
                    onClick={handleApplyBatchOrigin}
                    className="px-4 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded text-xs transition-all cursor-pointer active:scale-95 shadow-xs"
                  >
                    Aplicar ({selectedWagonIds.length > 0 ? `${selectedWagonIds.length} selecionados` : (filterOnlyAnalise && pendingOriginWagons.length > 0 ? `${pendingOriginWagons.length} com pendência` : 'Todos os vagões')})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsBatchOriginOpen(false);
                      setBatchOrigin('');
                    }}
                    className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>

                {/* Quick origin suggestions */}
                <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-slate-600">
                  <span className="font-semibold text-slate-700 font-sans">Origens Frequentes:</span>
                  {['CHAPADÃO DO SUL', 'RONDONÓPOLIS', 'UBERABA', 'ARAGUARI', 'ITIRAPINA', 'SANTO ANTÔNIO', 'PEDERNEIRAS', 'GUARÁ'].map((city) => (
                    <button
                      key={city}
                      type="button"
                      onClick={() => setBatchOrigin(city)}
                      className="px-2 py-0.5 bg-white hover:bg-amber-100 rounded border border-amber-200 text-slate-800 font-medium hover:text-amber-950 cursor-pointer shadow-2xs"
                    >
                      {city}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* THE EXCEL GRID SPREADSHEET TABLE */}
            <div className="overflow-x-auto max-h-[680px]">
              <table className="w-full text-left text-xs sm:text-[13px] border-collapse border border-slate-400 font-mono">
                {/* Table Header Row (Matching Excel Sheet) */}
                <thead className="bg-[#2d529a] text-white uppercase text-xs sm:text-[13px] tracking-wider sticky top-0 z-10 select-none shadow-xs">

                  {/* Column Headers */}
                  <tr className="bg-[#2d529a] border-b-2 border-blue-950 text-center font-black">
                    <th
                      className={`p-2 border-r border-blue-800 w-8 transition-colors ${
                        selectedWagonIds.length === filteredWagons.length && filteredWagons.length > 0
                          ? 'bg-[#1b3d75]'
                          : ''
                      }`}
                      title={
                        selectedWagonIds.length === filteredWagons.length && filteredWagons.length > 0
                          ? 'Desmarcar todos os vagões selecionados'
                          : 'Selecionar todos os vagões da grade para baixa de saída ou ações'
                      }
                    >
                      <input
                        type="checkbox"
                        checked={selectedWagonIds.length === filteredWagons.length && filteredWagons.length > 0}
                        onChange={toggleSelectAll}
                        aria-label="Selecionar todos os vagões"
                        className="cursor-pointer rounded border-slate-300 w-4 h-4 accent-amber-400 focus:ring-2 focus:ring-amber-300"
                      />
                    </th>
                    <th className="py-2.5 px-1.5 border-r border-blue-800 w-10 text-[11px] text-blue-200" title="Ordem / Sequência do vagão na composição">
                      Nº
                    </th>
                    <th className="py-2 px-1 border-r border-blue-800 w-[105px] min-w-[100px] max-w-[115px]" title="Segure Shift para selecionar levas de vagões">
                      <div className="flex items-center justify-center gap-1">
                        <span className="text-[11px] sm:text-xs tracking-tight">PLACA VAGÃO</span>
                        {similarPlatesWagonsCount > 0 && (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isFinalizado || isTrainFinalized || train?.trainStatus === 'CONCLUIDO') {
                                showToast('Há vagões com placas parecidas.', 'info');
                                return;
                              }
                              if (areAllSimilarPlatesWagonsDeparted) {
                                showToast('Todos os vagões com placas parecidas já foram marcados como saída.', 'info');
                                return;
                              }
                              playSimilarPlatesVoiceAlert('ATENÇÃO! Há vagões com placas parecidas no comparativo. Fique atento na OCR', true);
                            }}
                            className="px-1 py-0.2 rounded text-[9px] font-sans font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 border border-amber-300 shadow-2xs inline-flex items-center gap-0.5 cursor-pointer active:scale-95 transition-all"
                            title={`Atenção na pesagem: ${similarPlatesWagonsCount} vagões possuem finais de placas parecidas (4 últimos dígitos iguais). Clique para ouvir o alerta de voz.`}
                          >
                            <Tag className="w-2.5 h-2.5 text-slate-950 stroke-[2.5]" />
                            {similarPlatesWagonsCount}
                          </span>
                        )}
                      </div>
                    </th>
                    <th
                      className={`py-2 px-1 border-r border-blue-800 w-[82px] min-w-[78px] max-w-[92px] transition-colors ${
                        pendingClientCount > 0 ? 'bg-[#22417a] text-amber-200' : ''
                      }`}
                      title="Cliente do vagão (ex: CGL, LDC)"
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span>CLIENTE</span>
                        {pendingClientCount > 0 && (
                          <span
                            className="px-1 py-0.5 rounded-full text-[9px] font-black bg-red-600 text-white animate-pulse shadow-2xs inline-flex items-center"
                            title={`${pendingClientCount} vagões sem cliente definido`}
                          >
                            <AlertCircle className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                    </th>
                    <th
                      className={`py-2 px-1 border-r border-blue-800 w-[110px] min-w-[100px] max-w-[125px] transition-colors ${
                        pendingOriginCount > 0 ? 'bg-[#22417a] text-amber-200' : ''
                      }`}
                      title="Origem / Transbordo do vagão"
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span className="text-[10px] sm:text-[11px] tracking-tight">ORIGEM / TRANSB.</span>
                        {pendingOriginCount > 0 && (
                          <span
                            className="px-1 py-0.5 rounded-full text-[9px] font-black bg-red-600 text-white animate-pulse shadow-2xs inline-flex items-center"
                            title={`${pendingOriginCount} vagões sem origem definida`}
                          >
                            <AlertCircle className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                    </th>
                    <th className="py-2 px-1 border-r border-blue-800 w-[94px] min-w-[90px] max-w-[102px] bg-[#22417a] text-white">
                      BRUTO ORIGEM
                    </th>
                    <th
                      className="py-2 px-1 border-r border-blue-800 w-[98px] min-w-[94px] max-w-[106px] bg-[#1a386d] text-amber-300 ring-1 ring-amber-400/30"
                      title="Aceita colagem em massa de dados do Excel (Ctrl+V) ou navegação com Enter / Setas"
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span>BRUTO TERMINAL</span>
                      </div>
                    </th>
                    <th className="py-2 px-1 border-r border-blue-800 w-[86px] min-w-[82px] max-w-[96px]">
                      <div className="flex items-center justify-center gap-1">
                        <span>DIFERENÇA</span>
                      </div>
                    </th>
                    <th className="py-2 px-1 border-r border-blue-800 w-[128px] min-w-[120px] max-w-[140px] bg-[#203c70]">
                      <div className="flex items-center justify-center gap-1">
                        <span className="text-[11px] sm:text-xs tracking-tight">STATUS / VISTORIA</span>
                        {wagonsMissingOptionCount > 0 && (
                          <span
                            title={`${wagonsMissingOptionCount} ${
                              wagonsMissingOptionCount === 1
                                ? 'vagão pendente incluir status da vistoria'
                                : 'vagões pendentes incluir o status de vistoria'
                            }`}
                            onClick={(e) => {
                              e.stopPropagation();
                              showToast(
                                `${wagonsMissingOptionCount} ${
                                  wagonsMissingOptionCount === 1
                                    ? 'vagão pendente incluir status da vistoria'
                                    : 'vagões pendentes incluir o status de vistoria'
                                }`,
                                'warning'
                              );
                            }}
                            className="inline-flex items-center text-red-500 hover:text-red-400 cursor-pointer animate-pulse transition-transform hover:scale-110"
                          >
                            <Siren className="w-3.5 h-3.5 shrink-0 fill-red-500/20 stroke-[2.2]" />
                          </span>
                        )}
                      </div>
                    </th>
                    {/* Cálculos Opcionais Columns */}
                    <th className="py-2 px-1 border-r border-blue-800 w-[88px] min-w-[84px] max-w-[98px] bg-[#1d386c] text-blue-200">
                      TARA ORIGEM
                    </th>
                    <th
                      className="py-2 px-1 border-r border-blue-800 w-[92px] min-w-[88px] max-w-[102px] bg-[#1d386c] text-blue-200"
                      title="Aceita colagem em massa de dados do Excel (Ctrl+V) ou navegação com Enter / Setas"
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span>TARA TERMINAL</span>
                      </div>
                    </th>
                    <th className="py-2 px-1 border-r border-blue-900 w-[82px] min-w-[78px] max-w-[92px] bg-[#172e59] text-blue-200">
                      DIFERENÇA
                    </th>
                  </tr>
                </thead>

                {/* Table Body Rows */}
                <tbody className="divide-y divide-slate-300 font-mono text-xs sm:text-[13px] bg-white">
                  {wagons.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="p-12 text-center bg-slate-50">
                        {isCacoTrain ? (
                          <div className="max-w-md mx-auto space-y-4">
                            <div className="w-16 h-16 bg-amber-100 text-amber-800 rounded-2xl flex items-center justify-center mx-auto shadow-xs border border-amber-200">
                              <Layers className="w-8 h-8 text-amber-700" />
                            </div>
                            <div>
                              <h3 className="text-sm font-black font-mono text-slate-900 uppercase">
                                Vagões CACO / Retorno Aceitos
                              </h3>
                              <p className="text-xs text-slate-600 mt-1 leading-relaxed font-sans">
                                Esta composição é de vagões CACO / Retorno. Inclua os vagões CACO que foram aceites para preencher os dados manualmente na grade do comparativo.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                              <button
                                type="button"
                                onClick={handleAddBlankWagon}
                                className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-mono font-black text-xs rounded-xl flex items-center gap-2 shadow-md hover:shadow-lg transition-all cursor-pointer border border-emerald-800 active:scale-95"
                              >
                                <Plus className="w-4 h-4 text-white" />
                                <span>INCLUIR VAGÃO CACO</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="max-w-md mx-auto space-y-4">
                            <div className="w-16 h-16 bg-blue-100 text-blue-800 rounded-2xl flex items-center justify-center mx-auto shadow-xs border border-blue-200">
                              <FileSpreadsheet className="w-8 h-8 text-blue-700" />
                            </div>
                            <div>
                              <h3 className="text-sm font-black font-mono text-slate-900 uppercase">
                                Comparativo Não Formalizado
                              </h3>
                              <p className="text-xs text-slate-600 mt-1 leading-relaxed font-sans">
                                Esta composição ainda não possui o comparativo lançado.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                              <button
                                type="button"
                                onClick={() => setIsFormalizeModalOpen(true)}
                                className="px-4 py-2.5 bg-blue-800 hover:bg-blue-900 text-white font-mono font-black text-xs rounded-xl flex items-center gap-2 shadow-md hover:shadow-lg transition-all cursor-pointer border border-blue-700 active:scale-95"
                              >
                                <Plus className="w-4 h-4 text-amber-300" />
                                <span>INICIAR FORMALIZAÇÃO DO COMPARATIVO</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadPlanilhaBaseComparativo(train)}
                                className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-mono font-black text-xs rounded-xl flex items-center gap-2 shadow-md hover:shadow-lg transition-all cursor-pointer border border-emerald-800 active:scale-95"
                                title="Baixar planilha padrão base para confecção de comparativos caso não possua o resumo oficial da ferrovia"
                              >
                                <Download className="w-4 h-4 text-emerald-200" />
                                <span>BAIXAR PLANILHA BASE</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  ) : filteredWagons.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="p-8 text-center text-slate-500 font-mono text-xs">
                        Nenhum vagão encontrado para o filtro aplicado.
                      </td>
                    </tr>
                  ) : (
                    filteredWagons.map((w, idx) => {
                      // Check if wagon is marked as departed/discharged (saída em amarelo)
                      const isFichaFinalized = isWagonFinalized(w);

                      // Calculations
                      const brutoOrigem = w.grossOriginWeightKg;
                      const brutoTerminal = w.grossTerminalWeightKg;
                      const diffBruto = (brutoTerminal !== undefined && brutoOrigem !== undefined) ? brutoTerminal - brutoOrigem : undefined;

                      const taraOrigem = w.tareOriginKg !== undefined ? w.tareOriginKg : (w.tareKg && w.tareKg > 0 ? w.tareKg : undefined);
                      const taraTerminal = w.tareTerminalKg;
                      const diffTara = (typeof taraTerminal === 'number' && taraOrigem !== undefined) ? taraTerminal - taraOrigem : undefined;

                      const hasOption = w.optionNumber !== undefined && w.optionNumber !== null && w.optionNumber !== ('' as any);
                      const optObj = hasOption ? OPTION_CODE_MAP[w.optionNumber!] : undefined;
                      const isSelected = selectedWagonIds.includes(w.id);

                      // Check if railroad is VLI or MRS/RUMO to determine inspection threshold
                      const isVLI = (train.railroad || '').toUpperCase().includes('VLI');
                      const quebraVistoriaLimit = isVLI ? -1000 : -700;

                      // Weight difference anomaly checks
                      const isExcessoDivergencia = diffBruto !== undefined && diffBruto > 5000;
                      const isQuebraVistoria = diffBruto !== undefined && diffBruto <= quebraVistoriaLimit;
                      const wagonAnalysis = checkWagonAnalysis(w);
                      const isMissingOptionOnQuebra = isFichaFinalized && isQuebraVistoria && !hasOption;

                      // Identificação de vagões com finais de placas parecidas (4 últimos dígitos iguais)
                      const wagonLast4 = getPlateLast4Digits(w.wagonNumber);
                      const matchingWagons = wagonLast4 ? similarPlatesMap.get(wagonLast4) : undefined;
                      const hasSimilarPlateEnding = Boolean(matchingWagons && matchingWagons.length > 1);
                      const otherSimilarWagons = hasSimilarPlateEnding
                        ? matchingWagons!.filter((other) => other.id !== w.id)
                        : [];
                      const otherPlatesFormatted = otherSimilarWagons
                        .map((o) => `Vagão #${o.sequence} (${o.wagonNumber || 'sem placa'})`)
                        .join(', ');

                      return (
                        <tr
                          key={w.id}
                          onClick={(e) => {
                            if (e.shiftKey) {
                              e.preventDefault();
                              handleSelectWagon(idx, true);
                            }
                          }}
                          onDoubleClick={(e) => {
                            handleSelectWagon(idx, e.shiftKey);
                          }}
                          className={`transition-colors border-b border-slate-300 select-none cursor-pointer ${
                            /* EXACT USER REQUIREMENT: Paint row yellow when wagon finishes its ficha */
                            isFichaFinalized
                              ? isSelected
                                ? 'bg-[#ffe600] ring-2 ring-blue-600/70 text-slate-950 font-black border-yellow-400'
                                : 'bg-[#ffff00] text-slate-950 font-black border-yellow-400 hover:bg-[#f2f200]'
                              : isSelected
                              ? 'bg-blue-100/90 text-blue-950 font-bold'
                              : idx % 2 === 0
                              ? 'bg-white hover:bg-slate-50'
                              : 'bg-slate-50/70 hover:bg-slate-100'
                          }`}
                        >
                          {/* Checkbox */}
                          <td
                            className="p-1.5 border-r border-slate-300 text-center cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectWagon(idx, e.shiftKey);
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              handleSelectWagon(idx, e.shiftKey);
                            }}
                            title="Clique para selecionar. Segure Shift para selecionar uma leva de vagões."
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectWagon(idx, e.shiftKey);
                              }}
                              onChange={() => {}}
                              className="cursor-pointer rounded border-slate-400 w-4 h-4 text-blue-600 focus:ring-blue-500"
                            />
                          </td>

                          {/* Sequence Nº */}
                          <td
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectWagon(idx, e.shiftKey);
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              handleSelectWagon(idx, e.shiftKey);
                            }}
                            className="p-1 border-r border-slate-300 text-center font-bold text-slate-500 select-none cursor-pointer"
                            title="Ordem do vagão na composição. Clique ou duplo clique para selecionar."
                          >
                            <span className="text-xs font-mono font-bold">
                              {w.sequence}
                            </span>
                          </td>

                          {/* Placa Vagão (Editable in Edit Mode) */}
                          <td className="p-0.5 sm:p-1 border-r border-slate-300">
                            {isEditMode ? (
                              <div className="relative">
                                <input
                                  type="text"
                                  tabIndex={0}
                                  data-row={idx}
                                  data-field="wagonNumber"
                                  value={w.wagonNumber || ''}
                                  onChange={(e) => handleCellChange(w.id, 'wagonNumber', e.target.value.toUpperCase())}
                                  onKeyDown={(e) => handleInputKeyDown(e, idx, 'wagonNumber')}
                                  placeholder=""
                                  className={`w-full text-center font-mono font-black uppercase px-1.5 py-0.5 rounded text-xs sm:text-[13px] bg-white border border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-950 shadow-2xs hover:border-slate-400 ${
                                    hasSimilarPlateEnding ? 'pr-6' : ''
                                  }`}
                                />
                                {hasSimilarPlateEnding && (
                                  <span
                                    className="absolute right-1 top-1/2 -translate-y-1/2 text-amber-700 pointer-events-auto cursor-pointer hover:scale-110 transition-transform"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isFinalizado || isTrainFinalized || train?.trainStatus === 'CONCLUIDO') {
                                        showToast('Composição finalizada: pesagem e leitura OCR já concluídas.', 'info');
                                        return;
                                      }
                                      if (isFichaFinalized) {
                                        showToast('Vagão já marcado como saída (pesagem/leitura concluídas).', 'info');
                                        return;
                                      }
                                      playSimilarPlatesVoiceAlert();
                                    }}
                                    title={`⚠️ ATENÇÃO NA PESAGEM (FINAL ...${wagonLast4}):\nPlaca com 4 últimos dígitos iguais a: ${otherPlatesFormatted}.\nClique para ouvir o alerta de voz.`}
                                  >
                                    <Tag className="w-3 h-3 fill-amber-100 stroke-amber-700" />
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div
                                onClick={(e) => {
                                  if (e.shiftKey) {
                                    e.stopPropagation();
                                    handleSelectWagon(idx, true);
                                  }
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectWagon(idx, e.shiftKey);
                                }}
                                className="px-1 py-0.5 font-mono font-black text-slate-950 text-xs sm:text-[13px] tracking-tight whitespace-nowrap cursor-pointer select-none hover:text-blue-900 hover:bg-blue-100/60 rounded text-center transition-colors flex items-center justify-center gap-1"
                                title={
                                  hasSimilarPlateEnding
                                    ? `⚠️ ATENÇÃO NA PESAGEM (FINAL DE PLACA PARECIDO ...${wagonLast4}):\nConfere com ${otherPlatesFormatted}.\nAcompanhar pesagem para evitar troca de etiquetas.`
                                    : 'Shift+clique ou duplo clique para selecionar levas de vagões'
                                }
                              >
                                <span>{w.wagonNumber || ''}</span>
                                {hasSimilarPlateEnding && (
                                  <span
                                    className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-sans font-bold bg-amber-100/90 hover:bg-amber-200 text-amber-950 border border-amber-300 shadow-2xs transition-colors shrink-0 cursor-pointer active:scale-95"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isFinalizado || isTrainFinalized || train?.trainStatus === 'CONCLUIDO') {
                                        showToast('Composição finalizada: pesagem e leitura OCR já concluídas.', 'info');
                                        return;
                                      }
                                      if (isFichaFinalized) {
                                        showToast('Vagão já marcado como saída (pesagem/leitura concluídas).', 'info');
                                        return;
                                      }
                                      playSimilarPlatesVoiceAlert('Vagão com final de placa idêntica ao de outro vagão. Fique atento na OCR', true);
                                    }}
                                    title={`⚠️ ATENÇÃO NA PESAGEM:\nFinal de placa (...${wagonLast4}) idêntico ao ${otherPlatesFormatted}.\nClique para ouvir o alerta de voz.`}
                                  >
                                    <Tag className="w-2.5 h-2.5 text-amber-700 stroke-[2.5]" />
                                    <span className="font-mono text-[9px] font-black">...{wagonLast4}</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Cliente (Separate Column) */}
                          <td
                            className={`p-0.5 sm:p-1 border-r border-slate-300 text-center transition-colors ${
                              wagonAnalysis.pendingClient
                                ? isFichaFinalized
                                  ? 'bg-[#ffe853] border-l-2 border-l-red-500'
                                  : 'bg-red-50/70 border-l-2 border-l-red-500 hover:bg-red-100/80'
                                : ''
                            }`}
                          >
                            {isEditMode ? (
                              <div className="relative flex items-center">
                                {wagonAnalysis.pendingClient && (
                                  <div className="absolute left-1 z-10 pointer-events-none">
                                    <AlertCircle className="w-3.5 h-3.5 text-red-600 animate-pulse" />
                                  </div>
                                )}
                                <input
                                  type="text"
                                  tabIndex={0}
                                  data-row={idx}
                                  data-field="client"
                                  value={w.client || ''}
                                  onChange={(e) => handleCellChange(w.id, 'client', e.target.value.toUpperCase())}
                                  onKeyDown={(e) => handleInputKeyDown(e, idx, 'client')}
                                  placeholder="CLIENTE"
                                  className={`w-full uppercase rounded text-xs py-0.5 focus:outline-none transition-all ${
                                    wagonAnalysis.pendingClient
                                      ? 'pl-5 pr-1 bg-red-50 text-red-600 border-2 border-red-400 focus:bg-white focus:border-red-600 focus:ring-1 focus:ring-red-500 font-black shadow-2xs text-center'
                                      : 'px-1 bg-white border border-slate-300 focus:bg-white focus:ring-2 focus:ring-blue-600 text-slate-950 font-black text-center'
                                  }`}
                                />
                              </div>
                            ) : (
                              <div
                                onClick={(e) => {
                                  if (e.shiftKey) {
                                    e.stopPropagation();
                                    handleSelectWagon(idx, true);
                                  }
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectWagon(idx, e.shiftKey);
                                }}
                                title={
                                  wagonAnalysis.pendingClient
                                    ? `⚠️ (ANALISAR): Duplo clique para selecionar o vagão ou use 'Atribuir Cliente em Lote'`
                                    : `Cliente: ${w.client}`
                                }
                                className={`w-full px-1 py-0.5 rounded text-xs font-mono flex items-center justify-center gap-0.5 transition-all ${
                                  wagonAnalysis.pendingClient
                                    ? 'bg-red-100/90 border border-red-300 text-red-950 shadow-2xs cursor-pointer hover:bg-red-200/90'
                                    : isFichaFinalized
                                    ? 'text-slate-950 font-black'
                                    : 'text-slate-900 font-black'
                                }`}
                              >
                                <div className="flex items-center gap-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
                                  {wagonAnalysis.pendingClient && (
                                    <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0 animate-pulse" />
                                  )}
                                  <span className="font-black tracking-tight text-xs">
                                    {!wagonAnalysis.pendingClient && w.client ? (
                                      w.client
                                    ) : (
                                      <span className="text-red-700 font-black text-[10px] uppercase tracking-wide">
                                        (ANALISAR)
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </div>
                            )}
                          </td>

                          {/* Origem / Transbordo (Separate Column) */}
                          <td
                            className={`p-0.5 sm:p-1 border-r border-slate-300 transition-colors ${
                              wagonAnalysis.pendingOrigin
                                ? isFichaFinalized
                                  ? 'bg-[#ffe853] border-l-2 border-l-red-500'
                                  : 'bg-red-50/70 border-l-2 border-l-red-500 hover:bg-red-100/80'
                                : ''
                            }`}
                          >
                            {isEditMode ? (
                              <div className="relative flex items-center">
                                {wagonAnalysis.pendingOrigin && (
                                  <div className="absolute left-1 z-10 pointer-events-none">
                                    <AlertCircle className="w-3.5 h-3.5 text-red-600 animate-pulse" />
                                  </div>
                                )}
                                <input
                                  type="text"
                                  tabIndex={0}
                                  data-row={idx}
                                  data-field="originName"
                                  value={getCleanOriginCity(w.originName)}
                                  onChange={(e) => handleCellChange(w.id, 'originName', e.target.value.toUpperCase())}
                                  onKeyDown={(e) => handleInputKeyDown(e, idx, 'originName')}
                                  placeholder="Ex: RONDONOPOLIS"
                                  className={`w-full px-1.5 py-0.5 uppercase rounded text-xs focus:outline-none transition-all ${
                                    wagonAnalysis.pendingOrigin
                                      ? 'pl-5 pr-1 bg-red-50 text-red-600 border-2 border-red-400 focus:bg-white focus:border-red-600 focus:ring-1 focus:ring-red-500 font-black shadow-2xs'
                                      : 'bg-white border border-slate-300 focus:bg-white focus:ring-2 focus:ring-blue-600 text-slate-950 font-bold'
                                  }`}
                                />
                              </div>
                            ) : (
                              <div
                                onClick={(e) => {
                                  if (e.shiftKey) {
                                    e.stopPropagation();
                                    handleSelectWagon(idx, true);
                                  }
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectWagon(idx, e.shiftKey);
                                }}
                                title={
                                  wagonAnalysis.pendingOrigin
                                    ? `⚠️ (ANALISAR): Duplo clique para selecionar o vagão ou use 'Atribuir Origem em Lote'`
                                    : `${w.originName || ''}`
                                }
                                className={`w-full px-1 py-0.5 rounded text-xs font-mono flex items-center justify-between gap-0.5 transition-all ${
                                  wagonAnalysis.pendingOrigin
                                    ? 'bg-red-100/90 border border-red-300 text-red-950 shadow-2xs cursor-pointer hover:bg-red-200/90'
                                    : isFichaFinalized
                                    ? 'text-slate-950 font-black'
                                    : 'text-slate-900 font-bold'
                                }`}
                              >
                                <div className="flex items-center gap-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
                                  {wagonAnalysis.pendingOrigin && (
                                    <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0 animate-pulse" />
                                  )}
                                  <span className="font-bold tracking-tight text-xs">
                                    {!wagonAnalysis.pendingOrigin && getCleanOriginCity(w.originName) ? (
                                      getCleanOriginCity(w.originName)
                                    ) : (
                                      <span className="text-red-700 font-black text-[10px] uppercase tracking-wide">
                                        (ANALISAR)
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </div>
                            )}
                          </td>

                          {/* Bruto Origem (Editable Cell) */}
                          <td className={`p-0.5 sm:p-1 border-r border-slate-300 text-right ${isFichaFinalized ? '' : 'bg-slate-50/40'}`}>
                            <input
                              type="text"
                              readOnly={!isEditMode}
                              tabIndex={isEditMode ? 0 : -1}
                              data-row={idx}
                              data-field="grossOriginWeightKg"
                              value={getWeightInputValue(w.id, 'grossOriginWeightKg', w.grossOriginWeightKg)}
                              onFocus={(e) => {
                                if (isEditMode) {
                                  setEditingCell({
                                    wagonId: w.id,
                                    field: 'grossOriginWeightKg',
                                    text: formatKg(w.grossOriginWeightKg),
                                  });
                                  e.currentTarget.select();
                                }
                              }}
                              onBlur={(e) => {
                                if (isEditMode) {
                                  commitWeightCell(w.id, 'grossOriginWeightKg', e.target.value);
                                }
                              }}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setEditingCell({
                                  wagonId: w.id,
                                  field: 'grossOriginWeightKg',
                                  text: raw,
                                });
                              }}
                              onPaste={(e) => {
                                if (isEditMode) handleBulkPaste(e, idx, 'grossOriginWeightKg');
                              }}
                              onKeyDown={(e) => {
                                if (isEditMode) handleInputKeyDown(e, idx, 'grossOriginWeightKg', w.id);
                              }}
                              onDoubleClick={(e) => {
                                if (isEditMode) e.stopPropagation();
                              }}
                              placeholder="—"
                              className={`w-full text-right px-1.5 py-0.5 font-mono font-black rounded text-xs sm:text-[13px] tracking-tight ${
                                isEditMode
                                  ? 'bg-white border border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-text shadow-2xs hover:border-slate-400 text-slate-950'
                                  : 'bg-transparent cursor-pointer select-none pointer-events-none'
                              } ${isFichaFinalized ? 'text-slate-950 font-black' : 'text-slate-900 font-black'}`}
                            />
                          </td>

                          {/* Bruto Terminal (Primary Key Input - Unlocked in Acompanhamento and Edicao) */}
                          <td className={`p-0.5 sm:p-1 border-r border-slate-300 text-right ${isFichaFinalized ? '' : 'bg-blue-50/40'} font-black`}>
                            <input
                              type="text"
                              tabIndex={0}
                              data-row={idx}
                              data-field="grossTerminalWeightKg"
                              value={getWeightInputValue(w.id, 'grossTerminalWeightKg', w.grossTerminalWeightKg)}
                              onFocus={(e) => {
                                setEditingCell({
                                  wagonId: w.id,
                                  field: 'grossTerminalWeightKg',
                                  text: formatKg(w.grossTerminalWeightKg),
                                });
                                e.currentTarget.select();
                              }}
                              onBlur={(e) => {
                                commitWeightCell(w.id, 'grossTerminalWeightKg', e.target.value);
                              }}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setEditingCell({
                                  wagonId: w.id,
                                  field: 'grossTerminalWeightKg',
                                  text: raw,
                                });
                              }}
                              onPaste={(e) => handleBulkPaste(e, idx, 'grossTerminalWeightKg')}
                              onKeyDown={(e) => handleInputKeyDown(e, idx, 'grossTerminalWeightKg', w.id)}
                              onDoubleClick={(e) => e.stopPropagation()}
                              placeholder="—"
                              title="Digite ou cole valores em massa (Ctrl+V) copiados do Excel. Use Enter / Setas para navegar."
                              className={`w-full text-right px-1.5 py-0.5 font-mono font-black rounded text-xs sm:text-[13px] tracking-tight focus:outline-none cursor-text transition-all ${
                                isFichaFinalized
                                  ? 'bg-[#ffff00] text-slate-950 border-2 border-transparent font-black focus:bg-white focus:ring-2 focus:ring-blue-500'
                                  : 'bg-white border-2 border-blue-400/90 text-blue-950 font-black shadow-xs hover:border-blue-600 focus:ring-2 focus:ring-blue-500 focus:border-blue-600'
                              }`}
                            />
                          </td>

                          {/* Diferença Bruto (Auto-Calculated Quebra/Sobra com destaque azul > 5000kg e vermelho para quebra com vistoria) */}
                          <td className="p-0.5 sm:p-1 border-r border-slate-300 text-right font-black">
                            {diffBruto !== undefined ? (
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded font-mono font-black text-xs sm:text-[13px] tracking-tight ${
                                  isExcessoDivergencia
                                    ? 'bg-blue-600 text-white shadow-xs ring-1 ring-blue-700'
                                    : isQuebraVistoria
                                    ? 'bg-red-600 text-white shadow-xs ring-1 ring-red-700 animate-pulse'
                                    : isFichaFinalized
                                    ? 'bg-[#ffff00] text-slate-950 border border-transparent font-black'
                                    : 'bg-slate-100 text-slate-950 border border-slate-300 shadow-2xs'
                                }`}
                                title={
                                  isExcessoDivergencia
                                    ? 'Excesso de peso superior a 5.000 kg (Divergência)'
                                    : isQuebraVistoria
                                    ? `Quebra acima do limite (${isVLI ? '≥ 1.000 kg VLI' : '≥ 700 kg MRS/RUMO'}) - Requer Vistoria`
                                    : 'Dentro da tolerância'
                                }
                              >
                                {diffBruto > 0 ? `+${diffBruto.toLocaleString('pt-BR')}` : diffBruto.toLocaleString('pt-BR')}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-mono font-bold pr-1.5">—</span>
                            )}
                          </td>

                          {/* Status / Vistoria (Dropdown unificado com opções e destaque em vermelho PREENCHER VISTORIA) */}
                          <td className="p-0.5 sm:p-1 border-r border-slate-300 text-center w-[128px] min-w-[120px] max-w-[140px]">
                            <select
                              value={w.optionNumber !== undefined && w.optionNumber !== null ? w.optionNumber : ''}
                              onChange={(e) => handleCellChange(w.id, 'optionNumber', e.target.value)}
                              onDoubleClick={(e) => e.stopPropagation()}
                              title={
                                isMissingOptionOnQuebra
                                  ? `⚠️ Quebra com vistoria obrigatória (${isVLI ? '≥ 1.000 kg VLI' : '≥ 700 kg MRS/RUMO'})! Selecione a opção.`
                                  : 'Selecione o Status / Opção de Vistoria'
                              }
                              className={`w-full text-center text-[11px] sm:text-xs rounded cursor-pointer py-0.5 px-1 font-black transition-all uppercase shadow-2xs ${
                                isMissingOptionOnQuebra
                                  ? 'bg-red-600 text-white font-black border-2 border-red-700 shadow-xs focus:ring-2 focus:ring-red-400 animate-pulse'
                                  : isFichaFinalized
                                  ? (hasOption ? (optObj?.textClass || 'text-slate-950') : 'text-slate-800') + ' bg-[#ffff00] border-2 border-transparent font-black hover:bg-[#fff952] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500'
                                  : hasOption
                                  ? (optObj?.textClass || 'text-slate-950') + ' bg-white border border-slate-300 font-black hover:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs'
                                  : 'bg-white/90 border border-slate-300 text-slate-600 font-bold hover:border-blue-400 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600'
                              }`}
                            >
                              <option value="" className="text-slate-900 bg-white font-bold">
                                {isMissingOptionOnQuebra ? 'PREENCHER VISTORIA' : '--'}
                              </option>
                              <option value={1} className="text-slate-900 bg-white font-bold">Carga Completa</option>
                              <option value={2} className="text-slate-900 bg-white font-bold">Liberado Molhado</option>
                              <option value={3} className="text-slate-900 bg-white font-bold">Carga Baixa</option>
                              <option value={4} className="text-slate-900 bg-white font-bold">Furto</option>
                              <option value={5} className="text-slate-900 bg-white font-bold">Vazamento</option>
                              <option value={6} className="text-slate-900 bg-white font-bold">Vandalismo</option>
                              <option value={7} className="text-slate-900 bg-white font-bold">Apartado</option>
                              <option value={8} className="text-slate-900 bg-white font-bold">Condição Insegura</option>
                              <option value={9} className="text-slate-900 bg-white font-bold">Aguardando Retorno</option>
                              <option value={10} className="text-slate-900 bg-white font-bold">Sem Retorno</option>
                              <option value={0} className="text-slate-900 bg-white font-bold">Não Houve Vistoria</option>
                            </select>
                          </td>

                          {/* CÁLCULOS OPCIONAIS: Tara Origem */}
                          <td className={`p-0.5 sm:p-1 border-r border-slate-300 text-right ${isFichaFinalized ? '' : 'bg-slate-50/50'}`}>
                            <input
                              type="text"
                              readOnly={!isEditMode}
                              tabIndex={isEditMode ? 0 : -1}
                              data-row={idx}
                              data-field="tareOriginKg"
                              value={getWeightInputValue(w.id, 'tareOriginKg', taraOrigem)}
                              onFocus={(e) => {
                                if (isEditMode) {
                                  setEditingCell({
                                    wagonId: w.id,
                                    field: 'tareOriginKg',
                                    text: formatKg(taraOrigem),
                                  });
                                  e.currentTarget.select();
                                }
                              }}
                              onBlur={(e) => {
                                if (isEditMode) {
                                  commitWeightCell(w.id, 'tareOriginKg', e.target.value);
                                }
                              }}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setEditingCell({
                                  wagonId: w.id,
                                  field: 'tareOriginKg',
                                  text: raw,
                                });
                              }}
                              onPaste={(e) => {
                                if (isEditMode) handleBulkPaste(e, idx, 'tareOriginKg');
                              }}
                              onKeyDown={(e) => {
                                if (isEditMode) handleInputKeyDown(e, idx, 'tareOriginKg', w.id);
                              }}
                              onDoubleClick={(e) => {
                                if (isEditMode) e.stopPropagation();
                              }}
                              placeholder="—"
                              className={`w-full text-right px-1.5 py-0.5 font-mono text-xs sm:text-[13px] ${
                                isFichaFinalized ? 'text-slate-950 font-black' : 'font-bold text-slate-800'
                              } ${
                                isEditMode
                                  ? 'bg-white border border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-text shadow-2xs hover:border-slate-400'
                                  : 'bg-transparent cursor-pointer select-none pointer-events-none'
                              }`}
                            />
                          </td>

                          {/* CÁLCULOS OPCIONAIS: Tara Terminal (Opcional - Unlocked in Acompanhamento and Edicao) */}
                          <td className={`p-0.5 sm:p-1 border-r border-slate-300 text-right ${isFichaFinalized ? '' : 'bg-slate-50/50'}`}>
                            <input
                              type="text"
                              tabIndex={0}
                              data-row={idx}
                              data-field="tareTerminalKg"
                              value={getWeightInputValue(w.id, 'tareTerminalKg', w.tareTerminalKg)}
                              onFocus={(e) => {
                                setEditingCell({
                                  wagonId: w.id,
                                  field: 'tareTerminalKg',
                                  text: formatKg(w.tareTerminalKg),
                                });
                                e.currentTarget.select();
                              }}
                              onBlur={(e) => {
                                commitWeightCell(w.id, 'tareTerminalKg', e.target.value);
                              }}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setEditingCell({
                                  wagonId: w.id,
                                  field: 'tareTerminalKg',
                                  text: raw,
                                });
                              }}
                              onPaste={(e) => handleBulkPaste(e, idx, 'tareTerminalKg')}
                              onKeyDown={(e) => handleInputKeyDown(e, idx, 'tareTerminalKg', w.id)}
                              onDoubleClick={(e) => e.stopPropagation()}
                              placeholder="—"
                              title="Digite ou cole valores em massa (Ctrl+V) copiados do Excel. Use Enter / Setas para navegar."
                              className={`w-full text-right px-1.5 py-0.5 font-mono font-black text-xs sm:text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-600 rounded cursor-text shadow-2xs ${
                                isFichaFinalized
                                  ? 'bg-[#ffff00] text-slate-950 border border-transparent font-black focus:bg-white'
                                  : 'bg-white border border-slate-300 text-slate-950 hover:border-slate-400'
                              }`}
                            />
                          </td>

                          {/* CÁLCULOS OPCIONAIS: Diferença Tara */}
                          <td className="p-0.5 sm:p-1 border-r border-slate-300 text-right font-mono font-black text-xs sm:text-[13px] text-slate-950">
                            {diffTara !== undefined ? (
                              <span
                                className={`px-1.5 py-0.5 rounded font-black ${
                                  isFichaFinalized
                                    ? 'bg-[#ffff00] border border-transparent text-slate-950'
                                    : 'bg-slate-100 border border-slate-200'
                                }`}
                              >
                                {diffTara > 0 ? `+${diffTara.toLocaleString('pt-BR')}` : diffTara.toLocaleString('pt-BR')}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-bold pr-1.5">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>

                {/* Table Footer Totals */}
                <tfoot className="bg-[#1a3568] text-white font-mono uppercase border-t-2 border-blue-950 sticky bottom-0 z-10 shadow-lg">
                  <tr className="bg-[#12254a] text-blue-200 text-xs">
                    <td colSpan={5} className="p-2 text-left font-sans font-bold">
                      <span>Status da Composição: </span>
                      <span className="text-white font-mono font-black">{finalizedWagonsCount} de {totalWagonsCount} fichas finalizadas</span>
                      <span className="ml-1 text-slate-300 font-normal">
                        ({Math.round((finalizedWagonsCount / (totalWagonsCount || 1)) * 100)}%)
                      </span>
                    </td>
                    <td colSpan={7} className="p-2 text-right font-mono">
                      <div className="flex items-center justify-end gap-3 flex-wrap">
                        {wagonsMissingOptionCount > 0 && (
                          <span className="bg-red-600 text-white font-black px-2 py-0.5 rounded shadow-xs text-[11px] animate-pulse">
                            ⚠️ {wagonsMissingOptionCount} VISTORIA(S) PENDENTE(S)
                          </span>
                        )}
                        {isComparativoTalhado && wagonsMissingOptionCount === 0 && (
                          <span className="bg-emerald-600 text-white font-black px-2 py-0.5 rounded shadow-xs text-[11px]">
                            ✅ COMPARATIVO TALHADO 100%
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

      {/* Formalization Modal */}
      {isFormalizeModalOpen && (
        <FormalizarComparativoModal
          train={train}
          onClose={() => setIsFormalizeModalOpen(false)}
          onConfirm={handleConfirmFormalize}
        />
      )}

      {/* Modal de Importação da Balança Dinâmica */}
      {isBalancaModalOpen && (
        <ImportBalancaDinamicaModal
          isOpen={isBalancaModalOpen}
          onClose={() => setIsBalancaModalOpen(false)}
          trainCode={train.trainCode}
          terminalUnit={train.terminalUnit}
          wagons={wagons}
          onApplyWeights={handleApplyBalancaWeights}
        />
      )}

      {/* Modal de Confirmação de Exclusão de Vagão com Senha 0000 */}
      {isDeleteModalOpen && (
        <div
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-150"
          onClick={() => {
            setIsDeleteModalOpen(false);
            setDeletePasswordInput('');
            setDeleteError('');
          }}
        >
          <div
            className="bg-white rounded-lg shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-red-700 text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 font-mono font-bold text-sm">
                <Trash2 className="w-4 h-4 text-red-200" />
                <span>Excluir Linha(s) do Vagão</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsDeleteModalOpen(false);
                  setDeletePasswordInput('');
                  setDeleteError('');
                }}
                className="text-red-200 hover:text-white p-1 rounded hover:bg-red-800 transition-colors cursor-pointer text-base leading-none"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmDeleteWagons} className="p-4 space-y-4 font-mono">
              <div className="bg-red-50 border border-red-200 rounded p-3 text-red-900 space-y-1.5 text-xs">
                <p className="font-bold flex items-center gap-1.5 text-red-700">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Atenção:</span>
                </p>
                <div className="text-[11px] leading-relaxed">
                  {(() => {
                    const targetList = wagons.filter((w) => wagonIdsToDelete.includes(w.id));
                    if (targetList.length === 1) {
                      const tw = targetList[0];
                      return (
                        <p>
                          Você está excluindo o vagão{' '}
                          <strong className="text-red-950 font-black">
                            #{tw.sequence} {tw.wagonNumber ? `(${tw.wagonNumber})` : '(Sem placa)'}
                          </strong>{' '}
                        </p>
                      );
                    }
                    return (
                      <div>
                        <p>
                          Você está excluindo{' '}
                          <strong className="text-red-950 font-black">
                            {targetList.length} linhas de vagões
                          </strong>{' '}
                          da composição:
                        </p>
                        <div className="mt-1.5 max-h-24 overflow-y-auto bg-white/80 p-1.5 rounded border border-red-200 text-[10px] font-bold text-slate-800 flex flex-wrap gap-1">
                          {targetList.map((tw) => (
                            <span key={tw.id} className="bg-red-100 text-red-900 px-1.5 py-0.5 rounded">
                              #{tw.sequence} {tw.wagonNumber || 'Sem placa'}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                  <span>Senha de Confirmação:</span>
                </label>
                <input
                  type="password"
                  value={deletePasswordInput}
                  onChange={(e) => {
                    setDeletePasswordInput(e.target.value);
                    if (deleteError) setDeleteError('');
                  }}
                  placeholder="Digite a senha (0000)"
                  autoFocus
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-red-500 focus:bg-white transition-all font-mono"
                />
                {deleteError && (
                  <p className="text-xs font-bold text-red-600 mt-1.5 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{deleteError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setIsDeleteModalOpen(false);
                    setDeletePasswordInput('');
                    setDeleteError('');
                  }}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-bold uppercase transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-black uppercase flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirmar Exclusão</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmação de Talhe da Composição (Ao tentar baixar todos os vagões como saída) */}
      {isTalheModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full border-2 border-slate-700 overflow-hidden font-mono">
            {/* Modal Header */}
            <div className="bg-[#0f2444] text-white p-3.5 px-4 flex items-center justify-between border-b border-blue-950">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-amber-400 text-slate-950 rounded shadow-xs">
                  <AlertTriangle className="w-4 h-4 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="font-black text-sm uppercase tracking-wide">
                    Confirmação de Talhe da Composição
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelTalhe}
                className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 transition-colors cursor-pointer"
                title="Fechar (Cancela a operação)"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 text-slate-800 text-xs">
              {/* Question / Alert Callout */}
              <div className="bg-amber-50 border-l-4 border-amber-500 p-3.5 rounded-r shadow-2xs space-y-1.5">
                <p className="text-sm font-black text-amber-950 leading-snug">
                  Confirma o talhe do comparativo?
                </p>
                <p className="text-xs text-amber-900 font-sans leading-relaxed">
                  Todos os <strong>{wagons.length} vagões</strong> foram marcados como <strong>saída</strong> e o comparativo será movido para <strong>Finalizados</strong>.
                </p>
              </div>

              {/* Composition Summary */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-2">
                <div className="flex justify-between border-b border-slate-200 pb-1.5">
                  <span className="text-slate-500 font-bold">Trem:</span>
                  <span className="font-black text-blue-900 text-sm">{train?.trainCode}</span>
                </div>
                <div className="flex justify-between border-b border-slate-200 pb-1.5">
                  <span className="text-slate-500 font-bold">Terminal / Ferrovia:</span>
                  <span className="font-bold text-slate-900">{train?.terminalUnit || 'TEG'} • {train?.railroad}</span>
                </div>
              </div>

              {/* Inspection Anomaly Warnings in Pending Talhe */}
              {(() => {
                const pendingList = pendingTalheWagons || [];

                const wagonsWithQuebra = pendingList.filter((w) => {
                  const brutoOrigem = w.grossOriginWeightKg;
                  const brutoTerminal = w.grossTerminalWeightKg;
                  const diffBruto =
                    brutoTerminal !== undefined && brutoOrigem !== undefined
                      ? brutoTerminal - brutoOrigem
                      : undefined;
                  return diffBruto !== undefined && diffBruto <= quebraVistoriaLimit;
                });

                const pendingMissing = wagonsWithQuebra.filter((w) => {
                  const hasOption =
                    w.optionNumber !== undefined &&
                    w.optionNumber !== null &&
                    w.optionNumber !== ('' as any);
                  return !hasOption;
                });

                if (pendingMissing.length > 0) {
                  return (
                    <div className="bg-red-50 border-2 border-red-400 rounded-lg p-3 text-red-950 text-xs space-y-1">
                      <div className="flex items-center gap-2 font-black text-red-800">
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                        <span>AVISO DE VISTORIAS PENDENTES ({pendingMissing.length})</span>
                      </div>
                      <p className="text-[11px] text-red-800 font-sans leading-relaxed">
                        Há <strong>{pendingMissing.length === 1 ? '1 vagão' : `${pendingMissing.length} vagões`}</strong> com quebra abaixo de {quebraVistoriaLimit} kg sem preenchimento da vistoria.
                      </p>
                    </div>
                  );
                }

                if (wagonsWithQuebra.length > 0) {
                  return (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-2.5 text-emerald-900 text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="font-bold">Todos os vagões com quebra possuem status de vistoria preenchidos.</span>
                    </div>
                  );
                }

                return null;
              })()}
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-100 px-4 py-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleCancelTalhe}
                className="px-4 py-2 bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs active:scale-95"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={handleConfirmTalhe}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-md active:scale-95 border border-emerald-800"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                <span>Confirmar Talhe</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmação para Finalizar Comparativo (Mover para Finalizados) */}
      {isFinalizeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-lg shadow-2xl max-w-lg w-full border-2 border-slate-700 overflow-hidden font-mono">
            {/* Modal Header */}
            <div className="bg-[#1e293b] text-white p-3.5 px-4 flex items-center justify-between border-b border-slate-700">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-amber-500 text-slate-950 rounded">
                  <AlertTriangle className="w-4 h-4 stroke-[2.5]" />
                </div>
                <h3 className="font-black text-sm uppercase tracking-wide">
                  Finalizar Comparativo
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFinalizeModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-700 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 text-slate-800">
              {/* Question requested specifically by user */}
              <div className="bg-amber-50 border-l-4 border-amber-500 p-3.5 rounded-r shadow-2xs">
                <p className="text-sm font-black text-amber-950 leading-snug">
                  Deseja mesmo mover o comparativo para finalizados (talhados)? Essa ação é irreversível.
                </p>
              </div>

              {/* Composition Summary */}
              <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs space-y-2">
                <div className="flex justify-between border-b border-slate-200 pb-1">
                  <span className="text-slate-500 font-bold">Composição:</span>
                  <span className="font-black text-blue-900">{train?.trainCode}</span>
                </div>
                <div className="flex justify-between border-b border-slate-200 pb-1">
                  <span className="text-slate-500 font-bold">Terminal / Ferrovia:</span>
                  <span className="font-bold">{train?.terminalUnit || 'TEG'} • {train?.railroad}</span>
                </div>
                <div className="flex justify-between border-b border-slate-200 pb-1">
                  <span className="text-slate-500 font-bold">Total de Vagões:</span>
                  <span className="font-black">
                    {wagons.length === 1 ? '1 vagão' : `${wagons.length} vagões`}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-200 pb-1">
                  <span className="text-slate-500 font-bold">Vagões com Saída:</span>
                  <span className={`font-black ${finalizedWagonsCount === wagons.length ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {finalizedWagonsCount} de {wagons.length}
                  </span>
                </div>
                {wagonsMissingOptionCount > 0 && (
                  <div className="flex justify-between text-red-700 pt-0.5">
                    <span className="font-bold">Vistorias Pendentes:</span>
                    <span className="font-black">
                      {wagonsMissingOptionCount === 1 ? '1 vagão' : `${wagonsMissingOptionCount} vagões`}
                    </span>
                  </div>
                )}
              </div>

              {/* Notice when not all wagons departed */}
              {finalizedWagonsCount < wagons.length && (
                <p className="text-[11px] text-slate-600 font-sans leading-relaxed bg-slate-100 p-2.5 rounded border border-slate-200">
                  ⚠️ <strong>Atenção:</strong> A composição ainda possui{' '}
                  <strong>
                    {wagons.length - finalizedWagonsCount === 1
                      ? '1 vagão sem marcação de saída'
                      : `${wagons.length - finalizedWagonsCount} vagões sem marcação de saída`}
                  </strong>
                  . Ao confirmar, o comparativo será movido para o status <strong>Finalizados</strong> com todos os pesos e registros preservados.
                </p>
              )}
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-100 px-4 py-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsFinalizeModalOpen(false)}
                className="px-4 py-2 bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 rounded text-xs font-bold transition-all cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmFinalize}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                <span>Sim, Mover para Finalizados</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
