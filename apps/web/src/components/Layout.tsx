import { Link, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Role } from '@learnarena/shared';
import { useAuth } from '../features/auth/AuthContext';
import { ThemeToggle } from './theme';

export function Layout() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2 dark:focus:bg-slate-900">
        Asosiy kontentga o'tish
      </a>
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
        <nav className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2" aria-label="Asosiy">
          <Link to="/" className="mr-auto text-lg font-bold text-brand-600">
            {t('app.name')}
          </Link>
          {user?.role === Role.ADMIN && (
            <Link to="/admin" className="btn-ghost">
              {t('nav.admin')}
            </Link>
          )}
          <ThemeToggle />
          {user ? (
            <button type="button" className="btn-ghost" onClick={() => void logout()}>
              {t('nav.logout')}
            </button>
          ) : (
            <Link to="/login" className="btn-ghost">
              {t('nav.login')}
            </Link>
          )}
        </nav>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
