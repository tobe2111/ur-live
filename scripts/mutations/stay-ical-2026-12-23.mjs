/** 🧬 주입: 숙소 달력 연결(iCal) (2026-12-23) · 가드: src/tests/unit/stay-ical-2026-12-23.test.ts */
const T = 'src/tests/unit/stay-ical-2026-12-23.test.ts'
const I = 'src/shared/ical.ts'
const U = 'src/worker/utils/stay-ical.ts'
const P = 'src/features/group-buy/api/stays-public.routes.ts'
export default [
  { name: 'stayical: 체크아웃 날까지 막는다', file: I,
    find: 'for (let t = Math.max(start, lo); t < stop; t += DAY)', replace: 'for (let t = Math.max(start, lo); t <= stop; t += DAY)', test: T, why: '비어 있는 밤을 못 판다.' },
  { name: 'stayical: UTC 시각을 한국 날짜로 안 바꾼다', file: I,
    find: 'Number(m[5]) * 60_000 + KST', replace: 'Number(m[5]) * 60_000', test: T, why: '하루 전 밤이 막히고 진짜 예약된 밤이 열린다.' },
  { name: 'stayical: 끊긴 파일을 빈 달력으로 읽는다', file: I,
    find: ' || !/END:VCALENDAR\\s*$/i.test(text)', replace: '', test: T, why: '반만 받은 달력으로 막힘이 풀려 이중 예약이 난다.' },
  { name: 'stayical: 취소된 일정도 막는다', file: I,
    find: "if (/^CANCELLED$/i.test((e.STATUS || '').trim())) continue", replace: '', test: T, why: '취소된 예약의 밤을 못 판다.' },
  { name: 'stayical: 못 읽으면 막힘을 비운다', file: U,
    find: '  await DB.prepare(`UPDATE stay_ical_feeds SET last_checked_at = datetime(\'now\'), last_error = ?', replace: '  await DB.prepare(\'DELETE FROM stay_external_blocks WHERE feed_id = ?\').bind(feed.id).run()\n  await DB.prepare(`UPDATE stay_ical_feeds SET last_checked_at = datetime(\'now\'), last_error = ?', test: T, why: '상대 앱이 잠깐 죽으면 모든 날짜가 열린다.' },
  { name: 'stayical: 넘어간 주소를 안 본다', file: U,
    find: "if (!c.ok) return { ok: false, error: '링크가 연결할 수 없는 주소로 넘어가요' }\n        next = c.url", replace: "next = new URL(loc || '', next).toString()", test: T, why: '내부 주소로 넘기는 링크를 따라간다.' },
  { name: 'stayical: 다른 앱 막힘을 되비춘다', file: U,
    find: '    `SELECT stay_date FROM product_stay_calendar WHERE room_id = ? AND stay_date >= ? AND (is_blocked = 1 OR available_count <= 0) ORDER BY stay_date LIMIT 1000`,', replace: '    `SELECT stay_date FROM stay_external_blocks WHERE room_id = ? AND stay_date >= ? ORDER BY stay_date LIMIT 1000`,', test: T, why: '취소된 예약이 두 앱 사이를 돌며 영영 안 풀린다.' },
  { name: 'stayical: 결제 직전에 다시 안 읽는다', file: U,
    find: '  await refreshRoomsBeforeSale(DB, dated.map((b) => Number(b.room_id)))\n', replace: '', test: T, why: '방금 다른 앱에서 팔린 방에 카드를 청구한다.' },
  { name: 'stayical: 결제 직전 확인이 빠진다', file: P,
    find: "const closed = triedBefore ? null : await firstClosedNight(", replace: "const closed = true ? null : await firstClosedNight(", test: T, why: '막힌 날짜에 청구하고 나서 환불한다.' },
  { name: 'stayical: 승인됐던 재시도를 앞에서 막는다', file: P,
    find: 'const closed = triedBefore ? null :', replace: 'const closed = false ? null :', test: T, why: '이미 청구된 돈이 환불도 확정도 안 된 채 남는다.' },
  { name: 'stayical: 재고 차감이 다른 앱을 안 본다', file: P,
    find: "available_count > ${externalBlockedSql('product_stay_calendar.room_id', 'product_stay_calendar.stay_date')}`", replace: 'available_count > 0`', test: T, why: '다른 앱에서 찬 방이 확정된다.' },
  { name: 'stayical: 가용 조회가 다른 앱을 안 본다', file: 'src/features/group-buy/api/stay-nights.ts',
    find: '(calRow?.available_count ?? r.total_inventory) - (ext.get(ds) ?? 0)', replace: '(calRow?.available_count ?? r.total_inventory)', test: T, why: '손님 달력에는 비었다고 나온다.' },
  { name: 'stayical: 단건 예약이 다른 앱을 안 본다', file: P,
    find: 'const avail = (cal?.available_count ?? room.total_inventory) - (ext.get(ds) ?? 0)\n        if (avail <= 0) return c.json({ success: false, error: `${ds} 일자', replace: 'const avail = (cal?.available_count ?? room.total_inventory)\n        if (avail <= 0) return c.json({ success: false, error: `${ds} 일자', test: T, why: '막힌 날에 예약이 만들어진다.' },
  { name: 'stayical: 남의 연결을 끊는다', file: 'src/features/seller/api/stay-ical.routes.ts',
    find: '    if (!own) return', replace: '    if (!own && !feedId) return', test: T, why: '다른 매장의 연결을 지워 이중 예약을 만들 수 있다.' },
]
