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
