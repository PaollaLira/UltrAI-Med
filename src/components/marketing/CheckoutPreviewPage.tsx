import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CreditCard,
  ExternalLink,
  Eye,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { AuthAndPaywallScreen } from '../auth/AuthAndPaywallScreen';
import { AuthSession, ExpiredAccountPreview } from '../../types/auth';

type PreviewTab = 'new_user_paywall' | 'active_trial_panel' | 'stripe_checkout';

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

const DEMO_ACTIVE_TRIAL_SESSION: AuthSession = {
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
};

const STRIPE_SUBMIT_COPY_PT =
  '🔒 R$ 0,00 hoje — seus 7 dias grátis começam agora! O cartão serve apenas para validar seu acesso profissional e evitar cadastros duplicados. Teste sem compromisso: se não quiser continuar, cancele com 1 clique antes do 7º dia e nada será cobrado. Após os 7 dias: R$ 49,90/mês.';

const STRIPE_AFTER_SUBMIT_COPY_PT =
  '✨ 7 dias grátis com proteção Stripe! Nada é cobrado hoje e você mantém controle total para cancelar a qualquer momento dentro do aplicativo.';

const STRIPE_PRODUCT_DESC_PT =
  '7 dias grátis para testar na prática (R$ 0,00 hoje). Laudos de ultrassonografia com IA por foto ou texto, calculadoras e chat especialista. Após os 7 dias: R$ 49,90/mês. Cancele com 1 clique quando quiser.';

export const CheckoutPreviewPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PreviewTab>('new_user_paywall');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(auth.currentUser);
  const [isLoadingStripe, setIsLoadingStripe] = useState<boolean>(false);
  const [stripeUrl, setStripeUrl] = useState<string | null>(null);
  const [stripeError, setStripeError] = useState<string | null>(null);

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
                <span>Prévia Visual · Telas de 7 Dias Grátis &amp; Stripe</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Visualize sem precisar criar outro e-mail ou colocar cartão.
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
              2. Painel Durante os 7 Dias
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
              3. Página da Stripe (Frase)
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

      {/* Tab 2: Exact Live Active Trial Management Panel */}
      {activeTab === 'active_trial_panel' && (
        <AuthAndPaywallScreen
          isDarkMode={isDarkMode}
          onToggleDarkMode={() => setIsDarkMode((prev) => !prev)}
          onAuthenticated={() => {}}
          initialMode="payment"
          existingSession={DEMO_ACTIVE_TRIAL_SESSION}
        />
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
    </div>
  );
};

export default CheckoutPreviewPage;
