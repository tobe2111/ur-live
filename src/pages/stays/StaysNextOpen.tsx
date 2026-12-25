/**
 * 🏨 고른 날짜가 모두 찼을 때: 숙소마다 같은 박수로 비는 **가장 가까운 날**을 날짜별 줄로 보여 준다.
 *   2026-12-25: 찾는 일은 서버(`stay-nights.ts` `nearestStays`)로 옮겼다. 종전엔 화면이 뜬 뒤 요청 네 번으로 찾아 큰 빈 화면이 먼저 보였다.
 *   줄·카드·글자는 서버 첫 화면(`stays-first-screen.ts`)과 같은 함수·클래스다.
 */
import { STAYS_LIST, addYmd, buildNextOpenRows, stayNights, staysFullText, type StaySearchItem } from '@/shared/stays-list'
import { StayCardRow } from './StayCurations'

export default function StaysNextOpen({ items, checkIn, checkOut, guests, onPickDates }: { items: StaySearchItem[]; checkIn: string; checkOut: string; guests: number; onPickDates: () => void }) {
  const nights = stayNights(checkIn, checkOut)
  return (
    <>
      <p className={STAYS_LIST.full}>{staysFullText(checkIn)}</p>
      <div className={STAYS_LIST.curations}>
        {buildNextOpenRows(items, nights).map((row, ri) => (
          <section key={row.key}>
            <h2 className={STAYS_LIST.rowTitle}>{row.title}</h2>
            <StayCardRow items={row.items} checkIn={row.checkIn!} checkOut={addYmd(row.checkIn!, nights)} guests={guests} firstAboveFold={ri === 0} />
          </section>
        ))}
      </div>
      <button type="button" onClick={onPickDates} className="mt-8 w-full lg:w-auto lg:px-8 min-h-[48px] rounded-xl bg-wash text-[15px] font-medium text-gray-900 dark:text-white">다른 날짜 고르기</button>
    </>
  )
}
