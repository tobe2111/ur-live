/**
 * 🆕 2026-06-29 (대표 — "먼저 분석하고 결정"): 경량 퍼널 계측 클라이언트.
 *
 *   유어딜 소비자 이탈 지도 6지점을 익명으로 기록 → 어드민 `/admin/funnel` 에서 실제 이탈률 확인.
 *   - 비블로킹: navigator.sendBeacon (실패해도 UX 무영향, fire-and-forget)
 *   - 개인정보 0: 익명 랜덤 device id(ur_fid, localStorage) — 개인 식별 불가
 *   - D1 부담 최소: app_open 은 **세션당 1회**(sessionStorage 가드) → 페이지뷰마다 안 씀
 */
const FID_KEY = 'ur_fid'
const SESSION_OPEN_KEY = 'ur_funnel_opened'

export type FunnelEvent =
  | 'app_open'
  | 'login_wall_shown'
  | 'login_succeeded'
  | 'product_viewed'          // 👀 이용권 상세를 봤다(2026-12-22, 세션·상품당 1회)
  | 'buy_clicked'             // 🛒 구매하기를 눌렀다(로그인 전이어도 센다, 세션·상품당 1회)
  | 'checkout_started'
  | 'payment_succeeded'
  | 'empty_region_shown'
  | 'creator_content_shown'   // 🎬 이용권 상세 '다녀온 사람들' 칸이 보였다(2026-11-09)
  | 'creator_content_opened'  //    글·영상을 열었다
  | 'creator_content_buy'     //    그 창에서 구매를 눌렀다

function getFid(): string {
  try {
    let fid = localStorage.getItem(FID_KEY)
    if (!fid) {
      const b = crypto.getRandomValues(new Uint8Array(12))
      fid = Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('')
      localStorage.setItem(FID_KEY, fid)
    }
    return fid
  } catch {
    return 'anon'
  }
}

export function trackFunnel(event: FunnelEvent, meta?: Record<string, unknown>): void {
  try {
    if (typeof navigator === 'undefined' || typeof window === 'undefined') return
    if (navigator.webdriver === true) return // 🤖 2026-11-13 자동 브라우저(점검 스크립트·봇)는 세지 않는다 — 사람 퍼널만(web-vitals-report 와 같은 판정)
    // app_open 은 세션당 1회만 (페이지뷰마다 X → D1 쓰기 상한 = 세션 수)
    if (event === 'app_open') {
      if (sessionStorage.getItem(SESSION_OPEN_KEY)) return
      sessionStorage.setItem(SESSION_OPEN_KEY, '1')
    }
    // 상품 조회·구매 누름은 세션·상품당 1회(새로고침·뒤로가기, 시트 열기 뒤 결제 누름을 두 번 세지 않는다)
    if (event === 'product_viewed' || event === 'buy_clicked') {
      const k = `${event === 'buy_clicked' ? 'ur_fb_' : 'ur_fv_'}${String(meta?.p ?? '')}`
      if (sessionStorage.getItem(k)) return
      sessionStorage.setItem(k, '1')
    }
    const payload = JSON.stringify({ event, fid: getFid(), meta: meta ?? undefined })
    const url = '/api/funnel/track'
    if (navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }))
    } else {
      void fetch(url, {
        method: 'POST',
        body: payload,
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
      }).catch(() => { /* ignore */ })
    }
  } catch {
    /* 계측 실패가 UX 를 막지 않음 */
  }
}
