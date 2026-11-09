import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Qorong'i/yorug' rejim. Boshlang'ich holat index.html dagi skriptda o'rnatiladi. */
export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light');
    } catch {
      /* private rejim: saqlanmasa ham ishlayveradi */
    }
  }, [dark]);
  return { dark, toggle: () => setDark((d) => !d) };
}

export function ThemeToggle() {
  const { t } = useTranslation();
  const { dark, toggle } = useTheme();
  const label = dark ? t('theme.toLight') : t('theme.toDark');
  return (
    <button type="button" onClick={toggle} className="btn-ghost !px-3" aria-label={label} title={label}>
      <span aria-hidden="true">{dark ? '☀️' : '🌙'}</span>
    </button>
  );
}
