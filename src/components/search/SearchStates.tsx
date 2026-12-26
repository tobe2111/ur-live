import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ClockIcon } from '@/components/icons/urdeal-icons'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import BrandLoader from '@/components/brand/BrandLoader'
import { usePopularSearches } from '@/hooks/queries/usePopularSearches'
import Udal from '@/components/mascot/Udal'
import SearchResultList, { type SearchProduct } from './SearchResultList'
import { SEARCH_CLS, searchCopyOf, searchHref, SEARCH_HERO_MASCOT, RECENT_SEARCHES_KEY } from '@/shared/search-page' // 🔎 2026-11-10 서버 첫 화면과 같은 클래스·문구·저장 키
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
// 🎬 2026-11-02 10차 ② — 지운 검색어는 작아지며 사라지고, 남은 검색어는 제자리로 미끄러져 빈자리를 채운다(FLIP).
injectMotionCss('ur-m-chipout', `@keyframes ur-chip-out { to { opacity: 0; transform: scale(.6); } }.ur-rise.ur-chip-out { pointer-events: none; animation: ur-chip-out .2s ease-in forwards; }@media (prefers-reduced-motion: reduce){.ur-rise.ur-chip-out{animation:none!important;opacity:0}}`)
injectMotionCss('ur-m-rise', `@keyframes ur-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }.ur-rise { animation: ur-rise .35s cubic-bezier(.16,1,.3,1) both; }@media (prefers-reduced-motion: reduce){.ur-rise{animation:none!important}}`)

interface SearchStatesProps {
  loading: boolean
  error: string
  query: string
  hasResults: boolean
  // 🛡️ 2026-05-19: 0 건 시 오타 보정 제안 (Levenshtein, 백엔드 자동).
  suggestedQuery?: string | null
  scope?: string
  /** 이용권엔 없지만 교환권엔 있다. */
  hasExchange?: boolean
  /** 동네를 빼고 다시 찾은 결과. `dropped` 는 뺀 말. */
  relaxed?: { query: string; dropped: string; items: unknown[] }
}

// 🛡️ 2026-05-19: 최근 검색어 — localStorage 'recent_searches' (최대 10개, 24h ~ 영구).
//   SearchPage / SearchHeader 진입 시 자동 표시.
const RECENT_KEY = RECENT_SEARCHES_KEY
const MAX_RECENT = 10

function loadRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT) : []
  } catch { return [] }
}
function saveRecent(list: string[]): void {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT))) } catch { /* ignore */ }
}
/** 외부에서 검색어 추가 — SearchPage 가 검색 실행 시 호출. */
export function addRecentSearch(query: string): void {
  const q = query.trim()
  if (!q) return
  const list = loadRecent().filter(x => x !== q)
  list.unshift(q)
  saveRecent(list)
}

export default function SearchStates({ loading, error, query, hasResults, suggestedQuery, scope = '', hasExchange, relaxed }: SearchStatesProps) {
  const navigate = useNavigate()
  const [recent, setRecent] = useState<string[]>([])
  /**
   * 🛡️ 2026-05-19: 추천 검색어. 빈 쿼리 + 0건 결과 둘 다 표시.
   * 🔀 2026-09-04: 자체 fetch → **공유 훅**(`usePopularSearches`). 검색 결과 화면이 같은 자리에
   *   하드코딩 6개를 띄우고 있었어서, 값을 한 곳으로 모았다 — 두 벌이면 결국 갈린다.
   *   (RQ 캐시라 두 화면이 오가도 요청은 한 번이다.)
   */
  const popular = usePopularSearches(10, scope)

  useEffect(() => {
    if (!query) setRecent(loadRecent())
  }, [query])

  // 지우는 중인 검색어 — 사라지는 0.2초 동안만 둔다. 그 뒤 실제로 빼고, 남은 칩을 옛 자리에서 새 자리로 미끄러뜨린다.
  const [leaving, setLeaving] = useState<string | null>(null)
  const chipRefs = useRef(new Map<string, HTMLDivElement>())
  const before = useRef<Map<string, DOMRect> | null>(null)
  const removeOne = (q: string) => {
    if (leaving) return
    setLeaving(q)
    window.setTimeout(() => {
      before.current = new Map([...chipRefs.current].filter(([k]) => k !== q).map(([k, el]) => [k, el.getBoundingClientRect()]))
      setLeaving(null)
      setRecent((cur) => { const next = cur.filter(x => x !== q); saveRecent(next); return next })
    }, 200)
  }
  useLayoutEffect(() => {
    const prev = before.current
    if (!prev) return
    before.current = null
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const [k, el] of chipRefs.current) {
      const a = prev.get(k)
      if (!a || typeof el.animate !== 'function') continue
      const b = el.getBoundingClientRect()
      const dx = a.left - b.left, dy = a.top - b.top
      if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.9,.3,1)' })
    }
  }, [recent])
  const clearAll = () => {
    setRecent([])
    saveRecent([])
  }

  // Loading State — 🎯 2026-07-18 로딩 단일화 (검색 결과 영역 인라인)
  if (loading) return <BrandLoader label="검색 중" />

  // Error State
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        {/* 🦦 2026-10-07 유달이 — 오류는 '미안' 얼굴(빨간 경고 원 대체). */}
        <Udal mood="oops" size={112} className="mb-5" />
        <p className="text-[16px] font-semibold text-gray-900 dark:text-white mb-2">오류가 발생했습니다</p>
        <p className="text-[15px] text-gray-500 dark:text-gray-400 mb-8">{error}</p>
        <div className="flex gap-3">
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-brand text-white text-[15px] rounded-lg"
          >
            다시 시도
          </button>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-2 bg-brand text-white rounded-full text-[15px] font-medium hover:bg-brand-dark transition-colors"
          >
            홈으로 돌아가기
          </button>
        </div>
      </div>
    )
  }

  // No Query State — 최근 검색어가 있으면 표시.
  if (!query) {
    return (
      <div className={SEARCH_CLS.states}>
        {recent.length > 0 ? (
          <div className="mb-8">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <ClockIcon className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                <h3 className="text-[13px] font-medium text-gray-900 dark:text-white">최근 검색어</h3>
              </div>
              <button
                onClick={clearAll}
                className="text-[12px] text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
              >
                전체 삭제
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {/* 🎬 2026-11-02 시안 5차: 최근 검색어가 하나씩 차례로 올라온다(처음 그릴 때만). */}
              {recent.map((q, qi) => (
                <div
                  key={q}
                  ref={(el) => { if (el) chipRefs.current.set(q, el); else chipRefs.current.delete(q) }}
                  aria-hidden={leaving === q || undefined}
                  style={{ animationDelay: leaving === q ? '0ms' : `${Math.min(qi, 8) * 40}ms` }}
                  className={`ur-rise${leaving === q ? ' ur-chip-out' : ''} inline-flex items-center gap-2 pl-3 pr-1 py-2 bg-gray-100 dark:bg-[#1D1F29] rounded-full text-[12px] text-gray-700 dark:text-gray-300`}
                >
                  <button
                    onClick={() => navigate(searchHref(q, scope))}
                    className="hover:text-gray-900 dark:hover:text-white transition-colors"
                  >
                    {q}
                  </button>
                  <button
                    onClick={() => removeOne(q)}
                    aria-label={`'${q}' 삭제`}
                    className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-[#2C2F35] transition-colors"
                  >
                    <X className="w-3 h-3 text-gray-400 dark:text-gray-500" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className={SEARCH_CLS.hero}>
            {/* 🔎 2026-11-10 서버 첫 화면이 같은 그림을 먼저 그린다 — 첫 화면 자리라 priority. */}
            <Udal mood="hello" size={SEARCH_HERO_MASCOT.width} priority className={SEARCH_CLS.heroMascot} />
            <p className={SEARCH_CLS.heroTitle}>{searchCopyOf(scope).heroTitle}</p>
            <p className={SEARCH_CLS.heroSub}>{searchCopyOf(scope).heroSub}</p>
          </div>
        )}

        {/* 🛡️ 2026-05-19: 추천 검색어 (`search-picks.ts`). */}
        {popular.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-3">
              <h3 className="text-[13px] font-medium text-gray-900 dark:text-white">추천 검색어</h3>
            </div>
            <div className="flex flex-wrap gap-2">
              {popular.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => navigate(searchHref(q, scope))}
                  className="px-3 py-2 rounded-full border border-line text-[13px] text-ink-soft font-medium hover:bg-surface transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  // No Results State — 막다른 길을 만들지 않는다(2026-12-24): 교환권에 있으면 그리로, 동네만 없으면 다른 동네 것을 이어 준다.
  if (query && !hasResults) {
    const items = (relaxed?.items ?? []) as SearchProduct[]
    return (
      <div className="py-10">
        <div className="flex flex-col items-center justify-center mb-8 text-center">
          {/* 🦦 2026-10-07 유달이 — 찾는 게 없을 땐 갸웃. */}
          <Udal mood="notFound" size={items.length || hasExchange ? 80 : 112} className="mb-3" />
          <p className="text-[15px] font-medium text-gray-900 dark:text-white mb-1">
            {relaxed?.dropped ? `'${query}' 이용권은 아직 없어요` : `'${query}' 검색 결과가 없어요`}
          </p>
          <p className="text-[13px] text-gray-500 dark:text-gray-400">
            {hasExchange ? '교환권에서는 찾을 수 있어요' : items.length ? `대신 '${relaxed?.query}' 이용권을 보여 드려요` : '다른 검색어를 시도해보세요'}
          </p>
          {hasExchange && (
            <button type="button" onClick={() => navigate(searchHref(query, 'exchange'))} className="mt-5 h-12 px-5 rounded-xl bg-brand text-white text-[15px] font-medium active:scale-[0.98] transition-transform">
              교환권에서 보기
            </button>
          )}
        </div>

        {items.length > 0 && <div className="mb-8"><SearchResultList products={items} /></div>}

        {/* 오타 보정 제안 — distance ≤ 2 인 popular 키워드 */}
        {suggestedQuery && !items.length && !hasExchange && (
          <div className="mx-auto max-w-md mb-8 p-5 rounded-2xl bg-wash text-center">
            <p className="text-[13px] text-gray-700 dark:text-gray-300 mb-2">혹시 이걸 찾으셨나요?</p>
            <button
              type="button"
              onClick={() => navigate(searchHref(suggestedQuery, scope))}
              className="text-[16px] font-semibold text-brand-text hover:underline"
            >
              {suggestedQuery}
            </button>
          </div>
        )}

        {/* 추천 검색어 */}
        {popular.length > 0 && (
          <div className="mx-auto max-w-md">
            <div className="flex items-center gap-2 mb-3 justify-center">
              <h3 className="text-[13px] font-medium text-gray-900 dark:text-white">이런 검색어는 어때요</h3>
            </div>
            <div className="flex flex-wrap gap-2 justify-center">
              {popular.slice(0, 8).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => navigate(searchHref(q, scope))}
                  className="px-3 py-2 rounded-full border border-line text-[13px] text-ink-soft font-medium hover:bg-surface transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  return null
}
