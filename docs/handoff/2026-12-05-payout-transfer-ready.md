# 2026-12-05 · 정산일 이체 준비 알림 + 은행 API 조사

## 완료분
- `src/worker/utils/payout-transfer-batch.ts` — 이체 파일에 실을 건 고르기(공용). 어드민 `transfer-csv` 가 이걸 쓴다(동작 동일).
- `src/worker/cron/payout-transfer-ready.ts` — 정산일(목) KST 08:05(`*/5` 캐리어 · 슬롯 `5 23 * * 3`) 대표 알림. 돈 무변경.
- 시험 `payout-transfer-ready-2026-12-05.test.ts`(실제 CSV 라우트와 건수 대조 · 계좌번호 미노출 · 상태 무변경 · 슬롯=정산요일 상수). 되돌려-검증 확인.
- `payout-account-unverified-2026-10-10.test.ts` ③ 을 공용 함수로 재조준(지키는 것 동일).

## 은행 API 조사(웹, 2026-12-05)
- 카카오뱅크: 공개 기업 송금 API 없음(제휴형) · 사업자 상품은 개인사업자용.
- KB국민: 기업 Open API 포털(obizapi.kbstar.com) — 기업인터넷뱅킹 가입 → 서비스 가입, 권한에 조회/이체·대량이체·급여이체.
- 하나: Open API 포털에 즉시·대량·급여 이체 · 테스트베드. NH농협: NH오픈플랫폼 입금이체. IBK: 포털에 예금주조회. 신한·우리: 확인 못 함.

## 틀렸던 판단
- 처음 쓴 시험이 `sellers.account_number` 를 넣었는데 실제 컬럼은 `bank_account`(라이브 구조 헬퍼가 잡아 줌).

## 남은 것
- 예금주 자동 확인: 예금주조회 API 계약 필요(대표).
- 은행 이체 API 계약 시: 이체 실행 + 결과로 송금완료 자동 표시.
