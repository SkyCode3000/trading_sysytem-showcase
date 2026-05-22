import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { readUserSettings, updateUserSettings } from '../lib/userSettings'
import {
  detectBrowserLanguage,
  getMessage,
  isAppLanguage,
  localeOptions,
  type AppLanguage,
  type TranslationKey,
} from './locales'

type TranslationValues = Record<string, string | number>

type I18nContextValue = {
  language: AppLanguage
  languages: typeof localeOptions
  setLanguage: (language: AppLanguage) => void
  t: (key: TranslationKey, values?: TranslationValues) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

const formatMessage = (message: string, values?: TranslationValues) => {
  if (!values) return message
  return message.replace(/\{(\w+)\}/g, (match, key) =>
    values[key] === undefined ? match : String(values[key])
  )
}

const readInitialLanguage = (): AppLanguage => {
  const savedLanguage = readUserSettings().language
  return isAppLanguage(savedLanguage) ? savedLanguage : detectBrowserLanguage()
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(readInitialLanguage)

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const setLanguage = useCallback((nextLanguage: AppLanguage) => {
    setLanguageState(nextLanguage)
    updateUserSettings({ language: nextLanguage })
  }, [])

  const t = useCallback(
    (key: TranslationKey, values?: TranslationValues) =>
      formatMessage(getMessage(language, key), values),
    [language],
  )

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      languages: localeOptions,
      setLanguage,
      t,
    }),
    [language, setLanguage, t],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const value = useContext(I18nContext)
  if (!value) {
    throw new Error('useI18n must be used inside I18nProvider')
  }
  return value
}
