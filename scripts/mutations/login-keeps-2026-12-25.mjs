/** 2026-12-25 — 로그인해도 하던 일과 소개 링크가 남는다 */
const T = 'src/tests/unit/login-keeps-2026-12-25.test.tsx'
const K = 'src/utils/login-keep.ts'
export default [
  { name: '🧳 로그인 너머 — 소개 링크 시각이 지워진다', file: K, find: ", 'affiliate_ref_at',", replace: ',', test: T, why: '24시간 규칙이 옛 링크로 읽고 버려 소개비가 안 잡힌다(라이브 실측).' },
  { name: '🧳 로그인 너머 — 다른 사람에게 앞사람 요청서가 보인다', file: K, find: 'return samePerson && (MINE', replace: 'return (MINE', test: T, why: '요청서에는 주소가 있다.' },
  { name: '🧳 로그인 너머 — 쓰던 요청서가 지워진다', file: K, find: "const MINE_PREFIX = ['ur_life_draft_v1:']", replace: "const MINE_PREFIX = ['x:']", test: T, why: '다 쓰고 로그인하면 처음부터 다시 쓴다.' },
  { name: '🧳 로그인 너머 — 매장 영입인이 지워진다', file: 'src/utils/auth-callback-bootstrap.ts', find: 'for (const [k, v] of keep) if (v !== null)', replace: 'for (const [k, v] of keep) if (false)', test: T, why: '데려온 사람이 기록되지 않는다.' },
  { name: '🧳 로그인 너머 — 누른 하트를 잊는다', file: 'src/components/deal/WishlistHeart.tsx', find: "        e.stopPropagation()\n        navigate(loginThen('wish', productId))", replace: "        e.stopPropagation()\n        navigate('/login')", test: T, why: '로그인하고 와도 하트가 비어 있다.' },
  { name: '🧳 로그인 너머 — 이미 한 찜을 꺼 버린다', file: 'src/utils/after-login-run.ts', find: "api.post('/api/wishlists', { productId: job.id })", replace: "api.post('/api/wishlists/toggle', { product_id: job.id })", test: T, why: '토글은 켜져 있으면 끈다.' },
]
