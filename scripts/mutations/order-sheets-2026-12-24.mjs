const test = 'src/tests/unit/order-sheets-2026-12-24.test.tsx'
export default [
  { name: '[주문 창] 확정 버튼이 굴러가는 칸 안으로 들어간다', file: 'src/pages/my-orders/SheetShell.tsx', test,
    find: '<div className="flex-1 min-h-0 overflow-y-auto px-5 py-5">{children}</div>',
    replace: '<div className="flex-1 min-h-0 overflow-y-auto px-5 py-5">{children}{action}</div>',
    why: '작은 폰에서 취소 확정 버튼이 화면 밖에 있어 누를 수 없었다.' },
  { name: '[주문 창] 7일이 지난 이용권에도 취소 버튼을 그린다', file: 'src/shared/order-cancel-window.ts', test,
    find: '  return !Number.isFinite(at) || now - at < WEEK\n', replace: '  return true\n',
    why: '이유까지 고르고 나서야 실패한다.' },
  { name: '[주문 창] 창 안 링크로 떠나면 그 이동을 되돌린다', file: 'src/hooks/useBackButton.ts', test,
    find: ' || !(window.history.state as { modalOpen?: boolean } | null)?.modalOpen', replace: '',
    why: '내 이용권으로 보냈는데 주문내역으로 돌아온다.' },
  { name: '[주문 창] 교환을 골라도 반품으로 접수된다', file: 'src/pages/my-orders/ReturnRequestModal.tsx', test,
    find: "...(exchange ? { request_type: 'exchange'", replace: "...(isCancel ? { request_type: 'exchange'",
    why: '새 상품을 기다리는 손님에게 환불이 간다.' },
  { name: "[주문 창] 예약 취소를 묻는데 '취소 / 예약 취소' 로 되돌아간다", file: 'src/pages/MyStaysPage.tsx', test,
    find: "      cancelText: '돌아가기',\n", replace: '',
    why: '어느 쪽이 그만두는 버튼인지 알 수 없다.' },
]
