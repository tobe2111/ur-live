/** 🧬 주입 — 라이브 점검에서 찾은 것들 (2026-12-24) */
const T = 'src/tests/unit/screens-polish-2026-12-24.test.tsx'
export default [
  { name: '화면다듬기 — 유어쇼츠 제목 줄이 투명해진다', file: 'src/pages/UrShortsBrowsePage.tsx', find: 'bg-[var(--bg)] px-2 py-2', replace: 'bg-[var(--bg)]/95 px-2 py-2', test: T, why: '내리면 제목이 영상과 겹쳐 안 읽힌다.' },
  { name: '화면다듬기 — 찬 날에 빈 날을 안 알려 준다', file: 'src/pages/stay-detail/StayInfoSections.tsx', find: 'nextOpen && onNextOpen ? () => onNextOpen(nextOpen.checkIn) : null', replace: 'null', test: T, why: '손님이 달력을 하루씩 눌러 찾아야 한다.' },
  { name: '화면다듬기 — 인원 초과를 만실로 말한다', file: 'src/pages/StayDetailPage.tsx', find: 'rooms.length > 0 && !rooms.some((r) => r.available)\n', replace: 'rooms.length > 0 && !rooms.some((r) => r.available && guests <= r.max_guests)\n', test: T, why: '날짜를 옮겨도 안 풀리는데 옮기라고 한다.' },
  { name: '화면다듬기 — 로그인 이유가 서버와 앱에서 갈린다', file: 'src/worker/utils/login-first-screen.ts', find: 'loginReason(returnUrl) || ', replace: '', test: T, why: '문구가 바뀌어 보인다.' },
  { name: '화면다듬기 — 찬 날에 가격 자리가 접혀 밀린다', file: 'src/pages/StayDetailPage.tsx', find: 'soldOutNote={soldOut ?', replace: 'soldOutNote={false ?', test: T, why: '라이브 CLS 0.031 (2026-12-24).' },
]
