import ScriptSearchFilters from './scriptSearch/ScriptSearchFilters'
import ScriptSearchHeader from './scriptSearch/ScriptSearchHeader'
import ScriptSearchResultsPanel from './scriptSearch/ScriptSearchResultsPanel'
import {
  type ScriptKindFilter,
  type ScriptOption,
  type ScriptSelectMeta,
  type ScriptSelectableKind,
} from './scriptSearch/scriptSearchModel'
import useScriptSearchController from './scriptSearch/useScriptSearchController'
import Modal from './ui/Modal'
import { useI18n } from '../i18n'

type ScriptSearchModalProps = {
  open: boolean
  scripts: ScriptOption[]
  activeScriptId: string | null
  onSelect: (scriptId: string, script?: ScriptOption, meta?: ScriptSelectMeta) => void
  onClose: () => void
  onOpenLibrary?: () => void
  allowLibrary?: boolean
  showDiagnostics?: boolean
  showQualityFilter?: boolean
  title?: string
  allowedKinds?: readonly ScriptSelectableKind[]
  defaultKindFilter?: ScriptKindFilter
}

export default function ScriptSearchModal({
  open,
  scripts,
  activeScriptId,
  onSelect,
  onClose,
  onOpenLibrary,
  allowLibrary = false,
  showDiagnostics = false,
  showQualityFilter = false,
  title,
  allowedKinds,
  defaultKindFilter = 'all',
}: ScriptSearchModalProps) {
  const { t } = useI18n()
  const modalTitle = title ?? t('scriptSearch.defaultTitle')
  const scriptSearch = useScriptSearchController({
    open,
    scripts,
    activeScriptId,
    onSelect,
    onClose,
    onOpenLibrary,
    allowLibrary,
    showDiagnostics,
    showQualityFilter,
    allowedKinds,
    defaultKindFilter,
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={modalTitle}
      overlayClassName="overflow-y-auto"
      panelClassName="my-auto h-[min(600px,calc(100dvh-2rem))] w-[min(760px,94vw)] overflow-hidden p-0"
    >
      <div className="flex h-full flex-col">
        <ScriptSearchHeader
          onClose={onClose}
          title={modalTitle}
          {...scriptSearch.headerProps}
        />

        <ScriptSearchFilters
          {...scriptSearch.filterProps}
        />

        <ScriptSearchResultsPanel
          {...scriptSearch.resultsProps}
        />
      </div>
    </Modal>
  )
}
