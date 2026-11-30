import * as XLSX from 'xlsx';

export interface DynamicScaleRow {
  rowIndex: number;
  tipo: string; // Coluna C (ex: "VAGL", "LOC6L")
  rawPlate: string; // Coluna E (ex: "HPT-753688-7", "LOC-123456-7L")
  cleanPlate: string; // Sem traços e pontos (ex: "HPT7536887")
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
 * Ex: "HPT-753528-7" -> "HPT7535287"
 * Ex: "HPT 753528-7" -> "HPT7535287"
 */
export const normalizePlate = (plate: string | undefined | null): string => {
  if (!plate) return '';
  return String(plate)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
};

/**
 * Normaliza placa ignorando o dígito verificador final (caso uma planilha tenha e outra não tenha)
 * Ex: "HPT7535287" -> "HPT753528"
 */
export const normalizePlateBase = (plate: string | undefined | null): string => {
  const clean = normalizePlate(plate);
  if (!clean) return '';
  // Se termina com dígito verificador isolado (ex: HPT753528-7 -> 10 chars com 3 letras e 7 digitos)
  return clean;
};

/**
 * Extrai dados da planilha da Balança Dinâmica conforme as regras do usuário:
 * - Cabeçalho extenso até linha 9 (dados a partir da linha 10 - index 9 base-0)
 * - Coluna C (index 2): Tipo da ficha (LOC... ou VAG...)
 * - Coluna E (index 4): Placa do vagão/locomotiva (remover traços)
 * - Coluna W (index 22): Peso capturado na balança
 * - Ignora locomotivas (tipo começa com LOC ou placa começa com LOC)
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

  // Tenta encontrar a aba "SPF" como na print ou a primeira aba
  let targetSheetName = workbook.SheetNames[0];
  const spfSheet = workbook.SheetNames.find((s) => s.toUpperCase().includes('SPF'));
  if (spfSheet) {
    targetSheetName = spfSheet;
  }

  const worksheet = workbook.Sheets[targetSheetName];
  if (!worksheet) {
    return {
      totalRowsRead: 0,
      wagons: [],
      locomotivesIgnoredCount: 0,
      invalidWeightCount: 0,
      error: 'Não foi possível ler a planilha selecionada.',
    };
  }

  const rows: any[][] = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (!rows || rows.length < 10) {
    return {
      totalRowsRead: rows.length,
      wagons: [],
      locomotivesIgnoredCount: 0,
      invalidWeightCount: 0,
      error: 'A planilha da balança deve conter o cabeçalho e dados a partir da linha 10.',
    };
  }

  // Metadados do topo (Linha 1/2): Composição, datas
  let compositionTitle: string | undefined = undefined;
  let initialDate: string | undefined = undefined;
  let finalDate: string | undefined = undefined;

  if (rows[1]) {
    if (rows[1][0]) compositionTitle = String(rows[1][0]).trim();
    if (rows[1][2]) initialDate = String(rows[1][2]).trim();
    if (rows[1][4]) finalDate = String(rows[1][4]).trim();
  }

  const wagons: DynamicScaleRow[] = [];
  let locomotivesIgnoredCount = 0;
  let invalidWeightCount = 0;

  // Percorrer a partir da linha 10 (índice 9 base-0)
  for (let i = 9; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    // Coluna C: Tipo (índice 2)
    const tipoRaw = row[2] !== undefined && row[2] !== null ? String(row[2]).trim().toUpperCase() : '';

    // Coluna E: TAG / Placa (índice 4)
    const plateRaw = row[4] !== undefined && row[4] !== null ? String(row[4]).trim() : '';

    // Coluna W: Peso capturado (índice 22 no alfabeto: A=0, B=1, C=2, D=3, E=4, ..., W=22)
    const weightRaw = row[22];

    // Se não tiver nem placa nem peso, linha vazia ou rodapé
    if (!plateRaw && (weightRaw === undefined || weightRaw === '')) {
      continue;
    }

    const cleanPlate = normalizePlate(plateRaw);

    // Verificar se é locomotiva:
    // - Coluna C começa com "LOC"
    // - Ou placa começa com "LOC"
    // - Ou Coluna B (Vagão/Locomotiva) tem valor especial
    const isLocomotive =
      tipoRaw.startsWith('LOC') ||
      cleanPlate.startsWith('LOC') ||
      plateRaw.toUpperCase().includes('LOC-');

    if (isLocomotive) {
      locomotivesIgnoredCount++;
      continue;
    }

    // Se não for vagão e a placa for vazia, ignora
    if (!cleanPlate) {
      continue;
    }

    // Processar o peso da Coluna W
    let weightKg = 0;
    if (typeof weightRaw === 'number') {
      weightKg = Math.round(weightRaw);
    } else if (typeof weightRaw === 'string') {
      const cleanWeight = weightRaw.replace(/[^\d]/g, '');
      const parsedNum = parseInt(cleanWeight, 10);
      if (!isNaN(parsedNum)) {
        weightKg = parsedNum;
      }
    }

    if (weightKg <= 0) {
      invalidWeightCount++;
    }

    wagons.push({
      rowIndex: i + 1,
      tipo: tipoRaw,
      rawPlate: plateRaw,
      cleanPlate,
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
};
