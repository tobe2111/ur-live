# 공개 API · MCP · 개발자 문서 1단계 (2026-12-14)

대표: *"API 문서 페이지를 만들어서 연동을 할 수 있게끔"* → *"토스페이먼츠처럼 MCP 도"* → *"응 하자. 1단계부터"* →
*"API 문서 페이지도 SEO, GEO 다 할 수 있게 해줘. 쉽게 AI로 구현도 할 수 있게끔"*.

서비스: **유어딜(소비자)** 의 조회 입구. 머니 경로 접촉 **없음**(읽기 전용). 롤백 = 끄개 `open_api_disabled=true`(503) 또는 revert.

## 만든 것
| 주소 | 무엇 |
|---|---|
| `/developers` | 개발자 문서. **서버가 HTML 을 다 그린다**(크롤러·AI 가 JS 없이 본문을 읽음). JSON-LD TechArticle·WebAPI·FAQPage·BreadcrumbList, canonical, OG, 복사 버튼, "Claude/ChatGPT 에서 열기" |
| `/developers.md` | 같은 내용 마크다운(코딩 AI 에게 주소 하나만 주면 됨) |
| `/api/open/v1/deals` · `/deals/:id` · `/categories` · `/openapi.json` | REST. 키 없음, CORS `*`(자격 없음), 에지 캐시 1~5분 |
| `POST /mcp` | MCP Streamable HTTP(상태 없음). 도구 `search_deals` · `get_deal` · `list_categories` (전부 readOnly). IP 당 분당 60 |
| `/llms.txt` | "개발자 (API · MCP)" 절 추가(`shared/developer-api.ts`) |
| sitemap | `/developers` 추가 |

코드: `src/features/open-api/`(open-deals = 외부 술어·응답 허용목록 SSOT · mcp-server = 순수 JSON-RPC 처리기 · developer-docs = 문서 원본 · open-api-public.routes) ·
`src/worker/index.ts`(라우트 마운트 + 이 경로만 전역 CORS 비켜 감) · 가드 `src/tests/unit/open-api-2026-12-14.test.ts`(33건, 주입 2건 확인).
어드민 가이드 섹션 `open-api-mcp-admin`(GUIDE_SEED_VERSION 88).

## 판단 기록
- **벌크 수확 차단을 그대로 따랐다** — 대표 2026-08-22 *"크롤링도 마찬가지"* + 결재 `archive/2026-10-19-ai-agent-channel.md`(검색어 필수·최대 10건).
  처음엔 limit 50·page 100 으로 짰다가 그 결정을 찾아 고쳤다: 검색어·지역(2자+)·위치 중 하나 필수, 최대 10건·5쪽. 카테고리만으로는 거부(사실상 전체).
- **데모 상품 제외** — 사이트 안에선 뒤 채움으로 보이지만 외부 AI 가 가짜 매장을 추천하면 안 된다(agent-search 와 같은 판단).
- **외부 검색 숨김(`search_noindex`) 상품 제외** — 오늘 생긴 스위치. 같은 이유로 기존 `/api/agent/search` 에도 숨김·정지 매장 제외를 넣었다(그쪽은 빠져 있었다).
- MCP SDK 를 안 썼다 — 메서드 4개뿐이고 워커 번들 예산. 스펙 협상(protocolVersion)·알림 202·GET 405·batch 거부를 손으로 구현.
- 문서를 React 화면이 아니라 서버 HTML 로 — SPA 면 크롤러 본문이 로더뿐(이 레포가 여러 번 잰 문제).
- 옛 `src/worker/openapi.ts`(라이브 방송·Firebase 시절, 프로덕션 빌드에서 DCE)는 건드리지 않았다 — 새 명세는 `open-api-spec.ts`.

## 2단계 — 파트너 API 키 (같은 날, 대표 *"2단계도 이어서 만들자"* · *"보안 문제도 신경 최대한 쓰면서"*)
| 무엇 | 내용 |
|---|---|
| `/account/api-keys` | 유저가 키를 만들고·보고·지우는 화면(`pages/ApiKeysPage.tsx`). 원문은 발급 직후 화면 메모리에만 |
| `GET/POST /api/open/keys` · `DELETE /api/open/keys/:id` | 키 관리(카카오 세션, 전역 CORS). POST 는 JSON 만(폼 CSRF 차단)·시간당 10회 |
| `GET /api/open/v1/partner/me·deals·stats` | `Authorization: Bearer urk_…` 로만. 서버 전용(CORS 없음·사전요청이 Authorization 불허), no-store |

**보안 요점**: 원문 미저장(SHA-256 해시만, 표 `user_api_keys`) · 한 사람 활성 3개 · 회수 즉시 무효 · 정지/탈퇴 계정 키 무효 ·
키당 분당 120 · IP 인증 실패 분당 20 · 쿼리스트링 키 거절(노출 안내) · 실패 이유 구분 안 함 · 회수/목록 user_id 조건(IDOR) ·
성과는 합계만(주문·구매자 없음) · last_used_at 5분에 한 번만 쓰기. 끄개 `partner_api_disabled`(`open_api_disabled` 면 둘 다).

**돈은 안 만진다** — 소개비 적립·지급·환수는 기존 결제 경로 그대로. 파트너 API 는 `seller_influencer_deals`(SSOT `findActiveDealPctsBySeller`)와
결제 경로의 세 조건(marketing_enabled·referral_disabled·차단 명단)을 **읽기만** 한다. 링크는 기존 `?ref={userId}`(24시간 귀속) 그대로.
에이전시 상품별 계약(`agencyDealPctForSale`)은 목록에 안 싣는다(과소 표시는 있어도 과대 표시 0).

검증(E2): 단위 시험 30건(`open-api-partner-2026-12-14.test.ts`) + 주입 3건 빨강 확인(회수 user_id 제거 · CORS 추가 · referral_disabled 조건 제거) ·
Miniflare(workerd + 빌드 산출물)로 발급→사용→남의 키 삭제 404→내 키 삭제→즉시 401, 정지 계정 401, 쿼리 키 400, 끄개 503, 원문 미저장 확인.
가이드 섹션 `open-api-partner-admin`(GUIDE_SEED_VERSION 90).

**이번에 틀렸던 판단**: 사전요청(OPTIONS)이 인증 미들웨어를 타서 401 + 인증 실패로 셌다 → 204(CORS 헤더 없음)로 고침.

## 이어받는 세션의 첫 액션 (대표가 이 작업을 이어서 하라고 했을 때만)
1. 배포 뒤 라이브 실측(E4):
   - `curl -s "https://urdeal.kr/api/open/v1/deals?area=서초구"` → 200, 데모 0건
   - `curl -s "https://urdeal.kr/api/open/v1/deals"` → 400(조건 필수)
   - `curl -s -X POST https://urdeal.kr/mcp -H 'Content-Type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'` → 도구 3개
   - `curl -s https://urdeal.kr/developers | grep -c 'application/ld+json'` → 4, `/developers.md` 200, `/llms.txt` 에 `/mcp`
   - Claude Code 에서 `claude mcp add --transport http urdeal https://urdeal.kr/mcp` 후 실제 검색
2. 2단계 라이브 실측: 대표 계정으로 `/account/api-keys` 에서 키 발급 → `curl -H "Authorization: Bearer $K" https://urdeal.kr/api/open/v1/partner/me` 200 ·
   키 없이 401 · `?key=` 400 · 지운 뒤 401. 다 보면 키는 지운다.
3. 3단계(매장 POS 사용 처리 = 머니 경로)는 **미착수**. 단독 세션 + staging.

## 남은 것 / 모르는 것
- 서버 HTML 후처리(`index.ts` 의 HTMLRewriter — text/html 전부에 nonce·로더 주입)가 이 문서에 무엇을 더 끼우는지는 라이브에서 확인 필요(같은 경로를 타는 `/embed/*` 는 정상 동작 중).
- 색인·AI 인용 여부는 외부 판정(수일~수주).

## 라이브 판정 후 수리 (2026-12-14, 1·2단계 머지 2ff2e42 뒤)

- 라이브 실측: 파트너 API 401·no-store·쿼리 키 400·사전요청 CORS 없음·openapi 에 partner 경로 3개·MCP 도구 3개 — 의도대로.
- 🩸 **결함**: `/developers` 가 본문은 멀쩡한데 **HTTP 404 + `noindex, follow`** 로 나갔다(`x-ssr-status: MALL:self-fetch-404`).
  워커가 그리는 화면이라 앱 라우트 표 밖이고, 1세그먼트라 **몰 슬러그 후보**로 조회됐다(2026-10-31 `/embed` 와 같은 클래스).
  1단계 때 로컬 Miniflare 시험은 그 HTMLRewriter 판정을 거치지 않아 못 잡았다 — **틀린 판단: "로컬 200 = 라이브 200"**.
- 수리: `WORKER_SURFACE_SEGMENTS` 에 `developers` · 몰 `RESERVED_SLUGS` 에 `developers`. 시험 2건(주입 확인: 빼면 빨강).
- 이어받는 첫 액션: 배포 뒤 `curl -s -o /dev/null -w '%{http_code}' https://urdeal.kr/developers` 가 200, robots 가 `index, follow` 인지.

## api.urdeal.kr · 어드민 개별 회수 · 마이 진입점 (2026-12-14, 대표 *"api.urdeal.kr 설정이랑 메뉴 진입점, 키 회수 기능 해줘"*)

- **api.urdeal.kr**: `features/open-api/api-host.ts` — `/v1/…`→`/api/open/v1/…`, `/mcp`, `/openapi.json`, `/`(안내 JSON), `/robots.txt`(전부 막음), 그 밖 404.
  워커 fetch 맨 앞 한 줄(`index.ts`). 도메인 연결은 `ops/requests/add-pages-domain.txt` 머지 → `ops-add-pages-domain.yml`
  (Pages 사용자 도메인 POST + DNS CNAME → ur-live.pages.dev, **추가만**, 다른 대상 레코드는 덮지 않음).
  - 🩸 `new Request(url, request)` 는 Node 에서 메서드를 안 옮겼다(POST→GET) — 필드를 직접 옮긴다. 워커 기존 `pinApi` 줄은 GET 만이라 무관.
  - ⚠️ GitHub 의 `CLOUDFLARE_API_TOKEN` 에 **DNS 편집 권한이 있는지 모른다**. 같은 계정 영역이라 Pages 가 CNAME 을 스스로 만들 수 있어
    스크립트는 Pages 붙인 뒤 DNS 를 조회해 `keep` 이면 넘어간다. 실패하면 워크플로 로그의 `::error::` 를 본다.
  - 문서(developer-docs·openapi servers)는 **아직 옛 주소만** 적었다 — 라이브에서 api 호스트가 200 인지 본 뒤 바꾼다(죽은 주소 광고 방지).
- **어드민 회수**: `admin-partner-keys.routes.ts`(역할 게이트 **뒤**에 마운트 — 앞이면 security-hardening-9 가드가 빨강) · `/admin/partner-keys` ·
  회수는 super·admin·ops(`shared/admin-roles.ts` SENSITIVE_MUTATIONS) · 사유 필수 · `admin_audit_logs` `partner_key_revoke`.
- **진입점**: 마이 › 설정 › `개발자 API`(→ `/account/api-keys`).
- 이어받는 첫 액션(대표가 이어서 하라고 했을 때):
  1) 워크플로 `Ops - add Pages domain` 결과 확인 → `curl -s https://api.urdeal.kr/v1/categories` 200 · `curl -s -o /dev/null -w '%{http_code}' https://api.urdeal.kr/v1/partner/me` 401 · `https://api.urdeal.kr/account/api-keys` 404.
  2) 그다음 developer-docs·open-api-spec 의 기본 주소를 `https://api.urdeal.kr/v1` 로(옛 주소 병기).

## api.urdeal.kr 활성 + 문서 기본 주소 전환 (2026-12-14 저녁)
- PR #2599 머지 뒤 ops 워크플로가 Pages 에 도메인은 붙였지만 **DNS 단계에서 실패**했다(GitHub 의 CF 토큰에 DNS 쓰기 권한 없음, `Authentication error 10000`).
  대표가 대시보드에서 CNAME `api → ur-live.pages.dev`(프록시)를 직접 넣었다(19:2x KST). 다음에 하위 도메인을 더 붙일 때도 같은 벽이다 — 토큰에 Zone DNS Edit 를 더하기 전까지는 DNS 한 줄은 대표 몫.
- 문서·OpenAPI `servers`·llms.txt 가 이제 `https://api.urdeal.kr/v1`·`/mcp`·`/openapi.json` 을 안내한다(SSOT `src/shared/developer-api.ts` `API_*`). 옛 주소 `urdeal.kr/api/open/v1`·`urdeal.kr/mcp` 는 계속 된다(servers 둘째 줄).
- 가드: `open-api-host-admin-keys-2026-12-14.test.ts` ⑤ — 문서가 안내하는 주소가 api 호스트 매핑에서 전부 살아 있어야 한다.
- 이 샌드박스 프록시는 `api.urdeal.kr` 을 막는다(CONNECT 403) — 라이브 실측은 바깥 수집기(Firecrawl)로 했다.

## 개발자 사이트 개편 (2026-12-14 저녁, 대표 *"문서 페이지를 만들어야지 않겠어? https://developers.onda.me/ 이런 개발자 사이트처럼"*)
- 참고 사이트는 이 샌드박스에서 접속이 막혀(DNS 실패) **직접 보지 못했다** — 일반적인 개발자 포털 구조(왼쪽 메뉴 · 본문 · 오른쪽 코드 칸)로 만들었다. 대표가 원한 모양과 다르면 캡처를 받아 맞출 것.
- 구조: `src/features/open-api/docs/` — `types.ts`(모양) · `common.ts`(주소·예시 만들기) · `pages-guide.ts` · `pages-reference.ts` · `index.ts`(메뉴 순서·FAQ = SSOT) · `render.ts`(HTML·마크다운). 스타일은 `src/worker/utils/developer-docs-style.ts`(서버가 그리는 단독 HTML 이라 토큰을 못 써 hex 를 직접 쓴다. 이메일·임베드와 같은 자리 — 처음 `docs/style.ts` 에 두었다가 소비자 hex 래칫에 걸려 옮겼다). 입구 `/developers` 와 전체 `/developers.md` 는 `developer-docs.ts`.
- 라우트 `GET /developers/:file`(`.md` 면 마크다운, 목록 밖이면 404+noindex) — `open-api-public.routes.ts`. sitemap 은 `DOCS_PAGES` 를 펼쳐 자동 제출.
- 새 페이지 = `pages-*.ts` 에 객체 하나. 메뉴·검색·sitemap·마크다운·이전/다음에 자동으로 실린다. 엔드포인트를 더하면 **명세(`open-api-spec.ts`)에도 같이** 더할 것 — 가드가 둘이 같은지 본다.
- 가드 `open-api-docs-site-2026-12-14.test.ts`(21) + 주입 5(`scripts/mutations/open-api-docs-site-2026-12-14.mjs`, 전부 빨강 확인).
- 확인: 로컬에서 그린 HTML 을 Playwright 로 데스크톱·다크·모바일 캡처, 탭·실행해 보기·검색 동작 확인(콘솔 오류 0).

## api.urdeal.kr 에서도 문서 페이지 (2026-12-14 대표 *"api.urdeal.kr에서도 문서 페이지 열리게 해줘"*)
- `api-host.ts` 가 `/developers`·`/developers.md`·`/developers/*`(페이지·.md)와 `/api/open/v1/*`("실행해 보기" 같은 출처 호출)를 본 호스트 핸들러로 넘긴다.
- 루트 `/` 는 Accept 에 `text/html` 이 있으면 문서 첫 화면, 그 밖(curl·SDK)은 종전 JSON 안내. `/docs` → `/developers` 301.
- 키 관리(`/api/open/keys`)·소비자 화면은 여전히 이 호스트에 없다(쿠키 세션 경계 그대로). 색인은 urdeal.kr 한 곳(canonical + api 호스트 robots Disallow).
- 문서의 아이콘·약관 링크는 본 도메인 절대 주소로 바꿨다(api 호스트에서 안 깨지게).
- 가드: `open-api-host-admin-keys-2026-12-14.test.ts` + 주입 3건 추가(문서 404 회귀 · 루트 JSON 고정 · /api/open/ 로 넓어짐).
