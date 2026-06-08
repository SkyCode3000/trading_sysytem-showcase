import { aiChatMessages } from './en/aiChat'
import { authMessages } from './en/auth'
import { bootMessages } from './en/boot'
import { botBuilderMessages } from './en/botBuilder'
import { botChartMessages } from './en/botChart'
import { botDetailsMessages } from './en/botDetails'
import { botsMessages } from './en/bots'
import { chartMessages } from './en/chart'
import { commonMessages } from './en/common'
import { consoleMessages } from './en/console'
import { editorMessages } from './en/editor'
import { fallbackMessages } from './en/fallback'
import { headerMessages } from './en/header'
import { landingMessages } from './en/landing'
import { modalMessages } from './en/modal'
import { monitorMessages } from './en/monitor'
import { notificationsMessages } from './en/notifications'
import { reportMessages } from './en/report'
import { scanMessages } from './en/scan'
import { scriptSearchMessages } from './en/scriptSearch'
import { settingsMessages } from './en/settings'
import { strategyControlMessages } from './en/strategyControl'
import { strategyHubMessages } from './en/strategyHub'
import { strategyLabMessages } from './en/strategyLab'
import { studioMessages } from './en/studio'
import { symbolSearchMessages } from './en/symbolSearch'
import { themeMessages } from './en/theme'
import { tvLibraryMessages } from './en/tvLibrary'
import { workspaceMessages } from './en/workspace'

export const en = {
  ...aiChatMessages,
  ...authMessages,
  ...bootMessages,
  ...botBuilderMessages,
  ...botChartMessages,
  ...botDetailsMessages,
  ...botsMessages,
  ...chartMessages,
  ...commonMessages,
  ...consoleMessages,
  ...editorMessages,
  ...fallbackMessages,
  ...headerMessages,
  ...landingMessages,
  ...modalMessages,
  ...monitorMessages,
  ...notificationsMessages,
  ...reportMessages,
  ...scanMessages,
  ...scriptSearchMessages,
  ...settingsMessages,
  ...strategyControlMessages,
  ...strategyHubMessages,
  ...strategyLabMessages,
  ...studioMessages,
  ...symbolSearchMessages,
  ...themeMessages,
  ...tvLibraryMessages,
  ...workspaceMessages,
} as const

export type TranslationKey = keyof typeof en
export type Messages = Record<TranslationKey, string>
