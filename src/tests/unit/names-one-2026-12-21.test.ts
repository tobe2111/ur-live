import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// 🏷️ 2026-12-21 이름 통일 — 사장님·에이전시 화면의 같은 것을 한 이름으로(가게 · 사용처리 · 정산).
const ko = JSON.parse(readFileSync('public/locales/ko/translation.json', 'utf8'))
function strings(o: unknown, k = ''): [string, string][] {
  if (typeof o === 'string') return [[k, o]]
  if (o && typeof o === 'object') return Object.entries(o).flatMap(([kk, v]) => strings(v, k ? `${k}.${kk}` : kk))
  return []
}
const seller = strings(ko.seller, 'seller')
const agency = strings(ko.agency, 'agency')

describe('사장님·에이전시 화면 이름 하나로', () => {
  it('사장님 화면에 매장·업체 정보·딜 정산·띄어 쓴 사용 처리가 다시 생기지 않는다', () => {
    const bad = seller.filter(([, v]) => /매장|업체 정보|딜 정산|사용 처리/.test(v))
    expect(bad).toEqual([])
  })
  it('에이전시 화면은 셀러가 아니라 가게', () => {
    expect(agency.filter(([, v]) => /셀러|매장|중개사/.test(v))).toEqual([])
  })
  it('받침이 바뀐 조사가 틀리지 않는다(가게을·가게이에요)', () => {
    expect([...seller, ...agency].filter(([, v]) => /가게(을|으로|이에요|과 )/.test(v))).toEqual([])
  })
  it('전자상거래법 표시 항목의 판매자 정보는 법 용어 그대로', () => {
    expect(ko.seller.publicPage.sellerInfo).toBe('판매자 정보')
  })
})
