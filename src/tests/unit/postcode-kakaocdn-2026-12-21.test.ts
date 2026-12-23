/**
 * 우편번호 검색 스크립트는 t1.kakaocdn.net 에서 불러온다 (2026-12-21).
 *
 * 카카오 공지: t1.daumcdn.net 주소는 종료 — 2026-12 말까지 안 바꾸면 2027년부터 우편번호 검색이
 * 안 된다. 사이트에 운영자 안내 문구가 떠서 대표가 신고했다. 옛 주소로 되돌아가지 않게 고정한다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) { if (name !== 'tests') walk(p, out) }
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(p)
  }
  return out
}

const FILES = walk(join(process.cwd(), 'src'))
const users = FILES.filter((f) => readFileSync(f, 'utf8').includes('postcode.v2.js'))

describe('우편번호 스크립트 호스트', () => {
  it('우편번호 스크립트는 공용 한 곳에서만 부른다 — 화면마다 따로 부르면 못 불러왔을 때 저마다 다르게 고장 난다(2026-12-24)', () => {
    expect(users.map((f) => f.slice(process.cwd().length + 1))).toEqual(['src/lib/kakao-postcode.ts'])
  })
  it('옛 t1.daumcdn.net 우편번호 주소를 쓰는 곳이 없다', () => {
    const bad = FILES.filter((f) => /daumcdn\.net\/mapjsapi\/bundle\/postcode/.test(readFileSync(f, 'utf8')))
    expect(bad).toEqual([])
  })
  it('모두 t1.kakaocdn.net 에서 불러온다', () => {
    for (const f of users) expect(readFileSync(f, 'utf8')).toMatch(/t1\.kakaocdn\.net\/mapjsapi\/bundle\/postcode\/prod\/postcode\.v2\.js/)
  })
})
