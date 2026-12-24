import { useEffect, useState } from 'react'
import { AGENCY_MONEY_EXAMPLE, agencyMoneyExample } from '@/shared/agency-money-explainer'
import Fold from '@/pages/owner-kit/Fold'
import MoneySplit from './MoneySplit'
import { agencyRequest } from './agency-api'

/**
 * 💸 에이전시 설명 한 장 — "돈은 이렇게 나뉘어요" (2026-12-13 대표 *"응 그 설명 한 장 만들어서 넣어줘"*)
 *
 * 놓이는 곳: 에이전시 가입 화면(옆 칸) · 마이 에이전시 구역의 '돈은 이렇게 나뉘어요' 줄(시트).
 * 에이전시를 하려는 업체 대표가 같은 질문을 되풀이한 원인(화면이 %만 보이고 언제 붙는지 · 금액 예시 ·
 * 지금 되는 것과 준비 중인 것을 안 보였다)을 이 한 장이 답한다.
 *
 * 🧹 2026-12-23 (대표 *"심플해야하고"*): 막대가 이미 말하는 "언제 붙나요" 를 빼고, 나머지는 질문으로 접었다.
 *    "지금 되는 것" 은 다 되면 할 말이 없다 — **안 되는 것이 있을 때만** 보인다.
 * 🔒 숫자는 서버 값만 쓴다(`GET /money-facts` — 유어딜 수수료 % · 스위치 둘). 못 받으면 예시 금액과
 *    진행 상황을 숨기고 규칙 글만 보인다. 지어낸 값을 보이지 않는다.
 * 🔒 "유어딜이 보내 드린다" 류 문장은 `payoutEnabled` 일 때만(꺼져 있는 동안 돈은 사장님이 직접 보낸다 — `AgencyIntro` 머리말).
 */
type Facts = { urdealFeePct: number; dealsEnabled: boolean; payoutEnabled: boolean }

export function AgencyMoneyExplainer({ className = '', folded = false }: { className?: string; /** 돈을 보러 온 화면(수익)에서는 제목 한 줄로 접는다. */ folded?: boolean }) {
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

  const split = ex && facts && (
        <div className={folded ? undefined : 'mt-5'} data-testid="agency-money-example">
          <MoneySplit
            price={price} cases={[{ label: '인플루언서 링크로', split: ex.withLink }, { label: '링크 없이', split: ex.withoutLink }]}
            labels={{ store: '사장님이 받는 돈', influencer: `인플루언서 소개비 ${ex.dealPct}%`, agency: `에이전시 수수료 ${feePct}%`, urdeal: `유어딜 수수료 ${facts.urdealFeePct}%` }}
          />
          <p className="mt-3 text-[12px] leading-relaxed text-gray-500 dark:text-gray-400">
            예시: 합쳐서 최대 {budgetPct}%로 정한 매장. 유어딜 수수료의 부가세는 별도예요.
          </p>
        </div>
  )

  return (
    <section aria-label="에이전시 수익 구조" data-testid="agency-money-explainer" className={className}>
      {folded ? split && <Fold title="돈은 이렇게 나뉘어요" testId="agency-money-fold">{split}</Fold> : (
        <>
          <h2 className="text-[20px] font-semibold leading-tight text-gray-900 dark:text-white">돈은 이렇게 나뉘어요</h2>
          <p className="mt-2 text-[13px] text-gray-600 dark:text-gray-300">가입비와 월 이용료는 없어요.</p>
          {split}
        </>
      )}

      {facts && !(facts.dealsEnabled && facts.payoutEnabled) && (
        <div className="mt-5 flex flex-col gap-2 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300" data-testid="agency-money-status">
          {!facts.dealsEnabled && <p>소개비 걸기는 준비 중이에요. 그동안은 사장님이 매장 화면에서 직접 걸어요.</p>}
          {!facts.payoutEnabled && <p>수수료 정산은 준비 중이에요. 그동안은 사장님과 직접 주고받아 주세요.</p>}
        </div>
      )}

      <Fold title="자주 묻는 것" className={folded ? 'border-t border-rule' : 'mt-3 border-t border-rule'} testId="agency-money-rules">
        <dl className="flex flex-col gap-3">
          <Rule q="직접 홍보해도 되나요?" a="돼요. 본인 유어샵 링크로 팔리면 수수료와 소개비를 둘 다 받아요." />
          <Rule q="소개비를 더 주고 싶어요" a="합친 값이 상한을 넘으면 사장님 승인이 필요해요." />
          <Rule q="소개비를 다르게 정할 수 있나요?" a="매장마다, 인플루언서마다 달라도 돼요. 상품마다 다르게 정할 수는 없어요." />
          <Rule q="소개비가 없어질 때도 있나요?" a="손님이 환불하거나 기한 안에 쓰지 않으면 없어져요." />
          <Rule q="체험 제공은요?" a="에이전시와 사장님이 정해요. 협찬 콘텐츠에는 &quot;광고&quot; 또는 &quot;협찬&quot; 표기를 꼭 넣어 주세요." />
        </dl>
      </Fold>
    </section>
  )
}

function Rule({ q, a }: { q: string; a: string }) {
  return (
    <div>
      <dt className="text-[13px] font-medium text-gray-900 dark:text-white">{q}</dt>
      <dd className="mt-1 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">{a}</dd>
    </div>
  )
}
