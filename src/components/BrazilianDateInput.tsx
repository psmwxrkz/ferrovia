import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

interface BrazilianDateInputProps {
  value: string; // ISO YYYY-MM-DD or ''
  onChange: (isoDate: string) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}

const PT_MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const PT_WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function isoToBr(iso: string): string {
  if (!iso) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return '';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function brToIso(br: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(br.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function maskBrDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export const BrazilianDateInput: React.FC<BrazilianDateInputProps> = ({
  value,
  onChange,
  className = '',
  placeholder = 'DD/MM/AAAA',
  ariaLabel,
}) => {
  const [text, setText] = useState<string>(() => isoToBr(value));
  const [isOpen, setIsOpen] = useState(false);
  const [viewYear, setViewYear] = useState<number>(() => {
    const parsed = value ? value.split('-').map(Number) : null;
    return parsed && parsed[0] ? parsed[0] : new Date().getFullYear();
  });
  const [viewMonth, setViewMonth] = useState<number>(() => {
    const parsed = value ? value.split('-').map(Number) : null;
    return parsed && parsed[1] ? parsed[1] - 1 : new Date().getMonth();
  });

  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setText(isoToBr(value));
    if (value) {
      const [y, m] = value.split('-').map(Number);
      if (y && m) {
        setViewYear(y);
        setViewMonth(m - 1);
      }
    }
  }, [value]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = maskBrDate(e.target.value);
    setText(masked);
    if (!masked) {
      onChange('');
      return;
    }
    if (masked.length === 10) {
      const iso = brToIso(masked);
      if (iso) {
        onChange(iso);
      }
    }
  };

  const handleBlur = () => {
    if (!text.trim()) {
      if (value) onChange('');
      return;
    }
    const iso = brToIso(text);
    if (iso) {
      if (iso !== value) onChange(iso);
      setText(isoToBr(iso));
    } else {
      setText(isoToBr(value));
    }
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    const iso = `${String(viewYear).padStart(4, '0')}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    onChange(iso);
    setText(isoToBr(iso));
    setIsOpen(false);
  };

  const handleSelectToday = () => {
    const now = new Date();
    const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    onChange(iso);
    setText(isoToBr(iso));
    setIsOpen(false);
  };

  const handleClear = () => {
    onChange('');
    setText('');
    setIsOpen(false);
  };

  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        inputMode="numeric"
        maxLength={10}
        value={text}
        onChange={handleTextChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={`${className} pr-7`}
      />
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title="Abrir calendário (DD/MM/AAAA)"
        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-500 hover:text-cyan-700 transition-colors cursor-pointer"
      >
        <Calendar className="w-3.5 h-3.5" />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1 z-50 w-60 bg-white border border-slate-300 rounded-lg shadow-xl p-2.5 text-xs select-none">
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900 cursor-pointer"
              title="Mês anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono font-bold text-slate-800 text-[11px] uppercase">
              {PT_MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900 cursor-pointer"
              title="Próximo mês"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center mb-1">
            {PT_WEEKDAYS.map((wd) => (
              <span key={wd} className="text-[10px] font-mono font-bold text-slate-400 py-0.5">
                {wd}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center">
            {Array.from({ length: firstWeekday }).map((_, idx) => (
              <span key={`empty-${idx}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const cellIso = `${String(viewYear).padStart(4, '0')}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const isSelected = value === cellIso;
              const isToday = todayIso === cellIso;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  className={`h-7 rounded font-mono text-[11px] transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#08213D] text-white font-black'
                      : isToday
                      ? 'bg-cyan-50 text-cyan-800 border border-cyan-300 font-bold hover:bg-cyan-100'
                      : 'text-slate-700 hover:bg-slate-100 font-medium'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2 mt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={handleClear}
              className="text-[11px] font-mono font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={handleSelectToday}
              className="text-[11px] font-mono font-bold text-cyan-700 hover:text-cyan-900 cursor-pointer"
            >
              Hoje
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
