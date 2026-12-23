import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/hooks/useToast'
import { markAgencyLoggedOut, announceAgencyPresence } from '@/lib/agency-presence'
import { SectionTitle } from '@/pages/user-profile/list-grammar'
import Sheet from '@/pages/user-profile/seller-section/Sheet'
import FullPage from '@/pages/user-profile/seller-section/FullPage'
import { AgencyStaffPanel, type StaffRow } from './AgencyStaffPanel'
import { AgencyInfoPanel } from './AgencyInfoPanel'
import { AgencyMoveToEmailSheet } from './AgencyMoveToEmailSheet'
import { agencyStaffLoginLabel } from '@/shared/agency-kakao'
import { AgencyStoresPanel, FlatRow } from './AgencyStoresPanel'
import { PeopleIcon, InfoIcon, LogOutIcon, WonCoinIcon } from '@/components/icons/urdeal-icons'
import { payoutRowHint, type AgencyPayoutsResponse } from './agency-payout-model'
import {
  AGENCY_TOOL_PARAM, agencyRequest, clearAgencySession, readAgencyProfile, refreshStoredAgencyProfile,
  type AgencyInfo, type AgencyStaffInfo,
} from './agency-api'

// ⚡ '수익' 은 누를 때 받는다 — 첫 화면에 싣지 않는다(2026-12-23 실행 비용 검사).
const AgencyPayoutSheet = lazy(() => import('./AgencyPayoutSheet'))
const AgencyMoneyExplainer = lazy(() => import('./AgencyMoneyExplainer').then((m) => ({ default: m.AgencyMoneyExplainer })))

/**
 * 🏢 마이 안 **'에이전시' 구역** — 2026-10-26 대표 확정 **안 A**.
 *   대표: *"응 마이로 합치자 일단은"* → 시안 셋 중 *"안 A · 구역"*.
 *
 * '내 가게'(사장님 판매 구역) 바로 아래, 같은 문법으로 선다 — 제목 한 줄 + 고른 매장의 판 + 에이전시 줄.
 * 종전 에이전시 콘솔(`/agency`) 화면이 하던 일을 그대로 옮긴 것이고, `/agency` 는 이제 마이로 보낸다.
 *
 * - 카카오 손님 마이 안(`stacked`) — 마이의 칸이 좁아 PC 에서도 한 칸으로 그린다.
 * - 이메일 전용 에이전시 마이(`AgencyMyPage`) — 손님 메뉴가 없으니 PC 에서 두 칸(목록 + 판)으로 넓게.
 *
 * 🔑 신원은 여전히 **에이전시 직원 토큰**(`agency_console_token`)이다. 손님 세션과 섞지 않는다 —
 *   성과·몫이 사람이 아니라 에이전시 단위로 잡혀야 하기 때문이다(2026-10-11 결정).
 */
/** 🚪 에이전시 로그아웃 — 확인을 받고 세션을 지운다. 지웠으면 true(2026-11-04 마이 맨 아래로 옮기며 공용으로). */
export async function confirmAgencyLogout(): Promise<boolean> {
  if (!(await confirmDialog('에이전시에서 로그아웃할까요?'))) return false
  clearAgencySession()
  markAgencyLoggedOut() // 🚪 카카오 자동 연결이 바로 다시 로그인하지 않게(2026-11-03)
  toast.success('에이전시에서 로그아웃했어요.')
  return true
}

export default function AgencySection({ stacked = false, headless = false, ownSellerIds, onSessionEnd, toss = false, hideLogout = false, mineSlot, onStoresReady }: {
  /** 📸 매장 판까지 다 그려졌다 — 마이가 마지막 화면을 적어도 되는 때(2026-12-23). */
  onStoresReady?: () => void
  /** 🏪 2026-12-07 폰 '에이전시' 탭 — 이 사람의 '내 가게' 판. 고른 맡은 매장 판 **아래**에 선다(`AgencyStoresPanel`). 로딩·오류 중에도 사라지지 않는다. */
  mineSlot?: ReactNode
  /** 페이지가 로그아웃을 맨 아래에 따로 둘 때(에이전시 전용 마이 — 2026-11-04 대표 안 A). */
  hideLogout?: boolean
  stacked?: boolean
  /** 🧾 2026-11-03 대표 *"에이전시 화면은 토스 참고 안으로"* — 판(카드) · 두 줄 행 · 오늘 매출 합계(`agency-toss.tsx`). */
  toss?: boolean
  /** 마이에서 이미 '내 가게' 판에 있는 매장(합친 구역 — `AgencyStoresPanel` 머리말). */
  ownSellerIds?: number[]
  /** 페이지가 머리(에이전시 이름·직원)를 따로 그릴 때 — 같은 말을 두 번 하지 않게 구역 제목을 뺀다. */
  headless?: boolean
  /** 로그인이 끊기거나 로그아웃했을 때 — 손님 마이는 구역만 접고, 에이전시 전용 마이는 로그인으로 보낸다. */
  onSessionEnd: (why: 'expired' | 'logout') => void
}) {
  const cached = readAgencyProfile()
  const [me, setMe] = useState<{ staff: AgencyStaffInfo; agency: AgencyInfo } | null>(cached)
  const [staff, setStaff] = useState<StaffRow[] | null>(null)
  const [canManage, setCanManage] = useState(cached?.staff.role === 'admin')
  const [loadError, setLoadError] = useState('')
  const [sheet, setSheet] = useState<'staff' | 'info' | 'move' | 'payout' | 'money' | null>(null)
  // 💸 유어딜 지급(결재 3단계) — 꺼져 있으면 '정산' 줄을 안 그린다. 조회 실패도 줄을 숨긴다(없는 길을 안 보인다).
  const [payouts, setPayouts] = useState<AgencyPayoutsResponse | null>(null)

  const load = useCallback(async () => {
    setLoadError('')
    const [m, s, p] = await Promise.all([
      agencyRequest<{ staff: AgencyStaffInfo; agency: AgencyInfo }>('/me'),
      agencyRequest<{ staff: StaffRow[]; canManage: boolean }>('/staff'),
      agencyRequest<AgencyPayoutsResponse>('/payouts'),
    ])
    if (m.status === 401 || s.status === 401) { onSessionEnd('expired'); return }
    if (!m.ok || !s.ok) { setLoadError(m.data.error || s.data.error || '불러오지 못했어요.'); return }
    setMe({ staff: m.data.staff, agency: m.data.agency })
    if (refreshStoredAgencyProfile({ staff: m.data.staff, agency: m.data.agency })) announceAgencyPresence() // 🔄 바뀐 이름을 마이 제목에도
    setStaff(s.data.staff)
    setCanManage(!!s.data.canManage)
    setPayouts(p.ok ? p.data : null)
  }, [onSessionEnd])

  useEffect(() => { void load() }, [load])
  const onExpired = useCallback(() => onSessionEnd('expired'), [onSessionEnd])

  async function logout() {
    if (await confirmAgencyLogout()) onSessionEnd('logout')
  }

  const role = me ? (me.staff.role === 'admin' ? '관리자' : '직원') : ''
  // 🟡 카카오로 만든 혼자 쓰는 계정(2026-10-26 대표) — 주인에게만 '이메일 계정으로 옮기기' 를 연다.
  const solo = me?.staff.loginKind === 'kakao'
  const canMove = solo && !!me?.staff.isOwner

  return (
    <section aria-label="에이전시" data-testid="my-agency-section">
      {!headless && <SectionTitle>{me ? `에이전시 · ${me.agency.name}` : '에이전시'}</SectionTitle>}
      <div className={toss ? 'px-3 pt-3' : 'px-4'}>
        {me && !headless && <p className="mb-3 text-[13px] text-gray-500 dark:text-gray-400">{me.staff.name || agencyStaffLoginLabel(me.staff.email)} · {role}</p>}

        {loadError && (
          <div className="mb-3 rounded-2xl bg-white dark:bg-[#1D1F29] p-5 shadow-lift">
            <p className="text-[15px] text-gray-700 dark:text-gray-200">{loadError}</p>
            <button type="button" onClick={() => { void load() }} className="mt-3 h-10 rounded-xl bg-brand px-4 text-[15px] font-medium text-white">다시 시도</button>
          </div>
        )}

        {/* 🏪 /me 가 오기 전·실패해도 내 가게 판은 그대로 보인다(에이전시 응답에 묶여 사라지면 사장님 도구를 잃는다). */}
        {!me && mineSlot}
        {me && (
          <AgencyStoresPanel
            mineSlot={mineSlot}
            onExpired={onExpired}
            staffId={me.staff.id}
            stacked={stacked}
            ownSellerIds={ownSellerIds}
            toolParam={AGENCY_TOOL_PARAM}
            onStoresReady={onStoresReady}
            toss={toss}
            agencyRows={(
              <>
                {/* 💸 2026-12-21 '수익' 한 줄 — 정산(유어딜 지급이 켜졌을 때만)과 '돈은 이렇게 나뉘어요'(2026-12-13 대표, 늘 연다)를 한 시트로. */}
                <FlatRow icon={<WonCoinIcon className="h-[18px] w-[18px]" aria-hidden="true" />} label="수익"
                  hint={payouts?.enabled ? payoutRowHint(payouts) : undefined} urgent={!!payouts?.enabled && (payouts.balance?.available ?? 0) > 0}
                  onClick={() => setSheet(payouts?.enabled ? 'payout' : 'money')} />
                <FlatRow icon={<PeopleIcon className="h-[18px] w-[18px]" aria-hidden="true" />} label="직원" hint={staff ? `${staff.length}명` : undefined} onClick={() => setSheet('staff')} />
                {canManage && <FlatRow icon={<InfoIcon className="h-[18px] w-[18px]" aria-hidden="true" />} label="에이전시 정보" onClick={() => setSheet('info')} />}
                {/* ✂️ 2026-12-22 '이메일 계정으로 옮기기' 줄은 뺐다 — 직원을 부를 때 필요한 일이라 '직원' 시트 안 버튼 하나로(같은 문이 둘이었다). */}
              </>
            )}
            staffCount={staff ? staff.length : null}
            onInviteStaff={() => setSheet('staff')}
            trailingRows={hideLogout ? undefined : toss ? (
              // 🧾 토스 참고 안 — 로그아웃은 일하는 줄과 같은 무게가 아니다. 맨 아래 조용한 글자.
              <button type="button" onClick={() => { void logout() }} className="mx-auto mt-2 mb-5 block min-h-[44px] px-5 text-[13px] text-gray-500 dark:text-gray-400 active:opacity-70">에이전시 로그아웃</button>
            ) : <FlatRow icon={<LogOutIcon className="h-[18px] w-[18px]" aria-hidden="true" />} label="에이전시 로그아웃" onClick={() => { void logout() }} last />}
          />
        )}
      </div>

      {sheet === 'staff' && me && (
        <FullPage title="직원" onClose={() => setSheet(null)}>
          <div className="min-h-full bg-[#F8F7FC] dark:bg-[#11141C] p-4">
            <AgencyStaffPanel staff={staff} canManage={canManage} onChanged={load} bare solo={solo}
              onMove={canMove ? () => setSheet('move') : undefined} />
          </div>
        </FullPage>
      )}
      <Suspense fallback={null}>
      {sheet === 'payout' && payouts?.enabled && (
        <AgencyPayoutSheet title="수익" canManage={canManage} initial={payouts} onChanged={setPayouts} onClose={() => setSheet(null)}
          footer={<div className="mt-5 rounded-2xl bg-white dark:bg-[#1D1F29] p-5 shadow-lift" data-testid="agency-money-in-payout"><AgencyMoneyExplainer /></div>} />
      )}
      {sheet === 'money' && (
        <FullPage title="수익" onClose={() => setSheet(null)}>
          <div className="min-h-full bg-white dark:bg-[#1D1F29] p-5">
            <AgencyMoneyExplainer />
          </div>
        </FullPage>
      )}
      </Suspense>
      {sheet === 'move' && canMove && (
        <Sheet title="이메일 계정으로 옮기기" onClose={() => setSheet(null)}>
          <div className="min-h-full bg-[#F8F7FC] dark:bg-[#11141C] p-4">
            <AgencyMoveToEmailSheet />
          </div>
        </Sheet>
      )}
      {sheet === 'info' && canManage && me && (
        <FullPage title="에이전시 정보" onClose={() => setSheet(null)}>
          <div className="min-h-full bg-[#F8F7FC] dark:bg-[#11141C] p-4">
            <AgencyInfoPanel agency={me.agency} onSaved={load} bare />
          </div>
        </FullPage>
      )}
    </section>
  )
}
