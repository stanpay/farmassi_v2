import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { DemoQuotaExceededDialog } from './components/demo/DemoQuotaExceededDialog'
import { ApiErrorNotice } from './components/shared/ApiErrorNotice'
import { GoogleAnalytics } from './components/shared/GoogleAnalytics'
import { KakaoPixel } from './components/shared/KakaoPixel'
import { NativeShareListener } from './components/shared/NativeShareListener'
import { RedirectToFarmWorkspace, RequireAdmin, RequireAuth, RequireFarmWorkspace } from './components/auth/Guards'
import { LoginSheetProvider } from './components/auth/LoginSheet'
import { ProfileCompletionProvider } from './components/auth/ProfileCompletionProvider'
import { DemoFarmGate } from './pages/DemoFarm'
import { Landing } from './pages/Landing'
import {
  DEMO_ORDER_CREATE_FARM_ID,
  DEMO_ORDER_CREATE_PATH,
  DEMO_STORE_PATH,
} from './lib/demoOrderCreate'
import { AccountCopyPage, LegacyAccountCopyRedirect } from './pages/AccountCopyPage'
import { Login } from './pages/auth/Login'
import { AuthCallback } from './pages/auth/AuthCallback'
import { AdminLogin } from './pages/auth/AdminLogin'
import { Terms } from './pages/legal/Terms'
import { Privacy } from './pages/legal/Privacy'
import { DemoFarmStorePage, FarmStore } from './pages/order/FarmStore'
import { FarmLanding } from './pages/order/FarmLanding'
import { Checkout } from './pages/order/Checkout'
import { OrderComplete } from './pages/order/OrderComplete'
import { MyPage } from './pages/me/MyPage'
import { MyProfile } from './pages/me/MyProfile'
import { MyAddresses } from './pages/me/MyAddresses'
import { MyOrders } from './pages/me/MyOrders'
import { MyOrderDetail } from './pages/me/MyOrderDetail'
import { AdminFarmLayout } from './lib/farmWorkspace'
import { FarmDashboard } from './pages/farm/Dashboard'
import { FarmOrders } from './pages/farm/Orders'
import { FarmOrderCreate } from './pages/farm/OrderCreate'
import { FarmCustomers } from './pages/farm/Customers'
import { FarmDeposits } from './pages/farm/Deposits'
import { FarmDepositLedger } from './pages/farm/DepositLedger'
import { FarmDelivery, FarmShippingManual } from './pages/farm/Delivery'
import { FarmShippingHistory } from './pages/farm/ShippingHistory'
import { FarmProducts } from './pages/farm/Products'
import { FarmSettings } from './pages/farm/Settings'
import { FarmAutoSms } from './pages/farm/AutoSms'
import { FarmKakao } from './pages/farm/Kakao'
import { AdminDashboard } from './pages/admin/Dashboard'
import { AdminFarms } from './pages/admin/Farms'
import { AdminFarmListOrder } from './pages/admin/FarmListOrder'
import { AdminOrders } from './pages/admin/Orders'
import { AdminCustomers } from './pages/admin/Customers'
import { AdminDepositLedger } from './pages/admin/DepositLedger'
import { AdminDeposits } from './pages/admin/Deposits'
import { AdminKakao } from './pages/admin/Kakao'
import { AdminAlimtalkLogs } from './pages/admin/AlimtalkLogs'
import { AdminShipments } from './pages/admin/Shipments'
import { AdminShippingHistory } from './pages/admin/ShippingHistory'
import { AdminShippingManual } from './pages/admin/ShippingManual'

function RedirectLegacyStore({ suffix = '' }: { suffix?: string }) {
  const { farmSlug = '' } = useParams()
  return <Navigate to={`/farm/${farmSlug}${suffix}`} replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <GoogleAnalytics />
      <KakaoPixel />
      <NativeShareListener />
      <LoginSheetProvider>
        <ProfileCompletionProvider>
        <ApiErrorNotice />
        <DemoQuotaExceededDialog />
        <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path={DEMO_STORE_PATH} element={<DemoFarmStorePage />} />
        <Route path={DEMO_ORDER_CREATE_PATH} element={<DemoFarmGate />}>
          <Route index element={<Navigate to="orders/new" replace />} />
          <Route path="home" element={<FarmDashboard />} />
          <Route path="delivery" element={<FarmDelivery />} />
          <Route path="delivery/manual" element={<FarmShippingManual />} />
          <Route path="delivery/history" element={<FarmShippingHistory />} />
          <Route path="orders" element={<FarmOrders />} />
          <Route path="orders/new" element={<FarmOrderCreate />} />
          <Route path="products" element={<FarmProducts />} />
          <Route path="customers" element={<FarmCustomers />} />
          <Route path="deposits" element={<FarmDeposits />} />
          <Route path="deposits/ledger" element={<FarmDepositLedger />} />
          <Route path="kakao" element={<FarmKakao />} />
          <Route path="auto-sms" element={<FarmAutoSms />} />
          <Route path="settings" element={<FarmSettings />} />
        </Route>
        <Route
          path={`/admin/farms/${DEMO_ORDER_CREATE_FARM_ID}/orders/new`}
          element={<Navigate to={`${DEMO_ORDER_CREATE_PATH}/orders/new`} replace />}
        />
        <Route path="/a" element={<LegacyAccountCopyRedirect />} />
        <Route path="/login" element={<Login />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/o/:farmSlug" element={<RedirectLegacyStore />} />
        <Route path="/o/:farmSlug/checkout" element={<RedirectLegacyStore suffix="/checkout" />} />
        <Route path="/farm" element={<RedirectToFarmWorkspace />} />
        <Route path="/farm/products" element={<RedirectToFarmWorkspace suffix="/products" />} />
        <Route path="/farm/orders" element={<RedirectToFarmWorkspace suffix="/orders" />} />
        <Route path="/farm/orders/new" element={<RedirectToFarmWorkspace suffix="/orders/new" />} />
        <Route path="/farm/customers" element={<RedirectToFarmWorkspace suffix="/customers" />} />
        <Route path="/farm/deposits" element={<RedirectToFarmWorkspace suffix="/deposits" />} />
        <Route path="/farm/deposits/ledger" element={<RedirectToFarmWorkspace suffix="/deposits/ledger" />} />
        <Route path="/farm/delivery" element={<RedirectToFarmWorkspace suffix="/delivery" />} />
        <Route path="/farm/delivery/manual" element={<RedirectToFarmWorkspace suffix="/delivery/manual" />} />
        <Route path="/farm/kakao" element={<RedirectToFarmWorkspace suffix="/kakao" />} />
        <Route path="/farm/auto-sms" element={<RedirectToFarmWorkspace suffix="/auto-sms" />} />
        <Route path="/farm/settings" element={<RedirectToFarmWorkspace suffix="/settings" />} />
        <Route path="/farm/:farmSlug" element={<FarmStore />} />
        <Route path="/farm/:farmSlug/landingpage" element={<FarmLanding />} />
        <Route path="/farm/:farmSlug/qr" element={<AccountCopyPage />} />
        <Route
          path="/farm/:farmSlug/checkout"
          element={
            <RequireAuth>
              <Checkout />
            </RequireAuth>
          }
        />
        <Route
          path="/me"
          element={
            <RequireAuth>
              <MyPage />
            </RequireAuth>
          }
        />
        <Route
          path="/me/profile"
          element={
            <RequireAuth>
              <MyProfile />
            </RequireAuth>
          }
        />
        <Route
          path="/me/addresses"
          element={
            <RequireAuth>
              <MyAddresses />
            </RequireAuth>
          }
        />
        <Route
          path="/me/orders"
          element={
            <RequireAuth>
              <MyOrders />
            </RequireAuth>
          }
        />
        <Route
          path="/me/orders/:orderId/complete"
          element={
            <RequireAuth>
              <OrderComplete />
            </RequireAuth>
          }
        />
        <Route
          path="/me/orders/:orderId"
          element={
            <RequireAuth>
              <MyOrderDetail />
            </RequireAuth>
          }
        />
        <Route path="/apply" element={<Navigate to="/" replace />} />
        <Route path="/apply/status" element={<Navigate to="/" replace />} />
        <Route path="/manage" element={<RedirectToFarmWorkspace />} />
        <Route path="/manage/*" element={<RedirectToFarmWorkspace />} />

        <Route path="/admin/login" element={<AdminLogin />} />
        <Route
          path="/admin"
          element={
            <RequireAdmin>
              <AdminDashboard />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/deposits/ledger"
          element={
            <RequireAdmin>
              <AdminDepositLedger />
            </RequireAdmin>
          }
        />
        <Route path="/admin/applications" element={<Navigate to="/admin/farms" replace />} />
        <Route
          path="/admin/farms"
          element={
            <RequireAdmin>
              <AdminFarms />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/farms/list-order"
          element={
            <RequireAdmin>
              <AdminFarmListOrder />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/farms/:farmId"
          element={
            <RequireFarmWorkspace>
              <AdminFarmLayout />
            </RequireFarmWorkspace>
          }
        >
          <Route index element={<FarmDashboard />} />
          <Route path="products" element={<FarmProducts />} />
          <Route path="orders" element={<FarmOrders />} />
          <Route path="orders/new" element={<FarmOrderCreate />} />
          <Route path="customers" element={<FarmCustomers />} />
          <Route path="deposits" element={<FarmDeposits />} />
          <Route path="deposits/ledger" element={<FarmDepositLedger />} />
          <Route path="delivery" element={<FarmDelivery />} />
          <Route path="delivery/manual" element={<FarmShippingManual />} />
          <Route path="delivery/history" element={<FarmShippingHistory />} />
          <Route path="kakao" element={<FarmKakao />} />
          <Route path="auto-sms" element={<FarmAutoSms />} />
          <Route path="settings" element={<FarmSettings />} />
        </Route>
        <Route path="/admin/products" element={<Navigate to="/admin/farms" replace />} />
        <Route
          path="/admin/orders"
          element={
            <RequireAdmin>
              <AdminOrders />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/customers"
          element={
            <RequireAdmin>
              <AdminCustomers />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/deposits"
          element={
            <RequireAdmin>
              <AdminDeposits />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/kakao"
          element={
            <RequireAdmin>
              <AdminAlimtalkLogs />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/kakao/template"
          element={
            <RequireAdmin>
              <AdminKakao />
            </RequireAdmin>
          }
        />
        {/* 예전 주소(발송 실패 웹푸시 등)로 들어와도 발송 로그로 간다. */}
        <Route path="/admin/kakao/logs" element={<Navigate to="/admin/kakao" replace />} />
        <Route
          path="/admin/shipments"
          element={
            <RequireAdmin>
              <AdminShipments />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/shipping-history"
          element={
            <RequireAdmin>
              <AdminShippingHistory />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/shipping-manual"
          element={
            <RequireAdmin>
              <AdminShippingManual />
            </RequireAdmin>
          }
        />

        <Route path="/orders" element={<RedirectToFarmWorkspace suffix="/orders" />} />
        <Route path="/orders/new" element={<RedirectToFarmWorkspace suffix="/orders/new" />} />
        <Route path="/kakao" element={<RedirectToFarmWorkspace suffix="/kakao" />} />
        <Route path="/auto-sms" element={<RedirectToFarmWorkspace suffix="/auto-sms" />} />
        <Route path="/customers" element={<RedirectToFarmWorkspace suffix="/customers" />} />
        <Route path="/deposits" element={<RedirectToFarmWorkspace suffix="/deposits" />} />
        <Route path="/deposits/ledger" element={<RedirectToFarmWorkspace suffix="/deposits/ledger" />} />
        <Route path="/delivery" element={<RedirectToFarmWorkspace suffix="/delivery" />} />
        <Route path="/delivery/manual" element={<RedirectToFarmWorkspace suffix="/delivery/manual" />} />
        <Route path="/settings" element={<RedirectToFarmWorkspace suffix="/settings" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </ProfileCompletionProvider>
      </LoginSheetProvider>
    </BrowserRouter>
  )
}
