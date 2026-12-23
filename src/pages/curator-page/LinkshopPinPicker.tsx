/**
 * 🏁 이용권 담기 (`/u/me/add`) — 내 유어샵에 올릴 이용권을 눌러서 담고 뺀다 (2026-06-22 대표 "전용 페이지").
 *
 *   🧭 2026-12-23 (대표 *"헷갈릴만한 부분들 개선 … 심플하게 보여야하고, 세련되게"*): 종전엔 교환권 100개가 먼저 나와
 *   매장 이용권이 한참 아래 있었고(버튼 402개 · 화면 25장 길이), 아직 안 파는 예시 이용권도 섞여 있었다.
 *   이제 **매장 이용권 → 교환권(여섯 개만, 더 보기)** 순서이고 안 파는 것은 뺀다.
 *   도달할 수 없던 '상품(쇼핑)' 탭 코드도 걷었다 — 유어샵엔 택배 상품을 담을 수 없다(서버 거절, 2026-12-14).
 *
 *   - 인증: ProtectedRoute(requireUser) — 본인만 (me 엔드포인트 사용).
 *   - 토글: curatorApi.addPin / removePin (직접 — usePinAction 의 로그인 redirect/클립보드 흐름 불필요).
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Check, Loader2, Plus, Search, X } from 'lucide-react'
import api from '@/lib/api'
import { curatorApi } from '@/features/curator/api/curator-api'
import { toast } from '@/hooks/useToast'
import { CURATOR_DEFAULTS } from '@/shared/constants/policy'
import SEO from '@/components/SEO'
// 🎨 2026-06-22 (대표 — "커스텀 카드 그만, 표준 카드 재사용"): picker 도 홈/쇼핑/동네딜과 같은
//   표준 카드(홈과 같은 `GroupBuyFeedCard`)를 그대로 써 디자인 영구 동기화. 카드 위에 핀 토글 버튼만 오버레이.
import GroupBuyFeedCard from '@/pages/main-home/GroupBuyFeedCard'
import { invalidateCurator } from '@/features/curator/curator-page-cache'
import { affiliateRatePct } from '@/shared/affiliate-rate'
import { useSafeBack } from '@/hooks/useSafeBack'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import { ListLoadError } from '@/components/ui/list-load-error'

interface PickItem {
  id: number
  name: string
  price: number
  original_price?: number | null
  image_url?: string | null
  category?: string | null
  restaurant_name?: string | null
  brand_name?: string | null
  deal_only?: number
  dominant_color?: string | null
  /** 추천 적립률 — **분수**(0.05 = 5%). 해석은 `@/shared/affiliate-rate` 하나가 한다. */
  referral_commission_rate?: number | null
  /** 0/1 — 적립이 꺼진 상품엔 배지를 달면 안 된다(약속 위반). */
  referral_enabled?: number | null
  /** 아직 팔지 않는 이용권(오픈 알림만) — 담아도 살 수 없어 여기서는 내지 않는다. */
  fcfs?: { alert?: boolean } | null
  /** 매장 이용권 출처 — 카드 본문 미리보기 목적지를 /pass/:id 로 (교환권은 /products/:id). */
  gb?: boolean
}

/** 교환권은 100개라 처음엔 여섯 개만 — 종전엔 이것이 먼저 전부 펼쳐져 매장 이용권까지 한참 내려가야 했다. */
const GIFT_FIRST = 6

// 🏁 2026-06-22 (로딩 워밍): picker 재진입 시 cold fetch 없이 즉시 페인트(세션 모듈 캐시, 60s TTL).
//   핀 맵은 캐시 안 함 — 항상 fresh(다른 곳에서 담/뺐을 수 있음).
const PICKER_CACHE_TTL = 60_000
let _cache: { items: PickItem[]; at: number } | null = null
const freshItems = () => (_cache && Date.now() - _cache.at < PICKER_CACHE_TTL ? _cache.items : null)

export default function LinkshopPinPicker() {
  const navigate = useNavigate()
  const goBack = useSafeBack('/u/me')
  const [query, setQuery] = useState('')
  const [allGifts, setAllGifts] = useState(false)

  // 이미 핀된 상품: product_id → pin_id (토글 제거에 pin_id 필요).
  const [pinMap, setPinMap] = useState<Map<number, number>>(new Map())
  const [pinsLoaded, setPinsLoaded] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  // 🏁 2026-06-22 (추천 코멘트 루프): 담은 직후 한 줄 추천 코멘트 입력(선택) — 동기 부여 최고 시점.
  const [noteFor, setNoteFor] = useState<{ pinId: number; name: string } | null>(null)

  // 🚧 2026-12-14 대표 "이용권이랑 같이 뜨면 안돼" — 유어샵엔 택배(쇼핑) 상품을 못 담으므로(서버 거절) 이용권만 받아 온다.
  const [items, setItems] = useState<PickItem[] | null>(freshItems)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    curatorApi.getPinStats(1)
      .then((res) => {
        if (!alive) return
        const m = new Map<number, number>()
        for (const s of res.stats || []) m.set(s.product_id, s.id)
        setPinMap(m)
      })
      .catch(() => { /* 비어있게 시작 */ })
      .finally(() => { if (alive) setPinsLoaded(true) })
    return () => { alive = false }
  }, [])

  // ── 매장 이용권 + 교환권(브랜드 기프티콘) — 매장 이용권이 먼저다(소개비가 붙을 수 있는 것) ──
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

  const [stores, gifts] = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hit = (items || []).filter((it) => !q || `${it.name || ''} ${it.restaurant_name || ''} ${it.brand_name || ''}`.toLowerCase().includes(q))
    const isGift = (it: PickItem) => !it.gb || Number(it.deal_only) === 1
    // 아직 안 파는 것은 빼되, 이미 담아 둔 것은 남긴다(여기서 뺄 수 있어야 한다).
    return [hit.filter((it) => !isGift(it) && (!it.fcfs?.alert || pinMap.has(it.id))), hit.filter(isGift)]
  }, [items, query, pinMap])
  const giftsShown = allGifts || query ? gifts : gifts.slice(0, GIFT_FIRST)

  const pinnedCount = pinMap.size

  async function toggle(item: PickItem) {
    if (busyId) return
    const existingPinId = pinMap.get(item.id)
    setBusyId(item.id)
    try {
      if (existingPinId) {
        const res = await curatorApi.removePin(existingPinId)
        if (res?.success) {
          setPinMap((prev) => { const n = new Map(prev); n.delete(item.id); return n })
          invalidateCurator() // 유어샵 재진입 시 즉시 반영(stale flash 방지)
          toast.success('유어샵에서 뺐어요')
        } else {
          toast.error('빼지 못했어요')
        }
      } else {
        if (pinMap.size >= CURATOR_DEFAULTS.PIN_MAX_PER_USER) {
          toast.error(`${CURATOR_DEFAULTS.PIN_MAX_PER_USER}개까지 담을 수 있어요`)
          return
        }
        const res = await curatorApi.addPin(item.id)
        if (res?.success && res.pin) {
          const newPinId = res.pin.id
          setPinMap((prev) => { const n = new Map(prev); n.set(item.id, newPinId); return n })
          invalidateCurator() // 유어샵 재진입 시 즉시 반영
          // 추천 코멘트 입력(선택) — 담은 직후 바로. 닫으면 코멘트 없이 유지.
          setNoteFor({ pinId: newPinId, name: item.name })
        } else if (res?.code === 'ALREADY_PINNED') {
          toast.info('이미 담은 이용권이에요')
        } else {
          toast.error(res?.error || '담지 못했어요')
        }
      }
    } catch {
      toast.error('처리하지 못했어요. 잠시 뒤 다시 눌러 주세요')
    } finally {
      setBusyId(null)
    }
  }

  const grid = (list: PickItem[]) => (
    <div className="mt-3 grid grid-cols-2 gap-3">
      {list.map((item) => (
        <PickCard key={item.id} item={item} pinned={pinMap.has(item.id)} busy={busyId === item.id || !pinsLoaded} onToggle={() => toggle(item)} />
      ))}
    </div>
  )

  return (
    <>
      <SEO title="이용권 담기 - 유어딜" description="소개하고 싶은 이용권을 내 유어샵에 담아요" url="/u/me/add" />
      <div className={`${SUB_PAGE_CLS} pb-28`}>
        <SubPageHeader title="이용권 담기" onBack={goBack} wideSides
          right={pinnedCount > 0 ? <button type="button" onClick={() => navigate('/u/me')} className="whitespace-nowrap text-[13px] font-medium text-brand-text">내 유어샵 보기</button> : undefined} />
        <main className="ur-content-narrow mx-auto px-4 pt-2">
          <p className="text-[13px] text-gray-500 dark:text-gray-400">{pinnedCount > 0 ? `${pinnedCount}개 담았어요` : '담은 이용권이 내 유어샵에 바로 보여요'}</p>
          <div className="relative mt-3">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="매장, 이용권 이름" aria-label="매장, 이용권 검색"
              className="h-11 w-full rounded-xl bg-wash pl-9 pr-9 text-[15px] text-gray-900 outline-none placeholder:text-gray-400 dark:text-white" />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="지우기" className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center text-gray-400"><X className="h-4 w-4" /></button>
            )}
          </div>

          {failed ? (
            <ListLoadError className="py-20" onRetry={load} />
          ) : !items ? (
            <div className="mt-8 grid grid-cols-2 gap-3">
              {[...Array(6)].map((_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-2xl bg-gray-100 dark:bg-[#1D1F29]" />)}
            </div>
          ) : stores.length + gifts.length === 0 ? (
            <p className="py-20 text-center text-[13px] text-gray-500 dark:text-gray-400">{query ? '찾는 이용권이 없어요' : '담을 수 있는 이용권이 없어요'}</p>
          ) : (
            <>
              {stores.length > 0 && (
                <section className="mt-8" data-testid="pick-stores">
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">매장 이용권</h2>
                    <Link to="/influencer/discover" className="text-[13px] font-medium text-brand-text">소개비 요청하기</Link>
                  </div>
                  {grid(stores)}
                </section>
              )}
              {gifts.length > 0 && (
                <section className="mt-8" data-testid="pick-gifts">
                  <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">교환권</h2>
                  <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">편의점, 카페 교환권이에요. 소개비는 없어요.</p>
                  {grid(giftsShown)}
                  {giftsShown.length < gifts.length && (
                    <button type="button" onClick={() => setAllGifts(true)} className="mt-3 h-11 w-full rounded-xl bg-wash text-[13px] font-medium text-gray-900 dark:text-white">교환권 {gifts.length - giftsShown.length}개 더 보기</button>
                  )}
                </section>
              )}
            </>
          )}
        </main>
      </div>
      {noteFor && (
        <NoteModal
          pinId={noteFor.pinId}
          productName={noteFor.name}
          onClose={() => setNoteFor(null)}
        />
      )}
    </>
  )
}

// 🏁 2026-06-22 (추천 코멘트 루프): 담은 직후 한 줄 추천 코멘트(선택) 바텀시트. 유어샵의 핵심 차별점
//   ("왜 추천하는지")을 담는 순간 입력받음. 건너뛰면 코멘트 없이 핀 유지(이미 추가됨).
function NoteModal({ pinId, productName, onClose }: { pinId: number; productName: string; onClose: () => void }) {
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  async function save() {
    const trimmed = note.trim()
    if (!trimmed) { onClose(); return }
    setSaving(true)
    try {
      const res = await curatorApi.updatePinNote(pinId, trimmed.slice(0, CURATOR_DEFAULTS.PIN_NOTE_MAX_LEN))
      if (res?.success) { invalidateCurator(); toast.success('저장했어요') }
      else toast.error('저장하지 못했어요')
    } catch { toast.error('저장하지 못했어요') } finally { setSaving(false); onClose() }
  }

  return (
    <div className="fixed inset-0 z-[10600] flex items-end sm:items-center justify-center p-2 sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 ur-veil" onClick={onClose} />
      <div className="relative w-full sm:max-w-md ur-glass ur-pop-card p-5 pb-7 ur-dialog-in">
        <div className="flex items-start gap-2 mb-1">
          <span className="text-[15px] font-bold text-gray-900 dark:text-white flex-1"><Check className="w-4 h-4 inline-block align-[-3px] mr-1" aria-hidden="true" />유어샵에 담았어요</span>
          <button onClick={onClose} aria-label="닫기" className="shrink-0 w-7 h-7 -mt-0.5 -mr-1 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[13px] text-gray-500 dark:text-gray-400 line-clamp-1 mb-3">{productName}</p>
        <label className="block text-[12px] font-medium text-gray-700 dark:text-gray-200 mb-2">한 줄 추천 <span className="font-medium text-gray-400">(선택)</span></label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          autoFocus
          rows={2}
          maxLength={CURATOR_DEFAULTS.PIN_NOTE_MAX_LEN}
          placeholder="예: 강아지랑 가기 정말 좋았어요"
          className="w-full rounded-xl border border-line bg-warm px-4 py-2 text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 outline-none focus:border-gray-400 dark:focus:border-[#3A3A3A] resize-none"
        />
        <div className="flex gap-2 mt-5">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl border border-line text-[13px] font-medium text-gray-600 dark:text-gray-300 active:opacity-70">건너뛰기</button>
          <button onClick={save} disabled={saving} className="flex-1 py-3 rounded-xl bg-brand text-white text-[13px] font-medium active:opacity-80 disabled:opacity-50">
            {saving ? '저장 중…' : '저장'}
          </button>
        </div>
      </div>
    </div>
  )
}

// 🎨 2026-06-22 (대표 — A안) → 🏪 2026-09-03 (대표 "홈 카드로 동일해야지 — 안 A"): 표준 카드 재사용 +
//   핀 토글 오버레이. 카드 본문 클릭 = 상세 미리보기, 우상단 버튼 = 추가/제거 토글(stopPropagation).
//   ⚠️ 홈 카드는 우상단에 **찜 하트**를 그린다 — 여기선 그 자리에 '추가' 버튼이 오므로 `hideWishlist`
//      로 하트를 끈다(안 끄면 하트가 버튼 밑에 깔려 눌리지도 보이지도 않는다).
function PickCard({ item, pinned, busy, onToggle }: { item: PickItem; pinned: boolean; busy: boolean; onToggle: () => void }) {
  const product = {
    id: item.id,
    name: item.name,
    price: item.price,
    current_price: item.price,
    original_price: item.original_price ?? undefined,
    discount_rate: 0, // 카드가 original_price 로 자동 계산
    image_url: item.image_url || '',
    stock: 0,
    dominant_color: item.dominant_color,
    deal_only: item.deal_only,
  }
  const to = item.gb ? `/pass/${item.id}` : `/products/${item.id}`
  // 서버가 '켜짐(1)' 이라고 말한 것만 적는다. 이용권 목록은 이 값을 안 주는데, 모르는 것을 켜짐으로 읽어
  // 꺼진 제도(2026-08-22)의 2% 를 약속하고 있었다(2026-12-23 라이브).
  const commission = Number(item.referral_enabled) === 1 ? affiliateRatePct(item) : null

  function handleToggle(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    onToggle()
  }

  return (
    /* 선택 표시는 **브랜드 블루 링** — 표면 규칙 ②(강조색 하나, 자리 셋) 중 '선택' 자리. */
    <div className={`relative group rounded-xl ${pinned ? 'ring-2 ring-brand ring-offset-2 ring-offset-white dark:ring-offset-[#11141C]' : ''}`}>
      <GroupBuyFeedCard p={product as never} aboveFold={false} to={to} hideWishlist />
      {/* 🛡️ 2026-09-04 (대표 "너무 모호하지 않아? 결국 판매 후 사용 당 계산이 될텐데"):
            적립은 **담을 때도 팔릴 때도 아니라 손님이 실제로 쓸 때** 확정된다
            (affiliate-credit: holding → 이용권 status='used' → granted. 2026-06-17 대표 결정).
            "적립 N%" 는 담기만 해도 받는 것처럼 읽혀 과약속이었다. 동네딜은 데이터 없어 미표시. */}
      {commission != null && (
        <span className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 h-6 px-2 rounded-full bg-black/55 backdrop-blur-md ring-1 ring-white/20 text-white text-[12px] font-medium pointer-events-none">
          쓰면 {commission}%
        </span>
      )}
      {/* 핀 토글 버튼 — 추가됨(잉크 필) / 추가(글래스) */}
      <button
        type="button"
        onClick={handleToggle}
        disabled={busy}
        aria-pressed={pinned}
        aria-label={pinned ? '유어샵에서 빼기' : '유어샵에 담기'}
        className={`absolute top-2 right-2 z-10 inline-flex items-center gap-1 h-8 pl-2 pr-2 rounded-full text-[12px] font-medium shadow-sm backdrop-blur-md ring-1 transition-colors active:scale-95 disabled:opacity-50 ${
          pinned
            ? 'bg-brand text-white ring-white/30'
            : 'bg-white/90 dark:bg-black/55 text-gray-900 dark:text-white ring-black/10 dark:ring-white/25'
        }`}
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : pinned ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
        {pinned ? '담음' : '담기'}
      </button>
    </div>
  )
}
