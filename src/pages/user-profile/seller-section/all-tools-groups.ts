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
  { title: '이용권', paths: ['/seller/meal-voucher/new', '/seller/group-buy', '/seller/scan', '/seller/products'] },
  { title: '정산', paths: ['/seller/settlements', '/seller/analytics'] },
  { title: '가게', paths: ['/seller/store', '/seller/business-info', '/seller/operators', '/seller/stores'] },
  { title: '홍보·도움말', paths: ['/seller/influencer-deals', '/seller/guide'] },
]

/**
 * 💬 이름만으로 갈리지 않는 줄에만 붙는 짧은 풀이(줄 오른쪽 회색).
 *   🩸 2026-12-22 대표 *"에이전시, 사장들이 헷갈리는 부분들이 많다고 하는데. 복잡한 것도 많아서"* — '가게 정보 · 사업자 정보 ·
 *   운영자 관리 · 가게 관리' 넷이 나란히 서 있어 무엇이 어디 있는지 눌러 봐야 알았다. 이름이 이미 말하는 줄에는 붙이지 않는다.
 */
export const ALL_TOOLS_HINTS: Record<string, string> = {
  '/seller/bookings': '날짜 막기',
  '/seller/group-buy': '수정·판매 중지',
  '/seller/scan': '손님 QR 찍기',
  '/seller/settlements': '입금 예정·계좌',
  '/seller/store': '사진·전화·위치',
  '/seller/business-info': '사업자등록증',
  '/seller/influencer-deals': '팔아 줄 사람 찾기',
}

/**
 * 🔎 사장님이 실제로 치는 말 → 그 일을 하는 화면. 메뉴 이름을 몰라도 찾게 한다.
 *   🩸 2026-12-23 실측: '할인'·'상품'·'계좌'·'QR' 을 치면 "찾는 도구가 없어요" 가 나왔다. 할인은 이용권의 손님 결제가로 정한다.
 */
export const ALL_TOOLS_WORDS: Record<string, string> = {
  '/seller/group-buy': '할인 쿠폰 가격 상품 메뉴 재고 수정 품절',
  '/seller/meal-voucher/new': '상품 메뉴 추가 올리기 할인',
  '/seller/settlements': '계좌 통장 입금 돈 수수료',
  '/seller/analytics': '매출 분석 운영 요약 통계 판매 돈 손님 달력 매장별',
  '/seller/bookings': '휴무 휴일 날짜 달력 숙소',
  '/seller/scan': 'qr 큐알 바코드 핀 pin 계산',
  '/seller/returns': '취소 반품',
  '/seller/store': '사진 전화 주소 위치 영업시간 소개글',
  '/seller/business-info': '사업자등록증 세금',
  '/seller/operators': '대행사 알바 권한',
  '/seller/influencer-deals': '인플루언서 홍보 협업 코드',
  '/seller/followers': '알림 소식 팔로워',
  '/seller/guide': '도움말 질문 문의 고객센터',
}

/** 검색해도 내지 않는다 — 누르면 시트가 닫히기만 하는 옛 대시보드 첫 화면. */
export const ALL_TOOLS_NEVER = new Set(['/seller'])

export const matchesTool = (path: string, label: string, needle: string) => `${label} ${ALL_TOOLS_WORDS[path] ?? ''}`.toLowerCase().includes(needle)

/** 탭 형제는 색인 라벨이 "묶음 · 탭"(예: "이용권 관리 · 사용처리")이다 — 묶음 제목 아래에선 뒤쪽만 쓴다. */
export function shortToolLabel(label: string): string {
  const i = label.lastIndexOf(' · ')
  return i === -1 ? label : label.slice(i + 3)
}
