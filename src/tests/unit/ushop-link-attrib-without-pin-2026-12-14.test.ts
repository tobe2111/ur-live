/**
 * 🔗 유어샵 링크는 담기(핀)가 없어도 그 주인에게 소개를 붙인다 (2026-12-14 대표 *"유저가 링크 누르면 담기 없어도 자동으로 잡히게 고쳐줘"*)
 *
 * 사고: 에이전시가 자동 DM 에 `urdeal.kr/u/user40/p/3123` 을 넣으려 했다. 라이브에서 그 링크는 **꼬리표 없이**
 *   `/products/3123` 으로 갔다 — ① 아이디가 `wangja_ppoya` 로 바뀌었고 ② 유어샵에 그 이용권이 담겨 있지 않아서.
 *   그대로 돌렸으면 DM 으로 판 것이 전부 소개 실적 0 이었다.
 * 지키는 것: 핀이 없어도 주인 → `?aff=`, 옛 기본 아이디 `user{번호}` 도 그 사람, 지금 그 아이디의 주인이 우선, 모르는 아이디는 꼬리표 없음.
 * ⚠️ 못 보는 것: 결제 때 `affiliate_ref` 가 실제로 소개비로 이어지는지(그건 결제 경로의 시험들이 본다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolveHandleOwnerId } from '@/worker/utils/pin-click-log'

function fakeDB(users: Array<{ id: number; handle: string }>) {
  return {
    prepare(sql: string) {
      return {
        bind(v: unknown) {
          return {
            async first() {
              if (/WHERE handle = \?/.test(sql)) return users.find((u) => u.handle === v) ?? null
              if (/WHERE id = \?/.test(sql)) return users.find((u) => u.id === v) ?? null
              throw new Error(`unexpected sql ${sql}`)
            },
          }
        },
      }
    },
  } as unknown as D1Database
}

const DB = fakeDB([{ id: 40, handle: 'wangja_ppoya' }, { id: 7, handle: 'user99' }])

describe('유어샵 링크 주인 찾기', () => {
  it('지금 아이디의 주인', async () => {
    expect(await resolveHandleOwnerId(DB, 'wangja_ppoya')).toBe(40)
  })
  it('바꾸기 전 기본 아이디 user{번호} 도 그 사람(이미 돌린 링크 보호)', async () => {
    expect(await resolveHandleOwnerId(DB, 'user40')).toBe(40)
  })
  it('누가 지금 그 user{번호} 를 쓰고 있으면 지금 주인이 이긴다', async () => {
    expect(await resolveHandleOwnerId(DB, 'user99')).toBe(7)
  })
  it('모르는 아이디·없는 번호는 null(꼬리표 없이 상품으로)', async () => {
    expect(await resolveHandleOwnerId(DB, 'nobody')).toBeNull()
    expect(await resolveHandleOwnerId(DB, 'user12345')).toBeNull()
  })
  it('리다이렉트가 핀 대신 주인 번호로 꼬리표를 단다', () => {
    const src = readFileSync('src/worker/routes/curator.routes.ts', 'utf8')
    expect(src).toMatch(/const ownerId = pin \? pin\.user_id : await resolveHandleOwnerId\(DB, handle\)/)
    expect(src).toMatch(/if \(!ownerId\) return c\.redirect\(`\/products\/\$\{productId\}`, 302\)/)
    expect(src).toMatch(/\/pass'\}\/\$\{productId\}\?aff=\$\{ownerId\}/)
    expect(src).not.toMatch(/if \(!pin\) return c\.redirect/)
  })
})
