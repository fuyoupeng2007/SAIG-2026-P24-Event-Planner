import {useEffect, useState} from 'react'
import {Moon, Sun} from 'lucide-react'

export type ThemeMode = 'light' | 'dark'
const STORAGE_KEY = 'heritage_theme'

export function readStoredTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {}
  return 'light'
}

export function applyTheme(mode: ThemeMode) {
  document.documentElement.setAttribute('data-theme', mode)
  try {
    localStorage.setItem(STORAGE_KEY, mode)
  } catch {}
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', mode === 'dark' ? '#181312' : '#faf6f0')
  }
}

export function ThemeToggle({
  lang = 'zh',
  className = '',
}: {
  lang?: 'zh' | 'en'
  className?: string
}) {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const initial = readStoredTheme()
    document.documentElement.setAttribute('data-theme', initial)
    return initial
  })

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  const next: ThemeMode = theme === 'light' ? 'dark' : 'light'
  const label =
    lang === 'en'
      ? theme === 'light' ? 'Dark' : 'Light'
      : theme === 'light' ? '深色' : '浅色'
  const title =
    lang === 'en'
      ? `Switch to ${next} mode`
      : `切换至${next === 'dark' ? '深色' : '浅色'}模式`

  return (
    <button
      type="button"
      className={`theme-toggle-btn ${className}`.trim()}
      onClick={() => setTheme(next)}
      aria-label={title}
      title={title}
      aria-pressed={theme === 'dark'}
    >
      {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
      <span>{label}</span>
    </button>
  )
}
