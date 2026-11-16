import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import usePageTitle from '../hooks/usePageTitle';
import { homePathForRole } from '../utils/roles';

export default function NotFoundPage() {
  const { isAuthenticated, user } = useAuth();
  usePageTitle('Page not found');

  return (
    <section className="auth">
      <div className="auth__card">
        <header className="auth__header">
          <h1>Page not found</h1>
          <p className="muted">Nothing is ranked at this address. The link may be old or mistyped.</p>
        </header>
        <Link className="ui-btn ui-btn--primary" to={isAuthenticated ? homePathForRole(user?.role) : '/'}>
          {isAuthenticated ? 'Back to your console' : 'Back to live rankings'}
        </Link>
      </div>
    </section>
  );
}
