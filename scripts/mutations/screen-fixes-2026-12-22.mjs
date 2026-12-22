/** 🧬 주입: 라이브 점검에서 고친 화면 다섯 (2026-12-22 대표 "응 모두 고쳐서 배포하고"). */
const T = 'src/tests/unit/screen-fixes-2026-12-22.test.tsx'
export default [
  { name: '화면정리: 하트에 relative 를 늘 붙인다', file: 'src/components/deal/WishlistHeart.tsx', find: ".test(className) ? '' : 'relative '", replace: ".test(className) ? 'relative ' : 'relative '", test: T, why: '하트가 카드 왼쪽 밖으로 나가고 오픈 예정 글씨를 가린다.' },
  { name: '화면정리: 예약되는 숙소 줄도 세 곳을 요구한다', file: 'src/shared/stays-list.ts', find: 'r.key === BOOKABLE_ROW ? 1 : MIN_PER_ROW', replace: 'MIN_PER_ROW', test: T, why: '실제로 예약되는 숙소가 다시 견본 아래로 내려간다.' },
  { name: '화면정리: 숙소 줄이 다시 16px 밀린다', file: 'src/shared/stays-list.ts', find: 'scroll-px-4 lg:scroll-px-0 ', replace: '', test: T, why: '사진과 제목의 시작선이 어긋난다.' },
  { name: '화면정리: 숙소 검색이 최신순만 본다', file: 'src/features/group-buy/api/stays-public.routes.ts', find: 'ORDER BY bookable DESC, p.created_at DESC', replace: 'ORDER BY p.created_at DESC', test: T, why: '새로 넣은 견본이 입점 숙소보다 위에 온다.' },
  { name: '화면정리: 빈 가게가 담은 이용권을 가린다', file: 'src/worker/routes/curator.routes.ts', find: 'const showPins = pins.length > 0 &&', replace: 'const showPins = false &&', test: T, why: '담아 둔 이용권이 있는데 유어샵이 비어 보인다.' },
  { name: '화면정리: 입점하러 온 사장님에게 손님 문구', file: 'src/shared/login-page.ts', find: "return /^\\/store\\/new(?:[/?#]|$)/.test(returnUrl || '')", replace: 'return false', test: T, why: '맞게 왔는지 알 수 없어 돌아간다.' },
]
