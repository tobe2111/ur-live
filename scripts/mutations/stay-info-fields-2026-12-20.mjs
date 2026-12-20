/**
 * 🏨 숙소 정보 칸 · 펜션형 취소 정책 (2026-12-20 플레이가비) — 주입 매니페스트.
 * 가드: src/tests/unit/stay-info-fields-2026-12-20.test.ts
 */
const TEST = 'src/tests/unit/stay-info-fields-2026-12-20.test.ts'

export default [
  {
    name: '[숙소 정보] 수정 화면에서 입력칸이 다시 빠진다',
    file: 'src/pages/seller-product-edit/StayManagePanel.tsx',
    find: '      <StayDetailsFields value={f} onChange={(p) => setF({ ...f, ...p })} />\n',
    replace: '',
    test: TEST,
    why: '서버는 받는데 화면에 칸이 없어 소개·시설·취소 정책·지도가 등록 때 값으로 굳는다(2026-12-20).',
  },
  {
    name: '[취소 정책] 펜션형을 시각 차로 센다(KST 새벽에 하루 어긋남)',
    file: 'src/features/group-buy/api/stay-cancel-amount.ts',
    find: '    const todayKst = Math.floor((now + 9 * 3600000) / 86400000)',
    replace: '    const todayKst = Math.floor(now / 86400000)',
    test: TEST,
    why: '새벽에 취소하면 하루 더 이른 것으로 계산돼 환불율이 한 단계 높게 나간다.',
  },
  {
    name: '[취소 정책] 펜션형 분기가 빠져 환불 0',
    file: 'src/features/group-buy/api/stay-cancel-amount.ts',
    find: "  if (policy === 'pension') {",
    replace: "  if (policy === 'pension_off') {",
    test: TEST,
    why: '화면엔 21일 전 100% 라고 보이는데 실제 취소는 0원 환불.',
  },
  {
    name: '[숙소 대리 입력] 요금 입력이 막은 날을 풀어 버린다',
    file: 'src/features/admin/api/admin-stays/stay-edit.ts',
    find: 'DO UPDATE SET price_override = excluded.price_override`',
    replace: 'DO UPDATE SET price_override = excluded.price_override, is_blocked = 0`',
    test: TEST,
    why: '에어비앤비 예약으로 막아 둔 날이 다시 열려 이중 예약.',
  },
]
