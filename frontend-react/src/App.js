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
import TabulatorPage from './pages/tabulator/TabulatorPage.jsx';
import AdminPage from './pages/admin/AdminPage.jsx';
import SuperadminPage from './pages/superadmin/SuperadminPage.jsx';
import CommunityHome from './pages/CommunityHome.jsx';
import GrievancePage from './pages/grievance/GrievancePage.jsx';
import DisplayPage from './pages/DisplayPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

function App() {
  return (
    <Routes>
      {/* Projector view runs without the app chrome. */}
      <Route
        path="/display/:eventId?"
        element={
          <ErrorBoundary>
            <DisplayPage />
          </ErrorBoundary>
        }
      />
      <Route
        element={
          <AppShell>
            <Outlet />
          </AppShell>
        }
      >
        <Route path="/" element={<CommunityHome />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/setup-password" element={<SetupPasswordPage />} />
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
