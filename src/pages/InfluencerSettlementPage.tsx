/**
 * 🛡️ 2026-05-16: 매장 소개 정산 페이지 (/influencer/settlement).
 *
 * 본인 잔액 + 사업자번호/계좌 등록 + 최근 attribution 내역.
 * 일반 user 로그인 필요 (referral 받은 사람 = 일반 user).
 *
 * 🧾 2026-10-13 (대표 *"인플루언서 정산이랑 페이지 UI 개선해야겠어 … 전체적으로 이상적이질 못해"*):
 *   종전 화면은 위에서부터 [이모지 타일 셋 · 앰버 순위 상자 · 노랑/파랑/초록 잔액 세 칸 · 입력칸 여섯 개 …]
 *   였다. 매번 보러 오는 것(얼마를 언제 받나)이 입력 폼 아래로 밀려 있었고, 제목엔 쓰지 않기로 한
 *   이름이 박혀 있었고, 뒤로 가는 길이 없었고, 문의는 `prompt()` 세 번이었다.
 *   ⇒ ① 맨 위 = 받을 돈 하나(28px) ② 정산 정보는 **요약 줄 → 시트**(처음 한 번 채우는 폼이다)
 *     ③ 나머지는 마이와 같은 목록 문법(`list-grammar`) ④ 문의는 시트.
 *
 * 🧹 2026-12-22 (대표 *"인플루언서 화면도 정리해줘. 전체적으로 전수조사하듯 봐줘"*): 소개비로 버는 사람의 화면은 **여기 하나**다.
 *   따로 있던 `/influencer/dashboard`(끝난 추천 적립을 약속) · `/my-commissions`(같은 협업을 한 번 더)는 이리로 온다.
 *   🧭 2026-12-23: 이름이 화면마다 달랐다(매장 소개 정산 · 소개 콘솔 · 추천 수익). **소개비** 하나로 부르고, 옛 두 화면(`/creator` · `/user/affiliate`)도 이리로 온다.
 *   순서는 자주 보는 것부터 — 받을 돈 → 협업 매장(링크·판매) → 최근 소개비 → 받는 곳 → 더 보기.
 */

import { useCallback, useEffect, useState } from 'react'
import { WalletIcon, MedalIcon, ChartIcon, MessageIcon, ReceiptIcon, TicketStubIcon, PeopleIcon } from '@/components/icons/urdeal-icons'
import BrandLoader from '@/components/brand/BrandLoader'
import { ListLoadError } from '@/components/ui/list-load-error'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import SEO from '@/components/SEO'
import { SectionTitle, ListPlate, ListRow } from './user-profile/list-grammar'
import SettleInfoSheet, { TAX_LABEL, type SettleForm } from './influencer-settlement/SettleInfoSheet'
import DisputeSheet from './influencer-settlement/DisputeSheet'
import TaxIdSheet from './influencer-settlement/TaxIdSheet'
import OverseasPayeeSheet, { type OverseasStatus } from './influencer-settlement/OverseasPayeeSheet'
import DealsAndCodesSection from './influencer-settlement/DealsAndCodesSection'
import MyLinkSales from './influencer-settlement/MyLinkSales'
import PublicProfileSheet, { type PublicProfile, type ProfileOptions } from './influencer-settlement/PublicProfileSheet'
import { formatKSTDate } from '@/utils/date'
import { formatPrice } from '@/utils/format'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import StatusPill, { type StatusTone } from '@/components/ui/status-pill'
import { nextCommissionPayoutDate, resolveCommissionPayoutDay, commissionPayoutDayLabel } from '@/shared/commission-payout-day'

interface Balance {
  pending_amount: number
  available_amount: number
  total_paid_out: number
  business_number: string | null
  tax_type: 'business_income' | 'other_income' | 'unreported' | null
  bank_name: string | null
  bank_account: string | null
  account_holder: string | null
  payout_method: 'cash' | 'deal' | null
  ranking_public?: number | null
}

interface Attribution {
  id: number
  order_id: number
  product_id: number
  seller_id: number
  product_name?: string | null
  seller_name?: string | null
  commission_amount: number
  status: 'pending' | 'available' | 'paid' | 'clawed_back'
  created_at: string
  available_at: string | null
  paid_at: string | null
}

/**
 * 🏅 이번 달 순위 — 목록의 한 줄로(종전엔 앰버 상자 + 트로피 이모지 둘). 값이 없으면 줄을 안 그린다.
 */
function useMyRank() {
  const [rank, setRank] = useState<{ national_rank: number | null; national_total_participants: number; my_commission: number } | null>(null)
  useEffect(() => {
    api.get('/api/influencer-settlement/my-rank')
      .then(r => { if (r.data?.success) setRank(r.data.data) })
      .catch(() => { /* 순위는 부가 정보 — 실패해도 화면은 그대로 */ })
  }, [])
  return rank
}

/**
 * 🔒 2026-09-16 — pending 라벨이 **보류 이유를 정확히** 말하게 한다.
 *
 * 종전엔 무조건 "환불기간 (대기)" 였다. 사용 확인 게이트가 켜지면 그 말이 거짓이 된다 —
 * 환불창은 진작 지났는데 **이용권이 아직 안 쓰여서** 묶여 있는 것이기 때문이다. 이유를
 * 틀리게 적으면 소개자는 고장으로 읽는다. 게이트 상태(`requires_voucher_use`)를 받아 고른다.
 */
const statusLabel = (status: string, useGate: boolean): { label: string; tone: StatusTone } => (({
  pending: { label: useGate ? '사용 대기' : '환불기간', tone: 'warn' },
  available: { label: '송금 대기', tone: 'info' },
  paid: { label: '송금 완료', tone: 'ok' },
  clawed_back: { label: '환불로 취소', tone: 'bad' },
} as Record<string, { label: string; tone: StatusTone }>)[status] ?? { label: '확인 중', tone: 'neutral' })

/** 화면에 먼저 보이는 최근 소개비 수 — 나머지는 '더 보기'. */
const RECENT_FIRST = 5
const rowIco = (I: typeof WalletIcon) => <I className="w-[18px] h-[18px]" aria-hidden="true" />

export default function InfluencerSettlementPage() {
  const rank = useMyRank()
  const [sheet, setSheet] = useState<null | 'info' | 'dispute' | 'taxid' | 'overseas' | 'profile'>(null)
  const [profile, setProfile] = useState<{ data: PublicProfile; options: ProfileOptions } | null>(null)
  const [allRecent, setAllRecent] = useState(false)
  // 📏 2026-12-23 라이브 실측 밀림 0.052 — 네 걸음 그림이 늦게 와 아래 줄을 밀었다. 협업 목록이 정해진 뒤에 아래를 그린다.
  const [dealsReady, setDealsReady] = useState(false)
  const onDealsReady = useCallback(() => setDealsReady(true), [])
  const [failed, setFailed] = useState(false)
  const [overseas, setOverseas] = useState<OverseasStatus | null>(null) // 🌍 2026-11-26 해외 거주면 국내 계좌·주민번호 대신
  const [taxIdMasked, setTaxIdMasked] = useState<string | null>(null) // 🪪 2026-11-25 간이지급명세서용 — 등록돼 있으면 앞 7자리
  const [balance, setBalance] = useState<Balance | null>(null)
  // 📅 2026-11-03 대표 *"인플루언서 정산은 월 1회 정해진 날로 묶자"* — 기본 10일(서버 값 우선).
  const [payoutDay, setPayoutDay] = useState(resolveCommissionPayoutDay(undefined))
  const [recent, setRecent] = useState<Attribution[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  /** 현금으로 받을 때의 최소 송금액(서버 설정) — 딜로 받으면 적용되지 않는다. */
  const [payoutMin, setPayoutMin] = useState(0)
  /** 사용 확인 게이트가 켜져 있는가 — 보류 문구를 고르는 데만 쓴다. */
  const [useGate, setUseGate] = useState(false)
  /** 딜로 받을 때의 보너스 %(설정값) — 0 이면 화면에 '+N%' 를 적지 않는다. */
  const [dealBonusPct, setDealBonusPct] = useState(0)
  const [form, setForm] = useState<SettleForm>({
    business_number: '',
    tax_type: 'business_income',
    bank_name: '',
    bank_account: '',
    account_holder: '',
    payout_method: 'cash',
    ranking_public: true,
  })

  useEffect(() => {
    load()
  }, [])

  function load() {
    setLoading(true)
    api.get('/api/influencer-settlement/overseas')
      .then((r) => { if (r.data?.success) setOverseas(r.data.data as OverseasStatus) })
      .catch(() => { /* 못 받으면 해외 줄은 '해외에 살면 등록' 으로 둔다 */ })
    api.get('/api/influencer-settlement/tax-id')
      .then((r) => { if (r.data?.success && r.data.data?.registered) setTaxIdMasked(String(r.data.data.masked || '등록됨')) })
      .catch(() => { /* 못 받으면 '세금 신고에 필요' 로 둔다 */ })
    api.get('/api/influencer-profile/me')
      .then((r) => { if (r.data?.success) setProfile({ data: r.data.data as PublicProfile, options: r.data.options || { categories: [], regions: [] } }) })
      .catch(() => { /* 못 받으면 프로필 줄만 빠진다 */ })
    api.get('/api/influencer-settlement/me')
      .then((r) => {
        if (r.data?.success) {
          const b = r.data.data.balance as Balance
          setBalance(b)
          setRecent(r.data.data.recent || [])
          setPayoutMin(Math.max(0, Number(r.data.data.payout_min) || 0))
          setFailed(false)
          setUseGate(!!r.data.data.requires_voucher_use)
          setDealBonusPct(Math.max(0, Number(r.data.data.deal_bonus_pct) || 0))
          setPayoutDay(resolveCommissionPayoutDay(r.data.data.payout_day))
          setForm({
            business_number: b.business_number || '',
            tax_type: b.tax_type === 'other_income' ? 'other_income' : 'business_income', // 🧾 2026-11-25 지급 경로와 같은 판정 — 기타소득을 고른 사람만 8.8%, 나머지는 3.3%
            bank_name: b.bank_name || '',
            bank_account: b.bank_account || '',
            account_holder: b.account_holder || '',
            payout_method: (b.payout_method as 'cash' | 'deal') || 'cash',
            ranking_public: b.ranking_public !== 0,
          })
        }
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false))
  }

  async function save() {
    setSaving(true)
    try {
      const res = await api.put('/api/influencer-settlement/me', form)
      if (res.data?.success) {
        toast.success('저장했어요')
        setSheet(null)
        load()
      } else {
        toast.error(res.data?.error || '저장 실패')
      }
    } catch (err) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || '저장 실패')
    } finally { setSaving(false) }
  }

  // 🩸 2026-11-25 — 훅은 조기 반환보다 **위**에 둔다(아래에 두면 그림마다 훅 개수가 달라 화면이 통째로 떨어진다).
  if (loading) return <BrandLoader fullScreen />  // 🎯 2026-07-18 로딩 단일화

  const available = balance?.available_amount ?? 0
  const isDeal = balance?.payout_method === 'deal'
  const acct = balance?.bank_account ? `${balance.bank_name || ''} ··${balance.bank_account.replace(/\D/g, '').slice(-4)}`.trim() : ''
  const payable = isDeal || !!acct || !!overseas?.registered
  const payoutHint = isDeal ? (dealBonusPct > 0 ? `딜 +${dealBonusPct}%` : '딜') : acct || (overseas?.registered ? '해외 송금' : '계좌 등록 필요')
  const short = !isDeal && available > 0 && available < payoutMin ? payoutMin - available : 0
  const shown = allRecent ? recent : recent.slice(0, RECENT_FIRST)

  return (
    <div className={`${SUB_PAGE_CLS} pb-20`}>
      <SEO title="소개비 - 유어딜" description="소개비 잔액, 송금 내역, 받을 계좌를 관리해요" url="/influencer/settlement" />
      <SubPageHeader title="소개비" fallback="/u/me/manage" />

      {failed && !balance ? (
        <ListLoadError className="px-5 py-20" onRetry={load} />
      ) : (
      <main className="ur-content-narrow mx-auto pt-4">
        {/* 받을 돈 — 이 화면의 주인공은 숫자 하나다. */}
        <section className="px-4">
          <p className="text-[13px] text-gray-500 dark:text-gray-400">받을 소개비</p>
          <p className="mt-1 text-[28px] font-bold tracking-[-0.02em] tabular-nums text-gray-900 dark:text-white">{formatPrice(balance?.available_amount)}</p>
          <p className="mt-2 text-[13px] text-gray-500 dark:text-gray-400" data-testid="settle-next-payout">
            {short > 0
              ? `현금은 ${formatPrice(payoutMin)}부터 보내요. ${formatPrice(short)} 더 모이면 돼요`
              : `${commissionPayoutDayLabel(payoutDay)} 지급 · 다음 ${nextCommissionPayoutDate(Date.now(), payoutDay).slice(5).replace('-', '.')}`}
          </p>
          {available > 0 && !payable && (
            <button type="button" onClick={() => setSheet('info')} className="mt-3 h-11 w-full rounded-xl bg-brand text-[15px] font-medium text-white">받을 계좌 등록하기</button>
          )}
          {((balance?.pending_amount ?? 0) > 0 || (balance?.total_paid_out ?? 0) > 0) && (
            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-rule pt-4">
              <div>
                <p className="text-[12px] text-gray-500 dark:text-gray-400">{useGate ? '손님 사용 대기' : '환불기간 대기'}</p>
                <p className="mt-1 text-[15px] font-medium tabular-nums text-gray-900 dark:text-white">{formatPrice(balance?.pending_amount)}</p>
              </div>
              <div>
                <p className="text-[12px] text-gray-500 dark:text-gray-400">지금까지 받은 돈</p>
                <p className="mt-1 text-[15px] font-medium tabular-nums text-gray-900 dark:text-white">{formatPrice(balance?.total_paid_out)}</p>
              </div>
            </div>
          )}
        </section>

        {/* 매장별 링크 · 판매 · 제안 수락 — 일거리는 여기서 받는다 */}
        <div className="mt-8"><DealsAndCodesSection payDay={commissionPayoutDayLabel(payoutDay)} onReady={onDealsReady} /></div>
        {dealsReady && <>
        <div className="mt-5 px-4 empty:hidden"><MyLinkSales /></div>

        {recent.length > 0 && (
          <div className="mt-8">
            <SectionTitle>최근 소개비</SectionTitle>
            <ListPlate>
              {shown.map(r => {
                const st = statusLabel(r.status, useGate)
                return (
                  <div key={r.id} className="flex items-center gap-3 px-4 py-3 border-b border-rule last:border-b-0">
                    <div className="flex-1 min-w-0">
                      <p className="truncate text-[15px] font-medium text-gray-900 dark:text-white">{r.product_name || r.seller_name || '이용권'}</p>
                      <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">{formatKSTDate(r.created_at)}</p>
                    </div>
                    <span className="shrink-0 text-[15px] font-medium tabular-nums text-gray-900 dark:text-white">{formatPrice(r.commission_amount)}</span>
                    <StatusPill tone={st.tone}>{st.label}</StatusPill>
                  </div>
                )
              })}
            </ListPlate>
            {!allRecent && recent.length > RECENT_FIRST && (
              <button type="button" onClick={() => setAllRecent(true)} className="h-11 w-full text-[13px] font-medium text-gray-500 dark:text-gray-400">{recent.length - RECENT_FIRST}건 더 보기</button>
            )}
          </div>
        )}

        {/* 받는 곳 — 처음 한 번 채우는 폼이라 요약 줄만 두고, 고칠 때 시트로 연다. */}
        <div className="mt-8"><SectionTitle>받는 곳</SectionTitle></div>
        <ListPlate>
          <ListRow icon={rowIco(WalletIcon)} label="받는 방법과 계좌" hint={payoutHint} onClick={() => setSheet('info')} testId="settle-info-open" />
          <ListRow icon={rowIco(ReceiptIcon)} label="세금" hint={TAX_LABEL[balance?.tax_type === 'other_income' ? 'other_income' : 'business_income']} onClick={() => setSheet('info')} />
          {!balance?.business_number && !overseas?.registered && <ListRow icon={rowIco(ReceiptIcon)} label="주민등록번호" hint={taxIdMasked ?? '세금 신고에 필요'} onClick={() => setSheet('taxid')} testId="settle-taxid-open" />}
          <ListRow icon={rowIco(WalletIcon)} label="해외에서 받기" hint={overseas?.registered ? `${overseas.country} · ${overseas.masked}` : undefined} onClick={() => setSheet('overseas')} testId="settle-overseas-open" />
        </ListPlate>

        <div className="mt-8"><SectionTitle>더 보기</SectionTitle></div>
        <ListPlate>
          {profile && <ListRow icon={rowIco(PeopleIcon)} label="소개자 프로필" hint={profile.data.is_open ? '매장에 공개 중' : '비공개'} onClick={() => setSheet('profile')} testId="settle-profile-open" />}
          <ListRow icon={rowIco(TicketStubIcon)} label="무료 체험 이용권" to="/influencer/seeding" />
          {recent.length > 0 && <ListRow icon={rowIco(ChartIcon)} label="성과표" to="/influencer/analytics" />}
          {!!rank?.national_rank && <ListRow icon={rowIco(MedalIcon)} label="이번 달 순위" hint={`${rank.national_rank}위`} to="/influencer/rankings" />}
          <ListRow icon={rowIco(MessageIcon)} label="정산 문의" onClick={() => setSheet('dispute')} />
        </ListPlate>
        </>}
      </main>
      )}

      {sheet === 'info' && (
        <SettleInfoSheet form={form} setForm={setForm} dealBonusPct={dealBonusPct} payoutMin={payoutMin} saving={saving} onSave={save} onClose={() => setSheet(null)} />
      )}
      {sheet === 'profile' && profile && (
        <PublicProfileSheet profile={profile.data} options={profile.options} onClose={() => setSheet(null)} onSaved={(data) => setProfile({ ...profile, data })} />
      )}
      {sheet === 'dispute' && <DisputeSheet onClose={() => setSheet(null)} />}
      {sheet === 'overseas' && <OverseasPayeeSheet status={overseas} onClose={() => setSheet(null)} onChanged={setOverseas} />}
      {sheet === 'taxid' && <TaxIdSheet onClose={() => setSheet(null)} onSaved={(m) => setTaxIdMasked(m)} />}
    </div>
  )
}
