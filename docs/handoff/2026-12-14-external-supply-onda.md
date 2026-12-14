# 외부 공급처 연결 1단계 — 온다 숙박 (2026-12-14)

레일: 🎟️ 유어딜(숙소 이용권) · 머니 경로: 없음 · 롤백: revert(사이드 테이블 2개만 남음, 무해)

## 1. 이어받는 세션의 첫 액션 (대표가 이 작업을 이어서 하라고 했을 때만)
- 온다 키 발급 여부를 대표에게 확인 → 받았으면 `docs/design/external-supply-onda.md` "키를 받는 날 할 일".
- 판정: `POST /api/admin/external-supply/onda/sync` 응답 `mode:"live"`, `saved>0`, `failed:[]`.

## 2. 완료분
- 공통 틀 + 온다 어댑터(가짜/실제) + 사이드 테이블 동기화 + 어드민 API 4개 — PR tobe2111/ur-live#2591, 머지 `b27b4b2e`.
- [E4] 라이브(2026-12-14 15시대 KST): `GET /api/admin/external-supply` → onda `mode:mock` · `POST …/onda/sync?days=14` → saved 4 · prices 56 · failed 0 · 목록에 [샘플] 4곳 최저가 붙음. 라이브 사이드 테이블에 [샘플] 4곳이 남아 있다(실제 키로 첫 동기화 때 자동 삭제).
- 가드 `src/tests/unit/external-supply-onda-2026-12-14.test.ts` 22건. 주입 2건(인증 헤더에 Bearer 붙이기, store 에 products 참조) 모두 빨강 확인 후 복원.

## 3. 이번에 틀렸던 판단
- 처음에 "온다 숙소는 날짜 예약이라 이용권과 다르다, 숙소 탭에만" 이라고 보고했다 → 틀림. 숙소는 2026-11-03 부터 이용권 뼈대(`stay-voucher-unify.ts`). 차이는 카테고리가 아니라 **외부 공급 여부**(세 칸)다.
- 서브에이전트 WebFetch 는 `developers.onda.me` 를 DNS 실패로 못 읽었다. Firecrawl 스크레이프로는 읽힌다.

## 4. 남은 결정
- 돈 구조(공급가·마진·정산) — 대표 *"계약 완료가 된다면 고민해보자"*.
- 온다 API 실제 주소(base_url)는 문서에 `{base_url}` 로만 있다 — 담당자에게 받아야 한다.

## 추가 (같은 날 2차)
- 대표 *"실제로 고객이 보는 페이지에선 보이면 안되지 가짜 데이터"* → 라이브 실측 손님 화면 [샘플] 0건 + 가드(어드민 밖에서 공급처 표를 읽으면 `source_mode='live'` 필수) — PR tobe2111/ur-live#2601.
- 대표 *"온다 숙소를 기존 유어딜 숙소 이용권 페이지랑 다르게 구별하고 싶지 않은데"* → 2단계 설계를 "같은 숙소 화면, 다른 곳 넷(QR→예약번호 · 환불 규정 · 숙소 안내 · 사장님 버튼)" 으로 정리(`docs/design/external-supply-onda.md`).
- 어드민 화면 `/admin/external-supply`(메뉴: 유어딜 상품 그룹 'KT Alpha' 아래).
