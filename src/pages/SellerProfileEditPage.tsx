/**
 * 🔐 로그인과 보안 — 줄 세 개(카카오 로그인 · PIN · 배송비)
 *   2026-09-16 대표 이미지·소개글·SNS 는 업체 정보(`/seller/store`)로, 사업자 정보는 `/seller/business-info` 로 옮겨졌다.
 *   2026-12-24 그때 남은 **입력칸 없는 저장 함수 넷**(사업자·개인·비밀번호·프로필 사진)을 지웠다. 부르는 버튼이 없었다.
 *   배송비는 택배로 보내는 상품이 있는 가게만 쓴다. 이용권만 파는 사장님에겐 무슨 칸인지 알 수 없어 접어 둔다.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import { useNavigate } from 'react-router-dom'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import SellerLayout from '@/components/SellerLayout'
import { KakaoLinkButton } from '@/components/auth/KakaoLinkButton'
import { SellerPinSetup } from '@/components/auth/SellerPinPrompt'
import { formatNumber } from '@/utils/format'
import { useSellerShipsFlag } from '@/components/seller-layout/useSellerShipsFlag'
import Fold from './owner-kit/Fold'

const MAX_WON = 10_000_000

export default function SellerProfileEditPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [saving, setSaving] = useState(false)
  // 주문할 때 서버(order.routes)가 이 두 값으로 배송비를 다시 계산한다.
  const [shippingData, setShippingData] = useState({ base_shipping_fee: '', free_shipping_threshold: '' })

  useEffect(() => {
    if (!localStorage.getItem('seller_token')) navigate('/seller/login')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const profileQ = useApiQuery<any>(['seller', 'profile-edit'], '/api/seller/profile', { select: (r: any) => (r?.success ? r.data : null) })
  useEffect(() => {
    const seller = profileQ.data
    if (!seller) return
    setShippingData({
      base_shipping_fee: seller.base_shipping_fee != null ? String(seller.base_shipping_fee) : '',
      free_shipping_threshold: seller.free_shipping_threshold != null ? String(seller.free_shipping_threshold) : '',
    })
  }, [profileQ.data])

  async function handleSaveShipping() {
    const base = shippingData.base_shipping_fee === '' ? 0 : Number(shippingData.base_shipping_fee)
    const thr = shippingData.free_shipping_threshold === '' ? null : Number(shippingData.free_shipping_threshold)
    if (!Number.isFinite(base) || base < 0 || base > MAX_WON) { toast.error(t('seller.shippingFeeInvalid', { defaultValue: '배송비는 0 이상으로 입력해주세요' })); return }
    if (thr !== null && (!Number.isFinite(thr) || thr < 0 || thr > MAX_WON)) { toast.error(t('seller.shippingThresholdInvalid', { defaultValue: '무료배송 기준액을 올바르게 입력해주세요' })); return }
    setSaving(true)
    try {
      const response = await api.patch('/api/seller/profile', { base_shipping_fee: base, free_shipping_threshold: thr })
      if (response.data.success) toast.success(t('seller.shippingSaveSuccess', { defaultValue: '배송 설정이 저장됐어요' }))
      else toast.error(response.data.error || t('seller.shippingSaveFailed', { defaultValue: '배송 설정 저장에 실패했습니다' }))
    } catch (error: unknown) {
      const e = error as { response?: { data?: { error?: string } } }
      toast.error(e.response?.data?.error || t('seller.shippingSaveFailed', { defaultValue: '배송 설정 저장에 실패했습니다' }))
    } finally {
      setSaving(false)
    }
  }

  const fee = Number(profileQ.data?.base_shipping_fee) || 0
  const ships = useSellerShipsFlag()

  return (
    <SellerLayout title="로그인과 보안">
      <div className="mx-auto max-w-xl">
        <KakaoLinkButton role="seller" />
        <SellerPinSetup />
        {/* 값을 읽기 전에 저장하면 0원으로 덮인다. 읽은 뒤에만 보여 준다. */}
        {/* 📦 택배로 보내는 가게에만 — 이용권만 파는 사장님에겐 고를 일이 없는 칸이다(2026-12-24). 기본값 3,000원이 모두에게 있어 값으로는 가를 수 없다. */}
        {profileQ.data && ships && (
          <Fold title={t('seller.shippingSettings', { defaultValue: '배송비' })} hint={fee > 0 ? `${formatNumber(fee)}원` : '택배 상품만'} className="border-b border-rule py-2">
            <div className="grid grid-cols-2 gap-3">
              {([['base_shipping_fee', t('seller.baseShippingFee', { defaultValue: '배송비 (원)' }), '0'],
                ['free_shipping_threshold', t('seller.freeShippingThreshold', { defaultValue: '이 금액부터 무료 (원)' }), '없음']] as const).map(([key, label, empty]) => (
                <label key={key} className="block text-[13px] font-medium text-ink">{label}
                  <input type="text" inputMode="numeric" value={shippingData[key]} placeholder={empty}
                    onChange={(e) => setShippingData({ ...shippingData, [key]: e.target.value.replace(/[^\d]/g, '') })}
                    className="mt-2 h-12 w-full rounded-xl border border-rule-strong bg-white px-3 text-[16px] text-gray-900 placeholder:text-gray-400 focus:border-brand focus:outline-none" />
                </label>
              ))}
            </div>
            <button type="button" onClick={() => void handleSaveShipping()} disabled={saving} className="ur-btn ur-btn-md ur-btn-block ur-btn-primary mt-3">
              {t('seller.saveShipping', { defaultValue: '저장' })}
            </button>
          </Fold>
        )}
      </div>
    </SellerLayout>
  )
}
