import { ArrowRight, ShieldAlert } from 'lucide-react'
import { useI18n } from '../../i18n'
import type { WorkspaceTab } from '../../lib/userSettings'
import { workspaceAccessRules } from '../../lib/workspaceAccess'
import { WORKSPACE_TITLE_META } from '../header/workspaceNavModel'

type WorkspaceAccessDeniedProps = {
  activeTab: WorkspaceTab
  fallbackTab: WorkspaceTab | null
  onOpenFallback: (tab: WorkspaceTab) => void
}

export default function WorkspaceAccessDenied({
  activeTab,
  fallbackTab,
  onOpenFallback,
}: WorkspaceAccessDeniedProps) {
  const { t } = useI18n()
  const activeRule = workspaceAccessRules[activeTab]
  const fallbackMeta = fallbackTab ? WORKSPACE_TITLE_META[fallbackTab] : null
  const fallbackLabel = fallbackTab && fallbackMeta ? t(fallbackMeta.primaryKey) : ''

  return (
    <main className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
      <section className="w-full rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-4 py-4 shadow-[0_12px_30px_hsl(var(--shadow)/0.10)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--primary)/0.10)] text-primary">
              <ShieldAlert size={19} />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                {t(activeRule.labelKey)}
              </div>
              <h2 className="mt-1 text-base font-semibold text-foreground">
                {fallbackTab
                  ? t('workspace.accessDenied.title')
                  : t('workspace.accessDenied.noWorkspacesTitle')}
              </h2>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                {fallbackTab
                  ? t('workspace.accessDenied.copy')
                  : t('workspace.accessDenied.noWorkspacesCopy')}
              </p>
            </div>
          </div>

          {fallbackTab ? (
            <button
              type="button"
              onClick={() => onOpenFallback(fallbackTab)}
              className="inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-lg border border-[hsl(var(--primary)/0.28)] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-[0_12px_26px_hsl(var(--primary)/0.18)] transition hover:bg-primary/90"
            >
              <span>{t('workspace.accessDenied.openFallback', { workspace: fallbackLabel })}</span>
              <ArrowRight size={14} />
            </button>
          ) : null}
        </div>
      </section>
    </main>
  )
}
