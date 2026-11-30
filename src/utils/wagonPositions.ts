import { ShiftReport, WagonPositionRow } from '../types';
import { getOperationalDayKey, SHIFT_SEQUENCE } from './operationalDay';

export const createDefaultWagonPositions = (
  tegProduct: string = 'SOJA',
  teagProduct: string = 'AÇÚCAR'
): WagonPositionRow[] => [
  {
    id: 'pos-teg-cgl',
    terminalUnit: 'TEG',
    clientLabel: 'CGL TEG',
    product: tegProduct || 'SOJA',
    isEmptyWagons: false,
    ramal100: '',
    ramal200: '',
    ramal300: '',
    aguardandoPrimeiraPesagem: '',
  },
  {
    id: 'pos-teg-ldc',
    terminalUnit: 'TEG',
    clientLabel: 'LDC TEG',
    product: tegProduct || 'SOJA',
    isEmptyWagons: false,
    ramal100: '',
    ramal200: '',
    ramal300: '',
    aguardandoPrimeiraPesagem: '',
  },
  {
    id: 'pos-teg-vazios',
    terminalUnit: 'TEG',
    clientLabel: 'VAZIOS PARA PESAR',
    product: '',
    isEmptyWagons: true,
    ramal100: '',
    ramal200: '',
    ramal300: '',
    aguardandoPrimeiraPesagem: '',
  },
  {
    id: 'pos-teag-suisse',
    terminalUnit: 'TEAG',
    clientLabel: 'SUISSE TEAG',
    product: teagProduct || 'AÇÚCAR',
    isEmptyWagons: false,
    ramal100: '',
    ramal200: '',
    ramal300: '',
    aguardandoPrimeiraPesagem: '',
  },
  {
    id: 'pos-teag-ldc',
    terminalUnit: 'TEAG',
    clientLabel: 'LDC TEAG',
    product: teagProduct || 'AÇÚCAR',
    isEmptyWagons: false,
    ramal100: '',
    ramal200: '',
    ramal300: '',
    aguardandoPrimeiraPesagem: '',
  },
  {
    id: 'pos-teag-raizen',
    terminalUnit: 'TEAG',
    clientLabel: 'RAIZEN TEAG',
    product: teagProduct || 'AÇÚCAR',
    isEmptyWagons: false,
    ramal100: '',
    ramal200: '',
    ramal300: '',
    aguardandoPrimeiraPesagem: '',
  },
  {
    id: 'pos-teag-vazios',
    terminalUnit: 'TEAG',
    clientLabel: 'VAZIOS PARA PESAR',
    product: '',
    isEmptyWagons: true,
    ramal100: '',
    ramal200: '',
    ramal300: '',
    aguardandoPrimeiraPesagem: '',
  },
];

export const isProtectedEmptyWagonsRow = (row: WagonPositionRow): boolean => {
  return Boolean(row.isEmptyWagons) || row.id === 'pos-teg-vazios' || row.id === 'pos-teag-vazios';
};

export const ensureEmptyWagonsRows = (rows: WagonPositionRow[]): WagonPositionRow[] => {
  const normalized = rows.map((row) => {
    if (isProtectedEmptyWagonsRow(row)) {
      return {
        ...row,
        clientLabel: 'VAZIOS PARA PESAR',
        product: '',
        isEmptyWagons: true,
      };
    }
    return row;
  });

  const hasTegEmpty = normalized.some((r) => r.terminalUnit === 'TEG' && r.isEmptyWagons);
  const hasTeagEmpty = normalized.some((r) => r.terminalUnit === 'TEAG' && r.isEmptyWagons);

  const result = [...normalized];

  if (!hasTegEmpty) {
    const tegEmptyRow: WagonPositionRow = {
      id: 'pos-teg-vazios',
      terminalUnit: 'TEG',
      clientLabel: 'VAZIOS PARA PESAR',
      product: '',
      isEmptyWagons: true,
      ramal100: '',
      ramal200: '',
      ramal300: '',
      aguardandoPrimeiraPesagem: '',
    };
    let lastTegIdx = -1;
    result.forEach((r, idx) => {
      if (r.terminalUnit === 'TEG') lastTegIdx = idx;
    });
    if (lastTegIdx !== -1) {
      result.splice(lastTegIdx + 1, 0, tegEmptyRow);
    } else {
      result.unshift(tegEmptyRow);
    }
  }

  if (!hasTeagEmpty) {
    const teagEmptyRow: WagonPositionRow = {
      id: 'pos-teag-vazios',
      terminalUnit: 'TEAG',
      clientLabel: 'VAZIOS PARA PESAR',
      product: '',
      isEmptyWagons: true,
      ramal100: '',
      ramal200: '',
      ramal300: '',
      aguardandoPrimeiraPesagem: '',
    };
    result.push(teagEmptyRow);
  }

  return result;
};

export const normalizeWagonPositions = (
  existing?: WagonPositionRow[],
  tegProduct: string = 'SOJA',
  teagProduct: string = 'AÇÚCAR'
): WagonPositionRow[] => {
  if (!Array.isArray(existing)) {
    return createDefaultWagonPositions(tegProduct, teagProduct);
  }

  const mapped = existing.map((row) => {
    const isProtected = isProtectedEmptyWagonsRow(row);
    const isTeg = row.terminalUnit === 'TEG';
    const defaultProd = isTeg ? tegProduct || 'SOJA' : teagProduct || 'AÇÚCAR';
    return {
      ...row,
      isEmptyWagons: isProtected,
      clientLabel: isProtected ? 'VAZIOS PARA PESAR' : (row.clientLabel ?? ''),
      product: isProtected ? '' : row.product || defaultProd,
      ramal100: row.ramal100 ?? '',
      ramal200: row.ramal200 ?? '',
      ramal300: row.ramal300 ?? '',
      aguardandoPrimeiraPesagem: row.aguardandoPrimeiraPesagem ?? '',
    };
  });

  return ensureEmptyWagonsRows(mapped);
};

const getReportRecencyScore = (report: ShiftReport): number => {
  const ts = report.updatedAt || report.finalizedAt || report.createdAt;
  if (ts) {
    const parsed = Date.parse(ts);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const opKey = getOperationalDayKey(report.date, report.shiftHorario);
  const parts = opKey.split('/');
  if (parts.length === 3) {
    const baseMs = Date.UTC(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
    const shiftIdx = Math.max(0, SHIFT_SEQUENCE.indexOf(report.shiftHorario));
    return baseMs + shiftIdx * 3600 * 1000;
  }
  return 0;
};

/**
 * Ao iniciar um novo relatório, herda os últimos clientes configurados no relatório mais recente
 * (mantendo nomes, produtos e ordem configurada, com quantidades zeradas para o novo turno).
 * Somente utiliza a lista inicial caso ainda não exista nenhum relatório com posição de vagões.
 */
export const buildWagonPositionsFromPreviousReport = (
  reports: ShiftReport[] | undefined,
  tegProduct: string = 'SOJA',
  teagProduct: string = 'AÇÚCAR'
): WagonPositionRow[] => {
  if (Array.isArray(reports) && reports.length > 0) {
    const candidates = reports.filter(
      (r) => Array.isArray(r.wagonPositions) && r.wagonPositions.length > 0
    );

    if (candidates.length > 0) {
      const latestReport = [...candidates].sort(
        (a, b) => getReportRecencyScore(b) - getReportRecencyScore(a)
      )[0];

      const carriedRows = latestReport.wagonPositions!.map((row) => {
        const isProtected = isProtectedEmptyWagonsRow(row);
        const isTeg = row.terminalUnit === 'TEG';
        const defaultProd = isTeg ? tegProduct || 'SOJA' : teagProduct || 'AÇÚCAR';
        return {
          ...row,
          isEmptyWagons: isProtected,
          clientLabel: isProtected ? 'VAZIOS PARA PESAR' : (row.clientLabel ?? ''),
          product: isProtected ? '' : row.product || defaultProd,
          ramal100: '' as const,
          ramal200: '' as const,
          ramal300: '' as const,
          aguardandoPrimeiraPesagem: '' as const,
        };
      });

      return ensureEmptyWagonsRows(carriedRows);
    }
  }

  return createDefaultWagonPositions(tegProduct, teagProduct);
};

export const toWagonNumber = (val?: number | '' | null): number => {
  if (val === '' || val === undefined || val === null) return 0;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const getWagonPositionRowTotal = (row: WagonPositionRow): number => {
  return (
    toWagonNumber(row.ramal100) +
    toWagonNumber(row.ramal200) +
    toWagonNumber(row.ramal300) +
    toWagonNumber(row.aguardandoPrimeiraPesagem)
  );
};

export const getWagonPositionColumnTotals = (rows: WagonPositionRow[]) => {
  return rows.reduce(
    (acc, row) => {
      const r100 = toWagonNumber(row.ramal100);
      const r200 = toWagonNumber(row.ramal200);
      const r300 = toWagonNumber(row.ramal300);
      const ag1 = toWagonNumber(row.aguardandoPrimeiraPesagem);
      acc.ramal100 += r100;
      acc.ramal200 += r200;
      acc.ramal300 += r300;
      acc.aguardandoPrimeiraPesagem += ag1;
      acc.total += r100 + r200 + r300 + ag1;
      return acc;
    },
    {
      ramal100: 0,
      ramal200: 0,
      ramal300: 0,
      aguardandoPrimeiraPesagem: 0,
      total: 0,
    }
  );
};

export const hasAnyWagonPositionValue = (rows?: WagonPositionRow[]): boolean => {
  if (!rows || rows.length === 0) return false;
  return rows.some(
    (r) =>
      r.ramal100 !== '' && r.ramal100 !== undefined ||
      r.ramal200 !== '' && r.ramal200 !== undefined ||
      r.ramal300 !== '' && r.ramal300 !== undefined ||
      r.aguardandoPrimeiraPesagem !== '' && r.aguardandoPrimeiraPesagem !== undefined
  );
};
