import React, { useState, useRef, useMemo, useEffect } from 'react';
import { useRailway } from '../context/RailwayContext';
import { useAuth } from '../context/AuthContext';
import { getTerminalDescargaSummary } from '../utils/formatters';
import {
  X,
  FileText,
  Plus,
  Trash2,
  Send,
  Truck,
  Train,
  User,
  AlertCircle,
  Calendar,
  CheckCircle,
  Save,
  FileEdit,
  AlertTriangle,
  FileSpreadsheet,
  Lock,
  Database,
  Mail,
  Layers,
  RotateCcw,
  Pencil,
  Check,
  Clock,
} from 'lucide-react';
import {
  ShiftHorario,
  ShiftLetter,
  DocStatusShift,
  StatusSimNao,
  RailwayShiftTrainItem,
  TerminalUnit,
  RoadTruckStatus,
  RoadTipperItem,
  TrainAcceptanceLot,
  ShiftReport,
  WagonPositionRow,
} from '../types';
import { DetalhamentoAceiteModal } from './DetalhamentoAceiteModal';
import { buildAcceptanceLotsFromTrain } from '../utils/acceptanceLotsBuilder';
import { GerenciarClientesModal } from './GerenciarClientesModal';
import { EnvioEmailRelatorioModal } from './EnvioEmailRelatorioModal';
import { DeleteConfirmButton } from './DeleteConfirmButton';
import {
  formatDockingTimeInput,
  normalizeDockingTimeInput,
  formatDateTimeBR,
  formatTimeHHMM,
  normalizeTimeHHMM,
} from '../utils/formatters';
import {
  getAccumulatedDataForNewReport,
  ensureDateBR,
  getOperationalDayKey,
  compareShiftReportsChronologically,
} from '../utils/operationalDay';
import { isTrainComparativoOk } from '../utils/wagonAnalysis';
import {
  normalizeWagonPositions,
  buildWagonPositionsFromPreviousReport,
  isProtectedEmptyWagonsRow,
  getWagonPositionRowTotal,
  getWagonPositionColumnTotals,
  hasAnyWagonPositionValue,
} from '../utils/wagonPositions';
import {
  normalizeRoadTippers,
  buildRoadTippersFromPreviousReport,
} from '../utils/roadTippers';
import { MonogramaFA } from './LogoFerroviaAtiva';

import {
  findOriginNameByCNPJ,
  findCNPJByOriginName,
  formatCNPJ,
} from '../utils/cnpjDataSource';

export const normalizeLotProduct = (
  prod?: string,
  term: TerminalUnit = 'TEG',
  tegProduct?: 'SOJA' | 'MILHO',
  teagProduct?: 'SOJA' | 'MILHO' | 'AÇÚCAR'
): string => {
  if (prod && prod.trim()) {
    const p = prod.trim().toUpperCase();
    if (p.includes('MILHO')) return 'MILHO EM GRÃOS';
    if (p.includes('AÇÚCAR') || p.includes('ACUCAR') || p.includes('VHP')) return 'AÇÚCAR VHP';
    if (p.includes('SOJA')) return 'SOJA EM GRÃOS';
    return p;
  }
  if (term === 'TEAG') {
    if (teagProduct === 'MILHO') return 'MILHO EM GRÃOS';
    if (teagProduct === 'SOJA') return 'SOJA EM GRÃOS';
    return 'AÇÚCAR VHP';
  }
  return tegProduct === 'MILHO' ? 'MILHO EM GRÃOS' : 'SOJA EM GRÃOS';
};

interface RelatorioTurnoModalProps {
  onClose: () => void;
  initialReport?: ShiftReport | null;
  targetOpDateKey?: string | null;
  targetShiftHorario?: ShiftHorario | null;
}

export const RelatorioTurnoModal: React.FC<RelatorioTurnoModalProps> = ({
  onClose,
  initialReport,
  targetOpDateKey,
  targetShiftHorario,
}) => {
  const {
    shiftReports,
    createShiftReport,
    saveShiftReport,
    trains: allTrains,
    updateTrainForecast,
    deleteTrainForecast,
    showToast,
    defaultTerminalProducts,
    setDefaultTerminalProduct,
    clientOptions,
  } = useRailway();
  const { isSupervisor } = useAuth();

  const trains = useMemo(
    () => (allTrains || []).filter((t) => !t.archivedFromDeletedReport),
    [allTrains]
  );
  const [deletedTrainCodes, setDeletedTrainCodes] = useState<string[]>([]);
  const [aceiteWarningMsg, setAceiteWarningMsg] = useState<string | null>(null);

  const triggerAceiteWarning = () => {
    const msg =
      "O status 'ACEITE' só é alterado após registrar o encoste no módulo Gestão Ferroviária.";
    showToast(msg, 'warning');
    setAceiteWarningMsg(msg);
    setTimeout(() => {
      setAceiteWarningMsg((cur) => (cur === msg ? null : cur));
    }, 4500);
  };
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [pendingProductChange, setPendingProductChange] = useState<{
    terminal: 'TEG' | 'TEAG';
    newProduct: 'SOJA' | 'MILHO' | 'AÇÚCAR';
    oldProduct: string;
  } | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [clientModalTerminal, setClientModalTerminal] = useState<'TEG' | 'TEAG'>('TEG');
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [isEmailPreSubmit, setIsEmailPreSubmit] = useState(false);

  const handleOpenClientManager = (term: 'TEG' | 'TEAG') => {
    setClientModalTerminal(term);
    setIsClientModalOpen(true);
  };

  const todayIso = new Date().toISOString().substring(0, 10);
  const now = new Date();
  const todayStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

  const getMatchedTrainForRow = (row: RailwayShiftTrainItem) => {
    const cleanCode = (row.trainCode || '').trim().toUpperCase();
    const origCode = (row.originalTrainCode || '').trim().toUpperCase();
    if (!row.trainId && !cleanCode && !origCode) return undefined;
    return (trains || []).find(
      (t) =>
        (row.trainId && t.id === row.trainId) ||
        (cleanCode && t.trainCode.trim().toUpperCase() === cleanCode) ||
        (origCode && t.trainCode.trim().toUpperCase() === origCode)
    );
  };

  // Helper para verificar o status do Comparativo em tempo real parametrizado com Gestão Ferroviária
  const getEffectiveComparativoStatus = (row: RailwayShiftTrainItem): StatusSimNao => {
    if (!row.trainCode && !row.trainId) return row.comparativoStatus || 'NÃO REALIZADA';

    const matchingTrain = getMatchedTrainForRow(row);

    if (matchingTrain) {
      return isTrainComparativoOk(matchingTrain) ? 'REALIZADA' : 'NÃO REALIZADA';
    }

    return row.comparativoStatus || 'NÃO REALIZADA';
  };

  const getWagonsColumnState = (row: RailwayShiftTrainItem) => {
    const matchedTrain = getMatchedTrainForRow(row);
    const isComparativoOk = matchedTrain
      ? isTrainComparativoOk(matchedTrain)
      : row.comparativoStatus === 'REALIZADA';

    const comparativoCount =
      matchedTrain?.wagons && matchedTrain.wagons.length > 0
        ? matchedTrain.wagons.length
        : Number(matchedTrain?.wagonsCount || row.wagonsCount || 0);

    const isStatusEditable = row.docStatus === 'S/DOC' || row.docStatus === 'ANTECIPAÇÃO';
    const isLocked = isComparativoOk || !isStatusEditable;

    const displayCount = isComparativoOk
      ? String(comparativoCount)
      : row.wagonsCount && Number(row.wagonsCount) > 0
      ? String(row.wagonsCount)
      : '';

    const lockMessage = isComparativoOk
      ? `Comparativo formalizado com ${comparativoCount} vagões`
      : 'Alteração permitida apenas com status S/DOC ou ANTECIPAÇÃO sem comparativo finalizado';

    return {
      matchedTrain,
      isComparativoOk,
      comparativoCount,
      isLocked,
      displayCount,
      lockMessage,
    };
  };

  const getStatusSelectClass = (status?: StatusSimNao) => {
    if (status === 'REALIZADA') {
      return 'bg-emerald-100 text-emerald-900 border border-emerald-400 font-extrabold';
    }
    if (status === 'EM ANDAMENTO') {
      return 'bg-amber-100 text-amber-900 border border-amber-400 font-extrabold';
    }
    return 'bg-red-100 text-red-900 border border-red-300 font-extrabold';
  };

  // Operational day accumulated data for new reports
  const autoData = useMemo(() => {
    if (initialReport) return null;
    return getAccumulatedDataForNewReport(shiftReports, targetOpDateKey || undefined, allTrains);
  }, [initialReport, shiftReports, targetOpDateKey, allTrains]);

  // Top header states
  const [balancistaName, setBalancistaName] = useState(
    initialReport ? (initialReport.balancistaName || '') : ''
  );
  const [shiftHorario, setShiftHorario] = useState<ShiftHorario>(
    (initialReport
      ? initialReport.shiftHorario || ''
      : targetShiftHorario || autoData?.suggestedShift || '') as ShiftHorario
  );
  const [shiftLetter, setShiftLetter] = useState<ShiftLetter>(
    initialReport ? (initialReport.shiftLetter || '') : ''
  );
  const [dateBr, setDateBr] = useState(() =>
    ensureDateBR(
      initialReport?.date || targetOpDateKey || autoData?.suggestedDate || todayStr
    )
  );
  const [datePickerIso, setDatePickerIso] = useState(() => {
    const activeDate = ensureDateBR(
      initialReport?.date || targetOpDateKey || autoData?.suggestedDate || todayStr
    );
    if (activeDate && activeDate.includes('/')) {
      const parts = activeDate.split('/');
      if (parts.length === 3) {
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
    }
    return todayIso;
  });
  const datePickerRef = useRef<HTMLInputElement>(null);

  const handlePickerChange = (isoVal: string) => {
    setDatePickerIso(isoVal);
    if (isoVal && isoVal.includes('-')) {
      const [yyyy, mm, dd] = isoVal.split('-');
      if (yyyy && mm && dd) {
        setDateBr(`${dd}/${mm}/${yyyy}`);
      }
    }
  };

  const handleTextDateChange = (inputVal: string) => {
    let val = inputVal.replace(/\D/g, '');
    if (val.length > 8) val = val.slice(0, 8);

    let formatted = val;
    if (val.length >= 5) {
      formatted = `${val.slice(0, 2)}/${val.slice(2, 4)}/${val.slice(4)}`;
    } else if (val.length >= 3) {
      formatted = `${val.slice(0, 2)}/${val.slice(2)}`;
    }
    setDateBr(formatted);

    if (val.length === 8) {
      const dd = val.slice(0, 2);
      const mm = val.slice(2, 4);
      const yyyy = val.slice(4, 8);
      setDatePickerIso(`${yyyy}-${mm}-${dd}`);
    }
  };

  // Status Rodoviário TEG (Zerado por padrão ao formalizar novo relatório)
  const [tegTrucks, setTegTrucks] = useState<RoadTruckStatus>(
    initialReport?.tegTrucks || {
      ecopatioWaiting: 0,
      ecopatioReleased: 0,
      externalYard: 0,
      inTerminal: 0,
    }
  );

  // Status Rodoviário TEAG (Zerado por padrão ao formalizar novo relatório)
  const [teagTrucks, setTeagTrucks] = useState<RoadTruckStatus>(
    initialReport?.teagTrucks || {
      ecopatioWaiting: 0,
      ecopatioReleased: 0,
      externalYard: 0,
      inTerminal: 0,
    }
  );

  // Tombadores / Moegas — Horário do último caminhão na boca de descarga
  const [roadTippers, setRoadTippers] = useState<RoadTipperItem[]>(() =>
    initialReport
      ? normalizeRoadTippers(initialReport.roadTippers)
      : buildRoadTippersFromPreviousReport(shiftReports)
  );
  const [isAddingTipper, setIsAddingTipper] = useState<boolean>(false);
  const [newTipperName, setNewTipperName] = useState<string>('');

  const handleUpdateTipperTime = (id: string, rawValue: string) => {
    const formatted = formatTimeHHMM(rawValue);
    setRoadTippers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, lastTruckTime: formatted } : item))
    );
  };

  const handleBlurTipperTime = (id: string) => {
    setRoadTippers((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, lastTruckTime: item.lastTruckTime ? normalizeTimeHHMM(item.lastTruckTime) : '' }
          : item
      )
    );
  };

  const handleConfirmAddTipper = () => {
    if (!isSupervisor) return;
    const cleanName = newTipperName.trim().toUpperCase();
    if (!cleanName) {
      showToast('Informe o nome do tombador ou moega.', 'warning');
      return;
    }
    const alreadyExists = roadTippers.some(
      (item) => item.name.trim().toUpperCase() === cleanName
    );
    if (alreadyExists) {
      showToast('Já existe um tombador/moega com esse nome.', 'warning');
      return;
    }
    const newItem: RoadTipperItem = {
      id: `tipper-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      lastTruckTime: '',
    };
    setRoadTippers((prev) => [...prev, newItem]);
    setNewTipperName('');
    setIsAddingTipper(false);
  };

  const handleRemoveTipper = (id: string) => {
    if (!isSupervisor) return;
    if (roadTippers.length <= 1) {
      showToast('Mantenha ao menos um tombador ou moega na lista.', 'warning');
      return;
    }
    setRoadTippers((prev) => prev.filter((item) => item.id !== id));
  };

  // Produtos Padrão por Terminal (Caminhões e Trens individuais)
  const [tegTruckProduct, setTegTruckProduct] = useState<'SOJA' | 'MILHO'>(
    (initialReport?.tegProduct as 'SOJA' | 'MILHO') || 'SOJA'
  );
  const [teagTruckProduct, setTeagTruckProduct] = useState<'SOJA' | 'MILHO' | 'AÇÚCAR'>(
    (initialReport?.teagProduct as 'SOJA' | 'MILHO' | 'AÇÚCAR') || 'AÇÚCAR'
  );
  const [tegTrainProduct, setTegTrainProduct] = useState<'SOJA' | 'MILHO'>(
    (initialReport?.tegTrainProduct as 'SOJA' | 'MILHO') ||
    (initialReport?.tegProduct as 'SOJA' | 'MILHO') ||
    defaultTerminalProducts?.TEG ||
    (autoData?.lastReport?.tegTrainProduct as 'SOJA' | 'MILHO') ||
    (autoData?.lastReport?.tegProduct as 'SOJA' | 'MILHO') ||
    'SOJA'
  );
  const [teagTrainProduct, setTeagTrainProduct] = useState<'SOJA' | 'MILHO' | 'AÇÚCAR'>(
    (initialReport?.teagTrainProduct as 'SOJA' | 'MILHO' | 'AÇÚCAR') ||
    (initialReport?.teagProduct as 'SOJA' | 'MILHO' | 'AÇÚCAR') ||
    defaultTerminalProducts?.TEAG ||
    (autoData?.lastReport?.teagTrainProduct as 'SOJA' | 'MILHO' | 'AÇÚCAR') ||
    (autoData?.lastReport?.teagProduct as 'SOJA' | 'MILHO' | 'AÇÚCAR') ||
    'AÇÚCAR'
  );

  // Posição de Vagões por Ramal (Opcional — herda os últimos clientes configurados no relatório anterior)
  const [wagonPositions, setWagonPositions] = useState<WagonPositionRow[]>(() =>
    initialReport
      ? normalizeWagonPositions(initialReport.wagonPositions, tegTrainProduct, teagTrainProduct)
      : buildWagonPositionsFromPreviousReport(shiftReports, tegTrainProduct, teagTrainProduct)
  );
  const [editingWagonClientId, setEditingWagonClientId] = useState<string | null>(null);
  const [editingWagonClientName, setEditingWagonClientName] = useState<string>('');
  const [isAddingWagonClient, setIsAddingWagonClient] = useState<boolean>(false);
  const [newWagonClientName, setNewWagonClientName] = useState<string>('');
  const [newWagonClientTerminal, setNewWagonClientTerminal] = useState<TerminalUnit>('TEG');
  const [newWagonClientProduct, setNewWagonClientProduct] = useState<string>(() => tegTrainProduct || 'SOJA');

  const handleUpdateWagonPosition = (
    id: string,
    field: 'product' | 'ramal100' | 'ramal200' | 'ramal300' | 'aguardandoPrimeiraPesagem',
    rawValue: string
  ) => {
    setWagonPositions((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        if (field === 'product') {
          if (isProtectedEmptyWagonsRow(row)) return row;
          return { ...row, product: rawValue };
        }
        const trimmed = rawValue.trim();
        if (trimmed === '') {
          return { ...row, [field]: '' };
        }
        const parsed = parseInt(trimmed.replace(/\D/g, ''), 10);
        return { ...row, [field]: isNaN(parsed) ? '' : Math.max(0, parsed) };
      })
    );
  };

  const handleStartEditWagonClient = (row: WagonPositionRow) => {
    if (isProtectedEmptyWagonsRow(row)) return;
    setIsAddingWagonClient(false);
    setEditingWagonClientId(row.id);
    setEditingWagonClientName(row.clientLabel);
  };

  const handleSaveEditWagonClient = (id: string) => {
    const cleaned = editingWagonClientName.trim().toUpperCase();
    if (cleaned) {
      setWagonPositions((prev) =>
        prev.map((row) =>
          row.id === id && !isProtectedEmptyWagonsRow(row) ? { ...row, clientLabel: cleaned } : row
        )
      );
    }
    setEditingWagonClientId(null);
    setEditingWagonClientName('');
  };

  const handleCancelEditWagonClient = () => {
    setEditingWagonClientId(null);
    setEditingWagonClientName('');
  };

  const handleDeleteWagonPositionRow = (id: string) => {
    setWagonPositions((prev) =>
      prev.filter((row) => row.id !== id || isProtectedEmptyWagonsRow(row))
    );
    if (editingWagonClientId === id) {
      setEditingWagonClientId(null);
      setEditingWagonClientName('');
    }
  };

  const handleOpenAddWagonClient = (defaultTerminal: TerminalUnit = 'TEG') => {
    setEditingWagonClientId(null);
    setNewWagonClientTerminal(defaultTerminal);
    setNewWagonClientProduct(defaultTerminal === 'TEG' ? tegTrainProduct || 'SOJA' : teagTrainProduct || 'AÇÚCAR');
    setNewWagonClientName('');
    setIsAddingWagonClient(true);
  };

  const handleConfirmAddWagonClient = () => {
    const cleaned = newWagonClientName.trim().toUpperCase();
    if (!cleaned) return;
    const newRow: WagonPositionRow = {
      id: `pos-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      terminalUnit: newWagonClientTerminal,
      clientLabel: cleaned,
      product: newWagonClientProduct || (newWagonClientTerminal === 'TEG' ? 'SOJA' : 'AÇÚCAR'),
      isEmptyWagons: false,
      ramal100: '',
      ramal200: '',
      ramal300: '',
      aguardandoPrimeiraPesagem: '',
    };

    setWagonPositions((prev) => {
      // Insere no final do grupo do terminal escolhido, sempre antes de "VAZIOS PARA PESAR" desse terminal
      const emptyIdx = prev.findIndex(
        (r) => r.terminalUnit === newWagonClientTerminal && isProtectedEmptyWagonsRow(r)
      );
      if (emptyIdx !== -1) {
        const next = [...prev];
        next.splice(emptyIdx, 0, newRow);
        return next;
      }
      let lastTerminalIdx = -1;
      prev.forEach((r, i) => {
        if (r.terminalUnit === newWagonClientTerminal) lastTerminalIdx = i;
      });
      if (lastTerminalIdx !== -1) {
        const next = [...prev];
        next.splice(lastTerminalIdx + 1, 0, newRow);
        return next;
      }
      return [...prev, newRow];
    });

    setNewWagonClientName('');
    setIsAddingWagonClient(false);
  };

  const handleClearWagonPositions = () => {
    // Limpa apenas as quantidades preenchidas, mantendo os clientes configurados intactos
    setWagonPositions((prev) =>
      prev.map((row) => ({
        ...row,
        ramal100: '',
        ramal200: '',
        ramal300: '',
        aguardandoPrimeiraPesagem: '',
      }))
    );
    setEditingWagonClientId(null);
    setIsAddingWagonClient(false);
  };

  const wagonPositionTotals = useMemo(
    () => getWagonPositionColumnTotals(wagonPositions),
    [wagonPositions]
  );

  const hasWagonPositionData = useMemo(
    () => hasAnyWagonPositionValue(wagonPositions),
    [wagonPositions]
  );

  // Parte Ferroviária spreadsheet rows (Puxa trens em DESCARGA/ACEITE e ANTECIPAÇÃO do relatório anterior no ciclo)
  const [railwayRows, setRailwayRows] = useState<RailwayShiftTrainItem[]>(() => {
    const combined: RailwayShiftTrainItem[] = [];
    const addedCodes = new Set<string>();
    const activeTrainsPool = trains || [];
    const isFinalizedEdit = Boolean(initialReport?.isFinalized);

    const isTrainConcludedOrArchived = (codeUpper: string, trainId?: string): boolean => {
      const matchedActive = activeTrainsPool.find(
        (t) =>
          (trainId && t.id === trainId) ||
          (codeUpper && t.trainCode.trim().toUpperCase() === codeUpper)
      );
      if (matchedActive) {
        if (matchedActive.trainStatus === 'CONCLUIDO') return true;
        const dCount = matchedActive.wagons?.filter((w) => w.isDischarged).length || 0;
        return (matchedActive.wagons?.length || 0) > 0 && dCount === matchedActive.wagons.length;
      }
      return (allTrains || []).some(
        (t) =>
          Boolean(t.archivedFromDeletedReport) &&
          ((trainId && t.id === trainId) ||
            (codeUpper && t.trainCode.trim().toUpperCase() === codeUpper))
      );
    };

    if (initialReport?.railwayItems && initialReport.railwayItems.length > 0) {
      initialReport.railwayItems.forEach((item) => {
        const code = item.trainCode.trim().toUpperCase();
        if (!addedCodes.has(code)) {
          const matchedTrain = activeTrainsPool.find(
            (t) => (item.trainId && t.id === item.trainId) || t.trainCode.trim().toUpperCase() === code
          );
          // Ignora linhas fantasmas antigas geradas por train-lot-* em rascunhos
          const isPhantomItem =
            !isFinalizedEdit &&
            !matchedTrain &&
            ((item.trainId && item.trainId.startsWith('train-lot-')) ||
              (item.id && item.id.includes('train-lot-')));
          if (isPhantomItem) return;

          addedCodes.add(code);
          const compOk = matchedTrain ? isTrainComparativoOk(matchedTrain) : false;
          const isMatchedAccepted = Boolean(
            !isFinalizedEdit &&
              matchedTrain &&
              (matchedTrain.trainStatus === 'EM_DESCARGA' ||
                matchedTrain.shiftDocStatus === 'ACEITE' ||
                Boolean(matchedTrain.acceptanceTime && matchedTrain.acceptanceTime.trim()))
          );
          const resolvedDocStatus: DocStatusShift = isMatchedAccepted ? 'ACEITE' : item.docStatus;
          const syncedDockingTime =
            resolvedDocStatus === 'ACEITE' && matchedTrain?.acceptanceTime?.trim()
              ? matchedTrain.acceptanceTime.trim()
              : item.dockingTime;
          combined.push({
            ...item,
            docStatus: resolvedDocStatus,
            antecipacaoSetAt:
              resolvedDocStatus === 'ANTECIPAÇÃO'
                ? item.antecipacaoSetAt || matchedTrain?.antecipacaoSetAt
                : resolvedDocStatus === 'S/DOC'
                ? undefined
                : item.antecipacaoSetAt,
            trainId: item.trainId || matchedTrain?.id,
            originalTrainCode: item.originalTrainCode || item.trainCode,
            dockingTime: syncedDockingTime,
            wagonsCount: compOk && matchedTrain
              ? matchedTrain.wagons.length
              : (item.wagonsCount || matchedTrain?.wagonsCount),
            comparativoStatus: matchedTrain
              ? (compOk ? 'REALIZADA' : 'NÃO REALIZADA')
              : (item.comparativoStatus || 'NÃO REALIZADA'),
          });
        }
      });
    }

    // 1. Trens em descarga (ACEITE) do relatório anterior no ciclo (somente quando não editando relatório finalizado)
    if (!isFinalizedEdit && autoData?.dischargeTrains && autoData.dischargeTrains.length > 0) {
      autoData.dischargeTrains.forEach((item) => {
        const code = item.trainCode.trim().toUpperCase();
        if (!code || addedCodes.has(code)) return;
        if (isTrainConcludedOrArchived(code, item.trainId)) return;

        addedCodes.add(code);
        const matchedTrain = activeTrainsPool.find(
          (t) => (item.trainId && t.id === item.trainId) || t.trainCode.trim().toUpperCase() === code
        );
        const compOk = matchedTrain ? isTrainComparativoOk(matchedTrain) : false;
        const syncedDockingTime =
          item.docStatus === 'ACEITE' && matchedTrain?.acceptanceTime?.trim()
            ? matchedTrain.acceptanceTime.trim()
            : item.dockingTime;
        combined.push({
          ...item,
          trainId: item.trainId || matchedTrain?.id,
          originalTrainCode: item.originalTrainCode || item.trainCode,
          dockingTime: syncedDockingTime,
          wagonsCount: compOk && matchedTrain
            ? matchedTrain.wagons.length
            : (item.wagonsCount || matchedTrain?.wagonsCount),
          comparativoStatus: matchedTrain
            ? (compOk ? 'REALIZADA' : 'NÃO REALIZADA')
            : (item.comparativoStatus || 'NÃO REALIZADA'),
        });
      });
    }

    // 2. Trens que estão em descarga ativa (activeTrainsPool) — somente para novos relatórios/rascunhos
    if (!isFinalizedEdit && activeTrainsPool.length > 0) {
      activeTrainsPool.forEach((t) => {
        const dischargedCount = t.wagons?.filter((w) => w.isDischarged).length || 0;
        const isFullyDischarged = (t.wagons?.length || 0) > 0 && dischargedCount === t.wagons.length;
        const isEmDescarga =
          t.trainStatus === 'EM_DESCARGA' ||
          t.shiftDocStatus === 'ACEITE' ||
          Boolean(t.acceptanceTime && t.acceptanceTime.trim());

        if (isEmDescarga && !isFullyDischarged && t.trainStatus !== 'CONCLUIDO') {
          const code = t.trainCode.trim().toUpperCase();
          if (!addedCodes.has(code)) {
            addedCodes.add(code);
            const compOk = isTrainComparativoOk(t);
            combined.push({
              id: `item-dis-${t.id}`,
              trainId: t.id,
              originalTrainCode: t.trainCode,
              terminalUnit: t.terminalUnit || (t.terminalId === 'term-teag' ? 'TEAG' : 'TEG'),
              docArrivalTime:
                t.acceptanceDate && t.acceptanceTime
                  ? `${t.acceptanceDate} ${t.acceptanceTime}`
                  : t.eta || '',
              trainCode: t.trainCode,
              docStatus: 'ACEITE',
              dockingTime: t.acceptanceTime || t.dockingTime || '',
              conferenceStatus: t.conferenceStatus || 'REALIZADA',
              typingStatus: t.typingStatus || 'REALIZADA',
              confrontationStatus: t.confrontationStatus || 'REALIZADA',
              comparativoStatus: compOk ? 'REALIZADA' : 'NÃO REALIZADA',
              client: t.client && t.client.trim().toLowerCase() !== 'geral' ? t.client : '',
              railroad: t.railroad || '',
              wagonsCount: compOk ? t.wagons.length : (t.wagonsCount || t.wagons?.length || undefined),
              commodity: t.commodity,
            });
          }
        }
      });
    }

    // 3. Trens em antecipação / pátio / viagem cadastrados na Gestão Ferroviária — somente para novos relatórios/rascunhos
    if (!isFinalizedEdit && activeTrainsPool.length > 0) {
      activeTrainsPool.forEach((t) => {
        if (t.trainStatus === 'CONCLUIDO') return;
        const isEmDescarga =
          t.trainStatus === 'EM_DESCARGA' ||
          t.shiftDocStatus === 'ACEITE' ||
          Boolean(t.acceptanceTime && t.acceptanceTime.trim());

        if (!isEmDescarga) {
          const code = t.trainCode.trim().toUpperCase();
          if (!addedCodes.has(code)) {
            addedCodes.add(code);
            const compOk = isTrainComparativoOk(t);
            combined.push({
              id: `item-ant-${t.id}`,
              trainId: t.id,
              originalTrainCode: t.trainCode,
              terminalUnit: t.terminalUnit || (t.terminalId === 'term-teag' ? 'TEAG' : 'TEG'),
              docArrivalTime: t.shiftDocArrivalTime || t.eta || '',
              trainCode: t.trainCode,
              docStatus: (t.shiftDocStatus as DocStatusShift) || 'ANTECIPAÇÃO',
              antecipacaoSetAt:
                ((t.shiftDocStatus as DocStatusShift) || 'ANTECIPAÇÃO') === 'ANTECIPAÇÃO'
                  ? t.antecipacaoSetAt
                  : undefined,
              dockingTime: !initialReport ? '' : (t.dockingTime || ''),
              conferenceStatus: t.conferenceStatus || 'REALIZADA',
              typingStatus: t.typingStatus || 'REALIZADA',
              confrontationStatus: t.confrontationStatus || 'NÃO REALIZADA',
              comparativoStatus: compOk ? 'REALIZADA' : 'NÃO REALIZADA',
              client: t.client && t.client.trim().toLowerCase() !== 'geral' ? t.client : '',
              railroad: t.railroad || '',
              wagonsCount: compOk ? t.wagons.length : (t.wagonsCount || undefined),
              commodity: t.commodity,
            });
          }
        }
      });
    }

    // 4. Trens em antecipação / S/DOC do relatório anterior (autoData)
    if (!isFinalizedEdit && autoData?.anticipationTrains && autoData.anticipationTrains.length > 0) {
      autoData.anticipationTrains.forEach((item) => {
        const code = item.trainCode.trim().toUpperCase();
        if (!code || addedCodes.has(code)) return;
        if (isTrainConcludedOrArchived(code, item.trainId)) return;

        addedCodes.add(code);
        const matchedTrain = activeTrainsPool.find(
          (t) => (item.trainId && t.id === item.trainId) || t.trainCode.trim().toUpperCase() === code
        );
        const compOk = matchedTrain ? isTrainComparativoOk(matchedTrain) : false;
        combined.push({
          ...item,
          antecipacaoSetAt:
            item.docStatus === 'ANTECIPAÇÃO'
              ? item.antecipacaoSetAt || matchedTrain?.antecipacaoSetAt
              : item.docStatus === 'S/DOC'
              ? undefined
              : item.antecipacaoSetAt,
          trainId: item.trainId || matchedTrain?.id,
          originalTrainCode: item.originalTrainCode || item.trainCode,
          dockingTime: !initialReport ? '' : (item.dockingTime || ''),
          wagonsCount: compOk && matchedTrain
            ? matchedTrain.wagons.length
            : (item.wagonsCount || matchedTrain?.wagonsCount),
          comparativoStatus: matchedTrain
            ? (compOk ? 'REALIZADA' : 'NÃO REALIZADA')
            : (item.comparativoStatus || 'NÃO REALIZADA'),
        });
      });
    }

    return combined;
  });

  // Detalhamento de Aceite dos Trens (Mantém acumulado APENAS do ciclo diário atual e trens em descarga ativa)
  const [isAcceptanceModalOpen, setIsAcceptanceModalOpen] = useState(false);
  const [hasOpenedAcceptanceModal, setHasOpenedAcceptanceModal] = useState(false);
  const [acceptanceLots, setAcceptanceLots] = useState<TrainAcceptanceLot[]>(() => {
    const lots: TrainAcceptanceLot[] = [];
    const coveredTrainCodes = new Set<string>();
    const activeTrainsPool = trains || [];
    const isFinalizedEdit = Boolean(initialReport?.isFinalized);
    const initialOpKey = getOperationalDayKey(
      ensureDateBR(
        initialReport?.date || targetOpDateKey || autoData?.suggestedDate || todayStr
      ),
      (initialReport
        ? initialReport.shiftHorario || '07x13'
        : targetShiftHorario || autoData?.suggestedShift || '07x13') as ShiftHorario
    );

    const sameCycleReports = (shiftReports || []).filter(
      (rep) => getOperationalDayKey(rep.date, rep.shiftHorario) === initialOpKey
    );

    const cycleDeletedCodes = new Set<string>();
    (initialReport?.deletedTrainCodes || []).forEach((c) => {
      const clean = String(c || '').trim().toUpperCase();
      if (clean) cycleDeletedCodes.add(clean);
    });
    sameCycleReports.forEach((rep) => {
      (rep.deletedTrainCodes || []).forEach((c) => {
        const clean = String(c || '').trim().toUpperCase();
        if (clean) cycleDeletedCodes.add(clean);
      });
    });

    const isDemoPastLot = (lot: TrainAcceptanceLot): boolean =>
      Boolean(
        lot?.id &&
          (lot.id.startsWith('lot-comp-demo-train-d') ||
            lot.id.startsWith('lot-acc-demo-train-d'))
      );

    const isArchivedOnlyCode = (codeUpper: string): boolean => {
      if (!codeUpper) return false;
      const hasActive = activeTrainsPool.some(
        (t) => t.trainCode.trim().toUpperCase() === codeUpper
      );
      if (hasActive) return false;
      return (allTrains || []).some(
        (t) => Boolean(t.archivedFromDeletedReport) && t.trainCode.trim().toUpperCase() === codeUpper
      );
    };

    const getSyncedLotTime = (lot: TrainAcceptanceLot) => {
      const code = (lot.trainCode || '').trim().toUpperCase();
      if (!code) return lot.acceptanceTime;
      const matched = activeTrainsPool.find((t) => t.trainCode.trim().toUpperCase() === code);
      return matched?.acceptanceTime?.trim() || lot.acceptanceTime;
    };

    // 1. Preserva os lotes do relatório inicial (suporta múltiplos lotes por trem),
    //    removendo lotes vazados de ciclos passados/demo em rascunhos antigos.
    if (initialReport?.acceptanceLots && initialReport.acceptanceLots.length > 0) {
      const initialCodes = new Set<string>();
      initialReport.acceptanceLots.forEach((lot) => {
        const c = (lot.trainCode || '').trim().toUpperCase();
        if (!isFinalizedEdit) {
          if (isDemoPastLot(lot)) return;
          if (c && (cycleDeletedCodes.has(c) || isArchivedOnlyCode(c))) return;
        }
        if (c) initialCodes.add(c);
        lots.push({
          ...lot,
          acceptanceTime: getSyncedLotTime(lot),
          product: normalizeLotProduct(lot.product, lot.terminalUnit),
        });
      });
      initialCodes.forEach((c) => coveredTrainCodes.add(c));
    }

    // 2. Lotes acumulados do ciclo para novos relatórios (suporta múltiplos lotes por trem)
    if (!initialReport && autoData?.accumulatedAcceptanceLots && autoData.accumulatedAcceptanceLots.length > 0) {
      const autoCodes = new Set<string>();
      autoData.accumulatedAcceptanceLots.forEach((lot) => {
        const c = (lot.trainCode || '').trim().toUpperCase();
        if (isDemoPastLot(lot)) return;
        if (c && (cycleDeletedCodes.has(c) || isArchivedOnlyCode(c))) return;
        if (!c || !coveredTrainCodes.has(c)) {
          if (c) autoCodes.add(c);
          lots.push({
            ...lot,
            acceptanceTime: getSyncedLotTime(lot),
            product: normalizeLotProduct(lot.product, lot.terminalUnit),
          });
        }
      });
      autoCodes.forEach((c) => coveredTrainCodes.add(c));
    }

    // 3. Puxar lotes existentes APENAS nos relatórios do MESMO ciclo operacional (nunca de dias anteriores!)
    if (!isFinalizedEdit && sameCycleReports.length > 0) {
      sameCycleReports.forEach((rep) => {
        if (initialReport && rep.id === initialReport.id) return;
        const repCodes = new Set<string>();
        (rep.acceptanceLots || []).forEach((lot) => {
          const c = (lot.trainCode || '').trim().toUpperCase();
          if (isDemoPastLot(lot)) return;
          if (c && (cycleDeletedCodes.has(c) || isArchivedOnlyCode(c))) return;
          if (c && !coveredTrainCodes.has(c)) {
            repCodes.add(c);
            lots.push({
              ...lot,
              acceptanceTime: getSyncedLotTime(lot),
              product: normalizeLotProduct(lot.product, lot.terminalUnit),
            });
          }
        });
        repCodes.forEach((c) => coveredTrainCodes.add(c));
      });
    }

    // 4. Garantir que todos os trens atualmente em descarga ativa tenham lotes gerados conforme o Comparativo
    if (!isFinalizedEdit && activeTrainsPool.length > 0) {
      activeTrainsPool.forEach((t) => {
        const dischargedCount = t.wagons?.filter((w) => w.isDischarged).length || 0;
        const isFullyDischarged = (t.wagons?.length || 0) > 0 && dischargedCount === t.wagons.length;
        const isEmDescarga =
          t.trainStatus === 'EM_DESCARGA' ||
          t.shiftDocStatus === 'ACEITE' ||
          Boolean(t.acceptanceTime && t.acceptanceTime.trim());

        if (isEmDescarga && !isFullyDischarged && t.trainStatus !== 'CONCLUIDO') {
          const c = t.trainCode.trim().toUpperCase();
          if (!coveredTrainCodes.has(c)) {
            coveredTrainCodes.add(c);
            const builtLots = buildAcceptanceLotsFromTrain(t, t.acceptanceDate, t.acceptanceTime);
            builtLots.forEach((lot) => {
              lots.push({
                ...lot,
                product: normalizeLotProduct(lot.product, lot.terminalUnit),
              });
            });
          }
        }
      });
    }

    return lots;
  });

  // Mantém horário de aceite das linhas em ACEITE e lotes sincronizados em tempo real com o Comparativo
  useEffect(() => {
    if (!trains || trains.length === 0) return;

    setRailwayRows((prev) => {
      let changed = false;
      const next = prev.map((row) => {
        const codeUpper = (row.trainCode || '').trim().toUpperCase();
        const matched = trains.find(
          (t) =>
            (row.trainId && t.id === row.trainId) ||
            (codeUpper && t.trainCode.trim().toUpperCase() === codeUpper)
        );
        if (!matched) return row;

        let updatedRow = row;
        const isMatchedAccepted = Boolean(
          !initialReport?.isFinalized &&
            (matched.trainStatus === 'EM_DESCARGA' ||
              matched.shiftDocStatus === 'ACEITE' ||
              Boolean(matched.acceptanceTime && matched.acceptanceTime.trim()))
        );

        if (isMatchedAccepted && updatedRow.docStatus !== 'ACEITE') {
          changed = true;
          updatedRow = {
            ...updatedRow,
            docStatus: 'ACEITE',
            dockingTime: matched.acceptanceTime?.trim() || updatedRow.dockingTime,
            conferenceStatus: 'REALIZADA',
            typingStatus: 'REALIZADA',
            confrontationStatus: 'REALIZADA',
          };
        } else if (updatedRow.docStatus === 'ACEITE') {
          const authoritativeTime = matched.acceptanceTime?.trim();
          if (authoritativeTime && updatedRow.dockingTime !== authoritativeTime) {
            changed = true;
            updatedRow = { ...updatedRow, dockingTime: authoritativeTime };
          }
        }

        if (isTrainComparativoOk(matched)) {
          const compWagons = matched.wagons.length;
          if (updatedRow.wagonsCount !== compWagons || updatedRow.comparativoStatus !== 'REALIZADA') {
            changed = true;
            updatedRow = {
              ...updatedRow,
              wagonsCount: compWagons,
              comparativoStatus: 'REALIZADA',
            };
          }
        }

        return updatedRow;
      });
      return changed ? next : prev;
    });

    setAcceptanceLots((prev) => {
      let changed = false;
      const next = prev.map((lot) => {
        const codeUpper = (lot.trainCode || '').trim().toUpperCase();
        if (!codeUpper) return lot;
        const matched = trains.find((t) => t.trainCode.trim().toUpperCase() === codeUpper);
        const authoritativeTime = matched?.acceptanceTime?.trim();
        if (authoritativeTime && lot.acceptanceTime !== authoritativeTime) {
          changed = true;
          return { ...lot, acceptanceTime: authoritativeTime };
        }
        return lot;
      });

      if (!initialReport?.isFinalized) {
        const existingCodes = new Set(next.map((l) => (l.trainCode || '').trim().toUpperCase()));
        trains.forEach((t) => {
          const dischargedCount = t.wagons?.filter((w) => w.isDischarged).length || 0;
          const isFullyDischarged = (t.wagons?.length || 0) > 0 && dischargedCount === t.wagons.length;
          const isEmDescarga =
            t.trainStatus === 'EM_DESCARGA' ||
            t.shiftDocStatus === 'ACEITE' ||
            Boolean(t.acceptanceTime && t.acceptanceTime.trim());
          const code = t.trainCode.trim().toUpperCase();
          if (isEmDescarga && !isFullyDischarged && t.trainStatus !== 'CONCLUIDO' && !existingCodes.has(code)) {
            existingCodes.add(code);
            const builtLots = buildAcceptanceLotsFromTrain(t, t.acceptanceDate, t.acceptanceTime);
            builtLots.forEach((lot) => {
              next.push({
                ...lot,
                product: normalizeLotProduct(lot.product, lot.terminalUnit),
              });
            });
            changed = true;
          }
        });
      }

      return changed ? next : prev;
    });
  }, [trains, initialReport?.isFinalized]);

  // Observações e Restrições operacionais (Puxa do relatório anterior do ciclo)
  const [occurrences, setOccurrences] = useState(() => {
    if (initialReport) return initialReport.occurrences || '';
    if (autoData?.lastReport?.occurrences) return autoData.lastReport.occurrences;
    return '';
  });

  const handleTegTrainProductChange = (newVal: 'SOJA' | 'MILHO') => {
    setTegTrainProduct(newVal);
    setDefaultTerminalProduct('TEG', newVal);
    const prodLabel = newVal === 'MILHO' ? 'MILHO EM GRÃOS' : 'SOJA EM GRÃOS';
    const commodityText = newVal === 'MILHO' ? 'Milho em Grãos' : 'Soja em Grãos';

    setRailwayRows((prev) =>
      prev.map((r) => ((r.terminalUnit || 'TEG') === 'TEG' ? { ...r, commodity: commodityText } : r))
    );

    setAcceptanceLots((prev) =>
      prev.map((l) => ((l.terminalUnit || 'TEG') === 'TEG' ? { ...l, product: prodLabel } : l))
    );

    setWagonPositions((prev) =>
      prev.map((w) => (w.terminalUnit === 'TEG' && !w.isEmptyWagons ? { ...w, product: newVal } : w))
    );
  };

  const handleTeagTrainProductChange = (newVal: 'SOJA' | 'MILHO' | 'AÇÚCAR') => {
    setTeagTrainProduct(newVal);
    setDefaultTerminalProduct('TEAG', newVal);
    let prodLabel = 'AÇÚCAR VHP';
    let commodityText = 'Açúcar VHP';
    if (newVal === 'SOJA') {
      prodLabel = 'SOJA EM GRÃOS';
      commodityText = 'Soja em Grãos';
    } else if (newVal === 'MILHO') {
      prodLabel = 'MILHO EM GRÃOS';
      commodityText = 'Milho em Grãos';
    }

    setRailwayRows((prev) =>
      prev.map((r) => (r.terminalUnit === 'TEAG' ? { ...r, commodity: commodityText } : r))
    );

    setAcceptanceLots((prev) =>
      prev.map((l) => (l.terminalUnit === 'TEAG' ? { ...l, product: prodLabel } : l))
    );

    setWagonPositions((prev) =>
      prev.map((w) => (w.terminalUnit === 'TEAG' && !w.isEmptyWagons ? { ...w, product: newVal } : w))
    );
  };

  const handleConfirmProductChange = () => {
    if (!pendingProductChange) return;
    if (pendingProductChange.terminal === 'TEG') {
      handleTegTrainProductChange(pendingProductChange.newProduct as 'SOJA' | 'MILHO');
    } else {
      handleTeagTrainProductChange(pendingProductChange.newProduct as 'SOJA' | 'MILHO' | 'AÇÚCAR');
    }
    setPendingProductChange(null);
  };

  const handleCancelProductChange = () => {
    setPendingProductChange(null);
  };

  const acceptedTrains = railwayRows.filter((r) => r.docStatus === 'ACEITE');

  const formatCNPJ = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 14);
    return digits
      .replace(/^(\d{2})(\d)/, '$1.$2')
      .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1/$2')
      .replace(/(\d{4})(\d)/, '$1-$2');
  };

  const handleAddRailwayRow = (unit: TerminalUnit = 'TEG') => {
    const selectedProd = unit === 'TEG' ? tegTrainProduct : teagTrainProduct;
    let commodityText = 'Soja em Grãos';
    if (selectedProd === 'MILHO') commodityText = 'Milho em Grãos';
    else if (selectedProd === 'AÇÚCAR') commodityText = 'Açúcar VHP';
    else if (selectedProd === 'SOJA') commodityText = 'Soja em Grãos';

    setRailwayRows([
      ...railwayRows,
      {
        id: `row-${Date.now()}`,
        terminalUnit: unit,
        docArrivalTime: '',
        trainCode: '',
        docStatus: 'S/DOC',
        dockingTime: '',
        conferenceStatus: 'NÃO REALIZADA',
        typingStatus: 'NÃO REALIZADA',
        confrontationStatus: 'NÃO REALIZADA',
        comparativoStatus: 'NÃO REALIZADA',
        client: '',
        railroad: '',
        wagonsCount: undefined,
        commodity: commodityText,
      },
    ]);
  };

  const inheritedOriginLookup = useMemo(() => {
    const priorIds = new Set<string>();
    const priorCodes = new Set<string>();
    const otherReportIds = new Set<string>();

    const currentRef = initialReport
      ? initialReport
      : {
          date: ensureDateBR(dateBr || targetOpDateKey || autoData?.suggestedDate || todayStr),
          shiftHorario: (shiftHorario || targetShiftHorario || autoData?.suggestedShift || '07x13') as ShiftHorario,
          isFinalized: false,
          createdAt: new Date().toISOString(),
        };

    (shiftReports || []).forEach((rep) => {
      if (initialReport && rep.id === initialReport.id) return;
      otherReportIds.add(rep.id);
      const isPrior =
        compareShiftReportsChronologically(rep, currentRef) < 0 ||
        (!initialReport && Boolean(rep.isFinalized));
      if (!isPrior) return;

      (rep.railwayItems || []).forEach((item) => {
        const tId = (item.trainId || '').trim();
        const iId = (item.id || '').trim().replace(/^item-(ant|dis)-/, '');
        const code = (item.trainCode || '').trim().toUpperCase();
        const orig = (item.originalTrainCode || '').trim().toUpperCase();
        if (tId) priorIds.add(tId);
        if (iId) priorIds.add(iId);
        if (code) priorCodes.add(code);
        if (orig) priorCodes.add(orig);
      });
      (rep.acceptanceLots || []).forEach((lot) => {
        const c = (lot.trainCode || '').trim().toUpperCase();
        if (c) priorCodes.add(c);
      });
    });

    return { priorIds, priorCodes, otherReportIds };
  }, [
    shiftReports,
    initialReport,
    dateBr,
    targetOpDateKey,
    autoData?.suggestedDate,
    autoData?.suggestedShift,
    todayStr,
    shiftHorario,
    targetShiftHorario,
  ]);

  const isRowInheritedFromPreviousReport = (row: RailwayShiftTrainItem): boolean => {
    const tId = (row.trainId || '').trim();
    const iId = (row.id || '').trim().replace(/^item-(ant|dis)-/, '');
    const code = (row.trainCode || '').trim().toUpperCase();
    const orig = (row.originalTrainCode || '').trim().toUpperCase();

    if (tId && inheritedOriginLookup.priorIds.has(tId)) return true;
    if (iId && inheritedOriginLookup.priorIds.has(iId)) return true;
    if (code && inheritedOriginLookup.priorCodes.has(code)) return true;
    if (orig && inheritedOriginLookup.priorCodes.has(orig)) return true;

    const matchedTrain = (trains || []).find(
      (t) =>
        (tId && t.id === tId) ||
        (iId && t.id === iId) ||
        (code && t.trainCode.trim().toUpperCase() === code) ||
        (orig && t.trainCode.trim().toUpperCase() === orig)
    );
    if (
      matchedTrain?.shiftReportId &&
      matchedTrain.shiftReportId !== initialReport?.id &&
      inheritedOriginLookup.otherReportIds.has(matchedTrain.shiftReportId)
    ) {
      return true;
    }
    return false;
  };

  const handleRemoveRailwayRow = (id: string) => {
    const rowToRemove = railwayRows.find((r) => r.id === id);
    if (!rowToRemove) return;

    if (isRowInheritedFromPreviousReport(rowToRemove)) {
      showToast(
        'Este trem foi iniciado em um relatório anterior e não pode ser removido aqui. Para excluí-lo, exclua o relatório de turno que o originou.',
        'warning'
      );
      return;
    }

    // 1. Remove da tabela local do modal
    setRailwayRows((prev) => prev.filter((r) => r.id !== id));

    const codeUpper = (rowToRemove.trainCode || '').trim().toUpperCase();
    const origUpper = (rowToRemove.originalTrainCode || '').trim().toUpperCase();
    const targetTrainId = rowToRemove.trainId;

    // 2. Limpa lotes de aceite associados a este trem
    setAcceptanceLots((prev) =>
      prev.filter((lot) => {
        const lotCode = lot.trainCode.trim().toUpperCase();
        return (
          (!codeUpper || lotCode !== codeUpper) &&
          (!origUpper || lotCode !== origUpper)
        );
      })
    );

    // 3. Exclui imediatamente o card e o comparativo no Gestão Ferroviária
    if (targetTrainId) {
      deleteTrainForecast(targetTrainId);
    }
    if (codeUpper) {
      deleteTrainForecast(codeUpper);
    }
    if (origUpper && origUpper !== codeUpper) {
      deleteTrainForecast(origUpper);
    }

    // 4. Registra nos códigos deletados para que o salvamento do relatório garanta a exclusão permanente
    setDeletedTrainCodes((prev) => {
      const set = new Set(prev);
      if (codeUpper) set.add(codeUpper);
      if (origUpper) set.add(origUpper);
      if (targetTrainId) set.add(targetTrainId);
      return Array.from(set);
    });

    const displayCode = rowToRemove.trainCode || rowToRemove.originalTrainCode || 'selecionado';
    showToast(`Trem ${displayCode} e seu comparativo foram excluídos do Gestão Ferroviária.`, 'info');
  };

  const handleUpdateRow = (id: string, field: keyof RailwayShiftTrainItem, value: any) => {
    const row = railwayRows.find((r) => r.id === id);
    if (!row) return;

    // Quando o trem já está em ACEITE, o horário só pode ser alterado diretamente no Comparativo
    if (field === 'dockingTime' && row.docStatus === 'ACEITE') {
      return;
    }

    // Bloqueio de alteração para ACEITE no relatório de turno:
    // O status ACEITE só pode ser alterado quando o trem no módulo 'Gestão Ferroviária' for movido para em descarga/aceite (via REGISTRAR ENCOSTE).
    if (field === 'docStatus' && (value === 'ACEITE' || row.docStatus === 'ACEITE')) {
      triggerAceiteWarning();
      return;
    }

    // Quantidade de vagões só pode ser alterada com status S/DOC ou ANTECIPAÇÃO e sem comparativo OK
    if (field === 'wagonsCount') {
      const { isLocked } = getWagonsColumnState(row);
      if (isLocked) return;
      const digits = String(value ?? '').replace(/\D/g, '');
      const parsedCount = digits ? parseInt(digits, 10) : undefined;

      setRailwayRows((prev) =>
        prev.map((r) => (r.id === id ? { ...r, wagonsCount: parsedCount } : r))
      );

      const targetTrainForWagons = getMatchedTrainForRow(row);
      if (
        targetTrainForWagons &&
        !isTrainComparativoOk(targetTrainForWagons) &&
        parsedCount &&
        parsedCount > 0
      ) {
        updateTrainForecast(targetTrainForWagons.id, {
          wagonsCount: parsedCount,
          estimatedTonnageTn: parsedCount * 100,
        });
      }
      return;
    }

    const updatedRow: RailwayShiftTrainItem = { ...row, [field]: value };

    // Registra o momento exato em que o status passa a ser ANTECIPAÇÃO (ex: S/DOC -> ANTECIPAÇÃO vai para o final da lista)
    if (field === 'docStatus') {
      if (value === 'ANTECIPAÇÃO' && row.docStatus !== 'ANTECIPAÇÃO') {
        updatedRow.antecipacaoSetAt = new Date().toISOString();
      } else if (value === 'S/DOC') {
        updatedRow.antecipacaoSetAt = undefined;
      }
    }

    // Se mudar o prefixo, preserva originalTrainCode e atualiza lotes de aceite associados
    if (field === 'trainCode') {
      const oldCodeUpper = (row.trainCode || '').trim().toUpperCase();
      const newCodeUpper = (value || '').trim().toUpperCase();
      if (!updatedRow.originalTrainCode) {
        updatedRow.originalTrainCode = row.trainCode;
      }
      if (oldCodeUpper && newCodeUpper && oldCodeUpper !== newCodeUpper) {
        setAcceptanceLots((currentLots) =>
          currentLots.map((l) =>
            l.trainCode.trim().toUpperCase() === oldCodeUpper ? { ...l, trainCode: value } : l
          )
        );
      }
    }

    // Se mudar o terminalUnit, atualiza o produto para o predefinido do novo terminal
    if (field === 'terminalUnit') {
      const isTeg = value === 'TEG';
      const selectedProd = isTeg ? tegTrainProduct : teagTrainProduct;
      if (selectedProd === 'MILHO') updatedRow.commodity = 'Milho em Grãos';
      else if (selectedProd === 'AÇÚCAR') updatedRow.commodity = 'Açúcar VHP';
      else updatedRow.commodity = 'Soja em Grãos';
    }

    if (field === 'railroad') {
      const codeUpper = (updatedRow.trainCode || '').toUpperCase();
      setAcceptanceLots((currentLots) =>
        currentLots.map((l) =>
          l.trainCode.toUpperCase() === codeUpper && !l.railroad ? { ...l, railroad: value } : l
        )
      );
    }

    setRailwayRows((prev) => prev.map((r) => (r.id === id ? updatedRow : r)));

    // Sincronizar em tempo real com Gestão Ferroviária e Comparativo caso seja um trem cadastrado
    const targetTrain = (trains || []).find(
      (t) =>
        (row.trainId && t.id === row.trainId) ||
        (updatedRow.originalTrainCode &&
          t.trainCode.trim().toUpperCase() === updatedRow.originalTrainCode.trim().toUpperCase()) ||
        (row.trainCode && t.trainCode.trim().toUpperCase() === row.trainCode.trim().toUpperCase())
    );

    if (targetTrain) {
      if (field === 'trainCode' && value) {
        updateTrainForecast(targetTrain.id, { trainCode: value });
      } else if (field === 'railroad') {
        updateTrainForecast(targetTrain.id, { railroad: value });
      } else if (field === 'client') {
        updateTrainForecast(targetTrain.id, { client: value });
      } else if (field === 'commodity') {
        updateTrainForecast(targetTrain.id, { commodity: value });
      } else if (field === 'terminalUnit') {
        updateTrainForecast(targetTrain.id, { commodity: updatedRow.commodity });
      }
    }
  };

  const handleAddAcceptanceLot = (presetCode?: string) => {
    const targetCode = presetCode || (acceptedTrains[0]?.trainCode) || '';
    const matchedTrain = railwayRows.find((r) => r.trainCode.toUpperCase() === targetCode.toUpperCase());
    const isTeg = (matchedTrain?.terminalUnit || 'TEG') === 'TEG';
    const selectedProd = isTeg ? tegTrainProduct : teagTrainProduct;

    let prodLabel = 'SOJA EM GRÃOS';
    if (selectedProd === 'MILHO') prodLabel = 'MILHO EM GRÃOS';
    else if (selectedProd === 'AÇÚCAR') prodLabel = 'AÇÚCAR VHP';
    else if (selectedProd === 'SOJA') prodLabel = 'SOJA EM GRÃOS';

    setAcceptanceLots((prev) => [
      ...prev,
      {
        id: `lot-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        terminalUnit: matchedTrain?.terminalUnit || 'TEG',
        trainCode: targetCode.toUpperCase(),
        date: dateBr || todayStr,
        wagonsCount: 0,
        product: prodLabel,
        acceptanceTime: '',
        railroad: '',
        client: '',
        cnpjTransbordo: '',
        originName: '',
      },
    ]);
  };

  const handleUpdateAcceptanceLot = (lotId: string, field: keyof TrainAcceptanceLot, value: any) => {
    setAcceptanceLots((prev) =>
      prev.map((lot) => {
        if (lot.id === lotId) {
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
          } else if ((field === 'trainCode' || field === 'product' || field === 'railroad' || field === 'client') && typeof value === 'string') {
            finalValue = value.toUpperCase();
          }
          return { ...lot, [field]: finalValue };
        }
        return lot;
      })
    );
  };

  const handleRemoveAcceptanceLot = (lotId: string) => {
    setAcceptanceLots((prev) => prev.filter((lot) => lot.id !== lotId));
  };

  const validateReport = (): string[] => {
    const errors: string[] = [];

    // 1. Balancista e dados gerais
    const missingHeader: string[] = [];
    if (!balancistaName || !balancistaName.trim()) missingHeader.push('Nome do Assistente');
    if (!shiftHorario) missingHeader.push('Horário do Turno');
    if (!shiftLetter) missingHeader.push('Identificação do Turno');
    if (!dateBr || !dateBr.trim()) missingHeader.push('Data');

    if (missingHeader.length > 0) {
      errors.push(`Identificação do Turno: preencha ${missingHeader.join(', ')}.`);
    }

    // 2. Status Rodoviário
    const isNum = (val: any) => typeof val === 'number' && !isNaN(val) && val >= 0;
    const hasTegTrucksErr = !isNum(tegTrucks.ecopatioWaiting) || !isNum(tegTrucks.ecopatioReleased) || !isNum(tegTrucks.externalYard) || !isNum(tegTrucks.inTerminal);
    const hasTeagTrucksErr = !isNum(teagTrucks.ecopatioWaiting) || !isNum(teagTrucks.ecopatioReleased) || !isNum(teagTrucks.externalYard) || !isNum(teagTrucks.inTerminal);

    if (hasTegTrucksErr || hasTeagTrucksErr) {
      errors.push('Status Rodoviário: preencha as quantidades de caminhões (TEG/TEAG).');
    }

    // 3. Tabela Ferroviária
    if (railwayRows.length > 0) {
      railwayRows.forEach((row, idx) => {
        const prefix = row.trainCode ? `Trem "${row.trainCode.trim()}"` : `Trem Linha ${idx + 1}`;
        const missingFields: string[] = [];
        if (!row.docArrivalTime || !row.docArrivalTime.trim()) missingFields.push('Dt-Hr Link');
        if (!row.trainCode || !row.trainCode.trim()) missingFields.push('Prefixo');
        if (!row.dockingTime || !row.dockingTime.trim()) missingFields.push('Encoste');
        if (!row.client || !row.client.trim()) missingFields.push('Cliente');
        if (!row.railroad || !row.railroad.trim()) missingFields.push('Ferrovia');
        const { isComparativoOk, comparativoCount } = getWagonsColumnState(row);
        const effectiveWagonsCount = isComparativoOk ? comparativoCount : Number(row.wagonsCount || 0);
        if (!effectiveWagonsCount || effectiveWagonsCount <= 0) missingFields.push('QTD Vagões');
        if (!row.commodity || !row.commodity.trim()) missingFields.push('Produto');

        if (missingFields.length > 0) {
          errors.push(`${prefix}: preencha ${missingFields.join(', ')}.`);
        }
      });
    }

    // 4. Detalhamento de Aceite: vínculo obrigatório quando há trem com STATUS = ACEITE
    const trainsWithAceite = railwayRows.filter((r) => r.docStatus === 'ACEITE');
    if (trainsWithAceite.length > 0) {
      trainsWithAceite.forEach((train) => {
        const codeUpper = (train.trainCode || '').trim().toUpperCase();
        const matchedLots = acceptanceLots.filter((lot) => (lot.trainCode || '').trim().toUpperCase() === codeUpper);

        if (matchedLots.length === 0) {
          errors.push(
            `Trem "${train.trainCode || 'Sem Prefixo'}": com dados faltando no 'Detalhamento de Aceite'.`
          );
        }
      });
    }

    // 5. Validação de campos do Detalhamento de Aceite (Ferrovia estritamente obrigatória em todos os lotes)
    if (acceptanceLots.length > 0) {
      const acceptedTrainCodes = new Set(
        trainsWithAceite
          .map((t) => (t.trainCode || '').trim().toUpperCase())
          .filter(Boolean)
      );

      const incompleteLotsByTrain: Record<string, { count: number; fields: Set<string> }> = {};

      acceptanceLots.forEach((lot) => {
        const isAssociatedWithAceite = acceptedTrainCodes.has((lot.trainCode || '').trim().toUpperCase());
        const isRailroadMissing = !lot.railroad || !lot.railroad.trim();

        const missingFields: string[] = [];

        if (isAssociatedWithAceite) {
          if (!lot.date || !lot.date.trim()) missingFields.push('Data');
          if (!lot.wagonsCount || Number(lot.wagonsCount) <= 0) missingFields.push('Vagões');

          const effectiveProd = normalizeLotProduct(
            lot.product,
            lot.terminalUnit,
            tegTrainProduct,
            teagTrainProduct
          );
          if (!effectiveProd || !effectiveProd.trim()) missingFields.push('Produto');

          if (!lot.acceptanceTime || !lot.acceptanceTime.trim()) missingFields.push('Hora');
          if (!lot.trainCode || !lot.trainCode.trim()) missingFields.push('Prefixo');
          if (isRailroadMissing) missingFields.push('Ferrovia');
          if (!lot.client || !lot.client.trim()) missingFields.push('Cliente');
          if (!lot.cnpjTransbordo || !lot.cnpjTransbordo.trim()) missingFields.push('CNPJ');
          if (!lot.originName || !lot.originName.trim()) missingFields.push('Origem');
        } else if (isRailroadMissing) {
          // Ferrovia é obrigatória em qualquer lote presente no Detalhamento de Aceite
          missingFields.push('Ferrovia');
        }

        if (missingFields.length > 0) {
          const key = lot.trainCode ? lot.trainCode.trim().toUpperCase() : 'SEM PREFIXO';
          if (!incompleteLotsByTrain[key]) {
            incompleteLotsByTrain[key] = { count: 0, fields: new Set() };
          }
          incompleteLotsByTrain[key].count += 1;
          missingFields.forEach((f) => incompleteLotsByTrain[key].fields.add(f));
        }
      });

      Object.entries(incompleteLotsByTrain).forEach(([trainCode, data]) => {
        const fieldsArr = Array.from(data.fields);
        errors.push(
          `Detalhamento de Aceite (Trem ${trainCode}): ${data.count} lote(s) com campos pendentes (${fieldsArr.join(', ')}).`
        );
      });
    }

    return errors;
  };

  const liveErrors = useMemo(() => {
    return validateReport();
  }, [
    balancistaName,
    shiftHorario,
    shiftLetter,
    dateBr,
    tegTrucks,
    teagTrucks,
    railwayRows,
    acceptanceLots,
  ]);

  const hasAceitePending = useMemo(() => {
    return liveErrors.some(
      (e) => e.includes('Detalhamento de Aceite') || e.includes('ACEITE') || e.includes('Aceite')
    );
  }, [liveErrors]);

  const hasOtherMissingFields = useMemo(() => {
    return liveErrors.some(
      (e) => !e.includes('Detalhamento de Aceite') && !e.includes('ACEITE') && !e.includes('Aceite')
    );
  }, [liveErrors]);

  const [draftSaveAttempted, setDraftSaveAttempted] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const isAssistantMissing = submitAttempted && !(balancistaName && balancistaName.trim());
  const isShiftHorarioMissing = submitAttempted && !shiftHorario;
  const isShiftLetterMissing = submitAttempted && !shiftLetter;
  const isDateMissing = submitAttempted && !(dateBr && dateBr.trim());

  const draftValidationErrors = useMemo(() => {
    const errors: string[] = [];
    railwayRows.forEach((row, idx) => {
      const terminalLabel = row.terminalUnit || 'TEG';
      const hasPrefix = Boolean(row.trainCode && row.trainCode.trim());
      const { isComparativoOk, comparativoCount } = getWagonsColumnState(row);
      const effectiveWagons = isComparativoOk ? comparativoCount : Number(row.wagonsCount || 0);
      const hasWagons = effectiveWagons > 0;
      const hasRailroad = Boolean(row.railroad && row.railroad.trim());

      if (!hasPrefix || !hasWagons || !hasRailroad) {
        const missing: string[] = [];
        if (!hasPrefix) missing.push('PREFIXO');
        if (!hasWagons) missing.push('QTD VAGÕES');
        if (!hasRailroad) missing.push('FERROVIA');
        const missingLabel =
          missing.length > 1
            ? `${missing.slice(0, -1).join(', ')} e ${missing[missing.length - 1]}`
            : missing[0];
        const rowLabel = hasPrefix
          ? `Trem "${row.trainCode.trim()}" (${terminalLabel})`
          : `Linha ${idx + 1} (${terminalLabel})`;
        errors.push(`${rowLabel}: preencha ${missingLabel}.`);
      }
    });
    return errors;
  }, [railwayRows, trains]);

  const targetOpKey = useMemo(() => {
    return getOperationalDayKey(dateBr || todayStr, shiftHorario);
  }, [dateBr, todayStr, shiftHorario]);

  const duplicateReport = useMemo(() => {
    if (!shiftHorario) return null;
    return shiftReports.find((rep) => {
      if (initialReport && rep.id === initialReport.id) return false;
      const repOpKey = getOperationalDayKey(rep.date, rep.shiftHorario);
      return repOpKey === targetOpKey && rep.shiftHorario === shiftHorario && !rep.isDraft;
    });
  }, [shiftReports, targetOpKey, shiftHorario, initialReport]);

  // Sync validation errors panel in real time if user attempted submission
  useEffect(() => {
    if (validationErrors.length > 0) {
      setValidationErrors(liveErrors);
    }
  }, [liveErrors]);

  const currentReportData = useMemo(() => {
    const formattedDateBR = dateBr || todayStr;
    const cleanDateDigits = formattedDateBR.replace(/\D/g, '');

    const reportNumber = `RT-${cleanDateDigits}-${shiftHorario}${shiftLetter ? `-${shiftLetter}` : ''}`;

    // Compute total sum for backwards compatibility
    const totalWaiting = (tegTrucks.ecopatioWaiting || 0) + (teagTrucks.ecopatioWaiting || 0);
    const totalReleased = (tegTrucks.ecopatioReleased || 0) + (teagTrucks.ecopatioReleased || 0);
    const totalExternal = (tegTrucks.externalYard || 0) + (teagTrucks.externalYard || 0);
    const totalInTerminal = (tegTrucks.inTerminal || 0) + (teagTrucks.inTerminal || 0);

    const finalRailwayItems = railwayRows.map((row) => {
      const { isComparativoOk, comparativoCount } = getWagonsColumnState(row);
      return {
        ...row,
        wagonsCount: isComparativoOk ? comparativoCount : row.wagonsCount,
        comparativoStatus: getEffectiveComparativoStatus(row),
      };
    });

    const totalWagons = finalRailwayItems.reduce((acc, row) => acc + Number(row.wagonsCount || 0), 0);
    const totalTonnage = totalWagons * 100;

    const finalAcceptanceLots = acceptanceLots.map((lot) => ({
      ...lot,
      product: normalizeLotProduct(
        lot.product,
        lot.terminalUnit,
        tegTrainProduct,
        teagTrainProduct
      ),
    }));

    return {
      id: initialReport?.id,
      reportNumber,
      date: formattedDateBR,
      balancistaName,
      shiftHorario,
      shiftLetter,
      terminalId: 'term-teg-teag',
      terminalName: 'Balança TEG / TEAG',
      wagonPositions,
      tegTrucks,
      teagTrucks,
      roadTippers,
      tegProduct: tegTruckProduct,
      teagProduct: teagTruckProduct,
      tegTrainProduct,
      teagTrainProduct,
      trucksEcopatioWaiting: totalWaiting,
      trucksEcopatioReleased: totalReleased,
      trucksExternalYard: totalExternal,
      trucksInTerminal: totalInTerminal,
      railwayItems: finalRailwayItems,
      acceptanceLots: finalAcceptanceLots,
      totalWagonsWeighed: totalWagons,
      totalTonnageTn: totalTonnage,
      occurrences,
      deletedTrainCodes,
    };
  }, [
    dateBr,
    todayStr,
    shiftHorario,
    shiftLetter,
    balancistaName,
    wagonPositions,
    tegTrucks,
    teagTrucks,
    roadTippers,
    tegTruckProduct,
    teagTruckProduct,
    tegTrainProduct,
    teagTrainProduct,
    railwayRows,
    acceptanceLots,
    occurrences,
    deletedTrainCodes,
    initialReport,
  ]);

  const handleSave = (isDraft: boolean) => {
    if (isDraft) {
      if (draftValidationErrors.length > 0) {
        setDraftSaveAttempted(true);
        showToast(
          'Obrigatório preencher PREFIXO, QTD VAGÕES e FERROVIA antes de salvar rascunho.',
          'warning'
        );
        return;
      }
      setDraftSaveAttempted(false);
    } else {
      const errs = validateReport();
      if (errs.length > 0) {
        setSubmitAttempted(true);
        setValidationErrors(errs);
        setShowSubmitConfirm(false);
        return;
      }
      setSubmitAttempted(false);
    }

    setValidationErrors([]);
    saveShiftReport(currentReportData, isDraft);
    onClose();
  };

  const handleOpenEmailBeforeSubmit = () => {
    const errs = validateReport();
    if (errs.length > 0) {
      setSubmitAttempted(true);
      setValidationErrors(errs);
      setShowSubmitConfirm(false);
      return;
    }
    setSubmitAttempted(false);
    setValidationErrors([]);
    setIsEmailPreSubmit(true);
    setIsEmailModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleOpenEmailBeforeSubmit();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2 overflow-y-auto">
      <div className="bg-white border border-slate-400 rounded w-full max-w-[98vw] xl:max-w-[1600px] my-2 shadow-2xl overflow-hidden flex flex-col max-h-[96vh]">
        {/* Header Bar */}
        <div className="bg-gradient-to-r from-[#06182B] via-[#092645] to-[#071F38] px-3.5 py-1.5 border-b border-cyan-900/40 flex items-center justify-between relative text-white shadow-xs">
          <div className="flex items-center gap-2">
            <MonogramaFA className="w-4 h-4 shrink-0" idSuffix="modal-rt" />
            <span className="text-[10px] font-mono font-bold text-cyan-400 uppercase tracking-widest hidden sm:inline">FERROVIA ATIVA</span>
          </div>

          <div className="flex items-center justify-center text-center px-3">
            <h3 className="text-xs font-black font-mono tracking-tight text-white uppercase">
              {initialReport
                ? 'EDITAR RELATÓRIO DE PASSAGEM DE TURNO — BALANÇA TEG / TEAG'
                : 'FORMALIZAR RELATÓRIO DE PASSAGEM DE TURNO — BALANÇA TEG / TEAG'}
            </h3>
          </div>

          <button
            type="button"
            onClick={() => setShowCloseConfirm(true)}
            className="p-1 text-slate-300 hover:text-white bg-[#0A2644] hover:bg-cyan-950/80 border border-slate-700/60 rounded transition-colors cursor-pointer"
            title="Fechar formulário"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="p-2.5 space-y-2.5 overflow-y-auto flex-1 text-xs bg-slate-100/60">
          
          {/* SECTION 1: IDENTIFICAÇÃO DO TURNO */}
          <div className="bg-white border border-slate-300 rounded shadow-xs overflow-hidden">
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white px-3 py-1.5 font-mono text-[11px] font-black uppercase flex items-center gap-2 border-b-2 border-orange-500 border-l-4 border-l-orange-500 shadow-xs tracking-wide">
              <User className="w-3.5 h-3.5 text-orange-400" />
              <span>IDENTIFICAÇÃO DO TURNO</span>
            </div>

            <div className="p-2.5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 bg-slate-50/50">
              {/* Nome do Balancista */}
              <div className="md:col-span-2">
                <label className="text-[10px] text-slate-600 font-extrabold uppercase block mb-1">
                  Nome do Assistente:
                </label>
                <input
                  type="text"
                  required
                  value={balancistaName || ''}
                  onChange={(e) => setBalancistaName(e.target.value)}
                  placeholder=""
                  title={isAssistantMissing ? 'Campo obrigatório pendente' : undefined}
                  className={`w-full px-2.5 py-1.5 rounded text-xs font-bold focus:outline-none ${
                    isAssistantMissing
                      ? 'bg-red-50 border-2 border-red-500 text-red-900 focus:border-red-600'
                      : 'bg-white border border-slate-300 focus:border-orange-500 text-slate-900'
                  }`}
                />
              </div>

              {/* Horário de Turno */}
              <div>
                <label className="text-[10px] text-slate-600 font-extrabold uppercase block mb-1">
                  Horário do Turno:
                </label>
                <select
                  value={shiftHorario || ''}
                  onChange={(e) => setShiftHorario(e.target.value as ShiftHorario)}
                  title={isShiftHorarioMissing ? 'Campo obrigatório pendente' : undefined}
                  className={`w-full px-2 py-1.5 rounded text-xs font-mono font-extrabold focus:outline-none cursor-pointer ${
                    isShiftHorarioMissing
                      ? 'bg-red-50 border-2 border-red-500 text-red-900 focus:border-red-600'
                      : 'bg-white border border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="">SELECIONE O HORÁRIO...</option>
                  <option value="07x13">(07h - 13h)</option>
                  <option value="13x19">(13h - 19h)</option>
                  <option value="19x01">(19h - 01h)</option>
                  <option value="01x07">(01h - 07h)</option>
                </select>
              </div>

              {/* Turno */}
              <div>
                <label className="text-[10px] text-slate-600 font-extrabold uppercase block mb-1">
                  Turno:
                </label>
                <select
                  value={shiftLetter || ''}
                  onChange={(e) => setShiftLetter(e.target.value as ShiftLetter)}
                  title={isShiftLetterMissing ? 'Campo obrigatório pendente' : undefined}
                  className={`w-full px-2 py-1.5 rounded text-xs font-mono font-extrabold focus:outline-none cursor-pointer ${
                    isShiftLetterMissing
                      ? 'bg-red-50 border-2 border-red-500 text-red-900 focus:border-red-600'
                      : 'bg-white border border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="">SELECIONE O TURNO...</option>
                  <option value="A">TURNO A</option>
                  <option value="B">TURNO B</option>
                  <option value="C">TURNO C</option>
                  <option value="D">TURNO D</option>
                  <option value="E">TURNO E</option>
                </select>
              </div>

              {/* Data do Relatório */}
              <div>
                <label className="text-[10px] text-slate-600 font-extrabold uppercase block mb-1">
                  Data do Relatório:
                </label>
                <input
                  type="text"
                  required
                  placeholder="DD/MM/AAAA"
                  maxLength={10}
                  value={dateBr || ''}
                  onChange={(e) => handleTextDateChange(e.target.value)}
                  title={isDateMissing ? 'Campo obrigatório pendente' : undefined}
                  className={`w-full px-2.5 py-1.5 rounded text-xs font-mono font-bold focus:outline-none ${
                    isDateMissing
                      ? 'bg-red-50 border-2 border-red-500 text-red-900 focus:border-red-600'
                      : 'bg-white border border-slate-300 text-slate-900 focus:border-orange-500'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* SECTION 2: POSIÇÃO DE VAGÕES (OPCIONAL) */}
          <div className="bg-white border border-slate-300 rounded shadow-xs overflow-hidden">
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white px-3 py-1 font-mono text-[11px] font-black uppercase flex flex-wrap items-center justify-between gap-2 border-b-2 border-cyan-500 border-l-4 border-l-cyan-400 shadow-xs tracking-wide">
              <div className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                <span>POSIÇÃO DE VAGÕES</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleOpenAddWagonClient('TEG')}
                  className="px-2 py-0.5 bg-cyan-600 hover:bg-cyan-500 text-white font-mono font-bold text-[10px] rounded flex items-center gap-1 transition-colors cursor-pointer border border-cyan-400/60"
                  title="Adicionar novo cliente na Posição de Vagões"
                >
                  <Plus className="w-3 h-3" />
                  <span>CLIENTE</span>
                </button>
                {hasWagonPositionData && (
                  <button
                    type="button"
                    onClick={handleClearWagonPositions}
                    className="px-2 py-0.5 bg-slate-700 hover:bg-slate-600 text-slate-200 font-mono font-bold text-[10px] rounded flex items-center gap-1 transition-colors cursor-pointer border border-slate-600"
                    title="Limpar quantidades preenchidas"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>LIMPAR</span>
                  </button>
                )}
              </div>
            </div>

            <div className="p-1.5 overflow-x-auto bg-slate-50/40">
              <table className="w-full text-center border-collapse font-sans text-[11px] border border-slate-300 table-fixed min-w-[680px]">
                <colgroup>
                  <col className="w-[25%]" />
                  <col className="w-[13%]" />
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[16%]" />
                  <col className="w-[10%]" />
                </colgroup>
                <thead>
                  <tr className="bg-slate-800 text-white font-mono text-[9.5px] uppercase divide-x divide-slate-700">
                    <th className="py-1 px-2 font-black text-left">
                      <div className="flex items-center justify-between gap-1.5">
                        <span>CLIENTES</span>
                        <button
                          type="button"
                          onClick={() => handleOpenAddWagonClient('TEG')}
                          className="inline-flex items-center justify-center w-3.5 h-3.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white transition-colors cursor-pointer shrink-0"
                          title="Adicionar cliente"
                        >
                          <Plus className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </th>
                    <th className="py-1 px-1.5 font-black text-center">PRODUTO</th>
                    <th className="py-1 px-1.5 font-black text-center">RAMAL 100</th>
                    <th className="py-1 px-1.5 font-black text-center">RAMAL 200</th>
                    <th className="py-1 px-1.5 font-black text-center">RAMAL 300</th>
                    <th className="py-1 px-1.5 font-black text-center">AGUARDANDO 1ª PESAGEM</th>
                    <th className="py-1 px-1.5 font-black text-center bg-slate-900">STATUS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {wagonPositions.map((row, idx) => {
                    const isTeg = row.terminalUnit === 'TEG';
                    const isFirstTeag = idx > 0 && row.terminalUnit === 'TEAG' && wagonPositions[idx - 1].terminalUnit === 'TEG';
                    const rowTotal = getWagonPositionRowTotal(row);
                    const isEditingThisClient = editingWagonClientId === row.id;

                    const rowTint = row.isEmptyWagons
                      ? isTeg
                        ? 'bg-orange-100/45'
                        : 'bg-sky-100/45'
                      : isTeg
                      ? 'bg-orange-50/55 hover:bg-orange-50/90'
                      : 'bg-sky-50/55 hover:bg-sky-50/90';

                    const inputFocus = isTeg
                      ? 'border-orange-200/90 focus:border-orange-500 focus:ring-orange-400/40'
                      : 'border-sky-200/90 focus:border-sky-500 focus:ring-sky-400/40';

                    return (
                      <tr
                        key={row.id}
                        className={`divide-x divide-slate-200/90 transition-colors ${rowTint} ${
                          isFirstTeag ? 'border-t-2 border-t-slate-400' : ''
                        }`}
                      >
                        {/* CLIENTES */}
                        <td className="py-0.5 px-1.5 text-left">
                          {isEditingThisClient ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                autoFocus
                                value={editingWagonClientName}
                                onChange={(e) => setEditingWagonClientName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveEditWagonClient(row.id);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    handleCancelEditWagonClient();
                                  }
                                }}
                                className="w-full min-w-0 bg-white border border-cyan-500 rounded px-1 py-0 h-5 font-mono text-[10.5px] font-black uppercase text-slate-900 focus:outline-none focus:ring-1 focus:ring-cyan-400"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveEditWagonClient(row.id)}
                                className="p-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white shrink-0 cursor-pointer"
                                title="Salvar nome"
                              >
                                <Check className="w-2.5 h-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={handleCancelEditWagonClient}
                                className="p-0.5 rounded bg-slate-300 hover:bg-slate-400 text-slate-800 shrink-0 cursor-pointer"
                                title="Cancelar"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`inline-block w-1.5 h-3 rounded-full shrink-0 ${
                                    isTeg ? 'bg-orange-500' : 'bg-sky-500'
                                  }`}
                                />
                                <span
                                  title={row.clientLabel}
                                  className={`font-mono text-[10.5px] uppercase tracking-tight truncate ${
                                    row.isEmptyWagons
                                      ? 'font-bold italic text-slate-600'
                                      : 'font-black text-slate-900'
                                  }`}
                                >
                                  {row.clientLabel}
                                </span>
                              </div>
                              {!isProtectedEmptyWagonsRow(row) && (
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditWagonClient(row)}
                                    className="p-0.5 rounded text-slate-400 hover:text-cyan-700 hover:bg-cyan-100/80 transition-colors cursor-pointer"
                                    title="Alterar nome do cliente"
                                  >
                                    <Pencil className="w-2.5 h-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteWagonPositionRow(row.id)}
                                    className="p-0.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-100/80 transition-colors cursor-pointer"
                                    title="Excluir cliente"
                                  >
                                    <Trash2 className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        {/* PRODUTO */}
                        <td className="py-0.5 px-1 text-center">
                          {row.isEmptyWagons ? (
                            <span className="text-[10px] font-mono text-slate-400 font-bold">—</span>
                          ) : (
                            <select
                              value={row.product || (isTeg ? tegTrainProduct : teagTrainProduct)}
                              onChange={(e) => handleUpdateWagonPosition(row.id, 'product', e.target.value)}
                              className={`w-full h-5 bg-white/90 border ${
                                isTeg ? 'border-orange-200 text-orange-950' : 'border-sky-200 text-sky-950'
                              } font-mono text-[10px] font-black px-1 py-0 rounded focus:outline-none cursor-pointer text-center uppercase`}
                            >
                              {isTeg ? (
                                <>
                                  <option value="SOJA">SOJA</option>
                                  <option value="MILHO">MILHO</option>
                                </>
                              ) : (
                                <>
                                  <option value="AÇÚCAR">AÇÚCAR</option>
                                  <option value="SOJA">SOJA</option>
                                  <option value="MILHO">MILHO</option>
                                </>
                              )}
                            </select>
                          )}
                        </td>

                        {/* RAMAL 100 */}
                        <td className="py-0.5 px-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={row.ramal100 === '' || row.ramal100 === undefined ? '' : String(row.ramal100)}
                            onChange={(e) => handleUpdateWagonPosition(row.id, 'ramal100', e.target.value)}
                            placeholder=""
                            className={`w-full h-5 text-center bg-white/95 border ${inputFocus} font-mono font-black text-slate-900 px-1 py-0 rounded text-[11px] focus:outline-none focus:ring-1`}
                          />
                        </td>

                        {/* RAMAL 200 */}
                        <td className="py-0.5 px-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={row.ramal200 === '' || row.ramal200 === undefined ? '' : String(row.ramal200)}
                            onChange={(e) => handleUpdateWagonPosition(row.id, 'ramal200', e.target.value)}
                            placeholder=""
                            className={`w-full h-5 text-center bg-white/95 border ${inputFocus} font-mono font-black text-slate-900 px-1 py-0 rounded text-[11px] focus:outline-none focus:ring-1`}
                          />
                        </td>

                        {/* RAMAL 300 */}
                        <td className="py-0.5 px-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={row.ramal300 === '' || row.ramal300 === undefined ? '' : String(row.ramal300)}
                            onChange={(e) => handleUpdateWagonPosition(row.id, 'ramal300', e.target.value)}
                            placeholder=""
                            className={`w-full h-5 text-center bg-white/95 border ${inputFocus} font-mono font-black text-slate-900 px-1 py-0 rounded text-[11px] focus:outline-none focus:ring-1`}
                          />
                        </td>

                        {/* AGUARDANDO 1ª PESAGEM */}
                        <td className="py-0.5 px-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={
                              row.aguardandoPrimeiraPesagem === '' || row.aguardandoPrimeiraPesagem === undefined
                                ? ''
                                : String(row.aguardandoPrimeiraPesagem)
                            }
                            onChange={(e) =>
                              handleUpdateWagonPosition(row.id, 'aguardandoPrimeiraPesagem', e.target.value)
                            }
                            placeholder=""
                            className={`w-full h-5 text-center bg-white/95 border ${inputFocus} font-mono font-black text-slate-900 px-1 py-0 rounded text-[11px] focus:outline-none focus:ring-1`}
                          />
                        </td>

                        {/* STATUS (TOTAL AUTOMÁTICO) */}
                        <td className="py-0.5 px-1.5 text-center bg-slate-100/80">
                          <span
                            className={`inline-block min-w-[24px] px-1.5 py-0 rounded font-mono font-black text-[11px] leading-tight ${
                              rowTotal > 0
                                ? isTeg
                                  ? 'bg-orange-600 text-white shadow-2xs'
                                  : 'bg-sky-700 text-white shadow-2xs'
                                : 'text-slate-400'
                            }`}
                          >
                            {rowTotal}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {isAddingWagonClient && (
                    <tr className="bg-cyan-50/90 border-t-2 border-t-cyan-400 divide-x divide-slate-200">
                      <td className="py-1.5 px-2 text-left">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const nextTerm: TerminalUnit = newWagonClientTerminal === 'TEG' ? 'TEAG' : 'TEG';
                              setNewWagonClientTerminal(nextTerm);
                              setNewWagonClientProduct(
                                nextTerm === 'TEG' ? tegTrainProduct || 'SOJA' : teagTrainProduct || 'AÇÚCAR'
                              );
                            }}
                            className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-black uppercase text-white shrink-0 cursor-pointer transition-colors ${
                              newWagonClientTerminal === 'TEG'
                                ? 'bg-orange-600 hover:bg-orange-500'
                                : 'bg-sky-700 hover:bg-sky-600'
                            }`}
                            title="Clique para alternar entre TEG e TEAG"
                          >
                            {newWagonClientTerminal}
                          </button>
                          <input
                            type="text"
                            autoFocus
                            value={newWagonClientName}
                            onChange={(e) => setNewWagonClientName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleConfirmAddWagonClient();
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                setIsAddingWagonClient(false);
                                setNewWagonClientName('');
                              }
                            }}
                            placeholder="NOVO CLIENTE..."
                            className="w-full min-w-0 bg-white border border-cyan-500 rounded px-1.5 py-0.5 font-mono text-[11px] font-black uppercase text-slate-900 focus:outline-none focus:ring-1 focus:ring-cyan-400"
                          />
                        </div>
                      </td>
                      <td className="py-1.5 px-1.5 text-center">
                        <select
                          value={newWagonClientProduct}
                          onChange={(e) => setNewWagonClientProduct(e.target.value)}
                          className="w-full bg-white border border-cyan-300 text-slate-900 font-mono text-[10px] font-black px-1 py-0.5 rounded focus:outline-none cursor-pointer text-center uppercase"
                        >
                          {newWagonClientTerminal === 'TEG' ? (
                            <>
                              <option value="SOJA">SOJA</option>
                              <option value="MILHO">MILHO</option>
                            </>
                          ) : (
                            <>
                              <option value="AÇÚCAR">AÇÚCAR</option>
                              <option value="SOJA">SOJA</option>
                              <option value="MILHO">MILHO</option>
                            </>
                          )}
                        </select>
                      </td>
                      <td colSpan={5} className="py-1.5 px-2 text-left">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleConfirmAddWagonClient}
                            disabled={!newWagonClientName.trim()}
                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-mono text-[10px] font-black uppercase flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Check className="w-3 h-3" />
                            <span>ADICIONAR</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsAddingWagonClient(false);
                              setNewWagonClientName('');
                            }}
                            className="px-2 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-700 font-mono text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <X className="w-3 h-3" />
                            <span>CANCELAR</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 3: PARTE FERROVIÁRIA (CONTAINERS TEG & TEAG SEPARADOS) */}
          {(() => {
            const tegDescargaSummary = getTerminalDescargaSummary('TEG', railwayRows, trains);
            const teagDescargaSummary = getTerminalDescargaSummary('TEAG', railwayRows, trains);

            return (
              <div className="space-y-3">
                {aceiteWarningMsg && (
                  <div className="bg-amber-50 border-2 border-amber-500 text-amber-950 font-bold px-3.5 py-2.5 rounded-lg text-xs flex items-center justify-between shadow-md animate-fadeIn">
                    <div className="flex items-center gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="font-sans leading-snug">{aceiteWarningMsg}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAceiteWarningMsg(null)}
                      className="text-amber-800 hover:text-amber-950 p-1 rounded hover:bg-amber-100 cursor-pointer transition-colors"
                      title="Fechar aviso"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white px-3.5 py-2 font-mono text-xs font-black uppercase flex flex-wrap items-center justify-between gap-2 rounded-t border-b-2 border-sky-500 border-l-4 border-l-sky-400 shadow-xs tracking-wide">
                  <div className="flex items-center gap-2">
                    <Train className="w-4 h-4 text-sky-400" />
                    <span>FERROVIÁRIO</span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {(acceptedTrains.length > 0 || acceptanceLots.length > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          setHasOpenedAcceptanceModal(true);
                          setIsAcceptanceModalOpen(true);
                        }}
                        className={`px-2.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white font-mono font-bold text-[10px] rounded uppercase tracking-wide transition-colors cursor-pointer border border-emerald-400 inline-flex items-center justify-center gap-1 shadow-xs${
                          !hasOpenedAcceptanceModal ? ' animate-subtle-emerald-pulse' : ''
                        }`}
                      >
                        DETALHAMENTO DE ACEITE
                      </button>
                    )}
                  </div>
                </div>

                {/* CONTAINER 1: TEG (LARANJA) */}
                <div className="bg-white border-2 border-orange-400 rounded shadow-xs overflow-hidden">
                  <div className="bg-orange-600 text-white px-3 py-1.5 font-mono text-xs font-black uppercase flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse"></span>
                      <span>TRENS TEG</span>
                      <div className={`px-2 py-0.5 rounded border text-[10px] font-mono font-black uppercase flex items-center gap-1 shadow-2xs ${
                        tegDescargaSummary.isZero ? 'bg-orange-950 text-orange-200 border-orange-400' : 'bg-orange-500 text-white border-orange-300'
                      }`}>
                        <span>DESCARGA:</span>
                        <span>{tegDescargaSummary.text}</span>
                      </div>
                    </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-orange-100 font-bold uppercase">PRODUTO:</span>
                    <select
                      value={tegTrainProduct}
                      onChange={(e) => {
                        const newVal = e.target.value as 'SOJA' | 'MILHO';
                        if (newVal === tegTrainProduct) return;
                        setPendingProductChange({
                          terminal: 'TEG',
                          newProduct: newVal,
                          oldProduct: tegTrainProduct,
                        });
                      }}
                      className="bg-orange-800 text-white font-mono text-[11px] font-black px-2 py-0.5 rounded border border-orange-400 focus:outline-none cursor-pointer uppercase"
                    >
                      <option value="SOJA">SOJA</option>
                      <option value="MILHO">MILHO</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddRailwayRow('TEG')}
                    className="px-2.5 py-1 bg-white hover:bg-orange-50 text-orange-700 rounded font-bold text-xs flex items-center gap-1 transition-all cursor-pointer shadow-xs font-mono"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    <span>TREM TEG</span>
                  </button>
                </div>
              </div>

              <div className="p-2 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-sans border border-slate-300 table-fixed min-w-[1120px]">
                  <colgroup>
                    <col className="w-[11%]" />
                    <col className="w-[7%]" />
                    <col className="w-[7%]" />
                    <col className="w-[7%]" />
                    <col className="w-[10%]" />
                    <col className="w-[6%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col />
                    <col className="w-[28px]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-orange-100/70 text-orange-950 font-mono text-[10px] uppercase border-b border-orange-300 divide-x divide-orange-200">
                      <th className="p-1.5 font-black text-center">Dt-Hr Link</th>
                      <th className="p-1.5 font-black text-center">Prefixo</th>
                      <th className="p-1.5 font-black text-center">QTD Vagões</th>
                      <th className="p-1.5 font-black text-center">Ferrovia</th>
                      <th className="p-1.5 font-black text-center">Status</th>
                      <th className="p-1.5 font-black text-center">Encoste</th>
                      <th className="p-1.5 font-black text-center">Conferência</th>
                      <th className="p-1.5 font-black text-center">Digitação</th>
                      <th className="p-1.5 font-black text-center">Confronto</th>
                      <th className="p-1.5 font-black text-center" title="Comparativos são formalizados na página 'Gestão Ferroviária'">COMPARATIVO</th>
                      <th colSpan={2} className="p-1.5 font-black text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <span>Cliente</span>
                          <button
                            type="button"
                            onClick={() => handleOpenClientManager('TEG')}
                            title="Fonte de Dados: Gerenciar clientes (adicionar/remover)"
                            className="p-1 rounded bg-orange-200/80 hover:bg-orange-300 text-orange-950 transition-colors cursor-pointer shadow-2xs flex items-center justify-center active:scale-95"
                          >
                            <Database className="w-3 h-3" />
                          </button>
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300">
                    {railwayRows.filter((r) => r.terminalUnit === 'TEG').length === 0 ? (
                      <tr>
                        <td colSpan={12} className="p-3 text-center text-slate-500 italic">
                          Nenhum trem registrado para o Terminal TEG.
                        </td>
                      </tr>
                    ) : (
                      railwayRows
                        .filter((r) => r.terminalUnit === 'TEG')
                        .map((row) => {
                          const wagonsState = getWagonsColumnState(row);
                          const showCoreValidation = draftSaveAttempted || submitAttempted;
                          const isDocArrivalMissing =
                            submitAttempted && !(row.docArrivalTime && row.docArrivalTime.trim());
                          const isPrefixMissing =
                            showCoreValidation && !(row.trainCode && row.trainCode.trim());
                          const isWagonsMissing =
                            showCoreValidation &&
                            !wagonsState.isLocked &&
                            !(Number(row.wagonsCount || 0) > 0);
                          const isRailroadMissing =
                            showCoreValidation && !(row.railroad && row.railroad.trim());
                          const isDockingTimeMissing =
                            submitAttempted &&
                            row.docStatus !== 'ACEITE' &&
                            !(row.dockingTime && row.dockingTime.trim());
                          const isClientMissing =
                            submitAttempted && !(row.client && row.client.trim());
                          return (
                          <tr key={row.id} className="divide-x divide-slate-300 hover:bg-orange-50/40 transition-colors">
                            {/* Data-Hora Doc Chegou */}
                            <td className="p-1">
                              <input
                                type="text"
                                required
                                value={row.docArrivalTime || ''}
                                onChange={(e) => handleUpdateRow(row.id, 'docArrivalTime', formatDateTimeBR(e.target.value))}
                                placeholder="DD/MM/AAAA HH:MM"
                                maxLength={16}
                                title={isDocArrivalMissing ? 'Campo obrigatório pendente' : undefined}
                                className={`w-full font-mono text-[11px] px-1.5 py-1 rounded focus:outline-none font-medium text-center ${
                                  isDocArrivalMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 placeholder-red-400 focus:border-red-600'
                                    : 'bg-white border border-slate-200 text-slate-900 focus:border-slate-400'
                                }`}
                              />
                            </td>

                            {/* Prefixo Trem */}
                            <td className="p-1">
                              <input
                                type="text"
                                required
                                value={row.trainCode || ''}
                                onChange={(e) => handleUpdateRow(row.id, 'trainCode', e.target.value.toUpperCase())}
                                placeholder={isPrefixMissing ? 'Obrigatório' : ''}
                                title={isPrefixMissing ? 'Obrigatório preencher o prefixo' : undefined}
                                className={`w-full font-mono font-black px-1.5 py-1 rounded text-center text-xs focus:outline-none uppercase ${
                                  isPrefixMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 placeholder-red-500 focus:border-red-600'
                                    : 'bg-amber-50/80 border border-amber-300 text-slate-900'
                                }`}
                              />
                              {isPrefixMissing && (
                                <span className="block text-[9px] font-bold text-red-600 leading-tight mt-0.5 text-center">
                                  Obrigatório preencher
                                </span>
                              )}
                            </td>

                            {/* QTD Vagões */}
                            <td className="p-1 relative" title={wagonsState.isLocked ? wagonsState.lockMessage : isWagonsMissing ? 'Obrigatório preencher a quantidade de vagões' : 'Quantidade de vagões'}>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={wagonsState.displayCount}
                                readOnly={wagonsState.isLocked}
                                disabled={wagonsState.isLocked}
                                onChange={(e) => {
                                  if (wagonsState.isLocked) return;
                                  handleUpdateRow(row.id, 'wagonsCount', e.target.value.replace(/\D/g, ''));
                                }}
                                placeholder={isWagonsMissing ? 'Obrigatório' : ''}
                                maxLength={4}
                                title={wagonsState.isLocked ? wagonsState.lockMessage : isWagonsMissing ? 'Obrigatório preencher a quantidade de vagões' : 'Quantidade de vagões'}
                                className={`w-full font-mono text-xs px-1.5 py-1 rounded focus:outline-none text-center font-black ${
                                  wagonsState.isLocked
                                    ? 'bg-slate-200/80 border border-slate-300 text-slate-700 pl-5 cursor-not-allowed'
                                    : isWagonsMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 placeholder-red-500 focus:border-red-600'
                                    : 'bg-white border border-slate-200 text-slate-900 focus:border-orange-500'
                                }`}
                              />
                              {wagonsState.isLocked && (
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  onClick={() => showToast(wagonsState.lockMessage, 'info')}
                                  title={wagonsState.lockMessage}
                                  className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 cursor-pointer p-0.5 rounded hover:bg-black/10 transition-colors"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                </button>
                              )}
                              {isWagonsMissing && (
                                <span className="block text-[9px] font-bold text-red-600 leading-tight mt-0.5 text-center">
                                  Obrigatório preencher
                                </span>
                              )}
                            </td>

                            {/* Ferrovia */}
                            <td className="p-1">
                              <select
                                value={row.railroad || ''}
                                onChange={(e) => handleUpdateRow(row.id, 'railroad', e.target.value.toUpperCase())}
                                title={isRailroadMissing ? 'Obrigatório selecionar a ferrovia' : undefined}
                                className={`w-full font-mono font-bold text-[11px] px-1 py-1 rounded focus:outline-none uppercase cursor-pointer text-center ${
                                  isRailroadMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 focus:border-red-600'
                                    : 'bg-white border border-slate-200 text-slate-900'
                                }`}
                              >
                                <option value="">SELECIONE...</option>
                                <option value="RUMO">RUMO</option>
                                <option value="VLI">VLI</option>
                                <option value="MRS">MRS</option>
                                {row.railroad &&
                                  !['RUMO', 'VLI', 'MRS'].includes(row.railroad.toUpperCase()) && (
                                    <option value={row.railroad.toUpperCase()}>{row.railroad.toUpperCase()}</option>
                                  )}
                              </select>
                              {isRailroadMissing && (
                                <span className="block text-[9px] font-bold text-red-600 leading-tight mt-0.5 text-center">
                                  Obrigatório selecionar
                                </span>
                              )}
                            </td>

                            {/* Status Documentação */}
                            <td className="p-1 relative">
                              <select
                                value={row.docStatus || 'S/DOC'}
                                onChange={(e) => {
                                  const selected = e.target.value as DocStatusShift;
                                  const current = row.docStatus || 'S/DOC';
                                  if (current !== 'ACEITE' && selected === 'ACEITE') {
                                    triggerAceiteWarning();
                                    e.target.value = current;
                                    return;
                                  }
                                  if (current === 'ACEITE' && selected !== 'ACEITE') {
                                    triggerAceiteWarning();
                                    e.target.value = 'ACEITE';
                                    return;
                                  }
                                  handleUpdateRow(row.id, 'docStatus', selected);
                                }}
                                className={`w-full font-bold px-1.5 py-1 rounded text-xs focus:outline-none text-center cursor-pointer ${
                                  row.docStatus === 'ACEITE'
                                    ? 'bg-emerald-100 text-emerald-900 border border-emerald-400 pl-5'
                                    : row.docStatus === 'ANTECIPAÇÃO'
                                    ? 'bg-amber-100 text-amber-900 border border-amber-400'
                                    : 'bg-red-100 text-red-900 border border-red-300'
                                }`}
                                title={
                                  row.docStatus === 'ACEITE'
                                    ? "Status ACEITE gerenciado pelo Gestão Ferroviária (botão REGISTRAR ENCOSTE)"
                                    : "Status de Documentação"
                                }
                              >
                                <option value="S/DOC">S/DOC</option>
                                <option value="ANTECIPAÇÃO">ANTECIPAÇÃO</option>
                                <option value="ACEITE">ACEITE</option>
                              </select>
                              {row.docStatus === 'ACEITE' && (
                                <div
                                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-800 pointer-events-none"
                                  title="Status ACEITE controlado pelo Gestão Ferroviária"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                </div>
                              )}
                            </td>

                            {/* Horário de Encoste */}
                            <td className="p-1 relative">
                              <input
                                type="text"
                                value={row.dockingTime || ''}
                                readOnly={row.docStatus === 'ACEITE'}
                                disabled={row.docStatus === 'ACEITE'}
                                onChange={(e) => {
                                  if (row.docStatus === 'ACEITE') return;
                                  handleUpdateRow(row.id, 'dockingTime', formatDockingTimeInput(e.target.value));
                                }}
                                onBlur={(e) => {
                                  if (row.docStatus === 'ACEITE') return;
                                  handleUpdateRow(row.id, 'dockingTime', normalizeDockingTimeInput(e.target.value));
                                }}
                                placeholder="HH:MM"
                                maxLength={12}
                                inputMode="text"
                                title={
                                  row.docStatus === 'ACEITE'
                                    ? 'Horário de aceite bloqueado no Relatório de Turno. Para alterar, edite diretamente no Comparativo.'
                                    : 'Previsão de encoste (HH:MM ou digite S/H)'
                                }
                                className={`w-full font-mono text-[11px] px-1.5 py-1 rounded focus:outline-none text-center font-bold ${
                                  row.docStatus === 'ACEITE'
                                    ? 'bg-emerald-50/80 border border-emerald-300 text-emerald-950 pl-5 cursor-not-allowed'
                                    : isDockingTimeMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 placeholder-red-400 focus:border-red-600'
                                    : 'bg-white border border-slate-200 text-slate-900'
                                }`}
                              />
                              {row.docStatus === 'ACEITE' && (
                                <div
                                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-800 pointer-events-none"
                                  title="Horário de aceite editável apenas no Comparativo"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                </div>
                              )}
                            </td>

                            {/* Conferência */}
                            <td className="p-1">
                              <select
                                value={row.conferenceStatus || 'NÃO REALIZADA'}
                                onChange={(e) => handleUpdateRow(row.id, 'conferenceStatus', e.target.value as StatusSimNao)}
                                className={`w-full font-bold text-[11px] px-1 py-1 rounded focus:outline-none cursor-pointer text-center ${getStatusSelectClass(row.conferenceStatus)}`}
                              >
                                <option value="REALIZADA">REALIZADA</option>
                                <option value="EM ANDAMENTO">EM ANDAMENTO</option>
                                <option value="NÃO REALIZADA">NÃO REALIZADA</option>
                              </select>
                            </td>

                            {/* Digitação */}
                            <td className="p-1">
                              <select
                                value={row.typingStatus || 'NÃO REALIZADA'}
                                onChange={(e) => handleUpdateRow(row.id, 'typingStatus', e.target.value as StatusSimNao)}
                                className={`w-full font-bold text-[11px] px-1 py-1 rounded focus:outline-none cursor-pointer text-center ${getStatusSelectClass(row.typingStatus)}`}
                              >
                                <option value="REALIZADA">REALIZADA</option>
                                <option value="EM ANDAMENTO">EM ANDAMENTO</option>
                                <option value="NÃO REALIZADA">NÃO REALIZADA</option>
                              </select>
                            </td>

                            {/* Confronto */}
                            <td className="p-1">
                              <select
                                value={row.confrontationStatus || 'NÃO REALIZADA'}
                                onChange={(e) => handleUpdateRow(row.id, 'confrontationStatus', e.target.value as StatusSimNao)}
                                className={`w-full font-bold text-[11px] px-1 py-1 rounded focus:outline-none cursor-pointer text-center ${getStatusSelectClass(row.confrontationStatus)}`}
                              >
                                <option value="REALIZADA">REALIZADA</option>
                                <option value="EM ANDAMENTO">EM ANDAMENTO</option>
                                <option value="NÃO REALIZADA">NÃO REALIZADA</option>
                              </select>
                            </td>

                            {/* COMPARATIVO */}
                            <td className="p-1 relative group" title="Comparativos são formalizados na página 'Gestão Ferroviária'">
                              {(() => {
                                const effComp = getEffectiveComparativoStatus(row);
                                return (
                                  <>
                                    <select
                                      disabled
                                      value={effComp}
                                      title="Comparativos são formalizados na página 'Gestão Ferroviária'"
                                      className={`w-full font-bold text-[11px] pl-5 pr-1 py-1 rounded cursor-not-allowed text-center opacity-95 select-none appearance-none ${getStatusSelectClass(effComp)}`}
                                    >
                                      <option value="REALIZADA">REALIZADA</option>
                                      <option value="EM ANDAMENTO">EM ANDAMENTO</option>
                                      <option value="NÃO REALIZADA">NÃO REALIZADA</option>
                                    </select>
                                    <button
                                      type="button"
                                      tabIndex={-1}
                                      onClick={() => showToast("Comparativos são formalizados na página 'Gestão Ferroviária'", 'info')}
                                      title="Comparativos são formalizados na página 'Gestão Ferroviária'"
                                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-900 cursor-pointer p-0.5 rounded hover:bg-black/10 transition-colors"
                                    >
                                      <Lock className="w-2.5 h-2.5" />
                                    </button>
                                  </>
                                );
                              })()}
                            </td>

                            {/* Cliente do Trem */}
                            <td className="p-1">
                              <select
                                value={row.client || ''}
                                onChange={(e) => handleUpdateRow(row.id, 'client', e.target.value)}
                                title={isClientMissing ? 'Campo obrigatório pendente' : undefined}
                                className={`w-full font-bold px-1.5 py-1 rounded focus:outline-none uppercase text-xs cursor-pointer ${
                                  isClientMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 focus:border-red-600'
                                    : 'bg-white border border-slate-200 text-slate-900'
                                }`}
                              >
                                <option value="">SELECIONE...</option>
                                {(clientOptions?.TEG || []).map((client) => (
                                  <option key={client} value={client}>
                                    {client}
                                  </option>
                                ))}
                                {row.client && !(clientOptions?.TEG || []).includes(row.client) && (
                                  <option value={row.client}>{row.client}</option>
                                )}
                              </select>
                            </td>

                            {/* Remove Action */}
                            <td className="p-0.5 text-center w-[28px] max-w-[28px]">
                              {isRowInheritedFromPreviousReport(row) ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    showToast(
                                      'Trem iniciado em relatório anterior. Para excluí-lo, exclua o relatório de turno que o originou.',
                                      'warning'
                                    )
                                  }
                                  title="Trem iniciado em relatório anterior. Para removê-lo da Gestão Ferroviária, exclua o relatório de turno que o originou."
                                  className="p-1 text-slate-400 hover:text-slate-600 rounded transition-colors cursor-not-allowed mx-auto flex items-center justify-center"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <DeleteConfirmButton onDelete={() => handleRemoveRailwayRow(row.id)} />
                              )}
                            </td>
                          </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* CONTAINER 2: TEAG (AZUL) */}
            <div className="bg-white border-2 border-sky-400 rounded shadow-xs overflow-hidden">
              <div className="bg-sky-600 text-white px-3 py-1.5 font-mono text-xs font-black uppercase flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse"></span>
                  <span>TRENS TEAG</span>
                  <div className={`px-2 py-0.5 rounded border text-[10px] font-mono font-black uppercase flex items-center gap-1 shadow-2xs ${
                    teagDescargaSummary.isZero ? 'bg-sky-950 text-sky-200 border-sky-400' : 'bg-sky-500 text-white border-sky-300'
                  }`}>
                    <span>DESCARGA:</span>
                    <span>{teagDescargaSummary.text}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-sky-100 font-bold uppercase">PRODUTO:</span>
                    <select
                      value={teagTrainProduct}
                      onChange={(e) => {
                        const newVal = e.target.value as 'SOJA' | 'MILHO' | 'AÇÚCAR';
                        if (newVal === teagTrainProduct) return;
                        setPendingProductChange({
                          terminal: 'TEAG',
                          newProduct: newVal,
                          oldProduct: teagTrainProduct,
                        });
                      }}
                      className="bg-sky-900 text-white font-mono text-[11px] font-black px-2 py-0.5 rounded border border-sky-400 focus:outline-none cursor-pointer uppercase"
                    >
                      <option value="AÇÚCAR">AÇÚCAR</option>
                      <option value="SOJA">SOJA</option>
                      <option value="MILHO">MILHO</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddRailwayRow('TEAG')}
                    className="px-2.5 py-1 bg-white hover:bg-sky-50 text-sky-700 rounded font-bold text-xs flex items-center gap-1 transition-all cursor-pointer shadow-xs font-mono"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    <span>TREM TEAG</span>
                  </button>
                </div>
              </div>

              <div className="p-2 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-sans border border-slate-300 table-fixed min-w-[1120px]">
                  <colgroup>
                    <col className="w-[11%]" />
                    <col className="w-[7%]" />
                    <col className="w-[7%]" />
                    <col className="w-[7%]" />
                    <col className="w-[10%]" />
                    <col className="w-[6%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col />
                    <col className="w-[28px]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-sky-100/70 text-sky-950 font-mono text-[10px] uppercase border-b border-sky-300 divide-x divide-sky-200">
                      <th className="p-1.5 font-black text-center">Dt-Hr Link</th>
                      <th className="p-1.5 font-black text-center">Prefixo</th>
                      <th className="p-1.5 font-black text-center">QTD Vagões</th>
                      <th className="p-1.5 font-black text-center">Ferrovia</th>
                      <th className="p-1.5 font-black text-center">Status</th>
                      <th className="p-1.5 font-black text-center">Encoste</th>
                      <th className="p-1.5 font-black text-center">Conferência</th>
                      <th className="p-1.5 font-black text-center">Digitação</th>
                      <th className="p-1.5 font-black text-center">Confronto</th>
                      <th className="p-1.5 font-black text-center" title="Comparativos são formalizados na página 'Gestão Ferroviária'">COMPARATIVO</th>
                      <th colSpan={2} className="p-1.5 font-black text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <span>Cliente</span>
                          <button
                            type="button"
                            onClick={() => handleOpenClientManager('TEAG')}
                            title="Fonte de Dados: Gerenciar clientes (adicionar/remover)"
                            className="p-1 rounded bg-sky-200/80 hover:bg-sky-300 text-sky-950 transition-colors cursor-pointer shadow-2xs flex items-center justify-center active:scale-95"
                          >
                            <Database className="w-3 h-3" />
                          </button>
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300">
                    {railwayRows.filter((r) => r.terminalUnit === 'TEAG').length === 0 ? (
                      <tr>
                        <td colSpan={12} className="p-3 text-center text-slate-500 italic">
                          Nenhum trem registrado para o Terminal TEAG.
                        </td>
                      </tr>
                    ) : (
                      railwayRows
                        .filter((r) => r.terminalUnit === 'TEAG')
                        .map((row) => {
                          const wagonsState = getWagonsColumnState(row);
                          const showCoreValidation = draftSaveAttempted || submitAttempted;
                          const isDocArrivalMissing =
                            submitAttempted && !(row.docArrivalTime && row.docArrivalTime.trim());
                          const isPrefixMissing =
                            showCoreValidation && !(row.trainCode && row.trainCode.trim());
                          const isWagonsMissing =
                            showCoreValidation &&
                            !wagonsState.isLocked &&
                            !(Number(row.wagonsCount || 0) > 0);
                          const isRailroadMissing =
                            showCoreValidation && !(row.railroad && row.railroad.trim());
                          const isDockingTimeMissing =
                            submitAttempted &&
                            row.docStatus !== 'ACEITE' &&
                            !(row.dockingTime && row.dockingTime.trim());
                          const isClientMissing =
                            submitAttempted && !(row.client && row.client.trim());
                          return (
                          <tr key={row.id} className="divide-x divide-slate-300 hover:bg-sky-50/40 transition-colors">
                            {/* Data-Hora Doc Chegou */}
                            <td className="p-1">
                              <input
                                type="text"
                                required
                                value={row.docArrivalTime || ''}
                                onChange={(e) => handleUpdateRow(row.id, 'docArrivalTime', formatDateTimeBR(e.target.value))}
                                placeholder="DD/MM/AAAA HH:MM"
                                maxLength={16}
                                title={isDocArrivalMissing ? 'Campo obrigatório pendente' : undefined}
                                className={`w-full font-mono text-[11px] px-1.5 py-1 rounded focus:outline-none font-medium text-center ${
                                  isDocArrivalMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 placeholder-red-400 focus:border-red-600'
                                    : 'bg-white border border-slate-200 text-slate-900 focus:border-slate-400'
                                }`}
                              />
                            </td>

                            {/* Prefixo Trem */}
                            <td className="p-1">
                              <input
                                type="text"
                                required
                                value={row.trainCode || ''}
                                onChange={(e) => handleUpdateRow(row.id, 'trainCode', e.target.value.toUpperCase())}
                                placeholder={isPrefixMissing ? 'Obrigatório' : ''}
                                title={isPrefixMissing ? 'Obrigatório preencher o prefixo' : undefined}
                                className={`w-full font-mono font-black px-1.5 py-1 rounded text-center text-xs focus:outline-none uppercase ${
                                  isPrefixMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 placeholder-red-500 focus:border-red-600'
                                    : 'bg-amber-50/80 border border-amber-300 text-slate-900'
                                }`}
                              />
                              {isPrefixMissing && (
                                <span className="block text-[9px] font-bold text-red-600 leading-tight mt-0.5 text-center">
                                  Obrigatório preencher
                                </span>
                              )}
                            </td>

                            {/* QTD Vagões */}
                            <td className="p-1 relative" title={wagonsState.isLocked ? wagonsState.lockMessage : isWagonsMissing ? 'Obrigatório preencher a quantidade de vagões' : 'Quantidade de vagões'}>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={wagonsState.displayCount}
                                readOnly={wagonsState.isLocked}
                                disabled={wagonsState.isLocked}
                                onChange={(e) => {
                                  if (wagonsState.isLocked) return;
                                  handleUpdateRow(row.id, 'wagonsCount', e.target.value.replace(/\D/g, ''));
                                }}
                                placeholder={isWagonsMissing ? 'Obrigatório' : ''}
                                maxLength={4}
                                title={wagonsState.isLocked ? wagonsState.lockMessage : isWagonsMissing ? 'Obrigatório preencher a quantidade de vagões' : 'Quantidade de vagões'}
                                className={`w-full font-mono text-xs px-1.5 py-1 rounded focus:outline-none text-center font-black ${
                                  wagonsState.isLocked
                                    ? 'bg-slate-200/80 border border-slate-300 text-slate-700 pl-5 cursor-not-allowed'
                                    : isWagonsMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 placeholder-red-500 focus:border-red-600'
                                    : 'bg-white border border-slate-200 text-slate-900 focus:border-sky-500'
                                }`}
                              />
                              {wagonsState.isLocked && (
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  onClick={() => showToast(wagonsState.lockMessage, 'info')}
                                  title={wagonsState.lockMessage}
                                  className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 cursor-pointer p-0.5 rounded hover:bg-black/10 transition-colors"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                </button>
                              )}
                              {isWagonsMissing && (
                                <span className="block text-[9px] font-bold text-red-600 leading-tight mt-0.5 text-center">
                                  Obrigatório preencher
                                </span>
                              )}
                            </td>

                            {/* Ferrovia */}
                            <td className="p-1">
                              <select
                                value={row.railroad || ''}
                                onChange={(e) => handleUpdateRow(row.id, 'railroad', e.target.value.toUpperCase())}
                                title={isRailroadMissing ? 'Obrigatório selecionar a ferrovia' : undefined}
                                className={`w-full font-mono font-bold text-[11px] px-1 py-1 rounded focus:outline-none uppercase cursor-pointer text-center ${
                                  isRailroadMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 focus:border-red-600'
                                    : 'bg-white border border-slate-200 text-slate-900'
                                }`}
                              >
                                <option value="">SELECIONE...</option>
                                <option value="RUMO">RUMO</option>
                                <option value="VLI">VLI</option>
                                <option value="MRS">MRS</option>
                                {row.railroad &&
                                  !['RUMO', 'VLI', 'MRS'].includes(row.railroad.toUpperCase()) && (
                                    <option value={row.railroad.toUpperCase()}>{row.railroad.toUpperCase()}</option>
                                  )}
                              </select>
                              {isRailroadMissing && (
                                <span className="block text-[9px] font-bold text-red-600 leading-tight mt-0.5 text-center">
                                  Obrigatório selecionar
                                </span>
                              )}
                            </td>

                            {/* Status Documentação */}
                            <td className="p-1 relative">
                              <select
                                value={row.docStatus || 'S/DOC'}
                                onChange={(e) => {
                                  const selected = e.target.value as DocStatusShift;
                                  const current = row.docStatus || 'S/DOC';
                                  if (current !== 'ACEITE' && selected === 'ACEITE') {
                                    triggerAceiteWarning();
                                    e.target.value = current;
                                    return;
                                  }
                                  if (current === 'ACEITE' && selected !== 'ACEITE') {
                                    triggerAceiteWarning();
                                    e.target.value = 'ACEITE';
                                    return;
                                  }
                                  handleUpdateRow(row.id, 'docStatus', selected);
                                }}
                                className={`w-full font-bold px-1.5 py-1 rounded text-xs focus:outline-none text-center cursor-pointer ${
                                  row.docStatus === 'ACEITE'
                                    ? 'bg-emerald-100 text-emerald-900 border border-emerald-400 pl-5'
                                    : row.docStatus === 'ANTECIPAÇÃO'
                                    ? 'bg-amber-100 text-amber-900 border border-amber-400'
                                    : 'bg-red-100 text-red-900 border border-red-300'
                                }`}
                                title={
                                  row.docStatus === 'ACEITE'
                                    ? "Status ACEITE gerenciado pelo Gestão Ferroviária (botão REGISTRAR ENCOSTE)"
                                    : "Status de Documentação"
                                }
                              >
                                <option value="S/DOC">S/DOC</option>
                                <option value="ANTECIPAÇÃO">ANTECIPAÇÃO</option>
                                <option value="ACEITE">ACEITE</option>
                              </select>
                              {row.docStatus === 'ACEITE' && (
                                <div
                                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-800 pointer-events-none"
                                  title="Status ACEITE controlado pelo Gestão Ferroviária"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                </div>
                              )}
                            </td>

                            {/* Horário de Encoste */}
                            <td className="p-1 relative">
                              <input
                                type="text"
                                value={row.dockingTime || ''}
                                readOnly={row.docStatus === 'ACEITE'}
                                disabled={row.docStatus === 'ACEITE'}
                                onChange={(e) => {
                                  if (row.docStatus === 'ACEITE') return;
                                  handleUpdateRow(row.id, 'dockingTime', formatDockingTimeInput(e.target.value));
                                }}
                                onBlur={(e) => {
                                  if (row.docStatus === 'ACEITE') return;
                                  handleUpdateRow(row.id, 'dockingTime', normalizeDockingTimeInput(e.target.value));
                                }}
                                placeholder="HH:MM"
                                maxLength={12}
                                inputMode="text"
                                title={
                                  row.docStatus === 'ACEITE'
                                    ? 'Horário de aceite bloqueado no Relatório de Turno. Para alterar, edite diretamente no Comparativo.'
                                    : 'Previsão de encoste (HH:MM ou digite SEM / S/H para Sem Horário)'
                                }
                                className={`w-full font-mono text-[11px] px-1.5 py-1 rounded focus:outline-none text-center font-bold ${
                                  row.docStatus === 'ACEITE'
                                    ? 'bg-emerald-50/80 border border-emerald-300 text-emerald-950 pl-5 cursor-not-allowed'
                                    : isDockingTimeMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 placeholder-red-400 focus:border-red-600'
                                    : 'bg-white border border-slate-200 text-slate-900'
                                }`}
                              />
                              {row.docStatus === 'ACEITE' && (
                                <div
                                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-800 pointer-events-none"
                                  title="Horário de aceite editável apenas no Comparativo"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                </div>
                              )}
                            </td>

                            {/* Conferência */}
                            <td className="p-1">
                              <select
                                value={row.conferenceStatus || 'NÃO REALIZADA'}
                                onChange={(e) => handleUpdateRow(row.id, 'conferenceStatus', e.target.value as StatusSimNao)}
                                className={`w-full font-bold text-[11px] px-1 py-1 rounded focus:outline-none cursor-pointer text-center ${getStatusSelectClass(row.conferenceStatus)}`}
                              >
                                <option value="REALIZADA">REALIZADA</option>
                                <option value="EM ANDAMENTO">EM ANDAMENTO</option>
                                <option value="NÃO REALIZADA">NÃO REALIZADA</option>
                              </select>
                            </td>

                            {/* Digitação */}
                            <td className="p-1">
                              <select
                                value={row.typingStatus || 'NÃO REALIZADA'}
                                onChange={(e) => handleUpdateRow(row.id, 'typingStatus', e.target.value as StatusSimNao)}
                                className={`w-full font-bold text-[11px] px-1 py-1 rounded focus:outline-none cursor-pointer text-center ${getStatusSelectClass(row.typingStatus)}`}
                              >
                                <option value="REALIZADA">REALIZADA</option>
                                <option value="EM ANDAMENTO">EM ANDAMENTO</option>
                                <option value="NÃO REALIZADA">NÃO REALIZADA</option>
                              </select>
                            </td>

                            {/* Confronto */}
                            <td className="p-1">
                              <select
                                value={row.confrontationStatus || 'NÃO REALIZADA'}
                                onChange={(e) => handleUpdateRow(row.id, 'confrontationStatus', e.target.value as StatusSimNao)}
                                className={`w-full font-bold text-[11px] px-1 py-1 rounded focus:outline-none cursor-pointer text-center ${getStatusSelectClass(row.confrontationStatus)}`}
                              >
                                <option value="REALIZADA">REALIZADA</option>
                                <option value="EM ANDAMENTO">EM ANDAMENTO</option>
                                <option value="NÃO REALIZADA">NÃO REALIZADA</option>
                              </select>
                            </td>

                            {/* COMPARATIVO */}
                            <td className="p-1 relative group" title="Comparativos são formalizados na página 'Gestão Ferroviária'">
                              {(() => {
                                const effComp = getEffectiveComparativoStatus(row);
                                return (
                                  <>
                                    <select
                                      disabled
                                      value={effComp}
                                      title="Comparativos são formalizados na página 'Gestão Ferroviária'"
                                      className={`w-full font-bold text-[11px] pl-5 pr-1 py-1 rounded cursor-not-allowed text-center opacity-95 select-none appearance-none ${getStatusSelectClass(effComp)}`}
                                    >
                                      <option value="REALIZADA">REALIZADA</option>
                                      <option value="EM ANDAMENTO">EM ANDAMENTO</option>
                                      <option value="NÃO REALIZADA">NÃO REALIZADA</option>
                                    </select>
                                    <button
                                      type="button"
                                      tabIndex={-1}
                                      onClick={() => showToast("Comparativos são formalizados na página 'Gestão Ferroviária'", 'info')}
                                      title="Comparativos são formalizados na página 'Gestão Ferroviária'"
                                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-900 cursor-pointer p-0.5 rounded hover:bg-black/10 transition-colors"
                                    >
                                      <Lock className="w-2.5 h-2.5" />
                                    </button>
                                  </>
                                );
                              })()}
                            </td>

                            {/* Cliente do Trem */}
                            <td className="p-1">
                              <select
                                value={row.client || ''}
                                onChange={(e) => handleUpdateRow(row.id, 'client', e.target.value)}
                                title={isClientMissing ? 'Campo obrigatório pendente' : undefined}
                                className={`w-full font-bold px-1.5 py-1 rounded focus:outline-none uppercase text-xs cursor-pointer ${
                                  isClientMissing
                                    ? 'bg-red-50 border-2 border-red-500 text-red-900 focus:border-red-600'
                                    : 'bg-white border border-slate-200 text-slate-900'
                                }`}
                              >
                                <option value="">SELECIONE...</option>
                                {(clientOptions?.TEAG || []).map((client) => (
                                  <option key={client} value={client}>
                                    {client}
                                  </option>
                                ))}
                                {row.client && !(clientOptions?.TEAG || []).includes(row.client) && (
                                  <option value={row.client}>{row.client}</option>
                                )}
                              </select>
                            </td>

                            {/* Remove Action */}
                            <td className="p-0.5 text-center w-[28px] max-w-[28px]">
                              {isRowInheritedFromPreviousReport(row) ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    showToast(
                                      'Trem iniciado em relatório anterior. Para excluí-lo, exclua o relatório de turno que o originou.',
                                      'warning'
                                    )
                                  }
                                  title="Trem iniciado em relatório anterior. Para removê-lo da Gestão Ferroviária, exclua o relatório de turno que o originou."
                                  className="p-1 text-slate-400 hover:text-slate-600 rounded transition-colors cursor-not-allowed mx-auto flex items-center justify-center"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <DeleteConfirmButton onDelete={() => handleRemoveRailwayRow(row.id)} />
                              )}
                            </td>
                          </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

          {/* SECTION 4: STATUS RODOVIÁRIO (MOVIDO PARA ACIMA DE OBSERVAÇÕES / RESTRIÇÕES) */}
          <div className="bg-white border border-slate-300 rounded shadow-xs overflow-hidden">
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white px-3 py-1.5 font-mono text-[11px] font-black uppercase flex items-center justify-between border-b-2 border-amber-500 border-l-4 border-l-amber-500 shadow-xs tracking-wide">
              <div className="flex items-center gap-2">
                <Truck className="w-3.5 h-3.5 text-amber-400" />
                <span>RODOVIÁRIO</span>
              </div>
            </div>

            <div className="p-2.5 space-y-2.5">
              {/* CAMINHÕES TEG */}
              <div className="border border-orange-300 rounded overflow-hidden shadow-xs">
                <div className="bg-orange-600 text-white px-3 py-1 font-mono text-[11px] font-black uppercase flex items-center justify-between">
                  <span>CAMINHÕES TEG</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-orange-100 font-bold uppercase">PRODUTO:</span>
                    <select
                      value={tegTruckProduct}
                      onChange={(e) => setTegTruckProduct(e.target.value as 'SOJA' | 'MILHO')}
                      className="bg-orange-800 text-white font-mono text-[11px] font-black px-2 py-0.5 rounded border border-orange-400 focus:outline-none cursor-pointer uppercase"
                    >
                      <option value="SOJA">SOJA</option>
                      <option value="MILHO">MILHO</option>
                    </select>
                  </div>
                </div>
                <table className="w-full text-left border-collapse font-sans text-xs">
                  <thead>
                    <tr className="bg-orange-100/70 text-orange-950 font-mono text-[10px] uppercase border-b border-orange-200 divide-x divide-orange-200">
                      <th className="p-1.5 font-black text-center w-1/4">Aguardando no EcoPátio</th>
                      <th className="p-1.5 font-black text-center w-1/4">Liberados no EcoPátio</th>
                      <th className="p-1.5 font-black text-center w-1/4">No Pátio Externo</th>
                      <th className="p-1.5 font-black text-center w-1/4">No Terminal TEG</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="divide-x divide-orange-200 bg-white">
                      <td className="p-1.5 text-center bg-orange-50/20">
                        <input
                          type="number"
                          min="0"
                          value={tegTrucks.ecopatioWaiting}
                          onChange={(e) => setTegTrucks({ ...tegTrucks, ecopatioWaiting: Number(e.target.value) })}
                          className="w-full text-center bg-white border border-[#ffb86a] font-mono font-black text-slate-900 px-2 py-1 rounded text-xs focus:outline-none focus:ring-1 focus:ring-orange-500"
                        />
                      </td>
                      <td className="p-1.5 text-center bg-orange-50/30">
                        <input
                          type="number"
                          min="0"
                          value={tegTrucks.ecopatioReleased}
                          onChange={(e) => setTegTrucks({ ...tegTrucks, ecopatioReleased: Number(e.target.value) })}
                          className="w-full text-center bg-white border border-[#ffb86a] font-mono font-black text-slate-900 px-2 py-1 rounded text-xs focus:outline-none focus:ring-1 focus:ring-orange-500"
                        />
                      </td>
                      <td className="p-1.5 text-center bg-orange-50/20">
                        <input
                          type="number"
                          min="0"
                          value={tegTrucks.externalYard}
                          onChange={(e) => setTegTrucks({ ...tegTrucks, externalYard: Number(e.target.value) })}
                          className="w-full text-center bg-white border border-[#ffb86a] font-mono font-black text-slate-900 px-2 py-1 rounded text-xs focus:outline-none focus:ring-1 focus:ring-orange-500"
                        />
                      </td>
                      <td className="p-1.5 text-center bg-orange-50/30">
                        <input
                          type="number"
                          min="0"
                          value={tegTrucks.inTerminal}
                          onChange={(e) => setTegTrucks({ ...tegTrucks, inTerminal: Number(e.target.value) })}
                          className="w-full text-center bg-white border border-[#ffb86a] font-mono font-black text-slate-900 px-2 py-1 rounded text-xs focus:outline-none focus:ring-1 focus:ring-orange-500"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* CAMINHÕES TEAG */}
              <div className="border border-sky-300 rounded overflow-hidden shadow-xs">
                <div className="bg-sky-800 text-white px-3 py-1 font-mono text-[11px] font-black uppercase flex items-center justify-between">
                  <span>CAMINHÕES TEAG</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-sky-100 font-bold uppercase">PRODUTO:</span>
                    <select
                      value={teagTruckProduct}
                      onChange={(e) => setTeagTruckProduct(e.target.value as 'SOJA' | 'MILHO' | 'AÇÚCAR')}
                      className="bg-sky-900 text-white font-mono text-[11px] font-black px-2 py-0.5 rounded border border-sky-400 focus:outline-none cursor-pointer uppercase"
                    >
                      <option value="AÇÚCAR">AÇÚCAR</option>
                      <option value="SOJA">SOJA</option>
                      <option value="MILHO">MILHO</option>
                    </select>
                  </div>
                </div>
                <table className="w-full text-left border-collapse font-sans text-xs">
                  <thead>
                    <tr className="bg-sky-100/70 text-sky-950 font-mono text-[10px] uppercase border-b border-sky-200 divide-x divide-sky-200">
                      <th className="p-1.5 font-black text-center w-1/4">Aguardando no EcoPátio</th>
                      <th className="p-1.5 font-black text-center w-1/4">Liberados no EcoPátio</th>
                      <th className="p-1.5 font-black text-center w-1/4">No Pátio Externo</th>
                      <th className="p-1.5 font-black text-center w-1/4">No Terminal TEAG</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="divide-x divide-sky-200 bg-white">
                      <td className="p-1.5 text-center bg-sky-50/20">
                        <input
                          type="number"
                          min="0"
                          value={teagTrucks.ecopatioWaiting}
                          onChange={(e) => setTeagTrucks({ ...teagTrucks, ecopatioWaiting: Number(e.target.value) })}
                          className="w-full text-center bg-white border border-[#3088ff] font-mono font-black text-slate-900 px-2 py-1 rounded text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                      </td>
                      <td className="p-1.5 text-center bg-sky-50/30">
                        <input
                          type="number"
                          min="0"
                          value={teagTrucks.ecopatioReleased}
                          onChange={(e) => setTeagTrucks({ ...teagTrucks, ecopatioReleased: Number(e.target.value) })}
                          className="w-full text-center bg-white border border-[#3088ff] font-mono font-black text-slate-900 px-2 py-1 rounded text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                      </td>
                      <td className="p-1.5 text-center bg-sky-50/20">
                        <input
                          type="number"
                          min="0"
                          value={teagTrucks.externalYard}
                          onChange={(e) => setTeagTrucks({ ...teagTrucks, externalYard: Number(e.target.value) })}
                          className="w-full text-center bg-white border border-[#3088ff] font-mono font-black text-slate-900 px-2 py-1 rounded text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                      </td>
                      <td className="p-1.5 text-center bg-sky-50/30">
                        <input
                          type="number"
                          min="0"
                          value={teagTrucks.inTerminal}
                          onChange={(e) => setTeagTrucks({ ...teagTrucks, inTerminal: Number(e.target.value) })}
                          className="w-full text-center bg-white border border-[#3088ff] font-mono font-black text-slate-900 px-2 py-1 rounded text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* TOMBADORES / MOEGAS — HORÁRIO DO ÚLTIMO CAMINHÃO NA BOCA DE DESCARGA */}
              <div className="border border-slate-300 rounded overflow-hidden shadow-xs">
                <div className="bg-slate-800 text-white px-2.5 py-1 font-mono text-[10px] font-black uppercase flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    <span>ÚLTIMO CAMINHÃO NA BOCA DE DESCARGA — TOMBADORES / MOEGAS</span>
                  </div>

                  {isSupervisor && (
                    <div className="flex items-center gap-1.5">
                      {isAddingTipper ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={newTipperName}
                            onChange={(e) => setNewTipperName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleConfirmAddTipper();
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                setIsAddingTipper(false);
                                setNewTipperName('');
                              }
                            }}
                            placeholder="EX: TOMBADOR 6"
                            className="w-32 bg-white text-slate-900 border border-slate-400 rounded px-1.5 py-0.5 font-mono text-[10px] font-black uppercase focus:outline-none focus:ring-1 focus:ring-slate-400"
                          />
                          <button
                            type="button"
                            onClick={handleConfirmAddTipper}
                            className="p-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer transition-colors"
                            title="Confirmar inclusão"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsAddingTipper(false);
                              setNewTipperName('');
                            }}
                            className="p-0.5 rounded bg-slate-600 hover:bg-slate-500 text-white cursor-pointer transition-colors"
                            title="Cancelar"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setIsAddingTipper(true)}
                          className="px-2 py-0.5 bg-slate-600 hover:bg-slate-500 text-white border border-slate-500 font-mono font-black text-[10px] rounded flex items-center gap-1 transition-colors cursor-pointer"
                          title="Adicionar novo tombador ou moega (exclusivo Supervisor)"
                        >
                          <Plus className="w-3 h-3" />
                          <span>TOMBADOR</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto bg-white">
                  <table className="w-full text-center border-collapse font-mono text-xs table-fixed min-w-[640px]">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800 text-[10px] uppercase border-b border-slate-300 divide-x divide-slate-200">
                        <th className="py-1 px-1.5 font-black text-slate-200 bg-slate-700 w-[72px]">
                          LOCAL
                        </th>
                        {roadTippers.map((tipper) => (
                          <th key={tipper.id} className="py-1 px-1 font-black align-middle">
                            <div className="flex items-center justify-center gap-1">
                              <span className="truncate" title={tipper.name}>
                                {tipper.name}
                              </span>
                              {isSupervisor && roadTippers.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTipper(tipper.id)}
                                  className="p-0.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-100/90 transition-colors cursor-pointer shrink-0"
                                  title={`Excluir ${tipper.name} (Supervisor)`}
                                >
                                  <Trash2 className="w-2.5 h-2.5" />
                                </button>
                              )}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="divide-x divide-slate-200 bg-white">
                        <td className="py-1 px-1.5 font-black text-[10px] text-slate-700 bg-slate-100/90 uppercase">
                          HORA:
                        </td>
                        {roadTippers.map((tipper) => (
                          <td key={tipper.id} className="p-1 bg-white">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={5}
                              value={tipper.lastTruckTime}
                              onChange={(e) => handleUpdateTipperTime(tipper.id, e.target.value)}
                              onBlur={() => handleBlurTipperTime(tipper.id)}
                              placeholder="HH:MM"
                              className="w-full text-center bg-slate-50/50 focus:bg-white border border-slate-300 focus:border-slate-500 font-mono font-black text-slate-900 placeholder:text-slate-300 px-1 py-0.5 rounded text-[11px] focus:outline-none focus:ring-1 focus:ring-slate-400"
                            />
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 5: Observações / Ocorrências do Turno */}
          <div className="bg-white border border-slate-300 rounded shadow-xs overflow-hidden">
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white px-3.5 py-2 font-mono text-xs font-black uppercase flex items-center gap-2 border-b-2 border-orange-500 border-l-4 border-l-orange-500 shadow-xs tracking-wide">
              <AlertCircle className="w-4 h-4 text-orange-400" />
              <span>OBSERVAÇÕES / RESTRIÇÕES</span>
            </div>
            <div className="p-2.5">
              <textarea
                rows={2}
                value={occurrences}
                onChange={(e) => setOccurrences(e.target.value)}
                placeholder=""
                className="w-full bg-white border border-slate-300 text-slate-900 px-2.5 py-1.5 rounded text-xs focus:outline-none focus:border-orange-500"
              />
            </div>
          </div>

          {/* Validation Errors Alert Box */}
          {validationErrors.length > 0 && (
            <div className="bg-red-50 border border-red-400 rounded-lg p-3 text-red-900 shadow-sm animate-fadeIn space-y-2">
              <div className="flex items-center justify-between border-b border-red-200 pb-1.5">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <h4 className="font-mono font-black text-xs uppercase text-red-800 tracking-wide flex items-center gap-1.5">
                    <span>PENDÊNCIAS PARA SUBMISSÃO</span>
                    <span className="bg-red-600 text-white px-1.5 py-0.2 rounded-full text-[10px]">
                      {validationErrors.length}
                    </span>
                  </h4>
                </div>

                <button
                  type="button"
                  onClick={() => setValidationErrors([])}
                  className="text-red-500 hover:text-red-800 text-xs font-bold px-1 py-0.5 rounded cursor-pointer"
                  title="Fechar alerta"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ul className="list-disc list-inside text-xs font-mono space-y-1 max-h-36 overflow-y-auto pr-1">
                {validationErrors.map((err, i) => (
                  <li key={i} className="text-red-900 font-bold">
                    {err}
                  </li>
                ))}
              </ul>

              {validationErrors.some((e) => e.includes('Detalhamento de Aceite') || e.includes('ACEITE')) && (
                <div className="pt-2 border-t border-red-200 flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs text-red-700 font-bold">
                    Preencha os dados no Detalhamento de Aceite:
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAcceptanceModalOpen(true)}
                    className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-mono font-black text-xs rounded flex items-center gap-1.5 uppercase transition-colors shadow-xs cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    ABRIR DETALHAMENTO DE ACEITE
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Footer Submit Buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-300">
            <div className="text-[11px] text-slate-600 font-mono flex items-center gap-2 flex-wrap">
              <span className="font-bold text-slate-500">Status do formulário:</span>

              {liveErrors.length === 0 ? (
                <span className="px-2.5 py-1 bg-emerald-50 border border-emerald-300 text-emerald-800 font-black rounded-md text-[11px] inline-flex items-center gap-1.5 shadow-xs">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                  <span>PRONTO PARA SUBMISSÃO (TEG/TEAG)</span>
                </span>
              ) : hasAceitePending && hasOtherMissingFields ? (
                <div className="inline-flex items-center gap-1.5 flex-wrap">
                  <span className="px-2.5 py-1 bg-amber-50 border border-amber-300 text-amber-900 font-bold rounded-md text-[11px] inline-flex items-center gap-1.5 shadow-xs">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Há dados que faltam preencher & Aceite pendente</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAcceptanceModalOpen(true)}
                    className="px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white font-mono font-black text-[10px] rounded transition-colors cursor-pointer uppercase flex items-center gap-1 shadow-xs"
                  >
                    <FileSpreadsheet className="w-3 h-3" />
                    <span>Preencher Aceite</span>
                  </button>
                </div>
              ) : hasAceitePending ? (
                <div className="inline-flex items-center gap-1.5 flex-wrap">
                  <span className="px-2.5 py-1 bg-amber-50 border border-amber-300 text-amber-900 font-bold rounded-md text-[11px] inline-flex items-center gap-1.5 shadow-xs">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Dados de aceite pendentes o preenchimento</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAcceptanceModalOpen(true)}
                    className="px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white font-mono font-black text-[10px] rounded transition-colors cursor-pointer uppercase flex items-center gap-1 shadow-xs"
                  >
                    <FileSpreadsheet className="w-3 h-3" />
                    <span>Preencher Aceite</span>
                  </button>
                </div>
              ) : (
                <span className="px-2.5 py-1 bg-red-50 border border-red-300 text-red-800 font-bold rounded-md text-[11px] inline-flex items-center gap-1.5 shadow-xs">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  <span>Há dados que faltam preencher</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCloseConfirm(true)}
                className="px-3.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded text-xs transition-colors cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={() => handleSave(true)}
                className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-black rounded text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer uppercase font-mono tracking-wider"
                title="Salvar como rascunho"
              >
                <Save className="w-3.5 h-3.5" />
                <span>SALVAR RASCUNHO</span>
              </button>

              {/* Botão dedicado para visualização e teste do modelo padrão de e-mail */}
              <button
                type="button"
                onClick={() => {
                  setIsEmailPreSubmit(false);
                  setIsEmailModalOpen(true);
                }}
                className="px-3.5 py-1.5 bg-[#0078d4] hover:bg-[#006cc1] text-white font-black rounded text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer uppercase font-mono tracking-wider border border-[#0060ad]"
                title="Visualizar modelo padrão de mensagem e opções de e-mail (Outlook Web / Power Automate)"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>MODELO DE E-MAIL</span>
              </button>

              <div className="relative inline-block">
                {showSubmitConfirm && (
                  <div className="absolute bottom-full right-0 mb-2 z-[100] bg-slate-900 text-white rounded-lg shadow-2xl border border-slate-700 p-3 flex flex-col items-center gap-2.5 min-w-[280px] max-w-[340px] animate-fadeIn">
                    {duplicateReport ? (
                      <div className="flex flex-col items-center gap-1.5 text-center">
                        <div className="flex items-center justify-center gap-1.5 text-amber-400 font-mono font-black text-xs uppercase tracking-tight">
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                          <span>RELATÓRIO JÁ ENVIADO</span>
                        </div>
                        <p className="text-[11px] text-red-400 leading-snug font-bold">
                          Já há um relatório enviado com esse horário. Deseja mesmo continuar?
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs font-mono font-black text-amber-300 uppercase tracking-tight text-center">
                        CONFIRMAR ENVIO DO RELATÓRIO?
                      </span>
                    )}
                    <div className="flex items-center justify-center gap-2 w-full pt-1 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSubmitConfirm(false);
                          handleOpenEmailBeforeSubmit();
                        }}
                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-mono font-black text-xs rounded transition-all cursor-pointer shadow-xs active:scale-95 flex items-center gap-1 uppercase"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        SIM
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSubmitConfirm(false)}
                        className="px-3 py-1 bg-slate-700 hover:bg-slate-600 text-slate-200 font-mono font-black text-xs rounded transition-all cursor-pointer active:scale-95 flex items-center gap-1 uppercase"
                      >
                        <X className="w-3.5 h-3.5" />
                        NÃO
                      </button>
                    </div>
                    <div className="absolute -bottom-1 right-6 w-2.5 h-2.5 bg-slate-900 border-r border-b border-slate-700 rotate-45"></div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleOpenEmailBeforeSubmit}
                  className="px-5 py-1.5 bg-orange-500 hover:bg-orange-600 text-white font-black rounded text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer uppercase font-mono tracking-wider"
                  title="Revisar modelo padrão de mensagem e submeter relatório final"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{initialReport ? 'SALVAR E SUBMETER' : 'SUBMETER RELATÓRIO'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>

      {/* Modal de Pré-visualização e Envio por E-mail (Outlook Web / Power Automate) */}
      <EnvioEmailRelatorioModal
        isOpen={isEmailModalOpen}
        onClose={() => setIsEmailModalOpen(false)}
        reportData={currentReportData}
        isPreSubmit={isEmailPreSubmit}
        onConfirmSubmit={() => handleSave(false)}
      />

      {/* Janela Suspensa para Detalhamento do Aceite */}
      <DetalhamentoAceiteModal
        isOpen={isAcceptanceModalOpen}
        onClose={() => setIsAcceptanceModalOpen(false)}
        acceptanceLots={acceptanceLots}
        onChangeLots={setAcceptanceLots}
        acceptedTrains={acceptedTrains}
        defaultDate={dateBr || todayStr}
        tegTrainProduct={tegTrainProduct}
        teagTrainProduct={teagTrainProduct}
      />

      {/* Modal de Confirmação ao Fechar: CANCELAR OU SALVAR RASCUNHO */}
      {showCloseConfirm && (
        <div className="fixed inset-0 z-[110] bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-xl border border-slate-300 shadow-2xl max-w-md w-full overflow-hidden">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-3.5 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-amber-500/20 border border-amber-500/40 rounded-lg text-amber-400">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 className="font-mono font-black text-xs uppercase tracking-wide text-white">
                  CANCELAR OU SALVAR RASCUNHO?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCloseConfirm(false)}
                className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body & Visible Options */}
            <div className="p-5 space-y-4 text-center bg-slate-50">
              <p className="text-xs font-semibold text-slate-700 leading-relaxed">
                Deseja salvar as alterações antes de sair?
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCloseConfirm(false)}
                  className="w-full sm:w-auto px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-lg text-xs transition-colors cursor-pointer font-mono uppercase"
                >
                  Voltar
                </button>
                
                <button
                  type="button"
                  onClick={() => {
                    setShowCloseConfirm(false);
                    onClose();
                  }}
                  className="w-full sm:w-auto px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold rounded-lg text-xs transition-colors cursor-pointer font-mono uppercase"
                >
                  Descartar
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowCloseConfirm(false);
                    handleSave(true);
                  }}
                  className="w-full sm:w-auto px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white font-black rounded-lg text-xs flex items-center justify-center gap-1.5 shadow-md transition-all cursor-pointer uppercase font-mono tracking-wider"
                >
                  <Save className="w-4 h-4" />
                  <span>Salvar Rascunho</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmação: ALTERAÇÃO DE PRODUTO PADRÃO */}
      {pendingProductChange && (
        <div
          className="fixed inset-0 z-[120] bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              handleCancelProductChange();
            }
          }}
        >
          <div className="bg-white rounded-xl border border-slate-300 shadow-2xl max-w-md w-full overflow-hidden">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-3.5 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-amber-500/20 border border-amber-500/40 rounded-lg text-amber-400">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 className="font-mono font-black text-xs uppercase tracking-wide text-white">
                  CONFIRMAR ALTERAÇÃO DE PRODUTO ({pendingProductChange.terminal})
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCancelProductChange}
                className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 text-center bg-slate-50">
              <div className="space-y-2">
                <p className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">
                  Você está alterando a safra de descarga do terminal{' '}
                  <span className="text-slate-950 font-black underline underline-offset-2">
                    {pendingProductChange.terminal}
                  </span>
                  . Certeza que deseja continuar?
                </p>
              </div>

              <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 bg-white rounded-lg border border-slate-200 font-mono text-xs font-bold shadow-xs">
                <span className="text-slate-500 uppercase">{pendingProductChange.oldProduct}</span>
                <span className="text-slate-400">➔</span>
                <span className="text-emerald-700 font-black uppercase">{pendingProductChange.newProduct}</span>
              </div>

              {/* Botões Cancelar e Continuar */}
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleCancelProductChange}
                  className="w-full sm:w-auto px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-lg text-xs transition-colors cursor-pointer font-mono uppercase"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmProductChange}
                  className="w-full sm:w-auto px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-black rounded-lg text-xs flex items-center justify-center gap-1.5 shadow-md transition-all cursor-pointer uppercase font-mono tracking-wide"
                >
                  Continuar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Gestão da Fonte de Dados de Clientes */}
      <GerenciarClientesModal
        isOpen={isClientModalOpen}
        onClose={() => setIsClientModalOpen(false)}
        initialTerminal={clientModalTerminal}
      />
    </div>
  );
};
