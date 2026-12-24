/**
 * 📦👤 택배 상품 — 기간 한정 특가 + 인플루언서 전용 특가 (2026-12-13 대표 *"모두 해줘. 기존 유어딜 시스템에서 가져올 수 있는 것들 다 해줘"*)
 *
 * 매장이 자기 택배 상품에 직접 건다(어드민만 열 수 있던 것을 매장도). 서버 규칙은 기존 그대로:
 * - 기간 한정 특가 = 공구 세션 `PUT /api/seller/gb/:id` (특가 < 상시가 · 마감 필수 — 어드민 조종석과 같은 검증)
 * - 인플루언서 전용 특가 = `GET/PUT/DELETE /api/seller/gb/:id/influencers` — 소개 딜을 맺은 사람에게만,
 *   그 사람 링크로 들어온 손님만 그 가격. 소개비는 딜 % 그대로 붙는다(매장 부담).
 */
import { useEffect, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import api from '@/lib/api'
import { formatPrice } from '@/utils/format'
import { isAgencySeatToken } from '@/shared/agency-seat-token'
import { Select } from '@/components/ui/select'
import { DateInput } from '@/components/ui/date-input'

type Candidate = { influencerId: string; pct: number; name: string | null }
type Exclusive = { influencerId: string; price: number; deadline: string; name: string | null; live: boolean }
type Gb = { mode?: string; price?: number | null; deadline?: string | null }

/** 날짜 칸(YYYY-MM-DD) → 그날 한국시간 23:59:59 의 ISO. */
const endOfDayKst = (d: string) => (d ? new Date(`${d}T23:59:59+09:00`).toISOString() : '')
/** ISO → 한국 날짜(YYYY-MM-DD). */
const kstDate = (iso?: string | null) => (iso ? new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10) : '')
const errMsg = (e: unknown) => (e as { response?: { data?: { error?: string } } })?.response?.data?.error || '저장에 실패했어요'

const input = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-[15px] text-gray-900'

export default function ShippingDealPanel({ productId, listPrice }: { productId: number; listPrice: number }) {
  // 가격은 사장님 결정 — 에이전시 좌석엔 서버가 닫혀 있고(`agency-product-scope`) 칸도 안 그린다.
  if (isAgencySeatToken(localStorage.getItem('seller_token'))) return null
  return <Panel productId={productId} listPrice={listPrice} />
}

function Panel({ productId, listPrice }: { productId: number; listPrice: number }) {
  const [gb, setGb] = useState<Gb | null>(null)
  const [gbPrice, setGbPrice] = useState('')
  const [gbDate, setGbDate] = useState('')
  const [list, setList] = useState<Exclusive[]>([])
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [who, setWho] = useState('')
  const [exPrice, setExPrice] = useState('')
  const [exDate, setExDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!productId) return
    api.get(`/api/seller/gb/${productId}`).then((r) => {
      const g: Gb = r.data?.gb || {}
      setGb(g)
      if (g.mode === 'live' || g.mode === 'scheduled') { setGbPrice(String(g.price ?? '')); setGbDate(kstDate(g.deadline)) }
    }).catch(() => setGb({}))
    api.get(`/api/seller/gb/${productId}/influencers`).then((r) => {
      setList(r.data?.data?.sessions || []); setCandidates(r.data?.data?.candidates || [])
    }).catch(() => { /* 화면은 비운 채 */ })
  }, [productId])

  async function saveGb(on: boolean) {
    setBusy(true); setMsg(null)
    try {
      const body = on ? { mode: 'live', price: Number(gbPrice), deadline: endOfDayKst(gbDate) } : { mode: 'off' }
      const r = await api.put(`/api/seller/gb/${productId}`, body)
      setGb(r.data?.gb || body); setMsg(on ? '기간 한정 특가를 열었어요' : '기간 한정 특가를 닫았어요')
    } catch (e) { setMsg(errMsg(e)) } finally { setBusy(false) }
  }

  async function addExclusive() {
    setBusy(true); setMsg(null)
    try {
      const r = await api.put(`/api/seller/gb/${productId}/influencers`, { influencerId: who, price: Number(exPrice), deadline: endOfDayKst(exDate) })
      setList(r.data?.data || []); setExPrice(''); setMsg('전용 특가를 걸었어요')
    } catch (e) { setMsg(errMsg(e)) } finally { setBusy(false) }
  }

  async function removeExclusive(id: string) {
    setBusy(true); setMsg(null)
    try {
      const r = await api.delete(`/api/seller/gb/${productId}/influencers/${encodeURIComponent(id)}`)
      setList(r.data?.data || [])
    } catch (e) { setMsg(errMsg(e)) } finally { setBusy(false) }
  }

  const gbOn = gb?.mode === 'live' || gb?.mode === 'scheduled'
  const today = kstDate(new Date().toISOString())

  return (
    <section className="rounded-xl bg-white p-5">
      <h2 className="text-[16px] font-semibold text-gray-900">기간 한정 특가</h2>
      <p className="mt-1 text-[13px] text-gray-500">정한 날까지 모든 손님에게 특가로 팔아요. 지금 판매가 {formatPrice(listPrice)}보다 낮아야 해요.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <input className={input} inputMode="numeric" placeholder="특가(원)" value={gbPrice} onChange={(e) => setGbPrice(e.target.value.replace(/\D/g, ''))} />
        <DateInput type="date" className={input} min={today} value={gbDate} onChange={(e) => setGbDate(e.target.value)} aria-label="특가 마감일" />
      </div>
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={busy || !gbPrice || !gbDate} onClick={() => saveGb(true)} className="ur-btn-primary rounded-lg px-4 py-2 text-[15px] disabled:opacity-40">
          {gbOn ? '특가 바꾸기' : '특가 열기'}
        </button>
        {gbOn && <button type="button" disabled={busy} onClick={() => saveGb(false)} className="rounded-lg px-4 py-2 text-[15px] text-gray-600">닫기</button>}
      </div>

      <h2 className="mt-6 text-[16px] font-semibold text-gray-900">인플루언서 전용 특가</h2>
      <p className="mt-1 text-[13px] text-gray-500">소개 딜을 맺은 인플루언서의 링크로 들어온 손님만 이 가격으로 사요. 소개비는 딜 % 그대로 붙어요.</p>
      {list.length > 0 && (
        <ul className="mt-3 divide-y divide-gray-100">
          {list.map((x) => (
            <li key={x.influencerId} className="flex items-center justify-between py-2 text-[15px]">
              <span className="text-gray-900">{x.name || `유저 ${x.influencerId}`} · <b className="font-bold">{formatPrice(x.price)}</b>
                <span className="ml-2 text-[13px] text-gray-500">{x.live ? `${kstDate(x.deadline)}까지` : '진행 중 아님'}</span></span>
              <button type="button" aria-label="전용 특가 지우기" disabled={busy} onClick={() => removeExclusive(x.influencerId)} className="p-1 text-gray-400"><X className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
      {candidates.length === 0 ? (
        <p className="mt-3 text-[13px] text-gray-500">아직 소개 딜을 맺은 인플루언서가 없어요.</p>
      ) : (
        <div className="mt-3 space-y-2">
          <Select className={input} value={who} onChange={(e) => setWho(e.target.value)} aria-label="인플루언서">
            <option value="">인플루언서 고르기</option>
            {candidates.map((c) => <option key={c.influencerId} value={c.influencerId}>{c.name || `유저 ${c.influencerId}`} · 소개비 {c.pct}%</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-2">
            <input className={input} inputMode="numeric" placeholder="전용 특가(원)" value={exPrice} onChange={(e) => setExPrice(e.target.value.replace(/\D/g, ''))} />
            <DateInput type="date" className={input} min={today} value={exDate} onChange={(e) => setExDate(e.target.value)} aria-label="전용 특가 마감일" />
          </div>
          <button type="button" disabled={busy || !who || !exPrice || !exDate} onClick={addExclusive} className="ur-btn-primary rounded-lg px-4 py-2 text-[15px] disabled:opacity-40">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : '전용 특가 걸기'}
          </button>
        </div>
      )}
      {msg && <p className="mt-3 text-[13px] text-gray-600">{msg}</p>}
    </section>
  )
}
