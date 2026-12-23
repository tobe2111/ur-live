/**
 * 🩸 내려간 숙소 주소가 끝없이 돌지 않는다 (2026-12-23 라이브 실측: /stays/3012 가 로딩만 돌며 20초에 요청 100번 넘게).
 * /pass 는 숙소를 /stays 로 돌려보내므로, 숙소 상세가 /pass 로 넘길 때는 **언제나** `nostay` 표시가 있어야 한다.
 * 못 막는 것: 실제 화면 이동은 여기서 안 돈다. 배포 뒤 라이브에서 요청 수를 센다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { stripComments } from '../helpers/source-text'

describe('숙소 상세 → 이용권 상세', () => {
  it('넘기는 자리마다 nostay 표시가 있다', () => {
    const src = stripComments(readFileSync('src/pages/StayDetailPage.tsx', 'utf-8'))
    const hops = src.match(/navigate\(`\/pass\/[^`]*`/g) || []
    expect(hops.length).toBeGreaterThanOrEqual(2)
    for (const h of hops) expect(h).toContain('?nostay=1')
  })
  it('이용권 상세는 그 표시가 있으면 숙소로 돌려보내지 않는다', () => {
    const src = stripComments(readFileSync('src/pages/GroupBuyDetailPage.tsx', 'utf-8'))
    expect(src).toMatch(/category === 'stay_voucher' && !searchParams\.get\('nostay'\)\) return <Navigate/)
  })
})
