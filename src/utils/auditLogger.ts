import ExcelJS from 'exceljs';
import { ref, push, set, onValue, Unsubscribe } from 'firebase/database';
import { rtdb } from '../firebase';
import { RTDB_PATHS, stripUndefinedForRtdb } from './firebaseDatabase';
import {
  AuditModule,
  UserActionLog,
  UserDepartment,
  TrainForecast,
} from '../types';
import { computeTrainComparativeSummary } from './exportRelatoriosExcel';
import type { ConsolidatedCycleAcceptanceInput } from './exportAcceptanceExcel';

export interface AuditActor {
  uid: string;
  email: string;
  nome: string;
  departamento: UserDepartment;
}

let currentActor: AuditActor | null = null;

export const setAuditActor = (actor: AuditActor | null) => {
  currentActor = actor;
};

export const getAuditActor = (): AuditActor | null => currentActor;

/**
 * Neutralizes spreadsheet formula injection (leading =, +, -, @) on untrusted text cells.
 */
const safeExcelText = (val: unknown): string => {
  const str = String(val ?? '').trim();
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
};

const formatDateParts = (date: Date) => {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return {
    dateIso: `${yyyy}-${mm}-${dd}`,
    dateBR: `${dd}/${mm}/${yyyy}`,
    timeBR: `${hh}:${min}:${ss}`,
  };
};

/**
 * Registra uma ação do usuário autenticado no Firebase Realtime Database (`/ferrovia_ativa/logs_acoes/YYYY-MM-DD`).
 */
export const logUserAction = (
  module: AuditModule,
  action: string,
  details: string,
  targetId?: string,
  explicitActor?: AuditActor
): void => {
  const actor = explicitActor || currentActor;
  if (!actor || !actor.uid) return;

  const now = new Date();
  const { dateIso, dateBR, timeBR } = formatDateParts(now);

  try {
    const dayRef = ref(rtdb, `${RTDB_PATHS.logsAcoes}/${dateIso}`);
    const newLogRef = push(dayRef);
    const id = newLogRef.key || `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const entry: UserActionLog = {
      id,
      timestamp: now.toISOString(),
      dateIso,
      dateBR,
      timeBR,
      userUid: actor.uid,
      userEmail: actor.email,
      userName: actor.nome,
      department: actor.departamento,
      module,
      action: action.trim().toUpperCase(),
      details: details.trim(),
      targetId: targetId ? String(targetId).trim() : undefined,
    };

    void set(newLogRef, stripUndefinedForRtdb(entry)).catch((err) => {
      console.warn('Falha ao gravar log de ação no RTDB:', err);
    });
  } catch (err) {
    console.warn('Falha ao inicializar log de ação:', err);
  }
};

/**
 * Escuta em tempo real todos os logs de ações de usuários no RTDB.
 * Somente deve ser assinado por usuários com perfil `supervisor`.
 */
export const subscribeToUserActionLogs = (
  requesterDepartment: UserDepartment | null,
  onData: (logs: UserActionLog[]) => void,
  onError?: (err: Error) => void
): Unsubscribe => {
  if (requesterDepartment !== 'supervisor') {
    onData([]);
    return () => {};
  }

  return onValue(
    ref(rtdb, RTDB_PATHS.logsAcoes),
    (snapshot) => {
      if (!snapshot.exists() || typeof snapshot.val() !== 'object') {
        onData([]);
        return;
      }

      const byDay = snapshot.val() as Record<string, Record<string, Record<string, unknown>>>;
      const list: UserActionLog[] = [];

      Object.entries(byDay).forEach(([dayKey, dayEntries]) => {
        if (!dayEntries || typeof dayEntries !== 'object') return;
        Object.entries(dayEntries).forEach(([logKey, raw]) => {
          if (!raw || typeof raw !== 'object') return;
          const dept: UserDepartment = raw.department === 'supervisor' ? 'supervisor' : 'assistente';
          list.push({
            id: String(raw.id || logKey),
            timestamp: String(raw.timestamp || ''),
            dateIso: String(raw.dateIso || dayKey),
            dateBR: String(raw.dateBR || ''),
            timeBR: String(raw.timeBR || ''),
            userUid: String(raw.userUid || ''),
            userEmail: String(raw.userEmail || ''),
            userName: String(raw.userName || ''),
            department: dept,
            module: (String(raw.module || 'SISTEMA') as AuditModule),
            action: String(raw.action || ''),
            details: String(raw.details || ''),
            targetId: typeof raw.targetId === 'string' ? raw.targetId : undefined,
          });
        });
      });

      list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
      onData(list);
    },
    (err) => {
      console.error('Erro ao ler logs de ações de usuários:', err);
      onError?.(err);
    }
  );
};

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

const populateActionLogsWorksheet = (
  ws: ExcelJS.Worksheet,
  logs: UserActionLog[],
  filterLabel: string
) => {
  ws.mergeCells('A1:I1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'FERROVIA ATIVA — LOG DE AÇÕES DE USUÁRIOS (AUDITORIA SUPERVISOR)';
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF08213D' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 30;

  ws.mergeCells('A2:I2');
  const metaCell = ws.getCell('A2');
  metaCell.value = `Emissão: ${new Date().toLocaleString('pt-BR')} | Filtros: ${filterLabel} | Registros: ${logs.length}`;
  metaCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 22;

  const headers = [
    'DATA',
    'HORA',
    'USUÁRIO',
    'E-MAIL',
    'DEPARTAMENTO',
    'MÓDULO',
    'AÇÃO',
    'REFERÊNCIA',
    'DETALHES',
  ];

  const hRow = ws.getRow(3);
  hRow.height = 25;
  headers.forEach((h, idx) => {
    const cell = hRow.getCell(idx + 1);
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

  logs.forEach((log, idx) => {
    const row = ws.getRow(idx + 4);
    row.values = [
      log.dateBR || log.dateIso || '-',
      log.timeBR || '-',
      safeExcelText(log.userName),
      safeExcelText(log.userEmail),
      log.department === 'supervisor' ? 'SUPERVISOR' : 'ASSISTENTE',
      log.module,
      safeExcelText(log.action),
      safeExcelText(log.targetId || '-'),
      safeExcelText(log.details),
    ];
    row.height = 20;
    const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';

    for (let c = 1; c <= headers.length; c++) {
      const cell = row.getCell(c);
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: c === 5 || c === 7,
        color:
          c === 5
            ? { argb: log.department === 'supervisor' ? 'FF0369A1' : 'FF475569' }
            : { argb: 'FF0F172A' },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 || c === 2 || c === 5 || c === 6 || c === 8 ? 'center' : 'left',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    }
  });

  ws.columns = [
    { width: 13 },
    { width: 11 },
    { width: 22 },
    { width: 28 },
    { width: 16 },
    { width: 20 },
    { width: 26 },
    { width: 18 },
    { width: 52 },
  ];
};

/**
 * Exporta logs de ações de usuários em Excel (exclusivo para Supervisor).
 */
export const exportUserActionLogsExcel = async (
  logs: UserActionLog[],
  filterLabel: string,
  requesterDepartment: UserDepartment | null
): Promise<boolean> => {
  if (requesterDepartment !== 'supervisor') {
    throw new Error('Permissão negada: somente o departamento Supervisor pode extrair logs de ações.');
  }
  if (!logs || logs.length === 0) {
    return false;
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FERROVIA ATIVA - Auditoria';
  workbook.created = new Date();

  const ws = workbook.addWorksheet('Logs de Ações', {
    properties: { tabColor: { argb: 'FF08213D' } },
  });

  populateActionLogsWorksheet(ws, logs, filterLabel);

  const fileName = `Logs_Acoes_Usuarios_${new Date().toISOString().slice(0, 10)}.xlsx`;
  await downloadWorkbook(workbook, fileName);
  return true;
};

/**
 * Exporta pacote completo com TODOS os logs do sistema em um único Excel multi-abas (exclusivo para Supervisor):
 * - Aba 1: Logs de Ações de Usuários
 * - Aba 2: Comparativos Finalizados
 * - Aba 3: Consolidado de Aceites (Ciclos Diários)
 */
export const exportAllSystemLogsExcel = async (params: {
  logs: UserActionLog[];
  finalizedTrains: TrainForecast[];
  cycleAcceptances: ConsolidatedCycleAcceptanceInput[];
  filterLabel: string;
  requesterDepartment: UserDepartment | null;
}): Promise<boolean> => {
  const { logs, finalizedTrains, cycleAcceptances, filterLabel, requesterDepartment } = params;

  if (requesterDepartment !== 'supervisor') {
    throw new Error('Permissão negada: somente o departamento Supervisor pode extrair todos os logs.');
  }

  const totalLots = cycleAcceptances.reduce((acc, c) => acc + c.lots.length, 0);
  if (logs.length === 0 && finalizedTrains.length === 0 && totalLots === 0) {
    return false;
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FERROVIA ATIVA - Auditoria Completa';
  workbook.created = new Date();

  // Aba 1: Logs de Ações
  const logsWs = workbook.addWorksheet('Logs de Ações', {
    properties: { tabColor: { argb: 'FF08213D' } },
  });
  populateActionLogsWorksheet(logsWs, logs, filterLabel);

  // Aba 2: Comparativos Finalizados
  const compWs = workbook.addWorksheet('Comparativos Finalizados', {
    properties: { tabColor: { argb: 'FF009698' } },
  });
  compWs.mergeCells('A1:K1');
  const cTitle = compWs.getCell('A1');
  cTitle.value = 'LOG DE COMPARATIVOS FINALIZADOS';
  cTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  cTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF009698' } };
  cTitle.alignment = { vertical: 'middle', horizontal: 'center' };
  compWs.getRow(1).height = 28;

  const compHeaders = [
    'PREFIXO',
    'TERMINAL',
    'DATA ACEITE',
    'HORA ACEITE',
    'FERROVIA',
    'CLIENTE(S)',
    'PRODUTO',
    'VAGÕES',
    'BRUTO ORIGEM (KG)',
    'LÍQUIDO TERMINAL (TN)',
    'VARIAÇÃO BRUTO (KG)',
  ];
  const chRow = compWs.getRow(2);
  chRow.height = 24;
  compHeaders.forEach((h, i) => {
    const cell = chRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF08213D' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  finalizedTrains.forEach((train, idx) => {
    const sm = computeTrainComparativeSummary(train);
    const row = compWs.getRow(idx + 3);
    row.values = [
      safeExcelText(train.trainCode),
      sm.terminalUnit,
      train.acceptanceDate || '-',
      train.acceptanceTime || train.dockingTime || '-',
      safeExcelText(train.railroad || '-'),
      safeExcelText(sm.uniqueClients.join(', ') || '-'),
      safeExcelText(train.commodity || '-'),
      sm.totalWagons,
      sm.totalBrutoOrigemKg,
      Number((sm.totalLiquidoTerminalKg / 1000).toFixed(2)),
      sm.totalDiffBrutoKg,
    ];
    row.height = 19;
    row.getCell(9).numFmt = '#,##0';
    row.getCell(10).numFmt = '#,##0.00';
    row.getCell(11).numFmt = '+#,##0;-#,##0;0';
  });
  compWs.columns = [
    { width: 14 },
    { width: 12 },
    { width: 14 },
    { width: 13 },
    { width: 14 },
    { width: 24 },
    { width: 18 },
    { width: 11 },
    { width: 18 },
    { width: 20 },
    { width: 18 },
  ];

  // Aba 3: Aceites por Ciclo Diário
  const accWs = workbook.addWorksheet('Aceites Ciclos Diários', {
    properties: { tabColor: { argb: 'FF0284C7' } },
  });
  accWs.mergeCells('A1:K1');
  const aTitle = accWs.getCell('A1');
  aTitle.value = 'LOG DE ACEITES POR CICLO DIÁRIO';
  aTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  aTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0284C7' } };
  aTitle.alignment = { vertical: 'middle', horizontal: 'center' };
  accWs.getRow(1).height = 28;

  const accHeaders = [
    'CICLO OPERACIONAL',
    'TERMINAL',
    'DATA ACEITE',
    'HORA',
    'PREFIXO',
    'VAGÕES',
    'PRODUTO',
    'FERROVIA',
    'CLIENTE',
    'CNPJ ORIGEM',
    'NOME ORIGEM',
  ];
  const ahRow = accWs.getRow(2);
  ahRow.height = 24;
  accHeaders.forEach((h, i) => {
    const cell = ahRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF08213D' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  let accRowIdx = 3;
  cycleAcceptances.forEach((cycle) => {
    cycle.lots.forEach((lot) => {
      const row = accWs.getRow(accRowIdx);
      row.values = [
        cycle.opDateKey,
        (lot.terminalUnit || 'TEG') === 'TEAG' ? 'TEAG' : 'TEG',
        lot.date || '-',
        lot.acceptanceTime || '-',
        safeExcelText(lot.trainCode),
        Number(lot.wagonsCount) || 0,
        safeExcelText(lot.product || lot.commodity || '-'),
        safeExcelText(lot.railroad || '-'),
        safeExcelText(lot.client || '-'),
        safeExcelText(lot.cnpjTransbordo || '-'),
        safeExcelText(lot.originName || '-'),
      ];
      row.height = 19;
      accRowIdx++;
    });
  });

  accWs.columns = [
    { width: 18 },
    { width: 12 },
    { width: 14 },
    { width: 11 },
    { width: 15 },
    { width: 11 },
    { width: 18 },
    { width: 14 },
    { width: 22 },
    { width: 22 },
    { width: 32 },
  ];

  const fileName = `Todos_Logs_FerroviaAtiva_${new Date().toISOString().slice(0, 10)}.xlsx`;
  await downloadWorkbook(workbook, fileName);
  return true;
};
