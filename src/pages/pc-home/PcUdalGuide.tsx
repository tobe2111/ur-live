import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import Udal, { udalSrc, type UdalMood } from '@/components/mascot/Udal'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { formatNumber } from '@/utils/format'
import { stripStorePrefix } from '@/utils/deal-title'
import { priceDisplay } from '@/shared/price-display'
import { PARTNER_FACTS as F } from '@/shared/partners-facts'
import { copyText } from '@/lib/copy-text'
import { canonicalDetailPath } from '@/shared/product-flow'
import type { RegionHero } from '@/shared/home-region-hero'
import { usePopularDeals } from './usePopularDeals'
import {
  GUIDE_MOODS, GUIDE_STEPS, availableActs, bestDeal, bringLine, discountOf, entranceFor, guidePicks, introLines, isMeal, isStay,
  mealTitle, nextAct, OWNER_PRICES, OWNER_STEPS, ownerTake, quizDeal, quizOptions, type ActId, type Entrance, type GuideDeal,
} from './udal-guide'

/**
 * 🦦 PC 홈의 유달이 — 올 때마다 다른 장면으로 나와 유어딜을 소개하고 이용권을 추천한다.
 *   2026-12-24 대표 *"유어딜 소개를 하는 유달이라던가"* → *"랜덤으로 띄우면 되잖아 여러가지 더 만들어서"*.
 *
 * - 무엇을 말할지(대본·조건·뽑기)는 `udal-guide.ts`. 여기는 그리기와 움직임만.
 * - 추천은 이미 받아 둔 목록(가까운 순 섹션 · 인기 목록)에서만 고른다. 요청이 늘지 않는다.
 * - 움직임 줄이기를 켠 사람에겐 등장·넘김이 없다. 한 번에 한 마리, 그림은 전부 승인된 것(`Udal` 부품).
 */
const LAST_KEY = 'ur_udal_last'
const ENTER_MS: Record<Entrance, number> = { run: 1700, peek: 420, hop: 420 }
const SIZE: Partial<Record<UdalMood, number>> = { wave: 156, hello: 142, phone: 160, gift: 156, run: 176 }

const CSS = `
@keyframes ur-guide-run { from { transform: translateX(calc(260px - min(100vw, 1440px))); } to { transform: none; } }
@keyframes ur-guide-bob { 0%, 100% { transform: rotate(-3deg); } 50% { transform: translateY(-10px) rotate(3deg); } }
@keyframes ur-guide-hop { 0% { transform: none; } 40% { transform: translateY(-20px) scaleY(1.04); } 75% { transform: scaleY(.96); } 100% { transform: none; } }
@keyframes ur-guide-peek { from { transform: translateY(100%); } to { transform: none; } }
@keyframes ur-guide-say { from { opacity: 0; transform: scale(.9) translateX(12px); } to { opacity: 1; transform: none; } }
.ur-guide-run { animation: ur-guide-run 1700ms cubic-bezier(.3,.1,.5,1) both; }
.ur-guide-bob { animation: ur-guide-bob .3s ease-in-out infinite; }
.ur-guide-hop { animation: ur-guide-hop .42s ease-out; transform-origin: 50% 100%; }
.ur-guide-peek { animation: ur-guide-peek .42s cubic-bezier(.2,.9,.3,1.1) both; }
.ur-guide-say { animation: ur-guide-say .26s cubic-bezier(.2,.8,.3,1) both; transform-origin: 100% 70%; }
@media (prefers-reduced-motion: reduce) { .ur-guide-run, .ur-guide-bob, .ur-guide-hop, .ur-guide-peek, .ur-guide-say { animation: none; } }`

const readLast = (): ActId | null => { try { return localStorage.getItem(LAST_KEY) as ActId | null } catch { return null } }
const writeLast = (a: ActId) => { try { localStorage.setItem(LAST_KEY, a) } catch { /* 저장 불가 브라우저 — 늘 첫인사부터 */ } }
const hasStore = () => { try { return !!localStorage.getItem('seller_token') } catch { return false } }
const still = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return true } }

export default function PcUdalGuide({ scene, count, nearKey }: { scene: RegionHero | null; count: number; nearKey: string }) {
  const { data: popularRaw, isLoading } = usePopularDeals()
  const popular = useMemo(() => (popularRaw ?? []) as GuideDeal[], [popularRaw])
  // 섹션과 **같은 키·같은 주소**(`HomeSections`) — 위치를 알 때만 읽고, 이미 받은 것을 나눠 쓴다.
  const { data: near = NONE } = useApiQuery<GuideDeal[]>(['home', 'sections', nearKey], `/api/sections?near=${nearKey}`, {
    enabled: !!nearKey,
    staleTime: 5 * 60_000,
    select: nearProducts,
  })
  const [owner] = useState(hasStore)
  const picks = useMemo(() => guidePicks(near, popular, scene), [near, popular, scene])
  const avail = useMemo(() => availableActs({ picks, popular, count, owner }), [picks, popular, count, owner])
  const [act, setAct] = useState<{ id: ActId; n: number; enter: Entrance } | null>(null)
  const [entering, setEntering] = useState(false)
  const [mood, setMood] = useState<UdalMood>('wave')

  const play = useCallback((id: ActId, enter: Entrance) => {
    writeLast(id)
    setAct((a) => ({ id, enter, n: (a?.n ?? 0) + 1 }))
    setMood(FIRST_MOOD[id])
    setEntering(!still())
  }, [])
  const another = () => play(nextAct(avail, { last: act?.id ?? null, first: false, rnd: Math.random() }), 'hop')

  // 첫 장면은 이용권 목록이 온 뒤에 뽑는다(재료가 있어야 고를 수 있다). 지역을 바꾸면 그 동네 것을 들고 달려온다.
  const slug = scene?.slug
  const seen = useRef<string | undefined | null>(null)
  useEffect(() => {
    if (isLoading || seen.current === slug) return
    const moved = seen.current !== null
    seen.current = slug
    if (moved) { play(avail.includes('bring') ? 'bring' : avail.includes('pick') ? 'pick' : 'ask', 'run'); return }
    const last = readLast()
    const id = nextAct(avail, { last, first: last === null, rnd: Math.random() })
    play(id, entranceFor(id, Math.random()))
  }, [isLoading, slug, avail, play])

  useEffect(() => {
    if (!entering || !act) return
    const t = window.setTimeout(() => setEntering(false), ENTER_MS[act.enter])
    return () => window.clearTimeout(t)
  }, [entering, act])

  useEffect(() => { for (const m of ['wave', 'hello', 'phone', 'gift'] as const) { const i = new Image(); i.src = udalSrc(m) } }, [])

  if (!act) return null
  const running = entering && act.enter === 'run'
  const shown: UdalMood = running ? 'run' : mood

  return (
    <div className="absolute z-[31] right-8 lg:right-16 bottom-[194px] pointer-events-none">
      <style>{CSS}</style>
      {!entering && (
        <section key={`say-${act.n}`} aria-label="유달이의 안내" className="ur-guide-say pointer-events-auto absolute right-[200px] bottom-6 w-[380px] rounded-2xl bg-surface p-5">
          <span className="absolute -right-1 bottom-12 w-4 h-4 rotate-45 bg-surface" aria-hidden="true" />
          <Act id={act.id} picks={picks} popular={popular} scene={scene} count={count} onMood={setMood} />
          <button type="button" onClick={another} className="mt-3 text-[13px] text-gray-500 dark:text-gray-400 hover:underline underline-offset-4">다른 얘기 해 줘요</button>
        </section>
      )}
      <div key={`udal-${act.n}`} className={running ? 'ur-guide-run' : undefined}>
        <div className={act.enter === 'peek' && entering ? 'overflow-hidden' : undefined}>
          <button key={`${shown}-${act.enter}`} type="button" onClick={another} disabled={entering} aria-label="유달이에게 다른 얘기 듣기"
            className={`pointer-events-auto flex h-[204px] w-[184px] items-end justify-center ${running ? 'ur-guide-bob' : entering && act.enter === 'peek' ? 'ur-guide-peek' : 'ur-guide-hop'}`}>
            <Udal mood={shown} size={SIZE[shown]} priority />
          </button>
        </div>
      </div>
    </div>
  )
}

const NONE: GuideDeal[] = []
function nearProducts(raw: unknown): GuideDeal[] {
  const r = raw as { success?: boolean; data?: { near?: boolean; products?: GuideDeal[] }[] }
  return r?.success && Array.isArray(r.data) ? r.data.filter((s) => s.near).flatMap((s) => s.products ?? []) : NONE
}
const FIRST_MOOD: Record<ActId, UdalMood> = {
  intro: 'wave', ask: 'wave', bring: 'gift', pick: 'gift', meal: 'phone', stay: 'phone', quiz: 'hello', mood: 'hello', spin: 'phone', best: 'gift', owner: 'wave', refer: 'hello',
}

interface ActProps { id: ActId; picks: GuideDeal[]; popular: GuideDeal[]; scene: RegionHero | null; count: number; onMood: (m: UdalMood) => void }

function Act(p: ActProps) {
  switch (p.id) {
    case 'intro': return <Intro lines={introLines(p.scene, p.count)} onMood={p.onMood} />
    case 'ask': return <Ask {...p} />
    case 'bring': return <><Say>{bringLine(p.scene, p.count)}</Say><span className="block h-1" /><Flip title="맨 위에 있던 건 이거예요" deals={p.picks} /></>
    case 'meal': return <Flip title={mealTitle(new Date().getHours())} deals={p.picks.filter(isMeal)} />
    case 'stay': return <Flip title="하루 떠나 볼까요?" deals={p.popular.filter((d) => isStay(d) && d.image_url)} />
    case 'quiz': return <Quiz picks={p.picks} onMood={p.onMood} />
    case 'mood': return <Feel popular={p.popular} onMood={p.onMood} />
    case 'spin': return <Spin picks={p.picks} onMood={p.onMood} />
    case 'owner': return <Owner {...p} />
    case 'refer': return <Refer onMood={p.onMood} />
    case 'best': { const d = bestDeal(p.picks); return d ? <><Say>제가 본 것 중 할인이 제일 커요</Say><Deal deal={d} /></> : null }
    default: return <Flip title="오늘은 여기 어때요?" deals={p.picks} />
  }
}

const Say = ({ children }: { children: ReactNode }) => <p className="text-[20px] font-semibold leading-[1.4] tracking-[-.02em] text-gray-900 dark:text-white [word-break:keep-all]">{children}</p>
const Chip = ({ on, onClick, children }: { on?: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} aria-pressed={on}
    className={`h-8 px-3 rounded-full text-[13px] font-medium whitespace-nowrap transition-colors ${on ? 'bg-brand text-white' : 'bg-brand-tint text-brand-text hover:bg-brand/15'}`}>{children}</button>
)

/** 네 마디 자기소개 — 3초마다 한 마디. 마우스를 올리면 멈추고, 한 바퀴만 돈다. */
function Intro({ lines, onMood }: { lines: string[]; onMood: (m: UdalMood) => void }) {
  const [i, setI] = useState(0)
  const [hold, setHold] = useState(false)
  useEffect(() => { onMood((['wave', 'phone', 'hello', 'gift'] as const)[i]) }, [i, onMood])
  useEffect(() => {
    if (hold || i >= lines.length - 1 || still()) return
    const t = window.setTimeout(() => setI((n) => n + 1), 3000)
    return () => window.clearTimeout(t)
  }, [i, hold, lines.length])
  return (
    <div onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocusCapture={() => setHold(true)} onBlurCapture={() => setHold(false)}>
      <Say>{lines[i]}</Say>
      <div className="mt-3 flex gap-1">
        {lines.map((l, k) => (
          <button key={l} type="button" onClick={() => setI(k)} aria-label={`${k + 1}번째 소개`} aria-current={k === i} className="py-2">
            <span className={`block h-1 rounded-full transition-all ${k === i ? 'w-8 bg-brand' : 'w-5 bg-gray-200 dark:bg-white/20'}`} />
          </button>
        ))}
      </div>
    </div>
  )
}

function Ask({ picks, scene, count, onMood }: ActProps) {
  const [t, setT] = useState<'hi' | 'what' | 'how' | 'pick'>('hi')
  const go = (k: typeof t, m: UdalMood) => { setT(k); onMood(m) }
  return (
    <>
      {t === 'hi' && <><Say>유어딜이 처음이세요?</Say><p className="mt-1 text-[15px] text-gray-600 dark:text-gray-300">저는 유달이예요. 궁금한 걸 눌러 보세요.</p></>}
      {t === 'what' && <Say>동네 가게 이용권을 할인가에 사서 바로 쓰는 곳이에요. {introLines(scene, count)[3]}</Say>}
      {t === 'how' && <Steps items={GUIDE_STEPS} />}
      {t === 'pick' && <Flip title="오늘은 여기 어때요?" deals={picks} />}
      <div className="mt-3 flex gap-1">
        <Chip on={t === 'what'} onClick={() => go('what', 'hello')}>유어딜이 뭐예요?</Chip>
        <Chip on={t === 'how'} onClick={() => go('how', 'phone')}>어떻게 써요?</Chip>
        {picks.length > 0 && <Chip on={t === 'pick'} onClick={() => go('pick', 'gift')}>추천해 줘요</Chip>}
      </div>
    </>
  )
}

/** 🏪 입점 안내 — 사장님인지 먼저 묻는다. 손님이면 추천으로 돌아간다. */
function Owner({ picks, onMood }: ActProps) {
  const [t, setT] = useState<'hi' | 'guest' | 'fee' | 'math' | 'how'>('hi')
  const [price, setPrice] = useState<number>(OWNER_PRICES[1])
  const go = (k: typeof t, m: UdalMood) => { setT(k); onMood(m) }
  if (t === 'guest') return picks.length ? <Flip title="그럼 이용권 보여 드릴게요" deals={picks} /> : <Say>그럼 천천히 둘러보세요</Say>
  if (t === 'hi') return (
    <>
      <Say>혹시 가게 하세요?</Say>
      <div className="mt-3 flex gap-1">
        <Chip onClick={() => go('fee', 'hello')}>네, 사장님이에요</Chip>
        <Chip onClick={() => go('guest', 'gift')}>아니요, 손님이에요</Chip>
      </div>
    </>
  )
  return (
    <>
      {t === 'fee' && <Say>가입비도 월 이용료도 0원, 팔린 만큼만 수수료 {F.feeDirect}예요</Say>}
      {t === 'math' && (
        <>
          <Say>{formatNumber(price)}원 이용권이 쓰이면 <span className="text-brand-text">{formatNumber(ownerTake(price))}원</span>이 사장님 몫이에요</Say>
          <div className="mt-3 flex gap-1">{OWNER_PRICES.map((n) => <Chip key={n} on={n === price} onClick={() => setPrice(n)}>{n / 10_000}만원</Chip>)}</div>
        </>
      )}
      {t === 'how' && <Steps items={OWNER_STEPS} />}
      <div className="mt-3 flex items-center gap-1">
        {t !== 'math' && <Chip onClick={() => go('math', 'gift')}>얼마 남아요?</Chip>}
        {t !== 'how' && <Chip onClick={() => go('how', 'phone')}>어떻게 시작해요?</Chip>}
        <Link to={t === 'how' ? '/store/new' : '/partners'} className="inline-flex h-8 items-center rounded-full bg-brand px-3 text-[13px] font-medium text-white whitespace-nowrap hover:bg-brand/90 transition-colors">
          {t === 'how' ? '내 가게 등록하기' : '입점 안내 보기'}
        </Link>
      </div>
    </>
  )
}

/** 단골 가게 사장님께 전할 입점 안내 주소를 복사해 준다. 손님에게 돌아가는 돈은 없으니 약속하지 않는다. */
function Refer({ onMood }: { onMood: (m: UdalMood) => void }) {
  const [s, setS] = useState<'idle' | 'done' | 'fail'>('idle')
  const copy = () => copyText('https://urdeal.kr/partners').then(() => { setS('done'); onMood('gift') }, () => setS('fail'))
  return (
    <>
      <Say>{s === 'done' ? '복사했어요. 사장님께 보내 주세요!' : '단골 가게가 유어딜에 없나요?'}</Say>
      {s !== 'done' && <p className="mt-1 text-[15px] text-gray-600 dark:text-gray-300">{s === 'fail' ? '복사가 안 돼요. urdeal.kr/partners 를 알려 주세요.' : '사장님께 입점 안내를 전해 주세요.'}</p>}
      {s === 'idle' && <div className="mt-3"><Chip onClick={copy}>입점 안내 링크 복사</Chip></div>}
    </>
  )
}

const Steps = ({ items }: { items: readonly string[] }) => (
  <ol className="flex flex-col gap-1 text-[16px] font-medium leading-7 text-gray-900 dark:text-white">
    {items.map((s, i) => <li key={s}><b className="mr-2 font-bold text-brand-text">{i + 1}</b>{s}</li>)}
  </ol>
)

function Quiz({ picks, onMood }: { picks: GuideDeal[]; onMood: (m: UdalMood) => void }) {
  const [deal] = useState(() => quizDeal(picks, Math.floor(Math.random() * 8)))
  const [guess, setGuess] = useState<number | null>(null)
  if (!deal) return null
  const answer = discountOf(deal)
  if (guess !== null) return <><Say>{guess === answer ? '딩동댕! 맞혔어요' : `아쉬워요, 정답은 ${answer}%예요`}</Say><Deal deal={deal} /></>
  return (
    <>
      <Say>이 이용권, 몇 % 할인일까요?</Say>
      <Deal deal={deal} hideDiscount />
      <div className="mt-3 flex gap-1">
        {quizOptions(answer).map((n) => <Chip key={n} onClick={() => { setGuess(n); onMood(n === answer ? 'gift' : 'wave') }}>{n}%</Chip>)}
      </div>
    </>
  )
}

function Feel({ popular, onMood }: { popular: GuideDeal[]; onMood: (m: UdalMood) => void }) {
  const [k, setK] = useState<(typeof GUIDE_MOODS)[number] | null>(null)
  if (k) return <Flip key={k.key} title={k.title} deals={popular.filter((d) => d.category === k.key && d.image_url)} />
  return (
    <>
      <Say>오늘 기분은 어때요?</Say>
      <div className="mt-3 flex flex-col items-start gap-2">
        {GUIDE_MOODS.map((m) => <Chip key={m.key} onClick={() => { setK(m); onMood('gift') }}>{m.label}</Chip>)}
      </div>
    </>
  )
}

/** 대신 골라 주기 — 누르면 이용권이 빠르게 돌다가 하나에서 멈춘다. */
function Spin({ picks, onMood }: { picks: GuideDeal[]; onMood: (m: UdalMood) => void }) {
  const [at, setAt] = useState(-1)
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (left <= 0) return
    const t = window.setTimeout(() => { setAt((n) => (n + 1) % picks.length); setLeft((n) => n - 1); if (left === 1) onMood('gift') }, 70 + (14 - left) * 14)
    return () => window.clearTimeout(t)
  }, [left, picks.length, onMood])
  const go = () => { if (still()) { setAt(Math.floor(Math.random() * picks.length)); onMood('gift') } else { setAt(Math.floor(Math.random() * picks.length)); setLeft(14) } }
  return (
    <>
      <Say>{at < 0 ? '못 고르겠으면 제가 골라 드려요' : left > 0 ? '두구두구두구' : '오늘은 여기로 해요!'}</Say>
      {at >= 0 && <Deal deal={picks[at % picks.length]} />}
      {left <= 0 && <div className="mt-3"><Chip onClick={go}>{at < 0 ? '골라 주세요' : '한 번 더'}</Chip></div>}
    </>
  )
}

/** 추천 하나 + 다음 것 보기. */
function Flip({ title, deals }: { title: string; deals: GuideDeal[] }) {
  const [at, setAt] = useState(0)
  if (!deals.length) return null
  return (
    <>
      <p className="text-[16px] font-semibold tracking-[-.02em] text-gray-900 dark:text-white">{title}</p>
      <Deal deal={deals[at % deals.length]} />
      {deals.length > 1 && <div className="mt-3"><Chip onClick={() => setAt((n) => n + 1)}>다음 거 볼래요</Chip></div>}
    </>
  )
}

function Deal({ deal: p, hideDiscount }: { deal: GuideDeal; hideDiscount?: boolean }) {
  const pd = priceDisplay({ ...p, price: p.current_price ?? p.price })
  return (
    <Link to={canonicalDetailPath(p) ?? `/pass/${p.id}`} className="mt-3 flex items-center gap-3 group">
      <img src={cfImage(p.image_url, { width: 200, quality: 76 }) || p.image_url} alt="" width={80} height={80} decoding="async"
        className="w-20 h-20 shrink-0 rounded-xl object-cover bg-gray-100 dark:bg-white/[0.06]" onError={(e) => cfImageOnError(e.currentTarget, p.image_url)} />
      <span className="min-w-0">
        {p.restaurant_name && <span className="block truncate text-[13px] text-gray-500 dark:text-gray-400">{p.restaurant_name}</span>}
        <span className="mt-1 block truncate text-[15px] font-medium text-gray-900 dark:text-white group-hover:underline underline-offset-4">{stripStorePrefix(p.name, p.restaurant_name)}</span>
        <span className="mt-1 block text-[15px] font-bold tabular-nums text-gray-900 dark:text-white">
          {hideDiscount
            ? pd.showOriginal && <s className="font-normal text-gray-500 dark:text-gray-400">{formatNumber(pd.originalPrice)}원</s>
            : <>{pd.discount > 0 && <span className="text-sale">{pd.discount}% </span>}{formatNumber(pd.price)}원{isStay(p) && <span className="text-[13px] font-medium text-gray-500 dark:text-gray-400">/1박~</span>}</>}
        </span>
      </span>
    </Link>
  )
}
