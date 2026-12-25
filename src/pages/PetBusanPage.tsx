/**
 * 🐶 부산 애견 동반 안내 (2026-12-23 대표 "응 만들어줘").
 *   검색 착지 화면: 관광공사 장소 정보(동반 조건 포함) 사이에 우리가 파는 애견 동반 이용권을 먼저 보여 준다.
 *   모양·문구 SSOT 는 `shared/pet-places-page.ts`, 서버 첫 화면은 `worker/utils/pet-places-first-screen.ts`.
 */
import { useEffect, useRef, useState } from 'react'
import api from '@/lib/api'
import SEO from '@/components/SEO'
import BrandLoader from '@/components/brand/BrandLoader'
import SiteFooter from '@/components/main/SiteFooter'
import { CONSUMER_SURFACE_SEO } from '@/shared/seo/consumer-surfaces'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { FEED_PC_GRID } from '@/shared/deal-card-grid'
import GroupBuyFeedCard from '@/pages/main-home/GroupBuyFeedCard'
import { PET_BUSAN_PATH, PET_CLS as C, PET_COPY as T, PET_SEED_PATH, parsePetPlaces, petConditions, petMapHref, petMeta, petNoPlaces, petThin, type PetPlacesResp } from '@/shared/pet-places-page'

const readSeed = (): PetPlacesResp | null => typeof document === 'undefined' ? null : parsePetPlaces(document.getElementById('__SSR_INITIAL_PETPLACES__')?.textContent)

export default function PetBusanPage() {
  const [data, setData] = useState<PetPlacesResp | null>(readSeed)
  const [gu, setGu] = useState('')
  const [failed, setFailed] = useState(false)
  const [tick, setTick] = useState(0)
  const seeded = useRef(data !== null)

  useEffect(() => {
    if (seeded.current) { seeded.current = false; return } // 서버가 준 첫 목록을 그대로 쓴다
    let alive = true
    setFailed(false)
    api.get(`${PET_SEED_PATH}${gu ? `&gu=${encodeURIComponent(gu)}` : ''}`)
      .then((r) => { if (!alive) return; if (r.data?.success) setData(r.data); else setFailed(true) })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [gu, tick])

  const none = petNoPlaces(data) && !failed
  const seo = CONSUMER_SURFACE_SEO[PET_BUSAN_PATH]
  return (
    <div className={C.page}>
      <SEO title={seo.title} description={seo.description} url={PET_BUSAN_PATH} noindex={petThin(data)} />
      <div className={C.wrap}>
        <h1 className={C.h1}>{T.h1}</h1>
        <p className={C.sub}>{none ? T.subDealsOnly : T.sub}</p>
        {!none && <p className={C.intro}>{T.intro}</p>}

        {!!data?.deals.length && <>
          <h2 className={C.h2}>{T.deals}</h2>
          <div className={C.deals}><div className={FEED_PC_GRID}>
            {data.deals.map((p) => <GroupBuyFeedCard key={p.id} p={p as never} aboveFold />)}
          </div></div>
        </>}

        {!none && <h2 className={C.h2}>{T.places}</h2>}
        {!data && !failed && <><div className={C.chipsHold} aria-hidden="true" /><div className="py-16 min-h-[100dvh] flex justify-center items-start"><BrandLoader /></div></>}
        {!!data?.gus.length && (
          <div className={C.chips}>
            {[{ k: '', n: 0 }, ...data.gus].map((g) => (
              <button key={g.k} type="button" aria-pressed={gu === g.k} onClick={() => setGu(g.k)} className={`${C.chip} ${gu === g.k ? C.chipOn : C.chipOff}`}>{g.k ? `${g.k} ${g.n}` : T.all}</button>
            ))}
          </div>
        )}
        {failed && (
          <p className={C.empty}>장소를 불러오지 못했어요. <button type="button" onClick={() => setTick((n) => n + 1)} className="text-brand font-medium">다시 불러오기</button></p>
        )}
        {data && !failed && !none && (data.places.length === 0 ? <p className={C.empty}>{T.empty}</p> : (
          <div className={C.list}>
            {data.places.map((p) => (
              <div key={p.id} className={C.row}>
                <div className={C.rowBody}>
                  <div className={C.name}>{p.name}</div>
                  <div className={C.meta}>{petMeta(p)}</div>
                  {petConditions(p).map((x) => <div key={x} className={C.cond}>{x}</div>)}
                  <a href={petMapHref(p)} target="_blank" rel="noopener noreferrer" className={C.map}>{T.map}</a>
                </div>
                {p.img && <img src={cfImage(p.img, { width: 160 })} onError={(e) => cfImageOnError(e.currentTarget, p.img)} alt="" width={80} height={80} loading="lazy" className={C.img} />}
              </div>
            ))}
          </div>
        ))}
        {data && !none && <p className={C.source}>{T.source}</p>}
      </div>
      <SiteFooter />
    </div>
  )
}
