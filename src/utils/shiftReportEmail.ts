import { ShiftReport } from '../types';
import { getOperationalDayKey } from './operationalDay';
import { saveEmailConfigToDb } from './firebaseDatabase';

export interface ShiftEmailConfig {
  defaultTo: string;
  ccEmails: string;
  powerAutomateWebhookUrl: string;
  autoSendViaPowerAutomate: boolean;
}

export const DEFAULT_SHIFT_EMAIL = 'portaria_balanca@tegporto.com.br';

export const DEFAULT_SHIFT_CC_EMAILS =
  'WESLEY_C_OLIVEIRA@TEGPORTO.COM.BR; CLODOALDO_SANTOS@TEGPORTO.COM.BR; PAULO_MATOS@TEGPORTO.COM.BR; THIAGO_NASCIMENTO@TEGPORTO.COM.BR';

export const EMAIL_TOPICS = [
  { key: 'conferencia', label: "Conferência RO's X Posição de Graneis:" },
  { key: 'chamados', label: 'Chamados em Aberto:' },
  { key: 'balancas', label: 'Status Balanças:' },
  { key: 'observacoes', label: 'Observações:' },
  { key: 'restricoes', label: 'Restrições:' },
] as const;

export type EmailTopicKey = (typeof EMAIL_TOPICS)[number]['key'];
export type EmailTopicValues = Record<EmailTopicKey, string>;

export const createEmptyTopicValues = (): EmailTopicValues => ({
  conferencia: '',
  chamados: '',
  balancas: '',
  observacoes: '',
  restricoes: '',
});

/**
 * URL do Gatilho HTTP do Power Automate (mantido para uso futuro).
 */
export const SYSTEM_DEFAULT_POWER_AUTOMATE_WEBHOOK_URL = '';

const LEGACY_EMAIL_CONFIG_STORAGE_KEY = 'teg_shift_report_email_config_v1';
export const EMAIL_CONFIG_STORAGE_KEY = 'teg_shift_report_email_config_v2';

export const loadEmailConfig = (): ShiftEmailConfig => {
  try {
    const rawV2 = localStorage.getItem(EMAIL_CONFIG_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      return {
        defaultTo:
          typeof parsed.defaultTo === 'string' ? parsed.defaultTo : DEFAULT_SHIFT_EMAIL,
        ccEmails:
          typeof parsed.ccEmails === 'string' ? parsed.ccEmails : DEFAULT_SHIFT_CC_EMAILS,
        powerAutomateWebhookUrl:
          parsed.powerAutomateWebhookUrl || SYSTEM_DEFAULT_POWER_AUTOMATE_WEBHOOK_URL,
        autoSendViaPowerAutomate: parsed.autoSendViaPowerAutomate ?? false,
      };
    }

    // Migração suave da v1: preserva "Para" se já foi alterado e aplica os novos CCs padrão caso estivesse vazio
    const rawV1 = localStorage.getItem(LEGACY_EMAIL_CONFIG_STORAGE_KEY);
    if (rawV1) {
      const parsed = JSON.parse(rawV1);
      const migrated: ShiftEmailConfig = {
        defaultTo:
          typeof parsed.defaultTo === 'string' && parsed.defaultTo.trim()
            ? parsed.defaultTo
            : DEFAULT_SHIFT_EMAIL,
        ccEmails:
          typeof parsed.ccEmails === 'string' && parsed.ccEmails.trim()
            ? parsed.ccEmails
            : DEFAULT_SHIFT_CC_EMAILS,
        powerAutomateWebhookUrl:
          parsed.powerAutomateWebhookUrl || SYSTEM_DEFAULT_POWER_AUTOMATE_WEBHOOK_URL,
        autoSendViaPowerAutomate: parsed.autoSendViaPowerAutomate ?? false,
      };
      localStorage.setItem(EMAIL_CONFIG_STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch (err) {
    console.error('Erro ao ler configuracao de email:', err);
  }
  return {
    defaultTo: DEFAULT_SHIFT_EMAIL,
    ccEmails: DEFAULT_SHIFT_CC_EMAILS,
    powerAutomateWebhookUrl: SYSTEM_DEFAULT_POWER_AUTOMATE_WEBHOOK_URL,
    autoSendViaPowerAutomate: false,
  };
};

export const syncEmailConfigFromRemote = (remoteConfig: Partial<ShiftEmailConfig>) => {
  try {
    const current = loadEmailConfig();
    const updated: ShiftEmailConfig = {
      ...current,
      ...remoteConfig,
    };
    localStorage.setItem(EMAIL_CONFIG_STORAGE_KEY, JSON.stringify(updated));
  } catch (err) {
    console.error('Erro ao sincronizar configuracao de email remota:', err);
  }
};

export const saveEmailConfig = (config: Partial<ShiftEmailConfig>) => {
  try {
    const current = loadEmailConfig();
    const updated = { ...current, ...config };
    localStorage.setItem(EMAIL_CONFIG_STORAGE_KEY, JSON.stringify(updated));
    void saveEmailConfigToDb(updated).catch((err) =>
      console.warn('Falha ao salvar configuracao de email no Realtime Database:', err)
    );
  } catch (err) {
    console.error('Erro ao salvar configuracao de email:', err);
  }
};

export interface ShiftReportEmailModel {
  subject: string;
  to: string;
  cc: string;
  plainText: string;
  html: string;
  outlookWebUrl: string;
  mailtoUrl: string;
  powerAutomatePayload: Record<string, unknown>;
  operationalCycleDate: string;
}

export const getDefaultGreeting = (shiftHorario?: string): 'Bom dia' | 'Boa tarde' | 'Boa noite' => {
  const h = (shiftHorario || '').toLowerCase().replace(/\s+/g, '');
  if (h.includes('07x13')) return 'Bom dia';
  if (h.includes('13x19')) return 'Boa tarde';
  if (h.includes('19x01')) return 'Boa noite';
  if (h.includes('01x07')) return 'Bom dia';

  const currentHour = new Date().getHours();
  if (currentHour >= 5 && currentHour < 12) return 'Bom dia';
  if (currentHour >= 12 && currentHour < 18) return 'Boa tarde';
  return 'Boa noite';
};

export const escapeHtmlText = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const buildEmailFromSections = (
  greeting: string,
  topicValues: EmailTopicValues,
  closing = 'Att.,'
): { plainText: string; html: string } => {
  const cleanGreeting = greeting.trim();
  const cleanClosing = closing.trim();

  const plainParts: string[] = [];
  const htmlParts: string[] = [];

  if (cleanGreeting) {
    plainParts.push(cleanGreeting);
    htmlParts.push(`<p style="margin:0 0 12px 0;">${escapeHtmlText(cleanGreeting)}</p>`);
  }

  for (const topic of EMAIL_TOPICS) {
    const rawVal = topicValues[topic.key] || '';
    const trimmedVal = rawVal.trim();
    if (!trimmedVal) {
      plainParts.push(topic.label);
      htmlParts.push(
        `<p style="margin:0 0 12px 0;"><strong>${escapeHtmlText(topic.label)}</strong></p>`
      );
    } else if (!trimmedVal.includes('\n')) {
      plainParts.push(`${topic.label} ${trimmedVal}`);
      htmlParts.push(
        `<p style="margin:0 0 12px 0;"><strong>${escapeHtmlText(topic.label)}</strong> ${escapeHtmlText(trimmedVal)}</p>`
      );
    } else {
      plainParts.push(`${topic.label}\n${trimmedVal}`);
      htmlParts.push(
        `<p style="margin:0 0 12px 0;"><strong>${escapeHtmlText(topic.label)}</strong><br />${escapeHtmlText(trimmedVal).replace(/\r?\n/g, '<br />')}</p>`
      );
    }
  }

  if (cleanClosing) {
    plainParts.push(cleanClosing);
    htmlParts.push(`<p style="margin:0;">${escapeHtmlText(cleanClosing)}</p>`);
  }

  const plainText = plainParts.join('\n\n');
  const html = `<div style="font-family:Calibri,Arial,Helvetica,sans-serif;font-size:11pt;color:#000000;line-height:1.45;">${htmlParts.join('')}</div>`;

  return { plainText, html };
};

export const plainTextToCleanHtml = (plainText: string): string => {
  const topicLabels = EMAIL_TOPICS.map((t) => t.label);
  const lines = plainText.split(/\r?\n/);

  const htmlLines = lines.map((line) => {
    const trimmedStart = line.trimStart();
    const matchedTopic = topicLabels.find((label) =>
      trimmedStart.toLowerCase().startsWith(label.toLowerCase())
    );
    if (matchedTopic) {
      const rest = trimmedStart.slice(matchedTopic.length);
      return `<strong>${escapeHtmlText(matchedTopic)}</strong>${escapeHtmlText(rest)}`;
    }
    return escapeHtmlText(line);
  });

  return `<div style="font-family:Calibri,Arial,Helvetica,sans-serif;font-size:11pt;color:#000000;line-height:1.45;">${htmlLines.join('<br />')}</div>`;
};

export const buildStandardEmailBody = (greeting: string): string => {
  return buildEmailFromSections(greeting, createEmptyTopicValues(), 'Att.,').plainText;
};

export const parseEmailList = (raw: string): string[] =>
  raw
    .split(/[;,\s\r\n]+/)
    .map((e) => e.trim())
    .filter((e) => e.length > 0);

/**
 * Monta URI mailto: padrão RFC 6068 com múltiplos destinatários em Para e CC separados por vírgula.
 */
export const buildMailtoUrl = (
  to: string,
  cc: string,
  subject: string,
  bodyText?: string
): string => {
  const toList = parseEmailList(to).join(',');
  const ccList = parseEmailList(cc).join(',');
  const params: string[] = [];
  if (ccList) params.push(`cc=${ccList}`);
  if (subject.trim()) params.push(`subject=${encodeURIComponent(subject.trim())}`);
  if (bodyText) {
    const crlfBody = bodyText.replace(/\r\n|\r|\n/g, '\r\n');
    params.push(`body=${encodeURIComponent(crlfBody)}`);
  }
  return `mailto:${toList}${params.length ? `?${params.join('&')}` : ''}`;
};

/**
 * Monta URL do Outlook Web usando o parâmetro oficial `mailtouri` (protocol handler do Outlook Web),
 * que suporta múltiplos destinatários em Para e CC, assunto e corpo sem caracteres "+".
 */
export const buildOutlookWebComposeUrl = (
  to: string,
  cc: string,
  subject: string,
  bodyText?: string
): string => {
  const mailtoUri = buildMailtoUrl(to, cc, subject, bodyText);
  return `https://outlook.office.com/mail/deeplink/compose?mailtouri=${encodeURIComponent(mailtoUri)}`;
};

/**
 * Copia o corpo do e-mail em formato HTML rico (preservando o negrito dos tópicos ao colar no Outlook Web)
 * junto com fallback em texto simples.
 */
export const copyRichEmailToClipboard = async (
  html: string,
  plainText: string
): Promise<boolean> => {
  // 1) Clipboard API moderna com text/html + text/plain
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      const htmlBlob = new Blob([html], { type: 'text/html' });
      const textBlob = new Blob([plainText], { type: 'text/plain' });
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': htmlBlob,
          'text/plain': textBlob,
        }),
      ]);
      return true;
    }
  } catch {
    // Fallback para seleção DOM (funciona mesmo em iframes onde ClipboardItem é restringido)
  }

  // 2) Fallback DOM selection + execCommand('copy') — preserva formatação HTML/negrito no Outlook Web
  try {
    const container = document.createElement('div');
    container.innerHTML = html;
    container.style.position = 'fixed';
    container.style.left = '-9999px';
    container.style.top = '0';
    container.style.opacity = '0';
    container.style.pointerEvents = 'none';
    document.body.appendChild(container);

    const range = document.createRange();
    range.selectNodeContents(container);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
      const copied = document.execCommand('copy');
      selection.removeAllRanges();
      document.body.removeChild(container);
      if (copied) return true;
    } else {
      document.body.removeChild(container);
    }
  } catch {
    // Fallback final para texto simples
  }

  // 3) Último recurso: texto simples
  try {
    await navigator.clipboard.writeText(plainText);
    return true;
  } catch {
    return false;
  }
};

export const generateShiftReportEmailModel = (
  report: Partial<ShiftReport> & {
    date: string;
    shiftHorario: string;
    shiftLetter: string;
    balancistaName: string;
  },
  customConfig?: Partial<ShiftEmailConfig>,
  overrides?: {
    to?: string;
    cc?: string;
    subject?: string;
    plainText?: string;
    html?: string;
  }
): ShiftReportEmailModel => {
  const config = { ...loadEmailConfig(), ...customConfig };
  const to = overrides?.to !== undefined ? overrides.to : config.defaultTo;
  const cc = overrides?.cc !== undefined ? overrides.cc : config.ccEmails;

  const fallbackDate = report.date || new Date().toLocaleDateString('pt-BR');
  const operationalCycleDate = getOperationalDayKey(fallbackDate, report.shiftHorario || '07x13');
  const letter = (report.shiftLetter || '').toUpperCase();
  const balancista = (report.balancistaName || '').toUpperCase();

  const defaultSubject = `Relatório Diário de Balança - ${operationalCycleDate}`;
  const subject = overrides?.subject !== undefined ? overrides.subject : defaultSubject;

  const greeting = getDefaultGreeting(report.shiftHorario);
  const defaultBuilt = buildEmailFromSections(greeting, createEmptyTopicValues(), 'Att.,');
  const plainText = overrides?.plainText !== undefined ? overrides.plainText : defaultBuilt.plainText;
  const html =
    overrides?.html !== undefined
      ? overrides.html
      : overrides?.plainText !== undefined
        ? plainTextToCleanHtml(overrides.plainText)
        : defaultBuilt.html;

  const outlookWebUrl = buildOutlookWebComposeUrl(to, cc, subject, plainText);
  const mailtoUrl = buildMailtoUrl(to, cc, subject, plainText);

  const powerAutomatePayload = {
    source: 'FerroviaAtiva_TEG_TEAG',
    event: 'SHIFT_REPORT_SUBMITTED',
    to: to.trim(),
    cc: cc.trim(),
    subject: subject.trim(),
    bodyHtml: html,
    bodyText: plainText,
    reportSummary: {
      reportNumber: report.reportNumber || `RT-${operationalCycleDate}-${report.shiftHorario}-${letter}`,
      operationalCycleDate,
      date: fallbackDate,
      shiftHorario: report.shiftHorario,
      shiftLetter: letter,
      balancista,
      submittedAt: new Date().toISOString(),
    },
  };

  return {
    subject,
    to,
    cc,
    plainText,
    html,
    outlookWebUrl,
    mailtoUrl,
    powerAutomatePayload,
    operationalCycleDate,
  };
};

export const sendReportViaPowerAutomate = async (
  webhookUrl: string,
  emailModel: ShiftReportEmailModel
): Promise<{ success: boolean; message: string }> => {
  if (!webhookUrl || !webhookUrl.trim().startsWith('http')) {
    return {
      success: false,
      message: 'URL do Webhook do Power Automate não informada ou inválida.',
    };
  }

  try {
    const res = await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailModel.powerAutomatePayload),
    });

    if (res.ok || res.status === 200 || res.status === 202) {
      return {
        success: true,
        message: 'E-mail disparado com sucesso para o fluxo do Power Automate!',
      };
    }

    const text = await res.text().catch(() => '');
    return {
      success: false,
      message: `O Power Automate respondeu com status ${res.status}: ${text || res.statusText}`,
    };
  } catch (err: unknown) {
    console.warn('Possível restrição CORS ou fluxo desabilitado no Power Automate:', err);
    return {
      success: false,
      message:
        'Não foi possível acionar o Power Automate (verifique se o fluxo está habilitado e sem bloqueio de política DLP da empresa).',
    };
  }
};
