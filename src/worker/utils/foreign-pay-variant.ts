/**
 * 🌏 외국인 손님에게 해외 결제창 — 결제위젯 variant 고르기 (2026-12-16 대표 지시).
 *
 * 대표: *"토스페이먼츠에서 해외결제를 신청 중인데 외국인이 결제하게끔 하는 건 미리 세팅할 수 있을까?
 *        외국인이 결제하는데 국내결제창이 뜨면 안되잖아."*
 *
 * 방식(토스 공식 문서 guides/v2/learn/foreign-payment): 해외카드 원화(KRW) 결제는 **지금 쓰는 KRW MID 그대로**,
 * 결제위젯 어드민에서 해외카드를 넣은 variant(결제 UI)와 영문 약관 variant 를 따로 만들어 그 이름으로 그린다.
 * 그래서 금액·통화(KRW)·승인(confirm)·시크릿 키는 하나도 안 바뀐다 — 화면(어떤 결제창을 그릴지)만 바뀐다.
 *
 * 외국인 판정 = 구글 로그인 버튼과 같은 규칙(PR #2628):
 *   ① 접속 나라가 한국 밖 — Cloudflare 나라 코드(`isAbroadCountry`, KR·모름·Tor 는 국내로 본다)
 *   ② 브라우저(기기) 언어가 한국어가 아님 — `Accept-Language` 첫 언어. 비어 있으면 한국어로 본다.
 *
 * 스위치: `TOSS_FOREIGN_PAY_ENABLED` 가 'true' 이고 `TOSS_VARIANT_PAYMENT_FOREIGN` 이 있을 때만 켜진다.
 *   토스 승인 전(지금)은 둘 다 없음 → 모두 지금과 똑같은 국내 결제창.
 *   약관 variant(`TOSS_VARIANT_AGREEMENT_FOREIGN`, 예: AGREEMENT-EN)가 없으면 국내 약관 variant 를 그대로 쓴다.
 *
 * ⚠️ PayPal(USD)은 여기서 다루지 않는다 — 별도 MID·별도 키·USD 금액·승인 경로가 달라 돈 경로 변경이 크다.
 */
import { isAbroadCountry } from '../../features/auth/services/google-oauth'

export interface TossVariantEnv {
  TOSS_VARIANT_PAYMENT?: string
  TOSS_VARIANT_AGREEMENT?: string
  TOSS_FOREIGN_PAY_ENABLED?: string
  TOSS_VARIANT_PAYMENT_FOREIGN?: string
  TOSS_VARIANT_AGREEMENT_FOREIGN?: string
}

/** `Accept-Language` 첫 언어가 한국어가 아닌가. 비었거나 `*` 면 한국어로 본다 — 확실할 때만 외국인. */
export function isForeignAcceptLanguage(header: string | null | undefined): boolean {
  const first = (header || '').split(',')[0]?.split(';')[0]?.trim().toLowerCase() || ''
  if (!first || first === '*') return false
  return !first.startsWith('ko')
}

/** 외국인 손님인가 — 해외 접속이거나 외국어 브라우저. */
export function isForeignBuyer(country: string | null | undefined, acceptLanguage: string | null | undefined): boolean {
  return isAbroadCountry(country) || isForeignAcceptLanguage(acceptLanguage)
}

/** 스위치가 켜졌나 — 'true' 이고 해외 variant 이름이 있을 때만. */
export function isForeignPayEnabled(env: TossVariantEnv): boolean {
  return String(env.TOSS_FOREIGN_PAY_ENABLED || '').trim().toLowerCase() === 'true'
    && !!String(env.TOSS_VARIANT_PAYMENT_FOREIGN || '').trim()
}

/** 이 손님에게 그릴 결제 UI·약관 variant. 스위치가 꺼졌거나 국내 손님이면 지금 값 그대로. */
export function pickTossVariants(
  env: TossVariantEnv,
  country: string | null | undefined,
  acceptLanguage: string | null | undefined,
): { payment: string; agreement: string; foreign: boolean } {
  const payment = String(env.TOSS_VARIANT_PAYMENT || '')
  const agreement = String(env.TOSS_VARIANT_AGREEMENT || '')
  if (!isForeignPayEnabled(env) || !isForeignBuyer(country, acceptLanguage)) {
    return { payment, agreement, foreign: false }
  }
  return {
    payment: String(env.TOSS_VARIANT_PAYMENT_FOREIGN).trim(),
    agreement: String(env.TOSS_VARIANT_AGREEMENT_FOREIGN || '').trim() || agreement,
    foreign: true,
  }
}
