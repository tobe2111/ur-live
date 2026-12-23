/**
 * 🖥️ PC 홈 첫 화면 **클래스 SSOT** (2026-11-09 처음 · 2026-12-24 대표 "시안 1로 하고" 로 새로 짬).
 *
 * 워커(`worker/utils/pc-home-first-screen.ts`)와 화면(`pages/pc-home/PcHomeFinder.tsx` · `PcHomePage.tsx`)이 **같은 상수**로
 * 같은 상자를 그린다. 한 토큰이라도 갈리면 앱이 켜질 때 그 자리가 튄다(시험이 컴포넌트를 렌더해 대조한다).
 *
 * 그리는 것: [상단 네비] + [지역 그림 + 찾기 판 + 종류 다섯] + [첫 어드민 섹션 한 줄]. 그 아래는 로더.
 * 그림과 찾기 판은 받을 자료가 없어 **언제나** 그릴 수 있다(종전 배너는 시드가 있어야 했다).
 */
import { PC_TOPNAV_FRAME } from './pc-topnav-frame'

export const PC_HOME_FS = {
  /** `DesktopTopNav` 헤더(홈): 1행 68px + 경계선 + 카테고리 행 44px. 글리프는 안 그린다(두 벌이 갈리는 클래스). */
  topnav: PC_TOPNAV_FRAME.outer,
  topnavRow1: PC_TOPNAV_FRAME.row1,
  topnavRow2: PC_TOPNAV_FRAME.row2,
  /** `PcHomePage` 루트·컨테이너 */
  field: 'ur-home-flat bg-white dark:bg-warm min-h-[100dvh]',
  /** 그림 아래 본문 — 구획 사이는 48px 하나로만 띄운다(판·그림자 없음). */
  container: 'max-w-[1440px] mx-auto px-5 lg:px-8 pb-10 flex flex-col gap-12',
  /** 맨 위 — 고른 지역 그림(440) 위에 찾기 판이 얹히고 아래로 72px 걸친다. 높이를 못 박아 앱이 켜질 때 안 밀린다. */
  top: 'relative h-[512px]',
  scene: 'absolute inset-x-0 top-0 h-[440px] overflow-hidden bg-gray-100 dark:bg-surface',
  sceneImg: 'w-full h-full object-cover object-bottom',
  topInner: 'relative h-full max-w-[1440px] mx-auto px-5 lg:px-8',
  finder: 'absolute z-30 inset-x-5 lg:inset-x-8 top-[304px] rounded-[24px] bg-surface shadow-lift pt-8',
  finderTitle: 'px-5 lg:px-8 text-[40px] font-bold leading-[48px] tracking-[-.04em] text-gray-900 dark:text-white truncate',
  finderSub: 'mt-2 px-5 lg:px-8 text-[16px] leading-6 text-gray-500 dark:text-gray-400',
  finderRow: 'h-24 flex items-center pr-5',
  finderCell: 'flex-1 min-w-0 px-5 lg:px-8 border-r border-rule',
  finderCellLast: 'flex-1 min-w-0 px-5 lg:px-8',
  finderLabel: 'block text-[13px] text-gray-500 dark:text-gray-400',
  finderValue: 'text-[16px] font-medium text-gray-900 dark:text-white truncate',
  finderBtn: 'shrink-0 h-14 px-8 rounded-xl bg-brand text-[16px] font-bold text-white',
  /** 종류 다섯. */
  cats: 'grid grid-cols-5 pt-8',
  cat: 'flex items-center justify-center gap-3 h-12 rounded-xl text-[16px] font-medium text-gray-900 dark:text-white hover:underline',
} as const

/**
 * 🖥️ 2026-11-12 대표 *"아직 느리네"*(PC 홈 캡처 — 배너 아래가 회색 자리표시) — 서버가 **첫 어드민 섹션 한 줄**까지 그린다.
 *   화면(`HomeSections` rail · `SectionRail`)과 **글자 그대로** 같은 클래스여야 마운트 때 안 튄다(시험이 두 소스를 대조한다).
 */
export const PC_SECTION_CLS = {
  panel: 'ur-home-panel',
  head: 'flex items-end justify-between gap-3 mb-5',
  headText: 'min-w-0',
  title: 'text-[24px] font-semibold tracking-[-.02em] text-gray-900 dark:text-white',
  sub: 'mt-1 text-[13px] text-gray-500 dark:text-gray-400',
  more: 'shrink-0 text-[13px] text-gray-500 dark:text-gray-400 hover:underline underline-offset-4 whitespace-nowrap',
  railWrap: 'relative',
  rail: 'flex gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth overscroll-x-contain scrollbar-hide [&>*]:snap-start [&>*]:shrink-0 [&>*]:w-[calc((100%-48px)/4)]',
} as const
/** 서버가 그리는 첫 섹션 카드 수 상한 — 줄은 4장이 보이고 나머지는 옆으로 넘긴다(화면은 전부 그린다 · 넘친 카드는 높이에 영향 없음). */
export const PC_SECTION_MAX_CARDS = 12

/** 찾기 창·종류 줄 문구 — 서버와 화면이 같은 글자를 쓴다. */
export const PC_FINDER_COPY = {
  sub: '동네 가게 이용권을 할인가에 사고 바로 써요',
  region: '지역', cat: '종류', price: '가격', anyPrice: '상관없어요', submit: '이용권 찾기',
} as const
export const PC_HOME_CATS = [
  { key: 'meal', label: '식사', to: '/?category=meal_voucher' },
  { key: 'beauty', label: '미용', to: '/?category=beauty_voucher' },
  { key: 'stay', label: '숙소', to: '/?category=stay_voucher' },
  { key: 'etc', label: '기타', to: '/?category=etc_voucher' },
  { key: 'gift', label: '교환권', to: '/vouchers' },
] as const
/** 찾기 판 제목 — 지역 그림의 이름을 그대로 쓴다. '전국' 이면 지역을 말하지 않는다. */
export function pcFinderTitle(sceneLabel: string | null | undefined): string {
  return sceneLabel && sceneLabel !== '전국' ? `${sceneLabel}에서 오늘 어디 갈까요?` : '오늘 어디 갈까요?'
}
