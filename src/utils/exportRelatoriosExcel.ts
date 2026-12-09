import ExcelJS from 'exceljs';
import { TrainForecast, TrainAcceptanceLot } from '../types';

export interface ReportFilterOptions {
  terminalFilter: 'ALL' | 'TEG' | 'TEAG';
  periodLabel: string;
  clientFilter: string;
  commodityFilter: string;
  statusFilter: string;
  searchQuery: string;
}

export interface TrainComparativeSummary {
  terminalUnit: 'TEG' | 'TEAG';
  totalWagons: number;
  dischargedWagons: number;
  totalBrutoOrigemKg: number;
  totalTaraOrigemKg: number;
  totalLiquidoOrigemKg: number;
  totalBrutoTerminalKg: number;
  totalTaraTerminalKg: number;
  totalLiquidoTerminalKg: number;
  totalDiffBrutoKg: number;
  totalDiffPercent: number;
  divergentWagonsCount: number;
  abnormalInspectionCount: number;
  uniqueClients: string[];
  uniqueOrigins: string[];
}

/**
 * Checks whether a train comparative has operational records worth preserving
 * (finalized discharge, any wagon marked as departed/discharged, terminal weighing,
 * weight shortage/divergence, abnormal inspection, or observation).
 */
export const hasComparativeOperationalRecords = (train: TrainForecast): boolean => {
  if (!train) return false;
  if (train.trainStatus === 'CONCLUIDO') return true;
  const wagons = train.wagons || [];
  return wagons.some((w) => {
    if (w.isDischarged || w.hasDeparted) return true;
    if (w.inspectionStatus && w.inspectionStatus !== 'OK') return true;
    if (w.varianceKg !== undefined && w.varianceKg !== null && Math.abs(Number(w.varianceKg)) > 500) {
      return true;
    }
    const brutoTerm = Number(w.grossTerminalWeightKg) || 0;
    const brutoOrig = Number(w.grossOriginWeightKg) || 0;
    if (brutoTerm > 0) return true;
    if (brutoTerm > 0 && brutoOrig > 0 && Math.abs(brutoTerm - brutoOrig) > 500) return true;
    if (w.inspectionNote && w.inspectionNote.trim()) return true;
    if (w.observation && w.observation.trim()) return true;
    return false;
  });
};

/**
 * Checks whether a train comparative should appear in Consolidado de Comparativos.
 */
export const isTrainFinalizedComparative = (train: TrainForecast): boolean => {
  if (!train) return false;
  if (train.archivedFromDeletedReport) {
    return hasComparativeOperationalRecords(train);
  }
  if (train.trainStatus === 'CONCLUIDO') return true;
  const wagons = train.wagons || [];
  return wagons.length > 0 && wagons.every((w) => Boolean(w.isDischarged || w.hasDeparted));
};

/**
 * Computes aggregated origin vs terminal weighing totals for a comparative.
 */
export const computeTrainComparativeSummary = (train: TrainForecast): TrainComparativeSummary => {
  const wagons = train.wagons || [];
  const terminalUnit: 'TEG' | 'TEAG' =
    train.terminalUnit === 'TEAG' || train.terminalId === 'term-teag' ? 'TEAG' : 'TEG';

  let totalBrutoOrigemKg = 0;
  let totalTaraOrigemKg = 0;
  let totalLiquidoOrigemKg = 0;
  let totalBrutoTerminalKg = 0;
  let totalTaraTerminalKg = 0;
  let totalLiquidoTerminalKg = 0;
  let dischargedWagons = 0;
  let divergentWagonsCount = 0;
  let abnormalInspectionCount = 0;

  const clientSet = new Set<string>();
  const originSet = new Set<string>();

  if (train.client && train.client.trim()) {
    clientSet.add(train.client.trim().toUpperCase());
  }
  if (train.origin && train.origin.trim()) {
    originSet.add(train.origin.trim().toUpperCase());
  }

  wagons.forEach((w) => {
    const brutoOrig = Number(w.grossOriginWeightKg) || 0;
    const taraOrig = Number(w.tareOriginKg ?? w.tareKg) || 0;
    const liqOrig = brutoOrig > 0 ? Math.max(0, brutoOrig - taraOrig) : 0;

    const brutoTerm = Number(w.grossTerminalWeightKg) || 0;
    const taraTerm = Number(w.tareTerminalKg ?? w.tareKg) || 0;
    const liqTerm =
      w.netWeightKg !== undefined && w.netWeightKg !== null
        ? Number(w.netWeightKg) || 0
        : brutoTerm > 0
        ? Math.max(0, brutoTerm - taraTerm)
        : 0;

    const diff =
      w.varianceKg !== undefined && w.varianceKg !== null
        ? Number(w.varianceKg) || 0
        : brutoTerm > 0 && brutoOrig > 0
        ? brutoTerm - brutoOrig
        : 0;

    totalBrutoOrigemKg += brutoOrig;
    totalTaraOrigemKg += taraOrig;
    totalLiquidoOrigemKg += liqOrig;
    totalBrutoTerminalKg += brutoTerm;
    totalTaraTerminalKg += taraTerm;
    totalLiquidoTerminalKg += liqTerm;

    if (w.isDischarged || w.hasDeparted) dischargedWagons++;
    if (Math.abs(diff) > 500) divergentWagonsCount++;
    if (w.inspectionStatus && w.inspectionStatus !== 'OK') abnormalInspectionCount++;
    if (w.client && w.client.trim()) clientSet.add(w.client.trim().toUpperCase());
    if (w.originName && w.originName.trim()) originSet.add(w.originName.trim().toUpperCase());
  });

  const totalDiffBrutoKg =
    totalBrutoTerminalKg > 0 && totalBrutoOrigemKg > 0
      ? totalBrutoTerminalKg - totalBrutoOrigemKg
      : 0;
  const totalDiffPercent =
    totalBrutoOrigemKg > 0 ? (totalDiffBrutoKg / totalBrutoOrigemKg) * 100 : 0;

  return {
    terminalUnit,
    totalWagons: wagons.length || train.wagonsCount || 0,
    dischargedWagons,
    totalBrutoOrigemKg,
    totalTaraOrigemKg,
    totalLiquidoOrigemKg,
    totalBrutoTerminalKg,
    totalTaraTerminalKg,
    totalLiquidoTerminalKg,
    totalDiffBrutoKg,
    totalDiffPercent,
    divergentWagonsCount,
    abnormalInspectionCount,
    uniqueClients: Array.from(clientSet),
    uniqueOrigins: Array.from(originSet),
  };
};

/**
 * Downloads an ExcelJS workbook in the browser
 */
const downloadWorkbook = async (workbook: ExcelJS.Workbook, filename: string) => {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
};

/**
 * Exporta o Relatório Completo de um Comparativo Finalizado Individual (Excel .xlsx)
 */
export const exportComparativoFinalizadoIndividualExcel = async (
  train: TrainForecast
): Promise<boolean> => {
  if (!train) return false;

  const summary = computeTrainComparativeSummary(train);
  const isTeg = summary.terminalUnit === 'TEG';
  const brandHex = isTeg ? 'E65100' : '0284C7';

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FERROVIA ATIVA - Sistema Ferroviário';
  workbook.created = new Date();

  const ws = workbook.addWorksheet('Comparativo Finalizado', {
    properties: { tabColor: { argb: `FF${brandHex}` } },
  });

  // Linha 1: Banner Principal
  ws.mergeCells('A1:P1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `FERROVIA ATIVA — COMPARATIVO FINALIZADO DE DESCARGA | TREM ${train.trainCode} (${summary.terminalUnit})`;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF08213D' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 32;

  // Linha 2: Metadados do Trem
  ws.mergeCells('A2:P2');
  const meta1 = ws.getCell('A2');
  meta1.value = `Terminal: ${summary.terminalUnit} | Prefixo: ${train.trainCode} | Ferrovia: ${train.railroad || '-'} | Produto: ${train.commodity || '-'} | Cliente(s): ${summary.uniqueClients.join(', ') || '-'} | Aceite: ${train.acceptanceDate || '-'} ${train.acceptanceTime || train.dockingTime || ''}`;
  meta1.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  meta1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  meta1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 22;

  // Linha 3: Resumo Consolidado de Pesagem
  ws.mergeCells('A3:P3');
  const meta2 = ws.getCell('A3');
  const liqTn = (summary.totalLiquidoTerminalKg / 1000).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const diffSign = summary.totalDiffBrutoKg > 0 ? '+' : '';
  meta2.value = `Vagões: ${summary.totalWagons} (${summary.dischargedWagons} descarregados) | Bruto Origem: ${summary.totalBrutoOrigemKg.toLocaleString('pt-BR')} kg | Bruto Terminal: ${summary.totalBrutoTerminalKg.toLocaleString('pt-BR')} kg | Líquido Terminal: ${liqTn} t | Variação Bruto: ${diffSign}${summary.totalDiffBrutoKg.toLocaleString('pt-BR')} kg (${diffSign}${summary.totalDiffPercent.toFixed(2)}%) | Emissão: ${new Date().toLocaleString('pt-BR')}`;
  meta2.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
  meta2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  meta2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(3).height = 20;

  // Linha 5: Cabeçalho da Tabela de Vagões
  const headers = [
    'SEQ',
    'PLACA VAGÃO',
    'TIPO',
    'CLIENTE',
    'ORIGEM / TRANSBORDO',
    'BRUTO ORIGEM (KG)',
    'TARA ORIGEM (KG)',
    'LÍQUIDO ORIGEM (KG)',
    'BRUTO TERMINAL (KG)',
    'TARA TERMINAL (KG)',
    'LÍQUIDO TERMINAL (KG)',
    'VARIAÇÃO BRUTO (KG)',
    'VARIAÇÃO (%)',
    'Nº OPÇÃO',
    'INSPEÇÃO',
    'OBSERVAÇÃO',
  ];

  const headerRow = ws.getRow(5);
  headerRow.height = 26;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${brandHex}` } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'medium', color: { argb: 'FF08213D' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  const wagons = train.wagons || [];
  let rowIdx = 6;

  wagons.forEach((w, i) => {
    const brutoOrig = Number(w.grossOriginWeightKg) || 0;
    const taraOrig = Number(w.tareOriginKg ?? w.tareKg) || 0;
    const liqOrig = brutoOrig > 0 ? Math.max(0, brutoOrig - taraOrig) : 0;

    const brutoTerm = Number(w.grossTerminalWeightKg) || 0;
    const taraTerm = Number(w.tareTerminalKg ?? w.tareKg) || 0;
    const liqTerm =
      w.netWeightKg !== undefined && w.netWeightKg !== null
        ? Number(w.netWeightKg) || 0
        : brutoTerm > 0
        ? Math.max(0, brutoTerm - taraTerm)
        : 0;

    const diff =
      w.varianceKg !== undefined && w.varianceKg !== null
        ? Number(w.varianceKg) || 0
        : brutoTerm > 0 && brutoOrig > 0
        ? brutoTerm - brutoOrig
        : 0;
    const diffPct = brutoOrig > 0 && brutoTerm > 0 ? diff / brutoOrig : 0;

    const row = ws.getRow(rowIdx);
    row.values = [
      w.sequence ?? i + 1,
      w.wagonNumber || '-',
      w.wagonType || 'PADRAO',
      w.client || train.client || '-',
      w.originName || train.origin || '-',
      brutoOrig,
      taraOrig,
      liqOrig,
      brutoTerm,
      taraTerm,
      liqTerm,
      diff,
      diffPct,
      w.optionNumber !== undefined && w.optionNumber !== null ? w.optionNumber : '-',
      w.inspectionStatus || 'OK',
      w.observation || w.inspectionNote || '',
    ];
    row.height = 20;
    const bg = i % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';

    for (let c = 1; c <= headers.length; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      if (c === 1 || c === 2 || c === 3 || c === 14 || c === 15) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (c >= 6 && c <= 13) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    }

    for (let c = 6; c <= 11; c++) {
      row.getCell(c).numFmt = '#,##0';
    }
    row.getCell(12).numFmt = '+#,##0;-#,##0;0';
    row.getCell(13).numFmt = '+0.00%;-0.00%;0.00%';

    if (diff < -500) {
      row.getCell(12).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFDC2626' } };
      row.getCell(13).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFDC2626' } };
    } else if (diff > 500) {
      row.getCell(12).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF2563EB' } };
      row.getCell(13).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF2563EB' } };
    }

    if (w.inspectionStatus && w.inspectionStatus !== 'OK') {
      row.getCell(15).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB45309' } };
    }

    rowIdx++;
  });

  // Linha Totalizadora
  const totalRow = ws.getRow(rowIdx);
  totalRow.values = [
    'TOTAL',
    `${wagons.length} vagões`,
    '',
    '',
    '',
    summary.totalBrutoOrigemKg,
    summary.totalTaraOrigemKg,
    summary.totalLiquidoOrigemKg,
    summary.totalBrutoTerminalKg,
    summary.totalTaraTerminalKg,
    summary.totalLiquidoTerminalKg,
    summary.totalDiffBrutoKg,
    summary.totalBrutoOrigemKg > 0 ? summary.totalDiffBrutoKg / summary.totalBrutoOrigemKg : 0,
    '',
    summary.abnormalInspectionCount > 0 ? `${summary.abnormalInspectionCount} ocorr.` : '100% OK',
    '',
  ];
  totalRow.height = 25;

  for (let c = 1; c <= headers.length; c++) {
    const cell = totalRow.getCell(c);
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF08213D' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCBD5E1' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c >= 6 && c <= 13 ? 'right' : 'center',
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF08213D' } },
      bottom: { style: 'double', color: { argb: 'FF08213D' } },
    };
  }
  for (let c = 6; c <= 11; c++) {
    totalRow.getCell(c).numFmt = '#,##0';
  }
  totalRow.getCell(12).numFmt = '+#,##0;-#,##0;0';
  totalRow.getCell(13).numFmt = '+0.00%;-0.00%;0.00%';

  ws.columns = [
    { width: 8 },  // SEQ
    { width: 16 }, // PLACA
    { width: 12 }, // TIPO
    { width: 18 }, // CLIENTE
    { width: 28 }, // ORIGEM
    { width: 18 }, // BRUTO ORIG
    { width: 16 }, // TARA ORIG
    { width: 18 }, // LIQ ORIG
    { width: 18 }, // BRUTO TERM
    { width: 16 }, // TARA TERM
    { width: 18 }, // LIQ TERM
    { width: 18 }, // VAR KG
    { width: 14 }, // VAR %
    { width: 11 }, // OPCAO
    { width: 16 }, // INSPECAO
    { width: 28 }, // OBS
  ];

  const cleanCode = (train.trainCode || 'TREM').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanDate = (train.acceptanceDate || new Date().toISOString().slice(0, 10)).replace(/[\/\-\s]/g, '');
  await downloadWorkbook(workbook, `Comparativo_Finalizado_${summary.terminalUnit}_${cleanCode}_${cleanDate}.xlsx`);
  return true;
};

/**
 * Exporta Consolidado de Comparativos Finalizados (Multi-sheet: Resumo Comparativos + Detalhamento Vagões)
 */
export const exportComparativosFinalizadosConsolidadoExcel = async (
  trains: TrainForecast[],
  filterLabel: string
): Promise<boolean> => {
  if (!trains || trains.length === 0) return false;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FERROVIA ATIVA - Sistema Ferroviário';
  workbook.created = new Date();

  // =========================================================================
  // ABA 1: RESUMO DOS COMPARATIVOS FINALIZADOS
  // =========================================================================
  const summaryWs = workbook.addWorksheet('Resumo Comparativos', {
    properties: { tabColor: { argb: 'FF08213D' } },
  });

  summaryWs.mergeCells('A1:Q1');
  const sTitle = summaryWs.getCell('A1');
  sTitle.value = 'FERROVIA ATIVA — RELATÓRIO CONSOLIDADO DE COMPARATIVOS FINALIZADOS';
  sTitle.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  sTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF08213D' } };
  sTitle.alignment = { vertical: 'middle', horizontal: 'center' };
  summaryWs.getRow(1).height = 32;

  summaryWs.mergeCells('A2:Q2');
  const sInfo = summaryWs.getCell('A2');
  sInfo.value = `Emissão: ${new Date().toLocaleString('pt-BR')} | Filtros: ${filterLabel} | Comparativos Exportados: ${trains.length}`;
  sInfo.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
  sInfo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  sInfo.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summaryWs.getRow(2).height = 22;

  const summaryHeaders = [
    'PREFIXO',
    'TERMINAL',
    'DATA ACEITE',
    'HORA ACEITE',
    'FERROVIA',
    'CLIENTE(S)',
    'PRODUTO',
    'QTD VAGÕES',
    'BRUTO ORIGEM (KG)',
    'TARA ORIGEM (KG)',
    'BRUTO TERMINAL (KG)',
    'TARA TERMINAL (KG)',
    'LÍQUIDO TERMINAL (KG)',
    'LÍQUIDO TERMINAL (TN)',
    'VARIAÇÃO BRUTO (KG)',
    'VARIAÇÃO (%)',
    'STATUS',
  ];

  const sHeaderRow = summaryWs.getRow(3);
  sHeaderRow.height = 26;
  summaryHeaders.forEach((h, idx) => {
    const cell = sHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF009698' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'medium', color: { argb: 'FF08213D' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  let gWagons = 0;
  let gBrutoOrig = 0;
  let gTaraOrig = 0;
  let gBrutoTerm = 0;
  let gTaraTerm = 0;
  let gLiqTerm = 0;
  let gDiff = 0;

  trains.forEach((train, idx) => {
    const sm = computeTrainComparativeSummary(train);
    gWagons += sm.totalWagons;
    gBrutoOrig += sm.totalBrutoOrigemKg;
    gTaraOrig += sm.totalTaraOrigemKg;
    gBrutoTerm += sm.totalBrutoTerminalKg;
    gTaraTerm += sm.totalTaraTerminalKg;
    gLiqTerm += sm.totalLiquidoTerminalKg;
    gDiff += sm.totalDiffBrutoKg;

    const row = summaryWs.getRow(idx + 4);
    row.values = [
      train.trainCode || '-',
      sm.terminalUnit,
      train.acceptanceDate || '-',
      train.acceptanceTime || train.dockingTime || '-',
      train.railroad || '-',
      sm.uniqueClients.join(', ') || '-',
      train.commodity || '-',
      sm.totalWagons,
      sm.totalBrutoOrigemKg,
      sm.totalTaraOrigemKg,
      sm.totalBrutoTerminalKg,
      sm.totalTaraTerminalKg,
      sm.totalLiquidoTerminalKg,
      Number((sm.totalLiquidoTerminalKg / 1000).toFixed(2)),
      sm.totalDiffBrutoKg,
      sm.totalBrutoOrigemKg > 0 ? sm.totalDiffBrutoKg / sm.totalBrutoOrigemKg : 0,
      'FINALIZADO',
    ];
    row.height = 20;
    const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';

    for (let c = 1; c <= summaryHeaders.length; c++) {
      const cell = row.getCell(c);
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: c === 1 || c === 2,
        color:
          c === 2
            ? { argb: sm.terminalUnit === 'TEG' ? 'FFC2410C' : 'FF0369A1' }
            : c === 17
            ? { argb: 'FF047857' }
            : { argb: 'FF0F172A' },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c >= 9 && c <= 16 ? 'right' : c === 6 || c === 7 ? 'left' : 'center',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    }

    row.getCell(8).numFmt = '#,##0';
    for (let c = 9; c <= 13; c++) row.getCell(c).numFmt = '#,##0';
    row.getCell(14).numFmt = '#,##0.00';
    row.getCell(15).numFmt = '+#,##0;-#,##0;0';
    row.getCell(16).numFmt = '+0.00%;-0.00%;0.00%';

    if (sm.totalDiffBrutoKg < -500) {
      row.getCell(15).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFDC2626' } };
      row.getCell(16).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFDC2626' } };
    } else if (sm.totalDiffBrutoKg > 500) {
      row.getCell(15).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF2563EB' } };
      row.getCell(16).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF2563EB' } };
    }
  });

  const sTotalRow = summaryWs.getRow(trains.length + 4);
  sTotalRow.values = [
    'TOTAL GERAL',
    '',
    '',
    '',
    '',
    `${trains.length} comparativo(s)`,
    '',
    gWagons,
    gBrutoOrig,
    gTaraOrig,
    gBrutoTerm,
    gTaraTerm,
    gLiqTerm,
    Number((gLiqTerm / 1000).toFixed(2)),
    gDiff,
    gBrutoOrig > 0 ? gDiff / gBrutoOrig : 0,
    '',
  ];
  sTotalRow.height = 25;
  for (let c = 1; c <= summaryHeaders.length; c++) {
    const cell = sTotalRow.getCell(c);
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF08213D' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCBD5E1' } };
    cell.alignment = { vertical: 'middle', horizontal: c >= 9 && c <= 16 ? 'right' : 'center' };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF08213D' } },
      bottom: { style: 'double', color: { argb: 'FF08213D' } },
    };
  }
  sTotalRow.getCell(8).numFmt = '#,##0';
  for (let c = 9; c <= 13; c++) sTotalRow.getCell(c).numFmt = '#,##0';
  sTotalRow.getCell(14).numFmt = '#,##0.00';
  sTotalRow.getCell(15).numFmt = '+#,##0;-#,##0;0';
  sTotalRow.getCell(16).numFmt = '+0.00%;-0.00%;0.00%';

  summaryWs.columns = [
    { width: 14 },
    { width: 12 },
    { width: 14 },
    { width: 13 },
    { width: 13 },
    { width: 24 },
    { width: 18 },
    { width: 13 },
    { width: 18 },
    { width: 16 },
    { width: 18 },
    { width: 16 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 14 },
    { width: 14 },
  ];

  // =========================================================================
  // ABA 2: DETALHAMENTO VAGÃO A VAGÃO
  // =========================================================================
  const detailWs = workbook.addWorksheet('Detalhamento Vagões', {
    properties: { tabColor: { argb: 'FF009698' } },
  });

  detailWs.mergeCells('A1:R1');
  const dTitle = detailWs.getCell('A1');
  dTitle.value = 'FERROVIA ATIVA — DETALHAMENTO VAGÃO A VAGÃO DOS COMPARATIVOS FINALIZADOS';
  dTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  dTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF08213D' } };
  dTitle.alignment = { vertical: 'middle', horizontal: 'center' };
  detailWs.getRow(1).height = 30;

  const detailHeaders = [
    'PREFIXO',
    'TERMINAL',
    'DATA ACEITE',
    'HORA ACEITE',
    'SEQ',
    'PLACA VAGÃO',
    'TIPO',
    'CLIENTE',
    'ORIGEM / TRANSBORDO',
    'BRUTO ORIGEM (KG)',
    'TARA ORIGEM (KG)',
    'BRUTO TERMINAL (KG)',
    'TARA TERMINAL (KG)',
    'LÍQUIDO TERMINAL (KG)',
    'VARIAÇÃO BRUTO (KG)',
    'Nº OPÇÃO',
    'INSPEÇÃO',
    'OBSERVAÇÃO',
  ];

  const dHeaderRow = detailWs.getRow(2);
  dHeaderRow.height = 24;
  detailHeaders.forEach((h, idx) => {
    const cell = dHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  let dRowIdx = 3;
  trains.forEach((train) => {
    const terminalUnit: 'TEG' | 'TEAG' =
      train.terminalUnit === 'TEAG' || train.terminalId === 'term-teag' ? 'TEAG' : 'TEG';

    (train.wagons || []).forEach((w, idx) => {
      const brutoOrig = Number(w.grossOriginWeightKg) || 0;
      const taraOrig = Number(w.tareOriginKg ?? w.tareKg) || 0;
      const brutoTerm = Number(w.grossTerminalWeightKg) || 0;
      const taraTerm = Number(w.tareTerminalKg ?? w.tareKg) || 0;
      const liqTerm =
        w.netWeightKg !== undefined && w.netWeightKg !== null
          ? Number(w.netWeightKg) || 0
          : brutoTerm > 0
          ? Math.max(0, brutoTerm - taraTerm)
          : 0;
      const diff =
        w.varianceKg !== undefined && w.varianceKg !== null
          ? Number(w.varianceKg) || 0
          : brutoTerm > 0 && brutoOrig > 0
          ? brutoTerm - brutoOrig
          : 0;

      const row = detailWs.getRow(dRowIdx);
      row.values = [
        train.trainCode || '-',
        terminalUnit,
        train.acceptanceDate || '-',
        train.acceptanceTime || train.dockingTime || '-',
        w.sequence ?? idx + 1,
        w.wagonNumber || '-',
        w.wagonType || 'PADRAO',
        w.client || train.client || '-',
        w.originName || train.origin || '-',
        brutoOrig,
        taraOrig,
        brutoTerm,
        taraTerm,
        liqTerm,
        diff,
        w.optionNumber !== undefined && w.optionNumber !== null ? w.optionNumber : '-',
        w.inspectionStatus || 'OK',
        w.observation || w.inspectionNote || '',
      ];
      row.height = 19;
      row.font = { name: 'Calibri', size: 9 };
      row.alignment = { vertical: 'middle' };

      for (let c = 10; c <= 14; c++) row.getCell(c).numFmt = '#,##0';
      row.getCell(15).numFmt = '+#,##0;-#,##0;0';

      if (diff < -500) {
        row.getCell(15).font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFDC2626' } };
      } else if (diff > 500) {
        row.getCell(15).font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF2563EB' } };
      }

      dRowIdx++;
    });
  });

  detailWs.columns = [
    { width: 13 },
    { width: 11 },
    { width: 13 },
    { width: 12 },
    { width: 7 },
    { width: 15 },
    { width: 11 },
    { width: 18 },
    { width: 26 },
    { width: 17 },
    { width: 15 },
    { width: 17 },
    { width: 15 },
    { width: 17 },
    { width: 17 },
    { width: 10 },
    { width: 15 },
    { width: 26 },
  ];

  const filename = `Comparativos_Finalizados_Consolidado_${new Date().toISOString().slice(0, 10)}.xlsx`;
  await downloadWorkbook(workbook, filename);
  return true;
};

/**
 * 1. Exporta Relatório de Descarga Ferroviária (legado mantido para compatibilidade)
 */
export const exportRelatorioDescargaExcel = async (
  trains: TrainForecast[],
  filters: ReportFilterOptions
) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FERROVIA ATIVA - Sistema Ferroviário';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Relatório de Descarga', {
    properties: { tabColor: { argb: 'FF009698' } },
  });

  worksheet.mergeCells('A1:J1');
  const titleCell = worksheet.getCell('A1');
  titleCell.value = 'FERROVIA ATIVA — RELATÓRIO CONSOLIDADO DE DESCARGA FERROVIÁRIA';
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF08213D' },
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.getRow(1).height = 32;

  worksheet.mergeCells('A2:J2');
  const infoCell = worksheet.getCell('A2');
  const dateStr = new Date().toLocaleString('pt-BR');
  infoCell.value = `Emissão: ${dateStr} | Período: ${filters.periodLabel} | Terminal: ${filters.terminalFilter} | Cliente: ${filters.clientFilter || 'Todos'} | Mercadoria: ${filters.commodityFilter || 'Todas'}`;
  infoCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
  infoCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE2E8F0' },
  };
  infoCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  worksheet.getRow(2).height = 22;

  const headers = [
    'PREFIXO',
    'FERROVIA',
    'TERMINAL',
    'CLIENTE',
    'MERCADORIA',
    'TOTAL VAGÕES',
    'VAGÕES DESCARREGADOS',
    'PESO TOTAL (TN)',
    'STATUS',
    'HORÁRIO ENCOSTE / ACEITE',
  ];

  worksheet.getRow(3).values = headers;
  const headerRow = worksheet.getRow(3);
  headerRow.height = 26;
  headerRow.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  for (let c = 1; c <= headers.length; c++) {
    const cell = headerRow.getCell(c);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF009698' },
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'medium', color: { argb: 'FF08213D' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  }

  let totalWagons = 0;
  let totalDischarged = 0;
  let totalTonnage = 0;

  trains.forEach((train, idx) => {
    const rowNum = idx + 4;
    const wagons = train.wagons || [];
    const dischargedCount = wagons.filter((w) => w.isDischarged).length;
    const totalWeightKg = wagons.reduce((acc, w) => acc + (w.netWeightKg || w.nominalWeightKg || 0), 0);
    const totalTn = totalWeightKg > 0 ? totalWeightKg / 1000 : train.estimatedTonnageTn || 0;

    totalWagons += wagons.length || train.wagonsCount || 0;
    totalDischarged += dischargedCount;
    totalTonnage += totalTn;

    const row = worksheet.getRow(rowNum);
    row.values = [
      train.trainCode,
      train.railroad || '-',
      train.terminalUnit || train.terminalName || 'TEG',
      train.client || '-',
      train.commodity || '-',
      wagons.length || train.wagonsCount || 0,
      dischargedCount,
      Number(totalTn.toFixed(2)),
      train.trainStatus || 'EM_PATIO',
      train.acceptanceTime ? `${train.acceptanceDate || ''} ${train.acceptanceTime}` : train.dockingTime || '-',
    ];

    row.height = 20;
    row.font = { name: 'Calibri', size: 10 };
    row.alignment = { vertical: 'middle' };

    row.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(7).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };
    row.getCell(8).numFmt = '#,##0.00';

    const isEven = idx % 2 === 0;
    const bgArgb = isEven ? 'FFFFFFFF' : 'FFF8FAFC';
    for (let c = 1; c <= headers.length; c++) {
      const cell = row.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    }
  });

  const totalRowNum = trains.length + 4;
  const totalRow = worksheet.getRow(totalRowNum);
  totalRow.values = [
    'TOTAL GERAL',
    '',
    '',
    '',
    `${trains.length} composições`,
    totalWagons,
    totalDischarged,
    Number(totalTonnage.toFixed(2)),
    `${totalWagons > 0 ? ((totalDischarged / totalWagons) * 100).toFixed(1) : 0}% descarregado`,
    '',
  ];
  totalRow.height = 24;
  totalRow.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF08213D' } };
  totalRow.alignment = { vertical: 'middle' };
  totalRow.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };
  totalRow.getCell(7).alignment = { horizontal: 'center', vertical: 'middle' };
  totalRow.getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };
  totalRow.getCell(8).numFmt = '#,##0.00';

  for (let c = 1; c <= headers.length; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCBD5E1' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF08213D' } },
      bottom: { style: 'double', color: { argb: 'FF08213D' } },
    };
  }

  worksheet.columns = [
    { width: 14 },
    { width: 12 },
    { width: 14 },
    { width: 18 },
    { width: 16 },
    { width: 16 },
    { width: 22 },
    { width: 18 },
    { width: 16 },
    { width: 24 },
  ];

  const filename = `Relatorio_Descarga_FerroviaAtiva_${new Date().toISOString().slice(0, 10)}.xlsx`;
  await downloadWorkbook(workbook, filename);
};

/**
 * 2. Exporta Relatório de Pesagem de Balança & Comparativo Digital (legado mantido para compatibilidade)
 */
export const exportRelatorioBalancaComparativoExcel = async (
  trains: TrainForecast[],
  filters: ReportFilterOptions
) => {
  await exportComparativosFinalizadosConsolidadoExcel(
    trains,
    `${filters.periodLabel} | Terminal: ${filters.terminalFilter}`
  );
};

/**
 * 3. Exporta Relatório de Aceites e Lotes FIPS (legado mantido para compatibilidade)
 */
export const exportRelatorioAceitesExcel = async (
  lots: TrainAcceptanceLot[],
  _filters: ReportFilterOptions
) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FERROVIA ATIVA - Sistema Ferroviário';

  const worksheet = workbook.addWorksheet('Lotes de Aceite', {
    properties: { tabColor: { argb: 'FF0284C7' } },
  });

  worksheet.mergeCells('A1:K1');
  const titleCell = worksheet.getCell('A1');
  titleCell.value = 'FERROVIA ATIVA — RELATÓRIO DE ACEITES E LOTES FISCAIS (FIPS)';
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF08213D' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  worksheet.getRow(1).height = 32;

  const headers = [
    'DATA ACEITE',
    'HORA',
    'TERMINAL',
    'PREFIXO DO TREM',
    'CLIENTE',
    'CNPJ TRANSBORDO',
    'ORIGEM',
    'MERCADORIA',
    'VAGÕES',
    'PESO LÍQUIDO (TN)',
    'QTD NOTAS FISCAIS',
  ];

  worksheet.getRow(3).values = headers;
  const headerRow = worksheet.getRow(3);
  headerRow.height = 24;
  headerRow.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };

  for (let c = 1; c <= headers.length; c++) {
    const cell = headerRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0284C7' } };
  }

  let totalVagoes = 0;
  let totalTn = 0;
  let totalNfs = 0;

  lots.forEach((lot, i) => {
    const rowNum = i + 4;
    const row = worksheet.getRow(rowNum);
    const tn = lot.netWeightTn || 0;
    const vagoes = lot.wagonsCount || 0;
    const nfs = lot.nfsCount || 0;

    totalVagoes += vagoes;
    totalTn += tn;
    totalNfs += nfs;

    row.values = [
      lot.date,
      lot.acceptanceTime,
      lot.terminalUnit || 'TEG',
      lot.trainCode,
      lot.client,
      lot.cnpjTransbordo || '-',
      lot.originName || '-',
      lot.commodity || lot.product || '-',
      vagoes,
      Number(tn.toFixed(2)),
      nfs,
    ];

    row.height = 19;
    row.font = { name: 'Calibri', size: 9 };
    row.getCell(9).alignment = { horizontal: 'center' };
    row.getCell(10).alignment = { horizontal: 'right' };
    row.getCell(10).numFmt = '#,##0.00';
    row.getCell(11).alignment = { horizontal: 'center' };
  });

  const totalRow = worksheet.getRow(lots.length + 4);
  totalRow.values = [
    'TOTAL GERAL',
    '',
    '',
    '',
    `${lots.length} lotes`,
    '',
    '',
    '',
    totalVagoes,
    Number(totalTn.toFixed(2)),
    totalNfs,
  ];
  totalRow.height = 22;
  totalRow.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF08213D' } };
  totalRow.getCell(10).numFmt = '#,##0.00';

  for (let c = 1; c <= headers.length; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCBD5E1' } };
  }

  worksheet.columns = [
    { width: 14 },
    { width: 10 },
    { width: 12 },
    { width: 16 },
    { width: 16 },
    { width: 22 },
    { width: 26 },
    { width: 16 },
    { width: 12 },
    { width: 18 },
    { width: 18 },
  ];

  const filename = `Relatorio_Aceites_FIPS_${new Date().toISOString().slice(0, 10)}.xlsx`;
  await downloadWorkbook(workbook, filename);
};
