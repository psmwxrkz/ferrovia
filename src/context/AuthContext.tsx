import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import {
  User,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import { auth } from '../firebase';
import { AppUserProfile, UserDepartment } from '../types';
import {
  subscribeToUserDepartmentProfile,
  saveUserDepartmentProfileToDb,
  markUserPasswordChangedInDb,
} from '../utils/firebaseDatabase';
import { logUserAction, setAuditActor } from '../utils/auditLogger';

export type AuthStatus =
  | 'loading'
  | 'unauthenticated'
  | 'unauthorized_department'
  | 'inactive_user'
  | 'must_change_password'
  | 'authenticated';

interface AuthContextType {
  firebaseUser: User | null;
  userProfile: AppUserProfile | null;
  department: UserDepartment | null;
  isSupervisor: boolean;
  isAssistant: boolean;
  authStatus: AuthStatus;
  authError: string | null;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  completeFirstLoginPasswordChange: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  sendSelfPasswordResetEmail: () => Promise<{ ok: boolean; email?: string; error?: string }>;
  logout: () => Promise<void>;
  recheckDepartment: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const translateFirebaseAuthError = (code?: string): string => {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha incorretos. Verifique suas credenciais cadastradas no Firebase.';
    case 'auth/invalid-email':
      return 'Formato de e-mail inválido.';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada no Firebase Authentication.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas de login. Aguarde alguns instantes e tente novamente.';
    case 'auth/network-request-failed':
      return 'Erro de conexão com o servidor de autenticação. Verifique sua internet.';
    default:
      return 'Não foi possível autenticar. Verifique suas credenciais e tente novamente.';
  }
};

const translatePasswordChangeError = (code?: string): string => {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'A senha atual informada está incorreta.';
    case 'auth/weak-password':
      return 'A nova senha é muito fraca. Utilize pelo menos 6 caracteres.';
    case 'auth/requires-recent-login':
      return 'Sua sessão expirou. Clique em "Sair" e entre novamente para alterar a senha.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
    case 'auth/network-request-failed':
      return 'Erro de conexão com o Firebase. Verifique sua internet e tente novamente.';
    default:
      return 'Não foi possível atualizar a senha. Tente novamente.';
  }
};

const translatePasswordResetEmailError = (code?: string): string => {
  switch (code) {
    case 'auth/invalid-email':
      return 'O e-mail cadastrado nesta conta não é válido.';
    case 'auth/user-not-found':
      return 'Conta não encontrada no servidor de autenticação.';
    case 'auth/too-many-requests':
      return 'Muitas solicitações seguidas. Aguarde alguns minutos antes de solicitar um novo e-mail.';
    case 'auth/network-request-failed':
      return 'Erro de conexão com o Firebase. Verifique sua internet e tente novamente.';
    default:
      return 'Não foi possível enviar o e-mail de confirmação. Tente novamente em instantes.';
  }
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<AppUserProfile | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [authError, setAuthError] = useState<string | null>(null);
  const [recheckCounter, setRecheckCounter] = useState(0);

  const hasLoggedSessionLoginRef = useRef<string | null>(null);
  const autoProvisionedUidRef = useRef<string | null>(null);
  const latestProfileRef = useRef<AppUserProfile | null>(null);

  const formatDefaultNameFromEmail = (email?: string | null, displayName?: string | null): string => {
    if (displayName && displayName.trim()) return displayName.trim();
    const prefix = (email || '').split('@')[0] || 'Usuário';
    return prefix
      .replace(/[._-]+/g, ' ')
      .trim()
      .replace(/\b\w/g, (char) => char.toUpperCase());
  };

  useEffect(() => {
    latestProfileRef.current = userProfile;
  }, [userProfile]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthError(null);
      if (!user) {
        setUserProfile(null);
        setAuditActor(null);
        hasLoggedSessionLoginRef.current = null;
        autoProvisionedUidRef.current = null;
        setAuthStatus('unauthenticated');
      } else {
        setAuthStatus('loading');
      }
    });
    return () => unsubscribe();
  }, []);

  // Valida o departamento do usuário autenticado em tempo real no Realtime Database.
  // Se for um novo usuário (sem perfil prévio no RTDB), cria o perfil padrão 'assistente'
  // já marcado com troca obrigatória de senha no primeiro acesso.
  useEffect(() => {
    if (!firebaseUser) return;

    setAuthStatus('loading');
    const unsubscribeProfile = subscribeToUserDepartmentProfile(
      firebaseUser.uid,
      firebaseUser.email || '',
      (profile) => {
        const applyAuthenticatedProfile = (resolvedProfile: AppUserProfile) => {
          setUserProfile(resolvedProfile);
          setAuditActor({
            uid: resolvedProfile.uid,
            email: resolvedProfile.email,
            nome: resolvedProfile.nome,
            departamento: resolvedProfile.departamento,
          });
          setAuthStatus('authenticated');

          if (hasLoggedSessionLoginRef.current !== firebaseUser.uid) {
            hasLoggedSessionLoginRef.current = firebaseUser.uid;
            logUserAction(
              'AUTENTICACAO',
              'LOGIN',
              `Acesso autorizado (${resolvedProfile.departamento.toUpperCase()}) — ${resolvedProfile.email}`,
              resolvedProfile.email,
              {
                uid: resolvedProfile.uid,
                email: resolvedProfile.email,
                nome: resolvedProfile.nome,
                departamento: resolvedProfile.departamento,
              }
            );
          }
        };

        if (!profile) {
          const defaultEmail = (firebaseUser.email || '').trim().toLowerCase();
          const defaultName = formatDefaultNameFromEmail(
            firebaseUser.email,
            firebaseUser.displayName
          );
          const defaultAssistantProfile: AppUserProfile = {
            uid: firebaseUser.uid,
            email: defaultEmail,
            nome: defaultName,
            departamento: 'assistente',
            ativo: true,
            mustChangePassword: true,
            dbKey: firebaseUser.uid,
          };

          if (autoProvisionedUidRef.current !== firebaseUser.uid) {
            autoProvisionedUidRef.current = firebaseUser.uid;
            void saveUserDepartmentProfileToDb(firebaseUser.uid, {
              uid: firebaseUser.uid,
              email: defaultEmail,
              nome: defaultName,
              departamento: 'assistente',
              ativo: true,
              mustChangePassword: true,
            }).catch((err) => {
              console.warn('Não foi possível gravar o perfil padrão assistente no RTDB:', err);
            });
          }

          setUserProfile(defaultAssistantProfile);
          setAuditActor(null);
          setAuthStatus('must_change_password');
          return;
        }

        if (!profile.ativo) {
          setUserProfile(profile);
          setAuditActor(null);
          setAuthStatus('inactive_user');
          return;
        }

        const resolvedProfile: AppUserProfile = {
          ...profile,
          uid: firebaseUser.uid,
          email: profile.email || firebaseUser.email || '',
        };

        if (resolvedProfile.mustChangePassword) {
          setUserProfile(resolvedProfile);
          setAuditActor(null);
          setAuthStatus('must_change_password');
          return;
        }

        applyAuthenticatedProfile(resolvedProfile);
      },
      () => {
        // Fallback seguro de menor privilégio caso a consulta ao banco falhe temporariamente
        const fallbackEmail = (firebaseUser.email || '').trim().toLowerCase();
        const fallbackProfile: AppUserProfile = {
          uid: firebaseUser.uid,
          email: fallbackEmail,
          nome: formatDefaultNameFromEmail(firebaseUser.email, firebaseUser.displayName),
          departamento: 'assistente',
          ativo: true,
          mustChangePassword: false,
          dbKey: firebaseUser.uid,
        };
        setUserProfile(fallbackProfile);
        setAuditActor({
          uid: fallbackProfile.uid,
          email: fallbackProfile.email,
          nome: fallbackProfile.nome,
          departamento: 'assistente',
        });
        setAuthStatus('authenticated');
      }
    );

    return () => unsubscribeProfile();
  }, [firebaseUser, recheckCounter]);

  const login = useCallback(async (email: string, password: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      const msg = 'Informe e-mail e senha para entrar.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }

    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
      return { ok: true };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      const msg = translateFirebaseAuthError(code);
      setAuthError(msg);
      return { ok: false, error: msg };
    }
  }, []);

  const completeFirstLoginPasswordChange = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const activeUser = auth.currentUser || firebaseUser;
      const userEmail = (activeUser?.email || latestProfileRef.current?.email || '').trim();

      if (!activeUser || !userEmail) {
        return {
          ok: false,
          error: 'Sessão não encontrada. Faça login novamente para alterar sua senha.',
        };
      }

      if (!currentPassword) {
        return { ok: false, error: 'Informe a senha atual (temporária).' };
      }

      if (!newPassword || newPassword.length < 6) {
        return { ok: false, error: 'A nova senha deve ter pelo menos 6 caracteres.' };
      }

      if (newPassword === currentPassword) {
        return { ok: false, error: 'A nova senha deve ser diferente da senha atual.' };
      }

      try {
        const credential = EmailAuthProvider.credential(userEmail, currentPassword);
        await reauthenticateWithCredential(activeUser, credential);
        await updatePassword(activeUser, newPassword);

        const currentProfile = latestProfileRef.current;
        const targetKey = currentProfile?.dbKey || activeUser.uid;
        await markUserPasswordChangedInDb(targetKey, activeUser.uid);

        const updatedProfile: AppUserProfile = {
          uid: activeUser.uid,
          email: currentProfile?.email || userEmail,
          nome:
            currentProfile?.nome ||
            formatDefaultNameFromEmail(userEmail, activeUser.displayName),
          departamento: currentProfile?.departamento || 'assistente',
          ativo: true,
          mustChangePassword: false,
          passwordChangedAt: new Date().toISOString(),
          dbKey: targetKey,
        };

        setUserProfile(updatedProfile);
        setAuditActor({
          uid: updatedProfile.uid,
          email: updatedProfile.email,
          nome: updatedProfile.nome,
          departamento: updatedProfile.departamento,
        });

        logUserAction(
          'AUTENTICACAO',
          'TROCA_SENHA_PRIMEIRO_ACESSO',
          `Senha atualizada no primeiro acesso — ${updatedProfile.email}`,
          updatedProfile.email,
          {
            uid: updatedProfile.uid,
            email: updatedProfile.email,
            nome: updatedProfile.nome,
            departamento: updatedProfile.departamento,
          }
        );

        hasLoggedSessionLoginRef.current = activeUser.uid;
        setAuthStatus('authenticated');
        return { ok: true };
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        return { ok: false, error: translatePasswordChangeError(code) };
      }
    },
    [firebaseUser]
  );

  const sendSelfPasswordResetEmail = useCallback(async () => {
    const activeUser = auth.currentUser || firebaseUser;
    const verifiedEmail = (activeUser?.email || '').trim();

    if (!activeUser || !verifiedEmail) {
      return {
        ok: false,
        error: 'Sessão não encontrada. Faça login novamente para alterar sua senha.',
      };
    }

    try {
      auth.languageCode = 'pt';
      await sendPasswordResetEmail(auth, verifiedEmail);

      const currentProfile = latestProfileRef.current;
      logUserAction(
        'AUTENTICACAO',
        'SOLICITAR_ALTERACAO_SENHA_EMAIL',
        `Link de confirmação para alteração de senha enviado para ${verifiedEmail}`,
        verifiedEmail,
        currentProfile
          ? {
              uid: currentProfile.uid,
              email: currentProfile.email,
              nome: currentProfile.nome,
              departamento: currentProfile.departamento,
            }
          : undefined
      );

      return { ok: true, email: verifiedEmail };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      return { ok: false, error: translatePasswordResetEmailError(code) };
    }
  }, [firebaseUser]);

  const logout = useCallback(async () => {
    const current = latestProfileRef.current;
    if (current) {
      logUserAction(
        'AUTENTICACAO',
        'LOGOUT',
        `Encerramento de sessão — ${current.email}`,
        current.email,
        {
          uid: current.uid,
          email: current.email,
          nome: current.nome,
          departamento: current.departamento,
        }
      );
    }
    setAuditActor(null);
    hasLoggedSessionLoginRef.current = null;
    await signOut(auth);
  }, []);

  const recheckDepartment = useCallback(() => {
    setRecheckCounter((c) => c + 1);
  }, []);

  const department: UserDepartment | null =
    authStatus === 'authenticated' && userProfile ? userProfile.departamento : null;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userProfile,
        department,
        isSupervisor: department === 'supervisor',
        isAssistant: department === 'assistente',
        authStatus,
        authError,
        login,
        completeFirstLoginPasswordChange,
        sendSelfPasswordResetEmail,
        logout,
        recheckDepartment,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider');
  }
  return ctx;
};
