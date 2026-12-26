/** 🧭 헷갈리던 여섯 곳 + 판매 알림 (2026-12-26) */
const TEST = 'src/tests/unit/confusing-six-2026-12-26.test.tsx'
export default [
  { name: '[여섯 곳] 판매 알림이 무엇이 팔렸는지 대신 같은 제목을 늘어놓는다', file: 'src/pages/owner-kit/SalesNotifPage.tsx', find: 'title: n.sale ? n.sale.name : n.title', replace: 'title: n.title', test: TEST, why: '스물여덟 줄이 전부 "이용권이 팔렸어요" 다.' },
  { name: '[여섯 곳] 열어 봐도 새 알림 숫자가 안 줄어든다', file: 'src/pages/owner-kit/SalesNotifPage.tsx', find: '    onSeen()\n', replace: '    void onSeen\n', test: TEST, why: "'모두 읽음' 버튼을 뺐으니 여는 것이 읽은 것이어야 한다." },
  { name: '[여섯 곳] 정산 실패 줄에서 계좌로 갈 길이 없다', file: 'src/pages/user-profile/seller-section/PayoutSheet.tsx', find: "{p.status === 'failed' && onFixBank && (", replace: "{p.status === 'never' && onFixBank && (", test: TEST, why: '입금 실패라고만 말하고 무엇을 해야 하는지 말하지 않는다.' },
  { name: '[여섯 곳] 남의 소개비를 마이에 띄운다', file: 'src/features/seller/api/my-intro-summary.ts', find: "WHERE influencer_id = ?1 AND status = 'proposed' AND proposed_by = 'seller'", replace: "WHERE status = 'proposed' AND proposed_by = 'seller'", test: TEST, why: '다른 사람에게 간 제안이 새 제안으로 보인다.' },
  { name: '[여섯 곳] 소개해 본 적 없는 사람에게도 소개비 줄을 세운다', file: 'src/features/seller/api/my-intro-summary.ts', find: 'Number(r.earned) > 0)) return null', replace: 'Number(r.earned) >= 0)) return null', test: TEST, why: '손님 대부분에게 뜻 모를 0원 줄이 생긴다.' },
]
