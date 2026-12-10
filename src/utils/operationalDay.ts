import { ShiftReport, ShiftHorario, TrainAcceptanceLot, RailwayShiftTrainItem, TrainForecast } from '../types';
import { isTrainComparativoOk } from './wagonAnalysis';
import { buildAcceptanceLotsFromTrain } from './acceptanceLotsBuilder';

export const SHIFT_SEQUENCE: ShiftHorario[] = ['07x13', '13x19', '19x01', '01x07'];

/**
 * Ordena relatórios de turno cronologicamente pelo Dia Operacional (07:00-07:00),
 * sequência de turno (07x13 -> 13x19 -> 19x01 -> 01x07), finalização e data de criação.
 */
export const compareShiftReportsChronologically = (
  a: Pick<ShiftReport, 'date' | 'shiftHorario' | 'isFinalized' | 'createdAt'>,
  b: Pick<ShiftReport, 'date' | 'shiftHorario' | 'isFinalized' | 'createdAt'>
): number => {
  const opDayA = parseBrOrIsoDate(getOperationalDayKey(a.date, a.shiftHorario)).getTime();
  const opDayB = parseBrOrIsoDate(getOperationalDayKey(b.date, b.shiftHorario)).getTime();
  if (opDayA !== opDayB) return opDayA - opDayB;

  const rawShiftA = SHIFT_SEQUENCE.indexOf(a.shiftHorario);
  const rawShiftB = SHIFT_SEQUENCE.indexOf(b.shiftHorario);
  const shiftA = rawShiftA === -1 ? SHIFT_SEQUENCE.length : rawShiftA;
  const shiftB = rawShiftB === -1 ? SHIFT_SEQUENCE.length : rawShiftB;
  if (shiftA !== shiftB) return shiftA - shiftB;

  if (Boolean(a.isFinalized) !== Boolean(b.isFinalized)) {
    return a.isFinalized ? -1 : 1;
  }

  const createdA = a.createdAt ? parseBrOrIsoDate(a.createdAt).getTime() : 0;
  const createdB = b.createdAt ? parseBrOrIsoDate(b.createdAt).getTime() : 0;
  return createdA - createdB;
};

/**
 * Returns the next shift in sequence and whether a new operational day starts
 */
export const getNextShiftHorario = (current: ShiftHorario): { nextShift: ShiftHorario; isNewDay: boolean } => {
  const idx = SHIFT_SEQUENCE.indexOf(current);
  if (idx === -1 || idx === SHIFT_SEQUENCE.length - 1) {
    return { nextShift: '07x13', isNewDay: true };
  }
  return { nextShift: SHIFT_SEQUENCE[idx + 1], isNewDay: false };
};

/**
 * Converts BR Date (DD/MM/AAAA) or ISO Date (YYYY-MM-DD / YYYY/MM/DD) to a standard Date object
 */
export const parseBrOrIsoDate = (dateStr: string): Date => {
  if (!dateStr) return new Date();
  const clean = String(dateStr).trim();
  let timeStr = '00:00:00';
  let datePart = clean;

  if (clean.includes('T')) {
    const [d, t] = clean.split('T');
    datePart = d;
    timeStr = t || timeStr;
  } else if (clean.includes(' ')) {
    const [d, ...t] = clean.split(' ');
    datePart = d;
    timeStr = t.join(' ') || timeStr;
  }

  const timeTokens = timeStr.split(':').map((x) => parseInt(x, 10) || 0);
  const hours = timeTokens[0] || 0;
  const minutes = timeTokens[1] || 0;
  const seconds = timeTokens[2] || 0;

  if (datePart.includes('/')) {
    const parts = datePart.split('/');
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        // YYYY/MM/DD
        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), hours, minutes, seconds);
      } else {
        // DD/MM/YYYY
        return new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]), hours, minutes, seconds);
      }
    }
  }
  if (datePart.includes('-')) {
    const parts = datePart.split('-');
    if (parts.length >= 3) {
      if (parts[0].length === 4) {
        // YYYY-MM-DD
        const dd = parts[2].substring(0, 2);
        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(dd), hours, minutes, seconds);
      } else {
        // DD-MM-YYYY
        return new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]), hours, minutes, seconds);
      }
    }
  }
  const d = new Date(clean);
  return isNaN(d.getTime()) ? new Date() : d;
};

export const formatDateToBR = (dateObj: Date): string => {
  if (!dateObj || isNaN(dateObj.getTime())) return '';
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const yyyy = dateObj.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
};

export const ensureDateBR = (dateStr: string): string => {
  if (!dateStr) return formatDateToBR(new Date());
  const clean = String(dateStr).trim();
  if (clean.includes('/')) {
    const parts = clean.split('/');
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        // YYYY/MM/DD -> DD/MM/YYYY
        return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
      } else {
        // DD/MM/YYYY
        return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[2]}`;
      }
    }
  }
  if (clean.includes('-')) {
    const parts = clean.split('-');
    if (parts.length >= 3) {
      if (parts[0].length === 4) {
        // YYYY-MM-DD
        const dd = parts[2].substring(0, 2);
        return `${dd.padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
      } else {
        // DD-MM-YYYY
        return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[2]}`;
      }
    }
  }
  return formatDateToBR(parseBrOrIsoDate(clean));
};

/**
 * Returns the current active operational day key (DD/MM/AAAA).
 * The operational day runs strictly from 07:00:00 of the cycle day until 06:59:59.999 of the following day.
 * At 07:00:00 of the next day, a new operational cycle begins.
 */
export const getCurrentOperationalDayKey = (now: Date = new Date()): string => {
  const d = new Date(now);
  if (d.getHours() < 7) {
    d.setDate(d.getDate() - 1);
  }
  return formatDateToBR(d);
};

export interface OperationalCycleRange {
  opDateKey: string;
  startDate: Date; // opDateKey at 07:00:00.000
  endDate: Date; // (opDateKey + 1 day) at 06:59:59.999
  startDateBr: string;
  endDateBr: string;
  endDateShortBr: string; // DD/MM
  badgeLabel: string; // 07:00h ÀS 06:59h (DD/MM)
  fullRangeLabel: string; // DD/MM/AAAA 07:00 até DD/MM/AAAA 06:59
}

/**
 * Returns the exact start (07:00:00.000) and end (06:59:59.999 next day) boundaries
 * for a given operational cycle key (DD/MM/AAAA).
 */
export const getOperationalCycleRange = (opDateKey: string): OperationalCycleRange => {
  const normalizedKey = ensureDateBR(opDateKey || getCurrentOperationalDayKey());
  const baseDate = parseBrOrIsoDate(normalizedKey);
  const startDate = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    7,
    0,
    0,
    0
  );
  const endDate = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate() + 1,
    6,
    59,
    59,
    999
  );
  const startDateBr = formatDateToBR(startDate);
  const endDateBr = formatDateToBR(endDate);
  const endDateShortBr = endDateBr.slice(0, 5);

  return {
    opDateKey: normalizedKey,
    startDate,
    endDate,
    startDateBr,
    endDateBr,
    endDateShortBr,
    badgeLabel: `07:00h ÀS 06:59h`,
    fullRangeLabel: `Fechamento 07:00 até 06:59`,
  };
};

/**
 * Calculates the Operational Day Key (07:00h até 06:59h do dia seguinte).
 * Returns DD/MM/AAAA string corresponding to the starting date of the 24h operational cycle.
 */
export const getOperationalDayKey = (dateStr: string, shiftHorario?: ShiftHorario): string => {
  if (!dateStr) return getCurrentOperationalDayKey();
  return ensureDateBR(dateStr);
};

export interface OperationalDayGroup {
  opDateKey: string; // e.g. "22/07/2026"
  reports: ShiftReport[];
  isCompleted: boolean; // True if 01x07 is submitted
  totalLotsCount: number;
  totalAnticipationCount: number;
}

/**
 * Groups reports by operational cycle and extracts accumulated data for new reports.
 * Accepts optional targetOpDateKey to target a specific operational day cycle (e.g. past unclosed cycles).
 */
export const getAccumulatedDataForNewReport = (
  reports: ShiftReport[],
  targetOpDateKey?: string,
  activeTrains?: TrainForecast[]
): {
  suggestedShift: ShiftHorario;
  suggestedDate: string;
  accumulatedAcceptanceLots: TrainAcceptanceLot[];
  anticipationTrains: RailwayShiftTrainItem[];
  dischargeTrains: RailwayShiftTrainItem[];
  lastReport: ShiftReport | null;
} => {
  const currentOpKey = getCurrentOperationalDayKey();
  const activeOpKey = targetOpDateKey || currentOpKey;

  // Helper para adicionar trens e lotes em descarga ativa diretamente de activeTrains
  const mergeActiveTrainsInDischarge = (
    targetDischargeMap: Map<string, RailwayShiftTrainItem>,
    targetLotsMap: Map<string, TrainAcceptanceLot>,
    targetAnticipationMap?: Map<string, RailwayShiftTrainItem>
  ) => {
    if (!activeTrains || activeTrains.length === 0) return;

    activeTrains.forEach((t) => {
      if (t.archivedFromDeletedReport) return;
      const dischargedCount = t.wagons?.filter((w) => w.isDischarged).length || 0;
      const isFullyDischarged = (t.wagons?.length || 0) > 0 && dischargedCount === t.wagons.length;
      const isEmDescarga =
        t.trainStatus === 'EM_DESCARGA' ||
        t.shiftDocStatus === 'ACEITE' ||
        Boolean(t.acceptanceTime && t.acceptanceTime.trim());

      if (isEmDescarga && !isFullyDischarged && t.trainStatus !== 'CONCLUIDO') {
        const code = t.trainCode.trim().toUpperCase();
        const compOk = isTrainComparativoOk(t);

        // Remove de antecipação caso tenha sido promovido para ACEITE após o último relatório
        if (targetAnticipationMap) {
          for (const [antKey, antItem] of Array.from(targetAnticipationMap.entries())) {
            if (
              (antItem.trainId && antItem.trainId === t.id) ||
              (antItem.trainCode || '').trim().toUpperCase() === code
            ) {
              targetAnticipationMap.delete(antKey);
            }
          }
        }

        const builtLots = buildAcceptanceLotsFromTrain(
          t,
          t.acceptanceDate || activeOpKey,
          t.acceptanceTime || t.dockingTime || ''
        );
        const derivedClients = Array.from(
          new Set(builtLots.map((l) => l.client.trim()).filter(Boolean))
        );

        // Atualiza ou insere no mapa de descarga usando o código normalizado
        for (const [disKey, disItem] of Array.from(targetDischargeMap.entries())) {
          if (
            disKey !== code &&
            ((disItem.trainId && disItem.trainId === t.id) ||
              (disItem.trainCode || '').trim().toUpperCase() === code)
          ) {
            targetDischargeMap.delete(disKey);
          }
        }

        targetDischargeMap.set(code, {
          id: `item-dis-${t.id}`,
          trainId: t.id,
          originalTrainCode: t.trainCode,
          terminalUnit: t.terminalUnit || (t.terminalId === 'term-teag' ? 'TEAG' : 'TEG'),
          docArrivalTime:
            t.acceptanceDate && t.acceptanceTime
              ? `${t.acceptanceDate} ${t.acceptanceTime}`
              : t.eta || '',
          trainCode: t.trainCode,
          docStatus: 'ACEITE',
          dockingTime: t.acceptanceTime || t.dockingTime || '',
          conferenceStatus: t.conferenceStatus || 'REALIZADA',
          typingStatus: t.typingStatus || 'REALIZADA',
          confrontationStatus: t.confrontationStatus || 'REALIZADA',
          comparativoStatus: compOk ? 'REALIZADA' : 'NÃO REALIZADA',
          client: derivedClients.length > 0 ? derivedClients.join('/') : (t.client || ''),
          railroad: t.railroad,
          wagonsCount: compOk ? t.wagons.length : (t.wagonsCount || t.wagons?.length || 0),
          commodity: t.commodity,
        });

        // Garantir lotes de aceite correspondentes a partir dos dados do Comparativo
        const hasExistingLotsForTrain = Array.from(targetLotsMap.values()).some(
          (l) => (l.trainCode || '').trim().toUpperCase() === code
        );
        if (!hasExistingLotsForTrain) {
          builtLots.forEach((lot, idx) => {
            const lotKey = `${code}_${lot.client}_${lot.acceptanceTime}_${lot.originName}_${lot.wagonsCount}_${idx}`;
            targetLotsMap.set(lotKey, lot);
          });
        }
      }
    });
  };

  const mergeActiveTrainsInAnticipation = (
    targetAnticipationMap: Map<string, RailwayShiftTrainItem>
  ) => {
    if (!activeTrains || activeTrains.length === 0) return;

    activeTrains.forEach((t) => {
      if (t.archivedFromDeletedReport || t.trainStatus === 'CONCLUIDO') return;
      const isEmDescarga =
        t.trainStatus === 'EM_DESCARGA' ||
        t.shiftDocStatus === 'ACEITE' ||
        Boolean(t.acceptanceTime);

      if (!isEmDescarga) {
        const code = t.trainCode.trim().toUpperCase();
        if (!targetAnticipationMap.has(code)) {
          targetAnticipationMap.set(code, {
            id: `item-ant-${t.id}`,
            trainId: t.id,
            originalTrainCode: t.trainCode,
            terminalUnit: t.terminalUnit || (t.terminalId === 'term-teag' ? 'TEAG' : 'TEG'),
            docArrivalTime: t.shiftDocArrivalTime || t.eta || '',
            trainCode: t.trainCode,
            docStatus: (t.shiftDocStatus as any) || 'ANTECIPAÇÃO',
            antecipacaoSetAt:
              (t.shiftDocStatus || 'ANTECIPAÇÃO') === 'ANTECIPAÇÃO' ? t.antecipacaoSetAt : undefined,
            dockingTime: '', // Vem em branco para novo relatório não deixar de atualizar
            conferenceStatus: t.conferenceStatus || 'REALIZADA',
            typingStatus: t.typingStatus || 'REALIZADA',
            confrontationStatus: t.confrontationStatus || 'NÃO REALIZADA',
            comparativoStatus:
              isTrainComparativoOk(t) ? 'REALIZADA' : 'NÃO REALIZADA',
            client: t.client || '',
            railroad: t.railroad,
            wagonsCount: t.wagonsCount || t.wagons?.length || 60,
            commodity: t.commodity,
          });
        }
      }
    });
  };

  const isDemoPastLot = (lot: TrainAcceptanceLot): boolean =>
    Boolean(
      lot?.id &&
        (lot.id.startsWith('lot-comp-demo-train-d') || lot.id.startsWith('lot-acc-demo-train-d'))
    );

  const findMatchingTrain = (trainCode?: string, trainId?: string): TrainForecast | undefined => {
    if (!activeTrains || activeTrains.length === 0) return undefined;
    const codeUpper = (trainCode || '').trim().toUpperCase();
    return activeTrains.find(
      (t) =>
        (trainId && t.id === trainId) ||
        (codeUpper && (t.trainCode || '').trim().toUpperCase() === codeUpper)
    );
  };

  const isTrainStillPendingForecast = (trainCode?: string, trainId?: string): boolean => {
    if (!activeTrains) return true;
    const matched = findMatchingTrain(trainCode, trainId);
    if (!matched) return false;
    if (matched.archivedFromDeletedReport || matched.trainStatus === 'CONCLUIDO') return false;
    const dischargedCount = matched.wagons?.filter((w) => w.isDischarged).length || 0;
    const isFullyDischarged =
      (matched.wagons?.length || 0) > 0 && dischargedCount === matched.wagons.length;
    if (isFullyDischarged) return false;
    const isEmDescarga =
      matched.trainStatus === 'EM_DESCARGA' ||
      matched.shiftDocStatus === 'ACEITE' ||
      Boolean(matched.acceptanceTime && matched.acceptanceTime.trim());
    return !isEmDescarga;
  };

  const isTrainArchivedInActiveList = (trainCode?: string): boolean => {
    if (!activeTrains || !trainCode) return false;
    const codeUpper = trainCode.trim().toUpperCase();
    if (!codeUpper) return false;
    const hasActiveMatch = activeTrains.some(
      (t) => !t.archivedFromDeletedReport && (t.trainCode || '').trim().toUpperCase() === codeUpper
    );
    if (hasActiveMatch) return false;
    return activeTrains.some(
      (t) => Boolean(t.archivedFromDeletedReport) && (t.trainCode || '').trim().toUpperCase() === codeUpper
    );
  };

  if (!reports || reports.length === 0) {
    const dischargeMap = new Map<string, RailwayShiftTrainItem>();
    const lotsMap = new Map<string, TrainAcceptanceLot>();
    const anticipationMap = new Map<string, RailwayShiftTrainItem>();
    mergeActiveTrainsInDischarge(dischargeMap, lotsMap, anticipationMap);
    mergeActiveTrainsInAnticipation(anticipationMap);

    return {
      suggestedShift: '07x13',
      suggestedDate: activeOpKey,
      accumulatedAcceptanceLots: Array.from(lotsMap.values()),
      anticipationTrains: Array.from(anticipationMap.values()),
      dischargeTrains: Array.from(dischargeMap.values()),
      lastReport: null,
    };
  }

  // Filter reports belonging strictly to activeOpKey cycle
  const currentCycleReports = reports
    .filter((r) => getOperationalDayKey(r.date, r.shiftHorario) === activeOpKey)
    .sort((a, b) => {
      const idxA = SHIFT_SEQUENCE.indexOf(a.shiftHorario);
      const idxB = SHIFT_SEQUENCE.indexOf(b.shiftHorario);
      return idxA - idxB;
    });

  if (currentCycleReports.length === 0) {
    // If no reports exist yet in this activeOpKey cycle, find the chronologically most recent report
    // before or on this date only to carry over still-active pending S/DOC / ANTECIPAÇÃO trains
    const sortedAll = [...reports].sort((a, b) => {
      const dateA = parseBrOrIsoDate(a.date).getTime();
      const dateB = parseBrOrIsoDate(b.date).getTime();
      if (dateA !== dateB) return dateA - dateB;
      const idxA = SHIFT_SEQUENCE.indexOf(a.shiftHorario);
      const idxB = SHIFT_SEQUENCE.indexOf(b.shiftHorario);
      return idxA - idxB;
    });

    const targetTime = parseBrOrIsoDate(activeOpKey).getTime();
    const previousReports = sortedAll.filter(
      (r) => parseBrOrIsoDate(r.date).getTime() <= targetTime
    );
    const globalLastReport =
      previousReports.length > 0
        ? previousReports[previousReports.length - 1]
        : sortedAll[sortedAll.length - 1] || null;

    const deletedCodes = new Set<string>();
    reports.forEach((rep) => {
      (rep.deletedTrainCodes || []).forEach((c) => {
        const clean = String(c || '').trim().toUpperCase();
        if (clean) deletedCodes.add(clean);
      });
    });

    const sdocAndAnticipationTrainsMap = new Map<string, RailwayShiftTrainItem>();
    const dischargeTrainsMap = new Map<string, RailwayShiftTrainItem>();
    if (
      globalLastReport &&
      globalLastReport.railwayItems &&
      !(globalLastReport.id && globalLastReport.id.startsWith('demo-rep-d'))
    ) {
      globalLastReport.railwayItems.forEach((item) => {
        const code = (item.trainCode || '').trim().toUpperCase();
        if (!code || deletedCodes.has(code)) return;

        // Nunca ressuscitar trens ACEITE de dias anteriores já finalizados;
        // trens ainda efetivamente em descarga são sincronizados exclusivamente via mergeActiveTrainsInDischarge.
        if (item.docStatus === 'S/DOC' || item.docStatus === 'ANTECIPAÇÃO') {
          if (isTrainStillPendingForecast(code, item.trainId)) {
            sdocAndAnticipationTrainsMap.set(code, {
              ...item,
              dockingTime: '', // Vem em branco para novo relatório não deixar de atualizar
            });
          }
        }
      });
    }

    // Novo ciclo operacional inicia com lotes zerados; apenas trens efetivamente em descarga ativa entram aqui
    const globalLotsMap = new Map<string, TrainAcceptanceLot>();

    // Sincronizar trens e lotes em descarga ativa atual e antecipação
    mergeActiveTrainsInDischarge(dischargeTrainsMap, globalLotsMap, sdocAndAnticipationTrainsMap);
    mergeActiveTrainsInAnticipation(sdocAndAnticipationTrainsMap);

    return {
      suggestedShift: '07x13',
      suggestedDate: activeOpKey,
      accumulatedAcceptanceLots: Array.from(globalLotsMap.values()),
      anticipationTrains: Array.from(sdocAndAnticipationTrainsMap.values()),
      dischargeTrains: Array.from(dischargeTrainsMap.values()),
      lastReport: globalLastReport,
    };
  }

  // If reports exist in this cycle
  const lastReportInCycle = currentCycleReports[currentCycleReports.length - 1];
  const { nextShift } = getNextShiftHorario(lastReportInCycle.shiftHorario);

  const cycleDeletedCodes = new Set<string>();
  currentCycleReports.forEach((rep) => {
    (rep.deletedTrainCodes || []).forEach((c) => {
      const clean = String(c || '').trim().toUpperCase();
      if (clean) cycleDeletedCodes.add(clean);
    });
  });

  // 1. Gather all valid acceptance lots in this operational cycle
  const lotsMap = new Map<string, TrainAcceptanceLot>();
  currentCycleReports.forEach((rep) => {
    if (rep.acceptanceLots) {
      rep.acceptanceLots.forEach((lot) => {
        const code = (lot.trainCode || '').trim().toUpperCase();
        if (isDemoPastLot(lot)) return;
        if (code && (cycleDeletedCodes.has(code) || isTrainArchivedInActiveList(code))) return;
        const key = `${code}_${lot.client}_${lot.acceptanceTime}_${lot.originName}_${lot.wagonsCount}`;
        lotsMap.set(key, lot);
      });
    }
  });

  // 2. Gather still-pending 'S/DOC' e 'ANTECIPAÇÃO' from last report in current cycle;
  //    trens em descarga ativa (ACEITE) vêm de activeTrains para não ressuscitar trens já CONCLUIDOS/excluídos.
  const sdocAndAnticipationTrainsMap = new Map<string, RailwayShiftTrainItem>();
  const dischargeTrainsMap = new Map<string, RailwayShiftTrainItem>();
  if (lastReportInCycle && lastReportInCycle.railwayItems) {
    lastReportInCycle.railwayItems.forEach((item) => {
      const code = (item.trainCode || '').trim().toUpperCase();
      if (!code || cycleDeletedCodes.has(code)) return;

      if (item.docStatus === 'ACEITE') {
        if (!activeTrains) {
          dischargeTrainsMap.set(code, { ...item });
        }
      } else if (item.docStatus === 'S/DOC' || item.docStatus === 'ANTECIPAÇÃO') {
        if (isTrainStillPendingForecast(code, item.trainId)) {
          sdocAndAnticipationTrainsMap.set(code, {
            ...item,
            dockingTime: '', // Vem em branco para novo relatório não deixar de atualizar
          });
        }
      }
    });
  }

  // Sincronizar trens e lotes em descarga ativa atual e antecipação
  mergeActiveTrainsInDischarge(dischargeTrainsMap, lotsMap, sdocAndAnticipationTrainsMap);
  mergeActiveTrainsInAnticipation(sdocAndAnticipationTrainsMap);

  return {
    suggestedShift: nextShift,
    suggestedDate: activeOpKey,
    accumulatedAcceptanceLots: Array.from(lotsMap.values()),
    anticipationTrains: Array.from(sdocAndAnticipationTrainsMap.values()),
    dischargeTrains: Array.from(dischargeTrainsMap.values()),
    lastReport: lastReportInCycle,
  };
};

/**
 * Groups reports by Operational Day (07:00 as 07:00 do dia seguinte).
 * Automatically ensures the current active operational day cycle card is present.
 */
export const groupReportsByOperationalDay = (
  reports: ShiftReport[],
  knownOpKeys?: string[]
): OperationalDayGroup[] => {
  const groupsMap = new Map<string, ShiftReport[]>();

  if (reports && reports.length > 0) {
    reports.forEach((rep) => {
      const key = getOperationalDayKey(rep.date, rep.shiftHorario);
      if (!groupsMap.has(key)) {
        groupsMap.set(key, []);
      }
      groupsMap.get(key)!.push(rep);
    });
  }

  // Ensure current active operational day cycle card exists (created automatically at 07:00/07:01 AM)
  const currentOpKey = getCurrentOperationalDayKey();
  if (!groupsMap.has(currentOpKey)) {
    groupsMap.set(currentOpKey, []);
  }

  // Ensure all registered operational cycle keys exist (prevents deleting empty cycles when reports are deleted)
  if (knownOpKeys && knownOpKeys.length > 0) {
    knownOpKeys.forEach((key) => {
      if (key && !groupsMap.has(key)) {
        groupsMap.set(key, []);
      }
    });
  }

  const result: OperationalDayGroup[] = [];

  groupsMap.forEach((repList, opDateKey) => {
    // Sort reports within group by shift sequence
    const sortedReports = [...repList].sort((a, b) => {
      const idxA = SHIFT_SEQUENCE.indexOf(a.shiftHorario);
      const idxB = SHIFT_SEQUENCE.indexOf(b.shiftHorario);
      return idxA - idxB;
    });

    const isCompleted = sortedReports.some((r) => r.shiftHorario === '01x07' && !r.isDraft);

    // Calculate total acceptance lots in day
    const lotsMap = new Map<string, boolean>();
    sortedReports.forEach((r) => {
      (r.acceptanceLots || []).forEach((lot) => {
        lotsMap.set(`${lot.trainCode}_${lot.client}_${lot.acceptanceTime}_${lot.wagonsCount}`, true);
      });
    });

    // Calculate active anticipation trains
    let anticipationCount = 0;
    const lastRepInGroup = sortedReports[sortedReports.length - 1];
    if (lastRepInGroup && lastRepInGroup.railwayItems) {
      anticipationCount = lastRepInGroup.railwayItems.filter((i) => i.docStatus === 'ANTECIPAÇÃO').length;
    }

    result.push({
      opDateKey,
      reports: sortedReports,
      isCompleted,
      totalLotsCount: lotsMap.size,
      totalAnticipationCount: anticipationCount,
    });
  });

  // Sort groups descending by date
  result.sort((a, b) => parseBrOrIsoDate(b.opDateKey).getTime() - parseBrOrIsoDate(a.opDateKey).getTime());

  return result;
};

/**
 * Resolves the current active CICLO RELATÓRIO DIÁRIO key (DD/MM/AAAA) using the exact same
 * grouping and ordering logic displayed in Relatório de Turno.
 * Returns the most recent non-completed operational cycle, falling back to the latest cycle
 * or getCurrentOperationalDayKey().
 */
export const getActiveOperationalCycleKey = (
  reports: ShiftReport[],
  knownOpKeys?: string[]
): string => {
  const groups = groupReportsByOperationalDay(reports, knownOpKeys);
  const latestActiveGroup = groups.find((g) => !g.isCompleted);
  if (latestActiveGroup?.opDateKey) {
    return latestActiveGroup.opDateKey;
  }
  return groups[0]?.opDateKey || getCurrentOperationalDayKey();
};

/**
 * Validates if shift report creation requires a user confirmation dialog.
 */
export const checkShiftReportCreationWarning = (
  shiftReports: ShiftReport[],
  targetOpKey?: string | null,
  targetHorario?: ShiftHorario | null
): { needsConfirmation: boolean; message: string } => {
  if (!shiftReports || shiftReports.length === 0) {
    if (targetHorario && targetHorario !== '07x13') {
      return {
        needsConfirmation: true,
        message: 'DESEJA MESMO INICIAR UM NOVO RELATÓRIO DE TURNO? O turno selecionado está fora de sequência.',
      };
    }
    return { needsConfirmation: false, message: '' };
  }

  // Check if ANY existing report in workspace is in progress (draft / not finalized)
  const hasUnfinalizedReport = shiftReports.some((r) => r.isDraft || !r.isFinalized);

  const activeOpKey = targetOpKey || getCurrentOperationalDayKey();

  const currentCycleReports = shiftReports
    .filter((r) => getOperationalDayKey(r.date, r.shiftHorario) === activeOpKey)
    .sort((a, b) => {
      const idxA = SHIFT_SEQUENCE.indexOf(a.shiftHorario);
      const idxB = SHIFT_SEQUENCE.indexOf(b.shiftHorario);
      return idxA - idxB;
    });

  let expectedNextShift: ShiftHorario = '07x13';
  if (currentCycleReports.length > 0) {
    const lastReportInCycle = currentCycleReports[currentCycleReports.length - 1];
    const { nextShift } = getNextShiftHorario(lastReportInCycle.shiftHorario);
    expectedNextShift = nextShift;
  }

  // 1. Quick action shortcut clicked (targetHorario is specified)
  if (targetHorario) {
    const targetIdx = SHIFT_SEQUENCE.indexOf(targetHorario);
    const expectedIdx = SHIFT_SEQUENCE.indexOf(expectedNextShift);
    const isSkippingShift = targetIdx > expectedIdx;

    if (hasUnfinalizedReport || isSkippingShift) {
      return {
        needsConfirmation: true,
        message: 'O último relatório ainda está em andamento. DESEJA MESMO INICIAR UM NOVO RELATÓRIO?',
      };
    }
  } else {
    // 2. Main "+ FORMALIZAR RELATÓRIO DE TURNO" button clicked
    if (hasUnfinalizedReport) {
      return {
        needsConfirmation: true,
        message: 'O último relatório ainda está em andamento. DESEJA MESMO INICIAR UM NOVO RELATÓRIO?',
      };
    }
  }

  return { needsConfirmation: false, message: '' };
};

