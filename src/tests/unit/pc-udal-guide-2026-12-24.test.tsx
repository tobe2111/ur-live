import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import PcUdalGuide from '@/pages/pc-home/PcUdalGuide'
import { readFileSync } from 'node:fs'
import {
  availableActs, bestDeal, bringLine, FIRST_ENTRANCE, nextEntrance, guidePicks, introLines, mealTitle, nextAct, quizDeal, quizOptions, discountOf,
  GUIDE_COUNT_MIN, type ActId, type GuideDeal,
} from '@/pages/pc-home/udal-guide'
import { readCode } from '../helpers/source-text'
import { regionHeroForSido } from '@/shared/home-region-hero'

const d = (id: number, o: Partial<GuideDeal> = {}): GuideDeal => ({
  id, name: `이용권 ${id}`, price: 8000, original_price: 10000, image_url: `/i/${id}.webp`, category: 'meal_voucher', restaurant_address: '서울 중구 세종대로 1', ...o,
})
const seoul = regionHeroForSido('서울')
const busan = regionHeroForSido('부산')

describe('PC 홈 유달이 — 재료가 있는 장면만 뽑힌다', () => {
  it('이용권 목록이 비면 소개와 입점 안내만 남는다', () => {
    expect(availableActs({ picks: [], popular: [], count: 0 })).toEqual(['intro', 'ask', 'refer', 'owner'])
  })
  it('재료가 다 있으면 열두 장면이 모두 나올 수 있다', () => {
    const popular = [d(1), d(2), d(3), d(4), d(5), d(6, { category: 'beauty_voucher' }), d(7, { category: 'stay_voucher' })]
    expect(new Set(availableActs({ picks: popular, popular, count: 50 })).size).toBe(12)
  })
  it(`이용권이 ${GUIDE_COUNT_MIN}개보다 적은 지역에선 숫자를 말하지 않는다`, () => {
    expect(availableActs({ picks: [d(1)], popular: [d(1)], count: GUIDE_COUNT_MIN - 1 })).not.toContain('bring')
    expect(introLines(busan, GUIDE_COUNT_MIN - 1).join(' ')).not.toMatch(/\d+개/)
    expect(introLines(seoul, 57).join(' ')).toContain('57개')
    expect(bringLine(seoul, 57)).toContain('57개')
  })
  it('할인이 없으면 퀴즈·최고 할인 장면이 없다', () => {
    const l = [d(1, { original_price: 8000 })]
    const a = availableActs({ picks: l, popular: l, count: 50 })
    expect(a).not.toContain('quiz'); expect(a).not.toContain('best')
  })
})

describe('입점 안내', () => {
  it('이미 입점한 사장님에겐 입점을 권하지 않는다', () => {
    expect(availableActs({ picks: [], popular: [], count: 0, owner: true })).not.toContain('owner')
  })
  it('등록하는 법만 말하고 수수료는 말하지 않는다 (2026-12-24 대표)', () => {
    const src = readCode('src/pages/pc-home/PcUdalGuide.tsx') + readCode('src/pages/pc-home/udal-guide.ts')
    expect(src).toContain('to="/store/new"')
    expect(src).not.toMatch(/수수료|partners-facts|월 이용료/)
  })
})

describe('무작위 뽑기', () => {
  const all: ActId[] = ['intro', 'ask', 'bring', 'pick', 'quiz', 'spin']
  const rnds = Array.from({ length: 50 }, (_, i) => i / 50)
  it('바로 전 장면은 다시 안 나오고, 나머지는 모두 나온다', () => {
    const got = new Set(rnds.map((rnd) => nextAct(all, { last: 'pick', first: false, rnd })))
    expect(got.has('pick')).toBe(false); expect(got.size).toBe(all.length - 1)
  })
  it('처음 온 사람에겐 소개부터 한다', () => {
    expect(new Set(rnds.map((rnd) => nextAct(all, { last: null, first: true, rnd })))).toEqual(new Set(['intro', 'ask']))
  })
  it('rnd 가 1 에 닿아도 빈 장면이 안 나온다', () => {
    expect(all).toContain(nextAct(all, { last: null, first: false, rnd: 1 }))
  })
  it('처음엔 달려오고, 그 뒤엔 세 가지로 섞여 나온다', () => {
    expect(FIRST_ENTRANCE).toBe('run')
    expect(new Set(rnds.map(nextEntrance))).toEqual(new Set(['hop', 'peek', 'run']))
  })
})

describe('추천·퀴즈는 실제 값만', () => {
  it('교환권·사진 없는 것·숨긴 업종은 추천하지 않는다', () => {
    const l = [d(1, { deal_only: 1 }), d(2, { image_url: '' }), d(3)]
    expect(guidePicks([], l, null).map((p) => p.id)).toEqual([3])
  })
  it('가까운 목록이 있으면 그 순서 그대로, 없으면 고른 지역 것, 그것도 없으면 전체', () => {
    const b = d(9, { restaurant_address: '부산 해운대구 우동 1' })
    expect(guidePicks([d(5), d(4)], [b], busan).map((p) => p.id)).toEqual([5, 4])
    expect(guidePicks([], [d(1), b], busan).map((p) => p.id)).toEqual([9])
    expect(guidePicks([], [d(1), d(2)], busan).map((p) => p.id)).toEqual([1, 2])
  })
  it('퀴즈 보기 셋은 서로 다르고 정답이 들어 있다', () => {
    for (let a = 10; a <= 80; a++) {
      const o = quizOptions(a)
      expect(new Set(o).size).toBe(3); expect(o).toContain(a)
      expect(Math.min(...o)).toBeGreaterThanOrEqual(5); expect(Math.max(...o)).toBeLessThanOrEqual(90)
    }
  })
  it('퀴즈 정답과 최고 할인은 화면 할인율과 같다', () => {
    const l = [d(1), d(2, { price: 5000 })]
    expect(bestDeal(l)?.id).toBe(2)
    expect(discountOf(quizDeal(l)!)).toBe(20)
  })
  it('어느 시각이든 인사가 있다', () => { for (let h = 0; h < 24; h++) expect(mealTitle(h).length).toBeGreaterThan(4) })
})

describe('그리기', () => {
  it('장면을 여러 번 바꿔도 말풍선은 늘 하나다', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('막힘'))))
    render(<QueryClientProvider client={qc}><MemoryRouter><PcUdalGuide scene={seoul} count={57} nearKey="" /></MemoryRouter></QueryClientProvider>)
    await screen.findByLabelText('유달이의 안내', {}, { timeout: 5000 })
    for (let i = 0; i < 6; i++) {
      fireEvent.click(screen.getByLabelText('다음 이야기'))
      await waitFor(() => expect(screen.getAllByLabelText('유달이의 안내')).toHaveLength(1), { timeout: 3000 })
    }
    vi.unstubAllGlobals()
  }, 20_000)
})

describe('모션', () => {
  const src = readCode('src/pages/pc-home/PcUdalGuide.tsx')
  it('움직임 줄이기를 켠 사람에겐 이 부품의 움직임이 하나도 남지 않는다', () => {
    const used = new Set([...src.matchAll(/^\.(ur-guide-[a-z]+) \{[^}]*animation:/gm)].map((m) => m[1]))
    const off = src.slice(src.indexOf('prefers-reduced-motion: reduce) {'))
    expect(used.size).toBeGreaterThan(8)
    for (const c of used) expect(off, c).toContain(`.${c}`)
  })
  it('저절로 넘어가는 것은 횟수가 정해져 있고, 말풍선에 손을 올리면 멈춘다', () => {
    expect(src).toMatch(/autos\.current < AUTO_MAX/)
    expect(src).toMatch(/section:hover > button \.ur-guide-ring, section:focus-within > button \.ur-guide-ring \{ animation-play-state: paused/)
  })
})

describe('첫 화면을 무겁게 하지 않는다', () => {
  const finder = readFileSync('src/pages/pc-home/PcHomeFinder.tsx', 'utf8')
  const guide = readFileSync('src/pages/pc-home/PcUdalGuide.tsx', 'utf8')
  it('유달이 코드는 나중에 받고, 움직임 줄이기를 지킨다', () => {
    expect(finder).toMatch(/lazy\(\(\) => import\('\.\/PcUdalGuide'\)\)/)
    expect(finder).toMatch(/\{guide && <Suspense/)
    expect(finder).toContain('requestIdleCallback(() => setReady(true)')
    expect(guide).toContain('prefers-reduced-motion: reduce')
  })
})

describe('숙소 값은 "부터" 로 말한다', () => {
  it('홈 카드(`/1박~`)와 같은 표기 — 날짜마다 값이 달라 물결이 빠지면 틀린 가격이 된다', () => {
    for (const f of ['src/pages/main-home/GroupBuyFeedCard.tsx', 'src/pages/pc-home/PcStayFeature.tsx', 'src/pages/pc-home/PcUdalGuide.tsx']) {
      expect(readFileSync(f, 'utf8'), f).toContain('/1박~</span>')
    }
  })
})
