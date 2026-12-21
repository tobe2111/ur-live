// 🧱 2026-06-29 TD: MyVouchersPage god 파일 분해 — 이용권 사용(QR/PIN) 모달(verbatim 추출). 동작 불변.
//   QRCodeSVG(lazy)·VoucherQRCode 는 모듈 내부 전용, QRModal 만 페이지가 사용.
import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { OkIcon, PinIcon, BadIcon, GiftBoxIcon } from '@/components/icons/urdeal-icons'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import ScannableQr from '@/components/voucher/ScannableQr'
import VoucherRedeemModal from '@/components/voucher/VoucherRedeemModal'
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useInvalidateMyVouchers } from '@/hooks/queries'
import { safeDate } from '@/utils/safe-date'
import { Phone, Share2, X } from 'lucide-react'
import type { Voucher } from './types'
import ReviewBonusButton from './ReviewBonusButton'
import Udal from '@/components/mascot/Udal'
import { takeQrOrigin, growFrom } from './qr-origin'
import SameStoreDeals from './SameStoreDeals'
import TalkCalendarButton from './TalkCalendarButton'
import GiftVoucherSheet from './GiftVoucherSheet'
import CopyTextButton from '@/components/ui/copy-text-button'
import CallBookingBlock from './CallBookingBlock'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-stamp', `@keyframes ur-slam { 0% { opacity: 0; transform: rotate(-24deg) scale(1.9); } 60% { opacity: 1; transform: rotate(-12deg) scale(.94); } 100% { opacity: 1; transform: rotate(-12deg) scale(1); } }.ur-slam { animation: ur-slam .38s cubic-bezier(.3,1.4,.5,1) both; }@keyframes ur-thud { 0%,100% { transform: none; } 30% { transform: translateY(4px) scale(.995); } 60% { transform: translateY(-1px); } }.ur-thud { animation: ur-thud .35s ease-out .22s both; }@media (prefers-reduced-motion: reduce){.ur-slam,.ur-thud{animation:none!important}}`)
// 🎬 2026-11-03 19차 ② — 쓰기 전 QR 화면엔 파란 점이 천천히 숨 쉬듯 퍼진다 — 화면이 멈춘 게 아니라 '연결되어 기다리는 중'(실제로 5초마다 사용 여부를 확인한다).
injectMotionCss('ur-m-qrlive', `@keyframes ur-qr-breathe { from { transform: scale(1); opacity: .55; } to { transform: scale(3); opacity: 0; } }.ur-qr-live { position: relative; }.ur-qr-live::after { content: ''; position: absolute; inset: 0; border-radius: 9999px; background: inherit; animation: ur-qr-breathe 2s ease-out infinite; }@media (prefers-reduced-motion: reduce){.ur-qr-live::after{animation:none!important;opacity:0}}`)
// 🎬 2026-11-03 21차 ① — 보는 동안 매장에서 찍히면 카드 아래 띠가 절취선을 따라 찢겨 떨어지고, 이어서 '사용 완료' 도장이 찍힌다.
injectMotionCss('ur-m-qrtear', `@keyframes ur-qr-tear { 0% { transform: none; opacity: 1; } 30% { transform: rotate(-4deg) translateY(4px); opacity: 1; } 100% { transform: rotate(-14deg) translate(-20px, 160px); opacity: 0; } }.ur-qr-tear { transform-origin: 8% 0; animation: ur-qr-tear .75s cubic-bezier(.5,0,.7,.4) .15s forwards; }@media (prefers-reduced-motion: reduce){.ur-qr-tear{animation:none!important;opacity:0}}`)

// 🛡️ 2026-05-16: 외부 QR API (api.qrserver.com) 의존 제거 → qrcode.react 로컬 SVG.
// 🛡️ 2026-06-01 (loading): qrcode.react 는 QR 모달 열 때만 필요 → lazy (페이지 chunk -10KB).
//   장점: 외부 서비스 다운에 영향 X, latency 0, 오프라인에서도 렌더, 프라이버시.
// 🎟️ 2026-10-07: 이 자리의 속성(조용영역·바탕색·크기)을 `ScannableQr` 로 옮겼다.
//   ⚠️ 이것이 대표가 겪은 "안 읽힌다" 의 **원인은 아니다** — 같은 QR 을 네이티브 카메라는 읽었다
//   (대표가 바로잡아 준 것). 원인은 우리 카메라 파이프라인이고 그쪽은 `scan-camera.ts` 가 고쳤다.
//   여기서 고치는 것은 **여유**다: 종전 `includeMargin={false}` 는 QR 표준이 요구하는 4모듈
//   조용영역을 안 뒀고(밖의 p-2 는 1.25모듈), `dark:bg-[#11141C]` 는 **다크모드에서 QR 둘레를
//   검정으로 만들어** 파인더 패턴 경계를 배경에 녹였다(대표는 노트북으로 봤다). 둘 다 그 자체로
//   결함이고, 여유가 없는 QR 은 좋은 카메라만 읽는다.

// 🛡️ 2026-05-16: 카카오맵 후기 보너스 제출 버튼 (used voucher 에 노출)
//   URL 또는 스크린샷 둘 중 하나 제출 → 백엔드가 OCR / 어드민 검증

// 하단 버튼 줄 칸 수 — [공유] + 선물하기? + 취소·환불? (클래스는 리터럴로 둬야 tailwind 가 만든다)
const ACTION_COLS = ['grid-cols-1', 'grid-cols-2', 'grid-cols-3'] as const

export default function QRModal({ voucher: initialVoucher, onClose }: { voucher: Voucher; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  // 🌐 2026-11-02: 시각 표기 로케일 — 한국어(및 미정)는 종전 그대로 'ko-KR', 그 밖의 언어만 그 언어로.
  const dateLocale = i18n.language && !i18n.language.startsWith('ko') ? i18n.language : 'ko-KR'
  useEscapeKey(onClose)
  const isOnline = useOnlineStatus()
  const [voucher, setVoucher] = useState(initialVoucher)
  const [now, setNow] = useState(Date.now())
  const [wakeActive, setWakeActive] = useState(false)  // 🎨 개선 #3: 화면 꺼짐 방지 활성 표시
  const qrUrl = `https://urdeal.kr/v/${voucher.code}`

  // 🛡️ 2026-05-30: 즉시판매 단일가 모델 — 사용자 셀프 구매취소(청약철회). 미사용 + 구매 7일 이내만.
  const invalidateVouchers = useInvalidateMyVouchers()
  const [cancelling, setCancelling] = useState(false)
  // 🎟️ 2026-06-20 현장 셀프 사용처리 모달
  const [showRedeem, setShowRedeem] = useState(false)
  // 매장 정보·주의사항 펼침(2026-12-21 — 기본 접힘)
  const [moreOpen, setMoreOpen] = useState(false)
  // 🎟️ 2026-07-06 (대표 "이용권 페이지에 사용방법을 사장님 설정과 동일하게"): 이 매장의 사용 방식을 미리 안내.
  const [redemptionMode, setRedemptionMode] = useState<'scan_only' | 'store_code' | 'self_free' | null>(null)
  // 🎟️ 2026-07-06 사장님이 선택한 매장별 사용조건(표준 문구 배열)
  const [storeConditions, setStoreConditions] = useState<string[]>([])
  // 🛡️ 2026-06-26 (소비자 감사): safeDate — D1 'YYYY-MM-DD HH:MM:SS' 를 사파리가 Invalid Date 로 파싱하면
  //   NaN < window 가 false → 미사용 7일내인데도 환불 버튼이 사라지던 것(기능 차단). safeDate 가 파싱 보정.
  const createdMs = safeDate(voucher.created_at)?.getTime() ?? NaN
  // 🎁 2026-10-11 대표 결정 "받은 뒤엔 환불 막기": 선물로 받은 이용권은 셀프 취소·환불이 없다(서버도 막는다).
  const gifted = !!voucher.gift_from_user_id
  // 🏡 2026-12-21 숙소 점검: 숙소 이용권은 사장님 스캔으로만 쓰고(서버 403) 취소·환불은 '내 숙소 예약'에서만 된다(서버 409).
  //   선물도 예약이 산 사람 이름으로 남아 꼬인다 — 세 버튼 다 숨기고 내 숙소 예약으로 안내한다.
  const isStay = !!voucher.stay_booking_id
  const canGift = voucher.status === 'unused' && voucher.source !== 'kt_alpha' && !gifted && !isStay
  const [showGift, setShowGift] = useState(false)
  // 🔒 2026-10-12 대표 "선물하면 해당 이용권은 쓸 수 없게" — 선물 링크가 살아 있는(친구가 받기 전) 동안 잠근다.
  //   서버도 모든 사용 경로에서 막는다(이 화면은 그걸 미리 보여 줄 뿐이다). 회수하면 풀린다.
  const [giftPending, setGiftPending] = useState(!!initialVoucher.gift_pending)
  const giftLocked = voucher.status === 'unused' && giftPending
  const canSelfCancel = !gifted && !isStay && voucher.status === 'unused' && Number.isFinite(createdMs) &&
    (Date.now() - createdMs) < 7 * 86400000
  async function handleSelfCancel() {
    if (cancelling) return
    // 🪙 2026-12-21 (대표 "화면 전체 더 쉽게" 3번): 이 창은 이용권과 교환권(KT)이 같이 쓴다 — 이용권에 "교환권 구매를 취소"라고 묻던 것을 가른다.
    const cancelMsg = voucher.source === 'kt_alpha'
      ? t('voucher.cancelConfirm', { defaultValue: '이 교환권 구매를 취소하고 환불받으시겠어요?\n(미사용 + 구매 7일 이내만 가능)' })
      : t('voucher.cancelConfirmPass', { defaultValue: '이 이용권 구매를 취소하고 환불받으시겠어요?\n(미사용 + 구매 7일 이내만 가능)' })
    if (!(await confirmDialog({ message: cancelMsg, danger: true }))) return
    setCancelling(true)
    try {
      const res = await api.post(`/api/group-buy/voucher/${voucher.code}/cancel`)
      if (res.data?.success) {
        toast.success(res.data.message || t('voucher.cancelDone', { defaultValue: '구매가 취소되었습니다' }))
        setVoucher(v => ({ ...v, status: 'refunded' }))
        invalidateVouchers()
      } else {
        toast.error(res.data?.error || t('voucher.cancelFail', { defaultValue: '취소할 수 없습니다' }))
      }
    } catch (e) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg || t('voucher.cancelError', { defaultValue: '취소 중 오류가 발생했습니다' }))
    } finally {
      setCancelling(false)
    }
  }

  // ↩️ 2026-10-01 (대표 "환불요청 버튼만 어디 따로"): 카드에 있던 '사용 전이라면 환불 요청' 을 이 화면으로.
  //   7일 안이면 위의 즉시 취소(돈이 바로 돌아간다), 그 뒤엔 **접수만** 한다 — 승인·환불 실행은 운영자(머니 경로 밖).
  const [refundRequested, setRefundRequested] = useState(false)
  const canRequestRefund = !gifted && !isStay && voucher.status === 'unused' && !canSelfCancel && !!voucher.order_id
  async function handleRefundRequest() {
    if (cancelling || refundRequested || !voucher.order_id) return
    const reason = (await promptDialog({
      title: t('voucher.refundRequestTitle', { defaultValue: '환불 요청' }),
      message: t('voucher.refundReasonPrompt', { defaultValue: '환불 요청 사유를 입력해주세요 (예: 방문 계획 취소)' }),
      confirmText: t('voucher.refundRequestSubmit', { defaultValue: '요청하기' }),
      prompt: { placeholder: t('voucher.refundReasonPlaceholder', { defaultValue: '예: 방문 계획 취소' }), required: true },
    }))
    if (!reason || !reason.trim()) return
    setCancelling(true)
    try {
      const r = await api.post('/api/returns/request', { order_id: voucher.order_id, reason: '이용권 환불 요청', detail_reason: reason.trim().slice(0, 500) })
      if (r.data?.success) {
        setRefundRequested(true)
        toast.success(t('voucher.refundRequested', { defaultValue: '환불 요청이 접수되었어요. 확인 후 처리해 드릴게요.' }))
      } else toast.error(r.data?.error || t('voucher.refundFailed', { defaultValue: '환불 요청에 실패했어요' }))
    } catch (e) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg || t('voucher.refundFailed', { defaultValue: '환불 요청에 실패했어요' }))
    } finally {
      setCancelling(false)
    }
  }

  const [justUsed, setJustUsed] = useState(false)
  // 🎬 2026-11-02 시안 3차: 지갑 줄을 눌러 열었으면 그 줄 자리에서 커진다(qr-origin.ts). 아니면 종전처럼 올라온다.
  const [fromRow] = useState(() => takeQrOrigin())
  const panelRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { growFrom(panelRef.current, fromRow) }, [fromRow])
  // 🛡️ 2026-05-16: 실시간 status 폴링 (5초마다) — 사장님이 스캔하면 즉시 "사용 완료" 표시
  //   백엔드 atomic CAS 로 재사용 자체는 차단되어 있음. UI 가 늦게 인지하는 것만 해결.
  useEffect(() => {
    if (voucher.status !== 'unused') return
    const t = setInterval(async () => {
      // 🗑️ 2026-07-07 (로딩 낭비 감사): 탭 숨김 시 폴링 skip(배터리·네트워크). 복귀하면 다음 tick 재개.
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      try {
        const res = await api.get(`/api/vouchers/verify/${voucher.code}`)
        if (res.data?.success && res.data?.data?.status) {
          const newStatus = res.data.data.status
          if (newStatus !== voucher.status) {
            setVoucher(v => ({ ...v, status: newStatus, used_at: res.data.data.used_at || v.used_at }))
            // 🎬 2026-11-02 시안 2: 이 화면을 보는 동안 찍힌 경우에만 도장이 쾅 찍힌다(열 때 이미 쓴 표는 조용히).
            if (newStatus === 'used') {
              setJustUsed(true)
              try { navigator.vibrate?.(40) } catch { /* 진동 미지원 */ }
            }
          }
        }
      } catch { /* silent */ }
    }, 5000)
    return () => clearInterval(t)
  }, [voucher.code, voucher.status])

  // 시간 점멸 (캡쳐 도용 방지 — 사용 가능 상태일 때만)
  useEffect(() => {
    if (voucher.status !== 'unused') return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [voucher.status])

  // 🎟️ 2026-07-06: 사용 방식(매장 설정) 미리 조회 — 소비자가 사용 *전에* 방법을 알 수 있게.
  //   KT 교환권(source=kt_alpha)은 자체 PIN 흐름이라 제외. 조회 실패/미설정=self_free(기본 버튼 흐름).
  useEffect(() => {
    if (voucher.status !== 'unused' || voucher.source === 'kt_alpha') return
    let alive = true
    api.get(`/api/group-buy/vouchers/${encodeURIComponent(voucher.code)}/redemption-info`)
      .then(res => {
        if (!alive || !res.data?.success) return
        setRedemptionMode(res.data.data?.mode ?? null)
        setStoreConditions(Array.isArray(res.data.data?.conditions) ? res.data.data.conditions : [])
      })
      .catch(() => { /* silent — 안내 없으면 기본 버튼 흐름 */ })
    return () => { alive = false }
  }, [voucher.code, voucher.status, voucher.source])

  // 🎨 2026-06-21 (개선 #3): 매장 스캔 중 화면 꺼짐/디밍 방지 — Screen Wake Lock(웹 표준, iOS 16.4+/안드).
  //   네이티브 밝기 API 는 미보유 → wakeLock 으로 dim/sleep 차단(스캔 끊김 방지). 전부 fail-soft.
  useEffect(() => {
    if (voucher.status !== 'unused') return
    let lock: { release: () => Promise<void> } | null = null
    let released = false
    const wl = (typeof navigator !== 'undefined' ? (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock : undefined)
    const request = async () => { try { if (wl && !released) { lock = await wl.request('screen'); setWakeActive(true) } } catch { /* unsupported/denied */ } }
    request()
    const onVis = () => { if (typeof document !== 'undefined' && document.visibilityState === 'visible') request() }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis)
    return () => {
      released = true
      setWakeActive(false)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis)
      try { lock?.release() } catch { /* ignore */ }
    }
  }, [voucher.status])

  const isUsed = voucher.status === 'used'
  const isExpired = voucher.status === 'expired' || voucher.status === 'refunded'
  const blocked = isUsed || isExpired || giftLocked // QR 을 흐리게·실시간 표시 끄기

  // 🎨 2026-06-21 (개선 #3): 매장 길찾기 (카카오맵). 좌표 우선, 없으면 주소 검색.
  const mapUrl = (voucher.restaurant_lat && voucher.restaurant_lng)
    ? `https://map.kakao.com/link/to/${encodeURIComponent(voucher.restaurant_name || '매장')},${voucher.restaurant_lat},${voucher.restaurant_lng}`
    : voucher.restaurant_address
      ? `https://map.kakao.com/link/search/${encodeURIComponent(voucher.restaurant_address)}`
      : null

  async function shareVoucher() {
    const shareData = {
      title: t('voucher.shareTitle', { productName: voucher.product_name }),
      text: t('voucher.shareText', { restaurant: voucher.restaurant_name ? voucher.restaurant_name + ' · ' : '', productName: voucher.product_name }),
      url: qrUrl,
    }
    const nav = typeof navigator !== 'undefined' ? navigator : null
    if (nav && 'share' in nav) {
      try { await (nav as Navigator).share(shareData); return } catch { /* cancelled or fallback */ }
    }
    try {
      await (nav as Navigator)?.clipboard.writeText(`${shareData.text}\n${qrUrl}`)
      toast.success(t('voucher.linkCopied'))
    } catch { /* ignore */ }
  }

  // 🎟️ 2026-07-06 이용 안내 — 사용 절차(사용방식별) + 유효기간 + 매장정보 + 주의사항.
  const usageSteps = redemptionMode === 'scan_only'
    ? [
        t('wallet.qr.stepScanOnly1', { defaultValue: '매장 방문 후 이 QR 화면을 직원에게 보여주세요' }),
        t('wallet.qr.stepScanOnly2', { defaultValue: '직원이 QR을 스캔해 사용 처리해요' }),
        t('wallet.qr.stepCheckDone', { defaultValue: '‘사용 완료’ 화면을 확인하세요' }),
      ]
    : redemptionMode === 'store_code'
      ? [
          t('wallet.qr.stepTapUseNow', { defaultValue: '매장 방문 후 아래 ‘현장에서 사용하기’를 누르세요' }),
          t('wallet.qr.stepStoreCode2', { defaultValue: '카운터에 비치된 매장 확인코드를 입력하세요' }),
          t('wallet.qr.stepCheckDone', { defaultValue: '‘사용 완료’ 화면을 확인하세요' }),
        ]
      : redemptionMode === 'self_free'
        ? [
            t('wallet.qr.stepTapUseNow', { defaultValue: '매장 방문 후 아래 ‘현장에서 사용하기’를 누르세요' }),
            t('wallet.qr.stepSelfFree2', { defaultValue: '바로 사용 처리돼요 (실수 시 60초 내 취소)' }),
            t('wallet.qr.stepCheckDone', { defaultValue: '‘사용 완료’ 화면을 확인하세요' }),
          ]
        : [
            t('wallet.qr.stepDefault1', { defaultValue: '매장 방문 후 이 화면을 직원에게 보여주세요' }),
            t('wallet.qr.stepDefault2', { defaultValue: '직원 확인 후 사용 처리됩니다' }),
            t('wallet.qr.stepCheckDone', { defaultValue: '‘사용 완료’ 화면을 확인하세요' }),
          ]
  const modeLabel = redemptionMode === 'scan_only' ? t('wallet.qr.modeScanOnly', { defaultValue: '직원 확인' })
    : redemptionMode === 'store_code' ? t('wallet.qr.modeStoreCode', { defaultValue: '매장 확인코드' })
    : redemptionMode === 'self_free' ? t('wallet.qr.modeSelfFree', { defaultValue: '바로 사용' })
    : t('wallet.qr.modeOnSite', { defaultValue: '현장 사용' })
  const expDate = safeDate(voucher.expires_at)
  const expiresLabel = expDate ? t('wallet.qr.expiresUntil', { defaultValue: '{{date}}까지', date: `${expDate.getFullYear()}.${String(expDate.getMonth() + 1).padStart(2, '0')}.${String(expDate.getDate()).padStart(2, '0')}` }) : null

  return (
    <div className="fixed inset-0 z-[10600] flex items-end sm:items-center justify-center ur-veil p-2 sm:p-4" onClick={onClose} role="presentation">
      {/* 🩹 2026-09-21 (대표 신고 "이용권 페이지에 잘려서 안보임"): 바텀시트가 `items-end` 로 아래에 붙는데
          높이 상한도 스크롤도 없어서, 내용이 화면보다 길면 **위쪽(상품명·매장명·QR 윗부분)이 화면 밖으로 넘쳐
          손댈 수도 없었다.** 인앱 브라우저(카톡)는 상단 바만큼 보이는 높이가 더 줄어 더 잘 난다.
          ⇒ 패널에 높이 상한 + 본문 스크롤. 100vh 는 모바일에서 주소창을 포함해 실제보다 크므로 dvh(레포 룰). */}
      <div ref={panelRef} className="ur-glass-solid ur-pop-card px-5 pt-3 pb-6 sm:pt-6 w-full sm:max-w-xs sm:mx-5 relative flex flex-col max-h-[92dvh] sm:max-h-[88dvh] overflow-hidden ur-dialog-in" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))', animation: fromRow ? 'none' : undefined /* 줄에서 커질 땐 올라오기를 끈다(growFrom 이 대신) */ }} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t('voucher.qrCode', { defaultValue: 'QR 코드' })}>
        {/* 그래버 (모바일 바텀시트) */}
        <div className="sm:hidden mx-auto mb-4 h-1 w-9 shrink-0 rounded-full bg-gray-200 dark:bg-[#2C2F35]" aria-hidden />
        <button onClick={onClose} className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-[#1D1F29] dark:bg-[#1D1F29]">
          <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
        </button>
        {/* 🩹 본문만 스크롤한다 — 닫기(X)·그래버는 패널에 고정되어 스크롤 밖에 남는다.
            `flex-1 min-h-0` 없이 `overflow-y-auto` 만 주면 flex 자식이 안 줄어들어 스크롤이 안 생긴다(레포 룰). */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
          <p className="text-center text-[16px] font-semibold tracking-tight text-gray-900 dark:text-white mb-1">{voucher.product_name}</p>
          {voucher.restaurant_name && (
            <p className="flex items-center justify-center gap-1 text-center text-[12px] text-gray-500 dark:text-gray-400 mb-5">
              <PinIcon className="w-3 h-3 shrink-0" />{voucher.restaurant_name}
              {mapUrl && (
                <a href={mapUrl} target="_blank" rel="noopener noreferrer"
                  className="ml-1 inline-flex items-center gap-1 font-medium text-gray-900 dark:text-white underline underline-offset-2 active:opacity-60">
                  {t('voucher.directions', { defaultValue: '길찾기' })}
                </a>
              )}
            </p>
          )}
          <div className="flex justify-center mb-5">
            <div className={`relative p-4 rounded-2xl bg-surface border border-gray-100 dark:border-[#2C2F35] ${justUsed ? 'ur-thud' : ''}`} style={{ boxShadow: '0 2px 12px rgba(10,10,10,0.06)' }}>
              {/* 스캔 프레임 코너 브래킷 (사용 가능 시) */}
              {!blocked && (
                <>
                  <span className="absolute top-2 left-2 w-3.5 h-3.5 border-t-2 border-l-2 rounded-tl-[3px] border-gray-900 dark:border-white" aria-hidden />
                  <span className="absolute top-2 right-2 w-3.5 h-3.5 border-t-2 border-r-2 rounded-tr-[3px] border-gray-900 dark:border-white" aria-hidden />
                  <span className="absolute bottom-2 left-2 w-3.5 h-3.5 border-b-2 border-l-2 rounded-bl-[3px] border-gray-900 dark:border-white" aria-hidden />
                  <span className="absolute bottom-2 right-2 w-3.5 h-3.5 border-b-2 border-r-2 rounded-br-[3px] border-gray-900 dark:border-white" aria-hidden />
                </>
              )}
              <div className={blocked ? 'opacity-20 grayscale' : ''}>
                <ScannableQr value={qrUrl} />
              </div>
              {/* 🦦 2026-10-07 (확정 시안 ② "QR 카드 모서리에 작게"): 매장 계산대 스티커와 같은 수달이라 직원이
                  "유어딜 이용권"인 걸 바로 안다. **QR 밖** 오른쪽 아래 모서리에 걸쳐 두어 스캔을 가리지 않는다.
                  사용 완료·만료면 빠진다(그때는 도장이 그 자리의 주인공이다). */}
              {!blocked && (
                // 🩸 2026-10-10 (대표 신고 "잘리고 있네"): 종전 `-right-11` 은 카드 **오른쪽 바깥**으로 44px 나갔는데,
                //   카드가 시트 폭을 꽉 채우는 화면(PC 320px 시트)에선 그 자리가 스크롤 상자 밖이라 유달이가 잘리고
                //   가로 스크롤바까지 생겼다. ⇒ 카드 **아래** 오른쪽 모서리에 걸친다(가로로는 카드 안 · QR 은 안 가림).
                <Udal mood="showQr" size={44} className="absolute right-0 top-full -mt-3" />
              )}
              {/* 🛡️ 2026-05-16 → 2026-07-06 (대표 "QR 위에 사용 완료 도장처럼 박기"): 사용/만료 시
                  고무도장 스타일 오버레이 — 비스듬히 박힌 이중 테두리 스탬프 + QR grayscale(위 div) 로
                  재사용을 시각적으로 명백히 차단(실제 재사용 차단은 서버 atomic CAS). */}
              {justUsed && (
                <div aria-hidden="true" className="ur-qr-tear pointer-events-none absolute left-0 right-0 bottom-0 h-8 rounded-b-2xl bg-surface border-t-2 border-dashed border-gray-300 dark:border-white/30 flex items-center justify-center text-[12px] text-gray-500 dark:text-gray-400">
                  {t('wallet.qr.stampUsed', { defaultValue: '사용 완료' })}
                </div>
              )}
              {isUsed && (
                <div className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl bg-white/45 dark:bg-black/45">
                  <div className={`flex flex-col items-center rounded-xl border-[3px] border-tone-ok bg-white/70 dark:bg-black/50 px-4 py-2 -rotate-12 shadow-sm ${justUsed ? 'ur-slam' : ''}`}>
                    <div className="flex items-center gap-2">
                      <OkIcon className="w-5 h-5 text-tone-ok" />
                      <span className="text-[16px] font-semibold tracking-tight text-tone-ok">{t('wallet.qr.stampUsed', { defaultValue: '사용 완료' })}</span>
                    </div>
                    {voucher.used_at && (
                      <span className="mt-1 text-[12px] font-medium text-tone-ok">
                        {safeDate(voucher.used_at)?.toLocaleString(dateLocale, { dateStyle: 'short', timeStyle: 'short' })}
                      </span>
                    )}
                  </div>
                </div>
              )}
              {giftLocked && (
                <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-white/45 dark:bg-black/45">
                  <div className="flex items-center gap-2 rounded-xl border-[3px] border-brand bg-white/70 dark:bg-black/50 px-4 py-2 -rotate-12 shadow-sm">
                    <GiftBoxIcon size={20} className="text-brand-text" />
                    <span className="text-[16px] font-semibold tracking-tight text-brand-text">{t('wallet.qr.stampGifting', { defaultValue: '선물 중' })}</span>
                  </div>
                </div>
              )}
              {isExpired && (
                <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-white/45 dark:bg-black/45">
                  <div className="flex items-center gap-2 rounded-xl border-[3px] border-red-500/90 bg-white/70 dark:bg-black/50 px-4 py-2 -rotate-12 shadow-sm">
                    <BadIcon className="w-5 h-5 text-red-500" />
                    <span className="text-[16px] font-semibold tracking-tight text-red-600 dark:text-red-400">
                      {voucher.status === 'expired' ? t('wallet.qr.stampExpired', { defaultValue: '만료됨' }) : t('wallet.qr.stampRefunded', { defaultValue: '환불됨' })}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="bg-gray-100 dark:bg-[#1D1F29] rounded-xl px-3 py-2 text-center">
            <code className={`text-[15px] tabular-nums font-bold tracking-[0.08em] ${blocked ? 'text-gray-400 line-through' : 'text-gray-900 dark:text-white'}`}>{voucher.code}</code>
          </div>
          {/* 🛡️ 캡쳐 도용 방지 — 실시간 시간 + 🟢 pulse (흑백 리디자인 화면3) */}
          {!blocked && (
            <div className="flex items-center justify-center gap-2 mt-2">
              <span className="w-[7px] h-[7px] rounded-full bg-tone-ok animate-pulse" aria-hidden />
              <span className="text-[12px] font-medium text-gray-400 dark:text-gray-500 tabular-nums">
                {t('voucher.realtime', { defaultValue: '실시간' })} · {new Date(now).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>
          )}
          {/* 🎨 개선 #3: 화면 꺼짐 방지 활성 안내 (스캔 중 디밍 차단) */}
          {!blocked && wakeActive && (
            <p className="text-center text-[12px] text-gray-400 dark:text-gray-500 mt-2">
              {t('voucher.wakeOn', { defaultValue: '화면 꺼짐 방지 중 — 스캔하기 좋게' })}
            </p>
          )}
          {/* 🌐 2026-07-12 (앱-레디): 오프라인이어도 이 QR/코드는 저장돼 있어 매장에서 그대로 사용 가능 —
              지하·신호 약한 매장에서 "안 열릴까" 불안 제거(저장된 데이터로 렌더). */}
          {!blocked && !isOnline && (
            <p className="text-center text-[12px] font-medium text-tone-ok mt-2">
              {t('voucher.offlineUsable', { defaultValue: '오프라인에서도 이 화면으로 사용할 수 있어요' })}
            </p>
          )}

          {/* 📞 2026-11-23 전화 예약형 이용권 — 매장에 전화해 날짜를 정한다(그 밖의 이용권에선 안 그린다). */}
          {voucher.status === 'unused' && <CallBookingBlock code={voucher.code} className="mt-5" />}
          {/* 🎟️ 2026-07-06 이용 안내 — 사용 절차(사용방식별 단계) + 유효기간 + 매장 정보 + 주의사항 통합. */}
          {voucher.status === 'unused' && (
            <div className="mt-5 rounded-xl border border-rule-strong overflow-hidden text-left">
              <div className="px-4 py-2 border-b border-rule bg-gray-50 dark:bg-white/[0.04]">
                <p className="text-[12px] font-medium text-gray-900 dark:text-white">{t('voucher.usageInfo', { defaultValue: '이용 안내' })}</p>
              </div>
              <div className="px-4 py-3 space-y-3">
                {/* 사용 방법 (단계) */}
                <div>
                  <p className="text-[12px] font-medium text-gray-900 dark:text-white mb-2">{t('wallet.qr.howToUse', { defaultValue: '사용 방법' })} · {modeLabel}</p>
                  <ol className="space-y-1">
                    {usageSteps.map((s, i) => (
                      <li key={i} className="flex gap-2 text-[12px] text-gray-600 dark:text-gray-300 leading-snug">
                        <span className="shrink-0 w-4 h-4 rounded-full bg-brand text-white text-[12px] font-medium flex items-center justify-center mt-px">{i + 1}</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                {/* 매장 안내 — 사장님이 선택한 사용조건(표준 문구) + 상품별 자유 안내(usage_guide) */}
                {(storeConditions.length > 0 || voucher.usage_guide) && (
                  <div>
                    <p className="text-[12px] font-medium text-gray-900 dark:text-white mb-1">{t('voucher.storeGuide', { defaultValue: '매장 안내' })}</p>
                    {storeConditions.length > 0 && (
                      <ul className="space-y-1 mb-1">
                        {storeConditions.map((cnd, i) => (
                          <li key={i} className="flex gap-2 text-[12px] text-gray-500 dark:text-gray-400 leading-snug"><span aria-hidden>·</span><span>{cnd}</span></li>
                        ))}
                      </ul>
                    )}
                    {voucher.usage_guide && (
                      <p className="text-[12px] text-gray-500 dark:text-gray-400 whitespace-pre-wrap leading-snug">{voucher.usage_guide}</p>
                    )}
                  </div>
                )}

                {/* 🎬 19차 ② — 사장님이 찍는 순간을 기다리는 중(5초마다 확인)이라는 표시 */}
                {voucher.status === 'unused' && voucher.source !== 'kt_alpha' && (
                  <p className="flex items-center gap-2 text-[12px] text-gray-500 dark:text-gray-400">
                    <span aria-hidden="true" className="ur-qr-live w-2 h-2 rounded-full bg-brand shrink-0" />
                    {t('wallet.qr.liveHint', { defaultValue: '사장님이 찍으면 바로 바뀌어요' })}
                  </p>
                )}

                {/* 유효기간 */}
                {expiresLabel && (
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] font-medium text-gray-900 dark:text-white">{t('wallet.qr.validity', { defaultValue: '유효기간' })}</span>
                    <span className="text-[12px] font-medium text-gray-600 dark:text-gray-300">{expiresLabel}</span>
                    {/* 📅 2026-10-11 만료일 톡캘린더 알림 — 게이트 꺼져 있으면 아무것도 안 그린다 */}
                    {voucher.status === 'unused' && voucher.source !== 'kt_alpha' && <span className="ml-auto"><TalkCalendarButton code={voucher.code} /></span>}
                  </div>
                )}

                {/* 🪙 2026-12-21 (대표 "화면 전체 더 쉽게" 3번): 매장에서 QR 을 내밀 때 필요한 건 위(사용 방법·매장 조건·유효기간)다.
                    매장 정보(주소·전화·길찾기)와 주의사항은 접어 두고 한 번 누르면 펼친다 — 내용은 그대로. */}
                <button
                  type="button"
                  onClick={() => setMoreOpen((o) => !o)}
                  aria-expanded={moreOpen}
                  className="w-full flex items-center justify-between text-[12px] font-medium text-gray-900 dark:text-white active:opacity-60"
                >
                  <span>{t('wallet.qr.moreInfo', { defaultValue: '매장 정보·주의사항' })}</span>
                  <span className="text-gray-400 dark:text-gray-500">{moreOpen ? t('wallet.qr.fold', { defaultValue: '접기' }) : t('wallet.qr.unfold', { defaultValue: '보기' })}</span>
                </button>
                {moreOpen && (
                  <>
                {/* 매장 정보 */}
                {(voucher.restaurant_address || voucher.restaurant_phone) && (
                  <div>
                    <p className="text-[12px] font-medium text-gray-900 dark:text-white mb-1">{t('wallet.qr.storeInfo', { defaultValue: '매장 정보' })}</p>
                    {voucher.restaurant_address && (
                      <p className="flex items-start gap-2 text-[12px] text-gray-500 dark:text-gray-400 leading-snug">
                        <PinIcon className="w-3 h-3 mt-1 shrink-0" />
                        <span>{voucher.restaurant_address}<CopyTextButton text={voucher.restaurant_address} what={t('wallet.qr.addressWord', { defaultValue: '주소' })} className="-my-2" />
                          {mapUrl && <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="ml-1 font-medium text-gray-900 dark:text-white underline underline-offset-2 active:opacity-60">{t('voucher.directions', { defaultValue: '길찾기' })}</a>}
                        </span>
                      </p>
                    )}
                    {voucher.restaurant_phone && (
                      <p className="flex items-center gap-2 text-[12px] text-gray-500 dark:text-gray-400 mt-1">
                        <Phone className="w-3 h-3 shrink-0" />
                        <a href={`tel:${voucher.restaurant_phone}`} className="font-medium text-gray-900 dark:text-white active:opacity-60">{voucher.restaurant_phone}</a><CopyTextButton text={voucher.restaurant_phone} what={t('wallet.qr.phoneWord', { defaultValue: '전화번호' })} className="-my-2" />
                      </p>
                    )}
                  </div>
                )}

                {/* 주의사항 */}
                <div>
                  <p className="text-[12px] font-medium text-gray-900 dark:text-white mb-1">{t('wallet.qr.cautions', { defaultValue: '주의사항' })}</p>
                  <ul className="space-y-1">
                    {[
                      t('wallet.qr.caution1', { defaultValue: '사용 후 환불·취소가 불가해요' }),
                      t('wallet.qr.caution2', { defaultValue: '1회용 이용권으로 중복 사용은 안 돼요' }),
                      t('wallet.qr.caution3', { defaultValue: '현금 교환·잔액 환급은 불가해요' }),
                      // 🏨 2026-11-25 숙소 이용권은 규칙이 다르다(기간·유효기간이 지나면 환불 없이 이용한 것으로 처리) — 틀린 약속을 하지 않는다.
                      voucher.stay_booking_id
                        ? t('wallet.qr.caution4Stay', { defaultValue: '숙소 이용권은 예약한 기간이나 유효기간이 지나면 이용한 것으로 처리돼요(환불 없음)' })
                        : t('wallet.qr.caution4', { defaultValue: '유효기간이 지나면 결제 수단으로 자동 환불돼요' }),
                    ].map((cn, i) => (
                      <li key={i} className="flex gap-2 text-[12px] text-gray-400 dark:text-gray-500 leading-snug"><span aria-hidden>·</span><span>{cn}</span></li>
                    ))}
                  </ul>
                </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 🛡️ 선결제 안내 — "이미 결제 완료" 🟢 체크 (선물 X, 추가결제 X) */}
          {voucher.status === 'unused' && !giftLocked && (
            <div className="mt-5 flex items-start gap-2 bg-gray-50 dark:bg-white/[0.04] rounded-xl px-4 py-3">
              <OkIcon className="w-4 h-4 mt-1 shrink-0 text-tone-ok" />
              <div className="text-left">
                <p className="text-[13px] font-medium text-gray-900 dark:text-white">{t('voucher.alreadyPaidTitle', { defaultValue: '이미 결제 완료된 이용권이에요' })}</p>
                <p className="text-[12px] leading-relaxed text-gray-500 dark:text-gray-400 mt-1">{t('voucher.alreadyPaidDesc', { defaultValue: '매장에서 추가 결제 없이 이 화면만 보여주세요' })}</p>
              </div>
            </div>
          )}

          {/* 🏁 액션: 공유 / 구매 취소·환불 (흑백 리디자인 화면3 — 2버튼 그리드).
              '선물하기'는 제거됨(2026-06-12): QR 링크 공유일 뿐 소유권 이전 아님 + 셀프취소 시 무효화 오해. */}
          {giftLocked && (
            <div className="mt-5 rounded-2xl bg-brand-tint px-4 py-4 text-center">
              <p className="text-[15px] font-bold text-gray-900 dark:text-white">{t('wallet.qr.giftPendingTitle', { defaultValue: '친구에게 선물 중이에요' })}</p>
              <p className="mt-1 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">{t('wallet.qr.giftPendingDesc1', { defaultValue: '친구가 받기 전까지는 이 이용권을 쓸 수 없어요.' })}<br />{t('wallet.qr.giftPendingDesc2', { defaultValue: '선물 보내기를 취소하면 다시 쓸 수 있어요.' })}</p>
              <button onClick={() => setShowGift(true)}
                className="mt-3 w-full py-3 rounded-xl bg-brand text-white text-[15px] font-bold active:scale-[0.98] transition-transform">
                {t('wallet.qr.giftLinkOrCancel', { defaultValue: '선물 링크 보기, 보내기 취소' })}
              </button>
            </div>
          )}
          {voucher.status === 'unused' && !giftLocked && (
            <>
              {/* 🎟️ 2026-06-20 현장 사용 — 가장 강조(잉크 풀폭). 매장에서 이걸 눌러 사용처리. */}
              {isStay ? (
                <a href="/my-stays" data-stay-qr-note
                  className="mt-5 block w-full py-4 rounded-2xl bg-brand text-white text-center text-[15px] font-bold active:scale-[0.98] transition-transform">
                  {t('wallet.qr.stayManage', { defaultValue: '예약 확인·취소는 내 숙소 예약에서' })}
                </a>
              ) : (
              <button
                onClick={() => setShowRedeem(true)}
                className="mt-5 w-full py-4 rounded-2xl bg-brand text-white text-[15px] font-bold active:scale-[0.98] transition-transform"
              >
                {t('voucher.useNow', { defaultValue: '현장에서 사용하기' })}
              </button>
              )}
              <div className={`mt-2 grid gap-2 ${ACTION_COLS[(canGift ? 1 : 0) + (canSelfCancel || canRequestRefund ? 1 : 0)]}`}>
                <button onClick={shareVoucher}
                  className="py-3 rounded-xl border border-rule-strong text-gray-900 dark:text-white text-[13px] font-medium flex items-center justify-center gap-2 active:scale-[0.98] transition-transform">
                  <Share2 className="w-4 h-4" /> {t('voucher.share', { defaultValue: '공유' })}
                </button>
                {canGift && (
                  <button onClick={() => setShowGift(true)}
                    className="py-3 rounded-xl border border-rule-strong text-gray-900 dark:text-white text-[13px] font-medium flex items-center justify-center gap-2 active:scale-[0.98] transition-transform">
                    <GiftBoxIcon size={16} /> {t('wallet.qr.gift', { defaultValue: '선물하기' })}
                  </button>
                )}
                {canSelfCancel && (
                  <button onClick={handleSelfCancel} disabled={cancelling}
                    className="py-3 rounded-xl border border-rule-strong text-gray-500 dark:text-gray-400 text-[13px] font-medium disabled:opacity-50 active:scale-[0.98] transition-transform">
                    {cancelling ? t('voucher.cancelling', { defaultValue: '취소 처리 중…' }) : t('voucher.cancelRefund', { defaultValue: '구매 취소·환불' })}
                  </button>
                )}
                {canRequestRefund && (
                  <button onClick={handleRefundRequest} disabled={cancelling || refundRequested}
                    className="py-3 rounded-xl border border-rule-strong text-gray-500 dark:text-gray-400 text-[13px] font-medium disabled:opacity-50 active:scale-[0.98] transition-transform">
                    {refundRequested ? t('voucher.refundRequestedShort', { defaultValue: '환불 요청 접수됨' }) : t('voucher.requestRefundShort', { defaultValue: '환불 요청' })}
                  </button>
                )}
              </div>
              {gifted && (
                <p className="text-[12px] text-gray-500 dark:text-gray-400 text-center mt-2">{t('wallet.qr.receivedGiftNote', { defaultValue: '선물 받은 이용권이에요 · 취소·환불은 고객센터로 문의해 주세요' })}</p>
              )}
              {canSelfCancel && (
                <p className="text-[12px] text-gray-400 dark:text-gray-500 text-center mt-2">
                  {t('voucher.refundWindowNote', { defaultValue: '미사용 · 결제 후 7일 이내에만 환불할 수 있어요' })}
                </p>
              )}
            </>
          )}

          {/* 🛡️ 2026-05-16: 사용한 voucher 에 후기 보너스 안내 + 🎯 2026-08-22 같은 매장 재구매 락인 */}
          {voucher.status === 'used' && (
            <>
              <ReviewBonusButton voucherCode={voucher.code} restaurantName={voucher.restaurant_name} restaurantAddress={voucher.restaurant_address} />
              <SameStoreDeals productId={voucher.product_id} />
            </>
          )}
        </div>
      </div>
      {showGift && (
        <GiftVoucherSheet voucher={voucher} onClose={() => setShowGift(false)}
          onPendingChange={(p) => { if (p !== giftPending) { setGiftPending(p); invalidateVouchers() } }} />
      )}
      {showRedeem && (
        <VoucherRedeemModal
          code={voucher.code}
          storeName={voucher.restaurant_name}
          storeAddress={voucher.restaurant_address}
          productId={voucher.product_id}
          onClose={() => setShowRedeem(false)}
          onRedeemed={() => { setVoucher(v => ({ ...v, status: 'used' })); invalidateVouchers() }}
        />
      )}
    </div>
  )
}

