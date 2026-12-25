/**
 * 🔐 로그인 화면(`/login`) — 서버 첫 화면과 React 가 **같은 클래스·문구**를 쓰는 SSOT (2026-11-09).
 *
 * 라이브 실측(아이폰13 · 느린 4G · CPU 4배): HTML 0.29s 도착인데 첫 글자 **1.6s** — 화면 전부가 고정 문구(유달이·로고·
 * 한 줄·카카오 버튼·약관·링크 한 줄)인데 앱 코드가 다 와야 그려졌다. 로그인 전 탭(이용권·유어샵·마이)과 알림·찜 같은
 * 보호 경로가 전부 이 화면으로 보내므로, 새로 온 사람이 **가장 자주 처음 보는 화면**이다. ⇒ `guest-first-screen.ts` 의
 * 네 번째 탭(`login`)으로 서버가 그린다. 모양 값은 전부 여기서 가져간다(`LoginPage.tsx` 가 손으로 다시 적지 않는다 — 가드).
 *
 * 🎬 들어올 때 모션(`ur-lg-h`·`ur-lg-btn`)은 React 가 **서버 첫 화면이 없었을 때만** 붙인다 — 이미 보이는 글자가
 * 마운트 때 다시 0 에서 떠오르면 깜빡임이다(`boot-first-screen.ts` 가 그 사실을 안다).
 */
export const LOGIN_CLS = {
  root: 'min-h-[100dvh] bg-white dark:bg-[#11141C] flex flex-col items-center px-6 pt-12 pb-10',
  frame: 'w-full max-w-[360px] md:max-w-[400px] flex-1 flex flex-col',
  center: 'flex-1 flex flex-col items-center justify-center pb-10',
  /** 유달이 `<Udal mood="hello" size={64} priority motion className="block mb-5">` — 서버는 같은 속성의 <img>. */
  udal: 'block mb-5',
  h1: 'mt-3 text-[15px] font-normal text-gray-500 dark:text-gray-400 text-center leading-snug',
  kakao: 'w-full h-[52px] bg-[#FEE500] hover:bg-[#FDD835] text-[#3C1E1E] rounded-xl text-[15px] font-medium tracking-tight transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2',
  kakaoIcon: 'w-[18px] h-[18px]',
  terms: 'mt-3 text-center text-[12px] text-gray-500 dark:text-gray-400',
  termsLink: 'underline underline-offset-2 hover:text-gray-700 dark:hover:text-gray-300',
  links: 'mt-8 flex items-center justify-center gap-3 text-[13px] text-gray-500 dark:text-gray-400',
  link: 'tap-reach hover:text-gray-900 dark:hover:text-white transition-colors',
  linkSep: 'text-gray-300 dark:text-gray-500',
} as const

/** 유달이 가로 px · 로고 크기 — 둘 다 `LoginPage` 의 값 그대로. */
export const LOGIN_UDAL_SIZE = 64
export const LOGIN_LOGO_SIZE = 34

/** i18n 기본값 — 서버는 한국어 기본값을 그린다(첫 화면은 기기 언어를 모른다 · 로그인 전 탭과 같은 전제). */
export const LOGIN_COPY = {
  heroTitle: '우리 동네 가게, 미리 사면 더 싸게',
  /** 🏪 2026-12-22 사장님 입점(`/store/new`)에서 온 사람용. 손님 문구만 있으면 맞게 왔는지 알 수 없었다. */
  heroStore: '사장님 입점 신청, 로그인하면 바로 이어져요',
  kakaoStart: '카카오로 시작하기',
  termsLink: '이용약관',
  termsAnd: '및',
  privacyLink: '개인정보처리방침',
  loginWithEmail: '이메일로 로그인',
  agencyLogin: '에이전시 로그인',
} as const

/**
 * 🔐 2026-12-24 어디서 왔는지에 맞춘 한 줄. 찜·주문·알림을 눌렀는데 똑같은 소개 문구만 나와 왜 로그인하라는지 알 수 없었다.
 * 서버 첫 화면과 `LoginPage` 가 같은 함수로 정한다. 모르는 곳이면 null(기본 문구).
 */
const LOGIN_REASONS: Array<[RegExp, string]> = [
  [/^\/wishlist(?:[/?#]|$)/, '로그인하면 찜한 가게를 볼 수 있어요'],
  [/^\/(?:my-orders|orders)(?:[/?#]|$)/, '로그인하면 주문 내역을 볼 수 있어요'],
  [/^\/notifications(?:[/?#]|$)/, '로그인하면 알림을 볼 수 있어요'],
  [/^\/cart(?:[/?#]|$)/, '로그인하면 장바구니를 볼 수 있어요'],
  [/^\/my-stays(?:[/?#]|$)/, '로그인하면 숙소 예약을 볼 수 있어요'],
  [/^\/my-vouchers(?:[/?#]|$)/, '로그인하면 내 이용권을 볼 수 있어요'],
  [/^\/stays\/\d+/, '로그인하면 고른 객실로 이어서 예약해요'],
  [/^\/(?:pass|group-buy)\/\d+\?(?:.*&)?via=login\b/, '로그인하면 바로 결제로 이어져요'],
  [/^\/(?:pass|group-buy)\/\d+/, '로그인하면 보던 이용권으로 돌아가요'],
]
export function loginReason(returnUrl: string | null | undefined): string | null {
  return LOGIN_REASONS.find(([re]) => re.test(returnUrl || ''))?.[1] ?? null
}

/** 💗 2026-12-25 찜·담기를 누르고 왔을 때. 로그인하면 정말로 그렇게 된다(`utils/after-login`). */
export function loginIntentReason(intent: string | null | undefined): string | null {
  return intent === 'wish' ? '로그인하면 바로 찜해 둘게요' : intent === 'pin' ? '로그인하면 유어샵에 바로 담아요' : null
}

/** 로그인하면 입점 신청으로 돌아가는 길인가. 서버 첫 화면과 `LoginPage` 가 같은 함수로 정한다(다르면 문구가 바뀌어 보인다). */
export function isStoreLogin(returnUrl: string | null | undefined): boolean {
  return /^\/store\/new(?:[/?#]|$)/.test(returnUrl || '')
}
