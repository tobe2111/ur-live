/**
 * 💰 정산 — 매주 자동으로 들어오는 돈 (2026-10-12 대표 *"응 모두 해주고 가장 이상적으로 UI까지 짜줘"*)
 *
 * ## 무엇을 대체했나
 * 마이 › 정산("쌓인 돈 받기")은 `WithdrawSheet` 를 열었고, 그 시트는 `seller_deal_balances` 를
 * 읽어 **출금 신청**을 받았다. 그 잔액은 **코드 어디에서도 적립되지 않는다**(2026-10-12 전수 grep —
 * 유일한 `+` 쓰기는 교환권 발송 실패 롤백). 그래서 사장님은 늘 *"받을 수 있는 금액 0원"* 을 봤고,
 * 진짜 돈(주간 자동 정산)은 이 자리에서 **한 번도 보이지 않았다.**
 * 2026-07-01 대표 승인 *"자동 정산 하나로 통일"* 이 대시보드에서는 이미 이 모양이었다
 * (`AutoPayoutSection`) — 마이에만 옛 길이 남아 있었다.
 *
 * ## 신청 버튼이 없는 이유
 * 셀러 돈은 원장(`seller:N`)에 쌓이고, 매주 자동으로 집계돼(`payouts`) 어드민이 송금한다.
 * 사장님이 할 일은 **계좌를 등록해 두는 것** 하나다 — 그래서 이 시트의 유일한 행동이 그것이다.
 *
 * ## 🔴 화면이 금액을 만들지 않는다
 * 숫자는 전부 `GET /api/seller/payouts` 가 준 값이다(미지급 · 유보 · 송금 대기 · 지급 완료).
 * 유보일도 서버 값(`hold_days`)을 그대로 쓴다 — 화면이 지어내면 유보일을 바꾼 날 안내가 거짓말이 된다.
 * 실패는 0 이 아니라 "불러오지 못했다" 다(머니 표면 룰).
 */
import { PAYOUT_STATUS_LABEL, payoutTone } from '@/shared/payout-status'
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { formatNumber } from '@/utils/format'
import { formatKSTDate } from '@/utils/date'
import { currentSeatId } from '@/lib/seller-seat'
import FullPage from './FullPage'
import SalesLog from './SalesLog'
import Fold from '@/pages/owner-kit/Fold'
import SalesReport from '../my-sales/SalesReport'
import { nextUnbatchedPayoutDateKst, nextWeeklySettlementDateKst, STORE_PAYOUT_WHEN } from '@/shared/store-payout-day'
import { DEFAULT_PAYOUT_MIN_KRW, isLastThursdayOfMonth } from '@/shared/store-payout-min'
import MoneyPath, { moneyReach } from './MoneyPath'
import { useCountUp } from '../useCountUp' // 🎬 2026-11-02 시안 3차: 정산 예정 금액이 0원부터 올라간다

/** 'YYYY-MM-DD' → '11월 6일(목)' */
const formatPayDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number)
  const dow = '일월화수목금토'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${m}월 ${d}일(${dow})`
}

interface PayoutRow {
  id: number
  amount: number
  period_start: string | null
  period_end: string | null
  status: string
  sent_at: string | null
}
interface PayoutData {
  payable: number
  held?: number
  hold_days?: number
  /** 이용권은 결제 뒤 이만큼 지나야 정산에 들어간다(서버 규칙값) */
  voucher_paid_days?: number
  scheduled_total: number
  sent_total: number
  payouts: PayoutRow[]
  scope?: 'owner' | 'operator'
}

/** 정산 숫자를 한 번 읽는다 — 마이의 시트와 `/seller/settlements` 가 같은 값을 같은 모양으로 보여 준다. */
export function usePayout(sellerId: number | null) {
  const [data, setData] = useState<PayoutData | null>(null)
  const [hasBank, setHasBank] = useState<boolean | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    // 🪑 좌석이 맞을 때만 부른다 — 안 맞으면 남의 가게 정산이 뜬다.
    if (sellerId == null || currentSeatId() !== sellerId) { setFailed(true); return }
    // 열 때만 뜨는 시트 — api 는 동적으로(첫 화면 묶음과 무관, `first-screen-static-api` 시험의 반대 방향).
    import('@/lib/api')
      .then(({ default: api }) => Promise.all([
        api.get('/api/seller/payouts'),
        api.get('/api/seller/profile').catch(() => null),
      ]))
      .then(([p, prof]) => {
        if (!alive) return
        if (!p.data?.success) { setFailed(true); return }
        setData(p.data.data as PayoutData)
        const pr = prof?.data?.success ? (prof.data.data as { bank_name?: string | null; bank_account?: string | null }) : null
        setHasBank(prof ? !!(pr?.bank_name && pr?.bank_account) : null)
      })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [sellerId])
  return { data, hasBank, failed }
}

/** 위 — 다음에 들어올 돈 · 돈이 지나는 길. */
export function PayoutTop({ data, hasBank }: { data: PayoutData; hasBank: boolean | null }) {
  const payable = data?.payable ?? 0
  const held = Math.min(payable, Math.max(0, data?.held ?? 0))
  const nextRun = Math.max(0, payable - held)
  const scheduled = data?.scheduled_total ?? 0
  // 🗓️ 맨 위 한 줄 = **다음에 들어올 돈**. 이미 묶인 돈(송금 대기)이 있으면 그 목요일, 없으면 아직 모으는 돈.
  const coming = scheduled > 0 ? scheduled : nextRun
  const comingShown = useCountUp(data ? coming : undefined, { durationMs: 800 }) ?? coming
  const nextRunDate = nextUnbatchedPayoutDateKst(Date.now())
  // 1만 원이 안 되면 그 목요일에 안 나간다(그달 마지막 목요일은 예외) — 못 지킬 날짜를 적지 않는다.
  const nextRunGoes = nextRun >= DEFAULT_PAYOUT_MIN_KRW || isLastThursdayOfMonth(nextRunDate)
  const comingWhen = coming <= 0 ? '다음에 들어올 돈'
    : hasBank === false ? '계좌를 넣으면 들어와요'
    : scheduled > 0 ? `${formatPayDate(nextWeeklySettlementDateKst(Date.now()))}에 들어와요`
    : nextRunGoes ? `${formatPayDate(nextRunDate)}에 들어와요` : '1만 원이 모이면 보내 드려요'
  const sent = data?.sent_total ?? 0
  const holdDays = data?.voucher_paid_days ?? data?.hold_days ?? 0

  return (
    <div>
      <p className="text-[13px] font-medium text-gray-500 dark:text-gray-400" data-testid="payout-next-date">{comingWhen}</p>
      <p className="mt-1 text-[28px] font-bold tabular-nums leading-none text-gray-900 dark:text-white">
        {formatNumber(comingShown)}
        <span className="ml-1 text-[15px] font-bold text-gray-500 dark:text-gray-400">원</span>
      </p>
      {/* 🎬 2026-12-23 — 긴 설명 글 대신 돈이 지나가는 길. 규칙 문장은 아래 '입금 규칙' 에 접어 둔다. */}
      <MoneyPath reach={moneyReach({ held, nextRun, scheduled })} />
      {data.scope === 'operator' && (
        <p className="mt-2 text-[13px] leading-[1.6] text-gray-500 dark:text-gray-400">
          가게(사장님) 계좌로 들어가는 돈이에요. 함께 일한 뒤의 몫만 보여요.
        </p>
      )}

      {(held > 0 || sent > 0 || (scheduled > 0 && nextRun > 0)) && <dl className="mt-5 pt-4 border-t border-rule space-y-3">
        {held > 0 && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[13px] text-gray-500 dark:text-gray-400">
              기다리는 돈
              {holdDays > 0 && <span className="block text-[12px]">결제하고 {holdDays}일이 지나면 정산에 들어가요</span>}
            </dt>
            <dd className="text-[15px] font-bold tabular-nums text-gray-900 dark:text-white">{formatNumber(held)}원</dd>
          </div>
        )}
        {scheduled > 0 && nextRun > 0 && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[13px] text-gray-500 dark:text-gray-400">
              그다음에 들어올 돈
              <span className="block text-[12px]">{nextRunGoes ? `${formatPayDate(nextRunDate)} 입금 예정` : '1만 원이 모이면 보내 드려요'}</span>
            </dt>
            <dd className="text-[15px] font-bold tabular-nums text-gray-900 dark:text-white">{formatNumber(nextRun)}원</dd>
          </div>
        )}
        {sent > 0 && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[13px] text-gray-500 dark:text-gray-400">지금까지 받은 돈</dt>
            <dd className="text-[15px] font-bold tabular-nums text-gray-900 dark:text-white">{formatNumber(sent)}원</dd>
          </div>
        )}
      </dl>}

    </div>
  )
}

/** 아래 — 가끔 보는 것(전부 접힘): 입금 내역 · 판매와 사용 · 입금 규칙. */
export function PayoutMore({ data, onFixBank }: { data: PayoutData; /** 송금이 안 된 줄에서 계좌로 바로 간다 */ onFixBank?: () => void }) {
  return (
    <div className="divide-y divide-rule border-y border-rule">
      {/* 받은 돈이 아직 없으면 제목도 세우지 않는다. 송금이 안 된 줄이 있으면 펼쳐 둔다 — 접혀 있으면 계좌를 고쳐야 하는 줄 모른다. */}
      {data.payouts.length > 0 && (
        <Fold title="입금 내역" hint={`${data.payouts.length}건`} defaultOpen={data.payouts.some((p) => p.status === 'failed')} testId="payout-history">
        <ul className="divide-y divide-rule">
          {data.payouts.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-[15px] font-medium tabular-nums text-gray-900 dark:text-white">{formatNumber(p.amount)}원</p>
                <p className="mt-1 text-[12px] text-gray-500 dark:text-gray-400">
                  {p.period_start && p.period_end ? `${formatKSTDate(p.period_start)}~${formatKSTDate(p.period_end)}` : ''}
                  {p.sent_at ? ` · ${formatKSTDate(p.sent_at)} 입금` : ''}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <span className={`text-[12px] font-medium ${payoutTone(p.status)}`}>{PAYOUT_STATUS_LABEL[p.status] ?? p.status}</span>
                {p.status === 'failed' && onFixBank && (
                  <button type="button" onClick={onFixBank} className="mt-2 flex h-9 items-center rounded-full bg-brand-tint px-4 text-[13px] font-medium text-brand-text active:opacity-70">계좌 확인</button>
                )}
              </div>
            </li>
          ))}
        </ul>
        </Fold>
      )}
      <SalesLog />
      <Fold title="입금 규칙" testId="payout-rules">
        {/* 📅 매주 목요일(2026-11-03 대표 확정) · 언제 들어오는지는 실제 규칙대로(2026-12-22) — 문구 SSOT `STORE_PAYOUT_WHEN`. */}
        <p className="text-[13px] leading-[1.6] text-gray-500 dark:text-gray-400">
          {STORE_PAYOUT_WHEN}에 자동으로 보내요. 1만 원보다 적으면 다음 주로 넘기고, 그달 마지막 목요일에는 금액과 상관없이 보내요.
        </p>
      </Fold>
    </div>
  )
}

/** 정산 한 벌 — 매출 없이 정산만 보는 화면(`/seller/settlements`)이 쓴다. */
export function PayoutBody({ data, hasBank, onFixBank }: { data: PayoutData; hasBank: boolean | null; onFixBank?: () => void }) {
  return <div className="px-4 py-4"><PayoutTop data={data} hasBank={hasBank} /><div className="mt-8"><PayoutMore data={data} onFixBank={onFixBank} /></div></div>
}

/**
 * 💰 **매출과 정산** — 돈은 이 한 화면이다 (2026-12-26 대표 *"합칠 수 있는건 최대한 합쳐줘. 페이지랑 버튼 수가 많은게 중요한 건 절대 아니야"*).
 *   위에서부터 곧 들어올 돈 → 얼마나 팔았나(`SalesReport`) → 가끔 보는 것(접힘). 종전엔 '오늘 매출' 과 '정산' 이 두 줄 · 두 화면이었다.
 */
export default function PayoutSheet({ sellerId, onClose, onFixBank, onNew, onStores, under }: {
  sellerId: number
  onClose: () => void
  /** 정산 계좌가 없을 때 — 그 자리에서 연다(돌아오면 이 시트로). */
  onFixBank?: () => void
  onNew: () => void
  onStores: () => void
  under?: number
}) {
  const { data, hasBank, failed } = usePayout(sellerId)

  return (
    <FullPage
      title="매출과 정산"
      onClose={onClose}
      under={under}
      footer={hasBank === false && onFixBank ? (
        <button
          type="button"
          onClick={onFixBank}
          className="w-full h-12 rounded-xl bg-brand text-white text-[15px] font-bold active:opacity-80"
        >
          정산 계좌 등록하기
        </button>
      ) : undefined}
    >
      {!data && !failed ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="w-5 h-5 animate-spin text-gray-400" aria-hidden="true" />
        </div>
      ) : (<>
        <div className="px-5 pt-5">
          {data ? <PayoutTop data={data} hasBank={hasBank} />
            : <p className="py-3 text-[13px] text-gray-500 dark:text-gray-400">정산 정보를 불러오지 못했어요. 잠시 후 다시 열어 주세요.</p>}
        </div>
        {/* 매출이 정산보다 먼저 서지 않게 — 늦게 온 정산이 읽던 줄을 밀어낸다. */}
        <div className="mt-8" data-testid="my-analytics-sheet">
          <SalesReport onNew={onNew} onStores={onStores} after={data ? <PayoutMore data={data} onFixBank={onFixBank} /> : undefined} />
        </div>
      </>)}
    </FullPage>
  )
}
