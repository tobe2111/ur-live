/**
 * 🚫📅 이용권 **사용 불가 날짜** 고르기 (2026-11-29) — 규칙 SSOT `@/shared/voucher-unusable-dates`.
 *
 * 두 가지로 쓴다:
 *   - 등록 화면: `value`/`onChange` 로 폼에 담고, 상품이 만들어진 뒤 페이지가 `PUT …/unusable-dates` 를 부른다.
 *   - 수정 화면: `productId` 를 주면 스스로 불러오고, 날짜를 넣거나 뺄 때마다 바로 저장한다.
 * 그날은 사장님 QR 스캔·챗봇·손님 셀프 사용이 모두 막히고, 손님 상세 '이용 안내' 에 그 날짜가 보인다.
 *
 * 셀러 대시보드 = 라이트 고정(dark: 금지).
 */
import { useEffect, useState } from 'react'
import api from '@/lib/api'
import { DateInput } from '@/components/ui/date-input'
import { getSellerToken } from '@/lib/seller-auth'
import { useTranslation } from '@/lib/i18n-lite'
import { normalizeUnusableDates, normalizeUnusableWeekdays, unusableDateLabel, kstDateOf, weekdayName, UNUSABLE_DATES_MAX } from '@/shared/voucher-unusable-dates'

/** 월요일부터 — 사장님이 달력을 보는 순서. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

export default function UnusableDatesField({ value, onChange, productId, weekdays: weekdaysValue, onWeekdaysChange }: {
  value?: string[]
  onChange?: (dates: string[]) => void
  productId?: number | null
  /** 🗓️ 2026-12-08 매주 쉬는 요일(등록 화면용 — 수정 화면은 스스로 불러온다) */
  weekdays?: number[]
  onWeekdaysChange?: (days: number[]) => void
}) {
  const { t } = useTranslation()
  const live = Number(productId) > 0
  const [own, setOwn] = useState<string[]>([])
  const [ownWd, setOwnWd] = useState<number[]>([])
  const [pick, setPick] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const dates = live ? own : (value ?? [])
  const weekdays = live ? ownWd : (weekdaysValue ?? [])
  const headers = () => ({ Authorization: `Bearer ${getSellerToken() || ''}` })

  useEffect(() => {
    if (!live) return
    api.get(`/api/seller/products/${productId}/unusable-dates`, { headers: headers() })
      .then((r) => { if (r.data?.success) { setOwn(normalizeUnusableDates(r.data.data?.dates)); setOwnWd(normalizeUnusableWeekdays(r.data.data?.weekdays)) } })
      .catch(() => { /* 못 불러와도 칸은 보인다 — 저장 때 다시 시도 */ })
  }, [live, productId])

  const commit = async (next: string[], nextWd: number[] = weekdays) => {
    const clean = normalizeUnusableDates(next)
    const cleanWd = normalizeUnusableWeekdays(nextWd)
    setErr('')
    if (!live) { onChange?.(clean); onWeekdaysChange?.(cleanWd); return }
    setSaving(true)
    try {
      const r = await api.put(`/api/seller/products/${productId}/unusable-dates`, { dates: clean, weekdays: cleanWd }, { headers: headers() })
      if (r.data?.success) { setOwn(normalizeUnusableDates(r.data.data?.dates)); setOwnWd(normalizeUnusableWeekdays(r.data.data?.weekdays)) }
      else setErr(r.data?.error || t('seller.mealVoucher.unusableDatesSaveFailed', { defaultValue: '저장하지 못했어요. 다시 시도해 주세요.' }))
    } catch {
      setErr(t('seller.mealVoucher.unusableDatesSaveFailed', { defaultValue: '저장하지 못했어요. 다시 시도해 주세요.' }))
    } finally { setSaving(false) }
  }

  const add = () => {
    if (!pick || dates.includes(pick)) { setPick(''); return }
    if (dates.length >= UNUSABLE_DATES_MAX) return
    void commit([...dates, pick])
    setPick('')
  }

  return (
    <div data-unusable-dates>
      <label className="block text-sm font-medium text-gray-700 mb-1">{t('seller.mealVoucher.unusableWeekdays', { defaultValue: '매주 쉬는 요일' })}</label>
      <div className="flex gap-1.5 mb-3" role="group" aria-label={t('seller.mealVoucher.unusableWeekdays', { defaultValue: '매주 쉬는 요일' })}>
        {WEEK_ORDER.map((d) => {
          const on = weekdays.includes(d)
          return (
            <button key={d} type="button" disabled={saving} aria-pressed={on}
              onClick={() => void commit(dates, on ? weekdays.filter((x) => x !== d) : [...weekdays, d])}
              className={`h-9 w-9 rounded-full border text-[13px] font-medium ${on ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-white text-gray-700'}`}>
              {weekdayName(d)}
            </button>
          )
        })}
      </div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{t('seller.mealVoucher.unusableDates', { defaultValue: '사용 불가 날짜' })}</label>
      <div className="flex gap-2">
        <DateInput
          type="date"
          value={pick}
          min={kstDateOf(Date.now())}
          onChange={(e) => setPick(e.target.value)}
          className="flex-1 px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none"
        />
        <button type="button" onClick={add} disabled={!pick || saving}
          className="ur-btn ur-btn-md ur-btn-primary shrink-0 disabled:opacity-40">
          {t('seller.mealVoucher.unusableDatesAdd', { defaultValue: '추가' })}
        </button>
      </div>
      {dates.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2 list-none p-0 m-0">
          {dates.map((d) => (
            <li key={d}>
              <button type="button" disabled={saving} onClick={() => void commit(dates.filter((x) => x !== d))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-gray-300 bg-white text-[13px] text-gray-900"
                aria-label={t('seller.mealVoucher.unusableDatesRemove', { defaultValue: '{{date}} 빼기', date: unusableDateLabel(d) })}>
                {unusableDateLabel(d, Date.now())}
                <span aria-hidden className="text-gray-400">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-[12px] text-gray-500">
        {t('seller.mealVoucher.unusableDatesHint', { defaultValue: '고른 요일·날짜에는 QR 사용처리가 되지 않아요. 손님 화면에는 "매주 수·목, 12월 21일"처럼 보여요.' })}
      </p>
      {err && <p className="mt-1 text-[12px] text-tone-bad">{err}</p>}
    </div>
  )
}
