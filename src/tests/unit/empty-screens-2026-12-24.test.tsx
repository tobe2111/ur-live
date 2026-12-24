/** 🧹 2026-12-24 라이브 점검 2차: 비어 보이는 화면과 허가 서류 말투. */
import { describe, it, expect } from 'vitest'
import { openingKind, openingName } from '@/shared/opening-kind'
import { openingMeta } from '@/shared/new-openings-page'
import { AREA_CLS, areaSeedPath } from '@/shared/area-report-page'
import { buildAreaReportFirstScreen } from '@/worker/utils/area-report-first-screen'
import { readCode } from '../helpers/source-text'

describe('업종을 손님 말로', () => {
  it.each([
    ['일반조리판매', '휴게음식점', '카페·간식'], ['기타 휴게음식점', '휴게음식점', '카페·간식'], ['기타', '일반음식점', '식당'],
    ['피부미용업, 네일미용업, 화장ㆍ분장 미용업', '미용업', '피부관리·네일'], ['종합미용업', '미용업', '미용실'],
    ['식육(숯불구이)', '일반음식점', '고기구이'], ['커피숍', '휴게음식점', '카페'], ['탕류(보신용)', '일반음식점', '식당'], [null, null, ''],
  ])('%s → %s', (u, c, want) => { expect(openingKind(u, c)).toBe(want) })
  it('허가 조건 괄호만 떼고 지점·영문 이름은 둔다', () => {
    expect(openingName('한나베이커리(한시적)')).toBe('한나베이커리')
    expect(openingName('알라카페(Ala Cafe)')).toBe('알라카페(Ala Cafe)')
    expect(openingName('국밥집(본점)')).toBe('국밥집(본점)')
    expect(openingName('(일부)')).toBe('(일부)')
  })
  it('새 가게·홈 띠·상권 리포트가 같은 함수를 쓴다', () => {
    expect(openingMeta({ region: '서울', uptae: '커피숍', category: '휴게음식점' } as never)).toBe('서울 · 카페')
    for (const f of ['src/components/main/NewOpeningsStrip.tsx', 'src/pages/NewOpeningsPage.tsx', 'src/worker/utils/new-openings-first-screen.ts', 'src/pages/AreaReportPage.tsx', 'src/worker/utils/area-report-first-screen.ts'])
      expect(readCode(f), f).toMatch(/openingName\((?:o|r)\.biz_name\)/)
  })
})

describe('상권 리포트 첫 화면이 비어 있지 않다', () => {
  const seed = JSON.stringify({ success: true, regions: [{ k: '경기', n: 1595 }, { k: '서울', n: 1331 }] })
  it('지역과 새로 연 가게 수를 바로 보여 준다(서버)', () => {
    const h = buildAreaReportFirstScreen('/area-report', seed, '<i></i>')
    expect(h).toContain('경기</span>'); expect(h).toContain('1,595곳'); expect(h).toContain(AREA_CLS.pickRow)
    expect(h).not.toContain(AREA_CLS.chips)
  })
  it('앱도 같은 모양(다르면 붙는 순간 움직인다)', () => {
    const s = readCode('src/pages/AreaReportPage.tsx')
    expect(s).toContain('{region && (data?.regions?.length || 0) > 0 && (')
    expect(s).toContain('className={C.pickRow}><span className={C.dt}>{r.k}</span><span className={C.dd}>{areaNum(r.n)}곳</span>')
    expect(areaSeedPath('')).toBe('/api/public/area-report')
  })
})

describe('막다른 빈 화면', () => {
  it('소개 마켓·소개 순위는 갈 곳을 준다', () => {
    const gb = readCode('src/pages/GbMarketplacePage.tsx')
    expect(gb).toContain('소개 마켓</h1>'); expect(gb).not.toContain('준비 중'); expect(gb).toContain('이용권 둘러보기</Link>')
    expect(readCode('src/pages/InfluencerRankingsPage.tsx')).toContain('<Link to="/influencer" className="mt-5')
  })
  it('서비스 소개에 지난 일정과 옛 낱말이 없다', () => {
    const a = readCode('src/pages/AboutServicePage.tsx')
    expect(a).not.toContain('10월 실측 예정'); expect(a).not.toContain('커미션')
  })
})
