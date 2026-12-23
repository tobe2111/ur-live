/**
 * ✂️ 에이전시 콘솔 군더더기 정리 (2026-12-21 대표 *"에이전시 콘솔 화면도 정리해줘"*)
 *
 * 미리보기(`scripts/visual-preview.mjs --route=/agency --auth=agency --stub-file=scripts/preview-seeds/agency-console.json`)로
 * 콘솔 첫 화면과 시트 다섯 개(판매 내역·맡김 요청·직원·에이전시 정보·돈은 이렇게 나뉘어요)를 그려 보고 찾은 것:
 * ① 머리 밑이 한 화면의 1/6 비어 있었다 — 마이 쪽 mt-8 과 매장 판 쪽 mt-8 이 겹쳤다.
 * ② 매장이 하나여도 '오늘 매출' 합계 카드가 위 매장 판과 같은 숫자를 한 번 더 그렸다.
 * ③ 매장 판 아래 두 줄 설명 · 판매 내역 맨 아래 두 줄 · 직원 시트 설명 두 군데 — 한 줄로(또는 뺌).
 *
 * ⚠️ 이 시험이 못 막는 것: 새로 생기는 군더더기. 화면이 깔끔한지는 미리보기로 그려서 본다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')
const MY = read('src/pages/agency-console/AgencyMyPage.tsx')
const PANEL = read('src/pages/agency-console/AgencyStoresPanel.tsx')
const SALES = read('src/pages/agency-console/AgencySalesSheet.tsx')
const STAFF = read('src/pages/agency-console/AgencyStaffPanel.tsx')

describe('① 머리 밑 빈칸', () => {
  it('마이 쪽에서 위 여백을 또 주지 않는다(매장 판이 이미 갖는다)', () => {
    expect(MY).not.toMatch(/<div className="mt-8">\s*<AgencySection/)
    expect(PANEL).toContain("'mt-2 flex flex-col gap-6")
  })
})

describe('② 오늘 매출 합계는 매장이 둘 이상일 때만', () => {
  it('하나면 그리지 않는다', () => {
    expect(PANEL).toContain('{rows !== null && active.length > 1 && <AgencyTodayCard rows={active} />}')
  })
})

describe('③ 설명 문장이 없다', () => {
  it('매장 판 아래는 역할 보기 버튼 하나 — 역할 판이 펼쳐져 있으면 그것도 없다(2026-12-23 대표 "부연설명을 넣어달라는거 아니야")', () => {
    const plate = readFileSync('src/pages/agency-console/AgencyStorePlate.tsx', 'utf8')
    expect(plate).toMatch(/\{!roles\.shown && <button[^\n]*>역할 보기<\/button>\}/)
    expect(plate).not.toContain('사장님 화면에서 해요')
  })
  it('판매 내역 · 직원 시트', () => {
    expect(SALES).not.toContain('우리가 맡은 기간에 팔린 우리 이용권만 보여요')
    expect(STAFF).not.toContain('이름과 비밀번호를 정하고 바로 합류해요')
    expect(STAFF).not.toContain('[매장 배정]에서 고를 수 있어요')
  })
})
