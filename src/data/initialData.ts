import { TrainForecast, ShiftReport, Terminal } from '../types';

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

export function getInitialTrains(): TrainForecast[] {
  return [];
}

export function getInitialShiftReports(): ShiftReport[] {
  return [];
}

export const INITIAL_TRAINS: TrainForecast[] = [];
export const INITIAL_SHIFT_REPORTS: ShiftReport[] = [];
