import { useEffect, useState } from 'react'
import { Header } from '../../components/layout/Header'
import { SiteFooter } from '../../components/layout/SiteFooter'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Field'
import { PhoneField } from '../../components/ui/PhoneField'
import { ErrorText } from '../../components/ui/Feedback'
import { useAuth } from '../../lib/auth'
import {
  isProfileNameValid,
  isProfilePhoneValid,
  normalizeProfilePhone,
} from '../../lib/profileCompletion'
import { supabase } from '../../lib/supabase'

export function MyProfile() {
  const { profile, refresh } = useAuth()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!profile) return
    setName(profile.display_name?.trim() ?? '')
    setPhone(profile.phone?.trim() ?? '')
  }, [profile])

  async function save() {
    if (!profile) return
    setError('')
    setMessage('')
    const trimmedName = name.trim()
    const trimmedPhone = normalizeProfilePhone(phone)

    if (!isProfileNameValid(trimmedName)) {
      setError('이름을 2글자 이상 입력해 주세요.')
      return
    }
    if (!isProfilePhoneValid(trimmedPhone)) {
      setError('연락처를 올바르게 입력해 주세요.')
      return
    }

    setPending(true)
    const { error: updateError } = await supabase
      .from('profiles')
      .update({ display_name: trimmedName, phone: trimmedPhone })
      .eq('id', profile.id)

    if (updateError) {
      setError(updateError.message)
      setPending(false)
      return
    }

    await refresh()
    setMessage('저장했습니다.')
    setPending(false)
  }

  return (
    <div className="bg-surface">
      <div className="flex min-h-dvh flex-col pb-10">
        <Header title="내 정보 관리" showBack backTo="/me" />
        <div className="flex-1 px-4 py-4 max-w-lg mx-auto w-full">
          <Card className="space-y-3">
            <p className="text-sm text-muted">주문·입금 확인에 쓰는 이름과 연락처입니다.</p>
            <Input
              label="이름"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="실명 또는 입금자명"
              autoComplete="name"
              required
            />
            <PhoneField label="전화번호" value={phone} onChange={setPhone} required />
            <ErrorText>{error}</ErrorText>
            {message ? <p className="text-sm text-primary">{message}</p> : null}
            <Button fullWidth disabled={pending} onClick={() => void save()}>
              {pending ? '저장 중…' : '저장'}
            </Button>
          </Card>
        </div>
      </div>
      <SiteFooter />
    </div>
  )
}
