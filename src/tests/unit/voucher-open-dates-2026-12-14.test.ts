/**
 * 🟢 이용권 **예외로 영업하는 날짜** — 2026-12-14
 *
 * 신고(에이전시, 대표 전달): *"'매주 쉬는 요일'을 체크하면 그 요일은 전부 막혀서, 이번 달만 23·24일을 열어두는
 * 예외 설정이 안 보여요."* 휴일도 부산점은 매주 수·목 휴무인데 12월 23일(수)·24일(목)은 영업한다.
 *
 * 규칙: 예외 영업 날짜는 **매주 쉬는 요일만 연다.** 같은 날을 사용 불가 날짜로도 골랐으면 막는 쪽이 이긴다.
 *
 * 이 시험이 못 막는 것: 실제 D1 에서의 사용처리 흐름(배선만 본다) · 날짜 입력 UX(렌더해서 본다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  isUnusableOn, upcomingOpenDates, OPEN_DATES_META_KEY,
} from '@/shared/voucher-unusable-dates'

const read = (p: string) => readFileSync(p, 'utf8')
/** 한국 시각 그날 정오(ms). */
const kstNoon = (date: string) => { const [y, m, d] = date.split('-').map(Number); return Date.UTC(y, m - 1, d, 3) }
const WED_THU = [3, 4]

describe('예외로 영업하는 날짜 — 순수 규칙', () => {
  it('매주 수·목 휴무여도 23일(수)·24일(목)은 열린다', () => {
    expect(isUnusableOn([], kstNoon('2026-12-23'), WED_THU, ['2026-12-23', '2026-12-24'])).toBe(false)
    expect(isUnusableOn([], kstNoon('2026-12-24'), WED_THU, ['2026-12-23', '2026-12-24'])).toBe(false)
  })
  it('예외로 고르지 않은 수·목은 그대로 막힌다', () => {
    expect(isUnusableOn([], kstNoon('2026-12-30'), WED_THU, ['2026-12-23'])).toBe(true)
    expect(isUnusableOn([], kstNoon('2026-12-17'), WED_THU, ['2026-12-23'])).toBe(true)
  })
  it('예외 날짜를 안 넘기면 예전과 같다(옛 호출부 호환)', () => {
    expect(isUnusableOn([], kstNoon('2026-12-23'), WED_THU)).toBe(true)
    expect(isUnusableOn([], kstNoon('2026-12-22'), WED_THU)).toBe(false)
  })
  it('같은 날을 사용 불가 날짜로도 골랐으면 막는 쪽이 이긴다', () => {
    expect(isUnusableOn(['2026-12-23'], kstNoon('2026-12-23'), WED_THU, ['2026-12-23'])).toBe(true)
  })
  it('한국 날짜로 판정한다 — 24일 새벽 0시 반(KST)은 24일이다', () => {
    const early24 = Date.UTC(2026, 11, 23, 15, 30) // 2026-12-24 00:30 KST
    expect(isUnusableOn([], early24, WED_THU, ['2026-12-24'])).toBe(false)
    expect(isUnusableOn([], early24, WED_THU, ['2026-12-23'])).toBe(true)
  })
  it('손님 안내 — 쉬는 요일에 떨어지는 앞으로의 날만, 막힌 날은 빼고', () => {
    const now = kstNoon('2026-12-15')
    expect(upcomingOpenDates(['2026-12-10', '2026-12-22', '2026-12-23', '2026-12-24'], WED_THU, now)).toEqual(['2026-12-23', '2026-12-24'])
    expect(upcomingOpenDates(['2026-12-23', '2026-12-24'], WED_THU, now, ['2026-12-24'])).toEqual(['2026-12-23'])
    expect(upcomingOpenDates(['2026-12-23'], [], now)).toEqual([])
  })
})

describe('예외로 영업하는 날짜 — 배선', () => {
  it('사용처리 문(스캔·챗봇·셀프 사용)이 쓰는 판정이 예외 날짜를 읽어 넘긴다', () => {
    const w = read('src/worker/utils/voucher-unusable-dates.ts')
    expect(w).toMatch(/OPEN_DATES_META_KEY/)
    expect(w).toMatch(/isUnusableOn\(dates, nowMs, weekdays, openDates\)/)
  })
  it('저장 키는 product_supply_meta 의 open_dates — products 컬럼이 아니다', () => {
    expect(OPEN_DATES_META_KEY).toBe('open_dates')
  })
  it('판매자·어드민 경로가 open_dates 를 받고, 보낸 때만 바꾼다', () => {
    const r = read('src/features/seller/api/seller-unusable-dates.routes.ts')
    expect((r.match(/body\.open_dates !== undefined/g) ?? []).length).toBe(2)
    expect(r).toMatch(/patch\[OPEN_DATES_META_KEY\]/)
    expect(r).toMatch(/data: \{ dates, weekdays, open_dates \}/)
  })
  it('손님 상세가 open_dates 를 받아 이용 안내에 그린다', () => {
    expect(read('src/features/group-buy/api/detail-meta-enrich.ts')).toMatch(/open_dates: normalizeUnusableDates\(meta\?\.\[OPEN_DATES_META_KEY\]/)
    expect(read('src/features/group-buy/api/group-buy-public.routes.ts')).toMatch(/open_dates\.length \? \{ open_dates \}/)
    expect(read('src/pages/GroupBuyDetailPage.tsx')).toMatch(/openDates=\{\(detail as \{ open_dates\?: string\[\] \}\)\.open_dates\}/)
    const g = read('src/pages/group-buy/UsageGuide.tsx')
    expect(g).toMatch(/upcomingOpenDates\(/)
    expect(g).toMatch(/data-open-dates-notice/)
  })
  it('사장님 칸 — 쉬는 요일을 골랐을 때만 보이고, 등록 화면도 같이 저장한다', () => {
    const f = read('src/pages/seller-meal-voucher/UnusableDatesField.tsx')
    expect(f).toMatch(/weekdays\.length > 0 && \(/)
    expect(f).toMatch(/open_dates: cleanOpen/)
    expect(read('src/pages/SellerMealVoucherNewPage.tsx')).toMatch(/open_dates: form\.open_dates/)
    expect(read('src/pages/seller-meal-voucher/SaleSettingsStep.tsx')).toMatch(/onOpenDatesChange=/)
  })
})
