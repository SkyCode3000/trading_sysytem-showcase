import type { SandboxTableData } from '../../lib/apiTypes'

export interface PendingChatArtifacts {
  images: string[]
  tables: SandboxTableData[]
}

export const appendToolArtifactsForRender = (
  pending: PendingChatArtifacts,
  next: PendingChatArtifacts,
): PendingChatArtifacts => ({
  images: pending.images.concat(next.images),
  tables: pending.tables.concat(next.tables),
})
