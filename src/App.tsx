import React, { Suspense, lazy, useEffect } from 'react';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { reapplyGoogleTranslation } from './components/GoogleTranslator';
import { STUDIO_EASE } from './components/MotionPrimitives';
import { CmsProvider, useCms } from './context/CmsContext';
import { ThemeProvider } from './context/ThemeContext';
import { APP_ROUTES } from './lib/routes';
import { registerAmaniWebMcpTools, setWebMcpSnapshotGetter } from './lib/webmcp';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { HomePage } from './pages/HomePage';
import { LegalPage } from './pages/LegalPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ServiceDetailPage } from './pages/ServiceDetailPage';

const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);

function WebMcpBridge() {
  const { settings, services, products, setPreselectedService } = useCms();
  const navigate = useNavigate();

  useEffect(() => {
    setWebMcpSnapshotGetter(() => ({
      settings,
      services,
      products,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      onNavigate: (target) => navigate(target),
      onPrefillService: (label) => setPreselectedService(label),
    }));
    registerAmaniWebMcpTools();
  }, [settings, services, products, navigate, setPreselectedService]);

  return null;
}

function AnimatedRoutes() {
  const location = useLocation();
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    reapplyGoogleTranslation(260);
  }, [location.pathname]);

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { duration: 0.22, ease: STUDIO_EASE }
        }
      >
        <Routes location={location}>
          <Route path={APP_ROUTES.HOME} element={<HomePage />} />
          <Route path={APP_ROUTES.ABOUT} element={<AboutPage />} />
          <Route path={APP_ROUTES.CONTACT} element={<ContactPage />} />
          <Route path={APP_ROUTES.SERVICE_DETAIL} element={<ServiceDetailPage />} />
          <Route path={APP_ROUTES.PRIVACY} element={<LegalPage type="privacy" />} />
          <Route path={APP_ROUTES.TERMS} element={<LegalPage type="terms" />} />
          <Route
            path={APP_ROUTES.ADMIN}
            element={
              <Suspense
                fallback={
                  <div className="min-h-screen bg-[var(--studio-canvas)] flex items-center justify-center p-6">
                    <div className="text-sm font-mono text-[var(--studio-ink-muted)]">
                      Loading studio administration...
                    </div>
                  </div>
                }
              >
                <AdminDashboardPage />
              </Suspense>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <CmsProvider>
            <BrowserRouter>
              <WebMcpBridge />
              <AnimatedRoutes />
            </BrowserRouter>
          </CmsProvider>
        </ErrorBoundary>
      </MotionConfig>
    </ThemeProvider>
  );
}
