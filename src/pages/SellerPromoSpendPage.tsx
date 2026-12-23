/**
 * 💸 소개비 내역 (2026-07-10 신설 · 2026-12-24 단순화)
 *   얼마 나갔는지 · 누구에게 · 무엇이 팔려서, 이 순서로만 본다. 최근 1년을 한 번에 보여 주므로 기간을 고르지 않는다.
 *   종전엔 기간 칩·새로고침·상태별 합계 칸·표가 0건일 때도 서 있었다.
 *   백엔드: src/features/seller/api/seller-promo-spend.routes.ts (가게가 낸 것만 센다)
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import NextStep from '@/pages/owner-kit/NextStep'
import { useTranslation } from '@/lib/i18n-lite'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { formatNumber } from '@/utils/format'
import { formatKSTDate } from '@/utils/date'

interface Person { person_id: string; name: string | null; handle: string | null }
interface Row extends Person { id: string; product_name: string | null; amount: number; state: 'pending' | 'paid' | 'canceled'; created_at: string }
interface Data { rows: Row[]; recipients: Array<Person & { total: number; cnt: number }>; total: number; count: number }

const STATE = { pending: '곧 나가요', paid: '줬어요', canceled: '환불로 취소' } as const
const nameOf = (p: Person) => p.name || (p.handle ? `@${p.handle}` : '이름을 안 적은 손님')

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
// 🎬 사람마다 받은 몫만큼 막대가 자란다. 누가 많이 팔아 줬는지 숫자를 비교하지 않아도 보인다.
injectMotionCss('ur-m-payshare', `@keyframes ur-payshare { from { transform: scaleX(0); } to { transform: none; } }.ur-payshare { transform-origin: left; animation: ur-payshare .5s cubic-bezier(.2,.8,.2,1) both; }@media (prefers-reduced-motion: reduce) { .ur-payshare { animation: none; } }`)

export default function SellerPromoSpendPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [who, setWho] = useState<string | null>(null)
  const q = useApiQuery<Data | null>(['seller', 'promo-spend'], '/api/seller/promo-spend', { select: (r: any) => (r?.success ? r.data : null) })
  const data = q.data
  const top = Math.max(1, ...(data?.recipients ?? []).map((r) => r.total))
  const rows = (data?.rows ?? []).filter((r) => !who || r.person_id === who)

  return (
    <SellerLayout title={t('seller.promoSpend.titleOwner', { defaultValue: '소개비 내역' })}>
      <div className="mx-auto max-w-xl">
        {q.isLoading ? <DashboardLoading /> : !data ? (
          <p className="py-12 text-center text-[15px] text-ink-soft">{t('seller.promoSpend.loadFailed', { defaultValue: '소개비 내역을 불러오지 못했어요' })}{' '}
            <button type="button" onClick={() => { void q.refetch() }} className="font-medium text-brand-text">다시 불러오기</button></p>
        ) : data.rows.length === 0 ? (
          <NextStep
            title={t('seller.promoSpend.empty', { defaultValue: '아직 나간 소개비가 없어요' })}
            desc={t('seller.promoSpend.emptyDesc', { defaultValue: '누가 내 이용권을 소개해서 팔리면 여기에 나와요.' })}
            action={{ label: t('seller.promoSpend.goDeals', { defaultValue: '소개비 협업 시작하기' }), onClick: () => navigate('/seller/influencer-deals') }}
          />
        ) : (
          <>
            <p className="pb-5">
              <span className="block text-[13px] text-ink-soft">최근 1년</span>
              <span className="block text-[28px] font-bold leading-[1.2] tabular-nums text-ink">{formatNumber(data.total)}원</span>
            </p>

            {data.recipients.length > 0 && (
              <ul className="border-t border-rule py-2" aria-label="받은 사람">
                {data.recipients.map((r) => (
                  <li key={r.person_id} className="-mx-2">
                    <button type="button" aria-pressed={who === r.person_id} onClick={() => setWho(who === r.person_id ? null : r.person_id)}
                      className={`w-full rounded-xl px-2 py-3 text-left ${who === r.person_id ? 'bg-brand-tint' : ''}`}>
                      <span className="flex items-baseline gap-3">
                        <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">{nameOf(r)}</span>
                        <span className="shrink-0 text-[13px] text-ink-soft">{formatNumber(r.cnt)}건</span>
                        <span className="shrink-0 text-[15px] font-bold tabular-nums text-ink">{formatNumber(r.total)}원</span>
                      </span>
                      <span className="mt-2 block h-1 overflow-hidden rounded-full bg-wash" aria-hidden="true">
                        <span className="ur-payshare block h-full rounded-full bg-brand" style={{ width: `${Math.max(2, (r.total / top) * 100)}%` }} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <ul className="divide-y divide-rule border-t border-rule" aria-label="나간 소개비">
              {rows.map((r) => (
                <li key={r.id} className="flex min-h-[64px] items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-ink">{r.product_name || '지워진 이용권'}</span>
                    <span className="block truncate text-[13px] text-ink-soft">{nameOf(r)} · {formatKSTDate(r.created_at)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={`block text-[15px] font-bold tabular-nums ${r.state === 'canceled' ? 'text-ink-soft line-through' : 'text-ink'}`}>{formatNumber(r.amount)}원</span>
                    <span className="block text-[13px] text-ink-soft">{STATE[r.state]}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </SellerLayout>
  )
}
