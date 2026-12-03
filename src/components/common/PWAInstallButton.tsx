import React, { useState } from 'react';
import {
  Download,
  Share,
  PlusSquare,
  X,
  Smartphone,
  Monitor,
  ChevronRight,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useLanguage } from '../../i18n/LanguageContext';
import { trackInstallEvent } from '../../services/installTrackingService';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'prominent';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useLanguage();
  const [guideMode, setGuideMode] = useState<'ios' | 'generic' | null>(null);

  if (isInstalled) {
    return null;
  }

  // In header ('compact'), keep compact footprint only when install prompt or iOS is detected
  if (variant === 'compact' && !isInstallable && !isIOS) {
    return null;
  }

  const handleInstallClick = () => {
    void trackInstallEvent(
      'button_click',
      variant === 'prominent' ? 'login_screen' : 'top_bar'
    );
    if (isInstallable) {
      void install();
      return;
    }
    if (isIOS) {
      setGuideMode('ios');
      return;
    }
    setGuideMode('generic');
  };

  return (
    <>
      {variant === 'prominent' ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className={`w-full rounded-2xl bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-700 hover:from-teal-700 hover:via-teal-600 hover:to-cyan-600 text-white px-4 py-3.5 shadow-lg shadow-teal-900/15 dark:shadow-cyan-950/40 border border-teal-600/40 dark:border-cyan-500/30 transition-all flex items-center gap-3.5 text-left group ${className}`}
          title={t.pwa.installTitle}
          aria-label={t.pwa.installProminentBtn}
        >
          <span className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Download className="w-5 h-5 text-white" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold leading-tight text-white">
              {t.pwa.installProminentBtn}
            </span>
            <span className="block text-[11px] leading-snug text-cyan-50/90 mt-0.5">
              {t.pwa.installProminentHint}
            </span>
          </span>
          <ChevronRight className="w-4 h-4 text-cyan-100 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleInstallClick}
          className={`px-2.5 sm:px-3 py-1.5 min-h-[36px] sm:min-h-0 rounded-md text-xs font-semibold bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white border border-teal-700 dark:border-cyan-600/40 shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${className}`}
          title={t.pwa.installTitle}
          aria-label={t.pwa.installTitle}
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden md:inline">{t.pwa.installBtn}</span>
          <span className="md:hidden">{t.pwa.installShort}</span>
        </button>
      )}

      {guideMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 pt-[calc(1.5rem+env(safe-area-inset-top))] sm:pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={guideMode === 'ios' ? t.pwa.iosTitle : t.pwa.genericTitle}
          onClick={() => setGuideMode(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                {guideMode === 'ios' ? t.pwa.iosTitle : t.pwa.genericTitle}
              </h3>
              <button
                type="button"
                onClick={() => setGuideMode(null)}
                className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label={t.pwa.iosClose}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {guideMode === 'ios' ? (
              <div className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                <div className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-md bg-cyan-50 dark:bg-cyan-950/60 text-teal-800 dark:text-cyan-300 flex items-center justify-center shrink-0">
                    <Share className="w-3.5 h-3.5" />
                  </span>
                  <p className="leading-snug pt-0.5">1. {t.pwa.iosStep1}</p>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-md bg-cyan-50 dark:bg-cyan-950/60 text-teal-800 dark:text-cyan-300 flex items-center justify-center shrink-0">
                    <PlusSquare className="w-3.5 h-3.5" />
                  </span>
                  <p className="leading-snug pt-0.5">2. {t.pwa.iosStep2}</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                <div className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-md bg-cyan-50 dark:bg-cyan-950/60 text-teal-800 dark:text-cyan-300 flex items-center justify-center shrink-0">
                    <Smartphone className="w-3.5 h-3.5" />
                  </span>
                  <p className="leading-snug pt-0.5">{t.pwa.genericStep1}</p>
                </div>

                <div className="flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <Monitor className="w-3.5 h-3.5" />
                  </span>
                  <p className="leading-snug pt-0.5">{t.pwa.genericStep2}</p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideMode(null)}
              className="w-full py-2.5 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              {t.pwa.iosClose}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
