/**
 * 📦 배송 공구 화면 `/shipping-deals` (2026-12-12 대표 확정 — 결재 `docs/decisions/2026-12-12-shipping-group-buy.md`).
 *
 * 택배로 받는 상품의 **기간 한정 특가 공구**. 홈 피드(근처 가게 = 위치 기반)와 섞지 않고 따로 연다(안 B).
 *   진행 중(마감 임박 순) → 곧 시작(시작 순). 카드를 누르면 기존 상품 상세 → 결제 흐름을 그대로 탄다.
 *   가격은 서버가 주문과 같은 헬퍼로 만든 값이다(`/api/shipping-deals` 머리말).
 */
import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import SEO from '@/components/SEO'
import api from '@/lib/api'
import SubPageHeader from '@/components/ui/sub-page-header'
import BrandLoader from '@/components/brand/BrandLoader'
// 이름·주소를 상수로 import 하지 않는다 — 그 상수가 홈 청크(입구 탭)에 같이 살아서, 여기서 가져오면 홈 청크가 이 화면에 값을 내보내느라 무거워진다(2026-12-12 화면 무게 예산 실측).
const SHIPPING_DEALS_LABEL = '배송 공구'
const SHIPPING_DEALS_PATH = '/shipping-deals'
import ShippingDealRow, { type ShippingDeal } from './shipping-deals/ShippingDealRow'

interface Payload { live: ShippingDeal[]; upcoming: ShippingDeal[] }

export default function ShippingDealsPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['shipping-deals'],
    queryFn: async () => {
      const r = await api.get('/api/shipping-deals')
      if (!r.data?.success) throw new Error('load failed')
      return r.data.data as Payload
    },
    staleTime: 30_000,
  })
  // 남은 시간 글자를 1분마다 다시 그린다(초 단위는 필요 없다 — 목록이 매초 흔들린다).
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNowMs(Date.now()), 60_000); return () => clearInterval(t) }, [])

  if (isLoading) return <BrandLoader fullScreen />

  const live = data?.live ?? []
  const upcoming = data?.upcoming ?? []

  return (
    <div className="min-h-[100dvh] bg-warm">
      <SEO
        title={`${SHIPPING_DEALS_LABEL} - 유어딜`}
        description="정해진 기간에만 특가로 파는 공동구매. 집으로 택배 배송됩니다."
        url={SHIPPING_DEALS_PATH}
      />
      <SubPageHeader title={SHIPPING_DEALS_LABEL} fallback="/" />
      <div className="ur-content-medium px-5 lg:px-8 pb-24">
        <p className="pt-1 pb-2 text-[13px] text-gray-500 dark:text-gray-400">기간 한정 특가 · 택배로 받아요</p>

        {isError ? (
          <div className="py-16 text-center">
            <p className="text-[15px] text-gray-600 dark:text-gray-300">목록을 불러오지 못했어요</p>
            <button onClick={() => refetch()} className="mt-5 h-11 px-6 rounded-full bg-brand text-white text-[15px] font-medium active:opacity-90">다시 시도</button>
          </div>
        ) : live.length === 0 && upcoming.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-[16px] font-medium text-gray-900 dark:text-white">지금 진행 중인 공구가 없어요</p>
            <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">새 공구가 열리면 여기에 올라와요</p>
            <Link to="/" className="mt-5 inline-flex h-12 items-center justify-center rounded-xl bg-brand px-6 text-[15px] font-medium text-white active:opacity-90">이용권 둘러보기</Link>
          </div>
        ) : (
          <>
            {live.length > 0 && (
              <section aria-label="진행 중">
                {live.map(d => <ShippingDealRow key={d.product_id} deal={d} nowMs={nowMs} />)}
              </section>
            )}
            {upcoming.length > 0 && (
              <section aria-label="곧 시작" className="mt-8">
                <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">곧 시작</h2>
                {upcoming.map(d => <ShippingDealRow key={d.product_id} deal={d} upcoming nowMs={nowMs} />)}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}
