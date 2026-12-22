import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { readRepairLane, stripComments } from '../helpers/source-text'
import {
  BANNER_SLOTS, NEW_BANNER_SLOT, parseBannerSlot, isBannerSlot,
  SECTION_SOURCES, DEFAULT_SECTION_SOURCE, normalizeSectionSource,
  clampSectionLimit, SECTION_DEFAULT_LIMIT, SECTION_MAX_LIMIT,
} from '@/shared/constants/home-showcase'

/**
 * 🏠 홈 쇼케이스(2026-08-04 대표 시안 승인) 불변식.
 *
 * 여기서 고정하는 것은 **배선**이다. 렌더 결과가 아니라 "그 조건이 코드에 실제로 있는가".
 * 이 레포에서 반복해 난 사고가 정확히 그 형태였다 — 컴포넌트는 멀쩡한데 아무도 안 부르거나,
 * 조건 하나가 빠져 조용히 다른 동작을 하거나.
 *
 * ## 이 테스트가 **못 막는 것**
 * - 실제 렌더 결과(빈 배너가 정말 아무 픽셀도 안 그리는지) — JSDOM 렌더 테스트가 아니다.
 * - 서버 쿼리의 실제 결과(D1 이 필요하다). WHERE 조건의 **존재**만 본다.
 * - 어드민에서 저장한 값이 홈까지 오는 end-to-end. 그건 staging 확인 몫이다.
 */

const root = process.cwd()
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8')
/** 블록 주석을 걷어낸 소스 — "주석에만 남아도 통과"를 막는다(2026-07-29 실사고 클래스). */
const code = (p: string) => stripComments(read(p))

describe('① SSOT — 자리·소스 종류', () => {
  it('🔴 자리 미지정은 null 이다 — 기본 자리로 승격되지 않는다', () => {
    // 2026-08-04 실사고: `banner_type DEFAULT 'inline'` 이라 SQLite 가 **기존 행에도**
    // 그 값을 채웠고, 예전에 올린 배너가 홈 중간 배너 자리에 저절로 나타났다.
    expect(parseBannerSlot(null)).toBeNull()
    expect(parseBannerSlot(undefined)).toBeNull()
    expect(parseBannerSlot('')).toBeNull()
    expect(parseBannerSlot('HERO')).toBeNull()
    expect(parseBannerSlot('inline')).toBe('inline')
    expect(isBannerSlot('wide')).toBe(true)
    expect(isBannerSlot('banner')).toBe(false)
  })

  it('새 배너의 초기 선택은 히어로가 아니다 (실수로 최상단을 덮지 않게)', () => {
    expect(NEW_BANNER_SLOT).not.toBe('hero')
    expect(BANNER_SLOTS).toContain(NEW_BANNER_SLOT)
  })

  it('섹션 기본 소스는 manual — 기존 섹션의 동작이 바뀌면 안 된다', () => {
    expect(DEFAULT_SECTION_SOURCE).toBe('manual')
    expect(SECTION_SOURCES[0]).toBe('manual')
    expect(normalizeSectionSource('popular')).toBe('popular')
    expect(normalizeSectionSource('무엇')).toBe('manual')
  })

  it('clampSectionLimit 은 0·음수·비숫자를 기본값으로, 큰 값을 상한으로', () => {
    expect(clampSectionLimit(6)).toBe(6)
    expect(clampSectionLimit(0)).toBe(SECTION_DEFAULT_LIMIT)
    expect(clampSectionLimit(-3)).toBe(SECTION_DEFAULT_LIMIT)
    expect(clampSectionLimit('abc')).toBe(SECTION_DEFAULT_LIMIT)
    expect(clampSectionLimit(undefined)).toBe(SECTION_DEFAULT_LIMIT)
    expect(clampSectionLimit(999)).toBe(SECTION_MAX_LIMIT)
    expect(clampSectionLimit(7.9)).toBe(7)
  })
})

describe('② 대표 확정 — 없으면 아무것도 안 그린다', () => {
  it('중간·와이드 배너는 데이터 0건이면 null 을 반환한다 (대표 확정 규칙)', () => {
    expect(code('src/components/home/HomeBannerStrip.tsx')).toMatch(/banners\.length\s*===\s*0\s*\)\s*return\s+null/)
  })

  it('히어로는 배너가 없으면 **브랜드 기본 배경**을 그린다 (2026-08-04 대표 지시)', () => {
    // ⚠️ 히어로만 예외다. "배너 안 올리면 안 보이게" 는 **배너 콘텐츠** 규칙이고,
    //    히어로 자리 자체는 화면 뼈대라 대표가 직접 기본 배경을 요구했다.
    // 2026-08-19: 히어로가 controls(위치·지도 칩)를 받게 되면서 `<HomeHeroDefault controls={…} />`
    //   형태가 됐다. 지키려는 건 **"배너가 없어도 히어로를 그린다"** 이지 props 유무가 아니다.
    expect(code('src/components/home/HomeHeroBanner.tsx')).toMatch(/if\s*\(\s*!hero\s*\)\s*return\s+<HomeHeroDefault[^>]*\/>/)
  })

  /**
   * 🖼️ 2026-08-19 — 대표가 히어로에 **사진**을 요구했다(그루폰처럼 우측 사진 + 양쪽 그라데이션).
   *
   * 원래 이 항목은 `<img` 자체를 금지했는데, 그 규칙이 지키려던 건 태그가 아니라
   * **"첫 화면에 무거운 미디어를 새로 들이지 마라"** 였다. 그래서 금지를 지우지 않고
   * *무게를 만드는 조건*으로 좁힌다 — 아래 네 가지가 전부 성립해야 통과한다.
   *
   * ⚠️ 이 테스트가 못 막는 것: 실제 전송 바이트. 시드 이미지가 거대하면 리사이저가 줄여 주지만
   *    원본 fetch 는 리사이저 쪽에서 일어난다. 라이브 실측(Resource Timing)이 최종 판정이다.
   */
  it('기본 히어로는 무거운 미디어를 새로 들이지 않는다 (영상 0 · 하드코딩 URL 0 · 리사이즈 · lazy)', () => {
    const def = code('src/components/home/HomeHeroDefault.tsx')
    // ① 영상은 **어드민이 올렸을 때만**(2026-08-19 대표 확정 "히어로 사진은 어드민에서 직접 지정").
    //    기본 상태에서 수 MB 를 첫 화면에 얹는 것이 원래 막으려던 사고이고, 그건 여전히 막는다 —
    //    `<video>` 가 있다면 반드시 `content` prop(=어드민 배너)에서만 소스를 받아야 한다.
    if (/<video/.test(def)) {
      expect(def).toMatch(/content\?\.videoUrl\s*\?/)      // 렌더 조건이 어드민 값이다
      expect(def).toMatch(/src=\{content\.videoUrl\}/)       // 소스도 어드민 값이다(하드코딩 금지)
    }
    // ② 외부 주소를 코드에 박지 않는다(출처 불명 이미지 유입 경로 차단 — 2026-08-04 워터마크 사고).
    expect(def).not.toMatch(/["'`(]https?:\/\//)
    // ③ 사진을 쓴다면 반드시 리사이저를 거친다(원본 1MB 직결 금지) — 이게 "무겁지 않게"의 핵심이다.
    if (/<img/.test(def)) {
      expect(def).toMatch(/cfImage\(/)
      /**
       * 🔄 2026-08-19 정정: 여기 원래 `loading="lazy"` 를 요구했다. **그게 틀렸다.**
       *   근거였던 "히어로 카피/검색보다 먼저 받을 이유가 없다" 는 히어로가 장식이던 시절의 말이고,
       *   지금 이 사진은 **첫 화면 최상단 = 사실상 LCP 요소**다. lazy 로 두면 브라우저가 다른 자원을
       *   다 받은 뒤에야 시작해 늦게 나타난다(대표 신고: "히어로에 있는 사진 이미지도 마찬가지고").
       *   ⇒ 즉시 로드로 바꾼다. **무게 보호는 ①영상 금지 ②하드코딩 URL 금지 ③리사이저 필수**가
       *     계속 담당한다 — 리사이즈된 900px 한 장이라 eager 여도 무겁지 않다.
       */
      expect(def).toMatch(/loading="eager"/)
      expect(def).not.toMatch(/loading="lazy"/)
    }
  })

  /**
   * 🖼️ 2026-08-27 — 금지의 **축이 바뀌었다**: "데모냐" → "사진 출처가 우리냐".
   *
   * 원래 규칙은 "데모는 홈 얼굴로 쓰지 않는다"(2026-08-04 타사 워터마크 보도사진 사고의 처방).
   * 그런데 라이브 카탈로그가 100% 데모가 되자 그 규칙이 **히어로를 영구히 빈 색면**으로 만들었다
   * (실측: 시드 50/50 데모 · 어드민 배너 0건 → 사진 소스가 아예 없음. 대표 신고의 실체).
   *
   * 사고의 원인은 *데모라는 사실*이 아니라 **남의 사진**이었다. 그래서 우리 버킷(R2)에서 온 것만
   * 마지막 수단으로 허용한다 — 실상품은 여전히 먼저 이기고, 외부 호스트 사진은 어느 단계에서도 안 온다.
   */
  it('🔴 히어로 사진: 실상품 우선 · 데모는 마지막 수단 · 남의 사진은 절대 안 쓴다', () => {
    const def = code('src/components/home/HomeHeroDefault.tsx')
    if (!/<img/.test(def)) return  // 사진을 안 쓰는 형태로 되돌아가면 이 항목은 무의미
    /**
     * 🖼️ 2026-09-03 — 시드 읽기가 `useHeroPhoto` 로 **옮겨졌다**(하드로드 시드 + 홈 피드 캐시 폴백).
     *   원래 이 줄은 컴포넌트 파일에 시드 문자열이 있는지만 봤는데, 그건 *어디서 읽느냐*를 파일로
     *   못박는 것이라 SSOT 를 옮기자마자 깨졌다. 의도는 "히어로 사진의 출처가 우리 시드"이므로
     *   그 훅을 보되, **컴포넌트가 그 훅을 실제로 쓰는지**까지 함께 고정한다(더 강한 계약).
     */
    expect(def).toMatch(/useHeroPhoto\(/)
    expect(code('src/components/home/useHeroPhoto.ts')).toMatch(/__SSR_INITIAL_MAIN__/)
    /**
     * ⚠️ 2026-08-29: **고르는 규칙 자체는 이 컴포넌트에서 빠졌다** — 워커도 같은 사진을 골라야
     *   히어로를 preload 할 수 있어서 `shared/home-hero-photo` 가 SSOT 가 됐다.
     *   그러니 규칙은 그 파일에서 검사한다(여기서만 보면 규칙이 옮겨간 걸 사고로 오인한다).
     */
    //   2026-09-03: 그 SSOT 를 부르는 자리도 훅으로 옮겼다(위 주석과 같은 이유 — 파일이 아니라 규칙을 본다).
    expect(code('src/components/home/useHeroPhoto.ts')).toMatch(/pickHeroPhotoFromSeedJson/)
    const rule = code('src/shared/home-hero-photo.ts')
    expect(rule).toMatch(/demo-deal-/)                // 데모를 여전히 분간한다(= 뒤로 미룬다)
    // 데모 분기는 **우리 호스트일 때만** 후보로 잡는다 — 이 조건이 사라지면 워터마크 사고가 돌아온다.
    expect(rule).toMatch(/isOwnMedia\(img\)/)
    expect(rule).toMatch(/\/api\/media\//)
    expect(rule).toMatch(/media\\?\.ur-team\\?\.com/)
    // 실상품이 나오면 즉시 반환한다(데모 후보를 들고 계속 도는 게 아니라).
    expect(rule).toMatch(/return hit/)
  })

  /**
   * 🔎 2026-08-19 (대표 — *"그 부분엔 검색창이 없어야 할 것 같어"*): 히어로에서 검색을 뺐다.
   *   이 항목이 원래 지키던 건 "검색"이 아니라 **"히어로가 장식으로 끝나지 않는다"** 였다.
   *   검색은 헤더 2행 개편으로 상단 46px 대형 검색바가 생겨 중복이 됐고, 히어로가 실제로 하는
   *   일은 이제 **위치 설정 + 지도 진입**이다. 그래서 판정 대상만 바꾼다(규칙은 그대로).
   */
  it('기본 히어로가 장식으로 끝나지 않는다 — 위치·지도 진입점을 갖는다', () => {
    const def = code('src/components/home/HomeHeroDefault.tsx')
    expect(def).toMatch(/<PcHomeLocationBar/)     // 지역 선택 · 현 위치
    expect(def).toMatch(/to="\/map"/)             // 지도 진입
    // 그리고 검색은 **여기 있으면 안 된다** — 헤더 검색바와 두 벌이 되면 반드시 갈린다.
    expect(def).not.toMatch(/\/search\?q=/)
  })

  /**
   * 🗺️ 위치 컨트롤이 홈에 **한 벌**만 있어야 한다. 통합형 히어로 이전엔 히어로 아래 흰 패널에
   *   또 있었고, 그때는 "어느 쪽이 진짜 선택인가"가 화면상 모호했다(둘 다 같은 state 를 쓰지만
   *   사용자는 두 개로 본다). 히어로로 흡수한 뒤에도 누군가 패널을 되살리면 그 상태로 되돌아간다.
   */
  it('위치바는 홈에 한 벌뿐 — PcHomePage 가 직접 그리지 않는다', () => {
    expect(code('src/pages/pc-home/PcHomePage.tsx')).not.toMatch(/<PcHomeLocationBar/)
  })

  it('기본 히어로 배경에 블룸·빛줄기 그라디언트가 없다', () => {
    const css = read('src/index.css')
    // 🎫 2026-09-02: 블룸·빛줄기 자체가 사라졌다(대표 "그라데이션 안 맞는다") — 남아 있으면 위반.
    expect(css).not.toMatch(/ur-hero-bloom|ur-hero-sweep/)
    expect(read('src/components/home/HomeHeroDefault.tsx')).not.toMatch(/radial-gradient|ur-hero-bloom|ur-hero-sweep/)
  })

  it('서버가 상품 0건 섹션을 목록에서 뺀다 (홈에 제목만 남는 빈 줄 금지)', () => {
    const src = code('src/features/sections/api/sections.routes.ts')
    expect(src).toMatch(/\.filter\(s\s*=>\s*\(s\.products[^)]*\)\.length\s*>\s*0\)/)
  })

  it('배너/섹션 블록은 세로 여백을 아래(pb)로만 갖는다 — 비었을 때 유령 여백 방지', () => {
    const strip = code('src/components/home/HomeBannerStrip.tsx')
    const sections = code('src/components/home/HomeSections.tsx')
    expect(strip).not.toMatch(/className="pt-/)
    expect(sections).not.toMatch(/<section className="pt-/)
  })
})

describe('③ 되돌리기 — 플래그 하나로 전부 꺼진다', () => {
  it('PcHomePage 의 쇼케이스 렌더는 **하나도 빠짐없이** 플래그 블록 안에 있다', () => {
    const page = code('src/pages/pc-home/PcHomePage.tsx')

    // ⚠️ "플래그가 파일 어딘가에 있다"로는 못 잡는다 — import 줄이 늘 먼저 나와서
    //    게이트를 통째로 지워도 초록이 뜬다(이 테스트를 만들 때 실제로 그랬다).
    //    그래서 게이트 **블록의 범위**를 중괄호로 실제 계산해 렌더 위치를 대조한다.
    const gated: Array<[number, number]> = []
    for (let i = page.indexOf('HOME_SHOWCASE_ENABLED &&'); i > -1; i = page.indexOf('HOME_SHOWCASE_ENABLED &&', i + 1)) {
      const open = page.lastIndexOf('{', i)
      if (open < 0) continue
      let depth = 0
      for (let j = open; j < page.length; j++) {
        if (page[j] === '{') depth++
        else if (page[j] === '}' && --depth === 0) { gated.push([open, j]); break }
      }
    }
    expect(gated.length).toBeGreaterThan(0)

    // ⚠️ 2026-08-19 — 히어로는 **일부러 게이트 밖**이다. 위치·지도 칩이 히어로 안으로 들어갔기
    //    때문에, 플래그를 끄면 홈에서 지역 선택·현 위치·지도 진입이 통째로 사라진다(칩이 여기
    //    말고는 없다). 되돌리기 규칙이 지배하는 건 **편성 콘텐츠**(①섹션·③배너)이고, 히어로의
    //    편성 콘텐츠(어드민 배너)는 없으면 기본값으로 그려진다 — 아래 별도 항목이 그걸 고정한다.
    const renders: number[] = []
    // 🧩 2026-10-14 시안 4: PC 편성 콘텐츠 = 큰 배너(`PcHeroBanners`) + 가로 배너(`HomeBannerStrip wide`).
    for (const comp of ['PcHeroBanners', 'HomeSections', 'HomeBannerStrip']) {
      const re = new RegExp(`<${comp}\\b`, 'g')
      for (let m = re.exec(page); m; m = re.exec(page)) renders.push(m.index)
    }
    expect(renders.length).toBeGreaterThanOrEqual(2) // 두 컴포넌트가 실제로 배선돼 있을 것

    const ungated = renders.filter(i => !gated.some(([a, b]) => i > a && i < b))
    expect(ungated).toEqual([])
  })

  /**
   * 🧩 2026-10-14 시안 4: 히어로가 사라지고 위치 칩은 **탐색 패널 왼쪽 필터**로 옮겼다.
   *   불변식은 그대로다 — 플래그를 꺼도 지역 선택·현 위치·지도 진입이 홈에서 사라지면 안 된다.
   */
  it('위치 컨트롤(왼쪽 필터)은 플래그와 무관하게 항상 그려진다', () => {
    const page = code('src/pages/pc-home/PcHomePage.tsx')
    const at = page.indexOf('<PcFeedSidebar')
    expect(at).toBeGreaterThan(-1)
    expect(page.slice(Math.max(0, at - 200), at)).not.toMatch(/HOME_SHOWCASE_ENABLED\s*&&\s*$/)
    expect(page).toMatch(/<PcFeedSidebar[\s\S]{0,200}onLocate=\{handleLocate\}/)
    expect(code('src/pages/pc-home/PcFeedSidebar.tsx')).toContain('to="/map"')
  })

  it('플래그가 feature-flags SSOT 에 있다', () => {
    expect(code('src/shared/feature-flags.ts')).toMatch(/export const HOME_SHOWCASE_ENABLED\s*=/)
  })
})

describe('④ 상품 선정 — 홈 피드와 같은 조건 + 몰 격리', () => {
  const rules = code('src/features/sections/api/section-rules.ts')

  // 🧭 2026-09-03: 조건이 **별칭으로 매개변수화**됐다(`conds('p' | 'p2')`) — 인기순의 정규화 분모를
  //   본문과 **같은 조건**으로 구하려면 같은 빌더를 두 별칭에 써야 하기 때문이다.
  //   그래서 아래 검사는 리터럴 `p.` 와 템플릿 `${a}.` 를 **둘 다** 받는다. 지키는 것은 표기가 아니라
  //   "그 조건이 쿼리에 붙어 있는가"다. 한 표기만 고집하면 규칙을 지켰는데 빨간불이 된다(오늘 두 번 겪었다).
  const AL = String.raw`(?:p|\$\{a\})`

  it('규칙 쿼리에 본진 몰 격리(mainScopeFor)가 있다', () => {
    expect(rules).toMatch(/mainScopeFor\(\s*env\.DB\s*,\s*'products'/)
    // 변수명(`${productScope}`)이 아니라 **쿼리 템플릿 안에서 호출·보간되는가**를 본다.
    expect(rules).toMatch(/\$\{(productScope|await mainScopeFor\()/)
  })

  it('규칙 쿼리 WHERE 가 홈 피드 조건을 그대로 쓴다', () => {
    expect(rules).toMatch(new RegExp(`${AL}\\.is_active\\s*=\\s*1`))
    expect(rules).toMatch(new RegExp(`${AL}\\.group_buy_status\\s*=\\s*'active'`))
    // 도매 원본 제외는 SSOT 상수로 모였다(2026-09-03) — 인라인 문자열도 상수 호출도 인정한다.
    expect(rules).toMatch(/is_supply_product|consumerVisibleProductSql\(/)
    expect(rules).toMatch(new RegExp(`${AL}\\.category IN`))
  })

  it('수동 섹션 쿼리에도 몰 격리가 있다', () => {
    const routes = code('src/features/sections/api/sections.routes.ts')
    expect(routes).toMatch(/mainScopeFor\(\s*DB\s*,\s*'products'\s*,\s*'p'\s*\)/)
    expect(routes).toMatch(/\$\{productScope\}/)
  })

  it('ORDER BY 는 화이트리스트에서만 온다 — source 문자열이 SQL 에 직접 안 들어간다', () => {
    // `${q.source}` 나 `${source}` 가 쿼리 템플릿에 끼면 즉시 위반.
    expect(rules).not.toMatch(/ORDER BY[^`]*\$\{\s*(q\.)?source\s*\}/)
    expect(rules).toMatch(/RULES\[source\]/)
  })
})

describe('⑤ 카드 링크는 canonicalDetailPath SSOT — 손으로 찍지 않는다', () => {
  it('카드가 SSOT 로 목적지를 정한다 (하드코딩 분기 금지)', () => {
    // 🔄 2026-08-19 갱신: 섹션이 자체 카드를 갖고 있던 구조가 **피드 카드 재사용**으로 바뀌었다
    //   (대표 신고 "섹션 카드와 동네딜 카드가 다르네"). 그래서 이 파일에는 링크 생성 코드가 없고,
    //   목적지 판정은 그 카드가 한다 — 검사 대상도 함께 옮긴다. 불변식 자체는 그대로:
    //   **홈 섹션 카드의 목적지는 손으로 찍지 않는다.**
    const src = code('src/components/home/HomeSections.tsx')
    const card = code('src/pages/main-home/GroupBuyFeedCard.tsx')
    expect(card).toMatch(/canonicalDetailPath\(/)
    // 손으로 찍은 삼항(`? '/vouchers/..' : '/group-buy/..'`)이 되살아나면 숙소가 틀린 상세로 간다.
    expect(src).not.toMatch(/\?\s*`\/vouchers\//)
    expect(card).not.toMatch(/\?\s*`\/vouchers\//)
    // 섹션이 다시 자기 카드를 만들면(=두 카드가 갈리면) 여기서 걸린다.
    // ⚠️ **`import` 줄이 아니라 렌더(JSX)를 본다.** 처음엔 `/GroupBuyFeedCard/` 로 썼다가
    //    카드를 `<div>` 로 바꿔도 초록이 뜨는 걸 되돌려-검증에서 잡았다 — import 는 남으니까.
    expect(src, '홈 섹션은 피드와 같은 카드를 렌더해야 한다').toMatch(/<GroupBuyFeedCard\b/)
  })

  it('판정에 필요한 컬럼(deal_only·category)을 SELECT 가 싣는다', () => {
    // 화면에 안 쓰이는 컬럼이라 "정리" 하다 빠지기 쉽다 — 빠지면 교환권이 이용권 상세로 간다.
    const rules = code('src/features/sections/api/section-rules.ts')
    expect(rules).toMatch(/p\.deal_only/)
    expect(rules).toMatch(/p\.category,/)
  })
})

describe('⑥ 옛 배너가 저절로 뜨지 않는다 · 자리 필터', () => {
  const src = code('src/features/banners/api/banners.routes.ts')

  it('🔴 자리 컬럼 ALTER 에 DEFAULT 가 없다 (기존 행이 자리를 얻으면 안 된다)', () => {
    // SQLite 는 ADD COLUMN 의 DEFAULT 를 **기존 행에도** 적용한다 — 그래서 기본값을 주면
    // 예전에 올린 배너가 전부 그 자리를 차지한 것으로 읽힌다(2026-08-04 라이브 사고).
    expect(src).toMatch(/ADD COLUMN banner_slot TEXT`/)
    expect(src).not.toMatch(/ADD COLUMN banner_slot TEXT DEFAULT/)
  })

  it('🔴 자리 필터가 엄격 일치다 (COALESCE 로 기본값을 씌우지 않는다)', () => {
    expect(src).toMatch(/AND banner_slot = \?/)
    expect(src).not.toMatch(/COALESCE\(banner_slot/)
  })

  it('클라이언트도 미지정을 기본 자리로 승격시키지 않는다', () => {
    const hook = code('src/components/home/useHomeBanners.ts')
    expect(hook).toMatch(/parseBannerSlot\(b\.banner_slot\)/)
    expect(hook).toMatch(/banner_slot === slot/)
  })

  it('type 쿼리 파라미터는 화이트리스트를 통과한 값만 쓴다', () => {
    expect(src).toMatch(/isBannerSlot\(slotRaw\)/)
  })

  it('컬럼 ALTER 는 요청마다가 아니라 WeakSet 메모이즈 뒤에 있다 (per-request DDL 금지)', () => {
    expect(src).toMatch(/WeakSet<D1Database>/)
    // 🌏 2026-10-15: 키가 `dbKey(DB)` — 읽기 복제 세션은 요청마다 새 객체라 원본으로 메모한다(불변식 그대로).
    expect(src).toMatch(/_bannerColsReady\.has\(dbKey\(DB\)\)/)
  })

  it('어드민 저장 경로도 같은 ensureBannerColumns 를 쓰고, 미지정을 null 로 저장한다', () => {
    const admin = code('src/features/admin/api/admin-banners.routes.ts')
    expect(admin).toMatch(/ensureBannerColumns/)
    expect(admin).toMatch(/parseBannerSlot\(banner_slot\)/)
  })

  it('배너 1~2장이면 3열 그리드에 홀로 서지 않는다', () => {
    // 대표 신고 화면: 1장이 3열 그리드의 1/3 폭에 들어가 가로로 긴 이미지가 잘렸다.
    const strip = code('src/components/home/HomeBannerStrip.tsx')
    expect(strip).toMatch(/banners\.length === 1 \? 'grid-cols-1'/)
  })

  it('영상 URL 도 이미지와 같은 URL 검증을 탄다', () => {
    const admin = code('src/features/admin/api/admin-banners.routes.ts')
    expect(admin).toMatch(/validateImageUrl\(video_url\)/)
  })
})

describe('⑦ 어드민 도달성 — 만들 수 있어야 존재한다', () => {
  it('홈 섹션 관리 페이지가 라우트와 nav 양쪽에 있다', () => {
    expect(code('src/routes/admin.routes.tsx')).toMatch(/path="\/admin\/home-sections"/)
    expect(code('src/components/admin/admin-nav-config.ts')).toMatch(/'\/admin\/home-sections'/)
  })

  it('새 컬럼이 정비 레인(repair-schema)에도 등재돼 있다', () => {
    // 파일이 아니라 *레인*을 읽는다 — 표 정의가 `repair-schema/aux-tables.ts` 로 갈렸다.
    const repair = readRepairLane()
    for (const name of [
      'banners.banner_slot', 'banners.video_url',
      'homepage_sections.source', 'homepage_sections.limit_count', 'homepage_sections.more_href',
    ]) {
      expect(repair).toContain(name)
    }
  })

  it('비공개 어드민 경로라 robots 가 이미 /admin 을 막고 있다', () => {
    expect(read('public/robots.txt')).toMatch(/Disallow:\s*\/admin/)
  })
})

describe('⑨ 어드민 편집 — 직접 고르기 · 순서 변경 (2026-08-04 대표 요청)', () => {
  const page = code('src/pages/admin/AdminHomeSectionsPage.tsx')
  const picker = code('src/pages/admin/home-sections/SectionProductPicker.tsx')
  const routes = code('src/features/sections/api/sections.routes.ts')

  it('직접 고르기(manual) 섹션에만 상품 담기 버튼이 뜬다', () => {
    // 규칙 섹션은 서버가 채우므로 담기 버튼이 뜨면 안 된다(눌러도 반영이 안 돼 혼란만 준다).
    expect(page).toMatch(/src === 'manual' &&[\s\S]{0,400}상품 담기/)
  })

  it('담긴 상품 0건인 manual 섹션은 "홈 미노출" 로 표시된다', () => {
    // 서버가 빈 줄을 빼는 건 옳지만, 어드민이 그 이유를 모르면 고장으로 읽는다.
    expect(page).toMatch(/홈 미노출/)
  })

  it('피커가 순서를 바꾸고 그 순서대로 저장한다 (배열 순서 = 홈 순서)', () => {
    expect(picker).toMatch(/product_ids: picked\.map\(p => p\.id\)/)
    expect(picker).toMatch(/\[next\[i\], next\[j\]\] = \[next\[j\]!, next\[i\]!\]/)
  })

  it('피커가 상한(SECTION_MAX_LIMIT)을 넘겨 담지 못하게 막는다', () => {
    expect(picker).toMatch(/picked\.length >= SECTION_MAX_LIMIT/)
  })

  it('피커가 조회 실패와 "결과 0건" 을 구분한다', () => {
    // 둘 다 빈 목록으로 보이면 원인을 못 찾는다(check-query-iserror 와 같은 이유).
    expect(picker).toMatch(/isError/)
  })

  it('섹션 순서 변경이 배열 순서를 그대로 서버로 보낸다', () => {
    expect(page).toMatch(/api\.post\('\/api\/sections\/reorder', \{ section_ids: next\.map\(s => s\.id\) \}\)/)
  })

  it('모든 변경(생성·수정·삭제·상품·순서)이 공개 홈 캐시를 비운다', () => {
    // 안 비우면 최대 120초 동안 "바꿨는데 홈에 없다" 가 되고 그건 고장과 구분되지 않는다.
    const calls = routes.match(/invalidateSectionsCache\(/g) ?? []
    expect(calls.length).toBeGreaterThanOrEqual(7) // 정의 1 + 호출 6
  })
})

describe('⑩ 섹션 수정 — 만든 뒤에 고칠 수 있어야 한다 (2026-08-04 "없는 것도 다")', () => {
  const page = code('src/pages/admin/AdminHomeSectionsPage.tsx')
  const form = code('src/pages/admin/home-sections/SectionForm.tsx')

  it('생성과 수정이 같은 폼 컴포넌트를 쓴다', () => {
    // 두 벌로 두면 한쪽에만 필드가 추가돼 "만들 땐 되는데 고칠 땐 안 되는" 필드가 생긴다.
    const uses = page.match(/<SectionForm\b/g) ?? []
    expect(uses.length).toBe(2)
    expect(page).toMatch(/mode="create"/)
    expect(page).toMatch(/mode="edit"/)
  })

  it('생성과 수정이 같은 payload 빌더를 쓴다', () => {
    const calls = page.match(/toPayload\(v\)/g) ?? []
    expect(calls.length).toBe(2)
    expect(page).toMatch(/api\.put\(`\/api\/sections\/\$\{editing\.id\}`, toPayload\(v\)\)/)
  })

  it('수정 폼이 서버 값으로 채워진다 (빈 폼으로 열려 기존 설정을 날리지 않게)', () => {
    expect(page).toMatch(/initial=\{toFormValue\(editing\)\}/)
    expect(page).toMatch(/source: \(s\.source \|\| DEFAULT_SECTION_SOURCE\)/)
  })

  it('쓰이지 않는 layout 필드는 폼에 노출하지 않는다', () => {
    // DB 컬럼은 있지만 홈 렌더가 안 쓴다 — 고를 수는 있는데 아무 일도 안 일어나는 스위치는
    // 없는 것보다 나쁘다. 홈이 layout 을 실제로 쓰게 되면 그때 폼에 추가할 것.
    expect(form).not.toMatch(/name="layout"|form\.layout/)
  })
})

describe('⑪ 홈이 기본으로 시안 모양이어야 한다 (2026-08-04 "시안이랑 완전 다르잖아")', () => {
  const seed = code('src/features/sections/api/section-seed.ts')
  const routes = code('src/features/sections/api/sections.routes.ts')

  it('기본 노출 줄이 시드로 존재한다', () => {
    // 기능만 넣고 섹션을 안 만들면 홈은 "틀만 있고 안이 빈" 화면이 된다 — 그게 실제로 났다.
    // ⚠️ '오늘 마감 임박' 은 2026-08-04 대표 지시로 제외("아예 필요없어") — ⑫ 에서 부재를 고정한다.
    for (const t of ['지금 인기 이용권']) {
      expect(seed).toContain(t)
    }
  })

  it('시드는 규칙 섹션만 넣는다 (manual 은 담긴 상품이 없어 어차피 홈에서 빠진다)', () => {
    expect(seed).not.toMatch(/source: 'manual'/)
  })

  it('시드가 기존 섹션을 덮지 않는다 (제목이 같으면 건너뛴다)', () => {
    expect(seed).toMatch(/if \(existing\.has\(s\.title\)\) continue/)
    expect(seed).not.toMatch(/\bDELETE FROM homepage_sections\b/)
    // 🚑 2026-08-17 v2 heal 예외: UPDATE 는 **값이 정확히 '/group-buy'(홈 리다이렉트 별칭 — 어떤
    // 의도로도 옳을 수 없는 죽은 링크)인 more_href 정정** 하나만 허용한다. 제목/부제/규칙을 덮는
    // UPDATE 는 여전히 금지 — "대표 편집 보존"이 이 가드의 본질이다. 여기 걸리면 heal 이 아니라
    // 편집 덮어쓰기를 넣은 것이니 시드 철학(주석 상단)을 다시 읽을 것.
    const updates = seed.match(/UPDATE homepage_sections[^`]*/g) ?? []
    // 2026-12-22 v3: 시드가 넣은 부제가 사실이 아니어서(판매가 거의 없는데 '많이 팔린 순') 그 문장과 정확히 같은 값만 바꾼다.
    // 대표가 고친 부제는 문장이 다르므로 안 건드린다. 허용은 이 두 모양뿐이다.
    const ALLOWED = /SET more_href = '[^']*' WHERE more_href = '\/group-buy'|SET subtitle = \? WHERE subtitle = '많이 팔린 순으로 모았어요'$/
    expect(updates.length).toBeLessThanOrEqual(2)
    for (const u of updates) {
      expect(u).toMatch(ALLOWED)
    }
  })

  it('시드가 **홈 조회** 경로에서 실행된다 (어드민이 안 열어도 떠야 한다)', () => {
    // ⚠️ "파일 어딘가에 호출이 있다"로는 못 잡는다 — 어드민 목록에도 같은 호출이 있어서
    //    홈 경로에서 빼도 초록이 뜬다(이 테스트를 만들 때 실제로 그랬다).
    //    그래서 **공개 GET 블록 안**에 있는지를 위치로 확인한다.
    const publicStart = routes.indexOf("sectionsRoutes.get('/',")
    const adminStart = routes.indexOf("sectionsRoutes.get('/admin'")
    expect(publicStart).toBeGreaterThan(-1)
    expect(adminStart).toBeGreaterThan(publicStart)
    const publicBlock = routes.slice(publicStart, adminStart)
    expect(publicBlock).toMatch(/maybeSeedHomeSections\(/)
  })
})

describe('⑫ 배너 미디어 업로드 · 시드 조정 (2026-08-04 대표 3·4번)', () => {
  const up = code('src/features/upload/api/upload.routes.ts')
  const comp = code('src/pages/admin/banners/BannerMediaUpload.tsx')
  const page = code('src/pages/AdminBannersPage.tsx')
  const seed = code('src/features/sections/api/section-seed.ts')

  it('영상 업로드는 **어드민 전용** 엔드포인트다', () => {
    // 공용 /upload/image 에 영상 MIME 을 열면 모든 셀러가 영상을 올릴 수 있게 된다.
    expect(up).toMatch(/'\/upload\/banner-video'[\s\S]{0,120}requireAdmin\(\)/)
  })

  it('공용 이미지 업로드에 영상 MIME 이 새어들지 않았다', () => {
    const allowed = up.match(/const ALLOWED_MIME = new Set\(\[[^\]]*\]/)?.[0] ?? ''
    expect(allowed).not.toMatch(/video\//)
  })

  it('영상도 매직바이트로 검증한다 (확장자만 믿지 않는다)', () => {
    expect(up).toMatch(/detectVideoMime/)
    expect(up).toMatch(/0x1a, 0x45, 0xdf, 0xa3|0x1a && bytes\[1\] === 0x45/)
  })

  it('배너 폼이 이미지·영상 **둘 다** 업로더를 쓴다 (URL 수동입력만이면 대표가 못 쓴다)', () => {
    expect(page).toMatch(/<BannerMediaUpload kind="image"/)
    expect(page).toMatch(/<BannerMediaUpload kind="video"/)
  })

  it('업로더가 "저장 눌러야 반영" 을 알린다', () => {
    // 올리고 나가면 URL 만 채워진 채 사라진다 — 그걸 모르면 "왜 안 됐지" 가 된다.
    expect(comp).toMatch(/저장 버튼을 눌러야 반영/)
  })

  it("시드에서 '오늘 마감 임박' 이 빠졌다 (대표 \"아예 필요없어\")", () => {
    expect(seed).not.toMatch(/title: '오늘 마감 임박'/)
    expect(seed).toMatch(/title: '지금 인기 이용권'/)
  })

  it("시드에서 '주말에 떠나는 숙소' 가 빠졌다 (2026-10-14 대표 \"빼줘 아예. 모바일도 마찬가지고\")", () => {
    expect(seed).not.toMatch(/title: '주말에 떠나는 숙소'/)
  })
})

describe('⑧ 청크 — 홈 쇼케이스가 크리티컬 패스에 들어가지 않는다', () => {
  it('components/home 은 eager 청크(app-layout) 규칙에 걸리지 않는다', () => {
    // 2026-08-03 에 RegionLinkGrid 를 components/main/ 에 뒀다가 app-constants 를
    // 크리티컬 패스로 끌고 들어간 사고의 재발 방지.
    const vite = read('vite.config.ts')
    expect(vite).toMatch(/\/src\/components\/main\/'\)\)\s*return\s*'app-layout'/)
    expect(vite).not.toMatch(/\/src\/components\/home\/'\)\)\s*return\s*'app-layout'/)
    const baseline = JSON.parse(read('scripts/critical-chunks-baseline.json'))
    expect(baseline.chunks).not.toContain('app-components')
  })
})
