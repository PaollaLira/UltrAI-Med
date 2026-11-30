import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { LanguageProvider } from './i18n/LanguageContext.tsx';
import { testConnection } from './lib/firebase.ts';
import './index.css';

registerSW({ immediate: true });
void testConnection();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </ErrorBoundary>
);
