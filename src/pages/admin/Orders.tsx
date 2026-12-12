import { useEffect, useMemo, useState } from 'react'
import { AppShell } from '../../components/layout/AppShell'
import { Header } from '../../components/layout/Header'
import { FarmFilterChips } from '../../components/shared/FarmFilterChips'
import { OrderItem } from '../../components/shared/OrderItem'
import { OrderStatusSelect } from '../../components/shared/OrderStatusSelect'
import { OrderStatusFilterChips, type StatusFilterId } from '../../components/shared/OrderStatusFilterChips'
import { adminNavItems } from '../../config/adminNav'
import { farmsFromOrders, groupOrdersByFarm, toOrderListModel, type OrderRow } from '../../lib/orders'
import { supabase } from '../../lib/supabase'
import { useOrderDeliveryPlan } from '../../lib/useOrderDeliveryPlan'

export function AdminOrders() {
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [farmId, setFarmId] = useState<string | 'all'>('all')
  const [status, setStatus] = useState<StatusFilterId>('all')
  const deliveryPlan = useOrderDeliveryPlan()

  async function load() {
    const { data } = await supabase
      .from('orders')
      .select('*, order_items(*), shipments(*), farms(name, slug)')
      .order('created_at', { ascending: false })
    setOrders((data as OrderRow[]) ?? [])
  }

  useEffect(() => {
    void load()
  }, [])

  const farms = useMemo(() => farmsFromOrders(orders), [orders])
  const farmFiltered = useMemo(
    () => (farmId === 'all' ? orders : orders.filter((order) => order.farm_id === farmId)),
    [farmId, orders],
  )
  const visible = useMemo(
    () => (status === 'all' ? farmFiltered : farmFiltered.filter((order) => order.status === status)),
    [farmFiltered, status],
  )
  const groups = useMemo(() => groupOrdersByFarm(visible), [visible])
  const showGroupHeaders = farmId === 'all' && groups.length > 1

  useEffect(() => {
    if (farmId !== 'all' && !farms.some((farm) => farm.id === farmId)) {
      setFarmId('all')
    }
  }, [farmId, farms])

  return (
    <AppShell navItems={adminNavItems} roleLabel="관리자" settingsPath="/admin/none">
      <Header title="주문" subtitle={`${visible.length}건`} />
      <div className="px-4 py-4 md:px-6 max-w-5xl mx-auto space-y-4">
        <div className="space-y-2">
          <FarmFilterChips farms={farms} selectedId={farmId} onSelect={setFarmId} allCount={orders.length} />
          <OrderStatusFilterChips orders={farmFiltered} selectedId={status} onSelect={setStatus} />
        </div>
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
                extra={
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <OrderStatusSelect orderId={order.id} status={order.status} onChanged={load} />
                  </div>
                }
              />
            ))}
          </section>
        ))}
        {visible.length === 0 && (
          <p className="text-center text-muted py-8">
            {status === 'all' ? '주문이 없습니다' : '해당 상태의 주문이 없습니다'}
          </p>
        )}
      </div>
    </AppShell>
  )
}
