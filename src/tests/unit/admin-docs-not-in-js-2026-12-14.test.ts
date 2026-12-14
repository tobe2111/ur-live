/**
 * 📄 2026-12-14 — 어드민 문서 화면은 문서 원문을 JS 에 넣지 않는다(열 때 받는다). 플랫폼 모델은 #2609 가 같은 날 먼저 옮겼고, 이 시험은 결재함까지 둘 다 지킨다.
 *   `?raw` 로 되돌리면 전체 JS 예산(check-bundle-size totalGzipMB)이 다시 112 KB 늘어난다 — 그래서 두 번 상향됐었다.
 *   `no-inline` 을 빼면 4KB 미만 문서가 data: 주소로 JS 에 다시 박힌다.
 * ⚠️ 못 보는 것: 실제로 화면에 글이 뜨는지(빌드 + 브라우저로 확인 — 2026-12-14 로컬 미리보기로 두 화면 확인함).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')
const PAGES = ['src/pages/admin/AdminPlatformModelPage.tsx', 'src/pages/admin/AdminDecisionsPage.tsx']
const code = (p: string) => read(p).split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')

describe('어드민 문서 화면 — 원문은 JS 밖', () => {
  it.each(PAGES)('%s 는 ?raw 로 문서를 넣지 않는다', (p) => {
    expect(code(p)).not.toMatch(/\.md\?raw['"]/)
    expect(code(p)).not.toMatch(/query:\s*['"]\?raw['"]/)
    expect(code(p)).toMatch(/\?url/)
  })
  it('결재함은 작은 파일이 많아 no-inline 으로 받는다(4KB 미만이 data: 로 JS 에 다시 박히지 않게)', () => {
    expect(code('src/pages/admin/AdminDecisionsPage.tsx')).toMatch(/query:\s*'\?url&no-inline'/)
    expect(code('src/pages/admin/AdminDecisionsPage.tsx')).toMatch(/useRawDocs\(/)
  })
  it('받아 오기 실패를 빈 문서로 위장하지 않는다', () => {
    const s = read('src/pages/admin/useRawDocs.ts')
    expect(s).toMatch(/if \(!r\.ok\) throw/)
    expect(s).toMatch(/status: 'error'/)
  })
  it('예산이 다시 2.2 MB 위로 올라가지 않았다', () => {
    const m = read('scripts/check-bundle-size.mjs').match(/^\s*totalGzipMB:\s*([\d.]+)/m)
    expect(Number(m?.[1])).toBeLessThanOrEqual(2.2)
  })
})
