/** 🏦 사장님이 보는 입금 상태 — '정산' 과 '돈 들어온 기록' 이 같은 줄을 다른 말(송금 대기 / 확인 중)로 부르던 것을 한 벌로 (2026-12-26). */
export const PAYOUT_STATUS_LABEL: Record<string, string> = {
  pending: '입금 대기', approved: '입금 예정', sent: '입금 완료', failed: '입금 실패', cancelled: '취소',
}
export const payoutTone = (status: string) => (status === 'failed' ? 'text-tone-bad' : status === 'sent' ? 'text-brand-text' : 'text-gray-500 dark:text-gray-400')
