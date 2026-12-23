import { lazy, Suspense, useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import SEO from '@/components/SEO'
import { PersonIcon, MessageIcon, EditIcon, LogOutIcon } from '@/components/icons/urdeal-icons'
import Sheet from '@/pages/user-profile/seller-section/Sheet'
import { SectionTitle, ListRow } from '@/pages/user-profile/list-grammar'
import ThemeToggleSection from '@/components/settings/ThemeToggleSection'
import { toast } from '@/hooks/useToast'
import AgencySection, { confirmAgencyLogout } from './AgencySection'
import AgencyInviteButton from '@/pages/user-profile/AgencyInviteButton'
import { readAgencyProfile } from './agency-api'
import { agencyStaffLoginLabel } from '@/shared/agency-kakao'
import AgencyAvatar from './AgencyAvatar'
import { useMySnapshot } from '@/pages/user-profile/useMySnapshot'

// 🔑 비밀번호 바꾸기는 누를 때만 받는다 — 첫 화면 실행 비용(`check-exec-cost`)을 늘리지 않게.
const AgencyPasswordPanel = lazy(() => import('./AgencyPasswordPanel').then((m) => ({ default: m.AgencyPasswordPanel })))

/**
 * 💬 문의 창구 — 값은 `shared/company-info.ts` 의 `COMPANY.kakaoChatUrl` 과 같다(손님 마이 `UserProfilePage` 도 같은 주소를 직접 적는다).
 *   그 모듈을 import 하면 같이 묶인 청크가 첫 화면에서 실행돼 실행 JS 가 ~3KB 늘었다(`check-exec-cost` 빨간불, 2026-11-04 실측) →
 *   값 둘만 여기 둔다. 시험(`agency-first-run`)이 company-info 와 같은 값인지 대조한다.
 */
export const AGENCY_SUPPORT = { channel: '카카오톡 상담', kakaoChatUrl: 'http://pf.kakao.com/_AITdn/chat' } as const

/**
 * 🏢 **이메일 전용 에이전시 계정의 마이** — 2026-10-26 대표 확정 안 A.
 *   대표: *"회사 이메일로 해도 마이 페이지 들어가면 되잖아"*.
 *
 * 손님(카카오) 로그인이 없고 에이전시 로그인만 있을 때 `/user/profile` 자리에 뜬다(`App.tsx` 의 guest 자리).
 * 손님 계정이 아니므로 '내가 산 것' 같은 손님 메뉴는 없고, 에이전시 구역과 설정만 있다.
 * 손님 메뉴가 없어 칸이 넓으니 PC 에서 두 칸(맡은 매장 목록 + 고른 매장의 판)으로 그린다.
 *
 * 같은 브라우저에서 카카오로도 로그인하면 손님 마이가 뜨고, 그 안에 같은 '에이전시' 구역이 선다.
 */
export default function AgencyMyPage() {
  const navigate = useNavigate()
  const profile = readAgencyProfile()
  // 📸 마지막에 본 화면 먼저(2026-12-23 — shared/my-snapshot.ts). 매장이 오기 전 화면은 적지 않는다.
  const pageRef = useRef<HTMLDivElement | null>(null)
  const [storesReady, setStoresReady] = useState(false)
  const onStoresReady = useCallback(() => setStoresReady(true), [])
  useMySnapshot(pageRef, storesReady)

  const onSessionEnd = useCallback((why: 'expired' | 'logout') => {
    if (why === 'expired') toast.error('에이전시 로그인이 끝났어요. 다시 로그인해 주세요.')
    navigate(why === 'expired' ? '/agency/login?returnUrl=%2Fagency' : '/agency/login', { replace: true })
  }, [navigate])

  // 🔑 2026-11-04 대표 *"남은 1,2,3도 다 해줘"* — 비밀번호 바꾸기 · 문의 · 로그아웃(맨 아래).
  const [pwOpen, setPwOpen] = useState(false)
  const emailAccount = profile?.staff.loginKind !== 'kakao'
  const logout = useCallback(async () => {
    if (await confirmAgencyLogout()) onSessionEnd('logout')
  }, [onSessionEnd])

  const name = profile?.agency.name ?? '에이전시'
  const who = profile ? `${profile.staff.name || agencyStaffLoginLabel(profile.staff.email)} · ${profile.staff.role === 'admin' ? '관리자' : '직원'}` : ''

  return (
    <div ref={pageRef} className="bg-warm dark:bg-[#11141C] min-h-[100dvh] pb-10">
      <SEO title="마이 - 유어딜" description="유어딜 에이전시" url="/user/profile" noindex />
      <div className="mx-auto w-full max-w-[720px] lg:max-w-[1040px] lg:px-2">
        <header className="flex items-center gap-3 px-4 pt-5 pb-1">
          <AgencyAvatar name={name} url={profile?.agency.avatarUrl} size={48} />
          <div className="min-w-0">
            <h1 className="truncate text-[16px] font-semibold tracking-[-0.01em] text-gray-900 dark:text-white">{name}</h1>
            {who && <p className="mt-1 truncate text-[13px] text-gray-500 dark:text-gray-400">{who}</p>}
          </div>
          {/* 🔗 2026-11-02 대표 확정 버튼 ① — 손님 마이와 같은 부품. */}
          <AgencyInviteButton className="ml-auto" />
        </header>

        {/* ✂️ 2026-12-21 미리보기 — 여기 mt-8 과 안쪽 매장 판의 mt-8 이 겹쳐 머리 밑이 한 화면의 1/6 비어 있었다. 안쪽 것 하나만 둔다. */}
        <div>
          <AgencySection headless toss hideLogout onStoresReady={onStoresReady} onSessionEnd={onSessionEnd} />
        </div>

        <SectionTitle>설정</SectionTitle>
        {/* 손님·사장님 마이와 같은 평면 목록(폰은 선 없음) · 같은 테마 줄 — 역할마다 설정 모양이 다르면 같은 서비스로 안 읽힌다(2026-12-23). */}
        <div className="ur-my-flat">
          {emailAccount && <ListRow icon={<EditIcon size={18} />} label="비밀번호 바꾸기" onClick={() => setPwOpen(true)} testId="agency-change-password" />}
          <ListRow icon={<MessageIcon size={18} />} label={AGENCY_SUPPORT.channel}
            onClick={() => window.open(AGENCY_SUPPORT.kakaoChatUrl, '_blank', 'noopener,noreferrer')} />
          <ListRow icon={<PersonIcon size={18} />} label="손님으로도 쓰기" to="/login?returnUrl=%2Fuser%2Fprofile" />
          <ThemeToggleSection className="" />
          <ListRow icon={<LogOutIcon size={18} />} label="에이전시 로그아웃" onClick={() => { void logout() }} />
        </div>

        {pwOpen && (
          <Sheet title="비밀번호 바꾸기" onClose={() => setPwOpen(false)}>
            <div className="min-h-full bg-[#F8F7FC] dark:bg-[#11141C] p-4">
              <Suspense fallback={null}><AgencyPasswordPanel onDone={() => setPwOpen(false)} /></Suspense>
            </div>
          </Sheet>
        )}
      </div>
    </div>
  )
}
