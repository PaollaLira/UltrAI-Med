import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CreditCard,
  ExternalLink,
  Eye,
  Inbox,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { AuthAndPaywallScreen } from '../auth/AuthAndPaywallScreen';
import {
  AuthSession,
  ExpiredAccountPreview,
  TrialCancelOutcome,
  TrialCancelReason,
} from '../../types/auth';
import {
  TrialCancellationFeedbackRecord,
  isOwnerAdminEmail,
  listTrialCancellationFeedback,
} from '../../services/trialFeedbackService';

type PreviewTab =
  | 'new_user_paywall'
  | 'active_trial_panel'
  | 'stripe_checkout'
  | 'cancel_feedback_inbox';

const DEMO_NEW_ACCOUNT: ExpiredAccountPreview = {
  id: 'preview-new-user',
  name: 'Dra. Ana Paula Costa',
  crm: 'CRM-SP 142890',
  isStudent: false,
  email: 'exemplo.medico@clinica.com',
  billingStatus: {
    stripeConfigured: true,
    hasAccess: false,
    subscriptionStatus: 'expired',
    daysRemaining: 0,
    eligibleForTrial: true,
    cancelAtPeriodEnd: false,
    billingPhase: 'none',
    region: 'br',
    currency: 'brl',
    month1Display: 'R$ 49,90',
    monthlyDisplay: 'R$ 49,90',
  },
};

const createDemoActiveTrialSession = (): AuthSession => ({
  accountId: 'preview-trial-user',
  name: 'Dra. Ana Paula Costa',
  email: 'exemplo.medico@clinica.com',
  crm: 'CRM-SP 142890',
  isStudent: false,
  subscriptionStatus: 'trial',
  daysRemaining: 7,
  billingPhase: 'trial',
  cancelAtPeriodEnd: false,
  currentPeriodEnd: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  region: 'br',
  currency: 'brl',
  month1Display: 'R$ 49,90',
  monthlyDisplay: 'R$ 49,90',
  trialExtensionUsed: false,
  firstMonthDiscountApplied: false,
});

const REASON_LABELS_PT: Record<TrialCancelReason, string> = {
  no_time_to_test: 'Ainda não tive tempo de testar nos meus exames',
  price_too_high: 'O valor mensal ficou alto para mim',
  missing_feature: 'Faltou algum exame ou recurso que eu precisava',
  ai_quality: 'Os laudos gerados não atenderam minhas expectativas',
  prefer_current_flow: 'Prefiro continuar no meu fluxo atual',
  other: 'Outro motivo',
  skipped: 'Pulou a pesquisa e cancelou direto',
};

const OUTCOME_BADGE_PT: Record<
  TrialCancelOutcome,
  { label: string; className: string }
> = {
  accepted_extension_3d: {
    label: 'Retido · +3 dias grátis',
    className:
      'bg-emerald-950/70 text-emerald-300 border border-emerald-700/70',
  },
  accepted_discount_2990: {
    label: 'Retido · 1º mês R$ 29,90',
    className:
      'bg-cyan-950/70 text-cyan-300 border border-cyan-700/70',
  },
  canceled: {
    label: 'Cancelamento confirmado',
    className:
      'bg-rose-950/60 text-rose-300 border border-rose-800/70',
  },
};

const STRIPE_SUBMIT_COPY_PT =
  '🔒 R$ 0,00 hoje — seus 7 dias grátis começam agora! O cartão serve apenas para validar seu acesso profissional e evitar cadastros duplicados. Teste sem compromisso: se não quiser continuar, cancele com 1 clique antes do 7º dia e nada será cobrado. Após os 7 dias: R$ 49,90/mês.';

const STRIPE_AFTER_SUBMIT_COPY_PT =
  '✨ 7 dias grátis com proteção Stripe! Nada é cobrado hoje e você mantém controle total para cancelar a qualquer momento dentro do aplicativo.';

const STRIPE_PRODUCT_DESC_PT =
  '7 dias grátis para testar na prática (R$ 0,00 hoje). Laudos de ultrassonografia com IA por foto ou texto, calculadoras e chat especialista. Após os 7 dias: R$ 49,90/mês. Cancele com 1 clique quando quiser.';

export const CheckoutPreviewPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PreviewTab>('active_trial_panel');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(auth.currentUser);
  const [demoTrialSession, setDemoTrialSession] = useState<AuthSession>(() =>
    createDemoActiveTrialSession()
  );
  const [demoResetCounter, setDemoResetCounter] = useState<number>(0);

  // Stripe real preview state
  const [isLoadingStripe, setIsLoadingStripe] = useState<boolean>(false);
  const [stripeUrl, setStripeUrl] = useState<string | null>(null);
  const [stripeError, setStripeError] = useState<string | null>(null);

  // Owner feedback inbox state
  const [feedbackItems, setFeedbackItems] = useState<TrialCancellationFeedbackRecord[]>([]);
  const [isLoadingFeedback, setIsLoadingFeedback] = useState<boolean>(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const isVerifiedOwner = Boolean(
    firebaseUser && firebaseUser.emailVerified && isOwnerAdminEmail(firebaseUser.email)
  );

  const loadFeedbackInbox = useCallback(async () => {
    if (!isVerifiedOwner) return;
    setIsLoadingFeedback(true);
    setFeedbackError(null);
    try {
      const items = await listTrialCancellationFeedback(100);
      setFeedbackItems(items);
    } catch {
      setFeedbackError(
        'Não foi possível carregar as respostas agora. Verifique se está logada com sua conta principal verificada e tente novamente.'
      );
    } finally {
      setIsLoadingFeedback(false);
    }
  }, [isVerifiedOwner]);

  useEffect(() => {
    if (activeTab === 'cancel_feedback_inbox' && isVerifiedOwner) {
      void loadFeedbackInbox();
    }
  }, [activeTab, isVerifiedOwner, loadFeedbackInbox]);

  const handleGenerateRealStripePreview = async () => {
    setIsLoadingStripe(true);
    setStripeError(null);
    setStripeUrl(null);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error(
          'Faça login normalmente no UltrAI Med (com o seu e-mail principal) em outra aba e clique novamente aqui para abrir a prévia real da Stripe.'
        );
      }
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/billing/preview-checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ region: 'br', language: 'pt' }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Não foi possível gerar a prévia da Stripe.');
      }
      setStripeUrl(data.url);
    } catch (err) {
      setStripeError(
        err instanceof Error ? err.message : 'Erro ao abrir a prévia real da Stripe.'
      );
    } finally {
      setIsLoadingStripe(false);
    }
  };

  const totalFeedback = feedbackItems.length;
  const savedCount = feedbackItems.filter((item) => item.outcome !== 'canceled').length;
  const canceledCount = totalFeedback - savedCount;
  const ratedItems = feedbackItems.filter((item) => item.rating > 0);
  const averageRating =
    ratedItems.length > 0
      ? (ratedItems.reduce((acc, item) => acc + item.rating, 0) / ratedItems.length).toFixed(1)
      : null;

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 font-sans">
      {/* Top Preview Control Bar */}
      <div className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/95 backdrop-blur px-4 py-3">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <a
              href="/"
              className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
              title="Voltar para o UltrAI Med"
            >
              <ArrowLeft className="w-4 h-4" />
            </a>
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300 uppercase tracking-wide">
                <Eye className="w-3.5 h-3.5" />
                <span>Prévia Visual · 7 Dias Grátis, Pesquisa &amp; Stripe</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Visualize e teste o fluxo completo sem criar outro e-mail ou alterar assinaturas reais.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('new_user_paywall')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'new_user_paywall'
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
              }`}
            >
              1. Tela do App (Novo Usuário)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('active_trial_panel')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'active_trial_panel'
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
              }`}
            >
              2. Painel 7 Dias + Pesquisa
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stripe_checkout')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'stripe_checkout'
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
              }`}
            >
              3. Página da Stripe
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cancel_feedback_inbox')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                activeTab === 'cancel_feedback_inbox'
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
              }`}
            >
              <Inbox className="w-3.5 h-3.5" />
              <span>4. Respostas da Pesquisa</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tab 1: Exact Live Paywall Screen (New User) */}
      {activeTab === 'new_user_paywall' && (
        <AuthAndPaywallScreen
          isDarkMode={isDarkMode}
          onToggleDarkMode={() => setIsDarkMode((prev) => !prev)}
          onAuthenticated={() => {}}
          initialMode="payment"
          initialExpiredAccount={DEMO_NEW_ACCOUNT}
          initialPaymentNotice="E-mail confirmado! Cadastre seu cartão de crédito na Stripe para liberar os 7 dias grátis (R$ 0,00 hoje)."
        />
      )}

      {/* Tab 2: Exact Live Active Trial Management Panel + Interactive Survey Preview */}
      {activeTab === 'active_trial_panel' && (
        <div>
          <div className="max-w-md mx-auto px-4 pt-4">
            <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-300">
                Toque em <strong className="text-rose-300">Cancelar Teste Grátis</strong> abaixo para testar a pesquisa, os <strong>+3 dias</strong> e o <strong>1º mês por R$ 29,90</strong>.
              </span>
              <button
                type="button"
                onClick={() => {
                  setDemoTrialSession(createDemoActiveTrialSession());
                  setDemoResetCounter((c) => c + 1);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-semibold text-[11px] flex items-center gap-1 shrink-0 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reiniciar simulação</span>
              </button>
            </div>
          </div>
          <AuthAndPaywallScreen
            key={demoResetCounter}
            isDarkMode={isDarkMode}
            onToggleDarkMode={() => setIsDarkMode((prev) => !prev)}
            onAuthenticated={() => {}}
            initialMode="payment"
            existingSession={demoTrialSession}
            previewMode
          />
        </div>
      )}

      {/* Tab 3: Stripe Checkout Preview + Live Real Stripe Preview Button */}
      {activeTab === 'stripe_checkout' && (
        <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
          {/* Action bar to open REAL live Stripe Checkout page */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-cyan-300 text-xs font-bold uppercase tracking-wide">
                  <Sparkles className="w-4 h-4" />
                  <span>Abrir a Página Real da Stripe (sem cobrar nada)</span>
                </div>
                <p className="text-xs text-slate-300">
                  {firebaseUser
                    ? `Conectada como ${firebaseUser.email}. Gere um link real de prévia na Stripe para ver exatamente como o cliente visualiza o checkout.`
                    : 'Entre na sua conta principal em "/" primeiro para liberar o botão da página real da Stripe (ou confira a simulação fiel logo abaixo).'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateRealStripePreview()}
                disabled={isLoadingStripe}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-500 hover:to-cyan-500 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 shrink-0 transition-all"
              >
                {isLoadingStripe ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CreditCard className="w-4 h-4" />
                )}
                <span>Gerar Prévia Real da Stripe</span>
              </button>
            </div>

            {stripeError && (
              <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800 text-xs text-rose-200">
                {stripeError}
              </div>
            )}

            {stripeUrl && (
              <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs text-emerald-200 font-medium">
                  Link real da Stripe gerado! Abra para visualizar a página exata (não precisa preencher cartão):
                </span>
                <a
                  href={stripeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                >
                  <span>Abrir Página Real da Stripe</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>

          {/* Faithful Visual Simulation of Stripe Checkout */}
          <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white text-slate-900 shadow-2xl grid grid-cols-1 md:grid-cols-2">
            {/* Left column: Summary */}
            <div className="p-6 sm:p-8 bg-slate-50 border-b md:border-b-0 md:border-r border-slate-200 space-y-5">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-teal-800 text-white flex items-center justify-center text-xs font-bold">
                  U
                </div>
                <span className="text-sm font-bold text-slate-900">UltrAI Med</span>
                <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                  Prévia Visual
                </span>
              </div>

              <div className="space-y-1">
                <p className="text-xs text-slate-500 font-medium">Assinar UltrAI Med — Assinatura Mensal</p>
                <p className="text-3xl font-extrabold text-slate-900">7 dias grátis</p>
                <p className="text-xs text-slate-500">Depois R$ 49,90 por mês</p>
              </div>

              <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">UltrAI Med — Assinatura Mensal</p>
                    <p className="text-[11px] text-slate-500 leading-relaxed mt-1">
                      {STRIPE_PRODUCT_DESC_PT}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-slate-900 shrink-0">Grátis</span>
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-slate-900">
                  <span>Total devido hoje</span>
                  <span>R$ 0,00</span>
                </div>
              </div>
            </div>

            {/* Right column: Card form + Custom Text */}
            <div className="p-6 sm:p-8 space-y-4">
              <p className="text-sm font-bold text-slate-900">Informações de pagamento</p>

              <div className="space-y-2.5 opacity-70 pointer-events-none select-none">
                <div className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-400">
                  1234 1234 1234 1234 &nbsp;&nbsp; MM/AA &nbsp;&nbsp; CVC
                </div>
                <div className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-400">
                  Nome do titular no cartão
                </div>
              </div>

              {/* Exact custom_text.submit rendered by Stripe right above button */}
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 leading-relaxed">
                <span className="text-[10px] font-bold uppercase tracking-wide text-teal-700 block mb-1">
                  Frase acima do botão (custom_text.submit):
                </span>
                {STRIPE_SUBMIT_COPY_PT}
              </div>

              <div className="w-full py-3 rounded-lg bg-[#0074d4] text-white text-sm font-bold text-center flex items-center justify-center gap-2">
                <Lock className="w-3.5 h-3.5" />
                <span>Iniciar avaliação</span>
              </div>

              {/* Exact custom_text.after_submit rendered by Stripe below button */}
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                <span className="text-[10px] font-bold uppercase tracking-wide text-teal-700 block mb-1">
                  Frase abaixo do botão (custom_text.after_submit):
                </span>
                {STRIPE_AFTER_SUBMIT_COPY_PT}
              </div>

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 pt-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Powered by Stripe</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Private Owner Inbox for Trial Cancellation Survey Responses */}
      {activeTab === 'cancel_feedback_inbox' && (
        <div className="max-w-4xl mx-auto px-4 py-8 space-y-5">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-cyan-300 text-xs font-bold uppercase tracking-wide">
                  <Inbox className="w-4 h-4" />
                  <span>Respostas da Pesquisa de Saída (Teste 7 Dias)</span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Acesso restrito ao e-mail administrador. Todas as respostas ficam salvas automaticamente no banco de dados.
                </p>
              </div>
              {isVerifiedOwner && (
                <button
                  type="button"
                  disabled={isLoadingFeedback}
                  onClick={() => void loadFeedbackInbox()}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 flex items-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingFeedback ? 'animate-spin' : ''}`} />
                  <span>Atualizar</span>
                </button>
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-start gap-2.5 text-xs text-slate-300">
              <Mail className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <span>
                <strong>Alertas no seu e-mail (paollalira@outlook.com):</strong> para também receber cada resposta direto na sua caixa de entrada, basta adicionar sua chave gratuita <code className="text-cyan-300">RESEND_API_KEY</code> em <em>Settings &gt; Secrets</em>.
              </span>
            </div>
          </div>

          {!isVerifiedOwner ? (
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-8 text-center space-y-2">
              <Lock className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-slate-200">
                Área privada da administradora
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Faça login no UltrAI Med em <a href="/" className="text-cyan-400 underline">/</a> com sua conta principal verificada (<span className="text-slate-200">paollalira.tech@gmail.com</span>) para visualizar as respostas da pesquisa de cancelamento.
              </p>
            </div>
          ) : (
            <>
              {/* Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
                  <p className="text-[11px] text-slate-400 font-semibold uppercase">Respostas</p>
                  <p className="text-2xl font-bold text-white mt-1">{totalFeedback}</p>
                </div>
                <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
                  <p className="text-[11px] text-emerald-400 font-semibold uppercase">Retidos (+3d / R$ 29,90)</p>
                  <p className="text-2xl font-bold text-emerald-300 mt-1">{savedCount}</p>
                </div>
                <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
                  <p className="text-[11px] text-rose-400 font-semibold uppercase">Cancelamentos</p>
                  <p className="text-2xl font-bold text-rose-300 mt-1">{canceledCount}</p>
                </div>
                <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
                  <p className="text-[11px] text-amber-400 font-semibold uppercase">Nota Média</p>
                  <p className="text-2xl font-bold text-amber-300 mt-1">
                    {averageRating ? `${averageRating} / 5` : '—'}
                  </p>
                </div>
              </div>

              {feedbackError && (
                <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-800 text-xs text-rose-200">
                  {feedbackError}
                </div>
              )}

              {isLoadingFeedback ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                  <span>Carregando respostas...</span>
                </div>
              ) : feedbackItems.length === 0 ? (
                <div className="rounded-2xl bg-slate-900 border border-slate-800 p-8 text-center space-y-1.5">
                  <Inbox className="w-7 h-7 text-slate-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-300">
                    Nenhuma resposta registrada ainda
                  </p>
                  <p className="text-xs text-slate-500">
                    Quando um usuário solicitar cancelamento durante o teste grátis de 7 dias, a resposta aparecerá aqui imediatamente.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {feedbackItems.map((item) => {
                    const badge = OUTCOME_BADGE_PT[item.outcome] || OUTCOME_BADGE_PT.canceled;
                    const reasonLabel = REASON_LABELS_PT[item.reason] || item.reason;
                    return (
                      <div
                        key={item.feedbackId}
                        className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-slate-100">{item.name}</p>
                            <p className="text-xs text-slate-400">
                              {item.email} · {item.daysRemaining} dia(s) restante(s) no teste
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${badge.className}`}>
                              {badge.label}
                            </span>
                            {item.createdAt && (
                              <span className="text-[11px] text-slate-500">
                                {item.createdAt.toLocaleString('pt-BR', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span className="text-slate-300">
                            <strong className="text-slate-400">Motivo:</strong> {reasonLabel}
                          </span>
                          {item.rating > 0 && (
                            <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                              {item.rating}/5
                            </span>
                          )}
                        </div>

                        {item.comment && (
                          <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap">
                            {item.comment}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default CheckoutPreviewPage;
