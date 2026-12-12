/**
 * 🔎 2026-12-12 크롤러(네이버 Yeti) SEO 묶음 — 라이브 실측으로 찾은 틈을 고친 것의 불변식.
 *
 * 실측(Yeti UA, 2026-12-12): `/pass/3123` 설명이 200자에서 단어 한가운데(`… 사용 불`)로 끊김 ·
 * `/pass` 제목 8건이 두 묶음으로 같음(가게 이름이 `입주청소` 로 같은 6곳) · `/faq`·`/terms`·`/refund`·
 * `/region/*`·`/stays`·`/urshorts` 크롤러 문서에 h1 이 둘 · 유어샵 설명 14~33자 · `/privacy` 본문이
 * 문장 한가운데서 시작 · 정적 표면 설명 39~77자.
 *
 * ⚠️ 이 시험이 못 보는 것: 라이브 HTML 자체(배포 뒤 `curl -A Yeti` 로 다시 잴 것) · 검색엔진이 실제로
 * 그 설명을 스니펫에 쓰는지(엔진이 정한다).
 */
import { describe, it, expect } from 'vitest'
import { clipMetaDescription, META_DESC_CLIP } from '@/utils/meta-description-pad'
import { passDetailDescription } from '@/shared/seo/detail-description'
import { passDetailTitle } from '@/shared/seo/detail-title'
import { joinFirstScreenNoscript } from '../../worker/utils/first-screen-join'
import { buildStaticSurfaceNoscript } from '../../worker/utils/crawler-noscript'
import { buildFaqFirstScreen } from '../../worker/utils/faq-first-screen'
import { buildLegalFirstScreen } from '../../worker/utils/legal-first-screen'
import { buildUrShortsFirstScreen } from '../../worker/utils/urshorts-first-screen'
import { buildRegionFirstScreen } from '../../worker/utils/region-first-screen'
import { ushopMetaDescription } from '@/shared/seo/ushop-description'
import { buildSellerSurfaceMeta } from '../../worker/utils/surface-ssr-meta'
import { SELLER_TERMS } from '@/pages/terms/seller-terms-content'
import { CONSUMER_TERMS } from '@/pages/terms/consumer-terms-content'
import { surfaceCopyFor } from '@/shared/seo/surface-copy'
import { CONSUMER_SURFACE_SEO, resolveConsumerSurfaceSeo, VOUCHER_FILTER_CATEGORIES } from '@/shared/seo/consumer-surfaces'
import { resolveRegionSeo } from '../../worker/utils/surface-ssr-meta'
import { stayMetaDescription } from '@/shared/seo/stay-description'
import { BLOG_LIST_DESCRIPTION } from '@/shared/seo/blog-list-seo'
import { voucherFacetNoscript } from '../../worker/utils/crawler-noscript'
import { voucherFacetPath } from '@/shared/seo/voucher-facet'
import { buildStayDetailMeta } from '../../worker/utils/detail-ssr-meta'
import { landingLinks } from '../../worker/utils/landing-seo'
import { siteFooterNoscriptFor } from '../../worker/utils/home-footer-noscript'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const readCode = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')

/** 끝이 단어 한가운데인가 — 마지막 글자가 한글 음절이고 그 뒤로 문장이 이어지던 자리. */
const endsCleanly = (s: string) => /([.!?다요음함됨]|\d|[A-Za-z)\]]|[가-힣]{2,})$/.test(s) && !/[\s,·•\-/|:]$/.test(s)

describe('⑤ 설명은 경계에서 자른다 (`/pass/3123` 이 `사용 불` 로 끝났다)', () => {
  const LIVE_3123 = {
    name: '[휴일도 부산점] 애견동반 찜질방 2인+반려견+식혜 세트',
    restaurant_name: '휴일도 부산점',
    restaurant_address: '부산 강서구 명지국제8로 20-2',
    price: 28000,
    original_price: 40000,
    category: 'etc_voucher',
    description: '성인 2인 + 반려견 1마리 입장권에 식혜까지 포함된 뽀야×휴일도 공동구매 세트\n- 구성: 성인 입장 2인 + 반려견 입장 1마리 + 식혜\n- 사용 기간: 27년 1월 31일까지\n- 12월 25일 / 1월 1일은 사용 불가\n- 매장 방문 시 이용권 QR 제시',
  }

  it('실측 문구가 155자 안 · 항목 경계에서 끝난다', () => {
    const d = passDetailDescription(LIVE_3123)
    expect(d.length).toBeLessThanOrEqual(160)
    expect(d.length).toBeGreaterThanOrEqual(80)
    expect(d).not.toMatch(/사용 불$/)
    expect(d.endsWith('식혜') || /[.!?]$/.test(d), d).toBe(true)
  })

  it('짧으면 byte-불변(공백 접기만)', () => {
    expect(clipMetaDescription('  짧은  설명입니다.  ')).toBe('짧은 설명입니다.')
  })

  it('문장 끝이 있으면 거기서 자른다', () => {
    const s = '가'.repeat(100) + '입니다. ' + '나'.repeat(80)
    expect(clipMetaDescription(s)).toBe('가'.repeat(100) + '입니다.')
  })

  it('문장 끝이 없으면 항목 구분에서, 구분 기호는 떼고', () => {
    const s = `${'가'.repeat(90)} - 구성 하나 • 구성 둘 · ${'나'.repeat(30)} 가나다라 마바사 아자차카 타파하 사용 불가`
    const out = clipMetaDescription(s)
    expect(out.length).toBeLessThanOrEqual(META_DESC_CLIP)
    expect(out, out).not.toMatch(/[\s,·•\-/|:]$/)
    expect(s.startsWith(out)).toBe(true)
  })

  it('구분이 없으면 띄어쓰기에서 — 글자 한가운데서 자르지 않는다', () => {
    const words = Array.from({ length: 60 }, (_, i) => `낱말${i}`).join(' ')
    const out = clipMetaDescription(words)
    expect(out.length).toBeLessThanOrEqual(META_DESC_CLIP)
    expect(words.startsWith(out)).toBe(true)
    expect(words[out.length]).toBe(' ')
    expect(endsCleanly(out)).toBe(true)
  })
})

describe('⑥-1 같은 가게 이름의 다른 매장이 같은 `/pass` 제목을 내지 않는다', () => {
  // 라이브 실측(sitemap 130건): `입주청소 30평대 (새집증후군 케어) 이용권 - 입주청소` 6건 · `이사청소 10평대 원룸 이용권 - 입주청소` 2건.
  const LIVE = [
    ['3083', '서울 강동구 구천면로42길 8'], ['3040', '강원특별자치도 강릉시 경강로 2165'], ['3047', '서울 강서구 화곡로 429'],
    ['3062', '경기 수원시 영통구 영통로200번길 21'], ['2938', '서울 마포구 어울마당로 130'], ['2965', '서울 성동구 뚝섬로3길 11-5'],
  ] as const

  it('실측 6건이 전부 다른 제목 · 지역이 괄호로 붙는다', () => {
    const titles = LIVE.map(([, addr]) => passDetailTitle('입주청소 30평대 (새집증후군 케어)', '입주청소', addr))
    expect(new Set(titles).size).toBe(titles.length)
    expect(titles[0]).toBe('입주청소 30평대 (새집증후군 케어) 이용권 - 입주청소 (서울 강동구)')
  })

  it('가게 이름이 이미 그 시군구를 말하면 되풀이하지 않는다', () => {
    expect(passDetailTitle('한우 모둠', '송파한우정육식당', '서울 송파구 삼학사로 83')).toBe('한우 모둠 이용권 - 송파한우정육식당')
  })

  it('주소가 없거나 못 읽으면 종전과 byte-동일', () => {
    expect(passDetailTitle('족발 세트', '가게')).toBe('족발 세트 이용권 - 가게')
    expect(passDetailTitle('족발 세트', '가게', '주소 미상')).toBe('족발 세트 이용권 - 가게')
    expect(passDetailTitle('족발 세트', '', '서울 마포구 어울마당로 130')).toBe('족발 세트 이용권 (서울 마포구) - 유어딜')
  })

  it('서버·클라가 주소를 함께 넘긴다 (한쪽만이면 Googlebot 과 Yeti 가 다른 제목)', () => {
    expect(readCode('src/worker/utils/detail-ssr-meta.ts')).toContain('passDetailTitle(name, store, d.restaurant_address)')
    const client = readCode('src/pages/GroupBuyDetailPage.tsx')
    expect(client.match(/passDetailTitle\(detail\.name, detail\.restaurant_name, detail\.restaurant_address\)/g)).toHaveLength(3)
  })
})

describe('⑥-2 첫 화면 + 크롤러 요약을 합친 문서에 제목(h1)이 정확히 하나', () => {
  const h1Count = (html: string) => (html.match(/<h1[\s>]/g) || []).length
  const LOADER = '<div style="min-height:100dvh"></div>'
  const SHORTS = JSON.stringify({ success: true, data: [{ video_id: 'abcdefghijk', title: '맛집 소개', product_id: 10, product_name: '돈까스', store_name: '가게', price: 9000 }] })
  const cases: Array<[string, string, string | null]> = [
    ['/faq', buildFaqFirstScreen(LOADER), null],
    ['/terms', buildLegalFirstScreen('/terms', LOADER), null],
    ['/refund', buildLegalFirstScreen('/refund', LOADER), null],
    ['/region/서울', buildRegionFirstScreen('/region/서울', null, LOADER), null],
    ['/urshorts', buildUrShortsFirstScreen(SHORTS, LOADER), SHORTS],
  ]

  it('검사 대상 첫 화면이 실제로 제목을 그린다 (빈 표면으로 통과하지 않게)', () => {
    expect(cases.length).toBeGreaterThanOrEqual(5)
    for (const [p, first] of cases) expect(h1Count(first), `${p} 첫 화면 h1`).toBe(1)
  })

  it.each(cases)('%s — 실측 결함(h1 둘)이 사라진다', (path, first, seed) => {
    const ns = buildStaticSurfaceNoscript(path, seed)
    expect(h1Count(first + ns), `${path} 종전 조립(재현)`).toBeGreaterThanOrEqual(h1Count(ns) > 0 ? 2 : 1)
    expect(h1Count(joinFirstScreenNoscript(first, ns)), `${path} 합친 문서`).toBe(1)
  })

  it('noscript 의 나머지 본문은 byte 그대로 · 제목뿐이면 빈 noscript 를 남기지 않는다', () => {
    expect(joinFirstScreenNoscript('<h1>가</h1>', '<noscript><h1>나</h1><p>본문</p></noscript>')).toBe('<h1>가</h1><noscript><p>본문</p></noscript>')
    expect(joinFirstScreenNoscript('<h1 class="x">가</h1>', '<noscript><h1>나</h1></noscript>')).toBe('<h1 class="x">가</h1>')
  })

  it('첫 화면에 제목이 없으면 종전과 byte-동일 (noscript 제목이 유일한 제목)', () => {
    const ns = '<noscript><h1>지도</h1><p>본문</p></noscript>'
    expect(joinFirstScreenNoscript('<div>지도 껍데기</div>', ns)).toBe('<div>지도 껍데기</div>' + ns)
    expect(joinFirstScreenNoscript('<h2>소제목</h2>', ns)).toBe('<h2>소제목</h2>' + ns)
  })

  it('워커의 아홉 조립 자리가 전부 이 함수를 거친다 (맨 + 로 되돌아가지 않는다)', () => {
    const idx = readCode('src/worker/index.ts')
    for (const v of ['stays', 'region', 'life', 'shorts', 'map', 'search', 'faq', 'legal', 'landing']) {
      expect(idx, `${v} 조립`).toContain(`joinFirstScreenNoscript(${v}First, ${v}Ns)`)
      expect(idx, `${v} 맨 + 조립`).not.toContain(`${v}First + ${v}Ns`)
    }
  })
})

describe('① 유어샵 설명이 진열을 말한다 (라이브 14~33자 → 80~160자)', () => {
  // 라이브 시드에서 옮긴 필드만(2026-12-12 `/api/curators/jiwon1228` · `/api/sellers/store_.../public`).
  const PINS = [
    { product_name: '소금빵 5개 세트', price: 12400, original_price: 14000, category: 'meal_voucher', restaurant_name: '엔트로피', deal_only: 0 },
    { product_name: '숙성 삼겹살 2인 세트 (된찌 포함)', price: 36900, original_price: 46000, category: 'meal_voucher', restaurant_name: '뼈로구이 동탄기흥점', deal_only: 0 },
    { product_name: '달빛한스푼 닭도리탕', price: 31000, original_price: 35000, category: 'meal_voucher', restaurant_name: '달빛한스푼', deal_only: 0 },
    { product_name: '커플석 3시간 + 음료 2잔', price: 22200, original_price: 35000, category: 'etc_voucher', restaurant_name: '벌툰 몽유도원 제주시청점', deal_only: 0 },
  ]
  const SELLER = { name: '홍대돈까스', bio: null, products: [{ name: '홍대 돈가스 버크셔 프리미엄 돈가스 1인 세트', price: 7500, original_price: 14500, discount_rate: 0, category: 'meal_voucher', restaurant_name: '홍대돈까스', deal_only: 0 }] }
  const inBand = (d: string) => d.length >= 80 && d.length <= 160

  it('핀 유어샵 — 개수·가게·상품·판매가, 80~160자, 단어 한가운데서 끝나지 않는다', () => {
    const d = ushopMetaDescription('정지원', '전국의 맛집을 소개합니다.', PINS, true)
    expect(inBand(d), `${d.length}자: ${d}`).toBe(true)
    expect(d).toContain('이용권 4개')
    expect(d).not.toContain('식사 이용권 4개') // 하나가 기타 이용권이다 — 업종을 단정하지 않는다
    expect(d).toContain('엔트로피 소금빵 5개 세트 12,400원(11% 할인)')
    expect(d).toMatch(/[.)]$/)
  })

  it('사업자 유어샵(/s/) — 서버 메타가 같은 함수를 지나 상품·가격을 싣는다', () => {
    const m = buildSellerSurfaceMeta(JSON.stringify({ data: SELLER }), 'https://urdeal.kr', '/s/store_x')
    expect(m?.description).toBe(ushopMetaDescription('홍대돈까스', null, SELLER.products, false))
    expect(inBand(m!.description), `${m!.description.length}자`).toBe(true)
    expect(m!.description).toContain('식사 이용권 1개')
    expect(m!.description).toContain('7,500원(48% 할인)')
    expect(m!.description.match(/홍대돈까스/g)?.length, '가게 이름을 두 번 말한다').toBe(1)
  })

  it('교환권은 딜로 적는다 · 진열이 비면 종전 폴백 + 서비스 한 줄', () => {
    expect(ushopMetaDescription('가', null, [{ name: '츄파춥스', price: 300, category: 'convenience', deal_only: 1, restaurant_name: null }], true)).toContain('츄파춥스 300딜')
    const empty = ushopMetaDescription('현정', null, [])
    expect(empty.startsWith('현정 유어샵. 현정님이 고른 교환권·이용권 모음.')).toBe(true)
    expect(inBand(empty), `${empty.length}자`).toBe(true)
  })

  it('서버 두 자리와 클라 두 화면이 같은 함수를 부른다', () => {
    expect(readCode('src/worker/index.ts')).toContain('const cDesc = ushopMetaDescription(cName,')
    expect(readCode('src/pages/CuratorPage.tsx')).toContain('description={ushopMetaDescription(')
    expect(readCode('src/pages/SellerPublicPage.tsx')).toContain('description={ushopMetaDescription(')
  })
})

describe('② 법정 문서 크롤러 본문이 실제 정책 글이다', () => {
  const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

  it('/privacy — 첫 문장이 처음부터 실리고(한가운데서 시작하지 않는다) 본문이 3천 자를 넘는다', () => {
    const body = text(buildStaticSurfaceNoscript('/privacy'))
    expect(body.length, `${body.length}자`).toBeGreaterThan(3000)
    expect(body).toContain('유어팀(상호명: 유어팀, 대표자: 정지원, 이하 "회사")은 다음의 목적을 위하여 개인정보를 처리합니다.')
    expect(surfaceCopyFor('/privacy')!.lines.some((l) => l.startsWith('처리하고 있는 개인정보는')), '문장 한가운데서 시작하는 줄이 돌아왔다').toBe(false)
    for (const h of ['1. 개인정보의 처리 목적', '5. 개인정보처리의 위탁', '10. 권익침해 구제방법']) expect(body).toContain(h)
  })

  it('/terms/seller — 첫 화면이 없으니 noscript 가 문서 전문을 싣는다(문서 자체에서 파생)', () => {
    const ns = buildStaticSurfaceNoscript('/terms/seller')
    const body = text(ns)
    expect(body.length, `${body.length}자`).toBeGreaterThan(2000)
    for (const s of SELLER_TERMS.sections) {
      expect(body).toContain(s.title)
      for (const p of [...(s.paras ?? []), ...(s.items ?? [])]) expect(body).toContain(p)
    }
    expect((ns.match(/<h1>/g) || []).length).toBe(1)
    expect(ns).toContain('<!--email_off-->') // 사업자 정보 줄의 이메일을 Cloudflare 가 가리지 않게
  })

  it('/terms(소비자) noscript 는 그대로 요약 — 전문은 서버 첫 화면이 그린다', () => {
    const ns = buildStaticSurfaceNoscript('/terms')
    for (const s of CONSUMER_TERMS.sections) for (const p of s.paras ?? []) expect(ns).not.toContain(p)
  })
})

describe('③ 짧던 메타 설명이 80~160자다 (라이브 39~77자 · 지역 59자 · 숙소 74자 · facet 57~66자)', () => {
  const inRange = (d: string, what: string) => {
    expect(d.length, `${what} 설명이 ${d.length}자다: ${d}`).toBeGreaterThanOrEqual(80)
    expect(d.length, `${what} 설명이 ${d.length}자다(스니펫에서 잘린다)`).toBeLessThanOrEqual(160)
  }

  it('색인 대상 정적 표면 전부', () => {
    const indexable = Object.entries(CONSUMER_SURFACE_SEO).filter(([, v]) => !v.noindex)
    expect(indexable.length).toBeGreaterThanOrEqual(15)
    for (const [p, v] of indexable) inRange(v.description, p)
  })

  it('교환권 카테고리 20쪽 — 길이 · 서로 다름', () => {
    const ds = VOUCHER_FILTER_CATEGORIES.map(c => resolveConsumerSurfaceSeo('/vouchers', `?category=${encodeURIComponent(c)}`, 'https://urdeal.kr')!.description)
    ds.forEach((d, i) => inRange(d, VOUCHER_FILTER_CATEGORIES[i]))
    expect(new Set(ds).size).toBe(ds.length)
  })

  it('지역 허브 · 시도 · 시군구 (서버 메타)', () => {
    for (const p of ['/region', '/region/서울', '/region/제주', '/region/서울/강남구', '/region/부산/해운대구']) {
      inRange(resolveRegionSeo(encodeURI(p), 'https://urdeal.kr')!.description, p)
    }
    // 클라 RegionPage · RegionIndexPage 가 같은 함수·상수를 쓴다(두 벌이면 마운트 때 바뀐다)
    expect(readCode('src/pages/region/RegionPage.tsx')).toContain('regionMetaDescription(label)')
    expect(readCode('src/pages/region/RegionIndexPage.tsx')).toContain('description={REGION_HUB_DESCRIPTION}')
  })

  it('숙소 상세 — 소개글이 없어도 110자 이상, 길어도 단어 중간에서 안 자른다, 서버 = 클라', () => {
    const product = { id: 1, restaurant_name: '모가스테이', name: '평일 1박', region_sido: '부산', region_sigungu: '해운대구', address: '부산 해운대구 우동 1', property_type: 'pension', avg_rating: 0, review_count: 0, description: '' }
    const rooms = [{ base_price_weekday: 69000 }, { base_price_weekday: 99000 }]
    const bare = stayMetaDescription(product, rooms)
    expect(bare.length).toBeGreaterThanOrEqual(110)
    expect(bare).toContain('모가스테이')
    expect(bare).toContain('69,000원')
    const long = stayMetaDescription({ ...product, description: '바다가 보이는 독채 펜션입니다 '.repeat(20) }, rooms)
    expect(long.length).toBeLessThanOrEqual(META_DESC_CLIP)
    expect(endsCleanly(long), long).toBe(true)
    const meta = (p: object) => buildStayDetailMeta(JSON.stringify({ success: true, data: { product: p, rooms } }), 'https://urdeal.kr', '/stays/1')!.description
    expect(meta(product)).toBe(bare)
    const withBody = { ...product, description: '바다가 보이는 독채 펜션입니다 '.repeat(20) }
    expect(meta(withBody), '소개글이 있는 숙소도 서버 = 클라').toBe(long)
    expect(readCode('src/pages/StayDetailPage.tsx')).toContain('description={stayMetaDescription(stay, seoRooms)}')
  })

  it('블로그 목록 — 서버와 클라가 한 벌', () => {
    inRange(BLOG_LIST_DESCRIPTION, '/blog')
    expect(readCode('src/worker/index.ts')).toContain('const bd = BLOG_LIST_DESCRIPTION;')
    expect(readCode('src/pages/BlogListPage.tsx')).toContain('description={BLOG_LIST_DESCRIPTION}')
  })

  it('FAQ — ko 번역이 SSOT 설명을 덮지 않는다', () => {
    const page = readCode('src/pages/FAQPage.tsx')
    expect(page).toContain("description={CONSUMER_SURFACE_SEO['/faq'].description}")
    expect(page).not.toContain("t('faq.seoDesc'")
  })

  it('상권 리포트 지역 쪽', () => {
    inRange(resolveConsumerSurfaceSeo(encodeURI('/area-report/서울'), '', 'https://urdeal.kr')!.description, '/area-report/서울')
  })
})

describe('③-2 교환권 facet 크롤러 요약이 카테고리마다 다르다 (라이브: 21쪽이 같은 103자 링크 목록)', () => {
  it('카테고리 설명 한 줄이 앞에 서고, 링크 목록은 그대로', () => {
    const q = (c: string) => voucherFacetPath(c).replace(/^\/vouchers/, '')
    const a = voucherFacetNoscript('/vouchers', q('치킨'))
    const b = voucherFacetNoscript('/vouchers', q('편의점'))
    expect(a).toContain('<p>치킨 기프티콘 교환권')
    expect(b).toContain('<p>편의점 기프티콘 교환권')
    expect(a).not.toBe(b)
    expect([...a.matchAll(/href="/g)].length).toBe(VOUCHER_FILTER_CATEGORIES.length)
    // 기본 `/vouchers` 는 종전 그대로(링크 목록만)
    expect(voucherFacetNoscript('/vouchers')).not.toContain('<p>')
    expect(readCode('src/worker/index.ts')).toContain('voucherFacetNoscript(url.pathname, url.search)')
  })
})

describe('④ 0건이던 내부 링크 — 화면에 실제로 있는 링크만 크롤러 문서에 (라이브: /about·/faq·/privacy·/terms/seller 로 가는 링크가 홈 하나뿐)', () => {
  const footer = readCode('src/components/main/SiteFooter.tsx')
  const cases: Array<[string, string, (h: string) => string]> = [
    ['/introduce', 'src/pages/IntroducePage.tsx', h => `navigate('${h}')`],
    ['/join', 'src/pages/JoinChoicePage.tsx', h => `to="${h}"`],
    ['/about', 'src/pages/AboutServicePage.tsx', h => `to="${h}"`],
  ]
  it.each(cases)('%s — 링크마다 그 화면 소스에 같은 목적지가 있다', (p, file, pat) => {
    const page = readCode(file)
    const links = landingLinks(p)
    expect(links.length).toBeGreaterThan(0)
    const html = buildStaticSurfaceNoscript(p)
    for (const l of links) {
      expect(page, `${p} 화면에 없는 링크를 크롤러에게만 준다: ${l.href}`).toContain(pat(l.href))
      expect(html).toContain(`<a href="${l.href}">`)
    }
  })

  it('지역 허브·시도·시군구 — 화면이 그리는 SiteFooter 를 홈과 같은 푸터 noscript 로', () => {
    expect(readCode('src/pages/region/RegionPage.tsx')).toContain('<SiteFooter />')
    expect(readCode('src/pages/region/RegionIndexPage.tsx')).toContain('<SiteFooter />')
    for (const p of ['/region', '/region/서울', '/region/서울/강남구']) {
      const ns = siteFooterNoscriptFor(p)
      for (const h of ['/about', '/faq', '/privacy', '/terms/seller']) expect(ns, p).toContain(`href="${h}"`)
      for (const m of ns.matchAll(/href="([^"]+)"/g)) expect(footer, `푸터에 없는 링크: ${m[1]}`).toContain(`href="${m[1]}"`)
    }
    // 푸터를 안 그리는 화면에는 안 준다(크롤러 전용 링크 = 클로킹)
    for (const p of ['/faq', '/blog', '/stays', '/vouchers', '/regional', '/region/a/b/c']) expect(siteFooterNoscriptFor(p), p).toBe('')
    const w = readCode('src/worker/index.ts')
    expect(w).toContain('const regionNs = buildStaticSurfaceNoscript(url.pathname, crawlerPayload) + siteFooterNoscriptFor(url.pathname);')
    // 괄호가 빠지면 `+` 가 `||` 보다 먼저 묶여 허브(앞 항이 참)에서 푸터가 조용히 빠진다
    expect(w).toContain('const staticNs = (buildStaticSurfaceNoscript(url.pathname, crawlerPayload) || (')
    expect(w).toContain("buildLifeBizNoscript(ssrPayload) : '')) + siteFooterNoscriptFor(url.pathname);")
  })

  it('/gdpr 은 크롤러에게만 주지 않는다 (소비자 화면에 그 링크가 없다)', () => {
    for (const p of ['/introduce', '/join', '/about']) expect(landingLinks(p).map(l => l.href)).not.toContain('/gdpr')
    expect(siteFooterNoscriptFor('/region')).not.toContain('/gdpr')
    expect(footer).not.toContain('href="/gdpr"')
  })
})
