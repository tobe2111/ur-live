# 카카오(다음) 수집 + 네이버 수집 확장 (2026-12-06)

[E3] 코드 머지·배포 단계. 라이브 판정(E4)은 배포 후 진단으로.

대표 지시: *"구글, 카카오 검색광고도 넓혀줘. 근데 매체마다 따로 수집. 네이버쪽 DB 수집은 더 할 것 없어?"* → *"카카오부터 만들고 네이버 1,2번도 같이 해줘"*. (구글은 서버측 크롤 불가 — 봇 차단·JS·ToS로 제외.)

## 완료분

- **카카오(다음) 검색광고 수집** — `tobe2111/website` PR #336 (base `claude/seocho-merchant-website-muv3ws`).
  - `cloudflare/src/powerlink.js`: `fetchDaumAds`/`parseDaumAds`(리다이렉트 rc/rd.search.daum.net 안 진짜 주소 추출 · 스마트스토어·대형몰 제외) · `AD_TYPE.daum='다음'` · `DAUM_RANK=200` · `collectKeyword` 가 `daumEnabled(db)` 일 때만 3번째 매체로 합침.
  - **기본 꺼짐 + 진단**: 다음 광고 HTML 구조는 이 환경 프록시가 막아(daum.net CONNECT 403) 못 봄 → 켜면 돌 때마다 `powerlink_daum_diag`(읽은 광고 수·'광고' 표시 수·화면 조각) 기록. 운영사 콘솔 매체 패널에서 보고 맞춘 뒤 켬. 라우트 `/super/powerlink/daum-mode`.
- **네이버 #2 하단 사업자번호 읽기** — 같은 PR. `findBizNo` 가 하단에서 못 찾으면 페이지 전체에서 `3-2-5` 패턴을 검산(validBizNo) 보장으로 한 번 더 읽음. (merge 때 다른 세션의 ③-2 스크립트 데이터 패턴과 둘 다 유지.)
- **네이버 #1 나라장터** — `tobe2111/ur-live` 브랜치 `claude/sharp-ptolemy-aiqboa`.
  - 🩸 **오진 정정**: "param 틀려서 0건" 이 아니라 **나라장터 getPrcrmntCorpBasicInfo02 엔 이메일 칸이 아예 없다**(조달청 OpenAPI 참고자료 1.1 · UsrInfoService02 swagger 실측 — raw.githubusercontent.com/Electerior/g2bmaster-backend). 파라미터(inqryDiv=3&bizno=숫자)는 명세 예시와 동일해 맞았다. 전에 읽던 `emailAdrs` 는 존재하지 않는 칸.
  - `naraByBizno`: 이메일 대신 홈페이지(hmpgAdrs)·전화(telNo)·대표자(ceoNm) 보강. `lookupBiznoNow` 는 나라장터로 email 설정 안 함(통신판매 원부로만). 진단 `ad_nara_diag`.

## 이번에 틀렸던 판단 (제일 값짐)

- **나라장터로 이메일을 얻을 수 있다**는 전제가 틀렸다. 이전 세션(2026-12-05)이 `emailAdrs` 필드를 가정해 코드·테스트를 썼지만 그 칸은 공공 명세에 없다. ⇒ 공공 API를 쓰기 전 **swagger/참고문서의 실제 응답 필드**를 확인할 것(raw.githubusercontent.com 으로 공개 레포의 명세를 읽을 수 있다).

## 이어받는 세션의 첫 액션 (대표가 "이어서" 라고 지정했을 때만)

1. website PR #336 머지·배포 후: 운영사 콘솔 `/super#media` 에서 카카오(다음) 수집 켜고, 5분 뒤 '진단'의 "읽은 광고 N개" 확인. 0이면 거기 '화면 조각'을 보고 `parseDaumAds` 의 블록/리다이렉트 정규식을 맞춘다.
2. ur-live 배포 후: `ad_nara_diag` 설정을 어드민 D1로 조회해 나라장터 응답 필드(hmpgAdrs 등)가 실제로 오는지 확인.

## 남은 결정/대기

- 구글 검색광고: 서버측 수집 불가로 제외함(대표 재지시 없으면 유지).
