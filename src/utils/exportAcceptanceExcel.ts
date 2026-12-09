import ExcelJS from 'exceljs';
import { ShiftReport, TrainAcceptanceLot, TrainForecast } from '../types';
import { SHIFT_SEQUENCE } from './operationalDay';

/**
 * Extracts unique acceptance lots from a single shift report.
 */
export const getReportAcceptanceLots = (report: ShiftReport): TrainAcceptanceLot[] => {
  const directLots = report.acceptanceLots || [];
  const nestedLots = (report.railwayItems || []).flatMap((item) => item.acceptanceLots || []);
  const combined = [...directLots, ...nestedLots];
  const uniqueLots: TrainAcceptanceLot[] = [];
  const seenKeys = new Set<string>();

  for (const lot of combined) {
    const key =
      lot.id ||
      `${(lot.terminalUnit || 'TEG').toUpperCase()}|${(lot.trainCode || '').trim().toUpperCase()}|${(lot.client || '').trim().toUpperCase()}|${(lot.originName || '').trim().toUpperCase()}|${lot.wagonsCount || 0}|${lot.acceptanceTime || ''}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      uniqueLots.push(lot);
    }
  }
  return uniqueLots;
};

/**
 * Deduplicates acceptance lots across all shift reports within a single operational cycle
 * (07x13 -> 13x19 -> 19x01 -> 01x07), keeping the latest/most complete entry per train lot,
 * and reconciles acceptanceTime/date with the authoritative Comparativo (trains) state when available.
 */
export const deduplicateCycleAcceptanceLots = (
  reports: ShiftReport[],
  trains?: TrainForecast[]
): TrainAcceptanceLot[] => {
  if (!reports || reports.length === 0) return [];

  const sortedReports = [...reports].sort((a, b) => {
    const idxA = SHIFT_SEQUENCE.indexOf(a.shiftHorario);
    const idxB = SHIFT_SEQUENCE.indexOf(b.shiftHorario);
    return idxA - idxB;
  });

  // Build lookup of authoritative train acceptance times from Gestão Ferroviária / Comparativo
  const trainLookupByTerminalAndCode = new Map<string, TrainForecast>();
  const trainLookupByCode = new Map<string, TrainForecast>();

  if (trains && trains.length > 0) {
    trains.forEach((t) => {
      if (t.archivedFromDeletedReport) return;
      const code = (t.trainCode || '').trim().toUpperCase();
      if (!code) return;
      const unit = (t.terminalUnit || (t.terminalId === 'term-teag' ? 'TEAG' : 'TEG')).toUpperCase();
      trainLookupByTerminalAndCode.set(`${unit}|${code}`, t);
      if (!trainLookupByCode.has(code)) {
        trainLookupByCode.set(code, t);
      }
    });
  }

  const dedupMap = new Map<string, TrainAcceptanceLot>();

  for (const report of sortedReports) {
    const lots = getReportAcceptanceLots(report);
    for (const rawLot of lots) {
      const unit = ((rawLot.terminalUnit || 'TEG').toUpperCase() === 'TEAG' ? 'TEAG' : 'TEG') as 'TEG' | 'TEAG';
      const code = (rawLot.trainCode || '').trim().toUpperCase();
      const matchedTrain =
        trainLookupByTerminalAndCode.get(`${unit}|${code}`) || trainLookupByCode.get(code);

      const authTime = matchedTrain?.acceptanceTime || rawLot.acceptanceTime || '';
      const authDate = rawLot.date || matchedTrain?.acceptanceDate || '';
      const dateTimeLink =
        authDate && authTime
          ? `${authDate} ${authTime}`
          : rawLot.dateTimeLink || '';

      const syncedLot: TrainAcceptanceLot = {
        ...rawLot,
        terminalUnit: unit,
        acceptanceTime: authTime,
        date: authDate,
        dateTimeLink,
      };

      const dedupKey = [
        unit,
        code,
        (syncedLot.client || '').trim().toUpperCase(),
        (syncedLot.originName || '').trim().toUpperCase(),
        (syncedLot.cnpjTransbordo || '').trim(),
        String(syncedLot.wagonsCount || 0),
        (syncedLot.product || syncedLot.commodity || '').trim().toUpperCase(),
      ].join('|');

      const existing = dedupMap.get(dedupKey);
      if (!existing) {
        dedupMap.set(dedupKey, syncedLot);
      } else {
        // Merge preferring non-empty fields from newer shifts while retaining filled values
        dedupMap.set(dedupKey, {
          ...existing,
          ...syncedLot,
          product: syncedLot.product || existing.product || syncedLot.commodity || existing.commodity,
          railroad: syncedLot.railroad || existing.railroad,
          cnpjTransbordo: syncedLot.cnpjTransbordo || existing.cnpjTransbordo,
          originName: syncedLot.originName || existing.originName,
          acceptanceTime: syncedLot.acceptanceTime || existing.acceptanceTime,
          date: syncedLot.date || existing.date,
          dateTimeLink: syncedLot.dateTimeLink || existing.dateTimeLink,
        });
      }
    }
  }

  return Array.from(dedupMap.values());
};

/**
 * Helper to trigger browser file download from an ExcelJS workbook.
 */
const triggerWorkbookDownload = async (workbook: ExcelJS.Workbook, fileName: string) => {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.URL.revokeObjectURL(url);
};

/**
 * Build and save Excel workbook with sheets separated by terminal (TEG vs TEAG),
 * formatted with:
 * - Line 1: Terminal banner with background color (TEG = Orange, TEAG = Blue)
 * - Line 2: Bold column headers
 * - Sheet tabs colored TEG = Orange, TEAG = Blue
 * - Exact 10 requested columns
 */
export const buildAndSaveAcceptanceLotsWorkbook = async (
  lots: TrainAcceptanceLot[],
  defaultFileName: string
): Promise<boolean> => {
  if (!lots || lots.length === 0) {
    return false;
  }

  const tegLots = lots.filter((l) => (l.terminalUnit || 'TEG') === 'TEG');
  const teagLots = lots.filter((l) => l.terminalUnit === 'TEAG');

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Ferrovia Ativa - Sistema de Controle Ferroviário';
  workbook.created = new Date();

  const addTerminalSheet = (sheetLots: TrainAcceptanceLot[], terminal: 'TEG' | 'TEAG') => {
    const isTeg = terminal === 'TEG';
    const sheetName = terminal;

    // TEG = Orange (#E65100), TEAG = Blue (#0284C7)
    const brandColorHex = isTeg ? 'E65100' : '0284C7';

    const worksheet = workbook.addWorksheet(sheetName, {
      properties: { tabColor: { argb: `FF${brandColorHex}` } },
    });

    worksheet.columns = [
      { key: 'date', width: 16 },           // Data de aceite
      { key: 'wagonsCount', width: 22 },     // Quantidade de vagões
      { key: 'product', width: 24 },         // Produto
      { key: 'acceptanceTime', width: 12 },  // Hora
      { key: 'railroad', width: 14 },        // Ferrovia
      { key: 'client', width: 22 },          // Cliente
      { key: 'cnpjTransbordo', width: 22 },  // CNPJ Origem
      { key: 'originName', width: 34 },      // Nome Origem
      { key: 'trainCode', width: 18 },       // Prefixo do Trem
      { key: 'dateTimeLink', width: 22 },    // Dt-Hr Link
    ];

    // --- LINHA 1: Nome do Terminal ---
    worksheet.mergeCells('A1:J1');
    const bannerCell = worksheet.getCell('A1');
    bannerCell.value = `CHEGADAS FERROVIÁRIAS - TERMINAL ${terminal}`;
    bannerCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    bannerCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: `FF${brandColorHex}` },
    };
    bannerCell.alignment = { horizontal: 'center', vertical: 'middle' };
    worksheet.getRow(1).height = 30;

    // --- LINHA 2: Cabeçalho das Colunas ---
    const headers = [
      'Data de aceite',
      'Quantidade de vagões',
      'Produto',
      'Hora',
      'Ferrovia',
      'Cliente',
      'CNPJ Origem',
      'Nome Origem',
      'Prefixo do Trem',
      'Dt-Hr Link',
    ];

    const headerRow = worksheet.getRow(2);
    headerRow.height = 24;

    headers.forEach((h, index) => {
      const cell = headerRow.getCell(index + 1);
      cell.value = h;
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' },
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF94A3B8' } },
        bottom: { style: 'medium', color: { argb: `FF${brandColorHex}` } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });

    // --- LINHAS 3+: Dados do Aceite ---
    sheetLots.forEach((lot, rowIndex) => {
      const dateTimeLink =
        lot.dateTimeLink || (lot.date && lot.acceptanceTime ? `${lot.date} ${lot.acceptanceTime}` : '');
      const rowValues = [
        lot.date || '',
        lot.wagonsCount || 0,
        lot.product || lot.commodity || '',
        lot.acceptanceTime || '',
        lot.railroad || '',
        lot.client || '',
        lot.cnpjTransbordo || '',
        lot.originName || '',
        lot.trainCode || '',
        dateTimeLink,
      ];

      const addedRow = worksheet.addRow(rowValues);
      addedRow.height = 20;

      const rowBg = rowIndex % 2 === 1 ? 'FFFAFAFA' : 'FFFFFFFF';

      addedRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = { name: 'Calibri', size: 10 };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: rowBg },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 1 || colNumber === 2 || colNumber === 4 ? 'center' : 'left',
        };
        cell.border = {
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });
    });
  };

  let sheetsAdded = 0;

  if (tegLots.length > 0) {
    addTerminalSheet(tegLots, 'TEG');
    sheetsAdded++;
  }

  if (teagLots.length > 0) {
    addTerminalSheet(teagLots, 'TEAG');
    sheetsAdded++;
  }

  if (sheetsAdded === 0) {
    addTerminalSheet(lots, 'TEG');
  }

  await triggerWorkbookDownload(workbook, defaultFileName);
  return true;
};

/**
 * Downloads Excel spreadsheet for a single report's acceptance details.
 */
export const exportSingleReportAcceptance = async (report: ShiftReport): Promise<boolean> => {
  const lots = getReportAcceptanceLots(report);
  if (lots.length === 0) {
    return false;
  }

  const shiftStr = (report.shiftHorario || '07x13').toUpperCase();
  const shiftLet = (report.shiftLetter || 'A').toUpperCase();
  const dateStr = (report.date || '').replace(/[\/\-]/g, '');
  const fileName = `Detalhamento_Aceite_${shiftStr}_${shiftLet}_${dateStr}.xlsx`;

  return buildAndSaveAcceptanceLotsWorkbook(lots, fileName);
};

/**
 * Downloads Excel spreadsheet for all deduplicated acceptance details in a single operational cycle.
 */
export const exportCycleAcceptance = async (
  cycleOpKey: string,
  reports: ShiftReport[],
  trains?: TrainForecast[]
): Promise<boolean> => {
  const dedupedLots = deduplicateCycleAcceptanceLots(reports, trains);

  if (dedupedLots.length === 0) {
    return false;
  }

  const cleanOpKey = cycleOpKey.replace(/[\/\-\s]/g, '_');
  const fileName = `Detalhamento_Aceite_Ciclo_${cleanOpKey}.xlsx`;

  return buildAndSaveAcceptanceLotsWorkbook(dedupedLots, fileName);
};

export interface ConsolidatedCycleAcceptanceInput {
  opDateKey: string;
  isCompleted: boolean;
  reportsCount: number;
  shiftsRegistered: string[];
  lots: TrainAcceptanceLot[];
}

/**
 * Exports a consolidated multi-sheet Excel workbook for multiple daily operational cycles:
 * - Sheet 1: "Resumo Ciclos Diários" (cycle-by-cycle breakdown TEG vs TEAG + totals)
 * - Sheet 2: "TEG" (orange corporate layout, with Ciclo Operacional + 10 standard acceptance columns)
 * - Sheet 3: "TEAG" (blue corporate layout, with Ciclo Operacional + 10 standard acceptance columns)
 * - Sheet 4: "Base Consolidada" (unified flat table ready for BI / pivot tables)
 */
export const exportConsolidadoAceitesCiclosExcel = async (
  cycles: ConsolidatedCycleAcceptanceInput[],
  filterLabel: string
): Promise<boolean> => {
  const nonEmptyCycles = cycles.filter((c) => c.lots.length > 0);
  if (nonEmptyCycles.length === 0) {
    return false;
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FERROVIA ATIVA - Sistema Ferroviário';
  workbook.created = new Date();

  // =========================================================================
  // ABA 1: RESUMO POR CICLO DIÁRIO
  // =========================================================================
  const summarySheet = workbook.addWorksheet('Resumo Ciclos Diários', {
    properties: { tabColor: { argb: 'FF08213D' } },
  });

  summarySheet.mergeCells('A1:I1');
  const sTitle = summarySheet.getCell('A1');
  sTitle.value = 'FERROVIA ATIVA — CONSOLIDADO DE ACEITES POR CICLO DIÁRIO DE RELATÓRIOS DE TURNO';
  sTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  sTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF08213D' } };
  sTitle.alignment = { vertical: 'middle', horizontal: 'center' };
  summarySheet.getRow(1).height = 32;

  summarySheet.mergeCells('A2:I2');
  const sMeta = summarySheet.getCell('A2');
  sMeta.value = `Emissão: ${new Date().toLocaleString('pt-BR')} | Filtros: ${filterLabel} | Ciclos Exportados: ${nonEmptyCycles.length}`;
  sMeta.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
  sMeta.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  sMeta.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(2).height = 22;

  const summaryHeaders = [
    'CICLO OPERACIONAL',
    'STATUS DO CICLO',
    'TURNOS REGISTRADOS',
    'LOTES TEG',
    'VAGÕES TEG',
    'LOTES TEAG',
    'VAGÕES TEAG',
    'TOTAL LOTES',
    'TOTAL VAGÕES',
  ];

  const sHeaderRow = summarySheet.getRow(3);
  sHeaderRow.height = 26;
  summaryHeaders.forEach((h, idx) => {
    const cell = sHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF009698' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'medium', color: { argb: 'FF08213D' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  let sumTegLots = 0;
  let sumTegWagons = 0;
  let sumTeagLots = 0;
  let sumTeagWagons = 0;

  const allFlatRows: Array<{ opDateKey: string; lot: TrainAcceptanceLot }> = [];

  nonEmptyCycles.forEach((cycle, idx) => {
    const teg = cycle.lots.filter((l) => (l.terminalUnit || 'TEG') === 'TEG');
    const teag = cycle.lots.filter((l) => l.terminalUnit === 'TEAG');
    const tegWagons = teg.reduce((acc, l) => acc + (Number(l.wagonsCount) || 0), 0);
    const teagWagons = teag.reduce((acc, l) => acc + (Number(l.wagonsCount) || 0), 0);

    sumTegLots += teg.length;
    sumTegWagons += tegWagons;
    sumTeagLots += teag.length;
    sumTeagWagons += teagWagons;

    cycle.lots.forEach((lot) => {
      allFlatRows.push({ opDateKey: cycle.opDateKey, lot });
    });

    const row = summarySheet.getRow(idx + 4);
    row.values = [
      cycle.opDateKey,
      cycle.isCompleted ? 'FECHADO (01x07)' : 'EM ANDAMENTO',
      cycle.shiftsRegistered.length > 0 ? cycle.shiftsRegistered.join(', ') : `${cycle.reportsCount} turno(s)`,
      teg.length,
      tegWagons,
      teag.length,
      teagWagons,
      cycle.lots.length,
      tegWagons + teagWagons,
    ];
    row.height = 21;
    const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';

    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: colNumber === 1 || colNumber === 8 || colNumber === 9,
        color:
          colNumber === 2
            ? { argb: cycle.isCompleted ? 'FF047857' : 'FFB45309' }
            : colNumber === 4 || colNumber === 5
            ? { argb: 'FFC2410C' }
            : colNumber === 6 || colNumber === 7
            ? { argb: 'FF0369A1' }
            : { argb: 'FF0F172A' },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 3 ? 'left' : 'center',
      };
      if (colNumber >= 4) {
        cell.numFmt = '#,##0';
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  const sTotalRow = summarySheet.getRow(nonEmptyCycles.length + 4);
  sTotalRow.values = [
    'TOTAL CONSOLIDADO',
    `${nonEmptyCycles.length} ciclo(s)`,
    '',
    sumTegLots,
    sumTegWagons,
    sumTeagLots,
    sumTeagWagons,
    sumTegLots + sumTeagLots,
    sumTegWagons + sumTeagWagons,
  ];
  sTotalRow.height = 25;
  for (let c = 1; c <= 9; c++) {
    const cell = sTotalRow.getCell(c);
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF08213D' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCBD5E1' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    if (c >= 4) cell.numFmt = '#,##0';
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF08213D' } },
      bottom: { style: 'double', color: { argb: 'FF08213D' } },
    };
  }

  summarySheet.columns = [
    { width: 20 },
    { width: 20 },
    { width: 28 },
    { width: 14 },
    { width: 15 },
    { width: 14 },
    { width: 15 },
    { width: 15 },
    { width: 16 },
  ];

  // =========================================================================
  // ABAS 2 e 3: TEG (Laranja) e TEAG (Azul)
  // =========================================================================
  const addConsolidatedTerminalSheet = (
    rows: Array<{ opDateKey: string; lot: TrainAcceptanceLot }>,
    terminal: 'TEG' | 'TEAG'
  ) => {
    if (rows.length === 0) return;
    const isTeg = terminal === 'TEG';
    const brandColorHex = isTeg ? 'E65100' : '0284C7';

    const ws = workbook.addWorksheet(terminal, {
      properties: { tabColor: { argb: `FF${brandColorHex}` } },
    });

    ws.columns = [
      { key: 'cycle', width: 18 },
      { key: 'date', width: 16 },
      { key: 'wagonsCount', width: 22 },
      { key: 'product', width: 22 },
      { key: 'acceptanceTime', width: 12 },
      { key: 'railroad', width: 14 },
      { key: 'client', width: 22 },
      { key: 'cnpjTransbordo', width: 22 },
      { key: 'originName', width: 32 },
      { key: 'trainCode', width: 18 },
      { key: 'dateTimeLink', width: 22 },
    ];

    ws.mergeCells('A1:K1');
    const banner = ws.getCell('A1');
    banner.value = `CONSOLIDADO DE ACEITES — TERMINAL ${terminal} (${filterLabel})`;
    banner.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    banner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${brandColorHex}` } };
    banner.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 30;

    const headers = [
      'Ciclo Operacional',
      'Data de aceite',
      'Quantidade de vagões',
      'Produto',
      'Hora',
      'Ferrovia',
      'Cliente',
      'CNPJ Origem',
      'Nome Origem',
      'Prefixo do Trem',
      'Dt-Hr Link',
    ];

    const hRow = ws.getRow(2);
    hRow.height = 24;
    headers.forEach((h, idx) => {
      const cell = hRow.getCell(idx + 1);
      cell.value = h;
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF94A3B8' } },
        bottom: { style: 'medium', color: { argb: `FF${brandColorHex}` } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });

    let totalWagons = 0;

    rows.forEach(({ opDateKey, lot }, idx) => {
      const wagons = Number(lot.wagonsCount) || 0;
      totalWagons += wagons;
      const dateTimeLink =
        lot.dateTimeLink || (lot.date && lot.acceptanceTime ? `${lot.date} ${lot.acceptanceTime}` : '');

      const r = ws.addRow([
        opDateKey,
        lot.date || '',
        wagons,
        lot.product || lot.commodity || '',
        lot.acceptanceTime || '',
        lot.railroad || '',
        lot.client || '',
        lot.cnpjTransbordo || '',
        lot.originName || '',
        lot.trainCode || '',
        dateTimeLink,
      ]);
      r.height = 20;
      const rowBg = idx % 2 === 1 ? 'FFFAFAFA' : 'FFFFFFFF';

      r.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = { name: 'Calibri', size: 10, bold: colNumber === 1 || colNumber === 10 };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
        cell.alignment = {
          vertical: 'middle',
          horizontal:
            colNumber === 1 || colNumber === 2 || colNumber === 3 || colNumber === 5
              ? 'center'
              : 'left',
        };
        if (colNumber === 3) cell.numFmt = '#,##0';
        cell.border = {
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });
    });

    const tRow = ws.addRow([
      'TOTAL',
      `${rows.length} lote(s)`,
      totalWagons,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ]);
    tRow.height = 24;
    for (let c = 1; c <= 11; c++) {
      const cell = tRow.getCell(c);
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF08213D' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCBD5E1' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      if (c === 3) cell.numFmt = '#,##0';
      cell.border = {
        top: { style: 'medium', color: { argb: `FF${brandColorHex}` } },
        bottom: { style: 'double', color: { argb: 'FF08213D' } },
      };
    }
  };

  const tegRows = allFlatRows.filter((r) => (r.lot.terminalUnit || 'TEG') === 'TEG');
  const teagRows = allFlatRows.filter((r) => r.lot.terminalUnit === 'TEAG');

  addConsolidatedTerminalSheet(tegRows, 'TEG');
  addConsolidatedTerminalSheet(teagRows, 'TEAG');

  // =========================================================================
  // ABA 4: BASE CONSOLIDADA (UNIFICADA PARA BI / TABELA DINÂMICA)
  // =========================================================================
  const flatSheet = workbook.addWorksheet('Base Consolidada', {
    properties: { tabColor: { argb: 'FF009698' } },
  });

  flatSheet.columns = [
    { key: 'cycle', width: 18 },
    { key: 'terminal', width: 12 },
    { key: 'date', width: 16 },
    { key: 'wagonsCount', width: 20 },
    { key: 'product', width: 22 },
    { key: 'acceptanceTime', width: 12 },
    { key: 'railroad', width: 14 },
    { key: 'client', width: 22 },
    { key: 'cnpjTransbordo', width: 22 },
    { key: 'originName', width: 32 },
    { key: 'trainCode', width: 18 },
    { key: 'dateTimeLink', width: 22 },
  ];

  const flatHeaders = [
    'Ciclo Operacional',
    'Terminal',
    'Data de aceite',
    'Quantidade de vagões',
    'Produto',
    'Hora',
    'Ferrovia',
    'Cliente',
    'CNPJ Origem',
    'Nome Origem',
    'Prefixo do Trem',
    'Dt-Hr Link',
  ];

  const fhRow = flatSheet.getRow(1);
  fhRow.height = 25;
  flatHeaders.forEach((h, idx) => {
    const cell = fhRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF08213D' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  allFlatRows.forEach(({ opDateKey, lot }, idx) => {
    const unit = (lot.terminalUnit || 'TEG') === 'TEAG' ? 'TEAG' : 'TEG';
    const dateTimeLink =
      lot.dateTimeLink || (lot.date && lot.acceptanceTime ? `${lot.date} ${lot.acceptanceTime}` : '');
    const row = flatSheet.addRow([
      opDateKey,
      unit,
      lot.date || '',
      Number(lot.wagonsCount) || 0,
      lot.product || lot.commodity || '',
      lot.acceptanceTime || '',
      lot.railroad || '',
      lot.client || '',
      lot.cnpjTransbordo || '',
      lot.originName || '',
      lot.trainCode || '',
      dateTimeLink,
    ]);
    row.height = 19;
    const bg = idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          colNumber === 1 || colNumber === 2 || colNumber === 3 || colNumber === 4 || colNumber === 6
            ? 'center'
            : 'left',
      };
      if (colNumber === 4) cell.numFmt = '#,##0';
    });
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `Consolidado_Aceites_Ciclos_${dateStamp}.xlsx`;
  await triggerWorkbookDownload(workbook, fileName);
  return true;
};
