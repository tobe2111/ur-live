// @vitest-environment jsdom
/**
 * ⌨️ 입력 중 첫 누름 (2026-12-24 라이브 실측 — /store/new 직접 적기에서 주소 칸이 첫 누름에 안 열렸다)
 *
 * 입력 중에 제목을 접는 화면(`.ur-kb-scope`)은 입력칸이 포커스를 잃으면 제목이 돌아와 밀린다. 버튼을 누르는 순간 그 일이 나면 누름이 빗나간다.
 * 이 시험이 못 막는 것: 실제 밀림(jsdom 은 배치를 안 그린다) — 브라우저로 마우스·터치 각각 눌러 확인했다.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { keepFocusOnTap } from '@/lib/keep-focus-on-tap'
import { readCode } from '@/tests/helpers/source-text'

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (e.name === 'tests' ? [] : files(join(dir, e.name))) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : [])

describe('입력 중 첫 누름', () => {
  it('버튼을 눌러도 입력칸이 포커스를 쥐고, 입력칸을 누르면 원래대로 옮겨 간다', () => {
    render(<div onMouseDown={keepFocusOnTap}><input aria-label="이름" /><button><span>진행</span></button></div>)
    expect(fireEvent.mouseDown(screen.getByText('진행'))).toBe(false) // 막힘 = 포커스가 안 옮겨 간다
    expect(fireEvent.mouseDown(screen.getByLabelText('이름'))).toBe(true)
  })
  it('제목을 접는 화면은 전부 이것을 건다', () => {
    const scopes = files('src').filter((f) => /className=\{?["`]ur-kb-scope/.test(readFileSync(f, 'utf-8')))
    expect(scopes.length).toBeGreaterThanOrEqual(2)
    for (const f of scopes) expect(readCode(f), f).toMatch(/onMouseDown=\{keepFocusOnTap\} className=\{?["`]ur-kb-scope/)
  })
  it('직접 적기에는 제목이 하나뿐이다', () => {
    expect(readCode('src/pages/StoreClaimPage.tsx')).not.toContain('어떤 가게인가요')
  })
})
