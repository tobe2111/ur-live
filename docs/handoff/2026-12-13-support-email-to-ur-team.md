# 2026-12-13 — 고객 문의 주소를 jiwon@ur-team.com 으로 변경

## 왜
대표가 기존 지메일(urteam.corp@gmail.com)의 메일·자료를 jiwon@ur-team.com 계정으로 옮기는 중이라,
고객·사장님에게 보이는 문의 주소도 새 주소로 맞춤(대표 "개선점도 다 해줘", 2026-12-13).

## 한 것
- SSOT `src/shared/support-contact.ts` 의 `SUPPORT_EMAIL` → `jiwon@ur-team.com`.
- 같은 문구가 직접 적혀 있던 곳: FAQ, 6개 언어 `faq.supportEmailValue`, 판매자 대기 화면, 탈퇴 완료 화면,
  시스템 메일·판매자 가입 메일·대량 메일 하단, 판매자 일일 리포트·서류 독촉 메일, 제휴 제안 메일 발신 정보 줄, LICENSE, README.
- 가드: `support-email-alive-2026-10-18.test.ts` 에 옛 지메일 재유입 차단 추가.
- 변경 전 시험 메일을 jiwon@ur-team.com 으로 보냄(반송 여부는 대표 지메일에서 확인).

## 바꾸지 않은 것
- 보고 받는 주소(REPORT_TO 등 비밀값·설정), 로그인 계정, 메일 발송 계정 설정 — 대표가 메일 옮기기 후 따로 정함.
- `docs/` 의 옛 기록 문서(역사 기록이라 그대로 둠).

## 이번에 틀렸던 판단
- 없음.
