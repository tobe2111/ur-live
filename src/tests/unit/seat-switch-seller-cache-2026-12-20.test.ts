/**
 * 🪑 가게를 바꾸면 **앞 가게의 판매 화면 캐시가 남지 않는다** (2026-12-20 에이전시 신고)
 *
 * ## 이 시험이 막는 사고
 * 에이전시 직원이 휴일도 부산점 → 이용권 관리를 열었다 닫고, 플레이가비로 바꿔 다시 열었더니 **휴일도 이용권이 보였다.**
 * 판매 캐시 키(`['seller','home','vouchers']`)에 매장 id 가 없고, 전역 기본값이 `refetchOnMount: false` 라
 * 앞 매장이 받은 목록이 그대로 다시 쓰였다. 새로고침하면 맞게 나와서 "가끔 엇갈린다" 로 보였다.
 *
 * ## 못 막는 것
 * - 좌석 전환이 `bumpSeatGeneration` 을 **안 부르고** 토큰만 바꾸는 새 경로(아래 ③ 이 아는 두 경로만 본다).
 * - `'seller'` 로 시작하지 않는 키에 좌석 데이터를 담는 새 화면(지금 좌석 토큰을 쓰는 쿼리 30곳은 전부 `'seller'` 로 시작한다).
 */
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { queryClient } from '@/lib/react-query'
import { bumpSeatGeneration } from '@/lib/seller-seat'

describe('좌석 전환 → 판매 캐시 리셋', () => {
  it('① 앞 매장의 이용권 목록이 지워진다', async () => {
    queryClient.setQueryData(['seller', 'home', 'vouchers'], [{ id: 3123, name: '휴일도 부산점 이용권' }])
    queryClient.setQueryData(['seller', 'product-edit', '3123'], { id: 3123 })
    expect(queryClient.getQueryData(['seller', 'home', 'vouchers'])).toBeTruthy()
    bumpSeatGeneration()
    await vi.waitFor(() => expect(queryClient.getQueryData(['seller', 'home', 'vouchers'])).toBeUndefined())
    expect(queryClient.getQueryData(['seller', 'product-edit', '3123'])).toBeUndefined()
  })

  it('② 손님 화면 캐시는 그대로 둔다(가게를 바꿔도 손님은 같다)', async () => {
    queryClient.setQueryData(['my', 'orders'], [{ id: 1 }])
    queryClient.setQueryData(['popularSearches'], ['김밥'])
    queryClient.setQueryData(['seller', 'probe'], 1)
    bumpSeatGeneration()
    await vi.waitFor(() => expect(queryClient.getQueryData(['seller', 'probe'])).toBeUndefined())
    expect(queryClient.getQueryData(['my', 'orders'])).toEqual([{ id: 1 }])
    expect(queryClient.getQueryData(['popularSearches'])).toEqual(['김밥'])
  })

  it('③ 좌석을 바꾸는 두 경로가 모두 세대를 올린다(그래야 ① 이 돈다)', () => {
    const agency = readFileSync('src/pages/agency-console/agency-api.ts', 'utf8')
    const body = agency.slice(agency.indexOf('export async function enterAgencyStore'), agency.indexOf('export function isMyAgencySeat'))
    expect(body).toMatch(/localStorage\.setItem\('seller_token'/)
    expect(body).toMatch(/\bbumpSeatGeneration\(\)/)
    const seat = readFileSync('src/lib/seller-seat.ts', 'utf8')
    const sw = seat.slice(seat.indexOf('export async function switchSeat'))
    expect(sw).toMatch(/\bbumpSeatGeneration\(\)/)
  })
})
