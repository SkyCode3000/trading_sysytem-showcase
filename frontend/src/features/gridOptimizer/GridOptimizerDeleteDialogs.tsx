import type { Dispatch, SetStateAction } from 'react'
import type { OptimizerSchedule } from '../../lib/api'
import DeleteOptimizerScheduleModal from '../../components/DeleteOptimizerScheduleModal'
import DeleteRunModal from '../../components/DeleteRunModal'
import type useGridOptimizerController from './useGridOptimizerController'
import type useGridOptimizerSchedules from './useGridOptimizerSchedules'

type GridOptimizerDeleteDialogsProps = {
  controller: ReturnType<typeof useGridOptimizerController>
  schedules: ReturnType<typeof useGridOptimizerSchedules>
  deleteScheduleCandidate: OptimizerSchedule | null
  setDeleteScheduleCandidate: Dispatch<SetStateAction<OptimizerSchedule | null>>
}

export default function GridOptimizerDeleteDialogs({
  controller,
  schedules,
  deleteScheduleCandidate,
  setDeleteScheduleCandidate,
}: GridOptimizerDeleteDialogsProps) {
  return (
    <>
      <DeleteRunModal
        deleteCandidate={controller.deleteCandidate}
        isDeletingRun={controller.isDeletingRun}
        onClose={() => controller.setDeleteCandidate(null)}
        onDelete={() => void controller.handleDeleteRun()}
      />
      <DeleteOptimizerScheduleModal
        schedule={deleteScheduleCandidate}
        isDeleting={schedules.isDeletingSchedule}
        onClose={() => setDeleteScheduleCandidate(null)}
        onDelete={async () => {
          if (!deleteScheduleCandidate) return
          const deleted = await schedules.handleDeleteSchedule(deleteScheduleCandidate)
          if (deleted) {
            setDeleteScheduleCandidate(null)
          }
        }}
      />
    </>
  )
}
