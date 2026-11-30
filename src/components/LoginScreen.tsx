import React, { useState } from 'react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  ShieldAlert,
  Copy,
  Check,
  RefreshCw,
  LogOut,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LogoFerroviaAtiva } from './LogoFerroviaAtiva';

export const LoginScreen: React.FC = () => {
  const { authStatus, authError, firebaseUser, login, logout, recheckDepartment } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    const res = await login(email, password);
    if (!res.ok && res.error) {
      setLocalError(res.error);
    }
    setSubmitting(false);
  };

  const handleCopyUid = async () => {
    if (!firebaseUser?.uid) return;
    try {
      await navigator.clipboard.writeText(firebaseUser.uid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const displayError = localError || authError;

  // Tela exibida quando o usuário logou no Firebase Auth, mas ainda não tem departamento válido ou está inativo no RTDB
  if (authStatus === 'unauthorized_department' || authStatus === 'inactive_user') {
    const isInactive = authStatus === 'inactive_user';
    const uid = firebaseUser?.uid || '';
    const userEmail = firebaseUser?.email || '';

    return (
      <div className="min-h-screen bg-[#06182B] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
          <div className="bg-gradient-to-r from-[#06182B] via-[#092645] to-[#071F38] px-6 py-5 flex items-center justify-between border-b border-cyan-900/40">
            <LogoFerroviaAtiva variant="full" theme="dark" showSubtitle={true} />
          </div>

          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200">
              <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-black font-mono uppercase text-amber-950">
                  {isInactive ? 'Usuário Inativo' : 'Departamento Não Configurado'}
                </h2>
                <p className="text-xs text-amber-900 mt-1">
                  {isInactive
                    ? 'Sua conta está marcada como inativa no banco de dados. Solicite a reativação ao Supervisor.'
                    : 'Sua autenticação no Firebase foi concluída, porém seu departamento (supervisor ou assistente) ainda não foi vinculado no Realtime Database.'}
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-slate-500 uppercase">E-mail:</span>
                <span className="font-mono font-bold text-slate-800">{userEmail}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-slate-500 uppercase">UID Firebase:</span>
                <div className="flex items-center gap-1.5">
                  <code className="px-2 py-0.5 bg-white border border-slate-300 rounded font-mono text-[11px] text-slate-800">
                    {uid}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyUid}
                    className="p-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded text-slate-700 cursor-pointer"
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

            {!isInactive && (
              <div className="bg-[#08213D] text-slate-200 rounded-xl p-4 text-xs space-y-2">
                <div className="font-mono font-bold text-cyan-300 uppercase text-[11px]">
                  Como liberar no Console do Firebase (Realtime Database):
                </div>
                <p className="text-slate-300 leading-relaxed">
                  Adicione o nó{' '}
                  <code className="text-white font-mono bg-white/10 px-1.5 py-0.5 rounded">
                    ferrovia_ativa/usuarios/{uid || '<UID>'}
                  </code>{' '}
                  com os campos:
                </p>
                <pre className="bg-black/40 border border-white/10 rounded-lg p-2.5 font-mono text-[11px] text-cyan-100 overflow-x-auto">
{`{
  "nome": "Nome do Usuário",
  "email": "${userEmail || 'usuario@empresa.com.br'}",
  "departamento": "supervisor",
  "ativo": true
}`}
                </pre>
                <p className="text-[11px] text-slate-400">
                  Use <strong className="text-white">"supervisor"</strong> ou{' '}
                  <strong className="text-white">"assistente"</strong> no campo departamento.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={recheckDepartment}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#009698] hover:bg-[#007d7f] text-white text-xs font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Verificar Novamente</span>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#06182B] via-[#092645] to-[#051221] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden">
        {/* Topo com identidade Ferrovia Ativa */}
        <div className="bg-gradient-to-r from-[#06182B] via-[#092645] to-[#071F38] px-6 py-6 border-b border-cyan-900/40">
          <div className="h-[2px] bg-gradient-to-r from-transparent via-[#00B8BC] to-transparent w-full opacity-75 mb-5" />
          <div className="flex items-center justify-center">
            <LogoFerroviaAtiva variant="full" theme="dark" showSubtitle={true} />
          </div>
        </div>

        {/* Formulário simples de acesso */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <h1 className="text-base font-black font-mono text-[#08213D] uppercase tracking-tight">
              Acesso do Usuário
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Entre com o e-mail e senha cadastrados no Firebase.
            </p>
          </div>

          {displayError && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{displayError}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-[11px] font-mono font-bold uppercase text-slate-600"
            >
              E-mail
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="usuario@empresa.com.br"
                className="w-full h-10 pl-9 pr-3 bg-slate-50 focus:bg-white border border-slate-300 focus:border-[#009698] rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="block text-[11px] font-mono font-bold uppercase text-slate-600"
            >
              Senha
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha"
                className="w-full h-10 pl-9 pr-10 bg-slate-50 focus:bg-white border border-slate-300 focus:border-[#009698] rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                tabIndex={-1}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-10 bg-[#08213D] hover:bg-[#0c2f56] disabled:bg-slate-400 text-white font-mono font-black text-xs uppercase tracking-wider rounded-lg shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:cursor-not-allowed mt-2"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Autenticando...</span>
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4 text-cyan-300" />
                <span>Entrar no Sistema</span>
              </>
            )}
          </button>

          <div className="pt-3 border-t border-slate-200 flex items-center gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="w-4 h-4 text-[#009698] shrink-0" />
            <span>
              Perfis validados automaticamente no banco: <strong>Supervisor</strong> e{' '}
              <strong>Assistente</strong>.
            </span>
          </div>
        </form>
      </div>

      <p className="mt-4 text-[11px] font-mono text-slate-400">
        2026 Ferrovia Ativa - BALTECH SOLUTIONS
      </p>
    </div>
  );
};
