/** 🧬 주입: 새로 연 가게 수집 (2026-12-23 대표 "응 모두 해줘"). */
const T = 'src/tests/unit/openings-collect-2026-12-23.test.ts', F = 'src/features/marketing/api/openings-collect.ts'
export default [
  { name: '개업수집: 조건이 무시돼도 저장한다', file: F, find: 'if (rows.length && rows.every((r) => inRange(r, from, before)))', replace: 'if (rows.length)', test: T, why: '늘 목록 앞부분만 받는 사고가 그대로 돌아온다.' },
  { name: '개업수집: 받은 날짜를 대조하지 않는다', file: F, find: 'if (r.rows.some((x) => !inRange(x, day, before)))', replace: 'if (false)', test: T, why: '조건이 무시된 응답이 그대로 쌓인다.' },
  { name: '개업수집: 실패한 날을 받은 것으로 친다', file: F, find: '    if (finished) { state.seen[day] = today;', replace: '    if (true) { state.seen[day] = today;', test: T, why: '그날 개업이 영영 빠진다.' },
  { name: '개업수집: 첫 쪽만 받는다', file: F, find: '        if (r.count < PAGE) break', replace: '        break', test: T, why: '하루 100곳을 넘으면 뒤 지역이 잘린다.' },
  { name: '개업수집: 등록부에서 빠진다', file: 'src/worker-ads/lane-alarm-runners.ts', find: "  'collect-openings': {", replace: "  'collect-openings-off': {", test: T, why: '코드만 있고 아무도 안 부른다.' },
  { name: '개업수집: 상태 칸에 원문이 나간다', file: 'src/features/marketing/api/area-report-public.routes.ts', find: "if (!kind) return { state: 'error', at }", replace: 'if (!kind) return { state: err, at }', test: T, why: '공개 주소라 정부 서버 답이나 내부 오류 글이 그대로 샌다.' },
  { name: '개업수집: 한 번 못 받으면 다시 안 묻는다', file: F, find: 'badDays++; state.at = undefined; finished = false; break', replace: 'error = lastBad; finished = false; break', test: T, why: '정부 서버 무응답 한 번에 그 회차가 통째로 끝난다(2026-12-23 라이브 522).' },
]
