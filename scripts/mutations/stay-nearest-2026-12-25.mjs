/** 🧬 주입: 고른 날이 모두 찼을 때 가까운 빈 날 (2026-12-25) */
const test = 'src/tests/unit/stay-nearest-2026-12-25.test.tsx'
const server = 'src/tests/unit/stay-nearest-server-2026-12-25.test.ts'
export default [
  { name: '[가까운빈날] 고른 날이 찼는데 빈 목록으로 끝난다', file: 'src/features/group-buy/api/stays-public.routes.ts',
    find: 'if (dated && !rows.results?.length) {', replace: 'if (false as boolean) {', test: server, why: '서버가 첫 화면을 못 그리고 손님은 막다른 화면을 본다.' },
  { name: '[가까운빈날] 추가 인원 요금을 빼고 말한다', file: 'src/features/group-buy/api/stay-nights.ts',
    find: 'const total = hit.total + Math.max(0, guests - r.base_guests)', replace: 'const total = hit.total + 0 * Math.max(0, guests - r.base_guests)', test: server, why: '목록 값과 상세 값이 다르다.' },
  { name: '[가까운빈날] 카드가 찬 날짜로 연다', file: 'src/worker/utils/stays-first-screen.ts',
    find: 'row.checkIn ?? checkIn,', replace: 'checkIn,', test, why: '빈 날이라더니 눌러 보면 만실이다.' },
  { name: '[가까운빈날] 지난 밤을 판다', file: 'src/features/group-buy/api/stay-nights.ts',
    find: 'calRow?.is_blocked || ds < firstDay ? 0', replace: 'calRow?.is_blocked ? 0', test: server, why: '마감된 오늘 밤을 권한다.' },
]
