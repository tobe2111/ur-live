import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Loader2, ArrowLeft } from 'lucide-react'
import SEO from '@/components/SEO'
import { getTossPayments } from '@/lib/toss-preload'
import { getUserIdSync } from '@/utils/auth'
import { safePaymentReturnPath } from '@/utils/safe-internal-path'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { readPaySummary, displayDiscountPct } from '@/shared/pay-summary'
import DealUseCard, { dealUseCap, clampDealUse } from './pay/DealUseCard'
import { loginPathFromHere } from '@/utils/login-return'
import { useSafeBack } from '@/hooks/useSafeBack'
import { isOrderPaid } from '@/lib/paid-orders'

type TossWidgets = ReturnType<Awaited<ReturnType<typeof getTossPayments>>['widgets']>

/**
 * 🛡️ 2026-05-23: Toss 결제위젯 (_wt_ 키) 전용 공용 결제 페이지.
 *
 * 배경: PointsCharge / GroupBuyDetail 가 payment() V2 redirect 만 지원 →
 *   운영자 키가 _wt_ (widget) 면 결제 자체가 막힘.
 *   해결: init 응답 flow='widget' 인 경우 본 페이지로 navigate → widgets() API in-page 렌더.
 *
 * URL params:
 *   - orderId: server-issued orderId
 *   - amount: 결제 금액 (KRW)
 *   - orderName: 결제 상품명
 *   - successUrl / failUrl: Toss 가 redirect 할 URL (internal path 만 허용)
 *   - clientKey: server 가 반환한 토스 client key (env 와 sync 보장)
 *   - image / merchant / origAmount / qty / dealUsed: **표시 전용** 요약 (2026-09-03 대표 확정 "안 2-D").
 *       금액 판단에 쓰지 않는다 — 실제 청구액은 /confirm 이 서버 값으로 재검증한다.
 *       SSOT·이유: `src/shared/pay-summary.ts`
 *
 * 보안:
 *   - successUrl / failUrl 은 safePaymentReturnPath() 통과 — open redirect 차단(쿼리는 보존)
 *   - amount / orderId 형식 검증
 */
export default function TossWidgetPayPage() {
  const navigate = useNavigate()
  const goBack = useSafeBack('/')
  const [searchParams] = useSearchParams()
  const [state, setState] = useState<'loading' | 'ready' | 'processing' | 'error'>('loading')
  const [errorMsg, setErrorMsg] = useState('')
  /**
   * 🩹 2026-10-06 [UNLOCK] (대표 승인 "허가 — 복구 가능한 에러만 분리") — 대표 신고
   *   *"카드 선택을 안하고 결제 버튼을 누르면 '카드 결제 정보를 선택해주세요' 라고 뜨네?
   *     페이지 새로고침 버튼이 뜨면서."*
   *
   * 토스는 맞게 줬다. 틀린 건 **우리가 그 말을 담은 그릇**이다. 종전엔 `requestPayment` 가 던진
   * 에러가 USER_CANCEL 말고는 전부 `state='error'` 로 갔고, 그 상태는 아래에서 위젯 두 개를
   * `hidden` 으로 치운다 — **카드를 고르라고 해 놓고 카드 고르는 자리를 없앴다.** 버튼까지 비활성이라
   * 남는 행동이 '페이지 새로고침'(= SDK 를 처음부터 다시 받기)뿐이었다. 사용자는 잘못한 게 없다.
   *
   * `requestPayment` 거부는 **정의상 복구 가능**하다 — 아무것도 청구되지 않았고 위젯은 그대로 살아 있다.
   * 그래서 `ready` 를 유지하고 토스가 준 문장을 버튼 위 한 줄로 띄운다(형제 `TossPaymentWidget` 이
   * 2026-06-26 에 약관 미동의로 똑같이 한 처방 — 이 화면만 그 처방을 못 받고 있었다).
   * 새로고침 상자는 **초기화 실패**(SDK 자체가 안 뜬 경우)에만 남는다 — 그건 정말로 사용자가 못 고친다.
   */
  const [retryMsg, setRetryMsg] = useState('')
  const initializedRef = useRef(false)
  const widgetsRef = useRef<TossWidgets | null>(null)
  /** 위젯이 **지금 아는** 청구액. 화면과 위젯이 갈리지 않게 한 곳에서만 기록한다. */
  const lastSetAmountRef = useRef<number>(0)

  const orderId = searchParams.get('orderId') || ''
  const amountStr = searchParams.get('amount') || ''
  const orderName = searchParams.get('orderName') || ''
  const successUrlRaw = searchParams.get('successUrl') || ''
  const failUrlRaw = searchParams.get('failUrl') || ''
  const clientKey = searchParams.get('clientKey') || ''
  const amount = Number(amountStr)
  // 🧾 표시 전용 요약(사진·매장·정가·수량). 없으면 그 항목만 생략되고 화면은 그대로 뜬다.
  const summary = readPaySummary((k) => searchParams.get(k))
  const discountPct = displayDiscountPct(amount, summary.origAmount)
  /**
   * 🪙 2026-09-19 [UNLOCK] (대표 확정 "C안" · 승인 "허가 — 최소 범위"): 이 화면에서 딜을 조절한다.
   *
   * **상품 총액은 고정**이다 — URL 이 준 `amount`(초기 카드 청구액) + `summary.dealUsed`(초기 딜).
   * 사용자가 딜을 움직이면 그 총액 안에서 카드 몫만 바뀐다: `청구액 = 총액 − 딜`.
   * 이 항등식이 서버와 맞물린다 — 승인 뒤 서버는 거꾸로 `딜 = 총액 − 청구액` 으로 역산해
   * 게이트·최소카드액·잔액을 다시 보고(`derivePartialDeal`) 원자 CAS 로 뺀다.
   *
   * ⚠️ 초기값은 URL 그대로라 **아무것도 안 만지면 종전과 byte-동일**하다(`chargeAmount === amount`).
   */
  const goodsAmount = amount + (summary.dealUsed ?? 0)
  const [dealUsed, setDealUsed] = useState(summary.dealUsed ?? 0)
  const dealCap = dealUseCap(goodsAmount, summary.dealMax ?? summary.dealUsed ?? 0)
  const chargeAmount = Math.max(0, goodsAmount - clampDealUse(dealUsed, dealCap))

  /**
   * 🩸 2026-09-13 [UNLOCK] (대표 승인 — *"결제가 안되네"* 신고, 재현 확인): `safeInternalPath` →
   *   `safePaymentReturnPath`. 전자는 **쿼리를 통째로 지운다**(2026-05-01 카카오 returnUrl 의
   *   `?error=` 누적 차단용). 그런데 결제 콜백에서 쿼리는 장식이 아니라 **데이터**다 — 토스는
   *   `paymentKey·orderId·amount` 만 붙여 돌려주므로 "어느 상품·몇 개·어느 주문" 은 우리가
   *   실어 보낸 쿼리로만 돌아온다. 지워져서 이용권 카드결제·숙소·알림톡 충전 셋이 조용히 깨져 있었다.
   *   **오픈 리다이렉트 방어는 불변** — 경로 판정은 `isSafeInternalPath` 같은 함수 그대로다.
   */
  const successUrl = `${window.location.origin}${safePaymentReturnPath(successUrlRaw, '/')}`
  const failUrl = `${window.location.origin}${safePaymentReturnPath(failUrlRaw, '/')}`

  // 🔙 2026-11-03 [UNLOCK] 대표 승인(결재 ②): 이미 결제를 마친 주문이면 결제창을 다시 띄우지 않고 한 칸 더 뒤로.
  //   완료 화면에서 폰 뒤로를 누르면 이 화면으로 온다(토스가 문서를 바꿔 돌아와 앞 칸을 못 지운다). 표시: lib/paid-orders.ts
  //   bfcache 로 되살아난 경우(pageshow persisted)도 같다. 결제 요청·금액·위젯 초기화 코드는 byte-불변.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted && isOrderPaid(orderId)) goBack() }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [orderId, goBack])

  useEffect(() => {
    if (initializedRef.current) return
    if (isOrderPaid(orderId)) { goBack(); return }
    if (!orderId || !Number.isFinite(amount) || amount <= 0 || !orderName || !clientKey) {
      setErrorMsg('결제 정보가 올바르지 않습니다.')
      setState('error')
      return
    }
    const userId = getUserIdSync()
    if (!userId) {
      // 🔑 2026-10-01 [UNLOCK] 대표 허가 "그 한 줄만" — 복귀 주소를 실어 보낸다.
      //   종전엔 로그인 후 홈으로 떨어져 **딜 충전하려던 사람을 잃었다**. 위젯이 뜨기 **전**,
      //   비로그인일 때만 타는 분기라 결제 경로와 무관하다(아래 계약 전부 byte-불변).
      navigate(loginPathFromHere())
      return
    }
    initializedRef.current = true

    // 🛡️ 2026-05-23 영구 fix — 단계별 timeout (silent hang 방어).
    // ⚡ 2026-07-02 [UNLOCK] (대표 승인 — 결제 체감속도): 8000 → 4000ms — 주문 위젯(TossPaymentWidget:114)과 정합.
    const STEP_TIMEOUT_MS = 4000
    const withTimeout = <T,>(p: Promise<T>, label: string): Promise<T> =>
      Promise.race([
        p,
        new Promise<T>((_, rej) =>
          setTimeout(() => rej(new Error(`[TIMEOUT:${label}] ${STEP_TIMEOUT_MS}ms 초과`)), STEP_TIMEOUT_MS),
        ),
      ])

    let cancelled = false
    ;(async () => {
      try {
        // ⚡ 2026-07-02 [UNLOCK] (대표 승인 — 결제 체감속도): variantKey 조회를 SDK 로드와 **병렬** 시작.
        //   기존엔 렌더 시퀀스 중간에 직렬 await — 이 왕복(~200-400ms)이 renderPaymentMethods 를 막았음.
        //   응답 의미/fallback(빈값 → build-time VITE_TOSS_VARIANT_*) 불변 — 시작 시점만 앞당김.
        const variantPromise: Promise<{ p: string; a: string }> = (async () => {
          try {
            const r = await fetch('/api/payments/client-key', { cache: 'no-store' })
            const j = await r.json() as { data?: { variant_payment?: string; variant_agreement?: string } }
            return { p: String(j?.data?.variant_payment || ''), a: String(j?.data?.variant_agreement || '') }
          } catch { return { p: '', a: '' } /* server fetch 실패 — build-time fallback 사용 */ }
        })()

        const sdk = await withTimeout(getTossPayments(clientKey), 'SDK_LOAD')
        if (cancelled) return
        const sanitized = String(userId).replace(/[^a-zA-Z0-9\-_=.@]/g, '').substring(0, 44)
        const widgets = sdk.widgets({ customerKey: `user_${sanitized}`.substring(0, 50) })
        if (!widgets) throw new Error('widgets() returned null')

        await withTimeout(widgets.setAmount({ currency: 'KRW', value: Math.round(amount) }), 'SET_AMOUNT')
        lastSetAmountRef.current = Math.round(amount)  // 🪙 2026-09-19: 위젯이 아는 값 기록(호출 자체는 불변)

        // 🛡️ 2026-05-24: server-side variantKey 우선 (TOSS_VARIANT_PAYMENT/AGREEMENT env) — 위에서 병렬 시작한
        //   variantPromise 를 여기서 소비 (SDK 로드/setAmount 와 이미 겹쳐 실행됨). 지연/실패 시 빈값 → build-time fallback.
        const sv = await withTimeout(variantPromise, 'VARIANT_KEY').catch(() => ({ p: '', a: '' }))
        const VK_PAYMENT = sv.p || ((import.meta.env.VITE_TOSS_VARIANT_PAYMENT as string) || '')
        const VK_AGREEMENT = sv.a || ((import.meta.env.VITE_TOSS_VARIANT_AGREEMENT as string) || '')

        // Toss V2 SDK: variantKey 옵션 — 미설정 시 SDK 내부 default ('DEFAULT') 사용.
        //   콘솔에 해당 variantKey 등록 안 됐으면 404 → 사용자가 콘솔에서 직접 추가 필요.
        const tryRender = async (
          method: 'renderPaymentMethods' | 'renderAgreement',
          selector: string,
          preferred: string,
        ) => {
          if (preferred) {
            try { await withTimeout(widgets[method]({ selector, variantKey: preferred }) as unknown as Promise<void>, `${method}:${preferred}`); return } catch { /* fallback to default */ }
          }
          await withTimeout(widgets[method]({ selector }) as unknown as Promise<void>, `${method}:default`)
        }
        await tryRender('renderPaymentMethods', '#toss-widget-pay-method', VK_PAYMENT)
        // ⚡ 2026-07-02 [UNLOCK] (대표 승인 — 결제 체감속도): 약관 위젯은 **비대기** — 주문 위젯
        //   (TossPaymentWidget:170)과 동일 패턴. 버튼은 결제수단 렌더 즉시 활성(이 페이지 버튼은 원래
        //   약관에 안 묶임 — 미동의 결제는 Toss requestPayment 가 NEED_AGREEMENT 로 강제 차단).
        tryRender('renderAgreement', '#toss-widget-pay-agreement', VK_AGREEMENT)
          .catch(() => { /* 백그라운드 렌더 실패 — requestPayment 의 Toss 강제가 백스톱 */ })

        if (cancelled) return
        widgetsRef.current = widgets
        setState('ready')
      } catch (err: unknown) {
        if (cancelled) return
        console.error('[TossWidgetPay] init failed:', err)
        const raw = err instanceof Error ? err.message : String(err)
        // 🧾 2026-09-01 [UNLOCK] (대표 승인 "허가 — 문구만 수정"): 소비자 문장만 교체.
        //   이 화면은 **이용권 결제의 유일한 화면**이다(상세 → /pay/widget → confirm-payment).
        //   여기서 영문 SDK 원본과 운영자용 콘솔 지시를 보여 주면, 결제가 막힌 사람이
        //   할 수 있는 일이 하나도 없다. 원인 값은 위 console.error 가 남긴다.
        //   ⚠️ 분기 조건·상태 전이는 그대로 — 문자열만.
        setErrorMsg(
          /TIMEOUT/i.test(raw)
            ? '결제창을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.'
            : /not.*found|404|variant/i.test(raw)
            ? '지금은 결제를 진행할 수 없습니다. 잠시 후 다시 시도하거나 다른 결제 수단을 이용해주세요.'
            : '결제를 시작하지 못했습니다. 잠시 후 다시 시도해주세요.',
        )
        setState('error')
      }
    })()

    return () => { cancelled = true }
  }, [orderId, amount, orderName, clientKey, navigate])

  /**
   * 🪙 2026-09-19 [UNLOCK] 딜을 바꾸면 위젯에 **새 청구액**을 알린다.
   *
   * ⚠️ 위 초기화 effect 의 `setAmount` 는 **한 글자도 안 바뀐다** — 이건 그 뒤에만 도는 별도 effect 다
   *   (`state === 'ready'` 가 그것을 보장한다). 그래서 최초 렌더 경로는 종전과 동일하고,
   *   사용자가 손잡이를 움직였을 때만 한 번 더 부른다.
   * ⚠️ 실패하면 **되돌린다** — 위젯이 모르는 금액으로 결제창을 열면 토스가 거절하거나(더 나쁘게)
   *   화면이 말한 값과 다른 금액이 청구된다. 화면과 위젯이 갈리는 것이 이 블록의 유일한 실패 모드다.
   */
  useEffect(() => {
    if (state !== 'ready' || !widgetsRef.current) return
    if (chargeAmount === lastSetAmountRef.current) return
    let cancelled = false
    const next = Math.round(chargeAmount)
    const prev = lastSetAmountRef.current
    lastSetAmountRef.current = next
    ;(async () => {
      try {
        await widgetsRef.current!.setAmount({ currency: 'KRW', value: next })
      } catch (err) {
        if (cancelled) return
        console.error('[TossWidgetPay] setAmount(딜 조절) 실패:', err)
        lastSetAmountRef.current = prev
        setDealUsed(goodsAmount - prev)   // 화면을 위젯이 아는 값으로 되돌린다
      }
    })()
    return () => { cancelled = true }
  }, [chargeAmount, state, goodsAmount])

  async function handlePay() {
    if (!widgetsRef.current || state !== 'ready') return
    setState('processing')
    setRetryMsg('')
    try {
      // 🛡️ 2026-05-24: Toss V2 SDK 권장 — customer 정보 (가상계좌 안내 / 퀵계좌이체 자동완성).
      //   localStorage 에서 안전하게 추출 (XSS 방어 위해 길이 제한).
      const customerEmail = (localStorage.getItem('user_email') || '').slice(0, 100) || undefined
      const customerName = (localStorage.getItem('user_name') || '').slice(0, 100) || undefined
      // phone — '-' 제거 + 8-15 숫자만 (Toss V2 SDK 사양).
      const phoneRaw = (localStorage.getItem('user_phone') || '').replace(/\D/g, '')
      const customerMobilePhone = /^\d{8,15}$/.test(phoneRaw) ? phoneRaw : undefined

      await widgetsRef.current.requestPayment({
        orderId,
        orderName: orderName.length > 100 ? orderName.slice(0, 97) + '...' : orderName,
        successUrl,
        failUrl,
        ...(customerEmail ? { customerEmail } : {}),
        ...(customerName ? { customerName } : {}),
        ...(customerMobilePhone ? { customerMobilePhone } : {}),
      })
      // redirect — 아래 라인 실행 안 됨.
    } catch (err: unknown) {
      const errObj = err as { code?: string; message?: string }
      if (errObj?.code === 'USER_CANCEL') {
        setState('ready')
        return
      }
      // 🩹 2026-10-06: 여기 오던 것은 전부 **사용자가 이 화면에서 고칠 수 있는 것**이다
      //   (카드 미선택·약관 미동의·수단별 입력 누락). 위젯을 치우지 않고 그대로 다시 고르게 둔다.
      setRetryMsg(errObj?.message || '결제를 시작하지 못했어요. 다시 시도해 주세요.')
      setState('ready')
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#11141C]">
      <SEO title="결제 - 유어딜" description="안전한 결제" url="/pay/widget" noindex />

      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#1D1F29]/95 backdrop-blur border-b border-gray-100 dark:border-[#2C2F35]">
        <div className="ur-content-narrow flex items-center justify-between px-4 lg:px-8 h-[52px]">
          <button onClick={goBack} className="w-9 h-9 flex items-center justify-center" aria-label="뒤로">
            <ArrowLeft className="w-5 h-5 text-gray-900 dark:text-white" />
          </button>
          <h1 className="text-[15px] font-bold text-gray-900 dark:text-white">결제</h1>
          <div className="w-9" />
        </div>
      </header>

      <main className="ur-content-narrow px-4 lg:px-8 py-5 space-y-4 pb-32">
        {/* 🧾 주문 요약 — 2026-09-03 대표 확정 "안 2-D"
            사진 + 매장·상품·할인, 그 아래 **큰 숫자로 결제 금액**. 결제 화면에서 사람이 마지막으로
            확인하는 것은 "얼마인가" 하나인데, 종전엔 그 숫자가 상품명보다 작고 아래에 있었다.
            요약 값이 하나도 안 넘어오면(구 링크·셀러 결제) 사진 칸이 사라지고 예전 모양으로 내려앉는다.
            표면 규칙(09-02): 흰 카드 + 들림 하나, 카드 테두리 0. */}
        <section className="bg-white dark:bg-[#1D1F29] rounded-2xl shadow-lift p-4">
          <div className="flex items-start gap-3">
            {summary.image && (
              <div className="w-[76px] h-[76px] shrink-0 rounded-xl overflow-hidden bg-gray-100 dark:bg-[#222225]">
                <img
                  src={cfImage(summary.image, { width: 200, format: 'auto' }) || summary.image}
                  alt=""
                  width={200}
                  height={200}
                  loading="eager"
                  decoding="async"
                  className="w-full h-full object-cover"
                  onError={(e) => cfImageOnError(e.currentTarget, summary.image)}
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              {summary.merchant
                ? <p className="text-[12px] text-gray-400 dark:text-gray-500 truncate">{summary.merchant}</p>
                : <p className="text-[12px] text-gray-400 dark:text-gray-500">결제 상품</p>}
              <p className="text-[15px] font-bold leading-snug text-gray-900 dark:text-white line-clamp-2">{orderName || '—'}</p>
              {(discountPct > 0 || summary.qty) && (
                <p className="mt-1 flex items-baseline gap-1 text-[12px]">
                  {discountPct > 0 && <span className="font-bold text-sale">{discountPct}%</span>}
                  {discountPct > 0 && summary.origAmount && (
                    <span className="line-through text-gray-400 dark:text-gray-500">{summary.origAmount.toLocaleString('ko-KR')}원</span>
                  )}
                  {summary.qty && <span className="text-gray-400 dark:text-gray-500">· {summary.qty}개</span>}
                </p>
              )}
            </div>
          </div>
          {/* 🪙 부분결제 — 왜 청구액이 상품값보다 적은지 화면이 말한다.
              값은 서버 `/join` 이 계산해 준 것이고(화면 추정 아님), 없으면 이 블록 자체가 안 뜬다.
              합이 딱 맞는 게 이 화면의 계약이다: 딜 + 카드 = 상품 금액. */}
          {goodsAmount > chargeAmount ? (
            <div className="mt-3 pt-3 border-t border-rule space-y-1">
              <div className="flex items-baseline justify-between text-[12px]">
                <span className="text-gray-400 dark:text-gray-500">상품 금액</span>
                <span className="tabular-nums text-gray-600 dark:text-gray-300">{goodsAmount.toLocaleString('ko-KR')}원</span>
              </div>
              <div className="flex items-baseline justify-between text-[12px]">
                <span className="text-gray-400 dark:text-gray-500">딜 사용</span>
                <span className="tabular-nums font-medium text-brand-text">−{(goodsAmount - chargeAmount).toLocaleString('ko-KR')}딜</span>
              </div>
            </div>
          ) : null}
          <div className="mt-3 pt-3 border-t border-rule flex items-baseline justify-between">
            <span className="text-[12px] text-gray-400 dark:text-gray-500">{goodsAmount > chargeAmount ? '카드 결제' : '결제 금액'}</span>
            <span className="text-[28px] font-bold tracking-tight tabular-nums text-gray-900 dark:text-white">
              {Number.isFinite(chargeAmount) ? chargeAmount.toLocaleString('ko-KR') : '0'}
              <span className="text-[16px] font-bold ml-1">원</span>
            </span>
          </div>
          <p className="mt-2 pt-2 border-t border-rule text-[12px] text-gray-500 dark:text-gray-400">
            토스로 안전결제 · 미사용 시 100% 자동환불(숙소·교환권 제외)
          </p>
        </section>

        {/* 🪙 2026-09-19 대표 확정 "C안" — 딜 사용은 자기 카드로. 서버가 쓸 딜이 0 이라고 하면 안 뜬다.
            상세 페이지에서 미리 고른 값이 초기값이고, 여기서 최종 조절한다. 근거: pay/DealUseCard.tsx
            🪙 2026-12-21 (대표 "화면 전체 더 쉽게" 2번): 구매 창에서 이미 골랐으니 한 줄로 접혀 시작한다([변경]으로 펼침). */}
        <DealUseCard
          goodsAmount={goodsAmount}
          dealMax={summary.dealMax ?? summary.dealUsed ?? 0}
          value={dealUsed}
          onChange={setDealUsed}
          disabled={state !== 'ready'}
          startCollapsed
        />

        {/* 결제 위젯 mount points
            🧾 2026-09-01 [UNLOCK] (대표 승인 "허가 — 상자만 숨김"): SDK 가 못 뜨면 이 두 자리가 **빈 테두리
            상자**로 남아 비활성 버튼 위에 떠 있었다. error 일 때만 숨긴다 — id·순서·loading/ready 렌더는 그대로라
            SDK 마운트 계약 불변. */}
        {/* 🏝️ 토스 위젯 자리 — **늘 밝다.** 위젯은 토스가 자기 마크업으로 흰색으로 그리고,
            우리 코드가 넘기는 건 selector 와 variantKey 뿐이라 테마 옵션이 없다(2026-09-03 실측).
            그래서 다크에서도 이 상자만 흰 카드로 남는다 — `light-island` 로 **의도임을 못 박는다**:
            ① 안쪽 `dark:` 유틸이 꺼지고 ② 전역 `.dark input`(특이도 0,5,1)이 위젯의 이메일 입력을
            흰 글자로 덮는 것을 막는다(2026-09-03 지도 검색창이 정확히 그 사고였다).
            ⚠️ id·순서·hidden 은 SDK 마운트 계약 — byte-불변. */}
        <div id="toss-widget-pay-method" hidden={state === 'error'} className="light-island min-h-[180px] bg-white rounded-2xl shadow-lift overflow-hidden" />
        <div id="toss-widget-pay-agreement" hidden={state === 'error'} className="light-island min-h-[60px] bg-white rounded-2xl shadow-lift overflow-hidden" />

        {state === 'error' && errorMsg && (
          <div className="p-4 bg-tone-bad-bg rounded-2xl">
            <p className="text-[13px] font-medium text-tone-bad">{errorMsg}</p>
            <button onClick={() => window.location.reload()} className="mt-2 text-[12px] text-brand-text underline font-medium">
              페이지 새로고침
            </button>
          </div>
        )}
      </main>

      {/* 하단 결제하기 버튼 */}
      <div
        className="fixed bottom-0 left-0 right-0 xl:left-56 app-frame-bar bg-white dark:bg-[#1D1F29] border-t border-gray-100 dark:border-[#2C2F35] z-30"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <div className="ur-content-narrow px-4 pt-3">
          {/* 🩹 복구 가능한 안내 — 누르는 자리 바로 위에 둔다(형제 TossPaymentWidget 의 약관 안내와 같은 처방). */}
          {retryMsg && state === 'ready' && (
            <p role="alert" className="mb-2 text-[13px] font-medium text-amber-600 dark:text-amber-400">{retryMsg}</p>
          )}
          <button
            onClick={handlePay}
            disabled={state !== 'ready'}
            /* 🎨 2026-09-03 (대표 확정 안 2-D): 검정 → 브랜드 블루.
               화면에서 가장 강한 행동이 브랜드 색이어야 한다(표면 규칙 ②).
               ⚠️ 색만 바뀐다 — onClick·disabled·상태별 라벨 전부 byte-불변. */
            className="w-full py-4 bg-brand hover:bg-brand-dark text-white text-[15px] font-bold rounded-full disabled:opacity-50 active:scale-[0.98] transition-all"
          >
            {state === 'loading' && (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                결제창을 준비하고 있어요
              </span>
            )}
            {state === 'processing' && (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                결제 진행 중...
              </span>
            )}
            {state === 'ready' && `${Number.isFinite(chargeAmount) ? chargeAmount.toLocaleString('ko-KR') : '0'}원 결제하기`}
            {state === 'error' && '지금은 결제할 수 없어요'}
          </button>
        </div>
      </div>
    </div>
  )
}
