import * as XLSX from 'xlsx';

export interface DynamicScaleRow {
  rowIndex: number;
  tipo: string; // Coluna C (ex: "VAGL", "LOC6L")
  rawPlate: string; // Coluna E (ex: "HPT-753688-7", "LOC-123456-7L")
  cleanPlate: string; // Sem traços e pontos (ex: "HPT7536887")
  plateWithoutCheckDigit: string; // Sem dígito verificador final (ex: "HPT753688")
  isLocomotive: boolean;
  capturedWeightKg: number; // Coluna W (ex: 129150)
}

export interface DynamicScaleParseResult {
  compositionTitle?: string;
  initialDate?: string;
  finalDate?: string;
  totalRowsRead: number;
  wagons: DynamicScaleRow[];
  locomotivesIgnoredCount: number;
  invalidWeightCount: number;
  error?: string;
}

/**
 * Normaliza placa para comparação robusta:
 * - Remove traços, pontos, barras e espaços
 * - Converte para maiúsculas
 * - Remove eventual sufixo de letra isolada após os dígitos (ex: "HPT-753688-7L" -> "HPT7536887")
 */
export const normalizePlate = (plate: string | undefined | null): string => {
  if (!plate) return '';
  const clean = String(plate)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!clean) return '';
  // Remove sufixo de 1 letra no final após dígitos (ex: "HPT7536887L" -> "HPT7536887")
  const trailingLetterStripped = clean.replace(/^([A-Z]{2,4}\d{5,8})[A-Z]$/, '$1');
  return trailingLetterStripped;
};

/**
 * Extrai a base da placa sem o dígito verificador final.
 * Trata tanto formato com hífen no penúltimo dígito ("HPT-753688-7" -> "HPT753688")
 * quanto formato contínuo ("HPT7536887" -> "HPT753688").
 */
export const normalizePlateBase = (plate: string | undefined | null): string => {
  if (!plate) return '';
  const rawUpper = String(plate).trim().toUpperCase();

  // Caso explícito com hífen/espaço antes do dígito verificador final (ex: "HPT-753688-7" ou "HPT-753688-7L")
  const hyphenCheckDigitMatch = /^([A-Z]{2,4}[-\s]*\d{4,7})[-\s]+(\d)[A-Z]?$/.exec(rawUpper);
  if (hyphenCheckDigitMatch) {
    return hyphenCheckDigitMatch[1].replace(/[^A-Z0-9]/g, '');
  }

  const clean = normalizePlate(rawUpper);
  if (!clean) return '';

  // Placa padrão brasileira: 2-4 letras + 7 dígitos (6 de série + 1 verificador) -> remove o último dígito
  const lettersAndDigits = /^([A-Z]{2,4})(\d{6,8})$/.exec(clean);
  if (lettersAndDigits && lettersAndDigits[2].length >= 7) {
    return `${lettersAndDigits[1]}${lettersAndDigits[2].slice(0, -1)}`;
  }

  // Placa apenas numérica com 7+ dígitos -> remove o último dígito verificador
  if (/^\d{7,9}$/.test(clean)) {
    return clean.slice(0, -1);
  }

  return clean;
};

/**
 * Gera chaves de correspondência em camadas de prioridade para cruzar placas da balança
 * com as placas do comparativo digital sem falsos positivos.
 */
export const getPlateMatchKeys = (rawPlate: string | undefined | null) => {
  const exact = normalizePlate(rawPlate);
  const base = normalizePlateBase(rawPlate);

  const exactDigits = exact.replace(/\D/g, '');
  const baseDigits = base.replace(/\D/g, '');

  const exactNoLeadingZeros = exact.replace(/^([A-Z]+)0+(\d+)$/, '$1$2');
  const baseNoLeadingZeros = base.replace(/^([A-Z]+)0+(\d+)$/, '$1$2');

  const digitsNoLeadingZeros = exactDigits.replace(/^0+/, '');
  const baseDigitsNoLeadingZeros = baseDigits.replace(/^0+/, '');

  return {
    exact,
    base,
    exactNoLeadingZeros,
    baseNoLeadingZeros,
    exactDigits,
    baseDigits,
    digitsNoLeadingZeros,
    baseDigitsNoLeadingZeros,
  };
};

/**
 * Converte valor da Coluna W (número ou texto formatado em kg ou toneladas) para kg inteiro.
 */
function parseScaleWeightKg(weightRaw: unknown): number {
  if (weightRaw === undefined || weightRaw === null || weightRaw === '') return 0;

  if (typeof weightRaw === 'number') {
    if (!Number.isFinite(weightRaw) || weightRaw <= 0) return 0;
    // Se vier em toneladas (ex: 129.15 t ou 24.5 t), converte para kg
    if (weightRaw < 500) {
      return Math.round(weightRaw * 1000);
    }
    return Math.round(weightRaw);
  }

  if (typeof weightRaw === 'string') {
    const cleaned = weightRaw
      .trim()
      .toLowerCase()
      .replace(/kg|tn|ton|t$/g, '')
      .replace(/\s+/g, '');

    if (!cleaned) return 0;

    let numericValue = NaN;

    if (cleaned.includes(',') && cleaned.includes('.')) {
      // Formato brasileiro "129.150,00" ou americano "129,150.00"
      const lastComma = cleaned.lastIndexOf(',');
      const lastDot = cleaned.lastIndexOf('.');
      if (lastComma > lastDot) {
        numericValue = parseFloat(cleaned.replace(/\./g, '').replace(',', '.'));
      } else {
        numericValue = parseFloat(cleaned.replace(/,/g, ''));
      }
    } else if (cleaned.includes(',')) {
      // "129,15" (decimal) ou "129,150" (milhar se 3 dígitos exatos após vírgula e parte inteira <= 3 dígitos? cuidado: 129,150 t == 129150 kg de qualquer forma!)
      const normalized = cleaned.replace(',', '.');
      numericValue = parseFloat(normalized);
    } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      // Separador de milhar com ponto: "129.150" -> 129150
      numericValue = parseFloat(cleaned.replace(/\./g, ''));
    } else {
      numericValue = parseFloat(cleaned.replace(/[^\d.]/g, ''));
    }

    if (!Number.isFinite(numericValue) || numericValue <= 0) return 0;
    if (numericValue < 500) {
      return Math.round(numericValue * 1000);
    }
    return Math.round(numericValue);
  }

  return 0;
}

function formatMetaCell(val: unknown): string | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  if (val instanceof Date && !isNaN(val.getTime())) {
    const dd = String(val.getDate()).padStart(2, '0');
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const yyyy = val.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  const s = String(val).trim();
  return s || undefined;
}

const HEADER_OR_SUMMARY_RE =
  /^(TAG|PLACA|VAG[AÃ]O|VAGOES|VAG[ÕO]ES|IDENTIFICA[ÇC][ÃA]O|TOTAL|SUBTOTAL|SOMA|M[ÉE]DIA|DATA|HORA|COMPOSI[ÇC][ÃA]O|PESO|EQUIPAMENTO|N[º°]?|SEQ)$/i;

const DATE_OR_TIME_STRING_RE =
  /^(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|\d{4}[\/.-]\d{1,2}[\/.-]\d{1,2}|\d{1,2}:\d{2}(:\d{2})?)/;

function parseWorksheetRows(worksheet: XLSX.WorkSheet): DynamicScaleParseResult {
  // IMPORTANTE: blankrows: true preserva a numeração real das linhas do Excel,
  // evitando deslocamentos de índice que faziam os 2 primeiros vagões serem pulados.
  const rows: any[][] = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: '',
    blankrows: true,
  });

  if (!rows || rows.length === 0) {
    return {
      totalRowsRead: 0,
      wagons: [],
      locomotivesIgnoredCount: 0,
      invalidWeightCount: 0,
    };
  }

  // Metadados do topo (busca nas primeiras linhas)
  let compositionTitle: string | undefined = undefined;
  let initialDate: string | undefined = undefined;
  let finalDate: string | undefined = undefined;

  if (rows[1]) {
    compositionTitle = formatMetaCell(rows[1][0]);
    initialDate = formatMetaCell(rows[1][2]);
    finalDate = formatMetaCell(rows[1][4]);
  }

  const wagons: DynamicScaleRow[] = [];
  let locomotivesIgnoredCount = 0;
  let invalidWeightCount = 0;

  // Percorre TODAS as linhas da planilha (sem índice fixo de início) validando Coluna E (placa) e Coluna W (peso)
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    // Coluna C: Tipo (índice 2)
    const tipoRaw =
      row[2] !== undefined && row[2] !== null && !(row[2] instanceof Date)
        ? String(row[2]).trim().toUpperCase()
        : '';

    // Coluna E: TAG / Placa (índice 4)
    const rawColE = row[4];
    if (rawColE === undefined || rawColE === null || rawColE === '' || rawColE instanceof Date) {
      continue;
    }
    const plateRaw = String(rawColE).trim();
    if (!plateRaw) continue;

    // Ignora cabeçalhos, linhas de resumo e datas/horários que possam aparecer na Coluna E (ex: Data Final no cabeçalho)
    if (HEADER_OR_SUMMARY_RE.test(plateRaw) || DATE_OR_TIME_STRING_RE.test(plateRaw)) {
      continue;
    }

    const cleanPlate = normalizePlate(plateRaw);
    if (!cleanPlate) continue;

    // Verificar se é locomotiva:
    const isLocomotive =
      tipoRaw.startsWith('LOC') ||
      cleanPlate.startsWith('LOC') ||
      plateRaw.toUpperCase().includes('LOC-');

    if (isLocomotive) {
      locomotivesIgnoredCount++;
      continue;
    }

    // Coluna W: Peso capturado (índice 22: A=0, ..., E=4, ..., W=22)
    const weightRaw = row[22];
    const weightKg = parseScaleWeightKg(weightRaw);

    const digitsCount = cleanPlate.replace(/\D/g, '').length;
    const isExplicitWagonRow = tipoRaw.startsWith('VAG');

    // Uma placa válida de vagão possui pelo menos 4 dígitos e comprimento alfanumérico entre 5 e 16 caracteres
    const looksLikePlate =
      digitsCount >= 4 && cleanPlate.length >= 5 && cleanPlate.length <= 16;

    if (!isExplicitWagonRow && !looksLikePlate) {
      continue;
    }

    // Se não é explicitamente marcado como VAG na coluna C e não tem peso válido na coluna W,
    // provavelmente é uma linha de metadado/cabeçalho (ex: código de composição no topo)
    if (!isExplicitWagonRow && weightKg <= 0) {
      continue;
    }

    if (weightKg <= 0) {
      invalidWeightCount++;
    }

    wagons.push({
      rowIndex: i + 1,
      tipo: tipoRaw,
      rawPlate: plateRaw,
      cleanPlate,
      plateWithoutCheckDigit: normalizePlateBase(plateRaw),
      isLocomotive: false,
      capturedWeightKg: weightKg,
    });
  }

  return {
    compositionTitle,
    initialDate,
    finalDate,
    totalRowsRead: rows.length,
    wagons,
    locomotivesIgnoredCount,
    invalidWeightCount,
  };
}

/**
 * Extrai dados da planilha da Balança Dinâmica:
 * - Coluna C (index 2): Tipo da ficha (LOC... ou VAG...)
 * - Coluna E (index 4): Placa do vagão/locomotiva (com traços entre prefixo/numeração e antes do último dígito)
 * - Coluna W (index 22): Peso capturado na balança (linha correspondente à placa na coluna E)
 * - Ignora locomotivas e linhas de cabeçalho/resumo automaticamente, sem pular os primeiros vagões
 */
export const parseBalancaDinamicaFile = async (
  file: File
): Promise<DynamicScaleParseResult> => {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    return {
      totalRowsRead: 0,
      wagons: [],
      locomotivesIgnoredCount: 0,
      invalidWeightCount: 0,
      error: 'O arquivo não contém nenhuma planilha válida.',
    };
  }

  // Prioriza a aba "SPF", mas se não encontrar vagões nela, tenta as demais abas da pasta de trabalho
  const spfSheet = workbook.SheetNames.find((s) => s.toUpperCase().includes('SPF'));
  const orderedSheetNames = spfSheet
    ? [spfSheet, ...workbook.SheetNames.filter((s) => s !== spfSheet)]
    : [...workbook.SheetNames];

  let bestResult: DynamicScaleParseResult | null = null;

  for (const sheetName of orderedSheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) continue;
    const parsed = parseWorksheetRows(worksheet);
    if (parsed.wagons.length > 0) {
      return parsed;
    }
    if (!bestResult) {
      bestResult = parsed;
    }
  }

  if (bestResult) {
    return {
      ...bestResult,
      error:
        bestResult.wagons.length === 0
          ? 'Nenhum vagão com placa (Coluna E) e peso (Coluna W) foi identificado na planilha.'
          : undefined,
    };
  }

  return {
    totalRowsRead: 0,
    wagons: [],
    locomotivesIgnoredCount: 0,
    invalidWeightCount: 0,
    error: 'Não foi possível ler a planilha selecionada.',
  };
};
