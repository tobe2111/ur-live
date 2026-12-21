import { useEffect, useState } from 'react'
import { AGENCY_MONEY_EXAMPLE, agencyMoneyExample, formatWonKr, type AgencyMoneySplit } from '@/shared/agency-money-explainer'
import { agencyRequest } from './agency-api'

/**
 * 💸 에이전시 설명 한 장 — "돈은 이렇게 나뉘어요" (2026-12-13 대표 *"응 그 설명 한 장 만들어서 넣어줘"*)
 *
 * 놓이는 곳: 에이전시 가입 화면(옆 칸) · 마이 에이전시 구역의 '돈은 이렇게 나뉘어요' 줄(시트).
 * 에이전시를 하려는 업체 대표가 같은 질문을 되풀이한 원인(화면이 %만 보이고 언제 붙는지 · 금액 예시 ·
 * 지금 되는 것과 준비 중인 것을 안 보였다)을 이 한 장이 답한다.
 *
 * 🔒 숫자는 서버 값만 쓴다(`GET /money-facts` — 유어딜 수수료 % · 스위치 둘). 못 받으면 예시 금액과
 *    진행 상황을 숨기고 규칙 글만 보인다. 지어낸 값을 보이지 않는다.
 * 🔒 "유어딜이 보내 드린다" 류 문장은 `payoutEnabled` 일 때만(꺼져 있는 동안 돈은 사장님이 직접 보낸다 — `AgencyIntro` 머리말).
 */
type Facts = { urdealFeePct: number; dealsEnabled: boolean; payoutEnabled: boolean }

export function AgencyMoneyExplainer({ className = '' }: { className?: string }) {
  const [facts, setFacts] = useState<Facts | null>(null)
  useEffect(() => {
    let alive = true
    void agencyRequest<Facts>('/money-facts', { auth: false }).then((r) => {
      if (!alive || !r.ok) return
      const pct = Number(r.data.urdealFeePct)
      if (Number.isFinite(pct) && pct >= 0) setFacts({ urdealFeePct: pct, dealsEnabled: !!r.data.dealsEnabled, payoutEnabled: !!r.data.payoutEnabled })
    })
    return () => { alive = false }
  }, [])

  const { feePct, budgetPct, price } = AGENCY_MONEY_EXAMPLE
  const ex = facts ? agencyMoneyExample(facts.urdealFeePct) : null

  return (
    <section aria-label="에이전시 수익 구조" data-testid="agency-money-explainer" className={className}>
      <h2 className="text-[20px] font-semibold leading-tight text-gray-900 dark:text-white">돈은 이렇게 나뉘어요</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">
        팔린 만큼만 나눠요. 에이전시가 유어딜에 내는 가입비나 월 이용료는 없어요.
      </p>

      {ex && facts && (
        <div className="mt-5" data-testid="agency-money-example">
          <p className="text-[13px] text-gray-500 dark:text-gray-400">
            예시: {formatWonKr(price)} 이용권 하나가 팔렸을 때. 에이전시 수수료 {feePct}%, 마케팅 비용 상한 {budgetPct}%로 정한 경우예요.
          </p>
          <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_auto] text-[13px]">
            <span />
            <span className="py-2 pl-4 text-right text-[12px] text-gray-500 dark:text-gray-400">인플루언서 링크로</span>
            <span className="py-2 pl-4 text-right text-[12px] text-gray-500 dark:text-gray-400">링크 없이</span>
            <Row label={`유어딜 수수료 ${facts.urdealFeePct}%`} note="카드 수수료 포함, 부가세 별도" a={ex.withLink.urdeal} b={ex.withoutLink.urdeal} />
            <Row label={`에이전시 수수료 ${feePct}%`} a={ex.withLink.agency} b={ex.withoutLink.agency} />
            <Row label={`인플루언서 소개비 ${ex.dealPct}%`} note="상한에서 에이전시 수수료를 뺀 만큼까지" a={ex.withLink.influencer} b={ex.withoutLink.influencer} />
            <StoreRow a={ex.withLink} b={ex.withoutLink} />
          </div>
        </div>
      )}

      <h3 className="mt-8 text-[16px] font-semibold text-gray-900 dark:text-white">언제 붙나요</h3>
      <dl className="mt-2">
        <When term="유어딜 수수료" desc="모든 판매에 붙어요." />
        <When term="에이전시 수수료" desc="에이전시가 맡은 이용권이 팔릴 때마다 붙어요. 인플루언서 없이 팔려도 받아요." />
        <When term="인플루언서 소개비" desc="그 인플루언서 링크로 실제 결제된 건에만 붙어요. 손님이 환불하거나 기한 안에 쓰지 않으면 없어져요." last />
      </dl>

      <h3 className="mt-8 text-[16px] font-semibold text-gray-900 dark:text-white">알아 두면 좋은 것</h3>
      <ul className="mt-2 flex flex-col gap-2 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">
        <li>에이전시 수수료와 소개비를 합친 값은 마케팅 비용 상한을 넘을 수 없어요. 넘기려면 사장님 승인이 필요해요.</li>
        <li>에이전시가 직접 홍보해도 돼요. 본인 유어샵 링크로 팔리면 에이전시 수수료와 소개비를 둘 다 받아요.</li>
        <li>소개비는 매장마다, 인플루언서마다 다르게 정해요. 상품마다 다르게 정할 수는 없어요.</li>
        <li>체험(식사, 숙박 등)을 제공할지와 그 범위는 에이전시와 사장님이 정해요. 유어딜은 관여하지 않아요.</li>
        <li>협찬을 받고 만든 콘텐츠에는 "광고" 또는 "협찬" 표기를 꼭 넣어 주세요.</li>
      </ul>

      {facts && (
        <div data-testid="agency-money-status">
          <h3 className="mt-8 text-[16px] font-semibold text-gray-900 dark:text-white">지금 되는 것</h3>
          <dl className="mt-2">
            <When term="매장 영입과 이용권 운영" desc="지금 돼요. 판매 성과도 따로 볼 수 있어요." />
            <When term="에이전시가 소개비 걸기" desc={facts.dealsEnabled ? '지금 돼요. 상한 안이면 바로 적용돼요.' : '준비 중이에요. 그동안은 사장님이 매장 화면에서 직접 걸 수 있어요.'} pending={!facts.dealsEnabled} />
            <When term="에이전시 수수료 받기" desc={facts.payoutEnabled ? '유어딜이 판매액에서 떼어 두었다가 정산해 드려요.' : '준비 중이에요. 그동안은 사장님과 직접 주고받아 주세요.'} pending={!facts.payoutEnabled} last />
          </dl>
        </div>
      )}
    </section>
  )
}

function Row({ label, note, a, b }: { label: string; note?: string; a: number; b: number }) {
  return (
    <>
      <span className="border-t border-rule py-2 text-gray-600 dark:text-gray-300">
        {label}
        {note && <span className="block text-[12px] text-gray-400 dark:text-gray-500">{note}</span>}
      </span>
      <span className="border-t border-rule py-2 pl-4 text-right font-medium text-gray-900 dark:text-white tabular-nums">{formatWonKr(a)}</span>
      <span className="border-t border-rule py-2 pl-4 text-right font-medium text-gray-900 dark:text-white tabular-nums">{formatWonKr(b)}</span>
    </>
  )
}

function StoreRow({ a, b }: { a: AgencyMoneySplit; b: AgencyMoneySplit }) {
  return (
    <>
      <span className="border-t border-rule py-2 font-medium text-gray-900 dark:text-white">사장님이 받는 돈</span>
      <span className="border-t border-rule py-2 pl-4 text-right text-[15px] font-bold text-gray-900 dark:text-white tabular-nums">{formatWonKr(a.store)}</span>
      <span className="border-t border-rule py-2 pl-4 text-right text-[15px] font-bold text-gray-900 dark:text-white tabular-nums">{formatWonKr(b.store)}</span>
    </>
  )
}

function When({ term, desc, pending = false, last = false }: { term: string; desc: string; pending?: boolean; last?: boolean }) {
  return (
    <div className={`py-3 ${last ? '' : 'border-b border-rule'}`}>
      <dt className="text-[15px] font-medium text-gray-900 dark:text-white">{term}</dt>
      <dd className={`mt-1 text-[13px] leading-relaxed ${pending ? 'text-gray-500 dark:text-gray-400' : 'text-gray-600 dark:text-gray-300'}`}>{desc}</dd>
    </div>
  )
}
