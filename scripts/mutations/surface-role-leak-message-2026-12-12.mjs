/**
 * 🧬 주입 — check-surface-role-leak 의 원인 구분 메시지(2026-12-12). 가드: src/tests/unit/surface-role-leak-message-2026-12-12.test.ts
 */
const T = 'src/tests/unit/surface-role-leak-message-2026-12-12.test.ts'
export default [
  {
    name: 'surface-role-leak — 빌드 안 한 로컬을 다시 "고장" 으로 빨갛게 말한다',
    file: 'scripts/check-surface-role-leak.mjs',
    find: '  process.exit(0)\n}\n\nlet map',
    replace: '  process.exit(1)\n}\n\nlet map',
    test: T,
    why: '빌드 산출물이 없는 것은 판정 불가지 위반이 아니다 — 늘 빨간 검사는 진짜 빨강을 묻는다.',
  },
  {
    name: 'surface-role-leak — 빈 맵 한 줄(`= {}`)을 다시 "형식이 바뀌었다" 로 읽는다',
    file: 'scripts/check-surface-role-leak.mjs',
    find: "    else if (ch === '}' && --depth === 0) { end = i; break }",
    replace: "    else if (ch === '}' && --depth === 0 && src.slice(i - 1, i) !== '{') { end = i; break }",
    test: T,
    why: '워커만 빌드한 산출물은 빈 맵 한 줄이다 — 파서 오류로 보고하면 원인을 거꾸로 가리킨다.',
  },
]
