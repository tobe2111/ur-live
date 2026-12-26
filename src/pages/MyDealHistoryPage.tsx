/**
 * 🛡️ 2026-05-24 (사용자 요청): 딜 사용 히스토리 페이지.
 *   - 잔액 hero card
 *   - 필터: 전체 / 받은 딜 / 쓴 딜
 *   - 페이지네이션 (50건/페이지)
 *   - 항목 클릭 시 관련 페이지 (충전 → /points/charge, 주문 → /my-orders, 등)
 */
import { ListEmpty } from '@/components/ui/list-empty'
import { useState } from 'react'
import { BagIcon, PeopleIcon, SettingsIcon } from '@/components/icons/urdeal-icons'
import { useNavigate } from 'react-router-dom'
import SEO from '@/components/SEO'
import { ListLoadError } from '@/components/ui/list-load-error'
import { REFERRAL_GROUP_DISCOUNT_DISABLED, TOPUP_DISABLED } from '@/shared/feature-flags'
import { useBalance } from '@/hooks/queries'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { useDealHistory, type Transaction } from '@/hooks/queries/useDealHistory'
import { formatNumber } from '@/utils/format'
import { Clapperboard, CreditCard, List, RotateCcw, Link as LinkIcon, type LucideIcon } from 'lucide-react'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import BrandLoader from '@/components/brand/BrandLoader'
import { parseUTCDate } from '@/utils/date'
import { VOUCHERS_TOP_EARN_PATH } from '@/shared/vouchers-top-row' // 교환권 화면의 '모으는 방법' 과 같은 곳. 종전엔 방금 떠나온 마이로 되돌려 보냈다
import { dealDelta, dealTitle, type DealHistoryFilter } from '@/shared/deal-history'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
// 🎬 2026-11-02 11차 ④ — 내역 줄이 위에서부터 차례로 떠오른다(새로 그려지는 줄만 — 필터·페이지를 바꾸면 그 줄들이).
injectMotionCss('ur-m-txrow', `@keyframes ur-tx-in { from { opacity: 0; transform: translateY(8px); } }.ur-tx-in { animation: ur-tx-in .34s cubic-bezier(.2,.9,.3,1) backwards; animation-delay: calc(var(--i, 0) * 45ms); }@media (prefers-reduced-motion: reduce){.ur-tx-in{animation:none!important}}`)
/** 받은 딜 / 쓴 딜 둘로만 가른다. 종전 '충전'(종료) · '광고'(원장에 그런 종류가 없다)는 누르면 늘 비어 있었다. */
const FILTER_OPTIONS: { value: DealHistoryFilter; label: string }[] = [
  { value: '', label: '전체' },
  { value: 'in', label: '받은 딜' },
  { value: 'out', label: '쓴 딜' },
]

/**
 * 🎨 2026-09-01: 이모지 맵 → lucide. 바로 위 `FILTER_OPTIONS` 가 **이미 같은 종류를 아이콘으로**
 *   갖고 있었는데(충전=CreditCard, 사용=ShoppingCart…) 목록 행만 이모지를 따로 썼다. 같은 화면에서
 *   위 필터 칩과 아래 행이 서로 다른 그림 언어를 쓰던 셈이라 종류를 맞췄다. */
const TYPE_ICON: Record<string, LucideIcon> = {
  charge: CreditCard,
  donate: BagIcon,
  refund: RotateCcw,
  referral_bonus: PeopleIcon,
  ad_reward: Clapperboard,
  admin_adjust: SettingsIcon,
  affiliate: LinkIcon,
}

function relativeTime(iso: string): string {
  const d = parseUTCDate(iso).getTime()  // UTC-naive(created_at) — 로컬 파싱하면 '9시간 전'이 된다
  const diff = Date.now() - d
  if (diff < 60_000) return '방금'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}분 전`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}시간 전`
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}일 전`
  return parseUTCDate(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric' })
}

const PAGE_SIZE = 50

export default function MyDealHistoryPage() {
  const navigate = useNavigate()
  const { data: balance } = useBalance({ fresh: true }) // 모르면 undefined. 0 으로 채우면 돈이 사라진 것처럼 보인다
  // 무상 딜은 쓸 수는 있지만 돌려받지 못한다(약관) — 마이에 있던 안내가 잔액 바로 아래로 왔다(2026-12-26).
  const { data: free = 0 } = useApiQuery<number>(['points', 'balance', 'free'], '/api/points/balance', { select: (r) => Math.max(0, Number((r as { data?: { free_balance?: number } })?.data?.free_balance) || 0) })
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState<DealHistoryFilter>('')
  // 🛡️ 2026-06-01 Tier2: 수동 페칭 → React Query (page/filter queryKey + keepPreviousData).
  const { data, isLoading: loading, isError: error, refetch } = useDealHistory(page, filter)
  const items: Transaction[] = data?.items ?? []
  const total = data?.total ?? 0

  function onItemClick(tx: Transaction) {
    // 🛡️ 2026-07-18: 충전 종료 — 과거 충전 항목 클릭은 no-op (내역 자체는 보존 표시).
    if (tx.type === 'charge') { if (!TOPUP_DISABLED) navigate('/points/charge'); return }
    else if (tx.order_id) navigate('/my-orders')
    // 🧭 2026-06-17: 그룹 referral 숨김 — 초대보너스는 /user/profile 의 MyReferralCard 로.
    else if (tx.type === 'referral_bonus') navigate(REFERRAL_GROUP_DISCOUNT_DISABLED ? '/user/profile' : '/referral')
    else if (tx.type === 'ad_reward') return  // no-op
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className={`${SUB_PAGE_CLS} pb-20`}>
      <SEO title="딜 사용 내역 - 유어딜" description="받은 딜과 쓴 딜" url="/my-deal-history" noindex />

      <SubPageHeader title="딜 사용 내역" />

      {/* 🎫 2026-10-19 (대표 *"다 이상적으로 진행해줘 모두"*): 검정 그라디언트 판 → 흰 카드.
          숫자가 주인공이고(규칙 ③) 행동은 브랜드 블루 하나(규칙 ②) — 검정 판은 이 화면에만 있던 모양이었다. */}
      <div className="ur-content-narrow px-5 pt-2">
        <div className="pt-1 pb-3">
          <p className="text-[13px] font-medium text-gray-500 dark:text-gray-400">현재 딜 잔액</p>
          <p className="mt-1 flex items-baseline gap-1 leading-none">
            <span className="text-[28px] font-bold tabular-nums tracking-[-0.02em] text-gray-900 dark:text-white">{balance === undefined ? '-' : formatNumber(balance)}</span>
            <span className="text-[15px] font-bold text-gray-500 dark:text-gray-400">딜</span>
          </p>
          {free > 0 && <p className="mt-2 text-[13px] text-gray-500 dark:text-gray-400">무상 {formatNumber(free)}딜 포함 (환급 안 됨)</p>}
          <div className="mt-5 flex gap-2">
            <button onClick={() => navigate(TOPUP_DISABLED ? VOUCHERS_TOP_EARN_PATH : '/points/charge')}
              className="flex-1 h-11 rounded-xl bg-wash text-[15px] font-medium text-gray-900 dark:text-white active:opacity-70">
              {TOPUP_DISABLED ? '딜 모으기' : '충전'}
            </button>
            {/* 🧭 2026-06-10: '쇼핑'(잠정 숨김 탭) → '교환권' — 딜의 실제 사용처로 유도 */}
            <button onClick={() => navigate('/vouchers')}
              className="flex-1 h-11 rounded-xl bg-brand text-[15px] font-medium text-white active:opacity-80">
              교환권 쓰기
            </button>
          </div>
        </div>
      </div>

      {/* 필터 — 내역이 하나도 없으면 고를 것도 없다 */}
      {(filter || total > 0) && <div className="ur-content-narrow px-5 pt-4">
        <div className="flex gap-2 pb-1">
          {FILTER_OPTIONS.map(opt => (
            <button
              key={opt.value}
              onClick={() => { setPage(0); setFilter(opt.value) }}
              aria-pressed={filter === opt.value}
              className={`shrink-0 px-3 py-2 rounded-full text-[12px] font-medium transition-colors ${
                filter === opt.value
                  ? 'bg-brand text-white'
                  : 'bg-gray-100 dark:bg-white/[0.06] text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-white/[0.12]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>}

      {/* 리스트 */}
      <div className="ur-content-narrow px-5 pt-4">
        {loading ? (
          /* 🚑 2026-07-10 로더 통일: ad-hoc 스피너 → BrandLoader */
          <BrandLoader />
        ) : error ? (
          <ListLoadError title="딜 내역을 불러오지 못했어요" onRetry={() => refetch()} className="py-12" />
        ) : items.length === 0 ? (
          <ListEmpty title="거래 내역이 없어요">
            {filter && (
              <button onClick={() => { setFilter(''); setPage(0) }}
                className="tap-reach mt-3 text-[13px] font-medium text-gray-900 dark:text-white underline">전체 보기</button>
            )}
          </ListEmpty>
        ) : (
          <div>
            {items.map((tx, i) => {
              const TxIcon = TYPE_ICON[tx.type] || List
              const delta = dealDelta(tx)
              return (
                <button
                  key={tx.id}
                  onClick={() => onItemClick(tx)}
                  style={{ '--i': Math.min(i, 10) } as React.CSSProperties}
                  className={`ur-tx-in w-full flex items-center gap-3 py-3 text-left active:bg-gray-100 dark:active:bg-white/[0.06] transition-colors ${i ? 'border-t border-rule' : ''}`}
                >
                  <TxIcon className="w-[18px] h-[18px] flex-shrink-0 text-gray-400 dark:text-gray-500" strokeWidth={1.8} aria-hidden />
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-gray-900 dark:text-white truncate">{dealTitle(tx)}</p>
                    <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">{relativeTime(tx.created_at)}</p>
                  </div>
                  <div className="flex-shrink-0 text-right">
                    <p className={`text-[15px] font-bold tabular-nums ${delta > 0 ? 'text-brand-text' : 'text-gray-900 dark:text-white'}`}>
                      {delta > 0 ? '+' : delta < 0 ? '-' : ''}{formatNumber(Math.abs(delta))}딜
                    </p>
                    {tx.balance_after != null && (
                      <p className="text-[12px] text-gray-400 dark:text-gray-500 mt-1">잔액 {formatNumber(tx.balance_after)}</p>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* 페이지네이션 */}
      {total > PAGE_SIZE && (
        <div className="ur-content-narrow px-5 pt-4 flex items-center justify-between">
          <p className="text-[12px] text-gray-500 dark:text-gray-400">{formatNumber(total)}건 · {page + 1}/{totalPages} 페이지</p>
          <div className="flex gap-2">
            <button
              onClick={() => setPage(p => Math.max(0, p - 1))}
              disabled={page === 0}
              className="px-3 py-2 text-[12px] border border-line text-gray-700 dark:text-gray-300 rounded disabled:opacity-40"
            >이전</button>
            <button
              onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              className="px-3 py-2 text-[12px] border border-line text-gray-700 dark:text-gray-300 rounded disabled:opacity-40"
            >다음</button>
          </div>
        </div>
      )}
    </div>
  )
}
