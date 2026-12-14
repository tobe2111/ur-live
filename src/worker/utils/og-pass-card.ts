/**
 * 🦦 이용권 공유 카드(SVG, 1200×630) — 생성기만. 조회·사진 인라인은 호출부(`og-image.routes.ts`)가 한다.
 *
 * 2026-10-09 대표 확정 시안 ② ("좋다 모두 해줘" · 공유 카드 "바꾸기"):
 *   이용권 링크를 카톡에 붙이면 상품 사진 **원본 한 장**이 그대로 나갔다 — 어느 서비스의 링크인지
 *   카드만 봐서는 알 수 없었다. 사진은 그대로 주인공으로 두고 **귀퉁이에만** `urdeal.` 표시와
 *   유달이를 얹는다. 앱 밖에서 유달이가 보이는 거의 유일한 자리다.
 *
 * 규칙
 *   · 💸 2026-12-14 대표 *"가격이랑 할인율 얹어줘"* — 카드 아래쪽에 **할인율·판매가(·정가 취소선)** 를 얹는다.
 *     값은 `priceDisplay` SSOT(화면과 같은 할인율). 가격이 있으면 **유달이는 빠진다** — 마스코트 문서가
 *     "가격 옆 유달이" 를 금지한다. 로고 알약은 위로 올라간다(아래는 가격 자리).
 *     ⚠️ 이 카드(SVG)를 받는 것은 **카카오 스크래퍼뿐**이다 — 트위터·페북·슬랙은 SVG 를 안 그리므로
 *     그들에겐 사진 한 장(2026-10-13 안 1-가)이 그대로 간다(`detail-ssr-meta.ts` 가 UA 로 가른다).
 *   · 바깥 그림 참조 0 — 사진·유달이 모두 data URI(카카오는 SVG 속 외부 그림을 안 가져온다).
 *   · 사진을 못 받아도 멀쩡해야 한다 — 그때는 옅은 브랜드 바탕에 유달이와 이름을 크게 그린다.
 */
import { UDAL_OG_PNG_W, UDAL_OG_PNG_H } from './og-udal-png'
import { priceDisplay } from '../../shared/price-display'

export const PASS_CARD_W = 1200
export const PASS_CARD_H = 630
/** 사진을 받는 크기 — 카드 비율 그대로, 인라인 한도(160KB) 안에 들도록 카드보다 작게. */
export const PASS_PHOTO_W = 960
export const PASS_PHOTO_H = 504

const OG_FONT = '"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic","Nanum Gothic",Arial,sans-serif'

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function clamp(s: string, n: number): string {
  const t = String(s || '').trim()
  return t.length > n ? t.slice(0, n - 1) + '…' : t
}

export interface PassForOG {
  name: string
  restaurant_name: string | null
  price?: number | null
  original_price?: number | null
  discount_rate?: number | null
}

/** 글자 폭 어림(em) — SVG 는 글자를 재지 못한다. 숫자·기호 위주라 어림이 크게 안 빗나간다. */
export function approxTextWidth(s: string, size: number): number {
  let em = 0
  for (const ch of s) em += /[0-9]/.test(ch) ? 0.6 : ch === ',' || ch === '.' ? 0.3 : ch === '%' ? 0.86 : /[가-힣]/.test(ch) ? 1.0 : 0.6
  return Math.round(em * size)
}

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

/** 할인율·판매가·정가 조각 — 가격이 없으면 null(종전 카드). */
export function passPriceParts(p: PassForOG): { discount: number; price: string; original: string | null } | null {
  const d = priceDisplay({ price: p.price, original_price: p.original_price, discount_rate: p.discount_rate })
  if (!(d.price > 0)) return null
  return { discount: d.discount, price: won(d.price), original: d.showOriginal ? won(d.originalPrice) : null }
}

/** 할인율(빨강) + 판매가 한 줄, 그 위에 정가 취소선. 왼쪽 아래 기준. */
function priceBlock(parts: NonNullable<ReturnType<typeof passPriceParts>>, opts: { x: number; baseline: number; size: number; priceFill: string; saleFill: string; originalFill: string }): string {
  const { x, baseline, size } = opts
  const disc = parts.discount > 0 ? `${parts.discount}%` : ''
  const discW = disc ? approxTextWidth(disc, size) + Math.round(size * 0.26) : 0
  const origSize = Math.round(size * 0.42)
  const origY = baseline - size - 6
  const origW = parts.original ? approxTextWidth(parts.original, origSize) : 0
  return `<g font-family='${OG_FONT}' font-weight="700">
    ${parts.original ? `<text x="${x}" y="${origY}" font-size="${origSize}" font-weight="500" fill="${opts.originalFill}">${escapeXml(parts.original)}</text>
    <rect x="${x}" y="${origY - Math.round(origSize * 0.34)}" width="${origW}" height="3" fill="${opts.originalFill}"/>` : ''}
    ${disc ? `<text x="${x}" y="${baseline}" font-size="${size}" letter-spacing="-1" fill="${opts.saleFill}">${disc}</text>` : ''}
    <text x="${x + discW}" y="${baseline}" font-size="${size}" letter-spacing="-1.5" fill="${opts.priceFill}">${escapeXml(parts.price)}</text>
  </g>`
}

export function generatePassCardSVG(p: PassForOG, photoUri: string | null, udalUri: string | null = null): string {
  const udalW = 212
  const udalH = Math.round(udalW * UDAL_OG_PNG_H / UDAL_OG_PNG_W)
  // 귀퉁이에서 고개를 내민다 — 발끝은 카드 아래로 조금 잘린다.
  const udalX = PASS_CARD_W - udalW - 40
  const udalY = PASS_CARD_H - udalH + 40
  const udal = udalUri ? `<image href="${udalUri}" x="${udalX}" y="${udalY}" width="${udalW}" height="${udalH}"/>` : ''

  // 좌하단 `urdeal.` 알약 — 로고와 같은 장치(소문자 + 브랜드 블루 점).
  const pill = `<g>
    <rect x="40" y="${PASS_CARD_H - 112}" width="196" height="72" rx="36" fill="#FFFFFF"/>
    <text x="76" y="${PASS_CARD_H - 62}" font-size="40" font-weight="800" letter-spacing="-1" font-family='${OG_FONT}' fill="#16181C">urdeal</text>
    <circle cx="200" cy="${PASS_CARD_H - 70}" r="8" fill="#1C69EF"/>
  </g>`

  const parts = passPriceParts(p)

  if (photoUri && parts) {
    // 사진 + 아래 스크림 위 가격. 로고는 왼쪽 위로(작게), 유달이는 없다(가격 옆 금지).
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${PASS_CARD_W}" height="${PASS_CARD_H}" viewBox="0 0 ${PASS_CARD_W} ${PASS_CARD_H}">
  <defs><linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.72"/>
  </linearGradient></defs>
  <rect width="${PASS_CARD_W}" height="${PASS_CARD_H}" fill="#D9DCE1"/>
  <image href="${photoUri}" x="0" y="0" width="${PASS_CARD_W}" height="${PASS_CARD_H}" preserveAspectRatio="xMidYMid slice"/>
  <rect x="0" y="${PASS_CARD_H - 320}" width="${PASS_CARD_W}" height="320" fill="url(#scrim)"/>
  <g>
    <rect x="40" y="40" width="160" height="58" rx="29" fill="#FFFFFF"/>
    <text x="68" y="81" font-size="32" font-weight="700" letter-spacing="-1" font-family='${OG_FONT}' fill="#16181C">urdeal</text>
    <circle cx="172" cy="75" r="6" fill="#1C69EF"/>
  </g>
  ${priceBlock(parts, { x: 56, baseline: PASS_CARD_H - 56, size: 88, priceFill: '#FFFFFF', saleFill: '#FF5C69', originalFill: 'rgba(255,255,255,0.8)' })}
</svg>`
  }

  if (photoUri) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${PASS_CARD_W}" height="${PASS_CARD_H}" viewBox="0 0 ${PASS_CARD_W} ${PASS_CARD_H}">
  <rect width="${PASS_CARD_W}" height="${PASS_CARD_H}" fill="#D9DCE1"/>
  <image href="${photoUri}" x="0" y="0" width="${PASS_CARD_W}" height="${PASS_CARD_H}" preserveAspectRatio="xMidYMid slice"/>
  ${pill}
  ${udal}
</svg>`
  }

  // 사진 없음 — 빈 회색 칸 대신 이름을 주인공으로.
  const name = clamp(p.name, 16)
  const store = clamp(p.restaurant_name || '', 22)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PASS_CARD_W}" height="${PASS_CARD_H}" viewBox="0 0 ${PASS_CARD_W} ${PASS_CARD_H}">
  <rect width="${PASS_CARD_W}" height="${PASS_CARD_H}" fill="#EAF1FE"/>
  ${store ? `<text x="72" y="200" font-size="36" font-weight="600" font-family='${OG_FONT}' fill="#4F545A">${escapeXml(store)}</text>` : ''}
  <text x="72" y="${store ? 278 : 250}" font-size="64" font-weight="800" letter-spacing="-1.5" font-family='${OG_FONT}' fill="#16181C">${escapeXml(name)}</text>
  ${parts
    ? priceBlock(parts, { x: 72, baseline: (store ? 278 : 250) + 150, size: 72, priceFill: '#16181C', saleFill: '#DC2626', originalFill: '#80868E' })
    : `<text x="72" y="${store ? 346 : 318}" font-size="34" font-weight="600" font-family='${OG_FONT}' fill="#1C69EF">매장에서 바로 쓰는 이용권</text>`}
  ${pill}
  ${parts ? '' : udal}
</svg>`
}
