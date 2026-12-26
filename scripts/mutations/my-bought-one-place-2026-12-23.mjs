/** 🧬 주입 — 산 것은 '마이 딜' 한 구역 (2026-12-23). 가드: src/tests/unit/my-bought-one-place-2026-12-23.test.tsx */
const TEST = 'src/tests/unit/my-bought-one-place-2026-12-23.test.tsx'
export default [
  {
    name: '산것한곳 — 숫자 줄이 목록 끝으로 밀린다',
    file: 'src/pages/user-profile/ShoppingGroup.tsx',
    find: '        {head}\n',
    replace: '',
    test: TEST,
    why: '폰에서 내 딜·내 이용권으로 가는 길이 마이에서 사라진다.',
  },
  {
    name: "산것한곳 — 산 이용권 이름이 다시 '이용권'",
    file: 'src/pages/user-profile/MyStats.tsx',
    find: "WALLET_ROW_LABEL, '/my-vouchers'",
    replace: "'이용권', '/my-vouchers'",
    test: TEST,
    why: "사장님 화면에서 산 것과 '이용권 등록·관리' 가 같은 낱말이 된다.",
  },
  {
    name: '산것한곳 — 기다리는 주문이 회색으로 묻힌다',
    file: 'src/pages/user-profile/list-grammar.tsx',
    find: "accent ? 'font-medium text-brand-text' : 'text-gray-500 dark:text-gray-400'",
    replace: "accent ? 'text-gray-500 dark:text-gray-400' : 'text-gray-500 dark:text-gray-400'",
    test: TEST,
    why: "떠 있던 '주문 확인' 카드를 없앤 근거가 이 줄이다. 눈에 안 띄면 새 주문을 놓친다.",
  },
  {
    name: '산것한곳 — 곧 끝나는 이용권을 말하지 않는다',
    file: 'src/pages/user-profile/MyStats.tsx',
    find: "voucherSoon === 0 ? '오늘까지' :",
    replace: "voucherSoon === 0 ? undefined :",
    test: TEST,
    why: '산 이용권을 못 쓰고 날리는 건 대개 있는 줄 몰라서다. 마이가 조용하면 지갑을 열기 전엔 모른다.',
  },
  {
    name: '산것한곳 — 테마를 바꿔도 파란 칸이 제자리다',
    file: 'src/components/settings/ThemeToggleSection.tsx',
    find: 'translateX(${at * 100}%)',
    replace: 'translateX(0%)',
    test: TEST,
    why: '고른 것과 파란 칸이 어긋나 무엇이 켜졌는지 거꾸로 읽힌다.',
  },
]
