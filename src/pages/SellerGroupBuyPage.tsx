/**
 * 🎟️ **이용권 관리 — 셀러 화면 껍데기** (2026-09-14 신설 · 2026-12-24 몸통 통일).
 *   고치기를 마치고 돌아올 때 · 알림에서 바로 들어올 때 · 에이전시가 맡은 매장을 볼 때 이 화면이 뜬다.
 *   예전엔 여기만 ₩ 표기 · 테두리 표 · 펼침이라 마이의 '이용권 관리' 와 다른 곳처럼 보였다.
 *   ⇒ 목록과 자세히는 `VoucherManager` 한 벌. 여기는 주소(`?v=`)와 고정 등록 버튼만 맡는다.
 *   공구 제안함(`GB_ENGINE_ENABLED`, 기본 OFF)은 그대로 게이트 뒤에 둔다.
 */
import { useTranslation } from '@/lib/i18n-lite'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import SellerLayout from '@/components/SellerLayout'
import SellerBottomBar from '@/components/seller-layout/SellerBottomBar'
import { GB_ENGINE_ENABLED } from '@/shared/feature-flags'
import { safeNum } from '@/utils/format'
import { isAgencySeatToken } from '@/shared/agency-seat-token'
import { useSellerVouchers } from './seller-page/useSellerHome'
import VoucherManager from './user-profile/my-sales/VoucherManager'
import GbProposalsPanel from './seller-group-buy/GbProposalsPanel'

const LIST = '/seller/group-buy'

export default function SellerGroupBuyPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = localStorage.getItem('seller_token')
  const products = useSellerVouchers().data ?? []
  const pickedId = Number(params.get('v')) || null
  const onNew = () => navigate('/seller/meal-voucher/new')

  return (
    <SellerLayout title={t('seller.nav.voucherManage', { defaultValue: '이용권 관리' })}>
      <div className="mx-auto max-w-3xl pb-8">
        <VoucherManager pickedId={pickedId} onPick={(id) => navigate(id == null ? LIST : `${LIST}?v=${id}`)} onOpen={(path) => navigate(path)} onNew={onNew} />
        {/* 🎟️ 2026-07-06 (§2-B): 공구 제안 인박스 — 게이트 OFF */}
        {GB_ENGINE_ENABLED && !isAgencySeatToken(token) && products.length > 0 && (
          <GbProposalsPanel products={products.map((p) => ({ id: p.id, name: p.name, price: safeNum(p.price) }))} headers={{ Authorization: `Bearer ${token}` }} />
        )}
        {/* 📱 목록이 비면 안 그린다 — 빈 화면이 이미 같은 버튼을 가운데 세운다(2026-09-15). */}
        {products.length > 0 && pickedId == null && (
          <>
            <button type="button" onClick={onNew} className="ur-btn ur-btn-lg ur-btn-primary mx-3 mt-5 hidden md:inline-flex">
              <Plus className="h-4 w-4" aria-hidden="true" /> {t('seller.registerVoucher', { defaultValue: '이용권 등록' })}
            </button>
            <SellerBottomBar>
              <button type="button" onClick={onNew} className="ur-btn ur-btn-lg ur-btn-primary w-full">
                <Plus className="h-4 w-4" aria-hidden="true" /> {t('seller.registerVoucher', { defaultValue: '이용권 등록' })}
              </button>
            </SellerBottomBar>
          </>
        )}
      </div>
    </SellerLayout>
  )
}
