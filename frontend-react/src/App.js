import { lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/pages.css';
import './styles/print.css';
import AppShell from './components/AppShell.jsx';
import ProtectedRouter from './components/ProtectedRouter.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SetupPasswordPage from './pages/SetupPasswordPage.jsx';
import CommunityHome from './pages/CommunityHome.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import AccessibilityPage from './pages/AccessibilityPage.jsx';
import PrivacyPage from './pages/PrivacyPage.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { Skeleton } from './components/ui';

// Staff consoles and the projector view carry the PDF and QR libraries; the public page doesn't need them.
const TabulatorPage = lazy(() => import('./pages/tabulator/TabulatorPage.jsx'));
const AdminPage = lazy(() => import('./pages/admin/AdminPage.jsx'));
const SuperadminPage = lazy(() => import('./pages/superadmin/SuperadminPage.jsx'));
const GrievancePage = lazy(() => import('./pages/grievance/GrievancePage.jsx'));
const DisplayPage = lazy(() => import('./pages/DisplayPage.jsx'));

const pageFallback = <Skeleton lines={6} />;

function App() {
  return (
    <Routes>
      {/* Projector view runs without the app chrome. */}
      <Route
        path="/display/:eventId?"
        element={
          <ErrorBoundary>
            <Suspense fallback={pageFallback}>
              <DisplayPage />
            </Suspense>
          </ErrorBoundary>
        }
      />
      <Route
        element={
          <AppShell>
            <Suspense fallback={pageFallback}>
              <Outlet />
            </Suspense>
          </AppShell>
        }
      >
        <Route path="/" element={<CommunityHome />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/setup-password" element={<SetupPasswordPage />} />
        <Route path="/accessibility" element={<AccessibilityPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route
          path="/tabulator"
          element={
            <ProtectedRouter roles={['tabulator']}>
              <TabulatorPage />
            </ProtectedRouter>
          }
        />
        <Route
          path="/tabulate/:eventId"
          element={
            <ProtectedRouter roles={['tabulator']}>
              <TabulatorPage />
            </ProtectedRouter>
          }
        />
        <Route path="/tallier" element={<Navigate to="/tabulator" replace />} />
        <Route path="/tallier/:eventId" element={<Navigate to="/tabulator" replace />} />
        <Route
          path="/grievance"
          element={
            <ProtectedRouter roles={['grievance']}>
              <GrievancePage />
            </ProtectedRouter>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRouter roles={['admin']}>
              <AdminPage />
            </ProtectedRouter>
          }
        />
        <Route
          path="/superadmin"
          element={
            <ProtectedRouter roles={['superadmin']}>
              <SuperadminPage />
            </ProtectedRouter>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default App;
