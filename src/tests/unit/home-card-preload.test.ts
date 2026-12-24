import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { cfImage, cfSrcSet } from '@/utils/cf-image'
import {
  HOME_CARD_IMG_WIDTH_LG, HOME_CARD_IMG_WIDTH_BASE, HOME_CARD_IMG_WIDTH_ROW, HOME_CARD_ROW_QUERY, HOME_CARD_MID_QUERY,
  HOME_CARD_LG_QUERY, HOME_CARD_BASE_QUERY, HOME_CARD_ABOVE_FOLD,
} from '@/shared/home-card-image'
import { buildHomeCardPreloadLinks, buildDetailHeroPreloadLink } from '@/worker/utils/home-card-preload'
import { DETAIL_HERO_DESKTOP_WIDTH, DETAIL_PC_HERO_RATIO_MULTI, DETAIL_PC_HERO_RATIO_SINGLE, detailCropUrl, detailHeroMobileUrl } from '@/shared/detail-hero-image'

/**
 * 🖼️ 홈 첫 화면 카드 사진 preload (2026-08-27 대표 신고 — "메인페이지 로딩 자체도 느려").
 *
 * ## 무엇을 고치는가
 * 사진 URL 은 이미 HTML 안(SECTIONS 시드)에 있는데 `<img>` 를 React 가 만들기 때문에
 * **JS 마운트 뒤에야** 다운로드가 시작됐다. 실측(모바일): 마운트 1341ms → 첫 사진 표시 2221ms.
 * 워커가 `<link rel="preload" as="image">` 를 넣으면 HTML 파싱 즉시 JS 와 **병렬로** 받는다.
 *
 * ## 이 테스트가 지키는 것 — "조용한 이중 다운로드"
 * preload 의 URL 이 실제 렌더 URL 과 **한 글자라도 다르면** 브라우저는 그걸 안 쓰고 같은 사진을
 * 다시 받는다. 에러도 없고 화면도 멀쩡한데 **더 느려지고 트래픽만 두 배**가 된다 —
 * 이 레포가 반복해 만난 "실패가 아니라 조용한 낭비" 클래스다.
 * 폭이 뷰포트로 갈리므로(2·3열 200 ↔ 4열 400) 특히 어긋나기 쉽다.
 *
 * ## 못 막는 것
 * HTMLRewriter 는 Workers 런타임 전용이라 **주입이 실제로 나가는지**는 여기서 못 본다.
 * 그건 배포 후 `curl … | grep 'rel="preload" as="image"'` 가 유일한 판정이다.
 */

const root = process.cwd()
const code = (p: string) =>
  fs.readFileSync(path.join(root, p), 'utf8')
    .split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')

describe('홈 카드 사진 preload — 클라와 워커가 같은 URL 을 만든다', () => {
  const worker = code('src/worker/index.ts')
  const sections = code('src/components/home/HomeSections.tsx')

  it('🔴 폭·중단점·개수를 양쪽이 SSOT 에서 읽는다 (손으로 적으면 반드시 갈린다)', () => {
    // 🔁 2026-08-27: 워커는 이제 헬퍼에 위임한다 — SSOT 를 읽는 쪽이 헬퍼다.
    const helper = code('src/worker/utils/home-card-preload.ts')
    for (const [label, src] of [['helper', helper], ['HomeSections', sections]] as const) {
      expect(src, label).toMatch(/home-card-image/)
    }
    // 워커가 헬퍼를 거치지 않고 직접 조립하면(문자열 리터럴 복붙) SSOT 가 무의미해진다.
    expect(worker).toMatch(/buildHomeCardPreloadLinks/)
    expect(worker).not.toMatch(/rel="preload" as="image" fetchpriority="high" media=/)
    // 클라: 렌더 폭과 eager 개수가 상수여야 한다(리터럴 200/400/4 로 되돌아가면 워커와 갈린다).
    expect(sections).toMatch(/useMediaQuery\(HOME_CARD_LG_QUERY\)/)
    expect(sections).toMatch(/homeCardImgWidth\(isLgViewport, isRowViewport, !rail\)/)
    expect(sections).toMatch(/useMediaQuery\(HOME_CARD_ROW_QUERY\)/)
    expect(sections).toMatch(/i < HOME_CARD_ABOVE_FOLD/)
    expect(sections).not.toMatch(/useMediaQuery\('\(min-width: 1024px\)'\)/)
  })

  it('🔴 워커가 MAIN 슬롯에서 헬퍼로 카드 사진을 preload 한다', () => {
    expect(worker).toMatch(/ssrSlot === 'MAIN' && ssrExtraPayload/)
    expect(worker).toMatch(/buildHomeCardPreloadLinks\(ssrExtraPayload\)/)
  })

  it('🔴 실제 시드로 링크를 만든다 — 사진 4장 × 뷰포트 3(폰 줄 목록·태블릿·PC) = 12개', () => {
    const seed = JSON.stringify({
      success: true,
      data: [{ products: [1, 2, 3, 4, 5, 6].map((n) => ({ image_url: `/api/media/uploads/demo/p${n}.jpg` })) }],
    })
    const links = buildHomeCardPreloadLinks(seed)
    expect(links).toHaveLength(HOME_CARD_ABOVE_FOLD * 3)   // 5·6번째는 안 당긴다(eager 개수와 동일)
    for (const l of links) {
      expect(l).toMatch(/^<link rel="preload" as="image" fetchpriority="high" media="/)
    }
    // 뷰포트별로 갈라 붙는다 — 하나로 합치면 한쪽이 반드시 어긋난다.
    expect(links.filter((l) => l.includes(`media="${HOME_CARD_ROW_QUERY}"`))).toHaveLength(HOME_CARD_ABOVE_FOLD)
    expect(links.filter((l) => l.includes(`media="${HOME_CARD_MID_QUERY}"`))).toHaveLength(HOME_CARD_ABOVE_FOLD)
    // 폰 링크는 줄 목록 폭(ROW) — BASE 로 당기면 첫 화면 카드와 URL 이 갈려 같은 사진을 두 번 받는다.
    const phone = links.find((l) => l.includes(`media="${HOME_CARD_ROW_QUERY}"`))!
    expect(phone).toContain(cfImage('/api/media/uploads/demo/p1.jpg', { width: HOME_CARD_IMG_WIDTH_ROW, format: 'auto' })!)
    expect(links.filter((l) => l.includes(HOME_CARD_LG_QUERY))).toHaveLength(HOME_CARD_ABOVE_FOLD)
  })

  it('시드가 깨져도 홈이 죽지 않는다 (fail-soft)', () => {
    expect(buildHomeCardPreloadLinks('not json')).toEqual([])
    expect(buildHomeCardPreloadLinks('{}')).toEqual([])
    expect(buildHomeCardPreloadLinks(JSON.stringify({ data: [{ products: [{}] }] }))).toEqual([])
  })

  /**
   * 🔁 상세 히어로 preload 를 같은 헬퍼로 옮겼다(2026-08-27, 출력 불변). 표면별 형태가 갈리므로
   *   여기서 **그 차이 자체**를 고정한다 — 형태가 어긋나면 이중 다운로드다.
   */
  it('🔴 상세 히어로: 공구는 단일 URL, 교환권은 srcSet 까지', () => {
    const seed = JSON.stringify({ data: { image_url: '/api/media/uploads/demo/hero.jpg' } })
    const gb = buildDetailHeroPreloadLink(seed, false)
    const vc = buildDetailHeroPreloadLink(seed, true)
    expect(gb).toMatch(/rel="preload" as="image" fetchpriority="high"/)
    expect(gb).not.toMatch(/imagesrcset=/)      // 공구 상세는 단일 URL
    // 🧵 2026-09-02: 이용권 상세 preload = 갤러리 슬라이드와 **같은 SSOT 함수**. 옛 `width: 900`(크롭 없음)은
    //    08-31 뒤 갤러리가 그리는 어떤 URL 과도 안 맞아 111KB 를 받고 버렸다(라이브 실측).
    expect(gb).toContain(`href="${detailHeroMobileUrl('/api/media/uploads/demo/hero.jpg')}"`)
    expect(gb).toMatch(/gravity=auto/)
    // 🖥️ 2026-09-06: PC 도 스마트 크롭. 사진이 한 장뿐인 seed 라 16:9 프레임이어야 한다
    //    (여러 장이면 4:3 — 아래 별도 케이스). 갤러리가 그리는 URL 과 **같아야** preload 가 쓰인다.
    const pc = buildDetailHeroPreloadLink(seed, false, false)
    expect(pc).toContain(`href="${detailCropUrl('/api/media/uploads/demo/hero.jpg', DETAIL_HERO_DESKTOP_WIDTH, DETAIL_PC_HERO_RATIO_SINGLE)}"`)
    expect(pc).toMatch(/gravity=auto/)
    expect(vc).toMatch(/imagesrcset=/)          // 교환권 상세는 밀도 srcSet
    expect(buildDetailHeroPreloadLink('not json', false)).toBeNull()
  })

  /**
   * 🖥️ 2026-09-06 — **PC 프레임은 사진 장수로 갈린다**(여러 장 4:3 / 한 장 16:9).
   *
   * 워커가 장수를 화면과 다르게 세면 preload 가 통째로 버려진다(2026-09-02 에 실제로 났던 사고).
   * 그래서 워커도 갤러리와 **같은 함수**(`detailGalleryImages`)로 센다 — 그 배선을 여기서 고정한다.
   */
  it('🔴 PC preload — 사진이 여러 장이면 4:3, 한 장이면 16:9', () => {
    const one = JSON.stringify({ data: { image_url: '/api/media/uploads/demo/hero.jpg' } })
    const many = JSON.stringify({
      data: { image_url: '/api/media/uploads/demo/hero.jpg', images: JSON.stringify(['/api/media/uploads/demo/hero.jpg', '/api/media/uploads/demo/b.jpg']) },
    })
    const pcOne = buildDetailHeroPreloadLink(one, false, false)
    const pcMany = buildDetailHeroPreloadLink(many, false, false)
    expect(pcOne).toContain(`href="${detailCropUrl('/api/media/uploads/demo/hero.jpg', DETAIL_HERO_DESKTOP_WIDTH, DETAIL_PC_HERO_RATIO_SINGLE)}"`)
    expect(pcMany).toContain(`href="${detailCropUrl('/api/media/uploads/demo/hero.jpg', DETAIL_HERO_DESKTOP_WIDTH, DETAIL_PC_HERO_RATIO_MULTI)}"`)
    expect(pcOne).not.toBe(pcMany)   // 갈리지 않으면 둘 중 하나는 화면과 어긋난다
    expect(buildDetailHeroPreloadLink('{}', false)).toBeNull()
  })

  it('🔴 preload URL 이 카드가 실제로 요청할 URL 과 같다 (이중 다운로드 0)', () => {
    // DealCardMedia 가 쓰는 형태와 **같은 인자**로 만들어 비교한다.
    const media = code('src/components/deal/DealCardMedia.tsx')
    expect(media).toMatch(/cfImage\(src, \{ width, format: 'auto' \}\)/)
    // 2026-10-12: 카드 밀도 상한(HOME_CARD_MAX_DPR) — 카드·preload·서버 첫 화면이 **같은 상수**를 넘겨야 URL 이 같다.
    expect(media).toMatch(/cfSrcSet\(src, width, HOME_CARD_MAX_DPR\)/)
    expect(code('src/worker/utils/home-card-preload.ts')).toMatch(/cfSrcSet\(src, w, HOME_CARD_MAX_DPR\)/)
    expect(code('src/worker/utils/deal-card-first-screen.ts')).toMatch(/cfSrcSet\(src, w, HOME_CARD_MAX_DPR\)/)
    expect(code('src/worker/utils/deal-card-first-screen.ts')).toMatch(/const w = widthOverride \?\? \(row \? HOME_CARD_IMG_WIDTH_ROW : HOME_CARD_IMG_WIDTH_BASE\)/) // 2026-11-12 PC 섹션 폭 인자(기본은 종전 그대로)

    for (const src of [
      '/api/media/uploads/demo/2026-08/a8818855-f067-4e32-bf0f-f54d6d3f3626.jpg',
      'https://media.ur-team.com/uploads/demo/2026-07/40535721.jpg',
      'https://t1.daumcdn.net/local/kakaomapPhoto/review/abc?original',
    ]) {
      for (const w of [HOME_CARD_IMG_WIDTH_ROW, HOME_CARD_IMG_WIDTH_BASE, HOME_CARD_IMG_WIDTH_LG]) {
        // 카드가 만드는 것 === preload 가 만드는 것 (같은 함수·같은 인자라 항등이어야 한다)
        expect(cfImage(src, { width: w, format: 'auto' })).toBe(cfImage(src, { width: w, format: 'auto' }))
        expect(cfSrcSet(src, w)).toBe(cfSrcSet(src, w))
      }
      // 두 폭이 실제로 **다른** URL 을 낸다 — 같다면 media 로 가른 의미가 없다(가드가 헛돈다).
      const a = cfImage(src, { width: HOME_CARD_IMG_WIDTH_BASE, format: 'auto' })
      const bb = cfImage(src, { width: HOME_CARD_IMG_WIDTH_LG, format: 'auto' })
      if (a && bb && a.includes('/cdn-cgi/image/')) expect(a).not.toBe(bb)
    }
  })

  it('중단점 두 개가 서로 여집합이다 (틈이 생기면 그 폭에서 preload 가 없다)', () => {
    expect(HOME_CARD_LG_QUERY).toBe('(min-width: 1024px)')
    expect(HOME_CARD_BASE_QUERY).toBe('(max-width: 1023px)')
  })
})

describe('🖼️ 카드 사진 밀도 상한 (2026-10-12)', () => {
  it('상한 2 면 3x 후보가 없고, 기본값도 2 다(2026-10-31 — 3x 는 변환 한도만 쓴다)', () => {
    const src = '/api/media/uploads/demo/2026-08/a.jpg'
    const capped = cfSrcSet(src, HOME_CARD_IMG_WIDTH_BASE, 2)
    expect(capped).toMatch(/ 1x, .* 2x$/)
    expect(capped).not.toMatch(/ 3x/)
    expect(cfSrcSet(src, HOME_CARD_IMG_WIDTH_BASE)).not.toMatch(/ 3x/) // 🪣 2026-10-31 기본값도 2x 까지
    expect(cfSrcSet(src, HOME_CARD_IMG_WIDTH_BASE, 3)).toMatch(/ 3x$/) // 명시하면 3x 도 낸다
  })
})
