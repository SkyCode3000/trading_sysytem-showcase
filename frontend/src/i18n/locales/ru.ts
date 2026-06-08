import type { Messages } from './en'
import { aiChatMessages } from './ru/aiChat'
import { authMessages } from './ru/auth'
import { bootMessages } from './ru/boot'
import { botBuilderMessages } from './ru/botBuilder'
import { botChartMessages } from './ru/botChart'
import { botDetailsMessages } from './ru/botDetails'
import { botsMessages } from './ru/bots'
import { chartMessages } from './ru/chart'
import { commonMessages } from './ru/common'
import { consoleMessages } from './ru/console'
import { editorMessages } from './ru/editor'
import { fallbackMessages } from './ru/fallback'
import { headerMessages } from './ru/header'
import { landingMessages } from './ru/landing'
import { modalMessages } from './ru/modal'
import { monitorMessages } from './ru/monitor'
import { notificationsMessages } from './ru/notifications'
import { reportMessages } from './ru/report'
import { scanMessages } from './ru/scan'
import { scriptSearchMessages } from './ru/scriptSearch'
import { settingsMessages } from './ru/settings'
import { strategyControlMessages } from './ru/strategyControl'
import { strategyHubMessages } from './ru/strategyHub'
import { strategyLabMessages } from './ru/strategyLab'
import { studioMessages } from './ru/studio'
import { symbolSearchMessages } from './ru/symbolSearch'
import { themeMessages } from './ru/theme'
import { tvLibraryMessages } from './ru/tvLibrary'
import { workspaceMessages } from './ru/workspace'

export const ru = {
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
} satisfies Messages
