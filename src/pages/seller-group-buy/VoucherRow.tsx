/**
 * 🎟️ 이용권 한 줄 — M4 시안 (2026-09-14). [사진 · 이름/가격 · N건·매출 · 판매 스위치 · 펼침].
 *   폰은 행, PC(md+)는 같은 부품이 표의 한 줄로 늘어난다(열: 이용권 · 가격 · 판매 · 매출 · 판매중 · 편집).
 *   편집은 행에 하나(조건 없음). 펼치면 나머지 일이 나온다 — 재발행 · 삭제 · 사장님 링크 복사 · 알림톡 · 바우처 사용 현황.
 *   스위치는 `PUT /api/seller/products/:id { is_active, status }` — 상품 관리 화면과 같은 계약
 *   (서버 허용 status 는 ACTIVE/HIDDEN — 'PAUSED' 는 400, 2026-07-02 실측).
 */
import { lazy, Suspense, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import { AlertCircle, CalendarDays, ChevronDown, Copy, CopyPlus, Pencil, Play, RefreshCw, RotateCcw, Send, Trash2 } from 'lucide-react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { formatNumber, formatWon, safeNum } from '@/utils/format'
import { GB_ENGINE_ENABLED } from '@/shared/feature-flags'
import type { HomeVoucher } from '../seller-page/useSellerHome'
import GroupBuyOpenPanel from './GroupBuyOpenPanel'
import BrandWideToggle from './BrandWideToggle'
import CallBookingToggle from './CallBookingToggle'
import { copyText } from '@/lib/copy-text'
// 🏬 2026-10-17 프랜차이즈 — 지점이 둘 이상일 때만 쓰는 시트라 눌렀을 때 받는다.
const BranchCopySheet = lazy(() => import('./BranchCopySheet'))

export interface VoucherStat { product_id: number; total: number; used: number; unused: number; expired: number }

interface Props {
  v: HomeVoucher
  stat?: VoucherStat
  commissionRate: number
  onChanged: () => void
}

const GHOST = 'inline-flex items-center gap-1 rounded-lg border border-rule bg-white px-3 py-2 text-[12px] font-bold text-gray-700 hover:bg-gray-50'

export default function VoucherRow({ v, stat, commissionRate, onChanged }: Props) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copying, setCopying] = useState(false)
  const headers = { Authorization: `Bearer ${localStorage.getItem('seller_token')}` }

  const gross = safeNum(v.price) * safeNum(v.sold)
  const net = gross - Math.round(gross * safeNum(commissionRate))
  const discounted = v.original_price != null && v.original_price > v.price

  /**
   * 판매 상태를 바꾼다. **복구도 같은 호출**이다 — 삭제는 soft delete(`status='DELETED', is_active=0`)라
   * 되돌리기는 `{ is_active: true, status: 'ACTIVE' }` 를 쓰는 것으로 끝난다. 서버에 새 경로를 안 만든다.
   */
  async function setSale(next: boolean, okMsg: string) {
    if (busy) return
    setBusy(true)
    try {
      const r = await api.put(`/api/seller/products/${v.id}`, { is_active: next, status: next ? 'ACTIVE' : 'HIDDEN' }, { headers })
      if (r.data?.success) { toast.success(okMsg); onChanged() }
      else toast.error(r.data?.error || t('seller.productStatusChangeFailed'))
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || t('seller.productStatusChangeFailed'))
    } finally { setBusy(false) }
  }
  const toggleActive = (next: boolean) => setSale(next, t('seller.productStatusChanged'))

  // ✏️ 수정 진입점은 **하나**이고 조건이 없다. 종전(#1430 이전)엔 '연락처 미등록' 배너 안에만 있어
  //   연락처가 등록된 매장은 수정 화면에 닿을 방법이 없었다(라이브의 유일한 실제 매장이 그 경우였다).
  // 🏨 2026-11-03 숙소 통일 A: 숙소는 객실·요금·달력이 따로 있어 일반 수정 화면으로는 못 고친다 — 숙소 편집으로.
  const isStay = v.category === 'stay_voucher'
  const goEdit = () => navigate(`/seller/products/${v.id}/edit`) // 🏨 2026-11-03 숙소도 같은 수정 화면(아래 '숙소 관리'에 객실·달력)

  // 🗑️ 2026-09-14 (#1430 대표 "이용권 관리 맡아서 해줘" — M4 행으로 이식): 삭제. 서버는 2026-05-15 부터
  //   준비돼 있었는데 버튼이 없어 셀러가 자기 이용권을 내릴 방법이 화면에 없었다. 서버가 소유권(`AND seller_id = ?`)과
  //   진행 중 공구(참여자 1명 이상이면 409)를 막으므로 여기서는 확인만 받는다. soft delete 라 발급된 이용권은 살아 있다.
  async function deleteVoucher() {
    if (!(await confirmDialog(t('seller.vouchers.deleteConfirm', { defaultValue: "'{{name}}' 이용권을 삭제할까요?\n이미 발급된 이용권은 그대로 사용할 수 있고, 새 판매만 중단됩니다.", name: v.name })))) return
    try {
      const res = await api.delete(`/api/seller/products/${v.id}`, { headers })
      if (res.data?.success) {
        toast.success(t('seller.groupBuy.deleted', { defaultValue: '이용권이 삭제되었습니다' }))
        onChanged()
      } else {
        toast.error(res.data?.error || t('seller.vouchers.deleteFailed', { defaultValue: '삭제 실패' }))
      }
    } catch (err: unknown) {
      // 409(진행 중 공구)는 서버가 쓴 이유를 그대로 보여준다 — "삭제 실패" 만으로는 할 수 있는 게 없다.
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || t('seller.vouchers.deleteFailed', { defaultValue: '삭제 실패' }))
    }
  }

  // 🛡️ 2026-04-27: 사장님께 알림톡 재발송 (Magic Link)
  async function resendStoreLink(rotate: boolean) {
    try {
      const res = await api.post(`/api/seller/products/${v.id}/resend-store-link`, { rotate }, { headers })
      if (res.data.success) {
        toast.success(rotate ? t('seller.groupBuy.linkRotated', { defaultValue: '새 링크로 재발송되었습니다 (이전 링크 만료)' }) : t('seller.groupBuy.alimtalkSent', { defaultValue: '사장님께 알림톡이 발송되었습니다' }))
        onChanged()
      } else toast.error(res.data.error || '발송 실패')
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || '발송 실패')
    }
  }
  function copyStoreLink() {
    const url = v.store_owner_token
      ? `${window.location.origin}/store/stats/${v.id}?t=${v.store_owner_token}`
      : `${window.location.origin}/store/stats/${v.id}`
    copyText(url).then(() => toast.success(t('seller.groupBuy.linkCopied')), () => toast.error(t('common.copyFailed', { defaultValue: '복사하지 못했어요' })))
  }

  // 🗑️ 2026-09-15: 삭제된 이용권은 **복구 하나만** 할 수 있다. 판매 스위치·편집·펼침(재발행·알림톡·삭제)은
  //   내려간 상품에 아무 의미가 없어 안 그린다 — 대신 복구를 조건 없이 놓는다(진입점이 하나여야 안 죽는다).
  if (v.status === 'DELETED') {
    return (
      <div className="flex items-center gap-3 border-b border-rule px-3 py-3 last:border-b-0 md:px-5">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-brand-tint opacity-60">
          {v.image_url && (
            <img src={cfImage(v.image_url, { width: 160 })} alt="" loading="lazy" className="h-full w-full object-cover"
              onError={(e) => cfImageOnError(e.currentTarget, v.image_url)} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-extrabold text-gray-400 line-through">{v.name}</p>
          <p className="mt-0.5 text-[12.5px] text-gray-500">
            {t('seller.vouchers.deletedNote', { defaultValue: '새 판매만 멈췄어요. 이미 발급된 이용권은 그대로 쓸 수 있습니다.' })}
          </p>
        </div>
        <button type="button" disabled={busy} onClick={() => setSale(true, t('seller.vouchers.restored', { defaultValue: '이용권을 다시 판매합니다' }))}
          className={`${GHOST} shrink-0 disabled:opacity-60`}>
          <RotateCcw size={13} /> {t('seller.vouchers.restore', { defaultValue: '복구' })}
        </button>
      </div>
    )
  }

  return (
    <div className="border-b border-rule last:border-b-0">
      <div className={`flex items-center gap-3 px-3 py-3 md:grid md:grid-cols-[56px_minmax(0,1.6fr)_1fr_.7fr_1fr_60px_90px] md:gap-4 md:px-5 transition-opacity duration-300 ${v.is_active ? '' : 'opacity-70'}`}>
        {/* 🎬 2026-11-02 시안 4차 "판매 켜기/끄기": 끄면 줄이 흐려지고 사진이 회색이 된다(켜면 되돌아온다). */}
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-brand-tint">
          {v.image_url && (
            <img src={cfImage(v.image_url, { width: 160 })} alt="" loading="lazy" className="h-full w-full object-cover" style={{ transition: 'filter .3s', filter: v.is_active ? undefined : 'grayscale(1)' }}
              onError={(e) => cfImageOnError(e.currentTarget, v.image_url)} />
          )}
        </div>
        <button type="button" onClick={() => setOpen((o) => !o)} className="min-w-0 flex-1 text-left">
          <p className="truncate text-[15px] font-extrabold text-gray-900">{v.name}</p>
          <p className="mt-0.5 truncate text-[12.5px] text-gray-500 md:hidden">
            {discounted && <s className="mr-1 text-gray-400">{formatWon(v.original_price)}</s>}{formatWon(v.price)}
          </p>
          <p className="mt-0.5 text-[13px] text-gray-700 md:hidden">
            {t('seller.home.soldCount', { defaultValue: '{{count}}건', count: v.sold })} · <em className="not-italic font-extrabold text-brand-text">{formatWon(gross)}</em>
          </p>
          {v.restaurant_name && <p className="hidden truncate text-[12px] text-gray-400 md:block">{v.restaurant_name}</p>}
        </button>
        <p className="hidden text-[13px] text-gray-500 md:block">
          {discounted && <s className="mr-1 text-gray-400">{formatWon(v.original_price)}</s>}{formatWon(v.price)}
        </p>
        <p className="hidden text-[13px] font-semibold text-gray-900 md:block">{formatNumber(v.sold)}</p>
        <p className="hidden text-[13px] font-extrabold text-brand-text md:block">{formatWon(gross)}</p>
        {/* 판매 스위치 — 켜짐 = 브랜드 면, 꺼짐 = 회색. 이 줄에서 색이 있는 자리는 여기와 매출 숫자뿐이다. */}
        <button
          type="button" role="switch" aria-checked={v.is_active} disabled={busy}
          aria-label={v.is_active ? t('seller.vouchers.onSale', { defaultValue: '판매 중' }) : t('seller.vouchers.paused', { defaultValue: '판매 중지' })}
          onClick={() => toggleActive(!v.is_active)}
          className={`relative h-[26px] w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${v.is_active ? 'bg-brand' : 'bg-gray-300'}`}
        >
          <span className="absolute top-[3px] left-[3px] h-5 w-5 rounded-full bg-white" style={{ transition: 'transform .3s cubic-bezier(.3,1.4,.5,1)', transform: v.is_active ? 'translateX(18px)' : undefined }} />
        </button>
        {/* 편집은 행에 하나 — 폰은 아이콘만, PC 는 라벨까지. 펼침 안에 또 두지 않는다(진입점이 둘이면 한쪽이 조용히 죽는다). */}
        <button type="button" onClick={goEdit} aria-label={t('seller.vouchers.edit', { defaultValue: '편집' })} className={`${GHOST} px-2 md:px-3`}>
          <Pencil size={13} /> <span className="hidden md:inline">{t('seller.vouchers.edit', { defaultValue: '편집' })}</span>
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={t('seller.vouchers.more', { defaultValue: '더 보기' })} className="shrink-0 p-1 text-gray-400 md:hidden">
          <ChevronDown size={18} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && (
        <div className="space-y-3 bg-gray-50 px-4 py-3 md:px-5">
          <div className="grid grid-cols-2 gap-3 text-[12px]">
            <div>
              <p className="text-gray-500">{t('seller.vouchers.expectedNet', { defaultValue: '예상 정산액' })}</p>
              <p className="mt-0.5 text-[14px] font-extrabold text-gray-900">{formatWon(net)}</p>
              <p className="text-[11px] text-gray-400">{t('seller.vouchers.feeNote', { defaultValue: '수수료 {{pct}}% 차감', pct: (safeNum(commissionRate) * 100).toFixed(1) })}</p>
            </div>
            <div>
              <p className="text-gray-500">{t('seller.vouchers.usage', { defaultValue: '바우처 사용' })}</p>
              <p className="mt-0.5 text-[14px] font-extrabold text-gray-900">{stat ? `${formatNumber(stat.used)} / ${formatNumber(stat.total)}` : '0 / 0'}</p>
              {stat && stat.expired > 0 && <p className="text-[11px] text-tone-warn">{t('seller.vouchers.expired', { defaultValue: '만료 {{count}}', count: stat.expired })}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {/* 🧭 2026-06-10 (재방문 루프 갭): 1탭 복사 재발행 */}
            {/* 🏨 숙소는 재발행·지점 복사가 객실·달력을 못 옮긴다(빈 숙소가 생긴다) — 대신 예약 현황. */}
            {isStay ? (
              <button type="button" onClick={() => navigate('/seller/bookings?tab=stay')} className={GHOST}><CalendarDays size={13} /> {t('seller.vouchers.stayBookings', { defaultValue: '예약 현황' })}</button>
            ) : (<>
            <button type="button" onClick={() => navigate(`/seller/meal-voucher/new?copyFrom=${v.id}`)} className={GHOST}><RefreshCw size={13} /> {t('seller.groupBuy.reissue', { defaultValue: '같은 내용으로 재발행' })}</button>
            <button type="button" onClick={() => setCopying(true)} className={GHOST}><CopyPlus size={13} /> {t('seller.vouchers.copyToBranches', { defaultValue: '다른 지점에 복사' })}</button>
            <button type="button" onClick={() => navigate(`/seller/group-buy/${v.id}/content`)} className={GHOST}><Play size={13} /> {t('seller.creatorContent.entry', { defaultValue: '다녀온 사람들(영상·블로그)' })}</button>
            {/* 🗓️ 2026-11-03 시간 예약 — 설정 화면은 5월부터 있었는데 들어가는 길이 0이었다. */}
            <button type="button" onClick={() => navigate(`/seller/products/${v.id}/booking-slots`)} className={GHOST}><CalendarDays size={13} /> {t('seller.vouchers.bookingSlots', { defaultValue: '예약 시간' })}</button>
            </>)}
            <button type="button" onClick={() => deleteVoucher()} className={`${GHOST} text-tone-bad`}><Trash2 size={13} /> {t('common.delete', { defaultValue: '삭제' })}</button>
            <button type="button" onClick={copyStoreLink} className={GHOST}><Copy size={13} /> {t('seller.vouchers.copyStoreLink', { defaultValue: '사장님 링크 복사' })}</button>
            {v.restaurant_phone ? (
              <>
                <button type="button" onClick={() => resendStoreLink(false)} className={GHOST}><Send size={13} /> {t('seller.vouchers.sendAlimtalk', { defaultValue: '사장님께 알림톡' })}</button>
                <button type="button" title={t('seller.vouchers.rotateLink', { defaultValue: '새 링크 발급 (이전 링크 무효화)' })} onClick={async () => { if (await confirmDialog(t('seller.vouchers.rotateConfirm', { defaultValue: '이전 링크가 만료되고 새 링크가 발송됩니다. 진행하시겠습니까?' }))) resendStoreLink(true) }} className={GHOST}><RefreshCw size={13} /></button>
              </>
            ) : (
              <button type="button" onClick={goEdit} className={`${GHOST} text-tone-warn`}>
                <AlertCircle size={13} /> {t('seller.vouchers.noContact', { defaultValue: '식당 연락처 미등록 — 등록하기' })}
              </button>
            )}
          </div>
          {/* 🏷️ 2026-10-18 같은 주인 지점에서도 사용 — 브랜드가 없거나 주인이 아니면 아무것도 안 그린다 */}
          <BrandWideToggle productId={v.id} />
          {/* 📞 2026-11-23 방문 전 전화 예약 — 숙소는 날짜·객실 예약이 따로 있어 묻지 않는다 */}
          {!isStay && <CallBookingToggle productId={v.id} />}
          {/* 🎟️ 2026-07-06 (§2-A 방향 A): 매장이 공구 열기 — GB_ENGINE_ENABLED 게이트(기본 OFF). 숨기는 것과 없애는 것은 다르다. */}
          {GB_ENGINE_ENABLED && (
            <GroupBuyOpenPanel productId={v.id} listPrice={safeNum(v.price)} category={v.category || 'meal_voucher'} headers={headers} />
          )}
        </div>
      )}
      {copying && (
        <Suspense fallback={null}>
          <BranchCopySheet productId={v.id} productName={v.name} onClose={() => setCopying(false)} />
        </Suspense>
      )}
    </div>
  )
}
