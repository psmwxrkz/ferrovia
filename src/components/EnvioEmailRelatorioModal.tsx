import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Mail,
  ExternalLink,
  Copy,
  Check,
  Info,
  CheckCircle2,
  FileText,
  X,
  Paperclip,
  Download,
  Loader2,
} from 'lucide-react';
import { ShiftReport } from '../types';
import { useRailway } from '../context/RailwayContext';
import {
  generateShiftReportEmailModel,
  loadEmailConfig,
  saveEmailConfig,
  buildEmailFromSections,
  getDefaultGreeting,
  copyRichEmailToClipboard,
  createEmptyTopicValues,
  EMAIL_TOPICS,
  EmailTopicKey,
  EmailTopicValues,
  ShiftEmailConfig,
} from '../utils/shiftReportEmail';
import {
  getConsolidatedCycleReports,
  getConsolidatedPdfFileName,
  generateConsolidatedCyclePdfBlob,
  triggerPdfBlobDownload,
} from '../utils/printReportPdf';

interface EnvioEmailRelatorioModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportData: Partial<ShiftReport> & {
    date: string;
    shiftHorario: string;
    shiftLetter: string;
    balancistaName: string;
  };
  onConfirmSubmit?: () => void;
  isPreSubmit?: boolean;
}

export const EnvioEmailRelatorioModal: React.FC<EnvioEmailRelatorioModalProps> = ({
  isOpen,
  onClose,
  reportData,
  onConfirmSubmit,
  isPreSubmit = false,
}) => {
  const { shiftReports, trains } = useRailway();
  const [config, setConfig] = useState<ShiftEmailConfig>(() => loadEmailConfig());

  const initialModel = useMemo(
    () => generateShiftReportEmailModel(reportData, config),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reportData.date, reportData.shiftHorario, reportData.shiftLetter, reportData.balancistaName]
  );

  const consolidatedCycle = useMemo(
    () => getConsolidatedCycleReports(reportData, shiftReports),
    [reportData, shiftReports]
  );

  const consolidatedPdfFileName = useMemo(
    () =>
      getConsolidatedPdfFileName(
        consolidatedCycle.targetOpKey,
        consolidatedCycle.targetReport.shiftLetter,
        consolidatedCycle.cycleReports.length
      ),
    [consolidatedCycle]
  );

  const [subjectText, setSubjectText] = useState<string>(initialModel.subject);
  const [greetingText, setGreetingText] = useState<string>(() =>
    getDefaultGreeting(reportData.shiftHorario)
  );
  const [topicValues, setTopicValues] = useState<EmailTopicValues>(() => createEmptyTopicValues());
  const [closingText, setClosingText] = useState<string>('Atenciosamente,');
  const [copiedRich, setCopiedRich] = useState(false);
  const [openedOutlookNotice, setOpenedOutlookNotice] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'generating' | 'ready' | 'error'>('idle');
  const [pdfDownloadedNotice, setPdfDownloadedNotice] = useState(false);

  const pdfBlobRef = useRef<{ blob: Blob; fileName: string } | null>(null);
  const pdfPromiseRef = useRef<Promise<{ blob: Blob; fileName: string; reportsCount: number }> | null>(null);

  // Recarrega contatos salvos (Para/CC), assunto, saudação padrão e pré-gera o PDF consolidado do ciclo ao abrir
  useEffect(() => {
    if (!isOpen) {
      pdfBlobRef.current = null;
      pdfPromiseRef.current = null;
      setPdfStatus('idle');
      setPdfDownloadedNotice(false);
      return;
    }

    let cancelled = false;
    const freshConfig = loadEmailConfig();
    setConfig(freshConfig);
    const fresh = generateShiftReportEmailModel(reportData, freshConfig);
    setSubjectText(fresh.subject);
    setGreetingText(getDefaultGreeting(reportData.shiftHorario));
    setTopicValues(createEmptyTopicValues());
    setClosingText('Atenciosamente,');
    setOpenedOutlookNotice(false);
    setPdfDownloadedNotice(false);

    pdfBlobRef.current = null;
    setPdfStatus('generating');

    const promise = generateConsolidatedCyclePdfBlob(reportData, trains, shiftReports);
    pdfPromiseRef.current = promise;

    promise
      .then((res) => {
        if (cancelled) return;
        pdfBlobRef.current = { blob: res.blob, fileName: res.fileName };
        setPdfStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('Falha ao pré-gerar PDF consolidado do ciclo:', err);
        setPdfStatus('error');
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, reportData.date, reportData.shiftHorario, reportData.id, shiftReports.length]);

  const builtEmail = useMemo(
    () => buildEmailFromSections(greetingText, topicValues, closingText),
    [greetingText, topicValues, closingText]
  );

  const emailModel = useMemo(() => {
    return generateShiftReportEmailModel(reportData, config, {
      to: config.defaultTo,
      cc: config.ccEmails,
      subject: subjectText,
      plainText: builtEmail.plainText,
      html: builtEmail.html,
    });
  }, [reportData, config, subjectText, builtEmail]);

  if (!isOpen) return null;

  const handleSaveConfigChanges = (updates: Partial<ShiftEmailConfig>) => {
    const updated = { ...config, ...updates };
    setConfig(updated);
    saveEmailConfig(updated);
  };

  const handleTopicChange = (key: EmailTopicKey, value: string) => {
    setTopicValues((prev) => ({ ...prev, [key]: value }));
  };

  const triggerConsolidatedPdfDownload = () => {
    if (pdfBlobRef.current) {
      triggerPdfBlobDownload(pdfBlobRef.current.blob, pdfBlobRef.current.fileName);
      setPdfDownloadedNotice(true);
      return;
    }

    setPdfStatus('generating');
    const activePromise =
      pdfPromiseRef.current || generateConsolidatedCyclePdfBlob(reportData, trains, shiftReports);
    pdfPromiseRef.current = activePromise;

    activePromise
      .then((res) => {
        pdfBlobRef.current = { blob: res.blob, fileName: res.fileName };
        setPdfStatus('ready');
        triggerPdfBlobDownload(res.blob, res.fileName);
        setPdfDownloadedNotice(true);
      })
      .catch((err) => {
        console.error('Erro ao baixar PDF consolidado do ciclo:', err);
        setPdfStatus('error');
      });
  };

  const handleCopyRichText = async () => {
    const ok = await copyRichEmailToClipboard(emailModel.html, emailModel.plainText);
    if (ok) {
      setCopiedRich(true);
      setTimeout(() => setCopiedRich(false), 2500);
    }
  };

  const handleOpenOutlookWeb = () => {
    void copyRichEmailToClipboard(emailModel.html, emailModel.plainText);
    triggerConsolidatedPdfDownload();
    setOpenedOutlookNotice(true);
    setTimeout(() => setOpenedOutlookNotice(false), 9000);
    window.open(emailModel.outlookWebUrl, '_blank', 'noopener,noreferrer');
  };

  const handleConfirmAndFinalize = () => {
    if (onConfirmSubmit) {
      onConfirmSubmit();
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[200] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fadeIn">
      <div className="bg-white rounded-xl border border-slate-300 shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header Bar */}
        <div className="bg-gradient-to-r from-[#06182B] via-[#092645] to-[#071F38] text-white p-3.5 sm:p-4 flex items-center justify-between border-b border-cyan-800/50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-cyan-500/20 border border-cyan-500/40 rounded-lg text-cyan-400">
              <Mail className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div>
              <h3 className="font-mono font-black text-sm sm:text-base uppercase tracking-tight text-white">
                PRÉVIA E ENVIO DE E-MAIL DO TURNO
              </h3>
              <p className="text-[11px] font-mono text-cyan-200 tracking-wide">
                Ciclo Diário {emailModel.operationalCycleDate}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-bar (Prévia e Edição + Restaurar Modelo) */}
        <div className="bg-slate-100 border-b border-slate-200 px-4 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-cyan-900 uppercase">
            <FileText className="w-3.5 h-3.5 text-cyan-600" />
            <span>Prévia e Edição</span>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-50">
          <div className="space-y-3">
            {/* Campos Editáveis: Para, CC e Assunto (salvos automaticamente para próximos relatórios) */}
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2.5 text-xs">
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-mono font-bold text-slate-600 uppercase block">
                    Para:
                  </label>
                  <input
                    type="text"
                    placeholder="portaria_balanca@tegporto.com.br"
                    value={config.defaultTo}
                    onChange={(e) => handleSaveConfigChanges({ defaultTo: e.target.value })}
                    className="w-full bg-slate-50 focus:bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:border-cyan-600"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-mono font-bold text-slate-600 uppercase block">
                    CC:
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Separar múltiplos e-mails por ponto e vírgula (;)"
                    value={config.ccEmails}
                    onChange={(e) => handleSaveConfigChanges({ ccEmails: e.target.value })}
                    className="w-full bg-slate-50 focus:bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:border-cyan-600 resize-y leading-relaxed"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-mono font-bold text-slate-600 uppercase block">
                  Assunto:
                </label>
                <input
                  type="text"
                  value={subjectText}
                  onChange={(e) => setSubjectText(e.target.value)}
                  className="w-full bg-slate-50 focus:bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-cyan-600"
                />
              </div>
            </div>

            {/* Editor Visual do Corpo do E-mail com Tópicos em Negrito */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 flex flex-wrap items-center justify-start gap-3">
                <span className="text-[11px] font-mono font-bold text-slate-700 uppercase">
                  Corpo do E-mail
                </span>
                <div className="flex items-center gap-1">
                  {(['Bom dia', 'Boa tarde', 'Boa noite'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGreetingText(g)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer border ${
                        greetingText.trim().toLowerCase() === g.toLowerCase()
                          ? 'bg-[#08213D] text-white border-[#08213D]'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 space-y-3 font-sans text-sm text-slate-900 bg-white">
                {/* Saudação */}
                <div>
                  <input
                    type="text"
                    value={greetingText}
                    onChange={(e) => setGreetingText(e.target.value)}
                    className="w-full text-sm text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-cyan-500 focus:outline-none py-0.5"
                    aria-label="Saudação"
                  />
                </div>

                {/* 5 Tópicos em Negrito com campos editáveis */}
                <div className="space-y-2.5">
                  {EMAIL_TOPICS.map((topic) => (
                    <div key={topic.key} className="space-y-1">
                      <label className="block text-sm font-bold text-slate-950">
                        {topic.label}
                      </label>
                      <textarea
                        rows={1}
                        value={topicValues[topic.key]}
                        onChange={(e) => handleTopicChange(topic.key, e.target.value)}
                        placeholder=""
                        className="w-full text-sm text-slate-800 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-cyan-500 rounded px-2.5 py-1.5 focus:outline-none resize-y leading-snug placeholder-slate-400"
                      />
                    </div>
                  ))}
                </div>

                {/* Assinatura / Fechamento */}
                <div className="pt-1">
                  <input
                    type="text"
                    value={closingText}
                    onChange={(e) => setClosingText(e.target.value)}
                    className="w-32 text-sm text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-cyan-500 focus:outline-none py-0.5"
                    aria-label="Fechamento"
                  />
                </div>
              </div>
            </div>

            {/* Anexo PDF Consolidado do Ciclo */}
            <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 shrink-0">
                  <Paperclip className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-bold text-slate-900 text-[11px] truncate">
                      {consolidatedPdfFileName}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono font-bold text-slate-700">
                      {consolidatedCycle.cycleReports.length === 1
                        ? '1 turno'
                        : `${consolidatedCycle.cycleReports.length} turnos consolidados`}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Turnos incluídos no PDF:{' '}
                    <span className="font-mono font-semibold text-slate-700">
                      {consolidatedCycle.cycleReports
                        .map((r) => `${r.shiftHorario} (${r.shiftLetter})`)
                        .join(' + ')}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={triggerConsolidatedPdfDownload}
                className="px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-mono font-bold text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                title="Baixar o PDF consolidado deste ciclo"
              >
                {pdfStatus === 'generating' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-700" />
                    <span>PREPARANDO...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5 text-rose-600" />
                    <span>BAIXAR PDF</span>
                  </>
                )}
              </button>
            </div>

            {openedOutlookNotice ? (
              <div className="bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2 text-xs text-emerald-950 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Outlook Web aberto com <strong>Para</strong>, <strong>CC</strong>,{' '}
                  <strong>Assunto</strong> e corpo prontos! O{' '}
                  <strong>
                    PDF consolidado ({consolidatedCycle.cycleReports.length}{' '}
                    {consolidatedCycle.cycleReports.length === 1 ? 'turno' : 'turnos'})
                  </strong>{' '}
                  {pdfDownloadedNotice ? 'foi baixado automaticamente' : 'está sendo baixado'} —
                  anexe-o diretamente no e-mail do Outlook Web.
                </span>
              </div>
            ) : (
              <div className="bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 text-xs text-sky-900 flex items-start gap-2">
                <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <span>
                  Ao clicar em <strong>"Abrir no Outlook Web"</strong>, o rascunho já abre
                  preenchido no e-mail e o{' '}
                  <strong>
                    PDF do relatório </strong>é baixado automaticamente para anexar.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="bg-white border-t border-slate-300 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleOpenOutlookWeb}
              className="px-3.5 py-2 bg-[#0078d4] hover:bg-[#006cc1] text-white font-mono font-bold text-xs rounded transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-sm border border-[#0060ad] active:scale-95"
            >
              <ExternalLink className="w-4 h-4" />
              <span>ABRIR NO OUTLOOK WEB</span>
            </button>

            <button
              type="button"
              onClick={handleCopyRichText}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-mono font-bold text-xs rounded transition-all cursor-pointer flex items-center justify-center gap-1.5 border border-slate-300 active:scale-95"
            >
              {copiedRich ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700">COPIADO!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-slate-600" />
                  <span>COPIAR</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded text-xs transition-colors cursor-pointer"
            >
              {isPreSubmit ? 'Voltar e Editar' : 'Fechar'}
            </button>

            {isPreSubmit && onConfirmSubmit && (
              <button
                type="button"
                onClick={handleConfirmAndFinalize}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-mono font-black text-xs rounded transition-all cursor-pointer shadow-md flex items-center gap-1.5 uppercase active:scale-95"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>CONFIRMAR E SUBMETER RELATÓRIO</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
