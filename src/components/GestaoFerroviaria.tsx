import React, { useState, useMemo, useEffect } from 'react';
import { useRailway } from '../context/RailwayContext';
import {
  Train,
  FileCheck2,
  AlertCircle,
  Clock,
  Layers,
  Scale,
  Search,
  Building2,
  ArrowRight,
  Filter,
  CheckCircle2,
  X,
  Check,
  PlusCircle,
  Calendar,
  FileSpreadsheet,
  AlertTriangle,
  Download,
  ExternalLink,
} from 'lucide-react';
import { downloadPlanilhaBaseComparativo } from '../utils/exportPlanilhaBaseComparativo';
import { TrainForecast, TrainAcceptanceLot, RailwayShiftTrainItem, TerminalUnit } from '../types';
import { DetalhamentoAceiteModal } from './DetalhamentoAceiteModal';
import { isTrainComparativoOk } from '../utils/wagonAnalysis';
import { buildAcceptanceLotsFromTrain } from '../utils/acceptanceLotsBuilder';
import {
  parseBrOrIsoDate,
  SHIFT_SEQUENCE,
  getActiveOperationalCycleKey,
  getCurrentOperationalDayKey,
  getOperationalCycleRange,
} from '../utils/operationalDay';
import { EmblemaGestaoFA } from './EmblemasModulosFA';
import { formatDockingTimeDisplay, isNoDockingTimeValue } from '../utils/formatters';

interface GestaoFerroviariaProps {
  onOpenTrainSequence: (trainId: string) => void;
  onOpenComparative: (trainId: string) => void;
  onCreateShiftReportClick: () => void;
}

export const GestaoFerroviaria: React.FC<GestaoFerroviariaProps> = ({
  onOpenTrainSequence,
  onOpenComparative,
}) => {
  const {
    trains: allTrains,
    activeTerminalId,
    shiftReports,
    operationalCycles,
    acceptTrainForecast,
    acceptCacoForecast,
    updateShiftReportAcceptanceLots,
    showToast,
    defaultTerminalProducts,
  } = useRailway();

  const trains = useMemo(
    () => (allTrains || []).filter((t) => !t.archivedFromDeletedReport),
    [allTrains]
  );

  const [animateLevels, setAnimateLevels] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAnimateLevels(true);
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterDoc, setFilterDoc] = useState<'ALL' | 'PENDENTE' | 'OK'>('ALL');
  const [filterRailroad, setFilterRailroad] = useState<string>('ALL');

  // Registrar Aceite Modal State (Trem ou CACO)
  const [isAceiteModalOpen, setIsAceiteModalOpen] = useState<boolean>(false);
  const [aceiteType, setAceiteType] = useState<'TREM' | 'CACO'>('TREM');

  // Fields for TREM mode
  const [selectedAceiteTerminal, setSelectedAceiteTerminal] = useState<'TEG' | 'TEAG'>('TEG');
  const [selectedTrainId, setSelectedTrainId] = useState<string>('');

  // Fields for CACO mode
  const [cacoTerminal, setCacoTerminal] = useState<'TEG' | 'TEAG' | ''>('');
  const [cacoTrainCode, setCacoTrainCode] = useState<string>('');
  const [cacoRailroad, setCacoRailroad] = useState<string>('');
  const [cacoCommodity, setCacoCommodity] = useState<string>('');
  const [cacoWagonsCount, setCacoWagonsCount] = useState<string>('');

  // Common Aceite fields
  const [aceiteDate, setAceiteDate] = useState<string>('');
  const [aceiteTime, setAceiteTime] = useState<string>('');
  const [aceiteCompConfirmed, setAceiteCompConfirmed] = useState<boolean>(false);
  const [aceiteSubmittedAttempt, setAceiteSubmittedAttempt] = useState<boolean>(false);

  // Alerta de validação para datas/horários fora do Ciclo Relatório Diário atual (07:00 às 06:59 do dia seguinte)
  const [isDistanceWarningOpen, setIsDistanceWarningOpen] = useState<boolean>(false);
  const [distanceWarningInfo, setDistanceWarningInfo] = useState<{
    inputDateStr: string;
    activeCycleKey: string;
    cycleRangeStr: string;
    isBeforeCycle: boolean;
  } | null>(null);
  const [pendingAceiteAction, setPendingAceiteAction] = useState<(() => void) | null>(null);

  const activeOperationalCycleKey = useMemo(
    () => getActiveOperationalCycleKey(shiftReports, operationalCycles),
    [shiftReports, operationalCycles]
  );

  // Validador de ciclo relatório diário atual (07:00 até 06:59 do dia seguinte) para formalização do aceite
  const checkDateTimeDistance = (dateStr: string, timeStr: string) => {
    const cleanDate = (dateStr || '').trim();
    const cleanTime = (timeStr || '').trim();
    const dateMatch = cleanDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const timeMatch = cleanTime.match(/^(\d{1,2}):(\d{2})$/);
    if (!dateMatch || !timeMatch) {
      return null;
    }

    const d = Number(dateMatch[1]);
    const m = Number(dateMatch[2]);
    const y = Number(dateMatch[3]);
    const h = Number(timeMatch[1]);
    const min = Number(timeMatch[2]);
    if (m < 1 || m > 12 || d < 1 || d > 31 || h < 0 || h > 23 || min < 0 || min > 59) {
      return null;
    }

    const inputDate = new Date(y, m - 1, d, h, min, 0, 0);
    if (isNaN(inputDate.getTime())) return null;

    // Resolve o Ciclo Relatório Diário atual (início às 07:00 do dia do ciclo até 06:59 do dia seguinte)
    const activeCycleKey = getActiveOperationalCycleKey(shiftReports, operationalCycles);
    const { startDate: cycleStart, endDate: cycleEnd, fullRangeLabel } =
      getOperationalCycleRange(activeCycleKey);

    const inputOpDayKey = getCurrentOperationalDayKey(inputDate);
    const isOutsideCurrentCycle =
      inputOpDayKey !== activeCycleKey ||
      inputDate.getTime() < cycleStart.getTime() ||
      inputDate.getTime() > cycleEnd.getTime();

    if (isOutsideCurrentCycle) {
      const formattedTime = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      const formattedDate = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;

      return {
        inputDateStr: `${formattedDate} às ${formattedTime}`,
        activeCycleKey,
        cycleRangeStr: fullRangeLabel,
        isBeforeCycle: inputDate.getTime() < cycleStart.getTime(),
      };
    }

    return null;
  };

  const executeAceiteAction = (action: () => void) => {
    const warning = checkDateTimeDistance(aceiteDate, aceiteTime);
    if (warning) {
      setDistanceWarningInfo(warning);
      setPendingAceiteAction(() => action);
      setIsDistanceWarningOpen(true);
    } else {
      action();
      setIsAceiteModalOpen(false);
    }
  };

  // Helper to validate time is real (00:00 to 23:59)
  const isValidTimeHHMM = (val: string): boolean => {
    if (!/^\d{2}:\d{2}$/.test(val)) return false;
    const [h, m] = val.split(':').map(Number);
    return h >= 0 && h <= 23 && m >= 0 && m <= 59;
  };

  // Formatter for Date input with auto-inserted slashes and max 10 chars (DD/MM/AAAA)
  const getTodayDateBr = (): string => {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const handleAceiteDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const isDeleting = raw.length < aceiteDate.length;
    let digits = raw.replace(/\D/g, '').slice(0, 8);

    if (isDeleting) {
      if (aceiteDate.endsWith('/') && raw === aceiteDate.slice(0, -1)) {
        const newDigits = digits.slice(0, -1);
        if (newDigits.length > 4) {
          setAceiteDate(`${newDigits.slice(0, 2)}/${newDigits.slice(2, 4)}/${newDigits.slice(4)}`);
        } else if (newDigits.length > 2) {
          setAceiteDate(`${newDigits.slice(0, 2)}/${newDigits.slice(2)}`);
        } else {
          setAceiteDate(newDigits);
        }
        return;
      }
    }

    // Limit day <= 31
    if (digits.length >= 2) {
      const dd = parseInt(digits.slice(0, 2), 10);
      if (dd > 31) {
        digits = `31${digits.slice(2)}`;
      }
    }

    // Limit month <= 12
    if (digits.length >= 4) {
      const mm = parseInt(digits.slice(2, 4), 10);
      if (mm > 12) {
        digits = `${digits.slice(0, 2)}12${digits.slice(4)}`;
      }
    }

    if (digits.length > 4) {
      setAceiteDate(`${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`);
    } else if (digits.length === 4 && !isDeleting) {
      setAceiteDate(`${digits.slice(0, 2)}/${digits.slice(2)}/`);
    } else if (digits.length > 2) {
      setAceiteDate(`${digits.slice(0, 2)}/${digits.slice(2)}`);
    } else if (digits.length === 2 && !isDeleting) {
      setAceiteDate(`${digits}/`);
    } else {
      setAceiteDate(digits);
    }
  };

  // Formatter for Time input with auto-inserted colon and max 5 chars (HH:MM) limited strictly to real time (00:00 to 23:59)
  const handleAceiteTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const isDeleting = raw.length < aceiteTime.length;
    let digits = raw.replace(/\D/g, '').slice(0, 4);

    if (isDeleting) {
      if (aceiteTime.endsWith(':') && raw === aceiteTime.slice(0, -1)) {
        const newDigits = digits.slice(0, -1);
        setAceiteTime(newDigits);
        return;
      }
      if (digits.length > 2) {
        setAceiteTime(`${digits.slice(0, 2)}:${digits.slice(2)}`);
      } else {
        setAceiteTime(digits);
      }
      return;
    }

    if (!digits) {
      setAceiteTime('');
      return;
    }

    // Step 1: Validate/limit hours (00 to 23)
    // If first digit is > 2, user typed e.g. 3..9 -> convert to 03, 04, etc.
    if (digits.length === 1 && parseInt(digits[0], 10) > 2) {
      digits = `0${digits[0]}`;
    }

    // If 2 or more digits, cap hour at 23
    if (digits.length >= 2) {
      const hh = parseInt(digits.slice(0, 2), 10);
      if (hh > 23) {
        digits = `23${digits.slice(2)}`;
      }
    }

    // Step 2: Validate/limit minutes (00 to 59)
    if (digits.length === 3) {
      const mFirst = parseInt(digits[2], 10);
      if (mFirst > 5) {
        digits = `${digits.slice(0, 2)}5`;
      }
    } else if (digits.length >= 4) {
      const mm = parseInt(digits.slice(2, 4), 10);
      if (mm > 59) {
        digits = `${digits.slice(0, 2)}59`;
      }
    }

    // Format output
    if (digits.length > 2) {
      setAceiteTime(`${digits.slice(0, 2)}:${digits.slice(2, 4)}`);
    } else if (digits.length === 2 && !isDeleting) {
      setAceiteTime(`${digits}:`);
    } else {
      setAceiteTime(digits);
    }
  };

  const handleOpenRegistrarAceiteModal = () => {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const dateBr = `${day}/${month}/${year}`;
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const timeHHMM = `${hours}:${minutes}`;

    setIsAceiteModalOpen(true);
    setIsDistanceWarningOpen(false);
    setDistanceWarningInfo(null);
    setPendingAceiteAction(null);
    setAceiteType('TREM');
    setAceiteSubmittedAttempt(false);
    
    const defaultTerminal = activeTerminalId === 'TEAG' ? 'TEAG' : 'TEG';
    setSelectedAceiteTerminal(defaultTerminal);
    setSelectedTrainId(''); // Não vir nenhum trem pré-selecionado ao abrir o modal
    setAceiteCompConfirmed(false);

    setAceiteDate(dateBr);
    setAceiteTime('');
    setCacoTerminal('');
    setCacoTrainCode('');
    setCacoRailroad('');
    setCacoCommodity('');
    setCacoWagonsCount('');
    setAceiteCompConfirmed(false);
  };

  const handleOpenRegistrarAceiteComTrain = (train: TrainForecast) => {
    setIsAceiteModalOpen(true);
    setAceiteType('TREM');
    setAceiteSubmittedAttempt(false);
    setCacoTerminal('');
    setCacoTrainCode('');
    setCacoRailroad('');
    setCacoCommodity('');
    setCacoWagonsCount('');

    const docEval = evaluateDocStatus(train);
    const terminalUnit =
      docEval.terminalUnit ||
      train.terminalUnit ||
      (train.terminalId === 'term-teag' ? 'TEAG' : 'TEG');
    setSelectedAceiteTerminal(terminalUnit === 'TEAG' ? 'TEAG' : 'TEG');
    setSelectedTrainId(train.id);
    setAceiteCompConfirmed(docEval.comp === 'OK');

    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    setAceiteDate(`${day}/${month}/${year}`);
    setAceiteTime('');
  };

  // Detalhamento de Aceite Modal State (Sincronizado com Relatórios de Turno)
  const [isDetalhamentoModalOpen, setIsDetalhamentoModalOpen] = useState(false);
  const [selectedDetalhamentoTerminal, setSelectedDetalhamentoTerminal] = useState<TerminalUnit>('TEG');

  // Helper to gather all acceptance lots across shift reports and active trains in real-time
  const allAcceptanceLots = useMemo(() => {
    const lots: TrainAcceptanceLot[] = [];
    const addedKeys = new Set<string>();

    (shiftReports || []).forEach((rep) => {
      (rep.acceptanceLots || []).forEach((lot) => {
        const key = `${lot.trainCode}_${lot.client}_${lot.acceptanceTime}_${lot.originName}_${lot.wagonsCount}`;
        if (!addedKeys.has(key)) {
          addedKeys.add(key);
          lots.push(lot);
        }
      });
    });

    // Também garante lotes para trens que já foram aceitos ou estão em descarga no terminal
    (trains || []).forEach((t) => {
      const isEmDescarga =
        t.trainStatus === 'EM_DESCARGA' ||
        t.shiftDocStatus === 'ACEITE' ||
        Boolean(t.acceptanceTime);

      if (isEmDescarga && t.trainStatus !== 'CONCLUIDO') {
        const alreadyExists = lots.some(
          (l) => l.trainCode.trim().toUpperCase() === t.trainCode.trim().toUpperCase()
        );
        if (!alreadyExists) {
          const generatedLots = buildAcceptanceLotsFromTrain(t, t.acceptanceDate, t.acceptanceTime);
          lots.push(...generatedLots);
        }
      }
    });

    return lots;
  }, [shiftReports, trains]);

  const handleOpenDetalhamentoModal = (train?: TrainForecast) => {
    if (train) {
      setSelectedDetalhamentoTerminal(train.terminalUnit === 'TEAG' ? 'TEAG' : 'TEG');
    } else {
      setSelectedDetalhamentoTerminal(activeTerminalId === 'TEAG' ? 'TEAG' : 'TEG');
    }
    setIsDetalhamentoModalOpen(true);
  };

  const handleSaveDetalhamentoLots = (newLots: TrainAcceptanceLot[]) => {
    updateShiftReportAcceptanceLots(newLots);
    showToast('Detalhamento de Aceite sincronizado com o Relatório de Turno!', 'success');
  };

  // Get the latest shift report to parameterize terminal products
  const latestReport = useMemo(() => {
    if (!shiftReports || shiftReports.length === 0) return null;
    return [...shiftReports].sort((a, b) => {
      if (!a.isFinalized && b.isFinalized) return -1;
      if (a.isFinalized && !b.isFinalized) return 1;
      const tA = parseBrOrIsoDate(a.updatedAt || a.createdAt || a.finalizedAt || a.date).getTime();
      const tB = parseBrOrIsoDate(b.updatedAt || b.createdAt || b.finalizedAt || b.date).getTime();
      return tB - tA;
    })[0] || null;
  }, [shiftReports]);

  const tegProductDisplay = (
    defaultTerminalProducts?.TEG ||
    latestReport?.tegTrainProduct ||
    latestReport?.tegProduct ||
    'SOJA'
  ).toUpperCase();

  const teagProductDisplay = (
    defaultTerminalProducts?.TEAG ||
    latestReport?.teagTrainProduct ||
    latestReport?.teagProduct ||
    'AÇÚCAR'
  ).toUpperCase();

  // Helper to find the latest shift report item for a given train code (ordena do mais recente/em andamento para o mais antigo)
  const getTrainReportItem = (trainCode: string, trainId?: string, originalTrainCode?: string) => {
    const code = trainCode.trim().toUpperCase();
    const origCode = originalTrainCode ? originalTrainCode.trim().toUpperCase() : '';
    if (!shiftReports || shiftReports.length === 0) return null;

    const sortedReports = [...shiftReports].sort((a, b) => {
      if (!a.isFinalized && b.isFinalized) return -1;
      if (a.isFinalized && !b.isFinalized) return 1;
      const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tB - tA;
    });

    for (const rep of sortedReports) {
      if (rep.railwayItems) {
        const match = rep.railwayItems.find((item) => {
          if (trainId && (item.trainId === trainId || item.id === `item-dis-${trainId}` || item.id === `item-ant-${trainId}`)) {
            return true;
          }
          const itemCode = item.trainCode.trim().toUpperCase();
          if (itemCode === code) return true;
          if (origCode && itemCode === origCode) return true;
          if (item.originalTrainCode && item.originalTrainCode.trim().toUpperCase() === code) return true;
          return false;
        });
        if (match) return match;
      }
    }
    return null;
  };

  // Helper para obter informações da previsão de encoste e sincronização com os relatórios de turno
  const getDockingTimeInfo = (train: TrainForecast, reportItem?: RailwayShiftTrainItem | null) => {
    const code = train.trainCode.trim().toUpperCase();
    const trainId = train.id;

    // 1. Verifica se o item no relatório de turno atual possui horário de encoste preenchido
    if (reportItem && reportItem.dockingTime && reportItem.dockingTime.trim()) {
      return {
        time: reportItem.dockingTime.trim(),
        isFromPreviousReport: false,
        source: 'RELATÓRIO ATUAL',
      };
    }

    // 2. Se o horário estiver em branco no relatório atual (ex: rascunho de novo relatório salvo sem preencher o horário do trem):
    // Para não ficar em branco, puxar o horário de encoste que imputaram no último relatório de turno e deixá-lo em vermelho.
    if (shiftReports && shiftReports.length > 0) {
      const sortedReports = [...shiftReports].sort((a, b) => {
        const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tB - tA;
      });

      for (const rep of sortedReports) {
        if (rep.railwayItems) {
          const match = rep.railwayItems.find((item) => {
            if (trainId && (item.trainId === trainId || item.id === `item-dis-${trainId}` || item.id === `item-ant-${trainId}`)) {
              return true;
            }
            const itemCode = item.trainCode.trim().toUpperCase();
            if (itemCode === code) return true;
            if (item.originalTrainCode && item.originalTrainCode.trim().toUpperCase() === code) return true;
            return false;
          });

          if (match && match.dockingTime && match.dockingTime.trim()) {
            return {
              time: match.dockingTime.trim(),
              isFromPreviousReport: true,
              source: `ÚLTIMO TURNO (${rep.shiftHorario || 'ANTERIOR'})`,
            };
          }
        }
      }
    }

    // 3. Fallback: Se o trem em si tiver dockingTime nos dados originais/persistidos
    if (train.dockingTime && train.dockingTime.trim()) {
      return {
        time: train.dockingTime.trim(),
        isFromPreviousReport: true,
        source: 'ÚLTIMO TURNO',
      };
    }

    // 4. Sem previsão informada
    return {
      time: '--:--',
      isFromPreviousReport: true,
      source: 'SEM PREVISÃO',
    };
  };

  // Helper to evaluate if documentation is OK based on CONFERENCIA, DIGITAÇÃO, CONFRONTO, and COMPARATIVO
  const evaluateDocStatus = (train: TrainForecast) => {
    const reportItem = getTrainReportItem(train.trainCode, train.id);

    const confRaw = reportItem?.conferenceStatus || train.conferenceStatus || 'NÃO REALIZADA';
    const typRaw = reportItem?.typingStatus || train.typingStatus || 'NÃO REALIZADA';
    const confrRaw = reportItem?.confrontationStatus || train.confrontationStatus || 'NÃO REALIZADA';

    // Regra do Usuário:
    // O comparativo só fica OK se houver vagões E NÃO houver pendências de ANALISAR
    // nas colunas CLIENTE e ORIGEM/TRANSBORDO.
    const isCompOk = isTrainComparativoOk(train);

    const isConfOk = confRaw === 'REALIZADA';
    const isTypOk = typRaw === 'REALIZADA';
    const isConfrOk = confrRaw === 'REALIZADA';

    // Status "DOC PENDENTE" / "DOC OK" parametrizado com CONF, DIG, CONFR e COMP
    const isOk = isConfOk && isTypOk && isConfrOk && isCompOk;
    const dockingInfo = getDockingTimeInfo(train, reportItem);

    const isTrainAcceptedAuthoritative =
      train.trainStatus === 'EM_DESCARGA' ||
      train.trainStatus === 'CONCLUIDO' ||
      train.shiftDocStatus === 'ACEITE' ||
      Boolean(train.acceptanceTime && train.acceptanceTime.trim());

    const resolvedShiftDocStatus = isTrainAcceptedAuthoritative
      ? 'ACEITE'
      : (reportItem?.docStatus || train.shiftDocStatus);

    const resolvedDockingTime =
      isTrainAcceptedAuthoritative && train.acceptanceTime?.trim()
        ? train.acceptanceTime.trim()
        : dockingInfo.time;

    const rawClient = reportItem
      ? (reportItem.client || '').trim()
      : (train.client || '').trim();
    const cleanClient = rawClient.toLowerCase() === 'geral' ? '' : rawClient;
    const rawRailroad = reportItem
      ? (reportItem.railroad || '').trim()
      : (train.railroad || '').trim();

    return {
      isOk,
      conf: isConfOk ? 'OK' : 'PENDENTE',
      typ: isTypOk ? 'OK' : 'PENDENTE',
      comp: isCompOk ? 'OK' : 'PENDENTE',
      confr: isConfrOk ? 'OK' : 'PENDENTE',
      reportItem,
      trainCode: reportItem?.trainCode || train.trainCode,
      dockingTime: resolvedDockingTime,
      dockingInfo: isTrainAcceptedAuthoritative && train.acceptanceTime?.trim()
        ? { ...dockingInfo, time: train.acceptanceTime.trim(), isFromPreviousReport: false }
        : dockingInfo,
      client: cleanClient,
      railroad: rawRailroad,
      commodity: reportItem?.commodity || train.commodity,
      wagonsCount: isCompOk ? train.wagons.length : (reportItem?.wagonsCount || train.wagonsCount),
      terminalUnit: reportItem?.terminalUnit || train.terminalUnit,
      shiftDocStatus: resolvedShiftDocStatus,
      antecipacaoSetAt:
        resolvedShiftDocStatus === 'ANTECIPAÇÃO'
          ? train.antecipacaoSetAt || reportItem?.antecipacaoSetAt
          : undefined,
      docArrivalTime: reportItem?.docArrivalTime || train.shiftDocArrivalTime,
    };
  };

  // Filter trains
  const filteredTrains = trains.filter((t) => {
    const docEval = evaluateDocStatus(t);
    const currentCode = docEval.trainCode || t.trainCode || '';
    const currentCommodity = docEval.commodity || t.commodity || '';
    const currentRailroad = docEval.railroad || t.railroad || '';
    const currentOrigin = t.origin || '';
    const currentTerminal =
      docEval.terminalUnit ||
      t.terminalUnit ||
      (t.terminalId === 'term-teag' ? 'TEAG' : 'TEG');

    const matchesTerminal =
      activeTerminalId === 'ALL' ||
      t.terminalId === activeTerminalId ||
      (activeTerminalId === 'term-teg' && currentTerminal === 'TEG') ||
      (activeTerminalId === 'term-teag' && currentTerminal === 'TEAG');

    const termLower = searchTerm.toLowerCase();
    const matchesSearch =
      !termLower ||
      currentCode.toLowerCase().includes(termLower) ||
      currentCommodity.toLowerCase().includes(termLower) ||
      currentRailroad.toLowerCase().includes(termLower) ||
      currentOrigin.toLowerCase().includes(termLower);

    const matchesDoc =
      filterDoc === 'ALL' ||
      (filterDoc === 'OK' && docEval.isOk) ||
      (filterDoc === 'PENDENTE' && !docEval.isOk);

    const matchesRailroad =
      filterRailroad === 'ALL' || currentRailroad.toUpperCase() === filterRailroad.toUpperCase();

    return matchesTerminal && matchesSearch && matchesDoc && matchesRailroad;
  });

  // Categories
  const finalizados: TrainForecast[] = [];
  const emDescarga: TrainForecast[] = [];
  const antecipacao: TrainForecast[] = [];

  filteredTrains.forEach((train) => {
    const wagonsArr = train.wagons || [];
    const dischargedWagonsCount = wagonsArr.filter((w) => w.isDischarged).length;
    const isFullyDischarged =
      wagonsArr.length > 0 && dischargedWagonsCount === wagonsArr.length;
    const isCompleted = train.trainStatus === 'CONCLUIDO' || isFullyDischarged;

    if (isCompleted) {
      finalizados.push(train);
      return;
    }

    const docEval = evaluateDocStatus(train);
    const shiftDocStatus = docEval.shiftDocStatus;

    const isAccepted =
      train.trainStatus === 'EM_DESCARGA' ||
      train.shiftDocStatus === 'ACEITE' ||
      Boolean(train.acceptanceTime && train.acceptanceTime.trim()) ||
      shiftDocStatus === 'ACEITE';

    if (isAccepted) {
      emDescarga.push(train);
    } else {
      antecipacao.push(train);
    }
  });

  // Ordenação da lista "PREVISÕES DE ENCOSTE (ANTECIPAÇÃO)":
  // 1) Trens definidos como ANTECIPAÇÃO aparecem no topo, do mais antigo (definido primeiro) para o mais recente;
  //    quando um trem que estava em S/DOC é alterado para ANTECIPAÇÃO, recebe timestamp atual e vai para o final da lista de ANTECIPAÇÃO.
  // 2) Trens ainda em S/DOC permanecem abaixo dos trens já definidos como ANTECIPAÇÃO, ordenados do mais antigo para o mais recente.
  const parseEpochMs = (value?: string, treatIsoSpaceAsUtc: boolean = false): number | null => {
    if (!value || !value.trim()) return null;
    const clean = value.trim();
    if (/^\d{4}-\d{2}-\d{2}T/.test(clean)) {
      const parsed = Date.parse(clean);
      if (Number.isFinite(parsed)) return parsed;
    }
    if (treatIsoSpaceAsUtc && /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(:\d{2})?$/.test(clean)) {
      const isoUtc = clean.replace(/\s+/, 'T') + (clean.length === 16 ? ':00Z' : 'Z');
      const parsed = Date.parse(isoUtc);
      if (Number.isFinite(parsed)) return parsed;
    }
    const d = parseBrOrIsoDate(clean);
    const ms = d.getTime();
    return Number.isFinite(ms) ? ms : null;
  };

  const reportsOldestFirst = [...(shiftReports || [])].sort((a, b) => {
    const dateA = parseBrOrIsoDate(a.date).getTime();
    const dateB = parseBrOrIsoDate(b.date).getTime();
    if (dateA !== dateB) return dateA - dateB;
    const shiftA = SHIFT_SEQUENCE.indexOf(a.shiftHorario);
    const shiftB = SHIFT_SEQUENCE.indexOf(b.shiftHorario);
    if (shiftA !== shiftB) return shiftA - shiftB;
    const createdA = parseEpochMs(a.createdAt, true) ?? 0;
    const createdB = parseEpochMs(b.createdAt, true) ?? 0;
    return createdA - createdB;
  });

  const getAntecipacaoSortMeta = (train: TrainForecast): { isSdoc: boolean; timestampMs: number } => {
    const docEval = evaluateDocStatus(train);
    const isSdoc = docEval.shiftDocStatus === 'S/DOC';

    if (isSdoc) {
      const sdocTs =
        parseEpochMs(docEval.docArrivalTime, false) ??
        parseEpochMs(train.createdAt, true) ??
        Number.MAX_SAFE_INTEGER;
      return { isSdoc: true, timestampMs: sdocTs };
    }

    // 1. Timestamp explícito de quando o trem foi definido como ANTECIPAÇÃO
    const explicitTs =
      parseEpochMs(docEval.antecipacaoSetAt, false) ??
      parseEpochMs(train.antecipacaoSetAt, false) ??
      parseEpochMs(docEval.reportItem?.antecipacaoSetAt, false);
    if (explicitTs !== null) {
      return { isSdoc: false, timestampMs: explicitTs };
    }

    // 2. Fallback para registros legados sem antecipacaoSetAt: busca no histórico de relatórios
    const codeUpper = (docEval.trainCode || train.trainCode || '').trim().toUpperCase();
    for (const rep of reportsOldestFirst) {
      const match = (rep.railwayItems || []).find((item) => {
        if (item.docStatus !== 'ANTECIPAÇÃO') return false;
        if (
          train.id &&
          (item.trainId === train.id ||
            item.id === train.id ||
            item.id === `item-ant-${train.id}` ||
            item.id === `item-dis-${train.id}`)
        ) {
          return true;
        }
        const itemCode = (item.trainCode || '').trim().toUpperCase();
        if (codeUpper && itemCode === codeUpper) return true;
        if (codeUpper && item.originalTrainCode && item.originalTrainCode.trim().toUpperCase() === codeUpper) {
          return true;
        }
        return false;
      });

      if (match) {
        const matchExplicit = parseEpochMs(match.antecipacaoSetAt, false);
        if (matchExplicit !== null) {
          return { isSdoc: false, timestampMs: matchExplicit };
        }
        const repTs = parseEpochMs(rep.createdAt || rep.updatedAt || rep.finalizedAt, true);
        const arrivalOrCreatedTs =
          parseEpochMs(match.docArrivalTime, false) ?? parseEpochMs(train.createdAt, true);
        if (repTs !== null && arrivalOrCreatedTs !== null) {
          return { isSdoc: false, timestampMs: Math.max(repTs, arrivalOrCreatedTs) };
        }
        if (arrivalOrCreatedTs !== null) return { isSdoc: false, timestampMs: arrivalOrCreatedTs };
        if (repTs !== null) return { isSdoc: false, timestampMs: repTs };
      }
    }

    const fallbackTs =
      parseEpochMs(docEval.docArrivalTime, false) ??
      parseEpochMs(train.createdAt, true) ??
      Number.MAX_SAFE_INTEGER;
    return { isSdoc: false, timestampMs: fallbackTs };
  };

  const sortMetaMap = new Map<string, { isSdoc: boolean; timestampMs: number }>();
  antecipacao.forEach((train) => {
    sortMetaMap.set(train.id, getAntecipacaoSortMeta(train));
  });

  antecipacao.sort((a, b) => {
    const metaA = sortMetaMap.get(a.id)!;
    const metaB = sortMetaMap.get(b.id)!;
    if (metaA.isSdoc !== metaB.isSdoc) {
      return metaA.isSdoc ? 1 : -1;
    }
    if (metaA.timestampMs !== metaB.timestampMs) {
      return metaA.timestampMs - metaB.timestampMs;
    }
    return (a.trainCode || '').localeCompare(b.trainCode || '', 'pt-BR');
  });

  // Separate EM DESCARGA by Terminals (TEG vs TEAG)
  const getResolvedTerminal = (t: TrainForecast): 'TEG' | 'TEAG' | 'OUTROS' => {
    const unit = t.terminalUnit || (t.terminalId === 'term-teag' ? 'TEAG' : t.terminalId === 'term-teg' ? 'TEG' : undefined);
    if (unit === 'TEAG') return 'TEAG';
    if (unit === 'TEG') return 'TEG';
    if (t.terminalName?.includes('TEAG')) return 'TEAG';
    if (t.terminalName?.includes('TEG')) return 'TEG';
    return 'OUTROS';
  };
  const emDescargaTeg = emDescarga.filter((t) => getResolvedTerminal(t) === 'TEG');
  const emDescargaTeag = emDescarga.filter((t) => getResolvedTerminal(t) === 'TEAG');
  const emDescargaOutros = emDescarga.filter((t) => getResolvedTerminal(t) === 'OUTROS');

  const railroadsList = Array.from(new Set(trains.map((t) => (t.railroad || '').toUpperCase()).filter(Boolean)));

  // Helper para formatar o produto nos cards: remove 'VHP' quando Açúcar
  const formatCommodityDisplay = (commodity: string | undefined): string => {
    if (!commodity) return '';
    if (/aç[uú]car/i.test(commodity)) {
      return commodity.replace(/\s*VHP/gi, '').trim();
    }
    return commodity;
  };

  // Helper renderer for EM DESCARGA (ACEITE) cards
  const renderEmDescargaCard = (train: TrainForecast, terminalType: 'TEG' | 'TEAG' | 'OUTROS') => {
    const dischargedWagonsCount = train.wagons.filter((w) => w.isDischarged).length;
    const totalWagons = train.wagonsCount || train.wagons.length || 1;
    const progressPercent = Math.min(100, Math.round((dischargedWagonsCount / totalWagons) * 100));
    const docEval = evaluateDocStatus(train);

    const borderAccent =
      terminalType === 'TEG'
        ? 'border-l-4 border-l-orange-500 hover:border-l-orange-600'
        : terminalType === 'TEAG'
        ? 'border-l-4 border-l-sky-500 hover:border-l-sky-600'
        : 'border-l-4 border-l-purple-600 hover:border-l-purple-700';

    const progressBg =
      terminalType === 'TEG'
        ? 'bg-orange-50/70 border-orange-200/90 text-orange-950'
        : terminalType === 'TEAG'
        ? 'bg-sky-50/70 border-sky-200/90 text-sky-950'
        : 'bg-purple-50/70 border-purple-200/90 text-purple-950';

    const progressBarFill =
      terminalType === 'TEG'
        ? 'bg-orange-500'
        : terminalType === 'TEAG'
        ? 'bg-sky-500'
        : 'bg-purple-600';

    return (
      <div
        key={train.id}
        className={`bg-white ${borderAccent} border-r border-t border-b border-slate-200 hover:border-slate-300 rounded-xl shadow-xs hover:shadow-md transition-all p-3.5 space-y-3 text-xs`}
      >
        {/* Top Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 pb-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="bg-slate-900 text-white font-mono font-black text-xs px-2.5 py-1 rounded-lg border border-slate-800 shadow-2xs tracking-wider inline-flex items-center gap-1.5">
              <Train className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{train.trainCode}</span>
            </span>
            <span
              className={`px-2.5 py-1 rounded-md border text-xs font-mono font-black uppercase tracking-wide shadow-2xs ${
                terminalType === 'TEG'
                  ? 'bg-orange-100 text-orange-950 border-orange-300'
                  : terminalType === 'TEAG'
                  ? 'bg-sky-100 text-sky-950 border-sky-300'
                  : 'bg-purple-100 text-purple-950 border-purple-300'
              }`}
            >
              {terminalType}
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-600 animate-pulse"></span>
            EM OPERAÇÃO
          </span>
        </div>

        {/* Horário de Aceite Display */}
        {(() => {
          const reportItem = getTrainReportItem(train.trainCode);
          const acceptanceLot = allAcceptanceLots.find(
            (l) => l.trainCode.trim().toUpperCase() === train.trainCode.trim().toUpperCase()
          );

          const acceptanceTime =
            train.acceptanceTime ||
            acceptanceLot?.acceptanceTime ||
            (!isNoDockingTimeValue(reportItem?.dockingTime) ? reportItem?.dockingTime : undefined) ||
            (!isNoDockingTimeValue(train.dockingTime) ? train.dockingTime : undefined);

          const acceptanceDate =
            train.acceptanceDate ||
            acceptanceLot?.date ||
            (reportItem?.docArrivalTime ? reportItem.docArrivalTime.split(' ')[0] : '');

          return (
            <div className="bg-emerald-50/90 border border-emerald-200/90 px-3 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs font-mono shadow-2xs">
              <div className="flex items-center gap-1.5 text-emerald-950 font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-[11px] font-extrabold uppercase tracking-tight text-emerald-900">
                  HORÁRIO DE ACEITE:
                </span>
              </div>
              <strong className="text-xs font-black text-emerald-950 bg-emerald-200/90 px-2.5 py-0.5 rounded-md border border-emerald-300 shadow-2xs">
                {acceptanceTime ? `${acceptanceTime}${acceptanceDate ? ` (${acceptanceDate})` : ''}` : 'ACEITO'}
              </strong>
            </div>
          );
        })()}

        {/* Info & Commodities */}
        {(() => {
          const acceptanceLot = allAcceptanceLots.find(
            (l) => l.trainCode.trim().toUpperCase() === train.trainCode.trim().toUpperCase()
          );

          const resolvedClient = acceptanceLot?.client?.trim() || docEval.client || '';
          const resolvedRailroad = docEval.railroad || '';

          return (
            <div className="grid grid-cols-3 gap-2 bg-slate-50/90 border border-slate-200/80 p-2.5 rounded-lg text-[11px]">
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase block tracking-wider">Produto:</span>
                <strong className="text-slate-900 font-bold block truncate">
                  {formatCommodityDisplay(acceptanceLot?.product || train.commodity)}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase block tracking-wider">Cliente:</span>
                <span className={`block truncate ${resolvedClient ? 'text-slate-800 font-bold' : 'text-slate-400 italic font-medium'}`}>
                  {resolvedClient || 'Não informado'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase block tracking-wider">Ferrovia:</span>
                <strong className={`block truncate ${resolvedRailroad ? 'text-slate-900 font-bold uppercase' : 'text-slate-400 italic font-medium'}`}>
                  {resolvedRailroad || 'Não informado'}
                </strong>
              </div>
            </div>
          );
        })()}

        {/* Discharge Progress Bar */}
        <div className={`${progressBg} border p-2.5 rounded-lg text-[11px] space-y-1.5 shadow-2xs`}>
          <div className="flex items-center justify-between font-mono font-bold">
            <span className="text-[10px] font-extrabold uppercase tracking-tight flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${progressBarFill}`}></span>
              Progresso de Descarga:
            </span>
            <div className="text-xs font-black">
              {dischargedWagonsCount} / {train.wagonsCount} vagões ({progressPercent}%)
            </div>
          </div>
          <div className="w-full bg-slate-200/80 rounded-full h-2.5 overflow-hidden border border-slate-300/50">
            <div
              className={`${progressBarFill} h-full transition-all duration-1000 ease-out rounded-full`}
              style={{ width: animateLevels ? `${progressPercent}%` : '0%' }}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => onOpenComparative(train.id)}
              className={`px-3.5 py-2 ${
                docEval.comp === 'OK'
                  ? 'bg-emerald-600 hover:bg-emerald-500 shadow-md border-emerald-400/40'
                  : 'bg-rose-600 hover:bg-rose-500 font-black shadow-md border-rose-400/40 ring-2 ring-rose-400/30'
              } text-white font-extrabold rounded-lg text-xs flex items-center gap-2 transition-all cursor-pointer font-mono uppercase tracking-wider active:scale-95 border`}
            >
              <Scale className="w-4 h-4 text-white" />
              <span>COMPARATIVO DESCARGA</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <a
              href={`${window.location.origin}${window.location.pathname}?comparativo=${encodeURIComponent(train.id)}&standalone=1`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 bg-purple-700 hover:bg-purple-800 text-white font-extrabold rounded-lg text-xs flex items-center gap-1.5 transition-all cursor-pointer font-mono uppercase tracking-wider border border-purple-600 shadow-sm active:scale-95"
              title="Abrir este comparativo em uma nova aba independente do navegador"
            >
              <ExternalLink className="w-3.5 h-3.5 text-purple-200" />
              <span>Nova Aba</span>
            </a>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Header Padronizado */}
      <div className="bg-slate-100 border border-slate-300 rounded-xl p-4 text-slate-900 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-12 h-12 bg-white rounded-xl shadow-md border border-slate-200/90 flex items-center justify-center shrink-0">
            <EmblemaGestaoFA className="w-7 h-7" idSuffix="gf-top" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-slate-900 font-mono tracking-tight uppercase">
                GESTÃO FERROVIÁRIA DE COMPOSIÇÕES
              </h2>
            </div>
            <p className="text-xs text-slate-700 mt-0.5">
              Acompanhamento de previsões e descargas dos terminais.
            </p>
          </div>
        </div>
      </div>
      {/* Main Content Area */}
      {filteredTrains.length === 0 ? (
        <div className="bg-white border border-slate-300 rounded p-10 text-center text-slate-500 space-y-2">
          <Train className="w-10 h-10 text-slate-400 mx-auto" />
          <p className="text-xs font-semibold">Nenhuma composição encontrada.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* CATEGORY 1: EM DESCARGA (ACEITE) - PURPLE MAIN THEME, SPLIT BY TERMINALS */}
          <div className="space-y-3 bg-purple-950/5 p-3 rounded-xl border border-purple-200/80 shadow-2xs">
            <div className="bg-purple-900 text-white border border-purple-800 px-3.5 py-2.5 rounded-lg shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-400 animate-pulse"></span>
                <h3 className="text-xs font-black font-mono tracking-wider uppercase text-purple-100 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-purple-300" />
                  EM DESCARGA (ACEITE)
                </h3>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleOpenRegistrarAceiteModal}
                  className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-lg flex items-center gap-2 transition-all cursor-pointer shadow-md font-mono uppercase tracking-wider active:scale-95 border border-emerald-300"
                >
                  <CheckCircle2 className="w-4 h-4 text-slate-950" />
                  <span>REGISTRAR ENCOSTE</span>
                </button>
              </div>
            </div>

              {/* SUB-SECTION: TEG & TEAG TERMINAL BAYS */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* TEG TERMINAL BAY */}
                <div className="bg-white border-2 border-purple-300 rounded-lg shadow-xs overflow-hidden flex flex-col justify-between hover:border-purple-400 transition-colors">
                  <div className="bg-gradient-to-r from-purple-900 via-orange-600 to-amber-600 text-white px-3.5 py-2 flex items-center justify-between border-b border-purple-200">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-orange-200" />
                      <span className="font-mono font-black text-xs uppercase tracking-wide">
                        TERMINAL TEG - {tegProductDisplay}
                      </span>
                    </div>
                    <span className="bg-orange-950/60 text-orange-100 text-[10px] font-mono font-bold px-2 py-0.5 rounded border border-orange-400/40">
                      {emDescargaTeg.length} {emDescargaTeg.length === 1 ? 'Trem em Descarga' : 'Trens em Descarga'}
                    </span>
                  </div>

                  <div className="p-3 flex-1 space-y-3 bg-purple-50/20">
                    {emDescargaTeg.length === 0 ? (
                      <div className="p-6 text-center text-slate-400 space-y-1 bg-white/80 rounded border border-dashed border-purple-200">
                        <Train className="w-8 h-8 text-purple-300 mx-auto" />
                        <p className="text-xs font-bold text-slate-600">Nenhum trem em descarga no momento no TEG</p>
                        <p className="text-[10px]">Aguardando manobra/encoste de próxima composição.</p>
                      </div>
                    ) : (
                      emDescargaTeg.map((train) => renderEmDescargaCard(train, 'TEG'))
                    )}
                  </div>
                </div>

                {/* TEAG TERMINAL BAY */}
                <div className="bg-white border-2 border-purple-300 rounded-lg shadow-xs overflow-hidden flex flex-col justify-between hover:border-purple-400 transition-colors">
                  <div className="bg-gradient-to-r from-purple-900 via-sky-600 to-indigo-600 text-white px-3.5 py-2 flex items-center justify-between border-b border-purple-200">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-sky-200" />
                      <span className="font-mono font-black text-xs uppercase tracking-wide">
                        TERMINAL TEAG - {teagProductDisplay}
                      </span>
                    </div>
                    <span className="bg-sky-950/60 text-sky-100 text-[10px] font-mono font-bold px-2 py-0.5 rounded border border-sky-400/40">
                      {emDescargaTeag.length} {emDescargaTeag.length === 1 ? 'Trem em Descarga' : 'Trens em Descarga'}
                    </span>
                  </div>

                  <div className="p-3 flex-1 space-y-3 bg-purple-50/20">
                    {emDescargaTeag.length === 0 ? (
                      <div className="p-6 text-center text-slate-400 space-y-1 bg-white/80 rounded border border-dashed border-purple-200">
                        <Train className="w-8 h-8 text-purple-300 mx-auto" />
                        <p className="text-xs font-bold text-slate-600">Nenhum trem em descarga no momento no TEAG</p>
                        <p className="text-[10px]">Aguardando manobra/encoste de próxima composição.</p>
                      </div>
                    ) : (
                      emDescargaTeag.map((train) => renderEmDescargaCard(train, 'TEAG'))
                    )}
                  </div>
                </div>
              </div>

              {/* Other Terminals Fallback if any */}
              {emDescargaOutros.length > 0 && (
                <div className="space-y-2 pt-2">
                  <span className="text-[11px] font-mono font-bold text-slate-500 uppercase">OUTROS TERMINAIS:</span>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {emDescargaOutros.map((train) => renderEmDescargaCard(train, 'OUTROS'))}
                  </div>
                </div>
              )}
            </div>

          {/* CATEGORY 2: PREVISÕES DE ENCOSTE (ANTECIPAÇÃO) - TEAL THEME */}
          {antecipacao.length > 0 && (
            <div className="space-y-3">
              <div className="bg-teal-900 text-white border border-teal-800 px-3.5 py-2.5 rounded-lg shadow-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-teal-400 animate-pulse"></span>
                  <Clock className="w-4 h-4 text-teal-300" />
                  <h3 className="text-xs font-black font-mono tracking-wider uppercase text-white">
                    PREVISÕES DE ENCOSTE (ANTECIPAÇÃO)
                  </h3>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="bg-teal-950/70 text-teal-200 text-[10px] font-mono font-bold px-2.5 py-1 rounded-md border border-teal-700/60 shadow-2xs">
                    {antecipacao.length} {antecipacao.length === 1 ? 'Composição em Antecipação' : 'Composições em Antecipação'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {antecipacao.map((train) => {
                  const docEval = evaluateDocStatus(train);
                  const isSdoc = (docEval.shiftDocStatus || '').trim().toUpperCase() === 'S/DOC';
                  const terminalUnit =
                    docEval.terminalUnit ||
                    train.terminalUnit ||
                    (train.terminalId === 'term-teg'
                      ? 'TEG'
                      : train.terminalId === 'term-teag'
                      ? 'TEAG'
                      : train.terminalName?.includes('TEG')
                      ? 'TEG'
                      : 'TEAG');

                  return (
                    <div
                      key={train.id}
                      className="bg-white border-l-4 border-l-teal-600 border-r border-t border-b border-slate-200 hover:border-slate-300 rounded-xl shadow-xs hover:shadow-md transition-all p-3.5 space-y-3 text-xs"
                    >
                      {/* Top Header Row */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 pb-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="bg-slate-900 text-white font-mono font-black text-xs px-2.5 py-1 rounded-lg border border-slate-800 shadow-2xs tracking-wider inline-flex items-center gap-1.5">
                            <Train className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{docEval.trainCode || train.trainCode}</span>
                          </span>
                          <span
                            className={`px-2.5 py-1 rounded-md border text-xs font-mono font-black uppercase tracking-wide shadow-2xs ${
                              terminalUnit === 'TEG'
                                ? 'bg-orange-100 text-orange-950 border-orange-300'
                                : 'bg-sky-100 text-sky-950 border-sky-300'
                            }`}
                          >
                            {terminalUnit}
                          </span>
                        </div>

                        {/* Automatic Doc Status Badge */}
                        {isSdoc ? (
                          <span
                            title="(Status S/DOC)"
                            className="bg-rose-100 text-rose-950 border border-rose-400 text-[10px] font-black px-2.5 py-1 rounded-md flex items-center gap-1.5 uppercase shadow-2xs"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                            S/DOC RECEBIDA
                          </span>
                        ) : docEval.isOk ? (
                          <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px] font-black px-2.5 py-1 rounded-md flex items-center gap-1.5 uppercase shadow-2xs">
                            <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
                            DOC OK
                          </span>
                        ) : (
                          <span className="bg-rose-100 text-rose-900 border border-rose-300 text-[10px] font-black px-2.5 py-1 rounded-md flex items-center gap-1.5 uppercase shadow-2xs">
                            <AlertCircle className="w-3.5 h-3.5 text-rose-700" />
                            DOC PENDENTE
                          </span>
                        )}
                      </div>

                      {/* Prominent Estimated Encoste Time Display */}
                      <div className={`px-3 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs font-mono shadow-2xs border transition-all ${
                        docEval.dockingInfo.isFromPreviousReport
                          ? 'bg-slate-100 border-slate-300'
                          : 'bg-teal-50/90 border-teal-200/90'
                      }`}>
                        <div className="flex items-center gap-2 font-bold">
                          <Clock className={`w-4 h-4 shrink-0 ${docEval.dockingInfo.isFromPreviousReport ? 'text-slate-500' : 'text-teal-600'}`} />
                          <span className={`text-[11px] font-extrabold uppercase tracking-tight ${docEval.dockingInfo.isFromPreviousReport ? 'text-slate-700' : 'text-teal-900'}`}>
                            PREVISÃO DE ENCOSTE:
                          </span>
                        </div>
                        {docEval.dockingInfo.isFromPreviousReport ? (
                          <div
                            className="flex items-center gap-1.5"
                            title="Horário puxado do último relatório de turno porque o rascunho atual está com o horário em branco"
                          >
                            <span className="text-slate-800 font-mono font-black text-xs px-2 py-0.5 bg-white border border-slate-300 rounded shadow-2xs">
                              {formatDockingTimeDisplay(docEval.dockingInfo.time)}
                            </span>
                            <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-tight">
                              (Último Turno)
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="text-teal-950 font-mono font-black text-xs px-2 py-0.5 bg-white border border-teal-300 rounded shadow-2xs">
                              {formatDockingTimeDisplay(docEval.dockingInfo.time)}
                            </span>
                            <span className="text-[10px] font-extrabold text-teal-700 uppercase tracking-tight">
                              (Atualizado)
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Info & Details */}
                      <div className="grid grid-cols-3 gap-2 bg-slate-50/90 border border-slate-200/80 p-2.5 rounded-lg text-[11px]">
                        <div>
                          <span className="text-[10px] text-slate-500 font-bold uppercase block tracking-wider">Produto:</span>
                          <strong className="text-slate-900 font-bold block truncate">
                            {formatCommodityDisplay(docEval.commodity || train.commodity)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 font-bold uppercase block tracking-wider">Cliente:</span>
                          <span className={`block truncate ${docEval.client ? 'text-slate-800 font-bold' : 'text-slate-400 italic font-medium'}`}>
                            {docEval.client || 'Não informado'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 font-bold uppercase block tracking-wider">Ferrovia:</span>
                          <strong className={`block truncate ${docEval.railroad ? 'text-slate-900 font-bold uppercase' : 'text-slate-400 italic font-medium'}`}>
                            {docEval.railroad || 'Não informado'}
                          </strong>
                        </div>
                      </div>

                      {/* Checklist Statuses - Confecção da Documentação */}
                      <div className="bg-slate-50/90 border border-slate-200/90 p-2.5 rounded-lg space-y-2 font-mono">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-700 font-extrabold uppercase tracking-wide flex items-center gap-1.5">
                            <FileCheck2 className="w-3.5 h-3.5 text-slate-500" />
                            Documentação:
                          </span>
                          <span className="bg-slate-200/80 text-slate-800 font-bold px-2 py-0.5 rounded text-[10px]">
                            Vagões: {docEval.wagonsCount || train.wagonsCount}
                          </span>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5 text-[10px] font-mono text-center">
                          <div className={`px-1.5 py-1 rounded-md border font-extrabold flex items-center justify-center gap-1 transition-colors shadow-2xs ${
                            docEval.conf === 'OK'
                              ? 'bg-emerald-100/90 text-emerald-950 border-emerald-300'
                              : 'bg-rose-100/90 text-rose-950 border-rose-300'
                          }`}>
                            <span className="opacity-75">CONFERENCIA:</span>
                            <span className="font-black">{docEval.conf}</span>
                          </div>

                          <div className={`px-1.5 py-1 rounded-md border font-extrabold flex items-center justify-center gap-1 transition-colors shadow-2xs ${
                            docEval.typ === 'OK'
                              ? 'bg-emerald-100/90 text-emerald-950 border-emerald-300'
                              : 'bg-rose-100/90 text-rose-950 border-rose-300'
                          }`}>
                            <span className="opacity-75">DIGITAÇÃO:</span>
                            <span className="font-black">{docEval.typ}</span>
                          </div>

                          <div className={`px-1.5 py-1 rounded-md border font-extrabold flex items-center justify-center gap-1 transition-colors shadow-2xs ${
                            docEval.confr === 'OK'
                              ? 'bg-emerald-100/90 text-emerald-950 border-emerald-300'
                              : 'bg-rose-100/90 text-rose-950 border-rose-300'
                          }`}>
                            <span className="opacity-75">CONFRONTO:</span>
                            <span className="font-black">{docEval.confr}</span>
                          </div>

                          <div className={`px-1.5 py-1 rounded-md border font-extrabold flex items-center justify-center gap-1 transition-colors shadow-2xs ${
                            docEval.comp === 'OK'
                              ? 'bg-emerald-100/90 text-emerald-950 border-emerald-300'
                              : 'bg-rose-100/90 text-rose-950 border-rose-300'
                          }`}>
                            <span className="opacity-75">COMPARATIVO:</span>
                            <span className="font-black">{docEval.comp}</span>
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenComparative(train.id)}
                            className={`px-3 py-1.5 ${
                              docEval.comp === 'OK'
                                ? 'bg-teal-700 hover:bg-teal-600 shadow-md border-teal-500/40'
                                : 'bg-rose-600 hover:bg-rose-500 font-black shadow-md border-rose-400/40 ring-2 ring-rose-400/30'
                            } text-white font-extrabold rounded-lg text-xs flex items-center gap-1.5 transition-all cursor-pointer font-mono uppercase tracking-wider active:scale-95 border`}
                          >
                            <Scale className="w-3.5 h-3.5 text-white" />
                            <span>COMPARATIVO</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* CATEGORY 3: FINALIZADOS DO DIA - COMPACT SMALL CARDS */}
          {finalizados.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="bg-slate-800 text-white border border-slate-700 px-3 py-1.5 rounded flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-xs font-black font-mono tracking-wider uppercase text-slate-200">
                    FINALIZADOS (ÚLTIMAS 24H)
                  </h3>
                </div>
                <span className="bg-slate-700 text-emerald-300 border border-slate-600 text-[10px] font-mono font-bold px-2 py-0.5 rounded">
                  {finalizados.length} {finalizados.length === 1 ? 'Trem Concluído' : 'Trens Concluídos'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {finalizados.map((train) => {
                  const totalWagons = train.wagonsCount || train.wagons.length || 80;

                  return (
                    <div
                      key={train.id}
                      className="bg-white border border-slate-200/90 hover:border-emerald-400 rounded-xl p-3 shadow-2xs hover:shadow-xs space-y-2.5 text-xs transition-all"
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="bg-slate-900 text-slate-100 font-mono font-black text-xs px-2.5 py-1 rounded-lg border border-slate-800 shadow-2xs tracking-wider inline-flex items-center gap-1.5">
                            <Train className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{train.trainCode}</span>
                          </span>
                          <span className="bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-mono font-black px-2 py-0.5 rounded uppercase shadow-2xs">
                            {train.terminalUnit || 'TEG'}
                          </span>
                          <span className="bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-mono font-black px-2 py-0.5 rounded uppercase shadow-2xs">
                            {train.railroad || 'Não informado'}
                          </span>
                        </div>

                        <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1 shadow-2xs">
                          <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                          100% CONCLUÍDO
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-600 bg-slate-50/80 p-2 rounded-lg border border-slate-200/70">
                        <span className="font-bold text-slate-800">{formatCommodityDisplay(train.commodity)}</span>
                        <span className="font-mono text-emerald-700 font-extrabold">{totalWagons}/{totalWagons} vagões</span>
                      </div>

                      <div className="pt-1 border-t border-slate-100 flex justify-end">
                        <button
                          onClick={() => onOpenComparative(train.id)}
                          className="px-3.5 py-1.5 bg-slate-700 hover:bg-slate-600 text-white font-extrabold rounded-lg text-xs flex items-center gap-1.5 transition-all cursor-pointer font-mono uppercase tracking-wider shadow-sm border border-slate-600/50 active:scale-95"
                        >
                          <Scale className="w-3.5 h-3.5 text-slate-300" />
                          <span>COMPARATIVO</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL DE REGISTRAR ACEITE (TREM OU CACO) */}
      {isAceiteModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-800">
                  <CheckCircle2 className="w-6 h-6 text-emerald-700" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-sm uppercase tracking-wide">
                    {aceiteType === 'CACO' ? 'Registrar Aceite de CACO / Vagões Retorno' : 'Registrar Aceite de Descarga'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAceiteModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Type Selector Tabs */}
            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1.5 rounded-xl border border-slate-200 font-mono text-xs font-bold">
              <button
                type="button"
                onClick={() => setAceiteType('TREM')}
                className={`py-2 px-3 rounded-lg flex items-center justify-center gap-2 transition-all cursor-pointer uppercase ${
                  aceiteType === 'TREM'
                    ? 'bg-emerald-600 text-white font-black shadow-xs'
                    : 'text-slate-600 hover:bg-slate-200/60'
                }`}
              >
                <Train className="w-4 h-4" />
                <span>Trem em Antecipação</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (aceiteType !== 'CACO') {
                    setAceiteType('CACO');
                    setCacoTerminal('');
                    setCacoTrainCode('');
                    setCacoRailroad('');
                    setCacoCommodity('');
                    setCacoWagonsCount('');
                    setAceiteDate(getTodayDateBr());
                    setAceiteTime('');
                    setAceiteSubmittedAttempt(false);
                  }
                }}
                className={`py-2 px-3 rounded-lg flex items-center justify-center gap-2 transition-all cursor-pointer uppercase ${
                  aceiteType === 'CACO'
                    ? cacoTerminal === 'TEAG'
                      ? 'bg-sky-600 text-white font-black shadow-xs'
                      : 'bg-amber-600 text-white font-black shadow-xs'
                    : 'text-slate-600 hover:bg-slate-200/60'
                }`}
              >
                <Layers className="w-4 h-4" />
                <span>CACO / Vagões Retorno</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-4 text-xs">
              {aceiteType === 'TREM' ? (
                /* TREM MODE */
                <div className="space-y-3.5">
                  {/* Step 1: Select Terminal */}
                  <div>
                    <label className="block text-slate-700 font-extrabold mb-1.5 uppercase tracking-wider text-[10px]">
                      1. Selecione o Terminal de Destino:
                    </label>
                    <div className="grid grid-cols-2 gap-2 font-mono text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAceiteTerminal('TEG');
                          setSelectedTrainId('');
                          setAceiteCompConfirmed(false);
                        }}
                        className={`py-2 px-3 rounded-xl border text-center cursor-pointer transition-all flex items-center justify-between ${
                          selectedAceiteTerminal === 'TEG'
                            ? 'bg-orange-600 text-white border-orange-700 shadow-xs font-black ring-2 ring-orange-500/30'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-orange-300"></span>
                          TERMINAL TEG
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                          selectedAceiteTerminal === 'TEG' ? 'bg-orange-700 text-orange-100' : 'bg-slate-200 text-slate-700'
                        }`}>
                          {antecipacao.filter((t) => (t.terminalUnit || 'TEG') === 'TEG').length} trens
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAceiteTerminal('TEAG');
                          setSelectedTrainId('');
                          setAceiteCompConfirmed(false);
                        }}
                        className={`py-2 px-3 rounded-xl border text-center cursor-pointer transition-all flex items-center justify-between ${
                          selectedAceiteTerminal === 'TEAG'
                            ? 'bg-sky-900 text-white border-sky-950 shadow-xs font-black ring-2 ring-sky-500/30'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-sky-400"></span>
                          TERMINAL TEAG
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                          selectedAceiteTerminal === 'TEAG' ? 'bg-sky-800 text-sky-100' : 'bg-slate-200 text-slate-700'
                        }`}>
                          {antecipacao.filter((t) => t.terminalUnit === 'TEAG').length} trens
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Step 2: Select Train in Antecipação for this Terminal */}
                  <div>
                    <label className="block text-slate-700 font-extrabold mb-1.5 uppercase tracking-wider text-[10px]">
                      2. Selecione o Trem em Antecipação ({selectedAceiteTerminal}):
                    </label>
                    {(() => {
                      const terminalAntecipacao = antecipacao.filter(
                        (t) => (t.terminalUnit || 'TEG') === selectedAceiteTerminal
                      );

                      if (terminalAntecipacao.length === 0) {
                        return (
                          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs">
                            Nenhuma composição antecipada para o <strong>Terminal {selectedAceiteTerminal}</strong>.
                          </div>
                        );
                      }

                      return (
                        <div className="grid grid-cols-1 gap-2 max-h-52 overflow-y-auto pr-1">
                          {terminalAntecipacao.map((t) => {
                            const isSelected = selectedTrainId === t.id;

                            return (
                              <div
                                key={t.id}
                                onClick={() => {
                                  setSelectedTrainId(t.id);
                                  setAceiteCompConfirmed(false);
                                }}
                                className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                                  isSelected
                                    ? 'bg-emerald-50/90 border-emerald-500 shadow-xs ring-2 ring-emerald-500/30'
                                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="bg-slate-900 text-amber-300 font-mono font-black px-2 py-0.5 rounded text-xs">
                                      {t.trainCode}
                                    </span>
                                    <span className="bg-slate-200 text-slate-800 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded">
                                      {t.terminalUnit || 'TEG'}
                                    </span>
                                  </div>
                                  <div className="text-slate-700 text-xs font-semibold truncate">
                                    <span>{evaluateDocStatus(t).railroad || 'Não informado'}</span> • <span className="font-mono font-bold">{t.wagonsCount} vagões</span> • <span className="text-slate-500">{formatCommodityDisplay(t.commodity)}</span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Selected Train Details & Comparativo State */}
                  {(() => {
                    if (!selectedTrainId) {
                      if (aceiteSubmittedAttempt) {
                        return (
                          <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-xl flex items-center gap-2 text-rose-900 text-xs font-semibold">
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                            <span>Por favor, selecione uma composição acima para registrar o aceite.</span>
                          </div>
                        );
                      }
                      return null;
                    }

                    const selTrain = antecipacao.find((t) => t.id === selectedTrainId);
                    if (!selTrain) return null;
                    const docEval = evaluateDocStatus(selTrain);
                    const isCompOk = docEval.comp === 'OK' || aceiteCompConfirmed;

                    if (isCompOk) {
                      return null;
                    }

                    // Notice if Comparativo is Pending
                    return (
                      <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl space-y-2 text-amber-950">
                        <div className="flex items-center justify-between font-bold text-xs">
                          <span className="flex items-center gap-1.5 text-amber-900">
                            <Scale className="w-4 h-4 text-amber-700" />
                            Comparativo Pendente
                          </span>
                          <span className="bg-amber-200 text-amber-900 text-[10px] font-mono font-bold px-2 py-0.5 rounded uppercase">
                            Atenção
                          </span>
                        </div>
                        <p className="text-[11px] text-amber-900 leading-snug">
                          Este trem ainda não possui o comparativo formalizado.
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              const tid = selTrain.id;
                              setIsAceiteModalOpen(false);
                              onOpenComparative(tid);
                            }}
                            className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg text-[10px] flex items-center gap-1 shadow-2xs cursor-pointer font-mono uppercase"
                          >
                            <Scale className="w-3.5 h-3.5" />
                            <span>Montar Comparativo</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setAceiteCompConfirmed(true)}
                            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-lg text-[10px] flex items-center gap-1 shadow-2xs cursor-pointer font-mono uppercase"
                          >
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Continuar sem Comparativo</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                /* CACO MODE */
                (() => {
                  const isTeg = cacoTerminal === 'TEG';
                  const isTeag = cacoTerminal === 'TEAG';
                  const cacoBgClass = isTeag
                    ? 'bg-sky-50/70 border-sky-200/80'
                    : isTeg
                    ? 'bg-amber-50/60 border-amber-200/80'
                    : 'bg-slate-50/80 border-slate-200/80';

                  const focusRing = isTeag ? 'focus:ring-sky-500' : 'focus:ring-amber-500';

                  const infoBoxBg = isTeag
                    ? 'bg-sky-100/80 border-sky-300 text-sky-950'
                    : isTeg
                    ? 'bg-amber-100/80 border-amber-300 text-amber-950'
                    : 'bg-slate-100/80 border-slate-300 text-slate-800';

                  const compBtnBg = aceiteCompConfirmed
                    ? 'bg-emerald-600 text-white'
                    : isTeag
                    ? 'bg-sky-700 text-sky-50 hover:bg-sky-800'
                    : 'bg-amber-700 text-amber-50 hover:bg-amber-800';

                  return (
                    <div className={`space-y-3.5 p-3.5 rounded-xl border transition-colors ${cacoBgClass}`}>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-slate-700 font-extrabold mb-1 uppercase tracking-wider text-[10px]">
                            Terminal <span className="text-rose-600">*</span>:
                          </label>
                          <div className="grid grid-cols-2 gap-1.5 font-mono text-xs font-bold">
                            <button
                              type="button"
                              onClick={() => {
                                setCacoTerminal('TEG');
                              }}
                              className={`py-1.5 px-2 rounded-lg border text-center cursor-pointer transition-all ${
                                isTeg
                                  ? 'bg-amber-600 text-white border-amber-700 shadow-2xs font-black'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              TEG
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCacoTerminal('TEAG');
                              }}
                              className={`py-1.5 px-2 rounded-lg border text-center cursor-pointer transition-all ${
                                isTeag
                                  ? 'bg-sky-600 text-white border-sky-700 shadow-2xs font-black'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              TEAG
                            </button>
                          </div>
                          {!cacoTerminal && aceiteSubmittedAttempt && (
                            <span className="text-[10px] text-rose-600 font-semibold mt-0.5 block">Selecione o terminal</span>
                          )}
                        </div>

                        <div>
                          <label className="block text-slate-700 font-extrabold mb-1 uppercase tracking-wider text-[10px]">
                            Prefixo / Identificação <span className="text-rose-600">*</span>:
                          </label>
                          <input
                            type="text"
                            value={cacoTrainCode}
                            onChange={(e) => setCacoTrainCode(e.target.value.toUpperCase())}
                            placeholder=""
                            className={`w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 font-mono font-bold text-xs uppercase focus:outline-none focus:ring-2 ${focusRing}`}
                          />
                          {!cacoTrainCode.trim() && aceiteSubmittedAttempt && (
                            <span className="text-[10px] text-rose-600 font-semibold mt-0.5 block">Informe o prefixo/código</span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-slate-700 font-extrabold mb-1 uppercase tracking-wider text-[10px]">
                            Ferrovia <span className="text-rose-600">*</span>:
                          </label>
                          <select
                            value={cacoRailroad}
                            onChange={(e) => setCacoRailroad(e.target.value)}
                            className={`w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 font-mono font-bold text-xs focus:outline-none focus:ring-2 ${focusRing}`}
                          >
                            <option value="" disabled hidden></option>
                            <option value="RUMO">RUMO</option>
                            <option value="VLI">VLI</option>
                            <option value="MRS">MRS</option>
                          </select>
                          {!cacoRailroad && aceiteSubmittedAttempt && (
                            <span className="text-[10px] text-rose-600 font-semibold mt-0.5 block">Selecione a ferrovia</span>
                          )}
                        </div>

                        <div>
                          <label className="block text-slate-700 font-extrabold mb-1 uppercase tracking-wider text-[10px]">
                            Mercadoria <span className="text-rose-600">*</span>:
                          </label>
                          <select
                            value={cacoCommodity}
                            onChange={(e) => setCacoCommodity(e.target.value)}
                            className={`w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 font-mono font-bold text-xs focus:outline-none focus:ring-2 ${focusRing}`}
                          >
                            <option value="" disabled hidden></option>
                            <option value="Soja em Grãos">Soja em Grãos</option>
                            <option value="Açúcar VHP">Açúcar VHP</option>
                            <option value="Milho em Grãos">Milho em Grãos</option>
                          </select>
                          {!cacoCommodity && aceiteSubmittedAttempt && (
                            <span className="text-[10px] text-rose-600 font-semibold mt-0.5 block">Selecione a mercadoria</span>
                          )}
                        </div>

                        <div>
                          <label className="block text-slate-700 font-extrabold mb-1 uppercase tracking-wider text-[10px]">
                            Qtd Vagões <span className="text-rose-600">*</span>:
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={cacoWagonsCount}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
                              setCacoWagonsCount(digits);
                            }}
                            className={`w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 font-mono font-bold text-xs focus:outline-none focus:ring-2 ${focusRing}`}
                          />
                          {(!cacoWagonsCount || parseInt(cacoWagonsCount, 10) <= 0) && aceiteSubmittedAttempt && (
                            <span className="text-[10px] text-rose-600 font-semibold mt-0.5 block">Informe a qtd</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}

              {/* Common Date & Time Fields */}
              {(() => {
                const isDateValid = aceiteDate.trim().length === 10;
                const isTimeValid = aceiteTime.trim().length === 5 && isValidTimeHHMM(aceiteTime.trim());

                const showDateError = aceiteSubmittedAttempt && (!aceiteDate.trim() || !isDateValid);
                const showTimeError = aceiteSubmittedAttempt && (!aceiteTime.trim() || !isTimeValid);
                const liveDistanceWarning =
                  isDateValid && isTimeValid ? checkDateTimeDistance(aceiteDate, aceiteTime) : null;

                return (
                  <div className="space-y-2 pt-1 border-t border-slate-100">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-slate-700 font-extrabold uppercase tracking-wider text-[10px] flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-500" />
                            <span>Data de Aceite <span className="text-rose-600">*</span>:</span>
                          </label>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={10}
                          value={aceiteDate}
                          onChange={handleAceiteDateChange}
                          placeholder="DD/MM/AAAA"
                          className={`w-full px-3 py-2 bg-slate-50 border rounded-lg text-slate-900 font-mono font-bold focus:outline-none focus:ring-2 ${
                            showDateError
                              ? 'border-rose-400 focus:ring-rose-500 bg-rose-50/30'
                              : liveDistanceWarning
                              ? 'border-amber-400 focus:ring-amber-500 bg-amber-50/40'
                              : 'border-slate-300 focus:ring-emerald-500'
                          }`}
                        />
                        {showDateError && (
                          <span className="text-[10px] text-rose-600 font-semibold mt-0.5 block">
                            {!aceiteDate.trim() ? 'Obrigatório' : 'Data incompleta (DD/MM/AAAA)'}
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-slate-700 font-extrabold uppercase tracking-wider text-[10px] flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-500" />
                            <span>Horário de Aceite <span className="text-rose-600">*</span>:</span>
                          </label>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={5}
                          value={aceiteTime}
                          onChange={handleAceiteTimeChange}
                          placeholder="HH:MM"
                          className={`w-full px-3 py-2 bg-slate-50 border rounded-lg text-slate-900 font-mono font-bold focus:outline-none focus:ring-2 ${
                            showTimeError
                              ? 'border-rose-400 focus:ring-rose-500 bg-rose-50/30'
                              : liveDistanceWarning
                              ? 'border-amber-400 focus:ring-amber-500 bg-amber-50/40'
                              : 'border-slate-300 focus:ring-emerald-500'
                          }`}
                        />
                        {showTimeError && (
                          <span className="text-[10px] text-rose-600 font-semibold mt-0.5 block">
                            {!aceiteTime.trim() ? 'Obrigatório' : 'Horário inválido (máx. 23:59)'}
                          </span>
                        )}
                      </div>
                    </div>

                    {liveDistanceWarning && (
                      <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-2 text-amber-950">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="text-[11px] leading-snug">
                          <span className="font-black uppercase tracking-wide text-amber-900 block">
                            DATA DE ACEITE DISTANTE
                          </span>
                          <span>
                            O aceite <strong className="font-mono">{liveDistanceWarning.inputDateStr}</strong> não pertence ao Ciclo Relatório Diário atual (
                            <strong className="font-mono">{liveDistanceWarning.cycleRangeStr}</strong>).
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsAceiteModalOpen(false)}
                className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs transition-all cursor-pointer"
              >
                Cancelar
              </button>

              {(() => {
                const selTrain = selectedTrainId ? antecipacao.find((t) => t.id === selectedTrainId) : null;
                const parsedCacoWagons = parseInt(cacoWagonsCount, 10);
                const isTrainValid =
                  aceiteType === 'TREM'
                    ? Boolean(selTrain)
                    : Boolean(cacoTerminal) &&
                      Boolean(cacoTrainCode.trim()) &&
                      Boolean(cacoRailroad) &&
                      Boolean(cacoCommodity) &&
                      !isNaN(parsedCacoWagons) &&
                      parsedCacoWagons > 0;
                const hasValidDate = Boolean(aceiteDate && aceiteDate.trim().length === 10);
                const hasValidTime = Boolean(aceiteTime && aceiteTime.trim().length === 5 && isValidTimeHHMM(aceiteTime.trim()));

                const isCanSubmit = isTrainValid && hasValidDate && hasValidTime;

                if (aceiteType === 'CACO') {
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setAceiteSubmittedAttempt(true);
                        if (!isCanSubmit) return;
                        executeAceiteAction(() => {
                          const newTrainId = acceptCacoForecast({
                            terminalUnit: (cacoTerminal || 'TEG') as 'TEG' | 'TEAG',
                            trainCode: cacoTrainCode.trim(),
                            wagonsCount: Math.min(120, Math.max(1, parsedCacoWagons)),
                            commodity: cacoCommodity,
                            railroad: cacoRailroad,
                            acceptanceDate: aceiteDate,
                            acceptanceTime: aceiteTime,
                          });
                          onOpenComparative(newTrainId);
                        });
                      }}
                      className={`px-4 py-2 font-black rounded-lg text-xs flex items-center gap-1.5 transition-all shadow-xs font-mono uppercase cursor-pointer active:scale-95 ${
                        isCanSubmit
                          ? cacoTerminal === 'TEAG'
                            ? 'bg-sky-700 hover:bg-sky-800 text-white shadow-md'
                            : 'bg-amber-600 hover:bg-amber-700 text-white shadow-md'
                          : isTrainValid
                          ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm'
                          : 'bg-slate-200 text-slate-500 border border-slate-300 hover:bg-slate-300'
                      }`}
                    >
                      <Scale className="w-4 h-4" />
                      <span>MONTAR COMPARATIVO</span>
                    </button>
                  );
                }

                return (
                  <button
                    type="button"
                    disabled={!isTrainValid}
                    onClick={() => {
                      setAceiteSubmittedAttempt(true);
                      if (!isCanSubmit) return;
                      executeAceiteAction(() => {
                        if (selTrain) {
                          acceptTrainForecast(selTrain.id, aceiteDate, aceiteTime);
                          showToast(
                            `Encoste registrado! Trem ${selTrain.trainCode} movido para EM DESCARGA (ACEITE).`,
                            'success'
                          );
                        }
                      });
                    }}
                    className={`px-4 py-2 font-black rounded-lg text-xs flex items-center gap-1.5 transition-all shadow-xs font-mono uppercase ${
                      isTrainValid
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer active:scale-95 shadow-md'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>CONFIRMAR ACEITE</span>
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmação e Alerta de Distância Temporal do Encoste */}
      {isDistanceWarningOpen && distanceWarningInfo && (
        <div className="fixed inset-0 bg-slate-950/80 z-[100] flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-amber-300 overflow-hidden transform animate-in zoom-in-95 duration-200">
            <div className="bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/20 rounded-xl">
                  <AlertTriangle className="w-6 h-6 text-amber-100" />
                </div>
                <div>
                  <h3 className="text-base font-black tracking-wide font-mono uppercase">
                    DATA DE ACEITE DISTANTE
                  </h3>
                  <p className="text-xs text-amber-100 font-medium">
                    Data ou horário de aceite muito distante do ciclo diário atual
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsDistanceWarningOpen(false);
                  setPendingAceiteAction(null);
                }}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-2 text-slate-800">
                <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    A data/horário de aceite não pertence ao Ciclo Relatório Diário atual — {distanceWarningInfo.activeCycleKey || activeOperationalCycleKey} (07:00h às 06:59h).
                  </span>
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs font-mono space-y-2">
                <div className="flex justify-between items-center py-1 border-b border-slate-200">
                  <span className="text-slate-500 font-sans font-semibold">Data / Horário Imputado:</span>
                  <span className="font-black text-rose-700">{distanceWarningInfo.inputDateStr}</span>
                </div>
                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-500 font-sans font-semibold">Ciclo Atual ({distanceWarningInfo.activeCycleKey || activeOperationalCycleKey}):</span>
                  <span className="font-bold text-slate-800">{distanceWarningInfo.cycleRangeStr}</span>
                </div>
              </div>

              <p className="text-xs font-bold text-slate-700 text-center">
                Deseja confirmar o encoste com esta data e horário?
              </p>
            </div>

            <div className="bg-slate-100 p-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsDistanceWarningOpen(false);
                  setPendingAceiteAction(null);
                }}
                className="px-4 py-2 bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 font-extrabold text-xs rounded-xl transition-all cursor-pointer shadow-2xs uppercase tracking-wider"
              >
                Não, quero corrigir
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingAceiteAction) {
                    pendingAceiteAction();
                  }
                  setIsDistanceWarningOpen(false);
                  setPendingAceiteAction(null);
                  setIsAceiteModalOpen(false);
                }}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-black text-xs rounded-xl transition-all cursor-pointer shadow-md uppercase tracking-wider flex items-center gap-1.5 active:scale-95"
              >
                <Check className="w-4 h-4" />
                <span>Sim, confirmar encoste</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Detalhamento de Aceite Modal sincronizado com os Relatórios de Turno */}
      <DetalhamentoAceiteModal
        isOpen={isDetalhamentoModalOpen}
        onClose={() => setIsDetalhamentoModalOpen(false)}
        acceptanceLots={allAcceptanceLots}
        onChangeLots={handleSaveDetalhamentoLots}
        readOnly={false}
        reportTitle={`Detalhamento de Aceite - Terminal ${selectedDetalhamentoTerminal}`}
        tegTrainProduct={tegProductDisplay.includes('MILHO') ? 'MILHO' : 'SOJA'}
        teagTrainProduct={
          teagProductDisplay.includes('MILHO')
            ? 'MILHO'
            : teagProductDisplay.includes('SOJA')
            ? 'SOJA'
            : 'AÇÚCAR'
        }
      />
    </div>
  );
};

