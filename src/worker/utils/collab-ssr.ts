/**
 * 🤝 소개비 제안(`/i/offer/:token`) · 협업 코드(`/i/join/:code`) — 서버 시드와 카톡 카드 (2026-12-25).
 *   ① 카드에 매장 이름과 소개비를 싣는다(종전: 유어딜 홈 카드 · `index, follow`).
 *   ② 같은 값을 `__SSR_INITIAL_COLLAB__` 로 내려 화면이 조회를 기다리지 않고 그린다(`link-landing/collab-seed.ts`).
 * 값은 두 화면이 로그인 없이 부르던 공개 조회 그대로다. 없는 코드·토큰은 `ENTITY_SLOTS` 라 404 + noindex.
 */
import { withSiteName } from '../../shared/seo/consumer-surfaces'
import type { ResolvedSurfaceSeo } from '../../shared/seo/consumer-surfaces'
import { seedObject } from './life-share-ssr'

const PATH_RE = /^\/i\/(join|offer)\/([^/]+)$/

/** 이 주소의 시드 조회 경로 — 화면이 부르는 것과 같은 주소. 대상이 아니면 null. */
export function collabSeedPath(pathname: string): string | null {
  const m = PATH_RE.exec(pathname)
  if (!m) return null
  return m[1] === 'join' ? `/api/influencer-discover/code/${m[2]}` : `/api/influencer-offers/${m[2]}`
}

export function buildCollabMeta(slot: string, payload: unknown, origin: string, pathname: string): ResolvedSurfaceSeo | null {
  if (slot !== 'COLLAB') return null
  const d = (seedObject(payload) as { data?: { seller_name?: unknown; commission_pct?: unknown; product_name?: unknown; status?: unknown } } | null)?.data
  const store = typeof d?.seller_name === 'string' ? d.seller_name.trim() : ''
  if (!d || !store) return null
  if (typeof d.status === 'string' && d.status !== 'pending') return null // 지난 제안 — 비율을 다시 말하지 않는다
  const pct = Number(d.commission_pct)
  const title = pct > 0 ? `${store} 소개비 ${pct}%` : `${store} 소개비 제안`
  const product = typeof d.product_name === 'string' && d.product_name.trim() ? `${d.product_name.trim()}. ` : ''
  return {
    pageTitle: withSiteName(title), title,
    description: `${product}내 링크로 팔린 이용권을 손님이 쓰면 소개비를 받아요.`,
    canonical: `${origin}${pathname}`, noindex: true,
  }
}
