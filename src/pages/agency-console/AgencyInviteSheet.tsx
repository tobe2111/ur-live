import { useState } from 'react'
import FullPage from '@/pages/user-profile/seller-section/FullPage'
import { AgencyInviteLinkCard } from './AgencyInviteLinkCard'
import { AgencyRegisterStoreCard } from './AgencyRegisterStoreCard'
import { AGENCY_STORES_CHANGED } from './agency-stores-model'

/**
 * 🔗 매장 영입 시트 — 마이 머리의 '매장 영입' 버튼이 연다(2026-11-02 대표 *"버튼 1 기준으로 해줘"*).
 *   직원도 연다(보내기·복사) — 만들기·끊기·대신 등록은 관리자(`canManage`).
 *
 * 🧭 2026-12-22 대표 *"에이전시, 사장들이 헷갈리는 부분들이 많다고 하는데"* — 매장을 늘리는 길이 둘(머리의 '매장 영입' ·
 *   목록 맨 아래 '매장 대신 등록')로 갈려 있어 무엇을 눌러야 하는지 알 수 없었다. **한 곳에서 고른다**: 링크를 보내는 것이
 *   기본이고, 사장님이 직접 하기 어려울 때만 아래에서 대신 등록한다.
 */
export default function AgencyInviteSheet({ canManage, onClose }: { canManage: boolean; onClose: () => void }) {
  const [byHand, setByHand] = useState(false)
  return (
    <FullPage title={byHand ? '매장 대신 등록' : '매장 영입'} onClose={onClose} onBack={byHand ? () => setByHand(false) : undefined}>
      <div className="px-5 py-5 [&>*:first-child]:mt-0 [&>*:first-child]:rounded-none [&>*:first-child]:p-0 [&>*:first-child]:shadow-none">
        {byHand ? (
          <AgencyRegisterStoreCard startOpen onRegistered={() => window.dispatchEvent(new Event(AGENCY_STORES_CHANGED))} />
        ) : (
          <>
            <AgencyInviteLinkCard canManage={canManage} />
            {canManage && (
              <button type="button" onClick={() => setByHand(true)} data-testid="agency-register-by-hand"
                className="mx-auto mt-3 block min-h-[44px] px-4 text-[13px] text-gray-600 dark:text-gray-300 active:opacity-70">
                사장님이 직접 하기 어려우면 <span className="font-medium text-brand-text">대신 등록하기</span>
              </button>
            )}
          </>
        )}
      </div>
    </FullPage>
  )
}
