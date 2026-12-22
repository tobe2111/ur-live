/**
 * 🎯 추첨 응모 현황 배지 — 사회적 증거("N명 응모 중").
 * 🎨 2026-07-06 (대표 "검은 알약이 너무 튀어 가격을 누름" → A안 채택): 두 렌더 모드로 분리.
 *   · variant='inline'(기본) — **조용한 소셜증거 라인**(배경 없음, 흐린 텍스트 + 지원 숫자만 진하게).
 *     플레인 배경(RestaurantList·LocalTownPage)에서 가격이 주인공이 되게. 검은 알약 폐기.
 *   · variant='overlay' — 사진 위(GroupBuyFeedCard·GroupBuyGridCard, absolute)에선 배경 없는 텍스트가
 *     안 보이므로 **소프트 글래스 알약**(반투명 다크 + blur, 흰 글자)로 가독성 유지(솔리드 검정보다 가벼움).
 *   prelaunch(오픈 예정)는 판매중이 아닌 '상태' 신호라 소프트 앰버 알약으로 항상 구분.
 *   appliedDisplay=응모자(굵게 강조). 🗳️ 2026-07-22 (대표 UI P1): 이건 **추첨 응모** 배지(구매 아님) —
 *   "지원"(구직 어휘)→"응모", deadline 24h 내면 "· 마감 임박".
 *
 * 🎟️ 2026-08-03 (대표 "원래 이용권처럼 **몇 명 뽑는데 몇 명 응모**했다라고 떠야지"):
 *   **정원(spots)을 다시 노출한다** — 2026-07-22 의 '정원 미노출' 결정을 대표가 뒤집었다.
 *   당시 우려는 *"N명 모여야 성사"* 라는 **공동구매 오독**이었는데, 그건 정원을 *목표치*로 읽을 때
 *   생긴다. 문구를 **"3명 뽑는데 12명 응모"** 로 두면 정원이 *당첨 인원*으로 읽혀 그 오독이 안 생기고,
 *   오히려 경쟁률이 보여 응모 동기가 된다. ⚠️ 그러니 되돌릴 때도 **문구 형태가 핵심**이다 —
 *   "N명 모집"·"N명 목표" 같은 표현으로 바꾸면 2026-07-22 의 CS 문제가 그대로 돌아온다.
 *   정원이 0/미설정이면 종전대로 응모자만 보여준다(없는 숫자를 지어내지 않는다).
 *
 * ⭐ 2026-12-22 (대표 "모두 고쳐줘"): 응모자 수는 **실제 응모만**이다. 아직 0명이면 숫자를 빼고 정원만 말한다.
 */
import { formatNumber } from '@/utils/format'
import type { FcfsInfo } from './useFcfs'

export default function FcfsBadge(
  { info, className = '', variant = 'inline' }: { info: FcfsInfo; className?: string; variant?: 'inline' | 'overlay' },
) {
  const count = Math.max(0, Number(info.appliedDisplay) || 0)
  const applied = formatNumber(count)
  const spots = Math.max(0, Number(info.spots) || 0)
  // ⏳ 마감 임박 — deadline 이 실제 24h 내일 때만(먼 마감에 '임박' 오표기 방지 · 대표 UI P1).
  const deadlineNear = (() => {
    if (!info.deadline) return false
    const t = Date.parse(info.deadline)
    return Number.isFinite(t) && t - Date.now() > 0 && t - Date.now() <= 24 * 3600 * 1000
  })()

  // 🔔 2026-12-22 오픈 알림 신청 상품 — 뽑지 않으므로 정원·응모 수·마감을 말하지 않는다. 목록 대부분이 이것이라 조용한 모양.
  if (info.alert) {
    return variant === 'overlay'
      ? <span className={`inline-flex items-center rounded-full bg-black/55 backdrop-blur-sm px-2 py-1 text-[12px] font-medium leading-none text-white shadow-sm ${className}`}>오픈 예정</span>
      : <span className={`inline-flex items-center text-[12px] text-gray-500 dark:text-gray-400 ${className}`}>오픈 예정</span>
  }

  // 🏷️ 오픈 예정형 — 판매 중이 아니라 '오픈 예정 + 사전 응모' 소구. 상태 신호라 소프트 앰버 알약 유지.
  if (info.prelaunch) {
    if (variant === 'overlay') {
      return (
        <span className={`inline-flex items-center gap-1 rounded-full bg-amber-500/85 backdrop-blur-sm px-2 py-1 text-[12px] font-medium leading-none text-white shadow-sm ${className}`}>
          오픈 예정
        </span>
      )
    }
    return (
      <span className={`inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-400/10 px-2.5 py-1 text-[12px] font-medium leading-none text-amber-800 dark:text-amber-300 ${className}`}>
        <span>오픈 예정</span>
        {count > 0 && <><span className="opacity-40">·</span><span className="font-medium">{applied}명 사전응모</span></>}
      </span>
    )
  }

  if (count === 0 && spots === 0) return null
  // 🎯 추첨 응모 현황 — 사진 위(overlay)면 소프트 글래스 알약, 아니면 조용한 라인(A안).
  if (variant === 'overlay') {
    return (
      <span className={`inline-flex items-center gap-1 rounded-full bg-black/55 backdrop-blur-sm px-2 py-1 text-[12px] font-medium leading-none text-white shadow-sm ${className}`}>
        {spots > 0 && <><span className="font-medium">{spots}</span>명 뽑기</>}
        {spots > 0 && count > 0 && <span className="opacity-50">·</span>}
        {count > 0 && <><span className="font-medium animate-fcfs-spark">{applied}</span>명 응모</>}
      </span>
    )
  }
  return (
    <span className={`inline-flex items-center gap-1 text-[12px] text-gray-400 dark:text-gray-500 ${className}`}>
      {count === 0
        ? <span>추첨으로 <b className="font-medium text-gray-900 dark:text-white">{spots}명</b> 뽑아요</span>
        : spots > 0
        ? <span><b className="font-medium text-gray-900 dark:text-white">{spots}명</b> 뽑는데 <b className="font-medium text-gray-900 dark:text-white animate-fcfs-spark">{applied}명</b> 응모 중</span>
        : <span>지금 <b className="font-medium text-gray-900 dark:text-white animate-fcfs-spark">{applied}명</b> 응모 중</span>}
      {deadlineNear && <span className="font-medium text-brand-text">· 마감 임박</span>}
    </span>
  )
}
