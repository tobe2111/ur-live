/**
 * 🎫 서버가 그리는 이용권 한 줄. 검색 결과(`search-first-screen.ts`)와 지도 시트(`map-first-screen.ts`)가 같이 쓴다.
 *   앱의 줄은 `pages/restaurant-map/RestaurantRow` 이고, 클래스와 사진 주소 규칙은 `shared/row-thumb` 한 곳이다.
 */
import { ROW_CLS, ROW_THUMB_OPTS, ROW_NO_ADDRESS, ROW_PIN } from '../../shared/row-thumb'
import { priceDisplay } from '../../shared/price-display'
import { stripStorePrefix } from '../../utils/deal-title'
import { cfImage } from '../../utils/cf-image'

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const escAttr = (s: string) => esc(s).replace(/"/g, '&quot;')

export type SeedRow = { id: number; name?: string | null; restaurant_name?: string | null; restaurant_address?: string | null; price: number; original_price?: number | null; discount_rate?: number | null; image_url?: string | null; deal_only?: number | string | null; category?: string | null }
const won = (n: number) => `${(Number(n) || 0).toLocaleString('ko-KR')}원`

/** 이용권 한 줄. `RestaurantRow`(거리 없음 · 선택 없음 · 선착순 없음)와 같은 모양. 누를 수 없는 그림이라 `<div>` 다(마운트 때 버튼이 그 자리에 온다). */
export function passRowHtml(p: SeedRow, eager: boolean): string {
  const { discount } = priceDisplay(p)
  const src = p.image_url ? (cfImage(p.image_url, ROW_THUMB_OPTS) || p.image_url) : ''
  const thumb = src
    ? `<img src="${escAttr(src)}" alt="" class="${ROW_CLS.thumb}" loading="${eager ? 'eager' : 'lazy'}">`
    : `<div class="${ROW_CLS.thumbEmpty}"></div>`
  const pin = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width="24" height="24" class="${ROW_CLS.pin}"><path d="${ROW_PIN.path}" fill="none"></path><circle cx="${ROW_PIN.cx}" cy="${ROW_PIN.cy}" r="${ROW_PIN.r}" stroke="currentColor"></circle></svg>`
  const original = Number(p.original_price) > Number(p.price) ? `<span class="${ROW_CLS.original}">${won(Number(p.original_price))}</span>` : ''
  return `<div class="${ROW_CLS.btn} ${ROW_CLS.btnIdle}">${thumb}<div class="${ROW_CLS.body}">` +
    `<p class="${ROW_CLS.title}">${esc(stripStorePrefix(p.name, p.restaurant_name))}</p>` +
    `<p class="${ROW_CLS.store}">${esc(p.restaurant_name || '')}</p>` +
    `<p class="${ROW_CLS.addr}">${pin}<span class="truncate">${esc(p.restaurant_address || ROW_NO_ADDRESS)}</span></p>` +
    `<div class="${ROW_CLS.priceRow}">${discount > 0 ? `<span class="${ROW_CLS.discount}">${discount}%</span>` : ''}<span class="${ROW_CLS.price}">${won(p.price)}</span>${original}</div>` +
    `</div></div>`
}
