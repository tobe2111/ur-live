/**
 * 🔔 알림 줄 — 날짜로 묶고, **무엇**이 왼쪽 · **얼마/언제**가 오른쪽 (2026-12-26 대표 *"판매 알림이라던지 … 더 UI 및 디자인 개선할 수 있을 것 같은데"*).
 *
 * 종전 판매 알림은 줄마다 제목이 '이용권이 팔렸어요' 로 똑같아서, 스물여덟 줄을 읽어도 무엇이 팔렸는지는 작은 글씨를 하나씩 봐야 했다.
 * 손님 알림(`/notifications`) · 사장님 · 에이전시 판매 알림이 이 부품 하나를 쓴다.
 * 새 알림 표시는 제목 옆 점 하나다(왼쪽 여백을 따로 비우지 않아 제목이 화면 머리와 같은 선에 선다).
 */
import type { ReactNode } from 'react'
import { formatKSTTime, parseUTCDate } from '@/utils/date'

export interface NotifDayRow {
  id: string | number
  title: string
  sub?: string | null
  /** 오른쪽 굵은 값(판매 금액) */
  amount?: string
  /** D1 UTC 시각 */
  at: string
  fresh: boolean
  /** 지금 막 도착한 줄 — 위에서 미끄러져 들어온다 */
  className?: string
  /** 환불된 판매 — 금액에 줄을 긋는다 */
  void?: boolean
}

const DAY_MS = 86_400_000
const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' })

/** 오늘 · 어제 · 12월 24일 목요일. 시각을 못 읽으면 빈 글자. */
export function dayLabel(at: string, now = Date.now()): string {
  const d = parseUTCDate(at)
  if (Number.isNaN(d.getTime())) return ''
  const key = ymd(d)
  if (key === ymd(new Date(now))) return '오늘'
  if (key === ymd(new Date(now - DAY_MS))) return '어제'
  return d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long' })
}

function Row({ onClick, children }: { onClick?: () => void; children: ReactNode }) {
  const cls = 'flex w-full items-start gap-3 py-3 text-left'
  return onClick ? <button type="button" onClick={onClick} className={`${cls} active:opacity-70`}>{children}</button> : <div className={cls}>{children}</div>
}

/** `stagger` — '모두 읽음' 을 누른 순간 점이 위에서부터 차례로 꺼진다. */
export default function NotifDays({ rows, onPick, stagger = false }: {
  rows: NotifDayRow[]
  /** 없으면 읽기만 하는 목록이다(누르는 줄이 아니다). */
  onPick?: (id: string | number) => void
  stagger?: boolean
}) {
  const days: { label: string; rows: NotifDayRow[] }[] = []
  for (const r of rows) {
    const label = dayLabel(r.at)
    const last = days[days.length - 1]
    if (last && last.label === label) last.rows.push(r)
    else days.push({ label, rows: [r] })
  }
  let i = 0
  return (
    <>
      {days.map((g, gi) => (
        <section key={`${g.label}${gi}`} className={gi ? 'mt-8' : ''}>
          {g.label && <h2 className="text-[13px] text-gray-500 dark:text-gray-400">{g.label}</h2>}
          {/* 선은 목록이 긋는다 — 줄마다 `border-b last:border-b-0` 를 달면 마이(`.ur-my-flat`)가 그 선을 지운다. */}
          <ul className="divide-y divide-rule">
            {g.rows.map((r) => {
              const delay = stagger ? `${Math.min(i++, 12) * 60}ms` : undefined
              return (
                <li key={r.id} className={r.className}>
                  <Row onClick={onPick && (() => onPick(r.id))}>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 truncate text-[15px] font-medium text-gray-900 dark:text-white">{r.title}</span>
                        <span aria-label={r.fresh ? '새 알림' : undefined} aria-hidden={r.fresh ? undefined : true} className="h-2 w-2 shrink-0 rounded-full bg-brand"
                          style={{ transition: 'transform .3s, opacity .3s', transitionDelay: delay, transform: r.fresh ? undefined : 'scale(0)', opacity: r.fresh ? 1 : 0 }} />
                      </span>
                      {r.sub && <span className="mt-1 block text-[13px] text-gray-500 dark:text-gray-400 line-clamp-2">{r.sub}</span>}
                    </span>
                    <span className="shrink-0 text-right">
                      {r.amount && <span className={`block text-[15px] font-bold tabular-nums ${r.void ? 'text-gray-400 line-through dark:text-gray-500' : 'text-gray-900 dark:text-white'}`}>{r.amount}</span>}
                      <span className={`block text-[12px] tabular-nums text-gray-500 dark:text-gray-400${r.amount ? ' mt-1' : ' leading-[22px]'}`}>{formatKSTTime(r.at)}</span>
                    </span>
                  </Row>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}
