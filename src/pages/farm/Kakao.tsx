import { useFarmWorkspace } from '../../lib/farmWorkspace'
import { AdminAlimtalkLogs } from '../admin/AlimtalkLogs'

export function FarmKakao() {
  const { farm } = useFarmWorkspace()
  return <AdminAlimtalkLogs scopedFarmId={farm.id} />
}
