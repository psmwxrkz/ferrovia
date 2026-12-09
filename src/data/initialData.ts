import {
  TrainForecast,
  ShiftReport,
  Terminal,
  WagonItem,
  RailwayShiftTrainItem,
  ShiftHorario,
  ShiftLetter,
  TrainAcceptanceLot,
  TerminalUnit,
  WagonPositionRow,
} from '../types';
import { buildAcceptanceLotsFromTrain } from '../utils/acceptanceLotsBuilder';
import { createDefaultWagonPositions } from '../utils/wagonPositions';
import { getCurrentOperationalDayKey, parseBrOrIsoDate } from '../utils/operationalDay';

export const INITIAL_TERMINALS: Terminal[] = [
  {
    id: 'term-teg',
    name: 'Terminal Exportador de Grãos',
    code: 'TEG',
    location: 'Guarujá - SP',
    capacityTnPerDay: 75000,
    activeTrainsCount: 0,
  },
  {
    id: 'term-teag',
    name: 'Terminal Exportador de Açúcar',
    code: 'TEAG',
    location: 'Guarujá - SP',
    capacityTnPerDay: 65000,
    activeTrainsCount: 0,
  },
];

export function getPastDateBR(daysAgo: number): string {
  const d = new Date();
  if (d.getHours() < 7) {
    d.setDate(d.getDate() - 1);
  }
  d.setDate(d.getDate() - daysAgo);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function brDateToIsoDate(dateBR: string): string {
  const parts = dateBR.split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return new Date().toISOString().slice(0, 10);
}

// IDs de registros fictícios antigos para limpeza automática no localStorage e no Realtime Database
export const FICTITIOUS_TRAIN_IDS = new Set<string>([
  'train-101',
  'train-102',
  'train-103',
  'train-104',
  'train-105',
  'train-106',
  'train-107',
  'train-108',
]);

export const FICTITIOUS_REPORT_IDS = new Set<string>([
  'rep-c1-1',
  'rep-c1-2',
  'rep-c1-3',
  'rep-c1-4',
  'rep-c2-1',
  'rep-c2-2',
  'rep-c2-3',
  'rep-c2-4',
  'rep-c3-1',
  'rep-c3-2',
  'rep-c3-3',
  'rep-c3-4',
  'rep-c4-1',
  'rep-c4-2',
  'rep-c4-3',
  'rep-c4-4',
]);

export function isFictitiousTrain(train: Pick<TrainForecast, 'id'>): boolean {
  return FICTITIOUS_TRAIN_IDS.has(train.id);
}

export function isFictitiousReport(report: Pick<ShiftReport, 'id'>): boolean {
  return FICTITIOUS_REPORT_IDS.has(report.id);
}

export function isDemoRestoreTrain(train: Pick<TrainForecast, 'id'>): boolean {
  return Boolean(
    train?.id && (train.id.startsWith('demo-train-') || FICTITIOUS_TRAIN_IDS.has(train.id))
  );
}

export function isDemoRestoreReport(report: Pick<ShiftReport, 'id'>): boolean {
  return Boolean(
    report?.id && (report.id.startsWith('demo-rep-') || FICTITIOUS_REPORT_IDS.has(report.id))
  );
}

export function getInitialTrains(): TrainForecast[] {
  return [];
}

export function getInitialShiftReports(): ShiftReport[] {
  return [];
}

export const INITIAL_TRAINS: TrainForecast[] = [];
export const INITIAL_SHIFT_REPORTS: ShiftReport[] = [];

interface DemoWagonBatchConfig {
  trainId: string;
  count: number;
  platePrefix: string;
  plateStartNum: number;
  commodity: string;
  lots: Array<{
    untilIndex: number; // inclusive 1-based sequence
    client: string;
    originName: string;
  }>;
  departedCount: number;
  weighedPendingCount?: number;
  dischargeDateIso: string;
}

function buildDemoWagons(cfg: DemoWagonBatchConfig): WagonItem[] {
  const wagons: WagonItem[] = [];
  const weighedPending = cfg.weighedPendingCount || 0;

  for (let i = 1; i <= cfg.count; i++) {
    const lot = cfg.lots.find((l) => i <= l.untilIndex) || cfg.lots[cfg.lots.length - 1];
    const plateNum = String(cfg.plateStartNum + i).padStart(6, '0');
    const checkDigit = (cfg.plateStartNum + i * 7) % 10;
    const wagonNumber = `${cfg.platePrefix}-${plateNum}-${checkDigit}`;

    const tareOriginKg = 25200 + ((i * 130) % 1400);
    const grossOriginWeightKg = 124800 + ((i * 290) % 3900);

    const isDeparted = i <= cfg.departedCount;
    const isWeighedPending = !isDeparted && i <= cfg.departedCount + weighedPending;

    // Pequenas variações realistas de pesagem; 1 vagão com quebra acima de 700 kg já vistoriado
    const isControlledShortage = isDeparted && i === 12;
    const varianceDelta = isControlledShortage
      ? -840
      : ((i * 73) % 340) - 180;

    let grossTerminalWeightKg: number | undefined;
    let tareTerminalKg: number | undefined;
    let netWeightKg = 0;
    let varianceKg: number | undefined;
    let optionNumber: number | undefined;

    if (isDeparted || isWeighedPending) {
      grossTerminalWeightKg = grossOriginWeightKg + varianceDelta;
      varianceKg = grossTerminalWeightKg - grossOriginWeightKg;
      if (isDeparted) {
        tareTerminalKg = tareOriginKg + (((i * 41) % 160) - 80);
        netWeightKg = Math.max(0, grossTerminalWeightKg - tareTerminalKg);
        optionNumber = isControlledShortage ? 3 : 1;
      } else {
        netWeightKg = Math.max(0, grossTerminalWeightKg - tareOriginKg);
      }
    }

    const hourOffset = Math.floor((i - 1) / 8);
    const minuteOffset = ((i - 1) % 8) * 7;
    const hh = String((17 + hourOffset) % 24).padStart(2, '0');
    const mm = String(minuteOffset).padStart(2, '0');

    wagons.push({
      id: `${cfg.trainId}-w-${String(i).padStart(3, '0')}`,
      sequence: i,
      wagonNumber,
      wagonType: 'PADRAO',
      commodity: cfg.commodity,
      nominalWeightKg: 100000,
      tareKg: tareOriginKg,
      grossOriginWeightKg,
      tareOriginKg,
      grossTerminalWeightKg,
      tareTerminalKg,
      netWeightKg,
      varianceKg,
      isDischarged: isDeparted,
      hasDeparted: isDeparted,
      dischargedAt: isDeparted ? `${cfg.dischargeDateIso} ${hh}:${mm}` : undefined,
      inspectionStatus: 'OK',
      inspectionNote: '',
      observation: isControlledShortage ? 'Carga baixa conferida em vistoria' : '',
      originName: lot.originName,
      client: lot.client,
      optionNumber,
    });
  }

  return wagons;
}

function buildDemoWagonPositions(seed: number): WagonPositionRow[] {
  const base = createDefaultWagonPositions('SOJA', 'AÇÚCAR');
  const values: Record<string, { r100: number | ''; r200: number | ''; r300: number | ''; ag: number | '' }> = {
    'pos-teg-cgl': { r100: 14 + (seed % 5), r200: 8 + (seed % 4), r300: 0, ag: 12 },
    'pos-teg-ldc': { r100: 10 + (seed % 3), r200: 16, r300: 6, ag: 18 },
    'pos-teg-vazios': { r100: 22, r200: 14, r300: '', ag: '' },
    'pos-teag-suisse': { r100: 12, r200: 10 + (seed % 4), r300: 0, ag: 8 },
    'pos-teag-ldc': { r100: 8, r200: 6, r300: 0, ag: 5 },
    'pos-teag-raizen': { r100: 15, r200: 12, r300: 4, ag: 11 },
    'pos-teag-vazios': { r100: 18, r200: 12, r300: '', ag: '' },
  };
  return base.map((row) => {
    const v = values[row.id];
    if (!v) return row;
    return {
      ...row,
      ramal100: v.r100,
      ramal200: v.r200,
      ramal300: v.r300,
      aguardandoPrimeiraPesagem: v.ag,
    };
  });
}

function trainToShiftItem(
  train: TrainForecast,
  suffix: string,
  overrideStatus?: 'S/DOC' | 'ANTECIPAÇÃO' | 'ACEITE'
): RailwayShiftTrainItem {
  const status =
    overrideStatus ||
    ((train.shiftDocStatus as 'S/DOC' | 'ANTECIPAÇÃO' | 'ACEITE') ||
      (train.trainStatus === 'EM_DESCARGA' || train.trainStatus === 'CONCLUIDO'
        ? 'ACEITE'
        : 'ANTECIPAÇÃO'));
  const hasComp = train.comparativoStatus === 'REALIZADA' && train.wagons.length > 0;
  return {
    id: `demo-item-${train.id}-${suffix}`,
    trainId: train.id,
    originalTrainCode: train.trainCode,
    terminalUnit: train.terminalUnit || (train.terminalId === 'term-teag' ? 'TEAG' : 'TEG'),
    docArrivalTime:
      train.shiftDocArrivalTime ||
      (train.acceptanceDate && train.acceptanceTime
        ? `${train.acceptanceDate} ${train.acceptanceTime}`
        : `${getCurrentOperationalDayKey()} 14:20`),
    trainCode: train.trainCode,
    docStatus: status,
    antecipacaoSetAt: status === 'ANTECIPAÇÃO' ? train.antecipacaoSetAt : undefined,
    dockingTime: status === 'ACEITE' ? (train.acceptanceTime || train.dockingTime || '') : '',
    conferenceStatus: hasComp ? 'REALIZADA' : 'NÃO REALIZADA',
    typingStatus: hasComp ? 'REALIZADA' : 'NÃO REALIZADA',
    confrontationStatus: status === 'ACEITE' ? 'REALIZADA' : 'NÃO REALIZADA',
    comparativoStatus: hasComp ? 'REALIZADA' : 'NÃO REALIZADA',
    client: train.client || '',
    railroad: train.railroad,
    wagonsCount: train.wagonsCount,
    commodity: train.commodity,
  };
}

/**
 * Gera o conjunto completo de dados de demonstração para o botão "Dados Fictícios" do Supervisor:
 * - 3 previsões no TEG: 1 VLI sem comparativo, 1 RUMO com comparativo concluído, 1 RUMO sem comparativo
 * - 2 previsões no TEAG: 1 RUMO com comparativo concluído, 1 MRS com comparativo pendente
 * - 1 único trem em descarga (aceite) no TEAG, com 24 de 60 vagões já marcados como saída
 * - Exatamente 3 trens finalizados (últimas 24h): 2 trens TEAG e 1 trem TEG com comparativo concluído
 * - Ciclo diário atual com turnos 07x13 e 13x19 finalizados e turno 19x01 em aberto contendo todas as previsões + trem em descarga
 * - 3 ciclos diários anteriores totalmente finalizados (07x13, 13x19, 19x01, 01x07)
 */
export function buildDemoRestoreData(): {
  trains: TrainForecast[];
  shiftReports: ShiftReport[];
  operationalCycles: string[];
} {
  const todayKey = getCurrentOperationalDayKey();
  const todayIso = brDateToIsoDate(todayKey);
  const dayMinus1 = getPastDateBR(1);
  const dayMinus2 = getPastDateBR(2);
  const dayMinus3 = getPastDateBR(3);

  const trains: TrainForecast[] = [];
  const shiftReports: ShiftReport[] = [];

  // =========================================================================
  // 1. TRENS ATIVOS DO CICLO ATUAL (GESTÃO FERROVIÁRIA + RELATÓRIO 19x01)
  // =========================================================================

  // TEG — Previsão 1: VLI sem comparativo formalizado
  const tegPrevVliNoComp: TrainForecast = {
    id: 'demo-train-teg-prev-vli-1',
    trainCode: 'U74',
    railroad: 'VLI',
    eta: `${todayIso} 21:30`,
    terminalId: 'term-teg',
    terminalUnit: 'TEG',
    terminalName: 'Terminal Exportador de Grãos',
    commodity: 'SOJA',
    wagonsCount: 80,
    estimatedTonnageTn: 8000,
    origin: 'VLI-ARAGUARI',
    docStatus: 'PENDENTE',
    listStatus: 'PENDENTE',
    trainStatus: 'EM_VIAGEM',
    shiftDocArrivalTime: `${todayKey} 19:15`,
    shiftDocStatus: 'ANTECIPAÇÃO',
    antecipacaoSetAt: parseBrOrIsoDate(`${todayKey} 19:15`).toISOString(),
    dockingTime: '',
    conferenceStatus: 'NÃO REALIZADA',
    typingStatus: 'NÃO REALIZADA',
    confrontationStatus: 'NÃO REALIZADA',
    comparativoStatus: 'NÃO REALIZADA',
    client: 'CGL',
    createdAt: `${todayIso} 19:15`,
    locomotives: [],
    wagons: [],
  };

  // TEG — Previsão 2: RUMO com comparativo feito (concluído / OK)
  const tegPrevRumoDoneWagons = buildDemoWagons({
    trainId: 'demo-train-teg-prev-rumo-2',
    count: 80,
    platePrefix: 'HPT',
    plateStartNum: 753200,
    commodity: 'SOJA',
    lots: [
      { untilIndex: 45, client: 'LDC', originName: 'RONDONOPOLIS' },
      { untilIndex: 80, client: 'CGL', originName: 'ALTO ARAGUAIA' },
    ],
    departedCount: 0,
    dischargeDateIso: todayIso,
  });

  const tegPrevRumoDone: TrainForecast = {
    id: 'demo-train-teg-prev-rumo-2',
    trainCode: 'I66',
    railroad: 'RUMO',
    eta: `${todayIso} 20:10`,
    terminalId: 'term-teg',
    terminalUnit: 'TEG',
    terminalName: 'Terminal Exportador de Grãos',
    commodity: 'SOJA',
    wagonsCount: 80,
    estimatedTonnageTn: 8000,
    origin: 'RONDONOPOLIS',
    docStatus: 'OK_DOCUMENTACAO',
    listStatus: 'OK_LISTAGEM',
    trainStatus: 'EM_PATIO',
    shiftDocArrivalTime: `${todayKey} 15:40`,
    shiftDocStatus: 'ANTECIPAÇÃO',
    antecipacaoSetAt: parseBrOrIsoDate(`${todayKey} 15:40`).toISOString(),
    dockingTime: '',
    conferenceStatus: 'REALIZADA',
    typingStatus: 'REALIZADA',
    confrontationStatus: 'NÃO REALIZADA',
    comparativoStatus: 'REALIZADA',
    client: 'LDC/CGL',
    createdAt: `${todayIso} 15:40`,
    locomotives: [],
    wagons: tegPrevRumoDoneWagons,
  };

  // TEG — Previsão 3: RUMO sem comparativo formalizado
  const tegPrevRumoNoComp: TrainForecast = {
    id: 'demo-train-teg-prev-rumo-3',
    trainCode: 'R80',
    railroad: 'RUMO',
    eta: `${todayIso} 23:20`,
    terminalId: 'term-teg',
    terminalUnit: 'TEG',
    terminalName: 'Terminal Exportador de Grãos',
    commodity: 'SOJA',
    wagonsCount: 80,
    estimatedTonnageTn: 8000,
    origin: 'RIO VERDE',
    docStatus: 'PENDENTE',
    listStatus: 'PENDENTE',
    trainStatus: 'EM_VIAGEM',
    shiftDocArrivalTime: `${todayKey} 19:45`,
    shiftDocStatus: 'S/DOC',
    dockingTime: '',
    conferenceStatus: 'NÃO REALIZADA',
    typingStatus: 'NÃO REALIZADA',
    confrontationStatus: 'NÃO REALIZADA',
    comparativoStatus: 'NÃO REALIZADA',
    client: 'CGL',
    createdAt: `${todayIso} 19:45`,
    locomotives: [],
    wagons: [],
  };

  // TEAG — Previsão 1: RUMO com comparativo concluído (OK)
  const teagPrevRumoDoneWagons = buildDemoWagons({
    trainId: 'demo-train-teag-prev-rumo-1',
    count: 60,
    platePrefix: 'HFE',
    plateStartNum: 612400,
    commodity: 'AÇÚCAR',
    lots: [
      { untilIndex: 35, client: 'RAIZEN', originName: 'ITIRAPINA' },
      { untilIndex: 60, client: 'SUISSE', originName: 'PRADOPOLIS' },
    ],
    departedCount: 0,
    dischargeDateIso: todayIso,
  });

  const teagPrevRumoDone: TrainForecast = {
    id: 'demo-train-teag-prev-rumo-1',
    trainCode: 'I10',
    railroad: 'RUMO',
    eta: `${todayIso} 21:00`,
    terminalId: 'term-teag',
    terminalUnit: 'TEAG',
    terminalName: 'Terminal Exportador de Açúcar',
    commodity: 'AÇÚCAR',
    wagonsCount: 60,
    estimatedTonnageTn: 6000,
    origin: 'ITIRAPINA',
    docStatus: 'OK_DOCUMENTACAO',
    listStatus: 'OK_LISTAGEM',
    trainStatus: 'EM_PATIO',
    shiftDocArrivalTime: `${todayKey} 16:20`,
    shiftDocStatus: 'ANTECIPAÇÃO',
    antecipacaoSetAt: parseBrOrIsoDate(`${todayKey} 16:20`).toISOString(),
    dockingTime: '',
    conferenceStatus: 'REALIZADA',
    typingStatus: 'REALIZADA',
    confrontationStatus: 'NÃO REALIZADA',
    comparativoStatus: 'REALIZADA',
    client: 'RAIZEN/SUISSE',
    createdAt: `${todayIso} 16:20`,
    locomotives: [],
    wagons: teagPrevRumoDoneWagons,
  };

  // TEAG — Previsão 2: MRS com comparativo pendente
  const teagPrevMrsPending: TrainForecast = {
    id: 'demo-train-teag-prev-mrs-2',
    trainCode: 'M88',
    railroad: 'MRS',
    eta: `${todayIso} 22:45`,
    terminalId: 'term-teag',
    terminalUnit: 'TEAG',
    terminalName: 'Terminal Exportador de Açúcar',
    commodity: 'AÇÚCAR',
    wagonsCount: 50,
    estimatedTonnageTn: 5000,
    origin: 'PRADOPOLIS',
    docStatus: 'PENDENTE',
    listStatus: 'PENDENTE',
    trainStatus: 'EM_VIAGEM',
    shiftDocArrivalTime: `${todayKey} 19:30`,
    shiftDocStatus: 'ANTECIPAÇÃO',
    antecipacaoSetAt: parseBrOrIsoDate(`${todayKey} 19:30`).toISOString(),
    dockingTime: '',
    conferenceStatus: 'NÃO REALIZADA',
    typingStatus: 'NÃO REALIZADA',
    confrontationStatus: 'NÃO REALIZADA',
    comparativoStatus: 'NÃO REALIZADA',
    client: 'LDC',
    createdAt: `${todayIso} 19:30`,
    locomotives: [],
    wagons: [],
  };

  // TEAG — ÚNICO TREM EM DESCARGA (ACEITE), com 24 de 60 vagões já marcados como SAÍDA
  const teagActiveDischargeWagons = buildDemoWagons({
    trainId: 'demo-train-teag-descarga-1',
    count: 60,
    platePrefix: 'HFE',
    plateStartNum: 610800,
    commodity: 'AÇÚCAR',
    lots: [
      { untilIndex: 30, client: 'SUISSE', originName: 'PRADOPOLIS' },
      { untilIndex: 60, client: 'RAIZEN', originName: 'ITIRAPINA' },
    ],
    departedCount: 24,
    weighedPendingCount: 6,
    dischargeDateIso: todayIso,
  });

  const teagActiveDischarge: TrainForecast = {
    id: 'demo-train-teag-descarga-1',
    trainCode: 'I84',
    railroad: 'RUMO',
    eta: `${todayIso} 16:40`,
    terminalId: 'term-teag',
    terminalUnit: 'TEAG',
    terminalName: 'Terminal Exportador de Açúcar',
    commodity: 'AÇÚCAR',
    wagonsCount: 60,
    estimatedTonnageTn: 6000,
    origin: 'PRADOPOLIS',
    docStatus: 'OK_DOCUMENTACAO',
    listStatus: 'OK_LISTAGEM',
    trainStatus: 'EM_DESCARGA',
    shiftDocArrivalTime: `${todayKey} 14:10`,
    shiftDocStatus: 'ACEITE',
    dockingTime: '16:40',
    acceptanceTime: '16:40',
    acceptanceDate: todayKey,
    conferenceStatus: 'REALIZADA',
    typingStatus: 'REALIZADA',
    confrontationStatus: 'REALIZADA',
    comparativoStatus: 'REALIZADA',
    client: 'SUISSE/RAIZEN',
    createdAt: `${todayIso} 14:10`,
    locomotives: [],
    wagons: teagActiveDischargeWagons,
  };

  // =========================================================================
  // 2. TRENS FINALIZADOS DO CICLO ATUAL (TURNOS 07x13 E 13x19 JÁ CONCLUÍDOS)
  // =========================================================================

  const todayDoneTegWagons = buildDemoWagons({
    trainId: 'demo-train-today-done-teg-1',
    count: 80,
    platePrefix: 'HPT',
    plateStartNum: 751100,
    commodity: 'SOJA',
    lots: [{ untilIndex: 80, client: 'CGL', originName: 'RONDONOPOLIS' }],
    departedCount: 80,
    dischargeDateIso: todayIso,
  });

  const todayDoneTeg: TrainForecast = {
    id: 'demo-train-today-done-teg-1',
    trainCode: 'Z790',
    railroad: 'RUMO',
    eta: `${todayIso} 08:15`,
    terminalId: 'term-teg',
    terminalUnit: 'TEG',
    terminalName: 'Terminal Exportador de Grãos',
    commodity: 'SOJA',
    wagonsCount: 80,
    estimatedTonnageTn: 8000,
    origin: 'RONDONOPOLIS',
    docStatus: 'OK_DOCUMENTACAO',
    listStatus: 'OK_LISTAGEM',
    trainStatus: 'CONCLUIDO',
    shiftDocArrivalTime: `${todayKey} 07:10`,
    shiftDocStatus: 'ACEITE',
    dockingTime: '08:15',
    acceptanceTime: '08:15',
    acceptanceDate: todayKey,
    conferenceStatus: 'REALIZADA',
    typingStatus: 'REALIZADA',
    confrontationStatus: 'REALIZADA',
    comparativoStatus: 'REALIZADA',
    client: 'CGL',
    createdAt: `${todayIso} 07:10`,
    locomotives: [],
    wagons: todayDoneTegWagons,
  };

  const todayDoneTeagWagons = buildDemoWagons({
    trainId: 'demo-train-today-done-teag-2',
    count: 50,
    platePrefix: 'HFD',
    plateStartNum: 518400,
    commodity: 'AÇÚCAR',
    lots: [{ untilIndex: 50, client: 'LDC', originName: 'VLI-UBERABA' }],
    departedCount: 50,
    dischargeDateIso: todayIso,
  });

  const todayDoneTeag: TrainForecast = {
    id: 'demo-train-today-done-teag-2',
    trainCode: 'V298',
    railroad: 'VLI',
    eta: `${todayIso} 11:20`,
    terminalId: 'term-teag',
    terminalUnit: 'TEAG',
    terminalName: 'Terminal Exportador de Açúcar',
    commodity: 'AÇÚCAR',
    wagonsCount: 50,
    estimatedTonnageTn: 5000,
    origin: 'VLI-UBERABA',
    docStatus: 'OK_DOCUMENTACAO',
    listStatus: 'OK_LISTAGEM',
    trainStatus: 'CONCLUIDO',
    shiftDocArrivalTime: `${todayKey} 09:50`,
    shiftDocStatus: 'ACEITE',
    dockingTime: '11:20',
    acceptanceTime: '11:20',
    acceptanceDate: todayKey,
    conferenceStatus: 'REALIZADA',
    typingStatus: 'REALIZADA',
    confrontationStatus: 'REALIZADA',
    comparativoStatus: 'REALIZADA',
    client: 'LDC',
    createdAt: `${todayIso} 09:50`,
    locomotives: [],
    wagons: todayDoneTeagWagons,
  };

  const todayDoneTeag2Wagons = buildDemoWagons({
    trainId: 'demo-train-today-done-teag-3',
    count: 60,
    platePrefix: 'HFE',
    plateStartNum: 614200,
    commodity: 'AÇÚCAR',
    lots: [
      { untilIndex: 35, client: 'RAIZEN', originName: 'ITIRAPINA' },
      { untilIndex: 60, client: 'SUISSE', originName: 'PRADOPOLIS' },
    ],
    departedCount: 60,
    dischargeDateIso: todayIso,
  });

  const todayDoneTeag2: TrainForecast = {
    id: 'demo-train-today-done-teag-3',
    trainCode: 'I52',
    railroad: 'RUMO',
    eta: `${todayIso} 13:45`,
    terminalId: 'term-teag',
    terminalUnit: 'TEAG',
    terminalName: 'Terminal Exportador de Açúcar',
    commodity: 'AÇÚCAR',
    wagonsCount: 60,
    estimatedTonnageTn: 6000,
    origin: 'ITIRAPINA',
    docStatus: 'OK_DOCUMENTACAO',
    listStatus: 'OK_LISTAGEM',
    trainStatus: 'CONCLUIDO',
    shiftDocArrivalTime: `${todayKey} 12:15`,
    shiftDocStatus: 'ACEITE',
    dockingTime: '13:45',
    acceptanceTime: '13:45',
    acceptanceDate: todayKey,
    conferenceStatus: 'REALIZADA',
    typingStatus: 'REALIZADA',
    confrontationStatus: 'REALIZADA',
    comparativoStatus: 'REALIZADA',
    client: 'RAIZEN/SUISSE',
    createdAt: `${todayIso} 12:15`,
    locomotives: [],
    wagons: todayDoneTeag2Wagons,
  };

  trains.push(
    teagActiveDischarge,
    tegPrevVliNoComp,
    tegPrevRumoDone,
    tegPrevRumoNoComp,
    teagPrevRumoDone,
    teagPrevMrsPending,
    todayDoneTeg,
    todayDoneTeag,
    todayDoneTeag2
  );

  // Lotes de aceite acumulados do ciclo atual
  const todayLots07x13: TrainAcceptanceLot[] = [
    ...buildAcceptanceLotsFromTrain(todayDoneTeg, todayKey, '08:15'),
    ...buildAcceptanceLotsFromTrain(todayDoneTeag, todayKey, '11:20'),
  ];
  const todayLots13x19: TrainAcceptanceLot[] = [
    ...todayLots07x13,
    ...buildAcceptanceLotsFromTrain(todayDoneTeag2, todayKey, '13:45'),
    ...buildAcceptanceLotsFromTrain(teagActiveDischarge, todayKey, '16:40'),
  ];

  const todayCleanDigits = todayKey.replace(/\D/g, '');

  // Ciclo Atual — Turno 07x13 (FINALIZADO)
  shiftReports.push({
    id: 'demo-rep-curr-07x13',
    reportNumber: `RT-${todayCleanDigits}-07x13-A`,
    date: todayKey,
    balancistaName: 'Daniel Florêncio',
    shiftHorario: '07x13',
    shiftLetter: 'A',
    terminalId: 'term-teg-teag',
    terminalName: 'Balança TEG / TEAG',
    wagonPositions: buildDemoWagonPositions(1),
    tegTrucks: { ecopatioWaiting: 28, ecopatioReleased: 42, externalYard: 11, inTerminal: 19 },
    teagTrucks: { ecopatioWaiting: 18, ecopatioReleased: 31, externalYard: 7, inTerminal: 14 },
    tegProduct: 'SOJA',
    teagProduct: 'AÇÚCAR',
    tegTrainProduct: 'SOJA',
    teagTrainProduct: 'AÇÚCAR',
    trucksEcopatioWaiting: 46,
    trucksEcopatioReleased: 73,
    trucksExternalYard: 18,
    trucksInTerminal: 33,
    railwayItems: [
      trainToShiftItem(todayDoneTeg, '07x13', 'ACEITE'),
      trainToShiftItem(todayDoneTeag, '07x13', 'ACEITE'),
    ],
    acceptanceLots: todayLots07x13,
    totalWagonsWeighed: 130,
    totalTonnageTn: 13000,
    occurrences:
      'Turno 07x13 concluído sem intercorrências. Descarga dos trens Z790 (TEG) e V298 (TEAG) realizada dentro da janela operacional.',
    isDraft: false,
    isFinalized: true,
    finalizedAt: `${todayIso} 13:05`,
    updatedAt: `${todayIso} 13:05`,
    createdAt: `${todayIso} 07:05`,
  });

  // Ciclo Atual — Turno 13x19 (FINALIZADO)
  shiftReports.push({
    id: 'demo-rep-curr-13x19',
    reportNumber: `RT-${todayCleanDigits}-13x19-B`,
    date: todayKey,
    balancistaName: 'Thayssa Castro',
    shiftHorario: '13x19',
    shiftLetter: 'B',
    terminalId: 'term-teg-teag',
    terminalName: 'Balança TEG / TEAG',
    wagonPositions: buildDemoWagonPositions(2),
    tegTrucks: { ecopatioWaiting: 34, ecopatioReleased: 39, externalYard: 9, inTerminal: 22 },
    teagTrucks: { ecopatioWaiting: 21, ecopatioReleased: 28, externalYard: 6, inTerminal: 16 },
    tegProduct: 'SOJA',
    teagProduct: 'AÇÚCAR',
    tegTrainProduct: 'SOJA',
    teagTrainProduct: 'AÇÚCAR',
    trucksEcopatioWaiting: 55,
    trucksEcopatioReleased: 67,
    trucksExternalYard: 15,
    trucksInTerminal: 38,
    railwayItems: [
      trainToShiftItem(tegPrevRumoDone, '13x19', 'ANTECIPAÇÃO'),
      trainToShiftItem(todayDoneTeag2, '13x19', 'ACEITE'),
      trainToShiftItem(teagActiveDischarge, '13x19', 'ACEITE'),
      trainToShiftItem(teagPrevRumoDone, '13x19', 'ANTECIPAÇÃO'),
    ],
    acceptanceLots: todayLots13x19,
    totalWagonsWeighed: 260,
    totalTonnageTn: 26000,
    occurrences:
      'Descarga concluída do trem I52 (TEAG) e registrado aceite do trem I84 no TEAG às 16:40 com descarga em ritmo normal. Comparativos dos trens previstos I66 (TEG) e I10 (TEAG) formalizados.',
    isDraft: false,
    isFinalized: true,
    finalizedAt: `${todayIso} 19:02`,
    updatedAt: `${todayIso} 19:02`,
    createdAt: `${todayIso} 13:10`,
  });

  // Ciclo Atual — Turno 19x01 (EM ABERTO / EM ANDAMENTO com todas as previsões + trem em descarga)
  shiftReports.push({
    id: 'demo-rep-curr-19x01',
    reportNumber: `RT-${todayCleanDigits}-19x01-C`,
    date: todayKey,
    balancistaName: 'Iasmin Goes',
    shiftHorario: '19x01',
    shiftLetter: 'C',
    terminalId: 'term-teg-teag',
    terminalName: 'Balança TEG / TEAG',
    wagonPositions: buildDemoWagonPositions(3),
    tegTrucks: { ecopatioWaiting: 25, ecopatioReleased: 36, externalYard: 8, inTerminal: 17 },
    teagTrucks: { ecopatioWaiting: 19, ecopatioReleased: 24, externalYard: 5, inTerminal: 15 },
    tegProduct: 'SOJA',
    teagProduct: 'AÇÚCAR',
    tegTrainProduct: 'SOJA',
    teagTrainProduct: 'AÇÚCAR',
    trucksEcopatioWaiting: 44,
    trucksEcopatioReleased: 60,
    trucksExternalYard: 13,
    trucksInTerminal: 32,
    railwayItems: [
      // 3 previsões TEG
      trainToShiftItem(tegPrevVliNoComp, '19x01', 'ANTECIPAÇÃO'),
      trainToShiftItem(tegPrevRumoDone, '19x01', 'ANTECIPAÇÃO'),
      trainToShiftItem(tegPrevRumoNoComp, '19x01', 'S/DOC'),
      // 1 trem em descarga TEAG + 2 previsões TEAG
      trainToShiftItem(teagActiveDischarge, '19x01', 'ACEITE'),
      trainToShiftItem(teagPrevRumoDone, '19x01', 'ANTECIPAÇÃO'),
      trainToShiftItem(teagPrevMrsPending, '19x01', 'ANTECIPAÇÃO'),
    ],
    acceptanceLots: todayLots13x19,
    totalWagonsWeighed: 410,
    totalTonnageTn: 41000,
    occurrences:
      'Descarga em andamento no TEAG (trem I84 — 24/60 vagões com saída). Aguardando documentação/formalização dos trens previstos U74, R80 (TEG) e M88 (TEAG).',
    isDraft: true,
    isFinalized: false,
    updatedAt: `${todayIso} 20:15`,
    createdAt: `${todayIso} 19:05`,
  });

  // =========================================================================
  // 3. CICLOS DIÁRIOS ANTERIORES TOTALMENTE FINALIZADOS (3 DIAS ANTERIORES)
  // =========================================================================

  const pastCycleConfigs: Array<{
    daysAgo: number;
    dateBR: string;
    tegTrain: {
      code: string;
      railroad: string;
      client: string;
      origin: string;
      wagonsCount: number;
      platePrefix: string;
      plateStartNum: number;
      acceptanceTime: string;
    };
    teagTrain: {
      code: string;
      railroad: string;
      client: string;
      origin: string;
      wagonsCount: number;
      platePrefix: string;
      plateStartNum: number;
      acceptanceTime: string;
    };
  }> = [
    {
      daysAgo: 1,
      dateBR: dayMinus1,
      tegTrain: {
        code: 'Z774',
        railroad: 'RUMO',
        client: 'LDC',
        origin: 'CHAPADAO DO SUL',
        wagonsCount: 80,
        platePrefix: 'HPT',
        plateStartNum: 749100,
        acceptanceTime: '09:30',
      },
      teagTrain: {
        code: 'K504',
        railroad: 'MRS',
        client: 'SUISSE',
        origin: 'PRADOPOLIS',
        wagonsCount: 55,
        platePrefix: 'HFE',
        plateStartNum: 608200,
        acceptanceTime: '15:10',
      },
    },
    {
      daysAgo: 2,
      dateBR: dayMinus2,
      tegTrain: {
        code: 'V285',
        railroad: 'VLI',
        client: 'CGL',
        origin: 'VLI-GUARA',
        wagonsCount: 70,
        platePrefix: 'HFD',
        plateStartNum: 514300,
        acceptanceTime: '10:05',
      },
      teagTrain: {
        code: 'A365',
        railroad: 'RUMO',
        client: 'RAIZEN',
        origin: 'ITIRAPINA',
        wagonsCount: 60,
        platePrefix: 'HFE',
        plateStartNum: 605100,
        acceptanceTime: '18:20',
      },
    },
    {
      daysAgo: 3,
      dateBR: dayMinus3,
      tegTrain: {
        code: 'Z741',
        railroad: 'RUMO',
        client: 'CGL',
        origin: 'ALTO TAQUARI',
        wagonsCount: 80,
        platePrefix: 'HPT',
        plateStartNum: 745600,
        acceptanceTime: '08:45',
      },
      teagTrain: {
        code: 'A348',
        railroad: 'RUMO',
        client: 'LDC',
        origin: 'LDC PEDERNEIRAS',
        wagonsCount: 60,
        platePrefix: 'HFE',
        plateStartNum: 602900,
        acceptanceTime: '20:15',
      },
    },
  ];

  const shiftSchedule: Array<{
    horario: ShiftHorario;
    letter: ShiftLetter;
    balancista: string;
    endHour: string;
  }> = [
    { horario: '07x13', letter: 'A', balancista: 'Daniel Florêncio', endHour: '13:02' },
    { horario: '13x19', letter: 'B', balancista: 'Thayssa Castro', endHour: '19:03' },
    { horario: '19x01', letter: 'C', balancista: 'Iasmin Goes', endHour: '01:04' },
    { horario: '01x07', letter: 'D', balancista: 'Giovanna Vieira', endHour: '06:58' },
  ];

  pastCycleConfigs.forEach((cfg) => {
    const iso = brDateToIsoDate(cfg.dateBR);
    const cleanDigits = cfg.dateBR.replace(/\D/g, '');

    const tegTrainId = `demo-train-past-d${cfg.daysAgo}-teg`;
    const teagTrainId = `demo-train-past-d${cfg.daysAgo}-teag`;

    const pastTegTrain: TrainForecast = {
      id: tegTrainId,
      trainCode: cfg.tegTrain.code,
      railroad: cfg.tegTrain.railroad,
      eta: `${iso} ${cfg.tegTrain.acceptanceTime}`,
      terminalId: 'term-teg',
      terminalUnit: 'TEG',
      terminalName: 'Terminal Exportador de Grãos',
      commodity: 'SOJA',
      wagonsCount: cfg.tegTrain.wagonsCount,
      estimatedTonnageTn: cfg.tegTrain.wagonsCount * 100,
      origin: cfg.tegTrain.origin,
      docStatus: 'OK_DOCUMENTACAO',
      listStatus: 'OK_LISTAGEM',
      trainStatus: 'CONCLUIDO',
      shiftDocArrivalTime: `${cfg.dateBR} 07:30`,
      shiftDocStatus: 'ACEITE',
      dockingTime: cfg.tegTrain.acceptanceTime,
      acceptanceTime: cfg.tegTrain.acceptanceTime,
      acceptanceDate: cfg.dateBR,
      conferenceStatus: 'REALIZADA',
      typingStatus: 'REALIZADA',
      confrontationStatus: 'REALIZADA',
      comparativoStatus: 'REALIZADA',
      client: cfg.tegTrain.client,
      createdAt: `${iso} 07:30`,
      locomotives: [],
      wagons: buildDemoWagons({
        trainId: tegTrainId,
        count: cfg.tegTrain.wagonsCount,
        platePrefix: cfg.tegTrain.platePrefix,
        plateStartNum: cfg.tegTrain.plateStartNum,
        commodity: 'SOJA',
        lots: [{ untilIndex: cfg.tegTrain.wagonsCount, client: cfg.tegTrain.client, originName: cfg.tegTrain.origin }],
        departedCount: cfg.tegTrain.wagonsCount,
        dischargeDateIso: iso,
      }),
    };

    const pastTeagTrain: TrainForecast = {
      id: teagTrainId,
      trainCode: cfg.teagTrain.code,
      railroad: cfg.teagTrain.railroad,
      eta: `${iso} ${cfg.teagTrain.acceptanceTime}`,
      terminalId: 'term-teag',
      terminalUnit: 'TEAG',
      terminalName: 'Terminal Exportador de Açúcar',
      commodity: 'AÇÚCAR',
      wagonsCount: cfg.teagTrain.wagonsCount,
      estimatedTonnageTn: cfg.teagTrain.wagonsCount * 100,
      origin: cfg.teagTrain.origin,
      docStatus: 'OK_DOCUMENTACAO',
      listStatus: 'OK_LISTAGEM',
      trainStatus: 'CONCLUIDO',
      shiftDocArrivalTime: `${cfg.dateBR} 12:40`,
      shiftDocStatus: 'ACEITE',
      dockingTime: cfg.teagTrain.acceptanceTime,
      acceptanceTime: cfg.teagTrain.acceptanceTime,
      acceptanceDate: cfg.dateBR,
      conferenceStatus: 'REALIZADA',
      typingStatus: 'REALIZADA',
      confrontationStatus: 'REALIZADA',
      comparativoStatus: 'REALIZADA',
      client: cfg.teagTrain.client,
      createdAt: `${iso} 12:40`,
      locomotives: [],
      wagons: buildDemoWagons({
        trainId: teagTrainId,
        count: cfg.teagTrain.wagonsCount,
        platePrefix: cfg.teagTrain.platePrefix,
        plateStartNum: cfg.teagTrain.plateStartNum,
        commodity: 'AÇÚCAR',
        lots: [{ untilIndex: cfg.teagTrain.wagonsCount, client: cfg.teagTrain.client, originName: cfg.teagTrain.origin }],
        departedCount: cfg.teagTrain.wagonsCount,
        dischargeDateIso: iso,
      }),
    };

    const tegLots = buildAcceptanceLotsFromTrain(pastTegTrain, cfg.dateBR, cfg.tegTrain.acceptanceTime);
    const teagLots = buildAcceptanceLotsFromTrain(pastTeagTrain, cfg.dateBR, cfg.teagTrain.acceptanceTime);

    shiftSchedule.forEach((slot, sIdx) => {
      const includeTeagAceite = sIdx >= 1;
      const lots = includeTeagAceite ? [...tegLots, ...teagLots] : [...tegLots];
      const items: RailwayShiftTrainItem[] = [
        trainToShiftItem(pastTegTrain, `d${cfg.daysAgo}-${slot.horario}`, 'ACEITE'),
        trainToShiftItem(
          pastTeagTrain,
          `d${cfg.daysAgo}-${slot.horario}`,
          includeTeagAceite ? 'ACEITE' : 'ANTECIPAÇÃO'
        ),
      ];
      const totalW = items.reduce((acc, it) => acc + Number(it.wagonsCount || 0), 0);

      shiftReports.push({
        id: `demo-rep-d${cfg.daysAgo}-${slot.horario}`,
        reportNumber: `RT-${cleanDigits}-${slot.horario}-${slot.letter}`,
        date: cfg.dateBR,
        balancistaName: slot.balancista,
        shiftHorario: slot.horario,
        shiftLetter: slot.letter,
        terminalId: 'term-teg-teag',
        terminalName: 'Balança TEG / TEAG',
        wagonPositions: buildDemoWagonPositions(cfg.daysAgo * 4 + sIdx),
        tegTrucks: {
          ecopatioWaiting: 22 + sIdx * 3,
          ecopatioReleased: 35 + cfg.daysAgo * 2,
          externalYard: 8 + sIdx,
          inTerminal: 16 + sIdx * 2,
        },
        teagTrucks: {
          ecopatioWaiting: 15 + sIdx * 2,
          ecopatioReleased: 26 + cfg.daysAgo,
          externalYard: 5 + sIdx,
          inTerminal: 12 + sIdx,
        },
        tegProduct: 'SOJA',
        teagProduct: 'AÇÚCAR',
        tegTrainProduct: 'SOJA',
        teagTrainProduct: 'AÇÚCAR',
        trucksEcopatioWaiting: 37 + sIdx * 5,
        trucksEcopatioReleased: 61 + cfg.daysAgo * 3,
        trucksExternalYard: 13 + sIdx * 2,
        trucksInTerminal: 28 + sIdx * 3,
        railwayItems: items,
        acceptanceLots: lots,
        deletedTrainCodes: [cfg.tegTrain.code, cfg.teagTrain.code],
        totalWagonsWeighed: totalW,
        totalTonnageTn: totalW * 100,
        occurrences:
          slot.horario === '01x07'
            ? `Fechamento do ciclo operacional ${cfg.dateBR} realizado sem pendências. Composições ${cfg.tegTrain.code} (TEG) e ${cfg.teagTrain.code} (TEAG) concluídas.`
            : `Operação regular no turno ${slot.horario} (${cfg.dateBR}). Pesagens rodoviárias e ferroviárias fluindo normalmente.`,
        isDraft: false,
        isFinalized: true,
        finalizedAt: `${iso} ${slot.endHour}`,
        updatedAt: `${iso} ${slot.endHour}`,
        createdAt: `${iso} ${slot.horario.slice(0, 2)}:05`,
      });
    });
  });

  const operationalCycles = [todayKey, dayMinus1, dayMinus2, dayMinus3];

  return {
    trains,
    shiftReports,
    operationalCycles,
  };
}

