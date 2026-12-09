import React, { useMemo, useState, useEffect } from 'react';
import { useRailway } from '../context/RailwayContext';
import { TrainForecast, ShiftReport } from '../types';
import {
  Building2,
  Train,
  CheckCircle2,
  ArrowUpRight,
  Scale,
  FilePlus,
  FileText,
  Clock,
  LayoutDashboard,
  X,
} from 'lucide-react';
import { EmblemaDashboardFA } from './EmblemasModulosFA';

interface DashboardFIPSProps {
  onOpenTrainSequence?: (trainId: string) => void;
  onOpenComparative: (trainId: string) => void;
  onNavigateToShiftReport?: () => void;
  onCreateShiftReport?: () => void;
}

// Helper para buscar item do trem no relatório de turno
const getTrainReportItem = (train: TrainForecast, shiftReports?: ShiftReport[]) => {
  if (!shiftReports || shiftReports.length === 0) return null;
  for (const rep of shiftReports) {
    if (rep.railwayItems) {
      const match = rep.railwayItems.find((item) => {
        if (
          item.trainId === train.id ||
          item.id === `item-dis-${train.id}` ||
          item.id === `item-ant-${train.id}`
        ) {
          return true;
        }
        const itemCode = item.trainCode.trim().toUpperCase();
        const code = train.trainCode.trim().toUpperCase();
        return (
          itemCode === code ||
          (item.originalTrainCode && item.originalTrainCode.trim().toUpperCase() === code)
        );
      });
      if (match) return match;
    }
  }
  return null;
};

// Helper para descobrir terminal vinculado ao trem (TEG ou TEAG)
const getTrainTerminalUnit = (train: TrainForecast, reportItem?: any): 'TEG' | 'TEAG' => {
  if (reportItem?.terminalUnit === 'TEG' || reportItem?.terminalUnit === 'TEAG') {
    return reportItem.terminalUnit;
  }
  if (train.terminalUnit === 'TEG' || train.terminalUnit === 'TEAG') {
    return train.terminalUnit;
  }
  if (train.terminalId === 'term-teag' || train.terminalName?.includes('TEAG')) {
    return 'TEAG';
  }
  return 'TEG';
};

// Helper para verificar se um trem está em Antecipação (Previsão de encoste)
const isTrainAntecipacao = (train: TrainForecast, shiftReports?: ShiftReport[]) => {
  const dischargedWagonsCount = train.wagons?.filter((w) => w.isDischarged).length || 0;
  const isFullyDischarged =
    (train.wagons?.length || 0) > 0 && dischargedWagonsCount === train.wagons.length;
  const isCompleted =
    train.trainStatus === 'CONCLUIDO' || isFullyDischarged || train.trainStatus === 'CANCELADO';
  if (isCompleted) return false;

  const reportItem = getTrainReportItem(train, shiftReports);
  const shiftDocStatus = reportItem?.docStatus || train.shiftDocStatus;
  const isAccepted =
    shiftDocStatus === 'ACEITE' ||
    (shiftDocStatus !== 'ANTECIPAÇÃO' &&
      shiftDocStatus !== 'S/DOC' &&
      (train.trainStatus === 'EM_DESCARGA' || Boolean(train.acceptanceTime)));

  return !isAccepted;
};

export const DashboardFIPS: React.FC<DashboardFIPSProps> = ({
  onOpenComparative,
  onNavigateToShiftReport,
  onCreateShiftReport,
}) => {
  const {
    terminals,
    trains: allTrains,
    shiftReports,
    activeTerminalId,
    setActiveTerminalId,
    getTerminalWagonsRemaining,
  } = useRailway();

  const trains = useMemo(
    () => (allTrains || []).filter((t) => !t.archivedFromDeletedReport),
    [allTrains]
  );

  // Animação das barras de carregamento/nível do zero até o valor real ao acessar o módulo
  const [animateLevels, setAnimateLevels] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAnimateLevels(true);
    }, 60);
    return () => clearTimeout(timer);
  }, []);

  // Filter terminals based on active selection
  const visibleTerminals = useMemo(() => {
    return activeTerminalId === 'ALL'
      ? terminals
      : terminals.filter((t) => t.id === activeTerminalId);
  }, [terminals, activeTerminalId]);

  const selectedTerminal = useMemo(() => {
    if (activeTerminalId === 'ALL') return null;
    return terminals.find((t) => t.id === activeTerminalId) || null;
  }, [terminals, activeTerminalId]);

  // Sector Balança KPIs
  const totalTrainsWeighedLast24h = useMemo(() => {
    // Trens com status CONCLUIDO ou EM_DESCARGA com vagões talhados
    return trains.filter((t) => {
      if (activeTerminalId !== 'ALL' && t.terminalId !== activeTerminalId) return false;
      const dischargedWagonsCount = t.wagons?.filter((w) => w.isDischarged).length || 0;
      return t.trainStatus === 'CONCLUIDO' || dischargedWagonsCount > 0;
    }).length;
  }, [trains, activeTerminalId]);

  const activeDischargingTrainsCount = useMemo(() => {
    return trains.filter((t) => {
      if (activeTerminalId !== 'ALL' && t.terminalId !== activeTerminalId) return false;
      return t.trainStatus === 'EM_DESCARGA';
    }).length;
  }, [trains, activeTerminalId]);

  // Quantidade de trens em antecipação (previsões de encoste) no gestão ferroviária
  const antecipacaoTrainsCount = useMemo(() => {
    return trains.filter((train) => {
      if (!isTrainAntecipacao(train, shiftReports)) return false;

      const reportItem = getTrainReportItem(train, shiftReports);
      const currentTerminal = getTrainTerminalUnit(train, reportItem);

      const matchesTerminal =
        activeTerminalId === 'ALL' ||
        train.terminalId === activeTerminalId ||
        (activeTerminalId === 'term-teg' && currentTerminal === 'TEG') ||
        (activeTerminalId === 'term-teag' && currentTerminal === 'TEAG');

      return matchesTerminal;
    }).length;
  }, [trains, shiftReports, activeTerminalId]);

  const totalWagonsDischargedCount = useMemo(() => {
    return trains.reduce((acc, t) => {
      if (activeTerminalId !== 'ALL' && t.terminalId !== activeTerminalId) return acc;
      return acc + (t.wagons?.filter((w) => w.isDischarged).length || 0);
    }, 0);
  }, [trains, activeTerminalId]);

  return (
    <div className="space-y-5">
      {/* Top Header Padronizado */}
      <div className="bg-slate-100 border border-slate-300 rounded-xl p-4 text-slate-900 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-12 h-12 bg-white rounded-xl shadow-md border border-slate-200/90 flex items-center justify-center shrink-0">
            <EmblemaDashboardFA className="w-7 h-7" idSuffix="dash-top" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-slate-900 font-mono tracking-tight uppercase">
                DASHBOARD OPERACIONAL
              </h2>
            </div>
            <p className="text-xs text-slate-700 mt-0.5">
              Visão do fluxo ferroviário dos terminais TEG e TEAG.
            </p>
          </div>
        </div>

        {/* Terminal Switcher Filter */}
        <div className="flex items-center gap-1.5 bg-[#041220]/90 p-1.5 rounded-lg border border-slate-800 font-mono text-xs font-bold">
          <button
            onClick={() => setActiveTerminalId('ALL')}
            className={`px-3 py-1.5 rounded transition-all cursor-pointer ${
              activeTerminalId === 'ALL'
                ? 'bg-gradient-to-r from-[#008B99] to-[#00B4B6] text-white shadow-xs font-black'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            Todos os Terminais
          </button>
          {terminals.map((term) => (
            <button
              key={term.id}
              onClick={() => setActiveTerminalId(term.id)}
              className={`px-3 py-1.5 rounded transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTerminalId === term.id
                  ? 'bg-gradient-to-r from-[#008B99] to-[#00B4B6] text-white shadow-xs font-black'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <span>{term.code}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Indicadores do Dashboard e Acesso Rápido */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Trens em Descarga */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase font-bold text-slate-500 block">
              Trens em Descarga
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-black text-slate-900 font-mono">
                {activeDischargingTrainsCount}
              </span>
            </div>
          </div>
          <div className="p-3 bg-blue-50 text-blue-600 rounded-xl border border-blue-200">
            <Train className="w-6 h-6 stroke-[2.2]" />
          </div>
        </div>

        {/* 2. Trens Previsões (em antecipação no gestão ferroviária) */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase font-bold text-slate-500 block">
              Previsões de Trens
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-black text-slate-900 font-mono">
                {antecipacaoTrainsCount}
              </span>
            </div>
          </div>
          <div className="p-3 bg-blue-50 text-blue-600 rounded-xl border border-blue-200">
            <Clock className="w-6 h-6 stroke-[2.2]" />
          </div>
        </div>

        {/* 3. Trens Talhados nas Últimas 24h */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase font-bold text-slate-500 block">
              Trens Talhados nas Últimas 24h
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-black text-slate-900 font-mono">
                {totalTrainsWeighedLast24h}
              </span>
            </div>
          </div>
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-200">
            <CheckCircle2 className="w-6 h-6 stroke-[2.2]" />
          </div>
        </div>

        {/* 4. Acesso Rápido - Relatório de Turno */}
        {(onNavigateToShiftReport || onCreateShiftReport) && (
          <button
            type="button"
            onClick={onNavigateToShiftReport || onCreateShiftReport}
            className="bg-white border border-slate-200 hover:border-emerald-500 hover:shadow-md hover:bg-emerald-50/30 active:scale-[0.99] rounded-xl p-4 shadow-xs flex items-center justify-between transition-all cursor-pointer text-left group"
            title="Ir para a página de Relatório de Turno e expandir o ciclo diário em andamento"
          >
            <div>
              <span className="text-[11px] uppercase font-bold text-slate-500 group-hover:text-emerald-700 block transition-colors">
                Acesso Rápido
              </span>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="text-base font-black text-slate-900 group-hover:text-emerald-950 tracking-tight transition-colors">
                  Relatório de Turno
                </span>
              </div>
              <span className="text-[11px] text-slate-400 group-hover:text-emerald-600 block mt-0.5 transition-colors">
                Acessar página de relatório de turno
              </span>
            </div>
            <div className="p-3 bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white rounded-xl border border-emerald-200 group-hover:border-emerald-600 transition-all shrink-0 ml-3 shadow-xs">
              <FileText className="w-6 h-6 stroke-[2.2]" />
            </div>
          </button>
        )}
      </div>

      {/* VISÃO DO TERMINAL (TRENS EM DESCARGA E PÁTIO) */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-orange-500" />
            <h3 className="text-base font-black text-slate-800 tracking-tight">
              {selectedTerminal ? `VISÃO DO TERMINAL ${selectedTerminal.code}` : 'VISÃO DOS TERMINAIS'}
            </h3>
          </div>
          {selectedTerminal && (
            <span className="text-xs font-mono font-bold text-orange-700 bg-orange-100/90 px-2.5 py-1 rounded-md border border-orange-200 shadow-2xs">
              Filtrado: Apenas {selectedTerminal.code}
            </span>
          )}
        </div>

        <div className={`grid gap-4 ${selectedTerminal ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
          {visibleTerminals.map((terminal) => {
            const terminalTrains = trains.filter(
              (t) => t.terminalId === terminal.id && t.trainStatus !== 'CONCLUIDO' && t.trainStatus !== 'CANCELADO'
            );
            const wagonsRemaining = getTerminalWagonsRemaining(terminal.id);
            const activeDischargeInTerminal = terminalTrains.filter((t) => t.trainStatus === 'EM_DESCARGA');
            const patioInTerminal = terminalTrains.filter((t) => t.trainStatus === 'EM_PATIO');

            const terminalForecastTrains = trains.filter((train) => {
              if (!isTrainAntecipacao(train, shiftReports)) return false;
              const reportItem = getTrainReportItem(train, shiftReports);
              const termUnit = getTrainTerminalUnit(train, reportItem);
              return (
                train.terminalId === terminal.id ||
                termUnit === terminal.code ||
                (terminal.code === 'TEG' && (termUnit === 'TEG' || train.terminalId === 'term-teg')) ||
                (terminal.code === 'TEAG' && (termUnit === 'TEAG' || train.terminalId === 'term-teag'))
              );
            });

            const totalWagonsTerminal = terminalTrains.reduce((acc, t) => acc + t.wagons.length, 0);
            const totalDischargedTerminal = terminalTrains.reduce(
              (acc, t) => acc + t.wagons.filter((w) => w.isDischarged).length,
              0
            );
            const terminalProgressPct =
              totalWagonsTerminal > 0
                ? Math.round((totalDischargedTerminal / totalWagonsTerminal) * 100)
                : 0;

            const isTeg = terminal.code === 'TEG';

            return (
              <div
                key={terminal.id}
                className="bg-white border border-slate-200 rounded-xl p-4.5 shadow-xs space-y-4 flex flex-col justify-between"
              >
                {/* Terminal Header */}
                <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-black uppercase px-2 py-0.5 rounded tracking-wider border ${
                          isTeg
                            ? 'bg-orange-50 text-orange-700 border-orange-200'
                            : 'bg-sky-50 text-sky-700 border-sky-200'
                        }`}
                      >
                        {terminal.code}
                      </span>
                      <h4 className="text-sm font-bold text-slate-800">{terminal.name}</h4>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">
                      Vagões a Talhar
                    </span>
                    <span className="text-xl font-black text-orange-600 font-mono">
                      {wagonsRemaining}{' '}
                      <span className="text-xs font-normal text-slate-500">vagões</span>
                    </span>
                  </div>
                </div>

                {/* Progress Bar of Terminal */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-600">
                    <span className="font-medium">Restam Finalizar</span>
                    <span className="font-mono font-bold text-slate-800">
                      {totalDischargedTerminal} / {totalWagonsTerminal} vagões ({terminalProgressPct}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden border border-slate-200 p-[1px]">
                    <div
                      className={`h-full rounded-full transition-all duration-1000 ease-out ${
                        isTeg ? 'bg-orange-500 shadow-xs shadow-orange-500/30' : 'bg-sky-600 shadow-xs shadow-sky-600/30'
                      }`}
                      style={{ width: animateLevels ? `${terminalProgressPct}%` : '0%' }}
                    ></div>
                  </div>
                </div>

                {/* Composições no Terminal */}
                <div className="space-y-4 flex-1">
                  {/* 1. Trens em Descarga */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-2">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                        Em Descarga ({activeDischargeInTerminal.length})
                      </span>
                    </div>

                    {activeDischargeInTerminal.length === 0 ? (
                      <div className="bg-slate-50 rounded-lg p-2.5 text-center text-xs text-slate-500 border border-slate-100">
                        Nenhum trem em descarga para o terminal {isTeg ? 'TEG' : 'TEAG'}.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {activeDischargeInTerminal.map((train) => {
                          const trainRemaining = train.wagons.filter((w) => !w.isDischarged).length;
                          const trainDischarged = train.wagons.filter((w) => w.isDischarged).length;
                          const pct = train.wagons.length > 0 ? Math.round((trainDischarged / train.wagons.length) * 100) : 0;

                          return (
                            <div
                              key={train.id}
                              className="bg-slate-50 hover:bg-slate-100/80 p-3 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2.5 transition-colors"
                            >
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
                                  <Train className="w-4 h-4" />
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono font-bold text-slate-900 text-xs">
                                      {train.trainCode}
                                    </span>
                                    <span className="text-[10px] bg-slate-200 text-slate-700 px-1 py-0.2 rounded font-mono">
                                      {train.railroad || 'Não informado'}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-slate-500 block">
                                    {(train.client && train.client.trim().toLowerCase() !== 'geral' ? train.client : 'Não informado')} • {train.commodity}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-3">
                                <div className="text-right text-xs space-y-1">
                                  <span className="font-mono font-bold text-slate-800 block">
                                    {trainDischarged}/{train.wagons.length} vagões ({pct}%)
                                  </span>
                                  <div className="w-24 bg-slate-200/90 rounded-full h-1.5 overflow-hidden ml-auto">
                                    <div
                                      className="h-full bg-emerald-500 rounded-full transition-all duration-1000 ease-out"
                                      style={{ width: animateLevels ? `${pct}%` : '0%' }}
                                    />
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => onOpenComparative(train.id)}
                                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                                >
                                  <span>Comparativo</span>
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 2. Trens Previsões (Antecipação) */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-2">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-orange-500"></span>
                        Previsões ({terminalForecastTrains.length})
                      </span>
                    </div>

                    {terminalForecastTrains.length === 0 ? (
                      <div className="bg-slate-50 rounded-lg p-2.5 text-center text-xs text-slate-500 border border-slate-100">
                        Nenhum trem previsto para o terminal {isTeg ? 'TEG' : 'TEAG'}.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {terminalForecastTrains.map((train) => {
                          const totalWagons = train.wagonsCount || train.wagons?.length || 0;
                          const reportItem = getTrainReportItem(train, shiftReports);
                          const dockingTime =
                            train.dockingTime ||
                            reportItem?.dockingTime ||
                            train.eta ||
                            'Aguardando encoste';

                          return (
                            <div
                              key={train.id}
                              className="bg-orange-50/40 hover:bg-orange-50/70 p-3 rounded-lg border border-orange-200/80 flex flex-wrap items-center justify-between gap-2.5 transition-colors"
                            >
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-orange-100 text-orange-700 rounded-lg shrink-0 border border-orange-200">
                                  <Train className="w-4 h-4" />
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono font-bold text-slate-900 text-xs">
                                      {train.trainCode}
                                    </span>
                                    <span className="text-[10px] bg-orange-100 text-orange-800 px-1.5 py-0.2 rounded font-mono font-bold border border-orange-200">
                                      {(reportItem ? (reportItem.railroad || '').trim() : (train.railroad || '').trim()) || 'Não informado'}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-slate-600 block">
                                    {(() => {
                                      const raw = reportItem ? (reportItem.client || '').trim() : (train.client || '').trim();
                                      return raw && raw.toLowerCase() !== 'geral' ? raw : 'Não informado';
                                    })()} • {train.commodity}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                  <span className="inline-flex items-baseline gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200/90 shadow-2xs font-mono text-xs font-black text-slate-800">
                                    {totalWagons}
                                    <span className="text-[10px] font-semibold text-slate-500">vagões</span>
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100/90 border border-slate-200/90 font-mono text-[11px] text-slate-600">
                                    <Clock className="w-3 h-3 text-teal-600 shrink-0" />
                                    <span className="text-[10px] font-sans font-semibold text-slate-500">Previsão:</span>
                                    <strong className="font-black text-slate-900">{dockingTime}</strong>
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

    </div>
  );
};
