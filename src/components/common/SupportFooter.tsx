import React, { useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

const SUPPORT_EMAIL = 'contato.ultraimed@gmail.com';

interface SupportFooterProps {
  variant?: 'auth' | 'app';
}

export const SupportFooter: React.FC<SupportFooterProps> = ({ variant = 'app' }) => {
  const { lang } = useLanguage();
  const [copied, setCopied] = useState(false);

  const label = lang === 'en' ? 'Support:' : lang === 'es' ? 'Soporte:' : 'Suporte:';
  const subject =
    lang === 'en'
      ? 'UltrAI Med Support'
      : lang === 'es'
      ? 'Soporte UltrAI Med'
      : 'Suporte UltrAI Med';
  const copyTitle =
    lang === 'en' ? 'Copy email' : lang === 'es' ? 'Copiar correo' : 'Copiar e-mail';
  const copiedLabel = lang === 'en' ? 'Copied' : lang === 'es' ? 'Copiado' : 'Copiado';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <footer
      className={`no-print w-full text-center text-[11px] text-slate-400 dark:text-slate-500 ${
        variant === 'app'
          ? 'pt-2 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-5 px-4'
          : 'pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] px-4'
      }`}
    >
      <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
        <Mail className="w-3 h-3 opacity-75 shrink-0" aria-hidden="true" />
        <span>{label}</span>
        <a
          href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`}
          className="text-slate-500 dark:text-slate-400 hover:text-teal-700 dark:hover:text-cyan-400 underline-offset-2 hover:underline transition-colors"
        >
          {SUPPORT_EMAIL}
        </a>
        <button
          type="button"
          onClick={handleCopy}
          title={copyTitle}
          aria-label={copyTitle}
          className="inline-flex items-center gap-0.5 p-1 rounded text-slate-400 hover:text-teal-700 dark:hover:text-cyan-400 transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-500" />
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                {copiedLabel}
              </span>
            </>
          ) : (
            <Copy className="w-3 h-3 opacity-70" />
          )}
        </button>
      </div>
    </footer>
  );
};
