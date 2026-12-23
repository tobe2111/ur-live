const TEST = 'src/tests/unit/stay-five-2026-12-23.test.tsx'
export default [
  { name: '[숙소다섯] 현장 요금 줄을 못 찾는다', file: 'src/pages/stay-detail/stay-guide.ts',
    find: 'if (line && ONSITE.test(line) &&', replace: 'if (line && !ONSITE.test(line) &&', test: TEST, why: '예약한 뒤 현장에서 처음 듣는 돈이 된다.' },
  { name: '[숙소다섯] 찬 날을 빈 날로 권한다', file: 'src/pages/stays/StaysNextOpen.tsx',
    find: 'if (!x?.available || !x.price) ok = false', replace: 'if (!x?.price) ok = false', test: TEST, why: '권한 날짜로 들어가면 예약이 안 된다.' },
  { name: '[숙소다섯] 숙소가 여럿인데 목록을 숨긴다', file: 'src/shared/stays-list.ts',
    find: 'items.length === 1 && Number(items[0].bookable) === 1', replace: 'items.length >= 1 && Number(items[0].bookable) === 1', test: TEST, why: '입점 숙소가 늘면 나머지가 안 보인다.' },
  { name: '[숙소다섯] 반려견 정보가 요청에서 빠진다', file: 'src/pages/stay-detail/stay-guide.ts',
    find: 'return [pet, request.trim()]', replace: 'return [request.trim()]', test: TEST, why: '손님은 적었는데 사장님은 못 받는다.' },
]
