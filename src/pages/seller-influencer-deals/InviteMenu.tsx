/**
 * 🙋 소개할 사람 부르기 — 시작 버튼 하나, 누르면 길 셋 (2026-12-26 대표 *"여섯 곳 전부 고치기"*).
 *   종전엔 '코드 만들기' · '직접 제안' 두 버튼이 나란히 서 있고 '소개해 줄 사람 찾기' 는 맨 아래 따로 있었다.
 *   셋이 다 같은 일(사람을 부르는 것)인데 무엇이 어떻게 다른지 버튼 이름만으로는 알 수 없었다 — 이제 **어디에 있는 사람인지**로 고른다.
 */
import type { ReactNode } from 'react'
import { ChevronRight, UserPlus } from 'lucide-react'
import { useTranslation } from '@/lib/i18n-lite'
import { MessageIcon, PeopleIcon, ProposeIcon } from '@/components/icons/urdeal-icons'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
// 🎬 버튼을 누르면 길 셋이 그 아래에서 차례로 내려온다 — 버튼에서 나온 선택지라는 것이 보인다.
injectMotionCss('ur-m-invite', `@keyframes ur-invite { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: none; } }.ur-invite > li { animation: ur-invite .3s cubic-bezier(.2,.8,.2,1) both; }.ur-invite > li:nth-child(2) { animation-delay: .06s; }.ur-invite > li:nth-child(3) { animation-delay: .12s; }@media (prefers-reduced-motion: reduce) { .ur-invite > li { animation: none; } }`)

export type InviteStep = 'menu' | 'code' | 'person' | null

export default function InviteMenu({ step, onStep, onFind, children }: {
  step: InviteStep
  onStep: (s: InviteStep) => void
  /** 유어딜 밖의 사람 찾기 화면으로 */
  onFind: () => void
  /** 고른 길의 칸 */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const ways: Array<[string, ReactNode, string, () => void]> = [
    ['code', <MessageIcon key="i" className="h-5 w-5" aria-hidden="true" />, t('seller.influencerDeals.wayLink', { defaultValue: '아는 사람에게 링크 보내기' }), () => onStep('code')],
    ['person', <PeopleIcon key="i" className="h-5 w-5" aria-hidden="true" />, t('seller.influencerDeals.wayMember', { defaultValue: '유어딜 회원 중에서 고르기' }), () => onStep('person')],
    ['find', <ProposeIcon key="i" className="h-5 w-5" aria-hidden="true" />, t('seller.influencerDeals.wayFind', { defaultValue: '블로그, 인스타에서 찾기' }), onFind],
  ]
  const chosen = ways.find(([k]) => k === step)
  if (chosen) {
    return (
      <div>
        <div className="flex min-h-[44px] items-center justify-between gap-3">
          <h2 className="text-[16px] font-semibold text-ink">{chosen[2]}</h2>
          <button type="button" onClick={() => onStep('menu')} className="h-11 shrink-0 text-[13px] font-medium text-brand-text">{t('seller.influencerDeals.wayBack', { defaultValue: '다른 방법' })}</button>
        </div>
        <div className="mt-3">{children}</div>
      </div>
    )
  }
  return (
    <div>
      <button type="button" aria-expanded={step === 'menu'} onClick={() => onStep(step === 'menu' ? null : 'menu')} className="ur-btn ur-btn-lg ur-btn-primary w-full gap-2">
        <UserPlus className="h-5 w-5" aria-hidden="true" />{t('seller.influencerDeals.invite', { defaultValue: '소개할 사람 부르기' })}
      </button>
      {step === 'menu' && (
        <ul className="ur-invite mt-3 divide-y divide-rule border-b border-rule">
          {ways.map(([key, icon, label, onClick]) => (
            <li key={key}>
              <button type="button" onClick={onClick} className="flex min-h-[56px] w-full items-center gap-3 text-left active:opacity-70">
                <span className="shrink-0 text-ink-soft">{icon}</span>
                <span className="min-w-0 flex-1 text-[15px] font-medium text-ink">{label}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
