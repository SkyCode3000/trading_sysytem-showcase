import { SymbolSearchFilters } from './symbolSearch/SymbolSearchFilters'
import { useI18n } from '../i18n'
import SymbolSearchFooter from './symbolSearch/SymbolSearchFooter'
import SymbolSearchHeader from './symbolSearch/SymbolSearchHeader'
import {
  isMultiSymbolSearchModalProps,
  isSingleSymbolSearchModalProps,
  type SymbolSearchModalProps,
} from './symbolSearch/SymbolSearchModalTypes'
import { SymbolSearchResults } from './symbolSearch/SymbolSearchResults'
import useSymbolSearchController from './symbolSearch/useSymbolSearchController'
import Modal from './ui/Modal'

export default function SymbolSearchModal(props: SymbolSearchModalProps) {
  const { t } = useI18n()
  const { open, symbols, onClose } = props
  const title = props.title ?? t('symbolSearch.defaultTitle')
  const multiProps = isMultiSymbolSearchModalProps(props) ? props : null
  const singleProps = isSingleSymbolSearchModalProps(props) ? props : null
  const symbolSearch = useSymbolSearchController({
    multiProps,
    onClose,
    open,
    singleProps,
    symbols,
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={title}
      overlayClassName="items-start overflow-y-auto px-3 py-4 md:px-5 md:py-6"
      panelClassName="my-auto h-[min(740px,86vh)] w-[min(1240px,95vw)] overflow-hidden p-0"
    >
      <div className="flex h-full flex-col">
        <SymbolSearchHeader
          countLabel={symbolSearch.headerCountLabel}
          onClose={onClose}
          title={title}
        />
        <SymbolSearchFilters {...symbolSearch.filterProps} />
        <SymbolSearchResults {...symbolSearch.resultsProps} />
        {symbolSearch.footerProps ? <SymbolSearchFooter {...symbolSearch.footerProps} /> : null}
      </div>
    </Modal>
  )
}
