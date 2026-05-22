import { en, type TranslationKey } from './en'
import { ru } from './ru'

export { type TranslationKey } from './en'

export const DEFAULT_LOCALE = 'en'

export const localeCatalog = {
  en: {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    messages: en,
  },
  ru: {
    code: 'ru',
    label: 'Russian',
    nativeLabel: 'Русский',
    messages: ru,
  },
} as const

export type AppLanguage = keyof typeof localeCatalog

export const localeOptions = Object.values(localeCatalog).map(({ code, label, nativeLabel }) => ({
  code,
  label,
  nativeLabel,
}))

export const isAppLanguage = (value: unknown): value is AppLanguage =>
  typeof value === 'string' && value in localeCatalog

export const detectBrowserLanguage = (): AppLanguage => {
  if (typeof window === 'undefined') return DEFAULT_LOCALE
  const browserLocale = window.navigator.language.toLowerCase()
  const exactLocale = browserLocale.split('-')[0]
  return isAppLanguage(exactLocale) ? exactLocale : DEFAULT_LOCALE
}

export const getMessage = (language: AppLanguage, key: TranslationKey) =>
  localeCatalog[language].messages[key] ?? localeCatalog[DEFAULT_LOCALE].messages[key]
