/**
 * 🌙 국세청 세 가지 일치 → 승인 전 먼저 노출 (2026-12-13 대표 *"1번 안전한 방식"*)
 *
 * 지키는 것 셋:
 *   ① 표식은 **대기(pending)** 매장만 메인에 낸다 — 반려·정지·표식 없는 대기는 그대로 가린다(실제 SQL 로 잰다).
 *   ② 정산 판정은 status 만 본다 — 표식이 있어도 pending 은 돈이 안 나간다.
 *   ③ 국세청이 안 맞거나 응답이 없으면 사람 확인 — 번호만 맞는 것(옛 id=14 사고)으로는 안 열린다.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { approvedStatusSql, approvedSellerProductSql, AUTO_VISIBLE_META_KEY } from '@/shared/db/consumer-visible-product'
import { isPayoutEligibleSellerStatus } from '@/shared/seller-status'
import { autoVisibleFromNts, autoVisibleMessage } from '@/features/seller/api/store-auto-visible'
import { ADMIN_NOTIF_GROUP } from '@/shared/notification-catalog'
import { stripComments } from '../helpers/source-text'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
let db: InstanceType<typeof DatabaseSync>

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE sellers (id INTEGER PRIMARY KEY, status TEXT);
           CREATE TABLE products (id INTEGER PRIMARY KEY, seller_id INTEGER, category TEXT, created_at TEXT);
           CREATE TABLE product_supply_meta (product_id INTEGER, key TEXT, value TEXT);
           CREATE TABLE seller_meta (seller_id INTEGER, key TEXT, value TEXT, PRIMARY KEY (seller_id, key));
           INSERT INTO sellers VALUES (1,'approved'),(2,'pending'),(3,'pending'),(4,'rejected'),(5,'suspended'),(6,'pending');
           INSERT INTO products (id, seller_id) VALUES (11,1),(12,2),(13,3),(14,4),(15,5),(16,6),(17,NULL);
           INSERT INTO seller_meta VALUES (2,'${AUTO_VISIBLE_META_KEY}','2026-12-13T00:00:00Z'),
                                          (4,'${AUTO_VISIBLE_META_KEY}','2026-12-13T00:00:00Z'),
                                          (5,'${AUTO_VISIBLE_META_KEY}','2026-12-13T00:00:00Z'),
                                          (6,'${AUTO_VISIBLE_META_KEY}','');`)
})
const visible = (sql: string) => (db.prepare(`SELECT id FROM products p WHERE ${sql} ORDER BY id`).all() as Array<{ id: number }>).map(r => r.id)

describe('① 노출 — 표식은 대기 매장에만 효과', () => {
  it('승인 + 표식 있는 대기만 보이고, 표식 없는/빈 대기·반려·정지는 가린다', () => {
    expect(visible(approvedStatusSql('p'))).toEqual([11, 12, 17])
    expect(visible(approvedSellerProductSql('p'))).toEqual([11, 12, 17])
  })
})

describe('② 정산 — 표식과 무관하게 사람 승인만', () => {
  it('pending 은 정산 대상이 아니다', () => {
    expect(isPayoutEligibleSellerStatus('pending')).toBe(false)
    const route = stripComments(readFileSync('src/features/seller/api/store-auto-visible.ts', 'utf-8'))
    expect(route, 'status 를 바꾸면 정산이 열린다').not.toMatch(/UPDATE sellers SET status/i)
  })
})

describe('③ 국세청 판정', () => {
  it('세 가지 일치 + 계속사업자만 통과, 나머지는 사람 확인', () => {
    expect(autoVisibleFromNts({ ok: true, valid: '01', status: '계속사업자' })).toBe('granted')
    expect(autoVisibleFromNts({ ok: true, valid: '01', status: '휴업자' })).toBe('manual')
    expect(autoVisibleFromNts({ ok: true, valid: '01', status: '폐업자' })).toBe('manual')
    expect(autoVisibleFromNts({ ok: true, valid: '02', status: null })).toBe('mismatch')
    expect(autoVisibleFromNts({ ok: false, valid: null })).toBe('manual')
    expect(autoVisibleFromNts({ ok: true, valid: null })).toBe('manual')
  })
  it('대표자 이름·개업일 없이는 부르지 않는다(번호만으로는 안 열린다) · 추측 대입은 시간당 5번', () => {
    const route = stripComments(readFileSync('src/features/seller/api/store-auto-visible.ts', 'utf-8'))
    expect(route).toContain("if (!representative || !/^\\d{8}$/.test(startDate))")
    expect(route).toContain('ntsValidateBusiness(key, { businessNumber: bno, representative, startDate })')
    expect(route).not.toContain('ntsCheckStatus')
    expect(route).toMatch(/rateLimit\(\{ action: 'store_auto_visible', max: 5, windowSec: 3600 \}\)/)
    expect(route).toContain("return done('no_cert')")
    expect(route).toContain("return done('duplicate')")
  })
  it('사장님 문구 — 먼저 보여도 정산은 확인 뒤라고 말한다', () => {
    expect(autoVisibleMessage('granted')).toContain('정산은 담당 확인 뒤')
    expect(autoVisibleMessage('manual')).toContain('보통 하루 안에')
  })
  it('어드민 종 · 라우트 등록 · 화면 입력칸이 붙어 있다', () => {
    expect(ADMIN_NOTIF_GROUP.store_auto_visible).toBe('business')
    expect(stripComments(readFileSync('src/features/seller/api/seller-stores.routes.ts', 'utf-8'))).toContain('registerStoreAutoVisibleRoutes(app)')
    const page = readFileSync('src/pages/store-new/StoreBizCertPage.tsx', 'utf-8')
    expect(page).toContain("api.post('/api/seller/stores/auto-visible'")
    expect(page).toContain('data-testid="biz-cert-early-visible"')
  })
})
