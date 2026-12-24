/**
 * 🎨 견본 이용권의 업종 그림을 굽는다 (2026-12-24 대표 "사진만 바꾸기").
 *   도형으로 그린 납작한 그림이다. 사진이 아니므로 "그 가게의 실제 음식" 으로 읽히지 않는다(생성 이미지를 쓰지 않는다).
 *   규칙은 `src/components/icons/category-icons.tsx` 와 같다: 32 그리드 · 윤곽선 없음 · 색 하나에 어두운 단계 하나.
 *   실행: node scripts/pass-art/build.mjs   (public/assets/pass-art/ 에 <이름>-<1|2>-v1.webp)
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

// 색은 `src/shared/category-palette.ts` 와 같다(시험이 대조한다). brown 은 커피·도자기에만 쓰는 이 파일의 색.
const P = {
  red: ['#E8433F', '#A8262A'], pink: ['#F0607A', '#B93A55'], blue: ['#3B82F6', '#1F55B8'], yellow: ['#F5B63B', '#B97E14'],
  orange: ['#F28C28', '#B55F0F'], green: ['#3CB371', '#22794A'], teal: ['#2BB3A3', '#177A70'], violet: ['#8B6CF6', '#5B41B8'], brown: ['#A9744F', '#7B4F33'],
}
const W = '#FFFFFF'
const bowl = (m, d) => `<path d="M4 15h24a12 12 0 0 1-7 10.6V27H11v-1.4A12 12 0 0 1 4 15z" fill="${m}"/><path d="M8.6 23.4A12 12 0 0 0 11 25.6V27h10v-1.4a12 12 0 0 0 2.4-2.2c-4.6 2.2-10.2 2.2-14.8 0z" fill="${d}"/>`
const steam = (c) => `<path d="M12 4c-1.6 1.7-1.6 3.3 0 5M16 3c-1.6 1.7-1.6 3.3 0 5M20 4c-1.6 1.7-1.6 3.3 0 5" stroke="${c}" stroke-width="1.7" stroke-linecap="round" fill="none"/>`
const plate = (d) => `<ellipse cx="16" cy="19" rx="13" ry="7.5" fill="${W}"/><ellipse cx="16" cy="19" rx="9.8" ry="5.2" fill="${d}" opacity=".12"/>`

/** 이름: [색, 그림] */
const ART = {
  soup: ['red', (m, d) => `${steam(m)}<ellipse cx="16" cy="15" rx="12" ry="3" fill="${W}"/><circle cx="12" cy="15" r="1.1" fill="${P.green[0]}"/><circle cx="17" cy="14.3" r="1.1" fill="${P.green[0]}"/><circle cx="20.5" cy="15.3" r="1.1" fill="${P.green[0]}"/>${bowl(m, d)}`],
  pot: ['orange', (m, d) => `${steam(m)}<rect x="1.5" y="15" width="29" height="3.2" rx="1.6" fill="${d}"/><path d="M5 13h22v8a6 6 0 0 1-6 6H11a6 6 0 0 1-6-6z" fill="${m}"/><rect x="4" y="11" width="24" height="3.4" rx="1.7" fill="${d}"/>`],
  grill: ['red', (m, d) => `${steam(d)}<ellipse cx="16" cy="19" rx="13" ry="7" fill="#4A5160"/><ellipse cx="16" cy="18" rx="13" ry="6.6" fill="#6A7282"/><path d="M8 17.5c1-2.6 6-3 7-1s-2 3.6-4 3.4-3.6-.8-3-2.4zM16.5 19.5c1.4-2.2 7-2.4 7.5-.4s-2.6 3-4.6 2.9-3.8-.8-2.9-2.5zM17 14.6c1.2-1.5 5-1.5 5.3-.2s-1.7 2.1-3.2 2-2.9-.6-2.1-1.8z" fill="${m}"/><path d="M9.5 17.7c1.3-1 3-1.2 4.3-.8M18 19.7c1.4-.9 3-1 4.4-.6" stroke="${W}" stroke-width=".9" stroke-linecap="round" fill="none"/>`],
  noodle: ['orange', (m, d) => `<path d="M20 3l1.800.6-5 12-1.8-.6zM24 4l1.700.9-7 11-1.7-.9z" fill="${P.brown[0]}"/><path d="M6 15c0-4 3-5 5-3s4-2 6 0 4-2 6 0 3 1 3 3z" fill="${P.yellow[0]}"/><path d="M10 15c0-2 1.5-2.5 2.5-1.5M16 15c0-2 1.5-2.5 2.5-1.5" stroke="${P.yellow[1]}" stroke-width="1" fill="none" stroke-linecap="round"/>${bowl(m, d)}`],
  rolls: ['green', (m, d) => `${plate(d)}<g transform="rotate(-18 16 17)"><rect x="6.5" y="11.5" width="13" height="5" rx="2.5" fill="${m}"/><circle cx="19" cy="14" r="2.5" fill="${W}"/><circle cx="19" cy="14" r="1.3" fill="${P.orange[0]}"/><rect x="9.5" y="17.5" width="13" height="5" rx="2.5" fill="${d}"/><circle cx="22" cy="20" r="2.5" fill="${W}"/><circle cx="22" cy="20" r="1.3" fill="${P.red[0]}"/></g>`],
  sushi: ['orange', (m, d) => `<rect x="2" y="23" width="28" height="3" rx="1.2" fill="${P.brown[0]}"/><rect x="5" y="26" width="3" height="2.5" fill="${P.brown[1]}"/><rect x="24" y="26" width="3" height="2.5" fill="${P.brown[1]}"/><rect x="4" y="17.5" width="11" height="5.5" rx="2.6" fill="${W}"/><path d="M3.3 18.5c0-3.2 2.7-4.7 6.2-4.7s6.2 1.5 6.2 4.7c-3 .9-9.400.9-12.4 0z" fill="${m}"/><path d="M6.5 14.8l1.5 3.5M10 14.2l1.5 4" stroke="${W}" stroke-width=".9" stroke-linecap="round"/><rect x="17.5" y="13.5" width="10" height="9.5" rx="2" fill="#39404E"/><ellipse cx="22.5" cy="14.3" rx="5" ry="2.2" fill="${W}"/><ellipse cx="22.5" cy="14.3" rx="2.2" ry="1" fill="${P.red[0]}"/>`],
  meatplate: ['pink', (m, d) => `${plate(d)}<g fill="${m}"><rect x="7" y="13" width="7.5" height="9" rx="2.2" transform="rotate(-10 11 17)"/><rect x="12.5" y="13" width="7.5" height="9" rx="2.2" transform="rotate(-4 16 17)"/><rect x="18" y="13" width="7.5" height="9" rx="2.2" transform="rotate(6 22 17)"/></g><g stroke="${W}" stroke-width="1.2" stroke-linecap="round"><path d="M9.5 15.5l3-.5M9.8 18.5l3-.5M15 15.5h3M15 18.5h3M20.5 15.3l3 .3M20.3 18.3l3 .3"/></g>`],
  beer: ['yellow', (m, d) => `<path d="M22 13h3a3.5 3.5 0 0 1 3.5 3.5v3A3.5 3.5 0 0 1 25 23h-3v-2.6h2.6a1.3 1.3 0 0 0 1.3-1.3v-2.2a1.3 1.3 0 0 0-1.3-1.3H22z" fill="${d}"/><path d="M7 10h15v15a2.5 2.5 0 0 1-2.5 2.5h-10A2.5 2.5 0 0 1 7 25z" fill="${m}"/><rect x="10" y="14" width="2" height="10" rx="1" fill="${d}"/><rect x="13.6" y="14" width="2" height="10" rx="1" fill="${d}"/><rect x="17.2" y="14" width="2" height="10" rx="1" fill="${d}"/><path d="M6 10a3.5 3.5 0 0 1 3.6-3.5A5 5 0 0 1 18.5 6 3.7 3.7 0 0 1 23 9.6c0 1.9-1.8 2.6-3 2.1-1 1.5-3.3 1.5-4.300.2-1.3 1.5-3.7 1.5-4.8 0C9.3 13 6 12.6 6 10z" fill="${W}"/>`],
  bread: ['orange', (m, d) => `<path d="M3 20c0-8 6-13 13-13s13 5 13 13c0 3-3 4.5-5.5 3.5C21 22.5 19 22 16 22s-5 .5-7.5 1.5S3 23 3 20z" fill="${m}"/><path d="M11 8.2c-1.5 4-1.8 8.5-1.3 14.3l-1.200.9C6 24.5 3 23 3 20 3 14.5 6.3 10 11 8.2zM21 8.2c1.5 4 1.8 8.5 1.3 14.3l1.200.9C26 24.5 29 23 29 20c0-5.5-3.3-10-8-11.8z" fill="${d}" opacity=".55"/><g fill="${W}"><circle cx="14" cy="12" r=".7"/><circle cx="17.5" cy="11" r=".7"/><circle cx="16" cy="14.5" r=".7"/><circle cx="19" cy="14" r=".7"/><circle cx="13" cy="16" r=".7"/></g>`],
  cake: ['pink', (m, d) => `<path d="M4 17L22 8.5a7 7 0 0 1 6 7V17z" fill="${W}"/><path d="M4 17h24v9.5a1.5 1.5 0 0 1-1.5 1.5h-21A1.5 1.5 0 0 1 4 26.5z" fill="${P.yellow[0]}"/><rect x="4" y="20.8" width="24" height="3.2" fill="${m}"/><path d="M4 16.5h24v2.2H4z" fill="${m}"/><circle cx="20" cy="8" r="3" fill="${d}"/><path d="M20 5.2c.2-1.5 1.2-2.4 2.5-2.6" stroke="${P.green[1]}" stroke-width="1.1" stroke-linecap="round" fill="none"/>`],
  coffee: ['brown', (m, d) => `<path d="M12 3c-1.5 1.5-1.5 3 0 4.5M17 3c-1.5 1.5-1.5 3 0 4.5" stroke="${m}" stroke-width="1.7" stroke-linecap="round" fill="none"/><path d="M23 13h2.2a4 4 0 0 1 0 8H22v-2.6h3.2a1.4 1.4 0 0 0 0-2.8H23z" fill="${d}"/><path d="M5 11h18v8a7 7 0 0 1-7 7h-4a7 7 0 0 1-7-7z" fill="${W}"/><ellipse cx="14" cy="11.5" rx="9" ry="2.3" fill="${m}"/><path d="M14 10.4c1.3-1 3 .2 0 2.2-3-2-1.3-3.2 0-2.2z" fill="${W}"/><rect x="3" y="26.5" width="22" height="2" rx="1" fill="${m}"/>`],
  brunch: ['yellow', (m, d) => `${plate(d)}<path d="M8 18c-1.5-3 1.5-5.5 4.5-4.5 2.5-2 6-.5 5.5 2.2 1.5 2.3-1 4.5-3.5 4C12 21 9 20.5 8 18z" fill="${W}" stroke="${P.yellow[1]}" stroke-opacity=".25" stroke-width=".6"/><circle cx="13" cy="16.8" r="2.3" fill="${m}"/><path d="M19 15.5l5.5-1.500.8 3.2-5.6 1.4z" fill="${P.red[0]}"/><path d="M17.5 21c1.5-2 5-2.6 6.5-1.5-1 2-4.5 3-6.5 1.5z" fill="${P.green[0]}"/><path d="M9 21.5c1-.8 2.5-.8 3.5 0" stroke="${P.green[1]}" stroke-width="1.3" stroke-linecap="round" fill="none"/>`],
  pizza: ['orange', (m, d) => `<path d="M4 9c7.5-4.5 16.5-4.5 24 0L16 29z" fill="${P.yellow[0]}"/><path d="M3 8.5C11 3.4 21 3.4 29 8.5l-1.7 3C20.3 7.3 11.7 7.3 4.7 11.5z" fill="${d}"/><circle cx="12" cy="13.5" r="2.2" fill="${P.red[0]}"/><circle cx="19.5" cy="14.5" r="2.2" fill="${P.red[0]}"/><circle cx="15.8" cy="20.5" r="2" fill="${P.red[0]}"/><path d="M15.5 11.5c.8-.8 1.8-.6 2 .2M13.5 17.5c.5-.9 1.5-1 2-.3" stroke="${P.green[1]}" stroke-width="1.2" stroke-linecap="round" fill="none"/>`],
  pasta: ['red', (m, d) => `${plate(d)}<path d="M8.5 18.5c0-4 3-6.5 7.5-6.5s7.5 2.5 7.5 6.5c0 2.2-3.5 3.5-7.5 3.5s-7.5-1.3-7.5-3.5z" fill="${P.yellow[0]}"/><path d="M10 18c2-3.5 9-3.5 12 0M11 20c2.5-2.6 7.5-2.6 10 0M13 14.5c2-1 4.5-1 6.5 0" stroke="${P.yellow[1]}" stroke-width="1" stroke-linecap="round" fill="none"/><path d="M12.5 14.5c.5-2.3 6-2.6 7 0 .5 1.7-1.5 2.5-3.5 2.5s-4-.8-3.5-2.5z" fill="${m}"/><path d="M16 12.5c.3-2 2-2.8 3.5-2.5-.2 1.6-1.6 2.7-3.5 2.5z" fill="${P.green[0]}"/>`],
  nail: ['pink', (m, d) => `<rect x="12.5" y="3" width="7" height="11" rx="1.8" fill="#39404E"/><path d="M10 14h12a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4v-7a4 4 0 0 1 4-4z" fill="${m}"/><path d="M6 21h20v4a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="${d}" opacity=".45"/><rect x="9" y="17" width="2.2" height="7" rx="1.1" fill="${W}" opacity=".8"/>`],
  hair: ['violet', (m, d) => `<path d="M12.5 19 24 5.5l2 1.6L14.6 21.5zM19.5 19 8 5.5l-2 1.6 11.4 14.4z" fill="${d}"/><circle cx="10" cy="22.5" r="4.6" fill="${m}"/><circle cx="22" cy="22.5" r="4.6" fill="${m}"/><circle cx="10" cy="22.5" r="2.1" fill="${W}"/><circle cx="22" cy="22.5" r="2.1" fill="${W}"/>`],
  lash: ['violet', (m, d) => `<path d="M3 17c4-6 8-8 13-8s9 2 13 8c-4 5-8 7-13 7S7 22 3 17z" fill="${W}"/><circle cx="16" cy="16.5" r="5.2" fill="${m}"/><circle cx="16" cy="16.5" r="2.5" fill="${d}"/><circle cx="18" cy="14.6" r="1.2" fill="${W}"/><path d="M3 17c4-6 8-8 13-8s9 2 13 8" stroke="#39404E" stroke-width="1.8" stroke-linecap="round" fill="none"/><path d="M6.5 12 4.5 9M10.5 9.8 9.3 6.2M16 8.7V5M21.5 9.8l1.2-3.6M25.5 12l2-3" stroke="#39404E" stroke-width="1.6" stroke-linecap="round"/>`],
  spa: ['teal', (m, d) => `<path d="M16 5c3.5 3.3 5 7 4.3 11.5-1 1.9-2.5 3-4.3 3.5-1.8-.5-3.3-1.6-4.3-3.5C11 12 12.5 8.3 16 5z" fill="${m}"/><path d="M4 11.5c4.500.2 8 2 9.8 5.500.8 1.5 1.2 3 1.2 5-5-.3-9.5-4-11-10.5zM28 11.5c-4.500.2-8 2-9.8 5.5-.8 1.5-1.2 3-1.2 5 5-.3 9.5-4 11-10.5z" fill="${d}"/><path d="M7 25.5h18" stroke="${m}" stroke-width="2" stroke-linecap="round"/>`],
  skin: ['blue', (m, d) => `<path d="M14 3h4l.8 5h-5.6z" fill="#39404E"/><rect x="11" y="8" width="10" height="3.5" rx="1.2" fill="${d}"/><path d="M10 11.5h12a3 3 0 0 1 3 3V26a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3V14.5a3 3 0 0 1 3-3z" fill="${m}"/><path d="M16 15c2.4 2.8 3.7 4.7 3.7 6.5a3.7 3.7 0 0 1-7.4 0c0-1.8 1.3-3.7 3.7-6.5z" fill="${W}"/>`],
  pottery: ['brown', (m, d) => `<path d="M11 5h10v2.5c0 1.5-1 2.5-1 4 0 2 5 4 5 9 0 4.5-3.5 7.5-9 7.5s-9-3-9-7.5c0-5 5-7 5-9 0-1.5-1-2.5-1-4z" fill="${m}"/><rect x="10" y="3.5" width="12" height="2.8" rx="1.4" fill="${d}"/><path d="M7.3 19c5.5 1.8 11.9 1.8 17.4 0 .3 1.100.3 2.400.1 3.4-5.3 1.7-12.3 1.7-17.6 0-.2-1-.2-2.300.1-3.4z" fill="${W}" opacity=".85"/>`],
  book: ['yellow', (m, d) => `<path d="M16 8C12.5 5.5 8 5 3.5 5.8v18.5C8 23.5 12.5 24 16 26.5z" fill="${m}"/><path d="M16 8c3.5-2.5 8-3 12.5-2.2v18.5C24 23.5 19.5 24 16 26.5z" fill="${d}"/><path d="M6 9.5h3.5v4.5H6zM11 10.3l3 .9v4l-3-.9zM6 16l8 1.5v4L6 20z" fill="${W}" opacity=".9"/><path d="M18.5 11.5l7-1.2v5l-7 1.2zM18.5 18.5l3-.6v3.6l-3 .8zM23 17.6l2.5-.4V20.8l-2.500.5z" fill="${W}" opacity=".9"/>`],
  escape: ['violet', (m, d) => `<path d="M10 14V10.5a6 6 0 0 1 12 0V14h-2.8v-3.3a3.2 3.2 0 0 0-6.4 0V14z" fill="#6A7282"/><rect x="6" y="13" width="20" height="15.5" rx="3.5" fill="${m}"/><path d="M6 21h20v4a3.5 3.5 0 0 1-3.5 3.5h-13A3.5 3.5 0 0 1 6 25z" fill="${d}" opacity=".45"/><circle cx="16" cy="19" r="2.5" fill="${W}"/><path d="M15 20h2l.7 5h-3.4z" fill="${W}"/>`],
  paw: ['orange', (m, d) => `<ellipse cx="6.5" cy="15" rx="2.8" ry="3.7" transform="rotate(-20 6.5 15)" fill="${d}"/><ellipse cx="12" cy="8.5" rx="2.9" ry="4" transform="rotate(-6 12 8.5)" fill="${d}"/><ellipse cx="20" cy="8.5" rx="2.9" ry="4" transform="rotate(6 20 8.5)" fill="${d}"/><ellipse cx="25.5" cy="15" rx="2.8" ry="3.7" transform="rotate(20 25.5 15)" fill="${d}"/><path d="M16 14.5c4 0 7.5 4.5 7.5 8.3 0 3-2.3 4-4.3 3.5-1.2-.3-2-.6-3.2-.6s-2 .3-3.200.6c-2 .5-4.3-.5-4.3-3.5 0-3.8 3.5-8.3 7.5-8.3z" fill="${m}"/>`],
  aircon: ['blue', (m, d) => `<rect x="3" y="7" width="26" height="10" rx="3" fill="${W}"/><rect x="6" y="13" width="20" height="2" rx="1" fill="${m}"/><circle cx="25" cy="10" r="1" fill="${d}"/><path d="M9 20c-1.5 2 1.5 3.5 0 6M16 20c-1.5 2 1.5 3.5 0 6M23 20c-1.5 2 1.5 3.5 0 6" stroke="${m}" stroke-width="1.9" stroke-linecap="round" fill="none"/>`],
  clean: ['teal', (m, d) => `<path d="M11 4h9a4 4 0 0 1 4 4h-4v3h-9z" fill="${d}"/><rect x="12" y="10.5" width="7" height="4" fill="#39404E"/><path d="M12 14h7c3 1.5 4 4 4 7v5a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-5c0-3 1-5.5 4-7z" fill="${m}"/><rect x="10.5" y="19" width="10" height="6" rx="1.5" fill="${W}" opacity=".9"/><path d="M8 5.5 5 4M7.5 8H4.2M8 10.5l-3 1.5" stroke="${m}" stroke-width="1.5" stroke-linecap="round"/>`],
  stay: ['blue', (m, d) => `<path d="M8 5h16a2 2 0 0 1 2 2v21H6V7a2 2 0 0 1 2-2z" fill="${m}"/><path d="M13 21h6v7h-6z" fill="${d}"/><g fill="${W}" opacity=".9"><rect x="10" y="9" width="3" height="3" rx=".5"/><rect x="14.5" y="9" width="3" height="3" rx=".5"/><rect x="19" y="9" width="3" height="3" rx=".5"/><rect x="10" y="14.5" width="3" height="3" rx=".5"/><rect x="14.5" y="14.5" width="3" height="3" rx=".5"/><rect x="19" y="14.5" width="3" height="3" rx=".5"/></g>`],
  tent: ['green', (m, d) => `<path d="M16 6 30 27H2z" fill="${m}"/><path d="M16 6v21h7z" fill="${d}" opacity=".6"/><path d="M16 14l6 13H10z" fill="#39404E"/><path d="M16 6l-1.8-3M16 6l1.8-3" stroke="${d}" stroke-width="1.6" stroke-linecap="round"/>`],
}
export const ART_NAMES = Object.keys(ART)

/** 바탕은 같은 색의 아주 옅은 단계 둘. 같은 업종이 나란히 있어도 덜 단조롭다. */
const mix = (hex, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * t + 255 * (1 - t)).toString(16).padStart(2, '0')).join('')
export const svgOf = (name, tone) => {
  const [hue, draw] = ART[name]; const [m, d] = P[hue]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="960" viewBox="0 0 960 960"><rect width="960" height="960" fill="${mix(m, tone === 1 ? 0.2 : 0.3)}"/><circle cx="480" cy="480" r="340" fill="${mix(m, tone === 1 ? 0.11 : 0.18)}"/><g transform="translate(240 240) scale(15)">${draw(m, d)}</g></svg>`
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  mkdirSync('public/assets/pass-art', { recursive: true })
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }); const p = await b.newPage({ viewport: { width: 960, height: 960 } })
  const { writeFileSync } = await import('node:fs')
  for (const n of ART_NAMES) for (const tone of [1, 2]) {
    await p.setContent(`<body style="margin:0">${svgOf(n, tone)}<canvas id="c" width="960" height="960"></canvas></body>`)
    const data = await p.evaluate(async () => {
      const svg = document.querySelector('svg').outerHTML; const im = new Image()
      im.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg); await im.decode()
      const c = document.getElementById('c'); c.getContext('2d').drawImage(im, 0, 0); return c.toDataURL('image/webp', 0.9)
    })
    writeFileSync(`public/assets/pass-art/${n}-${tone}-v1.webp`, Buffer.from(data.split(',')[1], 'base64'))
  }
  await b.close(); console.log(ART_NAMES.length, '종')
}
