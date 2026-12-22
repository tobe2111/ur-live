/**
 * 🚫 언론사·뉴스 CDN — **매장 사진일 수 없고, 저작권이 살아 있다.**
 *   워터마크가 박힌 채로 상업 화면에 걸리면 품질이 아니라 법 문제가 된다(2026-08-08 연합뉴스 실사고).
 *   ⚠️ 목록은 **줄이지 말 것**. 늘리는 건 자유.
 */
const BLOCKED_PHOTO_HOSTS = [
  'yna.co.kr', 'yonhapnews', 'newsis.com', 'news1.kr', 'newspim', 'hankyung.com',
  'mk.co.kr', 'chosun.com', 'donga.com', 'joins.com', 'joongang.co.kr', 'khan.co.kr',
  'hani.co.kr', 'seoul.co.kr', 'kbs.co.kr', 'imbc.com', 'sbs.co.kr', 'ytn.co.kr',
  'newsroom', 'pressian', 'nocutnews', 'edaily.co.kr', 'fnnews.com', 'asiae.co.kr',
  'wikitree', 'insight.co.kr', 'dispatch.co.kr', 'osen.co.kr', 'sporbiz',
  'shutterstock', 'gettyimages', 'istockphoto', 'alamy', '123rf', 'dreamstime',
] as const

/** 그 매장 사진일 수 없는 출처인가. 판정 실패(파싱 불가)는 **버리는 쪽**으로 — 확신 없으면 안 쓴다. */
export function isBlockedPhotoUrl(url: string): boolean {
  if (!url) return true
  const low = url.toLowerCase()
  return BLOCKED_PHOTO_HOSTS.some((h) => low.includes(h))
}
