/**
 * 🏨 고른 날짜에 빈 숙소가 없을 때 (2026-12-23). 종전엔 "숙소가 아직 없어요" 뿐이라 숙소 자체가 없는 것으로 읽혔다.
 * 날짜만 빼고 다시 찾아, 숙소마다 고른 박수만큼 이어서 비는 **가장 가까운 날**을 달력 자료로 찾는다. 못 찾으면 안 그린다.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '@/lib/api'
import { formatNumber } from '@/utils/format'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { mergeStayDayPrices, stayDateText, type StayDayPrice } from '@/shared/stay-day-prices'
import { stayCardHref, type StaySearchItem } from '@/shared/stays-list'

export const addYmd = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

/** 밤 `nights` 개가 이어서 비는 첫 체크인. 고른 날에 가까운 순, 같으면 뒤쪽 날. */
export function nearestOpen(days: StayDayPrice[], wanted: string, nights: number): { checkIn: string; total: number } | null {
  const by = new Map(days.map((d) => [d.date, d]))
  let best: { checkIn: string; total: number; gap: number } | null = null
  for (const d of days) {
    let total = 0, ok = true
    for (let i = 0; i < nights && ok; i++) { const x = by.get(addYmd(d.date, i)); if (!x?.available || !x.price) ok = false; else total += x.price }
    if (!ok) continue
    const gap = Math.abs(Date.parse(d.date) - Date.parse(wanted))
    if (!best || gap < best.gap || (gap === best.gap && d.date > best.checkIn)) best = { checkIn: d.date, total, gap }
  }
  return best && { checkIn: best.checkIn, total: best.total }
}

type Row = { stay: StaySearchItem; checkIn: string; total: number }

export default function StaysNextOpen({ qs, today, checkIn, checkOut, guests }: { qs: string; today: string; checkIn: string; checkOut: string; guests: number }) {
  const [rows, setRows] = useState<Row[]>([])
  const nights = Math.max(1, Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86400000))
  useEffect(() => {
    let alive = true
    setRows([])
    const p = new URLSearchParams(qs); p.delete('check_in'); p.delete('check_out')
    const from = [today, addYmd(checkIn, -30)].sort()[1]
    void (async () => {
      const r = await api.get(`/api/group-buy/stays/search?${p}`)
      const stays = ((r.data?.data || []) as StaySearchItem[]).slice(0, 3)
      const found = await Promise.all(stays.map(async (stay) => {
        const a = await api.get(`/api/group-buy/stays/${stay.id}/availability?check_in=${from}&check_out=${addYmd(from, 92)}`)
        const hit = nearestOpen(mergeStayDayPrices(a.data?.data?.rooms || []), checkIn, nights)
        return hit && { stay, ...hit }
      }))
      if (alive) setRows(found.filter((x): x is Row => !!x))
    })().catch(() => { /* 못 찾으면 기본 안내만 남는다 */ })
    return () => { alive = false }
  }, [qs, today, checkIn, nights])
  if (!rows.length) return null
  return (
    <section className="mt-8 mx-auto max-w-md text-left">
      <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">이 날은 어때요?</h2>
      <div className="mt-2 divide-y divide-rule">
        {rows.map(({ stay, checkIn: ci, total }) => (
          <Link key={stay.id} to={stayCardHref(stay.id, ci, addYmd(ci, nights), guests)} className="flex items-center gap-3 py-3">
            {stay.image_url && <img src={cfImage(stay.image_url, { width: 200, quality: 82, format: 'auto' }) || stay.image_url} alt="" loading="lazy" onError={(e) => cfImageOnError(e.currentTarget, stay.image_url)} className="w-16 h-16 rounded-xl object-cover bg-gray-100 dark:bg-white/[0.06]" />}
            <span className="flex-1 min-w-0">
              <span className="block truncate text-[15px] font-medium text-gray-900 dark:text-white">{stay.name}</span>
              <span className="block mt-1 text-[13px] text-brand-text">{stayDateText(ci)}부터 {nights}박 가능</span>
              <span className="block mt-1 text-[13px] font-medium text-gray-900 dark:text-white">{formatNumber(total)}원~</span>
            </span>
            <span aria-hidden="true" className="text-gray-400">›</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
