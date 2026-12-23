/**
 * 👀 손님 화면 미리보기 — 적는 대로 채워지는 이용권 한 장 (2026-12-23 대표 *"모션그래픽도 잘 넣어야하고"*).
 *   "할인율이 이렇게 보입니다" 같은 설명 글을 대신한다. 사진은 떠오르고, 가격은 올라오고, 할인율은 톡 튀어나온다.
 *   🔴 할인율·받는 돈은 계산하지 않고 받은 값만 그린다(화면마다 다른 숫자가 되지 않게).
 *   색은 토큰만 쓴다 — 늘 밝은 대시보드와 다크가 되는 소비자 화면이 같이 쓴다.
 */
import Tick from './Tick'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { formatNumber } from '@/utils/format'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-guestpreview', `@keyframes ur-gp-pop { 0% { transform: scale(.4); opacity: 0; } 65% { transform: scale(1.15); opacity: 1; } 100% { transform: none; opacity: 1; } }@keyframes ur-gp-photo { from { transform: scale(1.12); opacity: 0; } to { transform: none; opacity: 1; } }.ur-gp-pop { display: inline-block; animation: ur-gp-pop .4s cubic-bezier(.2,.8,.2,1) both; }.ur-gp-photo { animation: ur-gp-photo .5s cubic-bezier(.2,.8,.2,1) both; }.ur-gp-bar { transform-origin: left; transition: transform .5s cubic-bezier(.2,.8,.2,1); }@media (prefers-reduced-motion: reduce) { .ur-gp-pop, .ur-gp-photo { animation: none; } .ur-gp-bar { transition: none; } }`)

const won = (n: number) => `${formatNumber(n)}원`

export default function GuestPreview({ photo, store, name, price, originalPrice, pct, net, netNote, className = '' }: {
  photo?: string
  store?: string
  name: string
  price: number
  originalPrice: number
  /** 손님에게 보이는 할인율. 0 이면 할인 표시 없음. */
  pct: number
  /** 사장님이 받는 돈. 모르면 null — 그 줄을 그리지 않는다. */
  net?: number | null
  netNote?: string
  className?: string
}) {
  const share = net != null && price > 0 ? Math.max(0, Math.min(1, net / price)) : 0
  return (
    <section aria-label="손님 화면 미리보기" data-testid="guest-preview" className={className}>
      <p className="text-[13px] text-ink-soft">손님에게 이렇게 보여요</p>
      <div className="mt-2 flex gap-3">
        <div className="h-[88px] w-[88px] shrink-0 overflow-hidden rounded-xl bg-wash">
          {photo && <img key={photo} src={cfImage(photo, { width: 176 })} alt="" className="ur-gp-photo h-full w-full object-cover" onError={(e) => cfImageOnError(e.currentTarget, photo)} />}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          {store && <p className="truncate text-[12px] text-ink-soft">{store}</p>}
          <p className={`truncate text-[15px] font-medium ${name ? 'text-ink' : 'text-ink-faint'}`}>{name || '이용권 이름'}</p>
          <p className="mt-1 flex items-baseline gap-1 tabular-nums">
            {pct > 0 && <span key={pct} className="ur-gp-pop text-[16px] font-bold text-sale">{pct}%</span>}
            {price > 0
              ? <Tick text={won(price)} className="text-[16px] font-bold text-ink" />
              : <span className="text-[16px] font-bold text-ink-faint">가격</span>}
          </p>
          {pct > 0 && <p className="text-[12px] text-ink-faint line-through tabular-nums">{won(originalPrice)}</p>}
        </div>
      </div>
      {net != null && price > 0 && (
        <div className="mt-3" data-testid="guest-preview-net">
          <div className="h-2 overflow-hidden rounded-full bg-wash" aria-hidden="true">
            <span className="ur-gp-bar block h-full rounded-full bg-brand" style={{ transform: `scaleX(${share})` }} />
          </div>
          <p className="mt-2 flex items-baseline justify-between gap-3">
            <span className="text-[13px] text-ink-soft">1장 팔리면 받는 돈</span>
            <Tick text={won(net)} className="text-[15px] font-bold text-ink tabular-nums" />
          </p>
          {netNote && <p className="text-right text-[12px] text-ink-soft">{netNote}</p>}
        </div>
      )}
    </section>
  )
}
