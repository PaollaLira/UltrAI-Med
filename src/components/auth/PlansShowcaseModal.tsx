import React from 'react';
import {
  Building2,
  Check,
  Mail,
  MonitorSmartphone,
  Smartphone,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

const COMMERCIAL_EMAIL = 'contato.ultraimed@gmail.com';

const PRIMARY_GREEN_BTN =
  'w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-xs whitespace-nowrap';

interface PlansShowcaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  isAuthenticated?: boolean;
  onSelectIndividualTrial?: () => void;
}

export const PlansShowcaseModal: React.FC<PlansShowcaseModalProps> = ({
  isOpen,
  onClose,
  isAuthenticated = false,
  onSelectIndividualTrial,
}) => {
  const { lang } = useLanguage();

  if (!isOpen) return null;

  const tr = (pt: string, en: string, es: string) =>
    lang === 'en' ? en : lang === 'es' ? es : pt;

  const buildMailtoHref = (planTitle: string, price: string) => {
    const subject = `Interesse no plano ${planTitle} (${price})`;
    const body = [
      'Olá equipe UltrAI Med,',
      '',
      `Gostaria de ativar ou saber mais detalhes sobre o plano ${planTitle} (${price}).`,
      '',
      'Nome da clínica / profissional:',
      'Cidade / UF:',
      'Quantidade estimada de médicos laudadores:',
    ].join('\n');
    return `mailto:${COMMERCIAL_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plans-showcase-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl my-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 px-5 sm:px-7 py-5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
          <div>
            <p className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
              {tr(
                'Planos UltrAI Med · Individual e Clínica',
                'UltrAI Med Plans · Individual & Clinic',
                'Planes UltrAI Med · Individual y Clínica'
              )}
            </p>
            <h2
              id="plans-showcase-title"
              className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight mt-0.5"
            >
              {tr(
                'Escolha o formato ideal para o seu fluxo de ultrassonografia',
                'Choose the right plan for your ultrasound workflow',
                'Elige el plan ideal para tu flujo de ecografía'
              )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tr(
                'Comece como médico autônomo ou leve a gestão completa de agenda, fila, recepção e financeiro para sua clínica.',
                'Start as an independent physician or bring full scheduling, queue, reception, and finance to your clinic.',
                'Comienza como médico independiente o lleva agenda, fila, recepción y finanzas a tu clínica.'
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            aria-label={tr('Fechar planos', 'Close plans', 'Cerrar planes')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Plans Grid */}
        <div className="p-5 sm:p-7 space-y-6">
          {/* Section 1: Individual Plans */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                <Stethoscope className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
                <span>{tr('Planos Individuais (Estação de Laudo)', 'Individual Plans (Reporting Station)', 'Planes Individuales (Estación de Informes)')}</span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr('1 médico laudador', '1 reporting physician', '1 médico informante')}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* UltrAI Med */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-5">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Smartphone className="w-4 h-4 text-teal-700 dark:text-cyan-400 shrink-0" />
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          UltrAI Med
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {tr('Para o médico que lauda direto no celular', 'For physicians reporting on mobile', 'Para médicos que informan en el móvil')}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                        R$ 49,90
                      </p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        /{tr('mês', 'mo', 'mes')}
                      </span>
                    </div>
                  </div>

                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span><strong>1 médico laudador</strong> · acesso exclusivo no celular</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span>Laudos estruturados com IA por foto ou texto + PDF com assinatura</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span>Calculadoras obstétricas, morfológicas, tabelas e chat clínico</span>
                    </li>
                  </ul>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-200/70 dark:border-slate-800">
                  {onSelectIndividualTrial ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectIndividualTrial();
                      }}
                      className={PRIMARY_GREEN_BTN}
                    >
                      {isAuthenticated
                        ? tr('Gerenciar assinatura individual', 'Manage individual plan', 'Gestionar plan individual')
                        : tr('Começar 7 dias grátis', 'Start 7-day free trial', 'Iniciar 7 días gratis')}
                    </button>
                  ) : (
                    <a
                      href={buildMailtoHref('UltrAI Med', 'R$ 49,90/mês')}
                      className={PRIMARY_GREEN_BTN}
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{tr('Falar sobre este plano', 'Inquire about plan', 'Consultar plan')}</span>
                    </a>
                  )}
                </div>
              </div>

              {/* UltrAI Med Pro */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-5">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <MonitorSmartphone className="w-4 h-4 text-teal-700 dark:text-cyan-400 shrink-0" />
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          UltrAI Med Pro
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {tr('Para o médico que fotografa no celular e lauda no computador', 'Capture on mobile and finalize on desktop', 'Captura en el móvil y finaliza en PC')}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                        R$ 59,90
                      </p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        /{tr('mês', 'mo', 'mes')}
                      </span>
                    </div>
                  </div>

                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span><strong>1 médico laudador</strong> · 1 celular + 1 computador simultâneos</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span>Sincronização em tempo real entre aparelho móvel e desktop</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span>Todos os recursos de laudo com IA, calculadoras e chat clínico</span>
                    </li>
                  </ul>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-200/70 dark:border-slate-800">
                  <a
                    href={buildMailtoHref('UltrAI Med Pro', 'R$ 59,90/mês')}
                    className={PRIMARY_GREEN_BTN}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{tr('Solicitar UltrAI Med Pro', 'Request UltrAI Med Pro', 'Solicitar UltrAI Med Pro')}</span>
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Clinic Plans */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                <Building2 className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
                <span>{tr('UltrAI Med Clínica (Gestão + Recepção + Laudos)', 'UltrAI Med Clinic (Management + Reception + Reporting)', 'UltrAI Med Clínica (Gestión + Recepción + Informes)')}</span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr('Agenda · Fila · Orçamentos · Histórico · Financeiro · Logo nos PDFs', 'Schedule · Queue · Quotes · History · Finance · Branded PDFs', 'Agenda · Fila · Presupuestos · Historial · Finanzas · Logo')}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Clínica Solo */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        UltrAI Med Clínica Solo
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {tr('Consultório próprio com 1 médico e recepção', 'Solo practice with 1 physician & reception', 'Consultorio propio con 1 médico y recepción')}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                        R$ 99,90
                      </p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        /{tr('mês', 'mo', 'mes')}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-teal-800 dark:text-cyan-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span>1 médico laudador</span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <span>1 recepção</span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <span>1 gestor</span>
                  </div>

                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span>Login individual da secretária (agenda, fila, orçamentos e entrega de laudos)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span>Laudo com IA no computador e celular + logo e cabeçalho da clínica</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span>Histórico de pacientes, financeiro completo e pasta local de PDFs</span>
                    </li>
                  </ul>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Se o gestor também for o médico laudador, ele utiliza seu login de Gestor para administrar e cadastra seu login de Médico na vaga do plano.
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
                  <a
                    href={buildMailtoHref('UltrAI Med Clínica Solo', 'R$ 99,90/mês')}
                    className={PRIMARY_GREEN_BTN}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{tr('Ativar Clínica Solo', 'Activate Clínica Solo', 'Activar Clínica Solo')}</span>
                  </a>
                </div>
              </div>

              {/* Clínica Equipe */}
              <div className="flex flex-col justify-between rounded-xl border-2 border-teal-700 dark:border-cyan-500 bg-teal-50/35 dark:bg-teal-950/20 p-5">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold text-teal-800 dark:text-cyan-300">
                        {tr('Recomendado para Clínicas', 'Recommended for Clinics', 'Recomendado para Clínicas')}
                      </p>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                        UltrAI Med Clínica Equipe
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {tr('Equipe médica completa com gestão centralizada', 'Full medical team with centralized management', 'Equipo médico completo con gestión centralizada')}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono tabular-nums text-lg font-bold text-teal-900 dark:text-cyan-300">
                        R$ 199,90
                      </p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        /{tr('mês', 'mo', 'mes')}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-teal-800 dark:text-cyan-300 pt-2 border-t border-teal-200/70 dark:border-cyan-800/60">
                    <span>Até 3 médicos laudadores</span>
                    <span aria-hidden="true" className="text-teal-300 dark:text-cyan-700">·</span>
                    <span>Até 3 recepções</span>
                    <span aria-hidden="true" className="text-teal-300 dark:text-cyan-700">·</span>
                    <span>1 gestor</span>
                  </div>

                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span>Tudo do Clínica Solo + acessos individuais bloqueáveis em 1 clique</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span>Repasse automático individual (% ou valor fixo) com extrato por médico</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <span>Chat interno em tempo real entre recepção, médicos e gestão</span>
                    </li>
                  </ul>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Se o gestor também laudar, cadastra-se também como médico (ocupando 1 das 3 vagas de médico laudador do plano).
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-teal-200/70 dark:border-cyan-800/60">
                  <a
                    href={buildMailtoHref('UltrAI Med Clínica Equipe', 'R$ 199,90/mês')}
                    className={PRIMARY_GREEN_BTN}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{tr('Ativar Clínica Equipe', 'Activate Clínica Equipe', 'Activar Clínica Equipo')}</span>
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Enterprise / Larger Clinics Strip */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-teal-100 dark:bg-teal-950/70 flex items-center justify-center text-teal-800 dark:text-cyan-400 shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  Clínicas maiores (+3 médicos laudadores) ·{' '}
                  <span className="font-mono text-teal-800 dark:text-cyan-300">Sob consulta</span>
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Precisa de 4 ou mais médicos laudadores na semana? Ampliamos seu plano sob medida{' '}
                  <span className="whitespace-nowrap">
                    (
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      +R$ 59,90
                    </span>
                  </span>{' '}
                  por médico adicional), com recepção e gestão inclusas.
                </p>
              </div>
            </div>

            <a
              href={buildMailtoHref('UltrAI Med Clínica Personalizado (+3 médicos)', 'Sob consulta')}
              className="px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors shadow-xs"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Consultar equipe</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
