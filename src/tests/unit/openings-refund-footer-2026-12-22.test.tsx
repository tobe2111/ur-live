/**
 * 🧹 2026-12-22 (대표 "응", 개선 6건): 새 가게 목록 · 환불 약속 · 맨 아래 문구 · 체험단 · 블로그 태그 · 소개 첫 사진.
 * 새 가게 목록은 진짜 라우트를 메모리 SQLite 에 돌린다.
 * 못 보는 것: 라이브 자료에 그 지역 식당이 실제로 있는지 · 화면 모양(배포 뒤 캡처로 본다).
 */
import { describe, it, expect, vi } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { d1 } from '../helpers/live-d1'
import { newOpeningsPublicRoutes, groupOpeningRegions, OPENING_CATEGORIES } from '@/features/marketing/api/new-openings-public.routes'
import { ensureProspectSchema, LICENSE_UPJONG } from '@/features/marketing/api/store-prospects'
import { GUEST_COPY } from '@/shared/guest-page'
import { buildGuestFirstScreen } from '@/worker/utils/guest-first-screen'
import { blogAllTags, BLOG_TAG_MAX } from '@/shared/blog-page'
import { LANDING_PHOTOS } from '@/shared/landing-photo'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } })
const read = (p: string) => readFileSync(p, 'utf8')

const ymd = () => new Date(Date.now() - 86400_000).toISOString().slice(0, 10).replace(/-/g, '')

async function openings(q = '') {
  const db = new DatabaseSync(':memory:'), D = d1(db)
  await ensureProspectSchema(D as never)
  const rows: Array<[string, string, string | null, string]> = [
    ['바른수학학원', '학원', '입시.검정 및 보습', '서울특별시 강남구 역삼로 1'],
    ['온기식당', '일반음식점', '한식', '서울특별시 강남구 역삼로 2'],
    ['낮은커피', '휴게음식점', '커피숍', '부산광역시 연제구 연수로 3'],
    ['골목편의점', '휴게음식점', '편의점', '부산광역시 연제구 연수로 4'],
    ['결헤어', '미용업', null, '전남광주통합특별시 남구 봉선로 5'],
    ['남도밥상', '일반음식점', '한식', '전라남도 순천시 중앙로 6'],
  ]
  rows.forEach(([n, c, u, a], i) => db.prepare(
    `INSERT INTO store_prospects (opn_svc_id, opn_sf_team_code, mgt_no, biz_name, category, uptae, addr_road, region, apv_perm_ymd, active, is_new_open) VALUES ('t','t',?,?,?,?,?,'남',?,1,1)`)
    .run(String(i), n, c, u, a, ymd()))
  const r = await newOpeningsPublicRoutes.request(`/${q}`, {}, { DB: D, ADS_LEADS_DB: D } as never, { waitUntil() {}, passThroughOnException() {} } as never)
  return (await r.json()) as { openings: Array<{ biz_name: string }>; regions: Array<{ k: string; n: number }> }
}

describe('① 우리 동네 새 가게', () => {
  it('식당·카페·미용만 싣는다(학원·편의점 제외)', async () => {
    const d = await openings()
    expect(d.openings.map(o => o.biz_name).sort()).toEqual(['결헤어', '남도밥상', '낮은커피', '온기식당'])
  })
  it('지역 버튼은 시·도이고, 누르면 그 시·도만 나온다', async () => {
    const d = await openings()
    expect(Object.fromEntries(d.regions.map(r => [r.k, r.n]))).toEqual({ '전남·광주': 2, 서울: 1, 부산: 1 })
    expect((await openings(`?region=${encodeURIComponent('부산')}`)).openings.map(o => o.biz_name)).toEqual(['낮은커피'])
    expect((await openings(`?region=${encodeURIComponent('전남·광주')}`)).openings).toHaveLength(2)
    expect((await openings(`?region=${encodeURIComponent('없는곳')}`)).openings).toHaveLength(0)
  })
  it('군·구나 빈 이름은 버튼이 안 된다 · 업종 이름이 수집 쪽과 같다', () => {
    expect(groupOpeningRegions([{ k: '강남구', n: 9 }, { k: '', n: 3 }, { k: '경기도', n: 1 }]).regions).toEqual([{ k: '경기', n: 1 }])
    for (const c of OPENING_CATEGORIES) expect(Object.values(LICENSE_UPJONG)).toContain(c)
  })
})

describe('② 자동환불 약속에 예외가 붙는다', () => {
  it('내 이용권(비로그인)은 앱과 서버가 같은 문장을 그린다', () => {
    expect(GUEST_COPY.pass.refundNote).toMatch(/숙소.*교환권/)
    expect(buildGuestFirstScreen('pass', '', 'n')).toContain(GUEST_COPY.pass.refundNote)
    expect(read('src/pages/guest/GuestPassPage.tsx')).toContain('c.refundNote')
  })
  it('숙소도 함께 쓰는 결제 화면이 예외를 말한다', () => {
    expect(read('src/pages/TossWidgetPayPage.tsx')).toContain('미사용 시 100% 자동환불(숙소·교환권 제외)')
  })
})

describe('③④ 맨 아래 메뉴', () => {
  const FOOT = ['src/components/main/SiteFooter.tsx', 'src/components/MobileFooter.tsx', 'src/worker/utils/home-footer-noscript.ts', 'src/shared/company-info.ts']
  it('배송을 말하지 않고, 모집이 없는 체험단으로 보내지 않는다', () => {
    for (const f of FOOT) { expect(read(f), f).not.toMatch(/배송/); expect(read(f), f).not.toContain('/experience') }
  })
  it('체험단 화면이 고정된 검은 바탕이 아니다', () => {
    expect(read('src/pages/ExperienceCampaignsPage.tsx')).not.toMatch(/bg-\[#|text-gray-300|text-black/)
  })
})

describe('⑤⑥ 블로그 태그 · 소개 첫 사진', () => {
  const post = (...tags: string[]) => ({ tags: JSON.stringify(tags) })
  it('글이 둘 이상인 태그만, 많은 순, 여덟까지', () => {
    expect(blogAllTags([post('핀', '이용권'), post('이용권', '가이드'), post('이용권', '가이드')])).toEqual(['이용권', '가이드'])
    const many = Array.from({ length: 12 }, (_, i) => `t${i}`)
    expect(blogAllTags([post(...many), post(...many)])).toHaveLength(BLOG_TAG_MAX)
    expect(blogAllTags([post('하나')])).toEqual(['하나'])
  })
  it('세 소개 페이지의 첫 사진이 서로 다르다', () => {
    expect(new Set(Object.values(LANDING_PHOTOS).map(p => p.src)).size).toBe(3)
  })
})
