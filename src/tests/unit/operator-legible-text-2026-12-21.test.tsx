/**
 * 🔍 **사장님·에이전시·인플루언서 화면의 글씨는 읽힌다** (2026-12-21 대표 *"이렇게 가독성이 떨어지는 페이지들
 * 유어딜에서 한번 전체적으로 봐야할 것 같아"* → *"사장님, 에이전시, 인플루언서 쪽이 문제라고 봐 가장"*).
 *
 * ## 무엇이 문제였나
 * 운영 화면(마이·에이전시 콘솔에서 시트로 여는 `/seller/*` 화면들, 유어샵 관리, 계산대, 인플루언서 정산)에
 * **10·11px 글씨가 287곳**, 흰 바탕 위 **`text-gray-400`(명도 대비 약 2.5:1 — 기준 4.5:1 미달) 글씨가 260곳** 있었다.
 * 디자인 시스템의 본문 크기는 12 부터다(`docs/design/design-system-rules.md` — 12·13·15·16·20·24) — 손님 화면은
 * 가드가 지켰지만 운영 화면은 "대시보드라 예외" 로 빠져 있었고, 그 사이 대시보드는 없어지고 **같은 화면이 폰 시트로** 열리게 됐다.
 * 현정(에이전시)이 폰으로 보내 온 화면이 전부 이 시트들이다.
 *
 * ## 이 시험이 지키는 것
 *   ① 운영 화면에 9·10·11px 글씨가 **0**
 *   ② 운영 화면의 글자 요소(소문자 태그 — `p`·`span`·`div`…)에 맨 `text-gray-400` 이 **0** → `text-gray-500`
 *      (아이콘처럼 대문자 컴포넌트에 칠한 회색은 일부러 흐린 것이라 그대로 둔다 · `placeholder:`·`dark:` 변형도 그대로)
 *   ③ 이용권 상세의 사장님 글: `- 이름: 값` 정리가 화면에서 살아난다(`group-buy/seller-text.tsx`)
 *
 * ## 이 시험이 **못 하는 것**
 * jsdom 은 레이아웃이 없다 — 12px 로 키운 뱃지가 좁은 칸에서 줄바꿈되는지는 못 잰다. 그건 폰 확인이 맡는다.
 * 글이 **너무 많다**(설명 문단이 길다)는 종류의 가독성도 숫자로 못 잡는다 — 화면마다 사람이 봐야 한다.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { render } from '@testing-library/react'
import { sellerTextLines } from '@/pages/group-buy/seller-text'
import SellerText from '@/pages/group-buy/seller-text'

const ROOT = process.cwd()

function walk(dir: string): string[] {
  let out: string[] = []
  let names: string[] = []
  try { names = readdirSync(join(ROOT, dir)) } catch { return out }
  for (const n of names) {
    const rel = `${dir}/${n}`
    if (statSync(join(ROOT, rel)).isDirectory()) out = out.concat(walk(rel))
    else if (n.endsWith('.tsx')) out.push(rel)
  }
  return out
}

/** 운영 화면 = 사장님·에이전시·인플루언서가 **일하는** 화면. 손님에게 보이는 셀러 공개 화면·미리보기는 뺀다. */
export function operatorFiles(): string[] {
  const top = readdirSync(join(ROOT, 'src/pages')).filter((n) => n.endsWith('.tsx'))
  const pages = top.filter((n) =>
    (/^Seller/.test(n) && !/^SellerPublicPage|^SellerRegisterLanding/.test(n))
    || (/^Influencer/.test(n) && !/^Influencer(Terms|Join|Rankings)Page/.test(n))
    || /^(UShopManagePage|CuratorEarningsPage|StoreAgencyInvitePage|StoreScanPage|StoreSeedingPage|StoreOwnerDashboardPage|StoreStatsPage|StoreOwnerClaimPage|StoreClaimPage)\.tsx$/.test(n),
  ).map((n) => `src/pages/${n}`)
  const dirs = readdirSync(join(ROOT, 'src/pages')).filter((n) =>
    /^(seller-|influencer-|curator-earnings$|agency-console$|store-agency-invite$)/.test(n) && n !== 'seller-public')
  const nested = dirs.flatMap((d) => walk(`src/pages/${d}`))
  return [...pages, ...nested, ...walk('src/components/seller'), ...walk('src/components/agency')]
    .filter((f) => !/CardPreview\.tsx$/.test(f))
}

const TINY = /text-\[(?:9|10|11)px\]/g
const FAINT = /(?<=[\s"'`{])text-gray-400(?![\w/-])/g

describe('운영 화면 글씨 크기·대비', () => {
  const files = operatorFiles()

  it('운영 화면 목록이 실제로 잡힌다(가드가 빈 목록을 보며 헛돌지 않는다)', () => {
    expect(files.length).toBeGreaterThan(150)
    for (const must of ['src/pages/SellerStaysBookingsPage.tsx', 'src/pages/UShopManagePage.tsx', 'src/pages/StoreScanPage.tsx'])
      expect(files, `${must} 가 운영 화면 목록에서 빠졌다`).toContain(must)
    expect(files.some((f) => f.startsWith('src/pages/agency-console/')), '에이전시 콘솔이 목록에서 빠졌다').toBe(true)
  })

  it('9·10·11px 글씨가 없다 — 가장 작은 글씨는 12px(text-xs)', () => {
    const bad: string[] = []
    for (const f of files) {
      const n = (readFileSync(join(ROOT, f), 'utf8').match(TINY) || []).length
      if (n) bad.push(`${f} ×${n}`)
    }
    expect(bad, `폰에서 못 읽는 글씨 크기가 돌아왔다 — text-xs(12px) 이상으로:\n${bad.join('\n')}`).toEqual([])
  })

  it('글자 요소에 흐린 회색(text-gray-400)이 없다 — 아이콘 컴포넌트 회색은 예외', () => {
    const bad: string[] = []
    for (const f of files) {
      const s = readFileSync(join(ROOT, f), 'utf8')
      for (const m of s.matchAll(FAINT)) {
        const lt = s.lastIndexOf('<', m.index!)
        const tag = /^<([A-Za-z][\w.]*)/.exec(s.slice(lt, lt + 40))?.[1] || ''
        const component = /^[A-Z]/.test(tag) && !['Link', 'NavLink', 'Button', 'Badge', 'Trans'].includes(tag)
        if (!component) bad.push(`${f}:${s.slice(0, m.index).split('\n').length} <${tag}>`)
      }
    }
    expect(bad, `흰 바탕에서 안 읽히는 회색 글씨가 돌아왔다 — text-gray-500 이상으로:\n${bad.join('\n')}`).toEqual([])
  })
})

describe('이용권 상세 — 사장님 글의 정리를 살린다', () => {
  const HUILDO = [
    '상품 구성',
    '성인 2인 + 반려견 1마리 입장권에 식혜까지 포함된 단독할인권',
    '',
    '- 구성: 성인 입장 2인 + 반려견 입장 1마리 + 식혜',
    '- 사용 기간: 2027년 1월 31일까지',
    '- 입장 시 카운터에서 QR을 보여주세요',
  ].join('\n')

  it('첫 줄이 바로 위 제목과 같으면 뺀다', () => {
    const lines = sellerTextLines(HUILDO, '상품 구성')
    expect(lines[0]).toEqual({ kind: 'para', text: '성인 2인 + 반려견 1마리 입장권에 식혜까지 포함된 단독할인권' })
    expect(sellerTextLines('상품 구성\n본문', '가게 소개')[0], '다른 제목이면 지우면 안 된다').toEqual({ kind: 'para', text: '상품 구성' })
  })

  it('`- 이름: 값` 은 이름과 값으로, `- 그냥 문장` 은 항목으로', () => {
    const lines = sellerTextLines(HUILDO, '상품 구성').filter((l) => l.kind === 'item')
    expect(lines).toEqual([
      { kind: 'item', label: '구성', text: '성인 입장 2인 + 반려견 입장 1마리 + 식혜' },
      { kind: 'item', label: '사용 기간', text: '2027년 1월 31일까지' },
      { kind: 'item', text: '입장 시 카운터에서 QR을 보여주세요' },
    ])
  })

  it('긴 문장 속 쌍점은 이름으로 오인하지 않는다(이름은 8자까지)', () => {
    const [l] = sellerTextLines('- 주차는 건물 지하 2층을 이용하시면 됩니다: 2시간 무료')
    expect(l).toEqual({ kind: 'item', text: '주차는 건물 지하 2층을 이용하시면 됩니다: 2시간 무료' })
  })

  it('정리 안 된 평범한 글은 줄마다 문단 그대로 — 글자는 하나도 안 바뀐다', () => {
    const plain = '두툼한 삼겹살 500g\n김치찌개 포함'
    expect(sellerTextLines(plain)).toEqual([{ kind: 'para', text: '두툼한 삼겹살 500g' }, { kind: 'para', text: '김치찌개 포함' }])
  })

  it('화면에 하이픈 문자가 그대로 찍히지 않는다', () => {
    const { container } = render(<SellerText text={HUILDO} heading="상품 구성" />)
    expect(container.textContent).not.toMatch(/(^|\s)- /)
    expect(container.textContent).toContain('사용 기간')
    expect(container.textContent).not.toMatch(/^상품 구성/)
  })

  it('가게 소개 부품이 이 정리기를 실제로 쓴다(상품 구성·가게 소개 둘 다)', () => {
    const intro = readFileSync(join(ROOT, 'src/pages/group-buy/StoreIntro.tsx'), 'utf8')
    expect(intro).toMatch(/<SellerText text=\{spec\}/)
    expect(intro, '정리기가 첫 화면 무게로 들어왔다 — lazy 로').toMatch(/lazy\(\(\) => import\('\.\/seller-text'\)\)/)
    expect(intro).toMatch(/<SellerText text=\{body\}/)
  })
})
