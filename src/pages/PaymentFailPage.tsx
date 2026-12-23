import { Link, useSearchParams } from 'react-router-dom'
import Udal from '@/components/mascot/Udal'
import SEO from '@/components/SEO'
import { PAY_CTA_ALT_CLS, PAY_CTA_CLS } from '@/shared/pay-cta'
import { payFail } from '@/shared/pay-fail'
import { COMPANY } from '@/shared/company-info'
// 🎬 2026-11-02 시안 6차 "결제 버튼 누른 뒤"의 실패 쪽: 내용이 올라오고, 진짜 실패면(손님 취소가 아니면) 제목이 한 번 짧게 흔들린다. 유달이는 움직이지 않는다.
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-payresult', `@keyframes ur-pr-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }@keyframes ur-pr-shake { 0%,100% { transform: none; } 20% { transform: translateX(-7px); } 40% { transform: translateX(6px); } 60% { transform: translateX(-4px); } 80% { transform: translateX(2px); } }.ur-pr-rise { animation: ur-pr-rise .4s cubic-bezier(.2,1,.3,1) backwards; }.ur-pr-shake { animation: ur-pr-shake .45s ease-out .1s backwards; }@media (prefers-reduced-motion: reduce){.ur-pr-rise,.ur-pr-shake{animation:none!important}}`)

/**
 * 결제창(장바구니 결제)에서 돌아온 실패·취소 화면. 주문은 결제 성공 뒤에 만들어지므로 여기서 되돌릴 것은 없다.
 * 2026-12-23: 같은 안내가 두 번 나오고 "카카오톡 채널 문의" 가 눌리지 않았다. 이유 한 줄과 할 일 한 줄만 남기고 문의는 링크로.
 */
export default function PaymentFailPage() {
  const [q] = useSearchParams()
  const { canceled: isUserCancel, reason, next } = payFail(q.get('code'), q.get('message'))
  const orderId = q.get('orderId')
  // 🦦 2026-10-10: 실패는 빠진 케이블(oops), 손님이 취소한 것은 기본 자세(hello).
  const heroMood = isUserCancel ? 'hello' : 'oops'
  const title = isUserCancel ? '결제를 취소했어요' : '결제가 되지 않았어요'

  return (
    <div className="min-h-[100dvh] bg-surface flex items-center justify-center px-5 py-10">
      <SEO title={title} description={next} url="/payment/fail" noindex />
      <div className="ur-pr-rise w-full max-w-[400px] text-center">
        <Udal mood={heroMood} size={isUserCancel ? 72 : 112} priority className="block mx-auto mb-5" />
        <h1 className={`${isUserCancel ? '' : 'ur-pr-shake '}text-[24px] font-bold text-gray-900 dark:text-white`}>{title}</h1>
        <p className="mt-3 break-keep text-[16px] leading-[1.6] text-gray-600 dark:text-gray-300">
          {!isUserCancel && reason !== '결제가 되지 않았어요.' && <span className="block">{reason}</span>}
          {next}
        </p>
        <div className="mt-8 space-y-2">
          <Link to="/checkout" className={`w-full ${PAY_CTA_CLS}`}>다시 결제하기</Link>
          <Link to="/" className={`w-full ${PAY_CTA_ALT_CLS}`}>홈으로</Link>
        </div>
        <div className="mt-8 border-t border-rule pt-5 text-[13px] text-gray-500 dark:text-gray-400">
          <a href={COMPANY.kakaoChatUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-brand-text">
            카카오톡으로 문의하기
          </a>
          <p>{COMPANY.supportHours}</p>
          {orderId && <p className="mt-1 break-all tabular-nums">주문번호 {orderId}</p>}
        </div>
      </div>
    </div>
  )
}
