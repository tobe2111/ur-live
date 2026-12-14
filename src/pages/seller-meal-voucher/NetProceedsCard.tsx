/**
 * 💰 이용권 마진 계산기 — 이용권 등록 폼 상시 표시
 *   2026-08-20 대표 확정(실수령가 카드): "하나 판매 당 얼마인지 결과도 나와야겠지? 플랫폼 수수료와 인플루언서 수수료를 제한 금액으로."
 *   2026-10-24 대표: *"이용권 등록할 때 이용권 마진 계산기 간단하게 있으면 좋겠네. 유어딜 수수료, 인플루언서 수수료,
 *   할인금액 이렇게 빼고 최종 마진"* → 정가에서 **할인 · 유어딜 수수료 · 인플루언서 수수료**를 차례로 빼 최종 마진을 보인다.
 *   2026-11-11 대표 *"2번 계산기 보강"* → 이 매장을 맡은 에이전시가 있으면 **에이전시 몫** 줄을 더한다(서버 `agency_shares`).
 *   지급 스위치가 꺼져 있어도 보인다 — 그때도 사장님이 에이전시에게 직접 내는 돈이라 마진에서 빠지는 건 같다.
 *
 * 수수료율은 서버 `/api/seller/fee-context` 에서 받는다. 그 값은 **결제가 부르는 그 함수**
 * (`getSellerCommissionRate`)를 거쳐 나온 **지금 실제로 떼이는 %** 다(생활 파트너 20% 처럼 매장별로 다른 요율도 그대로).
 *
 * 🩸 2026-08-27 정정: 여기 있던 주석은 *"같은 값을 읽으므로 갈릴 수 없다"* 였는데 **틀렸다.**
 *   `loadFeeRates` 와 같은 값이었을 뿐, **그 값이 결제 분배에 안 쓰였다** — 직접(10%)을 고른 매장이
 *   이 카드에서 10% 를 빼고 봤지만 실제로는 5% 만 떼였다. 매장 입장에선 더 받는 쪽이라 신고가
 *   안 들어왔고, 그래서 **아무도 몰랐다.**
 *
 * ⚠️ 그러니 이 카드는 **서버가 준 값만** 쓴다. 채널(직접/중개)로 화면에서 다시 계산하지 말 것 —
 *   그 순간 다시 갈린다.
 *
 * 🧮 인플루언서 수수료는 **계산용 입력**이다(저장하지 않는다). 소개비를 이용권에 저장하는 칸은
 *   `SELLER_PROMO_FIELD_ENABLED` 뒤에 있고 꺼져 있다(그 값이 라이브 적립을 바꾸는 머니 경로라서).
 *   그 칸이 켜져 값이 넘어오면(`promoPct`) 그 값을 쓰고 입력칸은 잠근다 — 두 숫자가 갈리지 않게.
 *   소개비는 소개 링크로 팔렸을 때만, 매장 몫에서 나간다(2026-10-16 대표 확정).
 *
 * 셀러 대시보드 = 라이트 고정(dark: 금지).
 */
import { useEffect, useState } from 'react'
import api from '@/lib/api'
import { formatNumber } from '@/utils/format'
import { voucherMargin } from '@/shared/voucher-margin'
import { feePctWithVat } from '@/shared/fee-vat'

// 계산은 공용 순수 함수(`@/shared/voucher-margin`) — 이 카드와 첫 이용권 화면이 같은 함수를 쓴다.
export { voucherMargin } from '@/shared/voucher-margin'

/**
 * 🧭 이 칸은 계산만 한다 — 그러면 **실제로는 어디서 거는지** 같이 말해야 한다 (2026-12-14 대표 *"응 둘 다 고쳐줘"*).
 *   에이전시가 이 칸을 보고 "소개비 거는 기능은 아직 안 나왔다" 로 읽었다. 진짜 거는 곳은 따로 있었다.
 *   같은 화면을 에이전시 콘솔(`/agency…` 안의 시트)과 사장님 대시보드가 같이 쓰므로 바깥 주소로 가른다
 *   (시트 안은 메모리 라우터라 `useLocation` 은 늘 `/seller/…` 다).
 */
export function dealWhereNote(pathname: string = typeof window === 'undefined' ? '' : window.location.pathname): string {
  return pathname.startsWith('/agency')
    ? "실제로 소개비를 걸려면 에이전시 화면에서 이 매장의 '판매 내역 · 소개비' → '인플루언서 소개비'에서 걸어요."
    : "실제로 소개비를 걸려면 '인플 협업' 메뉴에서 인플루언서에게 제안해요."
}

export default function NetProceedsCard({ price, originalPrice, promoPct }: { price: number; originalPrice?: number; promoPct?: number }) {
  const [fee, setFee] = useState<{ channel: string | null; platform_fee_pct: number; channel_rates_active?: boolean; agency_shares?: Array<{ name: string; pct: number; budgetPct?: number }>; fee_vat_on?: boolean; fee_vat_from?: string | null } | null>(null)
  const [influencerInput, setInfluencerInput] = useState('')
  useEffect(() => {
    api.get('/api/seller/fee-context')
      .then(r => { if (r.data?.success) setFee(r.data.data) })
      .catch(() => { /* 미로그인/일시 오류 — 카드 자체를 숨긴다 */ })
  }, [])

  if (!fee || !(price > 0)) return null
  const savedPromo = Number(promoPct) > 0
  // 여러 에이전시가 맡으면 이용권마다 맡은 곳이 다르다 — 가장 큰 % 로 보수적으로 보인다.
  const agencies = (fee.agency_shares ?? []).filter((a) => Number(a.pct) > 0)
  const agencyPct = agencies.reduce((mx, a) => Math.max(mx, Number(a.pct)), 0)
  // 💰 2026-11-11 총 마케팅 비용 상한 — 에이전시가 소개비까지 상한을 다 쓰면(가장 나쁜 경우) 남는 돈.
  const budgetPct = (fee.agency_shares ?? []).reduce((mx, a) => Math.max(mx, Number(a.budgetPct) || 0), 0)
  // 🧾 2026-11-25 수수료 부가세 별도 — 적용 중이면 수수료 × 1.1 이 빠진다(서버가 준 적용 여부만 쓴다).
  const vatOn = fee.fee_vat_on === true
  const m = voucherMargin({
    price,
    originalPrice,
    platformFeePct: feePctWithVat(fee.platform_fee_pct, vatOn),
    influencerPct: savedPromo ? Number(promoPct) : Number(influencerInput),
    agencyPct,
  })
  const platformCut = m.platformCut
  const net = m.net
  const channelLabel = fee.channel === 'direct' ? ' · 직접 운영' : fee.channel === 'brokered' ? ' · 에이전시 운영' : ' · 운영 방식 미선택'

  return (
    <div className="mt-3 rounded-xl border border-rule bg-white p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <p className="text-[15px] font-bold text-gray-900">마진 계산기</p>
        <span className="text-[12px] text-gray-400">1장 팔면</span>
      </div>
      <div className="space-y-2 text-[13px]">
        <div className="flex justify-between text-gray-700"><span>{m.discount > 0 ? '정가' : '판매가'}</span><span className="tabular-nums">{formatNumber(m.list)}원</span></div>
        {m.discount > 0 && (
          <div className="flex justify-between text-gray-500">
            <span>할인 ({m.discountPct}%) → 판매가 {formatNumber(m.price)}원</span>
            <span className="tabular-nums">−{formatNumber(m.discount)}원</span>
          </div>
        )}
        <div className="flex justify-between text-gray-500">
          <span>유어딜 수수료 ({fee.platform_fee_pct}%{vatOn ? ' + 부가세' : ''}{channelLabel})</span>
          <span className="tabular-nums">−{formatNumber(platformCut)}원</span>
        </div>
        <div className="flex items-center justify-between gap-3 text-gray-500">
          <label htmlFor="voucher-margin-influencer" className="flex items-center gap-2">
            <span>소개비</span>
            <span className="relative">
              <input
                id="voucher-margin-influencer"
                type="number" inputMode="numeric" min={0} max={50} step={1}
                value={savedPromo ? String(m.influencerPct) : influencerInput}
                disabled={savedPromo}
                onChange={e => setInfluencerInput(e.target.value === '' ? '' : String(Math.max(0, Math.min(50, Number(e.target.value) || 0))))}
                placeholder="0"
                className="h-8 w-16 rounded-lg border border-gray-300 pl-2 pr-6 text-right text-[13px] text-gray-900 tabular-nums focus:border-brand focus:outline-none disabled:bg-gray-50"
              />
              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[12px] text-gray-400">%</span>
            </span>
          </label>
          <span className="tabular-nums">−{formatNumber(m.influencerCut)}원</span>
        </div>
        {m.agencyCut > 0 && (
          <div className="flex justify-between text-gray-500">
            <span>에이전시 수수료 ({agencies.length > 1 ? `최대 ${m.agencyPct}%` : `${m.agencyPct}% · ${agencies[0].name}`})</span>
            <span className="tabular-nums">−{formatNumber(m.agencyCut)}원</span>
          </div>
        )}
        <div className="flex justify-between border-t border-rule pt-2 text-[15px] font-extrabold text-tone-ok">
          <span>최종 마진</span>
          <span className="tabular-nums">{formatNumber(net)}원{m.discount > 0 && <span className="ml-1 text-[12px] font-bold">(정가의 {m.marginPct}%)</span>}</span>
        </div>
      </div>
      <p className="mt-2 text-[12px] leading-[1.55] text-gray-500">
        {m.influencerCut > 0
          ? `소개비는 소개 링크로 팔렸을 때만 빠져요. 직접 팔리면 ${formatNumber(price - platformCut - m.agencyCut)}원이에요.`
          : '인플루언서와 소개비를 약속했다면 그 %를 넣어 보세요. 계산용이라 저장되지 않아요.'}
      </p>
      <p className="mt-1 text-[12px] leading-[1.55] text-gray-500" data-testid="margin-deal-where">
        {dealWhereNote()}
      </p>
      {!vatOn && fee.fee_vat_from && (
        <p className="mt-1 text-[12px] leading-[1.55] text-gray-500" data-testid="margin-fee-vat-notice">
          {fee.fee_vat_from.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, y, mo, d) => `${y}년 ${Number(mo)}월 ${Number(d)}일`)}부터 수수료에 부가세(수수료의 10%)가 더해져요. 일반과세 매장은 부가세 신고 때 돌려받아요.
        </p>
      )}
      {budgetPct > 0 && (
        <p className="mt-1 text-[12px] leading-[1.55] text-gray-500" data-testid="margin-agency-budget">
          에이전시가 소개비까지 총 마케팅 비용 상한({budgetPct}%)을 다 쓰면 최종 마진은 {formatNumber(Math.max(0, price - platformCut - Math.round((price * budgetPct) / 100)))}원이에요.
        </p>
      )}
      {m.agencyCut > 0 && (
        <p className="mt-1 text-[12px] leading-[1.55] text-gray-500">
          에이전시 수수료는 에이전시가 맡아 판 이용권에서 빠져요{agencies.length > 1 ? '. 맡은 에이전시마다 % 가 달라 가장 큰 값으로 계산했어요' : ''}.
        </p>
      )}
    </div>
  )
}
