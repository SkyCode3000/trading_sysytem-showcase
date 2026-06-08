import DatabaseManagerTableSection from './DatabaseManagerTableSection'
import DatabaseTablesSidebar from './DatabaseTablesSidebar'
import SqlHistoryPanel from './SqlHistoryPanel'
import { useDatabaseManagerController } from './useDatabaseManagerController'

export default function DatabaseManagerPanel({ canManage }: { canManage: boolean }) {
  const controller = useDatabaseManagerController(canManage)

  return (
    <div className="space-y-4">
      <SqlHistoryPanel />

      <div className="grid min-h-[680px] gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
        <DatabaseTablesSidebar
          filteredTables={controller.filteredTables}
          loadingTables={controller.loadingTables}
          selectedKey={controller.selectedKey}
          tableQuery={controller.tableQuery}
          onLoadTables={() => void controller.loadTables()}
          onSelectTable={controller.selectTable}
          onTableQueryChange={controller.setTableQuery}
        />
        <DatabaseManagerTableSection controller={controller} />
      </div>
    </div>
  )
}
