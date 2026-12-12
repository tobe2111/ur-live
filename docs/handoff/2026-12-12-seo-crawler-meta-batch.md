# 2026-12-12 크롤러 메타·본문 일괄 수리 (유어딜 소비자 SEO)

**서비스**: 유어딜(소비자) 표면의 크롤러용 메타·noscript 본문. 머니 경로 접촉 없음.
**출처**: 2026-12-12 라이브 Yeti(네이버) UA 실측에서 나온 여섯 항목.
**브랜치**: `seo-batch-2026-12-12` (로컬 커밋만 · 푸시·PR 은 부모 세션 몫).
**증거 등급**: [E2] 검증됨(tsc · vitest · 되돌려-검증 · 주입). 배포 전이라 E3·E4 아님.

## 1. 이어받는 세션의 첫 액션 (대표가 이 작업을 이어서 하라고 했을 때만)

배포 뒤 Yeti UA 로 아래를 다시 재서 E4 판정을 낸다. 한 표면당 한 줄씩 결과를 적는다.

```bash
UA='Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)'
for p in /pass/3123 /u/jiwon1228 /privacy /terms/seller "/vouchers?category=치킨" /blog /region/서울 /stays/2944 /faq; do
  html=$(curl -sS -A "$UA" "https://urdeal.kr$p")
  d=$(printf '%s' "$html" | grep -o '<meta name="description" content="[^"]*"' | head -1 | sed 's/.*content="//;s/"$//')
  h1=$(printf '%s' "$html" | grep -o '<h1' | wc -l)
  echo "$p  desc=${#d}자  h1=$h1  | ${d:0:60}"
done
# 내부 링크: /region/서울 의 크롤러 HTML 에 약관·소개 링크가 생겼는가 (배포 전 0)
curl -sS -A "$UA" "https://urdeal.kr/region/서울" | grep -oE 'href="/(about|faq|privacy|terms/seller)"' | sort | uniq -c
```

판정 기준:
- 설명 80~160자 · h1 1개 · 단어 중간 절단 없음(/pass 는 끝이 문장부호나 완결 어절).
- /privacy 본문 3400자 이상 · /terms/seller 는 실제 조문.
- /region/서울 에 `/about` `/faq` `/privacy` `/terms/seller` href 가 각 1개 이상.
- 소비자 화면을 바꾼 PR 이라 CLAUDE.md 📏 절대로 `node scripts/measure-live-vitals.mjs /pass/3123 /region/서울 /stays/2944` 도 잰다(FCP·LCP·CLS 를 바꾸기 전 값과 나란히).

## 2. 완료분 (커밋)

| 해시 | 내용 |
|---|---|
| `4eaf43d96` | /pass 설명을 155자 경계에서 자른다(`clipMetaDescription`) · 단어 중간 절단 제거 |
| `870383f61` | /pass 제목 꼬리에 지역(`passTitleRegion`) · 같은 가게명 매장의 중복 제목 해소 |
| `612ec3af4` | 첫 화면이 h1 을 그리는 표면에서 noscript 의 h1 을 뺀다(`joinFirstScreenNoscript`, index.ts 9곳) |
| `c66908748` | 유어샵 /s/ · /u/ 설명에 진열 개수·상품·판매가(`shared/seo/ushop-description.ts`) 14~33자 → 130~145자 |
| `27e5d575d` | 위 두 커밋이 옮긴 식에 주입 앵커 둘 재조준 |
| `932bae38a` | /privacy · /terms/seller 크롤러 본문을 실제 정책 전문으로(`terms-noscript.ts`, privacy 하한 3400) |
| `fc84c4f69` | 짧던 메타 설명 전부 80~160자 · 서버와 클라를 한 벌로(지역·숙소·블로그·FAQ·교환권 칸) |
| `c3d60416f` | 얇은 랜딩·지역 화면에 화면이 실제로 보여 주는 내부 링크를 크롤러에게도 |

잠금 기록: `docs/locks/loading/2026-12-12-{single-h1-first-screen-join,ushop-meta-description,short-meta-descriptions,region-footer-noscript}.md`.
가드: `src/tests/unit/seo-crawler-meta-batch-2026-12-12.test.ts` + `scripts/mutations/seo-crawler-meta-batch-2026-12-12.mjs`.

## 3. 이번에 틀렸던 판단

1. **이모지 필터로 주입을 돌렸다가 폭주.** `--only` 에 한글·이모지를 넘길 때 `LC_ALL` 이 없으면 부분일치가 깨져 전수에 가깝게 돌았다. `LC_ALL=C.UTF-8` 을 붙인다.
2. **식을 옮기면 남의 주입 앵커가 낡는다.** 이번에 일곱 번 재조준했다(pass·landing·crawler-heading·legal·voucher-facet·geo·region-digest). 커밋 전에 `node scripts/check-stale-mutation-anchors.mjs` 를 반드시 돌린다.
3. **지역 링크를 `LANDING_LINK_PATHS` 에 넣은 첫 시도가 틀렸다.** 그 표는 자식 링크 ul 을 만드는데, `crawler-internal-links`·`region-child-links` 시험이 그 ul 에 지역·상품 링크만 있다고 가정한다. 지역 화면의 링크는 실제로 `SiteFooter` 에서 오므로 홈과 같은 푸터 noscript 를 붙이는 쪽이 정답이었다.
4. **`A || B + footer` 연산자 우선순위.** `+` 가 먼저 묶여 정적 표면(지역 허브)에서는 푸터가 조용히 빠졌다. 바깥 괄호로 고치고 그 실수를 주입 한 건으로 고정했다.
5. **숙소 주입이 처음에 안 잡혔다.** 시험 고정물의 본문이 비어 서버식과 클라식이 우연히 같았다. 긴 본문 고정물로 서버 대 클라 대조를 넣었다.
6. **`baseDesc is not defined` 가 조용했다.** 숙소 상세 메타가 예외로 null 을 돌려 기본 메타로 떨어졌다(에러 없음). JSON-LD 가 그 변수를 계속 쓰고 있었다.

## 4. 남은 결정·대기 항목

- **/gdpr 링크가 소비자 화면 어디에도 없다.** 크롤러에만 링크를 주면 클로킹이라 넣지 않았다. 화면에 링크를 둘지는 UI 판단(대표 또는 디자인 세션).
- **교환권 칸 h1 이 아직 일반어.** `/vouchers?category=치킨` 의 h1 은 '교환권' 그대로다(설명만 칸 이름을 싣는다). 화면 제목부터 바꿔야 해서 이번 범위 밖.
- **유어샵 noscript 가 핀을 먼저 본다.** 연결된 셀러 상품을 화면이 그리는 경우에도 크롤러 요약은 핀 우선이다. 설명(이번 수리)은 맞지만 본문 요약은 별도 확인 필요.
- **안 쓰이는 ko 로케일 키**: `faq.seoDesc` · `blog.listSeoDesc` (이제 SSOT 상수를 직접 쓴다). 정리는 다른 언어 파일과 함께.
- **/urshorts 메타가 보이는 한 줄보다 길다.** 앞부분은 화면 문장과 같고 뒤에 요약을 붙였다(시험이 앞머리 일치를 고정).
- **얇은 랜딩**(/experience · /join · /new-openings · /creators/apply · /area-report)은 본문을 늘리려면 없는 문구를 지어내야 해서 링크만 더했다. 본문 보강은 화면 문구부터 정해야 한다.

## 5. 후속: 첫 화면 실행 비용 회귀 수리 (같은 날, PR #2573 묶음 위)

**증상**: 이 배치와 성능 배치를 합친 브랜치에서 `check-exec-cost` 가 홈·홈(PC)·교환권·지도·유어샵·마이·에이전시 콘솔을 +4.1~5.1KB(허용 4)로 막았다.

**원인(실측)**:
- 설명 표(`consumer-surface-table.ts`)가 `<SEO>` 를 거쳐 모든 화면의 공용 청크 `lz-common` 에 실린다. 객체 하나라 어느 화면이든 표 전체를 실행했다(빌드 산출물에서 설명 문구만 7KB).
- 지역 설명 두 문장이 공용 상수 `constants/region-slugs.ts` 에 있어 역시 lz-common 에 실렸다.
- 성능 배치만 따로 빌드해 쟀더니 홈 318.8KB(기준 +3.5)였다. `app-utils +1.3` 은 이 배치가 아니라 성능 배치 쪽 증가였다. 이 배치의 몫은 lz-common 약 +1.0.

**처방**:
- 표 항목을 함수로 바꾸고, 읽을 때 그 항목 하나만 만들어 기억하게 했다(`lazyEntries`). 값과 서버·화면이 읽는 자리는 그대로다.
- `regionMetaDescription` 은 지역 화면 묶음인 `shared/region-page.ts` 로, 허브 설명은 `pages/region/region-hub-seo.ts` 로 옮겼다. 워커도 같은 파일을 import 한다.

**결과(실행 KB, 수리 전 → 후, 기준)**:
- 홈 319.9→315.3 (315.3) · 홈(PC) 395.6→391.0 (391.4) · 교환권 275.2→270.9 (271.1)
- 지도 327.4→322.7 (322.8) · 유어샵 268.7→264.0 (263.8) · 마이 322.3→317.6 (317.3) · 에이전시 405.8→401.1 (400.7)
- 성능 배치의 증가분까지 함께 흡수됐다.
- 받는 무게(brotli)는 홈 214.5→214.4로 늘지 않았다.

**틀린 판단**: 증가를 처음에 전부 이 배치 탓으로 봤다. 성능 배치만 따로 빌드해 대조하기 전까지는 몫을 나눌 수 없었다.

**가드**: `src/tests/unit/surface-table-lazy-2026-12-12.test.ts` + 주입 `scripts/mutations/surface-table-lazy-2026-12-12.mjs`.
