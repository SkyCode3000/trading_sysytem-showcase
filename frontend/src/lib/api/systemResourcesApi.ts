import { client } from '../apiClient'
import type { AdminResourceSnapshotResponse } from '../apiTypes'

export const systemResourcesApi = {
  async adminResourceSnapshot(): Promise<AdminResourceSnapshotResponse> {
    const response = await client.get<AdminResourceSnapshotResponse>('/v1/admin/resources', {
      timeout: 12_000,
    })
    return response.data
  },
}
