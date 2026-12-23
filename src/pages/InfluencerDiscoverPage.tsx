/**
 * 🔎 소개할 매장 찾기 (`/influencer/discover`) — 협업한 매장은 내 링크, 아직인 매장은 소개비 요청.
 *
 * 🚨 2026-08-27 정정 — **"카탈로그 모델(마찰 0)"은 폐기됐다.**
 *   이 페이지는 어필리에이트(누구나 공유 2%) 시절에 만들어져 *아무 상품이나* 링크를 뽑아 줬고,
 *   화면은 "자동 commission 적립 · 거부당한 경우 (드물게) 0" 이라고 안내했다. 그런데
 *   어필리에이트는 **2026-08-22 종료**(대표 "심플하게")됐고, 지금 보상이 붙는 건
 *   **매장이 그 사람에게 제안한 딜**뿐이다. 즉 안내가 정반대였다 — "드물게 0"이 아니라
 *   **딜이 없으면 항상 0**이다.
 *
 *   그대로 두면 인플루언서가 링크를 뿌리고 첫 정산에서 0원을 본다. 버그가 아니라 **약속 위반**이라
 *   되돌리는 비용(환급 + 신뢰)이 훨씬 크다. 그래서:
 *     - 서버가 상품마다 `my_deal_pct` 를 실어 준다(결제 적립과 같은 조건 — marketing.routes)
 *     - 딜이 있는 상품만 링크 버튼을 준다. 없으면 "먼저 딜을 맺어야 합니다"로 안내
 *     - 링크를 만들 때 **몇 %인지 함께 보여 준다** — 무엇을 받는지 모르고 뿌리게 두지 않는다
 *
 * 🧹 2026-12-22 (대표 *"인플루언서 화면도 정리해줘 … 개선해야할 것들"*): "딜을 맺어야 붙습니다" 라고 말만 하고 **맺을 방법이 없었다**
 *   (상품마다 회색 상자 하나). 이제 그 자리에 [소개비 요청] 이 있다 — 이용권 상세의 요청과 같은 길(`/api/seeding/deal-request/:id`)로
 *   사장님께 알림이 가고, 사장님이 비율을 정해 제안하면 정산 화면에서 수락한다.
 *   모집 인원 막대(n/목표명)·인기순은 공동구매 시절 잔재라 뺐다.
 *
 * 매장은 referral_disabled 또는 marketing_enabled=0 으로 노출 거부 가능(기존).
 */

import { useMemo, useState } from 'react'
import DealRow from '@/components/deal/DealRow'
import { toast } from '@/hooks/useToast'
import SEO from '@/components/SEO'
import { Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { getUserIdSync } from '@/utils/auth'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import { ListLoadError } from '@/components/ui/list-load-error'
import { copyTextToClipboard } from '@/components/ui/copy-text-button'
import BrandLoader from '@/components/brand/BrandLoader'

interface Product {
  id: number
  name: string
  price: number
  original_price: number | null
  image_url: string | null
  category: string
  seller_id: number
  restaurant_name: string | null
  seller_name: string | null
  /** 🤝 2026-08-27: 내가 이 매장과 맺은 활성 딜의 %. null = 보상 없음(딜 미체결 또는 비로그인). */
  my_deal_pct: number | null
}

const CAT_LABELS: Record<string, string> = {
  meal_voucher: '식사',
  beauty_voucher: '미용',
  health_voucher: '헬스',
  pet_voucher: '반려',
  stay_voucher: '숙박',
  activity_voucher: '액티비티',
}

const wideBtn = 'h-11 rounded-xl text-[13px] font-medium'

export default function InfluencerDiscoverPage() {
  const [cat, setCat] = useState('all')
  const [filter, setFilter] = useState('')
  /** 요청은 **매장 단위**다(서버도 하루 한 번으로 묶는다) — 같은 매장의 다른 이용권에도 '요청함' 으로 보인다. */
  const [requested, setRequested] = useState<Record<number, 'busy' | 'done'>>({})
  const myId = getUserIdSync()

  const { data: resp, isLoading: loading, isError, refetch } = useApiQuery<{ items: Product[]; authed: boolean }>(
    ['influencer-discover', 'products', 'all'],
    '/api/influencer-discover/products',
    {
      params: { category: 'all' },
      select: (raw) => {
        const r = raw as { success?: boolean; data?: Product[]; authed?: boolean }
        return { items: r?.success ? (r.data || []) : [], authed: !!r?.authed }
      },
    },
  )
  const products = useMemo(() => resp?.items ?? [], [resp])
  const authed = (resp?.authed ?? false) && !!myId

  const refLink = (productId: number) => `https://urdeal.kr/pass/${productId}?ref=${encodeURIComponent(myId || '')}`

  async function copyLink(productId: number) {
    if (await copyTextToClipboard(refLink(productId))) toast.success('내 링크를 복사했어요')
    else toast.error('복사하지 못했어요')
  }

  async function shareLink(product: Product) {
    const url = refLink(product.id)
    const name = `${product.restaurant_name ? product.restaurant_name + ' · ' : ''}${product.name}`
    if (typeof navigator !== 'undefined' && navigator.share) {
      // 🗑️ 2026-10-15 (대표 결재 "0.5% 레퍼럴은 아예 없어"): 공유 글에 보너스 약속을 넣지 않는다 — 이 문구는 카톡방에 박힌다.
      try { await navigator.share({ title: name, text: name, url }); return } catch { return /* 취소 */ }
    }
    await copyLink(product.id)
  }

  async function requestDeal(p: Product) {
    if (requested[p.seller_id]) return
    setRequested((m) => ({ ...m, [p.seller_id]: 'busy' }))
    try {
      const r = await api.post(`/api/seeding/deal-request/${p.id}`)
      if (!r.data?.success) throw new Error(r.data?.error)
      setRequested((m) => ({ ...m, [p.seller_id]: 'done' }))
      toast.success('요청을 보냈어요. 사장님이 소개비를 정하면 알려 드릴게요')
    } catch (e) {
      setRequested((m) => { const n = { ...m }; delete n[p.seller_id]; return n })
      toast.error((e as { response?: { data?: { error?: string } } })?.response?.data?.error || (e as Error)?.message || '요청을 보내지 못했어요')
    }
  }

  // 분류 칩은 **지금 이용권이 있는 분류만** — 눌러도 빈 화면인 칩을 늘어놓지 않는다.
  const cats = useMemo(() => Object.keys(CAT_LABELS).filter((k) => products.some((p) => p.category === k)), [products])
  const q = filter.trim().toLowerCase()
  const filtered = products
    .filter((p) => cat === 'all' || p.category === cat)
    .filter((p) => !q || `${p.name} ${p.restaurant_name || ''} ${p.seller_name || ''}`.toLowerCase().includes(q))
    // 이미 협업한 매장이 먼저 — 바로 링크를 쓸 수 있는 것부터.
    .sort((a, b) => Number(b.my_deal_pct != null) - Number(a.my_deal_pct != null))

  return (
    <div className={`${SUB_PAGE_CLS} pb-20`}>
      <SEO title="소개할 매장 찾기 - 유어딜" description="소개하고 싶은 매장에 소개비를 요청하고, 협업한 매장은 내 링크로 소개하세요." url="/influencer/discover" />
      <SubPageHeader title="소개할 매장 찾기" fallback="/influencer/settlement" />

      <main className="ur-content-narrow mx-auto px-4 pt-2">
        <p className="text-[13px] leading-[1.5] text-gray-500 dark:text-gray-400">매장에 소개비를 요청하면 사장님이 비율을 정해 제안해요. 수락하면 내 링크로 팔릴 때마다 받아요.</p>

        <div className="relative mt-5">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="매장, 이용권 이름" aria-label="매장, 이용권 검색"
            className="h-11 w-full rounded-xl bg-wash pl-9 pr-3 text-[15px] text-gray-900 outline-none placeholder:text-gray-400 dark:text-white" />
        </div>

        {cats.length > 1 && (
          <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide">
            {['all', ...cats].map((k) => (
              <button key={k} type="button" onClick={() => setCat(k)} aria-pressed={cat === k}
                className={`h-9 shrink-0 rounded-full px-4 text-[13px] font-medium ${cat === k ? 'bg-brand text-white' : 'bg-wash text-gray-700 dark:text-gray-200'}`}>
                {k === 'all' ? '전체' : CAT_LABELS[k]}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="py-20"><BrandLoader /></div>
        ) : isError ? (
          <ListLoadError className="py-20" onRetry={() => { void refetch() }} />
        ) : filtered.length === 0 ? (
          <p className="py-20 text-center text-[13px] text-gray-500 dark:text-gray-400">{q ? '찾는 매장이 없어요' : '지금 소개할 수 있는 매장이 없어요'}</p>
        ) : (
          <ul className="mt-5 divide-y divide-rule">
            {filtered.map((p) => {
              const req = requested[p.seller_id]
              return (
                /* 🎫 2026-09-03: 줄 SSOT(`DealRow`) + 소개자 전용 동작. 눌러 들어가면 손님이 보는 상세다. */
                <li key={p.id} className="py-3">
                  <DealRow
                    to={`/pass/${p.id}`}
                    surface="plain"
                    imageUrl={p.image_url}
                    eyebrow={p.restaurant_name || p.seller_name || undefined}
                    title={p.name}
                    price={p.price}
                    originalPrice={p.original_price}
                    meta={p.my_deal_pct != null ? <span className="text-[13px] font-medium text-brand-text">내 소개비 {p.my_deal_pct}%</span> : undefined}
                  />
                  {/* 🚨 딜이 없으면 링크를 주지 않는다 — 주면 0원을 약속하는 것이다(`discover-deal-gate.test.ts`). */}
                  {p.my_deal_pct != null ? (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => copyLink(p.id)} className={`${wideBtn} bg-wash text-gray-900 dark:text-white`}>링크 복사</button>
                      <button type="button" onClick={() => shareLink(p)} className={`${wideBtn} bg-brand text-white`}>공유</button>
                    </div>
                  ) : (
                    authed
                      ? <button type="button" disabled={!!req} onClick={() => requestDeal(p)} className={`${wideBtn} mt-2 w-full bg-brand-tint text-brand-text disabled:bg-wash disabled:text-gray-500 dark:disabled:text-gray-400`}>{req === 'done' ? '요청했어요' : req === 'busy' ? '보내는 중' : '소개비 요청'}</button>
                      : <Link to={`/login?returnUrl=${encodeURIComponent('/influencer/discover')}`} className={`${wideBtn} mt-2 flex w-full items-center justify-center bg-brand-tint text-brand-text`}>로그인하고 소개비 요청</Link>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </main>
    </div>
  )
}
