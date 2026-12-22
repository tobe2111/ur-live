/**
 * 🪧 유어샵 빈 상태 — 주인에겐 **다음 할 일**, 손님에겐 안내 (2026-08-26 CuratorPage 에서 추출)
 *
 * 추출 이유 두 가지:
 *   ① CuratorPage 가 file-size 래칫(713줄) 천장에 닿아 더 못 자란다 — 이런 자기완결 블록부터 뗀다.
 *   ② 대표 지시("가입 시 사장님인지 선택 → 그에 맞는 UI")를 받으려면 이 화면이 **의도별로 갈려야** 한다.
 *
 * 🧭 의도(`urshop-intent`)는 **신분이 아니라 첫 화면 힌트**다. 권한을 주지 않고, 반대쪽을 해도 막지 않는다.
 *   - `seller`  → "매장 등록하고 첫 이용권 올리기"(유어샵 = 이용권 진열대)
 *   - `curator` → "마음에 든 이용권 담기"
 *   - 없음      → 종전 중립 화면(고르지 않았거나 다른 기기 — 잃어도 사고가 아니다)
 */
import { Link } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import { getUrShopIntent } from '@/utils/urshop-intent'
import Udal from '@/components/mascot/Udal'
import { SHOPPING_TAB_HIDDEN } from '@/shared/feature-flags'

export default function EmptyUrShop({ handle, isOwner, emptyType, curatorId }: { handle: string; isOwner: boolean; emptyType?: 'shop' | 'voucher'; curatorName?: string; curatorId?: number }) {
  const { t } = useTranslation()
  // 🧭 사장님을 택한 사람에게는 '담기'가 아니라 '매장 등록'이 첫 할 일이다.
  const intent = curatorId != null ? getUrShopIntent(curatorId) : null
  // 🏁 2026-06-22 (대표 — 전용 추가 페이지): 빈 상태 CTA 도 전용 picker(/u/me/add)로 (browse/group-buy 흩어짐 통합).
  // 🪙 2026-12-21 (대표 "화면 전체 더 쉽게" 1번): 쇼핑 탭이 숨겨진 동안(SHOPPING_TAB_HIDDEN) '상품 추가하기'는
  //   담을 상품이 없는 곳으로 보냈다 — 손님이 유어샵에 담을 수 있는 건 이용권뿐이다. 그래서 기본 행동은 '이용권 담기'.
  const sellerFirst = intent === 'seller'
  const voucherFirst = SHOPPING_TAB_HIDDEN || emptyType === 'voucher'
  const browseLink = sellerFirst ? '/store/new' : (voucherFirst ? '/u/me/add?tab=voucher' : '/u/me/add?tab=shop')
  const browseLabel = sellerFirst
    ? t('curator.registerStore', { defaultValue: '매장 등록하기' })
    : voucherFirst
      ? t('curator.addVoucherCta', { defaultValue: '이용권 담기' })
      : t('curator.browseProducts', { defaultValue: '상품 추가하기' })
  // 방문자: 심플 메시지 (ghost 는 소유자 동기부여용).
  if (!isOwner) {
    return (
      <div className="max-w-3xl mx-auto px-5 py-16 text-center">
        <h2 className="text-[16px] font-semibold mb-2 text-gray-900 dark:text-white">{t('curator.emptyTitle', { defaultValue: '아직 추천이 없어요' })}</h2>
        <p className="text-[15px] text-gray-500 dark:text-gray-400">{t('curator.emptyOther', { defaultValue: `@${handle} 의 첫 추천을 기다리는 중`, handle })}</p>
        {/* 🚪 2026-12-22 빈 진열대에서 막다른 길이 되지 않게 둘러볼 곳 하나. */}
        <Link to="/map" className="ur-btn ur-btn-md ur-btn-primary mt-5">{t('curator.emptyBrowse', { defaultValue: '이용권 둘러보기' })}</Link>
      </div>
    )
  }
  // 🧹 2026-12-21 (대표 "화면 전체 더 쉽게" 1번): 위에 있던 '유어샵 완성까지 n단계'(이름·주소·첫 상품) 진행 카드를 뺐다.
  //   처음 탭을 누른 손님에게 판매자 준비 체크리스트부터 보여 줬고, 이름·주소는 자동으로 붙어 있어 할 일이 아니었다.
  //   이제 첫 화면은 '무엇을 하면 무엇이 생기는지' 한 장과 버튼 하나다.
  // 🎨 2026-06-16 유어샵 시안(A안): 흐릿한 샘플 ghost 핀(mask gradient 로 아래로 페이드, 비활성) + 떠있는 CTA.
  //   외부 이미지 핫링크 대신 스켈레톤 블록(프로덕션 안전) — "카드가 이렇게 채워진다" 미리보기.
  return (
    <div className="max-w-3xl mx-auto px-5 pt-4">
      <div className="relative overflow-hidden" style={{ height: 300 }}>
        <div
          className="grid grid-cols-2 gap-3 pointer-events-none select-none"
          style={{ filter: 'blur(3px) saturate(.9)', opacity: 0.55, WebkitMaskImage: 'linear-gradient(180deg, rgba(0,0,0,.85) 0%, rgba(0,0,0,.35) 45%, transparent 80%)', maskImage: 'linear-gradient(180deg, rgba(0,0,0,.85) 0%, rgba(0,0,0,.35) 45%, transparent 80%)' }}
          aria-hidden="true"
        >
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="rounded-xl overflow-hidden">
              <div className="aspect-[3/2] relative bg-gray-200 dark:bg-[#1D1F29]">
                <span className="absolute top-0 left-0 min-w-[1.5rem] h-6 px-2 bg-[#6b7280] text-white text-[13px] font-medium flex items-center justify-center rounded-br-[11px]">{n}</span>
              </div>
              <div className="p-2">
                <div className="h-3 w-4/5 rounded bg-gray-200 dark:bg-[#1D1F29]" />
                <div className="h-3.5 w-1/2 rounded bg-gray-200 dark:bg-[#1D1F29] mt-2" />
                <div className="mt-2 pl-2 border-l-2 border-[#6b7280]"><div className="h-2.5 w-11/12 rounded bg-gray-100 dark:bg-[#161616]" /></div>
              </div>
            </div>
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center text-center px-6 pb-1">
          {/* 🦦 2026-10-09 (대표 확정 시안 ⑤-b): 회색 책갈피 타일 → 빈 지갑 든 유달이.
              옛 타일은 로즈 시절 그림자(rgba(255,86,52))가 남은 회색 면이라 무엇인지 말하지 못했다. */}
          <Udal mood="empty" size={96} />
          <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white mt-2">{sellerFirst ? t('curator.emptyOwnerSellerTitle', { defaultValue: '매장을 등록하면 시작돼요' }) : t('curator.emptyOwnerShareTitle', { defaultValue: '이용권을 공유하면 소개비를 받아요' })}</h2>
          <p className="text-[13px] text-gray-500 dark:text-gray-400 mt-2 max-w-[270px] leading-snug">{sellerFirst ? t('curator.emptyOwnerSellerDesc', { defaultValue: '매장을 등록하면 이용권을 올릴 수 있어요. 올린 이용권이 여기 진열됩니다.' }) : t('curator.emptyOwnerShareDesc', { defaultValue: '마음에 드는 동네 이용권을 담고 링크를 보내 보세요. 누가 그 링크로 사면 소개비가 쌓여요.' })}</p>
          <Link to={browseLink} className="mt-5 w-full max-w-xs py-3 rounded-xl bg-brand text-white text-[15px] font-bold">{browseLabel}</Link>
        </div>
      </div>
    </div>
  )
}
