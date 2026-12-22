/**
 * PC 좌측 고정 사이드바
 * - xl(1280px)+: 224px 풀 사이드바 (라벨 표시)
 * - md(768px)~xl: 60px collapsed (아이콘만, 라벨 숨김)
 * - <md: hidden (BottomNav 사용)
 *
 * MobileAppLayout 에서 HIDE_SIDEBAR_PREFIXES 제외 전 페이지에 삽입.
 */
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { HomeIcon, StoreIcon, TicketStubIcon, GiftBoxIcon, DongneDealIcon } from '@/components/icons/urdeal-icons'
import { useTranslation } from '@/lib/i18n-lite'
import { Radio, Compass, User, Plus } from 'lucide-react'
import { EXCHANGE_VOUCHER_TAB_HIDDEN, LIVE_COMMERCE_SUSPENDED, SHOPPING_TAB_HIDDEN, COMMUNITY_PROPOSAL_HIDDEN } from '@/shared/feature-flags'
import { useLinkshopPath } from '@/hooks/useLinkshopPath'
import UrDealLogo from '@/components/brand/UrDealLogo'

interface NavItem {
  labelKey: string
  labelDefault: string
  icon: React.ComponentType<{ className?: string }>
  path: string
  active?: (pathname: string, search: string) => boolean
}

// 🧭 2026-06-17 (사용자 요청): '공구'·'이용권'(둘 다 /group-buy 계열) → 단일 '오프라인 공동구매'(동네딜) 로 통합.
//   /live·/browse 는 플래그로 숨김 상태이나 가역 위해 항목 보존(아래 filter).
const MENU_ITEMS: NavItem[] = [
  // 🎟️ 2026-06-19 (대표 5탭 확정): 홈 = 동네딜 피드 → 홈 탭이 /group-buy·/stays·/meal-vouchers surface 도 활성(모바일 하단바와 정합).
  { labelKey: 'nav.home',            labelDefault: '홈',             icon: HomeIcon,    path: '/',
    active: (p) => p === '/' || p.startsWith('/group-buy') || p.startsWith('/stays') || p.startsWith('/meal-vouchers') },
  { labelKey: 'nav.live',            labelDefault: '라이브',         icon: Radio,   path: '/live',      active: (p) => p.startsWith('/live') },
  { labelKey: 'nav.browse',          labelDefault: '둘러보기',       icon: Compass, path: '/browse',    active: (p, s) => p === '/browse' && !s.includes('category=') },
  // 🎟️ 2026-06-19 (대표 5탭 확정 — 홈=동네딜이라 동네딜 메뉴는 홈과 중복): 동네딜 → 교환권(기프티콘 카탈로그).
  EXCHANGE_VOUCHER_TAB_HIDDEN
    ? { labelKey: 'nav.map', labelDefault: '지도', icon: DongneDealIcon, path: '/map', active: (p) => p.startsWith('/map') }
    : { labelKey: 'nav.vouchers',        labelDefault: '교환권',          icon: GiftBoxIcon,    path: '/vouchers',  active: (p) => p.startsWith('/vouchers') || p.startsWith('/my-gifticons') },
  // 🆕 2026-06-17 (대표 신고 — PC 진입 버튼 누락): 공구 제안/만들기 (모바일 하단바 ➕ 와 동일 목적지).
  { labelKey: 'nav.create',          labelDefault: '공구 제안',       icon: Plus,    path: '/community-group-buy/new', active: (p) => p.startsWith('/community-group-buy/new') },
]

// 🧭 2026-06-18 (대표 피드백 — "좌측 카테고리바 복잡"): CATEGORY 섹션 제거.
//   맛집/미용/숙소/기타/일반은 동네딜(/group-buy) 페이지의 탭으로 이미 접근 가능 → 사이드바 중복 제거(단순화).
//   사이드바는 '주요 목적지'만(홈/동네딜/공구제안/유어샵/마이) — 모바일 하단바와 정합.

// 🎟️ 2026-06-18 (대표 결정 — 5탭 통일: 홈/동네딜/이용권/유어샵/마이): 주문/찜/이용권은 마이페이지 안 탭으로
//   접근 → 사이드바는 핵심만. '내 이용권' → '이용권'(QR 매장사용)으로 명칭/아이콘 통일(모바일 하단바와 동일).
const MY_ITEMS: NavItem[] = [
  { labelKey: 'nav.myGbVouchers', labelDefault: '내 이용권', icon: TicketStubIcon, path: '/my-vouchers', active: (p) => p.startsWith('/my-vouchers') },
  { labelKey: 'my.profile',       labelDefault: '마이페이지', icon: User, path: '/user/profile', active: (p) => p.startsWith('/user/profile') || p === '/mypage' },
]

function NavBtn({ item, isActive, onClick }: { item: NavItem; isActive: boolean; onClick: () => void }) {
  const { t } = useTranslation()
  const Icon = item.icon
  return (
    <button
      type="button"
      onClick={onClick}
      title={t(item.labelKey, { defaultValue: item.labelDefault })}
      className={`flex items-center xl:gap-2 w-full xl:px-3 py-2 xl:rounded-lg text-left transition-colors text-[13px] font-medium
        md:justify-center md:h-12 md:rounded-none md:border-l-2 xl:justify-start xl:h-auto xl:border-l-0 xl:rounded-lg
        ${isActive
          ? 'md:border-l-gray-500 md:bg-gray-100 dark:md:bg-white/10 xl:border-l-transparent xl:bg-gray-100 dark:xl:bg-white/10 text-gray-900 dark:text-white'
          : 'border-l-transparent text-gray-600 dark:text-white/60 hover:bg-gray-100 dark:hover:bg-white/[0.04] hover:text-gray-900 dark:hover:text-white'
        }`}
    >
      <Icon className="w-[18px] h-[18px] shrink-0" />
      <span className="hidden xl:inline">{t(item.labelKey, { defaultValue: item.labelDefault })}</span>
    </button>
  )
}

export default function DesktopLiveSidebar() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const pathname = location.pathname
  const search = location.search
  // 🔗 2026-06-17 (대표 신고): PC 에 유어샵 진입 버튼 없음 → MY 섹션 최상단에 추가(모바일 BottomNav 와 동일 경로).
  const linkshopPath = useLinkshopPath()
  const linkshopItem: NavItem = {
    labelKey: 'nav.linkshop', labelDefault: '유어샵', icon: StoreIcon, path: linkshopPath,
    active: (p) => p.startsWith('/u/') || p.startsWith('/profile/') || p.startsWith('/s/'),
  }

  return (
    <aside
      className="hidden md:flex fixed left-0 top-0 bottom-0 w-[60px] xl:w-56 z-40 flex-col bg-white dark:bg-[#11141C] border-r border-gray-100 dark:border-white/[0.06] overflow-y-auto scrollbar-hide"
      aria-label={t('nav.mainMenu', { defaultValue: '메인 메뉴' })}
    >
      {/* 로고 — xl: 풀 로고, md~xl: 'U' 아이콘. sticky 로 사이드바 스크롤 시 항상 표시 */}
      <Link to="/" className="sticky top-0 z-10 bg-white dark:bg-[#11141C] flex items-center justify-center xl:justify-start xl:px-4 h-14 shrink-0">
        <span className="xl:hidden text-[16px] font-semibold text-gray-900 dark:text-white select-none">U</span>
        <span className="hidden xl:block"><UrDealLogo size={20} /></span>
      </Link>

      <div className="flex-1 xl:px-2 pb-4 flex flex-col xl:gap-5">
        {/* MENU */}
        <section>
          <p className="hidden xl:block text-[12px] font-medium text-gray-400 dark:text-white/30 uppercase tracking-widest px-3 mb-1">
            {t('nav.sectionMenu', { defaultValue: 'Menu' })}
          </p>
          {/* 🛡️ 2026-06-10 [UNLOCK_LOADING]: 쇼핑(/browse) 잠정 숨김 — SHOPPING_TAB_HIDDEN 플래그 가역 */}
          {MENU_ITEMS.filter(item =>
            !(LIVE_COMMERCE_SUSPENDED && item.path === '/live') &&
            !(SHOPPING_TAB_HIDDEN && item.path === '/browse') &&
            !(COMMUNITY_PROPOSAL_HIDDEN && item.path === '/community-group-buy/new')
          ).map(item => (
            <NavBtn
              key={item.path}
              item={item}
              isActive={item.active?.(pathname, search) ?? false}
              onClick={() => navigate(item.path)}
            />
          ))}
        </section>

        {/* MY */}
        <section>
          <p className="hidden xl:block text-[12px] font-medium text-gray-400 dark:text-white/30 uppercase tracking-widest px-3 mb-1">
            {t('nav.sectionMy', { defaultValue: 'My' })}
          </p>
          {/* 순서 통일(모바일 하단바와 동일): 이용권 → 유어샵 → 마이 */}
          <NavBtn
            item={MY_ITEMS[0]}
            isActive={MY_ITEMS[0].active?.(pathname, search) ?? false}
            onClick={() => navigate(MY_ITEMS[0].path)}
          />
          {/* 🔗 유어샵 — 본인 공개페이지(모바일 BottomNav 와 동일 경로) */}
          <NavBtn
            item={linkshopItem}
            isActive={linkshopItem.active?.(pathname, search) ?? false}
            onClick={() => navigate(linkshopPath)}
          />
          <NavBtn
            item={MY_ITEMS[1]}
            isActive={MY_ITEMS[1].active?.(pathname, search) ?? false}
            onClick={() => navigate(MY_ITEMS[1].path)}
          />
        </section>
      </div>

      {/* 🗑️ 2026-06-17 (사용자 요청): 앱 다운로드 CTA 제거 */}
    </aside>
  )
}
