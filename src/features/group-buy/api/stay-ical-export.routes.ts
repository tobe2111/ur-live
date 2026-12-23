/**
 * 🔗 GET /api/stay-ical/<표>.ics: 다른 예약 앱이 읽어 가는 우리 숙소 달력 (2026-12-23). 규칙 `worker/utils/stay-ical.ts`.
 * 로그인이 없다(읽는 쪽이 앱 서버다). 링크 자체가 열쇠이고, 싣는 것은 막힌 날짜뿐이다: 손님·금액·숙소 이름 없음.
 * `/api/group-buy/*` 아래에 두지 않는다. 거기는 수집 봇 차단이 걸려 있어 예약 앱 서버가 막힐 수 있다.
 */
import { Hono } from 'hono'
import { buildIcal } from '../../../shared/ical'
import { exportNights } from '../../../worker/utils/stay-ical'
import { safeError } from '../../../worker/utils/safe-error'

export const stayIcalExportRoutes = new Hono<{ Bindings: { DB: D1Database } }>()

stayIcalExportRoutes.get('/:file', async (c) => {
  try {
    const token = (c.req.param('file') || '').replace(/\.ics$/, '')
    const r = await exportNights(c.env.DB, token)
    if (!r) return c.text('Not found', 404)
    return c.body(buildIcal({ nights: r.nights, uid: `room${r.roomId}`, stamp: new Date() }), 200, {
      'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex',
    })
  } catch (err) {
    // 빈 달력을 주면 상대 앱이 "다 비었다" 로 읽는다. 오류는 오류로 답한다.
    return safeError(c, err, '달력을 만들지 못했습니다', '[stay-ical]')
  }
})
