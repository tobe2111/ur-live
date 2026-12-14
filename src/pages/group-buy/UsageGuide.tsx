/**
 * 🎟️ 이용 안내 — 스펙표 + 접히는 3단계 + 유의사항 (2026-09-14 대표 확정 "안 B")
 *
 * ## 왜 추출했나
 * 대표가 시안에서 안 B 를 골랐고 그 항목 중 하나가 **"이용 안내 3단계 접기"** 다. 그런데
 * `GroupBuyDetailPage.tsx` 는 파일크기 래칫에 **여유가 0**(944 / baseline 944)이라 한 줄도 못 늘린다.
 * 그래서 고치면서 옮긴다 — 이 블록은 상태도 데이터 조회도 없는 순수 표시라 가장 깨끗하게 떨어진다.
 *
 * ## 무엇이 달라졌나
 *   ① `사용처` 행 제거 — 매장명이 제목 위·셀러 카드·위치 카드에서 이미 세 번 나온다(4회차였다)
 *   ② `RedeemHowTo`(3단계)를 **기본 접기** — 처음 사는 사람에겐 필요하지만 늘 펼쳐 두면
 *      그 아래 유의사항·리뷰가 화면 밖으로 밀린다. 접어도 한 번 누르면 그대로 나온다.
 *
 * ⚠️ **접기이지 삭제가 아니다.** 2026-09-04 에 대표가 *"사용방법을 더 자세히"* 해서 만든 블록이고
 * (QR 이 안 될 때 확인코드를 물어보는 길), 지우면 매장에서 막힌 손님이 갈 곳이 없어진다.
 *
 * ## 2026-10-11 — 접기 폐지 · STEP 타일 · 빈 값은 안 말한다 (대표 "D안 + C안 이용안내 형태, 고도화")
 *   ① 3단계를 **늘 펼친다**(타일 3장이라 짧다 — 접을 이유였던 길이가 사라졌다).
 *   ② `사용기한` 은 값이 있을 때만 한 줄로 말한다. 종전 폴백 *"발급 후 사용 기간 적용"* 은
 *      아무 정보도 없는 문장이었다(대표 지적 "부연설명이 많다").
 *   ③ `사용 방법: QR 제시 · 확인코드` 행 삭제 — 바로 위 타일이 같은 말을 한다.
 *
 * ## 2026-11-17 — 유효기간은 늘 말한다 (토스 PG 심사 "결제 이후 유효기간 12개월 이내 명시")
 *   기한이 없던 이용권도 이제 발급일 + 12개월로 끝난다(`shared/voucher-validity.ts`). 그래서 ②의
 *   "값이 있을 때만" 은 더 이상 맞지 않다 — 값이 없으면 `구매일로부터 12개월` 이 그 값이다.
 *
 * ## 2026-11-23 — 전화 예약형이면 "방문 전 예약 필요" 한 줄 (대표 허가 — 잠금 파일에 값 하나만 추가)
 */
import { safeDate } from '@/utils/safe-date'
import { ClockIcon } from '@/components/icons/urdeal-icons'
import RedeemHowTo from './RedeemHowTo'
import { useTranslation } from '@/lib/i18n-lite'
import { VOUCHER_VALIDITY_LABEL, voucherExpiryCap } from '@/shared/voucher-validity'
import { normalizeUnusableDates, normalizeUnusableWeekdays, extraUnusableDates, upcomingOpenDates, unusableDateLabel, unusableWeekdaysLabel } from '@/shared/voucher-unusable-dates'

const DEFAULT_TERMS: ReadonlyArray<readonly [string, string]> = [
  ['pass.usageGuide.defaultTermNoStacking', '현장에서 추가 할인이나 다른 쿠폰과 중복 적용되지 않아요.'],
  ['pass.usageGuide.defaultTermNoRefund', '잔액은 환불되지 않으니 한 번에 사용하시길 권장해요.'],
]

export default function UsageGuide({
  voucherExpiry, voucherTerms, callBooking, unusableDates, unusableWeekdays, openDates,
}: { voucherExpiry?: string | null; voucherTerms?: string | null; callBooking?: boolean; unusableDates?: string[] | null; unusableWeekdays?: number[] | null; openDates?: string[] | null }) {
  const { t } = useTranslation()
  const expiry = voucherExpiry ? safeDate(voucherExpiry)?.toLocaleDateString('ko-KR') : null
  const terms = voucherTerms
    ? voucherTerms.split('\n').map(s => s.trim()).filter(Boolean)
    : DEFAULT_TERMS.map(([key, ko]) => t(key, { defaultValue: ko }))
  // 🚫📅 2026-11-29 사장님이 고른 사용 불가 날짜 — 지난 날은 빼고, 사기 전에 보이게 유효기간 바로 아래에.
  const now = Date.now()
  // 📅 2026-11-29 (에이전시 *"유효기간을 12/31로 정해 둔 상품이라 손님이 12개월 동안 쓸 수 있는 걸로 헷갈리실 것 같아요"*):
  //   매장이 정한 날짜가 12개월 상한 안이면 그 날짜가 곧 실제 기한이다(`resolveVoucherExpiresAt`) — 괄호를 안 붙인다.
  //   상한보다 먼 날짜일 때만 실제로는 12개월에서 끝나므로 "(최대 구매일로부터 12개월)" 을 남긴다.
  const expiryIsReal = !!voucherExpiry && /^\d{4}-\d{2}-\d{2}/.test(voucherExpiry) && voucherExpiry.slice(0, 10) <= voucherExpiryCap(new Date(now)).slice(0, 10)
  // 🗓️ 2026-12-08 매주 쉬는 요일은 "매주 수·목" 한 줄로, 날짜는 그 요일과 겹치지 않는 것만(목록이 20개씩 늘어서지 않게).
  const offWeekdays = normalizeUnusableWeekdays(unusableWeekdays ?? [])
  const offDays = extraUnusableDates(normalizeUnusableDates(unusableDates ?? []), offWeekdays, now)
  const offText = [unusableWeekdaysLabel(offWeekdays), ...offDays.map((d) => unusableDateLabel(d, now))].filter(Boolean).join(', ')
  // 🟢 2026-12-14 예외로 영업하는 날 — 쉬는 요일에 떨어지는 앞으로의 날만 "(12월 23일, 24일은 사용 가능)" 으로 덧붙인다.
  const openDays = upcomingOpenDates(normalizeUnusableDates(openDates ?? []), offWeekdays, now, normalizeUnusableDates(unusableDates ?? []))
  const openText = openDays.map((d) => unusableDateLabel(d, now)).join(', ')

  return (
    <div style={{ padding: '20px 16px' }}>
      <h2 className="m-0 text-[15px] font-bold tracking-[-.01em]" style={{ color: 'var(--gbd-ink)' }}>{t('pass.usageGuide.title', { defaultValue: '이용 안내' })}</h2>
      <p className="mt-2 flex items-center gap-1 text-[13px]" style={{ color: 'var(--gbd-sub)' }}>
        <ClockIcon className="w-4 h-4" />
        {expiry
          ? <span><b className="font-medium" style={{ color: 'var(--gbd-ink)' }}>{expiry}</b>{t('pass.usageGuide.expiryUntil', { defaultValue: '까지 사용' })}{!expiryIsReal && <> ({t('pass.usageGuide.expiryMax', { defaultValue: `최대 ${VOUCHER_VALIDITY_LABEL}` })})</>}</span>
          : <span>{t('pass.usageGuide.validity', { defaultValue: '유효기간' })} <b className="font-medium" style={{ color: 'var(--gbd-ink)' }}>{t('pass.usageGuide.validityValue', { defaultValue: VOUCHER_VALIDITY_LABEL })}</b></span>}
      </p>
      {offText && (
        <p className="mt-2 text-[13px] leading-[1.5]" style={{ color: 'var(--gbd-sub)' }} data-unusable-dates-notice>
          <b className="font-medium" style={{ color: 'var(--gbd-ink)' }}>{t('pass.usageGuide.unusableDatesTitle', { defaultValue: '사용할 수 없는 날' })}</b>
          {' '}{offText}
          {openText && <span data-open-dates-notice> ({t('pass.usageGuide.openDatesNote', { defaultValue: '{{dates}}은 사용 가능', dates: openText })})</span>}
        </p>
      )}
      {/* 📞 2026-11-23 전화 예약형 이용권 — 사기 전에 알린다(산 뒤에야 알면 안 된다). 그 밖의 이용권에선 안 그린다. */}
      {callBooking && (
        <p className="mt-2 text-[13px] leading-[1.5]" style={{ color: 'var(--gbd-sub)' }} data-call-booking-notice>
          <b className="font-medium" style={{ color: 'var(--gbd-ink)' }}>{t('pass.usageGuide.callBookingTitle', { defaultValue: '방문 전 예약 필요' })}</b>
          {' '}{t('pass.usageGuide.callBookingDesc', { defaultValue: '구매 후 매장에 전화해 날짜를 정해요. 구매하면 전화 버튼이 바로 나와요.' })}
        </p>
      )}
      <div className="mt-3"><RedeemHowTo /></div>

      {/* 📎 유의사항은 접는다(대표 확정 시안 1) — 손님이 매장 앞에서 보는 건 위 세 단계다.
          `<details>` 라 상태가 없고(JS 0), 접혀도 화면 읽기 프로그램은 요약 줄을 읽는다. */}
      <details className="group mt-5 pt-3" style={{ borderTop: '1px solid var(--gbd-line2)' }}>
        <summary className="flex items-center justify-between cursor-pointer list-none [&::-webkit-details-marker]:hidden text-[15px] font-medium" style={{ color: 'var(--gbd-ink)' }}>
          {t('pass.usageGuide.terms', { defaultValue: '유의사항' })}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="transition-transform group-open:rotate-180" style={{ color: 'var(--gbd-sub2)' }}><path d="M6 9l6 6 6-6" /></svg>
        </summary>
        <ul className="mt-2 m-0 p-0 list-none flex flex-col gap-1">
          {terms.map((line, i) => (
            <li key={i} className="flex gap-2 items-start text-[13px] leading-[1.5]" style={{ color: 'var(--gbd-sub)' }}>
              <span aria-hidden className="shrink-0 w-1 h-1 rounded-full mt-2" style={{ background: 'var(--gbd-sub2)' }} />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  )
}
