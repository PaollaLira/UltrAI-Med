import React from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import { Sun, Moon, Database, Plus, Ruler, Globe, LogOut, Sparkles, CreditCard, Cloud, ClipboardList } from 'lucide-react';
import { AuthSession } from '../../types/auth';
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLogo } from './BrandLogo';

interface TopNavBarProps {
  activeTab: 'diagnostic' | 'measurements' | 'backup';
  onSelectTab: (tab: 'diagnostic' | 'measurements' | 'backup') => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  onNewExam: () => void;
  session?: AuthSession | null;
  onOpenSubscription?: () => void;
  onLogout?: () => void;
  isClinicDesktop?: boolean;
  clinicName?: string;
  mobileClinicQueueCount?: number;
  onOpenMobileClinicQueue?: () => void;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  activeTab,
  onSelectTab,
  isDarkMode,
  onToggleDarkMode,
  onNewExam,
  session,
  onOpenSubscription,
  onLogout,
  isClinicDesktop = false,
  clinicName,
  mobileClinicQueueCount,
  onOpenMobileClinicQueue,
}) => {
  const { lang, toggleLang, t } = useLanguage();

  const isClinicStaff = Boolean(session?.clinicAccessEnabled && !session?.isClinicOwner);

  const renderSubscriptionButton = () =>
    session && onOpenSubscription && !isClinicStaff ? (
      <button
        onClick={onOpenSubscription}
        className={`px-2 py-1 h-8 md:h-auto md:py-1.5 rounded-md text-[11px] font-semibold border transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 ${
          session.subscriptionStatus === 'trial'
            ? 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
            : session.cancelAtPeriodEnd
              ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-amber-700 dark:text-amber-300 border-slate-200 dark:border-slate-700'
              : 'bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900/60 text-teal-800 dark:text-cyan-300 border-teal-200 dark:border-teal-800/60'
        }`}
        title={
          lang === 'en'
            ? 'Manage or cancel subscription'
            : lang === 'es'
              ? 'Gestionar o cancelar suscripción'
              : 'Gerenciar ou cancelar assinatura'
        }
      >
        {session.subscriptionStatus === 'trial' ? (
          <>
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>
              {session.planTier === 'pro' ? 'Pro · ' : ''}
              {session.daysRemaining}d
              <span className="hidden lg:inline">
                {' '}
                {lang === 'en' ? 'trial' : lang === 'es' ? 'gratis' : 'grátis'}
              </span>
            </span>
          </>
        ) : session.planTier === 'pro' ? (
          <>
            <Cloud className="w-3 h-3 shrink-0" />
            <span>Pro</span>
          </>
        ) : (
          <>
            <CreditCard className="w-3 h-3 shrink-0" />
            <span className="hidden sm:inline">
              {session.cancelAtPeriodEnd
                ? lang === 'en'
                  ? 'Canceling'
                  : 'Cancelando'
                : lang === 'en'
                  ? 'Subscription'
                  : lang === 'es'
                    ? 'Suscripción'
                    : 'Assinatura'}
            </span>
          </>
        )}
      </button>
    ) : null;

  return (
    <header className="sticky top-0 z-30 pt-[calc(0.625rem+env(safe-area-inset-top))] md:pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
      <div
        className={`${
          isClinicDesktop ? 'w-full' : 'max-w-7xl mx-auto'
        } px-3 sm:px-6 flex flex-col md:flex-row md:items-center md:justify-between gap-2 py-2 md:py-0 md:h-14`}
      >
        {/* Row 1 on mobile (single clean line fitted to device width) / Zone 1 on desktop */}
        <div className="flex items-center justify-between gap-2 w-full md:w-auto min-w-0">
          {/* Brand Wordmark */}
          <div
            className="flex items-center gap-2 cursor-pointer shrink-0 min-w-0"
            onClick={() => onSelectTab('diagnostic')}
          >
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg overflow-hidden shadow-sm shrink-0 bg-[#09142B]">
              <BrandLogo />
            </div>
            <div className="min-w-0">
              <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                UltrAI Med{isClinicDesktop ? ' Clínica' : ''}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium ml-1.5 hidden lg:inline">
                {isClinicDesktop && clinicName ? clinicName : t.brandSubtitle}
              </span>
            </div>
          </div>

          {/* Mobile compact utility cluster (keeps Row 1 cleanly aligned without wrapping) */}
          <div className="flex md:hidden items-center gap-1 shrink-0">
            {renderSubscriptionButton()}

            <button
              onClick={toggleLang}
              className="px-2 h-8 rounded-md text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white bg-slate-100/80 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
              title={t.nav.switchLanguage}
              aria-label={t.nav.switchLanguage}
            >
              <Globe className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0" />
              <span className="font-mono uppercase">{lang}</span>
            </button>

            <button
              onClick={onToggleDarkMode}
              className="h-8 w-8 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 rounded-md transition-colors shrink-0"
              title={t.nav.toggleTheme}
              aria-label={t.nav.toggleTheme}
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {session && onLogout && (
              <button
                onClick={onLogout}
                className="h-8 w-8 flex items-center justify-center text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 rounded-md transition-colors shrink-0"
                title={
                  lang === 'en'
                    ? `Sign out (${session.name})`
                    : lang === 'es'
                      ? `Cerrar sesión / Cambiar cuenta (${session.name})`
                      : `Sair / Trocar conta (${session.name})`
                }
                aria-label={
                  lang === 'en' ? 'Sign out' : lang === 'es' ? 'Cerrar sesión' : 'Sair'
                }
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Mobile Row 2: Prominent, larger "+ Novo Laudo" action button (+ optional Clinic Queue trigger + Install) */}
        <div className="flex md:hidden items-center gap-2 w-full">
          <button
            onClick={onNewExam}
            className="flex-1 h-10 px-4 text-sm font-semibold text-white bg-teal-800 hover:bg-teal-700 active:bg-teal-900 dark:bg-teal-700 dark:hover:bg-teal-600 rounded-xl transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{t.nav.newExam}</span>
          </button>
          {onOpenMobileClinicQueue && (
            <button
              type="button"
              onClick={onOpenMobileClinicQueue}
              className="h-10 px-3 rounded-xl border border-teal-200 dark:border-teal-800/80 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-cyan-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              aria-label="Abrir fila da clínica"
            >
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span>Fila</span>
              {typeof mobileClinicQueueCount === 'number' && mobileClinicQueueCount > 0 && (
                <span className="font-mono tabular-nums font-bold">({mobileClinicQueueCount})</span>
              )}
            </button>
          )}
          <PWAInstallButton className="h-10 rounded-xl px-3" />
        </div>

        {/* Navigation Links (Row 3 on mobile, centered Zone 2 on desktop — hidden on desktop when ClinicSidebar is active) */}
        <nav
          className={`w-full md:w-auto items-center justify-around md:justify-center gap-1 sm:gap-2 text-xs sm:text-sm font-medium border-t border-slate-100 dark:border-slate-800/80 pt-1.5 md:pt-0 md:border-t-0 ${
            isClinicDesktop ? 'flex md:hidden' : 'flex'
          }`}
        >
          <button
            onClick={() => onSelectTab('diagnostic')}
            className={`flex-1 md:flex-initial px-2.5 sm:px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 text-center ${
              activeTab === 'diagnostic'
                ? 'bg-slate-100 dark:bg-slate-800 text-teal-800 dark:text-cyan-300 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {t.nav.report}
          </button>
          <button
            onClick={() => onSelectTab('measurements')}
            className={`flex-1 md:flex-initial px-2.5 sm:px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
              activeTab === 'measurements'
                ? 'bg-cyan-50 dark:bg-cyan-950/60 text-teal-900 dark:text-cyan-300 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
            aria-label={t.nav.measurements}
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>{t.nav.measurements}</span>
          </button>
          <button
            onClick={() => onSelectTab('backup')}
            className="flex-1 md:flex-initial px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 flex items-center justify-center gap-1.5"
            title={t.dataModal.title}
            aria-label={t.dataModal.title}
          >
            <Database className="w-3.5 h-3.5" />
            <span className="md:hidden lg:inline">{t.nav.data}</span>
          </button>
        </nav>

        {/* Desktop Zone 3: PWA Install, Subscription/Trial, Language, Theme, Primary Action & Logout */}
        <div className="hidden md:flex items-center gap-1.5 lg:gap-2 shrink-0">
          <PWAInstallButton />
          {renderSubscriptionButton()}

          <button
            onClick={toggleLang}
            className="px-2 py-1.5 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white bg-slate-100/80 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
            title={t.nav.switchLanguage}
            aria-label={t.nav.switchLanguage}
          >
            <Globe className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400" />
            <span className="font-mono uppercase">{lang}</span>
          </button>

          <button
            onClick={onToggleDarkMode}
            className="p-2 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 rounded-md transition-colors shrink-0"
            title={t.nav.toggleTheme}
            aria-label={t.nav.toggleTheme}
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {!isClinicDesktop && (
            <button
              onClick={onNewExam}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.nav.newExam}</span>
            </button>
          )}

          {session && onLogout && (
            <button
              onClick={onLogout}
              className="p-2 flex items-center justify-center text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 rounded-md transition-colors shrink-0"
              title={
                lang === 'en'
                  ? `Sign out (${session.name})`
                  : lang === 'es'
                    ? `Cerrar sesión / Cambiar cuenta (${session.name})`
                    : `Sair / Trocar conta (${session.name})`
              }
              aria-label={
                lang === 'en' ? 'Sign out' : lang === 'es' ? 'Cerrar sesión' : 'Sair'
              }
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
