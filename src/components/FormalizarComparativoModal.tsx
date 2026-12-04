import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { TrainForecast, WagonItem } from '../types';
import {
  extractTextFromPDF,
  parseDCLText,
  parseCTEText,
  normalizeCityName,
  isValidOriginCity,
  getFilesFromDataTransferItems,
  ExtractedDCLData,
  ExtractedCTEData,
} from '../utils/pdfParser';
import { validateMRSSpreadsheet, MrsValidationSummary } from '../utils/mrsValidation';
import {
  X,
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ShieldAlert,
  Check,
  ChevronDown,
  ChevronUp,
  Filter,
  Sparkles,
  Trash2,
  MapPin,
  FileText,
  FolderOpen,
  FolderPlus,
  Loader2,
  Lock,
  Download,
} from 'lucide-react';
import { downloadPlanilhaBaseComparativo } from '../utils/exportPlanilhaBaseComparativo';

interface FormalizarComparativoModalProps {
  train: TrainForecast;
  onClose: () => void;
  onConfirm: (wagons: WagonItem[]) => void;
}

// Helper to normalize numeric weights from any string/number removing commas and points
function parseWeightKg(val: any): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  
  if (typeof val === 'number') {
    if (isNaN(val) || val <= 0) return undefined;
    // If in tons (e.g. 126.5 or 28.32), convert to kg
    if (val < 400) return Math.round(val * 1000);
    return Math.round(val);
  }

  let str = String(val).trim();
  if (!str) return undefined;

  // Remove any letters (like kg, t, ton)
  str = str.replace(/[a-zA-Z]/g, '').trim();
  if (!str) return undefined;

  // Remove spaces
  str = str.replace(/\s+/g, '');

  // If Brazilian decimal format e.g. "126.500,00" or "28.320,00"
  if (str.includes('.') && str.includes(',')) {
    // 126.500,00 -> remove thousand dot, drop comma decimals
    const [intPart] = str.split(',');
    str = intPart.replace(/\./g, '');
  } else if (str.includes(',')) {
    // E.g. "126,500" or "126000,00" or "28,320" or "126,5"
    const [intPart, decPart] = str.split(',');
    if (decPart && (decPart.length === 3 || decPart.length === 0)) {
      // 126,500 -> 126500 kg
      str = intPart + decPart;
    } else if (decPart && (decPart === '00' || decPart === '0')) {
      // 126000,00 -> 126000
      str = intPart;
    } else if (parseInt(intPart, 10) < 400 && decPart) {
      // 126,5 -> 126.5 tons -> 126500 kg
      const tons = parseFloat(`${intPart}.${decPart}`);
      if (!isNaN(tons)) return Math.round(tons * 1000);
    } else {
      str = intPart;
    }
  } else if (str.includes('.')) {
    // E.g. "126.500" or "28.320" or "126.5"
    const [intPart, decPart] = str.split('.');
    if (decPart && decPart.length === 3 && parseInt(intPart, 10) > 0 && parseInt(intPart, 10) < 400) {
      // 126.500 -> 126500
      str = intPart + decPart;
    } else if (parseInt(intPart, 10) < 400 && decPart) {
      // 126.5 -> 126.5 tons -> 126500 kg
      const tons = parseFloat(`${intPart}.${decPart}`);
      if (!isNaN(tons)) return Math.round(tons * 1000);
    } else {
      str = str.replace(/\./g, '');
    }
  }

  const cleanDigits = str.replace(/[^0-9]/g, '');
  if (!cleanDigits) return undefined;

  let num = parseInt(cleanDigits, 10);
  if (isNaN(num) || num <= 0) return undefined;

  if (num < 400) {
    num = num * 1000;
  }
  return num;
}

// Format VLI plate with standard HFE prefix
function formatVLIPlate(rawPlate: any): string {
  if (rawPlate === null || rawPlate === undefined) return '';
  let str = String(rawPlate).trim().toUpperCase();
  if (!str) return '';

  // Remove spaces
  str = str.replace(/\s+/g, '');

  // If pure numbers: "742013" -> "HFE-742013"
  if (/^[0-9]+$/.test(str)) {
    return `HFE-${str}`;
  }

  // If starts with HFE
  if (str.startsWith('HFE')) {
    const digitsOrRest = str.substring(3).replace(/^[-_\s]/, '');
    if (digitsOrRest) {
      return `HFE-${digitsOrRest}`;
    }
    return 'HFE';
  }

  // If starts with other letters like FAD, GDT, etc.
  if (/^[A-Z]{2,4}[-_]?[0-9]+$/.test(str)) {
    return str.replace(/^([A-Z]+)[-_]?([0-9]+)$/, '$1-$2');
  }

  // Fallback
  return `HFE-${str.replace(/^[-_\s]/, '')}`;
}

// Format RUMO plate
function formatRUMOPlate(rawPlate: any): string {
  if (rawPlate === null || rawPlate === undefined) return '';
  let str = String(rawPlate).trim().toUpperCase();
  if (!str) return '';

  // Remove spaces
  str = str.replace(/\s+/g, '');

  if (/^[A-Z]{2,4}[-_]?[0-9]+$/.test(str)) {
    return str.replace(/^([A-Z]+)[-_]?([0-9]+)$/, '$1-$2');
  }

  return str;
}

// Format MRS plate concatenating Prefix (Col G) and Number (Col F)
function formatMRSPlate(rawPrefix: any, rawNumber: any): string {
  const pStr = rawPrefix !== null && rawPrefix !== undefined ? String(rawPrefix).trim().toUpperCase() : '';
  const nStr = rawNumber !== null && rawNumber !== undefined ? String(rawNumber).trim().toUpperCase() : '';

  if (!pStr && !nStr) return '';

  const cleanPrefix = pStr.replace(/[^A-Z0-9]/g, '');
  const cleanNum = nStr.replace(/[^0-9A-Z]/g, '');

  if (cleanPrefix && cleanNum) {
    return `${cleanPrefix}-${cleanNum}`;
  }
  if (cleanPrefix) return cleanPrefix;
  return cleanNum;
}

// Helper to normalize weights for MRS spreadsheets:
// Removes commas and converts decimal tons to integer kg
// E.g.: "127,44" -> 127440, "28,4" -> 28400, 127.44 -> 127440
function parseMRSWeightKg(val: any): number | undefined {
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

// Client mapping for Column M (VLI) or Column R (RUMO)
// Apenas CARGILL e LOUIS DREYFUS são puxados automaticamente da planilha
function parseClientCode(rawClient: any): { code: string; isAnalise: boolean } {
  if (rawClient === null || rawClient === undefined) return { code: '(ANALISAR)', isAnalise: true };
  const str = String(rawClient).trim().toUpperCase();
  if (!str) return { code: '(ANALISAR)', isAnalise: true };

  if (
    str.includes('LOUIS') ||
    str.includes('DREYFUS') ||
    str.includes('LDC')
  ) {
    return { code: 'LDC', isAnalise: false };
  }

  if (
    str.includes('CARGILL') ||
    str.includes('CGL')
  ) {
    return { code: 'CGL', isAnalise: false };
  }

  // Qualquer outro cliente além de CARGILL ou LOUIS DREYFUS -> (ANALISAR)
  return { code: '(ANALISAR)', isAnalise: true };
}

// Formats client(s) and origin city according to operational rules:
// - CARGILL -> CGL
// - LOUIS DREYFUS -> LDC
// - Both CARGILL and LOUIS DREYFUS -> CGL/LDC
// - Any other client (or unmapped) -> (ANALISAR)
// Output examples:
// CGL/LDC GUARÁ
// LDC RONDONOPOLIS
// CGL PEDERNEIRAS
// (ANALISAR) GUARÁ
// (ANALISAR) UBERABA
// (ANALISAR) PEDERNEIRAS
function formatClientOriginString(clients: string[], originCity?: string): string {
  const city = (originCity || '').trim().toUpperCase();

  // If any client was marked as (ANALISAR) or is an unrecognized client:
  const hasAnalise = clients.some(
    (c) => !c || c === '(ANALISAR)' || c.includes('(ANALISAR)') || (c !== 'CGL' && c !== 'LDC' && c !== 'CGL/LDC')
  );

  let clientPart = '';
  if (hasAnalise || clients.length === 0) {
    clientPart = '(ANALISAR)';
  } else {
    const hasCgl = clients.some((c) => c === 'CGL' || c.includes('CGL'));
    const hasLdc = clients.some((c) => c === 'LDC' || c.includes('LDC'));

    if (hasCgl && hasLdc) {
      clientPart = 'CGL/LDC';
    } else if (hasLdc) {
      clientPart = 'LDC';
    } else if (hasCgl) {
      clientPart = 'CGL';
    } else {
      clientPart = '(ANALISAR)';
    }
  }

  if (!city) {
    return clientPart;
  }

  if (city === 'ANALISAR' || city === '(ANALISAR)') {
    if (clientPart === '(ANALISAR)') {
      return '(ANALISAR)';
    }
    return `${clientPart} ANALISAR`;
  }

  return `${clientPart} ${city}`.trim().toUpperCase();
}

// Matches wagon identification between spreadsheet and PDF extracted data (Cód. Vagão, Série-Vagão or Placa)
function matchWagon(plateOrCode1?: string, plateOrCode2?: string): boolean {
  if (!plateOrCode1 || !plateOrCode2) return false;
  const clean1 = String(plateOrCode1).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const clean2 = String(plateOrCode2).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean1 || !clean2) return false;

  if (clean1 === clean2) return true;
  if (clean1.includes(clean2) || clean2.includes(clean1)) return true;

  // Compare only numeric portion (e.g. "0334740" or "334740" vs "HPT-0334740" / "0334740")
  const num1 = clean1.replace(/[^0-9]/g, '').replace(/^0+/, '');
  const num2 = clean2.replace(/[^0-9]/g, '').replace(/^0+/, '');
  if (num1 && num2) {
    if (num1 === num2) return true;
    if (num1.length >= 4 && (num1.endsWith(num2) || num2.endsWith(num1))) return true;
  }

  // Also check if one contains a 5 to 7 digit sequence that matches the other
  const digits1 = clean1.match(/([0-9]{5,7})/);
  const digits2 = clean2.match(/([0-9]{5,7})/);
  if (digits1 && digits2) {
    const d1 = digits1[1].replace(/^0+/, '');
    const d2 = digits2[1].replace(/^0+/, '');
    if (d1 === d2) return true;
  }

  return false;
}

// Checks if a PDF extraction belongs to a wagon plate by testing all extracted identifiers
function matchPdfForWagon(p: ExtractedDCLData, plate: string): boolean {
  if (!plate) return false;
  if (p.fullWagonPlate && matchWagon(p.fullWagonPlate, plate)) return true;
  if (p.wagonCode && matchWagon(p.wagonCode, plate)) return true;
  if (p.subfolderName && matchWagon(p.subfolderName, plate)) return true;
  if (p.folderName && matchWagon(p.folderName, plate)) return true;
  if (p.fullPath && matchWagon(p.fullPath, plate)) return true;
  if (p.fileName && matchWagon(p.fileName, plate)) return true;
  return false;
}

export const FormalizarComparativoModal: React.FC<FormalizarComparativoModalProps> = ({
  train,
  onClose,
  onConfirm,
}) => {
  const isVLI = (train.railroad || '').toUpperCase().includes('VLI');
  const isRUMO = (train.railroad || '').toUpperCase().includes('RUMO');
  const isMRS = (train.railroad || '').toUpperCase().includes('MRS');

  // Detect terminal unit: TEAG vs TEG
  const isTEAG =
    (train.terminalName || '').toUpperCase().includes('TEAG') ||
    (train.terminalId || '').toUpperCase().includes('TEAG') ||
    ((train as any).terminalUnit || '').toUpperCase().includes('TEAG');

  const defaultVLIOrigin = isTEAG ? 'GUARÁ' : 'UBERABA';
  const defaultRumoOrigin = 'ANALISAR';
  const defaultMrsOrigin = 'ANALISAR';

  // Origin choice
  const initialOrigin = isVLI
    ? defaultVLIOrigin
    : isRUMO
    ? defaultRumoOrigin
    : isMRS
    ? defaultMrsOrigin
    : (train.origin || '');

  const [originChoice, setOriginChoice] = useState<string>(initialOrigin);
  const [customOrigin, setCustomOrigin] = useState<string>('');

  // File upload & parsing states
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [rawMatrix, setRawMatrix] = useState<any[][] | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [parsedWagons, setParsedWagons] = useState<WagonItem[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isBaseSpreadsheetDetected, setIsBaseSpreadsheetDetected] = useState<boolean>(false);

  // Athus MRS spreadsheet validation states
  const [mrsValidation, setMrsValidation] = useState<MrsValidationSummary | null>(null);
  const [mrsValidationFilter, setMrsValidationFilter] = useState<'ALL' | 'COL_F' | 'WEIGHTS'>('ALL');
  const [showAllMrsErrors, setShowAllMrsErrors] = useState<boolean>(false);
  const [allowMrsOverride, setAllowMrsOverride] = useState<boolean>(false);

  // PDF Invoices & DCL states for RUMO and CTE states for MRS
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);
  const [parsedPdfs, setParsedPdfs] = useState<ExtractedDCLData[]>([]);
  const [isProcessingPdfs, setIsProcessingPdfs] = useState(false);
  const [pdfProcessedCount, setPdfProcessedCount] = useState(0);
  const [detectedGeneralOrigin, setDetectedGeneralOrigin] = useState<string>('');
  const [detectedGeneralClient, setDetectedGeneralClient] = useState<string>('');
  const [uploadedFolderName, setUploadedFolderName] = useState<string | null>(null);
  const [cteDivergentCities, setCteDivergentCities] = useState<string[]>([]);
  const [cteDivergentClients, setCteDivergentClients] = useState<string[]>([]);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Helper to find specific wagon origin from PDF extractions
  const getOriginForWagon = (plate: string, defaultCity: string): string => {
    if (parsedPdfs.length > 0) {
      if (isMRS && detectedGeneralOrigin && detectedGeneralOrigin !== 'ANALISAR') {
        return detectedGeneralOrigin;
      }
      // 1. Direct wagon match
      const directMatch = parsedPdfs.find((p) => matchPdfForWagon(p, plate));
      if (directMatch && directMatch.detectedOrigin) {
        return directMatch.detectedOrigin;
      }

      // 2. Detected general origin from the batch of PDFs
      if (detectedGeneralOrigin && detectedGeneralOrigin !== 'ANALISAR') {
        return detectedGeneralOrigin;
      }
    }
    if (defaultCity && defaultCity !== 'ANALISAR') {
      return defaultCity;
    }
    if (detectedGeneralOrigin && detectedGeneralOrigin !== 'ANALISAR') {
      return detectedGeneralOrigin;
    }
    return isRUMO || isMRS ? 'ANALISAR' : defaultRumoOrigin;
  };

  // Parse VLI spreadsheet:
  // - Starts at row 11 in Excel (index 10)
  // - Col A (0): Wagon plate -> Add prefix "HFE" if missing
  // - Col C (2): Tare Origin (kg, remove commas)
  // - Col E (4): Gross Origin (kg, remove commas)
  // - Col M (12): Client (LOUIS DREYFUS/LOUIS/etc -> LDC, CARGILL/etc -> CGL, BIOSEV/other -> (ANALISAR))
  // - Groups repeated wagons (desmembres) and combines clients (e.g. CGL/LDC UBERABA)
  // - Deduplicates wagon plates at the end
  const parseVLI = (matrix: any[][], selectedOrigin: string): WagonItem[] => {
    const wagonMap = new Map<
      string,
      {
        wagonNumber: string;
        grossOriginWeightKg?: number;
        tareOriginKg?: number;
        clients: string[];
      }
    >();
    const wagonOrder: string[] = [];

    let startRowIndex = 10;
    if (matrix.length <= 10) {
      startRowIndex = 0;
    }

    for (let r = startRowIndex; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.length === 0) continue;

      // Col A (index 0): Placa dos vagões
      const rawPlate = row[0] !== null && row[0] !== undefined ? String(row[0]).trim() : '';
      if (!rawPlate) continue;

      const upperPlate = rawPlate.toUpperCase();
      if (
        upperPlate.includes('TOTAL') ||
        upperPlate.includes('SUBTOTAL') ||
        upperPlate.includes('RESUMO') ||
        upperPlate.includes('VAGÃO') ||
        upperPlate.includes('VAGAO') ||
        upperPlate.includes('PLACA') ||
        upperPlate.includes('DATA') ||
        upperPlate.includes('FERROVIA') ||
        upperPlate.includes('RELATÓRIO') ||
        upperPlate.includes('RELATORIO')
      ) {
        continue;
      }

      // Col C (index 2): Tara Origem
      const rawTare = row[2];

      // Col E (index 4): Peso Bruto Origem
      const rawGross = row[4];

      // Col M (index 12): Cliente
      const rawClient = row[12] !== null && row[12] !== undefined ? String(row[12]).trim() : '';

      // Format plate: ensure "HFE-" prefix
      const formattedPlate = formatVLIPlate(rawPlate);
      if (!formattedPlate || formattedPlate === 'HFE' || formattedPlate === 'HFE-') continue;

      // Identify Client according to VLI mapping rules:
      const clientInfo = parseClientCode(rawClient);
      const clientCode = clientInfo.code;

      const tareKg = parseWeightKg(rawTare);
      const grossKg = parseWeightKg(rawGross);

      if (wagonMap.has(formattedPlate)) {
        const existing = wagonMap.get(formattedPlate)!;
        if (clientCode && !existing.clients.includes(clientCode)) {
          existing.clients.push(clientCode);
        }
        if (!existing.grossOriginWeightKg && grossKg) existing.grossOriginWeightKg = grossKg;
        if (!existing.tareOriginKg && tareKg) existing.tareOriginKg = tareKg;
      } else {
        wagonOrder.push(formattedPlate);
        wagonMap.set(formattedPlate, {
          wagonNumber: formattedPlate,
          grossOriginWeightKg: grossKg,
          tareOriginKg: tareKg,
          clients: clientCode ? [clientCode] : ['(ANALISAR)'],
        });
      }
    }

    const generatedList: WagonItem[] = [];
    let seq = 1;

    for (const plate of wagonOrder) {
      const data = wagonMap.get(plate)!;
      const originCity = (selectedOrigin || train.origin || '').trim();
      const clientCode = data.clients && data.clients.length > 0 ? data.clients.join('/') : (train.client || '');

      const gross = data.grossOriginWeightKg;
      const tare = data.tareOriginKg || 28000;
      const nominal = gross ? gross - tare : 126000 - tare;

      generatedList.push({
        id: `${train.trainCode}-wag-${seq}-${Date.now()}`,
        sequence: seq,
        wagonNumber: plate,
        wagonType: seq === 1 ? 'MADRINHA' : 'PADRAO',
        commodity: train.commodity,
        nominalWeightKg: nominal,
        tareKg: tare,
        grossOriginWeightKg: gross,
        tareOriginKg: data.tareOriginKg,
        originName: originCity || 'ANALISAR',
        client: clientCode || '(ANALISAR)',
        grossTerminalWeightKg: undefined,
        tareTerminalKg: undefined,
        netWeightKg: undefined,
        varianceKg: undefined,
        optionNumber: undefined,
        observation: '',
        isDischarged: false,
        hasDeparted: false,
        inspectionStatus: 'OK',
      });
      seq++;
    }

    return generatedList;
  };

  // Parse RUMO spreadsheet:
  // - Starts at row 2 (index 1 in 0-based indexing; row 1 is header)
  // - Col B (index 1): Placa dos vagões (remove duplicadas no final / agrupa desmembres)
  // - Col D (index 3): Peso Tara origem dos vagões
  // - Col F (index 5): Peso Bruto origem dos vagões
  // - Col R (index 17): Cliente dos vagões (CGL, LDC, BIOSEV, etc.)
  // - Origin from PDF analysis (Município do Expedidor) or fallback
  const parseRUMO = (matrix: any[][], currentOrigin: string): WagonItem[] => {
    const wagonMap = new Map<
      string,
      {
        wagonNumber: string;
        grossOriginWeightKg?: number;
        tareOriginKg?: number;
        clients: string[];
      }
    >();
    const wagonOrder: string[] = [];

    // RUMO starts from row 2 (index 1)
    let startRowIndex = 1;
    if (matrix.length <= 1) {
      startRowIndex = 0;
    }

    for (let r = startRowIndex; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.length === 0) continue;

      // Col B (index 1): Placa dos vagões
      const rawPlate = row[1] !== null && row[1] !== undefined ? String(row[1]).trim() : '';
      if (!rawPlate) continue;

      const upperPlate = rawPlate.toUpperCase();
      if (
        upperPlate.includes('TOTAL') ||
        upperPlate.includes('SUBTOTAL') ||
        upperPlate.includes('RESUMO') ||
        upperPlate.includes('VAGÃO') ||
        upperPlate.includes('VAGAO') ||
        upperPlate.includes('PLACA') ||
        upperPlate.includes('DATA') ||
        upperPlate.includes('FERROVIA') ||
        upperPlate.includes('RELATÓRIO') ||
        upperPlate.includes('RELATORIO') ||
        upperPlate.includes('CODIGO') ||
        upperPlate.includes('CÓDIGO')
      ) {
        continue;
      }

      // Col D (index 3): Peso Tara Origem
      const rawTare = row[3];

      // Col F (index 5): Peso Bruto Origem
      const rawGross = row[5];

      // Col R (index 17): Cliente dos vagões
      const rawClient = row[17] !== null && row[17] !== undefined ? String(row[17]).trim() : '';

      const formattedPlate = formatRUMOPlate(rawPlate);
      if (!formattedPlate) continue;

      const clientInfo = parseClientCode(rawClient);
      const clientCode = clientInfo.code;

      const tareKg = parseWeightKg(rawTare);
      const grossKg = parseWeightKg(rawGross);

      if (wagonMap.has(formattedPlate)) {
        // Repeated wagon row (desmembre / multiple invoices) -> Group & deduplicate
        const existing = wagonMap.get(formattedPlate)!;
        if (clientCode && !existing.clients.includes(clientCode)) {
          existing.clients.push(clientCode);
        }
        if (!existing.grossOriginWeightKg && grossKg) existing.grossOriginWeightKg = grossKg;
        if (!existing.tareOriginKg && tareKg) existing.tareOriginKg = tareKg;
      } else {
        wagonOrder.push(formattedPlate);
        wagonMap.set(formattedPlate, {
          wagonNumber: formattedPlate,
          grossOriginWeightKg: grossKg,
          tareOriginKg: tareKg,
          clients: clientCode ? [clientCode] : ['(ANALISAR)'],
        });
      }
    }

    const generatedList: WagonItem[] = [];
    let seq = 1;

    for (const plate of wagonOrder) {
      const data = wagonMap.get(plate)!;

      // Find origin city from PDF invoices or fallback
      const detectedCity = getOriginForWagon(plate, currentOrigin);
      const originCity = detectedCity || (isRUMO ? 'ANALISAR' : currentOrigin || train.origin || 'ANALISAR');
      const clientCode = data.clients && data.clients.length > 0 ? data.clients.join('/') : (train.client || '');

      const gross = data.grossOriginWeightKg;
      const tare = data.tareOriginKg || 28000;
      const nominal = gross ? gross - tare : 126000 - tare;

      generatedList.push({
        id: `${train.trainCode}-wag-${seq}-${Date.now()}`,
        sequence: seq,
        wagonNumber: plate,
        wagonType: seq === 1 ? 'MADRINHA' : 'PADRAO',
        commodity: train.commodity,
        nominalWeightKg: nominal,
        tareKg: tare,
        grossOriginWeightKg: gross,
        tareOriginKg: data.tareOriginKg,
        originName: originCity || 'ANALISAR',
        client: clientCode || '(ANALISAR)',
        grossTerminalWeightKg: undefined,
        tareTerminalKg: undefined,
        netWeightKg: undefined,
        varianceKg: undefined,
        optionNumber: undefined,
        observation: '',
        isDischarged: false,
        hasDeparted: false,
        inspectionStatus: 'OK',
      });
      seq++;
    }

    return generatedList;
  };

  // Specialized parser for MRS:
  // - Starts at Row 2 in Excel (index 1), Row 1 is header
  // - Col F (index 5): Plate number
  // - Col G (index 6): Plate prefix -> Concatenate Col G (prefix) + Col F (number)
  // - Col H (index 7): Tare weight (converts commas, e.g. 28,4 -> 28400)
  // - Col I (index 8): Gross weight (converts commas, e.g. 127,44 -> 127440)
  // - In MRS, all wagons share the same municipality from CTEs (or ANALISAR)
  const parseMRS = (matrix: any[][], currentOrigin: string, overrideClient?: string): WagonItem[] => {
    const wagonMap = new Map<
      string,
      {
        wagonNumber: string;
        grossOriginWeightKg?: number;
        tareOriginKg?: number;
      }
    >();
    const wagonOrder: string[] = [];

    // Header is on row 1 (index 0). Data begins on row 2 (index 1).
    let startRowIndex = 1;
    if (matrix.length <= 1) {
      startRowIndex = 0;
    }

    for (let r = startRowIndex; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.length === 0) continue;

      // Col F: index 5 (Number)
      // Col G: index 6 (Prefix)
      const rawNum = row[5];
      const rawPrefix = row[6];
      const rawTare = row[7];
      const rawGross = row[8];

      const formattedPlate = formatMRSPlate(rawPrefix, rawNum);
      if (!formattedPlate) continue;

      const upper = formattedPlate.toUpperCase();
      if (
        upper.includes('TOTAL') ||
        upper.includes('SUBTOTAL') ||
        upper.includes('RESUMO') ||
        upper.includes('VAGÃO') ||
        upper.includes('VAGAO') ||
        upper.includes('PLACA') ||
        upper.includes('DATA') ||
        upper.includes('RELATÓRIO') ||
        upper.includes('RELATORIO') ||
        upper.includes('PREFIXO') ||
        upper.includes('SERIE') ||
        upper.includes('SÉRIE')
      ) {
        continue;
      }

      const tareKg = parseMRSWeightKg(rawTare);
      const grossKg = parseMRSWeightKg(rawGross);

      if (wagonMap.has(formattedPlate)) {
        const existing = wagonMap.get(formattedPlate)!;
        if (!existing.grossOriginWeightKg && grossKg) existing.grossOriginWeightKg = grossKg;
        if (!existing.tareOriginKg && tareKg) existing.tareOriginKg = tareKg;
      } else {
        wagonOrder.push(formattedPlate);
        wagonMap.set(formattedPlate, {
          wagonNumber: formattedPlate,
          grossOriginWeightKg: grossKg,
          tareOriginKg: tareKg,
        });
      }
    }

    const effectiveClient =
      (overrideClient !== undefined ? overrideClient : '') ||
      (detectedGeneralClient !== undefined ? detectedGeneralClient : '') ||
      (cteDivergentClients.length > 1 ? '(ANALISAR)' : parseClientCode(train.client).code);

    const effectiveOrigin =
      (currentOrigin && currentOrigin !== 'ANALISAR' && isValidOriginCity(currentOrigin) ? currentOrigin : '') ||
      (detectedGeneralOrigin && detectedGeneralOrigin !== 'ANALISAR' && isValidOriginCity(detectedGeneralOrigin) ? detectedGeneralOrigin : '') ||
      'ANALISAR';

    const generatedList: WagonItem[] = [];
    let seq = 1;

    for (const plate of wagonOrder) {
      const data = wagonMap.get(plate)!;
      const gross = data.grossOriginWeightKg;
      const tare = data.tareOriginKg || 28000;
      const nominal = gross ? gross - tare : 126000 - tare;

      generatedList.push({
        id: `${train.trainCode}-wag-${seq}-${Date.now()}`,
        sequence: seq,
        wagonNumber: plate,
        wagonType: seq === 1 ? 'MADRINHA' : 'PADRAO',
        commodity: train.commodity,
        nominalWeightKg: nominal,
        tareKg: tare,
        grossOriginWeightKg: gross,
        tareOriginKg: data.tareOriginKg,
        originName: effectiveOrigin || 'ANALISAR',
        client: effectiveClient || '(ANALISAR)',
        grossTerminalWeightKg: undefined,
        tareTerminalKg: undefined,
        netWeightKg: undefined,
        varianceKg: undefined,
        optionNumber: undefined,
        observation: '',
        isDischarged: false,
        hasDeparted: false,
        inspectionStatus: 'OK',
      });
      seq++;
    }

    return generatedList;
  };

  // Generic / Default parser for other spreadsheets
  const parseGeneric = (matrix: any[][], selectedOrigin: string): WagonItem[] => {
    const generatedList: WagonItem[] = [];

    matrix.forEach((row, rowIndex) => {
      if (!row || row.length === 0) return;

      const rowStr = row
        .map((cell) => (cell !== null && cell !== undefined ? String(cell).trim() : ''))
        .join(' ');
      const upper = rowStr.toUpperCase();

      if (
        (upper.includes('PLACA') ||
          upper.includes('VAGAO') ||
          upper.includes('SEQUENCIA') ||
          upper.includes('FERROVIA') ||
          upper.includes('TREM')) &&
        rowIndex < 5
      ) {
        return;
      }

      let wagonNumber = '';
      const clientCode = parseClientCode(train.client).code;
      let originName = selectedOrigin || train.origin || 'RONDONOPOLIS';
      let grossOriginWeightKg: number | undefined = undefined;
      let tareOriginKg: number | undefined = undefined;

      for (let c = 0; c < row.length; c++) {
        const rawCell = row[c];
        if (rawCell === null || rawCell === undefined) continue;

        const cellStr = String(rawCell).trim();
        if (!cellStr) continue;

        if (!wagonNumber && /[a-zA-Z]{2,4}[-_\s]?[0-9]{4,7}/.test(cellStr)) {
          wagonNumber = cellStr.toUpperCase().replace(/\s+/g, '-');
          continue;
        }

        const val = parseWeightKg(cellStr);
        if (val) {
          if (val >= 45000 && val <= 200000) {
            if (grossOriginWeightKg === undefined) {
              grossOriginWeightKg = val;
            }
          } else if (val >= 10000 && val < 45000) {
            if (tareOriginKg === undefined) {
              tareOriginKg = val;
            }
          }
        }
      }

      if (wagonNumber || grossOriginWeightKg !== undefined) {
        const seq = generatedList.length + 1;
        if (!wagonNumber) {
          wagonNumber = `VAG-${100000 + seq * 31}`;
        }

        generatedList.push({
          id: `${train.trainCode}-wag-${seq}-${Date.now()}`,
          sequence: seq,
          wagonNumber,
          wagonType: seq === 1 ? 'MADRINHA' : 'PADRAO',
          commodity: train.commodity,
          nominalWeightKg: (grossOriginWeightKg || 126000) - (tareOriginKg || 28000),
          tareKg: tareOriginKg || 28000,
          grossOriginWeightKg: grossOriginWeightKg,
          tareOriginKg: tareOriginKg,
          originName: originName || 'RONDONOPOLIS',
          client: clientCode || train.client || '(ANALISAR)',
          grossTerminalWeightKg: undefined,
          tareTerminalKg: undefined,
          netWeightKg: undefined,
          varianceKg: undefined,
          optionNumber: undefined,
          observation: '',
          isDischarged: false,
          hasDeparted: false,
          inspectionStatus: 'OK',
        });
      }
    });

    return generatedList;
  };

  // Helper para normalizar strings (remover acentos, espaços extras e converter para maiúsculas)
  const normStr = (val: any): string => {
    if (val === null || val === undefined) return '';
    return String(val)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  };

  // Helper para verificar se a planilha anexada é a Planilha Base Padrão do site
  const isBaseTemplateSpreadsheet = (
    matrix: any[][],
    sheetName?: string,
    fileName?: string
  ): boolean => {
    // 1. Pelo nome da worksheet (ex: 'BASE_Ferrovia_Ativa', 'Planilha Base', etc.)
    if (sheetName) {
      const s = normStr(sheetName);
      if (
        s.includes('BASE') ||
        s.includes('FERROVIA ATIVA') ||
        s.includes('FERROVIAATIVA') ||
        s.includes('PLANILHA BASE') ||
        s.includes('COMPARATIVO BASE') ||
        s.includes('MODELO BASE') ||
        s.includes('MODELO')
      ) {
        return true;
      }
    }

    // 2. Pelo nome do arquivo (ex: 'Base_Comparativo.xlsx', 'Planilha_Base_Comparativo.xlsx')
    if (fileName) {
      const f = normStr(fileName);
      if (
        f.includes('BASE COMPARATIVO') ||
        f.includes('PLANILHA BASE') ||
        f.includes('MODELO BASE') ||
        f.startsWith('BASE') ||
        f.includes(' BASE')
      ) {
        return true;
      }
    }

    if (!matrix || matrix.length === 0) return false;

    // 3. Pelo padrão que temos no cabeçalho (busca nas primeiras 5 linhas)
    const maxScan = Math.min(matrix.length, 5);
    for (let r = 0; r < maxScan; r++) {
      const row = matrix[r] || [];
      if (!row || row.length === 0) continue;

      const colA = normStr(row[0]);
      const colB = normStr(row[1]);
      const colC = normStr(row[2]);
      const colD = normStr(row[3]);
      const colE = normStr(row[4]);

      // Ordem padrão da Planilha Base:
      // Coluna A = Placa Vagão
      // Coluna B = Cliente
      // Coluna C = Origem Transbordo
      // Coluna D = Bruto Origem
      // Coluna E = Tara Origem
      const isPlacaA = colA.includes('PLACA') || colA.includes('VAGAO') || colA.includes('VAG');
      const isClienteB = colB.includes('CLI') || colB.includes('CLIENTE');
      const isOrigemC = colC.includes('ORIGEM') || colC.includes('TRANSBORDO');
      const isBrutoD = colD.includes('BRUTO');
      const isTaraE = colE.includes('TARA');

      // Combinações que identificam inequivocamente a Planilha Base
      if (isPlacaA && (isClienteB || isOrigemC || isBrutoD || isTaraE)) {
        return true;
      }
      if (isOrigemC && (isBrutoD || isTaraE)) {
        return true;
      }
      if (colA === 'PLACA VAGAO' || (colA.includes('PLACA') && colB.includes('CLIENTE'))) {
        return true;
      }
    }

    return false;
  };

  // Parser especializado para a Planilha Base do site
  // Coluna A (index 0) = Placa do vagão (remover duplicadas da placa junto com os dados ao lado caso haja vagões repetidos nessa coluna A)
  // Coluna B (index 1) = Cliente
  // Coluna C (index 2) = Origem Transbordo
  // Coluna D (index 3) = Bruto Origem
  // Coluna E (index 4) = Tara Origem
  const parseBaseSpreadsheet = (matrix: any[][], currentOrigin: string): WagonItem[] => {
    const wagonMap = new Map<
      string,
      {
        wagonNumber: string;
        client: string;
        origin: string;
        grossOriginWeightKg?: number;
        tareOriginKg?: number;
      }
    >();
    const wagonOrder: string[] = [];

    // Localiza dinamicamente a linha de cabeçalho
    let headerRowIndex = -1;
    const maxScan = Math.min(matrix.length, 5);
    for (let i = 0; i < maxScan; i++) {
      const row = matrix[i] || [];
      const colA = normStr(row[0]);
      const colB = normStr(row[1]);
      const colC = normStr(row[2]);
      const colD = normStr(row[3]);
      const colE = normStr(row[4]);
      if (
        (colA.includes('PLACA') || colA.includes('VAGAO') || colA.includes('VAG')) &&
        (colB.includes('CLI') || colC.includes('ORIGEM') || colD.includes('BRUTO') || colE.includes('TARA'))
      ) {
        headerRowIndex = i;
        break;
      }
      if (colA === 'PLACA VAGAO' || colA === 'PLACA') {
        headerRowIndex = i;
        break;
      }
    }

    const startRowIndex = headerRowIndex >= 0 ? headerRowIndex + 1 : 1;

    for (let r = startRowIndex; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.length === 0) continue;

      // Coluna A: Placa
      const rawPlate = row[0] !== null && row[0] !== undefined ? String(row[0]).trim() : '';
      if (!rawPlate) continue;

      const upperPlate = rawPlate.toUpperCase();
      if (
        upperPlate.includes('TOTAL') ||
        upperPlate.includes('SUBTOTAL') ||
        upperPlate.includes('RESUMO') ||
        upperPlate.includes('PLACA VAG') ||
        upperPlate === 'PLACA'
      ) {
        continue;
      }

      let formattedPlate = upperPlate.replace(/\s+/g, '');
      if (formattedPlate.length < 3) continue;

      // Se for trem VLI e placa puramente numérica: adiciona HFE
      if (isVLI && /^[0-9]+$/.test(formattedPlate)) {
        formattedPlate = `HFE-${formattedPlate}`;
      }

      // REGRA: "coluna A = placa vagão (remover duplicadas da placa junto com os dados ao lado, caso haja vagões repetidos nessa coluna A)"
      if (wagonMap.has(formattedPlate)) {
        continue;
      }

      // Coluna B: Cliente
      const rawClient = row[1] !== null && row[1] !== undefined ? String(row[1]).trim() : '';
      let clientCode = '(ANALISAR)';
      if (rawClient) {
        const parsed = parseClientCode(rawClient);
        if (!parsed.isAnalise) {
          clientCode = parsed.code;
        } else {
          clientCode = rawClient.toUpperCase();
        }
      } else {
        clientCode = train.client || '(ANALISAR)';
      }

      // Coluna C: Origem Transbordo
      const rawOrigin = row[2] !== null && row[2] !== undefined ? String(row[2]).trim() : '';
      const originCity = rawOrigin ? normalizeCityName(rawOrigin) : (currentOrigin || train.origin || 'ANALISAR');

      // Coluna D: Bruto Origem
      const rawGross = row[3];
      const grossKg = parseWeightKg(rawGross);

      // Coluna E: Tara Origem
      const rawTare = row[4];
      const tareKg = parseWeightKg(rawTare);

      wagonOrder.push(formattedPlate);
      wagonMap.set(formattedPlate, {
        wagonNumber: formattedPlate,
        client: clientCode || '(ANALISAR)',
        origin: originCity || 'ANALISAR',
        grossOriginWeightKg: grossKg,
        tareOriginKg: tareKg,
      });
    }

    const generatedList: WagonItem[] = [];
    let seq = 1;

    for (const plate of wagonOrder) {
      const data = wagonMap.get(plate)!;
      const tare = data.tareOriginKg || 28000;
      const gross = data.grossOriginWeightKg;
      const nominal = gross ? gross - tare : 126000 - tare;

      generatedList.push({
        id: `${train.trainCode}-wag-${seq}-${Date.now()}`,
        sequence: seq,
        wagonNumber: data.wagonNumber,
        wagonType: seq === 1 ? 'MADRINHA' : 'PADRAO',
        commodity: train.commodity,
        nominalWeightKg: nominal,
        tareKg: tare,
        grossOriginWeightKg: gross,
        tareOriginKg: data.tareOriginKg,
        originName: data.origin || currentOrigin || train.origin || 'ANALISAR',
        client: data.client || train.client || '(ANALISAR)',
        grossTerminalWeightKg: undefined,
        tareTerminalKg: undefined,
        netWeightKg: undefined,
        varianceKg: undefined,
        optionNumber: undefined,
        observation: '',
        isDischarged: false,
        hasDeparted: false,
        inspectionStatus: 'OK',
      });
      seq++;
    }

    return generatedList;
  };

  // Main dispatcher to parse matrix
  const parseRowsData = (
    matrix: any[][],
    currentOrigin: string,
    sheetName?: string,
    fileName?: string
  ) => {
    if (!matrix || matrix.length === 0) {
      setParseError('A planilha selecionada está vazia.');
      setParsedWagons([]);
      setMrsValidation(null);
      setIsBaseSpreadsheetDetected(false);
      return;
    }

    setRawMatrix(matrix);

    const isBaseTemplate = isBaseTemplateSpreadsheet(matrix, sheetName, fileName);
    setIsBaseSpreadsheetDetected(isBaseTemplate);

    let generatedList: WagonItem[] = [];
    if (isBaseTemplate) {
      // Usando a Planilha Base do site: ignora PDFs e CTEs e lê diretamente da planilha!
      generatedList = parseBaseSpreadsheet(matrix, currentOrigin);
      setMrsValidation(null);
      setPdfFiles([]);
      setParsedPdfs([]);
      setIsProcessingPdfs(false);
      setPdfProcessedCount(0);
      setCteDivergentCities([]);
      setCteDivergentClients([]);
      setDetectedGeneralOrigin('');
      setDetectedGeneralClient('');
      setUploadedFolderName(null);
    } else if (isVLI) {
      generatedList = parseVLI(matrix, currentOrigin);
      if (generatedList.length === 0) {
        const fallbackBase = parseBaseSpreadsheet(matrix, currentOrigin);
        if (fallbackBase.length > 0) {
          generatedList = fallbackBase;
          setIsBaseSpreadsheetDetected(true);
          setMrsValidation(null);
          setPdfFiles([]);
          setParsedPdfs([]);
          setIsProcessingPdfs(false);
        }
      }
    } else if (isRUMO) {
      generatedList = parseRUMO(matrix, currentOrigin);
      if (generatedList.length === 0) {
        const fallbackBase = parseBaseSpreadsheet(matrix, currentOrigin);
        if (fallbackBase.length > 0) {
          generatedList = fallbackBase;
          setIsBaseSpreadsheetDetected(true);
          setMrsValidation(null);
          setPdfFiles([]);
          setParsedPdfs([]);
          setIsProcessingPdfs(false);
        }
      }
    } else if (isMRS) {
      const validationSummary = validateMRSSpreadsheet(matrix);
      setMrsValidation(validationSummary);
      generatedList = parseMRS(matrix, currentOrigin, detectedGeneralClient);
      if (generatedList.length === 0) {
        const fallbackBase = parseBaseSpreadsheet(matrix, currentOrigin);
        if (fallbackBase.length > 0) {
          generatedList = fallbackBase;
          setIsBaseSpreadsheetDetected(true);
          setMrsValidation(null);
          setPdfFiles([]);
          setParsedPdfs([]);
          setIsProcessingPdfs(false);
        }
      }
    } else {
      generatedList = parseGeneric(matrix, currentOrigin);
      if (generatedList.length === 0) {
        const fallbackBase = parseBaseSpreadsheet(matrix, currentOrigin);
        if (fallbackBase.length > 0) {
          generatedList = fallbackBase;
          setIsBaseSpreadsheetDetected(true);
          setMrsValidation(null);
          setPdfFiles([]);
          setParsedPdfs([]);
          setIsProcessingPdfs(false);
        }
      }
    }

    if (generatedList.length === 0) {
      setParseError(
        isVLI
          ? 'Não foi possível identificar os vagões a partir da linha 11. Verifique se o arquivo anexado é a planilha padrão da VLI.'
          : isRUMO
          ? 'Não foi possível identificar os vagões a partir da linha 2 (Coluna B). Verifique se o arquivo anexado é a planilha padrão da RUMO.'
          : isMRS
          ? 'Não foi possível identificar os vagões a partir da linha 2 (Colunas F e G). Verifique se o arquivo anexado é a planilha padrão da MRS.'
          : 'Não foi possível identificar vagões ou dados válidos na planilha. Verifique se o arquivo possui colunas com placas e pesos.'
      );
      setParsedWagons([]);
    } else {
      setParsedWagons(generatedList);
      setParseError(null);
    }
  };

  // Re-run parser when origin choice changes
  const handleOriginChange = (newOrigin: string) => {
    setOriginChoice(newOrigin);
    if (rawMatrix && rawMatrix.length > 0) {
      parseRowsData(rawMatrix, newOrigin);
    } else if (parsedWagons.length > 0) {
      setParsedWagons((prev) =>
        prev.map((w) => ({
          ...w,
          originName: newOrigin,
        }))
      );
    }
  };

  // Process File Object (from input or drag & drop)
  const processFile = async (file: File) => {
    setUploadedFile(file);
    setParseError(null);
    setMrsValidation(null);
    setAllowMrsOverride(false);
    setShowAllMrsErrors(false);

    const ext = file.name.split('.').pop()?.toLowerCase();

    try {
      if (ext === 'xlsx' || ext === 'xls') {
        const arrayBuffer = await file.arrayBuffer();
        const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
        
        let selectedSheetName = workbook.SheetNames[0];
        let isBaseFound = false;

        // 1. Verifica se alguma das worksheets é a Planilha Base (pelo nome da aba OU pelo cabeçalho do conteúdo)
        for (const name of workbook.SheetNames) {
          const ws = workbook.Sheets[name];
          if (!ws) continue;
          const testRows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: false });
          if (isBaseTemplateSpreadsheet(testRows, name, file.name)) {
            selectedSheetName = name;
            isBaseFound = true;
            break;
          }
        }
        
        // 2. Se não for a planilha base, busca por abas específicas de resumo padrão
        if (!isBaseFound) {
          for (const name of workbook.SheetNames) {
            const upper = name.toUpperCase();
            if (
              upper.includes('RESUMO') ||
              upper.includes('VLI') ||
              upper.includes('RUMO') ||
              upper.includes('TREM') ||
              upper.includes('VAG')
            ) {
              selectedSheetName = name;
              break;
            }
          }
        }
        
        if (!isBaseFound && selectedSheetName === workbook.SheetNames[0] && workbook.SheetNames.length > 1) {
          for (const name of workbook.SheetNames) {
            const ws = workbook.Sheets[name];
            const rowsTest = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
            if (rowsTest && rowsTest.length >= 2) {
              selectedSheetName = name;
              break;
            }
          }
        }

        const worksheet = workbook.Sheets[selectedSheetName];
        const rows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '', blankrows: true });
        
        // Verifica se é a planilha base antes de aplicar regras MRS de zeros à esquerda
        const isBase = isBaseFound || isBaseTemplateSpreadsheet(rows, selectedSheetName, file.name);

        if (isBase) {
          setIsBaseSpreadsheetDetected(true);
          // IMPORTANTE: Se a planilha base foi anexada, ignorar os PDFs e CTEs anexados!
          setPdfFiles([]);
          setParsedPdfs([]);
          setIsProcessingPdfs(false);
          setPdfProcessedCount(0);
          setCteDivergentCities([]);
          setCteDivergentClients([]);
          setDetectedGeneralOrigin('');
          setDetectedGeneralClient('');
          setUploadedFolderName(null);
          setMrsValidation(null);
          setAllowMrsOverride(false);
          setShowAllMrsErrors(false);
          if (pdfInputRef.current) pdfInputRef.current.value = '';
          if (folderInputRef.current) folderInputRef.current.value = '';
        }

        if (isMRS && worksheet && !isBase) {
          for (let r = 1; r < rows.length; r++) {
            const cellRef = XLSX.utils.encode_cell({ r, c: 5 });
            const cell = worksheet[cellRef];
            if (cell && cell.w && cell.w.trim().length === 7 && /^[0-9]{7}$/.test(cell.w.trim())) {
              rows[r][5] = cell.w.trim();
            }
          }
        }
        parseRowsData(rows, originChoice, selectedSheetName, file.name);
      } else if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
        const text = await file.text();
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        const rows: any[][] = lines.map((l) => {
          if (l.includes('\t')) return l.split('\t');
          if (l.includes(';')) return l.split(';');
          return l.split(',');
        });
        const isBase = isBaseTemplateSpreadsheet(rows, undefined, file.name);
        if (isBase) {
          setIsBaseSpreadsheetDetected(true);
          setPdfFiles([]);
          setParsedPdfs([]);
          setIsProcessingPdfs(false);
          setPdfProcessedCount(0);
          setCteDivergentCities([]);
          setCteDivergentClients([]);
          setDetectedGeneralOrigin('');
          setDetectedGeneralClient('');
          setUploadedFolderName(null);
          setMrsValidation(null);
          setAllowMrsOverride(false);
          setShowAllMrsErrors(false);
          if (pdfInputRef.current) pdfInputRef.current.value = '';
          if (folderInputRef.current) folderInputRef.current.value = '';
        }
        parseRowsData(rows, originChoice, undefined, file.name);
      } else {
        setParseError(
          'Formato de arquivo não suportado. Por favor, utilize planilhas Excel (.xlsx, .xls) ou CSV (.csv).'
        );
        setParsedWagons([]);
      }
    } catch (err: any) {
      setParseError('Erro ao processar o arquivo: ' + (err?.message || 'formato inválido'));
      setParsedWagons([]);
    }
  };

  // Process PDF Invoices / DCL files
  const processPdfFiles = async (files: File[], folderName?: string) => {
    // Se a planilha base do site estiver sendo usada, ignorar os PDFs / CTEs anexados!
    if (isBaseSpreadsheetDetected) {
      setIsProcessingPdfs(false);
      return;
    }

    const validPdfFiles = files.filter((f) => f.name.toLowerCase().endsWith('.pdf'));
    if (validPdfFiles.length === 0) return;

    if (folderName) {
      setUploadedFolderName(folderName);
    } else {
      let resolved = '';
      for (const f of validPdfFiles) {
        if ((f as any).folderName) {
          resolved = (f as any).folderName;
          break;
        }
        if (f.webkitRelativePath) {
          const parts = f.webkitRelativePath.split('/');
          if (parts.length > 1 && parts[0]) {
            resolved = parts[0];
            break;
          }
        }
      }
      if (resolved) {
        setUploadedFolderName(resolved);
      } else if (!uploadedFolderName) {
        setUploadedFolderName(isMRS ? 'Pasta de CTEs' : 'Pasta de Notas Fiscais');
      }
    }

    setIsProcessingPdfs(true);
    setPdfProcessedCount(0);

    // Keep track of existing file names to prevent duplicates
    const existingNames = new Set(pdfFiles.map((f) => `${f.name}_${f.size}`));
    const newPdfFiles = validPdfFiles.filter((f) => !existingNames.has(`${f.name}_${f.size}`));
    
    const filesToProcess = newPdfFiles.length > 0 ? newPdfFiles : validPdfFiles;
    setPdfFiles((prev) => {
      const combined = [...prev];
      for (const f of newPdfFiles) {
        combined.push(f);
      }
      return combined;
    });

    const CONCURRENCY = 6;
    let completedCount = 0;
    let nextIndex = 0;
    const extractedList: ExtractedDCLData[] = new Array(filesToProcess.length);
    const originOccurrences: Record<string, number> = {};

    const worker = async () => {
      while (nextIndex < filesToProcess.length) {
        const currentIndex = nextIndex++;
        const file = filesToProcess[currentIndex];
        try {
          const text = await extractTextFromPDF(file);
          const folderName = (file as any).folderName;
          const subfolderName = (file as any).subfolderName;
          const fullPath = (file as any).fullPath || (file as any).webkitRelativePath;
          if (isMRS) {
            const parsedCte = parseCTEText(file.name, text);
            extractedList[currentIndex] = {
              fileName: file.name,
              folderName,
              subfolderName,
              fullPath,
              detectedOrigin: parsedCte.detectedOrigin,
              expedidorMunicipio: parsedCte.expedidorMunicipio,
              remetenteMunicipio: parsedCte.remetenteMunicipio,
              remetente: parsedCte.remetente,
              detectedClient: parsedCte.detectedClient,
              rawText: text,
            };
          } else {
            const parsed = parseDCLText(file.name, text, folderName, subfolderName, fullPath);
            extractedList[currentIndex] = parsed;
          }
        } catch (err) {
          console.error(`Erro ao ler PDF ${file.name}:`, err);
          extractedList[currentIndex] = {
            fileName: file.name,
            folderName: (file as any).folderName,
            subfolderName: (file as any).subfolderName,
            detectedOrigin: '',
            rawText: '',
          };
        }
        completedCount++;
        setPdfProcessedCount(completedCount);
      }
    };

    const workers = [];
    const poolSize = Math.min(CONCURRENCY, filesToProcess.length);
    for (let w = 0; w < poolSize; w++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    const validExtracted = extractedList.filter(Boolean);
    const allExtracted = [...parsedPdfs, ...validExtracted];
    setParsedPdfs(allExtracted);

    if (isBaseSpreadsheetDetected) {
      setIsProcessingPdfs(false);
      return;
    }

    if (isMRS) {
      const detectedCities = allExtracted
        .map((p) => p.detectedOrigin)
        .filter((c) => Boolean(c) && c !== 'ANALISAR' && isValidOriginCity(c));

      const distinctCities = Array.from(new Set(detectedCities));
      setCteDivergentCities(distinctCities);

      let targetOrigin = 'ANALISAR';
      if (distinctCities.length === 1) {
        targetOrigin = distinctCities[0];
      } else if (distinctCities.length > 1) {
        // More than one origin in CTEs: user must inspect / select
        targetOrigin = 'ANALISAR';
      }

      // Detect client from REMETENTE across CTEs
      const detectedClients = allExtracted
        .map((p) => p.detectedClient)
        .filter((c): c is string => Boolean(c) && c !== '(ANALISAR)');

      const distinctClients = Array.from(new Set(detectedClients));
      setCteDivergentClients(distinctClients);

      let finalClient = '(ANALISAR)';
      if (distinctClients.length === 1) {
        finalClient = distinctClients[0];
      } else if (distinctClients.length > 1) {
        // Multiple remetentes in CTEs:
        // "caso tenha mais de um remetente na pasta anexada, não inserir cliente em nenhum vagão, apenas a origem (caso a origem também sejam todas iguais). Cliente vem como (ANALISAR)"
        finalClient = '(ANALISAR)';
      } else {
        finalClient = parseClientCode(train.client).code || '(ANALISAR)';
      }

      setDetectedGeneralOrigin(targetOrigin);
      setOriginChoice(targetOrigin);
      setDetectedGeneralClient(finalClient);

      if (rawMatrix && rawMatrix.length > 0) {
        const updatedWagons = parseMRS(rawMatrix, targetOrigin, finalClient);
        setParsedWagons(updatedWagons);
      } else if (parsedWagons.length > 0) {
        setParsedWagons((prev) =>
          prev.map((w) => ({
            ...w,
            originName: targetOrigin || 'ANALISAR',
            client: finalClient || '(ANALISAR)',
          }))
        );
      }
    } else {
      // Calculate predominant origins from all accumulated PDFs for RUMO
      for (const p of allExtracted) {
        if (p.detectedOrigin && isValidOriginCity(p.detectedOrigin)) {
          originOccurrences[p.detectedOrigin] = (originOccurrences[p.detectedOrigin] || 0) + 1;
        }
      }

      let mostFrequentOrigin = '';
      let maxCount = 0;
      for (const [orig, count] of Object.entries(originOccurrences)) {
        if (count > maxCount) {
          maxCount = count;
          mostFrequentOrigin = orig;
        }
      }

      if (mostFrequentOrigin) {
        setDetectedGeneralOrigin(mostFrequentOrigin);
        setOriginChoice(mostFrequentOrigin);
      }

      // If spreadsheet is already loaded, update each wagon with its specific PDF expedidor origin!
      if (rawMatrix && rawMatrix.length > 0) {
        // Re-run RUMO parser with the updated PDF list
        const updatedWagons = parseRUMOWithPdfs(rawMatrix, mostFrequentOrigin || originChoice, allExtracted);
        setParsedWagons(updatedWagons);
      } else if (parsedWagons.length > 0) {
        // Update existing parsed wagons directly with individual or general expedidor origin
        setParsedWagons((prev) =>
          prev.map((w) => {
            const directMatch = allExtracted.find((p) => matchPdfForWagon(p, w.wagonNumber));
            const city =
              (directMatch && directMatch.detectedOrigin && isValidOriginCity(directMatch.detectedOrigin)
                ? directMatch.detectedOrigin
                : '') ||
              mostFrequentOrigin ||
              detectedGeneralOrigin ||
              'ANALISAR';
            return {
              ...w,
              originName: city,
            };
          })
        );
      }
    }

    setIsProcessingPdfs(false);
  };

  // Specialized RUMO parser passing explicit parsed PDF list
  const parseRUMOWithPdfs = (
    matrix: any[][],
    currentOrigin: string,
    pdfDataList: ExtractedDCLData[]
  ): WagonItem[] => {
    const wagonMap = new Map<
      string,
      {
        wagonNumber: string;
        grossOriginWeightKg?: number;
        tareOriginKg?: number;
        clients: string[];
      }
    >();
    const wagonOrder: string[] = [];

    let startRowIndex = 1;
    if (matrix.length <= 1) {
      startRowIndex = 0;
    }

    for (let r = startRowIndex; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.length === 0) continue;

      const rawPlate = row[1] !== null && row[1] !== undefined ? String(row[1]).trim() : '';
      if (!rawPlate) continue;

      const upperPlate = rawPlate.toUpperCase();
      if (
        upperPlate.includes('TOTAL') ||
        upperPlate.includes('SUBTOTAL') ||
        upperPlate.includes('RESUMO') ||
        upperPlate.includes('VAGÃO') ||
        upperPlate.includes('VAGAO') ||
        upperPlate.includes('PLACA') ||
        upperPlate.includes('DATA') ||
        upperPlate.includes('FERROVIA') ||
        upperPlate.includes('RELATÓRIO') ||
        upperPlate.includes('RELATORIO') ||
        upperPlate.includes('CODIGO') ||
        upperPlate.includes('CÓDIGO')
      ) {
        continue;
      }

      const rawTare = row[3];
      const rawGross = row[5];
      const rawClient = row[17] !== null && row[17] !== undefined ? String(row[17]).trim() : '';

      const formattedPlate = formatRUMOPlate(rawPlate);
      if (!formattedPlate) continue;

      const clientInfo = parseClientCode(rawClient);
      const clientCode = clientInfo.code;

      const tareKg = parseWeightKg(rawTare);
      const grossKg = parseWeightKg(rawGross);

      if (wagonMap.has(formattedPlate)) {
        const existing = wagonMap.get(formattedPlate)!;
        if (clientCode && !existing.clients.includes(clientCode)) {
          existing.clients.push(clientCode);
        }
        if (!existing.grossOriginWeightKg && grossKg) existing.grossOriginWeightKg = grossKg;
        if (!existing.tareOriginKg && tareKg) existing.tareOriginKg = tareKg;
      } else {
        wagonOrder.push(formattedPlate);
        wagonMap.set(formattedPlate, {
          wagonNumber: formattedPlate,
          grossOriginWeightKg: grossKg,
          tareOriginKg: tareKg,
          clients: clientCode ? [clientCode] : ['(ANALISAR)'],
        });
      }
    }

    const generatedList: WagonItem[] = [];
    let seq = 1;

    for (const plate of wagonOrder) {
      const data = wagonMap.get(plate)!;

      // Find origin city from PDF invoices:
      let detectedCity = '';
      if (pdfDataList.length > 0) {
        const directMatch = pdfDataList.find((p) => matchPdfForWagon(p, plate));
        if (directMatch && directMatch.detectedOrigin && isValidOriginCity(directMatch.detectedOrigin)) {
          detectedCity = directMatch.detectedOrigin;
        } else if (currentOrigin && currentOrigin !== 'ANALISAR' && isValidOriginCity(currentOrigin)) {
          detectedCity = currentOrigin;
        } else if (detectedGeneralOrigin && detectedGeneralOrigin !== 'ANALISAR' && isValidOriginCity(detectedGeneralOrigin)) {
          detectedCity = detectedGeneralOrigin;
        }
      }

      const originCity =
        detectedCity ||
        (currentOrigin && currentOrigin !== 'ANALISAR' ? currentOrigin : '') ||
        (detectedGeneralOrigin && detectedGeneralOrigin !== 'ANALISAR' ? detectedGeneralOrigin : '') ||
        'ANALISAR';
      const clientCode = data.clients && data.clients.length > 0 ? data.clients.join('/') : (train.client || '');

      const gross = data.grossOriginWeightKg;
      const tare = data.tareOriginKg || 28000;
      const nominal = gross ? gross - tare : 126000 - tare;

      generatedList.push({
        id: `${train.trainCode}-wag-${seq}-${Date.now()}`,
        sequence: seq,
        wagonNumber: plate,
        wagonType: seq === 1 ? 'MADRINHA' : 'PADRAO',
        commodity: train.commodity,
        nominalWeightKg: nominal,
        tareKg: tare,
        grossOriginWeightKg: gross,
        tareOriginKg: data.tareOriginKg,
        originName: originCity || 'ANALISAR',
        client: clientCode || '(ANALISAR)',
        grossTerminalWeightKg: undefined,
        tareTerminalKg: undefined,
        netWeightKg: undefined,
        varianceKg: undefined,
        optionNumber: undefined,
        observation: '',
        isDischarged: false,
        hasDeparted: false,
        inspectionStatus: 'OK',
      });
      seq++;
    }

    return generatedList;
  };

  const handleClearPdfs = () => {
    setPdfFiles([]);
    setParsedPdfs([]);
    setDetectedGeneralOrigin('');
    setDetectedGeneralClient('');
    setUploadedFolderName(null);
    setCteDivergentCities([]);
    setCteDivergentClients([]);
    if (pdfInputRef.current) pdfInputRef.current.value = '';
    if (folderInputRef.current) folderInputRef.current.value = '';
    if (isRUMO && rawMatrix && rawMatrix.length > 0) {
      const updatedWagons = parseRUMOWithPdfs(rawMatrix, 'ANALISAR', []);
      setParsedWagons(updatedWagons);
    } else if (isMRS && rawMatrix && rawMatrix.length > 0) {
      const defaultClient = parseClientCode(train.client).code;
      const updatedWagons = parseMRS(rawMatrix, 'ANALISAR', defaultClient);
      setParsedWagons(updatedWagons);
    } else if ((isRUMO || isMRS) && parsedWagons.length > 0) {
      const clientCode = parseClientCode(train.client).code;
      setParsedWagons((prev) =>
        prev.map((w) => ({
          ...w,
          originName: 'ANALISAR',
          client: clientCode === '(ANALISAR)' ? 'ANALISAR' : clientCode,
        }))
      );
    }
  };

  const handleApplyMRSMunicipality = (city: string) => {
    setDetectedGeneralOrigin(city);
    setOriginChoice(city);
    const clientCode =
      (detectedGeneralClient !== undefined && detectedGeneralClient !== '' ? detectedGeneralClient : '') ||
      (cteDivergentClients.length > 1 ? '(ANALISAR)' : parseClientCode(train.client).code);

    if (rawMatrix && rawMatrix.length > 0) {
      const updatedWagons = parseMRS(rawMatrix, city, clientCode);
      setParsedWagons(updatedWagons);
    } else if (parsedWagons.length > 0) {
      setParsedWagons((prev) =>
        prev.map((w) => ({
          ...w,
          originName: city,
          client: clientCode || w.client || '(ANALISAR)',
        }))
      );
    }
  };

  const handleApplyMRSClient = (client: string) => {
    setDetectedGeneralClient(client);
    const city =
      (detectedGeneralOrigin && detectedGeneralOrigin !== 'ANALISAR' && isValidOriginCity(detectedGeneralOrigin) ? detectedGeneralOrigin : '') ||
      (originChoice && originChoice !== 'ANALISAR' && isValidOriginCity(originChoice) ? originChoice : '') ||
      'ANALISAR';

    if (rawMatrix && rawMatrix.length > 0) {
      const updatedWagons = parseMRS(rawMatrix, city, client);
      setParsedWagons(updatedWagons);
    } else if (parsedWagons.length > 0) {
      setParsedWagons((prev) =>
        prev.map((w) => ({
          ...w,
          client: client,
        }))
      );
    }
  };

  // Drag & Drop handlers for main dropzone
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isProcessingPdfs) return;
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isProcessingPdfs) return;

    let allDroppedFiles: File[] = [];

    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      // Recursively traverse all dropped folders and subfolders
      allDroppedFiles = await getFilesFromDataTransferItems(e.dataTransfer.items);
    } else if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      allDroppedFiles = Array.from(e.dataTransfer.files);
    }

    if (allDroppedFiles.length > 0) {
      const pdfs = allDroppedFiles.filter((f) => f.name.toLowerCase().endsWith('.pdf'));
      const spreadsheets = allDroppedFiles.filter((f) => {
        const ext = f.name.toLowerCase().split('.').pop();
        return ext === 'xlsx' || ext === 'xls' || ext === 'csv';
      });

      if (spreadsheets.length > 0) {
        await processFile(spreadsheets[0]);
      }
      
      const isBaseFileName = spreadsheets.length > 0 && (
        spreadsheets[0].name.toUpperCase().includes('BASE') ||
        spreadsheets[0].name.toUpperCase().includes('FERROVIA_ATIVA') ||
        spreadsheets[0].name.toUpperCase().includes('MODELO')
      );

      // Se foi anexada a planilha base do site, ignorar completamente os PDFs e CTEs anexados!
      if (pdfs.length > 0 && (isRUMO || isMRS) && !isBaseSpreadsheetDetected && !isBaseFileName) {
        processPdfFiles(pdfs);
      }
    }
  };

  // Dedicated Drag & Drop handler for RUMO PDF section (handles multiple dropped folders)
  const [isPdfDragging, setIsPdfDragging] = useState(false);

  const handlePdfDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isBaseSpreadsheetDetected) return;
    setIsPdfDragging(true);
  };

  const handlePdfDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsPdfDragging(false);
  };

  const handlePdfDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsPdfDragging(false);
    if (isBaseSpreadsheetDetected) return;

    const rootFolderNames: string[] = [];
    let allDroppedFiles: File[] = [];
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      for (let i = 0; i < e.dataTransfer.items.length; i++) {
        const item = e.dataTransfer.items[i];
        if (item.kind === 'file') {
          const entry = (item as any).webkitGetAsEntry ? (item as any).webkitGetAsEntry() : null;
          if (entry && entry.isDirectory) {
            rootFolderNames.push(entry.name);
          }
        }
      }
      // Recursively open all dropped folders, subfolders, and collect all PDFs inside!
      allDroppedFiles = await getFilesFromDataTransferItems(e.dataTransfer.items);
    } else if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      allDroppedFiles = Array.from(e.dataTransfer.files);
    }

    const pdfs = allDroppedFiles.filter((f) => f.name.toLowerCase().endsWith('.pdf'));
    if (pdfs.length > 0) {
      let folderLabel = '';
      if (rootFolderNames.length === 1) {
        folderLabel = rootFolderNames[0];
      } else if (rootFolderNames.length > 1) {
        folderLabel = `${rootFolderNames[0]} (+${rootFolderNames.length - 1} pastas)`;
      }
      processPdfFiles(pdfs, folderLabel || undefined);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isProcessingPdfs) return;
    if (e.target.files && e.target.files.length > 0) {
      processFile(e.target.files[0]);
    }
  };

  const handlePdfInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isBaseSpreadsheetDetected) return;
    if (e.target.files && e.target.files.length > 0) {
      const files: File[] = Array.from(e.target.files);
      let detectedFolderName = '';
      for (const file of files) {
        if (file.webkitRelativePath) {
          const parts = file.webkitRelativePath.split('/');
          if (parts.length > 1 && parts[0]) {
            if (!detectedFolderName) detectedFolderName = parts[0];
            try {
              Object.defineProperty(file, 'folderName', { value: parts[0], configurable: true, writable: true });
            } catch {
              (file as any).folderName = parts[0];
            }
            if (parts.length > 2) {
              const sub = parts[parts.length - 2];
              try {
                Object.defineProperty(file, 'subfolderName', { value: sub, configurable: true, writable: true });
              } catch {
                (file as any).subfolderName = sub;
              }
            }
          }
        }
      }
      processPdfFiles(files, detectedFolderName || undefined);
      // Reset input value so user can re-select additional folders
      e.target.value = '';
    }
  };

  const handleClearFile = () => {
    setUploadedFile(null);
    setRawMatrix(null);
    setParsedWagons([]);
    setParseError(null);
    setMrsValidation(null);
    setAllowMrsOverride(false);
    setShowAllMrsErrors(false);
    setIsBaseSpreadsheetDetected(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleConfirmUpload = () => {
    if (parsedWagons.length === 0) return;
    if (!isBaseSpreadsheetDetected && isProcessingPdfs) return;
    onConfirm(parsedWagons);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs font-mono">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-300 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="bg-[#2d529a] text-white p-4 flex items-center justify-between border-b-2 border-blue-950">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-900/60 rounded-lg border border-blue-400/40">
              <FileSpreadsheet className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-base font-black tracking-tight uppercase">
                FORMALIZAÇÃO DO COMPARATIVO
              </h2>
              <p className="text-xs text-blue-200 font-sans mt-0.5">
                {train.trainCode}  •  {train.railroad}  •  {train.terminalUnit || 'TEG'}  •  {train.commodity}  •  {train.wagonsCount} vagões
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-blue-200 hover:text-white hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4 text-xs">
          <div className="space-y-4">

            {/* SELETOR DE ORIGEM (VLI: UBERABA / GUARÁ ; RUMO: DETECÇÃO AUTOMÁTICA VIA PDF DE NOTAS) */}
            {isVLI && (
              <div className="bg-slate-50 border-2 border-slate-300 rounded-xl p-3.5 space-y-2 font-mono">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-xs font-black text-slate-900 flex items-center gap-1.5 uppercase">
                    <MapPin className="w-4 h-4 text-blue-700" />
                    <span>Selecione a Origem dos Vagões:</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCustomOrigin('');
                      handleOriginChange('UBERABA');
                    }}
                    className={`px-4 py-2 rounded-lg font-mono font-black text-xs transition-all cursor-pointer flex items-center gap-1.5 border ${
                      originChoice.toUpperCase() === 'UBERABA' && !customOrigin
                        ? 'bg-blue-800 text-white border-blue-900 shadow-md ring-2 ring-blue-400/50'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <span>📍 UBERABA</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCustomOrigin('');
                      handleOriginChange('GUARÁ');
                    }}
                    className={`px-4 py-2 rounded-lg font-mono font-black text-xs transition-all cursor-pointer flex items-center gap-1.5 border ${
                      (originChoice.toUpperCase() === 'GUARÁ' || originChoice.toUpperCase() === 'GUARA') && !customOrigin
                        ? 'bg-blue-800 text-white border-blue-900 shadow-md ring-2 ring-blue-400/50'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <span>📍 GUARÁ</span>
                  </button>

                  <div className="flex items-center gap-1.5 ml-auto">
                    <span className="text-[11px] text-slate-500 font-sans">Outra origem:</span>
                    <input
                      type="text"
                      value={customOrigin}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setCustomOrigin(val);
                        if (val.trim()) {
                          handleOriginChange(val.trim());
                        } else {
                          handleOriginChange(defaultVLIOrigin);
                        }
                      }}
                      placeholder=""
                      className="bg-white border border-slate-300 focus:border-blue-600 px-3 py-1.5 rounded-lg font-bold text-xs focus:outline-none uppercase w-36"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* SEÇÃO RUMO: ANEXAR NOTAS FISCAIS / DCL EM PDF (SUPORTE A MÚLTIPLAS PASTAS) */}
            {isRUMO && (
              isBaseSpreadsheetDetected ? (
                <div className="bg-emerald-50 border-2 border-emerald-400 rounded-xl p-3.5 space-y-1.5 font-mono shadow-xs animate-in fade-in">
                  <div className="flex items-center gap-2 text-emerald-950 font-black text-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="uppercase">Planilha Base do Site Identificada (RUMO)</span>
                    <span className="ml-auto bg-emerald-200 text-emerald-900 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                      Notas Fiscais em PDF Ignoradas
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-800 font-sans leading-relaxed">
                    A leitura da composição está sendo realizada <strong>diretamente da Planilha Base</strong>. As notas fiscais em PDF foram desconsideradas, e os dados de Origem, Cliente e Pesos foram extraídos das colunas da planilha base.
                  </p>
                </div>
              ) : (
                <div
                  onDragOver={handlePdfDragOver}
                  onDragLeave={handlePdfDragLeave}
                  onDrop={handlePdfDrop}
                  className={`border-2 rounded-xl p-3.5 space-y-3 font-mono transition-all ${
                    isPdfDragging
                      ? 'border-blue-600 bg-blue-50/90 ring-2 ring-blue-400'
                      : 'bg-slate-50 border-slate-300'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-blue-700" />
                      <span className="text-xs font-black text-slate-900 uppercase">
                        Pasta do Trem (RUMO)
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 font-sans">
                      Insira a pasta do trem <strong>contendo as notas fiscais</strong> para o sistema identificar a <strong>origem</strong>
                    </span>
                  </div>

                  {/* PDF Inputs hidden */}
                  <input
                    ref={pdfInputRef}
                    type="file"
                    accept=".pdf"
                    multiple
                    onChange={handlePdfInputChange}
                    className="hidden"
                  />
                  <input
                    ref={folderInputRef}
                    type="file"
                    // @ts-ignore
                    webkitdirectory=""
                    directory=""
                    multiple
                    onChange={handlePdfInputChange}
                    className="hidden"
                  />

                  {isProcessingPdfs ? (
                    <div className="flex items-center justify-center gap-3 p-4 bg-blue-50/80 border border-blue-200 rounded-xl text-blue-900 font-bold text-xs">
                      <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
                      <span>
                        Analisando notas fiscais em PDF ({pdfProcessedCount}/{pdfFiles.length})...
                      </span>
                    </div>
                  ) : pdfFiles.length > 0 ? (
                    <div className="space-y-2">
                      <div className="w-full flex items-center justify-between bg-white border border-emerald-300 rounded-xl p-3 shadow-xs">
                        <div className="flex items-center gap-3 text-left">
                          <div className="p-2.5 bg-emerald-100 text-emerald-800 rounded-lg">
                            <FolderOpen className="w-6 h-6" />
                          </div>
                          <div>
                            <p className="font-black text-slate-900 text-xs">
                              {uploadedFolderName || 'Pasta de Notas Fiscais'}
                            </p>
                            <p className="text-[11px] text-slate-500 font-sans">
                              {((pdfFiles.reduce((acc, f) => acc + f.size, 0)) / (1024 * 1024)).toFixed(1)} MB • {pdfFiles.length} {pdfFiles.length === 1 ? 'nota fiscal (PDF)' : 'notas fiscais (PDF)'} identificadas
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              folderInputRef.current?.click();
                            }}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs transition-colors cursor-pointer"
                          >
                            Trocar Pasta
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleClearPdfs();
                            }}
                            className="p-1.5 bg-red-50 hover:bg-red-100 text-red-700 rounded-lg transition-colors cursor-pointer"
                            title="Remover pasta de notas"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Breakdown of detected origins from all folders */}
                      {Object.keys(
                        parsedPdfs.reduce((acc: Record<string, number>, curr) => {
                          if (curr.detectedOrigin && isValidOriginCity(curr.detectedOrigin)) {
                            acc[curr.detectedOrigin] = (acc[curr.detectedOrigin] || 0) + 1;
                          }
                          return acc;
                        }, {})
                      ).length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap p-2 bg-slate-100/70 border border-slate-200 rounded-lg text-[11px]">
                          <span className="text-slate-500 font-sans font-semibold">Origens detectadas:</span>
                          {Object.entries(
                            parsedPdfs.reduce((acc: Record<string, number>, curr) => {
                              if (curr.detectedOrigin && isValidOriginCity(curr.detectedOrigin)) {
                                acc[curr.detectedOrigin] = (acc[curr.detectedOrigin] || 0) + 1;
                              }
                              return acc;
                            }, {})
                          ).map(([orig, count]) => (
                            <span
                              key={orig}
                              className="px-2 py-0.5 bg-white border border-blue-300 text-blue-900 rounded font-bold text-[10px] shadow-xs"
                            >
                              {orig} ({count} notas)
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      onClick={() => folderInputRef.current?.click()}
                      className="p-5 border-2 border-dashed border-blue-300 hover:border-blue-500 bg-white hover:bg-blue-50/50 rounded-xl text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2 group"
                    >
                      <div className="w-10 h-10 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                        <FolderOpen className="w-5 h-5 text-blue-700" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-bold text-blue-950 uppercase font-mono">
                          ARRASTE A PASTA DA COMPOSIÇÃO OU <span className="text-blue-700 underline">CLIQUE PARA ANEXAR</span>
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )
            )}

            {/* SEÇÃO MRS: ANEXAR CTES EM PDF (LEITURA DO MUNICÍPIO DO EXPEDIDOR) */}
            {isMRS && (
              isBaseSpreadsheetDetected ? (
                <div className="bg-emerald-50 border-2 border-emerald-400 rounded-xl p-3.5 space-y-1.5 font-mono shadow-xs animate-in fade-in">
                  <div className="flex items-center gap-2 text-emerald-950 font-black text-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="uppercase">Planilha Base do Site Identificada (MRS)</span>
                    <span className="ml-auto bg-emerald-200 text-emerald-900 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                      CTEs em PDF e Validação Athus Ignorados
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-800 font-sans leading-relaxed">
                    A leitura da composição está sendo realizada <strong>diretamente da Planilha Base</strong>. Os arquivos de CTE em PDF e a validação específica de formato Athus foram desconsiderados. Origem, Cliente e Pesos foram extraídos das colunas da planilha base.
                  </p>
                </div>
              ) : (
                <div
                  onDragOver={handlePdfDragOver}
                  onDragLeave={handlePdfDragLeave}
                  onDrop={handlePdfDrop}
                  className={`border-2 rounded-xl p-3.5 space-y-3 font-mono transition-all ${
                    isPdfDragging
                      ? 'border-blue-600 bg-blue-50/90 ring-2 ring-blue-400'
                      : 'bg-slate-50 border-slate-300'
                  }`}
                >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-700" />
                    <span className="text-xs font-black text-slate-900 uppercase">
                      CTE's em PDF (MRS)
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-sans">
                    Lê a <strong>origem</strong> no <strong>CTE</strong> para atribuir aos vagões
                  </span>
                </div>

                {/* PDF Inputs hidden */}
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept=".pdf"
                  multiple
                  onChange={handlePdfInputChange}
                  className="hidden"
                />
                <input
                  ref={folderInputRef}
                  type="file"
                  // @ts-ignore
                  webkitdirectory=""
                  directory=""
                  multiple
                  onChange={handlePdfInputChange}
                  className="hidden"
                />

                {isProcessingPdfs ? (
                  <div className="flex items-center justify-center gap-3 p-4 bg-blue-50/80 border border-blue-200 rounded-xl text-blue-900 font-bold text-xs">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
                    <span>
                      Analisando CTEs em PDF ({pdfProcessedCount}/{pdfFiles.length})...
                    </span>
                  </div>
                ) : pdfFiles.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="w-full flex items-center justify-between bg-white border border-emerald-300 rounded-xl p-3 shadow-xs">
                      <div className="flex items-center gap-3 text-left">
                        <div className="p-2.5 bg-emerald-100 text-emerald-800 rounded-lg">
                          <FolderOpen className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="font-black text-slate-900 text-xs">
                            {uploadedFolderName || 'Pasta de CTEs'}
                          </p>
                          <p className="text-[11px] text-slate-500 font-sans">
                            {(pdfFiles.reduce((acc, f) => acc + f.size, 0) / (1024 * 1024)).toFixed(1)} MB • {pdfFiles.length} {pdfFiles.length === 1 ? 'CTE (PDF)' : 'CTEs (PDF)'} carregados
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            folderInputRef.current?.click();
                          }}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs transition-colors cursor-pointer"
                        >
                          Trocar Pasta
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleClearPdfs();
                          }}
                          className="p-1.5 bg-red-50 hover:bg-red-100 text-red-700 rounded-lg transition-colors cursor-pointer"
                          title="Remover CTEs"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* CTE Client & Municipality Status / Divergence Check */}
                    <div className="space-y-2">
                      {/* Remetente / Client Check */}
                      {cteDivergentClients.length === 1 ? (
                        <div className="flex items-center justify-between gap-2 p-2.5 bg-blue-50/70 border border-blue-200 rounded-lg text-blue-950 text-xs shadow-xs">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0" />
                            <span>
                              Cliente identificado (Remetente): <span className="font-mono font-bold text-blue-900 bg-blue-100/80 px-2 py-0.5 rounded">{cteDivergentClients[0]}</span>
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 font-sans">Validação automática por CTE</span>
                        </div>
                      ) : cteDivergentClients.length > 1 ? (
                        <div className="p-3 bg-amber-50 border-2 border-amber-400 rounded-xl text-amber-950 space-y-2 shadow-xs">
                          <div className="flex items-center gap-2 font-black text-amber-900 text-xs">
                            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                            <span>Atenção: mais de um remetente nos CTEs anexados ({cteDivergentClients.join(', ')})!</span>
                          </div>
                          <p className="text-[11px] font-sans text-amber-800 leading-relaxed">
                            Como não é possível vincular os CTEs aos vagões individualmente, <strong>nenhum cliente foi inserido nas placas dos vagões</strong>. O cliente foi definido como <span className="font-mono font-bold text-amber-950 bg-amber-100 px-1 py-0.5 rounded">(ANALISAR)</span> e foi mantida apenas a origem.
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleApplyMRSClient('(ANALISAR)')}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono transition-all cursor-pointer border flex items-center gap-1.5 ${
                                detectedGeneralClient === '(ANALISAR)' || !detectedGeneralClient
                                  ? 'bg-amber-700 text-white border-amber-800 shadow-md ring-2 ring-amber-400/50'
                                  : 'bg-white text-slate-800 border-amber-300 hover:bg-amber-100'
                              }`}
                            >
                              <span>🚫 Sem cliente / (ANALISAR)</span>
                              <span className="text-[10px] opacity-80">(Padrão)</span>
                            </button>
                            {cteDivergentClients.map((client) => {
                              const count = parsedPdfs.filter((p) => p.detectedClient === client).length;
                              const isSelected = detectedGeneralClient === client;
                              return (
                                <button
                                  key={client}
                                  type="button"
                                  onClick={() => handleApplyMRSClient(client)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono transition-all cursor-pointer border flex items-center gap-1.5 ${
                                    isSelected
                                      ? 'bg-blue-700 text-white border-blue-800 shadow-md ring-2 ring-blue-400/50'
                                      : 'bg-white text-slate-800 border-blue-300 hover:bg-blue-100'
                                  }`}
                                >
                                  <span>Forçar 🏢 {client}</span>
                                  <span className="text-[10px] opacity-80">({count} CTEs)</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}

                      {/* Origin / Municipality Check */}
                      {cteDivergentCities.length === 1 ? (
                        <div className="flex items-center gap-2 p-2.5 bg-emerald-50 border border-emerald-300 rounded-lg text-emerald-900 text-xs font-bold shadow-xs">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>
                            Origem identificada: <span className="underline decoration-2">{cteDivergentCities[0]}</span> (todos os {pdfFiles.length} CTEs conferem para a mesma origem)
                          </span>
                        </div>
                      ) : cteDivergentCities.length > 1 ? (
                        <div className="p-3 bg-amber-50 border-2 border-amber-400 rounded-xl text-amber-950 space-y-2 shadow-xs">
                          <div className="flex items-center gap-2 font-black text-amber-900 text-xs">
                            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                            <span>Atenção: há mais de uma origem nos CTE's anexados!</span>
                          </div>
                          <p className="text-[11px] font-sans text-amber-800">
                            Selecione o município que deseja aplicar a todos os vagões da composição:
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {cteDivergentCities.map((city) => {
                              const count = parsedPdfs.filter((p) => p.detectedOrigin === city).length;
                              const isSelected = detectedGeneralOrigin === city;
                              return (
                                <button
                                  key={city}
                                  type="button"
                                  onClick={() => handleApplyMRSMunicipality(city)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono transition-all cursor-pointer border flex items-center gap-1.5 ${
                                    isSelected
                                      ? 'bg-amber-600 text-white border-amber-700 shadow-md ring-2 ring-amber-400/50'
                                      : 'bg-white text-slate-800 border-amber-300 hover:bg-amber-100'
                                  }`}
                                >
                                  <span>📍 {city}</span>
                                  <span className="text-[10px] opacity-80">({count} CTEs)</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 p-2.5 bg-amber-50 border border-amber-300 rounded-lg text-amber-900 text-xs font-semibold">
                          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>Não foi possível identificar o campo de origem nos CTEs anexados. A origem dos vagões não será preenchida.</span>
                        </div>
                      )}

                      {/* Summary applied to all wagons */}
                      <div className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-600 font-sans font-medium">Dados aplicados nos vagões:</span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-xs">
                          <span className="font-bold text-blue-950 bg-white px-2.5 py-1 rounded border border-slate-300 shadow-2xs">
                            CLIENTE: {detectedGeneralClient || (cteDivergentClients.length > 1 ? '(ANALISAR)' : parseClientCode(train.client).code) || '(ANALISAR)'}
                          </span>
                          <span className="font-bold text-blue-950 bg-white px-2.5 py-1 rounded border border-slate-300 shadow-2xs">
                            ORIGEM: {detectedGeneralOrigin || originChoice || 'ANALISAR'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => folderInputRef.current?.click()}
                    className="p-5 border-2 border-dashed border-blue-300 hover:border-blue-500 bg-white hover:bg-blue-50/50 rounded-xl text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2 group"
                  >
                    <div className="w-10 h-10 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                      <FolderOpen className="w-5 h-5 text-blue-700" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-blue-950 uppercase font-mono">
                        ARRASTE A PASTA DO CTE EM PDF OU <span className="text-blue-700 underline">CLIQUE PARA ANEXAR</span>
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )
          )}

            {/* SEÇÃO PLANILHA RESUMO */}
            <div className={`border-2 rounded-xl p-3.5 space-y-3 font-mono transition-colors ${
              isProcessingPdfs ? 'bg-slate-100/70 border-slate-300' : 'bg-slate-50 border-slate-300'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className={`w-4 h-4 ${isProcessingPdfs ? 'text-slate-500' : 'text-emerald-700'}`} />
                  <span className={`text-xs font-black uppercase ${isProcessingPdfs ? 'text-slate-600' : 'text-slate-900'}`}>
                    Planilha Resumo
                  </span>
                  {isProcessingPdfs && (
                    <span className="inline-flex items-center gap-1 text-[10px] bg-amber-100 text-amber-900 px-2 py-0.5 rounded-md font-bold border border-amber-300">
                      <Lock className="w-3 h-3 text-amber-700" />
                      {isMRS
                        ? 'Bloqueado (validando CTEs)'
                        : `Bloqueado (analisando notas fiscais da ${train.railroad || 'RUMO'})`}
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-slate-500 font-sans">
                  {isMRS ? (
                    <span>Planilha da composição <strong>MRS</strong> (Athus)</span>
                  ) : (
                    <span>Planilha da composição <strong>{train.railroad}</strong> (Excel)</span>
                  )}
                </span>
              </div>

              {/* Drag & Drop File Upload Area (Spreadsheet) */}
              <div
                onDragOver={(e) => {
                  if (isProcessingPdfs) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                  }
                  handleDragOver(e);
                }}
                onDragLeave={(e) => {
                  if (isProcessingPdfs) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                  }
                  handleDragLeave(e);
                }}
                onDrop={(e) => {
                  if (isProcessingPdfs) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                  }
                  handleDrop(e);
                }}
                onClick={() => {
                  if (!isProcessingPdfs && !uploadedFile) {
                    fileInputRef.current?.click();
                  }
                }}
                className={`border-2 border-dashed rounded-xl p-5 text-center transition-all flex flex-col items-center justify-center gap-3 ${
                  isProcessingPdfs
                    ? 'border-slate-300 bg-slate-100/90 cursor-not-allowed opacity-85 select-none'
                    : isDragging
                    ? 'border-blue-600 bg-blue-50/80 scale-[0.99] cursor-pointer'
                    : uploadedFile
                    ? 'border-emerald-400 bg-emerald-50/40 cursor-default'
                    : 'border-slate-300 bg-white hover:bg-slate-100 hover:border-blue-400 cursor-pointer'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv"
                  onChange={handleFileInputChange}
                  disabled={isProcessingPdfs}
                  className="hidden"
                />

                {uploadedFile ? (
                  <div className="w-full flex items-center justify-between bg-white border border-emerald-300 rounded-xl p-3 shadow-xs">
                    <div className="flex items-center gap-3 text-left">
                      <div className="p-2.5 bg-emerald-100 text-emerald-800 rounded-lg">
                        <FileSpreadsheet className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="font-black text-slate-900 text-xs">{uploadedFile.name}</p>
                        <p className="text-[11px] text-slate-500 font-sans">
                          {(uploadedFile.size / 1024).toFixed(1)} KB • {parsedWagons.length} vagões identificados
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isProcessingPdfs}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isProcessingPdfs) fileInputRef.current?.click();
                        }}
                        className={`px-3 py-1.5 font-bold rounded-lg text-xs transition-colors ${
                          isProcessingPdfs
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
                        }`}
                      >
                        Trocar Arquivo
                      </button>
                      <button
                        type="button"
                        disabled={isProcessingPdfs}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isProcessingPdfs) handleClearFile();
                        }}
                        className={`p-1.5 rounded-lg transition-colors ${
                          isProcessingPdfs
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            : 'bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer'
                        }`}
                        title="Remover arquivo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : isProcessingPdfs ? (
                  <>
                    <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center shadow-xs border border-amber-200">
                      <Lock className="w-6 h-6 text-amber-700" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-black text-amber-950 uppercase font-mono">
                        {isMRS
                          ? "VALIDANDO CTE's EM PDF..."
                          : `ANALISANDO AS NOTAS FISCAIS DA ${train.railroad || 'RUMO'}...`}
                      </p>
                      <p className="text-[11px] text-slate-600 font-sans">
                        {isMRS
                          ? `Aguarde a validação dos CTEs para anexar a planilha da ${train.railroad}.`
                          : `Aguarde a análise das notas fiscais para anexar a planilha da ${train.railroad || 'RUMO'}.`}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-12 h-12 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center shadow-xs">
                      <Upload className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-slate-800 uppercase font-mono">
                        Arraste a planilha da {train.railroad}, ou <span className="text-blue-700 underline">clique para anexar</span>
                      </p>
                      <p className="text-[11px] text-slate-500 font-sans">
                        Aceita planilhas oficiais ({train.railroad}) ou o modelo padrão da <strong>Planilha Base</strong> do site (.xlsx).
                      </p>
                    </div>
                  </>
                )}
              </div>

              {/* Botão para Baixar Planilha Base do Site diretamente do modal */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                <span className="text-[11px] text-slate-500 font-sans">
                  Não tem o resumo padrão da ferrovia em mãos?
                </span>
                <button
                  type="button"
                  onClick={() => downloadPlanilhaBaseComparativo(train)}
                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg font-mono font-bold text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                  title="Baixar planilha modelo base do site para preenchimento rápido"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Baixar Planilha Base (.xlsx)</span>
                </button>
              </div>
            </div>

            {/* Validação da Planilha Resumo Athus (MRS) - Exibida apenas se houver inconsistências e NÃO for a Planilha Base */}
            {isMRS && !isBaseSpreadsheetDetected && mrsValidation && !mrsValidation.isValid && uploadedFile && (
              <div className="space-y-2 animate-in fade-in duration-200">
                <div className="border-2 border-red-400 bg-red-50/90 rounded-xl p-3.5 space-y-3 font-mono shadow-md">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-red-950 font-black text-xs">
                        <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />
                        <span>ATENÇÃO: {mrsValidation.issues.length} INCONSISTÊNCIA(S) NA PLANILHA ATHUS ANEXADA</span>
                      </div>
                      <span className="text-[10px] bg-red-100 text-red-800 font-bold px-2 py-0.5 rounded border border-red-300 w-fit">
                        Bloqueio de segurança ativo
                      </span>
                    </div>

                    <p className="text-[11px] font-sans text-red-900 leading-relaxed">
                      Para evitar erros e assegurar que todas as informações sejam puxadas no comparativo, a planilha Athus deve conter na <strong>Coluna F</strong> apenas a numeração da placa (7 caracteres sem prefixo) e nas <strong>Colunas H e I</strong> os pesos devidamente imputados.
                    </p>

                    {/* Resumo dos 2 Critérios Requeridos */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {/* Critério 1: Coluna F */}
                      <div
                        className={`p-2.5 rounded-lg border flex items-start gap-2 ${
                          mrsValidation.colFErrorsCount > 0
                            ? 'bg-red-100/80 border-red-300 text-red-950'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        }`}
                      >
                        {mrsValidation.colFErrorsCount > 0 ? (
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        ) : (
                          <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-0.5">
                          <span className="font-bold block">1. Coluna F (Numeração 7 dígitos s/ prefixo):</span>
                          {mrsValidation.colFErrorsCount > 0 ? (
                            <span className="text-[11px] text-red-700 font-sans block">
                              ❌ <strong>{mrsValidation.colFErrorsCount}</strong> linha(s) com numeração incorreta, vazia ou contendo prefixo.
                            </span>
                          ) : (
                            <span className="text-[11px] text-emerald-700 font-sans block">
                              ✅ Todos os vagões possuem numeração de 7 dígitos sem prefixo.
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Critério 2: Colunas H e I */}
                      <div
                        className={`p-2.5 rounded-lg border flex items-start gap-2 ${
                          mrsValidation.colHErrorsCount + mrsValidation.colIErrorsCount > 0
                            ? 'bg-red-100/80 border-red-300 text-red-950'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        }`}
                      >
                        {mrsValidation.colHErrorsCount + mrsValidation.colIErrorsCount > 0 ? (
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        ) : (
                          <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-0.5">
                          <span className="font-bold block">2. Colunas H e I (Pesos dos Vagões):</span>
                          {mrsValidation.colHErrorsCount + mrsValidation.colIErrorsCount > 0 ? (
                            <span className="text-[11px] text-red-700 font-sans block">
                              ❌ <strong>{mrsValidation.colHErrorsCount}</strong> sem Tara (Col H) e <strong>{mrsValidation.colIErrorsCount}</strong> sem Bruto (Col I).
                            </span>
                          ) : (
                            <span className="text-[11px] text-emerald-700 font-sans block">
                              ✅ Pesos de Tara e Bruto devidamente preenchidos.
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Filtros e Lista de Inconsistências */}
                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <Filter className="w-3.5 h-3.5 text-slate-500" />
                          <span className="text-slate-600 font-bold">Filtrar erros:</span>
                          <button
                            type="button"
                            onClick={() => setMrsValidationFilter('ALL')}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                              mrsValidationFilter === 'ALL'
                                ? 'bg-red-700 text-white'
                                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            Todos ({mrsValidation.issues.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setMrsValidationFilter('COL_F')}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                              mrsValidationFilter === 'COL_F'
                                ? 'bg-red-700 text-white'
                                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            Coluna F ({mrsValidation.colFErrorsCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => setMrsValidationFilter('WEIGHTS')}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                              mrsValidationFilter === 'WEIGHTS'
                                ? 'bg-red-700 text-white'
                                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            Pesos H/I ({mrsValidation.colHErrorsCount + mrsValidation.colIErrorsCount})
                          </button>
                        </div>

                        {mrsValidation.issues.length > 5 && (
                          <button
                            type="button"
                            onClick={() => setShowAllMrsErrors(!showAllMrsErrors)}
                            className="text-[11px] text-blue-700 hover:underline flex items-center gap-1 cursor-pointer font-bold"
                          >
                            <span>{showAllMrsErrors ? 'Recolher lista' : `Ver todos (${mrsValidation.issues.length})`}</span>
                            {showAllMrsErrors ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>

                      {/* Tabela de Inconsistências Detalhadas */}
                      <div className="max-h-48 overflow-y-auto border border-red-200 rounded-lg bg-white divide-y divide-slate-100 text-[11px]">
                        {(mrsValidationFilter === 'ALL'
                          ? mrsValidation.issues
                          : mrsValidationFilter === 'COL_F'
                          ? mrsValidation.issues.filter((i) => i.column === 'F')
                          : mrsValidation.issues.filter((i) => i.column === 'H' || i.column === 'I')
                        )
                          .slice(0, showAllMrsErrors ? undefined : 6)
                          .map((issue, idx) => (
                            <div key={idx} className="p-2 flex items-start justify-between gap-2 hover:bg-red-50/40">
                              <div className="flex items-start gap-2">
                                <span className="font-bold text-red-900 bg-red-100 px-1.5 py-0.5 rounded text-[10px] shrink-0">
                                  Linha {issue.excelRow}
                                </span>
                                <span className="font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded text-[10px] shrink-0">
                                  {issue.columnName}
                                </span>
                                <div className="space-y-0.5">
                                  <p className="text-slate-800 text-[11px] font-sans">{issue.message}</p>
                                  {issue.wagonIdentifier && (
                                    <p className="text-[10px] text-slate-500 font-mono">
                                      Referência: {issue.wagonIdentifier}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="text-[10px] text-slate-500 font-mono block">Valor lido:</span>
                                <code className="text-[10px] bg-slate-100 px-1 py-0.5 rounded font-mono text-red-700 font-bold border border-slate-200">
                                  {issue.foundValue}
                                </code>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>

                    {/* Ação e liberação de emergência */}
                    <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-red-200">
                      <p className="text-[10px] text-red-800 font-sans">
                        Substitua a planilha Athus com os dados corrigidos para formalizar com segurança.
                      </p>
                      <label className="flex items-center gap-1.5 text-[11px] text-red-900 font-bold cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={allowMrsOverride}
                          onChange={(e) => setAllowMrsOverride(e.target.checked)}
                          className="rounded border-red-300 text-red-700 focus:ring-red-500 cursor-pointer"
                        />
                        <span>Permitir formalizar mesmo com dados faltantes</span>
                      </label>
                    </div>
                  </div>
              </div>
            )}

            {parseError && (
              <div className="bg-red-50 border border-red-200 text-red-800 p-3 rounded-lg flex items-center gap-2 text-xs font-mono">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{parseError}</span>
              </div>
            )}

            {/* Parsed Preview */}
            {parsedWagons.length > 0 && (
              <div className="space-y-2 border border-slate-200 rounded-xl p-3 bg-slate-50/50">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 text-xs font-mono flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>PRÉVIA DO COMPARATIVO ({parsedWagons.length} VAGÕES):</span>
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    Previsualização
                  </span>
                </div>

                <div className="overflow-x-auto border border-slate-300 rounded-lg bg-white">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-[#2d529a] text-white border-b border-blue-950 text-[11px]">
                      <tr>
                        <th className="p-1.5 text-center w-10">SEQ</th>
                        <th className="p-1.5">PLACA VAGÃO</th>
                        <th className="p-1.5">CLIENTE</th>
                        <th className="p-1.5">ORIGEM</th>
                        <th className="p-1.5 text-right">BRUTO ORIGEM</th>
                        <th className="p-1.5 text-right">TARA ORIGEM</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-[11px]">
                      {parsedWagons.slice(0, 8).map((w) => {
                        const rowIssue = isMRS && mrsValidation ? mrsValidation.issuesByRow[w.sequence + 1] : undefined;
                        const hasColFIssue = rowIssue?.some((i) => i.column === 'F');
                        const hasColHIssue = rowIssue?.some((i) => i.column === 'H') || w.tareOriginKg === undefined;
                        const hasColIIssue = rowIssue?.some((i) => i.column === 'I') || w.grossOriginWeightKg === undefined;

                        return (
                          <tr key={w.id} className={`hover:bg-slate-50 ${rowIssue ? 'bg-amber-50/30' : ''}`}>
                            <td className="p-1.5 text-center font-bold text-slate-500">{w.sequence}</td>
                            <td className="p-1.5 font-black text-slate-900">
                              <div className="flex items-center gap-1.5">
                                <span>{w.wagonNumber}</span>
                                {hasColFIssue && (
                                  <span
                                    className="px-1 py-0.2 text-[9px] bg-red-100 text-red-700 border border-red-300 rounded font-bold"
                                    title="Inconsistência na numeração da Coluna F"
                                  >
                                    ERRO PLACA
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-1.5 font-mono">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] ${
                                  w.client === '(ANALISAR)' || !w.client || w.client === 'ANALISAR'
                                    ? 'bg-red-50 text-red-600 border-red-300 font-black animate-pulse'
                                    : 'bg-blue-50 text-blue-900 border-blue-200 font-bold'
                                }`}
                              >
                                {w.client || '(ANALISAR)'}
                              </span>
                            </td>
                            <td className="p-1.5 font-bold text-slate-800">
                              <span
                                className={`px-1.5 py-0.5 rounded border ${
                                  !w.originName || w.originName.includes('ANALISAR')
                                    ? 'bg-red-50 text-red-600 border-red-300 font-black animate-pulse'
                                    : 'bg-blue-50 text-blue-900 border-blue-200'
                                }`}
                              >
                                {w.originName || '(ANALISAR)'}
                              </span>
                            </td>
                            <td className="p-1.5 text-right font-bold text-slate-800">
                              {w.grossOriginWeightKg !== undefined ? (
                                `${w.grossOriginWeightKg.toLocaleString('pt-BR')} kg`
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold border border-red-200">
                                  SEM BRUTO
                                </span>
                              )}
                            </td>
                            <td className="p-1.5 text-right font-bold text-slate-800">
                              {w.tareOriginKg !== undefined ? (
                                `${w.tareOriginKg.toLocaleString('pt-BR')} kg`
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold border border-red-200">
                                  SEM TARA
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-100 p-4 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
          >
            Cancelar
          </button>

          {(() => {
            const isMrsInvalid = !isBaseSpreadsheetDetected && isMRS && mrsValidation !== null && !mrsValidation.isValid && !allowMrsOverride;
            const isBlockedByPdfs = !isBaseSpreadsheetDetected && isProcessingPdfs;
            const isConfirmBlocked = parsedWagons.length === 0 || isBlockedByPdfs || isMrsInvalid;

            return (
              <button
                type="button"
                onClick={handleConfirmUpload}
                disabled={isConfirmBlocked}
                className={`px-5 py-2.5 rounded-xl font-black text-xs flex items-center gap-2 shadow-md transition-all ${
                  isConfirmBlocked
                    ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                    : isBaseSpreadsheetDetected
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-emerald-900/20 active:scale-95 cursor-pointer ring-2 ring-emerald-400/50'
                    : allowMrsOverride && isMRS && mrsValidation && !mrsValidation.isValid
                    ? 'bg-amber-700 hover:bg-amber-800 text-white shadow-amber-900/20 active:scale-95 cursor-pointer'
                    : 'bg-blue-800 hover:bg-blue-900 text-white shadow-blue-900/20 active:scale-95 cursor-pointer'
                }`}
              >
                {isBlockedByPdfs ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-amber-200" />
                    <span>
                      {isMRS ? 'LENDO CTES PDF' : 'LENDO NOTAS FISCAIS PDF'} {pdfFiles.length > 0 ? `(${pdfProcessedCount}/${pdfFiles.length})` : ''}...
                    </span>
                  </>
                ) : isMrsInvalid ? (
                  <>
                    <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                    <span>CORRIJA A PLANILHA ATHUS ({mrsValidation?.issues.length} ERROS)</span>
                  </>
                ) : isBaseSpreadsheetDetected ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
                    <span>CONFIRMAR E CRIAR COMPARATIVO ({parsedWagons.length} VAGÕES • PLANILHA BASE)</span>
                  </>
                ) : allowMrsOverride && isMRS && mrsValidation && !mrsValidation.isValid ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>FORÇAR CRIAÇÃO COM DADOS FALTANTES ({parsedWagons.length} VAGÕES)</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>CONFIRMAR E CRIAR COMPARATIVO ({parsedWagons.length} VAGÕES)</span>
                  </>
                )}
              </button>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
