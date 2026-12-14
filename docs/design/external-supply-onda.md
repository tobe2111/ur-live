# 외부 공급처 연결 — 온다(ONDA) 숙박부터 (2026-12-14)

## 대표 지시
- *"지금 온다 API를 활용을 해서 유어딜에 쓰고 싶은데 어떤 기능들을 써보면 좋을까?"*
- *"이용권과 다를건 솔직히 없긴 하지, 결국 구매해서 쓰는거잖아"* — 맞다. 숙소는 2026-11-03 부터 이용권 뼈대다(`stay-voucher-unify.ts`).
- *"숙소 뿐 아니라 식당도, 다른 카테고리들도 다 그런거 아니야?"* — 맞다. 차이는 카테고리가 아니라 **상품이 바깥 시스템에서 오는가**다.
- *"응 한번 만들어봐"* (가짜 데이터로 1단계 먼저)
- 계약: 진행 중. 돈 구조: *"계약 완료가 된다면 고민해보자"*.

## 핵심 정리 — 세 칸
| 칸 | 직접 올린 이용권 | 외부 공급처 상품 |
|---|---|---|
| 사용 처리 | 사장님 QR 스캔 | 공급처 시스템 → 결과를 받아오거나 이용일 지나면 자동 |
| 남은 수량 | 유어딜 | 공급처 |
| 환불 규정 | 유어딜 | 공급처 |

지갑·QR 화면·정산 원장은 이용권 그대로 쓴다. 공급처는 `SupplierProfile` 로 세 칸을 선언한다.
기존 교환권(KT 기프티쇼)도 오른쪽 열이지만 동작 중 머니 경로라 이 틀로 옮기지 않았다.

## 단계
| 단계 | 내용 | 상태 |
|---|---|---|
| 1 | 숙소 정보·날짜별 최저가를 사이드 테이블에 받아 두기(어드민만) | ✅ 코드(가짜 데이터) |
| 2 | 소비자 `/stays` 에 노출 + 빈방 검색(`Search Property`·`Search Property Detail`) | 계약·돈 구조 뒤 |
| 3 | 예약 직전 환불 규정 → 결제 → `Create Reservation` · 실패 시 자동 환불 · 취소 연동 | 머니 경로 — staging 실결제 |

## 1단계 구조 (SSOT `src/worker/utils/external-supply/`)
- `types.ts` — 공통 모양(`ExternalSupplier`·`SupplierProfile`·세 칸 타입)
- `onda/onda-types.ts` — 온다 문서 응답 모양 · `onda-map.ts` — 공통 모양으로 변환 · `onda-mock.ts` — 가짜 데이터(`[샘플]`, 사진 없음)
- `onda/onda-supplier.ts` — `ONDA_API_KEY` + `ONDA_API_BASE_URL`(https) 둘 다 있으면 실제 호출, 아니면 가짜
- `store.ts` — 테이블 `external_supply_listings`·`external_supply_prices`, 동기화(한 번에 최대 15곳, `nextOffset`), 실제 첫 동기화 때 가짜 행 삭제
- `registry.ts` — 공급처 목록(새 공급처 = 한 줄)
- 어드민 API `src/features/admin/api/admin-external-supply.routes.ts`:
  `GET /api/admin/external-supply` · `POST /api/admin/external-supply/onda/sync?offset&limit&days` · `GET …/onda/listings` · `GET …/onda/listings/:id`

## 키를 받는 날 할 일
1. Cloudflare Pages `ur-live` 시크릿에 `ONDA_API_KEY`, 일반값에 `ONDA_API_BASE_URL`(온다 담당자가 알려주는 개발 환경 주소) — ops 워크플로 경유.
2. 이 환경 네트워크가 그 주소를 막으면 허용 목록에 추가.
3. `POST /api/admin/external-supply/onda/sync` → `mode:"live"`, `removedMockRows>0` 확인 → `nextOffset` 이 null 이 될 때까지 반복.
4. 실제 응답이 문서와 다른 필드가 있으면 `onda-map.ts` 와 시험의 문서 예시를 같이 고친다.

## 이 문서가 못 정한 것
- 돈 구조(공급가 + 유어딜 마진 · 정산 주체) — 계약 뒤 대표 결정.
- 사용 처리 방식 — 지금 프로필은 `auto_after_date`(이용일 지나면 자동). 온다 예약 상태 조회로 바꿀지는 3단계에서.
