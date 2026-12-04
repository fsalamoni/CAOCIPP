import { Toaster } from "@/components/ui/toaster"
import { Toaster as Avisos } from "@/components/ui/sonner"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider as FirebaseAuthProvider, useAuth } from '@/lib/FirebaseAuthContext';
import { FeatureFlagsProvider } from '@/lib/FeatureFlagsContext';
import { BrandingProvider } from '@/lib/BrandingContext';
import TermosGate from '@/components/TermosGate';
import ThemeV2Effect from '@/lib/ThemeV2';
import { ThemeSwitcherProvider } from '@/lib/ThemeSwitcher';
import TwoFactorGate from '@/lib/TwoFactorGate';
import ErrorBoundary from '@/components/ErrorBoundary';
import BarraTarefas from '@/components/laboratorio/BarraTarefas';
import { Suspense } from 'react';

// Enquanto o pedaço da página chega (primeira vez que é aberta), o menu e o
// cabeçalho seguem na tela e só a área do conteúdo mostra o aviso.
const CarregandoPagina = () => (
  <div role="status" className="py-10 flex items-center justify-center gap-2 text-slate-600 dark:text-slate-300">
    <span className="w-5 h-5 border-2 border-slate-200 border-t-slate-700 dark:border-slate-700 dark:border-t-slate-200 rounded-full animate-spin" aria-hidden="true" />
    Carregando…
  </div>
);

const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}><Suspense fallback={<CarregandoPagina />}>{children}</Suspense></Layout>
  : <Suspense fallback={<CarregandoPagina />}>{children}</Suspense>;

const AuthenticatedApp = () => {
  const { isLoadingAuth } = useAuth();

  // Show loading spinner while checking auth
  if (isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 dark:border-slate-700 dark:border-t-slate-100 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Render the main app (auth is handled by individual pages/routes)
  return (
    <Routes>
      <Route path="/" element={
        <LayoutWrapper currentPageName={mainPageKey}>
          <MainPage />
        </LayoutWrapper>
      } />
      {Object.entries(Pages).map(([path, Page]) => (
        <Route
          key={path}
          path={`/${path}`}
          element={
            <LayoutWrapper currentPageName={path}>
              <Page />
            </LayoutWrapper>
          }
        />
      ))}
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {
  return (
    <ErrorBoundary>
      <FirebaseAuthProvider>
        <FeatureFlagsProvider>
        <BrandingProvider>
          <ThemeV2Effect />
          <ThemeSwitcherProvider>
            <QueryClientProvider client={queryClientInstance}>
              <Router>
                <NavigationTracker />
                <TwoFactorGate>
                  <TermosGate>
                    <AuthenticatedApp />
                  </TermosGate>
                </TwoFactorGate>
                {/* Dentro do Router: os cartões das tarefas têm atalho para a tela de origem (6.68). */}
                <BarraTarefas />
              </Router>
              <Toaster />
              {/* Avisos de `toast` do sonner, usados em todo o app: sem isto, nenhum aparecia. */}
              <Avisos position="top-right" offset={{ top: 72, right: 16 }} mobileOffset={{ top: 64 }} closeButton style={{ pointerEvents: 'auto' }} />
            </QueryClientProvider>
          </ThemeSwitcherProvider>
        </BrandingProvider>
        </FeatureFlagsProvider>
      </FirebaseAuthProvider>
    </ErrorBoundary>
  )
}

export default App
