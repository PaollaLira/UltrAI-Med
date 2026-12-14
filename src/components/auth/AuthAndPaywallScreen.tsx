import React, { useEffect, useState } from 'react';
import {
  Lock,
  Mail,
  User,
  Award,
  Eye,
  EyeOff,
  AlertTriangle,
  CreditCard,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Sun,
  Moon,
  Globe,
  ShieldCheck,
  GraduationCap,
  RefreshCw,
  LogOut,
  Loader2,
  ExternalLink,
  CalendarClock,
  Building2,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { SupportFooter } from '../common/SupportFooter';
import {
  authService,
  detectDefaultBillingRegion,
  getRegionPricingDisplay,
} from '../../services/authService';
import {
  AuthSession,
  BillingStatusSnapshot,
  ExpiredAccountPreview,
} from '../../types/auth';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { BrandLogo } from '../common/BrandLogo';
import { TrialCancellationSurveyModal } from './TrialCancellationSurveyModal';
import { PlansShowcaseModal } from './PlansShowcaseModal';

export type AuthViewMode =
  | 'login'
  | 'register'
  | 'verify_email'
  | 'complete_profile'
  | 'payment';

interface AuthAndPaywallScreenProps {
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  onAuthenticated: (session: AuthSession) => void;
  onLogout?: () => void;
  initialMode?: AuthViewMode;
  existingSession?: AuthSession | null;
  initialExpiredAccount?: ExpiredAccountPreview | null;
  initialVerifyEmail?: string | null;
  initialDefaultName?: string;
  initialPaymentNotice?: string | null;
  initialLoginNotice?: string | null;
  onCancelUpgrade?: () => void;
  previewMode?: boolean;
}

export const AuthAndPaywallScreen: React.FC<AuthAndPaywallScreenProps> = ({
  isDarkMode,
  onToggleDarkMode,
  onAuthenticated,
  onLogout,
  initialMode = 'login',
  existingSession,
  initialExpiredAccount = null,
  initialVerifyEmail = null,
  initialDefaultName = '',
  initialPaymentNotice = null,
  initialLoginNotice = null,
  onCancelUpgrade,
  previewMode = false,
}) => {
  const { lang, toggleLang, t } = useLanguage();
  const tr = (pt: string, en: string, es: string) =>
    lang === 'en' ? en : lang === 'es' ? es : pt;

  const [viewMode, setViewMode] = useState<AuthViewMode>(initialMode);
  const [isPlansModalOpen, setIsPlansModalOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const param = new URLSearchParams(window.location.search).get('planos');
    return param === 'clinica' || param === '1';
  });

  useEffect(() => {
    setViewMode(initialMode);
  }, [initialMode]);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(initialLoginNotice);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (initialLoginNotice) {
      setLoginNotice(initialLoginNotice);
    }
  }, [initialLoginNotice]);

  const [expiredAccount, setExpiredAccount] = useState<ExpiredAccountPreview | null>(
    existingSession
      ? {
          id: existingSession.accountId,
          name: existingSession.name,
          crm: existingSession.crm,
          isStudent: existingSession.isStudent,
          email: existingSession.email,
        }
      : initialExpiredAccount
  );

  useEffect(() => {
    if (existingSession) {
      setExpiredAccount({
        id: existingSession.accountId,
        name: existingSession.name,
        crm: existingSession.crm,
        isStudent: existingSession.isStudent,
        email: existingSession.email,
      });
    } else if (initialExpiredAccount) {
      setExpiredAccount(initialExpiredAccount);
    }
  }, [existingSession, initialExpiredAccount]);

  // Verification state
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string>(
    initialVerifyEmail || ''
  );
  const [verifyFeedback, setVerifyFeedback] = useState<{
    type: 'info' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (initialVerifyEmail) {
      setPendingVerifyEmail(initialVerifyEmail);
    }
  }, [initialVerifyEmail]);

  const LOWERCASE_NAME_PARTICLES = new Set([
    'da',
    'de',
    'do',
    'das',
    'dos',
    'e',
    'del',
    'la',
    'las',
    'los',
    'y',
    'van',
    'von',
  ]);

  const formatFullNameTitleCase = (raw: string) =>
    raw
      .slice(0, 120)
      .replace(/(^|\s)([^\s]+)/g, (_match, prefix: string, word: string, offset: number) => {
        const lower = word.toLowerCase();
        if (offset > 0 && LOWERCASE_NAME_PARTICLES.has(lower)) {
          return `${prefix}${lower}`;
        }
        return `${prefix}${lower.replace(/(^|[-'])([a-z\u00C0-\u024F])/gi, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`)}`;
      });

  // Register / Profile Completion state
  const [regName, setRegName] = useState(() => formatFullNameTitleCase(initialDefaultName));
  const [regIsStudent, setRegIsStudent] = useState(false);
  const [regCrm, setRegCrm] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  useEffect(() => {
    if (initialDefaultName && !regName) {
      setRegName(formatFullNameTitleCase(initialDefaultName));
    }
  }, [initialDefaultName]);

  // Stripe Checkout & Customer Portal state
  const [billingStatus, setBillingStatus] = useState<BillingStatusSnapshot | null>(
    initialExpiredAccount?.billingStatus ?? null
  );
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [pendingCheckoutSessionId, setPendingCheckoutSessionId] = useState<string | null>(null);
  const [portalUrl, setPortalUrl] = useState<string | null>(null);
  const [isBillingActionLoading, setIsBillingActionLoading] = useState(false);
  const [isTrialCancelModalOpen, setIsTrialCancelModalOpen] = useState(false);
  const [activeSession, setActiveSession] = useState<AuthSession | null>(existingSession ?? null);
  const [paymentFeedback, setPaymentFeedback] = useState<{
    type: 'info' | 'error' | 'success';
    text: string;
  } | null>(
    initialPaymentNotice ? { type: 'info', text: initialPaymentNotice } : null
  );

  useEffect(() => {
    setActiveSession(existingSession ?? null);
  }, [existingSession]);

  // Automatic region & currency selection (respects existing Stripe region if already bound)
  const effectiveRegion =
    activeSession?.region ?? billingStatus?.region ?? detectDefaultBillingRegion(lang);

  useEffect(() => {
    if (initialExpiredAccount?.billingStatus) {
      setBillingStatus(initialExpiredAccount.billingStatus);
    }
  }, [initialExpiredAccount]);

  useEffect(() => {
    if (initialPaymentNotice) {
      setPaymentFeedback({ type: 'info', text: initialPaymentNotice });
    }
  }, [initialPaymentNotice]);

  useEffect(() => {
    if (viewMode === 'payment' && !existingSession && !billingStatus) {
      let cancelled = false;
      void authService
        .fetchBillingStatus(lang, false)
        .then(async (snap) => {
          if (cancelled) return;
          setBillingStatus(snap);
          if (snap.hasAccess) {
            const refreshed = await authService.refreshCurrentUserState(lang, false);
            if (!cancelled && refreshed.status === 'authenticated') {
              onAuthenticated(refreshed.session);
            }
          }
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }
  }, [viewMode, existingSession, billingStatus, lang]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginNotice(null);
    setExpiredAccount(null);
    setIsSubmitting(true);

    try {
      const res = await authService.login(loginEmail, loginPassword, lang);
      if (res.ok) {
        onAuthenticated(res.session);
        return;
      }

      if (res.reason === 'EMAIL_NOT_VERIFIED') {
        setPendingVerifyEmail(res.email);
        setVerifyFeedback({ type: 'info', text: res.message });
        setViewMode('verify_email');
        return;
      }

      if (res.reason === 'NEEDS_PROFILE_COMPLETION') {
        if (res.defaultName) setRegName(res.defaultName);
        setRegError(null);
        setViewMode('complete_profile');
        return;
      }

      if (res.reason === 'SUBSCRIPTION_EXPIRED') {
        setExpiredAccount(res.account);
        if (res.account.billingStatus) {
          setBillingStatus(res.account.billingStatus);
        }
        setPaymentFeedback({ type: 'info', text: res.message });
        setViewMode('payment');
        return;
      }

      setLoginError(res.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    setLoginError(null);
    setLoginNotice(null);
    setIsSubmitting(true);
    try {
      const res = await authService.sendPasswordReset(loginEmail, lang);
      if (res.ok) {
        setLoginNotice(res.message);
      } else {
        setLoginError(res.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const normalizeLicenseId = (raw: string) => raw.toUpperCase().slice(0, 40);

  const formatLicenseId = (raw: string) => raw.trim().toUpperCase().slice(0, 40);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setIsSubmitting(true);

    try {
      const res = await authService.register(
        {
          name: formatFullNameTitleCase(regName).trim(),
          crm: regIsStudent ? '' : formatLicenseId(regCrm),
          isStudent: regIsStudent,
          email: regEmail,
          password: regPassword,
        },
        lang
      );

      if (!res.ok) {
        setRegError(res.message);
        return;
      }

      setPendingVerifyEmail(res.email);
      setVerifyFeedback({ type: 'info', text: res.message });
      setViewMode('verify_email');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckEmailVerified = async () => {
    setVerifyFeedback(null);
    setIsSubmitting(true);
    try {
      const res = await authService.checkEmailVerifiedAndLoadSession(lang);
      if (res.ok) {
        onAuthenticated(res.session);
        return;
      }

      if (res.reason === 'NEEDS_PROFILE_COMPLETION') {
        if (res.defaultName) setRegName(formatFullNameTitleCase(res.defaultName));
        setRegError(null);
        setViewMode('complete_profile');
        return;
      }

      if (res.reason === 'SUBSCRIPTION_EXPIRED') {
        setExpiredAccount(res.account);
        if (res.account.billingStatus) {
          setBillingStatus(res.account.billingStatus);
        }
        setPaymentFeedback({ type: 'info', text: res.message });
        setViewMode('payment');
        return;
      }

      setVerifyFeedback({ type: 'error', text: res.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifyFeedback(null);
    setIsSubmitting(true);
    try {
      const res = await authService.resendVerificationEmail(lang);
      setVerifyFeedback({
        type: res.ok ? 'info' : 'error',
        text: res.message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCompleteProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setIsSubmitting(true);
    try {
      const res = await authService.completeProfile(
        {
          name: formatFullNameTitleCase(regName).trim(),
          crm: regIsStudent ? '' : formatLicenseId(regCrm),
          isStudent: regIsStudent,
        },
        lang
      );

      if (res.ok) {
        onAuthenticated(res.session);
        return;
      }

      if (res.reason === 'SUBSCRIPTION_EXPIRED') {
        setExpiredAccount(res.account);
        if (res.account.billingStatus) {
          setBillingStatus(res.account.billingStatus);
        }
        setPaymentFeedback({ type: 'info', text: res.message });
        setViewMode('payment');
        return;
      }

      setRegError(res.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isRunningInIframe = (): boolean => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  };

  const handleStartStripeCheckout = async () => {
    setPaymentFeedback(null);
    setCheckoutUrl(null);
    setIsBillingActionLoading(true);
    try {
      const res = await authService.createStripeCheckout(
        lang,
        expiredAccount?.name || existingSession?.name,
        effectiveRegion
      );
      if (!res.ok) {
        setPaymentFeedback({ type: 'error', text: res.message });
        return;
      }

      if (res.alreadyActive) {
        const refreshed = await authService.refreshCurrentUserState(lang, true);
        if (refreshed.status === 'authenticated') {
          onAuthenticated(refreshed.session);
          return;
        }
      }

      if (res.url) {
        if (res.sessionId) {
          setPendingCheckoutSessionId(res.sessionId);
          try {
            sessionStorage.setItem('ultrai_pending_checkout_session', res.sessionId);
          } catch {
            // ignore storage errors
          }
        }

        if (isRunningInIframe()) {
          setCheckoutUrl(res.url);
          setPaymentFeedback({
            type: 'info',
            text: tr(
              'Como você está na janela de pré-visualização, abra o checkout seguro em uma nova aba abaixo e depois clique em "Já concluí na Stripe".',
              'Because you are inside an embedded preview, open the secure Stripe Checkout in a new tab below and then click "I completed checkout".',
              'Como estás en una vista previa integrada, abre Stripe Checkout en una nueva pestaña abajo y luego pulsa "Ya completé en Stripe".'
            ),
          });
        } else {
          window.location.assign(res.url);
        }
      }
    } finally {
      setIsBillingActionLoading(false);
    }
  };

  const handleConfirmOrRefreshBilling = async () => {
    setPaymentFeedback(null);
    setIsBillingActionLoading(true);
    try {
      const storedSessionId =
        pendingCheckoutSessionId ||
        (() => {
          try {
            return sessionStorage.getItem('ultrai_pending_checkout_session');
          } catch {
            return null;
          }
        })();

      if (storedSessionId) {
        const confirmRes = await authService.confirmStripeCheckout(storedSessionId, lang);
        if (confirmRes.ok && confirmRes.status.hasAccess) {
          try {
            sessionStorage.removeItem('ultrai_pending_checkout_session');
          } catch {
            // ignore
          }
          setPendingCheckoutSessionId(null);
          setCheckoutUrl(null);
        }
      }

      const refreshed = await authService.refreshCurrentUserState(lang, true);
      if (refreshed.status === 'authenticated') {
        setPortalUrl(null);
        setCheckoutUrl(null);
        onAuthenticated(refreshed.session);
        return;
      }

      if (refreshed.status === 'expired') {
        setExpiredAccount(refreshed.account);
        if (refreshed.account.billingStatus) {
          setBillingStatus(refreshed.account.billingStatus);
        }
        setPaymentFeedback({
          type: 'info',
          text: tr(
            'Ainda não identificamos a confirmação do cartão na Stripe. Conclua o preenchimento na aba da Stripe e clique novamente.',
            'Card confirmation has not finished on Stripe yet. Complete checkout in the Stripe tab and check again.',
            'Aún no detectamos la confirmación de la tarjeta en Stripe. Complete el pago en la pestaña de Stripe e intente de nuevo.'
          ),
        });
        return;
      }
    } finally {
      setIsBillingActionLoading(false);
    }
  };

  const handleOpenStripePortal = async () => {
    if (previewMode) {
      setPaymentFeedback({
        type: 'info',
        text: tr(
          'Modo prévia: em produção este botão abre o Portal Seguro da Stripe para trocar cartão ou baixar faturas.',
          'Preview mode: in production this button opens the Stripe Customer Portal to update cards or download invoices.',
          'Modo vista previa: en producción este botón abre el Portal de Stripe para actualizar tarjeta o facturas.'
        ),
      });
      return;
    }
    setPaymentFeedback(null);
    setPortalUrl(null);
    setIsBillingActionLoading(true);
    try {
      const res = await authService.createStripePortal(lang);
      if (!res.ok) {
        setPaymentFeedback({ type: 'error', text: res.message });
        return;
      }

      if (isRunningInIframe()) {
        setPortalUrl(res.url);
        setPaymentFeedback({
          type: 'info',
          text: tr(
            'Abra o Portal Seguro da Stripe na nova aba abaixo para gerenciar seu cartão ou cancelar a assinatura, e depois clique em "Atualizar status".',
            'Open the Stripe Customer Portal in a new tab below to update your card or cancel, then click "Refresh status".',
            'Abre el Portal de Clientes de Stripe en una nueva pestaña abajo para gestionar tu tarjeta o cancelar, y luego pulsa "Actualizar estado".'
          ),
        });
      } else {
        window.location.assign(res.url);
      }
    } finally {
      setIsBillingActionLoading(false);
    }
  };

  const handleSwitchAccount = async () => {
    setLoginError(null);
    setLoginNotice(null);
    setRegError(null);
    setVerifyFeedback(null);
    setPaymentFeedback(null);
    setCheckoutUrl(null);
    setPortalUrl(null);
    setBillingStatus(null);
    setExpiredAccount(null);
    await authService.logout();
    if (onLogout) {
      onLogout();
    }
    setViewMode('login');
  };

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar minimal */}
      <header className="sticky top-0 z-30 pt-[calc(0.875rem+env(safe-area-inset-top))] md:pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 min-h-14 py-2.5 md:py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg overflow-hidden shadow-sm shrink-0 bg-[#09142B]">
              <BrandLogo />
            </div>
            <div className="min-w-0 truncate">
              <span className="text-sm sm:text-base font-bold tracking-tight">UltrAI Med</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-2 hidden sm:inline">
                {t.brandSubtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              className="px-2.5 py-1.5 min-h-[36px] sm:min-h-0 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors flex items-center gap-1"
            >
              <Globe className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400" />
              <span className="font-mono uppercase">{lang}</span>
            </button>
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="p-2 min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              aria-label={t.nav.toggleTheme}
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Centered Container */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
        <div className="w-full max-w-md space-y-4">
          <PWAInstallButton variant="prominent" />
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            {/* Hero Header inside card */}
            <div className="px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 text-center space-y-2">
              <div className="w-14 h-14 mx-auto rounded-2xl overflow-hidden shadow-md bg-[#09142B]">
                <BrandLogo />
              </div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {viewMode === 'payment'
                  ? tr(
                      'Assinatura UltrAI Med',
                      'Activate UltrAI Med Subscription',
                      'Suscripción UltrAI Med'
                    )
                  : viewMode === 'verify_email'
                    ? tr(
                        'Confirme seu E-mail',
                        'Verify Your Email',
                        'Confirme su Correo'
                      )
                    : viewMode === 'complete_profile'
                      ? tr(
                          'Complete seu Perfil',
                          'Complete Your Profile',
                          'Complete su Perfil'
                        )
                      : viewMode === 'register'
                        ? tr('Criar Conta', 'Create Account', 'Crear Cuenta')
                        : tr(
                            'Acessar o UltrAI Med',
                            'Sign in to UltrAI Med',
                            'Acceder a UltrAI Med'
                          )}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {viewMode === 'payment'
                  ? tr(
                      'Acesso completo a laudos com IA, medidas, calculadoras e copiloto clínico.',
                      'Full access to AI reporting, measurements, calculators, and clinical copilot.',
                      'Acceso completo a informes con IA, medidas, calculadoras y copiloto clínico.'
                    )
                  : viewMode === 'verify_email'
                    ? tr(
                        'Etapa de segurança para liberar seus 7 dias grátis e proteger seu acesso.',
                        'Security step to unlock your 7-day free trial and protect your account.',
                        'Paso de seguridad para activar sus 7 días gratis y proteger su cuenta.'
                      )
                    : tr(
                        'Teste por 7 dias grátis para médicos e acadêmicos de medicina.',
                        '7-day free trial included for physicians and medical students.',
                        'Prueba de 7 días gratis para médicos y estudiantes de medicina.'
                      )}
              </p>

              {/* Mode switcher between Login & Register */}
              {(viewMode === 'login' || viewMode === 'register') && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('login');
                      setRegError(null);
                    }}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                      viewMode === 'login'
                        ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-cyan-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tr('Entrar', 'Sign In', 'Iniciar Sesión')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('register');
                      setLoginError(null);
                      setLoginNotice(null);
                      setExpiredAccount(null);
                    }}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                      viewMode === 'register'
                        ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-cyan-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tr('7 Dias Grátis', '7 Days Free', '7 Días Gratis')}
                  </button>
                </div>
              )}
            </div>

            {/* VIEW 1: LOGIN */}
            {viewMode === 'login' && (
              <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr('E-mail', 'Email', 'Correo electrónico')}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="medico@clinica.com"
                      className="w-full text-sm pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {tr('Senha', 'Password', 'Contraseña')}
                    </label>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handlePasswordReset}
                      className="text-[11px] font-semibold text-teal-700 hover:text-teal-600 dark:text-cyan-400 dark:hover:text-cyan-300 disabled:opacity-50"
                    >
                      {tr('Esqueci minha senha', 'Forgot password?', '¿Olvidaste tu contraseña?')}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full text-sm pl-9 pr-10 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      aria-label={tr(
                        'Mostrar ou ocultar senha',
                        'Toggle password visibility',
                        'Mostrar u ocultar contraseña'
                      )}
                    >
                      {showLoginPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {loginNotice && (
                  <div
                    role="status"
                    className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <span className="leading-relaxed">{loginNotice}</span>
                  </div>
                )}

                {loginError && (
                  <div
                    role="alert"
                    className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                      expiredAccount
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                        : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">
                          {expiredAccount
                            ? tr(
                                'Período Grátis Expirado / Assinatura Pendente',
                                'Free Trial Expired / Subscription Required',
                                'Período de Prueba Expirado / Suscripción Requerida'
                              )
                            : tr(
                                'Falha ao entrar',
                                'Unable to Sign In',
                                'Error al iniciar sesión'
                              )}
                        </p>
                        <p className="mt-0.5 leading-relaxed">{loginError}</p>
                      </div>
                    </div>

                    {expiredAccount && (
                      <button
                        type="button"
                        onClick={() => setViewMode('payment')}
                        className="w-full py-2.5 px-3 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-cyan-300" />
                        <span>
                          {tr(
                            'Ver Planos de Assinatura',
                            'View Subscription Plans',
                            'Ver Planes de Suscripción'
                          )}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 px-4 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <span>
                        {tr('Entrar no UltrAI Med', 'Sign In', 'Entrar en UltrAI Med')}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* VIEW 2: REGISTER (7 DAYS FREE) */}
            {viewMode === 'register' && (
              <form onSubmit={handleRegisterSubmit} className="p-6 space-y-3.5">
                <div className="p-3 rounded-xl bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-800/60 flex items-center gap-2.5 text-xs text-teal-900 dark:text-cyan-200">
                  <Sparkles className="w-4 h-4 text-teal-700 dark:text-cyan-400 shrink-0" />
                  <span>
                    {regIsStudent
                      ? tr(
                          'Ganhe 7 dias grátis completos. Seus documentos identificarão seu perfil como Acadêmico(a) de Medicina.',
                          'Enjoy 7 days free. Your reports will display Medical Student status.',
                          'Disfruta de 7 días gratis completos. Tus documentos mostrarán tu perfil como Estudiante de Medicina.'
                        )
                      : tr(
                          'Ganhe 7 dias grátis completos. Seu nome e registro profissional assinam automaticamente seus laudos.',
                          'Enjoy 7 days free. Your name & medical license automatically sign your reports.',
                          'Disfruta de 7 días gratis completos. Tu nombre y registro profesional firman automáticamente tus informes.'
                        )}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {regIsStudent
                      ? tr(
                          'Nome Completo do(a) Acadêmico(a)',
                          'Full Name (Medical Student)',
                          'Nombre Completo del/de la Estudiante'
                        )
                      : tr(
                          'Nome Completo do(a) Médico(a)',
                          'Full Name',
                          'Nombre Completo del/de la Médico/a'
                        )}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      autoCapitalize="words"
                      value={regName}
                      onChange={(e) => setRegName(formatFullNameTitleCase(e.target.value))}
                      placeholder={
                        regIsStudent
                          ? tr('Lucas Mendes', 'Alex Taylor', 'Carlos Rivera')
                          : tr(
                              'Dra. Ana Paula Souza',
                              'Dr. Sarah Jenkins',
                              'Dra. Lucía Mendoza'
                            )
                      }
                      className="w-full text-sm pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                    />
                  </div>
                </div>

                {/* Medical Student checkbox */}
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={regIsStudent}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setRegIsStudent(checked);
                      if (checked) {
                        setRegCrm('');
                      }
                    }}
                    className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-cyan-500"
                  />
                  <div className="text-xs leading-snug">
                    <span className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                      <GraduationCap className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0" />
                      <span>
                        {tr(
                          'Sou Acadêmico(a) de Medicina',
                          'I am a Medical Student',
                          'Soy Estudiante de Medicina'
                        )}
                      </span>
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {tr(
                        'Define o perfil de Acadêmico(a) de Medicina nos laudos gerados.',
                        'Displays Medical Student profile on generated reports.',
                        'Muestra el perfil de Estudiante de Medicina en los informes generados.'
                      )}
                    </span>
                  </div>
                </label>

                {!regIsStudent && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {tr(
                        'Registro Profissional / Licença Médica',
                        'Medical License / Registration ID',
                        'Registro Profesional / Matrícula Médica'
                      )}
                    </label>
                    <div className="relative">
                      <Award className="w-4 h-4 text-teal-700 dark:text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required={!regIsStudent}
                        minLength={3}
                        maxLength={40}
                        value={regCrm}
                        onChange={(e) => setRegCrm(normalizeLicenseId(e.target.value))}
                        placeholder={tr(
                          'Ex.: CRM/SP 123456 ou OM 12345',
                          'e.g. GMC 7654321, NPI 1234567890',
                          'Ej.: Col. 28/12345, MN 123456'
                        )}
                        className="w-full text-sm pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr('E-mail', 'Email', 'Correo electrónico')}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      maxLength={160}
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="medico@clinica.com"
                      className="w-full text-sm pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(
                      'Senha (mín. 6 caracteres)',
                      'Password (min. 6 chars)',
                      'Contraseña (mín. 6 caracteres)'
                    )}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full text-sm pl-9 pr-10 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showRegPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {regError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300"
                  >
                    {regError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 px-4 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-cyan-300" />
                      <span>
                        {tr(
                          'Começar 7 Dias Grátis',
                          'Start 7-Day Free Trial',
                          'Comenzar 7 Días Gratis'
                        )}
                      </span>
                    </>
                  )}
                </button>
              </form>
            )}

            {/* Discreet Plans & Clinic Showcase Strip (Login & Register) */}
            {(viewMode === 'login' || viewMode === 'register') && (
              <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Building2 className="w-4 h-4 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 leading-snug">
                      {tr(
                        'Consultório ou clínica de ultrassonografia?',
                        'Running an ultrasound practice or clinic?',
                        '¿Tienes consultorio o clínica de ecografía?'
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {tr(
                        'UltrAI Med Clínica com recepção, agenda, fila e financeiro a partir de R$ 99,90/mês.',
                        'UltrAI Med Clinic with reception, schedule, queue & finance from R$ 99.90/mo.',
                        'UltrAI Med Clínica con recepción, agenda, fila y finanzas desde R$ 99,90/mes.'
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPlansModalOpen(true)}
                  className="px-3.5 py-2 rounded-lg border border-teal-700/30 dark:border-cyan-500/40 bg-white dark:bg-slate-900 hover:bg-teal-50 dark:hover:bg-slate-800 text-teal-800 dark:text-cyan-300 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors self-start sm:self-center"
                >
                  {tr('Ver planos', 'View plans', 'Ver planes')}
                </button>
              </div>
            )}

            {/* VIEW 3: PENDING EMAIL VERIFICATION */}
            {viewMode === 'verify_email' && (
              <div className="p-6 space-y-4">
                <div className="p-3.5 rounded-xl bg-teal-50/90 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/70 text-xs space-y-1.5 text-teal-900 dark:text-cyan-200">
                  <p className="font-bold flex items-center gap-1.5">
                    <Mail className="w-4 h-4 text-teal-700 dark:text-cyan-400 shrink-0" />
                    <span>
                      {tr(
                        'Link de confirmação enviado',
                        'Verification link sent',
                        'Enlace de verificación enviado'
                      )}
                    </span>
                  </p>
                  <p className="leading-relaxed">
                    {tr(
                      `Enviamos um link para ${pendingVerifyEmail || 'seu e-mail'}. Abra sua caixa de entrada (ou spam), clique no link e depois toque no botão abaixo.`,
                      `We sent a link to ${pendingVerifyEmail || 'your email'}. Open your inbox (or spam), click the link, and then tap the button below.`,
                      `Enviamos un enlace a ${pendingVerifyEmail || 'su correo'}. Abra su bandeja de entrada (o spam), haga clic en el enlace y luego pulse el botón de abajo.`
                    )}
                  </p>
                </div>

                {verifyFeedback && (
                  <div
                    role="status"
                    className={`p-3 rounded-xl border text-xs ${
                      verifyFeedback.type === 'error'
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {verifyFeedback.text}
                  </div>
                )}

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleCheckEmailVerified}
                  className="w-full py-3 px-4 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-cyan-300" />
                      <span>
                        {tr(
                          'Já confirmei o e-mail — Entrar',
                          'I verified my email — Continue',
                          'Ya confirmé el correo — Entrar'
                        )}
                      </span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleResendVerification}
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>
                    {tr(
                      'Reenviar e-mail de confirmação',
                      'Resend verification email',
                      'Reenviar correo de confirmación'
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSwitchAccount}
                  className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 flex items-center justify-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>
                    {tr(
                      'Usar outro e-mail / Voltar ao Login',
                      'Use another email / Back to Sign In',
                      'Usar otro correo / Volver al inicio'
                    )}
                  </span>
                </button>
              </div>
            )}

            {/* VIEW 4: COMPLETE PROFILE (fallback if verified on another device before profile doc existed) */}
            {viewMode === 'complete_profile' && (
              <form onSubmit={handleCompleteProfileSubmit} className="p-6 space-y-3.5">
                <div className="p-3 rounded-xl bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-800/60 text-xs text-teal-900 dark:text-cyan-200">
                  {tr(
                    'E-mail verificado! Confirme seu nome e registro profissional para criar seu perfil e liberar os 7 dias grátis.',
                    'Email verified! Confirm your name and medical license details to unlock your 7-day free trial.',
                    '¡Correo verificado! Confirme su nombre y datos profesionales para activar sus 7 días gratis.'
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {regIsStudent
                      ? tr(
                          'Nome Completo do(a) Acadêmico(a)',
                          'Full Name (Medical Student)',
                          'Nombre Completo del/de la Estudiante'
                        )
                      : tr(
                          'Nome Completo do(a) Médico(a)',
                          'Full Name',
                          'Nombre Completo del/de la Médico/a'
                        )}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      autoCapitalize="words"
                      value={regName}
                      onChange={(e) => setRegName(formatFullNameTitleCase(e.target.value))}
                      className="w-full text-sm pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={regIsStudent}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setRegIsStudent(checked);
                      if (checked) setRegCrm('');
                    }}
                    className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-cyan-500"
                  />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0" />
                    <span>
                      {tr(
                        'Sou Acadêmico(a) de Medicina',
                        'I am a Medical Student',
                        'Soy Estudiante de Medicina'
                      )}
                    </span>
                  </span>
                </label>

                {!regIsStudent && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {tr(
                        'Registro Profissional / Licença Médica',
                        'Medical License / Registration ID',
                        'Registro Profesional / Matrícula Médica'
                      )}
                    </label>
                    <div className="relative">
                      <Award className="w-4 h-4 text-teal-700 dark:text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required={!regIsStudent}
                        minLength={3}
                        maxLength={40}
                        value={regCrm}
                        onChange={(e) => setRegCrm(normalizeLicenseId(e.target.value))}
                        placeholder={tr(
                          'Ex.: CRM/SP 123456 ou OM 12345',
                          'e.g. GMC 7654321, NPI 1234567890',
                          'Ej.: Col. 28/12345, MN 123456'
                        )}
                        className="w-full text-sm pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                      />
                    </div>
                  </div>
                )}

                {regError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300"
                  >
                    {regError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 px-4 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>
                      {tr('Salvar Perfil e Entrar', 'Save Profile & Continue', 'Guardar y Entrar')}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 flex items-center justify-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{tr('Sair', 'Sign Out', 'Salir')}</span>
                </button>
              </form>
            )}

            {/* VIEW 5: STRIPE CREDIT-CARD SUBSCRIPTION & PORTAL MANAGEMENT */}
            {viewMode === 'payment' && (
              <div className="p-6 space-y-4">
                {expiredAccount && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-0.5">
                    <span className="text-[11px] uppercase font-bold text-teal-700 dark:text-cyan-400 block">
                      {tr('Conta Selecionada', 'Selected Account', 'Cuenta Seleccionada')}
                    </span>
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      {expiredAccount.name} (
                      {expiredAccount.isStudent
                        ? tr('Acadêmico(a) de Medicina', 'Medical Student', 'Estudiante de Medicina')
                        : expiredAccount.crm}
                      )
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">{expiredAccount.email}</p>
                  </div>
                )}

                {activeSession ? (() => {
                  const activePricing = getRegionPricingDisplay(effectiveRegion, lang);
                  const activeMonth1 = activeSession.month1Display || activePricing.monthlyDisplay;
                  const activeMonthly = activeSession.monthlyDisplay || activePricing.monthlyDisplay;
                  const isLegacyStepPlan =
                    Boolean(activeSession.month1Display && activeSession.monthlyDisplay) &&
                    activeSession.month1Display !== activeSession.monthlyDisplay;
                  const canShowTrialCancelSurvey =
                    activeSession.subscriptionStatus === 'trial' && !activeSession.cancelAtPeriodEnd;

                  return (
                  /* SUBSCRIPTION ACTIVE / TRIALING: MANAGE OR CANCEL */
                  <div className="space-y-3.5">
                    <div className="p-4 rounded-xl border border-teal-200 dark:border-cyan-800/60 bg-teal-50/70 dark:bg-teal-950/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wide text-teal-800 dark:text-cyan-300">
                          {activeSession.planTier === 'pro'
                            ? tr(
                                'UltrAI Med Pro · 1 Celular + 1 PC',
                                'UltrAI Med Pro · 1 Mobile + 1 PC',
                                'UltrAI Med Pro · 1 Celular + 1 PC'
                              )
                            : activeSession.subscriptionStatus === 'trial'
                              ? tr('Teste Grátis Ativo', 'Free Trial Active', 'Prueba Gratis Activa')
                              : activeSession.billingPhase === 'month1_activation' && isLegacyStepPlan
                                ? tr('Assinatura Ativa · 1º Mês', 'Active Subscription · Month 1', 'Suscripción Activa · 1er Mes')
                                : tr('Assinatura Mensal Ativa', 'Monthly Subscription Active', 'Suscripción Mensual Activa')}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-white dark:bg-slate-800 text-teal-800 dark:text-cyan-300 border border-teal-200 dark:border-slate-700">
                          {activeSession.daysRemaining}{' '}
                          {tr('dia(s)', 'day(s)', 'día(s)')}
                        </span>
                      </div>

                      {(activeSession.trialExtensionUsed || activeSession.firstMonthDiscountApplied) && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {activeSession.trialExtensionUsed && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              {tr('+3 dias grátis aplicados', '+3 extra free days active', '+3 días gratis aplicados')}
                            </span>
                          )}
                          {activeSession.firstMonthDiscountApplied && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              {!activeSession.currency || activeSession.currency === 'brl'
                                ? tr('1º mês por R$ 29,90 ativo', '1st month R$ 29.90 active', '1er mes R$ 29,90 activo')
                                : tr('40% OFF no 1º mês ativo', '40% OFF 1st month active', '40% OFF 1er mes activo')}
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {activeSession.cancelAtPeriodEnd
                          ? tr(
                              'Cancelamento já agendado: seu acesso continua liberado até o fim do período atual, sem novas cobranças.',
                              'Cancellation scheduled: your access remains active until the end of the current period with no further charges.',
                              'Cancelación programada: su acceso sigue activo hasta el fin del período actual, sin nuevos cobros.'
                            )
                          : activeSession.subscriptionStatus === 'trial'
                            ? isLegacyStepPlan
                              ? tr(
                                  `Seu plano promocional está garantido: após o teste grátis, a cobrança do 1º mês será ${activeMonth1} e a partir do 2º mês passa para ${activeMonthly}/mês. Cancele abaixo se não quiser continuar.`,
                                  `Your grandfathered plan is locked in: Month 1 is ${activeMonth1}, then ${activeMonthly}/mo from Month 2 onward. Cancel below if you do not wish to continue.`,
                                  `Tu plan promocional está garantizado: el 1er mes es ${activeMonth1} y desde el 2º mes pasa a ${activeMonthly}/mes. Cancela abajo si no deseas continuar.`
                                )
                              : tr(
                                  `Durante os 7 dias grátis você conta com até 5 laudos/dia e 20 mensagens no chat/dia. Ao término do 7º dia, sua assinatura mensal continua por ${activeMonthly}/mês com cota completa. Cancele com 1 clique abaixo antes do término se não quiser continuar.`,
                                  `During your 7-day free trial you have up to 5 reports/day and 20 chat messages/day. At the end of day 7, your monthly plan continues at ${activeMonthly}/mo with full quota. Cancel in 1 click below before the trial ends if you do not wish to continue.`,
                                  `Durante tus 7 días gratis cuentas con hasta 5 informes/día y 20 mensajes en el chat/día. Al finalizar el 7º día, tu plan mensual continúa por ${activeMonthly}/mes con cuota completa. Cancela en 1 clic abajo antes de que termine si no deseas continuar.`
                                )
                            : activeSession.billingPhase === 'month1_activation' && isLegacyStepPlan
                              ? tr(
                                  `Seu plano original foi mantido: você está no 1º mês (${activeMonth1}) e a partir do 2º mês a renovação automática passa para ${activeMonthly}/mês.`,
                                  `Your original plan is preserved: you are in Month 1 (${activeMonth1}) and renewal shifts to ${activeMonthly}/mo from Month 2 onward.`,
                                  `Tu plan original se mantiene: estás en el 1er mes (${activeMonth1}) y desde el 2º mes la renovación pasa a ${activeMonthly}/mes.`
                                )
                              : tr(
                                  `Renovação automática mensal ativa no valor de ${activeMonthly}/mês com cota completa liberada.`,
                                  `Automatic monthly renewal active at ${activeMonthly}/mo with full quota unlocked.`,
                                  `Renovación automática mensual activa de ${activeMonthly}/mes con cuota completa habilitada.`
                                )}
                      </p>

                      {activeSession.currentPeriodEnd && (
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                          <CalendarClock className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0" />
                          <span>
                            {tr('Próxima data de ciclo:', 'Current cycle ends:', 'Fin del ciclo actual:')}{' '}
                            {new Date(activeSession.currentPeriodEnd).toLocaleDateString(
                              lang === 'en' ? 'en-US' : lang === 'es' ? 'es-ES' : 'pt-BR'
                            )}
                          </span>
                        </div>
                      )}
                    </div>

                    {paymentFeedback && (
                      <div
                        role="status"
                        className={`p-3 rounded-xl border text-xs ${
                          paymentFeedback.type === 'error'
                            ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300'
                            : paymentFeedback.type === 'success'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                              : 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800 text-teal-900 dark:text-cyan-200'
                        }`}
                      >
                        {paymentFeedback.text}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isBillingActionLoading}
                      onClick={handleOpenStripePortal}
                      className="w-full py-3 px-4 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-60"
                    >
                      {isBillingActionLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          <CreditCard className="w-4 h-4 text-cyan-300" />
                          <span>
                            {canShowTrialCancelSurvey
                              ? tr(
                                  'Gerenciar Cartão e Faturas (Stripe)',
                                  'Manage Card & Invoices (Stripe)',
                                  'Gestionar Tarjeta y Facturas (Stripe)'
                                )
                              : tr(
                                  'Gerenciar / Cancelar Assinatura',
                                  'Manage / Cancel Subscription',
                                  'Gestionar / Cancelar Suscripción'
                                )}
                          </span>
                        </>
                      )}
                    </button>

                    {canShowTrialCancelSurvey && (
                      <button
                        type="button"
                        disabled={isBillingActionLoading}
                        onClick={() => setIsTrialCancelModalOpen(true)}
                        className="w-full py-2.5 px-4 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 hover:bg-rose-100/80 dark:bg-rose-950/30 dark:hover:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-semibold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                      >
                        <span>
                          {tr(
                            'Cancelar Teste Grátis',
                            'Cancel Free Trial',
                            'Cancelar Prueba Gratis'
                          )}
                        </span>
                      </button>
                    )}

                    {portalUrl && (
                      <div className="space-y-2 p-3 rounded-xl border border-teal-300 dark:border-cyan-700 bg-teal-50/70 dark:bg-teal-950/30">
                        <a
                          href={portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <span>
                            {tr(
                              'Abrir Portal Seguro da Stripe',
                              'Open Stripe Customer Portal',
                              'Abrir Portal de Clientes Stripe'
                            )}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          disabled={isBillingActionLoading}
                          onClick={handleConfirmOrRefreshBilling}
                          className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>
                            {tr(
                              'Já atualizei na Stripe — Atualizar status',
                              'I updated on Stripe — Refresh status',
                              'Ya actualicé en Stripe — Actualizar estado'
                            )}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                  );
                })() : (() => {
                  const checkoutPricing = getRegionPricingDisplay(effectiveRegion, lang);

                  return (
                  /* NO ACTIVE SUBSCRIPTION YET: AUTOMATIC REGION CARD TRIAL CHECKOUT */
                  <div className="space-y-3.5">

                    <div className="p-4 rounded-xl border border-teal-700/60 dark:border-cyan-500/60 bg-teal-50/70 dark:bg-teal-950/40 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {billingStatus?.eligibleForTrial === false
                            ? tr(
                                'Assinatura Mensal UltrAI Med',
                                'UltrAI Med Monthly Plan',
                                'Suscripción Mensual UltrAI Med'
                              )
                            : tr(
                                'Teste Grátis de 7 Dias no Cartão',
                                '7-Day Free Card Trial',
                                'Prueba Gratis de 7 Días con Tarjeta'
                              )}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 shrink-0">
                          {billingStatus?.eligibleForTrial === false
                            ? `${checkoutPricing.monthlyDisplay}/${tr('mês', 'mo', 'mes')}`
                            : tr(
                                `${checkoutPricing.zeroDisplay} hoje`,
                                `${checkoutPricing.zeroDisplay} today`,
                                `${checkoutPricing.zeroDisplay} hoy`
                              )}
                        </span>
                      </div>

                      {billingStatus?.eligibleForTrial !== false ? (
                        <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                          <li className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                            <span>
                              <strong>{tr('Dias 1 a 7:', 'Days 1–7:', 'Días 1–7:')}</strong>{' '}
                              {tr(
                                `${checkoutPricing.zeroDisplay} hoje — acesso imediato (até 5 laudos/dia e 20 mensagens no chat/dia).`,
                                `${checkoutPricing.zeroDisplay} today — instant access (up to 5 reports/day and 20 chat messages/day).`,
                                `${checkoutPricing.zeroDisplay} hoy — acceso inmediato (hasta 5 informes/día y 20 mensajes en el chat/día).`
                              )}
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                            <span>
                              <strong>{tr('Após o 7º dia:', 'After Day 7:', 'Después del 7º día:')}</strong>{' '}
                              {tr(
                                `assinatura mensal fixa de ${checkoutPricing.monthlyDisplay}/mês com cota completa liberada automaticamente.`,
                                `flat monthly plan at ${checkoutPricing.monthlyDisplay}/mo with full quota unlocked automatically.`,
                                `plan mensual fijo de ${checkoutPricing.monthlyDisplay}/mes con cuota completa liberada automáticamente.`
                              )}
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                            <span>
                              <strong>{tr('Risco zero:', 'Zero risk:', 'Riesgo cero:')}</strong>{' '}
                              {tr(
                                'o cartão apenas valida seu acesso profissional. Cancele em 1 clique antes do 7º dia e nada será cobrado.',
                                'your card only validates your medical access. Cancel in 1 click before day 7 and pay nothing.',
                                'la tarjeta solo valida tu acceso profesional. Cancela en 1 clic antes del 7º día y no se cobrará nada.'
                              )}
                            </span>
                          </li>
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {tr(
                            `Ative imediatamente sua assinatura mensal fixa de ${checkoutPricing.monthlyDisplay}/mês com acesso completo a laudos, calculadoras e chat especialista. Cancele quando quiser.`,
                            `Activate your flat monthly subscription at ${checkoutPricing.monthlyDisplay}/mo for full access to AI reports, calculators, and specialist chat. Cancel anytime.`,
                            `Activa de inmediato tu suscripción mensual fija de ${checkoutPricing.monthlyDisplay}/mes con acceso completo a informes, calculadoras y chat especialista. Cancela cuando quieras.`
                          )}
                        </p>
                      )}
                    </div>

                    <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center gap-2.5 text-xs">
                      <CreditCard className="w-4 h-4 text-teal-700 dark:text-cyan-400 shrink-0" />
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-100">
                          {billingStatus?.eligibleForTrial === false
                            ? tr(
                                'Cartão de Crédito Protegido pela Stripe',
                                'Credit Card Protected by Stripe',
                                'Tarjeta de Crédito Protegida por Stripe'
                              )
                            : tr(
                                `Cartão de Crédito Protegido pela Stripe (${checkoutPricing.zeroDisplay} hoje)`,
                                `Credit Card Protected by Stripe (${checkoutPricing.zeroDisplay} today)`,
                                `Tarjeta de Crédito Protegida por Stripe (${checkoutPricing.zeroDisplay} hoy)`
                              )}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {tr(
                            'Dados criptografados na Stripe e cancelamento em 1 clique direto no aplicativo.',
                            'Encrypted by Stripe with 1-click cancellation right inside the app.',
                            'Datos encriptados en Stripe y cancelación en 1 clic desde la app.'
                          )}
                        </p>
                      </div>
                    </div>

                    {paymentFeedback && (
                      <div
                        role="status"
                        className={`p-3 rounded-xl border text-xs ${
                          paymentFeedback.type === 'error'
                            ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300'
                            : 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800 text-teal-900 dark:text-cyan-200'
                        }`}
                      >
                        {paymentFeedback.text}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isBillingActionLoading}
                      onClick={handleStartStripeCheckout}
                      className="w-full py-3 px-4 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-60"
                    >
                      {isBillingActionLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4 text-cyan-300" />
                          <span>
                            {billingStatus?.eligibleForTrial === false
                              ? tr(
                                  `Ativar Assinatura (${checkoutPricing.monthlyDisplay}/mês)`,
                                  `Activate Plan (${checkoutPricing.monthlyDisplay}/mo)`,
                                  `Activar Plan (${checkoutPricing.monthlyDisplay}/mes)`
                                )
                              : tr(
                                  'Cadastrar Cartão e Liberar 7 Dias Grátis',
                                  'Add Card & Start 7-Day Free Trial',
                                  'Registrar Tarjeta y Activar 7 Días Gratis'
                                )}
                          </span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    {checkoutUrl && (
                      <div className="space-y-2 p-3 rounded-xl border border-teal-300 dark:border-cyan-700 bg-teal-50/70 dark:bg-teal-950/30">
                        <a
                          href={checkoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <span>
                            {tr(
                              'Abrir Checkout Seguro da Stripe',
                              'Open Stripe Secure Checkout',
                              'Abrir Stripe Checkout Seguro'
                            )}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          disabled={isBillingActionLoading}
                          onClick={handleConfirmOrRefreshBilling}
                          className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400" />
                          <span>
                            {tr(
                              'Já concluí na Stripe — Liberar Acesso',
                              'I completed checkout — Unlock Access',
                              'Ya completé en Stripe — Habilitar Acceso'
                            )}
                          </span>
                        </button>
                      </div>
                    )}

                    {!checkoutUrl && (
                      <button
                        type="button"
                        disabled={isBillingActionLoading}
                        onClick={handleConfirmOrRefreshBilling}
                        className="w-full py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>
                          {tr(
                            'Já cadastrei o cartão — Verificar acesso',
                            'Already added card — Verify access',
                            'Ya registré la tarjeta — Verificar acceso'
                          )}
                        </span>
                      </button>
                    )}
                  </div>
                  );
                })()}

                {/* Plans Overview Strip (Individual & Clinic Upgrade Path) */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                      <Building2 className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0" />
                      <span>
                        {tr(
                          'Todos os Planos UltrAI Med',
                          'All UltrAI Med Plans',
                          'Todos los Planes UltrAI Med'
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsPlansModalOpen(true)}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-800 dark:text-cyan-400 dark:hover:text-cyan-300 hover:underline whitespace-nowrap"
                    >
                      {tr('Comparar planos', 'Compare plans', 'Comparar planes')}
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-xs">
                    <div className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          UltrAI Med
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                          1 médico · celular
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                        R$ 49,90/mês
                      </span>
                    </div>
                    <div className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          UltrAI Med Pro
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                          1 médico · celular + computador
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                        R$ 59,90/mês
                      </span>
                    </div>
                    <div className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          Clínica Solo
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                          1 médico · 1 recepção · 1 gestor
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-teal-800 dark:text-cyan-300 shrink-0">
                        R$ 99,90/mês
                      </span>
                    </div>
                    <div className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          Clínica Equipe
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                          Até 3 médicos · até 3 recepções · 1 gestor
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-teal-800 dark:text-cyan-300 shrink-0">
                        R$ 199,90/mês
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (onCancelUpgrade && existingSession) {
                      onCancelUpgrade();
                    } else {
                      void handleSwitchAccount();
                    }
                  }}
                  className="w-full py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 rounded-xl"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>
                    {existingSession && onCancelUpgrade
                      ? tr('Voltar para o App', 'Back to Workstation', 'Volver a la Estación')
                      : tr('Sair / Entrar com outra conta', 'Sign out / Switch account', 'Salir / Cambiar cuenta')}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
      <SupportFooter variant="auth" />
      <PlansShowcaseModal
        isOpen={isPlansModalOpen}
        onClose={() => setIsPlansModalOpen(false)}
        isAuthenticated={Boolean(activeSession)}
        onSelectIndividualTrial={() => {
          if (activeSession) {
            setViewMode('payment');
          } else {
            setViewMode('register');
          }
        }}
      />
      {activeSession && (
        <TrialCancellationSurveyModal
          isOpen={isTrialCancelModalOpen}
          session={activeSession}
          previewMode={previewMode}
          onClose={() => setIsTrialCancelModalOpen(false)}
          onSessionUpdated={(updatedSession, bannerMessage) => {
            setActiveSession(updatedSession);
            setPaymentFeedback({ type: 'success', text: bannerMessage });
            if (!previewMode) {
              onAuthenticated(updatedSession);
            }
          }}
        />
      )}
    </div>
  );
};
