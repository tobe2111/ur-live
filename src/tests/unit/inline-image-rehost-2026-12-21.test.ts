/**
 * 🧹 2026-12-21 행에 글자로 박힌 사진(data:image) → R2 주소 — 정비 레인 가드.
 *
 * 라이브 실측: `/pass/3123` 대표 사진이 82KB base64 로 `image_url`·`images` 에 들어 있어 HTML 320KB(다른 이용권 73KB),
 * 첫 글자 1.8~2.7초(다른 이용권 0.5~1.0초). 같은 상태의 상품은 그 하나였다.
 *
 * 고정하는 것: ① 디코드 ② 같은 사진은 한 번만 올리고 두 칸 모두 갈아 끼움 · 못 올린 사진은 그대로(비파괴)
 *   ③ 대상 SQL 과 CAS 갱신(진짜 SQLite) ④ 배선 — 매시 :05 슬롯(교환권 사진 이관 뒤에 이어서).
 * ⚠️ 못 보는 것: 라이브 R2 저장 성공(하트비트 `migrated=` 와 3123 HTML 크기로 판정).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { decodeDataImage, rewriteRow, handleInlineImageRehost, INLINE_REHOST_CANDIDATE_SQL } from '../../worker/cron/inline-image-rehost'

const req = createRequire(import.meta.url)
const { DatabaseSync } = req('node:sqlite') as typeof import('node:sqlite')

const PX = 'data:image/webp;base64,' + Buffer.from('RIFF....WEBPVP8 fake-bytes-'.repeat(40)).toString('base64')

describe('① 디코드', () => {
  it('data:image base64 → 형식·바이트', () => {
    const d = decodeDataImage(PX)
    expect(d?.ct).toBe('image/webp')
    expect(d?.bytes.length).toBeGreaterThan(500)
  })
  it('주소·다른 형식은 null', () => {
    expect(decodeDataImage('https://urdeal.kr/api/media/a.webp')).toBeNull()
    expect(decodeDataImage('data:text/html;base64,PGI+')).toBeNull()
  })
})

describe('② 행 고치기', () => {
  it('같은 사진은 한 번 올리고 대표·목록 둘 다 갈아 끼운다', async () => {
    let puts = 0
    const r = await rewriteRow({ image_url: PX, images: JSON.stringify([PX, '/api/media/x.webp']) }, async () => { puts++; return '/api/media/uploads/inline/h/abc.webp' })
    expect(puts).toBe(1)
    expect(r?.image_url).toBe('/api/media/uploads/inline/h/abc.webp')
    expect(JSON.parse(r!.images!)).toEqual(['/api/media/uploads/inline/h/abc.webp', '/api/media/x.webp'])
  })
  it('못 올리면 원래 값 그대로(비파괴) — 바뀐 것이 없으면 null', async () => {
    expect(await rewriteRow({ image_url: PX, images: null }, async () => null)).toBeNull()
  })
})

describe('③ 레인 — 진짜 SQLite', () => {
  function env() {
    const db = new DatabaseSync(':memory:')
    db.exec(`CREATE TABLE products (id INTEGER PRIMARY KEY, image_url TEXT, images TEXT, updated_at TEXT)`)
    db.prepare('INSERT INTO products (id, image_url, images) VALUES (?, ?, ?)').run(3123, PX, JSON.stringify([PX]))
    db.prepare('INSERT INTO products (id, image_url, images) VALUES (?, ?, ?)').run(3120, 'https://urdeal.kr/api/media/ok.webp', null)
    const D1 = {
      prepare(sql: string) {
        const st = db.prepare(sql)
        let args: unknown[] = []
        const o = {
          bind(...a: unknown[]) { args = a; return o },
          async all() { return { results: st.all(...(args as never[])) } },
          async first() { return st.get(...(args as never[])) ?? null },
          async run() { return { meta: { changes: Number(st.run(...(args as never[])).changes) } } },
        }
        return o
      },
    }
    const stored: string[] = []
    const MEDIA_BUCKET = {
      async head() { return null },
      async put(key: string) { stored.push(key) },
    }
    return { db, stored, env: { DB: D1, MEDIA_BUCKET } as never }
  }

  it('대상 SQL 은 data: 사진이 든 행만 고른다', () => {
    const { db } = env()
    const ids = (db.prepare(INLINE_REHOST_CANDIDATE_SQL).all(10) as Array<{ id: number }>).map((r) => r.id)
    expect(ids).toEqual([3123])
  })
  it('옮기고 주소만 남긴다 · 두 번째 회차는 할 일이 없다', async () => {
    const e = env()
    expect(await handleInlineImageRehost(e.env)).toBe('migrated=1 failed=0 remaining=0')
    const row = e.db.prepare('SELECT image_url, images FROM products WHERE id = 3123').get() as { image_url: string; images: string }
    expect(row.image_url).toMatch(/^\/api\/media\/uploads\/inline\/h\/[0-9a-f]{32}\.webp$/)
    expect(JSON.parse(row.images)).toEqual([row.image_url])
    expect(e.stored.length).toBe(1)
    expect(await handleInlineImageRehost(e.env)).toBe('migrated=0 failed=0 remaining=0')
  })
  it('바인딩이 없으면 침묵하지 않는다', async () => {
    expect(await handleInlineImageRehost({ DB: {} } as never)).toBe('skipped=NO_MEDIA_BUCKET')
  })
})

describe('④ 배선', () => {
  it('매시 :05 슬롯에서 돈다', () => {
    const s = readFileSync('src/worker/scheduled.ts', 'utf8')
    expect(s).toContain('const inline = await handleInlineImageRehost(env)')
    expect(s).toContain('return `${voucher} | inline-image-rehost ${inline}`')
  })
})
