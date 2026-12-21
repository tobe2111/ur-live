/**
 * 🧰 전체 도구 — **처음 보이는 목록** (2026-12-21 대표 "화면 전체 더 쉽게" 5번)
 *
 * 종전 '전체 도구' 는 옛 대시보드의 사이드바 + 탭 형제 + 검색 전용 색인(`useSellerNavModel().commandItems`)을
 * 그대로 쏟아 **35개 · 묶음 13개**였다. 묶음 이름도 서로 겹쳤다(이용권 / 이용권 관리, 판매 / 주문 관리 / 주문·고객,
 * 딜 정산 / 수익, 설정 / 매장 관리). 눌러도 시트가 닫히기만 하는 '대시보드', 라이브 시절의 팔로워·광고 슬롯,
 * 꺼진 'promo 지출', 내부용 '교환권 발송 이력', 메타 승인 전인 '인스타 자동 DM' 이 같은 무게로 섞여 있었다.
 *
 * ⇒ 처음 화면은 사장님이 실제로 하는 일 다섯 묶음만 보여 준다. **색인은 그대로다** — 검색창에 치면
 *   여기 없는 도구도 전부 나온다(⌘K·에이전시 콘솔도 같은 색인을 계속 쓴다). 이 좌석에 없는 도구는
 *   색인에 애초에 없으므로 여기 적어도 안 보인다(역할·게이트 필터는 색인이 이미 했다).
 */
export interface ToolGroup { title: string; paths: string[] }

export const ALL_TOOLS_GROUPS: ToolGroup[] = [
  { title: '주문', paths: ['/seller/orders', '/seller/bookings', '/seller/returns', '/seller/reviews', '/seller/product-questions'] },
  { title: '이용권', paths: ['/seller/meal-voucher/new', '/seller/group-buy', '/seller/scan', '/seller/proxy-products', '/seller/products'] },
  { title: '정산', paths: ['/seller/settlements', '/seller/analytics'] },
  { title: '가게', paths: ['/seller/store', '/seller/business-info', '/seller/operators', '/seller/stores'] },
  { title: '손님·알림', paths: ['/seller/alimtalk', '/seller/influencer-deals'] },
]

/** 검색해도 내지 않는다 — 누르면 시트가 닫히기만 하는 옛 대시보드 첫 화면. */
export const ALL_TOOLS_NEVER = new Set(['/seller'])

/** 탭 형제는 색인 라벨이 "묶음 · 탭"(예: "이용권 관리 · 사용처리")이다 — 묶음 제목 아래에선 뒤쪽만 쓴다. */
export function shortToolLabel(label: string): string {
  const i = label.lastIndexOf(' · ')
  return i === -1 ? label : label.slice(i + 3)
}
