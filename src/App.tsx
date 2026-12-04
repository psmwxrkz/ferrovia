import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RailwayProvider, useRailway } from './context/RailwayContext';
import { ShiftReport, ShiftHorario } from './types';
import { Header } from './components/Header';
import { LoginScreen } from './components/LoginScreen';
import { DashboardFIPS } from './components/DashboardFIPS';
import { GestaoFerroviaria } from './components/GestaoFerroviaria';
import { RelatorioTurnoView } from './components/RelatorioTurnoView';
import { ComparativoDigital } from './components/ComparativoDigital';
import { ListagemSequencialModal } from './components/ListagemSequencialModal';
import { RelatorioTurnoModal } from './components/RelatorioTurnoModal';
import { ConfirmacaoRelatorioModal } from './components/ConfirmacaoRelatorioModal';
import { CamerasBalancasView } from './components/CamerasBalancasView';
import { ModuloRelatorios } from './components/ModuloRelatorios';
import { ComoUsarView } from './components/ComoUsarView';
import {
  EmblemaDashboardFA,
  EmblemaGestaoFA,
  EmblemaRelatorioTurnoFA,
  EmblemaCamerasFA,
  EmblemaRelatoriosFA,
  EmblemaComoUsarFA,
} from './components/EmblemasModulosFA';
import { checkShiftReportCreationWarning } from './utils/operationalDay';

function AppContent() {
  const { shiftReports, trains } = useRailway();
  const [activeTab, setActiveTab] = useState<'dashboard' | 'gestao' | 'relatorios' | 'relatorio_turno' | 'cameras' | 'como_usar'>('gestao');

  // Detect standalone comparative mode: ?comparativo=<id>&standalone=1
  const [standaloneTrainId, setStandaloneTrainId] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const cId = params.get('comparativo') || params.get('trainId') || params.get('trem');
      const isStandalone = params.get('standalone') === '1' || params.get('standalone') === 'true';
      if (cId && isStandalone) {
        return cId;
      }
    } catch {
      // ignore
    }
    return null;
  });

  // Modal & Workspace states
  const [selectedTrainForSequence, setSelectedTrainForSequence] = useState<string | null>(null);
  const [selectedTrainForComparative, setSelectedTrainForComparative] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const cId = params.get('comparativo') || params.get('trainId') || params.get('trem');
      const isStandalone = params.get('standalone') === '1' || params.get('standalone') === 'true';
      if (cId && !isStandalone) {
        return cId;
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [isShiftReportModalOpen, setIsShiftReportModalOpen] = useState(false);
  const [editingShiftReport, setEditingShiftReport] = useState<ShiftReport | null>(null);
  const [targetOpDateKey, setTargetOpDateKey] = useState<string | null>(null);
  const [targetShiftHorario, setTargetShiftHorario] = useState<ShiftHorario | null>(null);
  const [autoExpandCycleTrigger, setAutoExpandCycleTrigger] = useState<number>(0);

  // Sync with browser navigation
  React.useEffect(() => {
    const handlePopState = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const cId = params.get('comparativo') || params.get('trainId') || params.get('trem');
        const isStandalone = params.get('standalone') === '1' || params.get('standalone') === 'true';
        if (cId && isStandalone) {
          setStandaloneTrainId(cId);
        } else if (cId) {
          setSelectedTrainForComparative(cId);
        } else {
          setStandaloneTrainId(null);
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Se o trem atualmente aberto no comparativo for excluído, fecha a visualização do comparativo
  React.useEffect(() => {
    if (selectedTrainForComparative) {
      const exists = (trains || []).some(
        (t) =>
          t.id === selectedTrainForComparative ||
          t.trainCode.trim().toUpperCase() === selectedTrainForComparative.trim().toUpperCase()
      );
      if (!exists) {
        setSelectedTrainForComparative(null);
      }
    }
  }, [trains, selectedTrainForComparative]);

  // Confirmation modal states
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [confirmMessage, setConfirmMessage] = useState('');
  const [pendingTarget, setPendingTarget] = useState<{
    opKey?: string;
    horario?: ShiftHorario;
  } | null>(null);

  const doOpenCreationModal = (opKey?: string, horario?: ShiftHorario) => {
    setEditingShiftReport(null);
    setTargetOpDateKey(opKey || null);
    setTargetShiftHorario(horario || null);
    setIsShiftReportModalOpen(true);
  };

  const handleCreateShiftReport = (targetOpKey?: string, targetHorario?: ShiftHorario) => {
    const warning = checkShiftReportCreationWarning(shiftReports, targetOpKey, targetHorario);
    if (warning.needsConfirmation) {
      setConfirmMessage(warning.message);
      setPendingTarget({ opKey: targetOpKey, horario: targetHorario });
      setIsConfirmModalOpen(true);
    } else {
      doOpenCreationModal(targetOpKey, targetHorario);
    }
  };

  const handleConfirmCreation = () => {
    setIsConfirmModalOpen(false);
    if (pendingTarget) {
      doOpenCreationModal(pendingTarget.opKey, pendingTarget.horario);
      setPendingTarget(null);
    } else {
      doOpenCreationModal();
    }
  };

  const handleEditShiftReport = (report: ShiftReport) => {
    setEditingShiftReport(report);
    setTargetOpDateKey(null);
    setIsShiftReportModalOpen(true);
  };

  // SE ESTIVER EM MODO STANDALONE (NOVA ABA):
  // "Na tela que abrir, manter apenas os dados de comparativo (do topo ao fim do comparativo)"
  if (standaloneTrainId) {
    return (
      <div className="min-h-screen bg-[#f0f2f5] text-slate-900 font-sans antialiased p-2 sm:p-4 select-none selection:bg-[#009698] selection:text-white">
        <ComparativoDigital
          trainId={standaloneTrainId}
          isStandalone={true}
          onBack={() => {
            window.location.href = window.location.origin + window.location.pathname;
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f0f2f5] text-slate-900 font-sans antialiased flex flex-col selection:bg-[#009698] selection:text-white">
      <Header
        onNavigateToDashboard={() => {
          setActiveTab('dashboard');
          setSelectedTrainForComparative(null);
          setAutoExpandCycleTrigger(0);
        }}
      />

      {/* High Density Sub Navigation Bar */}
      <nav className="h-10 bg-white border-b border-slate-300 flex items-center px-4 shrink-0 shadow-2xs z-30 sticky top-[69px] overflow-hidden">
        <div className="max-w-7xl w-full h-full mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 h-full text-xs font-bold shrink-0">
            <button
              onClick={() => {
                setActiveTab('dashboard');
                setSelectedTrainForComparative(null);
                setAutoExpandCycleTrigger(0);
              }}
              className={`flex items-center gap-1.5 h-full px-3 border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'dashboard' && !selectedTrainForComparative
                  ? 'border-[#009698] text-[#08213D] bg-cyan-50/70 font-black shadow-2xs'
                  : 'border-transparent text-slate-600 hover:text-[#08213D] hover:bg-slate-50 font-bold'
              }`}
            >
              <EmblemaDashboardFA className="w-4 h-4 shrink-0" idSuffix="nav-dash" />
              <span>Dashboard</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('gestao');
                setSelectedTrainForComparative(null);
                setAutoExpandCycleTrigger(0);
              }}
              className={`flex items-center gap-1.5 h-full px-3 border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'gestao' && !selectedTrainForComparative
                  ? 'border-[#009698] text-[#08213D] bg-cyan-50/70 font-black shadow-2xs'
                  : 'border-transparent text-slate-600 hover:text-[#08213D] hover:bg-slate-50 font-bold'
              }`}
            >
              <EmblemaGestaoFA className="w-4 h-4 shrink-0" idSuffix="nav-gestao" />
              <span>Gestão Ferroviária</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('relatorio_turno');
                setSelectedTrainForComparative(null);
                setAutoExpandCycleTrigger(0);
              }}
              className={`flex items-center gap-1.5 h-full px-3 border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'relatorio_turno' && !selectedTrainForComparative
                  ? 'border-[#009698] text-[#08213D] bg-cyan-50/70 font-black shadow-2xs'
                  : 'border-transparent text-slate-600 hover:text-[#08213D] hover:bg-slate-50 font-bold'
              }`}
            >
              <EmblemaRelatorioTurnoFA className="w-4 h-4 shrink-0" idSuffix="nav-turno" />
              <span>Relatório de Turno</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('cameras');
                setSelectedTrainForComparative(null);
                setAutoExpandCycleTrigger(0);
              }}
              className={`flex items-center gap-1.5 h-full px-3 border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'cameras' && !selectedTrainForComparative
                  ? 'border-[#009698] text-[#08213D] bg-cyan-50/70 font-black shadow-2xs'
                  : 'border-transparent text-slate-600 hover:text-[#08213D] hover:bg-slate-50 font-bold'
              }`}
            >
              <EmblemaCamerasFA className="w-4 h-4 shrink-0" idSuffix="nav-cameras" />
              <span>Câmeras</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('relatorios');
                setSelectedTrainForComparative(null);
                setAutoExpandCycleTrigger(0);
              }}
              className={`flex items-center gap-1.5 h-full px-3 border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'relatorios' && !selectedTrainForComparative
                  ? 'border-[#009698] text-[#08213D] bg-cyan-50/70 font-black shadow-2xs'
                  : 'border-transparent text-slate-600 hover:text-[#08213D] hover:bg-slate-50 font-bold'
              }`}
            >
              <EmblemaRelatoriosFA className="w-4 h-4 shrink-0" idSuffix="nav-relat" />
              <span>Relatórios</span>
            </button>
          </div>

          <button
            onClick={() => {
              setActiveTab('como_usar');
              setSelectedTrainForComparative(null);
              setAutoExpandCycleTrigger(0);
            }}
            className={`flex items-center gap-1.5 h-full px-3 border-b-2 text-xs transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'como_usar' && !selectedTrainForComparative
                ? 'border-[#009698] text-[#08213D] bg-cyan-50/70 font-black shadow-2xs'
                : 'border-transparent text-slate-600 hover:text-[#08213D] hover:bg-slate-50 font-bold'
            }`}
          >
            <EmblemaComoUsarFA className="w-4 h-4 shrink-0" idSuffix="nav-guia" />
            <span>Como Usar</span>
          </button>
        </div>
      </nav>

      {/* Main Container */}
      <main className={`w-full mx-auto px-2 sm:px-4 py-4 space-y-4 flex-1 ${selectedTrainForComparative ? 'max-w-[1920px]' : 'max-w-7xl'}`}>
        {/* View Switcher or Active Comparative Fullscreen */}
        {selectedTrainForComparative ? (
          <ComparativoDigital
            trainId={selectedTrainForComparative}
            onBack={() => setSelectedTrainForComparative(null)}
          />
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardFIPS
                onOpenTrainSequence={(id) => setSelectedTrainForSequence(id)}
                onOpenComparative={(id) => setSelectedTrainForComparative(id)}
                onNavigateToShiftReport={() => {
                  setActiveTab('relatorio_turno');
                  setSelectedTrainForComparative(null);
                  setAutoExpandCycleTrigger(Date.now());
                }}
              />
            )}
            {activeTab === 'relatorios' && (
              <ModuloRelatorios
                onOpenTrainSequence={(id) => setSelectedTrainForSequence(id)}
                onOpenComparative={(id) => setSelectedTrainForComparative(id)}
                onNavigateToShiftReport={() => {
                  setActiveTab('relatorio_turno');
                  setSelectedTrainForComparative(null);
                  setAutoExpandCycleTrigger(Date.now());
                }}
              />
            )}
            {activeTab === 'relatorio_turno' && (
              <RelatorioTurnoView
                onCreateClick={handleCreateShiftReport}
                onEditClick={handleEditShiftReport}
                onOpenTrainSequence={(id) => setSelectedTrainForSequence(id)}
                autoExpandCycleTrigger={autoExpandCycleTrigger}
                onAutoExpandConsumed={() => setAutoExpandCycleTrigger(0)}
              />
            )}            
            {activeTab === 'gestao' && (
              <GestaoFerroviaria
                onOpenTrainSequence={(id) => setSelectedTrainForSequence(id)}
                onOpenComparative={(id) => setSelectedTrainForComparative(id)}
                onCreateShiftReportClick={handleCreateShiftReport}
              />
            )}
            {activeTab === 'cameras' && (
              <CamerasBalancasView />
            )}
            {activeTab === 'como_usar' && (
              <ComoUsarView
                onNavigateToTab={(tab) => {
                  setActiveTab(tab);
                  setSelectedTrainForComparative(null);
                  setAutoExpandCycleTrigger(0);
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Global Footer Bar */}
      <footer className="h-8 bg-[#1e293b] border-t border-slate-700 flex items-center px-4 justify-center text-[12px] text-slate-400 shrink-0 font-mono">
        <div>2026 Ferrovia Ativa - BALTECH SOLUTIONS</div>
      </footer>

      {/* Modals */}
      {selectedTrainForSequence && (
        <ListagemSequencialModal
          trainId={selectedTrainForSequence}
          onClose={() => setSelectedTrainForSequence(null)}
        />
      )}

      {isShiftReportModalOpen && (
        <RelatorioTurnoModal
          initialReport={editingShiftReport}
          targetOpDateKey={targetOpDateKey}
          targetShiftHorario={targetShiftHorario}
          onClose={() => {
            setIsShiftReportModalOpen(false);
            setEditingShiftReport(null);
            setTargetOpDateKey(null);
            setTargetShiftHorario(null);
          }}
        />
      )}

      <ConfirmacaoRelatorioModal
        isOpen={isConfirmModalOpen}
        message={confirmMessage}
        onConfirm={handleConfirmCreation}
        onCancel={() => {
          setIsConfirmModalOpen(false);
          setPendingTarget(null);
        }}
      />
    </div>
  );
}

function AuthGate() {
  const { authStatus } = useAuth();

  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen bg-[#06182B] flex flex-col items-center justify-center gap-3 text-white p-4">
        <Loader2 className="w-8 h-8 text-[#00B8BC] animate-spin" />
        <p className="text-xs font-mono uppercase tracking-wider text-slate-300">
          Validando autenticação e departamento...
        </p>
      </div>
    );
  }

  if (authStatus !== 'authenticated') {
    return <LoginScreen />;
  }

  return (
    <RailwayProvider>
      <AppContent />
    </RailwayProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  );
}

