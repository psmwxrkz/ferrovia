import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle, AlertCircle, Info, AlertTriangle, X, Save } from 'lucide-react';

export interface ToastMessage {
  id: string;
  message: string;
  type?: 'success' | 'info' | 'warning' | 'error' | 'draft';
}

interface ToastProps {
  toast: ToastMessage | null;
  onClose: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onClose }) => {
  const isDraft = toast?.type === 'draft' || toast?.message.toLowerCase().includes('rascunho');

  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, y: 35, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 25, scale: 0.95 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className={`fixed bottom-6 right-6 z-[300] max-w-sm w-full bg-slate-900/95 text-white shadow-2xl backdrop-blur-md rounded-xl p-3.5 flex items-center justify-between gap-3 font-sans selection:bg-orange-500 selection:text-white border ${
            isDraft
              ? 'border-orange-500/60 shadow-orange-950/50 ring-2 ring-orange-500/30'
              : 'border-slate-700/80 shadow-slate-950/50'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                isDraft
                  ? 'bg-orange-500/25 text-orange-400 border border-orange-500/50 shadow-sm shadow-orange-500/20'
                  : toast.type === 'success' || !toast.type
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : toast.type === 'warning'
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                  : toast.type === 'error'
                  ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                  : 'bg-sky-500/20 text-sky-400 border border-sky-500/30'
              }`}
            >
              {isDraft ? (
                <Save className="w-5 h-5 text-orange-400" />
              ) : toast.type === 'success' || !toast.type ? (
                <CheckCircle className="w-5 h-5 text-emerald-400" />
              ) : toast.type === 'warning' ? (
                <AlertTriangle className="w-5 h-5 text-amber-400" />
              ) : toast.type === 'error' ? (
                <AlertCircle className="w-5 h-5 text-red-400" />
              ) : (
                <Info className="w-5 h-5 text-sky-400" />
              )}
            </div>
            <div className="flex flex-col">
              <span className={`text-xs font-bold font-mono tracking-tight leading-snug ${
                isDraft ? 'text-orange-100' : 'text-slate-100'
              }`}>
                {toast.message}
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            type="button"
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
