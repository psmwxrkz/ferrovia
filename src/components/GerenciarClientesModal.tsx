import React, { useState } from 'react';
import { Database, Plus, Trash2, X, Check, Building2 } from 'lucide-react';
import { useRailway } from '../context/RailwayContext';

interface GerenciarClientesModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTerminal?: 'TEG' | 'TEAG';
}

export const GerenciarClientesModal: React.FC<GerenciarClientesModalProps> = ({
  isOpen,
  onClose,
  initialTerminal = 'TEG',
}) => {
  const { clientOptions, addClientOption, removeClientOption, showToast } = useRailway();
  const [activeTab, setActiveTab] = useState<'TEG' | 'TEAG'>(initialTerminal);
  const [newClientName, setNewClientName] = useState('');
  const [deleteConfirmClient, setDeleteConfirmClient] = useState<string | null>(null);

  if (!isOpen) return null;

  const currentList = clientOptions[activeTab] || [];

  const handleAdd = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = newClientName.trim().toUpperCase();
    if (!clean) {
      showToast('Digite o nome do cliente antes de adicionar.', 'warning');
      return;
    }
    const added = addClientOption(activeTab, clean);
    if (added) {
      showToast(`Cliente "${clean}" adicionado à lista do ${activeTab}!`, 'success');
      setNewClientName('');
    } else {
      showToast(`O cliente "${clean}" já está na lista do ${activeTab}.`, 'info');
    }
  };

  const handleRemove = (clientName: string) => {
    removeClientOption(activeTab, clientName);
    setDeleteConfirmClient(null);
    showToast(`Cliente "${clientName}" removido da lista do ${activeTab}.`, 'info');
  };

  return (
    <div className="fixed inset-0 z-60 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in duration-150">
      <div className="bg-white border border-slate-300 rounded-xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="bg-[#1e293b] px-4 py-3.5 border-b border-slate-700 flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-orange-500/20 text-orange-400 border border-orange-500/30">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-black font-mono tracking-wider uppercase text-white">
                Fonte de Dados — Clientes
              </h3>
              <p className="text-[10px] text-slate-300">
                Adicione ou remova opções de clientes do relatório de turno
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700/60 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Terminal Switcher Tabs */}
        <div className="bg-slate-100 p-1.5 border-b border-slate-200 flex gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('TEG');
              setDeleteConfirmClient(null);
            }}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-mono font-bold uppercase transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'TEG'
                ? 'bg-orange-600 text-white shadow-xs font-black'
                : 'text-slate-600 hover:bg-slate-200/80'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Terminal TEG</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
              activeTab === 'TEG' ? 'bg-orange-800 text-orange-100' : 'bg-slate-300 text-slate-700'
            }`}>
              {clientOptions.TEG?.length || 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('TEAG');
              setDeleteConfirmClient(null);
            }}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-mono font-bold uppercase transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'TEAG'
                ? 'bg-sky-600 text-white shadow-xs font-black'
                : 'text-slate-600 hover:bg-slate-200/80'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Terminal TEAG</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
              activeTab === 'TEAG' ? 'bg-sky-800 text-sky-100' : 'bg-slate-300 text-slate-700'
            }`}>
              {clientOptions.TEAG?.length || 0}
            </span>
          </button>
        </div>

        {/* Body Content */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Add Client Form */}
          <form onSubmit={handleAdd} className="space-y-1.5">
            <label className="text-[11px] font-mono font-bold uppercase text-slate-700 block">
              Adicionar Novo Cliente ({activeTab}):
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value.toUpperCase())}
                placeholder=""
                className="flex-1 px-3 py-1.5 text-xs font-mono font-bold uppercase bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
              />
              <button
                type="submit"
                className={`px-3 py-1.5 rounded-lg text-white font-mono font-bold text-xs uppercase transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 ${
                  activeTab === 'TEG' ? 'bg-orange-600 hover:bg-orange-700' : 'bg-sky-600 hover:bg-sky-700'
                }`}
              >
                <Plus className="w-3.5 h-3.5 stroke-[3]" />
                <span>Adicionar</span>
              </button>
            </div>
          </form>

          {/* Active Clients List */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between text-[11px] font-mono font-bold uppercase text-slate-600">
              <span>Clientes Cadastrados ({currentList.length})</span>
            </div>

            {currentList.length === 0 ? (
              <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-lg text-center text-xs text-slate-400">
                Nenhum cliente cadastrado para este terminal.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {currentList.map((client) => {
                  const isConfirming = deleteConfirmClient === client;
                  return (
                    <div
                      key={client}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono font-bold flex items-center justify-between transition-all ${
                        isConfirming
                          ? 'bg-red-50 border-red-300 text-red-900 ring-2 ring-red-400/30'
                          : activeTab === 'TEG'
                          ? 'bg-orange-50/60 border-orange-200 text-orange-950 hover:bg-orange-100/60'
                          : 'bg-sky-50/60 border-sky-200 text-sky-950 hover:bg-sky-100/60'
                      }`}
                    >
                      <span className="truncate" title={client}>{client}</span>
                      {isConfirming ? (
                        <div className="flex items-center gap-1 ml-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRemove(client)}
                            title="Confirmar exclusão"
                            className="p-1 bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer"
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmClient(null)}
                            title="Cancelar"
                            className="p-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmClient(client)}
                          title={`Remover ${client}`}
                          className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-100/60 rounded transition-colors cursor-pointer ml-1 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[#1e293b] hover:bg-slate-800 text-white font-mono font-bold text-xs uppercase rounded-lg shadow-xs transition-all cursor-pointer active:scale-95"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};
