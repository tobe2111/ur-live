/**
 * 📦 어드민 문서 화면이 큰 문서를 JS 에 문자열로 넣지 않는다 — 2026-12-14
 *
 * `AdminPlatformModelPage` 가 문서 네 개(약 176KB)를 `?raw` 로 넣어 전체 JS 예산(gzip 2.27MB)을 넘겼고,
 * 그 때문에 모든 PR 의 Verify 가 빨간불이었다. `?url` 이면 빌드가 같은 문서를 파일로 내보내고 JS 에는 주소만 남는다.
 * 소개서 화면(`AdminProposalsPage`)이 같은 이유로 먼저 옮겼다.
 *
 * 이 시험이 못 막는 것: 다른 화면이 새로 `?raw` 로 큰 문서를 넣는 것 — 그건 `check:bundle:budget` 이 잡는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { stripComments } from '../helpers/source-text'

const src = readFileSync('src/pages/admin/AdminPlatformModelPage.tsx', 'utf8')
const code = stripComments(src)

describe('플랫폼 모델 문서 화면', () => {
  it('문서를 ?raw 로 인라인하지 않는다', () => {
    expect(code).not.toMatch(/\.md\?raw/)
  })
  it('네 문서를 ?url 로 받아 화면에서 내려받는다', () => {
    expect((code.match(/\.md\?url'/g) ?? []).length).toBe(4)
    expect(code).toMatch(/fetch\(url\)/)
  })
  it('못 받으면 빈 화면 대신 그렇다고 말한다', () => {
    expect(src).toMatch(/failed \? '문서를 불러오지 못했어요/)
  })
})
