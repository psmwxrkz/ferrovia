import ExcelJS from 'exceljs';
import { TrainForecast } from '../types';

/**
 * Gera e realiza o download da planilha modelo base padrão do site para confecção de comparativos.
 * 
 * Ordem das colunas:
 * Linha 1 = Cabeçalho com borda e background de cor diferente, em negrito.
 * Coluna A = Placa Vagão (remover duplicadas da placa junto com os dados ao lado caso haja vagões repetidos nessa coluna A)
 * Coluna B = Cliente
 * Coluna C = Origem Transbordo
 * Coluna D = Bruto Origem
 * Coluna E = Tara Origem
 * 
 * Linha 2+ = Dados a serem imputados pelo usuário.
 */
export async function downloadPlanilhaBaseComparativo(train?: TrainForecast): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Ferrovia Ativa - Baltech Solutions';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('BASE_Ferrovia_Ativa', {
    views: [{ showGridLines: true }],
    properties: {
      tabColor: { argb: 'FF1E3A8A' },
      defaultRowHeight: 20,
    },
  });

  // Configuração das larguras das colunas
  worksheet.columns = [
    { key: 'placa', width: 22 },    // Coluna A: Placa Vagão
    { key: 'cliente', width: 24 },  // Coluna B: Cliente
    { key: 'origem', width: 30 },   // Coluna C: Origem Transbordo
    { key: 'bruto', width: 20 },    // Coluna D: Bruto Origem
    { key: 'tara', width: 20 },     // Coluna E: Tara Origem
  ];

  // Linha 1: Cabeçalho
  const headerRow = worksheet.getRow(1);
  headerRow.height = 28;
  headerRow.values = [
    'PLACA VAGÃO',
    'CLIENTE',
    'ORIGEM TRANSBORDO',
    'BRUTO ORIGEM',
    'TARA ORIGEM',
  ];

  // Estilização da linha 1 (cabeçalho) com borda e background de cor diferente, em negrito
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    cell.font = {
      name: 'Calibri',
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E3A8A' }, // Azul Escuro Corporativo / Marinho
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: false,
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0F172A' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  // Pre-formata linhas subsequentes (2 até 60) com bordas limpas para digitação ou colagem
  for (let r = 2; r <= 60; r++) {
    const row = worksheet.getRow(r);
    row.height = 20;
    for (let c = 1; c <= 5; c++) {
      const cell = row.getCell(c);
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (c === 1) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (c === 2 || c === 3) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '#,##0';
      }
    }
  }

  // Gera o buffer e dispara o download no navegador
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  const trainSuffix = train?.trainCode ? `_${train.trainCode}` : '';
  anchor.download = `Base_Comparativo${trainSuffix}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.URL.revokeObjectURL(url);
}
