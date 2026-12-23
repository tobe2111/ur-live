/** 📮 서버가 거절한 요청을 적는 본체 — `error-telemetry.ts` 의 `watchApiFailures` 가 **실패했을 때만** 받아 쓴다. */
import { getUserId, isDuplicate, maskUrl, send } from './error-telemetry'

/** 묶어 보기 좋게 번호를 지운다: `/api/orders/95/refund` → `/api/orders/N/refund` (주소에 든 토큰·코드도 가려진다). */
export function maskApiPath(raw: string): string {
  const path = raw.replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0]
  return path.split('/').map((seg) => (/\d/.test(seg) && !/^v\d+$/.test(seg)) || seg.length > 32 || seg.includes('%') ? 'N' : seg).join('/').slice(0, 160)
}

/** 서버가 준 안내 문장에서 전화·계좌·메일로 보이는 것을 지운다. */
function maskText(raw: string): string {
  return raw.replace(/[^\s@]+@[^\s@]+/g, '***').replace(/\d[\d-]{4,}/g, '***').slice(0, 120)
}

/**
 * 📮 2026-12-22 — 버튼을 눌렀는데 서버가 거절한 것(4xx·5xx)을 남긴다.
 *   종전엔 자바스크립트가 터질 때만 적혀서 "불러오지 못했습니다"·"저장 실패"는 신고가 와야 알았다
 *   (2주 60건 중 사장님·에이전시 화면 요청 실패 0건 — 정말 0 이 아니라 적는 곳이 없었다).
 *   401(로그인 안 함)은 정상 흐름이라 뺀다. 응답은 건드리지 않는다(실패한 응답의 사본만 읽는다).
 */
export function shouldReportApi(path: string, status: number): boolean {
  return status >= 400 && status !== 401 && path.startsWith('/api/') && !path.startsWith('/api/_errors')
}

export async function reportApiFailure(method: string, url: string, res: Response): Promise<void> {
  if (!shouldReportApi(url, res.status)) return
  let detail = ''
  try {
    const d = (await res.json()) as { code?: unknown; error?: unknown; message?: unknown }
    const nested = d?.error && typeof d.error === 'object' ? (d.error as { code?: unknown; message?: unknown }) : null
    const code = d?.code ?? nested?.code
    const text = typeof d?.error === 'string' ? d.error : nested?.message ?? d?.message
    detail = [code, text].filter((v) => typeof v === 'string' && v).map((v) => maskText(String(v))).join(' · ')
  } catch { /* 본문이 JSON 이 아니면 상태만 적는다 */ }
  if (detail.startsWith('MALL_NOT_FOUND')) return // 없는 주소를 친 것 — 화면이 '페이지를 찾을 수 없어요' 로 답했다
  const message = `[요청 실패] ${method} ${maskApiPath(url)} → ${res.status}${detail ? ` ${detail}` : ''}`
  if (isDuplicate(`api:${message.slice(0, 80)}`)) return
  await send({ message, url: maskUrl(window.location.href), type: 'api', user_id: getUserId(), user_agent: navigator.userAgent.slice(0, 200) })
}
