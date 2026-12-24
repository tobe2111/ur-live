/**
 * 📞 "방문 전 전화 예약" 스위치 — 이용권을 눌러 자세히 볼 때 (2026-11-23 대표 *"응 다 해줘"*)
 *
 * 숙소·헬스·뷰티처럼 일정을 잡아야 가는 이용권에 켠다. 켜면 손님 이용권에 [매장에 전화해 예약하기]가 뜨고,
 * 팔릴 때 알림이 가고, 통화로 정한 날짜를 [예약 관리]에 적어 둘 수 있다. 사용 처리·정산은 그대로(현장 QR).
 * 규칙: `worker/utils/visit-plan.ts`. 자세히 볼 때만 묻는다(`BrandWideToggle` 과 같은 이유).
 */
import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { PlateRow, SaleSwitch } from '@/pages/user-profile/my-sales/ui'

export default function CallBookingToggle({ productId }: { productId: number }) {
  const { t } = useTranslation()
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    api.get(`/api/seller/products/${productId}/call-booking`)
      .then((r) => { if (alive && r.data?.success) setOn(r.data.data?.enabled === true) })
      .catch(() => { /* 조회 실패면 스위치를 안 그린다 — 다른 일을 막지 않는다 */ })
    return () => { alive = false }
  }, [productId])

  if (on === null) return null

  async function flip() {
    if (busy || on === null) return
    const next = !on
    setBusy(true)
    try {
      const r = await api.put(`/api/seller/products/${productId}/call-booking`, { enabled: next })
      if (!r.data?.success) throw new Error(r.data?.error)
      setOn(next)
      toast.success(next
        ? t('seller.vouchers.callBookingOn', { defaultValue: '손님 이용권에 [매장에 전화해 예약하기]가 떠요' })
        : t('seller.vouchers.callBookingOff', { defaultValue: '예약 없이 바로 쓰는 이용권이에요' }))
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || t('seller.vouchers.callBookingFail', { defaultValue: '설정을 바꾸지 못했어요' }))
    } finally { setBusy(false) }
  }

  const label = t('seller.vouchers.callBookingTitle', { defaultValue: '방문 전 전화 예약' })
  return (
    <PlateRow label={label}
      desc={on
        ? t('seller.vouchers.callBookingDescOn', { defaultValue: '손님이 전화로 날짜를 잡아요. 예약 손님은 [예약 관리]에서 봐요.' })
        : t('seller.vouchers.callBookingDescOff', { defaultValue: '숙소·헬스·뷰티처럼 날짜를 잡아야 하는 이용권이면 켜 주세요.' })}
      right={<SaleSwitch on={on} busy={busy} label={label} onChange={() => { void flip() }} />} />
  )
}
