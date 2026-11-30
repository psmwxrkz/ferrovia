import React, { useState, useEffect } from 'react';
import { X, Database, Plus, Search, Trash2, Edit2, RotateCcw, Save, Check } from 'lucide-react';
import {
  CnpjOriginItem,
  getStoredCnpjOriginList,
  saveCnpjOriginList,
  DEFAULT_CNPJ_ORIGIN_LIST,
  formatCNPJ,
  cleanCNPJDigits,
} from '../utils/cnpjDataSource';

interface CnpjDataSourceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CnpjDataSourceModal: React.FC<CnpjDataSourceModalProps> = ({ isOpen, onClose }) => {
  const [items, setItems] = useState<CnpjOriginItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');

  // Form states for creating / editing
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [inputCnpj, setInputCnpj] = useState('');
  const [inputOriginName, setInputOriginName] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setItems(getStoredCnpjOriginList());
      setSearchTerm('');
      resetForm();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const resetForm = () => {
    setEditingIndex(null);
    setInputCnpj('');
    setInputOriginName('');
    setFormError('');
  };

  const handleEditClick = (item: CnpjOriginItem, index: number) => {
    setEditingIndex(index);
    setInputCnpj(item.cnpj);
    setInputOriginName(item.originName);
    setFormError('');
  };

  const handleDeleteClick = (indexToDelete: number) => {
    const updated = items.filter((_, idx) => idx !== indexToDelete);
    setItems(updated);
    saveCnpjOriginList(updated);
    if (editingIndex === indexToDelete) {
      resetForm();
    }
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const formattedCnpj = formatCNPJ(inputCnpj);
    const cleanDigits = cleanCNPJDigits(formattedCnpj);
    const cleanOrigin = inputOriginName.trim().toUpperCase();

    if (cleanDigits.length < 14) {
      setFormError('Informe um CNPJ válido com 14 dígitos.');
      return;
    }

    if (!cleanOrigin) {
      setFormError('Informe o Nome do Transbordo / Origem.');
      return;
    }

    // Check duplicate CNPJ
    const duplicateIdx = items.findIndex(
      (item, idx) => cleanCNPJDigits(item.cnpj) === cleanDigits && idx !== editingIndex
    );

    if (duplicateIdx !== -1) {
      setFormError(`Este CNPJ já está cadastrado para: ${items[duplicateIdx].originName}`);
      return;
    }

    let updatedList: CnpjOriginItem[];
    if (editingIndex !== null) {
      updatedList = [...items];
      updatedList[editingIndex] = { cnpj: formattedCnpj, originName: cleanOrigin };
    } else {
      updatedList = [{ cnpj: formattedCnpj, originName: cleanOrigin }, ...items];
    }

    setItems(updatedList);
    saveCnpjOriginList(updatedList);
    resetForm();
  };

  const handleRestoreDefaults = () => {
    if (confirm('Deseja restaurar a lista padrão de CNPJs e Nomes de Origem? Todas as alterações personalizadas serão substituídas.')) {
      setItems(DEFAULT_CNPJ_ORIGIN_LIST);
      saveCnpjOriginList(DEFAULT_CNPJ_ORIGIN_LIST);
      resetForm();
    }
  };

  const filteredItems = items.filter((item) => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return true;
    return (
      item.cnpj.toLowerCase().includes(term) ||
      cleanCNPJDigits(item.cnpj).includes(term) ||
      item.originName.toLowerCase().includes(term)
    );
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto animate-fadeIn">
      <div className="bg-white border border-slate-300 rounded-xl w-full max-w-4xl my-4 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 px-5 py-3.5 flex items-center justify-between text-white border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-orange-500 text-white rounded-lg shadow-md">
              <Database className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div>
              <h3 className="text-sm font-black font-mono tracking-wide uppercase text-white">
                CADASTRAR CNPJ TRANSBORDO
              </h3>
              <p className="text-[11px] text-slate-300">
                Fonte de dados para CNPJ Transbordo com Nome da Origem
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1 bg-slate-50">
          {/* Form Box */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black font-mono uppercase text-slate-800 flex items-center gap-2">
                {editingIndex !== null ? (
                  <>
                    <Edit2 className="w-4 h-4 text-orange-500" />
                    <span>Editar CNPJ Transbordo x Nome Origem</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 text-emerald-600" />
                    <span>Cadastrar Novo Mapeamento CNPJ</span>
                  </>
                )}
              </h4>

              {editingIndex !== null && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs text-slate-500 hover:text-slate-800 font-bold underline cursor-pointer"
                >
                  Cancelar Edição
                </button>
              )}
            </div>

            <form onSubmit={handleSaveForm} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-bold text-slate-700 font-mono uppercase mb-1">
                  CNPJ Transbordo
                </label>
                <input
                  type="text"
                  value={inputCnpj}
                  onChange={(e) => setInputCnpj(formatCNPJ(e.target.value))}
                  placeholder="00.000.000/0000-00"
                  maxLength={18}
                  className="w-full bg-white border border-slate-300 font-mono text-xs px-3 py-2 rounded-lg text-slate-900 font-bold focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="block text-[11px] font-bold text-slate-700 font-mono uppercase mb-1">
                  Nome Transbordo / Origem
                </label>
                <input
                  type="text"
                  value={inputOriginName}
                  onChange={(e) => setInputOriginName(e.target.value.toUpperCase())}
                  placeholder="EX: VLI-GUARA / RUMO-RONDONOPOLIS"
                  className="w-full bg-white border border-slate-300 text-xs px-3 py-2 rounded-lg text-slate-900 font-bold focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 uppercase"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className={`w-full py-2 px-3 text-white text-xs font-mono font-black rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer uppercase shadow-sm ${
                    editingIndex !== null
                      ? 'bg-orange-600 hover:bg-orange-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {editingIndex !== null ? (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Atualizar</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      <span>Cadastrar</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {formError && (
              <p className="text-xs font-bold text-red-600 font-mono bg-red-50 p-2 rounded border border-red-200">
                ⚠️ {formError}
              </p>
            )}
          </div>

          {/* Search & Actions Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Pesquisar por CNPJ ou Nome da Origem..."
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:bg-white focus:border-orange-500"
              />
            </div>

            <div className="flex items-center gap-2 justify-between sm:justify-end">
              <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded border border-slate-200">
                {filteredItems.length} de {items.length} registro(s)
              </span>
            </div>
          </div>

          {/* Data Table */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-slate-200 font-mono text-[11px] uppercase border-b border-slate-800 sticky top-0 z-10">
                    <th className="p-2.5 font-black text-center w-44">CNPJ Transbordo</th>
                    <th className="p-2.5 font-black text-left">Nome do Transbordo / Origem</th>
                    <th className="p-2.5 font-black text-center w-24">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-8 text-center text-slate-400 italic font-medium">
                        Nenhum registro encontrado.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      // Original index in full list
                      const originalIndex = items.findIndex(
                        (orig) => cleanCNPJDigits(orig.cnpj) === cleanCNPJDigits(item.cnpj)
                      );

                      const isEditingThis = editingIndex === originalIndex;

                      return (
                        <tr
                          key={item.cnpj}
                          className={`transition-colors ${
                            isEditingThis ? 'bg-orange-50/80 border-l-4 border-l-orange-500' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="p-2.5 font-mono font-bold text-center text-slate-900">
                            {item.cnpj}
                          </td>
                          <td className="p-2.5 font-bold text-slate-800 uppercase">
                            {item.originName}
                          </td>
                          <td className="p-2.5 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleEditClick(item, originalIndex)}
                                className="p-1 text-slate-600 hover:text-orange-600 hover:bg-orange-50 rounded transition-colors cursor-pointer"
                                title="Editar este CNPJ"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteClick(originalIndex)}
                                className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                                title="Excluir este CNPJ"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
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

        {/* Footer */}
        <div className="bg-white px-5 py-3 border-t border-slate-200 flex items-center justify-between">
          <span className="text-xs text-slate-500 font-mono">
            * As alterações ficam salvas no armazenamento do seu navegador.
          </span>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-mono font-bold text-xs rounded-lg uppercase tracking-wide transition-colors cursor-pointer"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};
