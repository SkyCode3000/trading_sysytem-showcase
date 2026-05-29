import { preflightApiHealth } from './apiClient'
import { accountApi } from './api/accountApi'
import { aiApi } from './api/aiApi'
import { botApi } from './api/botApi'
import { controlApi } from './api/controlApi'
import { databaseAdminApi } from './api/databaseAdminApi'
import { globalSettingsApi } from './api/globalSettingsApi'
import { marketApi } from './api/marketApi'
import { notificationApi } from './api/notificationApi'
import { observabilityApi } from './api/observabilityApi'
import { optimizerApi } from './api/optimizerApi'
import { runtimeApi } from './api/runtimeApi'
import { scriptApi } from './api/scriptApi'
import { systemResourcesApi } from './api/systemResourcesApi'
import { tradingViewApi } from './api/tradingViewApi'

export {
  API_BASE_URL,
  ApiClientError,
  TV_COLLECTOR_API_BASE_URL,
  refreshAccessToken,
} from './apiClient'
export type {
  ApiErrorPayload,
  ApiRateLimitHeaders,
  AuthResponse,
  RequestOptions,
} from './apiClient'
export type * from './apiTypes'

export const api = {
  ...tradingViewApi,

  async health(): Promise<void> {
    await preflightApiHealth()
  },

  ...accountApi,
  ...notificationApi,

  ...marketApi,
  ...runtimeApi,

  ...scriptApi,
  ...optimizerApi,

  ...botApi,
  ...controlApi,
  ...aiApi,
  ...globalSettingsApi,
  ...systemResourcesApi,
  ...databaseAdminApi,
  ...observabilityApi,
}
