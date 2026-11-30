// Polyfill Uint8Array.prototype.toHex for environments that lack ES2024 Uint8Array methods
if (typeof Uint8Array !== 'undefined' && !(Uint8Array.prototype as any).toHex) {
  Object.defineProperty(Uint8Array.prototype, 'toHex', {
    value: function toHex() {
      let hex = '';
      for (let i = 0; i < this.length; i++) {
        hex += this[i].toString(16).padStart(2, '0');
      }
      return hex;
    },
    writable: true,
    configurable: true,
  });
}

import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

// Configure worker using legacy build that contains toHex polyfill
if (typeof window !== 'undefined') {
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
  } catch (e) {
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version || '4.10.38'}/pdf.worker.min.mjs`;
    } catch {
      // Ignore
    }
  }
}

export interface ExtractedDCLData {
  fileName: string;
  folderName?: string;
  subfolderName?: string;
  fullPath?: string;
  wagonCode?: string;
  wagonSeries?: string;
  fullWagonPlate?: string;
  expedidorMunicipio?: string;
  remetenteMunicipio?: string;
  remetente?: string;
  detectedClient?: string;
  topOrigem?: string;
  detectedOrigin: string;
  rawText: string;
}

// Remove accents and normalize to uppercase ASCII string
export function normalizeCityName(cityName: string): string {
  if (!cityName) return '';
  return cityName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const KNOWN_ORIGIN_CITIES: string[] = [
  'RONDONOPOLIS',
  'ALTO TAQUARI',
  'ITIQUIRA',
  'RIO VERDE',
  'PRIMAVERA DO LESTE',
  'NOVA MUTUM',
  'LUCAS DO RIO VERDE',
  'SORRISO',
  'SINOP',
  'JATAI',
  'CHAPADAO DO SUL',
  'PEDERNEIRAS',
  'ARARAQUARA',
  'PAULINIA',
  'RIO CLARO',
  'SUMARE',
  'CAMPINAS',
  'SANTOS',
  'CUBATAO',
  'SAO CARLOS',
  'BAURU',
  'MARINGA',
  'LONDRINA',
  'CASCAVEL',
  'GUARAPUAVA',
  'PARANAGUA',
  'PONTA GROSSA',
  'CURITIBA',
  'ITAGUAI',
  'TRES RIOS',
  'JUIZ DE FORA',
  'BARRA DO PIRAI',
  'BELO HORIZONTE',
  'CONGONHAS',
  'JECEABA',
];

/**
 * Validates if a string is a plausible city name and not a section label or address fragment
 */
export function isValidOriginCity(city: string): boolean {
  if (!city || typeof city !== 'string') return false;
  const trimmed = city.trim();
  if (trimmed.length < 3 || trimmed.length > 35) return false;
  const norm = normalizeCityName(trimmed);
  if (!norm) return false;

  // Never allow pure numbers
  if (/^\d+$/.test(norm)) return false;
  // Must contain letters
  if (!/[A-Z]/.test(norm)) return false;

  const forbiddenTokens = [
    'INSCR',
    'ESTADUAL',
    'CNPJ',
    'CPF',
    'CEP',
    'PAIS',
    'FONE',
    'TELEFONE',
    'ENDERECO',
    'LOGRADOURO',
    'NUMERO',
    'COMPLEMENTO',
    'BAIRRO',
    'DISTRITO',
    'MUNICIPIO',
    'UF',
    'VAGAO',
    'SERIE',
    'PLACA',
    'EXPED',
    'REMET',
    'DESTIN',
    'RECEB',
    'TOMADOR',
    'ORIGEM',
    'TERMINO',
    'PRESTACAO',
    'SERVICO',
    'VEICULO',
    'CARGA',
    'AVENIDA',
    'RODOVIA',
    'CONTRATO',
    'EMISSAO',
    'VALOR',
    'PESO',
    'CHAVE',
    'NATUREZA',
    'ISENTO',
    'DANFE',
    'DACTE',
    'NOTA',
    'FISCAL',
    'RAZAO',
    'SOCIAL',
    'FANTASIA',
    'BRASIL',
    'MERCADORIA',
    'PRODUTO',
    'DOCUMENTO',
    'SEGURO',
    'MOTORISTA',
    'TRANSPORTE',
  ];

  for (const token of forbiddenTokens) {
    if (norm.includes(token)) return false;
  }

  return true;
}

/**
 * Cleans a city candidate string by removing prefixes (UF, Município, Inscrição Estadual),
 * trailing wagon identification, trailing state abbreviations (- MT, /MT, MT, etc.), CEP, CNPJ, and non-city tokens.
 */
export function cleanCityCandidate(candidate: string): string {
  if (!candidate || typeof candidate !== 'string') return '';
  let str = candidate.trim();

  // Strip leading prefixes like "UF:" or "/ UF" or "Município:"
  str = str.replace(/^(?:Munic[íi]pio(?:\s*[\/\-]\s*UF)?|UF)\s*[:\-\/]?\s*/i, '');
  str = str.replace(/^(?:[\/\-]?\s*UF\s*[:\-\/]?\s*)+/i, '');

  // Strip leading Inscrição Estadual prefix if present (e.g. "Inscrição Estadual: 13.456.789 RONDONOPOLIS")
  str = str.replace(
    /^(?:Inscri[çc][ãa]o(?:\s+Estadual)?|Inscr\.?\s*Est\.?|Inscr\.?|I\.?E\.?)\s*[:\-\/]?\s*(?:[0-9\.\-\/]+|ISENTO)?\s*/i,
    ''
  );

  // Strip trailing wagon identification fields (Cód. Vagão, Vagão, Série, Placa, etc.)
  str = str.replace(/\b(?:C[oó]d\.?|Codigo|C[oó]digo)?\s*(?:do\s*)?Vag[aã]o\b.*$/i, '');
  str = str.replace(/\b(?:Vag[aã]o|Vagao|S[eé]rie|Serie|Placa)\b.*$/i, '');

  // Strip trailing Inscrição Estadual (e.g. "RONDONOPOLIS Inscrição Estadual: 13.456.789")
  str = str.replace(
    /\b(?:Inscri[çc][ãa]o(?:\s+Estadual)?|Inscr\.?\s*Est\.?|Inscr\.?|I\.?E\.?)\b.*$/i,
    ''
  );

  // Strip trailing UF abbreviations like "- MT", "/ MT", " MT", "- SP", etc.
  str = str.replace(/(?:\s*[-\/]\s*|\s+)[A-Z]{2}$/i, '');

  // Strip trailing CEP, CNPJ, CPF, PAÍS, etc.
  str = str.replace(/\b(?:CEP|CNPJ|CPF|UF|PA[IÍ]S|FONE|TELEFONE|BAIRRO|ENDERE[CÇ]O|CHAVE|VALOR|PESO)\b.*$/i, '');

  // Strip trailing UF again if preceded by hyphen/slash
  str = str.replace(/(?:\s*[-\/]\s*|\s+)[A-Z]{2}$/i, '');

  // Strip trailing digits or punctuation
  str = str.replace(/[\d\.\-\/\:\,]+$/, '').trim();

  const norm = normalizeCityName(str);
  return isValidOriginCity(norm) ? norm : '';
}

/**
 * Extracts a normalized city name from a value line (e.g. "Rondonópolis MT Brasil 13456789 0334740")
 */
export function extractCityFromValueLine(line: string): string {
  if (!line) return '';
  const trimmed = line.trim();

  // Try direct clean candidate first
  const directClean = cleanCityCandidate(trimmed);
  if (directClean && isValidOriginCity(directClean)) {
    return directClean;
  }

  // Check if any known city appears directly in the line
  const normLine = normalizeCityName(trimmed);
  for (const known of KNOWN_ORIGIN_CITIES) {
    const reg = new RegExp(`\\b${known}\\b`, 'i');
    if (reg.test(normLine)) {
      return known;
    }
  }

  // Extract first word/phrase before UF, Brasil, or digits
  const match = trimmed.match(/^([A-Za-zÀ-ÿ\s\.\']+?)(?:\s+[A-Z]{2}\b|\s+\d|\s+BRASIL\b|$)/i);
  if (match && match[1]) {
    const cand = cleanCityCandidate(match[1]);
    if (cand && isValidOriginCity(cand)) return cand;
  }

  return '';
}

/**
 * Extracts wagon code (e.g. "0334740") from a text line if "Cód. Vagão:" is present
 */
export function extractWagonCodeFromLine(line: string): string {
  if (!line) return '';
  const match = line.match(/(?:C[oó]d\.?|Codigo|C[oó]digo)?\s*(?:do\s*)?Vag[aã]o\s*[:\s]*([0-9A-Z]+)/i);
  if (match && match[1]) {
    return match[1].trim().toUpperCase();
  }
  return '';
}

/**
 * Extracts a normalized city name from a single line containing "MUNICÍPIO / MUNICIPIO"
 */
export function extractCityFromMunicipioLine(line: string): string {
  if (!line) return '';

  // Check if known city exists on this line right next to Município
  const normLine = normalizeCityName(line);
  for (const known of KNOWN_ORIGIN_CITIES) {
    const reg = new RegExp(`\\b${known}\\b`, 'i');
    if (reg.test(normLine)) {
      return known;
    }
  }

  const munRegex =
    /Munic[íi]pio(?:\s*[\/\-]\s*UF)?\s*[:\-\/]?\s*([A-Za-zÀ-ÿ\s\.\']+?)(?:\s+(?:Inscri[çc][ãa]o(?:\s+Estadual)?|Inscr\.?\s*Est\.?|Inscr\.?|I\.?E\.?)\b|\s+(?:C[oó]d\.?|Codigo|C[oó]digo)?\s*(?:do\s*)?Vag[aã]o\b|\s+Vag[aã]o\b|\s+S[eé]rie\b|\s+Placa\b|\s+CEP\b|\s+CNPJ\b|\s+CPF\b|\s+UF\b|\s*-\s*[A-Z]{2}\b|\s*\/\s*[A-Z]{2}\b|\s+[A-Z]{2}\b|\s+\d{5}-?\d{3}\b|\s+PA[IÍ]S\b|\s+FONE\b|\s+TELEFONE\b|\s+Munic[íi]pio|\s*$)/i;
  const match = line.match(munRegex);
  if (match && match[1]) {
    const cleaned = cleanCityCandidate(match[1]);
    if (cleaned && isValidOriginCity(cleaned)) return cleaned;
  }

  const munIdx = line.search(/Munic[íi]pio/i);
  if (munIdx !== -1) {
    const afterMun = line.substring(munIdx).replace(/^Munic[íi]pio(?:\s*[\/\-]\s*UF)?\s*[:\-\/]?\s*/i, '');
    const cleaned = cleanCityCandidate(afterMun);
    if (cleaned && isValidOriginCity(cleaned)) return cleaned;
  }

  return '';
}

/**
 * Extracts the "Municipio:" field that comes directly below / after "Expedidor:".
 * Strictly ignores any "Municipio:" field that belongs to "Remetente", "Recebedor", or "Destinatário".
 */
export function extractExpedidorMunicipio(text: string): string {
  if (!text) return '';

  // 1. Check tagged geometric extraction from spatial processing
  const geoMatch = text.match(/\[EXPEDIDOR_MUNICIPIO:\s*([^\]]+)\]/i);
  if (geoMatch && geoMatch[1]) {
    const city = cleanCityCandidate(geoMatch[1]);
    if (city && isValidOriginCity(city)) return city;
  }

  const lines = text.split('\n');

  // 2. Locate Expedidor header in full text
  const expMatch = text.match(/\b(?:DADOS\s+(?:DO\s+)?|IDENTIFICA[CÇ][AÃ]O\s+(?:DO\s+)?)?EXPEDIDOR\b[:\s]*/i);
  if (expMatch && expMatch.index !== undefined) {
    const afterExp = text.substring(expMatch.index, expMatch.index + 1800);
    const stopIdx = afterExp.search(
      /\b(?:DADOS\s+(?:DO\s+)?|IDENTIFICA[CÇ][AÃ]O\s+(?:DO\s+)?)?(?:RECEBEDOR|DESTINAT[AÁ]RIO|DESTINATARIO|TOMADOR|VALORES\s+DA\s+PRESTA[CÇ][AÃ]O|DADOS\s+DO\s+VE[IÍ]CULO|DADOS\s+DA\s+CARGA)\b/i
    );
    const expSection = stopIdx !== -1 ? afterExp.substring(0, stopIdx) : afterExp;

    const secLines = expSection.split('\n');
    for (let i = 0; i < secLines.length; i++) {
      const l = secLines[i];
      if (/Munic[íi]pio/i.test(l)) {
        const city = extractCityFromMunicipioLine(l);
        if (city && isValidOriginCity(city)) return city;

        // Check the next line(s) below for value row
        for (let j = i + 1; j <= Math.min(secLines.length - 1, i + 3); j++) {
          const nextL = secLines[j].trim();
          if (!nextL) continue;
          if (/\b(?:RECEBEDOR|DESTINAT[AÁ]RIO|TOMADOR|VALORES)\b/i.test(nextL)) break;
          const nextCity = extractCityFromValueLine(nextL);
          if (nextCity && isValidOriginCity(nextCity)) return nextCity;
        }
      }
    }

    const munMatch = expSection.match(
      /Munic[íi]pio(?:\s*[\/\-]\s*UF)?\s*[:\-\/]?\s*([A-Za-zÀ-ÿ\s\.\']+?)(?:\s+(?:Inscri[çc][ãa]o|Inscr|IE|C[oó]d|Vag[aã]o|CEP|CNPJ|CPF|UF|PA[IÍ]S|FONE)\b|\s*-\s*[A-Z]{2}\b|\s*\/\s*[A-Z]{2}\b|\s+[A-Z]{2}\b|\s+\d{5}-?\d{3}\b|\s*$|\r|\n)/i
    );
    if (munMatch && munMatch[1]) {
      const city = cleanCityCandidate(munMatch[1]);
      if (city && isValidOriginCity(city)) return city;
    }

    // Check known cities in Expedidor section
    const normExp = normalizeCityName(expSection);
    for (const known of KNOWN_ORIGIN_CITIES) {
      const reg = new RegExp(`\\b${known}\\b`, 'i');
      if (reg.test(normExp)) {
        return known;
      }
    }
  }

  // 3. Search for any line having both "Município" and "Cód. Vagão" or "Vagão"
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/Munic[íi]pio/i.test(line) && /(?:C[oó]d\.?|Vag[aã]o)/i.test(line)) {
      const city = extractCityFromMunicipioLine(line);
      if (city && isValidOriginCity(city)) return city;
      if (i + 1 < lines.length) {
        const nextCity = extractCityFromValueLine(lines[i + 1]);
        if (nextCity && isValidOriginCity(nextCity)) return nextCity;
      }
    }
  }

  // 4. Visual lines ordered from top to bottom (check block after EXPEDIDOR)
  const visualMatch = text.match(/---\s*LINHAS\s+VISUAIS[^\n]*---\n([\s\S]*?)(?:---|\n\n\n|$)/i);
  if (visualMatch) {
    const visualLines = visualMatch[1].split('\n');
    const expIdx = visualLines.findIndex((l) => /\bEXPEDIDOR\b/i.test(l));
    if (expIdx !== -1) {
      for (let j = expIdx; j < Math.min(visualLines.length, expIdx + 15); j++) {
        const line = visualLines[j];
        if (j > expIdx && /\b(?:RECEBEDOR|DESTINAT[AÁ]RIO|TOMADOR|VALORES|DADOS\s+DA\s+CARGA)\b/i.test(line)) {
          break;
        }
        if (/Munic[íi]pio/i.test(line)) {
          const extracted = extractCityFromMunicipioLine(line);
          if (extracted && isValidOriginCity(extracted)) return extracted;
          if (j + 1 < visualLines.length) {
            const nextCity = extractCityFromValueLine(visualLines[j + 1]);
            if (nextCity && isValidOriginCity(nextCity)) return nextCity;
          }
        }
      }
    }
  }

  // 5. Left Column block isolation
  const leftColMatch = text.match(/---\s*COLUNA\s+ESQUERDA[^\n]*---\n([\s\S]*?)(?:---|\n\n\n|$)/i);
  if (leftColMatch) {
    const leftLines = leftColMatch[1].split('\n');
    const expLineIdx = leftLines.findIndex((l) => /\bEXPEDIDOR\b/i.test(l));
    if (expLineIdx !== -1) {
      for (let j = expLineIdx; j < Math.min(leftLines.length, expLineIdx + 12); j++) {
        const line = leftLines[j];
        if (j > expLineIdx && /\b(?:RECEBEDOR|DESTINAT[AÁ]RIO|TOMADOR)\b/i.test(line)) break;
        if (/Munic[íi]pio/i.test(line)) {
          const extracted = extractCityFromMunicipioLine(line);
          if (extracted && isValidOriginCity(extracted)) return extracted;
          if (j + 1 < leftLines.length) {
            const nextCity = extractCityFromValueLine(leftLines[j + 1]);
            if (nextCity && isValidOriginCity(nextCity)) return nextCity;
          }
        }
      }
    }
  }

  // 6. Inspect all "Município:" occurrences in the whole text.
  // We want ONLY the one after Expedidor.
  const allCandidates: { city: string; hasVagao: boolean; isUnderRemetente: boolean }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/Munic[íi]pio/i.test(line)) {
      let city = extractCityFromMunicipioLine(line);
      if (!city && i + 1 < lines.length) {
        city = extractCityFromValueLine(lines[i + 1]);
      }
      if (city && isValidOriginCity(city)) {
        const hasVagao = /(?:C[oó]d\.?|Vag[aã]o)/i.test(line);
        const prevBlock = lines.slice(Math.max(0, i - 6), i).join(' ');
        const isUnderRemetente = /\bREMETENTE\b/i.test(prevBlock) && !/\bEXPEDIDOR\b/i.test(prevBlock);
        allCandidates.push({ city, hasVagao, isUnderRemetente });
      }
    }
  }

  // If one of the candidates has Cód. Vagão on it, it is definitively Expedidor
  const vagaoCandidate = allCandidates.find((c) => c.hasVagao);
  if (vagaoCandidate) return vagaoCandidate.city;

  // Filter out any candidates that are explicitly under Remetente
  const nonRemetenteCandidates = allCandidates.filter((c) => !c.isUnderRemetente);
  if (nonRemetenteCandidates.length > 0) {
    return nonRemetenteCandidates[0].city;
  }

  // If multiple candidates exist, Occurrence 2 is Expedidor, Occurrence 1 is Remetente
  if (allCandidates.length >= 2) {
    return allCandidates[1].city;
  }

  // If only 1 candidate exists and it's NOT under Remetente, return it
  if (allCandidates.length === 1 && !allCandidates[0].isUnderRemetente) {
    return allCandidates[0].city;
  }

  // 7. Início da Prestação fallback for CT-e (e.g. SP - 3536703 - PEDERNEIRAS)
  const inicioGeo = text.match(/\[INICIO_PRESTACAO:\s*([^\]]+)\]/i);
  if (inicioGeo && inicioGeo[1]) {
    const city = cleanCityCandidate(inicioGeo[1]);
    if (city && isValidOriginCity(city)) return city;
  }

  const inicioMatch = text.match(
    /IN[ÍI]CIO\s+(?:DA\s+)?PRESTA[CÇ][AÃ]O[\s\S]{1,120}?[A-Z]{2}\s*-\s*\d{5,8}\s*-\s*([A-Za-zÀ-ÿ\s\.\']+?)(?:\s*-\s*[A-Z]{2}|\r|\n|\s{2,}|$)/i
  );
  if (inicioMatch && inicioMatch[1]) {
    const city = cleanCityCandidate(inicioMatch[1]);
    if (city && isValidOriginCity(city)) return city;
  }

  return '';
}

export interface RemetenteInfo {
  name: string;
  clientCode: string; // 'LDC' | 'CGL' | 'CGL/LDC' | '(ANALISAR)'
  municipio?: string;
}

/**
 * Extracts REMETENTE information from CTE/DCL text:
 * - Detects client (LOUIS DREYFUS -> LDC, CARGILL -> CGL, or combinations)
 * - Detects Remetente name/razão social
 * - Detects Remetente municipality if present
 */
export function extractRemetenteInfo(text: string): RemetenteInfo {
  if (!text) return { name: '', clientCode: '(ANALISAR)', municipio: '' };

  let clientCode = '';
  let remetenteName = '';
  let municipio = '';

  // 1. Check tagged geometric extraction from spatial processing
  const clientGeo = text.match(/\[REMETENTE_CLIENT:\s*([^\]]+)\]/i);
  if (clientGeo && clientGeo[1]) {
    clientCode = clientGeo[1].trim().toUpperCase();
  }

  const nameGeo = text.match(/\[REMETENTE_NAME:\s*([^\]]+)\]/i);
  if (nameGeo && nameGeo[1]) {
    remetenteName = nameGeo[1].trim().toUpperCase();
  }

  const munGeo = text.match(/\[REMETENTE_MUNICIPIO:\s*([^\]]+)\]/i);
  if (munGeo && munGeo[1]) {
    const cand = cleanCityCandidate(munGeo[1]);
    if (cand && isValidOriginCity(cand)) {
      municipio = cand;
    }
  }

  // 2. Identify the REMETENTE block within text
  const remMatch = text.match(/\b(?:DADOS\s+(?:DO\s+)?|IDENTIFICA[CÇ][AÃ]O\s+(?:DO\s+)?)?REMETENTE\b[:\s]*/i);
  let remSection = '';
  if (remMatch && remMatch.index !== undefined) {
    const afterRem = text.substring(remMatch.index, remMatch.index + 2000);
    const stopIdx = afterRem.search(
      /\b(?:DADOS\s+(?:DO\s+)?|IDENTIFICA[CÇ][AÃ]O\s+(?:DO\s+)?)?(?:EXPEDIDOR|RECEBEDOR|DESTINAT[AÁ]RIO|DESTINATARIO|TOMADOR|VALORES\s+DA\s+PRESTA[CÇ][AÃ]O|DADOS\s+DO\s+VE[IÍ]CULO|DADOS\s+DA\s+CARGA)\b/i
    );
    remSection = stopIdx !== -1 ? afterRem.substring(0, stopIdx) : afterRem;
  }

  const searchScope = (remSection + '\n' + text).toUpperCase();

  if (!clientCode || clientCode === '(ANALISAR)') {
    const hasLdc =
      searchScope.includes('LOUIS DREYFUS') ||
      searchScope.includes('DREYFUS') ||
      searchScope.includes('LDC COMPANY') ||
      searchScope.includes('LDC BRASIL');

    const hasCgl =
      searchScope.includes('CARGILL') ||
      searchScope.includes('CARGILL AGRICOLA') ||
      searchScope.includes('CARGILL AGRÍCOLA');

    if (hasLdc && hasCgl) {
      clientCode = 'CGL/LDC';
    } else if (hasLdc) {
      clientCode = 'LDC';
      if (!remetenteName) remetenteName = 'LOUIS DREYFUS';
    } else if (hasCgl) {
      clientCode = 'CGL';
      if (!remetenteName) remetenteName = 'CARGILL';
    }
  }

  // If municipio still not detected, search within remSection for Município line
  if (!municipio && remSection) {
    const lines = remSection.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/Munic[íi]pio/i.test(line)) {
        const city = extractCityFromMunicipioLine(line);
        if (city && isValidOriginCity(city)) {
          municipio = city;
          break;
        }
        if (i + 1 < lines.length) {
          const nextCity = extractCityFromValueLine(lines[i + 1]);
          if (nextCity && isValidOriginCity(nextCity)) {
            municipio = nextCity;
            break;
          }
        }
      }
    }

    if (!municipio) {
      const norm = normalizeCityName(remSection);
      for (const known of KNOWN_ORIGIN_CITIES) {
        const reg = new RegExp(`\\b${known}\\b`, 'i');
        if (reg.test(norm)) {
          municipio = known;
          break;
        }
      }
    }
  }

  return {
    name: remetenteName,
    clientCode: clientCode || '(ANALISAR)',
    municipio: municipio || '',
  };
}

/**
 * Extracts plain text from all pages of a PDF File with spatial line reconstruction,
 * column separation (isolating Left Column: Expedidor/Remetente from Right Column: Recebedor/Destinatário),
 * and geometric bounding box detection for DACTE CTEs.
 */
export async function extractTextFromPDF(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
    disableFontFace: true,
  });

  const pdf = await loadingTask.promise;
  let fullText = '';

  try {
    // Usually all origin/expedidor info is on page 1. Limit to at most 2 pages for optimal performance.
    const maxPages = Math.min(pdf.numPages, 2);

    for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.0 });
      const pageWidth = viewport.width || 595.28;
      const textContent = await page.getTextContent();

      // 1. Gather all text fragments with spatial coordinates
      const rawItems: { str: string; x: number; y: number; width: number; height: number }[] = [];
      for (const item of textContent.items as any[]) {
        if (!item || typeof item.str !== 'string') continue;
        const str = item.str.trim();
        if (!str) continue;
        const x = Array.isArray(item.transform) ? item.transform[4] : 0;
        const y = Array.isArray(item.transform) ? item.transform[5] : 0;
        rawItems.push({
          str: item.str,
          x,
          y,
          width: item.width || 0,
          height: item.height || 0,
        });
      }

      // 2. Spatial sorting: Y descending (top to bottom), X ascending (left to right)
      const sortedItems = [...rawItems].sort((a, b) => {
        if (Math.abs(b.y - a.y) > 4.5) {
          return b.y - a.y;
        }
        return a.x - b.x;
      });

      // Group sorted items into visual lines
      const visualLines: string[] = [];
      let currentLine: typeof rawItems = [];
      let currentY: number | null = null;

      for (const item of sortedItems) {
        if (currentY === null || Math.abs(item.y - currentY) <= 4.5) {
          currentLine.push(item);
          if (currentY === null) currentY = item.y;
        } else {
          if (currentLine.length > 0) {
            visualLines.push(currentLine.map((it) => it.str).join(' ').trim());
          }
          currentLine = [item];
          currentY = item.y;
        }
      }
      if (currentLine.length > 0) {
        visualLines.push(currentLine.map((it) => it.str).join(' ').trim());
      }

      // 3. Left column isolation (x < 52% of page width)
      const leftItems = rawItems
        .filter((it) => it.x < pageWidth * 0.52)
        .sort((a, b) => {
          if (Math.abs(b.y - a.y) > 4.5) return b.y - a.y;
          return a.x - b.x;
        });

      const leftLines: string[] = [];
      let curLeftLine: typeof rawItems = [];
      let curLeftY: number | null = null;
      for (const it of leftItems) {
        if (curLeftY === null || Math.abs(it.y - curLeftY) <= 4.5) {
          curLeftLine.push(it);
          if (curLeftY === null) curLeftY = it.y;
        } else {
          if (curLeftLine.length > 0) {
            leftLines.push(curLeftLine.map((i) => i.str).join(' ').trim());
          }
          curLeftLine = [it];
          curLeftY = it.y;
        }
      }
      if (curLeftLine.length > 0) {
        leftLines.push(curLeftLine.map((i) => i.str).join(' ').trim());
      }

      // 4. Geometric detection of EXPEDIDOR municipality and wagon box
      let geometricExpedidorCity = '';
      let geometricExpedidorWagon = '';

      const expedidorLabelItem = rawItems.find((it) =>
        /\b(?:DADOS\s+(?:DO\s+)?|IDENTIFICA[CÇ][AÃ]O\s+(?:DO\s+)?)?EXPEDIDOR\b/i.test(it.str)
      );
      if (expedidorLabelItem) {
        const expY = expedidorLabelItem.y;
        // Search items below EXPEDIDOR without cutting off the right side (where Cód. Vagão is located)
        const expedidorBoxItems = rawItems
          .filter(
            (it) =>
              it.y <= expY + 5 &&
              it.y >= expY - 200
          )
          .sort((a, b) => {
            if (Math.abs(b.y - a.y) > 4.5) return b.y - a.y;
            return a.x - b.x;
          });

        const munItem = expedidorBoxItems.find((it) => /Munic[íi]pio/i.test(it.str));
        if (munItem) {
          const munLineItems = expedidorBoxItems
            .filter((it) => Math.abs(it.y - munItem.y) <= 4.5)
            .sort((a, b) => a.x - b.x);
          const munLineText = munLineItems.map((it) => it.str).join(' ');
          const extractedCity = extractCityFromMunicipioLine(munLineText);
          if (extractedCity && isValidOriginCity(extractedCity)) {
            geometricExpedidorCity = extractedCity;
          }
          const extractedWagon = extractWagonCodeFromLine(munLineText);
          if (extractedWagon) {
            geometricExpedidorWagon = extractedWagon;
          }

          // If city not found on the same line, check items to the right of munItem
          if (!geometricExpedidorCity) {
            for (const item of munLineItems) {
              if (item.x > munItem.x) {
                const cand = cleanCityCandidate(item.str);
                if (cand && isValidOriginCity(cand)) {
                  geometricExpedidorCity = cand;
                  break;
                }
              }
            }
          }

          // If city still not found, check the line directly below munItem (values row)
          if (!geometricExpedidorCity) {
            const nextLineItems = expedidorBoxItems
              .filter((it) => it.y < munItem.y - 2.5 && it.y >= munItem.y - 25)
              .sort((a, b) => a.x - b.x);
            if (nextLineItems.length > 0) {
              const nextY = nextLineItems[0].y;
              const actualNextLine = nextLineItems.filter((it) => Math.abs(it.y - nextY) <= 4.5);
              const nextLineText = actualNextLine.map((it) => it.str).join(' ');
              const cityFromNext = extractCityFromValueLine(nextLineText);
              if (cityFromNext && isValidOriginCity(cityFromNext)) {
                geometricExpedidorCity = cityFromNext;
              }
              if (!geometricExpedidorWagon) {
                const wag = extractWagonCodeFromLine(nextLineText);
                if (wag) geometricExpedidorWagon = wag;
              }
            }
          }
        }

        // Check if any item in expedidorBox matches a known origin city (e.g. RONDONOPOLIS)
        if (!geometricExpedidorCity) {
          for (const it of expedidorBoxItems) {
            const normIt = normalizeCityName(it.str);
            const foundKnown = KNOWN_ORIGIN_CITIES.find(
              (c) => normIt === c || normIt.startsWith(c + ' ') || normIt.endsWith(' ' + c)
            );
            if (foundKnown) {
              geometricExpedidorCity = foundKnown;
              break;
            }
          }
        }

        if (!geometricExpedidorWagon) {
          for (const it of expedidorBoxItems) {
            const wag = extractWagonCodeFromLine(it.str);
            if (wag) {
              geometricExpedidorWagon = wag;
              break;
            }
          }
        }
      }

      // If not found geometrically, check visual lines for lines with Município and Vagão / Cód.
      if (!geometricExpedidorCity) {
        for (const line of visualLines) {
          if (/Munic[íi]pio/i.test(line) && /(?:C[oó]d\.?|Vag[aã]o)/i.test(line)) {
            const city = extractCityFromMunicipioLine(line);
            if (city && isValidOriginCity(city)) {
              geometricExpedidorCity = city;
              const vag = extractWagonCodeFromLine(line);
              if (vag) geometricExpedidorWagon = vag;
              break;
            }
          }
        }
      }

      // 4.1 Geometric detection of REMETENTE client, name and municipality
      let geometricRemetenteClient = '';
      let geometricRemetenteName = '';
      let geometricRemetenteCity = '';

      const remetenteLabelItem = rawItems.find((it) =>
        /\b(?:DADOS\s+(?:DO\s+)?|IDENTIFICA[CÇ][AÃ]O\s+(?:DO\s+)?)?REMETENTE\b/i.test(it.str)
      );
      if (remetenteLabelItem) {
        const remY = remetenteLabelItem.y;
        const remetenteBoxItems = rawItems
          .filter(
            (it) =>
              it.y <= remY + 5 &&
              it.y >= remY - 180 &&
              it.x < pageWidth * 0.65
          )
          .sort((a, b) => {
            if (Math.abs(b.y - a.y) > 4.5) return b.y - a.y;
            return a.x - b.x;
          });

        const remBoxText = remetenteBoxItems.map((it) => it.str).join(' ').toUpperCase();
        if (
          remBoxText.includes('LOUIS DREYFUS') ||
          remBoxText.includes('DREYFUS') ||
          remBoxText.includes('LDC COMPANY') ||
          remBoxText.includes('LDC BRASIL')
        ) {
          geometricRemetenteClient = 'LDC';
          geometricRemetenteName = 'LOUIS DREYFUS';
        } else if (remBoxText.includes('CARGILL') || remBoxText.includes('CGL')) {
          geometricRemetenteClient = 'CGL';
          geometricRemetenteName = 'CARGILL';
        }

        const remMunItem = remetenteBoxItems.find((it) => /Munic[íi]pio/i.test(it.str));
        if (remMunItem) {
          const remMunLineItems = remetenteBoxItems
            .filter((it) => Math.abs(it.y - remMunItem.y) <= 4.5)
            .sort((a, b) => a.x - b.x);
          const remMunLineText = remMunLineItems.map((it) => it.str).join(' ');
          const extractedRemCity = extractCityFromMunicipioLine(remMunLineText);
          if (extractedRemCity && isValidOriginCity(extractedRemCity)) {
            geometricRemetenteCity = extractedRemCity;
          }
          if (!geometricRemetenteCity) {
            for (const item of remMunLineItems) {
              if (item.x > remMunItem.x) {
                const cand = cleanCityCandidate(item.str);
                if (cand && isValidOriginCity(cand)) {
                  geometricRemetenteCity = cand;
                  break;
                }
              }
            }
          }
          if (!geometricRemetenteCity) {
            const nextLineItems = remetenteBoxItems
              .filter((it) => it.y < remMunItem.y - 2.5 && it.y >= remMunItem.y - 25)
              .sort((a, b) => a.x - b.x);
            if (nextLineItems.length > 0) {
              const nextY = nextLineItems[0].y;
              const actualNextLine = nextLineItems.filter((it) => Math.abs(it.y - nextY) <= 4.5);
              const nextLineText = actualNextLine.map((it) => it.str).join(' ');
              const cityFromNext = extractCityFromValueLine(nextLineText);
              if (cityFromNext && isValidOriginCity(cityFromNext)) {
                geometricRemetenteCity = cityFromNext;
              }
            }
          }
        }
      }

      // Check visual lines for Remetente client if still not found
      if (!geometricRemetenteClient) {
        for (const line of visualLines) {
          const u = line.toUpperCase();
          if (u.includes('LOUIS DREYFUS') || u.includes('DREYFUS')) {
            geometricRemetenteClient = 'LDC';
            geometricRemetenteName = 'LOUIS DREYFUS';
            break;
          } else if (u.includes('CARGILL')) {
            geometricRemetenteClient = 'CGL';
            geometricRemetenteName = 'CARGILL';
            break;
          }
        }
      }

      // 5. Início da prestação detection (SP - 3536703 - PEDERNEIRAS)
      let geometricInicioCity = '';
      const visualTextCombined = visualLines.join('\n');
      const inicioMatch = visualTextCombined.match(
        /IN[ÍI]CIO\s+(?:DA\s+)?PRESTA[CÇ][AÃ]O[\s\S]{1,120}?[A-Z]{2}\s*-\s*\d{5,8}\s*-\s*([A-Za-zÀ-ÿ\s\.\']+?)(?:\s*-\s*[A-Z]{2}|\r|\n|\s{2,}|$)/i
      );
      if (inicioMatch && inicioMatch[1]) {
        geometricInicioCity = cleanCityCandidate(inicioMatch[1]);
      }

      // 6. Assemble comprehensive textual representation
      if (geometricExpedidorCity) {
        fullText += `[EXPEDIDOR_MUNICIPIO: ${geometricExpedidorCity}]\n`;
      }
      if (geometricExpedidorWagon) {
        fullText += `[EXPEDIDOR_VAGAO: ${geometricExpedidorWagon}]\n`;
      }
      if (geometricRemetenteClient) {
        fullText += `[REMETENTE_CLIENT: ${geometricRemetenteClient}]\n`;
      }
      if (geometricRemetenteName) {
        fullText += `[REMETENTE_NAME: ${geometricRemetenteName}]\n`;
      }
      if (geometricRemetenteCity) {
        fullText += `[REMETENTE_MUNICIPIO: ${geometricRemetenteCity}]\n`;
      }
      if (geometricInicioCity) {
        fullText += `[INICIO_PRESTACAO: ${geometricInicioCity}]\n`;
      }

      fullText += '\n--- COLUNA ESQUERDA (EXPEDIDOR / REMETENTE) ---\n';
      fullText += leftLines.join('\n') + '\n';

      fullText += '\n--- LINHAS VISUAIS (ORDENADAS POR POSIÇÃO) ---\n';
      fullText += visualLines.join('\n') + '\n';

      fullText += '\n--- STREAM ORIGINAL ---\n';
      fullText += rawItems.map((it) => it.str).join(' ') + '\n';

      // If page 1 already found expedidor municipality and remetente client, break early
      if (geometricExpedidorCity && geometricRemetenteClient) {
        break;
      }
      if (geometricExpedidorCity || geometricRemetenteCity || geometricInicioCity) {
        break;
      }
    }
  } finally {
    try {
      await (pdf as any).destroy?.();
      await (loadingTask as any).destroy?.();
    } catch {
      // Ignore
    }
  }

  return fullText;
}

/**
 * Parses DCL / Invoice content according to RUMO specifications:
 * - "Município" in Expedidor section (bottom column, NOT Remetente top column)
 * - Wagon Code (Cód. Vagão / Cod. Vagao / Série Vagão / Placa) located right next to origin or folder name
 */
export function parseDCLText(
  fileName: string,
  text: string,
  folderName?: string,
  subfolderName?: string,
  fullPath?: string
): ExtractedDCLData {
  const result: ExtractedDCLData = {
    fileName,
    folderName,
    subfolderName,
    fullPath,
    detectedOrigin: '',
    rawText: text,
  };

  // 1. Tagged wagon code from spatial processing
  const vagaoGeo = text.match(/\[EXPEDIDOR_VAGAO:\s*([^\]]+)\]/i);
  if (vagaoGeo && vagaoGeo[1]) {
    result.wagonCode = vagaoGeo[1].trim().toUpperCase();
  }

  // 2. Look for Wagon Code & Series in text
  // Target "Cód. Vagão:" specifically as requested by user (located right next to origin)
  if (!result.wagonCode) {
    const codMatch = text.match(/(?:C[oó]d\.?|Codigo|C[oó]digo)\s*(?:do\s*)?Vag[aã]o\s*[:\s]*([0-9A-Z]+)/i);
    if (codMatch) {
      result.wagonCode = codMatch[1].trim().toUpperCase();
    }
  }

  const serieMatch = text.match(/S[eé]rie\s*(?:do\s*)?Vag[aã]o\s*[:\s]*([A-Z0-9]+)/i);
  if (serieMatch) {
    result.wagonSeries = serieMatch[1].trim().toUpperCase();
  }

  // Backup for generic "Vagão: [code/plate]"
  if (!result.wagonCode) {
    const vagaoMatch = text.match(/\bVag[aã]o\s*[:\s]*([A-Z0-9-_]+)/i);
    if (vagaoMatch) {
      const vVal = vagaoMatch[1].trim().toUpperCase();
      if (vVal.includes('-')) {
        const [s, c] = vVal.split('-');
        if (!result.wagonSeries && s) result.wagonSeries = s;
        result.wagonCode = c || vVal;
      } else {
        result.wagonCode = vVal;
      }
    }
  }

  // Compose full wagon plate if available
  if (result.wagonSeries && result.wagonCode) {
    if (/^[A-Z]/.test(result.wagonCode)) {
      result.fullWagonPlate = result.wagonCode;
    } else {
      result.fullWagonPlate = `${result.wagonSeries}-${result.wagonCode}`;
    }
  } else if (result.wagonCode) {
    result.fullWagonPlate = result.wagonCode;
  }

  // If wagon plate not found with specific labels, check regex for wagon plates like HPT0334740, FAD-123456, etc.
  if (!result.fullWagonPlate) {
    const generalPlateMatch = text.match(/\b([A-Z]{2,4})[-_\s]?([0-9]{5,7})\b/i);
    if (generalPlateMatch) {
      result.fullWagonPlate = `${generalPlateMatch[1].toUpperCase()}-${generalPlateMatch[2]}`;
      if (!result.wagonCode) result.wagonCode = generalPlateMatch[2];
    }
  }

  // 3. If wagonCode not found in text, extract from subfolderName, folderName, fullPath or fileName
  // As user noted: "geralmente a pasta anexada vem com a placa do vagão sem o prefixo, apenas a numeração"
  if (!result.wagonCode) {
    const pathCandidates = [subfolderName, folderName, fullPath, fileName].filter(Boolean) as string[];
    for (const cand of pathCandidates) {
      const numMatch = cand.match(/\b(\d{6,7})\b/) || cand.match(/(\d{6,7})/);
      if (numMatch) {
        result.wagonCode = numMatch[1];
        if (!result.fullWagonPlate) result.fullWagonPlate = cand;
        break;
      }
    }
  }

  // 4. Identify Remetente info (client, name, municipality)
  const remInfo = extractRemetenteInfo(text);
  result.remetente = remInfo.name;
  result.remetenteMunicipio = remInfo.municipio;
  result.detectedClient = remInfo.clientCode;

  // 5. Identify Municipio after Expedidor using strict rule
  result.expedidorMunicipio = extractExpedidorMunicipio(text);

  // Strict origin choice: Prioritize expedidorMunicipio, fallback to remetenteMunicipio if valid
  if (result.expedidorMunicipio && isValidOriginCity(result.expedidorMunicipio)) {
    result.detectedOrigin = result.expedidorMunicipio;
  } else if (result.remetenteMunicipio && isValidOriginCity(result.remetenteMunicipio)) {
    result.detectedOrigin = result.remetenteMunicipio;
  } else {
    result.detectedOrigin = '';
  }

  return result;
}

export interface ExtractedCTEData {
  fileName: string;
  expedidorMunicipio?: string;
  remetente?: string;
  remetenteMunicipio?: string;
  detectedClient?: string;
  detectedOrigin: string;
  rawText: string;
}

/**
 * Parses CTE (DACTE) PDF content according to MRS specifications:
 * - Checks EXPEDIDOR section for municipality
 * - Checks REMETENTE section for client (LOUIS DREYFUS -> LDC, CARGILL -> CGL) and municipality
 * - If expedidor municipality is absent or invalid, checks remetente municipality and início de prestação
 * - Returns normalized origin and detected client
 */
export function parseCTEText(fileName: string, text: string): ExtractedCTEData {
  const result: ExtractedCTEData = {
    fileName,
    detectedOrigin: '',
    rawText: text,
  };

  // 1. Extract REMETENTE details (Client and Municipality)
  const remInfo = extractRemetenteInfo(text);
  result.remetente = remInfo.name;
  result.remetenteMunicipio = remInfo.municipio;
  result.detectedClient = remInfo.clientCode;

  // 2. Extract EXPEDIDOR municipality
  result.expedidorMunicipio = extractExpedidorMunicipio(text);

  // 3. Resolve origin: Expedidor -> Remetente -> Início de Prestação
  if (result.expedidorMunicipio && isValidOriginCity(result.expedidorMunicipio)) {
    result.detectedOrigin = result.expedidorMunicipio;
  } else if (result.remetenteMunicipio && isValidOriginCity(result.remetenteMunicipio)) {
    result.detectedOrigin = result.remetenteMunicipio;
  } else {
    const inicioGeo = text.match(/\[INICIO_PRESTACAO:\s*([^\]]+)\]/i);
    if (inicioGeo && inicioGeo[1]) {
      const cand = cleanCityCandidate(inicioGeo[1]);
      if (cand && isValidOriginCity(cand)) {
        result.detectedOrigin = cand;
      }
    }
  }

  return result;
}

/**
 * Recursively scans FileSystemEntry / DataTransferItems for all files inside multiple folders/subfolders
 */
export async function getFilesFromDataTransferItems(items: DataTransferItemList): Promise<File[]> {
  const filePromises: Promise<File[]>[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === 'file') {
      const entry = (item as any).webkitGetAsEntry ? (item as any).webkitGetAsEntry() : null;
      if (entry) {
        filePromises.push(scanFileSystemEntry(entry, entry.isDirectory ? entry.name : undefined));
      } else {
        const file = item.getAsFile();
        if (file) filePromises.push(Promise.resolve([file]));
      }
    }
  }

  const results = await Promise.all(filePromises);
  return results.flat();
}

async function scanFileSystemEntry(
  entry: any,
  rootFolder?: string,
  parentFolder?: string
): Promise<File[]> {
  if (!entry) return [];
  const currentRoot = rootFolder || (entry.isDirectory ? entry.name : undefined);
  if (entry.isFile) {
    return new Promise((resolve) => {
      entry.file(
        (file: File) => {
          if (currentRoot) {
            try {
              Object.defineProperty(file, 'folderName', { value: currentRoot, configurable: true, writable: true });
            } catch {
              (file as any).folderName = currentRoot;
            }
          }
          if (parentFolder) {
            try {
              Object.defineProperty(file, 'subfolderName', { value: parentFolder, configurable: true, writable: true });
            } catch {
              (file as any).subfolderName = parentFolder;
            }
          }
          if (entry.fullPath) {
            try {
              Object.defineProperty(file, 'fullPath', { value: entry.fullPath, configurable: true, writable: true });
            } catch {
              (file as any).fullPath = entry.fullPath;
            }
          }
          resolve([file]);
        },
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory) {
    const dirReader = entry.createReader();
    const allEntries: any[] = [];

    const readBatch = (): Promise<any[]> => {
      return new Promise((resolve) => {
        dirReader.readEntries(
          (entries: any[]) => {
            if (!entries || entries.length === 0) {
              resolve(allEntries);
            } else {
              allEntries.push(...entries);
              readBatch().then(resolve);
            }
          },
          () => resolve(allEntries)
        );
      });
    };

    const childEntries = await readBatch();
    const childrenPromises = childEntries.map((child) =>
      scanFileSystemEntry(child, currentRoot, entry.name)
    );
    const nested = await Promise.all(childrenPromises);
    return nested.flat();
  }
  return [];
}
