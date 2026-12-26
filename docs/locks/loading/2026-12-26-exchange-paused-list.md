# 2026-12-26 [LOADING_ADDITIVE] 교환권 목록에 '일시 품절' 표시

- `/api/products?deal_only=1` 응답의 줄에 `kt_paused` 필드 추가(캐시 헤더·TTL·정렬·시드 경로 불변). 캐시가 없을 때만 D1 읽기 2회가 는다.
- 서버 첫 화면(`vouchers-first-screen.ts`)과 앱 타일·카드가 같은 클래스로 그린다. 줄 높이는 구매수 줄과 같다.
- 이미지 속성·우선순위·`React.memo`·시드 소비는 건드리지 않았다.
