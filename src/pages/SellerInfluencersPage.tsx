/**
 * 📣 소개해 줄 사람 찾기 — 유어애즈 DB 탐색 + 협업 제안 (2026-08-20 대표 확정 · 2026-12-24 단순화)
 *   고르기 → 제안 두 걸음. 제안은 떠 있는 창이 아니라 같은 화면에서 이어 쓴다(휴대폰 뒤로가기 = 다시 고르기).
 * 🔒 연락처는 이 화면 어디에도 없다 — 발송은 유어딜이 대행한다(서버가 아예 안 내려줌).
 */
import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import NextStep from '@/pages/owner-kit/NextStep'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import SentOutreachList from './seller-influencers/SentOutreachList'
import OfferForm from './seller-influencers/OfferForm'
import SEO from '@/components/SEO'
import api from '@/lib/api'
import { useBackButton } from '@/hooks/useBackButton'
import { formatNumber } from '@/utils/format'
import { Select } from '@/components/ui/select'

interface Lead {
  id: number; platform: string; handle: string; name: string | null; category: string | null
  region: string | null; thumbnail: string | null
  subscriber_count: number; recent_avg_views: number | null
}
const FOLLOWER_BANDS = [
  { label: '팔로워 수', min: 0, max: 0 },
  { label: '1천~1만', min: 1000, max: 10000 },
  { label: '1만~10만', min: 10000, max: 100000 },
  { label: '10만 이상', min: 100000, max: 0 },
]
const PAGE = 20
const MAX = 50 // 서버가 한 번에 받는 수
const big = (n: number) => (n >= 10000 ? `${(n / 10000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '')}만` : formatNumber(n))

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
// 🎬 한 명을 고르면 아래에서 "제안하기" 가 올라온다 — 다음에 누를 곳을 눈이 따라간다. 처음 한 번만.
injectMotionCss('ur-m-pickbar', `@keyframes ur-pickbar { from { transform: translateY(100%); } to { transform: none; } }.ur-pickbar { animation: ur-pickbar .3s cubic-bezier(.2,.8,.2,1) both; }@media (prefers-reduced-motion: reduce) { .ur-pickbar { animation: none; } }`)

export default function SellerInfluencersPage() {
  const navigate = useNavigate()
  const [sentKey, setSentKey] = useState(0)
  const [rows, setRows] = useState<Lead[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'preparing'>('loading')
  // 🔒 유어애즈 DB 열람 차단 상태 — 실패 토스트로 뭉개면 사장님이 무엇을 해야 하는지 모른다.
  const [blocked, setBlocked] = useState<{ code: string; error: string } | null>(null)
  const [contactFee, setContactFee] = useState(0)
  const [cats, setCats] = useState<{ category: string; n: number }[]>([])
  const [cat, setCat] = useState('')
  const [band, setBand] = useState(0)
  const [sort, setSort] = useState('followers')
  const [picked, setPicked] = useState<Map<number, string>>(new Map())
  const [writing, setWriting] = useState(false)
  useBackButton(writing, () => setWriting(false), true)

  const load = useCallback(async (p = 1) => {
    setState('loading')
    try {
      const b = FOLLOWER_BANDS[band]
      const r = await api.get('/api/seller/influencers/list', {
        params: { page: p, limit: PAGE, sort, ...(cat ? { category: cat } : {}),
          ...(b.min ? { min_followers: b.min } : {}), ...(b.max ? { max_followers: b.max } : {}) },
      })
      if (!r.data?.success) throw new Error()
      setRows((prev) => (p === 1 ? r.data.data || [] : [...prev, ...(r.data.data || [])]))
      setTotal(r.data.total || 0); setPage(p)
      setContactFee(r.data.contact_fee_krw || 0); setBlocked(null)
      setState(r.data.configured === false ? 'preparing' : 'ready')
    } catch (e) {
      // 403(대행사 계정) · 429(일일 열람 상한) 는 "오류"가 아니라 **상태**다 — 그대로 보여 준다.
      const res = (e as { response?: { data?: { code?: string; error?: string; blocked?: boolean } } })?.response
      if (res?.data?.blocked) setBlocked({ code: res.data.code || '', error: res.data.error || '' })
      setState(res?.data?.blocked ? 'ready' : 'failed')
    }
  }, [cat, band, sort])
  useEffect(() => { void load(1) }, [load])
  useEffect(() => { api.get('/api/seller/influencers/categories').then(r => setCats(r.data?.data || [])).catch(() => {}) }, [])

  const toggle = (r: Lead) => setPicked((prev) => {
    const n = new Map(prev)
    if (!n.delete(r.id) && n.size < MAX) n.set(r.id, r.handle || r.name || '')
    return n
  })
  const agency = blocked?.code === 'ADS_DB_AGENCY_BLOCKED'
  const first = state === 'loading' && rows.length === 0

  return (
    <SellerLayout title={writing ? '소개비 제안' : '소개해 줄 사람 찾기'}>
      <SEO title="소개해 줄 사람 찾기 - 유어딜 셀러" description="소개해 줄 사람 찾기" noindex />
      <div className="mx-auto max-w-xl space-y-5">
        {writing ? (
          <OfferForm leadIds={[...picked.keys()]} names={[...picked.values()]} contactFee={contactFee} onBack={() => setWriting(false)}
            onDone={() => { setWriting(false); setPicked(new Map()); setSentKey((k) => k + 1) }} />
        ) : agency ? (
          <>
            {/* 2026-12-23: 종전엔 '등록 유형을 직접으로 바꿔 주세요' 라고 했는데 그걸 바꾸는 화면이 없었다. 지금 할 수 있는 길을 준다. */}
            <NextStep title="이 목록은 사장님이 직접 연 가게만 볼 수 있어요" desc="아는 사람이 있다면 협업 코드를 보내서 바로 시작할 수 있어요"
              action={{ label: '협업 코드 만들기', onClick: () => navigate('/seller/influencer-deals') }} />
            <SentOutreachList refreshKey={sentKey} />
          </>
        ) : (
          <>
            <SentOutreachList refreshKey={sentKey} />
            {(cats.length > 0 || rows.length > 0) && (
              <div className="grid grid-cols-3 gap-2">
                {([
                  ['종류', cat, setCat, [['', '종류 전체'], ...cats.map((c) => [c.category, c.category])]],
                  ['팔로워 수', String(band), (v: string) => setBand(Number(v)), FOLLOWER_BANDS.map((b, i) => [String(i), b.label])],
                  ['순서', sort, setSort, [['followers', '팔로워순'], ['avg_views', '조회순'], ['score', '추천순']]],
                ] as Array<[string, string, (v: string) => void, string[][]]>).map(([label, value, set, options]) => (
                  <Select key={label} aria-label={label} value={value} onChange={(e) => set(e.target.value)}
                    className="min-h-[44px] w-full min-w-0 rounded-xl border border-gray-200 bg-white px-3 text-[13px] text-gray-900">
                    {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                ))}
              </div>
            )}

            {first ? <DashboardLoading /> : blocked ? (
              <NextStep title={blocked.error} action={picked.size > 0 ? { label: `고른 ${picked.size}명에게 제안하기`, onClick: () => setWriting(true) } : undefined} />
            ) : state === 'failed' && rows.length === 0 ? (
              <NextStep title="불러오지 못했어요" action={{ label: '다시 불러오기', onClick: () => void load(1) }} />
            ) : state === 'preparing' ? (
              <NextStep title="목록을 준비하고 있어요" />
            ) : rows.length === 0 ? (
              <NextStep title="조건에 맞는 사람이 없어요" action={{ label: '조건 지우기', onClick: () => { setCat(''); setBand(0) } }} />
            ) : (
              <ul className={`divide-y divide-rule ${state === 'loading' && page === 1 ? 'opacity-60' : ''}`}>
                {rows.map((r) => (
                  <li key={r.id}>
                    <label className="flex min-h-[64px] cursor-pointer items-center gap-3">
                      {r.thumbnail
                        ? <img src={r.thumbnail} alt="" width={40} height={40} loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} className="h-10 w-10 shrink-0 rounded-full bg-wash object-cover" />
                        : <span className="h-10 w-10 shrink-0 rounded-full bg-wash" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-ink">{r.handle || r.name}</span>
                        <span className="block truncate text-[13px] text-ink-soft">{[r.category || r.platform, r.region].filter(Boolean).join(', ')}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[15px] font-bold tabular-nums text-ink">{big(r.subscriber_count)}</span>
                        {!!r.recent_avg_views && <span className="block text-[12px] tabular-nums text-ink-soft">조회 {big(r.recent_avg_views)}</span>}
                      </span>
                      <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r)} className="h-5 w-5 shrink-0 accent-brand" />
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {!blocked && rows.length > 0 && rows.length < total && (
              <button type="button" disabled={state === 'loading'} onClick={() => void load(page + 1)} className="min-h-[48px] w-full text-[15px] font-medium text-brand-text disabled:opacity-50">
                {state === 'loading' ? '불러오는 중' : state === 'failed' ? '다시 불러오기' : '더 보기'}
              </button>
            )}
            {!blocked && picked.size > 0 && (
              <div className="ur-pickbar sticky bottom-0 -mx-1 bg-white px-1 py-3">
                <button type="button" onClick={() => setWriting(true)} className="ur-btn ur-btn-lg ur-btn-block ur-btn-primary">{picked.size}명에게 제안하기</button>
              </div>
            )}
          </>
        )}
      </div>
    </SellerLayout>
  )
}
