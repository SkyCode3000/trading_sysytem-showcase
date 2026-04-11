import type { Dispatch, SetStateAction } from 'react'
import { cn } from '../../lib/cn'
import Checkbox from '../../components/ui/Checkbox'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import { OptionChipButton } from './GridOptimizerBuilderSetupAtoms'
import { SCHEDULE_WEEKDAYS } from './gridOptimizerBuilderSetupModel'
import {
  builderFieldLabelClass,
  builderSectionClass,
  type SpinEditRenderer,
} from './gridOptimizerBuilderSetupShared'
import type { ScheduleCadenceKind } from './types'

type GridOptimizerScheduleSetupPanelProps = {
  scheduleName: string
  setScheduleName: Dispatch<SetStateAction<string>>
  scheduleEnabled: boolean
  setScheduleEnabled: Dispatch<SetStateAction<boolean>>
  scheduleTimezone: string
  scheduleCadenceKind: ScheduleCadenceKind
  setScheduleCadenceKind: Dispatch<SetStateAction<ScheduleCadenceKind>>
  scheduleIntervalMinutes: number
  setScheduleIntervalMinutes: Dispatch<SetStateAction<number>>
  scheduleTimeOfDay: string
  setScheduleTimeOfDay: Dispatch<SetStateAction<string>>
  scheduleWeekdays: number[]
  toggleScheduleWeekday: (weekday: number) => void
  renderSpinEdit: SpinEditRenderer
}

export default function GridOptimizerScheduleSetupPanel({
  scheduleName,
  setScheduleName,
  scheduleEnabled,
  setScheduleEnabled,
  scheduleTimezone,
  scheduleCadenceKind,
  setScheduleCadenceKind,
  scheduleIntervalMinutes,
  setScheduleIntervalMinutes,
  scheduleTimeOfDay,
  setScheduleTimeOfDay,
  scheduleWeekdays,
  toggleScheduleWeekday,
  renderSpinEdit,
}: GridOptimizerScheduleSetupPanelProps) {
  return (
    <section className={cn(builderSectionClass, 'mt-3 space-y-3')}>
      <div className="flex items-center justify-between gap-3">
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Scheduler</div>
        <Checkbox
          checked={scheduleEnabled}
          onChange={setScheduleEnabled}
          label="Enabled"
          className="items-center"
          labelClassName="text-sm font-medium leading-none"
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_180px]">
        <div className="space-y-2">
          <label className={builderFieldLabelClass}>Schedule name</label>
          <Input
            value={scheduleName}
            onChange={(event) => setScheduleName(event.target.value)}
            placeholder="Regular optimizer scan"
            className="h-10"
          />
        </div>
        <div className="space-y-2">
          <label className={builderFieldLabelClass}>Cadence</label>
          <Select
            value={scheduleCadenceKind}
            onChange={(event) => setScheduleCadenceKind(event.target.value as ScheduleCadenceKind)}
            className="h-10"
          >
            <option value="interval">Every interval</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </Select>
        </div>
      </div>

      {scheduleCadenceKind === 'interval' ? (
        <div className="grid gap-3 xl:grid-cols-[180px_minmax(0,1fr)] xl:items-end">
          <div className="space-y-2">
            <label className={builderFieldLabelClass}>Every (minutes)</label>
            {renderSpinEdit(
              scheduleIntervalMinutes,
              (next) => setScheduleIntervalMinutes(Math.max(5, Math.trunc(next))),
              {
                min: 5,
                step: 5,
                fallbackValue: 240,
                className: 'h-10 w-full',
                align: 'right',
              },
            )}
          </div>
          <div className="pb-1 text-xs text-muted-foreground">
            Uses timezone <span className="font-medium text-foreground">{scheduleTimezone}</span>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 xl:grid-cols-[180px_minmax(0,1fr)] xl:items-end">
            <div className="space-y-2">
              <label className={builderFieldLabelClass}>At time</label>
              <Input
                type="time"
                value={scheduleTimeOfDay}
                onChange={(event) => setScheduleTimeOfDay(event.target.value)}
                className="h-10"
              />
            </div>
            <div className="pb-1 text-xs text-muted-foreground">
              Triggers in timezone <span className="font-medium text-foreground">{scheduleTimezone}</span>
            </div>
          </div>

          {scheduleCadenceKind === 'weekly' ? (
            <div className="space-y-2">
              <label className={builderFieldLabelClass}>Weekdays</label>
              <div className="flex flex-wrap gap-2">
                {SCHEDULE_WEEKDAYS.map((weekday) => (
                  <OptionChipButton
                    key={weekday.value}
                    active={scheduleWeekdays.includes(weekday.value)}
                    onClick={() => toggleScheduleWeekday(weekday.value)}
                  >
                    {weekday.label}
                  </OptionChipButton>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}
