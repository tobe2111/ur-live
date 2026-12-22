/** 🎬 유어쇼츠 표(`home_shorts`) 준비. `urshorts.routes.ts` 가 600줄을 넘어 그대로 옮겼다(2026-12-23, 내용 무변경). */
const _ensured = new WeakSet<D1Database>()
/** per-request DDL 금지 룰(CLAUDE.md 머니/정합성 §부수) 을 지키려 DB 당 1회만. */
export async function ensureTable(DB: D1Database) {
  if (_ensured.has(DB)) return
  _ensured.add(DB)
  await DB.prepare(`
    CREATE TABLE IF NOT EXISTS home_shorts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id TEXT NOT NULL UNIQUE,
      title TEXT,
      channel TEXT,
      thumb_url TEXT,
      product_id INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      source TEXT NOT NULL DEFAULT 'manual',
      duration_sec INTEGER,
      consent INTEGER NOT NULL DEFAULT 0,
      region_si TEXT,
      region_area TEXT,
      category TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `).run().catch(() => {})
  // 기존 테이블에도 붙인다(이미 있으면 무해).
  await DB.prepare(`ALTER TABLE home_shorts ADD COLUMN duration_sec INTEGER`).run().catch(() => {})
  await DB.prepare(`ALTER TABLE home_shorts ADD COLUMN consent INTEGER NOT NULL DEFAULT 0`).run().catch(() => {})
  // 🏷️ 2026-09-21 — 전체 보기 화면(`/urshorts`)의 도시·카테고리 축(`urshorts-tags.ts`).
  await DB.prepare(`ALTER TABLE home_shorts ADD COLUMN region_si TEXT`).run().catch(() => {})
  await DB.prepare(`ALTER TABLE home_shorts ADD COLUMN region_area TEXT`).run().catch(() => {})
  await DB.prepare(`ALTER TABLE home_shorts ADD COLUMN category TEXT`).run().catch(() => {})
  await DB.prepare(
    `CREATE INDEX IF NOT EXISTS idx_home_shorts_live ON home_shorts(is_active, sort_order, id)`
  ).run().catch(() => {})
  // 🗂️ 2026-11-17 유어쇼츠 동기화의 끄기 문장(`source = … AND is_active = 1`)용.
  await DB.prepare(`CREATE INDEX IF NOT EXISTS idx_home_shorts_src ON home_shorts(source, is_active)`).run().catch(() => {})
}
