/**
 * 🪟 '에이전시 관리' 한 화면 — 직원 · 에이전시 정보 · 비밀번호 (2026-12-26 대표 *"합칠 수 있는건 최대한 합쳐줘. 페이지랑 버튼 수가 많은게 중요한 건 절대 아니야"*).
 *   종전엔 마이에 줄이 셋이었다. 자주 보는 직원이 위에 펼쳐져 있고, 가끔 고치는 둘은 접혀 있다. 누를 때만 받는다.
 */
import Sheet from '@/pages/user-profile/seller-section/Sheet'
import FullPage from '@/pages/user-profile/seller-section/FullPage'
import Fold from '@/pages/owner-kit/Fold'
import { AgencyStaffPanel, type StaffRow } from './AgencyStaffPanel'
import { AgencyInfoPanel } from './AgencyInfoPanel'
import { AgencyPasswordPanel } from './AgencyPasswordPanel'
import { AgencyMoveToEmailSheet } from './AgencyMoveToEmailSheet'
import type { AgencyInfo } from './agency-api'

export default function AgencyScreens({ screen, agency, staff, canManage, solo, onChanged, onMove, onClose }: {
  screen: 'manage' | 'move'
  agency: AgencyInfo
  staff: StaffRow[] | null
  canManage: boolean
  /** 카카오로 만든 계정 — 비밀번호가 없다. */
  solo: boolean
  onChanged: () => Promise<void>
  /** 주인에게만 — 없으면 '이메일 계정으로 옮기기' 를 열지 않는다. */
  onMove?: () => void
  onClose: () => void
}) {
  if (screen === 'manage') return (
    <FullPage title="에이전시 관리" onClose={onClose}>
      <div className="px-5 pb-8 pt-2">
        <AgencyStaffPanel staff={staff} canManage={canManage} onChanged={onChanged} bare solo={solo} onMove={onMove} />
        {(canManage || !solo) && (
          <div className="mt-12 divide-y divide-rule border-y border-rule">
            {canManage && <Fold title="에이전시 정보" hint={agency.name} testId="agency-info-fold"><div className="pt-2"><AgencyInfoPanel agency={agency} onSaved={onChanged} bare /></div></Fold>}
            {!solo && <Fold title="비밀번호 바꾸기" testId="agency-password-fold"><div className="pt-2"><AgencyPasswordPanel onDone={onClose} /></div></Fold>}
          </div>
        )}
      </div>
    </FullPage>
  )
  if (screen === 'move' && onMove) return (
    <Sheet title="이메일 계정으로 옮기기" onClose={onClose}>
      <div className="px-5 py-5"><AgencyMoveToEmailSheet /></div>
    </Sheet>
  )
  return null
}
