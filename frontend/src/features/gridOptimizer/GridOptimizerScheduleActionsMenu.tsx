import { Pencil, Play, Power, Trash2 } from 'lucide-react'
import type { RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { OptimizerSchedule } from '../../lib/api'
import { useI18n } from '../../i18n'

interface GridOptimizerScheduleActionsMenuProps {
  schedule: OptimizerSchedule | null
  position: { top: number; left: number } | null
  menuRef: RefObject<HTMLDivElement>
  onCloseMenu: () => void
  onEditSchedule: (schedule: OptimizerSchedule) => void
  onToggleEnabled: (schedule: OptimizerSchedule) => void
  onRunNow: (schedule: OptimizerSchedule) => void
  onDeleteSchedule: (schedule: OptimizerSchedule) => void
}

export default function GridOptimizerScheduleActionsMenu({
  schedule,
  position,
  menuRef,
  onCloseMenu,
  onEditSchedule,
  onToggleEnabled,
  onRunNow,
  onDeleteSchedule,
}: GridOptimizerScheduleActionsMenuProps) {
  const { t } = useI18n()
  if (!schedule || !position) return null

  return createPortal(
    <div
      ref={menuRef}
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        width: 176,
        zIndex: 90,
      }}
      className="rounded-[16px] border border-border/85 bg-[hsl(var(--panel-bg))] p-1 shadow-[0_18px_36px_hsl(var(--shadow)/0.32)]"
    >
      <button
        type="button"
        onClick={() => {
          onCloseMenu()
          onEditSchedule(schedule)
        }}
        className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
      >
        <Pencil size={14} className="text-muted-foreground" />
        {t('scan.schedules.edit')}
      </button>
      <button
        type="button"
        onClick={() => {
          onCloseMenu()
          onRunNow(schedule)
        }}
        className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
      >
        <Play size={14} className="text-muted-foreground" />
        {t('scan.schedules.runNow')}
      </button>
      <button
        type="button"
        onClick={() => {
          onCloseMenu()
          onToggleEnabled(schedule)
        }}
        className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
      >
        <Power size={14} className="text-muted-foreground" />
        {schedule.enabled ? t('scan.schedules.pause') : t('scan.schedules.resume')}
      </button>
      <button
        type="button"
        onClick={() => {
          onCloseMenu()
          onDeleteSchedule(schedule)
        }}
        className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm text-[hsl(var(--tv-red))] transition hover:bg-[hsl(var(--tv-red)/0.12)]"
      >
        <Trash2 size={14} />
        {t('scan.schedules.delete')}
      </button>
    </div>,
    document.body,
  )
}
