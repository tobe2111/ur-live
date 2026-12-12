/**
 * ⚙️ 2026-12-12 소비자 표면 SEO 표를 **항목마다 읽을 때** 만든다 · 지역 설명은 지역 화면 묶음에만.
 *
 * 🩸 왜: 메타 설명을 80~160자로 늘리자(같은 날) `check-exec-cost` 가 홈·교환권·지도·유어샵·마이·에이전시
 *   전부 +4.1~5.1KB 로 빨개졌다. 표가 `<SEO>` 를 거쳐 모든 화면의 공용 청크(lz-common)에 실리고, 객체 하나라
 *   어느 화면이든 **남의 설명 문구까지 전부 실행**했다. 지역 설명 두 문장도 홈 피드가 쓰는 공용 상수
 *   파일(`constants/region-slugs`)에 있어 모든 첫 화면이 받았다.
 *
 * 이 시험이 지키는 것:
 *   ① 표의 항목은 함수다(객체 리터럴로 되돌아가면 빨강) · 값은 읽을 때 만들고 기억한다(같은 객체).
 *   ② 한 항목을 읽어도 다른 항목은 만들어지지 않는다(실행 비용의 실체).
 *   ③ 지역 설명은 공용 상수 파일에 없다 — 지역 화면 파일과 서버가 같은 값을 쓴다.
 * 못 막는 것: 실제 바이트(그건 `check-exec-cost`·`check-surface-budgets` 가 빌드로 잰다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { CONSUMER_SURFACE_SEO } from '@/shared/seo/consumer-surfaces'
import { regionMetaDescription } from '@/shared/region-page'
import { REGION_HUB_DESCRIPTION } from '@/pages/region/region-hub-seo'

const read = (p: string) => readFileSync(p, 'utf8')

describe('⚙️ 표면 SEO 표 — 항목별 지연 생성', () => {
  it('① 표 항목이 함수로 적혀 있다 (객체 리터럴 항목 0)', () => {
    const src = read('src/shared/seo/consumer-surface-table.ts')
    const body = src.slice(src.indexOf('const SURFACE_ENTRIES'), src.indexOf('export const CONSUMER_SURFACE_SEO'))
    expect(body.length).toBeGreaterThan(1000)
    expect(body.match(/^ {2}'[^']+': \{/gm) ?? [], '객체 리터럴 항목이 돌아왔다 — 모든 화면이 그 설명을 실행한다').toEqual([])
    expect((body.match(/^ {2}'[^']+': \(\) => \(\{/gm) ?? []).length).toBeGreaterThan(25)
    expect(src).toMatch(/export const CONSUMER_SURFACE_SEO[^\n]*= lazyEntries\(SURFACE_ENTRIES\)/)
  })

  it('② 값은 그대로 읽히고, 같은 항목은 같은 객체(기억)다', () => {
    const faq = CONSUMER_SURFACE_SEO['/faq']
    expect(faq.description.length).toBeGreaterThanOrEqual(80)
    expect(CONSUMER_SURFACE_SEO['/faq']).toBe(faq)
    expect(CONSUMER_SURFACE_SEO['/없는-경로']).toBeUndefined()
    expect(Object.keys(CONSUMER_SURFACE_SEO)).toContain('/vouchers')
    expect('/privacy' in CONSUMER_SURFACE_SEO).toBe(true)
  })

  it('③ 항목은 접근자(getter)다 — 한 항목을 읽어도 다른 항목은 만들어지지 않는다', () => {
    void CONSUMER_SURFACE_SEO['/'].title // 홈이 하는 일
    for (const key of Object.keys(CONSUMER_SURFACE_SEO)) {
      const d = Object.getOwnPropertyDescriptor(CONSUMER_SURFACE_SEO, key)!
      expect(typeof d.get, `${key} 가 값으로 박혀 있다 — 표를 읽는 순간 그 설명이 실행된다`).toBe('function')
      expect('value' in d).toBe(false)
    }
    expect(Object.isFrozen(CONSUMER_SURFACE_SEO)).toBe(true)
  })

  it('④ 지역 설명은 공용 상수 파일 밖 — 화면과 서버가 같은 값', () => {
    expect(read('src/shared/constants/region-slugs.ts')).not.toMatch(/regionMetaDescription|REGION_HUB_DESCRIPTION|이용권을 할인가로/)
    const ssr = read('src/worker/utils/surface-ssr-meta.ts')
    expect(ssr).toContain("import { regionMetaDescription } from '../../shared/region-page'")
    expect(ssr).toContain("import { REGION_HUB_DESCRIPTION } from '../../pages/region/region-hub-seo'")
    expect(read('src/pages/region/RegionIndexPage.tsx')).toContain("import { REGION_HUB_DESCRIPTION } from './region-hub-seo'")
    expect(regionMetaDescription('서울').length).toBeGreaterThanOrEqual(80)
    expect(REGION_HUB_DESCRIPTION.length).toBeGreaterThanOrEqual(80)
  })
})
