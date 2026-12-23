// @vitest-environment jsdom
/**
 * 🚪 누르면 없는 화면으로 가는 링크 0 (2026-12-24)
 *   "정산금을 보냈어요" 알림이 `/seller/payouts`(없는 화면)를, 어드민 실패 알림 190건이 `/admin/cron-failures` 를 가리켰다.
 *   ⚠️ 못 막는 것: 조각을 이어 붙여 만든 주소(`/seller/${x}`)와 손님 화면 주소.
 */
import { describe, it, expect, vi } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readCode } from '../helpers/source-text'
import ToolPageSheet from '@/pages/user-profile/seller-section/ToolPageSheet'

const walk = (d: string): string[] => readdirSync(d).flatMap((n) => {
  const p = join(d, n)
  if (statSync(p).isDirectory()) return n === 'tests' || n === 'generated' ? [] : walk(p)
  return /\.tsx?$/.test(n) && !/auto-reference|guide-seed/.test(n) ? [p] : []
})
const routeFiles = ['src/App.tsx', ...readdirSync('src/routes').filter((n) => n.endsWith('.tsx')).map((n) => join('src/routes', n))]
const routes = routeFiles.flatMap((f) => [...readCode(f).matchAll(/path="(\/(?:seller|admin|agency)[^"]*)"/g)].map((m) => m[1]))
  .filter((p) => !/^\/(seller|admin|agency)\/\*$/.test(p))
  .map((p) => new RegExp(`^${p.replace(/:[A-Za-z]+\??/g, '[^/]+').replace('/*', '(/.*)?')}$`))
const open = (u: string) => u === '/seller' || [u, `${u}/1`, `${u}/1/edit`].some((x) => routes.some((r) => r.test(x)))

/** API 등록(`app.get('/seller/…')`)·호출이 아니라 **사람이 가는 곳**으로 적힌 주소 */
function destinations(code: string): string[] {
  return [...code.matchAll(/['"`](\/(?:seller|admin|agency)\/[a-z0-9/-]+?)\/?(?=['"`?#])/g)]
    .filter((m) => {
      const before = code.slice(Math.max(0, m.index - 50), m.index)
      return !/\.(get|post|put|patch|delete|use|route|all|on|test|startsWith|endsWith|includes)\(\s*$/.test(before) && !/api/i.test(before)
    })
    .map((m) => m[1])
}

describe('없는 화면으로 보내지 않는다', () => {
  it('셀러·어드민·에이전시로 보내는 주소는 전부 열린다', () => {
    expect(routes.length).toBeGreaterThan(100)
    const dead: string[] = []
    let seen = 0
    for (const f of walk('src')) {
      if (!/\/(seller|admin|agency)\//.test(readFileSync(f, 'utf8')) || routeFiles.includes(f)) continue
      for (const u of destinations(readCode(f))) { seen++; if (!open(u)) dead.push(`${f} → ${u}`) }
    }
    expect(seen).toBeGreaterThan(200)
    expect(dead).toEqual([])
  })
  it('판별기가 진짜로 고른다 — 알림 주소는 잡고 API 등록은 안 잡는다', () => {
    expect(destinations(`notify(DB, 'seller', '1', 'x', '제목', '내용', '/seller/nowhere')`)).toEqual(['/seller/nowhere'])
    expect(destinations(`app.get('/seller/nowhere', h)`)).toEqual([])
    expect(open('/seller/nowhere')).toBe(false)
    expect(open('/seller/payouts')).toBe(false)
  })
  it('창 안에서 모르는 셀러 주소를 만나면 창만 닫는다 — 밖으로 넘기면 새로고침이 되풀이된다', async () => {
    const onClose = vi.fn(); const onLeave = vi.fn()
    render(<MemoryRouter><ToolPageSheet path="/seller/nowhere" title="점검" onClose={onClose} onLeave={onLeave} /></MemoryRouter>)
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onLeave).not.toHaveBeenCalled()
  })
})
