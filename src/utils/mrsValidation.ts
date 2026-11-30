// Utility for validating MRS Athus spreadsheets attached during formalization of comparative

export interface MrsValidationIssue {
  excelRow: number; // 1-based row number in Excel (e.g. Row 2, Row 3...)
  column: 'F' | 'H' | 'I';
  columnLetter: string;
  columnName: string;
  wagonIdentifier: string;
  foundValue: string;
  errorType: 'PREFIX_PRESENT' | 'INVALID_LENGTH' | 'EMPTY_FIELD' | 'INVALID_WEIGHT' | 'NON_NUMERIC';
  message: string;
}

export interface MrsValidationSummary {
  isValid: boolean;
  totalWagonRows: number;
  validWagonRows: number;
  colFValidCount: number;
  colFErrorsCount: number;
  colHValidCount: number;
  colHErrorsCount: number;
  colIValidCount: number;
  colIErrorsCount: number;
  issues: MrsValidationIssue[];
  issuesByRow: Record<number, MrsValidationIssue[]>;
}

// Helper to normalize MRS weights (converts commas, handles tons or kg)
export function parseMRSWeightKg(val: any): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;

  if (typeof val === 'number') {
    if (isNaN(val) || val <= 0) return undefined;
    if (val < 500) {
      return Math.round(val * 1000);
    }
    return Math.round(val);
  }

  let str = String(val).trim().replace(/\s+/g, '');
  if (!str) return undefined;

  // Remove currency / letters like kg, t
  str = str.replace(/[a-zA-Z]/g, '').trim();
  if (!str) return undefined;

  // If string contains comma, e.g. "127,44" or "28,4"
  if (str.includes(',')) {
    const normalized = str.replace(',', '.');
    const parsed = parseFloat(normalized);
    if (!isNaN(parsed) && parsed > 0) {
      if (parsed < 500) {
        return Math.round(parsed * 1000);
      }
      return Math.round(parsed);
    }
  }

  // If formatted like 127.44
  if (str.includes('.')) {
    const parsed = parseFloat(str);
    if (!isNaN(parsed) && parsed > 0) {
      if (parsed < 500) {
        return Math.round(parsed * 1000);
      }
      return Math.round(parsed);
    }
  }

  const clean = str.replace(/[^0-9]/g, '');
  if (!clean) return undefined;
  const num = parseInt(clean, 10);
  if (isNaN(num) || num <= 0) return undefined;
  if (num < 500) return num * 1000;
  return num;
}

/**
 * Validates the Athus MRS spreadsheet matrix according to operational requirements:
 * 1- Se realmente na coluna F (a partir da linha 2) possui apenas a numeração da placa do vagão (7 caracteres) sem o prefixo.
 * 2- Se a coluna H e I da coluna realmente tem dados imputados (pesos dos vagões).
 */
export function validateMRSSpreadsheet(matrix: any[][]): MrsValidationSummary {
  const issues: MrsValidationIssue[] = [];
  const issuesByRow: Record<number, MrsValidationIssue[]> = {};

  let totalWagonRows = 0;
  let validWagonRows = 0;
  let colFValidCount = 0;
  let colFErrorsCount = 0;
  let colHValidCount = 0;
  let colHErrorsCount = 0;
  let colIValidCount = 0;
  let colIErrorsCount = 0;

  if (!matrix || matrix.length <= 1) {
    return {
      isValid: false,
      totalWagonRows: 0,
      validWagonRows: 0,
      colFValidCount: 0,
      colFErrorsCount: 0,
      colHValidCount: 0,
      colHErrorsCount: 0,
      colIValidCount: 0,
      colIErrorsCount: 0,
      issues: [
        {
          excelRow: 1,
          column: 'F',
          columnLetter: 'F',
          columnName: 'Coluna F (Numeração)',
          wagonIdentifier: 'Planilha',
          foundValue: '(planilha vazia ou sem linhas)',
          errorType: 'EMPTY_FIELD',
          message: 'A planilha não possui linhas de dados a partir da linha 2.',
        },
      ],
      issuesByRow: {},
    };
  }

  // Row 1 is header (index 0). Wagon data starts at Row 2 (index 1).
  const startRowIndex = 1;

  for (let r = startRowIndex; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || row.length === 0) continue;

    // Check if entire row is empty
    const isRowEmpty = row.every((c) => c === null || c === undefined || String(c).trim() === '');
    if (isRowEmpty) continue;

    // Check if this row is a total/summary/subtotal row
    const rowConcat = row
      .map((c) => (c !== null && c !== undefined ? String(c).trim().toUpperCase() : ''))
      .join(' ');

    if (
      rowConcat.includes('TOTAL') ||
      rowConcat.includes('SUBTOTAL') ||
      rowConcat.includes('RESUMO GERAL') ||
      rowConcat.includes('RELATÓRIO') ||
      rowConcat.includes('RELATORIO') ||
      rowConcat.includes('MÉDIA') ||
      rowConcat.includes('MEDIA')
    ) {
      continue;
    }

    // Col F: index 5 (Number)
    // Col G: index 6 (Prefix)
    // Col H: index 7 (Tare weight)
    // Col I: index 8 (Gross weight)
    const rawNum = row[5];
    const rawPrefix = row[6];
    const rawTare = row[7];
    const rawGross = row[8];

    // If all target columns (F, G, H, I) are completely empty, check if row has anything relevant
    if (
      (rawNum === null || rawNum === undefined || String(rawNum).trim() === '') &&
      (rawPrefix === null || rawPrefix === undefined || String(rawPrefix).trim() === '') &&
      (rawTare === null || rawTare === undefined || String(rawTare).trim() === '') &&
      (rawGross === null || rawGross === undefined || String(rawGross).trim() === '')
    ) {
      // Row has no wagon data at all (could be comments or empty trailing cells)
      continue;
    }

    totalWagonRows++;
    const excelRowNum = r + 1; // 1-based Excel row number (Row 2, Row 3...)
    const rowIssues: MrsValidationIssue[] = [];

    // Context identifier for user display
    const prefixDisplay = rawPrefix ? String(rawPrefix).trim().toUpperCase() : '';
    const numDisplay = rawNum ? String(rawNum).trim() : '';
    const wagonIdentifier = prefixDisplay && numDisplay
      ? `${prefixDisplay}-${numDisplay}`
      : numDisplay
      ? `Num: ${numDisplay}`
      : prefixDisplay
      ? `Pref: ${prefixDisplay}`
      : `Vagão linha ${excelRowNum}`;

    // =========================================================================
    // 1- Validação da Coluna F:
    // "Se realmente na coluna F (a partir da linha 2) possui apenas a numeração da placa do vagão (7 caracteres) sem o prefixo."
    // =========================================================================
    let isColFValid = true;

    if (rawNum === null || rawNum === undefined || String(rawNum).trim() === '') {
      isColFValid = false;
      const issue: MrsValidationIssue = {
        excelRow: excelRowNum,
        column: 'F',
        columnLetter: 'F',
        columnName: 'Coluna F (Numeração da Placa)',
        wagonIdentifier,
        foundValue: '(vazio)',
        errorType: 'EMPTY_FIELD',
        message: `Coluna F vazia na Linha ${excelRowNum}: a numeração da placa do vagão não foi informada.`,
      };
      issues.push(issue);
      rowIssues.push(issue);
    } else {
      const strVal = String(rawNum).trim();

      // Check if it contains letters (prefix in Col F)
      if (/[a-zA-Z]/.test(strVal)) {
        isColFValid = false;
        const issue: MrsValidationIssue = {
          excelRow: excelRowNum,
          column: 'F',
          columnLetter: 'F',
          columnName: 'Coluna F (Numeração da Placa)',
          wagonIdentifier,
          foundValue: strVal,
          errorType: 'PREFIX_PRESENT',
          message: `Coluna F contém prefixo ou letras ('${strVal}') na Linha ${excelRowNum}. A Coluna F deve conter APENAS a numeração de 7 caracteres sem o prefixo (o prefixo deve estar na Coluna G).`,
        };
        issues.push(issue);
        rowIssues.push(issue);
      }
      // Check if contains non-numeric characters (symbols, hyphens, slashes)
      else if (/[^0-9]/.test(strVal)) {
        isColFValid = false;
        const issue: MrsValidationIssue = {
          excelRow: excelRowNum,
          column: 'F',
          columnLetter: 'F',
          columnName: 'Coluna F (Numeração da Placa)',
          wagonIdentifier,
          foundValue: strVal,
          errorType: 'NON_NUMERIC',
          message: `Coluna F contém caracteres especiais ('${strVal}') na Linha ${excelRowNum}. Deve conter apenas os 7 dígitos numéricos da placa.`,
        };
        issues.push(issue);
        rowIssues.push(issue);
      }
      // Check if has exactly 7 characters
      else if (strVal.length !== 7) {
        isColFValid = false;
        const issue: MrsValidationIssue = {
          excelRow: excelRowNum,
          column: 'F',
          columnLetter: 'F',
          columnName: 'Coluna F (Numeração da Placa)',
          wagonIdentifier,
          foundValue: strVal,
          errorType: 'INVALID_LENGTH',
          message: `Coluna F possui ${strVal.length} dígitos ('${strVal}') na Linha ${excelRowNum}. A numeração da placa deve conter exatamente 7 caracteres${
            strVal.length === 6 ? ` (possível falta de zero à esquerda: '0${strVal}')` : ''
          }.`,
        };
        issues.push(issue);
        rowIssues.push(issue);
      }
    }

    if (isColFValid) {
      colFValidCount++;
    } else {
      colFErrorsCount++;
    }

    // =========================================================================
    // 2- Validação das Colunas H e I:
    // "Se a coluna H e I da coluna realmente tem dados imputados (pesos dos vagões)."
    // =========================================================================
    
    // Check Coluna H (Tara Origem)
    let isColHValid = true;
    const tareKg = parseMRSWeightKg(rawTare);

    if (rawTare === null || rawTare === undefined || String(rawTare).trim() === '') {
      isColHValid = false;
      const issue: MrsValidationIssue = {
        excelRow: excelRowNum,
        column: 'H',
        columnLetter: 'H',
        columnName: 'Coluna H (Tara do Vagão)',
        wagonIdentifier,
        foundValue: '(vazio)',
        errorType: 'EMPTY_FIELD',
        message: `Coluna H (Tara) vazia na Linha ${excelRowNum}: nenhum peso de tara foi imputado para este vagão.`,
      };
      issues.push(issue);
      rowIssues.push(issue);
    } else if (!tareKg || tareKg <= 0) {
      isColHValid = false;
      const issue: MrsValidationIssue = {
        excelRow: excelRowNum,
        column: 'H',
        columnLetter: 'H',
        columnName: 'Coluna H (Tara do Vagão)',
        wagonIdentifier,
        foundValue: String(rawTare).trim(),
        errorType: 'INVALID_WEIGHT',
        message: `Coluna H (Tara) sem peso imputado válido ('${String(rawTare).trim()}') na Linha ${excelRowNum}.`,
      };
      issues.push(issue);
      rowIssues.push(issue);
    }

    if (isColHValid) {
      colHValidCount++;
    } else {
      colHErrorsCount++;
    }

    // Check Coluna I (Peso Bruto Origem)
    let isColIValid = true;
    const grossKg = parseMRSWeightKg(rawGross);

    if (rawGross === null || rawGross === undefined || String(rawGross).trim() === '') {
      isColIValid = false;
      const issue: MrsValidationIssue = {
        excelRow: excelRowNum,
        column: 'I',
        columnLetter: 'I',
        columnName: 'Coluna I (Peso Bruto)',
        wagonIdentifier,
        foundValue: '(vazio)',
        errorType: 'EMPTY_FIELD',
        message: `Coluna I (Bruto) vazia na Linha ${excelRowNum}: nenhum peso bruto foi imputado para este vagão.`,
      };
      issues.push(issue);
      rowIssues.push(issue);
    } else if (!grossKg || grossKg <= 0) {
      isColIValid = false;
      const issue: MrsValidationIssue = {
        excelRow: excelRowNum,
        column: 'I',
        columnLetter: 'I',
        columnName: 'Coluna I (Peso Bruto)',
        wagonIdentifier,
        foundValue: String(rawGross).trim(),
        errorType: 'INVALID_WEIGHT',
        message: `Coluna I (Bruto) sem peso imputado válido ('${String(rawGross).trim()}') na Linha ${excelRowNum}.`,
      };
      issues.push(issue);
      rowIssues.push(issue);
    }

    if (isColIValid) {
      colIValidCount++;
    } else {
      colIErrorsCount++;
    }

    if (rowIssues.length > 0) {
      issuesByRow[excelRowNum] = rowIssues;
    } else {
      validWagonRows++;
    }
  }

  return {
    isValid: issues.length === 0 && totalWagonRows > 0,
    totalWagonRows,
    validWagonRows,
    colFValidCount,
    colFErrorsCount,
    colHValidCount,
    colHErrorsCount,
    colIValidCount,
    colIErrorsCount,
    issues,
    issuesByRow,
  };
}
