import { lazy, Suspense, useState } from 'react'
import { StartStepPicture } from '@/pages/user-profile/seller-section/start-step-pictures'

const AgencyInviteSheet = lazy(() => import('./AgencyInviteSheet'))

/**
 * 🚀 매장 0곳 에이전시의 첫 화면 — **할 일 하나** (2026-11-04 안 A '시작 3단계' → 2026-12-24 대표 *"불필요하거나 중복되는건 없애주고"*).
 *
 * 세 단계 중 둘이 같은 화면에 이미 있었다: '대신 등록' 은 매장 영입 화면 안에, '직원 초대' 는 바로 아래 '직원' 줄에.
 * 그래서 첫 매장을 맡는 일 하나만 그림과 함께 세운다(사장님 '시작하기' 와 같은 모양). 첫 매장이 연결되면 이 자리는 사라진다.
 */
export function AgencyGettingStarted({ pendingCount, onRequests }: {
  /** 사장님이 맡겨 놓고 수락을 기다리는 매장 — 있으면 링크 대신 그것부터 한다. */
  pendingCount: number
  onRequests: () => void
}) {
  const [inviteOpen, setInviteOpen] = useState(false)
  const waiting = pendingCount > 0
  return (
    <section aria-label="시작하기" data-testid="agency-getting-started" className="px-4">
      <div className="h-[150px] overflow-hidden rounded-2xl bg-brand-tint">
        <StartStepPicture step={2} />
      </div>
      <h2 className="mt-5 text-[20px] font-semibold text-gray-900 dark:text-white">{waiting ? '맡겨 주신 매장이 있어요' : '첫 매장을 맡아 보세요'}</h2>
      <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">{waiting ? `요청 ${pendingCount}건을 수락하면 시작돼요` : '사장님이 링크에서 수락하면 시작돼요'}</p>
      <button type="button" onClick={() => (waiting ? onRequests() : setInviteOpen(true))}
        className="mt-5 h-12 w-full rounded-2xl bg-brand text-[15px] font-bold text-white active:opacity-90">
        {waiting ? '요청 보기' : '사장님께 링크 보내기'}
      </button>
      {inviteOpen && (
        <Suspense fallback={null}>
          <AgencyInviteSheet canManage onClose={() => setInviteOpen(false)} />
        </Suspense>
      )}
    </section>
  )
}
