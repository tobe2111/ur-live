/**
 * 📅 매출 — 내용은 마이와 **같은 한 벌**(`my-sales/SalesReport`)이다 (2026-12-23 대표 *"매출 분석이랑 운영 요약도 합쳐줘"*).
 *   종전엔 매출 화면이 셋이었다: 마이용 · 대시보드용(탭 여섯) · 운영 요약. 이 주소는 옛 링크와 에이전시 콘솔 안쪽 이동이 쓴다.
 */
import { useNavigate } from 'react-router-dom'
import SellerLayout from '@/components/SellerLayout'
import { useTranslation } from '@/lib/i18n-lite'
import SalesReport from './user-profile/my-sales/SalesReport'

export default function SellerAnalyticsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <SellerLayout title={t('seller.analyticsTitle', { defaultValue: '매출' })}>
      <div className="mx-auto max-w-[720px] bg-white">
        <SalesReport onNew={() => navigate('/seller/meal-voucher/new')} onStores={() => navigate('/seller/stores')} />
      </div>
    </SellerLayout>
  )
}
