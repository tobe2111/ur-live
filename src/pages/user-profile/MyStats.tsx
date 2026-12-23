/**
 * 🔢 마이 상단 **숫자 한 줄** — 대표 확정 **안 C**(2026-09-29, 코레일톡 전체메뉴 형태).
 *
 * ## 무엇을 대체했나
 * 종전엔 같은 숫자들이 **따로따로 카드**였다 — 폰에서는 딜 잔액이 카드 하나(`TeamPointsCard`),
 * PC 에서는 딜·이용권·교환권·쿠폰이 **각각 큰 카드**(`AccountPcPane`)로 넷이었고 **그중 셋이 0** 이었다.
 * 0 을 네 번 말하려고 화면의 절반을 쓰고 있었던 셈이다.
 * 코레일톡은 같은 일을 **구분선 한 줄**로 한다(쿠폰 0 | KTX 마일리지 0). 그게 이 부품이다.
 *
 * ## 규칙
 * - 숫자가 주인공이다(표면 규칙 ③) — 라벨 13px 위, 값 24px 아래.
 * - **값에 단위를 붙이지 않는다**(`10,300딜` 아님 `10,300`) — 라벨이 이미 무엇인지 말한다.
 *   🩸 2026-09-30 (대표 *"홈 / 마이에서 내 딜이 10,30 이렇게 잘려보여 … 모바일 기준으로"*):
 *   단위가 그 잘림의 원인이었다. **실측**(dist 를 실제로 띄워 `scrollWidth` vs `clientWidth`):
 *
 *   | 폭 | 칸 안쪽 | `10,300딜` 필요 | 판정 |
 *   |---|---|---|---|
 *   | 430 | 111px | 105px | 통과(6px 여유 — 그래서 내 화면에선 안 보였다) |
 *   | **390**(아이폰 13) | **97px** | 105px | 🔴 **잘림** — 대표 폰이 이 폭이다 |
 *   | 360(갤럭시) | 87px | 105px | 🔴 잘림 |
 *
 *   이 부품이 베낀 코레일톡 화면도 값에 단위가 없다(`쿠폰 0` · `16:09`) — 단위는 내가 얹은
 *   드리프트였고, 그 17px 가 숫자를 칸 밖으로 밀어냈다. 빼고 안쪽 여백을 `px-4`→`px-3` 으로
 *   조여 세 폭 전부 통과한다. **다시 붙이지 말 것**(가드가 고정한다).
 * - **실패를 0 으로 위장하지 않는다**(머니 표면 룰, 2026-07-02 에 값을 치르고 배운 것):
 *   잔액 조회가 실패하면 `0딜` 이 아니라 `—` 다. 모르는 것과 없는 것은 다르다.
 * - 아직 안 온 값(`undefined`)은 **아예 안 그린다** — 잠깐 0 을 보여 주면 딜 보유자에게
 *   "잔액 없음" 이라고 말하는 꼴이 된다(2026-09-16 잔액 카드와 같은 판단).
 * - 0 은 **회색**이다(잉크로 굵게 0 을 쓰면 화면이 "당신은 0" 이라고 알린다).
 *
 * ## ⚠️ 이 부품이 못 하는 것
 * - 무상(리워드) 딜 안내는 한 줄 아래에 **따로** 붙는다 — 3열 대칭을 깨지 않으려고 셀 안에 안 넣는다.
 * - 재시도 버튼이 없다. 실패하면 `—` 이고, 셀을 누르면 딜 내역 화면으로 간다(거기서 다시 읽는다).
 *   버튼을 세 칸짜리 줄 안에 넣으면 그 칸만 높이가 달라져 줄이 무너진다.
 */
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import api from '@/lib/api'
import { formatNumber } from '@/utils/format'
import { readCache, writeCache } from '@/hooks/queries/localCache'
import { getUserIdSync } from '@/utils/auth'
import { TOPUP_DISABLED } from '@/shared/feature-flags'
import { COUPON_ENTRY_VISIBLE } from '@/shared/consumer-entry-visibility'
import { CouponIcon, TicketStubIcon, WalletIcon } from '@/components/icons/urdeal-icons'
import { ROW_LABEL_CLS, ROW_SHELL_CLS, rowIcon } from './list-grammar'
// 🎬 2026-11-02 시안 7차 "내 딜 늘어남"(대표 "7차도 다 해주고") — 화면을 보는 동안 잔액이 늘면(적립·선물) 숫자 위로 "+N딜" 이 떠올랐다 사라진다.
//   처음 읽은 값·줄어든 값에는 안 뜬다. 숫자 자체는 그대로 바뀐다(지어내지 않는다).
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-gain', `@keyframes ur-gain { 0% { opacity: 0; transform: translateY(6px); } 20% { opacity: 1; } 100% { opacity: 0; transform: translateY(-14px); } }.ur-gain { position: absolute; right: 0; bottom: 100%; white-space: nowrap; pointer-events: none; animation: ur-gain 1s ease-out both; }@keyframes ur-vin { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }.ur-vin { display: inline-block; animation: ur-vin .35s cubic-bezier(.2,1,.3,1) backwards; }@keyframes ur-my-zone { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }.ur-my-intro > .ur-account-col > * { animation: ur-my-zone .4s cubic-bezier(.2,1,.3,1) backwards; }.ur-my-intro > .ur-account-col > *:nth-child(2) { animation-delay: 70ms; }.ur-my-intro > .ur-account-col > *:nth-child(3) { animation-delay: 140ms; }.ur-my-intro > .ur-account-col > *:nth-child(4) { animation-delay: 210ms; }.ur-my-intro > .ur-account-col > *:nth-child(n+5) { animation-delay: 280ms; }@media (prefers-reduced-motion: reduce){.ur-gain{display:none}.ur-vin{animation:none!important}.ur-my-intro > .ur-account-col > *{animation:none!important}}`) // 🎬 시안 마이 "숫자 도착" — 늦게 온 숫자가 회색 자리에서 살짝 올라오며 나타난다 · "구역 차례 등장"(.ur-my-intro, 하루 첫 방문만 — UserProfilePage 가 붙인다) CSS 도 여기 둔다(마이 화면이 늘 이 부품을 싣는다)

/** 🧠 지난 잔액(메모리만 — 새로고침하면 빈다). 같은 사람 · 10분 이내일 때만 쓴다. */
let balanceMemo: { userKey: string; at: number; balance: number; free: number } | null = null
function readBalanceMemo() {
  const m = balanceMemo
  if (m && m.userKey === (getUserIdSync() || '') && Date.now() - m.at <= 10 * 60_000) return m
  // 💾 2026-11-04 (대표 *"대기업급 무료 선에서 더"*) — 앱을 껐다 켜도(메모리가 빈다) **기기에 남은 지난 잔액**을 바로 그린다.
  //   같은 키(`balance`)를 `useBalance`(결제 버튼·교환권 상세)가 이미 쓰고 있고, 저장소는 사람이 바뀌면 통째로 지운다(localCache 주인 규칙).
  //   그린 직후 서버 값으로 바뀌고, 서버가 실패하면 종전대로 `—` 다(아래 catch).
  const cached = readCache<number | null>('balance', null)
  return typeof cached === 'number' && Number.isFinite(cached) && cached >= 0 ? { userKey: getUserIdSync() || '', at: 0, balance: cached, free: 0 } : null
}

/** 💸 충전은 2026-07-18 에 종료됐다 — 딜의 "자세히" 는 내역이다. */
const DEAL_PATH = TOPUP_DISABLED ? '/my-deal-history' : '/points/charge'

function Cell({ label, to, value, compact = false, foot }: {
  label: string
  to: string
  /** `undefined` = 아직 모름(안 그린다) · `null` = 조회 실패(`—`) · 숫자 = 값 */
  value: number | null | undefined
  /**
   * 🎗️ 2026-10-11 **안 5 띠 모드** — 칸이 폭을 나눠 갖지 않고 **내용만큼만** 차지하고 오른쪽에 붙는다.
   * ⚠️ `flex-1` 과 `flex-none` 을 한 문자열에 같이 쓰지 않는다 — 어느 쪽이 이기는지는 클래스 순서가
   *    아니라 **생성된 CSS 순서**가 정하므로 조용히 뒤집힌다. 그래서 둘 중 하나만 고른다.
   */
  compact?: boolean
  /** 띠 모드에서 값 아래 한 줄(환급 가능 등). 폰 줄에서는 안 쓴다 — 거기선 줄 밖 `<p>` 가 맡는다. */
  foot?: string
}) {
  // 📏 폰 줄의 값은 2026-09-30 에 390px 실측으로 확정된 것이다 — **문자열 그대로 유지**(가드가 고정).
  const box = compact
    ? 'shrink-0 px-5 first:pl-0 last:pr-0 text-right'
    : 'flex-1 min-w-0 px-3 first:pl-4 last:pr-4'
  return (
    <Link to={to} className={`${box} active:opacity-70`}>
      <span className={`flex items-center gap-1 text-[13px] font-medium text-gray-500 dark:text-gray-400${compact ? ' justify-end' : ''}`}>
        <span className="truncate">{label}</span>
        <ChevronRight className="w-3 h-3 shrink-0" aria-hidden="true" />
      </span>
      <span className="block mt-1 text-[24px] font-bold tabular-nums leading-tight tracking-[-0.03em] truncate">
        {value === undefined ? (
          /* 아직 안 왔다 — 자리만 잡고 숫자를 지어내지 않는다(높이가 같아 도착해도 안 밀린다). */
          <span className="inline-block w-10 h-[18px] align-middle rounded bg-gray-100 dark:bg-white/[0.06]" aria-hidden="true" />
        ) : value === null ? (
          <span className="text-gray-400 dark:text-gray-500">—</span>
        ) : (
          <span className={value > 0 ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500'}>
            {formatNumber(value)}
          </span>
        )}
      </span>
      {foot && <span className="block mt-1 text-[12px] font-medium text-gray-500 dark:text-gray-400 truncate">{foot}</span>}
    </Link>
  )
}

export default function MyStats({ voucher, voucherSoon, coupon, inline = false }: {
  voucher?: number | null
  /** 곧 끝나는 이용권의 남은 일수(`useMyCounts`). 있으면 '내 이용권' 줄이 말한다 — 산 것을 못 쓰고 날리는 건 대개 있는 줄 몰라서다. */
  voucherSoon?: number | null
  coupon?: number | null
  /**
   * 🎗️ 2026-10-11 **안 5**: PC 머리 띠 안에 **그대로 끼워 넣는 모드**(`AccountPcBand`).
   * 칸이 오른쪽에 붙고, 바깥 `ur-content-medium` 래퍼와 줄 밖 안내문을 쓰지 않는다
   * (한 줄 띠 안에서 그 `<p>` 가 두 번째 줄을 만들면 띠가 아니게 된다 — 값 아래 `foot` 가 대신한다).
   * ⚠️ **폰 출력은 한 글자도 안 바뀐다** — `inline` 이 거짓일 때의 경로가 종전과 byte-동일이다.
   */
  inline?: boolean
}) {
  /** `undefined` 아직 · `null` 실패 · 숫자 값 */
  // 🧠 2026-11-04 (대표 *"특히 마이페이지 버벅임"*) — 같은 탭 재방문은 **지난 잔액을 바로** 그리고 뒤에서 새로 받는다.
  //   마이 탭을 누를 때마다 리마운트돼 '내 딜' 이 매번 빈 칸에서 원본 DB 왕복을 기다렸다(`useMyStores` 머리말과 같은 처방).
  const [balance, setBalance] = useState<number | null | undefined>(() => readBalanceMemo()?.balance)
  const [freeBalance, setFreeBalance] = useState(() => readBalanceMemo()?.free ?? 0)
  const prevBal = useRef<number | null | undefined>(undefined)
  const [gain, setGain] = useState<{ n: number; k: number } | null>(null)
  useEffect(() => {
    const was = prevBal.current
    prevBal.current = balance
    if (typeof was === 'number' && typeof balance === 'number' && balance > was) {
      setGain((g) => ({ n: balance - was, k: (g?.k ?? 0) + 1 }))
      const t = window.setTimeout(() => setGain(null), 1000)
      return () => window.clearTimeout(t)
    }
  }, [balance])
  useEffect(() => {
    if (!getUserIdSync()) { setBalance(null); return }
    // ⚡ 2026-10-06 — `api` 정적 사용. 동적 import 는 이 요청을 다음 task 로 밀어
    //   형제 여섯(+564~571ms)보다 한 박자 늦게(+836ms) 나갔다. 유일 소비처
    //   `UserProfilePage` 가 이미 `api` 를 정적 import 하므로 청크 비용 0.
    const fetchBalance = () => {
      api.get('/api/points/balance')
        .then((r) => {
          if (r.data.success) {
            const bal = Number(r.data.data.balance ?? 0)
            const free = Math.max(0, Number(r.data.data.free_balance ?? 0))
            setBalance(bal)
            setFreeBalance(free)
            balanceMemo = { userKey: getUserIdSync() || '', at: Date.now(), balance: bal, free }
            writeCache('balance', bal) // 💾 다음 실행의 첫 그림 — `useBalance` 와 같은 키
          } else setBalance(null)
        })
        // 🛡️ 실패는 `null` — `0` 으로 떨어뜨리면 화면이 거짓말을 한다.
        //   🧠 기억해 둔 잔액도 실패하면 내린다 — 돈 숫자는 확인 못 한 값을 계속 보여 주지 않는다(—).
        .catch(() => setBalance(null))
    }
    fetchBalance()
    // 딜을 쓰고 돌아왔을 때 즉시 맞는다.
    const handler = () => fetchBalance()
    window.addEventListener('pointsBalanceChanged', handler)
    return () => window.removeEventListener('pointsBalanceChanged', handler)
  }, [])

  /** 잔액 아래 한 줄을 그릴 이유가 있는가 — 무상 딜이 섞였다. */
  const showNote = balance != null && freeBalance > 0

  const cells = (
    /* ➖ 칸 사이 세로 구분선 — `divide-x` 가 첫 칸 앞에는 안 긋는다(코레일톡과 같은 모양). */
    <div className={`flex items-start divide-x divide-rule${inline ? '' : ' py-1'}`}>
      <Cell
        compact={inline}
        label="내 딜"
        to={DEAL_PATH}
        value={balance}
      />
      <Cell compact={inline} label="이용권" to="/my-vouchers" value={voucher} />
      {/* 🔢 2026-10-18 (대표 *"같은 숫자 하나로 줄여줘"*) — **교환권 칸을 뺐다. 폰·PC 가 같은 세 칸이다.**
          종전엔 PC 에서만 넷째 칸(교환권)이 섰다(폰은 390px ÷ 4 가 너무 좁아서). 그래서 PC 는 교환권
          장수를 이 줄과 아래 '내 교환권' 줄에서 **두 번** 말했고, 폰과 PC 가 다른 칸 수를 보였다.
          ⇒ 교환권 숫자는 **'내 교환권' 줄 한 곳**이다. 이 줄의 셋(딜·이용권·쿠폰)은 반대로 여기가 그 한 곳이라
             아래 목록의 '내 이용권'·'쿠폰함' 줄은 숫자를 안 단다(`ShoppingGroup`). */}
      {/* 🧹 2026-12-21: 쿠폰은 쇼핑 결제에서만 쓴다 — 쇼핑이 숨겨진 동안 칸을 감춘다(`consumer-entry-visibility`). */}
      {COUPON_ENTRY_VISIBLE && <Cell compact={inline} label="쿠폰" to="/my-coupons" value={coupon} />}
    </div>
  )

  /* 🖥️ 띠 모드: 칸은 링크라 그 안에 버튼을 못 넣는다(중첩 상호작용) — 칸 **옆**에 둔다. */
  if (inline) return (
    <div className="flex items-center gap-3">
      {cells}
    </div>
  )

  /*
   * 📋 폰은 숫자 칸이 아니라 **'마이 딜' 목록의 맨 앞 줄들**이다 — [내 딜 · 내 이용권 · (쿠폰)] 다음에 교환권·숙소·찜이 이어진다.
   * 🔁 2026-12-23 대표 *"가게 사장님 … 헷갈릴만한 부분들 개선이 필요해"* — 종전(2026-10-25 위쪽 안 3)엔 이 줄들이 화면 맨 위에
   *    따로 있어, 사장님 화면에서 **산 것이 '내 가게' 위와 아래로 갈렸다.** 게다가 맨 위 '이용권 0장'(산 것) 바로 아래
   *    '이용권 등록·관리 0개'(파는 것)가 서서 같은 낱말이 두 뜻이었다. ⇒ 산 것은 전부 '마이 딜' 한 구역에 있고, 이름은 형제 줄과
   *    같은 '내 이용권' 이다. 줄 모양은 `list-grammar` 의 것을 그대로 쓴다(아이콘 자리·높이가 옆 줄과 같다).
   * ⇒ 줄의 오른쪽 값에는 **단위를 붙인다**(`111,500딜`) — 줄이라 390px 에서도 잘릴 폭이 없다
   *    (2026-09-30 의 '단위 금지' 는 97px 칸이 원인이었다. PC 띠(`inline`)는 여전히 칸이라 그 규칙 그대로다).
   */
  const rowCls = `${ROW_SHELL_CLS} group transition-colors active:bg-black/[0.04] dark:active:bg-white/[0.05]`
  const valueOf = (v: number | null | undefined, unit: string) => (
    v === undefined ? (
      /* 아직 안 왔다 — 숫자를 지어내지 않는다. 같은 높이 자리만. */
      <span className="inline-block w-10 h-[15px] align-middle rounded bg-gray-100 dark:bg-white/[0.06]" aria-hidden="true" />
    ) : v === null ? (
      <span className="text-[15px] font-bold text-gray-400 dark:text-gray-500">—</span>
    ) : (
      <span className={`ur-vin text-[15px] font-bold tabular-nums ${v > 0 ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500'}`}>
        {formatNumber(v)}<span className="ml-1 text-[13px] font-medium text-gray-500 dark:text-gray-400">{unit}</span>
      </span>
    )
  )
  const row = (Icon: LucideIcon, label: string, to: string, v: number | null | undefined, unit: string, note?: string, up = to === DEAL_PATH ? gain : null) => (
    <Link to={to} className={rowCls}>
      <span className="shrink-0 text-gray-500 dark:text-gray-400">{rowIcon(Icon)}</span>
      <span className={ROW_LABEL_CLS}>{label}</span>
      {note && <span className="shrink-0 text-[13px] font-medium text-tone-bad">{note}</span>}
      <span className="relative shrink-0">
        {up && <span key={up.k} className="ur-gain text-[13px] font-medium text-brand-text">+{formatNumber(up.n)}{unit}</span>}
        {valueOf(v, unit)}
      </span>
      <ChevronRight className="w-4 h-4 shrink-0 text-gray-400" aria-hidden="true" />
    </Link>
  )
  return (
    <>
      {row(WalletIcon, '내 딜', DEAL_PATH, balance, '딜')}
      {/* 🗑️ 2026-11-02 대표 *"충전 딜 환급 … 아예 없애달라는 뜻이야"* — 마이에서 환급 줄·버튼을 없앴다(폰·PC).
          환급 신청 화면(`RefundSheet`)은 탈퇴 화면에 그대로 있다. */}
      {showNote && freeBalance > 0 ? (
        /* 💸 무상(리워드) 딜은 사용은 자유지만 **현금 환급 제외**(약관) — 누를 곳이 없으니 줄이 아니라 '내 딜' 바로 아래 글이다. */
        <p className="pl-[46px] pr-4 pb-2 text-[12px] text-gray-500 dark:text-gray-400">
          무상 리워드 {formatNumber(freeBalance)}딜 포함 (리워드 딜은 환급 대상이 아니에요)
        </p>
      ) : null}
      {row(TicketStubIcon, '내 이용권', '/my-vouchers', voucher, '장', voucherSoon == null ? undefined : voucherSoon === 0 ? '오늘까지' : `${voucherSoon}일 남음`)}
      {COUPON_ENTRY_VISIBLE && row(CouponIcon, '쿠폰', '/my-coupons', coupon, '장')}
    </>
  )
}
