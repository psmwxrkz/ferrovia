import React, { useState, useMemo, useEffect } from 'react';
import {
  FileSpreadsheet,
  Download,
  CalendarRange,
  CheckCircle2,
  Search,
  Filter,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Scale,
  ExternalLink,
  Layers,
  Clock,
  CheckSquare,
  Square,
  Train,
  FileText,
  ArrowRight,
  Loader2,
  ShieldCheck,
  History,
  FolderArchive,
} from 'lucide-react';
import { useRailway } from '../context/RailwayContext';
import { useAuth } from '../context/AuthContext';
import { EmblemaRelatoriosFA } from './EmblemasModulosFA';
import {
  TrainForecast,
  TrainAcceptanceLot,
  UserActionLog,
  AuditModule,
} from '../types';
import {
  groupReportsByOperationalDay,
  getCurrentOperationalDayKey,
  parseBrOrIsoDate,
  SHIFT_SEQUENCE,
} from '../utils/operationalDay';
import { dateToIsoKey } from '../utils/firebaseDatabase';
import {
  deduplicateCycleAcceptanceLots,
  buildAndSaveAcceptanceLotsWorkbook,
  exportConsolidadoAceitesCiclosExcel,
  ConsolidatedCycleAcceptanceInput,
} from '../utils/exportAcceptanceExcel';
import {
  isTrainFinalizedComparative,
  computeTrainComparativeSummary,
  exportComparativoFinalizadoIndividualExcel,
  exportComparativosFinalizadosConsolidadoExcel,
  TrainComparativeSummary,
} from '../utils/exportRelatoriosExcel';
import {
  subscribeToUserActionLogs,
  exportUserActionLogsExcel,
  exportAllSystemLogsExcel,
  logUserAction,
} from '../utils/auditLogger';

interface ModuloRelatoriosProps {
  onOpenTrainSequence?: (trainId: string) => void;
  onOpenComparative?: (trainId: string) => void;
  onNavigateToShiftReport?: () => void;
}

type ReportSubTab = 'comparativos' | 'aceites_ciclos' | 'logs_usuarios';
type QuickPeriod = 'TODOS' | 'HOJE' | '7D' | '30D' | 'MES' | 'CUSTOM';

interface EnrichedFinalizedTrain {
  train: TrainForecast;
  summary: TrainComparativeSummary;
  dateIso: string;
  displayDate: string;
}

interface EnrichedCycleAcceptance {
  opDateKey: string;
  dateIso: string;
  isCompleted: boolean;
  reportsCount: number;
  shiftsRegistered: string[];
  allLots: TrainAcceptanceLot[];
  filteredLots: TrainAcceptanceLot[];
  tegLotsCount: number;
  tegWagons: number;
  teagLotsCount: number;
  teagWagons: number;
  totalWagons: number;
}

const shiftIsoDays = (baseIso: string, deltaDays: number): string => {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

const formatKgToTon = (kg: number): string =>
  (kg / 1000).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatDateIsoToBR = (iso: string): string => {
  if (!iso || !iso.includes('-')) return iso || '-';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

const AUDIT_MODULE_LABELS: Record<AuditModule, string> = {
  AUTENTICACAO: 'Autenticação',
  GESTAO_FERROVIARIA: 'Gestão Ferroviária',
  COMPARATIVO: 'Comparativo',
  RELATORIO_TURNO: 'Relatório de Turno',
  RELATORIOS: 'Relatórios',
  USUARIOS: 'Usuários',
  SISTEMA: 'Sistema',
};

export const ModuloRelatorios: React.FC<ModuloRelatoriosProps> = ({
  onOpenComparative,
  onNavigateToShiftReport,
}) => {
  const { trains, shiftReports, operationalCycles, showToast } = useRailway();
  const { isSupervisor, department } = useAuth();

  const [activeSubTab, setActiveSubTab] = useState<ReportSubTab>('comparativos');

  // Shared filters
  const [startDateFilter, setStartDateFilter] = useState<string>('');
  const [endDateFilter, setEndDateFilter] = useState<string>('');
  const [activeQuickPeriod, setActiveQuickPeriod] = useState<QuickPeriod>('TODOS');
  const [terminalFilter, setTerminalFilter] = useState<'ALL' | 'TEG' | 'TEAG'>('ALL');
  const [railroadFilter, setRailroadFilter] = useState<string>('ALL');
  const [cycleStatusFilter, setCycleStatusFilter] = useState<'TODOS' | 'FECHADOS' | 'ANDAMENTO'>('TODOS');
  const [logDeptFilter, setLogDeptFilter] = useState<'ALL' | 'supervisor' | 'assistente'>('ALL');
  const [logModuleFilter, setLogModuleFilter] = useState<'ALL' | AuditModule>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Supervisor-only action logs stream
  const [userActionLogs, setUserActionLogs] = useState<UserActionLog[]>([]);

  // Selection states
  const [selectedTrainIds, setSelectedTrainIds] = useState<Record<string, boolean>>({});
  const [selectedCycleKeys, setSelectedCycleKeys] = useState<Record<string, boolean>>({});
  const [expandedCycleKeys, setExpandedCycleKeys] = useState<Record<string, boolean>>({});

  // Pagination states
  const [compPage, setCompPage] = useState<number>(1);
  const [compPerPage, setCompPerPage] = useState<number>(10);
  const [cyclePage, setCyclePage] = useState<number>(1);
  const [cyclePerPage, setCyclePerPage] = useState<number>(8);
  const [logPage, setLogPage] = useState<number>(1);
  const [logPerPage, setLogPerPage] = useState<number>(15);

  // Exporting loading key
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  // Garante que assistentes nunca acessem a aba de logs de ações e nunca assinem o nó de logs no RTDB
  useEffect(() => {
    if (!isSupervisor) {
      setUserActionLogs([]);
      if (activeSubTab === 'logs_usuarios') {
        setActiveSubTab('comparativos');
      }
      return;
    }

    const unsub = subscribeToUserActionLogs(department, (logs) => {
      setUserActionLogs(logs);
    });
    return () => unsub();
  }, [isSupervisor, department, activeSubTab]);

  const applyQuickPeriod = (period: Exclude<QuickPeriod, 'CUSTOM'>) => {
    const todayIso = dateToIsoKey(getCurrentOperationalDayKey());
    setActiveQuickPeriod(period);
    setCompPage(1);
    setCyclePage(1);
    setLogPage(1);

    if (period === 'TODOS') {
      setStartDateFilter('');
      setEndDateFilter('');
    } else if (period === 'HOJE') {
      setStartDateFilter(todayIso);
      setEndDateFilter(todayIso);
    } else if (period === '7D') {
      setStartDateFilter(shiftIsoDays(todayIso, -6));
      setEndDateFilter(todayIso);
    } else if (period === '30D') {
      setStartDateFilter(shiftIsoDays(todayIso, -29));
      setEndDateFilter(todayIso);
    } else if (period === 'MES') {
      const [y, m] = todayIso.split('-');
      setStartDateFilter(`${y}-${m}-01`);
      setEndDateFilter(todayIso);
    }
  };

  const clearFilters = () => {
    setStartDateFilter('');
    setEndDateFilter('');
    setActiveQuickPeriod('TODOS');
    setTerminalFilter('ALL');
    setRailroadFilter('ALL');
    setCycleStatusFilter('TODOS');
    setLogDeptFilter('ALL');
    setLogModuleFilter('ALL');
    setSearchQuery('');
    setCompPage(1);
    setCyclePage(1);
    setLogPage(1);
  };

  const hasActiveFilters = Boolean(
    startDateFilter ||
      endDateFilter ||
      terminalFilter !== 'ALL' ||
      railroadFilter !== 'ALL' ||
      cycleStatusFilter !== 'TODOS' ||
      logDeptFilter !== 'ALL' ||
      logModuleFilter !== 'ALL' ||
      searchQuery.trim()
  );

  const buildFilterLabel = (): string => {
    const parts: string[] = [];
    if (startDateFilter || endDateFilter) {
      parts.push(
        `Período: ${startDateFilter ? formatDateIsoToBR(startDateFilter) : 'Início'} até ${
          endDateFilter ? formatDateIsoToBR(endDateFilter) : 'Atual'
        }`
      );
    } else {
      parts.push('Período: Todos');
    }
    if (activeSubTab !== 'logs_usuarios') {
      parts.push(`Terminal: ${terminalFilter === 'ALL' ? 'TEG e TEAG' : terminalFilter}`);
    }
    if (activeSubTab === 'comparativos' && railroadFilter !== 'ALL') {
      parts.push(`Ferrovia: ${railroadFilter}`);
    }
    if (activeSubTab === 'aceites_ciclos' && cycleStatusFilter !== 'TODOS') {
      parts.push(`Ciclo: ${cycleStatusFilter === 'FECHADOS' ? 'Fechados (01x07)' : 'Em Andamento'}`);
    }
    if (activeSubTab === 'logs_usuarios') {
      if (logDeptFilter !== 'ALL') parts.push(`Departamento: ${logDeptFilter.toUpperCase()}`);
      if (logModuleFilter !== 'ALL') parts.push(`Módulo: ${AUDIT_MODULE_LABELS[logModuleFilter]}`);
    }
    if (searchQuery.trim()) {
      parts.push(`Busca: "${searchQuery.trim()}"`);
    }
    return parts.join(' | ');
  };

  // =========================================================================
  // 1. DADOS DE COMPARATIVOS FINALIZADOS
  // =========================================================================
  const allFinalizedTrains = useMemo<EnrichedFinalizedTrain[]>(() => {
    return (trains || [])
      .filter(isTrainFinalizedComparative)
      .map((train) => {
        const summary = computeTrainComparativeSummary(train);
        const rawDate = train.acceptanceDate || (train.createdAt ? train.createdAt.slice(0, 10) : '');
        const dateIso = rawDate ? dateToIsoKey(rawDate) : '';
        const displayDate = train.acceptanceDate || (dateIso ? formatDateIsoToBR(dateIso) : '-');
        return { train, summary, dateIso, displayDate };
      })
      .sort((a, b) => {
        const timeA = a.dateIso ? parseBrOrIsoDate(a.dateIso).getTime() : 0;
        const timeB = b.dateIso ? parseBrOrIsoDate(b.dateIso).getTime() : 0;
        if (timeA !== timeB) return timeB - timeA;
        return (b.train.acceptanceTime || '').localeCompare(a.train.acceptanceTime || '');
      });
  }, [trains]);

  const availableRailroads = useMemo<string[]>(() => {
    const set = new Set<string>();
    allFinalizedTrains.forEach(({ train }) => {
      if (train.railroad && train.railroad.trim()) {
        set.add(train.railroad.trim().toUpperCase());
      }
    });
    return Array.from(set).sort();
  }, [allFinalizedTrains]);

  const filteredFinalizedTrains = useMemo<EnrichedFinalizedTrain[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return allFinalizedTrains.filter(({ train, summary, dateIso, displayDate }) => {
      if (terminalFilter !== 'ALL' && summary.terminalUnit !== terminalFilter) return false;
      if (railroadFilter !== 'ALL' && (train.railroad || '').trim().toUpperCase() !== railroadFilter) {
        return false;
      }
      if (startDateFilter && dateIso && dateIso < startDateFilter) return false;
      if (endDateFilter && dateIso && dateIso > endDateFilter) return false;
      if ((startDateFilter || endDateFilter) && !dateIso) return false;

      if (q) {
        const haystack = [
          train.trainCode,
          train.railroad,
          train.commodity,
          train.client,
          train.origin,
          displayDate,
          train.acceptanceTime,
          summary.terminalUnit,
          ...summary.uniqueClients,
          ...summary.uniqueOrigins,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allFinalizedTrains, terminalFilter, railroadFilter, startDateFilter, endDateFilter, searchQuery]);

  const compTotalPages = Math.max(1, Math.ceil(filteredFinalizedTrains.length / compPerPage));
  const safeCompPage = Math.min(compPage, compTotalPages);

  useEffect(() => {
    if (compPage > compTotalPages) setCompPage(compTotalPages);
  }, [compPage, compTotalPages]);

  const paginatedFinalizedTrains = useMemo(() => {
    const start = (safeCompPage - 1) * compPerPage;
    return filteredFinalizedTrains.slice(start, start + compPerPage);
  }, [filteredFinalizedTrains, safeCompPage, compPerPage]);

  const compKpis = useMemo(() => {
    let wagons = 0;
    let brutoOrig = 0;
    let brutoTerm = 0;
    let liqTerm = 0;
    filteredFinalizedTrains.forEach(({ summary }) => {
      wagons += summary.totalWagons;
      brutoOrig += summary.totalBrutoOrigemKg;
      brutoTerm += summary.totalBrutoTerminalKg;
      liqTerm += summary.totalLiquidoTerminalKg;
    });
    const diffKg = brutoTerm > 0 && brutoOrig > 0 ? brutoTerm - brutoOrig : 0;
    const diffPct = brutoOrig > 0 ? (diffKg / brutoOrig) * 100 : 0;
    return {
      count: filteredFinalizedTrains.length,
      wagons,
      liqTermTon: liqTerm / 1000,
      diffKg,
      diffPct,
    };
  }, [filteredFinalizedTrains]);

  const selectedFinalizedTrains = useMemo(
    () => filteredFinalizedTrains.filter((item) => selectedTrainIds[item.train.id]),
    [filteredFinalizedTrains, selectedTrainIds]
  );

  // =========================================================================
  // 2. DADOS DE CONSOLIDADO DE ACEITES POR CICLO DIÁRIO
  // =========================================================================
  const allCyclesWithAcceptances = useMemo<EnrichedCycleAcceptance[]>(() => {
    const groups = groupReportsByOperationalDay(shiftReports, operationalCycles);
    const q = searchQuery.trim().toLowerCase();

    return groups
      .map((group) => {
        const allLots = deduplicateCycleAcceptanceLots(group.reports, trains);
        const dateIso = dateToIsoKey(group.opDateKey);
        const shiftsRegistered = SHIFT_SEQUENCE.filter((sh) =>
          group.reports.some((r) => r.shiftHorario === sh)
        );

        const filteredLots = allLots.filter((lot) => {
          const unit = (lot.terminalUnit || 'TEG') === 'TEAG' ? 'TEAG' : 'TEG';
          if (terminalFilter !== 'ALL' && unit !== terminalFilter) return false;
          if (q) {
            const matchesCycle = group.opDateKey.toLowerCase().includes(q) || dateIso.includes(q);
            if (matchesCycle) return true;
            const hay = [
              lot.trainCode,
              lot.client,
              lot.product,
              lot.commodity,
              lot.railroad,
              lot.originName,
              lot.cnpjTransbordo,
              lot.date,
              lot.acceptanceTime,
              unit,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            return hay.includes(q);
          }
          return true;
        });

        const tegLots = filteredLots.filter((l) => (l.terminalUnit || 'TEG') === 'TEG');
        const teagLots = filteredLots.filter((l) => l.terminalUnit === 'TEAG');
        const tegWagons = tegLots.reduce((acc, l) => acc + (Number(l.wagonsCount) || 0), 0);
        const teagWagons = teagLots.reduce((acc, l) => acc + (Number(l.wagonsCount) || 0), 0);

        return {
          opDateKey: group.opDateKey,
          dateIso,
          isCompleted: group.isCompleted,
          reportsCount: group.reports.length,
          shiftsRegistered,
          allLots,
          filteredLots,
          tegLotsCount: tegLots.length,
          tegWagons,
          teagLotsCount: teagLots.length,
          teagWagons,
          totalWagons: tegWagons + teagWagons,
        };
      })
      .filter((cycle) => cycle.allLots.length > 0);
  }, [shiftReports, operationalCycles, trains, terminalFilter, searchQuery]);

  const filteredCycles = useMemo<EnrichedCycleAcceptance[]>(() => {
    return allCyclesWithAcceptances.filter((cycle) => {
      if (startDateFilter && cycle.dateIso < startDateFilter) return false;
      if (endDateFilter && cycle.dateIso > endDateFilter) return false;
      if (cycleStatusFilter === 'FECHADOS' && !cycle.isCompleted) return false;
      if (cycleStatusFilter === 'ANDAMENTO' && cycle.isCompleted) return false;
      if (cycle.filteredLots.length === 0) return false;
      return true;
    });
  }, [allCyclesWithAcceptances, startDateFilter, endDateFilter, cycleStatusFilter]);

  const cycleTotalPages = Math.max(1, Math.ceil(filteredCycles.length / cyclePerPage));
  const safeCyclePage = Math.min(cyclePage, cycleTotalPages);

  useEffect(() => {
    if (cyclePage > cycleTotalPages) setCyclePage(cycleTotalPages);
  }, [cyclePage, cycleTotalPages]);

  const paginatedCycles = useMemo(() => {
    const start = (safeCyclePage - 1) * cyclePerPage;
    return filteredCycles.slice(start, start + cyclePerPage);
  }, [filteredCycles, safeCyclePage, cyclePerPage]);

  const cycleKpis = useMemo(() => {
    let totalLots = 0;
    let tegLots = 0;
    let tegWagons = 0;
    let teagLots = 0;
    let teagWagons = 0;

    filteredCycles.forEach((c) => {
      totalLots += c.filteredLots.length;
      tegLots += c.tegLotsCount;
      tegWagons += c.tegWagons;
      teagLots += c.teagLotsCount;
      teagWagons += c.teagWagons;
    });

    return {
      cyclesCount: filteredCycles.length,
      totalLots,
      tegLots,
      tegWagons,
      teagLots,
      teagWagons,
      totalWagons: tegWagons + teagWagons,
    };
  }, [filteredCycles]);

  const selectedCycles = useMemo(
    () => filteredCycles.filter((c) => selectedCycleKeys[c.opDateKey]),
    [filteredCycles, selectedCycleKeys]
  );

  // =========================================================================
  // 3. DADOS DE LOGS DE AÇÕES DE USUÁRIOS (EXCLUSIVO SUPERVISOR)
  // =========================================================================
  const filteredActionLogs = useMemo<UserActionLog[]>(() => {
    if (!isSupervisor) return [];
    const q = searchQuery.trim().toLowerCase();

    return userActionLogs.filter((log) => {
      if (startDateFilter && log.dateIso < startDateFilter) return false;
      if (endDateFilter && log.dateIso > endDateFilter) return false;
      if (logDeptFilter !== 'ALL' && log.department !== logDeptFilter) return false;
      if (logModuleFilter !== 'ALL' && log.module !== logModuleFilter) return false;

      if (q) {
        const hay = [
          log.userName,
          log.userEmail,
          log.department,
          log.module,
          AUDIT_MODULE_LABELS[log.module],
          log.action,
          log.details,
          log.targetId,
          log.dateBR,
          log.timeBR,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [isSupervisor, userActionLogs, startDateFilter, endDateFilter, logDeptFilter, logModuleFilter, searchQuery]);

  const logTotalPages = Math.max(1, Math.ceil(filteredActionLogs.length / logPerPage));
  const safeLogPage = Math.min(logPage, logTotalPages);

  useEffect(() => {
    if (logPage > logTotalPages) setLogPage(logTotalPages);
  }, [logPage, logTotalPages]);

  const paginatedActionLogs = useMemo(() => {
    const start = (safeLogPage - 1) * logPerPage;
    return filteredActionLogs.slice(start, start + logPerPage);
  }, [filteredActionLogs, safeLogPage, logPerPage]);

  const logKpis = useMemo(() => {
    const uniqueUsers = new Set<string>();
    let supervisorCount = 0;
    let assistantCount = 0;
    filteredActionLogs.forEach((l) => {
      if (l.userEmail || l.userUid) uniqueUsers.add(l.userEmail || l.userUid);
      if (l.department === 'supervisor') supervisorCount++;
      else assistantCount++;
    });
    return {
      total: filteredActionLogs.length,
      uniqueUsers: uniqueUsers.size,
      supervisorCount,
      assistantCount,
    };
  }, [filteredActionLogs]);

  // =========================================================================
  // HANDLERS DE EXPORTAÇÃO
  // =========================================================================
  const handleExportSingleComparative = async (train: TrainForecast) => {
    const key = `comp-${train.id}`;
    setExportingKey(key);
    try {
      const ok = await exportComparativoFinalizadoIndividualExcel(train);
      if (ok) {
        logUserAction(
          'RELATORIOS',
          'EXPORTAR_COMPARATIVO',
          `Comparativo finalizado do trem ${train.trainCode} exportado em Excel`,
          train.trainCode
        );
        showToast(`Comparativo finalizado do trem ${train.trainCode} exportado em Excel.`, 'success');
      } else {
        showToast('Não há dados suficientes para exportar este comparativo.', 'warning');
      }
    } catch {
      showToast('Erro ao gerar o arquivo Excel do comparativo.', 'error');
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportConsolidatedComparatives = async () => {
    const targetList =
      selectedFinalizedTrains.length > 0
        ? selectedFinalizedTrains.map((x) => x.train)
        : filteredFinalizedTrains.map((x) => x.train);

    if (targetList.length === 0) {
      showToast('Nenhum comparativo finalizado encontrado para exportar.', 'warning');
      return;
    }

    setExportingKey('comp-consolidated');
    try {
      const label =
        selectedFinalizedTrains.length > 0
          ? `Seleção Manual (${selectedFinalizedTrains.length} trens) | ${buildFilterLabel()}`
          : buildFilterLabel();
      const ok = await exportComparativosFinalizadosConsolidadoExcel(targetList, label);
      if (ok) {
        logUserAction(
          'RELATORIOS',
          'EXPORTAR_CONSOLIDADO_COMPARATIVOS',
          `Exportado consolidado com ${targetList.length} comparativo(s) finalizado(s)`
        );
        showToast(
          `Relatório consolidado com ${targetList.length} comparativo(s) finalizado(s) exportado com sucesso.`,
          'success'
        );
      }
    } catch {
      showToast('Erro ao gerar o Excel consolidado de comparativos.', 'error');
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportSingleCycle = async (cycle: EnrichedCycleAcceptance) => {
    if (cycle.filteredLots.length === 0) {
      showToast('Nenhum aceite disponível neste ciclo com os filtros atuais.', 'warning');
      return;
    }
    const key = `cycle-${cycle.opDateKey}`;
    setExportingKey(key);
    try {
      const cleanOpKey = cycle.opDateKey.replace(/[\/\-\s]/g, '_');
      const ok = await buildAndSaveAcceptanceLotsWorkbook(
        cycle.filteredLots,
        `Aceites_Ciclo_${cleanOpKey}.xlsx`
      );
      if (ok) {
        logUserAction(
          'RELATORIOS',
          'EXPORTAR_ACEITES_CICLO',
          `Aceites do ciclo diário ${cycle.opDateKey} exportados (${cycle.filteredLots.length} lotes)`,
          cycle.opDateKey
        );
        showToast(`Aceites do ciclo ${cycle.opDateKey} exportados em Excel.`, 'success');
      }
    } catch {
      showToast('Erro ao exportar os aceites do ciclo.', 'error');
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportConsolidatedCycles = async () => {
    const targetCycles = selectedCycles.length > 0 ? selectedCycles : filteredCycles;
    if (targetCycles.length === 0) {
      showToast('Nenhum ciclo diário com aceites encontrado para exportar.', 'warning');
      return;
    }

    setExportingKey('cycles-consolidated');
    try {
      const payload: ConsolidatedCycleAcceptanceInput[] = targetCycles.map((c) => ({
        opDateKey: c.opDateKey,
        isCompleted: c.isCompleted,
        reportsCount: c.reportsCount,
        shiftsRegistered: c.shiftsRegistered,
        lots: c.filteredLots,
      }));
      const label =
        selectedCycles.length > 0
          ? `Seleção Manual (${selectedCycles.length} ciclos) | ${buildFilterLabel()}`
          : buildFilterLabel();

      const ok = await exportConsolidadoAceitesCiclosExcel(payload, label);
      if (ok) {
        const totalLots = payload.reduce((acc, item) => acc + item.lots.length, 0);
        logUserAction(
          'RELATORIOS',
          'EXPORTAR_CONSOLIDADO_ACEITES',
          `Consolidado de aceites exportado (${payload.length} ciclos, ${totalLots} lotes)`
        );
        showToast(
          `Consolidado de aceites exportado (${payload.length} ciclo(s), ${totalLots} lote(s)).`,
          'success'
        );
      } else {
        showToast('Não há lotes de aceite para exportar nos ciclos selecionados.', 'warning');
      }
    } catch {
      showToast('Erro ao gerar o Excel consolidado de aceites.', 'error');
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportUserActionLogs = async () => {
    if (!isSupervisor) {
      showToast('Acesso restrito: somente o perfil Supervisor pode extrair logs de ações.', 'error');
      return;
    }
    if (filteredActionLogs.length === 0) {
      showToast('Nenhum log de ação encontrado com os filtros atuais.', 'warning');
      return;
    }

    setExportingKey('logs-actions');
    try {
      const ok = await exportUserActionLogsExcel(
        filteredActionLogs,
        buildFilterLabel(),
        department
      );
      if (ok) {
        logUserAction(
          'RELATORIOS',
          'EXPORTAR_LOGS_ACOES',
          `Extração de ${filteredActionLogs.length} registro(s) de log de ações de usuários`
        );
        showToast(
          `Log de ações de usuários exportado (${filteredActionLogs.length} registros).`,
          'success'
        );
      }
    } catch {
      showToast('Erro ao exportar logs de ações de usuários.', 'error');
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportAllSystemLogs = async () => {
    if (!isSupervisor) {
      showToast('Acesso restrito: somente o perfil Supervisor pode extrair todos os logs.', 'error');
      return;
    }

    setExportingKey('logs-all');
    try {
      const cyclePayload: ConsolidatedCycleAcceptanceInput[] = filteredCycles.map((c) => ({
        opDateKey: c.opDateKey,
        isCompleted: c.isCompleted,
        reportsCount: c.reportsCount,
        shiftsRegistered: c.shiftsRegistered,
        lots: c.filteredLots,
      }));

      const ok = await exportAllSystemLogsExcel({
        logs: filteredActionLogs,
        finalizedTrains: filteredFinalizedTrains.map((x) => x.train),
        cycleAcceptances: cyclePayload,
        filterLabel: buildFilterLabel(),
        requesterDepartment: department,
      });
      if (ok) {
        logUserAction(
          'RELATORIOS',
          'EXPORTAR_TODOS_LOGS',
          `Pacote completo de logs extraído (${filteredActionLogs.length} ações, ${filteredFinalizedTrains.length} comparativos, ${cyclePayload.length} ciclos)`
        );
        showToast('Pacote completo com todos os logs do sistema exportado em Excel.', 'success');
      } else {
        showToast('Não há registros disponíveis para exportar no pacote completo.', 'warning');
      }
    } catch {
      showToast('Erro ao gerar o pacote completo de logs.', 'error');
    } finally {
      setExportingKey(null);
    }
  };

  // Checkbox helpers
  const allVisibleCompSelected =
    paginatedFinalizedTrains.length > 0 &&
    paginatedFinalizedTrains.every((item) => Boolean(selectedTrainIds[item.train.id]));

  const toggleSelectAllVisibleComp = () => {
    setSelectedTrainIds((prev) => {
      const next = { ...prev };
      if (allVisibleCompSelected) {
        paginatedFinalizedTrains.forEach((item) => {
          delete next[item.train.id];
        });
      } else {
        paginatedFinalizedTrains.forEach((item) => {
          next[item.train.id] = true;
        });
      }
      return next;
    });
  };

  const allVisibleCyclesSelected =
    paginatedCycles.length > 0 &&
    paginatedCycles.every((c) => Boolean(selectedCycleKeys[c.opDateKey]));

  const toggleSelectAllVisibleCycles = () => {
    setSelectedCycleKeys((prev) => {
      const next = { ...prev };
      if (allVisibleCyclesSelected) {
        paginatedCycles.forEach((c) => {
          delete next[c.opDateKey];
        });
      } else {
        paginatedCycles.forEach((c) => {
          next[c.opDateKey] = true;
        });
      }
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Header Padronizado */}
      <div className="bg-gradient-to-r from-[#06182B] via-[#092645] to-[#071F38] border border-cyan-900/40 rounded-xl p-4 text-white flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-12 h-12 bg-white rounded-xl shadow-md border border-slate-200/90 flex items-center justify-center shrink-0">
            <EmblemaRelatoriosFA className="w-7 h-7" idSuffix="relat-top" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black text-white font-mono tracking-tight uppercase">
                RELATÓRIOS E EXPORTAÇÕES
              </h2>
              {isSupervisor && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono font-bold uppercase">
                  <ShieldCheck className="w-3 h-3" />
                  Acesso Supervisor
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              {isSupervisor
                ? 'Exportação de comparativos finalizados, consolidado de aceites e auditoria completa de logs de ações.'
                : 'Exportação de comparativos finalizados e consolidado de aceites de ciclos diários de relatórios de turno.'}
            </p>
          </div>
        </div>

        {/* Resumo rápido + Botão Extrair Todos os Logs (Exclusivo Supervisor) */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="bg-white/10 border border-white/15 rounded-lg px-3 py-1.5 text-right">
            <div className="text-[10px] font-mono uppercase text-cyan-200 tracking-wider">
              Comparativos
            </div>
            <div className="text-base font-black font-mono text-white leading-tight">
              {allFinalizedTrains.length}
            </div>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-lg px-3 py-1.5 text-right">
            <div className="text-[10px] font-mono uppercase text-cyan-200 tracking-wider">
              Ciclos c/ Aceite
            </div>
            <div className="text-base font-black font-mono text-white leading-tight">
              {allCyclesWithAcceptances.length}
            </div>
          </div>

          {isSupervisor && (
            <button
              type="button"
              disabled={exportingKey === 'logs-all'}
              onClick={handleExportAllSystemLogs}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-[#009698] hover:bg-[#00b0b3] disabled:bg-slate-600 text-white text-xs font-mono font-black uppercase rounded-lg shadow-sm transition-all cursor-pointer"
              title="Extrair pacote completo com Logs de Ações, Comparativos Finalizados e Aceites (Supervisor)"
            >
              {exportingKey === 'logs-all' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderArchive className="w-4 h-4" />
              )}
              <span>Extrair Todos os Logs</span>
            </button>
          )}
        </div>
      </div>

      {/* Navegação Interna dos Módulos de Exportação */}
      <div className="bg-white border border-slate-300 rounded-xl shadow-2xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 pt-2">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveSubTab('comparativos')}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-bold uppercase tracking-tight border-b-2 transition-all cursor-pointer whitespace-nowrap rounded-t-lg ${
                activeSubTab === 'comparativos'
                  ? 'border-[#009698] bg-white text-[#08213D] shadow-2xs'
                  : 'border-transparent text-slate-600 hover:text-[#08213D] hover:bg-slate-100/80'
              }`}
            >
              <Scale className="w-4 h-4 text-[#009698] shrink-0" />
              <span>Comparativos Finalizados</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                  activeSubTab === 'comparativos'
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {filteredFinalizedTrains.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('aceites_ciclos')}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-bold uppercase tracking-tight border-b-2 transition-all cursor-pointer whitespace-nowrap rounded-t-lg ${
                activeSubTab === 'aceites_ciclos'
                  ? 'border-[#009698] bg-white text-[#08213D] shadow-2xs'
                  : 'border-transparent text-slate-600 hover:text-[#08213D] hover:bg-slate-100/80'
              }`}
            >
              <CalendarRange className="w-4 h-4 text-[#0284C7] shrink-0" />
              <span>Consolidado de Aceites (Ciclos Diários)</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                  activeSubTab === 'aceites_ciclos'
                    ? 'bg-sky-100 text-sky-800 border border-sky-300'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {filteredCycles.length}
              </span>
            </button>

            {/* Aba Exclusiva para Supervisor */}
            {isSupervisor && (
              <button
                type="button"
                onClick={() => setActiveSubTab('logs_usuarios')}
                className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-bold uppercase tracking-tight border-b-2 transition-all cursor-pointer whitespace-nowrap rounded-t-lg ${
                  activeSubTab === 'logs_usuarios'
                    ? 'border-[#08213D] bg-white text-[#08213D] shadow-2xs'
                    : 'border-transparent text-slate-600 hover:text-[#08213D] hover:bg-slate-100/80'
                }`}
              >
                <History className="w-4 h-4 text-[#08213D] shrink-0" />
                <span>Logs de Ações de Usuários</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                    activeSubTab === 'logs_usuarios'
                      ? 'bg-[#08213D] text-cyan-200'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {filteredActionLogs.length}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Barra de Filtros Padronizada */}
        <div className="p-3.5 bg-slate-50/60 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-mono font-bold text-slate-600 uppercase flex items-center gap-1 mr-1">
                <Filter className="w-3.5 h-3.5 text-[#009698]" />
                Período:
              </span>
              {(
                [
                  { id: 'TODOS', label: 'Todos' },
                  { id: 'HOJE', label: 'Hoje' },
                  { id: '7D', label: '7 dias' },
                  { id: '30D', label: '30 dias' },
                  { id: 'MES', label: 'Este mês' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyQuickPeriod(p.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono font-bold transition-all cursor-pointer border ${
                    activeQuickPeriod === p.id
                      ? 'bg-[#08213D] text-white border-[#08213D]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpar Filtros
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
            {/* Data Inicial */}
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase mb-1">
                Data Inicial
              </label>
              <input
                type="date"
                value={startDateFilter}
                onChange={(e) => {
                  setStartDateFilter(e.target.value);
                  setActiveQuickPeriod('CUSTOM');
                  setCompPage(1);
                  setCyclePage(1);
                  setLogPage(1);
                }}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:border-[#009698]"
              />
            </div>

            {/* Data Final */}
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase mb-1">
                Data Final
              </label>
              <input
                type="date"
                value={endDateFilter}
                onChange={(e) => {
                  setEndDateFilter(e.target.value);
                  setActiveQuickPeriod('CUSTOM');
                  setCompPage(1);
                  setCyclePage(1);
                  setLogPage(1);
                }}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:border-[#009698]"
              />
            </div>

            {/* Filtros específicos da aba */}
            {activeSubTab === 'logs_usuarios' && isSupervisor ? (
              <>
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase mb-1">
                    Departamento
                  </label>
                  <select
                    value={logDeptFilter}
                    onChange={(e) => {
                      setLogDeptFilter(e.target.value as 'ALL' | 'supervisor' | 'assistente');
                      setLogPage(1);
                    }}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-[#009698]"
                  >
                    <option value="ALL">Todos</option>
                    <option value="supervisor">Supervisor</option>
                    <option value="assistente">Assistente</option>
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase mb-1">
                    Módulo
                  </label>
                  <select
                    value={logModuleFilter}
                    onChange={(e) => {
                      setLogModuleFilter(e.target.value as 'ALL' | AuditModule);
                      setLogPage(1);
                    }}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-[#009698]"
                  >
                    <option value="ALL">Todos Módulos</option>
                    {(Object.keys(AUDIT_MODULE_LABELS) as AuditModule[]).map((mod) => (
                      <option key={mod} value={mod}>
                        {AUDIT_MODULE_LABELS[mod]}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase mb-1">
                    Terminal
                  </label>
                  <select
                    value={terminalFilter}
                    onChange={(e) => {
                      setTerminalFilter(e.target.value as 'ALL' | 'TEG' | 'TEAG');
                      setCompPage(1);
                      setCyclePage(1);
                    }}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-[#009698]"
                  >
                    <option value="ALL">Todos (TEG + TEAG)</option>
                    <option value="TEG">TEG (Laranja)</option>
                    <option value="TEAG">TEAG (Azul)</option>
                  </select>
                </div>

                {activeSubTab === 'comparativos' ? (
                  <div className="lg:col-span-2">
                    <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase mb-1">
                      Ferrovia
                    </label>
                    <select
                      value={railroadFilter}
                      onChange={(e) => {
                        setRailroadFilter(e.target.value);
                        setCompPage(1);
                      }}
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-[#009698]"
                    >
                      <option value="ALL">Todas Ferrovias</option>
                      {availableRailroads.map((rr) => (
                        <option key={rr} value={rr}>
                          {rr}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="lg:col-span-2">
                    <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase mb-1">
                      Status do Ciclo
                    </label>
                    <select
                      value={cycleStatusFilter}
                      onChange={(e) => {
                        setCycleStatusFilter(e.target.value as 'TODOS' | 'FECHADOS' | 'ANDAMENTO');
                        setCyclePage(1);
                      }}
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-[#009698]"
                    >
                      <option value="TODOS">Todos os Ciclos</option>
                      <option value="FECHADOS">Fechados (01x07)</option>
                      <option value="ANDAMENTO">Em Andamento</option>
                    </select>
                  </div>
                )}
              </>
            )}

            {/* Busca */}
            <div className="lg:col-span-4">
              <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase mb-1">
                Busca Rápida
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCompPage(1);
                    setCyclePage(1);
                    setLogPage(1);
                  }}
                  placeholder={
                    activeSubTab === 'comparativos'
                      ? 'Prefixo, cliente, produto, origem...'
                      : activeSubTab === 'aceites_ciclos'
                      ? 'Data do ciclo, prefixo, cliente, origem, CNPJ...'
                      : 'Usuário, e-mail, ação, detalhes, prefixo...'
                  }
                  className="w-full h-9 pl-8 pr-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#009698]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* ABA 1: COMPARATIVOS FINALIZADOS                                   */}
        {/* ================================================================= */}
        {activeSubTab === 'comparativos' && (
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-slate-500">
                  Comparativos Finalizados
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black font-mono text-[#08213D]">
                    {compKpis.count}
                  </span>
                  <span className="text-[11px] text-emerald-700 font-bold">concluídos</span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-slate-500">
                  Total de Vagões
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black font-mono text-[#08213D]">
                    {compKpis.wagons.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">unidades</span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-slate-500">
                  Peso Líquido Terminal
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-xl font-black font-mono text-[#009698]">
                    {compKpis.liqTermTon.toLocaleString('pt-BR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono font-bold">t</span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-slate-500">
                  Variação Bruto Acumulada
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span
                    className={`text-xl font-black font-mono ${
                      compKpis.diffKg < -500
                        ? 'text-red-600'
                        : compKpis.diffKg > 500
                        ? 'text-blue-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {compKpis.diffKg > 0 ? '+' : ''}
                    {compKpis.diffKg.toLocaleString('pt-BR')} kg
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    ({compKpis.diffPct > 0 ? '+' : ''}
                    {compKpis.diffPct.toFixed(2)}%)
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50/70 border border-emerald-200 rounded-lg p-3">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {selectedFinalizedTrains.length > 0 ? (
                  <span>
                    <strong className="font-mono text-emerald-900">
                      {selectedFinalizedTrains.length}
                    </strong>{' '}
                    comparativo(s) selecionado(s) para exportação consolidada.
                  </span>
                ) : (
                  <span>
                    Exportação consolidada incluirá os{' '}
                    <strong className="font-mono text-emerald-900">
                      {filteredFinalizedTrains.length}
                    </strong>{' '}
                    comparativo(s) filtrado(s) (Resumo + Detalhamento Vagão a Vagão).
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {selectedFinalizedTrains.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTrainIds({})}
                    className="px-3 py-2 text-xs font-mono font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
                  >
                    Limpar Seleção
                  </button>
                )}
                <button
                  type="button"
                  disabled={
                    filteredFinalizedTrains.length === 0 || exportingKey === 'comp-consolidated'
                  }
                  onClick={handleExportConsolidatedComparatives}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-mono font-black uppercase rounded-lg shadow-xs transition-all cursor-pointer"
                >
                  {exportingKey === 'comp-consolidated' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4" />
                  )}
                  <span>
                    {selectedFinalizedTrains.length > 0
                      ? `Exportar ${selectedFinalizedTrains.length} Selecionado(s) (.xlsx)`
                      : 'Exportar Consolidado (.xlsx)'}
                  </span>
                </button>
              </div>
            </div>

            {filteredFinalizedTrains.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl p-10 text-center bg-slate-50/50">
                <Scale className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
                <h3 className="text-sm font-black font-mono text-slate-700 uppercase">
                  Nenhum comparativo finalizado encontrado
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  {allFinalizedTrains.length === 0
                    ? 'Os comparativos aparecem aqui automaticamente assim que uma composição é concluída no Comparativo Digital.'
                    : 'Ajuste o período, terminal ou termo de busca para visualizar outros comparativos finalizados.'}
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#08213D] text-white text-[10px] font-mono uppercase tracking-wider">
                        <th className="py-2.5 px-3 w-10 text-center">
                          <button
                            type="button"
                            onClick={toggleSelectAllVisibleComp}
                            className="inline-flex items-center justify-center text-white/90 hover:text-white cursor-pointer"
                            title="Selecionar todos desta página"
                          >
                            {allVisibleCompSelected ? (
                              <CheckSquare className="w-4 h-4 text-cyan-300" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                        </th>
                        <th className="py-2.5 px-3">Prefixo / Terminal</th>
                        <th className="py-2.5 px-3">Data / Hora Aceite</th>
                        <th className="py-2.5 px-3">Ferrovia / Produto</th>
                        <th className="py-2.5 px-3">Cliente(s)</th>
                        <th className="py-2.5 px-3 text-center">Vagões</th>
                        <th className="py-2.5 px-3 text-right">Bruto Origem (t)</th>
                        <th className="py-2.5 px-3 text-right">Bruto Term. (t)</th>
                        <th className="py-2.5 px-3 text-right">Líquido (t)</th>
                        <th className="py-2.5 px-3 text-right">Variação</th>
                        <th className="py-2.5 px-3 text-right">Exportação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {paginatedFinalizedTrains.map(({ train, summary, displayDate }) => {
                        const isSelected = Boolean(selectedTrainIds[train.id]);
                        const isTeg = summary.terminalUnit === 'TEG';
                        const isExporting = exportingKey === `comp-${train.id}`;

                        return (
                          <tr
                            key={train.id}
                            className={`transition-colors ${
                              isSelected ? 'bg-cyan-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedTrainIds((prev) => ({
                                    ...prev,
                                    [train.id]: !prev[train.id],
                                  }))
                                }
                                className="inline-flex items-center justify-center text-slate-500 hover:text-[#08213D] cursor-pointer"
                              >
                                {isSelected ? (
                                  <CheckSquare className="w-4 h-4 text-[#009698]" />
                                ) : (
                                  <Square className="w-4 h-4" />
                                )}
                              </button>
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-black text-white ${
                                    isTeg ? 'bg-[#E65100]' : 'bg-[#0284C7]'
                                  }`}
                                >
                                  {summary.terminalUnit}
                                </span>
                                <span className="font-mono font-black text-[#08213D]">
                                  {train.trainCode}
                                </span>
                              </div>
                            </td>

                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                              <div className="font-bold">{displayDate}</div>
                              <div className="text-slate-500 flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {train.acceptanceTime || train.dockingTime || '--:--'}
                              </div>
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="font-mono font-bold text-slate-800 text-[11px]">
                                {train.railroad || '-'}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {train.commodity || '-'}
                              </div>
                            </td>

                            <td className="py-2.5 px-3 max-w-[180px]">
                              <div
                                className="font-bold text-slate-800 truncate"
                                title={summary.uniqueClients.join(', ')}
                              >
                                {summary.uniqueClients.join(', ') || '-'}
                              </div>
                              {summary.uniqueOrigins.length > 0 && (
                                <div
                                  className="text-[10px] text-slate-500 truncate"
                                  title={summary.uniqueOrigins.join(', ')}
                                >
                                  {summary.uniqueOrigins.join(', ')}
                                </div>
                              )}
                            </td>

                            <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-800">
                              {summary.totalWagons}
                            </td>

                            <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                              {formatKgToTon(summary.totalBrutoOrigemKg)}
                            </td>

                            <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                              {formatKgToTon(summary.totalBrutoTerminalKg)}
                            </td>

                            <td className="py-2.5 px-3 text-right font-mono font-black text-[#08213D]">
                              {formatKgToTon(summary.totalLiquidoTerminalKg)}
                            </td>

                            <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                              <div
                                className={`font-black ${
                                  summary.totalDiffBrutoKg < -500
                                    ? 'text-red-600'
                                    : summary.totalDiffBrutoKg > 500
                                    ? 'text-blue-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {summary.totalDiffBrutoKg > 0 ? '+' : ''}
                                {summary.totalDiffBrutoKg.toLocaleString('pt-BR')} kg
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {summary.totalDiffPercent > 0 ? '+' : ''}
                                {summary.totalDiffPercent.toFixed(2)}%
                              </div>
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={isExporting}
                                  onClick={() => handleExportSingleComparative(train)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-md text-[11px] font-mono font-bold transition-colors cursor-pointer"
                                  title="Baixar relatório completo deste comparativo em Excel"
                                >
                                  {isExporting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5" />
                                  )}
                                  <span>Excel</span>
                                </button>
                                {onOpenComparative && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenComparative(train.id)}
                                    className="inline-flex items-center gap-1 px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-md text-[11px] font-mono font-bold transition-colors cursor-pointer"
                                    title="Abrir comparativo completo"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="bg-slate-50 border-t border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-slate-600 font-mono">
                    <span>
                      Mostrando{' '}
                      <strong>
                        {(safeCompPage - 1) * compPerPage + 1}–
                        {Math.min(safeCompPage * compPerPage, filteredFinalizedTrains.length)}
                      </strong>{' '}
                      de <strong>{filteredFinalizedTrains.length}</strong>
                    </span>
                    <select
                      value={compPerPage}
                      onChange={(e) => {
                        setCompPerPage(Number(e.target.value));
                        setCompPage(1);
                      }}
                      className="h-7 px-2 bg-white border border-slate-300 rounded text-[11px] font-mono font-bold text-slate-700"
                    >
                      <option value={10}>10 / pág</option>
                      <option value={20}>20 / pág</option>
                      <option value={50}>50 / pág</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeCompPage <= 1}
                      onClick={() => setCompPage((p) => Math.max(1, p - 1))}
                      className="p-1.5 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4 text-slate-700" />
                    </button>
                    <span className="px-2.5 font-mono font-bold text-slate-700">
                      {safeCompPage} / {compTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeCompPage >= compTotalPages}
                      onClick={() => setCompPage((p) => Math.min(compTotalPages, p + 1))}
                      className="p-1.5 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronRight className="w-4 h-4 text-slate-700" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* ABA 2: CONSOLIDADO DE ACEITES DE CICLOS DIÁRIOS                   */}
        {/* ================================================================= */}
        {activeSubTab === 'aceites_ciclos' && (
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-slate-500">
                  Ciclos Diários no Período
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black font-mono text-[#08213D]">
                    {cycleKpis.cyclesCount}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">ciclos (07h–07h)</span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-slate-500">
                  Total de Aceites / Lotes
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black font-mono text-[#009698]">
                    {cycleKpis.totalLots}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">
                    ({cycleKpis.totalWagons.toLocaleString('pt-BR')} vagões)
                  </span>
                </div>
              </div>

              <div className="bg-orange-50/70 border border-orange-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-orange-800">
                  Consolidado TEG
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black font-mono text-[#E65100]">
                    {cycleKpis.tegWagons.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-[11px] font-mono text-orange-800 font-bold">
                    vagões ({cycleKpis.tegLots} lotes)
                  </span>
                </div>
              </div>

              <div className="bg-sky-50/70 border border-sky-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-sky-800">
                  Consolidado TEAG
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black font-mono text-[#0284C7]">
                    {cycleKpis.teagWagons.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-[11px] font-mono text-sky-800 font-bold">
                    vagões ({cycleKpis.teagLots} lotes)
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-sky-50/70 border border-sky-200 rounded-lg p-3">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <Layers className="w-4 h-4 text-[#0284C7] shrink-0" />
                {selectedCycles.length > 0 ? (
                  <span>
                    <strong className="font-mono text-sky-950">{selectedCycles.length}</strong>{' '}
                    ciclo(s) selecionado(s) para consolidado (Resumo + TEG + TEAG + Base Unificada).
                  </span>
                ) : (
                  <span>
                    Consolidado incluirá os{' '}
                    <strong className="font-mono text-sky-950">{filteredCycles.length}</strong>{' '}
                    ciclo(s) filtrado(s) com aceites deduplicados por turno e horários sincronizados com o Comparativo.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {selectedCycles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCycleKeys({})}
                    className="px-3 py-2 text-xs font-mono font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
                  >
                    Limpar Seleção
                  </button>
                )}
                <button
                  type="button"
                  disabled={filteredCycles.length === 0 || exportingKey === 'cycles-consolidated'}
                  onClick={handleExportConsolidatedCycles}
                  className="flex items-center gap-2 px-4 py-2 bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-mono font-black uppercase rounded-lg shadow-xs transition-all cursor-pointer"
                >
                  {exportingKey === 'cycles-consolidated' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4" />
                  )}
                  <span>
                    {selectedCycles.length > 0
                      ? `Exportar ${selectedCycles.length} Ciclo(s) (.xlsx)`
                      : 'Exportar Consolidado de Aceites (.xlsx)'}
                  </span>
                </button>
              </div>
            </div>

            {filteredCycles.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl p-10 text-center bg-slate-50/50">
                <CalendarRange className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
                <h3 className="text-sm font-black font-mono text-slate-700 uppercase">
                  Nenhum ciclo diário com aceites encontrado
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  {allCyclesWithAcceptances.length === 0
                    ? 'Registre lotes de aceite nos relatórios de turno para gerar o consolidado diário por ciclo operacional.'
                    : 'Ajuste os filtros de período, terminal, status ou busca para exibir os ciclos disponíveis.'}
                </p>
                {allCyclesWithAcceptances.length === 0 && onNavigateToShiftReport && (
                  <button
                    type="button"
                    onClick={onNavigateToShiftReport}
                    className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#08213D] hover:bg-[#0c3159] text-white text-xs font-mono font-bold rounded-lg transition-colors cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Ir para Relatório de Turno</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#08213D] text-white text-[10px] font-mono uppercase tracking-wider">
                        <th className="py-2.5 px-3 w-10 text-center">
                          <button
                            type="button"
                            onClick={toggleSelectAllVisibleCycles}
                            className="inline-flex items-center justify-center text-white/90 hover:text-white cursor-pointer"
                            title="Selecionar todos os ciclos desta página"
                          >
                            {allVisibleCyclesSelected ? (
                              <CheckSquare className="w-4 h-4 text-cyan-300" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                        </th>
                        <th className="py-2.5 px-3">Ciclo Operacional</th>
                        <th className="py-2.5 px-3">Status / Turnos</th>
                        <th className="py-2.5 px-3 text-center">TEG (Lotes / Vagões)</th>
                        <th className="py-2.5 px-3 text-center">TEAG (Lotes / Vagões)</th>
                        <th className="py-2.5 px-3 text-center">Total Aceites</th>
                        <th className="py-2.5 px-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {paginatedCycles.map((cycle) => {
                        const isSelected = Boolean(selectedCycleKeys[cycle.opDateKey]);
                        const isExpanded = Boolean(expandedCycleKeys[cycle.opDateKey]);
                        const isExporting = exportingKey === `cycle-${cycle.opDateKey}`;

                        return (
                          <React.Fragment key={cycle.opDateKey}>
                            <tr
                              className={`transition-colors ${
                                isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-3 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedCycleKeys((prev) => ({
                                      ...prev,
                                      [cycle.opDateKey]: !prev[cycle.opDateKey],
                                    }))
                                  }
                                  className="inline-flex items-center justify-center text-slate-500 hover:text-[#08213D] cursor-pointer"
                                >
                                  {isSelected ? (
                                    <CheckSquare className="w-4 h-4 text-[#0284C7]" />
                                  ) : (
                                    <Square className="w-4 h-4" />
                                  )}
                                </button>
                              </td>

                              <td className="py-3 px-3">
                                <div className="font-mono font-black text-[#08213D] text-sm">
                                  {cycle.opDateKey}
                                </div>
                                <div className="text-[10px] font-mono text-slate-500">
                                  Ciclo 07:00 às 07:00
                                </div>
                              </td>

                              <td className="py-3 px-3">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-black uppercase border ${
                                      cycle.isCompleted
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                        : 'bg-amber-50 text-amber-800 border-amber-300'
                                    }`}
                                  >
                                    {cycle.isCompleted ? 'Fechado (01x07)' : 'Em Andamento'}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                                  {SHIFT_SEQUENCE.map((sh) => {
                                    const present = cycle.shiftsRegistered.includes(sh);
                                    return (
                                      <span
                                        key={sh}
                                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                                          present
                                            ? 'bg-slate-800 text-white'
                                            : 'bg-slate-100 text-slate-400 border border-slate-200'
                                        }`}
                                      >
                                        {sh}
                                      </span>
                                    );
                                  })}
                                </div>
                              </td>

                              <td className="py-3 px-3 text-center font-mono">
                                <span className="font-black text-[#E65100]">
                                  {cycle.tegLotsCount}
                                </span>
                                <span className="text-slate-400 mx-1">/</span>
                                <span className="font-bold text-slate-700">
                                  {cycle.tegWagons} vag.
                                </span>
                              </td>

                              <td className="py-3 px-3 text-center font-mono">
                                <span className="font-black text-[#0284C7]">
                                  {cycle.teagLotsCount}
                                </span>
                                <span className="text-slate-400 mx-1">/</span>
                                <span className="font-bold text-slate-700">
                                  {cycle.teagWagons} vag.
                                </span>
                              </td>

                              <td className="py-3 px-3 text-center font-mono">
                                <div className="font-black text-[#08213D]">
                                  {cycle.filteredLots.length} lote(s)
                                </div>
                                <div className="text-[11px] text-slate-600 font-bold">
                                  {cycle.totalWagons.toLocaleString('pt-BR')} vagões
                                </div>
                              </td>

                              <td className="py-3 px-3">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedCycleKeys((prev) => ({
                                        ...prev,
                                        [cycle.opDateKey]: !prev[cycle.opDateKey],
                                      }))
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-md text-[11px] font-mono font-bold transition-colors cursor-pointer"
                                  >
                                    {isExpanded ? (
                                      <>
                                        <ChevronUp className="w-3.5 h-3.5" />
                                        <span>Ocultar</span>
                                      </>
                                    ) : (
                                      <>
                                        <ChevronDown className="w-3.5 h-3.5" />
                                        <span>Prévia</span>
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isExporting}
                                    onClick={() => handleExportSingleCycle(cycle)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-md text-[11px] font-mono font-bold transition-colors cursor-pointer"
                                    title="Baixar planilha Excel de aceites deste ciclo"
                                  >
                                    {isExporting ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Download className="w-3.5 h-3.5" />
                                    )}
                                    <span>Excel</span>
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className="bg-slate-50/90">
                                <td colSpan={7} className="p-3 border-t border-slate-200">
                                  <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                                    <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                                      <span className="text-[11px] font-mono font-black text-slate-700 uppercase flex items-center gap-1.5">
                                        <Train className="w-3.5 h-3.5 text-[#009698]" />
                                        Lotes de Aceite do Ciclo {cycle.opDateKey} ({cycle.filteredLots.length})
                                      </span>
                                    </div>
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-left border-collapse text-[11px]">
                                        <thead>
                                          <tr className="bg-slate-50 text-slate-600 font-mono uppercase text-[10px] border-b border-slate-200">
                                            <th className="py-2 px-2.5">Terminal</th>
                                            <th className="py-2 px-2.5">Data</th>
                                            <th className="py-2 px-2.5">Hora</th>
                                            <th className="py-2 px-2.5">Prefixo</th>
                                            <th className="py-2 px-2.5 text-center">Vagões</th>
                                            <th className="py-2 px-2.5">Produto</th>
                                            <th className="py-2 px-2.5">Ferrovia</th>
                                            <th className="py-2 px-2.5">Cliente</th>
                                            <th className="py-2 px-2.5">CNPJ Origem</th>
                                            <th className="py-2 px-2.5">Nome Origem</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                          {cycle.filteredLots.map((lot, idx) => {
                                            const isTeg = (lot.terminalUnit || 'TEG') === 'TEG';
                                            return (
                                              <tr key={lot.id || `${cycle.opDateKey}-${idx}`} className="hover:bg-slate-50">
                                                <td className="py-1.5 px-2.5">
                                                  <span
                                                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-black text-white ${
                                                      isTeg ? 'bg-[#E65100]' : 'bg-[#0284C7]'
                                                    }`}
                                                  >
                                                    {isTeg ? 'TEG' : 'TEAG'}
                                                  </span>
                                                </td>
                                                <td className="py-1.5 px-2.5 font-mono text-slate-700">
                                                  {lot.date || '-'}
                                                </td>
                                                <td className="py-1.5 px-2.5 font-mono font-bold text-emerald-700">
                                                  {lot.acceptanceTime || '--:--'}
                                                </td>
                                                <td className="py-1.5 px-2.5 font-mono font-black text-[#08213D]">
                                                  {lot.trainCode || '-'}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-center font-mono font-bold text-slate-800">
                                                  {lot.wagonsCount || 0}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-slate-700">
                                                  {lot.product || lot.commodity || '-'}
                                                </td>
                                                <td className="py-1.5 px-2.5 font-mono text-slate-700">
                                                  {lot.railroad || '-'}
                                                </td>
                                                <td className="py-1.5 px-2.5 font-bold text-slate-800">
                                                  {lot.client || '-'}
                                                </td>
                                                <td className="py-1.5 px-2.5 font-mono text-slate-600">
                                                  {lot.cnpjTransbordo || '-'}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-slate-700">
                                                  {lot.originName || '-'}
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="bg-slate-50 border-t border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-slate-600 font-mono">
                    <span>
                      Mostrando{' '}
                      <strong>
                        {(safeCyclePage - 1) * cyclePerPage + 1}–
                        {Math.min(safeCyclePage * cyclePerPage, filteredCycles.length)}
                      </strong>{' '}
                      de <strong>{filteredCycles.length}</strong> ciclos
                    </span>
                    <select
                      value={cyclePerPage}
                      onChange={(e) => {
                        setCyclePerPage(Number(e.target.value));
                        setCyclePage(1);
                      }}
                      className="h-7 px-2 bg-white border border-slate-300 rounded text-[11px] font-mono font-bold text-slate-700"
                    >
                      <option value={8}>8 / pág</option>
                      <option value={15}>15 / pág</option>
                      <option value={30}>30 / pág</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeCyclePage <= 1}
                      onClick={() => setCyclePage((p) => Math.max(1, p - 1))}
                      className="p-1.5 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4 text-slate-700" />
                    </button>
                    <span className="px-2.5 font-mono font-bold text-slate-700">
                      {safeCyclePage} / {cycleTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeCyclePage >= cycleTotalPages}
                      onClick={() => setCyclePage((p) => Math.min(cycleTotalPages, p + 1))}
                      className="p-1.5 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronRight className="w-4 h-4 text-slate-700" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* ABA 3: LOGS DE AÇÕES DE USUÁRIOS (EXCLUSIVO SUPERVISOR)           */}
        {/* ================================================================= */}
        {activeSubTab === 'logs_usuarios' && isSupervisor && (
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-slate-500">
                  Ações Registradas
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black font-mono text-[#08213D]">
                    {logKpis.total}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">eventos</span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-slate-500">
                  Usuários no Período
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black font-mono text-[#009698]">
                    {logKpis.uniqueUsers}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">ativos</span>
                </div>
              </div>

              <div className="bg-cyan-50/70 border border-cyan-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-[#08213D]">
                  Ações de Supervisores
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black font-mono text-[#0369A1]">
                    {logKpis.supervisorCount}
                  </span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] font-mono font-bold uppercase text-slate-600">
                  Ações de Assistentes
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-black font-mono text-slate-700">
                    {logKpis.assistantCount}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-100 border border-slate-300 rounded-lg p-3">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <ShieldCheck className="w-4 h-4 text-[#08213D] shrink-0" />
                <span>
                  Auditoria exclusiva do perfil <strong>Supervisor</strong> — histórico completo de
                  ações realizadas no sistema.
                </span>
              </div>

              <button
                type="button"
                disabled={filteredActionLogs.length === 0 || exportingKey === 'logs-actions'}
                onClick={handleExportUserActionLogs}
                className="flex items-center gap-2 px-4 py-2 bg-[#08213D] hover:bg-[#0c3159] disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-mono font-black uppercase rounded-lg shadow-xs transition-all cursor-pointer"
              >
                {exportingKey === 'logs-actions' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4 text-cyan-300" />
                )}
                <span>Extrair Logs de Ações (.xlsx)</span>
              </button>
            </div>

            {filteredActionLogs.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl p-10 text-center bg-slate-50/50">
                <History className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
                <h3 className="text-sm font-black font-mono text-slate-700 uppercase">
                  Nenhum registro de ação encontrado
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  As ações realizadas pelos usuários (login, relatórios, aceites, comparativos e
                  exportações) aparecem automaticamente aqui em tempo real.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#08213D] text-white text-[10px] font-mono uppercase tracking-wider">
                        <th className="py-2.5 px-3">Data / Hora</th>
                        <th className="py-2.5 px-3">Usuário</th>
                        <th className="py-2.5 px-3">Departamento</th>
                        <th className="py-2.5 px-3">Módulo</th>
                        <th className="py-2.5 px-3">Ação</th>
                        <th className="py-2.5 px-3">Detalhes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {paginatedActionLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            <div className="font-bold">{log.dateBR || log.dateIso}</div>
                            <div className="text-slate-500">{log.timeBR}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{log.userName}</div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {log.userEmail}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-black uppercase ${
                                log.department === 'supervisor'
                                  ? 'bg-cyan-100 text-[#08213D] border border-cyan-300'
                                  : 'bg-slate-200 text-slate-700 border border-slate-300'
                              }`}
                            >
                              {log.department}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {AUDIT_MODULE_LABELS[log.module] || log.module}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-[#08213D] text-[11px] whitespace-nowrap">
                            {log.action}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 max-w-md">
                            {log.details}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="bg-slate-50 border-t border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-slate-600 font-mono">
                    <span>
                      Mostrando{' '}
                      <strong>
                        {(safeLogPage - 1) * logPerPage + 1}–
                        {Math.min(safeLogPage * logPerPage, filteredActionLogs.length)}
                      </strong>{' '}
                      de <strong>{filteredActionLogs.length}</strong> registros
                    </span>
                    <select
                      value={logPerPage}
                      onChange={(e) => {
                        setLogPerPage(Number(e.target.value));
                        setLogPage(1);
                      }}
                      className="h-7 px-2 bg-white border border-slate-300 rounded text-[11px] font-mono font-bold text-slate-700"
                    >
                      <option value={15}>15 / pág</option>
                      <option value={30}>30 / pág</option>
                      <option value={50}>50 / pág</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeLogPage <= 1}
                      onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                      className="p-1.5 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4 text-slate-700" />
                    </button>
                    <span className="px-2.5 font-mono font-bold text-slate-700">
                      {safeLogPage} / {logTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeLogPage >= logTotalPages}
                      onClick={() => setLogPage((p) => Math.min(logTotalPages, p + 1))}
                      className="p-1.5 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronRight className="w-4 h-4 text-slate-700" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
