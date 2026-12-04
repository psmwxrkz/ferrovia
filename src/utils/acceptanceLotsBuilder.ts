import { TerminalUnit, TrainAcceptanceLot, TrainForecast } from '../types';
import { getStoredCnpjOriginList, CnpjOriginItem } from './cnpjDataSource';
import {
  getCleanClientCode,
  getCleanOriginCity,
  getWagonOriginAnalysis,
  isWagonClientPending,
  isWagonOriginPending,
} from './wagonAnalysis';

const normalizeForMatch = (value: string): string => {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
};

const isPlaceholderOrigin = (raw?: string): boolean => {
  if (!raw) return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  const upper = trimmed.toUpperCase();
  if (
    upper.startsWith('PÁTIO ORIGEM') ||
    upper.startsWith('PATIO ORIGEM') ||
    upper.startsWith('PÁTIO MANOBRA') ||
    upper.startsWith('PATIO MANOBRA')
  ) {
    return true;
  }
  return isWagonOriginPending(trimmed);
};

const isPlaceholderClient = (raw?: string): boolean => {
  if (!raw) return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  const upper = trimmed.toUpperCase();
  if (upper === 'GERAL') return true;
  return isWagonClientPending(trimmed);
};

export const normalizeAcceptanceProduct = (
  commodity?: string,
  terminalUnit?: TerminalUnit
): string => {
  const upper = (commodity || '').trim().toUpperCase();
  if (upper.includes('MILHO')) return 'MILHO EM GRÃOS';
  if (upper.includes('AÇÚCAR') || upper.includes('ACUCAR') || upper.includes('VHP')) {
    return 'AÇÚCAR VHP';
  }
  if (upper.includes('SOJA')) return 'SOJA EM GRÃOS';
  if (upper && !upper.includes('GRANEL AGRÍCOLA')) return upper;
  return terminalUnit === 'TEAG' ? 'AÇÚCAR VHP' : 'SOJA EM GRÃOS';
};

export const resolveOriginAndCnpj = (
  rawOrigin?: string,
  railroad?: string,
  client?: string
): { originName: string; cnpjTransbordo: string } => {
  if (isPlaceholderOrigin(rawOrigin)) {
    return { originName: '', cnpjTransbordo: '' };
  }

  const rawTrimmed = (rawOrigin || '').trim().toUpperCase();
  const cleanCity = (getCleanOriginCity(rawTrimmed) || rawTrimmed).trim().toUpperCase();
  if (isPlaceholderOrigin(cleanCity)) {
    return { originName: '', cnpjTransbordo: '' };
  }

  const list: CnpjOriginItem[] = getStoredCnpjOriginList();
  const normRaw = normalizeForMatch(rawTrimmed);
  const normCity = normalizeForMatch(cleanCity);
  const normRailroad = normalizeForMatch(railroad || '');
  const normClient = normalizeForMatch(client || '');

  // 1. Exact normalized match on rawOrigin or cleanCity
  const exactMatch = list.find((item) => {
    const normItem = normalizeForMatch(item.originName);
    return normItem === normRaw || normItem === normCity;
  });
  if (exactMatch) {
    return { originName: exactMatch.originName, cnpjTransbordo: exactMatch.cnpj };
  }

  // 2. Match combining railroad + city or client + city (e.g. "RUMO RONDONOPOLIS" / "CGL ALTO ARAGUAIA")
  const combinedMatch = list.find((item) => {
    const normItem = normalizeForMatch(item.originName);
    if (normRailroad && normItem === `${normRailroad} ${normCity}`) return true;
    if (normClient && normItem === `${normClient} ${normCity}`) return true;
    return false;
  });
  if (combinedMatch) {
    return { originName: combinedMatch.originName, cnpjTransbordo: combinedMatch.cnpj };
  }

  // 3. Match where origin ends with city and starts with railroad or client
  if (normCity.length >= 4) {
    const prefixCityMatch = list.find((item) => {
      const normItem = normalizeForMatch(item.originName);
      const hasCity = normItem.endsWith(normCity) || normItem.includes(normCity);
      if (!hasCity) return false;
      if (normRailroad && normItem.startsWith(normRailroad)) return true;
      if (normClient && normItem.startsWith(normClient)) return true;
      return false;
    });
    if (prefixCityMatch) {
      return { originName: prefixCityMatch.originName, cnpjTransbordo: prefixCityMatch.cnpj };
    }

    // 4. Fallback: city match in known CNPJ list (preferring first match if all matches share the city)
    const cityMatches = list.filter((item) => normalizeForMatch(item.originName).includes(normCity));
    if (cityMatches.length > 0) {
      return { originName: cityMatches[0].originName, cnpjTransbordo: cityMatches[0].cnpj };
    }
  }

  return { originName: cleanCity, cnpjTransbordo: '' };
};

/**
 * Constrói os lotes iniciais do Detalhamento de Aceite diretamente a partir
 * dos dados do trem no Comparativo Digital (agrupando por Cliente e Origem/Transbordo).
 */
export const buildAcceptanceLotsFromTrain = (
  train: TrainForecast,
  acceptanceDate?: string,
  acceptanceTime?: string
): TrainAcceptanceLot[] => {
  const terminalUnit: TerminalUnit =
    train.terminalUnit || (train.terminalId === 'term-teag' ? 'TEAG' : 'TEG');
  const trainCode = (train.trainCode || '').trim().toUpperCase();
  const dateStr =
    (acceptanceDate || train.acceptanceDate || '').trim() ||
    new Date().toLocaleDateString('pt-BR');
  const timeStr = (acceptanceTime || train.acceptanceTime || train.dockingTime || '').trim();
  const railroad = (train.railroad || '').trim().toUpperCase();
  const baseProduct = normalizeAcceptanceProduct(train.commodity, terminalUnit);

  const wagons = train.wagons || [];
  if (wagons.length > 0) {
    const groups = new Map<
      string,
      {
        client: string;
        originName: string;
        cnpjTransbordo: string;
        product: string;
        wagonsCount: number;
        netWeightKg: number;
      }
    >();

    const fallbackTrainClient = !isPlaceholderClient(train.client)
      ? (getCleanClientCode(train.client) || train.client || '').trim().toUpperCase()
      : '';

    wagons.forEach((w) => {
      const analysis = getWagonOriginAnalysis(w.originName, w.client, train.railroad, train.client);

      const resolvedClient = !analysis.pendingClient
        ? (getCleanClientCode(w.client) || w.client || '').trim().toUpperCase()
        : fallbackTrainClient;

      const resolvedOriginRaw = !analysis.pendingOrigin
        ? (getCleanOriginCity(w.originName) || w.originName || '').trim().toUpperCase()
        : '';

      const { originName, cnpjTransbordo } = resolveOriginAndCnpj(
        resolvedOriginRaw,
        railroad,
        resolvedClient
      );

      const wagonProduct = w.commodity
        ? normalizeAcceptanceProduct(w.commodity, terminalUnit)
        : baseProduct;

      const groupKey = `${resolvedClient}||${originName}||${cnpjTransbordo}||${wagonProduct}`;
      const existing = groups.get(groupKey);

      const wagonNetKg =
        typeof w.netWeightKg === 'number' && w.netWeightKg > 0
          ? w.netWeightKg
          : typeof w.grossOriginWeightKg === 'number' &&
              typeof w.tareOriginKg === 'number' &&
              w.grossOriginWeightKg > w.tareOriginKg
            ? w.grossOriginWeightKg - w.tareOriginKg
            : 0;

      if (existing) {
        existing.wagonsCount += 1;
        existing.netWeightKg += wagonNetKg;
      } else {
        groups.set(groupKey, {
          client: resolvedClient,
          originName,
          cnpjTransbordo,
          product: wagonProduct,
          wagonsCount: 1,
          netWeightKg: wagonNetKg,
        });
      }
    });

    if (groups.size > 0) {
      return Array.from(groups.values()).map((grp, idx) => ({
        id: `lot-comp-${train.id}-${idx + 1}`,
        terminalUnit,
        trainCode,
        date: dateStr,
        acceptanceTime: timeStr,
        product: grp.product,
        railroad,
        client: grp.client,
        wagonsCount: grp.wagonsCount,
        originName: grp.originName,
        cnpjTransbordo: grp.cnpjTransbordo,
        transshipmentTerminal: '',
        ...(grp.netWeightKg > 0
          ? { netWeightTn: Number((grp.netWeightKg / 1000).toFixed(3)) }
          : {}),
      }));
    }
  }

  // Fallback quando o Comparativo ainda não possui vagões lançados
  const fallbackClient = !isPlaceholderClient(train.client)
    ? (getCleanClientCode(train.client) || train.client || '').trim().toUpperCase()
    : '';
  const { originName, cnpjTransbordo } = resolveOriginAndCnpj(
    train.origin,
    railroad,
    fallbackClient
  );

  return [
    {
      id: `lot-acc-${train.id}`,
      terminalUnit,
      trainCode,
      date: dateStr,
      acceptanceTime: timeStr,
      product: baseProduct,
      railroad,
      client: fallbackClient,
      wagonsCount: train.wagonsCount || 0,
      originName,
      cnpjTransbordo,
      transshipmentTerminal: '',
    },
  ];
};
