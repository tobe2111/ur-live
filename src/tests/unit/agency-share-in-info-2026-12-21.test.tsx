import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// 🧾 2026-12-21 화면 정리 9번 — 몫 % 는 '에이전시 정보'에서 정하고, 영입 링크 카드는 보내기만 한다.
const card = readFileSync('src/pages/agency-console/AgencyInviteLinkCard.tsx', 'utf8')
const info = readFileSync('src/pages/agency-console/AgencyInfoPanel.tsx', 'utf8')
const fields = readFileSync('src/pages/agency-console/AgencyShareFields.tsx', 'utf8')
const reg = readFileSync('src/pages/agency-console/AgencyRegisterStoreCard.tsx', 'utf8')

describe('에이전시 몫은 에이전시 정보에서', () => {
  it('영입 링크 카드에는 % 입력칸이 없고, 정해 둔 값을 한 줄로만 보여 준다', () => {
    expect(card).not.toMatch(/type="number"/)
    expect(card).not.toMatch(/store-invite\/share/)
    expect(card).toContain("바꾸려면 마이의 '에이전시 정보'에서 해요.")
    expect(card, '카톡 카드 문구는 여전히 저장된 % 를 쓴다').toContain('agencyInviteCardCopy(agencyName, sharePct, budgetPct)')
  })
  it('에이전시 정보(관리자만)에 몫 칸이 있고, 같은 서버 길로 저장한다', () => {
    expect(info).toContain('<AgencyShareFields />')
    expect(fields).toContain("'/store-invite/share', { method: 'POST', body: { pct, budget_pct: budget } }")
    expect(fields).toContain('<CostBreakdown urdealPct={urdealFeePct}')
  })
  it('매장 대신 등록은 시트에서 바로 펼쳐지고, 없어진 [운영하기] 버튼을 가리키지 않는다', () => {
    expect(reg).toContain('const [open, setOpen] = useState(true)')
    expect(reg).not.toContain('[운영하기]')
  })
})
