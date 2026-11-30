import React, { useState, useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';

interface DeleteConfirmButtonProps {
  onDelete: () => void;
  title?: string;
}

export const DeleteConfirmButton: React.FC<DeleteConfirmButtonProps> = ({
  onDelete,
  title = 'Remover linha',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close popover on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center justify-center">
      {isOpen && (
        <div className="absolute right-0 top-1/2 -translate-y-1/2 z-[100] bg-slate-900 text-white rounded-md shadow-2xl border border-slate-700 px-2 py-1 flex items-center gap-1.5 whitespace-nowrap animate-fadeIn">
          <span className="text-[10px] font-mono font-black text-amber-300 uppercase tracking-tight">
            EXCLUIR?
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
              setIsOpen(false);
            }}
            className="px-2 py-0.5 bg-red-600 hover:bg-red-700 text-white font-mono font-black text-[10px] rounded transition-all cursor-pointer shadow-xs active:scale-95"
          >
            SIM
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(false);
            }}
            className="px-1.5 py-0.5 bg-slate-700 hover:bg-slate-600 text-slate-200 font-mono font-black text-[10px] rounded transition-all cursor-pointer active:scale-95"
          >
            NÃO
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        title={title}
        className={`p-0.5 rounded transition-colors cursor-pointer inline-flex items-center justify-center ${
          isOpen ? 'text-red-600 bg-red-50' : 'text-slate-400 hover:text-red-600'
        }`}
      >
        <Trash2 className="w-3.5 h-3.5 mx-auto" />
      </button>
    </div>
  );
};
