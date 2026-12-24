import { addressInRegion, SIDO_LIST } from '@/shared/constants/region-slugs'
import { regionHeroForSido, type RegionHero } from '@/shared/home-region-hero'
import { isHomeVisibleProduct } from '@/shared/deal-cats'
import { priceDisplay } from '@/shared/price-display'
import { formatNumber } from '@/utils/format'
import { FEE_DIRECT_RATE } from '@/shared/partners-facts'

/**
 * 🦦 PC 홈 유달이의 **대본** — 순수한 부분만(시험이 그대로 부른다). 그리는 쪽은 `PcUdalGuide`.
 *   2026-12-24 대표 *"랜덤으로 띄우면 되잖아 여러가지 더 만들어서"*.
 *
 * 장면을 더하려면: `ActId` 에 이름 · `availableActs` 에 언제 나와도 되는지 · `PcUdalGuide` 에 그림.
 * 규칙 셋 — ① 숫자·가격·할인율은 실제 이용권 값만 ② 재료가 없으면 그 장면은 뽑히지 않는다 ③ 바로 전 장면은 다시 안 나온다.
 */
export type ActId =
  | 'intro' // 네 마디 자기소개
  | 'ask' // 처음이세요? 묻고 답하기
  | 'bring' // 이용권 n개 가져왔어요
  | 'pick' // 오늘은 여기 어때요
  | 'meal' // 시간에 맞춘 식사 추천
  | 'stay' // 떠나 볼까요 (숙소)
  | 'quiz' // 몇 % 할인일까요
  | 'mood' // 오늘 기분은 어때요
  | 'spin' // 대신 골라 드릴게요
  | 'owner' // 사장님이세요? — 입점 안내
  | 'refer' // 단골 가게에 유어딜 알려 주기
  | 'best' // 제가 본 것(추천 목록) 중 할인이 제일 큰 것 — 전체 1위라고 말하지 않는다
export type Entrance = 'run' | 'peek' | 'hop'

export interface GuideDeal {
  id: number; name: string; price: number; original_price?: number; image_url?: string
  category?: string; deal_only?: number; restaurant_name?: string | null; restaurant_address?: string | null; current_price?: number | null
}

/** 이보다 적은 지역에선 숫자를 말하지 않는다 — "1개 있어요" 는 소개가 아니다. */
export const GUIDE_COUNT_MIN = 10
export const GUIDE_STEPS = ['이용권 고르기', '결제하기', '가게에서 QR 보여주기'] as const
export const GUIDE_MOODS = [
  { key: 'meal_voucher', label: '든든하게 먹고 싶어요', title: '그럼 여기요, 든든해요' },
  { key: 'beauty_voucher', label: '나를 가꾸고 싶어요', title: '반짝반짝해질 시간이에요' },
  { key: 'stay_voucher', label: '푹 쉬고 싶어요', title: '하루 푹 쉬고 와요' },
] as const

export const discountOf = (p: GuideDeal): number => priceDisplay({ ...p, price: p.current_price ?? p.price }).discount
export const isStay = (p: GuideDeal) => p.category === 'stay_voucher'
export const isMeal = (p: GuideDeal) => p.category === 'meal_voucher'

export function introLines(scene: RegionHero | null, count: number): string[] {
  return [
    '안녕하세요, 저는 유달이예요',
    '동네 가게 이용권을 할인가에 골라 사고',
    '가게에서 QR만 보여주면 끝이에요',
    count >= GUIDE_COUNT_MIN ? `${whereLabel(scene)} 쓸 이용권이 ${formatNumber(count)}개 있어요` : '우리 동네 가게부터 찾아 볼까요?',
  ]
}
const whereLabel = (scene: RegionHero | null) => (scene && scene.slug !== 'national' ? `${scene.label}에서` : '지금')
export function bringLine(scene: RegionHero | null, count: number): string {
  return `${scene && scene.slug !== 'national' ? `${scene.label} ` : ''}이용권 ${formatNumber(count)}개 가져왔어요!`
}

/** 🏪 입점 안내 — 숫자는 입점 안내 화면(`/partners`)과 같은 표에서 온다. 여기서 새로 적지 않는다. */
export const OWNER_STEPS = ['카카오맵에서 내 가게 찾기', '사업자등록증 올리기', '승인되면 이용권 올려 판매 시작'] as const
export const OWNER_PRICES = [10_000, 30_000, 50_000] as const
export const ownerTake = (price: number): number => price - Math.round(price * FEE_DIRECT_RATE)

/** 지금 시각(0~23)에 맞는 식사 인사. 새벽·오전엔 점심 이야기를 미리 한다. */
export function mealTitle(hour: number): string {
  if (hour >= 5 && hour < 14) return '점심 뭐 드실래요?'
  if (hour < 17 && hour >= 14) return '출출한 시간이죠?'
  if (hour >= 17 && hour < 21) return '저녁은 정하셨어요?'
  return '내일 뭐 먹을지 정해 둘까요?'
}

/**
 * 추천할 이용권 — 위치를 알면 가까운 순 목록(`near`), 모르면 고른 지역의 인기순, 그것도 없으면 전체 인기순.
 * 사진 없는 것 · 교환권 · 홈에서 숨긴 업종은 뺀다. 순서는 서버가 준 그대로다(여기서 새 순위를 만들지 않는다).
 */
export function guidePicks(near: GuideDeal[], popular: GuideDeal[], scene: RegionHero | null): GuideDeal[] {
  const ok = (p: GuideDeal) => !!p.image_url && p.deal_only !== 1 && isHomeVisibleProduct(p)
  const uniq = (l: GuideDeal[]) => { const seen = new Set<number>(); return l.filter((p) => ok(p) && !seen.has(p.id) && (seen.add(p.id), true)) }
  const close = uniq(near)
  if (close.length) return close
  const sidos = scene && scene.slug !== 'national' ? SIDO_LIST.filter((s) => regionHeroForSido(s)?.slug === scene.slug) : []
  const local = sidos.length ? uniq(popular.filter((p) => sidos.some((sido) => addressInRegion(p.restaurant_address, { sido })))) : []
  return local.length ? local : uniq(popular)
}

/** 가장 많이 할인하는 하나(같으면 앞의 것). 할인이 없으면 null. */
export function bestDeal(picks: GuideDeal[]): GuideDeal | null {
  let best: GuideDeal | null = null
  for (const p of picks) if (discountOf(p) > (best ? discountOf(best) : 0)) best = p
  return best
}

/** 할인율 맞히기 — 정답과 그럴듯한 둘. 셋은 서로 다르고 5~90 안이며 작은 순이다. */
export function quizOptions(answer: number): number[] {
  const near = [answer - 10, answer + 10, answer + 20, answer - 5].filter((n) => n >= 5 && n <= 90 && n !== answer)
  return [answer, ...near.slice(0, 2)].sort((a, b) => a - b)
}
export const quizDeal = (picks: GuideDeal[], at = 0): GuideDeal | null => {
  const l = picks.filter((p) => { const d = discountOf(p); return d >= 10 && d <= 80 })
  return l.length ? l[at % l.length] : null
}

export function availableActs(o: { picks: GuideDeal[]; popular: GuideDeal[]; count: number; owner?: boolean }): ActId[] {
  const a: ActId[] = ['intro', 'ask', 'refer']
  if (!o.owner) a.push('owner') // 이미 입점한 사장님에겐 입점을 권하지 않는다
  if (o.count >= GUIDE_COUNT_MIN) a.push('bring')
  if (o.picks.length) a.push('pick')
  if (o.picks.some(isMeal)) a.push('meal')
  if (o.popular.some((p) => isStay(p) && !!p.image_url)) a.push('stay')
  if (quizDeal(o.picks)) a.push('quiz')
  if (GUIDE_MOODS.filter((m) => o.popular.some((p) => p.category === m.key && !!p.image_url)).length === GUIDE_MOODS.length) a.push('mood')
  if (o.picks.length >= 5) a.push('spin')
  if (bestDeal(o.picks)) a.push('best')
  return a
}

/** 다음 장면 — 처음 온 사람은 소개 둘 중 하나, 그 뒤로는 아무거나. 바로 전 것은 뺀다. */
export function nextAct(avail: ActId[], o: { last: ActId | null; first: boolean; rnd: number }): ActId {
  const pool = (o.first ? avail.filter((a) => a === 'intro' || a === 'ask') : avail).filter((a) => a !== o.last)
  const l = pool.length ? pool : avail
  return l[Math.min(l.length - 1, Math.floor(o.rnd * l.length))]
}
/** 등장 방식 — 이용권을 가져오는 장면은 늘 달려온다. */
export function entranceFor(act: ActId, rnd: number): Entrance {
  if (act === 'bring') return 'run'
  return rnd < 0.4 ? 'run' : rnd < 0.7 ? 'peek' : 'hop'
}
