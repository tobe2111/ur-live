/** 📨 소개비 협업 알림톡 (2026-12-22) — 주입 매니페스트. 가드: src/tests/unit/deal-alimtalk-2026-12-22.test.ts */
const TEST = 'src/tests/unit/deal-alimtalk-2026-12-22.test.ts'
const M = 'src/features/group-buy/api/marketing/'

export default [
  {
    name: '[소개비 알림톡] 단계가 바뀌어도 카톡이 안 나간다',
    file: `${M}deal-notify.ts`,
    find: '    await later(c, sendDealAlimtalk(c.env, event, d))\n',
    replace: '',
    test: TEST,
    why: '앱을 안 여는 사장님은 신청이 온 줄 모른다.',
  },
  {
    name: "[소개비 알림톡] '승인 필요' 코드를 신청자가 스스로 수락한다",
    file: `${M}collab-codes.ts`,
    find: "AND proposed_by = 'seller'",
    replace: "AND proposed_by IN ('seller','code')",
    test: TEST,
    why: '매장이 승인하지 않은 소개비가 매장 돈에서 나간다.',
  },
  {
    name: '[소개비 알림톡] 매장이 코드 신청을 수락할 수 없다',
    file: 'src/features/group-buy/api/marketing.routes.ts',
    find: "proposed_by IN ('influencer', 'code')",
    replace: "proposed_by = 'influencer'",
    test: TEST,
    why: "'승인 필요' 코드로 들어온 신청이 영원히 대기로 남는다.",
  },
  {
    name: '[소개비 알림톡] 등록한 글과 보내는 글이 달라진다',
    file: `${M}deal-alimtalk.ts`,
    find: '[신청 확인하기]에서 답해 주세요.`',
    replace: '[신청 확인하기]에서 답해주세요.`',
    test: TEST,
    why: '카카오는 글자 하나만 달라도 거절한다. 우리 쪽엔 에러가 거의 안 남는다.',
  },
  {
    name: '[무상 체험 알림톡] 매장 유선 번호로 보내려다 못 보낸다',
    file: 'src/features/seeding/api/seeding-notify.ts',
    find: '  if (owner) return owner\n',
    replace: '',
    test: TEST,
    why: '매장 대표번호는 유선이라 알림톡이 조용히 건너뛰어진다.',
  },
]
