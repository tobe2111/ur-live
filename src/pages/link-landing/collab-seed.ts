/**
 * 🌱 소개비 제안·협업 코드 첫 화면 시드 (2026-12-25) — 서버가 실은 값을 첫 렌더에 바로 쓴다(`worker/utils/collab-ssr.ts`).
 *   시드는 **그 주소로 처음 들어왔을 때만** 맞다. 앱 안에서 다른 코드로 옮겨 오면 쓰지 않는다(문서를 연 주소와 대조).
 *   ⚠️ 시드는 몇 분 묵었을 수 있다 — 화면은 그대로 다시 조회해 새 값으로 바꾼다.
 */
const openedAt = typeof window === 'undefined' ? '' : window.location.pathname

export function readCollabSeed<T>(path: string, opened: string = openedAt): T | null {
  if (typeof document === 'undefined' || opened !== path) return null
  const text = document.getElementById('__SSR_INITIAL_COLLAB__')?.textContent
  if (!text) return null
  try { return (JSON.parse(text) as { data?: T }).data ?? null } catch { return null }
}
