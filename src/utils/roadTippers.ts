import { RoadTipperItem, ShiftReport } from '../types';
import { compareShiftReportsChronologically } from './operationalDay';

export const DEFAULT_ROAD_TIPPERS: ReadonlyArray<{ id: string; name: string }> = [
  { id: 'tip-1', name: 'TOMBADOR 1' },
  { id: 'tip-2', name: 'TOMBADOR 2' },
  { id: 'tip-3', name: 'TOMBADOR 3' },
  { id: 'tip-4', name: 'TOMBADOR 4' },
  { id: 'tip-5', name: 'TOMBADOR 5' },
  { id: 'moega-1', name: 'MOEGA 1' },
  { id: 'moega-2', name: 'MOEGA 2' },
];

export function createDefaultRoadTippers(): RoadTipperItem[] {
  return DEFAULT_ROAD_TIPPERS.map((item) => ({
    id: item.id,
    name: item.name,
    lastTruckTime: '',
  }));
}

export function normalizeRoadTippers(items?: RoadTipperItem[] | null): RoadTipperItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    return createDefaultRoadTippers();
  }

  const sanitized = items
    .map((item, idx) => ({
      id: String(item?.id || `tipper-${idx + 1}`).trim() || `tipper-${idx + 1}`,
      name: String(item?.name || '').trim().toUpperCase(),
      lastTruckTime: String(item?.lastTruckTime || '').trim(),
    }))
    .filter((item) => item.name.length > 0);

  return sanitized.length > 0 ? sanitized : createDefaultRoadTippers();
}

/**
 * Herda a lista de tombadores/moegas configurada no relatório de turno mais recente
 * (mantendo eventuais inclusões/exclusões feitas por um supervisor), porém com os
 * horários zerados para preenchimento no novo turno.
 */
export function buildRoadTippersFromPreviousReport(reports: ShiftReport[]): RoadTipperItem[] {
  if (!Array.isArray(reports) || reports.length === 0) {
    return createDefaultRoadTippers();
  }

  const sortedNewestFirst = [...reports].sort((a, b) =>
    compareShiftReportsChronologically(b, a)
  );

  const latestWithTippers = sortedNewestFirst.find(
    (rep) => Array.isArray(rep.roadTippers) && rep.roadTippers.length > 0
  );

  if (!latestWithTippers || !latestWithTippers.roadTippers) {
    return createDefaultRoadTippers();
  }

  return normalizeRoadTippers(latestWithTippers.roadTippers).map((item) => ({
    id: item.id,
    name: item.name,
    lastTruckTime: '',
  }));
}
