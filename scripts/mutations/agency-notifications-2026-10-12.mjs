/**
 * 🔔 에이전시 콘솔 판매 알림 (2026-10-12) — 주입 매니페스트.
 * 가드: src/tests/unit/agency-notifications-2026-10-12.test.tsx
 */
const TEST = 'src/tests/unit/agency-notifications-2026-10-12.test.tsx'
const SRV = 'src/features/agency-console/api/agency-store-notifications.ts'
const PANEL = 'src/pages/agency-console/AgencyStoresPanel.tsx'

export default [
  {
    name: '[콘솔알림] 맡김 요청 단계 매장 알림까지 보인다',
    // ⚡ 2026-11-04 — 판매 기록은 목록이 아니라 같은 판정의 하위 질의(activeStoreScopeSql)로 매장을 고른다 → 거기가 지킬 곳.
    file: 'src/features/agency-console/api/agency-schema.ts',
    find: "WHERE l.agency_id = ? AND l.status = 'active' AND ${staffStoreAccessSql('me', 'l.seller_id')}",
    replace: "WHERE l.agency_id = ? AND l.status IN ('active','pending') AND ${staffStoreAccessSql('me', 'l.seller_id')}",
    test: TEST,
    why: '수락 전 매장은 아직 우리 매장이 아니다 — 사장님 알림을 에이전시가 먼저 본다.',
  },
  {
    name: '[콘솔알림] 직원 배정을 안 본다 (배정 밖 매장 알림이 보인다)',
    file: 'src/features/agency-console/api/agency-schema.ts',
    find: "WHERE l.agency_id = ? AND l.status = 'active' AND ${staffStoreAccessSql('me', 'l.seller_id')}",
    replace: "WHERE l.agency_id = ? AND l.status = 'active'",
    test: TEST,
    why: '관리자가 고른 매장만 맡긴 직원이 다른 매장의 주문·정산 알림을 본다.',
  },
  {
    name: '[콘솔알림] 판매 알림이 매장 범위를 안 본다',
    file: 'src/features/agency-console/api/channel-sales.ts',
    find: "      WHERE p.seller_id IN (${scope ? scope.sql : ids.map(() => '?').join(',')}) AND COALESCE(v.is_experience, 0) = 0",
    replace: "      WHERE (1 = 1 OR p.seller_id IN (${scope ? scope.sql : ids.map(() => '?').join(',')})) AND COALESCE(v.is_experience, 0) = 0",
    test: TEST,
    why: '배정 안 된 매장(같은 에이전시라도 이 직원 담당 밖)의 판매가 알림으로 샌다.',
  },
  {
    name: '[콘솔알림] 새 판매가 와도 줄이 말하지 않는다',
    file: PANEL,
    find: '  if (unread > 0) return `새 판매 ',
    replace: '  if (unread < 0) return `새 판매 ',
    test: TEST,
    why: '대시보드 껍데기를 지운 뒤 에이전시 직원이 새 판매를 아는 유일한 자리다.',
  },
  {
    name: '[콘솔알림] 열어도 읽은 것이 되지 않는다',
    file: PANEL,
    find: "    if (unread > 0) void agencyRequest('/notifications/read'",
    replace: "    if (unread < 0) void agencyRequest('/notifications/read'",
    test: TEST,
    why: '다 봤는데 "새 판매" 가 영영 안 사라진다.',
  },
  {
    name: '[콘솔알림] 새 판매에 점이 안 붙는다',
    file: 'src/pages/agency-console/AgencySalesBlock.tsx',
    find: 'it.soldAt > firstSeen.current',
    replace: 'it.soldAt < firstSeen.current',
    test: TEST,
    why: '"새 판매 3" 을 눌렀는데 어느 셋인지 알 수 없다.',
  },
]
