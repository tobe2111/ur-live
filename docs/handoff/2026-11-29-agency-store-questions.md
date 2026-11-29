# 2026-11-29 · 에이전시(wangja_ppoya) 질문 처리 — 요율 · 사용 불가 날짜 · 이용 조건 칸

## 완료분
- 라이브: 휴일도 부산점(seller 30) 채널 direct → brokered(5%). 결재 기록 `docs/decisions/2026-11-29-agency-link-brokered-and-unusable-dates.md`.
- 코드(이 PR): 에이전시가 맡으면 brokered(`agency-link-channel.ts`) · 사용 불가 날짜(`shared/voucher-unusable-dates.ts`, 워커 `voucher-unusable-dates.ts`,
  설정 API `seller-unusable-dates.routes.ts`, 화면 `UnusableDatesField.tsx`, 손님 표시 `UsageGuide`) · 이용 조건 칸 접힘 밖으로.
- 가드 `src/tests/unit/voucher-unusable-dates-2026-11-29.test.ts`(10건, 되돌려-검증 확인).

- 에이전시 이름 갱신: 마이 제목이 로그인 때 저장한 이름을 계속 썼다(이름 변경 후에도 '뽀야네 하우스'). `/me` 응답 뒤 저장값 갱신(`refreshStoredAgencyProfile`).
  '뽀야네 하우스' 는 라이브 DB 어디에도 없음(실측) — 그 기기에 남은 옛 값이었다.

## 틀렸던 판단
- 처음엔 "초대 링크로 들어온 매장만" 고치면 된다고 봤는데 맡김이 시작되는 길이 셋이었다(링크 · 링크로 대기 수락 · 에이전시 화면 수락).
- `payout-cycle-full` 시험이 "에이전시 연결 뒤에도 10%" 를 기대값으로 박고 있었다 — 작성자가 note 로만 남긴 상태였다.

## 남은 것
- 에이전시 프로필 사진 기능 없음(첫 글자 동그라미) — 만들지 대표 판단.
- 휴일도 부산점 상품 3123 의 조건 문구는 '설명' 칸에 있다 — 사장님이 '이용 조건' 칸에 다시 적고 사용 불가 날짜에서 12월 25일을 고르면 된다.
- 데모 딜 약 150개의 '응모' 배지(에이전시가 "사장님들이 실제 진행 중인지 물을 것" 이라고 우려) — 대표 판단 대기.
- 에이전시 연결이 끝날 때(ended) 채널을 되돌리는 규칙은 없다(이번 범위 밖).

## 2026-11-29 후속 — 에이전시 프로필 사진 (대표 *"1. 응모 배지는 둬줘. 2. 응 만들어줘"*)
- 응모 배지: **그대로 둔다**(대표 확정 — 다시 묻지 말 것).
- 프로필 사진: `agency-avatar.routes.ts`(POST/DELETE `/api/agency-console/avatar`, 관리자만, 첫 바이트로 이미지 판정, R2 `uploads/agency-avatar`,
  주소는 새 표 `agency_profile_media` — `agency_accounts` 컬럼 추가 없음). `/me` 의 `agency.avatarUrl` · 초대/제휴 링크 GET 의 `agencyAvatar`.
  화면: `AgencyAvatar`(사진/첫 글자) — 마이 머리 · 에이전시 정보(`AgencyAvatarField` 올리기·내리기) · 초대 링크 화면.
- 시험 `agency-avatar-2026-11-29.test.ts`(실제 라우트 + 라이브 구조 DB + 가짜 R2, 되돌려-검증 확인).

## 2026-11-29 후속 — 유효기간 괄호 (에이전시 *"12/31로 정해 둔 상품이라 12개월 동안 쓸 수 있는 걸로 헷갈리실 것 같아요"*)
- `UsageGuide`: 매장이 정한 날짜가 12개월 상한 안이면 "(최대 구매일로부터 12개월)" 을 빼고 "12월 31일까지 사용" 만. 상한보다 먼 날짜면 괄호 유지(실제 기한이 12개월이라). 날짜 없음은 그대로.
- 시험 `usage-guide-expiry-paren-2026-11-29.test.tsx`(되돌려-검증 확인).
