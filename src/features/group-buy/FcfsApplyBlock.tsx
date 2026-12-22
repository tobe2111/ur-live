/**
 * 🎯 2026-07-01 (대표 — 동네딜 추첨 응모): 상세 페이지 추첨 응모 블록.
 *
 *   이 상품이 추첨 대상(fcfs_enabled)일 때만 노출 — 아니면 렌더 0(null). 결제 없음(응모형).
 *   상세 페이지의 --gbd-* CSS 변수로 페이지와 동일 톤. 잠긴 결제(Toss)/SSR 무접촉(독립 컴포넌트).
 */
import { formatNumber } from '@/utils/format'
import { useFcfsDetail } from './useFcfsDetail'

/** 🔔 오픈 알림 칸의 문구 — 빈 칸(자리 예약)과 진짜 칸이 같은 글자를 써야 높이가 같다. 보내는 코드: `worker/cron/open-alert-notify.ts`. */
const ALERT_NOTE = '이 동네에 이용권이 열리면 알려드려요'
const ALERT_DONE = '신청했어요 · 이용권이 열리면 알려드려요'


/**
 * 📏 2026-12-12 `reserve` — 상세 응답이 "추첨 상품" 이라고 이미 알려 줬으면(`fcfs_enabled`) 응모 정보가 오기 전에도
 *   **같은 모양·같은 높이의 빈 칸**을 그린다. 종전엔 `/api/fcfs/:id` 응답 때 약 100px 칸이 끼어들어 그 아래
 *   (팔아보기·구역 탭·본문)가 통째로 밀렸다(라이브 `/pass/3066` CLS 0.037 — 추첨 상품 수백 개 전부 같은 모양).
 *   빈 칸은 글자를 감춘 채(visibility:hidden) 같은 상자를 쓴다 — 모르는 숫자를 지어내지 않는다.
 *   응답이 "추첨 아님" 이면 칸은 사라진다(드문 불일치 — 시드가 낡았을 때).
 */
export default function FcfsApplyBlock({ productId, reserve = false, reserveDeadline = null, reserveAlert = false }: { productId: number; reserve?: boolean; reserveDeadline?: string | null; reserveAlert?: boolean }) {
  // 🎯 2026-10-27: 상태는 `useFcfsDetail` 이 든다 — 하단 버튼(응모하기)과 같은 값을 본다.
  const { info, enabled, applied, isWinner, isPaid, closed, busy, apply, pending, alert } = useFcfsDetail(productId)
  if (reserve && pending) return <FcfsApplyPlaceholder closed={!!reserveDeadline && new Date(reserveDeadline).getTime() < Date.now()} alert={reserveAlert} />
  if (!enabled || !info) return null

  return (
    <div style={{ padding: '4px 18px 20px' }}>
      <div style={{ borderRadius: 16, border: '1px solid var(--gbd-line)', background: 'var(--gbd-card)', padding: '15px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--gbd-ink)', display: 'flex', alignItems: 'center', gap: 6 }}>
            {alert ? '오픈 예정이에요' : <>추첨 응모 <span style={{ color: 'var(--gbd-sub)', fontWeight: 700 }}>{info.appliedDisplay > 0 ? `${formatNumber(info.appliedDisplay)}/` : ''}{formatNumber(info.spots)}명{info.appliedDisplay > 0 ? '' : ' 뽑기'}</span></>}
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--gbd-sub)', lineHeight: 1.5 }}>
            {alert ? (applied ? ALERT_DONE : ALERT_NOTE) : isPaid ? '🎉 당첨 · 구매 완료' : isWinner ? '🎉 당첨! 아래 구매 버튼으로 결제해주세요 — 미결제 시 예비 당첨자에게 넘어갈 수 있어요' : closed ? '응모가 마감되었어요' : applied ? '응모 완료 · 당첨 시 안내드려요' : '결제 없이 응모하면 추첨으로 선정돼요 · 당첨자만 구매 가능'}
          </p>
        </div>
        <button
          type="button"
          onClick={apply}
          disabled={busy || applied || closed}
          style={{ flex: '0 0 auto', padding: '11px 16px', borderRadius: 12, fontSize: 13, fontWeight: 500, border: 'none', cursor: busy || applied || closed ? 'default' : 'pointer', background: isWinner ? '#16a34a' : 'var(--gbd-ink)', color: isWinner ? '#fff' : 'var(--gbd-card)', opacity: (applied && !isWinner) || closed ? 0.45 : 1 }}
        >
          {alert ? (applied ? '신청 완료' : busy ? '처리 중…' : '오픈 알림 받기') : isPaid ? '구매 완료' : isWinner ? '🎉 당첨' : applied ? '응모 완료' : closed ? '마감' : busy ? '처리 중…' : '응모하기'}
        </button>
      </div>
    </div>
  )
}

/** 응모 칸과 같은 상자(바깥 여백·테두리·글자·버튼) — 글자는 감춘다. 문구는 로그인 안 한 손님이 볼 문구(마감 / 응모 안내)와 같게 — 줄 수가 갈리면 자리 예약이 헛돈다. */
function FcfsApplyPlaceholder({ closed, alert }: { closed: boolean; alert: boolean }) {
  return (
    <div style={{ padding: '4px 18px 20px' }} aria-hidden="true" data-fcfs-placeholder="">
      <div style={{ borderRadius: 16, border: '1px solid var(--gbd-line)', background: 'var(--gbd-card)', padding: '15px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1, visibility: 'hidden' }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>추첨 응모</p>
          <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.5 }}>{alert ? ALERT_NOTE : closed ? '응모가 마감되었어요' : '결제 없이 응모하면 추첨으로 선정돼요 · 당첨자만 구매 가능'}</p>
        </div>
        <span style={{ flex: '0 0 auto', padding: '11px 16px', fontSize: 13, fontWeight: 500, visibility: 'hidden' }}>{alert ? '오픈 알림 받기' : closed ? '마감' : '응모하기'}</span>
      </div>
    </div>
  )
}
