import { logError } from '../utils/logger'
import type { D1Database } from '@cloudflare/workers-types'

/**
 * ⏱️ **청소 daily 티어** — `scheduled-cleanup.ts` 의 GC 섹션 13개를 그대로 옮겨 왔다(2026-09-02).
 *
 * 전부 `created_at < now-N days` 류의 **인덱스 없는 전수 스캔 삭제**라 하루 한 번(04:20 KST 슬롯)이면
 * 충분하다. 본문은 byte-동일하고, 감싸던 `if (tiers.daily) { … }` 만 벗겼다 — 게이트는 호출부
 * (`scheduled-cleanup.ts` 의 `if (tiers.daily) await runDailyCleanup(…)`) 하나로 모였다.
 * 섹션 번호(8·9·9b·15~19·22·22b·🏁·23)는 원본 순서 그대로다.
 */
export async function runDailyCleanup(DB: D1Database, results: Record<string, number>): Promise<void> {
  // ── 8. 알림 정리: 90일 이상 된 알림 삭제 — LIMIT 10000으로 한 틱에 과부하 방지 ──
  try {
    await DB.prepare(`
      DELETE FROM user_notifications
      WHERE rowid IN (
        SELECT rowid FROM user_notifications
        WHERE created_at < datetime('now', '-90 days')
        LIMIT 10000
      )
    `).run();
    await DB.prepare(`
      DELETE FROM dashboard_notifications
      WHERE rowid IN (
        SELECT rowid FROM dashboard_notifications
        WHERE created_at < datetime('now', '-90 days')
        LIMIT 10000
      )
    `).run();
    // 🔔 2026-07-01: 레거시 notifications + agency_notifications 도 정리(이전엔 방치 → 무한 증가).
    //   소비자 벨이 notifications 를 UNION-read 하므로 user_notifications 와 동일 정책 적용.
    await DB.prepare(`
      DELETE FROM notifications
      WHERE rowid IN (
        SELECT rowid FROM notifications
        WHERE created_at < datetime('now', '-90 days')
        LIMIT 10000
      )
    `).run().catch(() => { /* table 없으면 skip */ });
    await DB.prepare(`
      DELETE FROM agency_notifications
      WHERE rowid IN (
        SELECT rowid FROM agency_notifications
        WHERE created_at < datetime('now', '-90 days')
        LIMIT 10000
      )
    `).run().catch(() => { /* table 없으면 skip */ });
  } catch (e) { logError('[Cron] notifications_cleanup error:', { error: String(e) }) }

  // ── 9. 만료된 리프레시 토큰 정리 ──
  try {
    await DB.prepare(`
      DELETE FROM refresh_tokens
      WHERE expires_at < datetime('now')
    `).run();
  } catch (e) { logError('[Cron] token_cleanup error:', { error: String(e) }) }

  // ── 9b. 만료된 idempotency 키 정리 (테이블이 존재할 때만) ──
  // idempotentWrite() 유틸리티가 저장하는 결과 캐시를 주기적으로 청소한다.
  // 테이블이 없는 환경(신규 배포)에서는 조용히 건너뛴다.
  try {
    await DB.prepare(
      "DELETE FROM idempotency_keys WHERE expires_at < datetime('now')"
    ).run();
  } catch { /* table may not exist yet — skip silently */ }

  // ── 15. csp_violations 정리: 30일 경과 (DoS 방어 + DB 부피 관리) ──
  // 🛡️ 2026-04-22: CSP 보고가 너무 많이 쌓이면 DB 비용 + 분석 노이즈
  try {
    await DB.prepare(`
      DELETE FROM csp_violations WHERE created_at < datetime('now', '-30 days')
    `).run();
  } catch { /* table may not exist */ }

  // ── 16. account_lockouts 정리: 만료된 잠금 기록 ──
  try {
    await DB.prepare(`
      DELETE FROM account_lockouts WHERE locked_until < datetime('now', '-7 days')
    `).run();
  } catch { /* table may not exist */ }

  // ── 16b. pin_click_logs 정리: 180일 경과 (유어샵 클릭 raw 로그) ──
  // 🔐 2026-06-15: 핀 클릭 분석은 최대 90일 range → 180일 보관이면 충분. 무한 적재 시 테이블 비대.
  //   집계값(product_pins.click_count)은 별도 보존이라 영향 없음. chunk LIMIT 으로 틱당 과부하 방지.
  try {
    await DB.prepare(`
      DELETE FROM pin_click_logs WHERE rowid IN (
        SELECT rowid FROM pin_click_logs WHERE created_at < datetime('now', '-180 days') LIMIT 5000
      )
    `).run();
  } catch { /* table may not exist */ }

  // ── 17. chat_messages 정리: 90일 경과 (live stream 종료 후 보관) ──
  // 라이브 종료 후 대량 채팅 누적 → 검색 부하. 라이브 다시보기에 필요한 90일만 보관.
  // chunked LIMIT 5000 — 한 틱에 과부하 방지.
  try {
    await DB.prepare(`
      DELETE FROM chat_messages
      WHERE rowid IN (
        SELECT rowid FROM chat_messages
        WHERE created_at < datetime('now', '-90 days')
          AND live_stream_id IN (
            SELECT id FROM live_streams WHERE status = 'ended' AND ended_at < datetime('now', '-90 days')
          )
        LIMIT 5000
      )
    `).run();
  } catch { /* table may not exist */ }

  // ── 18. rate_limit_attempts 정리: 24시간 이상 된 카운터 ──
  try {
    await DB.prepare(`
      DELETE FROM rate_limit_attempts WHERE window_start < (CAST(strftime('%s', 'now') AS INTEGER) - 86400)
    `).run();
  } catch { /* table may not exist */ }

  // ── 19. stripe_webhook_events 정리: 90일 경과 (idempotency 키, 더 이상 필요없음) ──
  try {
    await DB.prepare(`
      DELETE FROM stripe_webhook_events WHERE processed_at < datetime('now', '-90 days')
    `).run();
    // 🏁 2026-06-12 (인프라 감사): Toss webhook_events 도 90일 보존 — 기존엔 오타 테이블명만 정리.
    await DB.prepare(`
      DELETE FROM webhook_events WHERE created_at < datetime('now', '-90 days')
    `).run();
  } catch { /* table may not exist */ }

  // ── 22. 🛡️ 2026-04-28: consignment_partnerships pending 30일 자동 정리 ──
  //   양측 모두 응답 안 하면 자동 ended (cleanup)
  try {
    const { meta } = await DB.prepare(`
      UPDATE consignment_partnerships
      SET status = 'ended', ended_at = datetime('now'), updated_at = datetime('now')
      WHERE status = 'pending'
        AND created_at < datetime('now', '-30 days')
    `).run();
    results.consignment_pending_expired = meta.changes ?? 0;
  } catch { /* table may not exist */ }

  // ── 22b. 🛡️ 2026-05-30: 메인 공구 미달 자동환불 제거 (즉시판매 모델 확정) ──
  //   [모델 결정 — 사용자 명령] 메인 공구(group-buy.routes.ts)는 **즉시판매**다:
  //   참여 즉시 결제 + 교환권 발급되어, 목표 인원(group_buy_target)은 **마케팅 표시용(소셜프루프)**일 뿐
  //   환불 조건이 아니다. 따라서 목표 미달이어도 교환권은 유효하며 자동 환불하지 않는다.
  //   이전(2026-05-12~05-30)의 "미달 자동환불 cron"은 즉시판매 모델과 모순되어 제거했다.
  //
  //   ※ 개별 딜을 취소해야 할 땐 셀러 수동환불(group-buy-seller.routes.ts) /
  //     어드민 강제환불(group-buy-admin.routes.ts) 사용 — 둘 다 토스 카드환불 포함.
  //   ※ 보증금형(all-or-nothing) 자동환불이 필요한 **커뮤니티 공구**는 아래 22d 블록에서 별도 처리.
  //   ※ '미달성 시 자동환불' 마케팅(입점 랜딩)은 커뮤니티 공구 한정.

  // ── 🏁 2026-06-12 (전 플로우 감사 🟡): 탈퇴 30일 경과분 hard purge ──
  //   delete-account.service 가 "30일 후 파기" 를 고지하는데 cron 이 없어 deleted_accounts 에
  //   원본 email/kakao_id/이름이 무기한 보존됐음(개인정보 파기 의무). 복원 가능 기간이 지난 행 삭제.
  try {
    const { meta } = await DB.prepare(
      "DELETE FROM deleted_accounts WHERE reregister_available_at IS NOT NULL AND reregister_available_at < datetime('now')"
    ).run();
    if ((meta.changes ?? 0) > 0) results.deleted_accounts_purged = meta.changes;
  } catch { /* table 없으면 skip */ }

  // ── 23. 🛡️ 2026-04-28: consignment_settlements 자동 기록 (월간 윈도우) ──
  //   당월 1일 ~ 어제까지의 consignment 주문건을 분배 기록 (멱등).
  try {
    const { recordConsignmentSettlements } = await import('../../lib/consignment-settlement');
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const r = await recordConsignmentSettlements(DB, monthStart, yesterday);
    if (r.recorded > 0 || r.failed > 0) {
      results.consignment_settlements_recorded = r.recorded;
      if (r.failed > 0) results.consignment_settlements_failed = r.failed;
    }
  } catch (e) { logError('[Cron] consignment_settlements record error:', { error: String(e) }); }

  // ── 24. 🧺 2026-09-15: 이용권 장바구니 의사(gb_cart_intents) 청소 ──
  //   결제 시작 때 "무엇을 사는지"를 서버가 적어 두는 표다(복귀 URL 로 돌려받으면 바꿔치기가 통과한다).
  //   확정되면 consumed_at 이 찍히지만, **결제창에서 이탈한 행은 아무도 안 지운다** — 하루 지난 것을 턴다.
  //   ⚠️ 게이트(voucher_cart_enabled)가 꺼져 있으면 애초에 행이 안 생겨 no-op 이다. 켜기 전에 배선해 둔다.
  try {
    const { purgeStaleCartIntents } = await import('../../features/group-buy/api/cart-intent');
    const n = await purgeStaleCartIntents(DB);
    if (n > 0) results.cart_intents_purged = n;
  } catch (e) { logError('[Cron] cart_intents purge error:', { error: String(e) }); }

  // ── 25. 🏨 2026-10-14: 숙소 소개 문구 백필 — **치유가 도는 경로가 없었다** ──
  //   라이브 실측(Googlebot UA): 색인 대상 표본 79건 중 **74건(93%)**의 meta description 에 줄표가
  //   있었고, 숙소 49건은 `춘천의 호텔 — 접근성 좋은 호텔 — 깔끔한 룸 컨디션과 24시간 프런트.` 그대로다
  //   — 2026-08-31 **대표가 "AI 티" 로 직접 지적한 그 문장**이다. 고치는 코드는 그때 쓰였고
  //   2026-09-14 에 강화되고 시험까지 붙었는데, 호출처가 **어드민 재시드 POST 하나**뿐이라
  //   아무도 누르지 않아 한 번도 안 돌았다(실측 `/api/group-buy/stays/2732`: `description` 빈 문자열 ·
  //   `description_full` 옛 문장). ⇒ `demo-fcfs-renew` 가 적어 둔 그 교훈과 같은 자리다 —
  //   *"이미 만들어진 것들은 여기서 자가치유된다(일회성 SQL 대신 코드 경로)."*
  //
  //   🔒 **안전**: 대상이 `slug LIKE 'demo-stay-%'` + 줄표를 가진 행뿐이라 **관리자 수기 문구를 안 덮고**,
  //      새 문구엔 줄표가 없어 **두 번 돌려도 무해**하다(멱등성이 그 지문에서 나온다). 전부 fail-soft.
  //   🔢 횟수를 `results` 에 싣는다 — 안 실으면 "돌았는데 0건" 과 "안 돌았음" 을 구분할 수 없다
  //      (그 파일이 `amenityHealed` 에서 실제로 치른 교훈이다).
  try {
    const { healStayDescriptions } = await import('../../features/admin/api/admin-stays/heal-stay-descriptions');
    const { STAY_TYPE_DESC_LIST } = await import('../../shared/stay-property-type');
    const n = await healStayDescriptions(DB as never, STAY_TYPE_DESC_LIST);
    if (n > 0) results.stay_desc_healed = n;
  } catch (e) { logError('[Cron] stay_desc heal error:', { error: String(e) }); }
  // ── 26. 🏨 2026-10-31: 같은 숙소로 갈라진 데모 숙소를 한 상세로(대표 "휴가스테이 3개"). 근거 `dedupe-demo-stays.ts`.
  try {
    const { mergeDuplicateDemoStays } = await import('../../features/admin/api/admin-stays/dedupe-demo-stays');
    const n = await mergeDuplicateDemoStays(DB as never);
    if (n > 0) results.demo_stay_merged = n;
  } catch (e) { logError('[Cron] demo stay merge error:', { error: String(e) }); }
  // ── 26-1. 🏨 2026-12-23 예시 숙박권은 손님에게 안 보인다(배포 뒤 수리와 같은 함수, 멱등).
  try {
    const { hideDemoStays } = await import('../utils/hide-demo-stays');
    const n = await hideDemoStays(DB as never);
    if (n > 0) results.demo_stays_hidden = n;
  } catch (e) { logError('[Cron] demo stay hide error:', { error: String(e) }); }
  // ── 27. 🗑️ 2026-11-18 쌓이기만 하던 기록 표 보관 기간(대표 "1,2 모두 이상적으로") — 규칙·제외 사유 SSOT `utils/log-retention.ts`.
  try {
    const { purgeOldLogs } = await import('../utils/log-retention');
    await purgeOldLogs(DB as never, results);
  } catch (e) { logError('[Cron] log retention error:', { error: String(e) }); }
  // ── 28. 📊 2026-11-18 쿼리 플래너 통계 갱신 — 라이브 실측: `sqlite_stat1` 이 처음 만든 뒤 한 번도 안 바뀌어
  //   products=10행(실제 2,572)으로 기록돼 있었다. 그래서 목록 쿼리가 좋은 색인(`idx_products_deal_price` 등)을
  //   두고 활성 상품 94% 를 읽은 뒤 임시 정렬을 했다(하루 수백만 행). `0x10002` = 이 연결이 안 건드린 표도 본다
  //   (워커의 새 연결은 아무 표도 안 읽었으므로 플래그 없이는 아무 일도 안 한다). 통계가 낡은 표만 다시 잰다.
  //   D1 이 인자 붙은 PRAGMA 를 거절하면 자주 읽는 표만 직접 ANALYZE 한다. 어느 쪽이 됐는지 결과에 남긴다(배포 뒤 `sqlite_stat1` 로 판정).
  try {
    await DB.prepare('PRAGMA optimize=0x10002').run();
    results.stats_refresh = 1;
  } catch (e1) {
    let n = 0;
    for (const t of ['products', 'orders', 'sellers', 'users', 'product_vouchers']) {
      try { await DB.prepare(`ANALYZE ${t}`).run(); n++; } catch { /* 표 없음 · 거절 */ }
    }
    results.stats_refresh = n > 0 ? 2 : -1;
    if (n === 0) logError('[Cron] stats refresh error:', { error: String(e1) });
  }
  // ── 29. 📮 2026-11-18 같은 메일의 묵은 실패 행을 하나로 — 재시도가 실패할 때마다 새 행을 만들던 버그(같은 날 수리 —
  //   `system-email.ts` noQueue) 로 시험 메일 1통이 142행이 됐다. 재시도를 다 쓴 행 중 **같은 받는 사람·제목의 가장 최근 1건만**
  //   열어 두고(어드민이 실패를 계속 본다) 나머지는 닫는다. 진행 중(재시도 남음)인 행은 건드리지 않는다.
  try {
    const r = await DB.prepare(
      `UPDATE email_failures SET resolved = 1, error = 'dup: 같은 메일의 더 최근 실패 행이 남아 있다'
        WHERE resolved = 0 AND retry_count >= max_retries
          AND id NOT IN (SELECT MAX(id) FROM email_failures WHERE resolved = 0 GROUP BY recipient, subject)`,
    ).run();
    const n = Number(r.meta?.changes ?? 0);
    if (n > 0) results.email_failure_dups_closed = n;
  } catch { /* 표 없음 */ }
  // ── 30. 📅 2026-11-18 날짜만 적힌 이용권 기한을 그날 한국 자정 직전으로 — 그대로 두면 마지막 날 오전 9시에 만료된다
  //   (새로 발급되는 것은 `resolveVoucherExpiresAt` 이 이미 고쳐 적는다 — 이건 그 전에 발급된 미사용 행).
  try {
    const { VOUCHER_DATE_ONLY_EXPIRY_FIX_SQL } = await import('../../shared/voucher-validity');
    const r = await DB.prepare(VOUCHER_DATE_ONLY_EXPIRY_FIX_SQL).run();
    const n = Number(r.meta?.changes ?? 0);
    if (n > 0) results.voucher_date_only_expiry_fixed = n;
  } catch (e) { logError('[Cron] voucher expiry date-only fix error:', { error: String(e) }); }
}
