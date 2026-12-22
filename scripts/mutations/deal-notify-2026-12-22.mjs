/** 🔔 소개비 협업 알림 (2026-12-22) — 주입 매니페스트. 가드: src/tests/unit/deal-notify-2026-12-22.test.ts */
const TEST = 'src/tests/unit/deal-notify-2026-12-22.test.ts'

export default [
  {
    name: "[소개비 알림] 매장이 제안해도 소개자가 모른다",
    file: 'src/features/group-buy/api/marketing.routes.ts',
    find: "  await notifyDeal(c.env.DB, 'seller_proposed', { sellerId, influencerId })\n",
    replace: '',
    test: TEST,
    why: '소개비 요청에 매장이 답해도 소개자는 화면을 우연히 열어야 안다.',
  },
  {
    name: "[소개비 알림] 소개자가 제안해도 매장이 모른다",
    file: 'src/features/group-buy/api/marketing.routes.ts',
    find: "  await notifyDeal(c.env.DB, 'influencer_proposed', { sellerId, influencerId: userId })\n",
    replace: '',
    test: TEST,
    why: '매장이 답하지 않아 협업이 시작되지 않는다.',
  },
  {
    name: "[소개비 알림] 수락해도 상대가 모른다",
    file: 'src/features/group-buy/api/marketing/collab-codes.ts',
    find: "    await notifyDeal(c.env.DB, newStatus === 'active' ? 'influencer_accepted' : 'influencer_rejected', dealId)\n",
    replace: '',
    test: TEST,
    why: '매장이 언제부터 소개비가 나가는지 모른다.',
  },
  {
    name: "[소개비 알림] 같은 제안을 누를 때마다 알림이 쌓인다",
    file: 'src/features/group-buy/api/marketing/deal-notify.ts',
    find: "    if (dup) return\n",
    replace: '',
    test: TEST,
    why: '매장이 저장을 여러 번 누르면 소개자 알림함이 도배된다.',
  },
]
