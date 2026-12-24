/**
 * 🎉 우리 동네 새 가게 — 신규 개업 매장 공개 피드 (2026-07-27 대표 "모두 진행" 승인).
 *   공공 인허가 데이터의 개업 감지분을 소비자에게 — 동네에 뭐가 새로 생겼는지 한눈에.
 *   화이트 테마(+dark variant) · 지역 칩 필터 · 연락처 미노출(상호·업종·주소·개업일만).
 */
import { openingName } from '@/shared/opening-kind'
import { useEffect, useMemo, useRef, useState } from 'react'
import api from '@/lib/api'
import SEO from '@/components/SEO'
import { CONSUMER_SURFACE_SEO } from '@/shared/seo/consumer-surfaces'
import BrandLoader from '@/components/brand/BrandLoader'
import { OPENINGS_CLS as C, OPENINGS_COPY as T, OPENINGS_SEED_PATH, openingDay, openingMeta, parseOpenings, type OpeningsResp } from '@/shared/new-openings-page'

/** 서버가 문서에 실은 첫 응답(전체 지역). 없으면 null 이고 종전처럼 요청한다. */
function readSeed(): OpeningsResp | null {
  return typeof document === 'undefined' ? null : parseOpenings(document.getElementById('__SSR_INITIAL_OPENINGS__')?.textContent)
}

export default function NewOpeningsPage() {
  const [data, setData] = useState<OpeningsResp | null>(readSeed)
  const [region, setRegion] = useState('')
  const [loading, setLoading] = useState(data === null)
  const seeded = useRef(data !== null)

  useEffect(() => {
    if (seeded.current) { seeded.current = false; return } // 서버가 준 첫 목록을 그대로 쓴다
    let alive = true
    setLoading(true)
    api.get(`${OPENINGS_SEED_PATH}${region ? `&region=${encodeURIComponent(region)}` : ''}`)
      .then(r => { if (alive && r.data?.success) setData(r.data) })
      .catch(() => { /* 빈 상태로 폴백 */ })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [region])

  const regions = useMemo(() => data?.regions || [], [data])

  return (
    <div className={C.page}>
      <SEO title={CONSUMER_SURFACE_SEO['/new-openings'].title} description={CONSUMER_SURFACE_SEO['/new-openings'].description} url="/new-openings" />
      <div className={C.wrap}>
        <h1 className={C.h1}>{T.h1}</h1>
        <p className={C.sub}>{T.sub}</p>

        {/* 지역 칩 */}
        {/* 📐 2026-11-10 로딩 밀림(라이브 CLS 0.75) — 응답 전에도 칩 줄 자리(40px)를 잡아 둔다. 칩이 뒤늦게 끼어들며 목록을 80px 밀었다. */}
        {loading && regions.length === 0 && <div className={C.chipsHold} aria-hidden="true" />}
        {regions.length > 0 && (
          <div className={C.chips}>
            <button onClick={() => setRegion('')} className={`${C.chip} ${!region ? C.chipOn : C.chipOff}`}>{T.all}</button>
            {regions.map(r => (
              <button key={r.k} onClick={() => setRegion(prev => prev === r.k ? '' : r.k)}
                className={`${C.chip} ${region === r.k ? C.chipOn : C.chipOff}`}>
                {r.k} {r.n}
              </button>
            ))}
          </div>
        )}

        {/* 📐 2026-11-11 로더 칸과 목록 칸에 서로 다른 key — 같은 자리의 같은 태그라 React 가 한 요소로 재사용했고, 둘의 위(mt-5 20px)가 달라
            그 요소가 '20px 움직인 것'으로 계산됐다(라이브 CLS 0.016). key 가 다르면 새 요소라 밀림이 아니다. */}
        {/* 📐 로더가 한 화면을 차지해야 맨 아래 출처 문단이 목록에 밀려 튀지 않는다 */}
        {loading ? (
          <div key="loading" className="py-16 min-h-[100dvh] flex justify-center items-start"><BrandLoader /></div>
        ) : !data || data.openings.length === 0 ? (
          <div className="py-16 text-center text-gray-400 dark:text-gray-500 text-[15px]">이 지역은 최근에 문을 연 가게가 없어요</div>
        ) : (
          <div key="list" className={C.list}>
            {data.openings.map((o, i) => (
              <div key={i} className={C.card}>
                <div className={C.row}>
                  <div className="min-w-0">
                    <div className={C.name}>{openingName(o.biz_name)}</div>
                    <div className={C.meta}>{openingMeta(o)}</div>
                    {o.addr_road && <div className={C.addr}>{o.addr_road}</div>}
                  </div>
                  <span className={`${C.day} ${openingDay(o.apv_perm_ymd) === '오늘' ? C.dayNew : C.dayOld}`}
                    title={`인허가일 기준${o.apv_perm_ymd ? ` (${o.apv_perm_ymd.slice(4, 6)}.${o.apv_perm_ymd.slice(6, 8)})` : ''}`}>
                    {openingDay(o.apv_perm_ymd)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="mt-8 max-w-[42em] text-[12px] leading-relaxed text-gray-400 dark:text-gray-500">{T.about} {T.source}</p>
      </div>
    </div>
  )
}
