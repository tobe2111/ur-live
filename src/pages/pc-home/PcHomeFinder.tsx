import { lazy, Suspense, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useRegionStats, countForScene } from './useRegionStats'
import Select from '@/components/ui/select'
import { MealIcon, BeautyIcon, StayIcon, LeisureIcon, GiftIcon } from '@/components/icons/category-icons'
import { PC_HOME_FS as F, PC_FINDER_COPY as T, PC_HOME_CATS, pcFinderTitle } from '@/shared/pc-home-first-screen'
import { regionHeroFor, rememberHomeScene } from '@/shared/home-region-hero'
import { PRICE_BANDS, type PriceBand } from '@/shared/home-feed-filters'
import { HOME_DEAL_CATS, type DealCategory } from './PcHomeRail'
import PcHomeLocationBar, { type HomeRegion } from './PcHomeLocationBar'

const PcUdalGuide = lazy(() => import('./PcUdalGuide'))

/** 첫 화면이 다 서고 브라우저가 한가해지면 true — 유달이는 꾸밈이라 목록·찾기 판과 자리를 다투지 않는다. */
function useIdleReady() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (typeof requestIdleCallback === 'function') {
      const h = requestIdleCallback(() => setReady(true), { timeout: 2500 })
      return () => cancelIdleCallback(h)
    }
    const t = window.setTimeout(() => setReady(true), 1200)
    return () => window.clearTimeout(t)
  }, [])
  return ready
}

/**
 * 🔎 PC 홈 맨 위 — 고른 지역의 그림 + 찾기 판 + 종류 다섯 (2026-12-24 대표 확정 "시안 1로 하고" → 윗부분 "2번으로 하고").
 *
 * 상자·글자는 서버 첫 화면(`worker/utils/pc-home-first-screen`)과 **같은 상수**다. 여기만 고치면 앱이 켜질 때 튄다.
 * 지역은 고르는 즉시 섹션이 그 동네로 바뀐다(종전 위치 칩과 같은 부품·같은 상태). 종류·가격은 "이용권 찾기" 를 눌러야 적용된다.
 */
const CAT_ICON = { meal: MealIcon, beauty: BeautyIcon, stay: StayIcon, etc: LeisureIcon, gift: GiftIcon } as const

export default function PcHomeFinder({ region, onRegionChange, onLocate, located, locatedLabel, userLoc, nearKey, price, onSearch }: {
  region: HomeRegion
  onRegionChange: (r: HomeRegion) => void
  onLocate: (loc: { lat: number; lng: number }) => void
  located: boolean
  userLoc: { lat: number; lng: number } | null
  locatedLabel?: string
  /** 위치 격자 키(`resolveHomeNear`) — 유달이 추천이 가까운 이용권을 고를 때 쓴다. 없으면 ''. */
  nearKey: string
  price: PriceBand | null
  onSearch: (q: { category: DealCategory; price: PriceBand | null }) => void
}) {
  const [cat, setCat] = useState<DealCategory>('all')
  const [band, setBand] = useState<PriceBand | null>(price)
  // 🌆 지역 그림은 폰 홈 머리와 같은 표에서 온다. 쿠키로 남겨 다음 방문엔 서버가 처음부터 같은 그림을 그린다.
  const scene = regionHeroFor({ regionKey: region.regionKey, loc: userLoc })
  useEffect(() => { rememberHomeScene(scene) }, [scene?.slug]) // eslint-disable-line react-hooks/exhaustive-deps
  const { data: stats = [] } = useRegionStats()
  const count = countForScene(stats, scene)
  const guide = useIdleReady()
  return (
    <>
      <div className={F.top}>
        <div className={F.scene}>
          {scene && <img key={scene.slug} src={scene.src} alt="" aria-hidden="true" fetchPriority="high" decoding="async" className={F.sceneImg} />}
        </div>
        <div className={F.topInner}>
          {/* 🦦 찾기 판 위의 유달이 — 코드는 화면이 선 뒤에 받는다(첫 화면 무게 0). 늦게 와도 자리를 밀지 않는다(absolute). */}
          {guide && <Suspense fallback={null}><PcUdalGuide scene={scene} count={count} nearKey={nearKey} /></Suspense>}
          <form className={F.finder} role="search" aria-label="이용권 찾기" onSubmit={(e) => { e.preventDefault(); onSearch({ category: cat, price: band }) }}>
            <p className={F.finderTitle}>{pcFinderTitle(scene?.label)}</p>
            <p className={F.finderSub}>{T.sub}</p>
            <div className={F.finderRow}>
            <div className={F.finderCell}>
              <span className={F.finderLabel}>{T.region}</span>
              <PcHomeLocationBar tone="finder" value={region} onChange={onRegionChange} onLocate={onLocate} located={located} locatedLabel={locatedLabel} />
            </div>
            <div className={F.finderCell}>
              <span className={F.finderLabel}>{T.cat}</span>
              <Select aria-label={T.cat} value={cat} onChange={(e) => setCat(e.target.value as DealCategory)} className={`w-full bg-transparent ${F.finderValue}`}>
                {HOME_DEAL_CATS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </Select>
            </div>
            <div className={F.finderCellLast}>
              <span className={F.finderLabel}>{T.price}</span>
              <Select aria-label={T.price} value={band ?? 'any'} onChange={(e) => setBand(e.target.value === 'any' ? null : e.target.value as PriceBand)} className={`w-full bg-transparent ${F.finderValue}`}>
                <option value="any">{T.anyPrice}</option>
                {PRICE_BANDS.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
              </Select>
            </div>
            <button type="submit" className={F.finderBtn}>{T.submit}</button>
            </div>
          </form>
        </div>
      </div>
      <div className={F.container.replace(' pb-10', '')}>
        <nav aria-label="이용권 종류" className={F.cats}>
          {PC_HOME_CATS.map((c) => {
            const Icon = CAT_ICON[c.key]
            return <Link key={c.key} to={c.to} className={F.cat}><Icon size={36} />{c.label}</Link>
          })}
        </nav>
      </div>
    </>
  )
}
