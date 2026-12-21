/**
 * 📝 **이용권 상세 — 사장님 글의 정리를 살린다** (2026-12-21 대표 *"이렇게 가독성이 떨어지는 페이지들 유어딜에서 한번 전체적으로 봐야할 것 같아"*).
 *
 * 라이브 `/group-buy/3123`(휴일도)은 사장님이 `- 구성: …` `- 사용 기간: …` 처럼 정리해 썼는데 화면엔 하이픈 문단으로 나왔고,
 * 첫 줄 `상품 구성` 이 바로 위 제목을 한 번 더 읽게 했다. `group-buy/seller-text.tsx` 가 모양만 바꾼다(글자는 그대로).
 *
 * 🔙 같은 날 운영 화면 글씨 크기·회색을 일괄로 키웠다가 대표 *"이전 글자 크기 조절한 건 되돌려줘"* 로 되돌렸다
 * (*"글씨 크기나 그런게 문제가 아니라 그냥 쓸데없는건 없애고, 필요없는 과정은 빼는데에 있어"*). 그 가드도 같이 뺐다.
 *
 * ## 이 시험이 **못 하는 것**
 * jsdom 은 레이아웃이 없다 — 이름 칸 너비가 좁은 폰에서 어떻게 보이는지는 못 잰다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render } from '@testing-library/react'
import { sellerTextLines } from '@/pages/group-buy/seller-text'
import SellerText from '@/pages/group-buy/seller-text'

const ROOT = process.cwd()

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
