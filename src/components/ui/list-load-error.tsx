/**
 * 🩸 "못 불러왔다"를 말하는 한 자리 (2026-09-15 · 2026-12-23 손님 화면 전부로 넓힘).
 *
 * 목록 화면이 실패했을 때 **빈 상태로 위장하지 않기** 위한 공용 조각. 화면마다 다시 쓰면
 * 어디선가 빠지고, 빠진 자리는 다시 "없어요"가 된다(장바구니가 그랬다).
 * 이 조각을 쓰는 화면의 조회는 `lib/quiet-load-errors` 에 적어 둔다. 안 적으면 위쪽 알림이 겹친다.
 */
import { useTranslation } from '@/lib/i18n-lite'
import Udal from '@/components/mascot/Udal'

export function ListLoadError({ onRetry, title, className = '' }: { onRetry: () => void; title?: string; className?: string }) {
  const { t } = useTranslation()
  return (
    <div role="alert" className={`text-center ${className}`}>
      {/* 🦦 2026-10-07 유달이 — '못 불러왔다'는 미안한 얼굴로. 빈 상태(졸린 얼굴)와 얼굴부터 다르다. */}
      <Udal mood="oops" size={88} className="mx-auto mb-3" />
      <p className="mb-5 text-[16px] font-medium text-gray-900 dark:text-white">{title || t('common.loadFailed')}</p>
      <button
        onClick={onRetry}
        className="h-11 px-6 rounded-full bg-brand text-white text-[15px] font-medium active:opacity-90"
      >
        {t('common.retry')}
      </button>
    </div>
  )
}
