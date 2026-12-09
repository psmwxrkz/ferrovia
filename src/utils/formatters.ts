export const formatTimeHHMM = (val: string): string => {
  if (!val) return '';
  const digits = String(val).replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
};

export const normalizeTimeHHMM = (val: string): string => {
  if (!val) return '';
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 1) return `0${digits}:00`;
  if (digits.length === 2) {
    let h = parseInt(digits, 10);
    if (h > 23) h = 23;
    return `${h.toString().padStart(2, '0')}:00`;
  }
  if (digits.length === 3) {
    let h = parseInt(digits.slice(0, 2), 10);
    let m = parseInt(digits.slice(2, 3) + '0', 10);
    if (h > 23) h = 23;
    if (m > 59) m = 59;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
  }
  let h = parseInt(digits.slice(0, 2), 10);
  let m = parseInt(digits.slice(2, 4), 10);
  if (h > 23) h = 23;
  if (m > 59) m = 59;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
};

export const isNoDockingTimeValue = (val?: string | null): boolean => {
  if (!val) return false;
  const clean = String(val)
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return (
    clean === 'S/H' ||
    clean === 'SH' ||
    clean === 'SEM' ||
    clean === 'SEM HORARIO' ||
    clean === 'SEM HORA'
  );
};

export const formatDockingTimeInput = (val: string): string => {
  if (!val) return '';
  const rawUpper = String(val).toUpperCase();
  const trimmedUpper = rawUpper.trim();

  // Se o usuário já estava em S/H (ou letras) e digitou um número, volta imediatamente para modo HH:MM
  if (/[A-Z/]/.test(trimmedUpper) && /\d/.test(trimmedUpper)) {
    return formatTimeHHMM(trimmedUpper);
  }

  const noAccent = trimmedUpper.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // Converte automaticamente "SEM", "S/H", "SH" ou "SEM HORARIO" para "S/H"
  if (
    noAccent.startsWith('SEM') ||
    noAccent === 'S/H' ||
    noAccent === 'SH' ||
    noAccent.startsWith('S/H')
  ) {
    return 'S/H';
  }

  // Permite a digitação intermediária de "S", "SE" ou "S/" (inclusive ao apagar com Backspace)
  if (noAccent === 'S' || noAccent === 'SE' || noAccent === 'S/') {
    return noAccent;
  }

  // Caso padrão: horário HH:MM
  return formatTimeHHMM(val);
};

export const normalizeDockingTimeInput = (val: string): string => {
  if (!val) return '';
  const noAccent = String(val)
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (
    noAccent === 'S' ||
    noAccent === 'SE' ||
    noAccent === 'S/' ||
    noAccent === 'SH' ||
    noAccent === 'S/H' ||
    noAccent.startsWith('SEM')
  ) {
    return 'S/H';
  }

  return normalizeTimeHHMM(val);
};

export const formatDockingTimeDisplay = (val?: string | null): string => {
  if (!val || !val.trim()) return '--:--';
  if (isNoDockingTimeValue(val)) return 'Sem Horário';
  return val.trim();
};


export const formatDateBR = (val: string): string => {
  if (!val) return '';
  const clean = String(val).trim();

  // If already in DD/MM/YYYY or YYYY-MM-DD or YYYY/MM/DD
  if (clean.includes('-') || clean.includes('/')) {
    const separator = clean.includes('-') ? '-' : '/';
    const dateOnly = clean.split('T')[0].split(' ')[0];
    const parts = dateOnly.split(separator).map((p) => p.trim());
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        // YYYY-MM-DD or YYYY/MM/DD -> DD/MM/YYYY
        return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
      } else if (parts[2].length === 4) {
        // DD/MM/YYYY
        return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[2]}`;
      }
    }
  }

  // Pure digits
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 8) {
    if (digits.startsWith('20') && parseInt(digits.slice(4, 6), 10) <= 12) {
      // YYYYMMDD -> DD/MM/YYYY
      return `${digits.slice(6, 8)}/${digits.slice(4, 6)}/${digits.slice(0, 4)}`;
    }
    // DDMMYYYY -> DD/MM/YYYY
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
  }

  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
};

export const formatDateTimeBR = (val: string): string => {
  if (!val) return '';
  const clean = String(val).trim();

  const spaceParts = clean.split(' ');
  if (spaceParts.length >= 2) {
    const datePart = formatDateBR(spaceParts[0]);
    const timePart = spaceParts[1].slice(0, 5);
    return `${datePart} ${timePart}`;
  }

  const tParts = clean.split('T');
  if (tParts.length >= 2) {
    const datePart = formatDateBR(tParts[0]);
    const timePart = tParts[1].slice(0, 5);
    return `${datePart} ${timePart}`;
  }

  return formatDateBR(clean);
};

export interface TerminalDescargaSummary {
  text: string;
  hasPending: boolean;
  isZero: boolean;
}

export function getTerminalDescargaSummary(
  unit: 'TEG' | 'TEAG',
  items?: Array<{
    trainCode: string;
    terminalUnit?: string;
    railroad?: string;
    wagonsCount?: number;
    docStatus?: string;
  }>,
  trains?: Array<{
    id?: string;
    trainCode: string;
    railroad?: string;
    wagons?: Array<{ isDischarged?: boolean }>;
    trainStatus?: string;
    shiftDocStatus?: string;
    terminalUnit?: string;
    terminalId?: string;
    terminalName?: string;
    acceptanceTime?: string;
    wagonsCount?: number;
  }>
): TerminalDescargaSummary {
  // Mapa unificado de composições em descarga ativa no terminal
  const dischargeMap = new Map<
    string,
    {
      trainCode: string;
      railroad: string;
      totalWagons: number;
      pendingWagons: number;
    }
  >();

  // 1. Prioriza o estado operacional dos trens e seus comparativos digitais em tempo real
  (trains || []).forEach((t) => {
    const tUnit =
      t.terminalUnit ||
      (t.terminalId === 'term-teag' || t.terminalName?.includes('TEAG') ? 'TEAG' : 'TEG');
    if (tUnit !== unit) return;

    // Concluídos ou 100% descarregados não constam mais em descarga
    const isCompleted =
      t.trainStatus === 'CONCLUIDO' ||
      (t.wagons && t.wagons.length > 0 && t.wagons.every((w) => w.isDischarged));
    if (isCompleted) return;

    // Trem precisa estar aceito ou em descarga
    const isEmDescarga =
      t.trainStatus === 'EM_DESCARGA' ||
      t.shiftDocStatus === 'ACEITE' ||
      Boolean(t.acceptanceTime);

    if (isEmDescarga && t.trainCode && t.trainCode.trim().length > 0) {
      const codeUpper = t.trainCode.trim().toUpperCase();
      let total = t.wagonsCount || 80;
      let pending = total;

      if (t.wagons && t.wagons.length > 0) {
        total = t.wagons.length;
        const discharged = t.wagons.filter((w) => w.isDischarged).length;
        pending = total - discharged;
      }

      if (pending > 0) {
        dischargeMap.set(codeUpper, {
          trainCode: codeUpper,
          railroad: t.railroad || '',
          totalWagons: total,
          pendingWagons: pending,
        });
      }
    }
  });

  // 2. Inclui também itens do relatório de turno com status explícito de ACEITE
  (items || []).forEach((item) => {
    const itemUnit = item.terminalUnit || 'TEG';
    if (itemUnit !== unit) return;

    // Apenas trens em ACEITE (em descarga) - exclui S/DOC e ANTECIPAÇÃO
    if (item.docStatus !== 'ACEITE') return;

    const codeUpper = item.trainCode ? item.trainCode.trim().toUpperCase() : '';
    if (!codeUpper) return;

    // Se ainda não estiver mapeado via trains
    if (!dischargeMap.has(codeUpper)) {
      const matched = (trains || []).find(
        (t) => t.trainCode && t.trainCode.trim().toUpperCase() === codeUpper
      );

      const isCompleted =
        matched?.trainStatus === 'CONCLUIDO' ||
        (matched?.wagons && matched.wagons.length > 0 && matched.wagons.every((w) => w.isDischarged));
      if (isCompleted) return;

      let total = 80;
      let pending = 80;

      if (matched && matched.wagons && matched.wagons.length > 0) {
        total = matched.wagons.length;
        pending = matched.wagons.filter((w) => !w.isDischarged).length;
      } else if (matched?.wagonsCount) {
        total = matched.wagonsCount;
        pending = matched.wagonsCount;
      } else if (item.wagonsCount && Number(item.wagonsCount) > 0) {
        total = Number(item.wagonsCount);
        pending = Number(item.wagonsCount);
      }

      if (pending > 0) {
        dischargeMap.set(codeUpper, {
          trainCode: codeUpper,
          railroad: item.railroad || matched?.railroad || '',
          totalWagons: total,
          pendingWagons: pending,
        });
      }
    }
  });

  if (dischargeMap.size === 0) {
    return { text: 'ZERADO', hasPending: false, isZero: true };
  }

  const parts: string[] = [];
  dischargeMap.forEach((entry) => {
    const bitola = entry.railroad.toUpperCase() === 'VLI' ? 'BE' : 'BL';
    parts.push(`${entry.trainCode} ${entry.pendingWagons}/${entry.totalWagons} VAGÕES ${bitola}`);
  });

  return {
    text: parts.join(' | '),
    hasPending: true,
    isZero: false,
  };
}
