/**
 * 🚫📅 이용권 **사용 불가 날짜** 고르기 (2026-11-29) — 규칙 SSOT `@/shared/voucher-unusable-dates`.
 *
 * 두 가지로 쓴다:
 *   - 등록 화면: `value`/`onChange` 로 폼에 담고, 상품이 만들어진 뒤 페이지가 `PUT …/unusable-dates` 를 부른다.
 *   - 수정 화면: `productId` 를 주면 스스로 불러오고, 날짜를 넣거나 뺄 때마다 바로 저장한다.
 * 그날은 사장님 QR 스캔·챗봇·손님 셀프 사용이 모두 막히고, 손님 상세 '이용 안내' 에 그 날짜가 보인다.
 *
 * 🟢 2026-12-14 **예외로 영업하는 날짜** — 매주 쉬는 요일을 골랐을 때만 보인다. 그 요일이라도 고른 날은 연다
 *   (에이전시 *"이번 달만 23·24일을 열어두는 예외 설정이 안 보여요"*). 한 날짜는 '사용 불가' 와 '영업' 중 한쪽에만 있다 —
 *   한쪽에 넣으면 다른 쪽에서 뺀다.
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

type Saved = { dates: string[]; weekdays: number[]; open: string[] }

/** 날짜 하나 고르기 + 고른 날짜 칩 — 사용 불가 날짜와 예외 영업 날짜가 같은 모양을 쓴다. */
function DatePickList({ label, dates, saving, onAdd, onRemove, testId }: {
  label: string
  dates: string[]
  saving: boolean
  onAdd: (date: string) => void
  onRemove: (date: string) => void
  testId: string
}) {
  const { t } = useTranslation()
  const [pick, setPick] = useState('')
  const add = () => {
    if (pick && !dates.includes(pick) && dates.length < UNUSABLE_DATES_MAX) onAdd(pick)
    setPick('')
  }
  return (
    <div data-testid={testId}>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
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
              <button type="button" disabled={saving} onClick={() => onRemove(d)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-gray-300 bg-white text-[13px] text-gray-900"
                aria-label={t('seller.mealVoucher.unusableDatesRemove', { defaultValue: '{{date}} 빼기', date: unusableDateLabel(d) })}>
                {unusableDateLabel(d, Date.now())}
                <span aria-hidden className="text-gray-400">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function UnusableDatesField({ value, onChange, productId, weekdays: weekdaysValue, onWeekdaysChange, openDates: openValue, onOpenDatesChange }: {
  value?: string[]
  onChange?: (dates: string[]) => void
  productId?: number | null
  /** 🗓️ 2026-12-08 매주 쉬는 요일(등록 화면용 — 수정 화면은 스스로 불러온다) */
  weekdays?: number[]
  onWeekdaysChange?: (days: number[]) => void
  /** 🟢 2026-12-14 예외로 영업하는 날짜(등록 화면용) */
  openDates?: string[]
  onOpenDatesChange?: (dates: string[]) => void
}) {
  const { t } = useTranslation()
  const live = Number(productId) > 0
  const [own, setOwn] = useState<Saved>({ dates: [], weekdays: [], open: [] })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const dates = live ? own.dates : (value ?? [])
  const weekdays = live ? own.weekdays : (weekdaysValue ?? [])
  const open = live ? own.open : (openValue ?? [])
  const headers = () => ({ Authorization: `Bearer ${getSellerToken() || ''}` })
  const fromServer = (d: { dates?: unknown; weekdays?: unknown; open_dates?: unknown } | undefined): Saved => ({
    dates: normalizeUnusableDates(d?.dates), weekdays: normalizeUnusableWeekdays(d?.weekdays), open: normalizeUnusableDates(d?.open_dates),
  })

  useEffect(() => {
    if (!live) return
    api.get(`/api/seller/products/${productId}/unusable-dates`, { headers: headers() })
      .then((r) => { if (r.data?.success) setOwn(fromServer(r.data.data)) })
      .catch(() => { /* 못 불러와도 칸은 보인다 — 저장 때 다시 시도 */ })
  }, [live, productId])

  const commit = async (next: Partial<Saved>) => {
    const clean = normalizeUnusableDates(next.dates ?? dates)
    const cleanWd = normalizeUnusableWeekdays(next.weekdays ?? weekdays)
    // 한 날짜는 한쪽에만 — 사용 불가로 고른 날은 영업 목록에서 뺀다.
    const cleanOpen = normalizeUnusableDates(next.open ?? open).filter((d) => !clean.includes(d))
    setErr('')
    if (!live) { onChange?.(clean); onWeekdaysChange?.(cleanWd); onOpenDatesChange?.(cleanOpen); return }
    setSaving(true)
    try {
      const r = await api.put(`/api/seller/products/${productId}/unusable-dates`, { dates: clean, weekdays: cleanWd, open_dates: cleanOpen }, { headers: headers() })
      if (r.data?.success) setOwn(fromServer(r.data.data))
      else setErr(r.data?.error || t('seller.mealVoucher.unusableDatesSaveFailed', { defaultValue: '저장하지 못했어요. 다시 시도해 주세요.' }))
    } catch {
      setErr(t('seller.mealVoucher.unusableDatesSaveFailed', { defaultValue: '저장하지 못했어요. 다시 시도해 주세요.' }))
    } finally { setSaving(false) }
  }

  return (
    <div data-unusable-dates>
      <label className="block text-sm font-medium text-gray-700 mb-1">{t('seller.mealVoucher.unusableWeekdays', { defaultValue: '매주 쉬는 요일' })}</label>
      <div className="flex gap-1.5 mb-3" role="group" aria-label={t('seller.mealVoucher.unusableWeekdays', { defaultValue: '매주 쉬는 요일' })}>
        {WEEK_ORDER.map((d) => {
          const on = weekdays.includes(d)
          return (
            <button key={d} type="button" disabled={saving} aria-pressed={on}
              onClick={() => void commit({ weekdays: on ? weekdays.filter((x) => x !== d) : [...weekdays, d] })}
              className={`h-9 w-9 rounded-full border text-[13px] font-medium ${on ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-white text-gray-700'}`}>
              {weekdayName(d)}
            </button>
          )
        })}
      </div>
      <DatePickList
        testId="unusable-dates-closed"
        label={t('seller.mealVoucher.unusableDates', { defaultValue: '사용 불가 날짜' })}
        dates={dates} saving={saving}
        onAdd={(d) => void commit({ dates: [...dates, d], open: open.filter((x) => x !== d) })}
        onRemove={(d) => void commit({ dates: dates.filter((x) => x !== d) })}
      />
      {weekdays.length > 0 && (
        <div className="mt-3">
          <DatePickList
            testId="unusable-dates-open"
            label={t('seller.mealVoucher.openDates', { defaultValue: '예외로 영업하는 날짜' })}
            dates={open} saving={saving}
            onAdd={(d) => void commit({ open: [...open, d], dates: dates.filter((x) => x !== d) })}
            onRemove={(d) => void commit({ open: open.filter((x) => x !== d) })}
          />
          <p className="mt-1 text-[12px] text-gray-500">
            {t('seller.mealVoucher.openDatesHint', { defaultValue: '쉬는 요일이라도 고른 날은 사용처리가 돼요. 예) 매주 수·목 휴무인데 12월 23일만 영업' })}
          </p>
        </div>
      )}
      <p className="mt-1 text-[12px] text-gray-500">
        {t('seller.mealVoucher.unusableDatesHint', { defaultValue: '고른 요일·날짜에는 QR 사용처리가 되지 않아요. 손님 화면에는 "매주 수·목, 12월 21일"처럼 보여요.' })}
      </p>
      {err && <p className="mt-1 text-[12px] text-tone-bad">{err}</p>}
    </div>
  )
}
