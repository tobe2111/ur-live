import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import SegmentedTabs from '@/components/ui/segmented-tabs'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { formatNumber, formatPrice, safeNum } from '@/utils/format'
import { GB_ENGINE_ENABLED } from '@/shared/feature-flags'
import { isAgencySeatToken } from '@/shared/agency-seat-token'
import { useSellerStats, useSellerVouchers, useSellerDeletedVouchers, useSellerWithdrawable, monthRevenue, type HomeVoucher } from '@/pages/seller-page/useSellerHome'
import Fold from '@/pages/owner-kit/Fold'
import NextStep from '@/pages/owner-kit/NextStep'
import { BigNumberCard, Card, PlateLoading, PlateRow, SaleSwitch } from './ui'
import { copyStoreLink, deleteVoucher, resendStoreLink, setVoucherSale } from './voucher-actions'

const BranchCopySheet = lazy(() => import('@/pages/seller-group-buy/BranchCopySheet'))
const BrandWideToggle = lazy(() => import('@/pages/seller-group-buy/BrandWideToggle'))
const CallBookingToggle = lazy(() => import('@/pages/seller-group-buy/CallBookingToggle'))
const GroupBuyOpenPanel = lazy(() => import('@/pages/seller-group-buy/GroupBuyOpenPanel'))

/**
 * 🎟️ **이용권 관리의 몸통 — 한 벌** (2026-12-24).
 *   같은 일에 화면이 둘이었다: 마이의 '이용권'(원 · 평평한 줄 · 눌러서 자세히)과 셀러 화면의 '이용권 관리'(₩ · 테두리 표 · 펼침).
 *   고치기를 마치고 돌아오거나 에이전시가 열면 다른 모양이 떠서 다른 곳에 온 것 같았고, 예약 시간·전화 예약·지점 사용은 한쪽에만 있었다.
 *   ⇒ 목록·자세히·동작을 여기 한 벌로 두고 두 껍데기(`MyVouchersSheet` · `SellerGroupBuyPage`)가 이것을 그린다.
 *   모양은 2026-11-03 대표 확정 시안 M1·M2(`docs/design/my-seller-sheets-2026-11-03.md`).
 * 🤝 에이전시 좌석은 매장 전체 숫자를 못 본다(서버가 막는다) — 막힌 값을 0 으로 그리지 않고 판매 건수만 말한다.
 */
type Seg = 'on' | 'off' | 'ended' | 'deleted'
interface VoucherStat { product_id: number; total: number; used: number; unused: number; expired: number }
interface UseLog { total: number; success_count: number; pin_errors: number }

export default function VoucherManager({ pickedId, onPick, onOpen, onNew }: {
  /** 자세히 보고 있는 이용권. 껍데기가 갖는다 — 뒤로가기가 목록으로 돌아오게. */
  pickedId: number | null
  onPick: (id: number | null) => void
  /** 폼이 큰 화면(고치기·재발행·예약 시간)을 연다. */
  onOpen: (path: string, title: string) => void
  onNew: () => void
}) {
  const agencySeat = isAgencySeatToken(localStorage.getItem('seller_token'))
  const headers = { Authorization: `Bearer ${localStorage.getItem('seller_token')}` }
  const vouchersQ = useSellerVouchers()
  const deletedQ = useSellerDeletedVouchers()
  const statsQ = useSellerStats()
  const balanceQ = useSellerWithdrawable()
  const products = vouchersQ.data ?? []
  const ids = products.map((p) => p.id).join(',')
  const statQ = useApiQuery<Record<number, VoucherStat>>(['seller', 'gb-voucher-stats', ids], '/api/group-buy/seller-voucher-stats', {
    params: { product_ids: ids }, headers, enabled: products.length > 0 && !agencySeat,
    select: (r: unknown) => { const m: Record<number, VoucherStat> = {}; const d = r as { success?: boolean; data?: VoucherStat[] }; if (d?.success) for (const s of d.data ?? []) m[s.product_id] = s; return m },
  })
  const logQ = useApiQuery<UseLog | null>(['seller', 'gb-voucher-logs'], '/api/group-buy/voucher-logs', {
    headers, enabled: products.length > 0 && !agencySeat,
    select: (r: unknown) => (r as { data?: { summary?: UseLog } })?.data?.summary ?? null,
  })
  const [seg, setSeg] = useState<Seg>('on')
  const [busy, setBusy] = useState(false)
  const [copying, setCopying] = useState<HomeVoucher | null>(null)

  const deleted = deletedQ.data ?? []
  const buckets = useMemo(() => {
    const ended = products.filter((p) => p.group_buy_status === 'closed' || p.group_buy_status === 'achieved')
    const endedIds = new Set(ended.map((p) => p.id))
    return {
      on: products.filter((p) => p.is_active && !endedIds.has(p.id)),
      off: products.filter((p) => !p.is_active && !endedIds.has(p.id)),
      ended, deleted,
    }
  }, [products, deleted])
  const refresh = () => { void vouchersQ.refetch(); void deletedQ.refetch(); void statQ.refetch() }
  // 🔄 이용권을 고치거나 새로 올리고 돌아오면 1분 묵은 목록이 옛 값을 보였다(2026-12-24). 들어올 때마다 뒤에서 한 번 다시 읽는다.
  const stale = useRef(vouchersQ.data !== undefined)
  useEffect(() => { if (stale.current) void vouchersQ.refetch() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const picked = pickedId == null ? null : [...products, ...deleted].find((p) => p.id === pickedId) ?? null

  const totalSold = products.reduce((s, p) => s + safeNum(p.sold), 0)
  const unused = statQ.data ? Object.values(statQ.data).reduce((s, x) => s + safeNum(x.unused), 0) : null
  const month = statsQ.data ? monthRevenue(statsQ.data.daily ?? []) : null
  const log = logQ.data

  async function sale(v: HomeVoucher, next: boolean, msg: string) {
    if (busy) return
    setBusy(true)
    if (await setVoucherSale(v, next, msg)) refresh()
    setBusy(false)
  }

  return (
    <>
      {picked ? (
        <VoucherDetail
          v={picked} stat={statQ.data?.[picked.id]} busy={busy} headers={headers}
          onSale={(next) => sale(picked, next, next ? '판매를 다시 시작했어요' : '판매를 멈췄어요')}
          onRestore={() => sale(picked, true, '이용권을 다시 판매합니다')}
          onOpen={onOpen}
          onCopyBranches={() => setCopying(picked)}
          onDelete={async () => { if (await deleteVoucher(picked)) { onPick(null); refresh() } }}
        />
      ) : (
        <>
          {agencySeat ? (
            <BigNumberCard caption="우리가 맡은 이용권" value={`판매 ${formatNumber(totalSold)}건`} testId="my-vouchers-summary" />
          ) : (
            <BigNumberCard
              caption="이번 달 판매" testId="my-vouchers-summary"
              value={month == null ? '—' : formatPrice(month)}
              cells={[
                { label: '총 판매', value: `${formatNumber(totalSold)}건` },
                { label: '사용 대기', value: unused == null ? '—' : `${formatNumber(unused)}건`, hot: (unused ?? 0) > 0 },
                { label: '정산 예정', value: balanceQ.data == null ? '—' : formatPrice(balanceQ.data) },
              ]}
            />
          )}
          <div className="mx-3 mt-3">
            <SegmentedTabs<Seg>
              value={seg} onChange={setSeg} ariaLabel="이용권 상태"
              items={[
                { id: 'on', label: '판매 중', count: buckets.on.length },
                { id: 'off', label: '중지', count: buckets.off.length },
                { id: 'ended', label: '종료', count: buckets.ended.length },
                ...(buckets.deleted.length > 0 ? [{ id: 'deleted' as Seg, label: '삭제', count: buckets.deleted.length }] : []),
              ]}
            />
          </div>
          {log && log.total > 5 && log.pin_errors > log.success_count && (
            <p className="mx-3 mt-3 rounded-xl bg-tone-warn-bg px-5 py-3 text-[13px] font-medium text-tone-warn">
              최근 7일, 확인코드가 {formatNumber(log.pin_errors)}번 틀렸어요. 가게에 적어 둔 코드를 확인해 주세요.
            </p>
          )}
          {vouchersQ.isLoading ? <PlateLoading /> : products.length === 0 ? (
            <NextStep title="아직 이용권이 없어요" action={{ label: '이용권 등록', onClick: onNew }} />
          ) : buckets[seg].length === 0 ? (
            <NextStep title={seg === 'on' ? '지금 파는 이용권이 없어요' : '여기에는 이용권이 없어요'}
              action={seg === 'on' && buckets.off.length > 0 ? { label: `중지한 이용권 ${buckets.off.length}개 보기`, onClick: () => setSeg('off') } : undefined} />
          ) : (
            <Card className="px-5 py-1" testId="my-vouchers-list">
              {buckets[seg].map((v) => (
                <div key={v.id} className="flex items-center gap-3 py-3 border-b border-rule last:border-b-0">
                  <button type="button" onClick={() => onPick(v.id)} className="flex-1 min-w-0 flex items-center gap-3 text-left active:opacity-70">
                    <Thumb v={v} />
                    <span className="flex-1 min-w-0">
                      <span className={`flex items-center gap-1 text-[16px] font-semibold ${v.status === 'DELETED' ? 'text-gray-400 line-through' : 'text-gray-900 dark:text-white'}`}>
                        <span className="truncate">{v.name}</span>
                        {/* 눌러서 들어간다는 표시 — '누르면 고칠 수 있어요' 라는 글을 대신한다. */}
                        <ChevronRight size={16} className="shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
                      </span>
                      <span className="mt-1 block truncate text-[13px] text-gray-500 dark:text-gray-400 tabular-nums">
                        <PriceLine v={v} /> · {formatNumber(v.sold)}건 판매
                      </span>
                    </span>
                  </button>
                  {v.status !== 'DELETED' && (
                    <SaleSwitch on={!!v.is_active} busy={busy} label={v.is_active ? '판매 중' : '판매 중지'}
                      onChange={(next) => sale(v, next, next ? '판매를 다시 시작했어요' : '판매를 멈췄어요')} />
                  )}
                </div>
              ))}
            </Card>
          )}
        </>
      )}
      {copying && (
        <Suspense fallback={null}>
          <BranchCopySheet productId={copying.id} productName={copying.name} onClose={() => setCopying(null)} />
        </Suspense>
      )}
    </>
  )
}

function Thumb({ v, size = 56 }: { v: HomeVoucher; size?: number }) {
  return (
    <span className="shrink-0 overflow-hidden rounded-xl bg-wash" style={{ width: size, height: size }}>
      {v.image_url && (
        <img src={cfImage(v.image_url, { width: 160 })} alt="" loading="lazy" width={size} height={size}
          className="h-full w-full object-cover" style={{ transition: 'filter .3s', filter: v.is_active ? undefined : 'grayscale(1)' }}
          onError={(e) => cfImageOnError(e.currentTarget, v.image_url)} />
      )}
    </span>
  )
}

function PriceLine({ v }: { v: HomeVoucher }) {
  const orig = safeNum(v.original_price), price = safeNum(v.price)
  const pct = orig > price && orig > 0 ? Math.round((1 - price / orig) * 100) : 0
  return <>{pct > 0 && <b className="font-bold text-sale">{pct}% </b>}<b className="font-medium text-gray-900 dark:text-white">{formatPrice(price)}</b></>
}

/** M2 — 한 줄 눌렀을 때. 위에서부터 [파는 것] · [예약과 쓰는 곳] · [가끔 하는 일] · [삭제]. */
export function VoucherDetail({ v, stat, busy, headers, onSale, onRestore, onOpen, onCopyBranches, onDelete }: {
  v: HomeVoucher; stat?: VoucherStat; busy: boolean; headers: Record<string, string>
  onSale: (next: boolean) => void; onRestore: () => void; onOpen: (path: string, title: string) => void; onCopyBranches: () => void; onDelete: () => void
}) {
  const orig = safeNum(v.original_price)
  // 🏨 숙소는 재발행·지점 복사가 객실·달력을 못 옮긴다(빈 숙소가 생긴다) — 대신 예약 현황(2026-11-03).
  const isStay = v.category === 'stay_voucher'
  const goEdit = () => onOpen(`/seller/products/${v.id}/edit`, '이용권 고치기')
  const head = (state: string) => (
    <Card className="px-5 py-4 flex items-center gap-3">
      <Thumb v={v} size={64} />
      <div className="flex-1 min-w-0">
        <p className="text-[16px] font-semibold text-gray-900 dark:text-white line-clamp-2">{v.name}</p>
        <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400 tabular-nums">{state}</p>
      </div>
    </Card>
  )
  if (v.status === 'DELETED') {
    return (
      <div data-testid="my-voucher-detail">
        {head('삭제됨 · 새 판매만 멈췄어요')}
        <Card className="px-5 py-1"><PlateRow label="다시 판매하기" onClick={onRestore} /></Card>
      </div>
    )
  }
  return (
    <div data-testid="my-voucher-detail">
      {head(`${v.is_active ? '판매 중' : '판매 중지'} · ${formatNumber(v.sold)}건 판매`)}
      <Card className="px-5 py-1">
        <PlateRow label="판매" right={<SaleSwitch on={!!v.is_active} busy={busy} label={v.is_active ? '판매 중' : '판매 중지'} onChange={onSale} />} />
        <PlateRow label="가격" value={orig > safeNum(v.price) ? `${formatPrice(orig)} → ${formatPrice(v.price)}` : formatPrice(v.price)} onClick={goEdit} />
        <PlateRow label="수량·사용 기간·사진·설명" onClick={goEdit} />
        {stat && <PlateRow label="사용" value={`${formatNumber(stat.used)} / ${formatNumber(stat.total)}장${stat.expired > 0 ? ` · 만료 ${formatNumber(stat.expired)}` : ''}`} />}
      </Card>
      <Card className="px-5 py-1">
        {isStay
          ? <PlateRow label="예약 현황" onClick={() => onOpen('/seller/bookings?tab=stay', '예약 현황')} />
          : <PlateRow label="예약 시간" onClick={() => onOpen(`/seller/products/${v.id}/booking-slots`, '예약 시간')} />}
        <Suspense fallback={null}>
          {!isStay && <CallBookingToggle productId={v.id} />}
          <BrandWideToggle productId={v.id} />
        </Suspense>
      </Card>
      {GB_ENGINE_ENABLED && (
        <Suspense fallback={null}>
          <GroupBuyOpenPanel productId={v.id} listPrice={safeNum(v.price)} category={v.category || 'meal_voucher'} headers={headers} />
        </Suspense>
      )}
      <Card className="px-5 py-1">
        {!isStay && <PlateRow label="같은 내용으로 재발행" onClick={() => onOpen(`/seller/meal-voucher/new?copyFrom=${v.id}`, '같은 내용으로 재발행')} />}
        {!isStay && <PlateRow label="다른 지점에 복사" onClick={onCopyBranches} />}
        <PlateRow label="다녀온 사람들의 영상·블로그" onClick={() => onOpen(`/seller/group-buy/${v.id}/content`, '다녀온 사람들')} />
        {/* 🔗 로그인 없이 이 이용권의 판매·사용을 보는 링크. 낱개로 늘어놓으니 '사장님 링크·새 링크' 가 무엇인지 알 수 없어 한 묶음으로. */}
        <Fold title="판매 현황 링크" hint="로그인 없이 보기" testId="voucher-status-link">
          <div className="pl-5">
          <PlateRow label="링크 복사" onClick={() => copyStoreLink(v)} />
          {v.restaurant_phone
            ? <PlateRow label="알림톡으로 보내기" onClick={() => { void resendStoreLink(v) }} />
            : <PlateRow label="가게 연락처" value="등록하기" onClick={goEdit} />}
          {v.restaurant_phone && <PlateRow label="새 링크로 바꿔 보내기" onClick={() => { void resendStoreLink(v, true) }} />}
          </div>
        </Fold>
      </Card>
      <Card className="px-5 py-1"><PlateRow label="이용권 삭제" danger onClick={onDelete} /></Card>
    </div>
  )
}
