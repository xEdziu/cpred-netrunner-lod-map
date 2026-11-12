export type Theme = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'cpred.theme'

export function getInitialTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch {
    // brak dostępu do localStorage – używamy domyślnego motywu
  }
  return 'dark'
}

export function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // zapis nieudany – motyw działa tylko w tej sesji
  }
}
