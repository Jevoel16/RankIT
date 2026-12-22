import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { OAuthButtons, oauthErrorMessage } from '../components/OAuth';
import { Button, FormField } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { homePathForRole } from '../utils/roles';
import usePageTitle from '../hooks/usePageTitle';

export default function LoginPage() {
  usePageTitle('Sign in');
  const { login, isAuthenticated, sessionChecked, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  // Results of a Google/GitHub round trip come back as ?oauth=pending or ?oauth_error=<code>.
  const oauthError = searchParams.get('oauth_error');
  const oauthPending = searchParams.get('oauth') === 'pending';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  // One message at a time: a sign-in error replaces whatever the page opened with.
  const [notice, setNotice] = useState(() => {
    if (oauthError) return { tone: 'error', text: oauthErrorMessage(oauthError) };
    if (location.state?.notice) return { tone: 'error', text: location.state.notice };
    if (oauthPending) {
      return { tone: 'success', text: "You're signed up. An admin will assign your role, then you can sign in." };
    }
    if (location.state?.success) return { tone: 'success', text: location.state.success };
    return null;
  });
  const [loading, setLoading] = useState(false);

  // Wait for /users/me: a cached profile may belong to a session that already ended.
  if (isAuthenticated && sessionChecked) {
    return <Navigate to={homePathForRole(user?.role)} replace />;
  }

  const onSubmit = async (event) => {
    event.preventDefault();
    setNotice(null);
    setLoading(true);

    try {
      const payload = await login(username.trim(), password);
      // Return to the page that sent the user here; the route guard re-checks the role.
      const from = location.state?.from;
      navigate(from && from !== '/login' ? from : homePathForRole(payload.user.role), { replace: true });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="auth">
      <div className="auth__card">
        <header className="auth__header">
          <img src="/logo.svg" alt="" width="48" height="48" />
          <h1>Staff sign in</h1>
          <p className="muted">New here? Continue with Google or GitHub to create your account.</p>
        </header>

        {notice && (
          <p
            className={`form-message form-message--${notice.tone}`}
            role={notice.tone === 'error' ? 'alert' : 'status'}
          >
            {notice.text}
          </p>
        )}

        <OAuthButtons />

        <form className="form-stack auth__password" onSubmit={onSubmit}>
          <p className="oauth__divider">
            <span>or use your password</span>
          </p>
          <FormField label="Username" hint="Your Google or GitHub username, e.g. maria.santos" required>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={100}
            />
          </FormField>
          <FormField label="Password" required>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </FormField>

          <Button type="submit" variant="primary" size="lg" block loading={loading}>
            Sign in
          </Button>
        </form>

        <p className="muted auth__note">
          Signing in uses cookies. They keep you signed in for up to 12 hours and remember this browser for 30 days. See{' '}
          <Link to="/privacy">Privacy</Link>.
        </p>
      </div>
    </section>
  );
}
