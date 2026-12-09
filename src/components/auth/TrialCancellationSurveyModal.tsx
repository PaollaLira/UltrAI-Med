import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Loader2,
  Percent,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { authService } from '../../services/authService';
import { saveTrialCancellationFeedback } from '../../services/trialFeedbackService';
import {
  AuthSession,
  TrialCancelReason,
  TrialSaveOfferType,
} from '../../types/auth';

interface TrialCancellationSurveyModalProps {
  isOpen: boolean;
  session: AuthSession;
  previewMode?: boolean;
  onClose: () => void;
  onSessionUpdated: (updatedSession: AuthSession, bannerMessage: string) => void;
}

type ModalStep = 'survey' | 'offer';

interface ReasonOption {
  id: Exclude<TrialCancelReason, 'skipped'>;
  pt: string;
  en: string;
  es: string;
}

const REASON_OPTIONS: ReasonOption[] = [
  {
    id: 'no_time_to_test',
    pt: 'Ainda não tive tempo de testar nos meus exames',
    en: 'I have not had time to test it during exams yet',
    es: 'Todavía no tuve tiempo de probarlo en mis exámenes',
  },
  {
    id: 'price_too_high',
    pt: 'O valor mensal ficou alto para mim',
    en: 'The monthly price feels too high for me',
    es: 'El valor mensual me resultó alto',
  },
  {
    id: 'missing_feature',
    pt: 'Faltou algum exame ou recurso que eu precisava',
    en: 'An exam template or feature I needed was missing',
    es: 'Faltó algún examen o función que necesitaba',
  },
  {
    id: 'ai_quality',
    pt: 'Os laudos gerados não atenderam minhas expectativas',
    en: 'The AI-generated reports did not meet my expectations',
    es: 'Los informes generados no cumplieron mis expectativas',
  },
  {
    id: 'prefer_current_flow',
    pt: 'Prefiro continuar no meu fluxo atual',
    en: 'I prefer to stay with my current workflow',
    es: 'Prefiero seguir con mi flujo de trabajo actual',
  },
  {
    id: 'other',
    pt: 'Outro motivo',
    en: 'Other reason',
    es: 'Otro motivo',
  },
];

export const TrialCancellationSurveyModal: React.FC<TrialCancellationSurveyModalProps> = ({
  isOpen,
  session,
  previewMode = false,
  onClose,
  onSessionUpdated,
}) => {
  const { lang } = useLanguage();
  const tr = (pt: string, en: string, es: string) =>
    lang === 'en' ? en : lang === 'es' ? es : pt;

  const [step, setStep] = useState<ModalStep>('survey');
  const [selectedReason, setSelectedReason] = useState<Exclude<TrialCancelReason, 'skipped'> | null>(null);
  const [rating, setRating] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep('survey');
      setSelectedReason(null);
      setRating(0);
      setComment('');
      setIsSubmitting(false);
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isBrlOffer =
    !session.currency || session.currency === 'brl' || session.region === 'br';

  const eligibleOfferType: TrialSaveOfferType | null =
    selectedReason === 'no_time_to_test' && !session.trialExtensionUsed
      ? 'extend_trial_3d'
      : selectedReason === 'price_too_high' && !session.firstMonthDiscountApplied
        ? 'discount_first_month_2990'
        : null;

  const executeCancel = async (reasonToSend: TrialCancelReason, skipDetails = false) => {
    setErrorMsg(null);
    setIsSubmitting(true);
    const effectiveRating = skipDetails ? 0 : rating;
    const effectiveComment = skipDetails ? '' : comment.trim().slice(0, 500);

    try {
      if (previewMode) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        const nextSession: AuthSession = {
          ...session,
          cancelAtPeriodEnd: true,
        };
        onSessionUpdated(
          nextSession,
          tr(
            'Prévia concluída: cancelamento agendado com sucesso! Nenhuma cobrança seria feita e o acesso continuaria livre até o fim do período grátis.',
            'Preview complete: cancellation scheduled! No charge would occur and access would continue until the trial ends.',
            'Vista previa completada: cancelación programada. No se realizaría ningún cobro y el acceso continuaría hasta el fin de la prueba.'
          )
        );
        onClose();
        return;
      }

      const res = await authService.cancelTrialWithFeedback({
        reason: reasonToSend,
        rating: effectiveRating,
        comment: effectiveComment,
        name: session.name,
        lang,
      });

      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }

      // Persist immutable survey response in Firestore (non-blocking if offline)
      void saveTrialCancellationFeedback({
        name: session.name,
        reason: reasonToSend,
        rating: effectiveRating,
        comment: effectiveComment,
        outcome: 'canceled',
        daysRemaining: session.daysRemaining,
        language: lang,
      });

      const nextSession: AuthSession = {
        ...session,
        subscriptionStatus: res.status.subscriptionStatus,
        daysRemaining: res.status.daysRemaining,
        cancelAtPeriodEnd: res.status.cancelAtPeriodEnd,
        currentPeriodEnd: res.status.currentPeriodEnd,
        billingPhase: res.status.billingPhase,
        trialExtensionUsed: res.status.trialExtensionUsed,
        firstMonthDiscountApplied: res.status.firstMonthDiscountApplied,
      };

      onSessionUpdated(
        nextSession,
        tr(
          'Teste grátis cancelado com sucesso! Nenhuma cobrança será feita no seu cartão e você ainda pode usar o app até o fim dos dias restantes. Obrigado pelo seu feedback.',
          'Free trial canceled successfully! Your card will not be charged and you can still use the app for the remaining days. Thank you for your feedback.',
          '¡Prueba gratis cancelada con éxito! No se realizará ningún cobro en tu tarjeta y puedes seguir usando la app hasta finalizar los días restantes. Gracias por tu opinión.'
        )
      );
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const executeSaveOffer = async (offerType: TrialSaveOfferType) => {
    setErrorMsg(null);
    setIsSubmitting(true);
    const reasonToSend: TrialCancelReason = selectedReason || 'other';
    const trimmedComment = comment.trim().slice(0, 500);

    try {
      if (previewMode) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        if (offerType === 'extend_trial_3d') {
          const addedDays = session.daysRemaining + 3;
          const nextEnd = new Date(
            (session.currentPeriodEnd ? new Date(session.currentPeriodEnd).getTime() : Date.now()) +
              3 * 24 * 60 * 60 * 1000
          ).toISOString();
          onSessionUpdated(
            {
              ...session,
              daysRemaining: addedDays,
              currentPeriodEnd: nextEnd,
              trialExtensionUsed: true,
            },
            tr(
              `Prévia concluída: +3 dias grátis adicionados! O período grátis passou para ${addedDays} dias sem cobrança hoje.`,
              `Preview complete: +3 extra free days added! The trial is now ${addedDays} days with zero charge today.`,
              `Vista previa completada: ¡+3 días gratis añadidos! La prueba ahora tiene ${addedDays} días sin cobro hoy.`
            )
          );
        } else {
          onSessionUpdated(
            {
              ...session,
              firstMonthDiscountApplied: true,
            },
            isBrlOffer
              ? tr(
                  'Prévia concluída: desconto aplicado — seu 1º mês sairá por R$ 29,90!',
                  'Preview complete: discount applied — your 1st month is R$ 29.90!',
                  'Vista previa completada: ¡descuento aplicado — tu 1er mes será de R$ 29,90!'
                )
              : tr(
                  'Prévia concluída: cupom de 40% OFF no 1º mês aplicado com sucesso!',
                  'Preview complete: 40% OFF first-month coupon applied successfully!',
                  'Vista previa completada: ¡cupón de 40% OFF en el 1er mes aplicado con éxito!'
                )
          );
        }
        onClose();
        return;
      }

      const res = await authService.applyTrialSaveOffer({
        offerType,
        reason: reasonToSend,
        rating,
        comment: trimmedComment,
        name: session.name,
        lang,
      });

      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }

      void saveTrialCancellationFeedback({
        name: session.name,
        reason: reasonToSend,
        rating,
        comment: trimmedComment,
        outcome:
          offerType === 'extend_trial_3d'
            ? 'accepted_extension_3d'
            : 'accepted_discount_2990',
        daysRemaining: session.daysRemaining,
        language: lang,
      });

      const nextSession: AuthSession = {
        ...session,
        subscriptionStatus: res.status.subscriptionStatus,
        daysRemaining: res.status.daysRemaining,
        cancelAtPeriodEnd: res.status.cancelAtPeriodEnd,
        currentPeriodEnd: res.status.currentPeriodEnd,
        billingPhase: res.status.billingPhase,
        trialExtensionUsed: res.status.trialExtensionUsed,
        firstMonthDiscountApplied: res.status.firstMonthDiscountApplied,
      };

      onSessionUpdated(
        nextSession,
        offerType === 'extend_trial_3d'
          ? tr(
              `Pronto! Adicionamos +3 dias grátis ao seu teste (agora são ${res.status.daysRemaining} dias restantes, sem cobrança hoje).`,
              `Done! We added +3 extra free days to your trial (${res.status.daysRemaining} days remaining, no charge today).`,
              `¡Listo! Añadimos +3 días gratis a tu prueba (${res.status.daysRemaining} días restantes, sin cobro hoy).`
            )
          : isBrlOffer
            ? tr(
                'Pronto! Seu desconto já foi aplicado na Stripe: o seu 1º mês após o teste sairá por R$ 29,90.',
                'Done! Your discount has been applied on Stripe: your 1st month after the trial will be R$ 29.90.',
                '¡Listo! Tu descuento ya fue aplicado en Stripe: tu 1er mes tras la prueba será de R$ 29,90.'
              )
            : tr(
                'Pronto! Seu desconto de 40% OFF no 1º mês já foi aplicado automaticamente na sua assinatura.',
                'Done! Your 40% OFF first-month discount has been applied to your subscription.',
                '¡Listo! Tu descuento del 40% OFF en el 1er mes ya fue aplicado a tu suscripción.'
              )
      );
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePrimarySurveyAction = () => {
    if (!selectedReason || isSubmitting) return;
    setErrorMsg(null);
    if (eligibleOfferType) {
      setStep('offer');
      return;
    }
    void executeCancel(selectedReason, false);
  };

  const monthlyLabel = session.monthlyDisplay || 'R$ 49,90';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trial-cancel-survey-title"
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        {/* Header */}
        <div className="px-5 pt-5 pb-3.5 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="space-y-1">
            {previewMode && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                {tr('Simulação Interativa · Sem cobrança real', 'Interactive Preview', 'Vista Previa Interactiva')}
              </span>
            )}
            <h2
              id="trial-cancel-survey-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              {step === 'survey'
                ? tr(
                    'Antes de cancelar, podemos melhorar algo?',
                    'Before you cancel, can we improve anything?',
                    'Antes de cancelar, ¿podemos mejorar algo?'
                  )
                : eligibleOfferType === 'extend_trial_3d'
                  ? tr(
                      'Que tal +3 dias grátis para testar com calma?',
                      'Would +3 extra free days help you try it properly?',
                      '¿Qué tal +3 días gratis para probarlo con calma?'
                    )
                  : isBrlOffer
                    ? tr(
                        'Que tal o 1º mês por R$ 29,90?',
                        'How about your 1st month for R$ 29.90?',
                        '¿Qué tal tu 1er mes por R$ 29,90?'
                      )
                    : tr(
                        'Quer 40% OFF no seu 1º mês?',
                        'Want 40% OFF your 1st month?',
                        '¿Quieres 40% OFF en tu 1er mes?'
                      )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {step === 'survey'
                ? tr(
                    'Leva menos de 10 segundos e nos ajuda a evoluir o UltrAI Med.',
                    'Takes less than 10 seconds and helps us improve UltrAI Med.',
                    'Toma menos de 10 segundos y nos ayuda a mejorar UltrAI Med.'
                  )
                : tr(
                    'Sem compromisso — você continua no controle para cancelar quando quiser.',
                    'Zero pressure — you stay in full control to cancel anytime.',
                    'Sin compromiso — sigues teniendo control total para cancelar cuando quieras.'
                  )}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label={tr('Fechar', 'Close', 'Cerrar')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {step === 'survey' ? (
          <div className="p-5 space-y-4">
            {/* 6 Quick Reason Cards */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tr(
                  'Qual o principal motivo do cancelamento?',
                  'What is the main reason for canceling?',
                  '¿Cuál es el motivo principal de la cancelación?'
                )}
              </p>
              <div className="space-y-1.5">
                {REASON_OPTIONS.map((opt) => {
                  const isSelected = selectedReason === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => {
                        setSelectedReason(opt.id);
                        setErrorMsg(null);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 transition-all ${
                        isSelected
                          ? 'border-teal-600 dark:border-cyan-500 bg-teal-50/90 dark:bg-teal-950/50 text-teal-950 dark:text-cyan-100 shadow-sm'
                          : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <span>{tr(opt.pt, opt.en, opt.es)}</span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'border-teal-600 dark:border-cyan-400 bg-teal-600 dark:bg-cyan-400'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {isSelected && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white dark:bg-slate-950" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional 1-5 Star Rating */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tr(
                  'Como você avalia sua experiência até agora? (opcional)',
                  'How would you rate your experience so far? (optional)',
                  '¿Cómo calificas tu experiencia hasta ahora? (opcional)'
                )}
              </p>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((starValue) => {
                  const filled = starValue <= rating;
                  return (
                    <button
                      key={starValue}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setRating((prev) => (prev === starValue ? 0 : starValue))}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      aria-label={`${starValue} / 5`}
                    >
                      <Star
                        className={`w-5 h-5 transition-colors ${
                          filled
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    </button>
                  );
                })}
                {rating > 0 && (
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 ml-1">
                    {rating}/5
                  </span>
                )}
              </div>
            </div>

            {/* Optional Short Comment */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="trial-cancel-comment"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {tr(
                    'Quer deixar alguma sugestão rápida? (opcional)',
                    'Any quick suggestion for us? (optional)',
                    '¿Deseas dejar alguna sugerencia breve? (opcional)'
                  )}
                </label>
                <span className="text-[10px] text-slate-400">{comment.length}/500</span>
              </div>
              <textarea
                id="trial-cancel-comment"
                rows={2}
                maxLength={500}
                disabled={isSubmitting}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={tr(
                  'Ex.: gostaria de ver um modelo específico de laudo, ajuste de preço, etc.',
                  'e.g. a specific exam template, workflow detail, etc.',
                  'Ej.: me gustaría ver una plantilla específica, detalle del flujo, etc.'
                )}
                className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 resize-none"
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={!selectedReason || isSubmitting}
                onClick={handlePrimarySurveyAction}
                className="w-full py-2.5 px-4 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : eligibleOfferType ? (
                  <span>{tr('Continuar', 'Continue', 'Continuar')}</span>
                ) : (
                  <span>
                    {tr(
                      'Enviar e confirmar cancelamento',
                      'Submit & confirm cancellation',
                      'Enviar y confirmar cancelación'
                    )}
                  </span>
                )}
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void executeCancel('skipped', true)}
                className="w-full py-2 px-3 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
              >
                {tr(
                  'Pular pesquisa e cancelar teste direto',
                  'Skip survey and cancel trial directly',
                  'Omitir encuesta y cancelar prueba directo'
                )}
              </button>
            </div>
          </div>
        ) : (
          /* STEP 2: RESPECTFUL 1-CLICK SAVE OFFER */
          <div className="p-5 space-y-4">
            {eligibleOfferType === 'extend_trial_3d' ? (
              <div className="p-4 rounded-xl border border-teal-200 dark:border-cyan-800/70 bg-teal-50/80 dark:bg-teal-950/40 space-y-2.5">
                <div className="flex items-center gap-2 text-teal-800 dark:text-cyan-300">
                  <CalendarPlus className="w-5 h-5 shrink-0" />
                  <span className="text-sm font-bold">
                    {tr(
                      '+3 dias grátis extras agora mesmo',
                      '+3 extra free days right now',
                      '+3 días gratis extra ahora mismo'
                    )}
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {tr(
                    'Sabemos como a agenda médica é corrida. Com 1 clique, estendemos seu teste grátis por mais 3 dias sem cobrar nada agora — assim você consegue testar na prática com tranquilidade.',
                    'We know clinical schedules get busy. In 1 click, we will extend your free trial by 3 more days with zero charge today so you can test it at your own pace.',
                    'Sabemos lo ocupada que es la agenda médica. Con 1 clic extendemos tu prueba gratis por 3 días más sin cobrarte nada hoy para que puedas probarlo con tranquilidad.'
                  )}
                </p>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 pt-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {tr(
                      'Nenhuma cobrança hoje · Cancele quando quiser',
                      'Zero charge today · Cancel anytime',
                      'Sin cobro hoy · Cancela cuando quieras'
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-teal-200 dark:border-cyan-800/70 bg-teal-50/80 dark:bg-teal-950/40 space-y-2.5">
                <div className="flex items-center gap-2 text-teal-800 dark:text-cyan-300">
                  <Percent className="w-5 h-5 shrink-0" />
                  <span className="text-sm font-bold">
                    {isBrlOffer
                      ? tr(
                          '1º mês por apenas R$ 29,90',
                          '1st month for R$ 29.90',
                          '1er mes por solo R$ 29,90'
                        )
                      : tr(
                          '40% OFF garantido no seu 1º mês',
                          '40% OFF your 1st month',
                          '40% OFF en tu 1er mes'
                        )}
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {isBrlOffer
                    ? tr(
                        `Queremos facilitar para você experimentar o UltrAI Med por um mês inteiro. Com 1 clique, seu 1º mês após o teste grátis sai por R$ 29,90 em vez de ${monthlyLabel} (a partir do 2º mês, valor normal de ${monthlyLabel}/mês — cancele quando quiser).`,
                        `Try UltrAI Med for a full month at a reduced price. In 1 click, your 1st month after the trial drops to R$ 29.90 instead of ${monthlyLabel} (then ${monthlyLabel}/mo from month 2 — cancel anytime).`,
                        `Prueba UltrAI Med durante un mes completo a precio especial. Con 1 clic, tu 1er mes tras la prueba baja a R$ 29,90 en lugar de ${monthlyLabel} (luego ${monthlyLabel}/mes — cancela cuando quieras).`
                      )
                    : tr(
                        `Queremos facilitar para você experimentar o UltrAI Med por um mês inteiro. Ative com 1 clique 40% de desconto na sua primeira mensalidade após o teste grátis (depois ${monthlyLabel}/mês, podendo cancelar a qualquer momento).`,
                        `We would love to make it easier to try UltrAI Med for a full month. Activate 40% OFF your first monthly invoice after the trial in 1 click (then ${monthlyLabel}/mo, cancel anytime).`,
                        `Queremos facilitarte probar UltrAI Med durante un mes completo. Activa con 1 clic un 40% de descuento en tu primera mensualidad tras la prueba gratis (después ${monthlyLabel}/mes, cancela cuando quieras).`
                      )}
                </p>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 pt-0.5">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {tr(
                      'Aplicado automaticamente na Stripe · Sem código manual',
                      'Applied automatically on Stripe · No promo code needed',
                      'Aplicado automáticamente en Stripe · Sin código manual'
                    )}
                  </span>
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                disabled={isSubmitting || !eligibleOfferType}
                onClick={() => eligibleOfferType && void executeSaveOffer(eligibleOfferType)}
                className="w-full py-3 px-4 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-60"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : eligibleOfferType === 'extend_trial_3d' ? (
                  <>
                    <CalendarPlus className="w-4 h-4 text-cyan-300" />
                    <span>
                      {tr(
                        'Aceitar +3 dias grátis com 1 clique',
                        'Claim +3 extra free days in 1 click',
                        'Aceptar +3 días gratis en 1 clic'
                      )}
                    </span>
                  </>
                ) : (
                  <>
                    <Percent className="w-4 h-4 text-cyan-300" />
                    <span>
                      {isBrlOffer
                        ? tr(
                            'Garantir 1º mês por R$ 29,90 com 1 clique',
                            'Claim 1st month for R$ 29.90 in 1 click',
                            'Activar 1er mes por R$ 29,90 en 1 clic'
                          )
                        : tr(
                            'Ativar 40% OFF no 1º mês com 1 clique',
                            'Apply 40% OFF 1st month in 1 click',
                            'Activar 40% OFF en el 1er mes en 1 clic'
                          )}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void executeCancel(selectedReason || 'other', false)}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs transition-colors disabled:opacity-60"
              >
                {tr(
                  'Não, obrigado — cancelar teste mesmo assim',
                  'No thanks — cancel my trial anyway',
                  'No, gracias — cancelar la prueba de todos modos'
                )}
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setStep('survey');
                  setErrorMsg(null);
                }}
                className="w-full py-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 flex items-center justify-center gap-1"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>{tr('Voltar à pesquisa', 'Back to survey', 'Volver a la encuesta')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
