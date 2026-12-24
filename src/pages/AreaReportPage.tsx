import { sellerEntryPath } from '@/utils/seller-entry'
/**
 * 📊 우리 동네 상권 리포트 — 공개 SEO 페이지 (2026-07-27 대표 "다음 구현").
 *   공공 인허가 수집분 지역 집계(업종별 영업중/90일 개폐업 + 최근 개업) — 아웃리치 이메일의
 *   "사장님 동네 리포트" 링크 목적지이자 매장 사장 SEO 유입 미끼. 하단 입점 CTA.
 *   화이트 테마(+dark) · /area-report/:region? · 연락처 미노출(공개 필드만).
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import api from '@/lib/api'
import SEO from '@/components/SEO'
import { resolveConsumerSurfaceSeo } from '@/shared/seo/consumer-surfaces'
import { openingName } from '@/shared/opening-kind'
import BrandLoader from '@/components/brand/BrandLoader'
import { AREA_CLS as C, AREA_COPY as T, AREA_KIND_LABEL, areaAsOf, areaNum, areaRecentMeta, areaSeedPath, areaTitle, parseArea, type AreaResp } from '@/shared/area-report-page'

/** 서버가 문서에 실은 첫 응답. 이 지역 것이 아니면 null 이고 종전처럼 요청한다. */
function readSeed(region: string): AreaResp | null {
  return typeof document === 'undefined' ? null : parseArea(document.getElementById('__SSR_INITIAL_AREA__')?.textContent, region)
}

export default function AreaReportPage() {
  const { region: regionParam } = useParams<{ region?: string }>()
  const navigate = useNavigate()
  const region = (regionParam || '').trim()
  const [data, setData] = useState<AreaResp | null>(() => readSeed(region))
  const [loading, setLoading] = useState(data === null)
  const seeded = useRef(data !== null)

  useEffect(() => {
    if (seeded.current) { seeded.current = false; return } // 서버가 준 첫 응답을 그대로 쓴다
    let alive = true
    setLoading(true)
    api.get(areaSeedPath(region))
      .then(r => { if (alive && r.data?.success) setData(r.data) })
      .catch(() => { /* 빈 상태 폴백 */ })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [region])

  // 메타는 서버(비-JS 크롤러)와 같은 SSOT 에서 뽑는다. 지역 변형은 경로에서 파생되므로
  // 빌더가 noindex 판정까지 함께 내려준다(지어낸 지역명 = 도어웨이 방지).
  const path = `/area-report${region ? `/${region}` : ''}`
  const seo = resolveConsumerSurfaceSeo(path, '', 'https://urdeal.kr')

  return (
    <div className={C.page}>
      <SEO title={seo?.title ?? '우리 동네 상권 리포트'} description={seo?.description ?? ''} url={path} noindex={seo?.noindex} />
      <div className={C.wrap}>
        <h1 className={C.h1}>{areaTitle(region)}</h1>
        <p className={C.sub}>{T.sub}</p>

        {/* 지역 선택 칩. 오기 전에는 같은 높이의 빈 칸 */}
        {!data && loading && <div className={C.chipsHold} aria-hidden="true" />}
        {region && (data?.regions?.length || 0) > 0 && (
          <div className={C.chips}>
            {data!.regions.map(r => (
              <button key={r.k} type="button" onClick={() => navigate(`/area-report/${encodeURIComponent(r.k)}`)} className={`${C.chip} ${region === r.k ? C.chipOn : C.chipOff}`}>{r.k}</button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="py-16 flex justify-center"><BrandLoader /></div>
        ) : !region ? (
          (data?.regions?.length || 0) > 0 && (
            <>
              <h2 className={C.pick}>{T.pick}</h2>
              <div className={C.pickList}>
                {data!.regions.map(r => (
                  <button key={r.k} type="button" onClick={() => navigate(`/area-report/${encodeURIComponent(r.k)}`)} className={C.pickRow}><span className={C.dt}>{r.k}</span><span className={C.dd}>{areaNum(r.n)}곳</span></button>
                ))}
              </div>
            </>
          )
        ) : !data?.byCategory?.length ? (
          <div className="py-16 text-center text-gray-400 dark:text-gray-500 text-[15px]">{T.none}</div>
        ) : (
          <>
            {/* 요약: 말할 수 있는 숫자 하나(새로 연 곳). 영업 중·폐업 수는 수집이 일부라 뺐다(2026-12-23). */}
            <p className={C.total}>{T.total}<span className={C.totalNum}>{areaNum(data.totals?.opened_90d)}곳</span></p>
            {areaAsOf(data) && <p className={C.asOf}>{areaAsOf(data)}</p>}
            <dl className={C.dl}>
              {data.byCategory.map(r => (
                <div key={r.k} className={C.row}><dt className={C.dt}>{AREA_KIND_LABEL[r.k] ?? r.k}</dt><dd className={C.dd}>{areaNum(r.opened_90d)}곳</dd></div>
              ))}
            </dl>

            {(data.recent?.length || 0) > 0 && (
              <div className={C.recentBox}>
                <h2 className={C.recentH2}>{T.recent}</h2>
                <ul className={C.recentUl}>
                  {data.recent!.map((r, i) => (
                    <li key={i} className={C.recentLi}><span className={C.recentName}>{openingName(r.biz_name)}</span><span className={C.recentMeta}>{areaRecentMeta(r)}</span></li>
                  ))}
                </ul>
              </div>
            )}

            {/* CTA */}
            <div className="mt-8 rounded-2xl border border-gray-100 dark:border-[#1A1A1A] bg-gray-50 dark:bg-[#121212] p-5 text-center">
              <p className="text-[15px] font-medium text-gray-900 dark:text-white">새 가게가 계속 생깁니다. 우리 가게를 동네에 먼저 알리세요.</p>
              <p className="mt-1 text-[12px] text-gray-500 dark:text-gray-400">유어딜 입점은 입점비·고정비 없이, 팔릴 때만 수수료.</p>
              {/* 🚪 2026-08-31: 상권 리포트를 다 본 직후는 전환이 제일 강한 순간이다. 그런데 `/partners`
                  직행이라 **이미 입점한 사장님**도 처음 오는 사람용 소개 페이지로 보내졌다.
                  ⇒ `sellerEntryPath()` — 셀러면 자기 대시보드로 곧장. */}
              <a href={sellerEntryPath()} className="inline-block mt-3 px-5 py-2 rounded-xl bg-brand text-white text-[15px] font-bold">사장님 가게 입점 알아보기 →</a>
            </div>
          </>
        )}

        <p className="mt-8 text-[12px] text-gray-400 dark:text-gray-500">출처는 지방행정 인허가 공공데이터입니다. 모은 범위 안의 집계라 실제보다 적을 수 있습니다.</p>
      </div>
    </div>
  )
}
