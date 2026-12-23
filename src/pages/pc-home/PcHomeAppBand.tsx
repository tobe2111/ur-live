/**
 * 🖥️ 2026-07-16 (대표 시안 — 당근급 배너): 리치 다크 배너 + 폰 목업 2개(딜 피드 + 딜 상세). PC 홈 하단.
 *   딥다크 확정(당근처럼) — 라이트/다크 양쪽에서 동일하게 어두운 배너.
 *
 * 📱 2026-09-28 (대표 확정 *"아직 앱은 하나도 없어"*): App Store·Google Play 배지를 **삭제**했다.
 *   그 배지는 `href="#"` 라 **눌러도 아무 일이 안 일어났고**, 문구는 "지금 바로 다운로드하기" 였다 —
 *   받을 게 없는데 받으라고 한 셈이다(에러가 안 나서 아무도 신고하지 않는 종류).
 *   배너 자체는 남긴다: 폰 목업은 **실제 모바일 웹 화면**이라 거짓이 아니고, PC 에서 폰으로 넘어가는
 *   손잡이는 여전히 필요하다 ⇒ 스토어 배지 자리를 **QR**(같은 사이트로 이어보기)로 바꿨다.
 *   ⚠️ QR 은 `ConsumerFrameRails`·`AppDownloadModal` 과 **같은 lazy 패턴**이어야 한다 — 정적 import 로
 *   바꾸면 `codes` 청크가 PC 홈 첫 페인트 폐쇄로 딸려온다(2026-07-13 에 그걸 고쳤다).
 *
 * 🖼️ 2026-12-24 (대표 "이거 변경해주고"): 폰 안이 7월에 그린 가짜 화면(SB·BR·NA 글자판, 없는 가게와 별점)이었다.
 *   지금 폰 홈·상세와 같은 모양에 **실제로 올라온 이용권**을 넣는다. 새 요청은 없다(`usePopularDeals` = 피드·지역 타일과 같은 캐시).
 *   자료가 모자라면 폰을 그리지 않는다. 바탕도 갈색·주황에서 브랜드 블루 톤으로.
 */
import { lazy, Suspense } from 'react'
import UrDealLogo from '@/components/brand/UrDealLogo'
import Udal from '@/components/mascot/Udal'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { stripStorePrefix } from '@/utils/deal-title'
import { formatNumber } from '@/utils/format'
import { priceDisplay } from '@/shared/price-display'
import type { Product as ListProduct } from '@/pages/main-home/types'
import { usePopularDeals } from './usePopularDeals'

type Product = ListProduct & { restaurant_name?: string }

// 🟢 qrcode.react lazy — 위 머리말의 청크 규칙. 정적 import 금지.
const QRCodeSVG = lazy(() => import('qrcode.react').then(m => ({ default: m.QRCodeSVG })))

const ROWS = 4
const PRICE_BIG = 'mt-1 tabular-nums text-[20px] font-bold'
const PRICE_SMALL = 'mt-1 tabular-nums text-[13px] font-medium'

/** 폰에 넣을 이용권: 사진과 가격이 있고, 가게와 사진이 서로 다른 것부터. 모자라면 빈 배열(폰을 안 그린다). */
export function pickPhoneDeals(deals: Product[]): Product[] {
  const seen = new Set<string>()
  const out: Product[] = []
  for (const d of deals) {
    if (!d.image_url || !(Number(d.price) > 0) || !d.name) continue
    const store = d.restaurant_name || d.name
    if (seen.has(store) || seen.has(d.image_url)) continue
    seen.add(store); seen.add(d.image_url)
    out.push(d)
    if (out.length === ROWS + 1) break
  }
  return out.length === ROWS + 1 ? out : []
}

function Photo({ src, w }: { src: string; w: number }) {
  return (
    <img src={cfImage(src, { width: w, quality: 82, format: 'auto' }) || src} alt="" loading="lazy" decoding="async"
      onError={(e) => cfImageOnError(e.currentTarget, src)} className="absolute inset-0 w-full h-full object-cover" />
  )
}

function Price({ d, big }: { d: Product; big?: boolean }) {
  const pd = priceDisplay({ price: d.price, original_price: d.original_price, discount_rate: d.discount_rate })
  return (
    <p className={big ? PRICE_BIG : PRICE_SMALL}>
      {pd.discount > 0 && <span className="text-sale mr-1">{pd.discount}%</span>}{formatNumber(d.price)}원
    </p>
  )
}

/** 폰 테두리. 안쪽은 늘 밝은 화면이다(`light-island`). */
function Phone({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`w-[248px] shrink-0 rounded-[36px] bg-black p-2 ${className}`}>
      <div className="light-island relative h-full rounded-[28px] overflow-hidden bg-white text-gray-900 flex flex-col">{children}</div>
    </div>
  )
}

function PhoneHome({ deals }: { deals: Product[] }) {
  return (
    <Phone className="h-[500px]">
      <div className="px-4 pt-4 pb-1 flex items-center justify-between">
        <UrDealLogo size={17} />
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" /></svg>
      </div>
      <div className="px-4 flex gap-3 border-b border-rule text-[13px]">
        {['전체', '식사', '미용', '숙소'].map((c, i) => (
          <span key={c} className={`py-2 ${i === 0 ? 'font-medium border-b-2 border-brand' : 'text-gray-500'}`}>{c}</span>
        ))}
      </div>
      <div className="px-4 pt-3 space-y-3">
        {deals.map((d) => (
          <div key={d.id} className="flex gap-3">
            <div className="relative w-20 h-20 shrink-0 rounded-xl overflow-hidden bg-gray-100"><Photo src={d.image_url || ''} w={200} /></div> {/* light-fixed: 폰 안은 늘 밝은 화면 */}
            <div className="min-w-0 flex-1">
              <p className="text-[12px] text-gray-500 truncate">{d.restaurant_name}</p>
              <p className="text-[13px] leading-[1.35] line-clamp-2">{stripStorePrefix(d.name, d.restaurant_name)}</p>
              <Price d={d} />
            </div>
          </div>
        ))}
      </div>
    </Phone>
  )
}

function PhoneDetail({ d }: { d: Product }) {
  return (
    <Phone className="h-[392px]">
      <div className="relative w-full h-[172px] shrink-0 bg-gray-100"><Photo src={d.image_url || ''} w={500} /></div> {/* light-fixed: 폰 안은 늘 밝은 화면 */}
      <div className="px-4 pt-4 flex-1 min-h-0">
        <p className="text-[13px] text-gray-500 truncate">{d.restaurant_name}</p>
        <p className="mt-1 text-[16px] font-semibold leading-[1.35] line-clamp-2">{stripStorePrefix(d.name, d.restaurant_name)}</p>
        <Price d={d} big />
      </div>
      <div className="p-3"><span className="flex h-11 items-center justify-center rounded-xl bg-brand text-white text-[15px] font-bold">결제하기</span></div>
    </Phone>
  )
}

export default function PcHomeAppBand() {
  const { data = [] } = usePopularDeals()
  const deals = pickPhoneDeals(data)
  return (
    <div className="bg-brand-tint relative overflow-hidden">
      <div className="max-w-[1440px] mx-auto px-5 lg:px-8 flex items-center justify-between gap-8">
        <div className="min-w-0 py-24">
          <h2 className="text-[34px] font-bold leading-[1.25] tracking-tight text-gray-900 dark:text-white">
            우리 동네 이용권,<br />폰에서 바로 열어요
          </h2>
          <p className="mt-3 text-[16px] text-gray-600 dark:text-gray-300">앱을 설치하지 않아도 돼요</p>
          <div className="mt-8 flex items-center gap-3">
            <div className="rounded-2xl bg-white p-2 shrink-0">{/* QR 은 스캔을 위해 항상 흰 배경 — light-fixed */}
              <Suspense fallback={<div className="w-[92px] h-[92px]" />}>
                <QRCodeSVG value="https://urdeal.kr" size={92} fgColor="#11141C" bgColor="#ffffff" level="M" />
              </Suspense>
            </div>
            <p className="text-[15px] text-gray-600 dark:text-gray-300 leading-relaxed">
              카메라로 스캔하면<br />폰에서 이어서 볼 수 있어요
            </p>
            {/* 🦦 2026-10-07 (대표 "1번만 넣어줘"): QR 을 보여 주는 유달이 — 확정 시안의 QR 포즈를 그대로. */}
            <Udal mood="showQr" size={76} className="shrink-0 self-end" />
          </div>
        </div>

        {/* 폰 두 대는 아래가 잘려 띠에서 올라온 모양. 실제 이용권을 보여 주는 그림이라 읽어 주지 않는다. */}
        {deals.length > 0 && (
          <div data-phone-deals aria-hidden="true" className="hidden md:flex shrink-0 gap-5 self-start pt-12 h-[500px] items-start">
            <PhoneHome deals={deals.slice(1)} />
            <PhoneDetail d={deals[0]} />
          </div>
        )}
      </div>
    </div>
  )
}
