import { WagonItem } from '../types';

export const OPTION_CODE_MAP: Record<number, { label: string; textClass?: string; bgClass?: string }> = {
  1: { label: 'CARGA COMPLETA', textClass: 'text-slate-800' },
  2: { label: 'LIBERADO MOLHADO', textClass: 'text-slate-800' },
  3: { label: 'CARGA BAIXA', textClass: 'text-slate-800' },
  4: { label: 'FURTO', textClass: 'text-slate-800' },
  5: { label: 'VAZAMENTO', textClass: 'text-slate-800' },
  6: { label: 'VANDALISMO', textClass: 'text-slate-800' },
  7: { label: 'APARTADO', textClass: 'text-slate-800' },
  8: { label: 'CONDIÇÃO INSEGURA', textClass: 'text-slate-800' },
  9: { label: 'AGUARDANDO RETORNO', textClass: 'text-red-600 font-bold' },
  10: { label: 'SEM RETORNO', textClass: 'text-red-600 font-bold' },
  0: { label: 'NÃO HOUVE VISTORIA', textClass: 'text-blue-700 font-bold' },
};

export type WagonPendingAnalysis = {
  isPending: boolean;
  type: 'ANALISAR' | 'NONE';
  label: string;
  reason?: 'CLIENTE' | 'ORIGEM' | 'AMBOS';
  pendingClient?: boolean;
  pendingOrigin?: boolean;
  client?: string;
  originCity?: string;
};

export const isRecognizedClient = (raw?: string): boolean => {
  if (!raw) return false;
  const upper = raw.trim().toUpperCase();
  if (!upper || upper === 'ANALISAR' || upper === '(ANALISAR)' || upper === '-' || upper === '--') return false;
  return (
    upper === 'CGL' ||
    upper === 'LDC' ||
    upper === 'CGL/LDC' ||
    upper === 'LDC/CGL' ||
    upper.startsWith('CGL') ||
    upper.startsWith('LDC') ||
    upper.includes('CARGILL') ||
    upper.includes('LOUIS') ||
    upper.includes('DREYFUS') ||
    upper === 'ADM' ||
    upper === 'BUNGE' ||
    upper === 'AMAGGI' ||
    upper === 'COSAN' ||
    upper === 'ALVEAN' ||
    upper === 'COPERSUCAR' ||
    upper === 'RAIZEN' ||
    upper === 'RAÍZEN' ||
    upper === 'SUCDEN' ||
    upper === 'COFCO' ||
    upper === 'TEREOS' ||
    upper === 'BIOPAV' ||
    upper === 'SJC' ||
    upper === 'COOPERCARTO' ||
    upper === 'COPERCARTO' ||
    upper === 'CARAMURU' ||
    upper === 'VITERRA' ||
    upper === 'GAVILON'
  );
};

export const getCleanClientCode = (raw?: string): string => {
  if (!raw) return '';
  const upper = raw.trim().toUpperCase();
  if (upper === 'ANALISAR' || upper === '(ANALISAR)') return '(ANALISAR)';
  if (upper.includes('CGL') && upper.includes('LDC')) return 'CGL/LDC';
  if (upper.startsWith('CGL') || upper.includes('CARGILL')) return 'CGL';
  if (upper.startsWith('LDC') || upper.includes('DREYFUS') || upper.includes('LOUIS')) return 'LDC';
  if (upper === 'ADM') return 'ADM';
  if (upper === 'BUNGE') return 'BUNGE';
  if (upper === 'AMAGGI') return 'AMAGGI';
  if (upper === 'COSAN') return 'COSAN';
  if (upper === 'ALVEAN') return 'ALVEAN';
  if (upper === 'COPERSUCAR') return 'COPERSUCAR';
  if (upper === 'RAIZEN' || upper === 'RAÍZEN') return 'RAÍZEN';
  if (upper === 'SUCDEN') return 'SUCDEN';
  if (upper === 'COFCO') return 'COFCO';
  if (upper === 'TEREOS') return 'TEREOS';
  if (upper === 'BIOPAV') return 'BIOPAV';
  if (upper === 'SJC') return 'SJC';
  if (upper === 'COOPERCARTO' || upper === 'COPERCARTO') return 'COOPERCARTO';
  if (upper === 'CARAMURU') return 'CARAMURU';
  if (upper === 'VITERRA') return 'VITERRA';
  if (upper === 'GAVILON') return 'GAVILON';
  return upper;
};

export interface ParsedWagonOrigin {
  client: string;              // "CGL", "LDC", "CGL/LDC", "(ANALISAR)"
  originCity: string;          // "CHAPADAO DO SUL", "RONDONOPOLIS", etc.
  formattedOriginName: string; // Standardized: "[CLIENTE] [ORIGEM]"
  isClientRecognized: boolean; // true if client is a recognized company (not ANALISAR)
  isClientPending: boolean;    // true if client is (ANALISAR), ANALISAR or unknown
  isOriginPending: boolean;    // true if origin city is empty, ANALISAR or (ANALISAR)
  isPending: boolean;          // true if either client or origin is pending
  pendingReason?: 'CLIENTE' | 'ORIGEM' | 'AMBOS';
}

export const parseWagonOriginString = (
  originName?: string,
  wagonClient?: string,
  _trainClient?: string,
  _hasDivergentOriginsMRS?: boolean
): ParsedWagonOrigin => {
  const raw = (originName || '').trim();
  const upper = raw.toUpperCase();

  // Se o cliente do vagão foi informado (inclusive se foi limpo para "" pelo usuário):
  if (wagonClient !== undefined && wagonClient !== null) {
    const cleanClient = wagonClient.trim();
    const isClientPending = isWagonClientPending(cleanClient);
    const client = isClientPending
      ? (cleanClient || '(ANALISAR)')
      : (getCleanClientCode(cleanClient) || cleanClient);
    const isClientRecognized = !isClientPending;

    const cleanCity = getCleanOriginCity(raw).trim();
    const isOriginPending = isWagonOriginPending(cleanCity || raw);
    const originCity = cleanCity || (isOriginPending ? '' : raw);

    const isPending = isClientPending || isOriginPending;
    let pendingReason: 'CLIENTE' | 'ORIGEM' | 'AMBOS' | undefined = undefined;
    if (isClientPending && isOriginPending) {
      pendingReason = 'AMBOS';
    } else if (isClientPending) {
      pendingReason = 'CLIENTE';
    } else if (isOriginPending) {
      pendingReason = 'ORIGEM';
    }

    let formattedOriginName = '';
    if (!isClientPending && !isOriginPending) {
      formattedOriginName = `${client} ${originCity}`;
    } else if (!isClientPending && isOriginPending) {
      formattedOriginName = `${client} (ANALISAR)`;
    } else if (isClientPending && !isOriginPending) {
      formattedOriginName = `(ANALISAR) ${originCity}`;
    } else {
      formattedOriginName = '(ANALISAR)';
    }

    return {
      client,
      originCity,
      formattedOriginName,
      isClientRecognized,
      isClientPending,
      isOriginPending,
      isPending,
      pendingReason,
    };
  }

  // If empty or purely (ANALISAR) / ANALISAR
  if (!upper || upper === 'ANALISAR' || upper === '(ANALISAR)') {
    const knownClient = isRecognizedClient(wagonClient)
      ? getCleanClientCode(wagonClient)
      : '';

    const client = knownClient || '(ANALISAR)';
    const isClientRecognized = Boolean(knownClient);
    const isClientPending = !knownClient;
    const isOriginPending = true;

    return {
      client,
      originCity: '',
      formattedOriginName: isClientPending ? '(ANALISAR)' : `${client} (ANALISAR)`,
      isClientRecognized,
      isClientPending,
      isOriginPending,
      isPending: true,
      pendingReason: isClientPending ? 'AMBOS' : 'ORIGEM',
    };
  }

  // Split into first token and the remainder
  // The first token represents the abbreviated client
  const parts = upper.split(/\s+/);
  const firstToken = parts[0];

  let client = '';
  let originCity = '';
  let isClientRecognized = false;
  let isClientPending = false;

  if (firstToken === '(ANALISAR)' || firstToken === 'ANALISAR') {
    client = '(ANALISAR)';
    isClientPending = true;
    isClientRecognized = false;
    originCity = parts.slice(1).join(' ').trim();
  } else if (isRecognizedClient(firstToken)) {
    client = getCleanClientCode(firstToken);
    isClientRecognized = true;
    isClientPending = false;
    originCity = parts.slice(1).join(' ').trim();
  } else {
    // First token is not a recognized client (e.g. user typed "CHAPADAO DO SUL" or "RONDONOPOLIS")
    originCity = upper;
    if (isRecognizedClient(wagonClient)) {
      client = getCleanClientCode(wagonClient);
      isClientRecognized = true;
      isClientPending = false;
    } else {
      client = '';
      isClientRecognized = false;
      isClientPending = true;
    }
  }

  // Check Origin validity: origin is ONLY pending if city is empty or ANALISAR
  let isOriginPending = false;
  if (
    !originCity ||
    originCity === 'ANALISAR' ||
    originCity === '(ANALISAR)' ||
    originCity.endsWith('ANALISAR') ||
    originCity.endsWith('(ANALISAR)') ||
    originCity.replace(/[\s()]/g, '') === 'ANALISAR'
  ) {
    isOriginPending = true;
  }

  const isPending = isClientPending || isOriginPending;
  let pendingReason: 'CLIENTE' | 'ORIGEM' | 'AMBOS' | undefined = undefined;
  if (isClientPending && isOriginPending) {
    pendingReason = 'AMBOS';
  } else if (isClientPending) {
    pendingReason = 'CLIENTE';
  } else if (isOriginPending) {
    pendingReason = 'ORIGEM';
  }

  // Format as: [CLIENTE] [ORIGEM]
  let formattedOriginName = '';
  if (client && originCity && !isOriginPending) {
    formattedOriginName = client === '(ANALISAR)' ? `(ANALISAR) ${originCity}` : `${client} ${originCity}`;
  } else if (client && client !== '(ANALISAR)') {
    formattedOriginName = `${client} (ANALISAR)`;
  } else if (originCity && !isOriginPending) {
    formattedOriginName = originCity;
  } else {
    formattedOriginName = '(ANALISAR)';
  }

  return {
    client,
    originCity,
    formattedOriginName,
    isClientRecognized,
    isClientPending,
    isOriginPending,
    isPending,
    pendingReason,
  };
};

export const resolveWagonClientAndOrigin = (
  originName?: string,
  client?: string,
  _trainClient?: string
) => {
  const c = (client || '').trim();
  const o = (originName || '').trim();
  const cleanCity = getCleanOriginCity(o);

  // Se o cliente foi informado (inclusive vazio "" ao ser limpo), respeita estritamente:
  if (client !== undefined && client !== null) {
    return { client: c, origin: cleanCity || o };
  }

  // Fallback caso client não exista no objeto
  let resolvedClient = c;
  let resolvedOrigin = cleanCity || o;
  if (!resolvedClient && o.includes(' ')) {
    const parts = o.split(/\s+/);
    if (isRecognizedClient(parts[0])) {
      resolvedClient = getCleanClientCode(parts[0]);
      resolvedOrigin = parts.slice(1).join(' ').trim();
    }
  }

  return { client: resolvedClient, origin: resolvedOrigin };
};

export const getCleanOriginCity = (originName?: string): string => {
  if (!originName) return '';
  const trimmed = originName.trim();
  if (trimmed.includes(' ')) {
    const parts = trimmed.split(/\s+/);
    if (isRecognizedClient(parts[0]) || parts[0].toUpperCase() === 'ANALISAR' || parts[0].toUpperCase() === '(ANALISAR)') {
      return parts.slice(1).join(' ').trim();
    }
  }
  return trimmed;
};

export const isOriginCityReadOrValid = (originName?: string): boolean => {
  const parsed = parseWagonOriginString(originName);
  return !parsed.isOriginPending;
};

/**
 * Análise consolidada de pendência de Origem e Cliente por vagão:
 * - Pendência de Cliente se o cliente estiver vazio, (ANALISAR) ou não preenchido.
 * - Pendência de Origem se a cidade estiver vazia ou for (ANALISAR).
 */
export const isWagonClientPending = (client?: string): boolean => {
  if (!client) return true;
  const trimmed = client.trim();
  if (!trimmed) return true;
  const upper = trimmed.toUpperCase();
  if (upper === 'ANALISAR' || upper === '(ANALISAR)') return true;
  if (upper.replace(/[\s()]/g, '') === 'ANALISAR') return true;
  if (trimmed === '-' || trimmed === '--') return true;
  return false;
};

export const isWagonOriginPending = (originName?: string): boolean => {
  if (!originName) return true;
  const trimmed = originName.trim();
  if (!trimmed) return true;
  const upper = trimmed.toUpperCase();
  if (upper === 'ANALISAR' || upper === '(ANALISAR)') return true;
  if (upper.replace(/[\s()]/g, '') === 'ANALISAR') return true;
  if (trimmed === '-' || trimmed === '--') return true;
  const cleanCity = getCleanOriginCity(originName).trim();
  if (!cleanCity) return true;
  const cityUpper = cleanCity.toUpperCase();
  if (cityUpper === 'ANALISAR' || cityUpper === '(ANALISAR)') return true;
  if (cityUpper.replace(/[\s()]/g, '') === 'ANALISAR') return true;
  return false;
};

export const getWagonOriginAnalysis = (
  originName?: string,
  client?: string,
  _railroad?: string,
  _trainClient?: string,
  _hasDivergentOriginsMRS?: boolean
): WagonPendingAnalysis => {
  // REGRA DO USUÁRIO:
  // Se o cliente estiver vazio (em branco), (ANALISAR), ANALISAR, -, --
  // aciona imediatamente a pendência de cliente. A origem NUNCA mascara nem supre o cliente limpo.
  const isClientPending = isWagonClientPending(client);

  // Pendência de Origem: se cidade vazia (em branco), (ANALISAR), ANALISAR, -, --
  const cleanCity = getCleanOriginCity(originName).trim();
  const isOriginPending = isWagonOriginPending(cleanCity || originName);

  const isPending = isClientPending || isOriginPending;

  let reason: 'CLIENTE' | 'ORIGEM' | 'AMBOS' | undefined = undefined;
  if (isClientPending && isOriginPending) reason = 'AMBOS';
  else if (isClientPending) reason = 'CLIENTE';
  else if (isOriginPending) reason = 'ORIGEM';

  return {
    isPending,
    type: isPending ? 'ANALISAR' : 'NONE',
    label: isPending ? '(ANALISAR)' : '',
    reason,
    pendingClient: isClientPending,
    pendingOrigin: isOriginPending,
    client: client || '',
    originCity: cleanCity || originName || '',
  };
};

/**
 * Regra do Usuário:
 * O comparativo do trem SÓ fica 'OK' se:
 * 1. Possuir vagões imputados (wagons.length > 0).
 * 2. E NÃO houver NENHUMA pendência de ANALISAR nas colunas CLIENTE e ORIGEM/TRANSBORDO.
 * Qualquer linha em branco ou pendência de cliente ou origem mantém o comparativo como 'PENDENTE'.
 */
export function isTrainComparativoOk(train?: {
  wagons?: WagonItem[];
  comparativoStatus?: string;
  railroad?: string;
  client?: string;
} | null): boolean {
  if (!train || !train.wagons || train.wagons.length === 0) {
    return false;
  }
  const hasPending = train.wagons.some((w) => {
    const analysis = getWagonOriginAnalysis(w.originName, w.client, train.railroad, train.client);
    return analysis.isPending;
  });
  return !hasPending;
}
