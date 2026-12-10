import { ref, set, update, remove, onValue, Unsubscribe } from 'firebase/database';
import { rtdb } from '../firebase';
import {
  ShiftReport,
  TrainForecast,
  WagonPositionRow,
  RoadTipperItem,
  RailwayShiftTrainItem,
  TrainAcceptanceLot,
  Locomotive,
  WagonItem,
} from '../types';
import { getOperationalDayKey, ensureDateBR, parseBrOrIsoDate } from './operationalDay';
import {
  normalizeWagonPositions,
  getWagonPositionRowTotal,
  getWagonPositionColumnTotals,
} from './wagonPositions';
import { normalizeRoadTippers } from './roadTippers';
import type { CnpjOriginItem } from './cnpjDataSource';
import type { ShiftEmailConfig } from './shiftReportEmail';
import type { AppUserProfile, UserDepartment } from '../types';

export const RTDB_ROOT = 'ferrovia_ativa';

export const RTDB_PATHS = {
  root: RTDB_ROOT,
  relatoriosPorCiclo: `${RTDB_ROOT}/relatorios_turno/por_ciclo`,
  ciclosOperacionais: `${RTDB_ROOT}/relatorios_turno/ciclos_operacionais`,
  composicoes: `${RTDB_ROOT}/composicoes`,
  composicoesExcluidas: `${RTDB_ROOT}/composicoes_excluidas`,
  produtosPadrao: `${RTDB_ROOT}/configuracoes/produtos_padrao`,
  clientes: `${RTDB_ROOT}/configuracoes/clientes`,
  origensCnpj: `${RTDB_ROOT}/configuracoes/origens_cnpj`,
  emailRelatorio: `${RTDB_ROOT}/configuracoes/email_relatorio`,
  cameras: `${RTDB_ROOT}/configuracoes/cameras`,
  logoPersonalizada: `${RTDB_ROOT}/configuracoes/logo_personalizada`,
  usuarios: `${RTDB_ROOT}/usuarios`,
  logsAcoes: `${RTDB_ROOT}/logs_acoes`,
} as const;

/**
 * Sanitiza chaves para o Firebase Realtime Database (não permite . # $ [ ] /).
 */
export const sanitizeRtdbKey = (raw: string): string => {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[.#$\[\]\/]/g, '_');
  return cleaned || `item_${Date.now()}`;
};

/**
 * Converte data DD/MM/AAAA ou YYYY-MM-DD para chave ISO YYYY-MM-DD (segura e ordenável no RTDB).
 */
export const dateToIsoKey = (dateStr?: string): string => {
  if (!dateStr) {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const parsed = parseBrOrIsoDate(dateStr);
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Converte chave ISO YYYY-MM-DD de volta para DD/MM/AAAA.
 */
export const isoKeyToBrDate = (iso: string): string => {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  return ensureDateBR(iso);
};

/**
 * Remove recursivamente valores `undefined` pois o Firebase Realtime Database rejeita `undefined`.
 */
export const stripUndefinedForRtdb = <T>(value: T): T => {
  if (value === undefined) {
    return null as unknown as T;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedForRtdb(item)) as unknown as T;
  }
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      result[k] = stripUndefinedForRtdb(v);
    }
  }
  return result as T;
};

/**
 * Restaura arrays que o RTDB pode retornar como objeto indexado ou omitir quando vazios.
 */
export const toArrayFromRtdb = <T>(raw: unknown): T[] => {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.filter((item): item is T => item !== null && item !== undefined);
  }
  if (typeof raw === 'object') {
    return Object.values(raw as Record<string, T>).filter(
      (item): item is T => item !== null && item !== undefined
    );
  }
  return [];
};

const toNumberOrEmpty = (val: unknown): number | '' => {
  if (val === '' || val === null || val === undefined) return '';
  const num = Number(val);
  return Number.isNaN(num) ? '' : num;
};

/**
 * Serializa um ShiftReport completo garantindo armazenamento de TODOS os dados do Relatório de Turno
 * de forma organizada e consultável por ciclo operacional (YYYY-MM-DD) no Realtime Database.
 */
export const serializeShiftReportForRtdb = (report: ShiftReport) => {
  const dateBR = ensureDateBR(report.date);
  const operationalCycleKey = getOperationalDayKey(dateBR, report.shiftHorario);
  const operationalCycleIso = dateToIsoKey(operationalCycleKey);
  const dateIso = dateToIsoKey(dateBR);

  const normalizedPositions = normalizeWagonPositions(
    report.wagonPositions,
    report.tegTrainProduct || report.tegProduct || 'SOJA',
    report.teagTrainProduct || report.teagProduct || 'AÇÚCAR'
  ).map((row) => ({
    id: row.id,
    terminalUnit: row.terminalUnit,
    clientLabel: row.clientLabel,
    product: row.product ?? '',
    isEmptyWagons: Boolean(row.isEmptyWagons),
    ramal100: row.ramal100 === undefined ? '' : row.ramal100,
    ramal200: row.ramal200 === undefined ? '' : row.ramal200,
    ramal300: row.ramal300 === undefined ? '' : row.ramal300,
    aguardandoPrimeiraPesagem:
      row.aguardandoPrimeiraPesagem === undefined ? '' : row.aguardandoPrimeiraPesagem,
    totalVagoes: getWagonPositionRowTotal(row),
  }));

  const wagonPositionsSummary = getWagonPositionColumnTotals(normalizedPositions);

  const tegTrucks = {
    ecopatioWaiting: Number(report.tegTrucks?.ecopatioWaiting ?? report.trucksEcopatioWaiting ?? 0),
    ecopatioReleased: Number(
      report.tegTrucks?.ecopatioReleased ?? report.trucksEcopatioReleased ?? 0
    ),
    externalYard: Number(report.tegTrucks?.externalYard ?? report.trucksExternalYard ?? 0),
    inTerminal: Number(report.tegTrucks?.inTerminal ?? report.trucksInTerminal ?? 0),
  };

  const teagTrucks = {
    ecopatioWaiting: Number(report.teagTrucks?.ecopatioWaiting ?? 0),
    ecopatioReleased: Number(report.teagTrucks?.ecopatioReleased ?? 0),
    externalYard: Number(report.teagTrucks?.externalYard ?? 0),
    inTerminal: Number(report.teagTrucks?.inTerminal ?? 0),
  };

  const tegTotal =
    tegTrucks.ecopatioWaiting +
    tegTrucks.ecopatioReleased +
    tegTrucks.externalYard +
    tegTrucks.inTerminal;
  const teagTotal =
    teagTrucks.ecopatioWaiting +
    teagTrucks.ecopatioReleased +
    teagTrucks.externalYard +
    teagTrucks.inTerminal;

  const railwayItems = (report.railwayItems || []).map((item) => ({
    ...item,
    acceptanceLots: item.acceptanceLots || [],
  }));

  const acceptanceLots = report.acceptanceLots || [];

  const totalWagonsWeighed =
    report.totalWagonsWeighed ??
    railwayItems.reduce((acc, item) => acc + Number(item.wagonsCount || 0), 0);
  const totalTonnageTn = report.totalTonnageTn ?? totalWagonsWeighed * 100;

  return stripUndefinedForRtdb({
    id: report.id,
    reportNumber: report.reportNumber,
    date: dateBR,
    dateIso,
    operationalCycleKey,
    operationalCycleIso,
    balancistaName: report.balancistaName || '',
    shiftHorario: report.shiftHorario || '07x13',
    shiftLetter: report.shiftLetter || '',
    terminalId: report.terminalId || 'term-teg-teag',
    terminalName: report.terminalName || 'Balança TEG / TEAG',
    wagonPositions: normalizedPositions,
    wagonPositionsSummary,
    tegTrucks: {
      ...tegTrucks,
      total: tegTotal,
    },
    teagTrucks: {
      ...teagTrucks,
      total: teagTotal,
    },
    roadTippers: normalizeRoadTippers(report.roadTippers),
    tegProduct: report.tegProduct || 'SOJA',
    teagProduct: report.teagProduct || 'AÇÚCAR',
    tegTrainProduct: report.tegTrainProduct || report.tegProduct || 'SOJA',
    teagTrainProduct: report.teagTrainProduct || report.teagProduct || 'AÇÚCAR',
    trucksEcopatioWaiting: tegTrucks.ecopatioWaiting + teagTrucks.ecopatioWaiting,
    trucksEcopatioReleased: tegTrucks.ecopatioReleased + teagTrucks.ecopatioReleased,
    trucksExternalYard: tegTrucks.externalYard + teagTrucks.externalYard,
    trucksInTerminal: tegTrucks.inTerminal + teagTrucks.inTerminal,
    railwayItems,
    acceptanceLots,
    weather: report.weather || '',
    totalWagonsWeighed,
    totalTonnageTn,
    occurrences: report.occurrences || '',
    deletedTrainCodes: report.deletedTrainCodes || [],
    isDraft: Boolean(report.isDraft),
    isFinalized: Boolean(report.isFinalized),
    finalizedAt: report.finalizedAt || '',
    updatedAt: report.updatedAt || new Date().toISOString().replace('T', ' ').substring(0, 16),
    createdAt: report.createdAt || new Date().toISOString().replace('T', ' ').substring(0, 16),
  });
};

/**
 * Reconstrói um ShiftReport completo a partir do snapshot do Realtime Database.
 */
export const deserializeShiftReportFromDb = (raw: Record<string, unknown>): ShiftReport => {
  const rawPositions = toArrayFromRtdb<Record<string, unknown>>(raw.wagonPositions);
  const wagonPositions: WagonPositionRow[] | undefined =
    rawPositions.length > 0
      ? rawPositions.map((row, idx) => ({
          id: String(row.id || `pos-${idx}`),
          terminalUnit: row.terminalUnit === 'TEAG' ? 'TEAG' : 'TEG',
          clientLabel: String(row.clientLabel || ''),
          product: typeof row.product === 'string' ? row.product : '',
          isEmptyWagons: Boolean(row.isEmptyWagons),
          ramal100: toNumberOrEmpty(row.ramal100),
          ramal200: toNumberOrEmpty(row.ramal200),
          ramal300: toNumberOrEmpty(row.ramal300),
          aguardandoPrimeiraPesagem: toNumberOrEmpty(row.aguardandoPrimeiraPesagem),
        }))
      : undefined;

  const rawTippers = toArrayFromRtdb<Record<string, unknown>>(raw.roadTippers);
  const roadTippers: RoadTipperItem[] | undefined =
    rawTippers.length > 0
      ? rawTippers.map((item, idx) => ({
          id: String(item.id || `tipper-${idx + 1}`),
          name: String(item.name || '').trim().toUpperCase(),
          lastTruckTime: String(item.lastTruckTime || '').trim(),
        })).filter((item) => item.name.length > 0)
      : undefined;

  const rawTeg = (raw.tegTrucks || {}) as Record<string, unknown>;
  const rawTeag = (raw.teagTrucks || {}) as Record<string, unknown>;

  const railwayItems: RailwayShiftTrainItem[] = toArrayFromRtdb<Record<string, unknown>>(
    raw.railwayItems
  ).map((item) => ({
    ...(item as unknown as RailwayShiftTrainItem),
    acceptanceLots: toArrayFromRtdb<TrainAcceptanceLot>(item.acceptanceLots),
  }));

  const acceptanceLots: TrainAcceptanceLot[] = toArrayFromRtdb<TrainAcceptanceLot>(
    raw.acceptanceLots
  );

  const deletedTrainCodes: string[] = toArrayFromRtdb<string>(raw.deletedTrainCodes);

  return {
    id: String(raw.id || ''),
    reportNumber: String(raw.reportNumber || ''),
    date: String(raw.date || ''),
    balancistaName: String(raw.balancistaName || ''),
    shiftHorario: (raw.shiftHorario as ShiftReport['shiftHorario']) || '07x13',
    shiftLetter: ((raw.shiftLetter as ShiftReport['shiftLetter']) || '') as ShiftReport['shiftLetter'],
    terminalId: String(raw.terminalId || 'term-teg-teag'),
    terminalName: String(raw.terminalName || 'Balança TEG / TEAG'),
    wagonPositions,
    tegTrucks: {
      ecopatioWaiting: Number(rawTeg.ecopatioWaiting ?? raw.trucksEcopatioWaiting ?? 0),
      ecopatioReleased: Number(rawTeg.ecopatioReleased ?? raw.trucksEcopatioReleased ?? 0),
      externalYard: Number(rawTeg.externalYard ?? raw.trucksExternalYard ?? 0),
      inTerminal: Number(rawTeg.inTerminal ?? raw.trucksInTerminal ?? 0),
    },
    teagTrucks: {
      ecopatioWaiting: Number(rawTeag.ecopatioWaiting ?? 0),
      ecopatioReleased: Number(rawTeag.ecopatioReleased ?? 0),
      externalYard: Number(rawTeag.externalYard ?? 0),
      inTerminal: Number(rawTeag.inTerminal ?? 0),
    },
    roadTippers,
    tegProduct: typeof raw.tegProduct === 'string' ? raw.tegProduct : undefined,
    teagProduct: typeof raw.teagProduct === 'string' ? raw.teagProduct : undefined,
    tegTrainProduct: typeof raw.tegTrainProduct === 'string' ? raw.tegTrainProduct : undefined,
    teagTrainProduct: typeof raw.teagTrainProduct === 'string' ? raw.teagTrainProduct : undefined,
    trucksEcopatioWaiting: Number(raw.trucksEcopatioWaiting ?? 0),
    trucksEcopatioReleased: Number(raw.trucksEcopatioReleased ?? 0),
    trucksExternalYard: Number(raw.trucksExternalYard ?? 0),
    trucksInTerminal: Number(raw.trucksInTerminal ?? 0),
    railwayItems,
    acceptanceLots,
    weather: typeof raw.weather === 'string' ? raw.weather : undefined,
    totalWagonsWeighed:
      raw.totalWagonsWeighed !== undefined ? Number(raw.totalWagonsWeighed) : undefined,
    totalTonnageTn: raw.totalTonnageTn !== undefined ? Number(raw.totalTonnageTn) : undefined,
    occurrences: typeof raw.occurrences === 'string' ? raw.occurrences : '',
    deletedTrainCodes,
    isDraft: Boolean(raw.isDraft),
    isFinalized: Boolean(raw.isFinalized),
    finalizedAt: typeof raw.finalizedAt === 'string' && raw.finalizedAt ? raw.finalizedAt : undefined,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : undefined,
    createdAt: String(raw.createdAt || ''),
  };
};

export const deserializeTrainFromDb = (raw: Record<string, unknown>): TrainForecast => {
  return {
    ...(raw as unknown as TrainForecast),
    id: String(raw.id || ''),
    trainCode: String(raw.trainCode || ''),
    railroad: String(raw.railroad || ''),
    commodity: String(raw.commodity || ''),
    origin: String(raw.origin || ''),
    client: typeof raw.client === 'string' ? raw.client : '',
    terminalId: String(raw.terminalId || (raw.terminalUnit === 'TEAG' ? 'term-teag' : 'term-teg')),
    terminalName: String(
      raw.terminalName || (raw.terminalUnit === 'TEAG' ? 'Terminal TEAG' : 'Terminal TEG')
    ),
    locomotives: toArrayFromRtdb<Locomotive>(raw.locomotives),
    wagons: toArrayFromRtdb<WagonItem>(raw.wagons),
  };
};

/**
 * Grava toda a árvore de relatórios de turno organizada por ciclo operacional (YYYY-MM-DD)
 * e registra os ciclos operacionais conhecidos.
 */
export const syncAllShiftReportsToDb = async (
  reports: ShiftReport[],
  operationalCycles: string[]
): Promise<void> => {
  const byCycle: Record<string, Record<string, unknown>> = {};
  const cyclesMap: Record<string, { opDateKey: string; opDateIso: string; updatedAt: string }> = {};
  const nowStr = new Date().toISOString();

  operationalCycles.forEach((opKey) => {
    if (!opKey) return;
    const br = ensureDateBR(opKey);
    const iso = dateToIsoKey(br);
    cyclesMap[iso] = {
      opDateKey: br,
      opDateIso: iso,
      updatedAt: nowStr,
    };
  });

  reports.forEach((rep) => {
    const serialized = serializeShiftReportForRtdb(rep);
    const cycleIso = serialized.operationalCycleIso;
    const reportKey = sanitizeRtdbKey(rep.id);
    if (!byCycle[cycleIso]) {
      byCycle[cycleIso] = {};
    }
    byCycle[cycleIso][reportKey] = serialized;
    cyclesMap[cycleIso] = {
      opDateKey: serialized.operationalCycleKey,
      opDateIso: cycleIso,
      updatedAt: nowStr,
    };
  });

  await update(ref(rtdb), {
    [RTDB_PATHS.relatoriosPorCiclo]: stripUndefinedForRtdb(byCycle),
    [RTDB_PATHS.ciclosOperacionais]: stripUndefinedForRtdb(cyclesMap),
  });
};

/**
 * Salva ou atualiza um único relatório de turno no ciclo correto (e remove do ciclo antigo se a data mudou).
 */
export const saveSingleShiftReportToDb = async (
  report: ShiftReport,
  previousReport?: ShiftReport
): Promise<void> => {
  const serialized = serializeShiftReportForRtdb(report);
  const newCycleIso = serialized.operationalCycleIso;
  const reportKey = sanitizeRtdbKey(report.id);

  const updates: Record<string, unknown> = {
    [`${RTDB_PATHS.relatoriosPorCiclo}/${newCycleIso}/${reportKey}`]: serialized,
    [`${RTDB_PATHS.ciclosOperacionais}/${newCycleIso}`]: {
      opDateKey: serialized.operationalCycleKey,
      opDateIso: newCycleIso,
      updatedAt: new Date().toISOString(),
    },
  };

  if (previousReport) {
    const prevCycleKey = getOperationalDayKey(previousReport.date, previousReport.shiftHorario);
    const prevCycleIso = dateToIsoKey(prevCycleKey);
    const prevReportKey = sanitizeRtdbKey(previousReport.id);
    if (prevCycleIso !== newCycleIso || prevReportKey !== reportKey) {
      updates[`${RTDB_PATHS.relatoriosPorCiclo}/${prevCycleIso}/${prevReportKey}`] = null;
    }
  }

  await update(ref(rtdb), updates);
};

export const deleteShiftReportFromDb = async (report: ShiftReport): Promise<void> => {
  const cycleKey = getOperationalDayKey(report.date, report.shiftHorario);
  const cycleIso = dateToIsoKey(cycleKey);
  const reportKey = sanitizeRtdbKey(report.id);
  await remove(ref(rtdb, `${RTDB_PATHS.relatoriosPorCiclo}/${cycleIso}/${reportKey}`));
};

export const syncAllTrainsToDb = async (trains: TrainForecast[]): Promise<void> => {
  const trainsMap: Record<string, unknown> = {};
  trains.forEach((t) => {
    const key = sanitizeRtdbKey(t.id);
    trainsMap[key] = stripUndefinedForRtdb(t);
  });
  await set(ref(rtdb, RTDB_PATHS.composicoes), trainsMap);
};

/**
 * Grava atomicamente um relatório de turno e toda a lista atualizada de composições em uma única
 * operação no Firebase Realtime Database, eliminando qualquer condição de corrida entre módulos.
 */
export const saveShiftReportWithTrainsToDb = async (
  report: ShiftReport,
  previousReport: ShiftReport | undefined,
  trains: TrainForecast[]
): Promise<void> => {
  const serialized = serializeShiftReportForRtdb(report);
  const newCycleIso = serialized.operationalCycleIso;
  const reportKey = sanitizeRtdbKey(report.id);

  const trainsMap: Record<string, unknown> = {};
  trains.forEach((t) => {
    const key = sanitizeRtdbKey(t.id);
    trainsMap[key] = stripUndefinedForRtdb(t);
  });

  const updates: Record<string, unknown> = {
    [`${RTDB_PATHS.relatoriosPorCiclo}/${newCycleIso}/${reportKey}`]: serialized,
    [`${RTDB_PATHS.ciclosOperacionais}/${newCycleIso}`]: {
      opDateKey: serialized.operationalCycleKey,
      opDateIso: newCycleIso,
      updatedAt: new Date().toISOString(),
    },
    [RTDB_PATHS.composicoes]: stripUndefinedForRtdb(trainsMap),
  };

  if (previousReport) {
    const prevCycleKey = getOperationalDayKey(previousReport.date, previousReport.shiftHorario);
    const prevCycleIso = dateToIsoKey(prevCycleKey);
    const prevReportKey = sanitizeRtdbKey(previousReport.id);
    if (prevCycleIso !== newCycleIso || prevReportKey !== reportKey) {
      updates[`${RTDB_PATHS.relatoriosPorCiclo}/${prevCycleIso}/${prevReportKey}`] = null;
    }
  }

  await update(ref(rtdb), updates);
};

/**
 * Grava atomicamente relatórios de turno, ciclos operacionais e composições em uma única operação RTDB.
 */
export const saveAllOperationalStateToDb = async (
  reports: ShiftReport[],
  operationalCycles: string[],
  trains: TrainForecast[]
): Promise<void> => {
  const byCycle: Record<string, Record<string, unknown>> = {};
  const cyclesMap: Record<string, { opDateKey: string; opDateIso: string; updatedAt: string }> = {};
  const nowStr = new Date().toISOString();

  operationalCycles.forEach((opKey) => {
    if (!opKey) return;
    const br = ensureDateBR(opKey);
    const iso = dateToIsoKey(br);
    cyclesMap[iso] = {
      opDateKey: br,
      opDateIso: iso,
      updatedAt: nowStr,
    };
  });

  reports.forEach((rep) => {
    const serialized = serializeShiftReportForRtdb(rep);
    const cycleIso = serialized.operationalCycleIso;
    const reportKey = sanitizeRtdbKey(rep.id);
    if (!byCycle[cycleIso]) {
      byCycle[cycleIso] = {};
    }
    byCycle[cycleIso][reportKey] = serialized;
    cyclesMap[cycleIso] = {
      opDateKey: serialized.operationalCycleKey,
      opDateIso: cycleIso,
      updatedAt: nowStr,
    };
  });

  const trainsMap: Record<string, unknown> = {};
  trains.forEach((t) => {
    const key = sanitizeRtdbKey(t.id);
    trainsMap[key] = stripUndefinedForRtdb(t);
  });

  await update(ref(rtdb), {
    [RTDB_PATHS.relatoriosPorCiclo]: stripUndefinedForRtdb(byCycle),
    [RTDB_PATHS.ciclosOperacionais]: stripUndefinedForRtdb(cyclesMap),
    [RTDB_PATHS.composicoes]: stripUndefinedForRtdb(trainsMap),
  });
};

export const saveTerminalProductsToDb = async (products: {
  TEG: 'SOJA' | 'MILHO';
  TEAG: 'SOJA' | 'MILHO' | 'AÇÚCAR';
}): Promise<void> => {
  await set(ref(rtdb, RTDB_PATHS.produtosPadrao), stripUndefinedForRtdb(products));
};

export const saveClientOptionsToDb = async (clients: {
  TEG: string[];
  TEAG: string[];
}): Promise<void> => {
  await set(ref(rtdb, RTDB_PATHS.clientes), stripUndefinedForRtdb(clients));
};

export const saveCustomLogoToDb = async (logoUrl: string | null): Promise<void> => {
  await set(ref(rtdb, RTDB_PATHS.logoPersonalizada), logoUrl);
};

export const saveCnpjOriginListToDb = async (items: CnpjOriginItem[]): Promise<void> => {
  await set(ref(rtdb, RTDB_PATHS.origensCnpj), stripUndefinedForRtdb(items));
};

export const saveEmailConfigToDb = async (config: ShiftEmailConfig): Promise<void> => {
  await set(ref(rtdb, RTDB_PATHS.emailRelatorio), stripUndefinedForRtdb(config));
};

export const saveCamerasConfigToDb = async (
  railwayCameras: unknown[],
  roadScaleGroups: unknown[]
): Promise<void> => {
  await set(
    ref(rtdb, RTDB_PATHS.cameras),
    stripUndefinedForRtdb({
      ferroviarias: railwayCameras,
      rodoviarias: roadScaleGroups,
    })
  );
};

export interface FerroviaDbSnapshotData {
  exists: boolean;
  operationalChanged: boolean;
  hasReportsNode: boolean;
  hasTrainsNode: boolean;
  shiftReports: ShiftReport[];
  operationalCycles: string[];
  trains: TrainForecast[];
  defaultTerminalProducts?: { TEG: 'SOJA' | 'MILHO'; TEAG: 'SOJA' | 'MILHO' | 'AÇÚCAR' };
  clientOptions?: { TEG: string[]; TEAG: string[] };
  customLogoUrl?: string | null;
  hasCustomLogoKey: boolean;
}

/**
 * Escuta em tempo real toda a estrutura organizada `/ferrovia_ativa` no Firebase Realtime Database.
 */
export const subscribeToFerroviaDatabase = (
  onData: (data: FerroviaDbSnapshotData) => void,
  onError?: (err: Error) => void
): Unsubscribe => {
  const rootRef = ref(rtdb, RTDB_PATHS.root);
  let lastOperationalSignature: string | null = null;

  return onValue(
    rootRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        lastOperationalSignature = null;
        onData({
          exists: false,
          operationalChanged: true,
          hasReportsNode: false,
          hasTrainsNode: false,
          shiftReports: [],
          operationalCycles: [],
          trains: [],
          hasCustomLogoKey: false,
        });
        return;
      }

      const rootVal = (snapshot.val() || {}) as Record<string, unknown>;
      const currentOperationalSignature = JSON.stringify({
        r: rootVal.relatorios_turno ?? null,
        c: rootVal.composicoes ?? null,
      });
      const operationalChanged =
        lastOperationalSignature === null ||
        currentOperationalSignature !== lastOperationalSignature;
      lastOperationalSignature = currentOperationalSignature;

      const relatoriosNode = (rootVal.relatorios_turno || {}) as Record<string, unknown>;
      const porCicloNode = (relatoriosNode.por_ciclo || {}) as Record<
        string,
        Record<string, Record<string, unknown>>
      >;
      const ciclosNode = (relatoriosNode.ciclos_operacionais || {}) as Record<
        string,
        { opDateKey?: string; opDateIso?: string }
      >;

      const reports: ShiftReport[] = [];
      Object.values(porCicloNode).forEach((cycleGroup) => {
        if (!cycleGroup || typeof cycleGroup !== 'object') return;
        Object.values(cycleGroup).forEach((rawReport) => {
          if (rawReport && typeof rawReport === 'object') {
            reports.push(deserializeShiftReportFromDb(rawReport));
          }
        });
      });

      // Ordena relatórios mais recentes primeiro
      reports.sort((a, b) => {
        const timeA = parseBrOrIsoDate(a.date).getTime();
        const timeB = parseBrOrIsoDate(b.date).getTime();
        if (timeB !== timeA) return timeB - timeA;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });

      const cycleSet = new Set<string>();
      Object.entries(ciclosNode).forEach(([isoKey, info]) => {
        const br = info?.opDateKey ? ensureDateBR(info.opDateKey) : isoKeyToBrDate(isoKey);
        if (br) cycleSet.add(br);
      });
      reports.forEach((r) => {
        cycleSet.add(getOperationalDayKey(r.date, r.shiftHorario));
      });

      const composicoesNode = rootVal.composicoes as Record<string, Record<string, unknown>> | undefined;
      const trains: TrainForecast[] = composicoesNode
        ? Object.values(composicoesNode)
            .filter((t) => t && typeof t === 'object')
            .map((t) => deserializeTrainFromDb(t))
        : [];

      const configNode = (rootVal.configuracoes || {}) as Record<string, unknown>;
      const rawProducts = configNode.produtos_padrao as
        | { TEG?: string; TEAG?: string }
        | undefined;
      const defaultTerminalProducts = rawProducts
        ? {
            TEG: (rawProducts.TEG === 'MILHO' ? 'MILHO' : 'SOJA') as 'SOJA' | 'MILHO',
            TEAG: (['AÇÚCAR', 'SOJA', 'MILHO'].includes(rawProducts.TEAG || '')
              ? rawProducts.TEAG
              : 'AÇÚCAR') as 'SOJA' | 'MILHO' | 'AÇÚCAR',
          }
        : undefined;

      const rawClients = configNode.clientes as { TEG?: unknown; TEAG?: unknown } | undefined;
      const clientOptions = rawClients
        ? {
            TEG: toArrayFromRtdb<string>(rawClients.TEG),
            TEAG: toArrayFromRtdb<string>(rawClients.TEAG),
          }
        : undefined;

      const hasCustomLogoKey = Object.prototype.hasOwnProperty.call(
        configNode,
        'logo_personalizada'
      );
      const customLogoUrl =
        typeof configNode.logo_personalizada === 'string' ? configNode.logo_personalizada : null;

      onData({
        exists: true,
        operationalChanged,
        hasReportsNode: Object.prototype.hasOwnProperty.call(rootVal, 'relatorios_turno'),
        hasTrainsNode: Object.prototype.hasOwnProperty.call(rootVal, 'composicoes'),
        shiftReports: reports,
        operationalCycles: Array.from(cycleSet),
        trains,
        defaultTerminalProducts,
        clientOptions:
          clientOptions && (clientOptions.TEG.length > 0 || clientOptions.TEAG.length > 0)
            ? clientOptions
            : undefined,
        customLogoUrl,
        hasCustomLogoKey,
      });
    },
    (err) => {
      console.error('Erro na sincronização com Firebase Realtime Database:', err);
      onError?.(err);
    }
  );
};

export const subscribeToCnpjOrigins = (
  onData: (items: CnpjOriginItem[]) => void
): Unsubscribe => {
  return onValue(
    ref(rtdb, RTDB_PATHS.origensCnpj),
    (snapshot) => {
      if (snapshot.exists()) {
        const list = toArrayFromRtdb<CnpjOriginItem>(snapshot.val());
        if (list.length > 0) {
          onData(list);
        }
      }
    },
    (err) => {
      console.warn('Falha ao ler origens CNPJ do RTDB:', err);
    }
  );
};

export const subscribeToEmailConfig = (
  onData: (config: Partial<ShiftEmailConfig>) => void
): Unsubscribe => {
  return onValue(
    ref(rtdb, RTDB_PATHS.emailRelatorio),
    (snapshot) => {
      if (snapshot.exists() && typeof snapshot.val() === 'object') {
        onData(snapshot.val() as Partial<ShiftEmailConfig>);
      }
    },
    (err) => {
      console.warn('Falha ao ler configuração de e-mail do RTDB:', err);
    }
  );
};

export const subscribeToCamerasConfig = (
  onData: (data: { ferroviarias?: unknown[]; rodoviarias?: unknown[] }) => void
): Unsubscribe => {
  return onValue(
    ref(rtdb, RTDB_PATHS.cameras),
    (snapshot) => {
      if (snapshot.exists() && typeof snapshot.val() === 'object') {
        const val = snapshot.val() as Record<string, unknown>;
        onData({
          ferroviarias: toArrayFromRtdb(val.ferroviarias),
          rodoviarias: toArrayFromRtdb(val.rodoviarias),
        });
      }
    },
    (err) => {
      console.warn('Falha ao ler câmeras do RTDB:', err);
    }
  );
};

/**
 * Normaliza o campo departamento lido do banco de dados.
 * Retorna estritamente 'supervisor' ou 'assistente' (ou null se inválido/ausente).
 */
export const normalizeUserDepartment = (raw: unknown): UserDepartment | null => {
  if (typeof raw !== 'string') return null;
  const clean = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (clean === 'supervisor' || clean === 'supervisao') return 'supervisor';
  if (clean === 'assistente' || clean === 'assistencia') return 'assistente';
  return null;
};

const parseRawUserProfile = (
  dbKey: string,
  raw: Record<string, unknown>,
  fallbackUid: string,
  fallbackEmail: string
): AppUserProfile => {
  const dept: UserDepartment =
    normalizeUserDepartment(raw.departamento ?? raw.department ?? raw.perfil ?? raw.role) ??
    'assistente';
  const ativo = raw.ativo === undefined ? true : Boolean(raw.ativo);
  const email = typeof raw.email === 'string' && raw.email.trim() ? raw.email.trim() : fallbackEmail;
  const nome =
    typeof raw.nome === 'string' && raw.nome.trim()
      ? raw.nome.trim()
      : typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim()
      : email.split('@')[0] || 'Usuário';

  const mustChangePassword =
    raw.mustChangePassword === true ||
    raw.trocarSenhaPrimeiroAcesso === true ||
    raw.primeiroAcesso === true;

  return {
    uid: typeof raw.uid === 'string' && raw.uid.trim() ? raw.uid.trim() : fallbackUid || dbKey,
    email,
    nome,
    departamento: dept,
    ativo,
    mustChangePassword,
    passwordChangedAt: typeof raw.passwordChangedAt === 'string' ? raw.passwordChangedAt : undefined,
    dbKey,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
};

/**
 * Escuta em tempo real o perfil/departamento do usuário autenticado em `/ferrovia_ativa/usuarios`.
 * Busca primeiro por UID exato, depois por e-mail sanitizado ou campo `email` dentro do nó.
 */
export const subscribeToUserDepartmentProfile = (
  uid: string,
  email: string,
  onResult: (profile: AppUserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe => {
  const usersRef = ref(rtdb, RTDB_PATHS.usuarios);
  const normalizedEmail = (email || '').trim().toLowerCase();
  const sanitizedEmailKey = sanitizeRtdbKey(normalizedEmail);

  return onValue(
    usersRef,
    (snapshot) => {
      if (!snapshot.exists() || typeof snapshot.val() !== 'object') {
        onResult(null);
        return;
      }

      const allUsers = snapshot.val() as Record<string, unknown>;

      // 1. Busca direta pelo UID do Firebase Auth
      const byUid = allUsers[uid];
      if (byUid && typeof byUid === 'object') {
        const parsed = parseRawUserProfile(uid, byUid as Record<string, unknown>, uid, normalizedEmail);
        onResult(parsed);
        return;
      }

      // 2. Busca direta pela chave sanitizada do e-mail
      if (sanitizedEmailKey && allUsers[sanitizedEmailKey] && typeof allUsers[sanitizedEmailKey] === 'object') {
        const parsed = parseRawUserProfile(
          sanitizedEmailKey,
          allUsers[sanitizedEmailKey] as Record<string, unknown>,
          uid,
          normalizedEmail
        );
        onResult(parsed);
        return;
      }

      // 3. Varredura pelo campo `email` ou `uid`
      for (const [key, val] of Object.entries(allUsers)) {
        if (!val || typeof val !== 'object') continue;
        const record = val as Record<string, unknown>;
        const recEmail = typeof record.email === 'string' ? record.email.trim().toLowerCase() : '';
        const recUid = typeof record.uid === 'string' ? record.uid.trim() : '';
        if ((recUid && recUid === uid) || (normalizedEmail && recEmail === normalizedEmail)) {
          const parsed = parseRawUserProfile(key, record, uid, normalizedEmail);
          onResult(parsed);
          return;
        }
      }

      onResult(null);
    },
    (err) => {
      console.error('Erro ao validar departamento do usuário no RTDB:', err);
      onError?.(err);
    }
  );
};

/**
 * Lista em tempo real todos os usuários com departamento configurado em `/ferrovia_ativa/usuarios`
 * (exclusivo para visualização/gestão pelo perfil Supervisor).
 */
export const subscribeToAllUserProfiles = (
  onUsers: (users: AppUserProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe => {
  return onValue(
    ref(rtdb, RTDB_PATHS.usuarios),
    (snapshot) => {
      if (!snapshot.exists() || typeof snapshot.val() !== 'object') {
        onUsers([]);
        return;
      }
      const rawMap = snapshot.val() as Record<string, unknown>;
      const list: AppUserProfile[] = [];
      for (const [key, val] of Object.entries(rawMap)) {
        if (!val || typeof val !== 'object') continue;
        const parsed = parseRawUserProfile(key, val as Record<string, unknown>, key, '');
        if (parsed) {
          list.push(parsed);
        }
      }
      list.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      onUsers(list);
    },
    (err) => {
      console.error('Erro ao carregar lista de usuários:', err);
      onError?.(err);
    }
  );
};

/**
 * Grava ou atualiza o departamento de um usuário em `/ferrovia_ativa/usuarios/{key}`.
 */
export const saveUserDepartmentProfileToDb = async (
  keyOrUid: string,
  profile: {
    uid?: string;
    email: string;
    nome: string;
    departamento: UserDepartment;
    ativo: boolean;
    mustChangePassword?: boolean;
    passwordChangedAt?: string;
  }
): Promise<void> => {
  const safeKey = sanitizeRtdbKey(keyOrUid);
  const payload: Record<string, unknown> = {
    uid: (profile.uid || keyOrUid).trim(),
    email: profile.email.trim().toLowerCase(),
    nome: profile.nome.trim(),
    departamento: profile.departamento,
    ativo: Boolean(profile.ativo),
    updatedAt: new Date().toISOString(),
  };

  if (profile.mustChangePassword !== undefined) {
    payload.mustChangePassword = Boolean(profile.mustChangePassword);
  }
  if (profile.passwordChangedAt !== undefined) {
    payload.passwordChangedAt = profile.passwordChangedAt;
  }

  await update(ref(rtdb, `${RTDB_PATHS.usuarios}/${safeKey}`), stripUndefinedForRtdb(payload));
};

/**
 * Marca que o usuário concluiu a troca obrigatória de senha no primeiro acesso.
 */
export const markUserPasswordChangedInDb = async (
  keyOrUid: string,
  uid: string
): Promise<void> => {
  const safeKey = sanitizeRtdbKey(keyOrUid);
  const now = new Date().toISOString();
  await update(
    ref(rtdb, `${RTDB_PATHS.usuarios}/${safeKey}`),
    stripUndefinedForRtdb({
      uid: uid.trim(),
      mustChangePassword: false,
      trocarSenhaPrimeiroAcesso: false,
      primeiroAcesso: false,
      passwordChangedAt: now,
      updatedAt: now,
    })
  );
};

/**
 * Remove um registro de departamento de usuário em `/ferrovia_ativa/usuarios/{key}`.
 */
export const deleteUserDepartmentProfileFromDb = async (dbKey: string): Promise<void> => {
  const safeKey = sanitizeRtdbKey(dbKey);
  await remove(ref(rtdb, `${RTDB_PATHS.usuarios}/${safeKey}`));
};

