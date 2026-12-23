/**
 * 🏁 2026-06-18 (사용자 결정 — 사업자 진입 "상태별 직접 노출"): 유어샵 관리 화면(2026-12-22 — 소개 콘솔에서는 뺐다)
 *   사업자(판매) 진입 CTA. 기존 CuratorEarningsPage 내부 정의를 공유 컴포넌트로 추출(코드 동일).
 *   - 셀러 아님 → '사업자 인증하고 내 상품 팔기' (혜택 시트 → /seller/register/supplier?from=curator)
 *   - 승인됨 → '이용권 등록' · '내 가게 보기'
 *   - 심사중/반려/정지 → 상태 안내
 *   🏁 2026-06-26 (대표 — "상품·이용권 모두 전체 등록 페이지로"): 얄팍한 빠른등록 모달 제거 →
 *     switch-to-seller 로 토큰 보장 후 정식 등록 풀페이지(이미지·상세·옵션)로 이동.
 */
import { useEffect, useState } from 'react'
import { ReceiptIcon, BagIcon, StoreIcon, TicketStubIcon, WalletIcon } from '@/components/icons/urdeal-icons'
import { type LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from '@/hooks/useToast'
import VerifiedSeal from '@/components/VerifiedSeal'
import { sellerEntryPath } from '@/lib/seller-deep-link'

export default function SellOwnProductsCTA() {
  const navigate = useNavigate()
  const [sellerStatus, setSellerStatus] = useState<{ has_seller?: boolean; status?: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [switching, setSwitching] = useState(false)
  // 🏁 2026-06-26 (대표 — 일반 유저용 전환 혜택 안내): 티저 누르면 혜택 바텀시트.
  const [showBenefits, setShowBenefits] = useState(false)

  useEffect(() => {
    import('@/lib/api').then(({ default: api }) => {
      api.get('/api/seller/my-seller-status')
        .then((r) => { if (r.data?.success) setSellerStatus(r.data.data) })
        .catch((e) => { if (import.meta.env.DEV) console.warn('[curator:sell-cta]', e) })
        .finally(() => setLoading(false))
    })
  }, [])

  // 📏 자리를 먼저 잡는다 — 늦게 끼어들어 아래 글을 밀었다(2026-12-23 라이브 실측 0.014).
  if (loading) return <div className="h-24" aria-hidden="true" data-testid="sell-cta-hold" />

  const st = sellerStatus?.status
  const hasSeller = !!sellerStatus?.has_seller

  // 승인됨 → 정식 등록 풀페이지로 (상품/이용권 각자) + 셀러 대시보드(주문·정산). seller_token 보장(switch-to-seller).
  if (hasSeller && (st === 'approved' || st === 'active')) {
    // 🏁 2026-06-26 (대표 — "상품·이용권 모두 전체 등록 페이지로"): 얄팍한 빠른등록 모달 대신
    //   switch-to-seller 로 토큰 보장 후 정식 등록 페이지로 이동(이미지·상세·옵션 풀폼).
    const goSeller = async (path: string) => {
      if (switching) return
      setSwitching(true)
      try {
        const { default: api } = await import('@/lib/api')
        const res = await api.post('/api/seller/switch-to-seller')
        if (res.data?.success) {
          const { accessToken, refreshToken, seller } = res.data.data
          localStorage.setItem('seller_token', accessToken)
          localStorage.setItem('seller_refresh_token', refreshToken)
          localStorage.setItem('seller_id', String(seller.id))
          localStorage.setItem('seller_name', seller.name)
          localStorage.setItem('seller_email', seller.email)
          localStorage.setItem('seller_username', seller.username)
          localStorage.setItem('seller_type', seller.seller_type)
          // 🚪 2026-10-12 — 대시보드 주소를 한 번 거치지 않고 도착지(마이 시트·콘솔)로 곧장. 옛 셀러는 그대로 대시보드.
          navigate(sellerEntryPath(path))
        } else {
          toast.error('셀러 전환에 실패했습니다')
        }
      } catch {
        toast.error('셀러 전환에 실패했습니다')
      } finally {
        setSwitching(false)
      }
    }
    return (
      /* 🧹 2026-12-22 — "판매 활성 · 내 유어샵 · 판매·현금 정산 활성" 과 버튼 셋이던 상자. 할 수 있는 일 둘만 남긴다. */
      <section className="mb-6">
        <p className="text-[13px] text-gray-500 dark:text-gray-400">이용권을 올리면 내 유어샵에 바로 보여요.</p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => goSeller('/seller/meal-voucher/new')}
            disabled={switching}
            className="h-11 flex-1 rounded-xl bg-brand text-[15px] font-medium text-white disabled:opacity-50"
          >
            {switching ? '이동 중…' : '이용권 등록'}
          </button>
          <button
            type="button"
            onClick={() => goSeller('/seller')}
            disabled={switching}
            className="h-11 flex-1 rounded-xl bg-gray-100 dark:bg-[#1D1F29] text-[15px] font-medium text-gray-800 dark:text-gray-100 disabled:opacity-50"
          >
            내 가게 보기
          </button>
        </div>
      </section>
    )
  }

  // 심사 중 (셀러 신청 접수됨)
  if (hasSeller && st === 'pending') {
    return (
      <section className="mb-6 bg-gray-50 dark:bg-[#1D1F29] border border-line rounded-xl p-4">
        <p className="text-[15px] font-bold text-gray-900 dark:text-white"><StoreIcon className="w-4 h-4 inline-block align-[-3px] mr-1 text-gray-400" aria-hidden="true" />매장 등록 심사 중</p>
        <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">
          사업자등록증 사본이 도착해야 심사가 끝나요. 아직 안 올렸다면 마이 '내 가게' › 전체 도구 › 사업자 정보에서 올려 주세요. 승인되면 이용권이 메인에 노출됩니다.
        </p>
      </section>
    )
  }

  // 반려/정지
  if (hasSeller && (st === 'rejected' || st === 'suspended')) {
    return (
      <section className="mb-8 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4">
        <p className="text-[15px] font-bold text-red-800 dark:text-red-200"><ReceiptIcon className="w-4 h-4 inline-block align-[-3px] mr-1" aria-hidden="true" />사업자 등록 신청 {st === 'rejected' ? '반려됨' : '정지됨'}</p>
        <p className="text-[12px] text-red-700 dark:text-red-300 mt-1">{st === 'rejected' ? '사유를 확인하고 마이 ‘내 가게’ › 전체 도구 › 사업자 정보에서 서류를 다시 제출하면 심사가 다시 진행돼요.' : '자세한 내용은 고객센터로 문의해주세요.'}</p>
      </section>
    )
  }

  // 셀러 아님(=일반 유저) → 전환 혜택 티저. 누르면 혜택 바텀시트 → 사업자 등록 플로우.
  return (
    <>
      <button
        onClick={() => setShowBenefits(true)}
        className="w-full mb-6 flex items-center gap-3 rounded-2xl bg-brand dark:bg-[#161616] text-white p-4 text-left active:scale-[0.99] transition-transform shadow-lg shadow-gray-900/10 dark:ring-1 dark:ring-[#2C2F35]"
      >
        <span className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><VerifiedSeal size={22} /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-bold">내 가게 등록하고 이용권 팔기</span>
          <span className="block text-[12px] text-gray-300 mt-1">이용권 판매 · 현금 정산 · 파란 인증 씰</span>
        </span>
        <span className="text-gray-400 text-[16px] leading-none">›</span>
      </button>
      {showBenefits && (
        <BenefitsSheet
          onClose={() => setShowBenefits(false)}
          onStart={() => navigate('/store/new?from=curator')}
        />
      )}
    </>
  )
}

// 🏁 2026-06-26 (대표 — 일반→인증 유저 전환 혜택 안내): 혜택 바텀시트.
function BenefitsSheet({ onClose, onStart }: { onClose: () => void; onStart: () => void }) {
  const benefits: { Icon?: LucideIcon; seal?: boolean; t: string; d: string }[] = [
    { Icon: TicketStubIcon, t: '내 이용권 직접 판매', d: '내 이용권이 내 유어샵 맨 앞에 진열돼요' },
    { Icon: WalletIcon, t: '현금 정산', d: '판매 대금을 계좌로 받아요' },
    { seal: true, t: '이름 옆 파란 인증 씰', d: '방문자에게 신뢰를, 다른 유어샵과 차별을' },
    { Icon: BagIcon, t: '상품도 함께', d: '이용권 외에 배송 상품·교환권도 같은 자리에서' },
  ]
  return (
    <div className="fixed inset-0 z-[10600] flex items-end justify-center p-2 sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 ur-veil" onClick={onClose} />
      <div className="relative w-full sm:max-w-md ur-glass ur-pop-card px-5 pt-2 pb-7 ur-dialog-in">
        <div className="w-10 h-1 rounded-full bg-gray-200 dark:bg-[#2C2F35] mx-auto mt-2 mb-4" />
        <h2 className="text-[20px] font-semibold text-gray-900 dark:text-white tracking-tight">내 유어샵에서 직접 팔아보세요</h2>
        <div className="flex items-center gap-2 mt-2 text-[13px] text-gray-500 dark:text-gray-400 flex-wrap">
          <span className="px-2 py-1 rounded-full bg-gray-100 dark:bg-[#1D1F29] text-[12px] font-medium">유저</span>
          <span className="font-bold text-gray-400">→</span>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#eaf5ff] dark:bg-[#0d2a40] text-[#1d9bf0] text-[12px] font-medium"><VerifiedSeal size={13} /> 인증 유저</span>
          로 전환하면
        </div>
        <div className="mt-5 space-y-3">
          {benefits.map((b, i) => (
            <div key={i} className="flex items-start gap-3">
              <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${b.seal ? 'bg-[#eaf5ff] dark:bg-[#0d2a40]' : 'bg-gray-100 dark:bg-[#1D1F29]'}`}>{b.seal ? <VerifiedSeal size={22} /> : b.Icon ? <b.Icon className="w-5 h-5 text-gray-500 dark:text-gray-400" aria-hidden="true" /> : null}</span>
              <div>
                <p className="text-[15px] font-bold text-gray-900 dark:text-white">{b.t}</p>
                <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">{b.d}</p>
              </div>
            </div>
          ))}
        </div>
        <button onClick={onStart} className="mt-8 w-full h-[52px] rounded-2xl bg-brand text-white text-[15px] font-bold active:opacity-80">
          ✓ 사업자 인증 시작하기
        </button>
        <p className="text-center text-[12px] text-gray-400 dark:text-gray-500 mt-2">사업자등록 → 관리자 승인 후 활성화 · 무료</p>
      </div>
    </div>
  )
}
