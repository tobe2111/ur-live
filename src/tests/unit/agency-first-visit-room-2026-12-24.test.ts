/**
 * 📐 에이전시 마이 첫 방문 밀림 (2026-12-24 라이브 실측 0.081) — 처음 온 기기엔 역할 그림(242px)이 매장 판 위에 더 선다.
 *   그 높이를 자리에 안 넣어, 매장이 도착하는 순간 아래 줄이 그만큼 내려갔다.
 * ⚠️ 못 보는 것: 실제 픽셀 — 라이브에서 `web-vitals` 밀림으로 쟀다(docs/handoff).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { roleMapUnseen, ROLE_MAP_PX } from '@/pages/agency-console/AgencyRoleMap'
import { readCode } from '../helpers/source-text'

const PANEL = readCode('src/pages/agency-console/AgencyStoresPanel.tsx')

describe('에이전시 첫 방문 자리', () => {
  beforeEach(() => localStorage.clear())
  it('역할 그림을 아직 안 본 기기만 더 넓게 잡는다', () => {
    expect(roleMapUnseen()).toBe(true)
    localStorage.setItem('ur_agency_roles_seen_v1', '1')
    expect(roleMapUnseen()).toBe(false)
    expect(ROLE_MAP_PX).toBeGreaterThan(200)
    expect(PANEL).toContain('PLATE_FIRST_PX + (roleMapUnseen() ? ROLE_MAP_PX : 0)')
  })
  it('그림을 닫으면 판 높이를 다시 적는다 — 안 그러면 다음 방문에 빈 자리가 남았다가 줄어든다', () => {
    expect(PANEL).toContain('new ResizeObserver(save)')
    expect(PANEL).toContain('ro.observe(plateRef.current)')
  })
})
