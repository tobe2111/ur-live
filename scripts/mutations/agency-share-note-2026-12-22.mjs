const T = 'src/tests/unit/agency-share-2026-10-24.test.ts'
export default [
  {
    name: '[에이전시 수수료 안내] 스위치와 상관없이 "직접 보내세요" 로 돌아간다',
    file: 'src/pages/seller-operators/AgencyShareEditor.tsx',
    find: "payoutOn ? AGENCY_SHARE_NOTE_PAID : AGENCY_SHARE_NOTE",
    replace: 'AGENCY_SHARE_NOTE',
    test: T,
    why: '유어딜이 정산에서 이미 떼는데 직접 보내라고 안내한다 — 사장님이 두 번 낸다.',
  },
  {
    name: '[에이전시 수수료 안내] 에이전시 문구가 스위치를 거꾸로 읽는다',
    file: 'src/shared/agency-share-note.ts',
    find: 'return payoutOn === false ?',
    replace: 'return payoutOn === true ?',
    test: T,
    why: '에이전시 정산 화면과 판매 내역이 서로 다른 말을 한다.',
  },
]
