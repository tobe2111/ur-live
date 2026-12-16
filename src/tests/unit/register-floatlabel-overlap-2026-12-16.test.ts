import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// 2026-12-16: 회원가입 칸에서 라벨(이름·이메일·비밀번호)과 예시 글자가 겹쳐 보였다.
// 다크 모드 placeholder 색 클래스가 포커스 전 숨김 규칙보다 우선순위가 높았기 때문.
const src = readFileSync(resolve(__dirname, '../../pages/RegisterPage.tsx'), 'utf8')

describe('회원가입 떠 있는 라벨 — 예시 글자 겹침 방지', () => {
  it('포커스 전 예시 글자 숨김 규칙이 !important 로 Tailwind 색 클래스를 이긴다', () => {
    expect(src).toContain('.ur-fl input:not(:focus)::placeholder { color: transparent !important; }')
  })

  it('떠 있는 라벨을 쓰는 입력칸 4개가 모두 ur-fl 안에 있다', () => {
    const labels = src.match(/className="ur-fl-label"/g) ?? []
    expect(labels.length).toBe(4)
    const wrappers = src.match(/className="(?:relative )?ur-fl"/g) ?? []
    expect(wrappers.length).toBe(4)
  })
})
