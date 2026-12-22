/**
 * Banners API Routes (공개용)
 *
 * app.route('/api/banners', bannerRoutes) 에 등록됨.
 * ⚠️ 이 파일 내부 경로에 /api/banners 를 절대 포함하지 말 것 (더블 prefix 방지).
 *
 * Endpoints:
 * - GET /api/banners           - 활성 배너 목록 (공개)
 * - GET /api/banners?type=hero - 자리별 필터 (hero | inline | wide)
 *
 * 관리자용 배너 CRUD (GET all / POST / PUT / DELETE) →
 *   adminBannersRoutes → app.route('/api/admin/banners', adminBannersRoutes)
 *
 * 🏠 2026-08-04: 홈 쇼케이스용 `banner_slot`(자리)·`video_url` 추가.
 *   자리를 배너 행이 스스로 알고 있어야 홈이 "무엇을 어디에 그릴지" 조회 한 번으로 정한다.
 *   🔴 **자리 미지정(NULL)은 홈에 안 뜬다** — 기본값 없는 컬럼이라 기존 배너는 전부 미지정이다.
 *   (직전 판 `banner_type` 은 `DEFAULT 'inline'` 이라 **옛 배너가 저절로 홈에 나타났다** — 대표 신고.)
 *   SSOT: `shared/constants/home-showcase.ts`.
 */

import { EXCHANGE_VOUCHER_TAB_HIDDEN } from '@/shared/feature-flags'
import { Hono } from 'hono';
import { safeError } from '../../../worker/utils/safe-error';
import { isBannerSlot, type BannerSlot } from '../../../shared/constants/home-showcase';
import { dbKey } from '../../../worker/utils/d1-read-replica';

type Bindings = {
  DB: D1Database;
};

export const bannerRoutes = new Hono<{ Bindings: Bindings }>();

/**
 * 컬럼 보강 — 핸들러 안에서 매 요청 ALTER 하지 않도록 WeakSet 메모이즈
 * (CLAUDE.md 머니/정합성 룰: per-request DDL 금지).
 * 컬럼이 이미 있으면 ALTER 가 던지고 그걸 삼킨다 — 이 레포의 기존 패턴이다.
 */
const _bannerColsReady = new WeakSet<D1Database>();
export async function ensureBannerColumns(DB: D1Database): Promise<void> {
  if (_bannerColsReady.has(dbKey(DB))) return;
  _bannerColsReady.add(dbKey(DB));
  // 🌏 2026-11-05 — **읽기로 먼저 확인**하고, 칸이 없을 때만 ALTER 한다.
  //   종전엔 isolate 마다 ALTER 2번을 무조건 보냈다(이미 있으면 실패로 끝나지만 **쓰기라 미국 원본까지 간다**).
  //   홈 섹션(`/api/sections`)이 이 함수를 **읽기 사본 세션**으로 부르는데, 세션 안에 쓰기가 끼면
  //   한국에서 태평양 왕복 2번 + 그 세션의 뒤 읽기까지 원본으로 끌려갈 수 있다(라이브 표본: HKG → primary:ENAM).
  //   LIMIT 0 읽기는 칸 이름만 확인하고 행은 안 읽는다 — 사본이 답한다.
  const ok = await DB.prepare('SELECT banner_slot, video_url FROM banners LIMIT 0').all().then(() => true, () => false);
  if (ok) return;
  for (const sql of [
    // ⚠️ **DEFAULT 를 주지 않는다.** SQLite 는 ADD COLUMN 의 기본값을 기존 행에도 적용하므로,
    //    기본값이 있으면 예전에 올려둔 배너가 전부 그 자리를 차지한 것으로 읽힌다(실제 사고).
    `ALTER TABLE banners ADD COLUMN banner_slot TEXT`,
    `ALTER TABLE banners ADD COLUMN video_url TEXT`,
  ]) {
    try { await DB.prepare(sql).run(); } catch { /* 이미 있음 */ }
  }
}

/**
 * 🎯 활성 배너 조회 — `GET /api/banners` 와 홈 섹션 응답(`/api/sections` 의 `strip_banners`)이 **같은 문장**을 쓴다.
 *   두 벌이면 기간·자리 규칙이 갈려, 서버 첫 화면이 그린 배너와 앱이 그린 배너가 달라진다(그 순간 화면이 튄다).
 *
 * 🔴 자리는 **엄격 일치**. 자리를 안 고른 배너(NULL)는 어떤 슬롯에도 안 뜬다 —
 *    COALESCE 로 기본값을 씌우면 옛 배너가 저절로 홈에 나타난다(2026-08-04 실사고).
 */
export async function listActiveBanners(DB: D1Database, slot?: BannerSlot): Promise<Record<string, unknown>[]> {
  await ensureBannerColumns(DB);
  const now = new Date().toISOString();
  const slotWhere = slot ? `AND banner_slot = ?` : '';
  const slotBind: string[] = slot ? [slot] : [];
  const { results } = await DB.prepare(`
    SELECT id, title, image_url, video_url, link_url, description,
           banner_slot, display_order, start_date, end_date
    FROM banners
    WHERE is_active = 1
      AND (start_date IS NULL OR start_date <= ?)
      AND (end_date IS NULL OR end_date >= ?)
      ${slotWhere}
    ORDER BY display_order ASC, created_at DESC
  `).bind(now, now, ...slotBind).all();
  const rows = (results ?? []) as Record<string, unknown>[];
  // 🎟️ 2026-12-22 교환권 메뉴를 숨긴 동안에는 홈 배너도 교환권으로 보내지 않는다(딜 충전이 끝나 대부분 살 수 없다).
  //   어드민 배너는 그대로 두고 내보낼 때만 뺀다. 스위치를 끄면 저절로 돌아온다.
  return EXCHANGE_VOUCHER_TAB_HIDDEN ? rows.filter((b) => !(b.banner_slot === 'strip' && isVouchersLink(b.link_url))) : rows;
}

function isVouchersLink(link: unknown): boolean {
  return /^(https?:\/\/[^/]+)?\/vouchers(?=[/?#]|$)/.test(String(link ?? ''));
}

// GET /api/banners — 활성 배너 목록 (공개)
bannerRoutes.get('/', async (c) => {
  const { DB } = c.env;

  try {
    // 🎯 자리 필터. 값이 이상하면 무시하고 전체를 준다(기존 배너 캐러셀 같은 무필터 소비자 보호).
    const slotRaw = (c.req.query('type') || '').trim();
    const slotFilter = isBannerSlot(slotRaw) ? slotRaw : '';

    const banners = { results: await listActiveBanners(DB, slotFilter || undefined) };

    // 브라우저는 짧게, 엣지는 길게 — 배너는 분 단위로 안 바뀐다.
    c.header('Cache-Control', 'public, max-age=60');
    c.header('CDN-Cache-Control', 'public, max-age=300');
    return c.json({ success: true, data: banners.results });
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[banners]');
  }
});
