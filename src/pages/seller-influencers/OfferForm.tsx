/**
 * ✉️ 고른 사람들에게 보낼 제안 (2026-12-24, `SellerInfluencersPage` 의 창을 보통 화면으로 나눔)
 *   꼭 정할 것은 이용권 · 소개비 · 한마디 셋. 음식 제공·매체·기간은 처음 값으로 충분해 접어 둔다.
 *   보내는 일은 유어딜이 대신한다(연락처는 사장님에게 내려오지 않는다).
 */
import { useState } from 'react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { formatNumber } from '@/utils/format'
import { Select } from '@/components/ui/select'
import Fold from '../owner-kit/Fold'

const CHANNELS = [
  { key: 'instagram', label: '인스타그램' }, { key: 'youtube', label: '유튜브' },
  { key: 'tiktok', label: '틱톡' }, { key: 'blog', label: '블로그' }, { key: 'naver_clip', label: '네이버 클립' },
]
const LABEL = 'mb-1 block text-[13px] font-medium text-gray-700'
const FIELD = 'w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-[15px] text-gray-900 placeholder:text-gray-400'
const chip = (on: boolean) => `min-h-[44px] rounded-xl px-3 text-[15px] font-medium ${on ? 'bg-brand-tint text-brand-text' : 'bg-wash text-ink-soft'}`
const HELLO = '안녕하세요. 저희 가게 이용권을 소개해 주실 분을 찾고 있어요. 관심 있으시면 수락해 주세요.'

export default function OfferForm({ leadIds, names, contactFee, onBack, onDone }: {
  leadIds: number[]
  /** 고른 사람 이름 — 몇 명인지보다 누구인지가 먼저다 */
  names: string[]
  contactFee: number
  onBack: () => void
  onDone: () => void
}) {
  const [productId, setProductId] = useState('')
  const [pct, setPct] = useState('15')
  const [support, setSupport] = useState<'free' | 'paid'>('free')
  const [channels, setChannels] = useState<string[]>(['instagram'])
  const [period, setPeriod] = useState('30')
  const [message, setMessage] = useState(HELLO)
  const [busy, setBusy] = useState(false)
  const productsQ = useApiQuery<Array<{ id: number; name: string }>>(['seller', 'bundle-products'], '/api/seller/products', {
    select: (r: any) => (r?.success ? r.data || [] : []),
  })

  async function submit() {
    const p = Number(pct)
    if (!pct.trim() || !Number.isFinite(p) || p < 0) { toast.error('소개비 % 를 확인해 주세요'); return }
    if (message.trim().length < 20) { toast.error('한마디를 스무 글자 넘게 적어 주세요'); return }
    if (channels.length === 0) { toast.error('어디에 올릴지 하나는 골라 주세요'); return }
    setBusy(true)
    try {
      const r = await api.post('/api/seller/influencers/outreach', {
        target_lead_ids: leadIds, product_id: Number(productId) || undefined, commission_pct: p, product_support: support,
        channels, period_days: Number(period) || undefined, message: message.trim(),
      })
      if (!r.data?.success) throw { response: { data: r.data } }
      toast.success(contactFee > 0 ? r.data.data?.message : '제안을 받았어요. 유어딜이 확인하고 전해 드려요')
      onDone()
    } catch (e) {
      toast.error((e as { response?: { data?: { error?: string } } })?.response?.data?.error || '제안을 보내지 못했어요')
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex min-h-[48px] items-center justify-between gap-3 rounded-xl bg-brand-tint px-4">
        <span className="min-w-0 truncate text-[15px] font-medium text-brand-text">{names[0]}{names.length > 1 ? ` 외 ${names.length - 1}명` : ''}</span>
        <button type="button" onClick={onBack} disabled={busy} className="h-10 shrink-0 text-[13px] font-medium text-brand-text">다시 고르기</button>
      </div>
      <label className="block">
        <span className={LABEL}>소개할 이용권</span>
        <Select value={productId} onChange={(e) => setProductId(e.target.value)} className={FIELD}>
          <option value="">가게 전체</option>
          {(productsQ.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </label>
      <label className="block">
        <span className={LABEL}>팔릴 때마다 줄 소개비 (%)</span>
        <input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" className={FIELD} />
      </label>
      <label className="block">
        <span className={LABEL}>한마디</span>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={3000} className={`${FIELD} leading-[1.6]`} />
      </label>
      <Fold title="더 정하기" hint={`${support === 'free' ? '음식 제공' : '본인 부담'}, ${period || '제한 없이'}${period ? '일' : ''}`} className="border-y border-rule">
        <div className="space-y-5">
          <div>
            <span className={LABEL}>방문했을 때</span>
            <div className="grid grid-cols-2 gap-2">
              {([['free', '제가 제공해요'], ['paid', '본인이 부담해요']] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={support === k} onClick={() => setSupport(k)} className={chip(support === k)}>{l}</button>
              ))}
            </div>
          </div>
          <div>
            <span className={LABEL}>어디에 올릴까요</span>
            <div className="flex flex-wrap gap-2">
              {CHANNELS.map((c) => (
                <button key={c.key} type="button" aria-pressed={channels.includes(c.key)} className={chip(channels.includes(c.key))}
                  onClick={() => setChannels((v) => (v.includes(c.key) ? v.filter((x) => x !== c.key) : [...v, c.key]))}>{c.label}</button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className={LABEL}>며칠 동안</span>
            <input value={period} onChange={(e) => setPeriod(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" className={FIELD} />
          </label>
        </div>
      </Fold>
      {contactFee > 0 && (
        <div className="flex items-center justify-between text-[15px] text-ink">
          <span>보내는 비용</span><b className="font-bold tabular-nums">{formatNumber(contactFee * leadIds.length)}원</b>
        </div>
      )}
      <button type="button" onClick={() => void submit()} disabled={busy} className="ur-btn ur-btn-lg ur-btn-block ur-btn-primary">
        {busy ? '보내는 중' : `${leadIds.length}명에게 제안하기`}
      </button>
    </div>
  )
}
