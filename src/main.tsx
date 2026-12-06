import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { LanguageProvider } from './i18n/LanguageContext.tsx';
import { testConnection } from './lib/firebase.ts';
import './index.css';

const ReelsKitPage = lazy(() => import('./components/marketing/ReelsKitPage.tsx'));
const CheckoutPreviewPage = lazy(
  () => import('./components/marketing/CheckoutPreviewPage.tsx')
);
const isReelsRoute =
  typeof window !== 'undefined' && /^\/reels\/?$/.test(window.location.pathname);
const isCheckoutPreviewRoute =
  typeof window !== 'undefined' &&
  /^\/preview-checkout\/?$/.test(window.location.pathname);

registerSW({ immediate: true });
if (!isReelsRoute && !isCheckoutPreviewRoute) {
  void testConnection();
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <LanguageProvider>
      {isReelsRoute ? (
        <Suspense
          fallback={
            <div className="min-h-dvh bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
              Carregando prints reais do UltrAI Med...
            </div>
          }
        >
          <ReelsKitPage />
        </Suspense>
      ) : isCheckoutPreviewRoute ? (
        <Suspense
          fallback={
            <div className="min-h-dvh bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
              Carregando prévia do checkout...
            </div>
          }
        >
          <CheckoutPreviewPage />
        </Suspense>
      ) : (
        <App />
      )}
    </LanguageProvider>
  </ErrorBoundary>
);
