/**
 * 📸 2026-11-09 — 대외 안내 페이지(/about · /partners · /influencer) 맨 위 사진(LCP, 222KB)을 HTML 과 함께 출발시킨다.
 * 실측(폰 흉내): 앱 코드가 다 돈 뒤 1.7s 에 출발 → LCP 3.1s. 화면과 워커가 같은 주소 상수를 쓴다(갈리면 두 번 받는다).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { landingHeroFor, landingPhotoKeyOf, LANDING_PHOTOS } from '@/shared/landing-photo'

const read = (p: string) => fs.readFileSync(path.join(__dirname, '../../..', p), 'utf8')

describe('landingHeroFor', () => {
  it('세 페이지만', () => {
    for (const p of ['/about', '/partners', '/influencer', '/about/']) expect(landingHeroFor(p)).toBe(LANDING_PHOTOS[landingPhotoKeyOf(p)!].src)
    for (const p of ['/', '/about/print', '/new-openings', '/pass/1']) expect(landingHeroFor(p)).toBe('')
  })
  it('화면 사진 주소가 같은 상수다', () => {
    // 🧭 2026-11-10 사진 셋(`LANDING_PHOTOS`)이 shared/landing-photo.ts 로 옮겨갔다(서버 첫 화면과 공유) — 화면은 그걸 import 한다.
    const shared = read('src/shared/landing-photo.ts'), s = read('src/pages/landing/premium.tsx')
    // 🖼️ 2026-12-22 세 페이지가 서로 다른 사진을 쓴다(종전엔 셋 다 같은 사진).
    expect(new Set(Object.values(LANDING_PHOTOS).map(p => p.src)).size).toBe(3)
    expect(s).toContain("import { LANDING_PHOTOS } from '@/shared/landing-photo'")
    expect(s).not.toContain("src: '/static/partners/deal-photo.jpg'"); expect((shared.match(/deal-photo\.jpg/g) || []).length).toBe(1)
  })
  it('워커가 응답 헤더에 싣는다', () => {
    expect(read('src/worker/index.ts')).toContain('appendLcpLink(c.res.headers, landingHeroFor(url.pathname));')
  })
})
