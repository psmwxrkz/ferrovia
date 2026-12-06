import React, { useState } from 'react';
import { useRailway } from '../context/RailwayContext';
import { useAuth } from '../context/AuthContext';
import { RefreshCw, Trash2, ShieldCheck, User, LogOut } from 'lucide-react';
import { CnpjDataSourceModal } from './CnpjDataSourceModal';
import { UserProfileModal } from './UserProfileModal';
import { LogoFerroviaAtiva } from './LogoFerroviaAtiva';

export interface HeaderProps {
  onNavigateToDashboard?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onNavigateToDashboard }) => {
  const { resetToInitialData, clearFictitiousData } = useRailway();
  const { userProfile, isSupervisor, logout } = useAuth();
  const [isCnpjModalOpen, setIsCnpjModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  return (
    <header className="bg-slate-100 border-b border-slate-300 text-slate-900 sticky top-0 z-40 shadow-md">
      {/* Precision Brand Top Accent */}
      <div className="h-[2px] bg-gradient-to-r from-transparent via-[#00B8BC] to-transparent w-full opacity-70" />

      {/* Main Header Body */}
      <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Fixed Official Brand Logo */}
        <div className="flex items-center gap-3">
          <LogoFerroviaAtiva
            variant="full"
            theme="dark"
            showSubtitle={true}
            className="h-12 w-40"
            onLogoClick={onNavigateToDashboard}
          />
        </div>

        {/* Right Actions: Usuário + Departamento + Restaurar (Supervisor) + Sair */}
        <div className="flex items-center gap-2">
          {isSupervisor && (
            <>
              <button
                type="button"
                onClick={resetToInitialData}
                title="Restaurar dados de demonstração (TEG/TEAG, ciclos diários e comparativos)"
                className="flex items-center gap-1.5 text-slate-300 hover:text-white hover:bg-cyan-950/60 hover:border-[#00A3A6]/50 text-xs transition-all cursor-pointer bg-[#08213D]/80 px-2.5 py-1.5 rounded-md border border-slate-700/80 font-medium shadow-2xs active:scale-95"
              >
                <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden md:inline">Dados Fictícios</span>
              </button>
              <button
                type="button"
                onClick={clearFictitiousData}
                title="Limpar todos os dados fictícios (trens, relatórios e ciclos de demonstração)"
                className="flex items-center gap-1.5 text-slate-300 hover:text-rose-200 hover:bg-rose-950/60 hover:border-rose-500/50 text-xs transition-all cursor-pointer bg-[#08213D]/80 px-2.5 py-1.5 rounded-md border border-slate-700/80 font-medium shadow-2xs active:scale-95"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span className="hidden md:inline">Limpar Fictícios</span>
              </button>
            </>
          )}
          {userProfile && (
            <button
              type="button"
              onClick={() => setIsProfileModalOpen(true)}
              title="Abrir perfil do usuário e permissões"
              className="flex items-center gap-2 bg-[#08213D]/90 hover:bg-cyan-950/70 border border-slate-700/80 hover:border-[#00A3A6]/60 px-2.5 py-1.5 rounded-md transition-all cursor-pointer shadow-2xs"
            >
              {isSupervisor ? (
                <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0" />
              ) : (
                <User className="w-4 h-4 text-slate-300 shrink-0" />
              )}
              <div className="text-left leading-tight hidden sm:block">
                <div className="text-[11px] font-bold text-white max-w-[140px] truncate">
                  {userProfile.nome}
                </div>
                <div className="text-[9px] font-mono font-black uppercase tracking-wider text-cyan-300">
                  {isSupervisor ? 'Supervisor' : 'Assistente'}
                </div>
              </div>
              <span className="sm:hidden text-[10px] font-mono font-black uppercase text-cyan-300">
                {isSupervisor ? 'SUP' : 'ASS'}
              </span>
            </button>
          )}



          {userProfile && (
            <button
              type="button"
              onClick={() => void logout()}
              title="Sair do sistema"
              className="flex items-center gap-1.5 text-slate-300 hover:text-red-200 hover:bg-red-950/50 hover:border-red-500/40 text-xs transition-all cursor-pointer bg-[#08213D]/80 px-2.5 py-1.5 rounded-md border border-slate-700/80 font-medium shadow-2xs active:scale-95"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-300" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          )}
        </div>
      </div>

      {/* CNPJ Data Source Modal */}
      <CnpjDataSourceModal
        isOpen={isCnpjModalOpen}
        onClose={() => setIsCnpjModalOpen(false)}
      />

      {/* User Profile & Department Modal */}
      <UserProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />
    </header>
  );
};
