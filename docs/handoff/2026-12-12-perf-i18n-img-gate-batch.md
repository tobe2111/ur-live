# 2026-12-12 — 성능(첫 글자·밀림) · i18n · raw img · CI 게이트 묶음

브랜치 `perf-batch-2026-12-12`(로컬 전용, push·PR 안 함 — 호출 세션 지시). 기반 `origin/main` 71c9bb97a.
레일: **소비자(유어딜)** 화면 + CI 검사. 머니 경로 접촉 **없음**. 롤백 = 커밋 단위 revert.
SEO 메타·noscript 빌더(src/worker 의 landing-seo·seller noscript·region/stays/vouchers 메타·/pass 설명·h1)는
**다른 세션 영역이라 손대지 않았다**(`seller-public-payload.ts` 도 그래서 무수정 — 상한 8 은 공용 상수 파일을 새로 두고 시험으로 대조).

## 1. 이어받는 세션의 첫 액션 (대표가 이 작업을 이어서 하라고 했을 때만)

1. 이 브랜치를 PR 로 올려 머지·배포한 뒤 라이브 실측:
   `node scripts/measure-live-vitals.mjs /pass/3066 /s/store_mt9rvbhg1i6 /pass/3123`
   - 기대: `/pass/3066` CLS 0.037 → ≈0 · `/s/store_mt9rvbhg1i6` CLS 0.088 → ≈0.
   - ⚠️ 상세 응답은 엣지 캐시(15분)라 `fcfs_enabled` 가 실린 응답은 배포 후 최대 15분 뒤에 보인다 — 그 전에 재면 옛 값이다.
2. `/pass/3123` 은 **코드로 안 고쳐진다(데이터)**. 그 상품(seller_id 30, 2026-11-29 등록)의 사진을 셀러 화면에서 **다시 올려야**
   첫 화면이 서버에서 그려진다. 다시 올린 뒤 같은 명령으로 FCP 가 0.5~0.8초대인지 본다. 판정: 응답 HTML 크기 277KB → 70KB 안팎,
   `__SSR_INITIAL_DETAIL__.image_url` 이 `data:` 로 시작하지 않을 것.
3. 공개 `GET /api/_healthcheck/cron` 에 `paused` 가 보이는지(`["ads"]` 또는 `["ads:company"]` 등).

## 2. 완료분 (E2 — 로컬 검증까지. 머지·배포·라이브 판정 전)

| 커밋 | 내용 |
|---|---|
| 64953fbbe | 사진 편집기 업로드 실패 시 data URL 로 저장하던 폴백 제거(→ 실패 토스트). /pass/3123 의 원인 경로 |
| 9f1de96e2 | 상세 응답에 `fcfs_enabled`/`fcfs_deadline` 을 싣고, 응모 칸을 응답 전부터 같은 높이로 비워 둔다 |
| 5d87bc609 | `/s/` 시드에 이미 실린 상품(상한 8)을 첫 렌더에 쓰고, 상한 미만이면 목록 재요청을 건너뛴다 |
| 9ddf35738 | 위 세 가드의 주입 3건 등록(전부 빨강 확인) |
| 37e280b55 | ja/zh/es/fr 에 `wallet.callBooking.*` 18 + `pass.usageGuide.callBooking*` 2 = 언어당 20키 (누락 80 → 0) |
| fbe1c5832 | 소비자 raw `<img>`: ContentViewer 1건 cfImage+onError · 오탐 3건(`<Thumb src>`·`<StoreThumb src>`)은 검사를 `<img>` 태그만 보게 · RuleEditor 는 대시보드 전용이라 `raw-img-ok` 표시 |
| 642c93a06 | `check-surface-role-leak`: 빌드 산출물 없음 = 로컬 "판정 불가"(exit 0, 실제 파일명) · CI 에선 여전히 실패 · 빈 맵 한 줄(`= {}`) 파싱 수정 |
| 8b16f3512 | verify.yml 에 raw img(strict)·i18n 6개 언어 동기화 단계 추가 |
| aa0a0c7c5 | 공개 cron 헬스에 `paused` 필드(고정 라벨만, `ok` 무관) |

검증: 관련 vitest 전부 통과 · `tsc --noEmit`(앱·워커) exit 0 · `check-i18n-sync` 0 · `STRICT_RAW_IMG=1 check-consumer-img-cfimage` 0 ·
`check-local-ci-parity`·audit/guard/gate 레지스트리 ✅ · 주입(`check-guard-mutations --only`) 전부 빨강. `npm run build` 전체는 안 돌렸다(CI 몫).

## 3. 이번에 틀렸던 판단

- **"/pass/3123 은 캐시 문제일 것"** — 아니었다. 두 상세 모두 `x-ssr-status: DETAIL:edge-hit`. 차이는 **시드 크기**(277KB vs 71KB)였고,
  `image_url` 이 `data:image/webp;base64`(12.8만 자, 959×1280 = 사진 편집기 압축 규격)라 SSR 첫 화면 빌더가 의도대로 **건너뛰어**
  로더만 그려졌다. 원인은 업로드 실패 시 data URL 로 조용히 저장하던 폴백.
- **raw img 5건이 전부 진짜라고 본 것** — 3건은 검사의 오탐(`src={` 앞 태그가 `<img` 가 아닌 컴포넌트, 그 컴포넌트가 이미 cfImage+onError).
- **surface-role-leak 의 "형식이 바뀌었다"** — 형식 변경이 아니라 워커만 빌드한 산출물(`= {}` 한 줄)을 파서가 못 읽은 것.
- 커밋이 "check-guard-mutations 실행 중" 으로 막히는 것은 **다른 세션의 주입 실행**이었다(머신 전역 검사). 끝날 때까지 기다렸다 커밋.

## 4. 남은 결정/대기

- `/pass/3123` 사진 재업로드(데이터 수정 — 셀러 또는 운영). 코드 수정은 재발 방지까지만.
- 같은 상품의 `discount_rate: 0`(28,000 / 정가 40,000) — 표시 불일치로 보인다. 손대지 않았다(범위 밖).
- 다른 키들의 `[TODO:ja]` 표식은 그대로(범위 밖).
- 라이브 E4 실측(위 1번)은 머지·배포 후.
