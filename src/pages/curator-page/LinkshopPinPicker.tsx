/**
 * 🏁 이용권 담기 (`/u/me/add` · `/influencer/discover`) — 내 유어샵에 담고, 매장에 소개비를 요청하고, 협업한 것은 내 링크로 보낸다.
 *
 * 🧭 2026-12-26 (대표 *"여섯 곳 전부 고치기"*): '이용권 담기' 와 '소개할 매장 찾기' 가 **같은 이용권을 두 화면에서** 보여 줬다.
 *   담는 곳에서는 소개비를 못 요청하고, 요청하는 곳에서는 담을 수 없어 둘을 오가야 했다. 한 줄에 둘 다 있다.
 *   두 주소는 이미 퍼진 링크라 그대로 살리고 같은 화면을 그린다.
 *   담은 직후 뜨던 '한 줄 추천' 창은 걷었다 — 여러 개를 고르는 중에 매번 가로막았다. 추천 글은 유어샵 관리 › 담은 이용권 정리에서 쓴다.
 *
 * 🚨 협업(딜)이 없는 매장에는 내 링크를 주지 않는다(`discover-deal-gate.test.ts`) — 어필리에이트는 2026-08-22 에 끝났고 지금 소개비가
 *   붙는 것은 매장과 정한 딜뿐이다. 링크부터 주면 첫 정산에서 0원을 본다. 비율(`my_deal_pct`)은 서버가 결제 적립과 같은 조건으로 준다.
 * 🧭 순서 = 매장 이용권(협업한 매장 먼저) → 교환권(여섯 개만, 더 보기). 아직 안 파는 이용권은 뺀다(담아 둔 것은 남긴다).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Plus, Search, X } from 'lucide-react'
import api from '@/lib/api'
import { curatorApi } from '@/features/curator/api/curator-api'
import { toast } from '@/hooks/useToast'
import { CURATOR_DEFAULTS } from '@/shared/constants/policy'
import SEO from '@/components/SEO'
import DealRow from '@/components/deal/DealRow'
import { invalidateCurator } from '@/features/curator/curator-page-cache'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { useSafeBack } from '@/hooks/useSafeBack'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import { ListLoadError } from '@/components/ui/list-load-error'
import { copyTextToClipboard } from '@/lib/copy-text'
import { getUserIdSync } from '@/utils/auth'

interface PickItem {
  id: number
  name: string
  price: number
  original_price?: number | null
  image_url?: string | null
  restaurant_name?: string | null
  brand_name?: string | null
  deal_only?: number
  /** 아직 팔지 않는 이용권(오픈 알림만) — 담아도 살 수 없어 여기서는 내지 않는다. */
  fcfs?: { alert?: boolean } | null
  /** 매장 이용권 출처 — 미리보기 목적지를 /pass/:id 로 (교환권은 /products/:id). */
  gb?: boolean
}
/** 소개비를 요청할 수 있는(= 받을 사장님이 있는) 이용권. */
interface AskItem {
  id: number; name: string; price: number; original_price: number | null; image_url: string | null
  seller_id: number; restaurant_name: string | null; seller_name: string | null
  /** 내가 이 매장과 맺은 활성 딜의 %. null = 아직 협업 전. */
  my_deal_pct: number | null
}

/** 교환권은 100개라 처음엔 여섯 개만. */
const GIFT_FIRST = 6

// 🏁 재진입 시 cold fetch 없이 즉시 페인트(세션 모듈 캐시, 60s TTL). 핀 맵은 캐시 안 함 — 항상 fresh.
const PICKER_CACHE_TTL = 60_000
let _cache: { items: PickItem[]; at: number } | null = null
const freshItems = () => (_cache && Date.now() - _cache.at < PICKER_CACHE_TTL ? _cache.items : null)

/** 🎬 담으면 그 사진이 위의 '내 유어샵' 으로 날아가 들어간다 — 어디에 담겼는지를 글 대신 보여 준다. */
function flyToShop(img: HTMLElement | null | undefined, target: HTMLElement | null) {
  if (!img || !target || typeof img.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const a = img.getBoundingClientRect(), b = target.getBoundingClientRect()
  const ghost = img.cloneNode(true) as HTMLElement
  ghost.setAttribute('aria-hidden', 'true')
  Object.assign(ghost.style, { position: 'fixed', left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`, borderRadius: '12px', objectFit: 'cover', zIndex: '10600', pointerEvents: 'none' })
  document.body.appendChild(ghost)
  const x = b.left + b.width / 2 - (a.left + a.width / 2), y = b.top + b.height / 2 - (a.top + a.height / 2)
  const run = ghost.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${x * 0.35}px, ${y * 0.6 - 24}px) scale(.6)`, opacity: 1, offset: 0.55 },
    { transform: `translate(${x}px, ${y}px) scale(.12)`, opacity: 0.2 },
  ], { duration: 560, easing: 'cubic-bezier(.3,.7,.3,1)' })
  run.onfinish = () => { ghost.remove(); target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' }) }
  run.oncancel = () => ghost.remove()
}

const pill = 'inline-flex h-9 items-center justify-center gap-1 rounded-full px-4 text-[13px] font-medium active:opacity-70'

export default function LinkshopPinPicker() {
  const navigate = useNavigate()
  const goBack = useSafeBack('/u/me')
  const myId = getUserIdSync()
  const [query, setQuery] = useState('')
  const [allGifts, setAllGifts] = useState(false)
  const shopRef = useRef<HTMLButtonElement>(null)

  // 이미 핀된 상품: product_id → pin_id (토글 제거에 pin_id 필요).
  const [pinMap, setPinMap] = useState<Map<number, number>>(new Map())
  const [pinsLoaded, setPinsLoaded] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  /** 요청은 **매장 단위**다(서버도 하루 한 번으로 묶는다) — 같은 매장의 다른 이용권에도 '요청했어요' 로 보인다. */
  const [requested, setRequested] = useState<Record<number, 'busy' | 'done'>>({})

  // 🚧 2026-12-14 대표 "이용권이랑 같이 뜨면 안돼" — 유어샵엔 택배(쇼핑) 상품을 못 담으므로(서버 거절) 이용권만 받아 온다.
  const [items, setItems] = useState<PickItem[] | null>(freshItems)
  const [failed, setFailed] = useState(false)
  const askQ = useApiQuery<AskItem[]>(['influencer-discover', 'products', 'all', myId || ''], '/api/influencer-discover/products', {
    params: { category: 'all' },
    select: (raw) => { const r = raw as { success?: boolean; data?: AskItem[] }; return r?.success ? r.data || [] : [] },
  })

  useEffect(() => {
    let alive = true
    curatorApi.getPinStats(1)
      .then((res) => { if (alive) setPinMap(new Map((res.stats || []).map((s) => [s.product_id, s.id]))) })
      .catch(() => { /* 비어있게 시작 */ })
      .finally(() => { if (alive) setPinsLoaded(true) })
    return () => { alive = false }
  }, [])

  const load = useCallback(() => {
    setFailed(false)
    Promise.allSettled([
      api.get('/api/group-buy/products?status=active&limit=200'),
      api.get('/api/products?deal_only=1&sort=popular&limit=100'),
    ]).then(([stores, gifts]) => {
      const ok = (r: PromiseSettledResult<{ data?: { success?: boolean; data?: PickItem[] } }>) => (r.status === 'fulfilled' && r.value.data?.success ? r.value.data.data || [] : null)
      const a = ok(stores), b = ok(gifts)
      if (!a && !b) { setFailed(true); return }
      const merged = new Map<number, PickItem>()
      for (const it of a || []) if (it?.id) merged.set(it.id, { ...it, gb: true })
      for (const it of b || []) if (it?.id && !merged.has(it.id)) merged.set(it.id, it)
      const list = Array.from(merged.values())
      _cache = { items: list, at: Date.now() }
      setItems(list)
    })
  }, [])
  useEffect(() => { if (!freshItems()) load() }, [load])

  const asks = useMemo(() => new Map((askQ.data ?? []).map((a) => [a.id, a])), [askQ.data])
  const [stores, gifts] = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hit = (items || []).filter((it) => !q || `${it.name || ''} ${it.restaurant_name || ''} ${it.brand_name || ''}`.toLowerCase().includes(q))
    const isGift = (it: PickItem) => !it.gb || Number(it.deal_only) === 1
    const rank = (it: PickItem) => (asks.get(it.id)?.my_deal_pct != null ? 0 : asks.has(it.id) ? 1 : 2)
    // 아직 안 파는 것은 빼되, 이미 담아 둔 것은 남긴다(여기서 뺄 수 있어야 한다).
    const s = hit.filter((it) => !isGift(it) && (!it.fcfs?.alert || pinMap.has(it.id)))
    return [s.sort((x, y) => rank(x) - rank(y)), hit.filter(isGift)]
  }, [items, query, pinMap, asks])
  const giftsShown = allGifts || query ? gifts : gifts.slice(0, GIFT_FIRST)

  async function toggle(item: PickItem, img?: HTMLElement | null) {
    if (busyId) return
    const existingPinId = pinMap.get(item.id)
    setBusyId(item.id)
    try {
      if (existingPinId) {
        const res = await curatorApi.removePin(existingPinId)
        if (!res?.success) { toast.error('빼지 못했어요'); return }
        setPinMap((prev) => { const n = new Map(prev); n.delete(item.id); return n })
        invalidateCurator() // 유어샵 재진입 시 즉시 반영(stale flash 방지)
        return
      }
      if (pinMap.size >= CURATOR_DEFAULTS.PIN_MAX_PER_USER) { toast.error(`${CURATOR_DEFAULTS.PIN_MAX_PER_USER}개까지 담을 수 있어요`); return }
      const res = await curatorApi.addPin(item.id)
      if (res?.success && res.pin) {
        const newPinId = res.pin.id
        setPinMap((prev) => new Map(prev).set(item.id, newPinId))
        invalidateCurator()
        flyToShop(img, shopRef.current)
      } else if (res?.code === 'ALREADY_PINNED') toast.info('이미 담은 이용권이에요')
      else toast.error(res?.error || '담지 못했어요')
    } catch {
      toast.error('처리하지 못했어요. 잠시 뒤 다시 눌러 주세요')
    } finally {
      setBusyId(null)
    }
  }

  const refLink = (productId: number) => `https://urdeal.kr/pass/${productId}?ref=${encodeURIComponent(myId || '')}`
  async function copyLink(productId: number) {
    if (await copyTextToClipboard(refLink(productId))) toast.success('내 링크를 복사했어요')
    else toast.error('복사하지 못했어요')
  }
  async function shareLink(p: AskItem) {
    const url = refLink(p.id)
    const name = [p.restaurant_name, p.name].filter(Boolean).join(' ')
    if (typeof navigator !== 'undefined' && navigator.share) {
      // 🗑️ 2026-10-15 (대표 결재 "0.5% 레퍼럴은 아예 없어"): 공유 글에 보너스 약속을 넣지 않는다 — 이 문구는 카톡방에 박힌다.
      try { await navigator.share({ title: name, text: name, url }); return } catch { return /* 취소 */ }
    }
    await copyLink(p.id)
  }
  async function requestDeal(p: AskItem) {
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

  const row = (item: PickItem) => {
    const p = asks.get(item.id)
    const pinned = pinMap.has(item.id)
    const req = p ? requested[p.seller_id] : undefined
    return (
      <li key={item.id} data-pick-row>
        <div className="flex items-center gap-3">
          <DealRow to={item.gb ? `/pass/${item.id}` : `/products/${item.id}`} surface="plain" className="min-w-0 flex-1"
            imageUrl={item.image_url} eyebrow={item.restaurant_name || p?.seller_name || item.brand_name || undefined} title={item.name}
            price={item.price} originalPrice={item.original_price} unit={Number(item.deal_only) === 1 ? '딜' : '원'}
            meta={p?.my_deal_pct != null ? <span className="text-[13px] font-medium text-brand-text">내 소개비 {p.my_deal_pct}%</span> : undefined} />
          <button type="button" aria-pressed={pinned} aria-label={`${item.name} ${pinned ? '유어샵에서 빼기' : '유어샵에 담기'}`} disabled={busyId === item.id || !pinsLoaded}
            onClick={(e) => { void toggle(item, e.currentTarget.closest('[data-pick-row]')?.querySelector('img')) }}
            className={`${pill} w-[76px] shrink-0 px-0 disabled:opacity-50 ${pinned ? 'bg-brand text-white' : 'bg-brand-tint text-brand-text'}`}>
            {pinned ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}{pinned ? '담음' : '담기'}
          </button>
        </div>
        {/* 🚨 딜이 없으면 링크를 주지 않는다 — 주면 0원을 약속하는 것이다. */}
        {p && (
          <div className="-mt-1 flex gap-2 pb-5 pl-[100px]">
            {p.my_deal_pct != null ? (
              <>
                <button type="button" onClick={() => shareLink(p)} className={`${pill} bg-wash text-gray-900 dark:text-white`}>공유</button>
                <button type="button" onClick={() => copyLink(p.id)} className={`${pill} bg-wash text-gray-900 dark:text-white`}>링크 복사</button>
              </>
            ) : (
              <button type="button" disabled={!!req} onClick={() => requestDeal(p)} className={`${pill} bg-wash text-gray-900 dark:text-white disabled:text-gray-500 dark:disabled:text-gray-400`}>
                {req === 'done' ? '요청했어요' : req === 'busy' ? '보내는 중' : '소개비 요청'}
              </button>
            )}
          </div>
        )}
      </li>
    )
  }

  return (
    <div className={`${SUB_PAGE_CLS} pb-28`}>
      <SEO title="이용권 담기 - 유어딜" description="소개하고 싶은 이용권을 내 유어샵에 담고, 매장에 소개비를 요청하세요." url="/influencer/discover" />
      <SubPageHeader title="이용권 담기" onBack={goBack} wideSides
        right={
          <button ref={shopRef} type="button" onClick={() => navigate('/u/me')} className="whitespace-nowrap text-[13px] font-medium text-brand-text">
            내 유어샵{pinMap.size > 0 && <span className="ml-1 tabular-nums">{pinMap.size}</span>}
          </button>
        } />
      <main className="ur-content-narrow mx-auto px-4 pt-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="매장, 이용권 이름" aria-label="매장, 이용권 검색"
            className="h-11 w-full rounded-xl bg-wash pl-9 pr-9 text-[15px] text-gray-900 outline-none placeholder:text-gray-400 dark:text-white" />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="지우기" className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center text-gray-400"><X className="h-4 w-4" /></button>
          )}
        </div>

        {failed ? (
          <ListLoadError className="py-20" onRetry={load} />
        ) : !items || askQ.isLoading ? (
          <div className="mt-8 space-y-8">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="h-[88px] w-[88px] shrink-0 animate-pulse rounded-xl bg-gray-100 dark:bg-[#1D1F29]" />
                <div className="flex-1 space-y-2"><div className="h-4 w-1/3 animate-pulse rounded bg-gray-100 dark:bg-[#1D1F29]" /><div className="h-4 w-2/3 animate-pulse rounded bg-gray-100 dark:bg-[#1D1F29]" /></div>
              </div>
            ))}
          </div>
        ) : stores.length + gifts.length === 0 ? (
          <p className="py-20 text-center text-[13px] text-gray-500 dark:text-gray-400">{query ? '찾는 이용권이 없어요' : '담을 수 있는 이용권이 없어요'}</p>
        ) : (
          <>
            {stores.length > 0 && (
              <section className="mt-8" data-testid="pick-stores">
                <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">매장 이용권</h2>
                <ul className="divide-y divide-rule">{stores.map(row)}</ul>
              </section>
            )}
            {gifts.length > 0 && (
              <section className="mt-8" data-testid="pick-gifts">
                <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">교환권</h2>
                <ul className="divide-y divide-rule">{giftsShown.map(row)}</ul>
                {giftsShown.length < gifts.length && (
                  <button type="button" onClick={() => setAllGifts(true)} className="mt-3 h-11 w-full rounded-xl bg-wash text-[13px] font-medium text-gray-900 dark:text-white">교환권 {gifts.length - giftsShown.length}개 더 보기</button>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
