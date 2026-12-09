import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  ShieldCheck,
  Shield,
  LogOut,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  Users,
  Plus,
  Trash2,
  Loader2,
  KeyRound,
  Mail,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AppUserProfile, UserDepartment } from '../types';
import {
  subscribeToAllUserProfiles,
  saveUserDepartmentProfileToDb,
  deleteUserDepartmentProfileFromDb,
} from '../utils/firebaseDatabase';
import { logUserAction } from '../utils/auditLogger';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({ isOpen, onClose }) => {
  const { userProfile, isSupervisor, sendSelfPasswordResetEmail, logout } = useAuth();

  const [copiedUid, setCopiedUid] = useState(false);
  const [activeTab, setActiveTab] = useState<'perfil' | 'departamentos'>('perfil');

  // Alteração da própria senha com confirmação por e-mail
  const [showPasswordResetPanel, setShowPasswordResetPanel] = useState(false);
  const [sendingResetEmail, setSendingResetEmail] = useState(false);
  const [resetEmailCooldown, setResetEmailCooldown] = useState(0);
  const [passwordResetFeedback, setPasswordResetFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Gestão de departamentos (apenas para Supervisor)
  const [dbUsers, setDbUsers] = useState<AppUserProfile[]>([]);
  const [formUid, setFormUid] = useState('');
  const [formNome, setFormNome] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formDept, setFormDept] = useState<UserDepartment>('assistente');
  const [formMustChangePassword, setFormMustChangePassword] = useState(true);
  const [savingUser, setSavingUser] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setShowPasswordResetPanel(false);
      setPasswordResetFeedback(null);
      return;
    }
    if (!isSupervisor) return;
    const unsub = subscribeToAllUserProfiles((users) => {
      setDbUsers(users);
    });
    return () => unsub();
  }, [isOpen, isSupervisor]);

  useEffect(() => {
    if (resetEmailCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResetEmailCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resetEmailCooldown]);

  if (!isOpen || !userProfile) return null;

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(userProfile.uid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleRequestPasswordResetEmail = async () => {
    if (sendingResetEmail || resetEmailCooldown > 0) return;
    setPasswordResetFeedback(null);
    setSendingResetEmail(true);
    try {
      const result = await sendSelfPasswordResetEmail();
      if (result.ok) {
        setResetEmailCooldown(60);
        setPasswordResetFeedback({
          type: 'ok',
          text: `Link de confirmação enviado para ${result.email || userProfile.email}. Acesse sua caixa de entrada (ou spam) e siga o link para definir sua nova senha.`,
        });
      } else {
        setPasswordResetFeedback({
          type: 'err',
          text: result.error || 'Não foi possível enviar o e-mail de confirmação.',
        });
      }
    } finally {
      setSendingResetEmail(false);
    }
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupervisor) return;
    setFeedbackMsg(null);

    const cleanUid = formUid.trim();
    const cleanEmail = formEmail.trim().toLowerCase();
    const cleanNome = formNome.trim() || cleanEmail.split('@')[0] || 'Usuário';

    if (!cleanEmail) {
      setFeedbackMsg({ type: 'err', text: 'Informe o e-mail do usuário cadastrado no Firebase.' });
      return;
    }

    const keyToUse = cleanUid || cleanEmail;
    setSavingUser(true);
    try {
      await saveUserDepartmentProfileToDb(keyToUse, {
        uid: cleanUid || undefined,
        email: cleanEmail,
        nome: cleanNome,
        departamento: formDept,
        ativo: true,
        mustChangePassword: formMustChangePassword,
      });
      logUserAction(
        'USUARIOS',
        'VINCULAR_DEPARTAMENTO',
        `Departamento ${formDept.toUpperCase()} atribuído para ${cleanNome} (${cleanEmail})${
          formMustChangePassword ? ' — troca de senha obrigatória no 1º acesso' : ''
        }`,
        cleanEmail
      );
      setFormUid('');
      setFormNome('');
      setFormEmail('');
      setFormDept('assistente');
      setFormMustChangePassword(true);
      setFeedbackMsg({ type: 'ok', text: `Departamento de ${cleanNome} salvo com sucesso.` });
    } catch {
      setFeedbackMsg({ type: 'err', text: 'Erro ao salvar departamento no Realtime Database.' });
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserDept = async (target: AppUserProfile) => {
    if (!isSupervisor) return;
    if (target.uid === userProfile.uid) {
      setFeedbackMsg({ type: 'err', text: 'Não é possível alterar o próprio departamento por aqui.' });
      return;
    }
    const nextDept: UserDepartment = target.departamento === 'supervisor' ? 'assistente' : 'supervisor';
    try {
      await saveUserDepartmentProfileToDb(target.dbKey || target.uid, {
        uid: target.uid,
        email: target.email,
        nome: target.nome,
        departamento: nextDept,
        ativo: target.ativo,
      });
      logUserAction(
        'USUARIOS',
        'ALTERAR_DEPARTAMENTO',
        `Departamento de ${target.nome} (${target.email}) alterado para ${nextDept.toUpperCase()}`,
        target.email
      );
    } catch {
      setFeedbackMsg({ type: 'err', text: 'Não foi possível atualizar o departamento.' });
    }
  };

  const handleToggleMustChangePassword = async (target: AppUserProfile) => {
    if (!isSupervisor) return;
    if (target.uid === userProfile.uid) {
      setFeedbackMsg({ type: 'err', text: 'Não é possível exigir troca de senha para a própria conta em uso.' });
      return;
    }
    const nextFlag = !target.mustChangePassword;
    try {
      await saveUserDepartmentProfileToDb(target.dbKey || target.uid, {
        uid: target.uid,
        email: target.email,
        nome: target.nome,
        departamento: target.departamento,
        ativo: target.ativo,
        mustChangePassword: nextFlag,
      });
      logUserAction(
        'USUARIOS',
        nextFlag ? 'EXIGIR_TROCA_SENHA' : 'LIBERAR_TROCA_SENHA',
        nextFlag
          ? `Troca obrigatória de senha ativada no próximo login para ${target.nome} (${target.email})`
          : `Troca obrigatória de senha removida para ${target.nome} (${target.email})`,
        target.email
      );
      setFeedbackMsg({
        type: 'ok',
        text: nextFlag
          ? `${target.nome} deverá trocar a senha no próximo login.`
          : `Troca obrigatória de senha removida para ${target.nome}.`,
      });
    } catch {
      setFeedbackMsg({ type: 'err', text: 'Não foi possível atualizar a regra de senha do usuário.' });
    }
  };

  const handleDeleteUserDept = async (target: AppUserProfile) => {
    if (!isSupervisor) return;
    if (target.uid === userProfile.uid) {
      setFeedbackMsg({ type: 'err', text: 'Você não pode remover o seu próprio vínculo de acesso.' });
      return;
    }
    try {
      await deleteUserDepartmentProfileFromDb(target.dbKey || target.uid);
      logUserAction(
        'USUARIOS',
        'REMOVER_VINCULO_USUARIO',
        `Vínculo de departamento removido para ${target.nome} (${target.email})`,
        target.email
      );
    } catch {
      setFeedbackMsg({ type: 'err', text: 'Erro ao remover registro do banco.' });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#06182B] via-[#092645] to-[#071F38] px-5 py-4 text-white flex items-center justify-between border-b border-cyan-900/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
              {isSupervisor ? (
                <ShieldCheck className="w-5 h-5 text-cyan-300" />
              ) : (
                <User className="w-5 h-5 text-slate-200" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-black font-mono uppercase tracking-tight">
                Perfil do Usuário
              </h2>
              <p className="text-[11px] text-slate-300">{userProfile.email}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs para Supervisor */}
        {isSupervisor && (
          <div className="flex border-b border-slate-200 bg-slate-50 px-5 pt-2 gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('perfil')}
              className={`px-3 py-2 text-xs font-mono font-bold uppercase border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'perfil'
                  ? 'border-[#009698] text-[#08213D]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Meu Perfil</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('departamentos')}
              className={`px-3 py-2 text-xs font-mono font-bold uppercase border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'departamentos'
                  ? 'border-[#009698] text-[#08213D]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Departamentos ({dbUsers.length})</span>
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-5 max-h-[75vh] overflow-y-auto space-y-4">
          {activeTab === 'perfil' && (
            <>
              {/* Identificação */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-500 uppercase">Nome</span>
                  <span className="font-bold text-slate-900">{userProfile.nome}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-500 uppercase">E-mail</span>
                  <span className="font-mono text-slate-800">{userProfile.email}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-500 uppercase">Departamento</span>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded font-mono font-black text-[11px] uppercase border ${
                      isSupervisor
                        ? 'bg-cyan-50 text-[#08213D] border-cyan-300'
                        : 'bg-slate-200/80 text-slate-800 border-slate-300'
                    }`}
                  >
                    {isSupervisor ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-[#009698]" />
                    ) : (
                      <Shield className="w-3.5 h-3.5 text-slate-600" />
                    )}
                    {isSupervisor ? 'Supervisor' : 'Assistente'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                  <span className="font-mono font-bold text-slate-500 uppercase">UID Firebase</span>
                  <div className="flex items-center gap-1.5">
                    <code className="px-2 py-0.5 bg-white border border-slate-200 rounded font-mono text-[11px] text-slate-600">
                      {userProfile.uid}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyUid}
                      className="p-1 bg-white hover:bg-slate-100 border border-slate-300 rounded text-slate-600 cursor-pointer"
                      title="Copiar UID"
                    >
                      {copiedUid ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Segurança e Alteração de Senha com Confirmação por E-mail */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-cyan-50 border border-cyan-200 flex items-center justify-center shrink-0">
                      <KeyRound className="w-3.5 h-3.5 text-[#009698]" />
                    </div>
                    <div>
                      <div className="text-[11px] font-mono font-black uppercase text-slate-700">
                        Segurança da Conta
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Altere sua senha com link de confirmação enviado ao seu e-mail
                      </p>
                    </div>
                  </div>
                  {!showPasswordResetPanel && (
                    <button
                      type="button"
                      onClick={() => {
                        setPasswordResetFeedback(null);
                        setShowPasswordResetPanel(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#08213D] hover:bg-[#0c3159] text-white rounded-lg text-[11px] font-mono font-bold uppercase transition-colors cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Alterar Senha</span>
                    </button>
                  )}
                </div>

                {showPasswordResetPanel && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                    <div className="text-xs text-slate-700 leading-relaxed">
                      Para sua segurança, enviaremos um e-mail com um link de confirmação de uso único para:
                      <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-200 rounded font-mono text-[11px] font-bold text-[#08213D]">
                        <Mail className="w-3.5 h-3.5 text-[#009698]" />
                        <span>{userProfile.email}</span>
                      </div>
                    </div>

                    {passwordResetFeedback && (
                      <div
                        className={`p-2.5 rounded-lg text-xs font-medium border flex items-start gap-2 ${
                          passwordResetFeedback.type === 'ok'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-red-50 border-red-200 text-red-800'
                        }`}
                      >
                        {passwordResetFeedback.type === 'ok' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <span>{passwordResetFeedback.text}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowPasswordResetPanel(false);
                          setPasswordResetFeedback(null);
                        }}
                        disabled={sendingResetEmail}
                        className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-[11px] font-mono font-bold uppercase transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRequestPasswordResetEmail()}
                        disabled={sendingResetEmail || resetEmailCooldown > 0}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#009698] hover:bg-[#007c7e] disabled:bg-slate-400 text-white rounded-lg text-[11px] font-mono font-bold uppercase transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        {sendingResetEmail ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Enviando...</span>
                          </>
                        ) : resetEmailCooldown > 0 ? (
                          <>
                            <Mail className="w-3.5 h-3.5" />
                            <span>Reenviar em {resetEmailCooldown}s</span>
                          </>
                        ) : (
                          <>
                            <Mail className="w-3.5 h-3.5" />
                            <span>Enviar Confirmação por E-mail</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Permissões do Departamento */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="text-[11px] font-mono font-black uppercase text-slate-600">
                  Autorizações do Perfil ({isSupervisor ? 'Supervisor' : 'Assistente'})
                </div>
                <ul className="space-y-2 text-xs text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Operação de Gestão Ferroviária, Comparativo Digital e Relatório de Turno</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Exportação de Comparativos Finalizados e Consolidado de Aceites</span>
                  </li>
                  <li className="flex items-center gap-2">
                    {isSupervisor ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                    )}
                    <span className={isSupervisor ? 'font-bold text-[#08213D]' : 'text-slate-400'}>
                      Extração de Logs de Ações de Usuários e Todos os Outros Logs
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    {isSupervisor ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                    )}
                    <span className={isSupervisor ? 'font-bold text-[#08213D]' : 'text-slate-400'}>
                      Gestão de Departamentos (Supervisor / Assistente) e Restauração de Dados
                    </span>
                  </li>
                </ul>
              </div>
            </>
          )}

          {activeTab === 'departamentos' && isSupervisor && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600">
                Cadastre o usuário primeiro no <strong>Firebase Console (Authentication)</strong> e
                vincule o departamento abaixo pelo e-mail (ou UID).
              </p>

              {feedbackMsg && (
                <div
                  className={`p-2.5 rounded-lg text-xs font-medium border ${
                    feedbackMsg.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {feedbackMsg.text}
                </div>
              )}

              <form
                onSubmit={handleSaveDepartment}
                className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-mono font-bold uppercase text-slate-500 mb-1">
                      Nome
                    </label>
                    <input
                      type="text"
                      value={formNome}
                      onChange={(e) => setFormNome(e.target.value)}
                      placeholder="Ex: João Silva"
                      className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded text-xs focus:outline-none focus:border-[#009698]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono font-bold uppercase text-slate-500 mb-1">
                      E-mail (Firebase Auth) *
                    </label>
                    <input
                      type="email"
                      required
                      value={formEmail}
                      onChange={(e) => setFormEmail(e.target.value)}
                      placeholder="usuario@empresa.com.br"
                      className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded text-xs focus:outline-none focus:border-[#009698]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono font-bold uppercase text-slate-500 mb-1">
                      UID Firebase (Opcional)
                    </label>
                    <input
                      type="text"
                      value={formUid}
                      onChange={(e) => setFormUid(e.target.value)}
                      placeholder="Cole o UID se preferir"
                      className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded text-xs font-mono focus:outline-none focus:border-[#009698]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono font-bold uppercase text-slate-500 mb-1">
                      Departamento
                    </label>
                    <select
                      value={formDept}
                      onChange={(e) => setFormDept(e.target.value as UserDepartment)}
                      className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded text-xs font-mono font-bold focus:outline-none focus:border-[#009698]"
                    >
                      <option value="assistente">Assistente</option>
                      <option value="supervisor">Supervisor</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formMustChangePassword}
                      onChange={(e) => setFormMustChangePassword(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#009698] rounded cursor-pointer"
                    />
                    <span className="font-medium">Exigir troca de senha no 1º acesso</span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingUser}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#08213D] hover:bg-[#0c3159] disabled:bg-slate-400 text-white text-xs font-mono font-bold uppercase rounded-lg cursor-pointer"
                  >
                    {savingUser ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Salvar Departamento</span>
                  </button>
                </div>
              </form>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-600 font-mono uppercase text-[10px] border-b border-slate-200">
                      <th className="py-2 px-3">Usuário</th>
                      <th className="py-2 px-3">Departamento</th>
                      <th className="py-2 px-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {dbUsers.map((u) => {
                      const isSelf = u.uid === userProfile.uid;
                      return (
                        <tr key={u.dbKey || u.uid} className="hover:bg-slate-50">
                          <td className="py-2 px-3">
                            <div className="font-bold text-slate-900">
                              {u.nome} {isSelf && <span className="text-[10px] text-[#009698]">(você)</span>}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">{u.email}</div>
                            {u.mustChangePassword && (
                              <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-mono font-bold">
                                <KeyRound className="w-2.5 h-2.5" />
                                Troca de senha pendente
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-black uppercase ${
                                u.departamento === 'supervisor'
                                  ? 'bg-cyan-100 text-[#08213D]'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {u.departamento}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => void handleToggleMustChangePassword(u)}
                                className={`p-1 border rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                                  u.mustChangePassword
                                    ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-700'
                                    : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-600'
                                }`}
                                title={
                                  u.mustChangePassword
                                    ? 'Remover troca obrigatória de senha'
                                    : 'Exigir troca de senha no próximo login'
                                }
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => void handleToggleUserDept(u)}
                                className="px-2 py-1 bg-white hover:bg-slate-100 disabled:opacity-40 border border-slate-300 rounded text-[10px] font-mono font-bold text-slate-700 cursor-pointer disabled:cursor-not-allowed"
                              >
                                Alterar
                              </button>
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => void handleDeleteUserDept(u)}
                                className="p-1 text-red-600 hover:bg-red-50 disabled:opacity-30 rounded cursor-pointer disabled:cursor-not-allowed"
                                title="Remover vínculo"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {dbUsers.length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-5 text-center text-slate-400 text-xs">
                          Nenhum usuário listado em ferrovia_ativa/usuarios.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              onClose();
              void logout();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg text-xs font-mono font-bold uppercase transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair da Conta</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[#08213D] hover:bg-[#0c3159] text-white rounded-lg text-xs font-mono font-bold uppercase transition-colors cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
