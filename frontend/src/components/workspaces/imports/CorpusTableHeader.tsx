import { DEBUG_TABLE_GRID } from './CorpusTableLayout'

export default function CorpusTableHeader() {
  return (
    <div className="border-b border-border/70 px-3 py-2">
      <div className={`${DEBUG_TABLE_GRID} text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground`}>
        <span>Status</span>
        <span>Script</span>
        <span>Parser</span>
        <span>IR</span>
        <span>GPU exact</span>
        <span>GPU fast</span>
        <span>Golden/CPU</span>
        <span>XLSX/CPU</span>
        <span>Logs/CPU</span>
        <span>Table/CPU</span>
        <span>CPU/GPU exact</span>
        <span>CPU/Fast GPU</span>
        <span>Perf</span>
        <span>CPU</span>
        <span>Exact ms</span>
        <span>Fast ms</span>
        <span>Updated</span>
        <span>Visual</span>
        <span>Notes</span>
        <span>Actions</span>
      </div>
    </div>
  )
}
