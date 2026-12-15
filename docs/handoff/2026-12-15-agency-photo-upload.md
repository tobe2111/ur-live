# 2026-12-15 — 에이전시 좌석 사진 업로드 403 (대표 신고 "업로드가 안돼 사진")

서비스: **유어딜(소비자) — 에이전시 콘솔이 여는 셀러 이용권 화면**. 머니 경로 접촉 없음. 롤백 = revert.

## 무엇이 틀렸나 (실측)
- 화면: 에이전시 콘솔 "우리 이용권" → 휴일도 부산점(상품 3123) 수정 → 사진 추가 → "업로드 실패".
- `agency_store_activity`: 에이전시 2 · 직원 2 가 3123 을 `PUT /products/3123` 로 여러 번 저장(12-14·12-15 10:20) — 저장은 된다.
- R2 `uploads/seller/30`·`uploads/sized/seller/30` 둘 다 **0개** — 이 매장 이름으로 올라간 사진이 한 장도 없다.
- 원인: `storeSeatGuard` 가 에이전시 좌석 토큰이 실린 **모든** `/api/*` 에 허용목록(`agency-product-scope.ts` OPEN)을 건다.
  사진 칸(`PhotoGalleryEditor`, 숙소는 `MultiImageUpload`)은 `/api/upload/image-sized` → `/api/upload/image` 를
  좌석 토큰으로 부르는데 둘 다 목록에 없었다 → 403 → "업로드 실패".
- 왜 시험이 못 잡았나: `agency-screen-api-coverage-2026-12-07.test.ts` 가 **`/api/seller/` 주소만** 훑었다.

## 고친 것
1. OPEN 에 `POST /api/upload/image` · `POST /api/upload/image-sized` 추가(파일 자리는 토큰의 매장 id 로 서버가 정한다).
   등록증·배너 영상 업로드는 그대로 닫힘(시험이 고정).
2. 시험이 모든 `/api/` 주소를 훑는다(주석 제외) + 공용 부품 `components/` 전체와 매장 전환(`utils/enter-store`)도 따라간다. 좌석 토큰을 안 싣는 호출은
   `NO_SEAT_TOKEN`(근거 필수), 일부러 막은 것은 `BLOCKED_ON_PURPOSE`. 새 호출은 셋 중 하나를 고를 때까지 빨강.
3. 넓힌 김에 드러난 것: 숙소 관리의 "링크 복사"(`/api/affiliate/link/stay/:id`)도 에이전시 좌석엔 403 — 버튼을 안 그린다.
4. `PhotoGalleryEditor` 실패 토스트가 서버 이유를 보인다("업로드 실패: …") — 다음엔 원인이 화면에 뜬다.
5. 주입 `scripts/mutations/agency-photo-upload-2026-12-15.mjs` 2건 빨강 확인.

## 남은 것
- 배포 뒤 휴일도 부산점(3123) 사진을 다시 올려야 base64 대표 사진이 진짜 파일로 바뀐다(카톡 카드 사진도 그때 고쳐진다).
- 진단 중 어드민 토큰으로 만든 시험 파일 4개가 R2 `uploads/user/10/2026-12/`·`uploads/sized/user/10/2026-12/` 에 있다(무해, 미삭제).

## 틀렸던 판단
- 처음엔 업로드 서버 자체를 의심해 어드민 토큰으로 직접 올려 봤다(200) — 서버는 멀쩡했고 차이는 **토큰 종류**였다.

## 2차 — 올라간 사진이 상품에 안 붙었다 (배포 뒤 19:57 실측)
- 배포 뒤 에이전시가 사진 4장을 올렸다: 업로드 12건 성공(4장 × 3크기, R2 `uploads/sized/seller/30/2026-12/` 4묶음), 이어 `PUT /products/3123` 성공.
  그런데 상품의 `images` 는 옛 base64 1장 그대로.
- 원인 ①: `GET /api/seller/products/:id` 가 `images` 를 안 돌려줬다 → 수정 화면 사진 목록 = 대표 1장. 사진 2장 이상인 상품 221개가
  수정·저장 한 번에 사진이 1장(+새 것)으로 줄어드는 길에 있었다(에이전시만이 아니라 모든 사장님).
- 원인 ②: `PUT` 이 `images` 10만 자 초과를 **조용히 건너뜀** — 3123 은 대표가 base64 128KB 라 목록이 한도를 넘어 사진만 빠지고 "저장됨".
- 고침: GET 에 `p.images` · PUT 은 초과 시 400 `FIELD_TOO_LARGE`(이유 문구). 시험 `edit-photos-load-2026-12-15.test.ts` + 주입 2건.
- 3123 조치: 배포 뒤 수정 화면에서 첫 장(옛 사진)을 지우고 새 사진을 다시 올려 저장. 이미 올라간 4묶음은 저장소에 남아 있다(무해).
