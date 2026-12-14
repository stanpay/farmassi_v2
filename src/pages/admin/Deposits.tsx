import { Link } from 'react-router-dom'
import { useEffect, useMemo, useState } from 'react'
import { AppShell } from '../../components/layout/AppShell'
import { Header } from '../../components/layout/Header'
import { DepositConfirmExtra } from '../../components/shared/DepositConfirmExtra'
import { FarmFilterChips } from '../../components/shared/FarmFilterChips'
import { OrderItem } from '../../components/shared/OrderItem'
import { groupOrdersByFarm, toOrderListModel, type OrderRow } from '../../lib/orders'
import { supabase } from '../../lib/supabase'
import {
  adminNavWithFarmFilter,
  farmFilterChips,
  matchesFarmFilter,
  useAdminFarmFilter,
  withAdminFarmQuery,
} from '../../lib/useAdminFarmFilter'
import { useOrderDeliveryPlan } from '../../lib/useOrderDeliveryPlan'

export function AdminDeposits() {
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [depositFarmIds, setDepositFarmIds] = useState<Array<string | null>>([])
  const { farmId, setFarmId, catalog } = useAdminFarmFilter()
  const deliveryPlan = useOrderDeliveryPlan()

  async function load() {
    const [orderRes, depositRes] = await Promise.all([
      supabase
        .from('orders')
        .select('*, order_items(*), farms(name, slug)')
        .eq('status', 'pending_deposit')
        .order('created_at', { ascending: false }),
      supabase.from('deposit_transactions').select('farm_id'),
    ])
    setOrders((orderRes.data as OrderRow[]) ?? [])
    setDepositFarmIds(((depositRes.data as { farm_id: string | null }[]) ?? []).map((row) => row.farm_id))
  }

  useEffect(() => {
    void load()
  }, [])

  const farms = useMemo(() => farmFilterChips(catalog, depositFarmIds), [catalog, depositFarmIds])
  const visible = useMemo(
    () => orders.filter((order) => matchesFarmFilter(farmId, order.farm_id)),
    [farmId, orders],
  )
  const groups = useMemo(() => groupOrdersByFarm(visible), [visible])
  const showGroupHeaders = farmId === 'all' && groups.length > 1

  return (
    <AppShell navItems={adminNavWithFarmFilter(farmId)} roleLabel="관리자" settingsPath="/admin/none">
      <Header title="입금 확인" subtitle={`${visible.length}건 대기`} />
      <div className="px-4 pt-4 md:px-6 max-w-3xl mx-auto">
        <Link
          to={withAdminFarmQuery('/admin/deposits/ledger', farmId)}
          className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-3"
        >
          <span className="text-sm text-gray-900">
            입금 내역 원장
          </span>
          <span className="text-sm font-semibold text-primary">열기</span>
        </Link>
      </div>
      <div className="px-4 py-4 md:px-6 max-w-5xl mx-auto space-y-4">
        <FarmFilterChips farms={farms} selectedId={farmId} onSelect={setFarmId} allCount={depositFarmIds.length} />
        {groups.map((group) => (
          <section key={group.farmId} className="space-y-3">
            {showGroupHeaders && (
              <h3 className="font-semibold text-gray-900">
                {group.name}
                <span className="ml-2 text-sm font-normal text-muted">{group.orders.length}건</span>
              </h3>
            )}
            {group.orders.map((order) => (
              <OrderItem
                key={order.id}
                order={{ ...toOrderListModel(order), deliveryPlan: deliveryPlan(order) }}
                emphasizeDepositor
                extra={
                  <DepositConfirmExtra
                    orderId={order.id}
                    farmId={order.farm_id}
                    orderCreatedAt={order.created_at}
                    depositCode={order.deposit_code}
                    dueAmount={order.deposit_due_amount}
                    onConfirmed={() => void load()}
                  />
                }
              />
            ))}
          </section>
        ))}
        {visible.length === 0 && (
          <p className="text-sm text-muted">
            {farmId === 'all' ? '입금 대기 주문이 없습니다.' : '이 농가의 입금 대기 주문이 없습니다.'}
          </p>
        )}
      </div>
    </AppShell>
  )
}
