/**
 * 🪟 에이전시 줄을 눌러 여는 화면 넷 — 수익 설명 · 직원 · 에이전시 정보 · 이메일로 옮기기. 누를 때만 받는다(2026-12-24, `AgencySection` 에서 떼어냄).
 */
import Sheet from '@/pages/user-profile/seller-section/Sheet'
import FullPage from '@/pages/user-profile/seller-section/FullPage'
import { AgencyStaffPanel, type StaffRow } from './AgencyStaffPanel'
import { AgencyInfoPanel } from './AgencyInfoPanel'
import { AgencyMoveToEmailSheet } from './AgencyMoveToEmailSheet'
import { AgencyMoneyExplainer } from './AgencyMoneyExplainer'
import type { AgencyInfo } from './agency-api'

export default function AgencyScreens({ screen, agency, staff, canManage, solo, onChanged, onMove, onClose }: {
  screen: 'staff' | 'info' | 'move' | 'money'
  agency: AgencyInfo
  staff: StaffRow[] | null
  canManage: boolean
  solo: boolean
  onChanged: () => Promise<void>
  /** 주인에게만 — 없으면 '이메일 계정으로 옮기기' 를 열지 않는다. */
  onMove?: () => void
  onClose: () => void
}) {
  if (screen === 'staff') return (
    <FullPage title="직원" onClose={onClose}>
      <div className="px-5 py-5"><AgencyStaffPanel staff={staff} canManage={canManage} onChanged={onChanged} bare solo={solo} onMove={onMove} /></div>
    </FullPage>
  )
  if (screen === 'money') return (
    <FullPage title="수익" onClose={onClose}>
      <div className="px-5 py-5"><AgencyMoneyExplainer /></div>
    </FullPage>
  )
  if (screen === 'info' && canManage) return (
    <FullPage title="에이전시 정보" onClose={onClose}>
      <div className="px-5 py-5"><AgencyInfoPanel agency={agency} onSaved={onChanged} bare /></div>
    </FullPage>
  )
  if (screen === 'move' && onMove) return (
    <Sheet title="이메일 계정으로 옮기기" onClose={onClose}>
      <div className="px-5 py-5"><AgencyMoveToEmailSheet /></div>
    </Sheet>
  )
  return null
}
