import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useRailway } from '../context/RailwayContext';
import { ShiftReport, ShiftHorario } from '../types';
import { DetalhamentoAceiteModal } from './DetalhamentoAceiteModal';
import {
  groupReportsByOperationalDay,
  getCurrentOperationalDayKey,
} from '../utils/operationalDay';
import { dateToIsoKey } from '../utils/firebaseDatabase';
import { isTrainComparativoOk } from '../utils/wagonAnalysis';
import { formatDateBR, formatDateTimeBR, getTerminalDescargaSummary } from '../utils/formatters';
import {
  exportSingleReportAcceptance,
  exportCycleAcceptance,
  getReportAcceptanceLots,
} from '../utils/exportAcceptanceExcel';
import { openReportPdfPrintView } from '../utils/printReportPdf';
import {
  FileText,
  Building2,
  CheckCircle2,
  Train,
  Plus,
  AlertCircle,
  Calendar,
  CalendarRange,
  RotateCw,
  User,
  Truck,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  Filter,
  RotateCcw,
  Trash2,
  Lock,
  X,
  KeyRound,
  Zap,
  Pencil,
  FileEdit,
  Clock,
  FileSpreadsheet,
  Download,
  Mail,
  Layers,
} from 'lucide-react';
import { EmblemaRelatorioTurnoFA } from './EmblemasModulosFA';
import { EnvioEmailRelatorioModal } from './EnvioEmailRelatorioModal';
import {
  normalizeWagonPositions,
  getWagonPositionRowTotal,
  getWagonPositionColumnTotals,
} from '../utils/wagonPositions';

interface RelatorioTurnoViewProps {
  onCreateClick: (targetOpDateKey?: string, targetShiftHorario?: ShiftHorario) => void;
  onEditClick: (report: ShiftReport) => void;
  onOpenTrainSequence: (trainId: string) => void;
  autoExpandCycleTrigger?: number;
  onAutoExpandConsumed?: () => void;
}

export const RelatorioTurnoView: React.FC<RelatorioTurnoViewProps> = ({
  onCreateClick,
  onEditClick,
  onOpenTrainSequence,
  autoExpandCycleTrigger,
  onAutoExpandConsumed,
}) => {
  const { shiftReports, trains, deleteShiftReport, operationalCycles } = useRailway();
  const opGroups = useMemo(
    () => groupReportsByOperationalDay(shiftReports, operationalCycles),
    [shiftReports, operationalCycles]
  );

  // Filtros de busca por data, status e termo + paginação
  const [startDateFilter, setStartDateFilter] = useState<string>('');
  const [endDateFilter, setEndDateFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'ANDAMENTO' | 'FINALIZADOS'>('TODOS');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeQuickPeriod, setActiveQuickPeriod] = useState<'TODOS' | 'HOJE' | '7D' | '30D' | 'MES' | 'CUSTOM'>('TODOS');
  const [itemsPerPage, setItemsPerPage] = useState<number>(5);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  const shiftIsoDays = (baseIso: string, deltaDays: number): string => {
    const [y, m, d] = baseIso.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };

  const applyQuickPeriod = (period: 'TODOS' | 'HOJE' | '7D' | '30D' | 'MES') => {
    const todayIso = dateToIsoKey(getCurrentOperationalDayKey());
    setActiveQuickPeriod(period);
    setCurrentPage(1);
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

  const clearAllFilters = () => {
    setStartDateFilter('');
    setEndDateFilter('');
    setStatusFilter('TODOS');
    setSearchQuery('');
    setActiveQuickPeriod('TODOS');
    setCurrentPage(1);
  };

  const hasActiveFilters = Boolean(
    startDateFilter || endDateFilter || statusFilter !== 'TODOS' || searchQuery.trim()
  );

  const filteredOpGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return opGroups.filter((group) => {
      const groupIso = dateToIsoKey(group.opDateKey);

      if (startDateFilter && groupIso < startDateFilter) return false;
      if (endDateFilter && groupIso > endDateFilter) return false;

      if (statusFilter === 'ANDAMENTO' && group.isCompleted) return false;
      if (statusFilter === 'FINALIZADOS' && !group.isCompleted) return false;

      if (q) {
        const matchesCycleDate =
          group.opDateKey.toLowerCase().includes(q) || groupIso.includes(q);
        if (matchesCycleDate) return true;

        const matchesAnyReport = group.reports.some((r) => {
          if ((r.balancistaName || '').toLowerCase().includes(q)) return true;
          if ((r.reportNumber || '').toLowerCase().includes(q)) return true;
          if ((r.shiftHorario || '').toLowerCase().includes(q)) return true;
          if ((r.shiftLetter || '').toLowerCase().includes(q)) return true;
          if ((r.date || '').toLowerCase().includes(q)) return true;
          if ((r.occurrences || '').toLowerCase().includes(q)) return true;
          if (
            (r.railwayItems || []).some(
              (it) =>
                (it.trainCode || '').toLowerCase().includes(q) ||
                (it.client || '').toLowerCase().includes(q)
            )
          ) {
            return true;
          }
          if (
            (r.wagonPositions || []).some((wp) =>
              (wp.clientLabel || '').toLowerCase().includes(q)
            )
          ) {
            return true;
          }
          return false;
        });
        if (!matchesAnyReport) return false;
      }

      return true;
    });
  }, [opGroups, startDateFilter, endDateFilter, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredOpGroups.length / itemsPerPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedOpGroups = useMemo(() => {
    const startIdx = (safeCurrentPage - 1) * itemsPerPage;
    return filteredOpGroups.slice(startIdx, startIdx + itemsPerPage);
  }, [filteredOpGroups, safeCurrentPage, itemsPerPage]);

  const filteredReportsCount = useMemo(
    () => filteredOpGroups.reduce((sum, g) => sum + g.reports.length, 0),
    [filteredOpGroups]
  );

  const goToPage = (page: number) => {
    const clamped = Math.max(1, Math.min(totalPages, page));
    setCurrentPage(clamped);
    if (listTopRef.current) {
      listTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const getVisiblePageNumbers = (): (number | 'ellipsis')[] => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: (number | 'ellipsis')[] = [1];
    const start = Math.max(2, safeCurrentPage - 1);
    const end = Math.min(totalPages - 1, safeCurrentPage + 1);
    if (start > 2) pages.push('ellipsis');
    for (let p = start; p <= end; p++) pages.push(p);
    if (end < totalPages - 1) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  };

  const getShiftNumber = (horario?: string) => {
    const h = (horario || '').toLowerCase().replace(/\s+/g, '');
    if (h.includes('07x13') || h.includes('07-13') || h.includes('07:00')) return '1';
    if (h.includes('13x19') || h.includes('13-19') || h.includes('13:00')) return '2';
    if (h.includes('19x01') || h.includes('19-01') || h.includes('19:00')) return '3';
    if (h.includes('01x07') || h.includes('01-07') || h.includes('01:00')) return '4';
    return '1';
  };

  const getDocStatusClass = (status?: string) => {
    if (status === 'REALIZADA') return 'text-emerald-700 font-extrabold';
    if (status === 'EM ANDAMENTO') return 'text-amber-700 font-extrabold';
    return 'text-red-600 font-extrabold';
  };

  const formatPeriodDisplay = (horario?: string) => {
    const h = (horario || '').toLowerCase().replace(/\s+/g, '');
    if (h.includes('07x13')) return '07:00 ÀS 13:00 (07X13H)';
    if (h.includes('13x19')) return '13:00 ÀS 19:00 (13X19H)';
    if (h.includes('19x01')) return '19:00 ÀS 01:00 (19X01H)';
    if (h.includes('01x07')) return '01:00 ÀS 07:00 (01X07H)';
    return horario ? `${horario.toUpperCase()}H` : '07X13H (07:00 ÀS 13:00)';
  };

  // Track expanded report cards (default empty = all report cards minimized)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Track expanded operational day closing groups (default empty = all cycle cards minimized)
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Record<string, boolean>>({});

  // Animação das barras de carregamento/nível do zero até o valor real ao acessar o módulo
  const [animateLevels, setAnimateLevels] = useState(false);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setAnimateLevels(true);
    }, 60);
    return () => clearTimeout(timer);
  }, []);

  // Efeito para expandir o último ciclo diário em andamento após um leve delay apenas quando acionado pelo botão de acesso rápido do dashboard
  React.useEffect(() => {
    if (!autoExpandCycleTrigger) return;

    const timer = setTimeout(() => {
      // Localiza o ciclo mais recente em andamento (!isCompleted), ou o ciclo mais recente da lista
      const inProgressGroup = opGroups.find((g) => !g.isCompleted) || opGroups[0];
      if (inProgressGroup) {
        clearAllFilters();
        const targetIdx = opGroups.findIndex((g) => g.opDateKey === inProgressGroup.opDateKey);
        if (targetIdx >= 0) {
          setCurrentPage(Math.floor(targetIdx / itemsPerPage) + 1);
        }
        setExpandedGroupKeys((prev) => ({
          ...prev,
          [inProgressGroup.opDateKey]: true,
        }));
        setExpandedIds({});

        // Rolagem suave até o card do ciclo para garantir visibilidade imediata
        setTimeout(() => {
          const safeKey = inProgressGroup.opDateKey.replace(/[^a-zA-Z0-9]/g, '-');
          const cardEl = document.getElementById(`cycle-card-${safeKey}`);
          if (cardEl) {
            cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }, 80);
      }
      // Consome o gatilho para não reexecutar em navegações normais
      onAutoExpandConsumed?.();
    }, 450);

    return () => clearTimeout(timer);
  }, [autoExpandCycleTrigger, onAutoExpandConsumed]);

  const toggleOpGroupCollapse = (opDateKey: string) => {
    setExpandedGroupKeys((prev) => {
      const isExpanded = !!prev[opDateKey];
      // When expanding or toggling cycle, minimize all report cards
      setExpandedIds({});
      return {
        ...prev,
        [opDateKey]: !isExpanded,
      };
    });
  };

  // Delete modal state
  const [deleteTargetReport, setDeleteTargetReport] = useState<ShiftReport | null>(null);
  const [deletePasswordInput, setDeletePasswordInput] = useState('');
  const [deleteError, setDeleteError] = useState('');

  // Edit modal state (for finalized reports password protection)
  const [editTargetReport, setEditTargetReport] = useState<ShiftReport | null>(null);
  const [editPasswordInput, setEditPasswordInput] = useState('');
  const [editError, setEditError] = useState('');

  // Detalhamento do Aceite suspended window modal state
  const [selectedReportAcceptance, setSelectedReportAcceptance] = useState<{ report: ShiftReport } | null>(null);

  // Email dispatch modal state
  const [emailTargetReport, setEmailTargetReport] = useState<ShiftReport | null>(null);

  // Notice when export has no data
  const [noDataNotice, setNoDataNotice] = useState<string | null>(null);

  const handleExportCycleAcceptance = async (cycleOpKey: string, reports: ShiftReport[]) => {
    const success = await exportCycleAcceptance(cycleOpKey, reports);
    if (!success) {
      setNoDataNotice(`Não há dados para serem extraídos no ciclo (${formatDateBR(cycleOpKey)}).`);
    }
  };

  const formatDateBR = (dateStr: string) => {
    if (!dateStr) return '';
    if (dateStr.includes('/')) return dateStr;
    const parts = dateStr.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dateStr;
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    shiftReports.forEach((r) => {
      next[r.id] = true;
    });
    setExpandedIds(next);
  };

  const collapseAll = () => {
    setExpandedIds({});
  };

  const handleConfirmDelete = (e: React.FormEvent) => {
    e.preventDefault();
    if (deletePasswordInput.trim() === '0000') {
      if (deleteTargetReport) {
        deleteShiftReport(deleteTargetReport.id);
        setDeleteTargetReport(null);
        setDeletePasswordInput('');
        setDeleteError('');
      }
    } else {
      setDeleteError('Senha incorreta! Digite a senha 0000 para confirmar.');
    }
  };

  const handleConfirmEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editPasswordInput.trim() === '0000') {
      if (editTargetReport) {
        onEditClick(editTargetReport);
        setEditTargetReport(null);
        setEditPasswordInput('');
        setEditError('');
      }
    } else {
      setEditError('Senha incorreta! Digite a senha 0000 para confirmar.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header Padronizado */}
      <div className="bg-gradient-to-r from-[#06182B] via-[#092645] to-[#071F38] border border-cyan-900/40 rounded-xl p-4 text-white flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-12 h-12 bg-white rounded-xl shadow-md border border-slate-200/90 flex items-center justify-center shrink-0">
            <EmblemaRelatorioTurnoFA className="w-7 h-7" idSuffix="turno-top" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-white font-mono tracking-tight uppercase">
                RELATÓRIOS DE PASSAGEM DE TURNO
              </h2>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Relatório diário de balança.
            </p>
          </div>
        </div>

        {/* Quick Action in Header */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onCreateClick()}
            className="px-3.5 py-1.5 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs rounded-lg flex items-center gap-1.5 transition-all cursor-pointer shadow-sm font-mono uppercase tracking-wider active:scale-95 border border-orange-400/50"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>FORMALIZAR RELATÓRIO</span>
          </button>
        </div>
      </div>

      {/* Barra de Filtros por Data, Busca e Paginação */}
      <div
        ref={listTopRef}
        className="bg-white border border-slate-300 rounded-xl p-3.5 sm:p-4 shadow-xs space-y-3"
      >
        {/* Linha 1: Atalhos rápidos de período + Status + Limpar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-mono font-black text-slate-600 uppercase flex items-center gap-1 mr-1">
              <Filter className="w-3.5 h-3.5 text-cyan-700" />
              <span>Período:</span>
            </span>
            {(
              [
                { id: 'TODOS', label: 'Todos' },
                { id: 'HOJE', label: 'Hoje' },
                { id: '7D', label: 'Últimos 7 dias' },
                { id: '30D', label: 'Últimos 30 dias' },
                { id: 'MES', label: 'Este mês' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyQuickPeriod(preset.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-bold transition-all cursor-pointer border ${
                  activeQuickPeriod === preset.id
                    ? 'bg-[#08213D] text-white border-[#08213D] shadow-2xs'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center bg-slate-100 rounded-md p-0.5 border border-slate-200">
              {(
                [
                  { id: 'TODOS', label: 'Todos' },
                  { id: 'ANDAMENTO', label: 'Em andamento' },
                  { id: 'FINALIZADOS', label: 'Finalizados' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st.id);
                    setCurrentPage(1);
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                    statusFilter === st.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-2.5 py-1 rounded-md text-[11px] font-mono font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 flex items-center gap-1 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Limpar filtros</span>
              </button>
            )}
          </div>
        </div>

        {/* Linha 2: Data Inicial, Data Final, Busca rápida e Itens por página */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
          <div className="lg:col-span-3 space-y-1">
            <label className="text-[10px] font-mono font-bold text-slate-600 uppercase flex items-center gap-1">
              <Calendar className="w-3 h-3 text-cyan-700" />
              <span>Data Inicial (De):</span>
            </label>
            <input
              type="date"
              value={startDateFilter}
              onChange={(e) => {
                setStartDateFilter(e.target.value);
                setActiveQuickPeriod('CUSTOM');
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-md text-xs font-mono text-slate-900 focus:outline-none focus:border-cyan-600"
            />
          </div>

          <div className="lg:col-span-3 space-y-1">
            <label className="text-[10px] font-mono font-bold text-slate-600 uppercase flex items-center gap-1">
              <Calendar className="w-3 h-3 text-cyan-700" />
              <span>Data Final (Até):</span>
            </label>
            <input
              type="date"
              value={endDateFilter}
              onChange={(e) => {
                setEndDateFilter(e.target.value);
                setActiveQuickPeriod('CUSTOM');
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-md text-xs font-mono text-slate-900 focus:outline-none focus:border-cyan-600"
            />
          </div>

          <div className="lg:col-span-4 space-y-1">
            <label className="text-[10px] font-mono font-bold text-slate-600 uppercase flex items-center gap-1">
              <Search className="w-3 h-3 text-cyan-700" />
              <span>Buscar (Data, Balancista, Trem, Turno):</span>
            </label>
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Ex: 28/11/2026, Z90, Paulo, 07x13..."
                className="w-full pl-2.5 pr-7 py-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-md text-xs font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:border-cyan-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  title="Limpar busca"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-1">
            <label className="text-[10px] font-mono font-bold text-slate-600 uppercase block">
              Ciclos / Página:
            </label>
            <select
              value={itemsPerPage}
              onChange={(e) => {
                setItemsPerPage(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-md text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-cyan-600 cursor-pointer"
            >
              <option value={5}>5 ciclos</option>
              <option value={10}>10 ciclos</option>
              <option value={20}>20 ciclos</option>
            </select>
          </div>
        </div>

        {/* Linha 3: Contagem + Navegação compacta de página */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600">
          <span>
            Exibindo{' '}
            <strong className="text-slate-900">
              {filteredOpGroups.length === 0
                ? '0'
                : `${(safeCurrentPage - 1) * itemsPerPage + 1}–${Math.min(
                    safeCurrentPage * itemsPerPage,
                    filteredOpGroups.length
                  )}`}
            </strong>{' '}
            de <strong className="text-slate-900">{filteredOpGroups.length}</strong> ciclos diários
            ({filteredReportsCount} relatórios)
          </span>

          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeCurrentPage <= 1}
                onClick={() => goToPage(safeCurrentPage - 1)}
                className="p-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                title="Página anterior"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-bold text-slate-800 px-1">
                Página {safeCurrentPage} de {totalPages}
              </span>
              <button
                type="button"
                disabled={safeCurrentPage >= totalPages}
                onClick={() => goToPage(safeCurrentPage + 1)}
                className="p-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                title="Próxima página"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Reports Cards Grouped by Operational Day (07am -> 07am) */}
      <div className="space-y-8">
        {opGroups.length === 0 ? (
          <div className="bg-white border border-slate-300 rounded-xl p-8 text-center text-slate-500 space-y-3">
            <FileText className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-xs font-medium">Nenhum relatório de turno registrado.</p>
            <button
              onClick={() => onCreateClick()}
              className="px-3.5 py-1.5 bg-orange-500 hover:bg-orange-600 text-white font-black rounded text-xs inline-flex items-center gap-1.5 shadow-xs transition-all cursor-pointer font-mono uppercase"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span>FORMALIZAR RELATÓRIO DE TURNO</span>
            </button>
          </div>
        ) : filteredOpGroups.length === 0 ? (
          <div className="bg-white border border-slate-300 rounded-xl p-8 text-center text-slate-500 space-y-3">
            <Search className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-bold text-slate-700">
              Nenhum ciclo encontrado para os filtros aplicados.
            </p>
            <p className="text-xs text-slate-500">
              Ajuste o intervalo de datas ou limpe os filtros para visualizar todos os ciclos salvos.
            </p>
            <button
              type="button"
              onClick={clearAllFilters}
              className="px-3.5 py-1.5 bg-[#08213D] hover:bg-[#0B2D52] text-white font-bold rounded-lg text-xs inline-flex items-center gap-1.5 shadow-xs transition-all cursor-pointer font-mono uppercase"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>LIMPAR FILTROS</span>
            </button>
          </div>
        ) : (
          paginatedOpGroups.map((group) => {
            const isGroupCollapsed = !expandedGroupKeys[group.opDateKey];
            
            const shiftsOrder: ShiftHorario[] = ['07x13', '13x19', '19x01', '01x07'];
            const shiftSlots = shiftsOrder.map(s => {
              const matchedReport = group.reports.find(r => (r.shiftHorario || '07x13') === s);
              return {
                horario: s,
                report: matchedReport,
              };
            });

            const safeOpKey = group.opDateKey.replace(/[^a-zA-Z0-9]/g, '-');

            return (
              <div 
                key={group.opDateKey}
                id={`cycle-card-${safeOpKey}`}
                className={`rounded-2xl border-2 shadow-lg overflow-hidden transition-all ${
                  group.isCompleted
                    ? 'bg-slate-900 border-emerald-800/80 border-l-4 border-l-emerald-500 shadow-emerald-950/20'
                    : 'bg-slate-900 border-orange-800/80 border-l-4 border-l-orange-500 shadow-orange-950/30 ring-1 ring-orange-500/20'
                }`}
              >
                {/* Header do Fechamento Operacional Diário */}
                <div className={`p-4 sm:p-5 border-b-2 text-white space-y-3.5 ${
                  group.isCompleted
                    ? 'bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950/50 border-emerald-800/60'
                    : 'bg-gradient-to-r from-slate-950 via-slate-900 to-orange-950/60 border-orange-800/60'
                }`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 flex-1 min-w-[280px]">
                      <div className="bg-gradient-to-br from-orange-500 via-amber-500 to-yellow-500 text-white p-2.5 rounded-xl shadow-md shadow-orange-500/20 border border-orange-300/40 shrink-0 flex items-center justify-center mt-0.5">
                        <CalendarRange className="w-5 h-5 stroke-[2.2]" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm sm:text-base font-black font-mono tracking-tight text-white uppercase flex items-center gap-2">
                            CICLO RELATÓRIO DIÁRIO — {group.opDateKey}
                          </h3>
                          <span className="bg-slate-800/90 text-amber-300 border border-amber-500/30 text-[10px] font-mono font-bold px-2 py-0.5 rounded-md flex items-center gap-1 shadow-xs">
                            <Clock className="w-3 h-3 text-amber-400" />
                            07:00h ÀS 07:00h
                          </span>
                        </div>

                        {/* Botões do Ciclo posicionados abaixo do texto do título */}
                        <div className="flex items-center gap-2 flex-wrap mt-2.5">
                          {!group.isCompleted && (
                            <button
                              onClick={() => onCreateClick(group.opDateKey)}
                              className="px-3.5 py-1.5 bg-orange-500 hover:bg-orange-600 text-white font-black rounded-lg text-xs flex items-center gap-1.5 shadow-md shadow-orange-950/40 transition-all cursor-pointer font-mono uppercase border border-orange-400/50 hover:scale-[1.02] active:scale-95"
                            >
                              <Plus className="w-3.5 h-3.5 stroke-[3]" />
                              <span>FORMALIZAR RELATÓRIO DE TURNO</span>
                            </button>
                          )}

                          {/* Botão Baixar Planilha com Todos os Detalhamentos de Aceite do Ciclo */}
                          <button
                            type="button"
                            onClick={() => handleExportCycleAcceptance(group.opDateKey, group.reports)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-mono font-black rounded-lg text-xs flex items-center gap-1.5 shadow-md shadow-emerald-950/40 transition-all cursor-pointer uppercase border border-emerald-400 hover:scale-[1.02] active:scale-95"
                            title={`Extrair e baixar planilha Excel com todos os detalhamentos de aceite do ciclo ${group.opDateKey}`}
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-200" />
                            <span>EXTRAIR ACEITES DO CICLO</span>
                          </button>

                          {/* Botão Minimizar / Expandir Fechamento */}
                          <button
                            id={`cycle-expand-btn-${safeOpKey}`}
                            onClick={() => toggleOpGroupCollapse(group.opDateKey)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-black font-mono uppercase flex items-center gap-1.5 transition-all cursor-pointer shadow-xs ${
                              isGroupCollapsed
                                ? 'bg-orange-500 hover:bg-orange-600 text-white border-orange-400'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                            title={isGroupCollapsed ? "Expandir relatórios vinculados a este fechamento" : "Minimizar e ocultar relatórios vinculados"}
                          >
                            {isGroupCollapsed ? (
                              <>
                                <span>EXPANDIR</span>
                                <ChevronDown className="w-4 h-4 text-white" />
                              </>
                            ) : (
                              <>
                                <span>MINIMIZAR</span>
                                <ChevronUp className="w-4 h-4 text-slate-300" />
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Status do Ciclo no canto superior direito */}
                    <div className="shrink-0 self-start">
                      {group.isCompleted ? (
                        <div className="bg-emerald-500/20 text-emerald-300 border-2 border-emerald-500/60 text-xs font-black px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-mono uppercase shadow-xs">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          <span>CICLO FINALIZADO</span>
                        </div>
                      ) : (
                        <div className="bg-amber-500/20 text-amber-300 border-2 border-amber-500/60 text-xs font-black px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-mono uppercase shadow-xs">
                          <RotateCw className="w-4 h-4 text-amber-400 animate-spin" style={{ animationDuration: '6s' }} />
                          <span>CICLO EM ANDAMENTO</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Operational Shift Timeline */}
                  <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap text-xs">
                      <span className="text-[11px] font-mono text-slate-400 font-bold uppercase mr-1">Envios:</span>
                      {shiftSlots.map((slot) => {
                        const isDone = slot.report && slot.report.isFinalized;
                        const isDraft = slot.report && !slot.report.isFinalized;
                        return (
                          <div
                            key={slot.horario}
                            onClick={() => {
                              if (isDone) return; // Atalho desabilitado se já foi finalizado
                              if (slot.report) {
                                onEditClick(slot.report);
                              } else {
                                onCreateClick(group.opDateKey, slot.horario);
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-mono font-bold flex items-center gap-1.5 shadow-2xs transition-all ${
                              isDone
                                ? 'bg-emerald-950/80 border-emerald-500/80 text-emerald-300/80 ring-1 ring-emerald-500/30 cursor-not-allowed opacity-75 select-none'
                                : isDraft
                                ? 'bg-amber-950/80 border-amber-500/80 text-amber-300 ring-1 ring-amber-500/30 cursor-pointer hover:scale-105'
                                : 'bg-slate-800/90 border-slate-700 text-slate-400 hover:border-orange-500/60 hover:text-orange-300 cursor-pointer hover:scale-105'
                            }`}
                            title={
                              isDone
                                ? `Relatório do turno ${slot.horario} já finalizado (atalho rápido desabilitado)`
                                : slot.report
                                ? `Editar rascunho em andamento de ${slot.horario}`
                                : `Formalizar relatório para o turno ${slot.horario} do ciclo ${group.opDateKey}`
                            }
                          >
                            <span>{slot.horario}</span>
                            {isDone ? (
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            ) : isDraft ? (
                              <Clock className="w-3 h-3 text-amber-400 animate-pulse" />
                            ) : (
                              <span className="text-[10px] text-slate-500 font-semibold">(Pendente)</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Lista dos Relatórios de Turno do Fechamento Operacional */}
                <AnimatePresence initial={false}>
                  {!isGroupCollapsed && (
                    <motion.div
                      key={`cycle-reports-${group.opDateKey}`}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                      style={{ overflow: 'hidden' }}
                    >
                      <div className="p-3.5 sm:p-4 bg-slate-200/80 space-y-4 border-t border-slate-800/60">
                        <div className="flex items-center justify-between px-1 text-slate-700">
                          <span className="text-[11px] font-black font-mono uppercase tracking-wider flex items-center gap-2">
                            <FileText className="w-4 h-4 text-orange-600" />
                            <span>Relatórios:</span>
                          </span>
                        </div>

                    {group.reports.length === 0 ? (
                      <div className="bg-white border border-slate-300 rounded-xl p-6 text-center text-slate-500 space-y-2.5 shadow-xs">
                        <Clock className="w-7 h-7 text-orange-500 mx-auto" />
                        <p className="text-xs font-bold text-slate-700">
                          Nenhum relatório registrado para este ciclo.
                        </p>
                        <button
                          onClick={() => onCreateClick(group.opDateKey)}
                          className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white font-black rounded-lg text-xs inline-flex items-center gap-1.5 shadow-md transition-all cursor-pointer font-mono uppercase mt-1"
                        >
                          <Plus className="w-4 h-4 stroke-[3]" />
                          <span>INICIAR REGISTRO</span>
                        </button>
                      </div>
                    ) : (
                      group.reports.map((report) => {
            const isExpanded = !!expandedIds[report.id];

            // Truck calculations
            const tegWaiting = report.tegTrucks?.ecopatioWaiting ?? report.trucksEcopatioWaiting ?? 0;
            const tegReleased = report.tegTrucks?.ecopatioReleased ?? report.trucksEcopatioReleased ?? 0;
            const tegExternal = report.tegTrucks?.externalYard ?? report.trucksExternalYard ?? 0;
            const tegInTerminal = report.tegTrucks?.inTerminal ?? report.trucksInTerminal ?? 0;
            const tegTotalTrucks = tegWaiting + tegReleased + tegExternal + tegInTerminal;

            const teagWaiting = report.teagTrucks?.ecopatioWaiting ?? 0;
            const teagReleased = report.teagTrucks?.ecopatioReleased ?? 0;
            const teagExternal = report.teagTrucks?.externalYard ?? 0;
            const teagInTerminal = report.teagTrucks?.inTerminal ?? 0;
            const teagTotalTrucks = teagWaiting + teagReleased + teagExternal + teagInTerminal;

            const displayRailwayItems = (() => {
              const items = [...(report.railwayItems || [])];
              if (!report.isFinalized || report.isDraft) {
                (trains || []).forEach((t) => {
                  const isEmDescarga =
                    t.trainStatus === 'EM_DESCARGA' ||
                    t.shiftDocStatus === 'ACEITE' ||
                    Boolean(t.acceptanceTime);
                  const isCompleted =
                    t.trainStatus === 'CONCLUIDO' ||
                    (t.wagons && t.wagons.length > 0 && t.wagons.every((w) => w.isDischarged));

                  if (isEmDescarga && !isCompleted) {
                    const codeUpper = t.trainCode.trim().toUpperCase();
                    const existingIdx = items.findIndex(
                      (i) =>
                        (i.trainId && i.trainId === t.id) ||
                        i.trainCode.trim().toUpperCase() === codeUpper ||
                        (i.originalTrainCode && i.originalTrainCode.trim().toUpperCase() === codeUpper)
                    );
                    const tUnit = t.terminalUnit || (t.terminalId === 'term-teag' ? 'TEAG' : 'TEG');
                    if (existingIdx >= 0) {
                      items[existingIdx] = {
                        ...items[existingIdx],
                        trainId: items[existingIdx].trainId || t.id,
                        trainCode: t.trainCode,
                        railroad: t.railroad,
                        commodity: t.commodity,
                        docStatus: 'ACEITE',
                        dockingTime: t.acceptanceTime || t.dockingTime || items[existingIdx].dockingTime,
                        comparativoStatus:
                          isTrainComparativoOk(t) ? 'REALIZADA' : 'NÃO REALIZADA',
                      };
                    } else {
                      items.unshift({
                        id: `item-dis-${t.id}`,
                        trainId: t.id,
                        originalTrainCode: t.trainCode,
                        terminalUnit: tUnit,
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
                        comparativoStatus:
                          isTrainComparativoOk(t) ? 'REALIZADA' : 'NÃO REALIZADA',
                        client: t.client || '',
                        railroad: t.railroad,
                        wagonsCount: t.wagonsCount || t.wagons?.length || 60,
                        commodity: t.commodity,
                      });
                    }
                  } else if (!isEmDescarga && !isCompleted) {
                    const codeUpper = t.trainCode.trim().toUpperCase();
                    const existingIdx = items.findIndex(
                      (i) =>
                        (i.trainId && i.trainId === t.id) ||
                        i.trainCode.trim().toUpperCase() === codeUpper ||
                        (i.originalTrainCode && i.originalTrainCode.trim().toUpperCase() === codeUpper)
                    );
                    const tUnit = t.terminalUnit || (t.terminalId === 'term-teag' ? 'TEAG' : 'TEG');
                    if (existingIdx >= 0) {
                      items[existingIdx] = {
                        ...items[existingIdx],
                        trainId: items[existingIdx].trainId || t.id,
                        trainCode: t.trainCode,
                        railroad: t.railroad,
                        commodity: t.commodity,
                        dockingTime: t.dockingTime !== undefined ? t.dockingTime : items[existingIdx].dockingTime,
                        docStatus: (t.shiftDocStatus as any) || items[existingIdx].docStatus || 'ANTECIPAÇÃO',
                        conferenceStatus: t.conferenceStatus || items[existingIdx].conferenceStatus,
                        typingStatus: t.typingStatus || items[existingIdx].typingStatus,
                        confrontationStatus: t.confrontationStatus || items[existingIdx].confrontationStatus,
                        comparativoStatus:
                          isTrainComparativoOk(t) ? 'REALIZADA' : 'NÃO REALIZADA',
                      };
                    } else {
                      items.push({
                        id: `item-ant-${t.id}`,
                        trainId: t.id,
                        originalTrainCode: t.trainCode,
                        terminalUnit: tUnit,
                        docArrivalTime: t.shiftDocArrivalTime || t.eta || '',
                        trainCode: t.trainCode,
                        docStatus: (t.shiftDocStatus as any) || 'ANTECIPAÇÃO',
                        dockingTime: t.dockingTime || '',
                        conferenceStatus: t.conferenceStatus || 'REALIZADA',
                        typingStatus: t.typingStatus || 'REALIZADA',
                        confrontationStatus: t.confrontationStatus || 'NÃO REALIZADA',
                        comparativoStatus:
                          isTrainComparativoOk(t) ? 'REALIZADA' : 'NÃO REALIZADA',
                        client: t.client || '',
                        railroad: t.railroad,
                        wagonsCount: t.wagonsCount || t.wagons?.length || 60,
                        commodity: t.commodity,
                      });
                    }
                  }
                });
              }
              return items;
            })();

            const totalRailwayTrainItems = displayRailwayItems.length;

            const tegSummary = getTerminalDescargaSummary('TEG', displayRailwayItems, trains);
            const teagSummary = getTerminalDescargaSummary('TEAG', displayRailwayItems, trains);

            const hasOccurrences = !!(report.occurrences && report.occurrences.trim().length > 0);

            return (
              <div
                key={report.id}
                className={`bg-white rounded-xl border-2 transition-all shadow-md overflow-hidden ${
                  hasOccurrences
                    ? 'border-red-400 border-l-8 border-l-red-500'
                    : report.isDraft
                    ? 'border-amber-400 border-l-8 border-l-amber-500'
                    : 'border-slate-300 border-l-8 border-l-emerald-500'
                } ${isExpanded ? 'ring-2 ring-orange-500/50 shadow-lg' : 'hover:border-slate-400 hover:shadow-lg'}`}
              >
                {/* Header Strip - Minimalist & Dark */}
                <div
                  onClick={() => toggleExpand(report.id)}
                  className="bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 cursor-pointer border-b border-slate-800 transition-colors select-none"
                >
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {/* Minimalist Icon & Compact Title */}
                    <span className="bg-slate-800 text-amber-300 border border-slate-700 font-mono font-black text-xs px-2.5 py-0.5 rounded-md flex items-center gap-1.5 shadow-2xs">
                      <FileText className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                      R-{(report.shiftHorario || '07X13').toUpperCase()}-{(report.shiftLetter || 'A').toUpperCase()}
                    </span>

                    {report.isDraft ? (
                      <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1 font-mono uppercase">
                        <FileEdit className="w-3 h-3 text-amber-400" /> EM ANDAMENTO
                      </span>
                    ) : report.isFinalized ? (
                      <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1 font-mono uppercase">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" /> FINALIZADO
                      </span>
                    ) : (
                      <span className="bg-sky-500/20 text-sky-300 border border-sky-500/40 text-[10px] font-black px-2 py-0.5 rounded-md font-mono uppercase">
                        EM ANDAMENTO
                      </span>
                    )}

                    {/* Removed OCORRÊNCIAS span badge per user request */}

                    <span className="text-[11px] text-slate-300 flex items-center gap-1 font-sans">
                      <User className="w-3 h-3 text-orange-400" />
                      <strong className="text-white">{report.balancistaName}</strong>
                    </span>


                  </div>

                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {report.isFinalized && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openReportPdfPrintView(report, trains, shiftReports);
                        }}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded text-[11px] flex items-center gap-1 transition-all cursor-pointer font-mono uppercase shadow-xs border border-emerald-500"
                        title="Baixar PDF / Imprimir Relatório"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-100" />
                        <span className="hidden sm:inline">BAIXAR PDF</span>
                      </button>
                    )}

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setEmailTargetReport(report);
                      }}
                      className="px-2.5 py-1 bg-[#0078d4] hover:bg-[#006cc1] text-white font-bold rounded text-[11px] flex items-center gap-1 transition-all cursor-pointer font-mono uppercase shadow-xs border border-[#0060ad]"
                      title="Enviar Relatório por E-mail (Outlook Web / Power Automate)"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">E-MAIL</span>
                    </button>

                    <button
                      onClick={() => {
                        if (report.isFinalized) {
                          setEditTargetReport(report);
                          setEditPasswordInput('');
                          setEditError('');
                        } else {
                          onEditClick(report);
                        }
                      }}
                      className="px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded text-[11px] flex items-center gap-1 transition-colors cursor-pointer font-mono uppercase shadow-xs"
                      title={report.isFinalized ? "Editar Relatório Finalizado (Senha 0000)" : "Editar Relatório de Turno"}
                    >
                      <Pencil className="w-3 h-3" />
                      <span className="hidden sm:inline">EDITAR</span>
                    </button>

                    <button
                      onClick={() => {
                        setDeleteTargetReport(report);
                        setDeletePasswordInput('');
                        setDeleteError('');
                      }}
                      className="px-2 py-1 bg-red-950/80 hover:bg-red-900 text-red-200 border border-red-700/60 rounded transition-colors cursor-pointer flex items-center gap-1 text-[11px] font-mono font-bold shadow-xs"
                      title="Excluir Relatório (Senha 0000)"
                    >
                      <Trash2 className="w-3 h-3 text-red-400" />
                      <span className="hidden sm:inline">EXCLUIR</span>
                    </button>

                    <button
                      onClick={() => toggleExpand(report.id)}
                      className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded transition-colors cursor-pointer flex items-center justify-center border border-slate-700"
                      title={isExpanded ? 'Minimizar Card' : 'Expandir Card'}
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-orange-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-orange-400" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Barra de Nível / Carregamento do Relatório */}
                <div className="w-full bg-slate-900 h-1 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-1000 ease-out ${
                      report.isFinalized
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                        : 'bg-gradient-to-r from-amber-500 to-orange-400'
                    }`}
                    style={{ width: animateLevels ? (report.isFinalized ? '100%' : '50%') : '0%' }}
                  />
                </div>

                {/* Expanded Details Body */}
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      key={`report-details-${report.id}`}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                      style={{ overflow: 'hidden' }}
                    >
                      <div className="p-3.5 space-y-3.5 bg-slate-100/90 border-t border-slate-300">
                    {/* Header Banner do Espelho do Relatório Formalizado */}
                    <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white rounded-lg p-3 px-4 border border-slate-700 shadow-sm flex flex-wrap items-center justify-between gap-3 font-mono">
                      {/* Left: TEG & TEAG Pure White Logos directly on dark background */}
                      <div className="flex items-center gap-3 pr-3 border-r border-slate-700/80 shrink-0">
                        {/* TEG Logo */}
                        <div className="flex items-center justify-center">
                          <svg viewBox="0 0 160 130" width="52" height="42" className="h-10 w-auto" style={{ width: '52px', height: '42px', display: 'inline-block' }} fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M 15 48 C 30 15, 95 12, 105 48 C 85 28, 45 30, 15 48 Z" fill="#FFFFFF"/>
                            <path d="M 55 58 C 105 22, 180 28, 190 92 C 150 80, 95 70, 55 58 Z" fill="#FFFFFF"/>
                            <text x="80" y="122" fill="#FFFFFF" textAnchor="middle" fontFamily="'Arial Black', 'Trebuchet MS', sans-serif" fontWeight="900" fontSize="34" letterSpacing="2">TEG</text>
                          </svg>
                        </div>

                        <div className="h-8 w-px bg-slate-700/80"></div>

                        {/* TEAG Logo */}
                        <div className="flex items-center justify-center">
                          <svg viewBox="0 0 160 130" width="52" height="42" className="h-10 w-auto" style={{ width: '52px', height: '42px', display: 'inline-block' }} fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M 90 50 C 85 24, 98 12, 102 4 C 98 18, 92 32, 96 48 Z" fill="#FFFFFF"/>
                            <path d="M 25 28 L 135 58 C 150 63, 155 78, 140 90 C 120 100, 60 73, 25 28 Z" fill="#FFFFFF"/>
                            <rect x="52" y="36" width="14" height="9" rx="1" transform="rotate(12 59 40)" fill="#0f172a"/>
                            <rect x="94" y="52" width="14" height="9" rx="1" transform="rotate(12 101 56)" fill="#0f172a"/>
                            <text x="80" y="124" fill="#FFFFFF" textAnchor="middle" fontFamily="'Arial Black', 'Trebuchet MS', sans-serif" fontWeight="900" fontSize="32" letterSpacing="2">TEAG</text>
                          </svg>
                        </div>
                      </div>

                      {/* Title Center */}
                      <div className="flex-1 min-w-[200px] text-center flex items-center justify-center">
                        <h4 className="text-sm sm:text-base font-black tracking-wider uppercase text-white text-center">
                          RELATÓRIO DIÁRIO DE BALANÇA
                        </h4>
                      </div>

                      {/* Right info box */}
                      <div className="border border-slate-700 bg-slate-900/90 rounded-lg p-2 px-3 text-right text-xs space-y-1 font-mono shrink-0 min-w-[140px]">
                        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-0.5">
                          <span className="text-slate-400 text-[10px] uppercase font-bold">TURNO</span>
                          <strong className="text-white font-bold">{report.shiftLetter}</strong>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400 text-[10px] uppercase font-bold">DATA</span>
                          <strong className="text-white font-bold">{formatDateBR(report.date)}</strong>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400 text-[10px] uppercase font-bold">HORÁRIO</span>
                          <strong className="text-white font-bold">{report.shiftHorario}</strong>
                        </div>
                      </div>
                    </div>

                    {/* POSIÇÃO DE VAGÕES (OPCIONAL) */}
                    {(() => {
                      const posRows = normalizeWagonPositions(
                        report.wagonPositions,
                        report.tegTrainProduct || report.tegProduct || 'SOJA',
                        report.teagTrainProduct || report.teagProduct || 'AÇÚCAR'
                      );
                      const posTotals = getWagonPositionColumnTotals(posRows);

                      return (
                        <div className="border border-slate-300 rounded bg-white overflow-hidden shadow-xs space-y-2 p-2">
                          <div className="bg-slate-800 text-white px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] rounded">
                            <div className="flex items-center gap-2 font-black uppercase">
                              <Layers className="w-3.5 h-3.5 text-cyan-400" />
                              <span>POSIÇÃO DE VAGÕES</span>
                            </div>
                            {posTotals.total > 0 && (
                              <span className="text-[10px] font-black bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 px-2 py-0.5 rounded">
                                TOTAL: {posTotals.total} VAGÕES
                              </span>
                            )}
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-center border-collapse text-xs font-sans border border-slate-300 table-fixed min-w-[640px]">
                              <colgroup>
                                <col className="w-[22%]" />
                                <col className="w-[13%]" />
                                <col className="w-[13%]" />
                                <col className="w-[13%]" />
                                <col className="w-[13%]" />
                                <col className="w-[16%]" />
                                <col className="w-[10%]" />
                              </colgroup>
                              <thead>
                                <tr className="bg-slate-800 text-white font-mono text-[10px] uppercase divide-x divide-slate-700">
                                  <th className="py-1 px-2 font-black text-left">CLIENTES</th>
                                  <th className="py-1 px-2 font-black text-center">PRODUTO</th>
                                  <th className="py-1 px-2 font-black text-center">RAMAL 100</th>
                                  <th className="py-1 px-2 font-black text-center">RAMAL 200</th>
                                  <th className="py-1 px-2 font-black text-center">RAMAL 300</th>
                                  <th className="py-1 px-2 font-black text-center">AGUARDANDO 1ª PESAGEM</th>
                                  <th className="py-1 px-2 font-black text-center bg-slate-900">STATUS</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {posRows.map((row, idx) => {
                                  const isTeg = row.terminalUnit === 'TEG';
                                  const isFirstTeag =
                                    idx > 0 && row.terminalUnit === 'TEAG' && posRows[idx - 1].terminalUnit === 'TEG';
                                  const rowTotal = getWagonPositionRowTotal(row);
                                  const rowBg = row.isEmptyWagons
                                    ? isTeg
                                      ? 'bg-orange-100/45'
                                      : 'bg-sky-100/45'
                                    : isTeg
                                    ? 'bg-orange-50/55'
                                    : 'bg-sky-50/55';

                                  return (
                                    <tr
                                      key={row.id}
                                      className={`divide-x divide-slate-200 ${rowBg} ${
                                        isFirstTeag ? 'border-t-2 border-t-slate-400' : ''
                                      }`}
                                    >
                                      <td className="py-1 px-2 text-left font-mono text-[11px] uppercase">
                                        <div className="flex items-center gap-1.5">
                                          <span
                                            className={`inline-block w-1.5 h-3 rounded-full shrink-0 ${
                                              isTeg ? 'bg-orange-500' : 'bg-sky-500'
                                            }`}
                                          />
                                          <span
                                            className={
                                              row.isEmptyWagons
                                                ? 'font-bold italic text-slate-600'
                                                : 'font-black text-slate-900'
                                            }
                                          >
                                            {row.clientLabel}
                                          </span>
                                        </div>
                                      </td>
                                      <td className="py-1 px-2 font-mono text-[10px] font-extrabold text-slate-700 uppercase">
                                        {row.isEmptyWagons ? '—' : row.product || '—'}
                                      </td>
                                      <td className="py-1 px-2 font-mono font-black text-slate-900">
                                        {row.ramal100 !== '' && row.ramal100 !== undefined ? row.ramal100 : ''}
                                      </td>
                                      <td className="py-1 px-2 font-mono font-black text-slate-900">
                                        {row.ramal200 !== '' && row.ramal200 !== undefined ? row.ramal200 : ''}
                                      </td>
                                      <td className="py-1 px-2 font-mono font-black text-slate-900">
                                        {row.ramal300 !== '' && row.ramal300 !== undefined ? row.ramal300 : ''}
                                      </td>
                                      <td className="py-1 px-2 font-mono font-black text-slate-900">
                                        {row.aguardandoPrimeiraPesagem !== '' &&
                                        row.aguardandoPrimeiraPesagem !== undefined
                                          ? row.aguardandoPrimeiraPesagem
                                          : ''}
                                      </td>
                                      <td className="py-1 px-2 font-mono font-black bg-slate-100/80">
                                        <span className={rowTotal > 0 ? 'text-slate-950' : 'text-slate-400'}>
                                          {rowTotal}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })()}

                    {/* PARTE FERROVIÁRIA */}
                    <div className="border border-slate-300 rounded bg-white overflow-hidden shadow-xs space-y-3 p-2">
                      <div className="bg-slate-800 text-white px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] rounded">
                        <div className="flex items-center gap-2 font-black uppercase flex-wrap">
                          <Train className="w-3.5 h-3.5 text-sky-400" />
                          <span>FERROVIÁRIO</span>
                          {getReportAcceptanceLots(report).length > 0 && (
                            <div className="inline-flex items-center gap-1.5 ml-1 sm:ml-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedReportAcceptance({ report });
                                }}
                                className="px-2.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white font-mono font-bold text-[10px] rounded transition-colors cursor-pointer text-center uppercase tracking-wide border border-emerald-500 inline-flex items-center gap-1 shadow-xs"
                                title="Visualizar detalhamento de aceite"
                              >
                                <span>DETALHAMENTO DE ACEITE</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  exportSingleReportAcceptance(report);
                                }}
                                className="px-2 py-0.5 bg-emerald-700 hover:bg-emerald-600 text-white font-mono font-bold text-[10px] rounded transition-colors cursor-pointer text-center uppercase tracking-wide border border-emerald-500 inline-flex items-center gap-1 shadow-xs"
                                title="Baixar planilha Excel do detalhamento de aceite"
                              >
                                <FileSpreadsheet className="w-3 h-3 text-emerald-200 shrink-0" />
                                <span className="hidden sm:inline">EXCEL</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* CONTAINER TEG (LARANJA) */}
                      <div className="border-2 border-orange-400 rounded overflow-hidden">
                        <div className="bg-orange-600 text-white px-3 py-1 font-mono text-xs font-black uppercase flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span>TRENS TEG</span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-black uppercase border shadow-2xs ${
                              tegSummary.isZero 
                                ? 'bg-orange-950 text-orange-200 border-orange-300' 
                                : 'bg-amber-100 text-amber-950 border-amber-300'
                            }`}>
                              DESCARGA: {tegSummary.text}
                            </span>
                          </div>
                          <span>PRODUTO: {report.tegTrainProduct || report.tegProduct || 'SOJA'}</span>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs font-sans table-fixed">
                            <thead>
                              <tr className="bg-orange-100/70 text-orange-950 font-mono text-[10px] uppercase border-b border-orange-300 divide-x divide-orange-200">
                                <th className="p-1.5 font-bold text-center w-[12%]">Dt-Hr Link</th>
                                <th className="p-1.5 font-bold text-center w-[8%]">Prefixo</th>
                                <th className="p-1.5 font-bold text-center w-[8%]">Ferrovia</th>
                                <th className="p-1.5 font-bold text-center w-[10%]">Status</th>
                                <th className="p-1.5 font-bold text-center w-[8%]">Encoste</th>
                                <th className="p-1.5 font-bold text-center w-[10%]">Conferência</th>
                                <th className="p-1.5 font-bold text-center w-[10%]">Digitação</th>
                                <th className="p-1.5 font-bold text-center w-[10%]">Confronto</th>
                                <th className="p-1.5 font-bold text-center w-[12%]">COMPARATIVO</th>
                                <th className="p-1.5 font-bold text-center w-[12%]">Cliente</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-300">
                              {(!displayRailwayItems || displayRailwayItems.filter((i) => (i.terminalUnit || 'TEG') === 'TEG').length === 0) ? (
                                <tr>
                                  <td colSpan={10} className="p-3 text-center text-slate-500 italic">
                                    Nenhum trem registrado para o Terminal TEG.
                                  </td>
                                </tr>
                              ) : (
                                displayRailwayItems
                                  .filter((i) => (i.terminalUnit || 'TEG') === 'TEG')
                                  .map((item) => {
                                    const isAceite = item.docStatus === 'ACEITE';

                                    return (
                                      <tr
                                        key={item.id}
                                        className={`divide-x divide-slate-300 hover:bg-orange-50/40 transition-colors text-center ${
                                          isAceite ? 'bg-orange-50/60' : ''
                                        }`}
                                      >
                                        <td className="p-1.5 font-mono text-[11px] text-slate-700">
                                          {formatDateTimeBR(item.docArrivalTime) || '-'}
                                        </td>

                                        <td className="p-1.5 font-mono font-black text-slate-900 bg-amber-50/50">
                                          {item.trainCode}
                                        </td>

                                        <td className="p-1.5 font-mono font-bold text-slate-800 text-center">
                                          {item.railroad || '-'}
                                        </td>

                                        <td className="p-1.5 text-center">
                                          {isAceite ? (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setSelectedReportAcceptance({ report });
                                              }}
                                              className="px-2 py-0.5 rounded text-[10px] font-black uppercase inline-flex items-center gap-1 border bg-emerald-100 text-emerald-800 border-emerald-400 hover:bg-emerald-200 cursor-pointer shadow-2xs transition-colors"
                                              title="Clique para abrir detalhamento do aceite"
                                            >
                                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                              <span>ACEITE</span>
                                            </button>
                                          ) : (
                                            <span
                                              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase inline-block border ${
                                                item.docStatus === 'ANTECIPAÇÃO'
                                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                                  : 'bg-red-100 text-red-800 border-red-300'
                                              }`}
                                            >
                                              {item.docStatus}
                                            </span>
                                          )}
                                        </td>

                                        <td className="p-1.5 font-mono font-bold text-slate-800">
                                          {item.dockingTime || '-'}
                                        </td>

                                        <td className="p-1.5 font-bold text-[11px]">
                                          <span className={getDocStatusClass(item.conferenceStatus)}>
                                            {item.conferenceStatus || 'NÃO REALIZADA'}
                                          </span>
                                        </td>

                                        <td className="p-1.5 font-bold text-[11px]">
                                          <span className={getDocStatusClass(item.typingStatus)}>
                                            {item.typingStatus || 'NÃO REALIZADA'}
                                          </span>
                                        </td>

                                        <td className="p-1.5 font-bold text-[11px]">
                                          <span className={getDocStatusClass(item.confrontationStatus)}>
                                            {item.confrontationStatus || 'NÃO REALIZADA'}
                                          </span>
                                        </td>

                                        <td className="p-1.5 font-bold text-[11px]">
                                          <span
                                            title="Comparativos são formalizados na página 'Gestão Ferroviária'"
                                            className={`${getDocStatusClass(item.comparativoStatus)} cursor-help inline-flex items-center gap-1`}
                                          >
                                            {item.comparativoStatus || 'NÃO REALIZADA'}
                                          </span>
                                        </td>

                                        <td className="p-1.5 font-bold text-slate-900 uppercase">
                                          {item.client || '-'}
                                        </td>
                                      </tr>
                                    );
                                  })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* CONTAINER TEAG (AZUL) */}
                      <div className="border-2 border-sky-400 rounded overflow-hidden">
                        <div className="bg-sky-600 text-white px-3 py-1 font-mono text-xs font-black uppercase flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span>TRENS TEAG</span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-black uppercase border shadow-2xs ${
                              teagSummary.isZero 
                                ? 'bg-sky-950 text-sky-200 border-sky-300' 
                                : 'bg-cyan-100 text-cyan-950 border-cyan-300'
                            }`}>
                              DESCARGA: {teagSummary.text}
                            </span>
                          </div>
                          <span>PRODUTO: {report.teagTrainProduct || report.teagProduct || 'AÇÚCAR'}</span>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs font-sans table-fixed">
                            <thead>
                              <tr className="bg-sky-100/70 text-sky-950 font-mono text-[10px] uppercase border-b border-sky-300 divide-x divide-sky-200">
                                <th className="p-1.5 font-bold text-center w-[12%]">Dt-Hr Link</th>
                                <th className="p-1.5 font-bold text-center w-[8%]">Prefixo</th>
                                <th className="p-1.5 font-bold text-center w-[8%]">Ferrovia</th>
                                <th className="p-1.5 font-bold text-center w-[10%]">Status</th>
                                <th className="p-1.5 font-bold text-center w-[8%]">Encoste</th>
                                <th className="p-1.5 font-bold text-center w-[10%]">Conferência</th>
                                <th className="p-1.5 font-bold text-center w-[10%]">Digitação</th>
                                <th className="p-1.5 font-bold text-center w-[10%]">Confronto</th>
                                <th className="p-1.5 font-bold text-center w-[12%]">COMPARATIVO</th>
                                <th className="p-1.5 font-bold text-center w-[12%]">Cliente</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-300">
                              {(!displayRailwayItems || displayRailwayItems.filter((i) => (i.terminalUnit || 'TEG') === 'TEAG').length === 0) ? (
                                <tr>
                                  <td colSpan={10} className="p-3 text-center text-slate-500 italic">
                                    Nenhum trem registrado para o Terminal TEAG.
                                  </td>
                                </tr>
                              ) : (
                                displayRailwayItems
                                  .filter((i) => (i.terminalUnit || 'TEG') === 'TEAG')
                                  .map((item) => {
                                    const isAceite = item.docStatus === 'ACEITE';

                                    return (
                                      <tr
                                        key={item.id}
                                        className={`divide-x divide-slate-300 hover:bg-sky-50/40 transition-colors text-center ${
                                          isAceite ? 'bg-sky-50/60' : ''
                                        }`}
                                      >
                                        <td className="p-1.5 font-mono text-[11px] text-slate-700">
                                          {formatDateTimeBR(item.docArrivalTime) || '-'}
                                        </td>

                                        <td className="p-1.5 font-mono font-black text-slate-900 bg-amber-50/50">
                                          {item.trainCode}
                                        </td>

                                        <td className="p-1.5 font-mono font-bold text-slate-800 text-center">
                                          {item.railroad || '-'}
                                        </td>

                                        <td className="p-1.5 text-center">
                                          {isAceite ? (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setSelectedReportAcceptance({ report });
                                              }}
                                              className="px-2 py-0.5 rounded text-[10px] font-black uppercase inline-flex items-center gap-1 border bg-emerald-100 text-emerald-800 border-emerald-400 hover:bg-emerald-200 cursor-pointer shadow-2xs transition-colors"
                                              title="Clique para abrir detalhamento do aceite"
                                            >
                                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                              <span>ACEITE</span>
                                            </button>
                                          ) : (
                                            <span
                                              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase inline-block border ${
                                                item.docStatus === 'ANTECIPAÇÃO'
                                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                                  : 'bg-red-100 text-red-800 border-red-300'
                                              }`}
                                            >
                                              {item.docStatus}
                                            </span>
                                          )}
                                        </td>

                                        <td className="p-1.5 font-mono font-bold text-slate-800">
                                          {item.dockingTime || '-'}
                                        </td>

                                        <td className="p-1.5 font-bold text-[11px]">
                                          <span className={getDocStatusClass(item.conferenceStatus)}>
                                            {item.conferenceStatus || 'NÃO REALIZADA'}
                                          </span>
                                        </td>

                                        <td className="p-1.5 font-bold text-[11px]">
                                          <span className={getDocStatusClass(item.typingStatus)}>
                                            {item.typingStatus || 'NÃO REALIZADA'}
                                          </span>
                                        </td>

                                        <td className="p-1.5 font-bold text-[11px]">
                                          <span className={getDocStatusClass(item.confrontationStatus)}>
                                            {item.confrontationStatus || 'NÃO REALIZADA'}
                                          </span>
                                        </td>

                                        <td className="p-1.5 font-bold text-[11px]">
                                          <span
                                            title="Comparativos são formalizados na página 'Gestão Ferroviária'"
                                            className={`${getDocStatusClass(item.comparativoStatus)} cursor-help inline-flex items-center gap-1`}
                                          >
                                            {item.comparativoStatus || 'NÃO REALIZADA'}
                                          </span>
                                        </td>

                                        <td className="p-1.5 font-bold text-slate-900 uppercase">
                                          {item.client || '-'}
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

                    {/* STATUS RODOVIÁRIO (TEG & TEAG) — ACIMA DE OBSERVAÇÕES / RESTRIÇÕES */}
                    <div className="border border-slate-300 rounded bg-white overflow-hidden shadow-xs space-y-3 p-2">
                      <div className="bg-slate-800 text-white px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] rounded">
                        <div className="flex items-center gap-2 font-black uppercase flex-wrap">
                          <Truck className="w-3.5 h-3.5 text-amber-400" />
                          <span>RODOVIÁRIO</span>
                        </div>
                      </div>

                      <div className="space-y-3">
                        {/* TEG TRUCKS TABLE */}
                        <div className="border border-emerald-300 rounded overflow-hidden">
                          <div className="bg-emerald-800 text-white px-2.5 py-1 font-mono text-[10px] font-black uppercase flex justify-between">
                            <span>CAMINHÕES TEG</span>
                            <span>PRODUTO: {report.tegProduct || 'SOJA'}</span>
                          </div>
                          <table className="w-full text-center border-collapse text-xs table-fixed">
                            <thead>
                              <tr className="bg-emerald-100/70 text-emerald-950 font-mono text-[10px] uppercase border-b border-emerald-200 divide-x divide-emerald-200">
                                <th className="p-1 font-bold w-1/4">Aguardando no EcoPátio</th>
                                <th className="p-1 font-bold w-1/4">Liberados no EcoPátio</th>
                                <th className="p-1 font-bold w-1/4">No Pátio Externo</th>
                                <th className="p-1 font-bold w-1/4">No Terminal TEG</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="divide-x divide-emerald-200 bg-white font-mono font-black text-xs text-slate-900">
                                <td className="p-1.5 bg-amber-50/40 text-amber-900">{tegWaiting}</td>
                                <td className="p-1.5 bg-emerald-50/40 text-emerald-900">{tegReleased}</td>
                                <td className="p-1.5 bg-sky-50/40 text-sky-900">{tegExternal}</td>
                                <td className="p-1.5 bg-purple-50/40 text-purple-900">{tegInTerminal}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        {/* TEAG TRUCKS TABLE */}
                        <div className="border border-sky-300 rounded overflow-hidden">
                          <div className="bg-sky-800 text-white px-2.5 py-1 font-mono text-[10px] font-black uppercase flex justify-between">
                            <span>CAMINHÕES TEAG</span>
                            <span>PRODUTO: {report.teagProduct || 'AÇÚCAR'}</span>
                          </div>
                          <table className="w-full text-center border-collapse text-xs table-fixed">
                            <thead>
                              <tr className="bg-sky-100/70 text-sky-950 font-mono text-[10px] uppercase border-b border-sky-200 divide-x divide-sky-200">
                                <th className="p-1 font-bold w-1/4">Aguardando no EcoPátio</th>
                                <th className="p-1 font-bold w-1/4">Liberados no EcoPátio</th>
                                <th className="p-1 font-bold w-1/4">No Pátio Externo</th>
                                <th className="p-1 font-bold w-1/4">No Terminal TEAG</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="divide-x divide-sky-200 bg-white font-mono font-black text-xs text-slate-900">
                                <td className="p-1.5 bg-amber-50/40 text-amber-900">{teagWaiting}</td>
                                <td className="p-1.5 bg-emerald-50/40 text-emerald-900">{teagReleased}</td>
                                <td className="p-1.5 bg-sky-50/40 text-sky-900">{teagExternal}</td>
                                <td className="p-1.5 bg-purple-50/40 text-purple-900">{teagInTerminal}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>

                    {/* Occurrences / Notes Section inside expanded body */}
                    {hasOccurrences && (
                      <div className="bg-red-50 p-3 rounded-md border-2 border-red-300 text-xs text-red-950 flex items-start gap-2 shadow-2xs">
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        <div>
                          <strong className="font-mono text-[11px] text-red-800 uppercase block tracking-wider font-extrabold">
                            OBSERVAÇÕES / RESTRIÇÕES:
                          </strong>
                          <p className="mt-0.5 text-red-900 font-medium font-sans">{report.occurrences}</p>
                        </div>
                      </div>
                    )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
                    );
                  })
                )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
            </div>
          );
        })
        )}
      </div>

      {/* Navegação de Páginas (Rodapé) */}
      {filteredOpGroups.length > 0 && (
        <div className="bg-white border border-slate-300 rounded-xl px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
          <div className="text-slate-600">
            Página <strong className="text-slate-900">{safeCurrentPage}</strong> de{' '}
            <strong className="text-slate-900">{totalPages}</strong> ·{' '}
            <span className="text-slate-500">
              {filteredOpGroups.length} {filteredOpGroups.length === 1 ? 'ciclo diário' : 'ciclos diários'}
            </span>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              disabled={safeCurrentPage <= 1}
              onClick={() => goToPage(1)}
              className="px-2 py-1.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
              title="Primeira página"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Primeira</span>
            </button>

            <button
              type="button"
              disabled={safeCurrentPage <= 1}
              onClick={() => goToPage(safeCurrentPage - 1)}
              className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
              title="Página anterior"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Anterior</span>
            </button>

            <div className="flex items-center gap-1 px-1">
              {getVisiblePageNumbers().map((item, idx) =>
                item === 'ellipsis' ? (
                  <span key={`ell-${idx}`} className="px-1.5 text-slate-400 select-none">
                    ...
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => goToPage(item)}
                    className={`min-w-[30px] h-[30px] px-2 rounded-md border text-xs font-black transition-all cursor-pointer ${
                      item === safeCurrentPage
                        ? 'bg-[#08213D] text-white border-[#08213D] shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {item}
                  </button>
                )
              )}
            </div>

            <button
              type="button"
              disabled={safeCurrentPage >= totalPages}
              onClick={() => goToPage(safeCurrentPage + 1)}
              className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
              title="Próxima página"
            >
              <span>Próxima</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={safeCurrentPage >= totalPages}
              onClick={() => goToPage(totalPages)}
              className="px-2 py-1.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
              title="Última página"
            >
              <span className="hidden sm:inline">Última</span>
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Modal de confirmação de exclusão com senha 1020 */}
      {deleteTargetReport && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-lg border border-slate-300 shadow-xl max-w-md w-full overflow-hidden">
            {/* Modal Header */}
            <div className="bg-red-700 text-white p-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-red-200" />
                <h3 className="font-mono font-black text-sm uppercase tracking-wide">
                  EXCLUIR RELATÓRIO DE TURNO
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteTargetReport(null);
                  setDeletePasswordInput('');
                  setDeleteError('');
                }}
                className="text-white/80 hover:text-white p-1 rounded hover:bg-red-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleConfirmDelete} className="p-4 space-y-4">
              <div className="bg-red-50 border border-red-200 rounded p-3 text-xs text-red-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Atenção: Esta ação é irreversível.</span>
                </p>
                <p className="text-[11px] text-red-800">
                  Você está excluindo o relatório <strong className="font-mono">{deleteTargetReport.reportNumber} (Turno {deleteTargetReport.shiftLetter})</strong> .
                </p>
              </div>

              <div>
                <label className="block text-xs font-mono font-bold text-slate-700 uppercase mb-1.5 flex items-center gap-1.5">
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
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded font-mono text-sm focus:outline-none focus:ring-2 focus:ring-red-500 focus:bg-white transition-all"
                />
                {deleteError && (
                  <p className="text-xs font-bold text-red-600 mt-1.5 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{deleteError}</span>
                  </p>
                )}
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTargetReport(null);
                    setDeletePasswordInput('');
                    setDeleteError('');
                  }}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-bold font-mono uppercase transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-mono font-black uppercase flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirmar Exclusão</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de autorização para edição de relatório FINALIZADO com senha 0000 */}
      {editTargetReport && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-lg border border-slate-300 shadow-xl max-w-md w-full overflow-hidden">
            {/* Modal Header */}
            <div className="bg-sky-700 text-white p-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Pencil className="w-5 h-5 text-sky-200" />
                <h3 className="font-mono font-black text-sm uppercase tracking-wide">
                  EDITAR RELATÓRIO FINALIZADO
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditTargetReport(null);
                  setEditPasswordInput('');
                  setEditError('');
                }}
                className="text-white/80 hover:text-white p-1 rounded hover:bg-sky-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleConfirmEdit} className="p-4 space-y-4">
              <div className="bg-sky-50 border border-sky-200 rounded p-3 text-xs text-sky-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Atenção: Relatório já Finalizado</span>
                </p>
                <p className="text-[11px] text-sky-800">
                  Você está entrando para editar o relatório <strong className="font-mono">{editTargetReport.reportNumber || 'de Turno'}</strong> (Turno {editTargetReport.shiftLetter}).
                </p>
              </div>

              <div>
                <label className="block text-xs font-mono font-bold text-slate-700 uppercase mb-1.5 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                  <span>Senha de Confirmação:</span>
                </label>
                <input
                  type="password"
                  value={editPasswordInput}
                  onChange={(e) => {
                    setEditPasswordInput(e.target.value);
                    if (editError) setEditError('');
                  }}
                  placeholder="Digite a senha (0000)"
                  autoFocus
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded font-mono text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white transition-all"
                />
                {editError && (
                  <p className="text-xs font-bold text-red-600 mt-1.5 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{editError}</span>
                  </p>
                )}
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setEditTargetReport(null);
                    setEditPasswordInput('');
                    setEditError('');
                  }}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-bold font-mono uppercase transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded text-xs font-mono font-black uppercase flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Liberar Edição</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Janela Suspensa de Detalhamento do Aceite para visualização histórica */}
      {selectedReportAcceptance && (
        <DetalhamentoAceiteModal
          isOpen={true}
          onClose={() => setSelectedReportAcceptance(null)}
          acceptanceLots={selectedReportAcceptance.report.acceptanceLots || []}
          readOnly={true}
          reportTitle={`Relatório ${selectedReportAcceptance.report.reportNumber || ''} (Turno ${selectedReportAcceptance.report.shiftLetter || 'A'}) - ${formatDateBR(selectedReportAcceptance.report.date)}`}
        />
      )}

      {/* Modal de Aviso: Não há dados para extrair */}
      {noDataNotice && (
        <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-slate-900 border-2 border-amber-500/80 rounded-xl w-full max-w-md p-6 shadow-2xl text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-500/50 flex items-center justify-center mx-auto text-amber-400 shrink-0">
              <AlertCircle className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h3 className="text-base font-black text-white uppercase tracking-wider font-mono">
                Sem Dados de Aceite
              </h3>
              <p className="text-sm text-slate-300 font-medium leading-relaxed">
                {noDataNotice}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNoDataNotice(null)}
              className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black font-mono uppercase text-xs rounded-lg transition-colors cursor-pointer shadow-md"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {/* Modal de Envio por E-mail do Relatório */}
      {emailTargetReport && (
        <EnvioEmailRelatorioModal
          isOpen={!!emailTargetReport}
          onClose={() => setEmailTargetReport(null)}
          reportData={emailTargetReport}
          isPreSubmit={false}
        />
      )}
    </div>
  );
};
