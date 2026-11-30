import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmacaoRelatorioModalProps {
  isOpen: boolean;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmacaoRelatorioModal: React.FC<ConfirmacaoRelatorioModalProps> = ({
  isOpen,
  message,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[250] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 select-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.2 }}
          className="bg-slate-900 border-2 border-amber-500/60 text-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden p-6 space-y-5"
        >
          {/* Header Icon + Title */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="bg-amber-500/20 text-amber-400 p-3 rounded-xl border border-amber-500/40 shadow-inner">
                <AlertTriangle className="w-6 h-6 stroke-[2.2]" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black font-mono tracking-tight text-amber-400 uppercase">
                  ATENÇÃO - CONFIRMAÇÃO
                </h3>
                <p className="text-[11px] font-mono text-slate-400 uppercase">
                  Relatório anterior em aberto
                </p>
              </div>
            </div>
            <button
              onClick={onCancel}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Message Body */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 text-xs sm:text-sm font-mono font-bold text-slate-200 leading-relaxed uppercase">
            {message}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono font-bold rounded-lg text-xs uppercase tracking-wider transition-all cursor-pointer border border-slate-700 active:scale-95"
            >
              CANCELAR
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-mono font-black rounded-lg text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md shadow-amber-950/50 border border-amber-400 active:scale-95 flex items-center gap-1.5"
            >
              CONFIRMAR E INICIAR
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
