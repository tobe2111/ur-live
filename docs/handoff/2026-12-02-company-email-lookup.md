# 2026-12-02 사업자등록번호 → 업체 이메일 조회 통로 (유어애즈 → ur-team.com 연결)

**서비스**: 유어애즈(업체 풀). 머니 경로 접촉 없음. 롤백 = revert(읽기 전용 라우트 하나).

대표: *"네이버 광고주 이메일 수집 이라는 세션에서 모으고 있는 DB에 이메일을 대조해서 붙혀줄 수 있어?"* →
*"ur-team.com 어드민에서 모으고 있을거야. 거기에 이메일정보를 붙혀주면 돼."* → 방법 **A(자동 연결)** 선택.

## 한 것
- `POST /api/admin/partner-pool/email-lookup` `{ business_nos: string[], all?: boolean }` (어드민 JWT · 읽기 전용 · 한 번에 500개)
  - 응답 `{ success, requested, valid, matched, sources, matches: [{ business_no, email, source, company_name }] }`
  - 기본은 공공 원부 출처(`commerce`·`govreg`·`registry`)만. `all: true` 면 홈페이지 수집분도.
  - 살아 있는 행만(active=1 · 병합 안 됨). 내린 행(폐업·보류)의 이메일은 안 나간다.
- 파일: `company-email-lookup.ts`(규칙·SQL) · `partner-pool-email-lookup.routes.ts` · 시험 `company-email-lookup-2026-12-02.test.ts`(8) · 주입 4.

## 실측(라이브 업체 DB, 2026-12-02)
- 번호+이메일 둘 다 있는 행 82,218 → 그중 살아 있는 행 55,339(번호 열쇠 `b:` 55,336). 출처: commerce 55,273 · govreg 34 · web 27 · kakao 1 · registry 1.
- `company_key IN (SELECT … json_each)` 는 라이브 플랜이 `idx_company_leads_list_order (active=?)` + 블룸 필터 = 70만 행 훑기.
  `json_each … CROSS JOIN` 으로 뒤집으면 `sqlite_autoindex_ad_company_leads_1 (company_key=?)`. 시험이 플랜을 고정한다.

## 이번에 틀렸던 판단
- 첫 판은 라우트를 통계 캐시 폐기 미들웨어 **뒤**에 달았다 — POST 라서 조회할 때마다 업체 통계 캐시를 폐기할 뻔했다. 인증 뒤 · 폐기 앞으로 옮겼다.

## 남은 것
- **ur-team.com 쪽은 이 세션이 못 만든다**(`tobe2111/website` 저장소 추가가 권한 설정에서 거부됨). 그쪽에서 할 일:
  광고주 표의 사업자등록번호를 500개씩 이 통로에 보내고 돌아온 이메일을 칸에 채운다. 그 세션의 "DB 어디에도 이메일이 없다" 시험은 대표 결정에 맞게 바꿔야 한다.
- 인증: 지금은 유어딜 어드민 로그인 토큰이다. 다른 서비스 서버에 최고 관리자 계정을 넣는 것은 권한이 넓다 → 조회 전용 계정/열쇠가 필요한지는 대표 판단.
- 이어받는 세션의 첫 액션(대표가 이어서 하라고 했을 때만): 배포 후 실제 번호 1건으로 `matched ≥ 1` 확인.

---

## 2차 (같은 날) — 대표 *"하루에 약 2000개씩 모은다는데 그거 최대한 이메일을 모두 매일 찾아내서 붙히고싶은데"* → "1,2 모두"

1차(조회 통로)는 #2555 로 머지됐다. 2차:
- **못 찾은 번호 → 원부 단건 조회 대기열** `ad_bizno_lookup_queue`(업체 DB). 조회 때 풀에 번호 행이 **아예 없는** 것만 쌓는다.
  통신판매 레인(2시간마다, `lane-alarm-runners.ts` `collect-commerce`) 뒤에 `processBiznoQueue` 가 최대 150개를 8개씩 묻는다.
  결과는 `platform_settings.ads_bizno_lookup_stats`.
- **조회 전용 열쇠 입구** `POST /api/partner-email-lookup` (헤더 `X-Lookup-Key`). 발급 `POST /api/admin/partner-pool/email-lookup/key`
  (어드민 · 한 번만 보임 · 재발급 시 옛 열쇠 즉시 무효 · 해시만 저장 `ads_email_lookup_key_sha256`).
- 실측 근거: 원부 264만 중 우리 풀 57.7만(22%) · 그중 이메일이 안 가려진 것 14%. 그래서 대기열이 늘려 주는 양은 크지 않다.

### 이번에 틀렸던 판단
- 첫 판은 PR 머지 여부를 확인하지 않고 같은 브랜치에 이어 쌓았다 — 머지된 브랜치는 main 에서 다시 따야 한다.

### 판정 대기 (배포 후)
- **원부 API 가 `brno` 필터를 받는지 모른다**(이 환경은 data.go.kr 차단). `ads_bizno_lookup_stats.filter_ignored=true` 면 필터 미지원 —
  그때는 대기열이 한 묶음(8개)만 묻고 멈추고 남의 업체는 저장하지 않는다. 다른 파라미터 이름(`bzmnRegNo` 등)을 시험할 것.
- 대기열은 ur-team.com 이 조회를 불러야 채워진다(아직 0).

---

## 3차 (같은 날) — 대표 *"기존 b2b 모집하는 건 보류하고 여기에 집중한다. 유료요금제지만 5달러 치의 이상으로 넘어서면 안돼.
## 스프레드시트도 만들어서 관리할텐데 거기에 같이 이메일 수집한다."*

2차(#2556: 원부 단건 조회 대기열 + 조회 전용 열쇠)는 머지됐다. 3차:
- **B2B 도메인 정지 스위치** `platform_settings.ads_paused_domains='company'`(`src/worker-ads/lane-domain-pause.ts`).
  DO 알람·cron kick 두 경로가 본다. 인플루언서는 안 멈춘다. 면제: `collect-commerce`(정지 중엔 수집을 건너뛰고 단건 조회만) · `silence-digest`(관측).
  정지 표식 하트비트에 `paused_domains=` 를 실어 침묵 감시가 멈춘 B2B 레인을 경보 대신 '일시정지 중' 으로 분류.
  켜고 끄기: 어드민 설정 저장 `PUT /api/admin/tools/settings {"ads_paused_domains":"company"}` (해제는 빈 값).
- **광고주 이메일 시트** `src/features/marketing/api/advertiser-email-sheet.ts` — `platform_settings.ads_sheets_id_advertiser` 시트의
  `광고주` 탭: A 사업자등록번호 · B 업체명 · G 메모는 사람 칸(안 씀), C 이메일 · D 출처 · E 확인일 · F 상태를 매시간 채운다
  (`sheets-sync-pools` 레인 뒤, 게이트 `ADS_SHEETS_SYNC_ENABLED`). 상태: 찾음 · 찾는 중 · 공공데이터에 없음 · 공개 이메일 없음 · 폐업·보류 · 번호 확인 필요.
- 비용 실측(CF GraphQL, 11월 한 달): D1 읽은 행 85억(포함 250억) · 쓴 행 3,026만(포함 5,000만) · Workers CPU 351만 ms(포함 3,000만) ·
  **DO 요청 123.5만(포함 100만 — 23.5만 초과 ≈ $0.04)**. B2B 레인 정지로 DO 알람 요청이 준다.

### 이번에 틀렸던 판단
- 주입 하나("시트가 풀에 있는 번호를 대기열에 올린다")는 enqueue SQL 의 NOT EXISTS 가 이미 막아 시험이 통과했다 — 빼고 기록만 남김.

---

## 4차 (2026-12-05) — 대표 *"지금 제대로 수집 안되던데"*

실측(12-05 22:42 KST):
- 유어딜 쪽: B2B 정지 동작(`paused_domains=company`, collect-company 마지막 회차 12-02). **ur-team.com 에서 온 미매칭 번호 0건**(대기열 0행) · 단건 조회 회차는 돌지만 picked=0.
- 시트 '광고주' 탭: 머리줄만 새 판(C '광고 종류' 추가)으로 바뀌고 2행부터 12-02 수동 84곳 그대로(사업자번호 칸 비어 있음) → **병목은 ur-team.com 쪽 수집/시트 쓰기**. 그쪽 세션에 수치 요청함.
- 하루 읽기 예산(2억 행)은 여전히 매일 초과(top = collect-neis, 매장후보 레인) → 초과 뒤엔 유어애즈 레인 전체 정지.
- **DO 요청 과금**: ur-ads 알람 DO 요청 하루 6.2만 → B2B 정지 뒤 7.3만(한 달 약 200만, 포함 100만). 원인: 정지 세 갈래(전체·예산·도메인)가 유료 기본 간격 1분 뒤 다시 깨어 공회전. → `pausedWakeAt`(다음 UTC 정시+20초)로 수리.

### 이번에 틀렸던 판단
- 3차에서 "B2B 레인을 멈추면 DO 요청이 준다" 고 보고했다 — **반대였다.** 멈춘 레인도 분마다 깨므로 줄지 않고, 오히려 자기 간격이 긴 레인이 1분 간격으로 바뀌어 **늘었다**(6.2만→7.3만). 정지 경로의 재기상 간격을 보지 않고 결론을 냈다.

---

## 5차 (2026-12-05 밤) — website 세션 실측 "23개 물음 → matched 0 · queued 23 · 처리 0"

- 원인: 대기열은 통신판매 레인(2시간 간격) 뒤에서만 돌고, 하루 읽기 예산이 오후에 차면 그 레인도 다음 날 09시까지 멈춘다 → 사실상 처리 0.
- 수리: `/api/partner-email-lookup` 이 못 찾은 번호(최대 100)를 **요청 때 바로** ur-ads `/__ads/bizno-lookup-now`(서비스바인딩)로 원부에 묻는다.
  같은 호출로 요청 번호 전부(최대 500)의 **국세청 영업 상태**(계속·휴업·폐업)와 **가려진 이메일 여부**(`masked`)를 돌려준다.
  그 경로는 정지·예산 게이트 면제(사람이 기다리는 조회 — 읽기는 번호 수만큼). 못 물은 것만 대기열로.
- 응답 추가 필드: `looked_up_now`, `masked: string[]`, `status: {번호: '계속'|'휴업'|'폐업'}`, matches[].status.
- ⚠️ 원부 API 가 brno 필터를 받는지는 배포 후 첫 호출로 판정(필터 무시면 `filter_ignored` → 멈춤).

## 6차 (2026-12-06 새벽) — 즉시 조회 라이브 판정 + 나라장터 2차 원부

- **#2560 라이브 판정(E4)**: 대기 번호 30개 → looked_up_now 30 · matched 4(13%) · none 26 · masked 0 · 국세청 30건 '계속'. 원부 API 는 brno 필터를 받는다(같은 번호 검사 통과).
- 26/30 이 통신판매 원부에 없음 → 가맹 본부·서비스업은 통신판매 신고를 안 한다. 그래서 **나라장터 조달업체 원부**(UsrInfoService02 `emailAdrs`)를 2차로 붙였다.
  ⚠️ 번호 조회 파라미터(`inqryDiv=3&bizno=`)는 추정이다 — 같은 번호 검사 + 필터 무시 시 멈춤으로 막고, 배포 후 라이브 1회로 판정한다.
- 대표 질문 *"실제 홈페이지 푸터에 이메일이 있는데 수집을 못하는건지"* → ur-team.com 하단 읽기는 이메일을 **일부러 지운다**(`noEmail`, 정보통신망법 제50조의2). 
  ⚠️ 같은 이유로 유어애즈 업체 풀의 `contact_source='homepage'` 이메일(약 7,300건, webkr·local 크롤)도 같은 법적 쟁점이 있다 — 대표에게 보고함.

## 7차 (2026-12-06 새벽) — 하단 이메일 동의 기반 수집 · 나라장터 판정
- website#315(머지): 하단 이메일 유무 표시 + 시트 '수집 동의' 탭 기반 동의한 곳만 주소 수집. 결정 기록 `docs/decisions/2026-12-05-powerlink-footer-email-consent.md`.
- #2561 나라장터 2차 조회 라이브 판정: 나라 등록·이메일 보유 번호 5개 포함 30개 → govreg 0건 → `inqryDiv=3&bizno=` 파라미터가 맞지 않는 것으로 추정(필터 무시 or 빈 응답). 잘못 붙는 일은 없음. 다음: 응답 원문(코드·항목 수)을 남기는 진단을 붙여 파라미터를 찾는다.
- B2B 도메인 정지 해제(대표 *"B2B DB 멈췄던 것도 다시 재개해"*) — `ads_paused_domains` = ''.
