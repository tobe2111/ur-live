import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import { useNavigate } from 'react-router-dom'
import api from '@/lib/api'
import { currentSeatId } from '@/lib/seller-seat'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import type { Settlement } from './seller-settlements/types'
import { PayoutBody, usePayout } from './user-profile/seller-section/PayoutSheet'
import BizRegStatusBanner from './seller-settlements/BizRegStatusBanner'
import BizRegSubmitModal from './seller-settlements/BizRegSubmitModal'
import SettlementsTable from './seller-settlements/SettlementsTable'
import RestaurantSettlementsSection from './seller-settlements/RestaurantSettlementsSection'
import SettlementTaxInvoicesSection from './seller-settlements/SettlementTaxInvoicesSection'

export default function SellerSettlementsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  useEffect(() => {
    const sessionToken = localStorage.getItem('seller_token')
    if (!sessionToken) { navigate('/seller/login'); return }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { data, hasBank, failed } = usePayout(currentSeatId())
  // 옛 수동 신청 기록(2026-07 이전) — 있는 가게에만 보인다.
  const settlements = useApiQuery<Settlement[]>(['seller', 'settlements', 'all'], '/api/seller/settlements', {
    select: (r: any) => (r?.success ? r.data || [] : []),
  }).data ?? []

  // 💸 2026-07-01 대표 승인 "자동 정산 하나로 통일" — 신청 버튼은 없다. 사장님이 할 일은 계좌 등록 하나다.

  // 🛡️ 2026-05-18: 사업자등록 검증 상태 + 옵션 조회.
  const [bizRegStatus, setBizRegStatus] = useState<string>('pending')
  const [bizRegImageUrl, setBizRegImageUrl] = useState<string | null>(null)
  const [bizRegRejectReason, setBizRegRejectReason] = useState<string | null>(null)
  const [bizRegModalOpen, setBizRegModalOpen] = useState(false)
  const [bizRegSubmitImage, setBizRegSubmitImage] = useState('')
  const [bizRegSubmitNumber, setBizRegSubmitNumber] = useState('')
  const [bizRegSubmitting, setBizRegSubmitting] = useState(false)

  useEffect(() => {
    const sessionToken = localStorage.getItem('seller_token')
    if (!sessionToken) return
    api.get('/api/seller/settlement-options', { headers: { Authorization: `Bearer ${sessionToken}` } })
      .then((res) => {
        if (res.data?.success) {
          const br = res.data.data.business_registration
          setBizRegStatus(br?.status || 'pending')
          setBizRegImageUrl(br?.image_url || null)
          setBizRegRejectReason(br?.reject_reason || null)
        }
      })
      .catch(() => { /* fail-soft */ })
  }, [])

  async function submitBusinessRegistration() {
    if (!bizRegSubmitImage.trim()) {
      toast.error('이미지 URL 을 입력해주세요')
      return
    }
    setBizRegSubmitting(true)
    try {
      const sessionToken = localStorage.getItem('seller_token')
      const res = await api.post('/api/seller/business-registration/submit',
        { image_url: bizRegSubmitImage.trim(), business_number: bizRegSubmitNumber.trim() },
        { headers: { Authorization: `Bearer ${sessionToken}` } })
      if (res.data?.success) {
        toast.success(res.data.message || '제출되었습니다')
        setBizRegStatus('pending')
        setBizRegImageUrl(bizRegSubmitImage.trim())
        setBizRegModalOpen(false)
        setBizRegSubmitImage('')
        setBizRegSubmitNumber('')
      }
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '제출 실패')
    } finally {
      setBizRegSubmitting(false)
    }
  }

  async function downloadSettlement(settlementId: number) {
    try {
      const sessionToken = localStorage.getItem('seller_token')
      const response = await api.get(`/api/seller/settlements/${settlementId}/download`, {
        headers: { 'Authorization': `Bearer ${sessionToken}` },
        responseType: 'blob'
      })

      const url = window.URL.createObjectURL(new Blob([response.data]))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `settlement_${settlementId}.pdf`)
      document.body.appendChild(link)
      link.click()
      link.remove()
    } catch (error) {
      toast.error(t('seller.settlementDownloadFailed'))
    }
  }

  return (
    <SellerLayout title={t('seller.revenue')}>
      <div className="mx-auto max-w-xl space-y-6">
        <BizRegStatusBanner
          status={bizRegStatus}
          imageUrl={bizRegImageUrl}
          rejectReason={bizRegRejectReason}
          onOpenModal={() => setBizRegModalOpen(true)}
        />

        {/* 💰 2026-12-23 — 마이의 정산과 **같은 본문**을 그대로 쓴다. 종전 이 화면은 안내 카드 · 숫자 셋 · 표/달력 전환 ·
            기간 칩 · 빈 표 두 개 · 다섯 줄 안내가 한꺼번에 서 있었고, 같은 돈이 마이와 다른 말로 적혀 있었다. */}
        <section className="rounded-[var(--dash-radius,16px)] border border-rule bg-white">
          {failed ? <p className="px-4 py-10 text-center text-[13px] text-ink-soft">정산 정보를 불러오지 못했어요. 잠시 후 다시 열어 주세요.</p>
            : data ? <PayoutBody data={data} hasBank={hasBank} onFixBank={() => navigate('/seller/business-info#bank-info-section')} />
            : <div className="py-10"><DashboardLoading /></div>}
          {hasBank === false && (
            <div className="px-4 pb-4">
              <button type="button" onClick={() => navigate('/seller/business-info#bank-info-section')} className="ur-btn ur-btn-md ur-btn-primary mt-3 w-full sm:w-auto">
                {t('seller.registerBankInfo')}
              </button>
            </div>
          )}
        </section>

        {/* 아래 셋은 행이 있을 때만 선다 — 빈 표는 아무것도 말해 주지 않는다. */}
        {settlements.length > 0 && <SettlementsTable settlements={settlements} onDownload={downloadSettlement} />}
        <RestaurantSettlementsSection />
        <SettlementTaxInvoicesSection />
      </div>
      {/* 🛡️ 2026-05-18: 사업자등록증 제출 모달. */}
      {bizRegModalOpen && (
        <BizRegSubmitModal
          submitting={bizRegSubmitting}
          imageUrl={bizRegSubmitImage}
          businessNumber={bizRegSubmitNumber}
          onImageChange={setBizRegSubmitImage}
          onBusinessNumberChange={setBizRegSubmitNumber}
          onClose={() => setBizRegModalOpen(false)}
          onSubmit={submitBusinessRegistration}
        />
      )}
    </SellerLayout>
  )
}
