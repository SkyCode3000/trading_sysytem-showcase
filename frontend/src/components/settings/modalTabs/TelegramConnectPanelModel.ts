export type TelegramConnectBotMode = 'auto' | 'workspace_default' | 'personal_bot'

export type TelegramConnectModelInput = {
  botLinkCode: string | null
  botLinkUrl: string | null
  botMode: TelegramConnectBotMode
  canManageTelegram: boolean
  fallbackReady: boolean
  linkedBotLabel: string | null
  linkedChatId: string | null
  linkingBot: boolean
  personalReady: boolean
  saving: boolean
  token: string
  workspaceBotLabel: string
  workspaceBotUrl: string
}

export function buildTelegramConnectModel(input: TelegramConnectModelInput) {
  const activeCodeMode = input.botMode === 'personal_bot' ? 'personal_bot' : 'workspace_default'
  const workspaceCode = activeCodeMode === 'workspace_default' ? input.botLinkCode : null
  const personalCode = activeCodeMode === 'personal_bot' ? input.botLinkCode : null
  const personalBotUrl = personalCode ? input.botLinkUrl ?? '#' : '#'
  const canUseWorkspaceBot = input.canManageTelegram && input.fallbackReady
  const canPrepareWorkspace = canUseWorkspaceBot && !input.saving && !input.linkingBot
  const canConfirmWorkspace =
    canUseWorkspaceBot && Boolean(workspaceCode) && !input.saving && !input.linkingBot
  const canUsePersonalBot =
    input.canManageTelegram && (input.personalReady || input.token.trim().length > 0)
  const canPreparePersonal = canUsePersonalBot && !input.saving && !input.linkingBot
  const canConfirmPersonal =
    input.canManageTelegram && Boolean(personalCode) && !input.saving && !input.linkingBot
  const connectedBotLabel = input.linkedBotLabel ?? input.workspaceBotLabel
  const visibleWorkspaceCode = workspaceCode
  const visibleBotUrl = visibleWorkspaceCode
    ? input.botLinkUrl ?? input.workspaceBotUrl
    : input.workspaceBotUrl

  return {
    activeCodeMode,
    workspaceCode,
    personalCode,
    personalBotUrl,
    canUseWorkspaceBot,
    canPrepareWorkspace,
    canConfirmWorkspace,
    canUsePersonalBot,
    canPreparePersonal,
    canConfirmPersonal,
    connectedBotLabel,
    visibleWorkspaceCode,
    visibleBotUrl,
  }
}
