import { useEffect, useState } from 'react'
import { Header } from '../../components/layout/Header'
import { SiteFooter } from '../../components/layout/SiteFooter'
import { AddressPicker, type AddressDetailStatus } from '../../components/shared/AddressPicker'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Input } from '../../components/ui/Field'
import { PhoneField } from '../../components/ui/PhoneField'
import { ErrorText, PageSpinner } from '../../components/ui/Feedback'
import { useAuth } from '../../lib/auth'
import { isDevAuthBypass } from '../../lib/devAuthBypass'
import { normalizePhone } from '../../lib/phone'
import { uniqueSavedAddresses } from '../../lib/savedAddresses'
import { supabase } from '../../lib/supabase'
import type { SavedAddress } from '../../types/models'

const emptyForm = {
  recipient_name: '',
  phone: '',
  zonecode: '',
  address: '',
  address_detail: '',
}

export function MyAddresses() {
  const { user, profile } = useAuth()
  const [addresses, setAddresses] = useState<SavedAddress[]>([])
  const [selectedAddressId, setSelectedAddressId] = useState<string | 'new'>('new')
  const [form, setForm] = useState(emptyForm)
  const [detailOk, setDetailOk] = useState(true)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)

  async function loadAddresses() {
    if (!user || isDevAuthBypass()) {
      setAddresses([])
      setLoading(false)
      return
    }
    const { data } = await supabase
      .from('saved_addresses')
      .select('*')
      .eq('user_id', user.id)
      .order('is_default', { ascending: false })
      .order('last_used_at', { ascending: false })
    const list = uniqueSavedAddresses((data as SavedAddress[]) ?? [])
    setAddresses(list)
    const def = list.find((a) => a.is_default) ?? list[0]
    if (def) applyAddress(def)
    else startNew()
    setLoading(false)
  }

  useEffect(() => {
    void loadAddresses()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount / user 변경 시만
  }, [user?.id])

  function applyAddress(addr: SavedAddress) {
    setSelectedAddressId(addr.id)
    setForm({
      recipient_name: addr.recipient_name,
      phone: addr.phone,
      zonecode: addr.zonecode ?? '',
      address: addr.address,
      address_detail: addr.address_detail ?? '',
    })
    setError('')
    setMessage('')
  }

  function startNew() {
    setSelectedAddressId('new')
    setForm({
      ...emptyForm,
      recipient_name: profile?.display_name ?? '',
      phone: profile?.phone ?? '',
    })
    setError('')
    setMessage('')
  }

  function onDetailStatus(status: AddressDetailStatus) {
    setDetailOk(status.ok)
  }

  async function save() {
    if (!user) return
    setError('')
    setMessage('')

    const recipient_name = form.recipient_name.trim()
    const phone = normalizePhone(form.phone)
    if (!recipient_name) {
      setError('받는 분을 입력해 주세요.')
      return
    }
    if (!phone) {
      setError('전화번호를 올바르게 입력해 주세요.')
      return
    }
    if (!form.address.trim()) {
      setError('주소를 설정해 주세요.')
      return
    }
    if (!detailOk) {
      setError('상세주소를 확인해 주세요.')
      return
    }

    const payload = {
      recipient_name,
      phone,
      zonecode: form.zonecode.trim() || null,
      address: form.address.trim(),
      address_detail: form.address_detail.trim() || null,
      is_default: true,
      last_used_at: new Date().toISOString(),
    }

    setPending(true)
    if (selectedAddressId === 'new') {
      const { data, error: insertError } = await supabase
        .from('saved_addresses')
        .insert({ ...payload, user_id: user.id })
        .select('*')
        .maybeSingle()
      if (insertError) {
        setError(insertError.message)
        setPending(false)
        return
      }
      if (data) applyAddress(data as SavedAddress)
    } else {
      const { error: updateError } = await supabase
        .from('saved_addresses')
        .update(payload)
        .eq('id', selectedAddressId)
        .eq('user_id', user.id)
      if (updateError) {
        setError(updateError.message)
        setPending(false)
        return
      }
    }

    await loadAddresses()
    setMessage('저장했습니다.')
    setPending(false)
  }

  async function remove() {
    if (!user || selectedAddressId === 'new') return
    setPending(true)
    setError('')
    const { error: deleteError } = await supabase
      .from('saved_addresses')
      .delete()
      .eq('id', selectedAddressId)
      .eq('user_id', user.id)
    if (deleteError) {
      setError(deleteError.message)
      setDeleteOpen(false)
      setPending(false)
      return
    }
    setDeleteOpen(false)
    setPending(false)
    setMessage('삭제했습니다.')
    setLoading(true)
    await loadAddresses()
  }

  if (loading) return <PageSpinner />

  return (
    <div className="bg-surface">
      <div className="flex min-h-dvh flex-col pb-10">
        <Header title="배송지 관리" showBack backTo="/me" />
        <div className="flex-1 px-4 py-4 max-w-lg mx-auto w-full space-y-3">
          <Card className="space-y-3">
            <h3 className="font-semibold">배송지</h3>
            {addresses.length > 0 && (
              <div className="space-y-2">
                {addresses.map((addr) => (
                  <button
                    type="button"
                    key={addr.id}
                    onClick={() => applyAddress(addr)}
                    className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                      selectedAddressId === addr.id
                        ? 'border-primary bg-primary-light'
                        : 'border-gray-200'
                    }`}
                  >
                    <p className="font-medium">
                      {addr.recipient_name} · {addr.phone}
                      {addr.is_default ? ' (기본)' : ''}
                    </p>
                    <p className="text-muted">
                      {addr.address} {addr.address_detail}
                    </p>
                  </button>
                ))}
                <button
                  type="button"
                  className="text-sm font-medium text-primary"
                  onClick={startNew}
                >
                  새 주소 입력
                </button>
              </div>
            )}
            <Input
              label="받는 분"
              value={form.recipient_name}
              onChange={(e) => setForm((p) => ({ ...p, recipient_name: e.target.value }))}
              required
            />
            <PhoneField
              label="전화번호"
              value={form.phone}
              onChange={(phone) => setForm((p) => ({ ...p, phone }))}
              required
            />
            <AddressPicker
              value={{
                zonecode: form.zonecode,
                address: form.address,
                addressDetail: form.address_detail,
              }}
              detailLabel="상세주소 (선택)"
              onDetailStatusChange={onDetailStatus}
              onChange={(next) =>
                setForm((p) => ({
                  ...p,
                  zonecode: next.zonecode,
                  address: next.address,
                  address_detail: next.addressDetail,
                }))
              }
            />
            <ErrorText>{error}</ErrorText>
            {message ? <p className="text-sm text-primary">{message}</p> : null}
            <Button fullWidth disabled={pending} onClick={() => void save()}>
              {pending ? '저장 중…' : selectedAddressId === 'new' ? '주소 저장' : '수정 저장'}
            </Button>
            {selectedAddressId !== 'new' ? (
              <Button
                type="button"
                variant="ghost"
                fullWidth
                disabled={pending}
                className="text-red-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => setDeleteOpen(true)}
              >
                이 주소 삭제
              </Button>
            ) : null}
          </Card>
        </div>
      </div>
      <SiteFooter />

      <ConfirmDialog
        open={deleteOpen}
        title="배송지 삭제"
        description="선택한 배송지를 삭제할까요?"
        confirmLabel="삭제"
        pending={pending}
        onCancel={() => {
          if (pending) return
          setDeleteOpen(false)
        }}
        onConfirm={() => void remove()}
      />
    </div>
  )
}
