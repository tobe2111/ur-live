/**
 * 📸 대외 안내 페이지(/about · /partners · /influencer) 맨 위 사진 — 화면(`pages/landing/premium.tsx` `PhotoHero`)과
 * 워커(응답 헤더 preload)가 **같은 주소**를 쓴다(2026-11-09 — 갈리면 같은 사진을 두 번 받는다).
 * 🖼️ 2026-12-22 세 페이지가 서로 다른 사진을 쓴다(종전엔 셋 다 같은 돈가스 사진이라 화면이 구분되지 않았다).
 * 실측(폰 흉내): 이 사진(222KB)이 가장 큰 그림인데 앱 코드가 다 돈 뒤(1.7s)에야 출발해 LCP 3.1s.
 */

/** 그 사진을 맨 위에 그리는 경로. */
export function landingHeroFor(pathname: string): string {
  const k = landingPhotoKeyOf(pathname)
  return k ? LANDING_PHOTOS[k].src : ''
}

/**
 * 📸 세 랜딩의 첫 사진 — 위치·대체문구 SSOT (2026-11-10 — `pages/landing/premium.tsx` `PhotoHero` 와 워커 첫 화면이 같이 읽는다).
 */
export const LANDING_PHOTOS = {
  partners: { src: '/static/partners/deal-photo.jpg', position: '50% 50%', alt: '유어딜 입점 매장의 돈가스 한 상' },
  influencer: { src: '/static/partners/hero-influencer.webp', position: '50% 60%', alt: '카페 창가의 브런치 두 접시와 커피' },
  about: { src: '/static/partners/hero-about.webp', position: '50% 50%', alt: '피자와 파스타가 놓인 동네 식당 테이블' },
  introduce: { src: '/static/partners/hero-about.webp', position: '50% 50%', alt: '피자와 파스타가 놓인 동네 식당 테이블' },
} as const
export type LandingPhotoKey = keyof typeof LANDING_PHOTOS

/** 경로 → 사진 키(`PhotoHero photo=…`). 세 랜딩 밖이면 null. */
export function landingPhotoKeyOf(pathname: string): LandingPhotoKey | null {
  const p = pathname.replace(/\/+$/, '') || '/'
  return p === '/about' ? 'about' : p === '/partners' ? 'partners' : p === '/influencer' ? 'influencer' : p === '/introduce' ? 'introduce' : null
}

/**
 * 🧭 세 랜딩의 **머리줄·첫 사진 클래스 SSOT** (2026-11-10 — 라이브 폰 첫 그림 = 큰 사진 3.2~4.7s · 사진은 0.8s 에 이미 와 있었다).
 *   세 페이지(`AboutServicePage`·`PartnersPage`·`CreatorsPage`)와 `PartnerHero`·`PhotoHero` 가 글자로 같은 클래스를 갖는다
 *   (시험이 원본 소스와 글자 대조 — 페이지는 잠금표 밖이지만 모션 부품과 얽혀 있어 상수로 바꾸지 않고 **대조**한다).
 *   서버는 [머리줄(로고 · 라벨 · 링크 글자 · 파란 버튼) + 사진 칸(사진 + 높이 예약)] 만 그린다 — 제목·문장·버튼은 마운트 때
 *   마스크 안에서 올라오는 모션(`Line`·`ur-load`)이라 서버가 먼저 보이면 깜빡인다(premium.css 머리말 "글자는 늘 보인다" 는 그 모션의 규칙).
 */
export const LANDING_FS = {
  root: 'min-h-[100dvh] bg-warm ur-landing-type overflow-x-clip',
  header: 'sticky top-0 z-20 bg-warm border-b border-rule',
  headerRow: 'ur-content-wide mx-auto px-5 lg:px-10 h-14 lg:h-16 flex items-center justify-between',
  brand: 'flex items-center gap-2',
  brandLabel: 'hidden sm:inline text-[12px] font-medium text-ink-soft',
  actions: 'flex items-center gap-2 lg:gap-3',
  navLink: 'hidden sm:inline text-[12px] font-medium text-ink-soft px-2',
  cta: 'h-9 lg:h-10 px-4 lg:px-5 rounded-full bg-brand text-white inline-flex items-center gap-2 text-[12px] lg:text-[13px] font-medium',
  main: 'pb-24 lg:pb-0',
  hero: 'ur-photo-hero bg-warm text-ink',
  heroImg: 'ur-photo-hero-img',
  heroInner: 'ur-photo-hero-copy px-5 pt-8 pb-12 lg:py-20 lg:pr-12 flex flex-col justify-center',
} as const
export const LANDING_LOGO_SIZE = 19

/** 머리줄 문구 — 페이지별 라벨·링크·버튼(각 페이지 소스와 같은 글자). */
export const LANDING_HEAD: Record<LandingPhotoKey, { label: string; links: string[]; cta: string }> = {
  about: { label: '서비스 소개', links: ['입점 안내', '소개하기'], cta: '딜 보러가기' },
  partners: { label: '입점 안내', links: ['서비스 소개'], cta: '' },
  influencer: { label: '소개하기', links: ['서비스 소개'], cta: '소개 파트너 지원' },
  introduce: { label: '유어딜 소개', links: ['이용 방법', '매장 입점', '자주 묻는 질문'], cta: '시작하기' },
}

/**
 * `/introduce` 첫 칸의 글 (2026-12-23). 이 화면은 제목이 움직이며 나타나지 않아 서버가 글까지 그린다.
 * 화면(`IntroducePage`)과 서버 첫 화면이 이 값 하나를 같이 읽는다.
 */
export const INTRO_HERO = {
  title: ['우리 동네 맛집·뷰티·숙소,', '할인가로 바로'], text: '온라인에서 할인가로 미리 사고, 매장에서 QR로 바로 써요.', cta: '동네 이용권 둘러보기',
  h1Cls: 'text-[28px] sm:text-[40px] lg:text-[48px] leading-[1.22] font-bold tracking-[-0.035em]',
  textCls: 'mt-5 lg:mt-8 text-[15px] lg:text-[16px] leading-[1.7] text-ink-soft break-keep max-w-[16em] sm:max-w-[32em]', // 폰은 쉼표 뒤에서 늘 두 줄(글꼴이 바뀌어도 줄 수가 안 갈린다)
  ctaCls: 'mt-8 h-[52px] lg:h-[58px] sm:max-w-[20rem] rounded-2xl bg-brand text-white text-[15px] lg:text-[16px] font-bold active:scale-[0.98] transition-transform',
} as const

/** 첫 사진 칸의 CSS — `pages/landing/premium.css` ① 을 옮겨 적은 것(랜딩 청크 CSS 라 첫 화면 CSS 생성기에 안 들어온다). */
export const LANDING_HERO_CSS =
  '.ur-photo-hero{display:grid}' +
  '.ur-photo-hero>.ur-photo-hero-img{width:100%;height:44svh;object-fit:cover}' +
  '@media (min-width:1024px){.ur-photo-hero{grid-template-columns:1fr 1fr;min-height:min(calc(100svh - 64px),820px)}' +
  '.ur-photo-hero>.ur-photo-hero-img{order:2;height:100%;min-height:0;max-height:820px}' +
  '.ur-photo-hero-copy{padding-left:max(40px,calc((100vw - 1600px) / 2 + 40px))}}'
