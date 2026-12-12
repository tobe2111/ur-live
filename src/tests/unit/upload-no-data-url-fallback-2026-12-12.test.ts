/**
 * 📤 업로드 실패를 data URL 로 바꿔 저장하지 않는다 (2026-12-12 — 라이브 `/pass/3123` 첫 글자 1.8~2.7초).
 *
 * 사고: 셀러 사진 편집기(`PhotoGalleryEditor`)가 업로드에 실패하면 "등록은 계속돼야 한다"며 사진을
 *   `FileReader.readAsDataURL` 로 칸에 넣었고, 그 문자열이 `products.image_url`·`images` 에 그대로 저장됐다.
 *   그 상품의 상세 HTML 은 277KB(같은 틀 71KB)가 됐고, 서버 첫 화면은 data URL 히어로를 그리지 못해
 *   로더로 폴백했다(`detail-ssr-body.ts`). 같은 틀의 다른 상품은 첫 글자 0.5초인데 이 상품만 2초 안팎이었다.
 *
 * 고정: `/api/upload/*` 로 올리는 클라 코드는 **어느 것도** `readAsDataURL` 로 결과를 만들지 않는다.
 *   (미리보기는 `URL.createObjectURL` 로 한다 — 그건 저장되지 않는다.)
 *
 * ⚠️ 못 보는 것: 이미 저장된 data URL 행(데이터) · 서버가 data URL 을 받아 저장하는 것(다른 클라·API 직접 호출).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { stripComments } from '@/tests/helpers/source-text'

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n)
    if (n === 'tests' || n === 'node_modules') continue
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(tsx?|jsx?)$/.test(n)) out.push(p)
  }
  return out
}

const UPLOADERS = walk('src').filter((p) => !p.startsWith('src/worker') && !p.includes('/api/') && readFileSync(p, 'utf8').includes('/api/upload/'))

describe('업로드 실패를 data URL 로 위장하지 않는다', () => {
  it('업로드 자리를 찾았다(가드가 헛돌지 않게)', () => {
    expect(UPLOADERS).toContain('src/components/seller/PhotoGalleryEditor.tsx')
    expect(UPLOADERS).toContain('src/pages/store-new/upload-photo.ts')
  })
  for (const p of UPLOADERS) {
    it(`${p} — readAsDataURL 로 업로드 결과를 만들지 않는다`, () => {
      expect(stripComments(readFileSync(p, 'utf8'))).not.toMatch(/readAsDataURL\(/)
    })
  }
  it('사진 편집기는 실패를 알린다', () => {
    const s = stripComments(readFileSync('src/components/seller/PhotoGalleryEditor.tsx', 'utf8'))
    expect(s).toMatch(/toast\.error\(t\('common\.uploadFailed'/)
  })
})
