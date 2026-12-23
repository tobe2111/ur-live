const test = 'src/tests/unit/dead-destination-2026-12-24.test.tsx'
export default [
  {
    name: '[없는 화면] 송금 알림이 없는 주소를 가리킨다',
    file: 'src/worker/utils/payout-sent-notify.ts',
    find: "'/seller/settlements')",
    replace: "'/seller/payout-list')",
    test,
    why: '"정산금을 보냈어요" 를 누른 사장님이 정산이 아니라 엉뚱한 화면을 본다.',
  },
  {
    name: '[없는 화면] 창 안의 모르는 셀러 주소를 밖으로 넘긴다',
    file: 'src/pages/user-profile/seller-section/ToolPageSheet.tsx',
    find: '<Route path="/seller/*" element={<CloseOnHome onClose={onClose} />} />',
    replace: '<Route path="/seller/*" element={<Escape onLeave={onLeave} />} />',
    test,
    why: '밖이 다시 이 창으로 돌려보내 새로고침이 되풀이된다.',
  },
]
