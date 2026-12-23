// @vitest-environment jsdom
/** 📋 복사 하나로 (2026-12-24) — 클립보드가 막혀도 한 번 더 해 보고, 정말 안 됐으면 됐다고 하지 않는다 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { copyText, copyTextToClipboard } from '@/lib/copy-text'
import { readCode } from '../helpers/source-text'

const clip = (writeText: unknown) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: writeText ? { writeText } : undefined })
const exec = (ok: boolean) => { const f = vi.fn((_c: string) => ok); Object.defineProperty(document, 'execCommand', { configurable: true, value: f }); return f }
afterEach(() => { clip(null); document.body.innerHTML = '' })

describe('복사', () => {
  it('클립보드가 거절하면 옛 방법으로 한 번 더 — 임시 칸은 남기지 않고 누르던 자리로 돌아간다', async () => {
    clip(async () => { throw new DOMException('no', 'NotAllowedError') })
    const f = exec(true)
    const b = document.body.appendChild(document.createElement('button')); b.focus()
    await copyText('https://urdeal.kr/s/1')
    expect(f).toHaveBeenCalledWith('copy')
    expect(document.querySelector('textarea')).toBeNull()
    expect(document.activeElement).toBe(b)
  })
  it('둘 다 막히면 실패로 끝난다', async () => {
    clip(null); exec(false)
    await expect(copyText('x')).rejects.toThrow()
    expect(await copyTextToClipboard('x')).toBe(false)
    expect(document.querySelector('textarea')).toBeNull()
  })
  it('화면은 클립보드를 직접 부르지 않는다', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? (n === 'tests' ? [] : walk(p)) : /\.tsx?$/.test(n) ? [p] : [] })
    const files = walk('src')
    expect(files.length).toBeGreaterThan(500)
    // open-api/docs/render.ts 는 문서 페이지에 글자로 심는 스크립트라 이 모듈을 못 부른다
    const own = files.filter((f) => readFileSync(f, 'utf8').includes('clipboard') && /clipboard\)?\??\.writeText|execCommand\('copy'\)/.test(readCode(f)))
    expect(own.sort()).toEqual(['src/features/open-api/docs/render.ts', 'src/lib/copy-text.ts'])
  })
  it('복사하자마자 됐다고 말하지 않는다', () => {
    for (const f of ['src/pages/user-profile/my-sales/voucher-actions.ts', 'src/pages/seller-group-buy/VoucherRow.tsx', 'src/pages/Seller2FASetupPage.tsx', 'src/pages/AdminCouponsPage.tsx']) {
      expect(readCode(f), f).toMatch(/copyText\([^\n]+\)\.then\(\(\) => toast\.success/)
    }
  })
})
