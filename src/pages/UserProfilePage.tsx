import { useEffect, useMemo, useState, useRef, lazy, Suspense } from 'react'
import { useNavigate, useSearchParams, Navigate, Link } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import { useAuthKR } from '@/shared/stores/useAuthKR'
import { isKorea } from '@/shared/config/region'
import SEO from '@/components/SEO'
import { profileAvatarSrc, profileAvatarOnError, profileAvatarFitCls } from '@/pages/user-profile/profile-avatar'
import { logoutAll } from '@/features/auth/login-flow.service'
import { getUserProfileImage } from '@/utils/auth'
import { RewardAdCard } from '@/components/my-page/reward-ad-card'
import { ChevronRight } from 'lucide-react'
import { useNotificationSheet } from '@/components/notifications/useNotificationSheet'
// 🎨 2026-09-28: 남은 lucide 는 `ChevronRight`(프로필 편집 화살표) 하나뿐 — 조작이라 그대로 둔다.
//    2026-09-30 수익·추천 구역이 빠지며 `ReceiptIcon`·`UrShopIcon` 소비처는 사라졌다.
import { AgencyInviteDoor, AgencyTitleDoor, AgencyHeadDoor, warmAgencyZone } from '@/pages/user-profile/agency-doors'
import { BellIcon, LogOutIcon, ScanIcon, MessageIcon, InfoIcon, ReceiptIcon } from '@/components/icons/urdeal-icons'
import { ListRow, rowIcon, SectionTitle } from './user-profile/list-grammar'
import MyStats from './user-profile/MyStats'
import AccountPcBand from './user-profile/AccountPcBand'
import RoleCtaGrid from './user-profile/RoleCtaGrid'
import ShoppingGroup from './user-profile/ShoppingGroup'
import SellerSwitchInline from './user-profile/SellerSwitchInline'
import SellerSection from './user-profile/SellerSectionLazy'
export { sellerSectionReady } from './user-profile/SellerSectionLazy'
import MyAgencyZone from './user-profile/MyAgencyZone'
import { MY_TAB_DEFAULT, type MyTab } from './user-profile/my-role-tab'
import { useAgencyPresence } from './user-profile/useAgencyPresence'
import { useToolDeepLinkFallback } from './user-profile/seller-section/useToolDeepLink'
import SettingsGroup from './user-profile/SettingsGroup'
import { useMyCounts } from './user-profile/useMyCounts'
import { useMyStores } from './user-profile/useMyStores'
import { useMySnapshot } from './user-profile/useMySnapshot'
import { readReservedHeight } from './user-profile/seller-reserve'
import ThemeToggleSection from '@/components/settings/ThemeToggleSection'
import LanguageSection from '@/components/settings/LanguageSection'
import { CONSUMER_LANGUAGE_SWITCH_HIDDEN } from '@/shared/feature-flags'
// 🛡️ 2026-05-24: /account/settings 와 통합 — unique 섹션들 import.
import {
  NotificationToggleSection,
  AppVersionSection,
  DeleteAccountLink,
} from './user-profile/AccountControlsSection'
import api from '@/lib/api'
import BrandLoader from '@/components/brand/BrandLoader'
import AccountPcPane from './user-profile/AccountPcPane'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { loginPathFromHere } from '@/utils/login-return'
const ProfileEditSheet = lazy(() => import('./user-profile/profile-edit/ProfileEditSheet'))
// 🗂️ 탭 부품은 에이전시 로그인이 있을 때만 받는다(손님 첫 화면 무게 — `my-role-tab.ts` 머리말).
const MyRoleTabs = lazy(() => import('./user-profile/MyRoleTabs'))

/**
 * 🛡️ 2026-05-01: TD-018 분할 — sub-component 들을 ./user-profile/ 디렉토리로 이동.
 *   원본 inline 컴포넌트는 동일 동작을 보존하며 props 전달 패턴 유지.
 */
export default function UserProfilePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // 🛡️ 2026-04-30: 카운트 통합 fetch — 자식 컴포넌트 (CouponVoucherStats / ShoppingGroup) 가
  //   각자 호출하던 wishlist / coupon / voucher endpoint 를 1회만 호출.
  const counts = useMyCounts()
  // 🪑 2026-09-25 (설계 §14 단계 1): 좌석(내 가게)은 **이 페이지가 한 번만** 묻고 둘에게 나눠 준다 —
  //   이름 옆 칩과 "내 가게" 섹션이 각자 물으면 같은 화면이 서로 다른 답을 말하는 날이 온다.
  const sellerSeats = useMyStores()
  const ownSellerIds = useMemo(() => sellerSeats.stores.map((s) => s.seller_id), [sellerSeats.stores])
  // 🚪 대시보드 깊은 링크(`?tool=`)인데 판매 구역이 못 뜨면 대시보드로 되돌린다(2026-10-12 — `useToolDeepLink` 머리말).
  useToolDeepLinkFallback({ loading: sellerSeats.loading, failed: sellerSeats.failed, storeCount: sellerSeats.stores.length })
  // 🖥️ 2026-09-02 (대표 — "PC 모드 답지 않은 페이지"): lg+ 는 우측 칸 상단을 `AccountPcPane`(내용)으로,
  //   모바일은 종전 세로 흐름 그대로. 동기 초기화 훅이라 첫 렌더부터 정확(모바일↔PC 플래시 없음).
  const isPc = useMediaQuery('(min-width: 1024px)')
  // 🗂️ 2026-11-02 대표 확정 **안 1 + 에이전시 기본** — 에이전시 로그인이 있으면 폰 마이를 `나 | 에이전시` 탭으로
  //   가른다(`MyRoleTabs` 머리말). 없으면 `tabbed=false` 라 둘 다 참 → 종전 화면 그대로.
  //   ⚠️ PC 는 이미 왼쪽(판매)·오른쪽(손님) 두 열로 갈라 있어 탭을 세우지 않는다.
  const agencyPresence = useAgencyPresence()
  // 🏃 에이전시 구역의 코드·조회를 첫 렌더에 출발(2026-11-04 — `warmAgencyZone` 머리말). 마운트마다 한 번.
  useState(warmAgencyZone)
  const [myTab, setMyTab] = useState<MyTab>(MY_TAB_DEFAULT)
  const tabbed = !isPc && agencyPresence.on
  const showMe = !tabbed || myTab === 'me'
  const showAgency = !tabbed || myTab === 'agency'

  // ✅ Zustand 스토어 사용 (지역별)
  const authStore = useAuthKR // 🔥 2026-08-04: GLOBAL 스토어 제거(#804)
  const { user, isAuthReady } = authStore()

  const [userName, setUserName] = useState('')
  // 📸 마지막에 본 내 화면을 먼저 띄우고, 이 화면이 다 자라면 바꾼다(2026-12-23 — shared/my-snapshot.ts)
  const pageRef = useRef<HTMLDivElement | null>(null)
  const { fromSnapshot } = useMySnapshot(pageRef, !sellerSeats.loading && !sellerSeats.failed && !!userName && myTab === MY_TAB_DEFAULT)
  const [profileImage, setProfileImage] = useState<string | undefined>(() => getUserProfileImage() || undefined)
  const hasProcessedToken = useRef(false)
  // 🛡️ 2026-05-24: 프로필 편집 모달 — /account/settings 에서 흡수.
  const [editOpen, setEditOpen] = useState(false)
  // 🎬 하루 첫 방문인가 — 그날 처음 열 때만 구역이 차례로 올라온다(두 번째부터는 바로 보인다). 저장소가 막히면 움직이지 않는다.
  const [introToday] = useState(() => {
    try {
      const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10) // 한국 날짜(UTC+9) — 자정 기준이 한국 자정이 되게
      if (localStorage.getItem('ur_my_intro_day') === today) return false
      localStorage.setItem('ur_my_intro_day', today)
      return true
    } catch { return false }
  })
  const bell = useNotificationSheet()  // 🔔 벨 → 올라오는 시트. 배선은 `NotificationSheet` 머리말.
  /* 🧹 2026-10-11 — 여기 있던 `profileForm` + `/api/auth/me` 조회를 **시트 안으로** 옮겼다.
     A-2 시트는 전화번호 말고도 소개·주소·SNS 를 읽어야 해서 조회가 한 곳에 모여야 하고,
     부모에 남겨 두면 같은 것을 두 곳에서 읽게 된다(이 레포가 반복해 당한 클래스). */

  useEffect(() => { document.title = t('userProfile.docTitle') }, [t])

  // 🛡️ 2026-05-01: Firebase 100% 제거 — firebase_token URL 파라미터 처리 dead path 가 됨.
  //   카카오 콜백은 세션 쿠키로 인증되므로 별도 토큰 교환 불필요.
  //   URL 에 userName / profileImage 가 들어오면 localStorage 만 업데이트 후 정리.
  useEffect(() => {
    const userNameParam = searchParams.get('userName')
    const profileImageParam = searchParams.get('profileImage')
    const firebaseToken = searchParams.get('firebase_token') // legacy — 그냥 무시

    if (userNameParam || profileImageParam || firebaseToken) {
      if (userNameParam) localStorage.setItem('user_name', userNameParam)
      if (profileImageParam) localStorage.setItem('user_profile_image', profileImageParam)
      hasProcessedToken.current = true
      navigate('/user/profile', { replace: true })
    }
  }, [isAuthReady])

  // ✅ 사용자 이름 + 프로필 이미지 설정
  useEffect(() => {
    const name = user?.displayName || localStorage.getItem('user_name') || t('userProfile.defaultName')
    setUserName(name)
    const image = user?.photoURL || getUserProfileImage() || undefined
    setProfileImage(image)
  }, [user])

  // 🔄 로딩 중 (한국: localStorage 인증이므로 isAuthReady 무시)
  // 🚑 2026-07-10 (로딩 전수조사 — 로더 전면 통일): ad-hoc 스피너 → BrandLoader.
  if (!isAuthReady && !isKorea()) {
    return (
      <div className="min-h-[100dvh] bg-warm dark:bg-[#11141C]">
        <BrandLoader fullScreen />
      </div>
    )
  }

  // 🚫 로그인 안 됨
  // 🏭 2026-06-04 (사용자 신고 — 마이 클릭 시 / 로 튕김 영구수정):
  //   기존 `user_type === 'user'` 검사는 셀러+유저 이중 로그인 시 user_type 이 'seller' 로
  //   덮여 실패 → /login → PublicRoute(이미 로그인 판단) → / 로 튕기는 무한 redirect 유발.
  //   ProtectedRoute.isUserLoggedIn() 과 동일 기준(user_id / session_login 존재)으로 통일 —
  //   CLAUDE.md 잠금규칙("토큰/ID 존재만으로 인증 판단, user_type 추가검사 X")과 정합.
  const isLoggedInViaLocalStorage = !!localStorage.getItem('user_id') || !!localStorage.getItem('session_login')
  if (!user && !isLoggedInViaLocalStorage) {
    return <Navigate to={loginPathFromHere()} replace />
  }

  // ✅ 로그아웃 핸들러
  // 🔑 2026-07-07 (대표 확정 "전부 로그아웃"): 마이페이지 로그아웃 = 소비자+셀러+어드민+에이전시 전 세션 종료.
  //   배경: 이전엔 logout('user') 로 소비자만 지웠으나, 다중역할 계정(어드민/셀러 + 소비자)에선
  //   대시보드 Bearer 토큰(seller_token/admin_token 등)이 남아 isLoggedInSync()=true → 홈이 여전히
  //   "로그인됨"으로 보임 → 대표 신고 "로그아웃이 안 됨". 이중 로그인 편의를 포기하고 명시적
  //   로그아웃은 전 역할을 완전히 종료(logoutAll — 서버 ur_* 세션쿠키 전체 삭제 await + 전 역할 localStorage 정리).
  const handleLogout = async () => {
    try {
      await logoutAll()  // 내부에서 하드 리로드('/') 로 마무리
    } catch (error) {
      if (import.meta.env.DEV) console.error('[UserProfilePage] ❌ 로그아웃 실패:', error)
      window.location.href = '/'
    }
  }

  /**
   * 🐢 2026-11-02 대표 *"부분적으로 느린 경우들이 많아서 유저들이 헷갈려해"* — 좌석 조회가 도는 동안엔 **지난번 값**으로 칸을 잡는다.
   *   종전엔 조회가 끝나기 전까지 "가게 없음"(820px 한 칸)으로 그렸다가 도착하면 두 칸으로 **폭이 확 바뀌었다**
   *   (실사용 기록: `div.ur-account-pane` 폭 519→909 · 602→1050, 2.7~3.3초). 판매 구역이 지난 렌더에서 잰 높이
   *   (`seller-reserve.ts`)가 있으면 지난번에 가게가 있었다는 뜻이다. 조회가 끝나면 늘 실제 값으로 돌아간다.
   * 📐 2026-12-23 처음 온 기기엔 잰 높이가 없다 — 사장님 로그인(`ownerSectionShown`)이면 처음부터 두 칸이다(PC 첫 방문 밀림 0.51 → 0).
   */
  /** '내 가게' 제목 — `SellerSectionLazy` 가 판을 세우는 조건과 같다(조회 중엔 셀러 토큰, 끝나면 매장 수). */
  const ownerSectionShown = sellerSeats.loading
    ? (() => { try { return !!localStorage.getItem('seller_token') } catch { return false } })()
    : !sellerSeats.failed && sellerSeats.stores.length > 0
  const hasSeats = sellerSeats.loading ? sellerSeats.stores.length > 0 || ownerSectionShown || readReservedHeight() > 0 : sellerSeats.stores.length > 0

  /**
   * 🎗️ 2026-10-11 **안 5** — PC 에서 두 열로 쪼개는가. 설정 구역의 자리를 이 값이 정한다.
   * ⚠️ `isPc` 만으로는 안 된다 — 좌석이 0 곳이면 `ur-account-cols` 가 평범한 블록이라
   *   왼쪽·오른쪽이 그냥 세로로 이어지고, 설정이 본문보다 **먼저** 그려진다.
   */
  const pcSplit = isPc && hasSeats

  /**
   * ⚙️ 설정 구역은 **한 벌만 만든다.** 안 5 에서 이 블록은 PC(두 열)면 왼쪽 아래, 아니면
   * 종전 자리(오른쪽/본문 흐름)에 선다 — 자리는 둘인데 **정의는 하나**다.
   * 🩸 복붙하면 반드시 갈린다. 이 레포가 같은 클래스로 두 번 당했다(09-28 헤더 문법 · 09-30 구역 제목).
   */
  const settingsBlock = (
    <SettingsGroup>
      <NotificationToggleSection />
      {/* 🧱 가로 패딩 없음 — 줄이 자기 `px-4` 를 갖는다(2026-09-30 안 C 정합). */}
      <ThemeToggleSection className="ur-content-medium lg:px-5" />
      {/* 🌐 2026-08-11: 번역이 반쯤 빈 상태(언어당 [TODO] 289개)에서 전환을 열어 두면
          어중간한 화면이 된다. 한국 전용 서비스라 문을 닫는다 — 플래그 false 로 즉시 복원. */}
      {!CONSUMER_LANGUAGE_SWITCH_HIDDEN && <LanguageSection className="ur-content-medium px-5 lg:px-8 pt-3" />}
      {/* 🧹 2026-09-02 (대표 "앱 정보는 맨 밑에 넣어줘"): 버전 표기는 **찾을 수 있으면 되는 정보**라
          설정 그룹을 열어야 보이는 자리가 아니라 페이지 맨 아래(약관·FAQ 옆)로 내렸다. */}
      {/* 🚪 2026-09-30 — 로그아웃이 **설정 · 계정 안**으로 들어왔다 (대표 *"맨 하단도 좀 정리해야
          할 것 같아"*). 종전엔 페이지 맨 아래 흰 판 버튼이었는데, ⓐ 로그아웃은 설정이지 독립 구역이
          아니고 ⓑ 안 C 에서 **흰 판은 "파는 쪽" 표시자**라 손님 구역에 판이 하나 떠 있으면 그 표시가
          무의미해진다(표면 규칙 ⑦). ⇒ 다른 줄과 같은 평면 줄로. */}
      {/* 🧹 2026-11-02 대표 *"마이페이지 맨 밑에도 엉성하고"* — 맨 아래 잔글씨 링크 뭉치(카카오톡 상담·FAQ·
          약관·개인정보·환불)를 **설정 · 고객지원 구역의 정식 줄 셋**으로 올렸다. 잔글씨는 누를 자리가 작고
          줄바꿈 위치가 화면마다 달라 엉성해 보였다. 약관·개인정보·환불·사업자 정보는 **홈 맨 아래 회사 정보**
          (`CompanyInfoFooter`)가 갖고, 여기 `약관·정책` 줄이 `/terms` 로 간다(손님 마이와 같은 줄). */}
      <div>
        <ListRow icon={rowIcon(MessageIcon)} label={t('userProfile.kakaoConsult', { defaultValue: '카카오톡 상담' })}
          onClick={() => window.open('http://pf.kakao.com/_AITdn/chat', '_blank', 'noopener,noreferrer')} />
        <ListRow icon={rowIcon(InfoIcon)} label={t('userProfile.faq', { defaultValue: '자주 묻는 질문' })} to="/faq" />
        <ListRow icon={rowIcon(ReceiptIcon)} label={t('guest.my.terms', { defaultValue: '약관·정책' })} to="/terms" />
        <ListRow icon={rowIcon(LogOutIcon)} label={t('userProfile.logout')} onClick={handleLogout} />
      </div>
    </SettingsGroup>
  )

  // 🛡️ 2026-04-30 v4 Wallet 디자인 시안 매칭 — InsetGroup 형태로 정돈, 모든 기능 보존
  return (
    /* 🎨 2026-08-30 (대표 — "마이는 UX/UI 전반이 문제"): 표면을 뒤집었다.
       이전엔 **흰 배경 위에 회색 카드 8개**였다 — 딜 잔액도, 주문 현황도, 리뷰어 레벨도,
       이용 내역도, 수익도, 설정도 전부 `bg-gray-100 rounded-2xl` 로 같은 무게였다.
       화면이 "이 중 무엇이 중요한지" 를 한 마디도 안 하고 기능을 나열만 한다 — 그게
       대표가 본 "AI 티" 다. 사람이 만든 마이페이지에는 강조가 **하나**뿐이다.
       ⇒ 바탕을 웜 화이트(#F8F7FC)로 내리고 그룹을 **흰 카드**로 띄운다. 유어샵에서 같은
          문제를 같은 방법으로 이미 고쳤고(surface-token 테스트가 지킨다) — 두 화면의
          표면 언어가 이제 같다.
       ⚠️ `min-h-screen`(=100vh)은 모바일에서 주소창을 포함해 실제 보이는 영역보다 크다
          (CLAUDE.md 모바일 뷰포트 룰) → `min-h-[100dvh]`. */
    <div ref={pageRef} className="bg-warm dark:bg-[#11141C] flex flex-col min-h-[100dvh] pb-7">
      <SEO title={t('userProfile.docTitle')} description={t('userProfile.seoDesc')} url="/user/profile" noindex />
      <h1 className="sr-only">{t('nav.mypage', { defaultValue: '마이페이지' })}</h1>

      {/* v4 Hero Profile — 프로필 + 알림/설정 버튼 (상단 Large Title 바 제거) */}
      {/* 🎫 2026-09-02: 06-05 의 보라 그라디언트 띠 삭제(표면 규칙 ⑥ 그라디언트 0 — 다크에서 남보라 색이
          체계 밖 색이었다). PC(lg+)에서는 이 헤더 자체를 숨기고 우측 칸의 프로필 카드가 대신한다. */}
      <div className={isPc ? 'hidden' : ''}>
      {/* 🗂️ 2026-11-03 대표 확정 *"안 1 다듬기"* — 탭은 **맨 위**(알림 종과 한 줄), 그 아래 머리는 탭을 따라 바뀐다:
          '나' = 정지원 · 프로필 편집 / '에이전시' = 에이전시 이름 · 역할 · 매장 수 + 매장 영입.
          ⏳ 탭 부품은 lazy 라 같은 높이(44px)로 자리를 잡아 둔다 — 늦게 와도 아래가 밀리지 않는다. */}
      {tabbed && (
        <div className="ur-content-medium flex items-center gap-2 pl-4 pr-2 pt-3">
          <Suspense fallback={<div className="flex-1 h-[50px]" aria-hidden="true" />}><MyRoleTabs value={myTab} onChange={setMyTab} /></Suspense>
          <button onClick={bell.open} aria-label={t('userProfile.ariaNotifications')} className="rounded-full flex items-center justify-center w-11 h-11 shrink-0 text-gray-900 dark:text-white active:opacity-70">
            <BellIcon className="w-6 h-6" aria-hidden="true" />
          </button>
        </div>
      )}
      {showMe && <div className={tabbed ? 'ur-content-medium px-5 lg:px-8 pt-3 pb-5' : 'ur-content-medium px-5 lg:px-8 pt-5 pb-5'}>
        <div className="flex items-center gap-3">
          <img
            src={profileAvatarSrc(profileImage, 128)}
            alt={`${userName} 프로필 이미지`}
            loading="lazy"
            decoding="async"
            className={`w-12 h-12 rounded-full flex-shrink-0 ${profileAvatarFitCls(profileImage)}`}
            style={{ border: '2px solid rgba(255,255,255,0.15)' }}
            onError={(e) => profileAvatarOnError(e.currentTarget, profileImage)}
          />
          {/* 🎨 2026-09-28 (대표 *"대기업수준이 필요해"*) — **'프로필 편집' 회색 알약을 없애고
              프로필 줄 전체를 누르게 했다.** 그 알약은 크림 바탕 위 `bg-gray-100` 이라 배경과 거의
              같은 색이었고(떠 있지도 눌러 보이지도 않았다), 이름·이메일 아래 **세 번째 줄**을 차지해
              헤더만 세 층이 됐다. 토스·카카오페이·당근의 마이 헤더는 전부 *프로필 블록 자체가 한 행*
              이고 오른쪽에 화살표 하나다 — 요소는 하나 줄고 누를 면적은 훨씬 넓어진다.
              ⚠️ 알림 벨은 **바깥에 그대로** 둔다(이 버튼 안에 넣으면 벨이 편집을 여는 셈이 된다). */}
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="flex-1 min-w-0 flex items-center gap-2 text-left active:opacity-70 transition-opacity"
            aria-label={t('userProfile.editProfile', { defaultValue: '프로필 편집' })}
          >
            {/* 📋 2026-10-25 (대표 확정 **위쪽 안 3**) — 이름 아래가 이메일 대신 **'프로필 편집 ›'** 이다.
                이메일은 이 줄을 누르면 열리는 편집 화면이 보여 주고, 이름 줄 오른쪽 끝의 12px 글자 + 화살표가
                이름과 같은 줄에서 다퉈 붐볐다(대표 *"분산되고 복잡해 보여"*). 아바타도 64 → 48px. */}
            <span className="flex-1 min-w-0">
              {/* 👤 2026-11-03 대표 *"사장님이라고도 표시가 되어있어야 할 것 같은데"* — 가게가 있으면 이름 옆에 `사장님 · 매장 N곳`.
                  같은 줄 안이라 늦게 떠도 아래가 밀리지 않는다. 모르는 동안(loading)엔 안 그린다. */}
              <span className="flex items-center gap-2 min-w-0">
                <span className="min-w-0 truncate text-[16px] font-semibold text-gray-900 dark:text-white" style={{ letterSpacing: '-0.01em' }}>{userName}</span>
                {!sellerSeats.loading && sellerSeats.stores.length > 0 && (
                  <span data-testid="my-owner-chip" className="shrink-0 rounded-full bg-brand-tint px-2 py-1 text-[12px] font-medium text-brand-text">
                    {t('userProfile.ownerChip', { defaultValue: '사장님 · 매장 {{n}}곳', n: sellerSeats.stores.length })}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1 mt-1 text-[13px] text-gray-500 dark:text-gray-400">{t('userProfile.editProfile', { defaultValue: '프로필 편집' })}<ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" /></span>
            </span>
          </button>
          <SellerSwitchInline seats={sellerSeats} />
          {/* 알림 버튼 — 프로필 우측 (설정 톱니는 '프로필 편집' 알약과 중복이라 제거, 설정은 하단 '설정' 그룹)
              🔔 2026-10-11 (대표 *"알림 페이지가 별도로 나오는게 아니라 위에서 올라오는 형태로"*):
                 `/notifications` 이동 → **올라오는 시트**. PC 는 2026-07-18 부터 이미 그 자리에서 열렸고
                 모바일만 페이지로 떠나고 있었다(보던 목록의 스크롤·필터가 날아간다). */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* 🔗 2026-11-02 대표 확정 버튼 ① — 에이전시 로그인이 있을 때만 선다. */}
            {!tabbed && <AgencyInviteDoor />}
            {!tabbed && <button onClick={bell.open} aria-label={t('userProfile.ariaNotifications')} className="rounded-full flex items-center justify-center w-11 h-11 -mr-2 text-gray-900 dark:text-white active:opacity-70">
              <BellIcon className="w-6 h-6" aria-hidden="true" />
            </button>}
          </div>
        </div>
      </div>}
      {/* 🏢 '에이전시' 탭의 머리 — 정지원·프로필 편집 자리에 에이전시 이름이 선다(매장 영입 버튼 포함). */}
      {tabbed && !showMe && <AgencyHeadDoor storeCount={sellerSeats.stores.length} />}
      </div>{/* /모바일 헤더 */}

      {/* 🧭 2026-09-28 (대표 *"PC 버전이나 모바일이나 너무 별로 · 허술해"*): **좌측 내비를 걷어냈다.**
          🩸 그 내비(`AccountSideNav`, 08-19 그루폰 시안)는 두 가지가 동시에 틀려 있었다 —
            ① **자기가 사는 페이지에만 있었다.** `/user/profile` 에서만 렌더되므로 '주문 내역' 을 누르면
               `/my-orders` 로 가고 **거기엔 그 내비가 없다.** 누르는 순간 사라지는 내비였다.
            ② 일곱 항목 중 **넷이 오른쪽 열과 중복**(이용권·교환권·찜·설정)이었다. 그건 09-02 에
               대표가 *"PC 모드 답지 않다 · 같은 항목을 두 번"* 이라고 지적해 `AccountPcPane` 을
               만들게 한 바로 그 증상이고, 내비가 남아 있어서 되살아나 있었다.
          걷어내니 본문이 888 → 1200px 을 쓴다(216 내비 + 32 gap 회수). 목적지는 하나도 안 잃었다 —
          넷은 오른쪽 열이 **숫자와 함께** 갖고 있고, 배송지·주문 내역은 `내가 산 것` 목록에 있다.
          모바일(<lg)에서는 `ur-account-pc` 가 아무 일도 하지 않아 **지금 흐름 그대로**다. */}
      <div className="ur-account-pc ur-my-flat">
        {/* 📖 안 5 — 판매가 없으면 한 칸이고, 그때만 읽을 수 있는 폭(820px)으로 좁힌다.
            ⚠️ 조건식은 아래 두 열 래퍼와 **글자 그대로 같아야 한다** — 갈리면 한쪽은 좁고 한쪽은
               넓어져 띠·목록·푸터의 왼쪽 끝이 어긋난다(시험이 그 동일성을 대조한다). */}
        <div className={hasSeats ? 'ur-account-pane min-w-0' : 'ur-account-pane ur-account-pane--single min-w-0'}>
      {/* 🧭 2026-10-11 **안 5** — 빵부스러기가 **칸 안으로** 들어왔다.
          종전엔 `.ur-account-pc` 바깥에서 자기 1200px 를 따로 잡았는데, 비셀러 화면에서 칸이
          820px 로 좁아지자 빵부스러기만 홀로 왼쪽 끝에 남았다(렌더로 확인 — 본문보다 350px 왼쪽).
          칸 안에 두면 넓든 좁든 **띠·목록과 같은 왼쪽 끝**에 선다.
          🧱 `px-4` — 평면 줄(`ListRow`)·머리 띠와 같은 값이다(그 셋이 한 선 위에 서야 한다). */}
      <div className="hidden lg:block px-4 pt-1 pb-3">
        <p className="text-[12px] text-gray-400 dark:text-gray-500">
          <Link to="/" className="hover:underline">홈</Link>
          <span className="mx-2">/</span>
          <span className="text-gray-600 dark:text-gray-300 font-medium">내 계정</span>
        </p>
      </div>


      {/* 🖥️ 2026-09-02 PC: 우측 칸 상단 = 내용(프로필 카드 · 숫자 넷 · 주문/리뷰어 · 곧 쓸 이용권 · 타일).
          모바일: 종전 흐름(딜 잔액 카드 → 주문 현황 → 리뷰어 → 이용 내역 목록) 그대로. */}
      {/* 🖥️ 2026-09-28 (대표 확정 **PC 1안 — "오늘이 머리"** · 시안 `PcFull1`): 판매 구역은 **전폭**이고
          그 아래부터 **두 열**이다. 안 나누면 888px 한 줄에 블록 열한 개가 세로로 1,900px 쌓이고,
          좌측 내비는 440px 에서 끝나 그 아래 1,500px 가 빈다 — 대표 *"PC 가 너무 별로, 허술하다"*(09-28)의
          실체가 그것이었다.
          ⚠️ **모바일에서는 이 래퍼가 아무 일도 안 한다**(`display:block`) — 자식이 종전 순서 그대로 흐른다.
          ⚠️ 균등 2열이 아니다. 왼쪽이 1.25, 오른쪽이 1 — 균등으로 쪼개면 한 칸이 폰보다 좁아진다
             (09-28 에 그 계산만 보고 "2열 안 함" 으로 결론 냈던 것이 오판이었다. 시안은 비대칭이고
              내비를 216 → 178 로 좁혀 본문을 996px 로 쓴다). */}
      {/* ⚠️ **가게가 없으면 두 열로 나누지 않는다.** 왼쪽 열은 판매 전용이라, 좌석이 0 이면
          그 칸이 통째로 비고 손님 블록이 전부 좁은 오른쪽으로 몰린다(첫 판에서 실제로 그랬다).
          판매가 있을 때만 쪼갠다 — 없으면 종전 한 열 그대로다. */}
      {/* 🔢 2026-09-29 (대표 확정 **안 C**) — 숫자 한 줄이 **맨 위**이고 폰·PC 가 같다.
          종전엔 같은 숫자가 두 벌이었다: 폰은 딜 잔액 카드 하나(`TeamPointsCard`, 판매 구역 *아래*),
          PC 는 우측에 **큰 카드 넷**(딜·이용권·교환권·쿠폰)인데 **그중 셋이 0** 이었다 — 0 을 네 번
          말하려고 우측 칸의 절반을 쓰고 있었다. 코레일톡이 같은 일을 구분선 한 줄로 하는 것을
          보고 대표가 이 형태를 골랐다.
          ⚠️ 2열 래퍼 **밖**이다 — 숫자는 판매/손님 어느 쪽 것도 아니라 두 칸 위에 걸쳐야 한다. */}
      {/* 🎗️ 2026-10-11 **안 5**(대표 *"안 5로 진행하자"*) — PC 는 이 자리가 **머리 한 줄 띠**다:
          [아바타 · 이름 · 프로필 편집] … [숫자 셋/넷] [알림]. 종전엔 프로필이 좁은 오른쪽 칸 안
          **흰 판 카드**로 따로 있어 머리 정보가 두 군데로 흩어졌고, 그 판이 손님 칸에 떠 있어
          안 C 의 *"판은 파는 쪽에만"* 도 깨고 있었다.
          🔢 숫자는 **같은 부품**(`MyStats`)이다 — 띠 모드로 끼울 뿐이라 폰과 값이 갈릴 수 없다.
             ⚠️ 두 호출부가 **같은 세 prop** 을 넘겨야 한다(시험이 대조한다). */}
      {isPc ? (
        <AccountPcBand
          counts={counts}
          userName={userName}
          profileImage={profileImage}
          onEditProfile={() => setEditOpen(true)}
          onBell={bell.open}
          sellerSeats={sellerSeats}
        />
      ) : null}

      {/* 🎬 2026-11-02 시안 마이 "구역 차례 등장"(대표 "다 해주고") — 하루 첫 방문에만 구역이 위에서부터 차례로 올라온다(CSS 는 MyStats). */}
      <div className={`${hasSeats ? 'ur-account-cols ur-account-cols--split' : 'ur-account-cols'}${introToday && !fromSnapshot ? ' ur-my-intro' : ''}`}>
      <div className="ur-account-col min-w-0">

      {/* 🖥️ 판매는 **넓은 쪽**(1.25)에 산다 — 시안 `PcFull1` 과 같은 자리다.
          목록 행이 [이름 + 설명 + ›] 이라 좁히면 설명이 먼저 잘린다. */}
      {/* 🧩 2026-11-02 통합 시안 v2 — 에이전시가 있으면 그 이름이 매장 판의 구역 제목이 된다. */}
      {isPc ? <AgencyTitleDoor storeCount={sellerSeats.stores.length} /> : null}
      {isPc ? <SellerSection state={sellerSeats} /> : null}
      {/* 🏢 2026-10-26 안 A — '내 가게' 바로 아래 '에이전시' 구역(에이전시 로그인이 있을 때만). */}
      {isPc ? <MyAgencyZone ownSellerIds={ownSellerIds} /> : null}

      {/* ⚙️ 2026-10-11 **안 5** — 설정이 **넓은 왼쪽 칸 아래**로 내려왔다.
          안 5 에서 오른쪽은 손님 쪽(곧 쓸 이용권 · 내가 산 것)만 남는데, 설정까지 거기 두면
          오른쪽만 길어지고 왼쪽 아래가 통째로 빈다(판매 구역은 한 판에서 끝난다).
          ⚠️ **두 열로 안 쪼갤 때는 여기 두면 안 된다** — 그때 `ur-account-cols` 는 평범한 블록이라
             설정이 본문보다 **먼저** 그려진다. 그래서 `pcSplit` 일 때만 이쪽, 아니면 오른쪽이다.
          ⚠️ 블록을 **복붙하지 않는다**(`settingsBlock` 한 벌을 자리만 바꿔 건다) — 두 벌이면 갈린다. */}
      {pcSplit ? settingsBlock : null}

      </div>{/* /왼쪽 열 — 판매 */}
      <div className="ur-account-col ur-account-col--narrow min-w-0">

      {isPc ? (
      <>
        {/* 🖥️ 2026-09-28: 프로필·숫자 넷·티켓·타일은 **좁은 오른쪽 열**에 그대로 있다(하나도 안 지웠다).
            ⚠️ 그 안의 4열·3열 격자는 좁은 칸에서 글자가 잘린다 — `--narrow` 가 CSS 로 접어 준다
               (첫 판에서 실제로 `내...` `찜.` 으로 잘렸다).
            종전엔 프로필 카드가 이 칸의 머리였는데, PC 를 여는 사장님이 보려는 건 *오늘 얼마고 무엇이
            대기인가* 하나다. 프로필·숫자 넷·티켓·타일은 그대로 그 아래에 있다(하나도 안 지웠다 —
            시안이 그것들을 빠뜨렸던 게 09-28 에 "PC가 심플하다" 로 드러난 실수다).
            ⚠️ 모바일은 이 분기를 안 타고 아래 `<>` 쪽이 그대로다(종전과 동일 순서). */}
        <AccountPcPane />
      </>
      ) : (
      <>
      {/* 🏪 2026-09-25 (대표 확정 §14 — "하는 것도 마이에서"): 판매가 **맨 위**.
          사장님은 하루에 이 화면을 가장 많이 열고, 그때 보려는 건 오늘 숫자다. 셀러가 아니면 렌더 0. */}
      {/* 👤 2026-11-03 대표 *"사장님이라고도 표시"* — 사장님이라는 말은 이름 옆 칩이 한다(2026-12-24 — 바로 아래서 또 말하지 않는다). 에이전시가 없으면 판 위 제목은 '내 가게'. 에이전시가 있으면 그 이름이 제목이다(아래 문).
          ⚠️ 조건은 **판(`SellerSectionLazy`)이 서는 조건과 같아야** 한다 — 조회 중엔 셀러 토큰이 있으면 판이 먼저 서는데, 제목이 응답 뒤에
             끼어들면 판 전체가 49px 밀린다(CI `layout-shift` 마이(셀러) 첫 방문에서 실측). */}
      {!tabbed && !agencyPresence.on && ownerSectionShown && <SectionTitle>{t('userProfile.ownerTitle', { defaultValue: '내 가게' })}</SectionTitle>}
      {showAgency && <>
        {/* 폰 탭이면 이름은 머리가 갖는다(AgencyHeadDoor) — 여기 제목은 탭이 없는 화면에서만. */}
        {!tabbed && <AgencyTitleDoor storeCount={sellerSeats.stores.length} />}
        {/* ⏳ 좌석 조회 중에도 판을 세워 둔다(SellerSection 이 자리를 예약한다) — 늦게 생기면 아래가 밀린다. */}
        {/* 🏪 2026-12-07 에이전시 직원 *"프로필 눌렀을 때 바로 휴일도로 안 넘어가서 불편"* — 폰 '에이전시' 탭은 내 가게 판을
            구역에 맡겨 **고른 맡은 매장 판 아래**에 세운다(`AgencyStoresPanel` mineSlot). PC·탭 없는 화면은 종전 그대로. */}
        {!tabbed && <SellerSection state={sellerSeats} />}
        <MyAgencyZone ownSellerIds={ownSellerIds} inHead={tabbed} mineSlot={tabbed && (sellerSeats.loading || sellerSeats.stores.length > 0) ? (
          // 🏪 2026-12-24 — 제목을 단다. 맡은 매장과 내 가게에 같은 이름의 버튼·줄이 있어, 제목이 없으면 어느 가게 것인지 알 수 없었다.
          <div data-testid="agency-store-card"><SectionTitle>{t('userProfile.ownerTitle', { defaultValue: '내 가게' })}</SectionTitle><SellerSection state={sellerSeats} /></div>
        ) : undefined} />
      </>}

      {/* v4 광고 리워드 카드 — 딜 버는 수단이라 딜 잔액 바로 아래(웹은 null 렌더·네이티브 전용) */}
      {showMe && <RewardAdCard />}

      {/* 🧹 2026-06-22 (대표 — '내 자산 먼저' IA 재배치): 소비자 본인 자산(주문현황+나의 이용내역)을
          역할 진입/수익 CTA 보다 위로. 순서: 딜 잔액(딜 벌기) → 나의 이용내역 → 수익·추천(접힘) → 역할 진입. */}

      {/* v4 주문 현황 */}
      {/* 🎟️ 2026-09-02 (대표 "매장 계산대는 셀러 계정이라면 위에 있어야하지 않을까"): 최상단으로.
          손님 앞에서 QR 을 찍는 동작이라 **하루에 가장 많이 누르는 버튼**인데, 그동안 로그아웃·탈퇴
          바로 위(페이지 최하단)에 있어 매번 끝까지 스크롤해야 했다. 셀러 계정에서만 뜬다. */}
        {/* 🎟️ 2026-07-06 (대표 — 계산대 스캔을 셀러 대시보드 말고 메인에서): 사업자 유저 '매장 계산대'
            강조 카드. 손님 이용권 QR 스캔 = 매일 수십 번 쓰는 계산대 동선 → 최상단·큰 카드로 노출.
            🎟️ 2026-09-25 (설계 §18 단계 3): 평소엔 "내 가게" 섹션의 브랜드 줄이 이 자리를 대신한다
            (그쪽은 **먼저 그 가게 좌석에 앉히고** 보낸다 — 소각은 되돌릴 수 없다).
            여기 남긴 건 **폴백**이다: 좌석 목록을 못 받았거나(요약 실패) 정지 매장이라 섹션이
            안 뜨는 경우. 그때도 계산대로 가는 길이 사라지면 안 된다. 둘은 상호배타다. */}
        {/* ⏳ 2026-09-30 (대표 *"2번째 이미지가 로딩에 나오다가 첫번째 이미지로 바뀌더라?"*):
            `!sellerSeats.loading` 을 더했다. 종전엔 좌석 조회가 **도는 동안에도** 이 카드가 떴다가
            응답이 오면 사라져(하네스 실측 — `사라짐: ["매장 계산대", …]`), 손님 줄 전체가 **+336px**
            밀렸다. 이 카드는 주석이 말하듯 *폴백*이다 — "아직 모른다" 는 "없다" 가 아니다. */}
        {showAgency && !!localStorage.getItem('seller_token') && !sellerSeats.loading && sellerSeats.stores.length === 0 && (
          <div className="ur-content-medium px-5 lg:px-8 pt-4">
          <button
            type="button"
            onClick={() => navigate('/store/scan')}
            className="w-full flex items-center gap-3 p-5 rounded-2xl bg-gray-900 dark:bg-white active:scale-[0.99] transition-transform"
          >
            <span className="w-11 h-11 rounded-xl bg-white/15 dark:bg-gray-900/10 flex items-center justify-center shrink-0">
              <ScanIcon className="w-6 h-6 text-white dark:text-gray-900" aria-hidden="true" />
            </span>
            <span className="text-left min-w-0">
              <span className="block text-[15px] font-bold text-white dark:text-gray-900">{t('userProfile.storeCheckout', { defaultValue: '사용처리' })}</span>
              <span className="block text-[12px] text-white/75 dark:text-gray-900/70 mt-1">{t('userProfile.storeCheckoutDesc', { defaultValue: '손님 이용권 QR을 스캔해 바로 사용 처리' })}</span>
            </span>
          </button>
          </div>
        )}

      {/* 🗑️ 2026-09-30 — **동네 리뷰어 레벨 카드를 마이에서 뺐다** (대표 *"동네 리뷰어 lv.1 이건
          지금 없어도 되지 않나? 마이에서?"* → *"동네 리뷰어 lv.1 은 빼줘"*).
          ⚠️ **기능을 지운 게 아니다** — 후기 미션의 진짜 문은 `/my-vouchers` 의 *사용한* 이용권에
          붙는 `ReviewBonusButton` 이고(후기는 쓰고 나서 쓴다), 이 카드는 그 위에 얹힌 상시 홍보였다.
          부품(`ReviewLevelCard.tsx`)·API(`/api/review-bonus/my-level`)·어드민 검증은 그대로 살아 있다.
          되살릴 때: 레벨 전용 혜택이 실제로 생긴 뒤에 — 지금 라이브 활성 이용권 중 레벨을 요구하는
          것이 0개라, 이 카드는 없는 혜택을 향해 진행바를 채우고 있었다. */}

      </>
      )}

      {/* 🛍️ v4 쇼핑 InsetGroup — '내가 산 것'(이용권·자산 / 관심 / 주문·배송). 2026-09-28 이름 E.
          🎗️ 2026-10-11 **안 5** — 분기 **밖으로 끌어올렸다. 이제 PC 도 폰과 같은 이 목록을 쓴다.**
          종전 PC 는 `AccountPcPane` 안에 **손으로 적은 타일 셋**(숙소·단골·찜)을 따로 갖고 있었다.
          둘이 나빴다: ① 타일은 `shadow-lift` **판**이라 안 C 의 *"판은 파는 쪽에만"* 을 깼다
          ② 셋뿐이라 **쿠폰함·주문 내역·배송지·내 리뷰는 PC 에서 갈 길이 아예 없었다**
             (상단 숫자 줄이 쿠폰을 들고 있을 뿐 나머지 셋은 고아였다).
          같은 부품을 쓰면 그 둘이 **구조적으로** 사라진다 — 목록이 하나니까 갈릴 수가 없다. */}
      {/* 📍 2026-10-18 (대표 *"다 해줘"*): 폰의 '이용권 현황' 바는 이 구역 **안**(제목 아래)으로 옮겼다 —
          종전엔 어느 구역에도 속하지 않은 채 떠 있었고, 사장님 화면에선 '내 가게' 판과 '내가 산 것' 제목
          사이에 끼어 있었다. 산 이용권의 기록이니 '내가 산 것' 이 그 집이다.
          PC 는 `AccountPcPane` 의 '곧 쓸 이용권' 카드 안에 이미 있어 여기서 또 그리지 않는다(두 번 서면 안 된다). */}
      {/* 🧭 2026-12-23 산 것은 전부 이 구역 하나 — 폰은 내 딜·내 이용권 줄도 여기 맨 앞에 선다(종전엔 '내 가게' 위에 따로 있어
          사장님 화면에서 산 것이 위아래로 갈렸다). PC 는 머리 띠가 그 숫자를 갖는다. */}
      {showMe && <ShoppingGroup counts={counts} head={isPc ? undefined : <MyStats voucher={counts.voucher} voucherSoon={counts.voucherSoon} coupon={counts.coupon} />} intro={sellerSeats.intro} />}

      {/* 🗑️ 2026-09-30 — **수익 · 추천 구역을 마이에서 뺐다** (대표 *"수익 추천은 지금은 아예
          마이에서 안보여도 될 것 같아"*).
          ⚠️ **기능을 지운 게 아니다.** 라우트 넷(`/influencer`, `/creator`, `/user/affiliate`,
          `/influencer/settlement`)과 카드 부품(`EarningsGroup`·
          `MyReferralCard`)은 그대로 살아 있다. 그리고 소비자 유입도 남는다 —
          홈 `DealEarnStrip`(내 추천 링크), `/my-deal-history`, `/referral` 이 같은 곳으로 보낸다
          (2026-07-29 인계가 기록한 인바운드 세 곳 중 둘). 되살릴 때는 이 자리에 한 블록을 되돌리면 된다.
          🔎 왜 지금 뺐나: 이 구역은 **접혀 있었다**. 접힌 채 제목 하나와 줄 하나(`내가 소개한 것`)만
          차지하고 있었고, 그 한 줄을 위해 구역 제목이 하나 더 서 있었다 — 대표가 지적한 '촌스러움'의
          실체 중 하나가 *한 줄짜리 구역*이다. */}

      {/* 🛡️ 2026-05-21: 역할 진입 CTA 2x2 grid — 공구개최 / 사장님 / 셀러 / 에이전시.
            ur-content-medium 부모 wrap — 다른 섹션과 동일 폭 정렬 (overflow 영구 fix). */}
      {/* 🧱 2026-09-29(안 C): 가로 패딩 없음 — 평면 줄이 자기 `px-4` 를 갖는다.
          여기서 또 주면 이 구역만 16px 들여쓰여 제목 줄이 옆 구역과 안 맞는다(첫 렌더에서 실제로 그랬다). */}
      {showMe && <RoleCtaGrid hasStore={sellerSeats.stores.length > 0} />}

      {/* 🧹 2026-06-22 (대표 — 도움말 비중 축소): 도움말/약관 InsetGroup 을 최하단 footer 로 이동(아래 로그아웃 다음). */}

      {/* 🧹 2026-06-19 (대표 신고 — 마이 번잡): 흩어진 설정(알림/테마/언어/앱정보)을 접이식 '설정' 그룹으로 합침.
           기능/데이터 로직 불변 — 표시만 1탭 뒤로. 탈퇴는 파괴적 동작이라 그룹 밖 최하단 유지. */}
      {pcSplit || !showMe ? null : settingsBlock}

      {/* 🗑️ 2026-09-30 — **'셀러 대시보드로 전환' 버튼을 없앴다** (대표 *"셀러 대시보드로 전환도
          이젠 필요없잖아"*). 맞다. 2026-09-25 §14("하는 것도 마이에서") 이후 **매일 쓰는 판매 도구는
          이 페이지 맨 위 '내 가게' 구역**이 전부 맡고, 넓은 화면이 필요한 일은 그 구역의 `전체 도구`가
          같은 시트로 연다. 즉 이 버튼은 *같은 일을 하는 셋째 문*이었다(09-28 에 타일을 지우고 이것만
          남겼는데, 그 뒤 §14 가 문 자체를 불필요하게 만들었다).
          ⚠️ `/seller` 라우트와 대시보드는 그대로다 — 북마크·직링크는 살아 있고, `active_role` 을
             심는 일은 좌석 전환(`switchSeat`)이 이미 한다.
          🧹 같은 커밋에서 이 묶음(`로그아웃 + 전환 + 탈퇴`) 자체가 사라졌다 — 로그아웃은 설정 구역
             안으로, 탈퇴는 페이지 **맨 끝**(약관·버전 다음)으로 갔다. 대표 *"맨 하단도 좀 정리해야
             할 것 같아"*: 파괴적 동작은 눈에 띄면 안 되고 찾을 수는 있어야 한다는 2026-08-30 판단의 연장이다. */}

      </div>{/* /오른쪽 열 — 손님 */}
      </div>{/* /ur-account-cols */}

      {/* 🧹 2026-11-02 대표 *"마이페이지 맨 밑에도 엉성하고, 대신 홈 페이지 맨 밑에 회사 정보들을 넣어줘"* —
          맨 아래는 **버전과 회원 탈퇴 한 줄**만 남긴다. 고객지원 링크는 설정 구역의 줄로 올라갔고(위 settingsBlock),
          회사·사업자 정보는 홈 맨 아래(`CompanyInfoFooter`)가 갖는다.
          🛡️ 회원 탈퇴는 파괴적 동작이라 조용한 링크 그대로(2026-08-30 판단) — 찾을 수는 있고 동선엔 안 걸린다. */}
      {/* 🏢 2026-11-03 대표 *"에이전시 로그아웃이 된 상태에서 … 맨 밑에 에이전시 로그인 버튼 넣어줄래?"* — 로그인 화면 맨 아래와
          같은 한 줄(2026-10-11 안 A). 에이전시 로그인이 이미 있으면 안 그린다(그땐 '나 | 에이전시' 탭이 있다). */}
      {showMe && !agencyPresence.on && (
        <p data-testid="my-agency-login" className="ur-content-medium px-5 lg:px-8 pt-8 flex items-center justify-center gap-2 text-[13px]">
          <span className="text-gray-500 dark:text-gray-400">{t('login.agencyQuestion', { defaultValue: '에이전시이신가요?' })}</span>
          <Link to="/agency/login" className="font-medium text-brand-text active:opacity-70">{t('login.agencyLogin', { defaultValue: '에이전시 로그인' })}</Link>
        </p>
      )}
      {showMe && <div className="ur-content-medium px-5 lg:px-8 pt-2 pb-8 flex items-start justify-between gap-3">
        {/* 새 버전이 있을 때만 서는 파란 버튼이 이 칸 폭을 다 쓰도록 flex-1 */}
        <div className="flex-1 min-w-0"><AppVersionSection /></div>
        <div className="shrink-0 pt-2 flex items-center gap-3">
          {/* 🔑 2026-12-14 대표 *"메뉴 진입점"* — 파트너 API 키. 손님·사장님이 매일 보는 설정 줄에서 이 조용한 자리로(2026-12-24). */}
          <Link to="/account/api-keys" className="text-[12px] text-gray-400 dark:text-gray-500 active:opacity-70">{t('userProfile.developerApi', { defaultValue: '개발자 API' })}</Link>
          <DeleteAccountLink />
        </div>
      </div>}

        </div>{/* /우측 내용 칸 */}
      </div>{/* /ur-account-pc */}

      {/* 🛡️ 2026-05-24: 프로필 편집 모달 (/account/settings 에서 흡수). */}
      {bell.sheet}

      {/* 👤 2026-10-11 대표 확정 A-2 — 사람에 관한 것(사진·이름·소개·전화번호·내 주소·SNS)을
          **한 곳**으로. 종전 `ProfileEditModal`(이름·전화번호만)을 대체한다.
          ⏳ `lazy` 인 이유: 열지 않는 사람이 대다수인데 마이 첫 페인트에 얹을 이유가 없다. */}
      {editOpen && (
        <Suspense fallback={null}>
          <ProfileEditSheet
            onClose={() => setEditOpen(false)}
            initialName={userName}
            onNameChange={setUserName}
          />
        </Suspense>
      )}
    </div>
  )
}
