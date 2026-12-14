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

## 이어받는 세션의 첫 액션 (대표가 이 작업을 이어서 하라고 했을 때만)
1. 배포 뒤 라이브 실측(E4):
   - `curl -s "https://urdeal.kr/api/open/v1/deals?area=서초구"` → 200, 데모 0건
   - `curl -s "https://urdeal.kr/api/open/v1/deals"` → 400(조건 필수)
   - `curl -s -X POST https://urdeal.kr/mcp -H 'Content-Type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'` → 도구 3개
   - `curl -s https://urdeal.kr/developers | grep -c 'application/ld+json'` → 4, `/developers.md` 200, `/llms.txt` 에 `/mcp`
   - Claude Code 에서 `claude mcp add --transport http urdeal https://urdeal.kr/mcp` 후 실제 검색
2. 2단계(소개 API·키 발급)·3단계(매장 POS 사용 처리 = 머니 경로)는 **미착수**. 3단계는 단독 세션 + staging.

## 남은 것 / 모르는 것
- 서버 HTML 후처리(`index.ts` 의 HTMLRewriter — text/html 전부에 nonce·로더 주입)가 이 문서에 무엇을 더 끼우는지는 라이브에서 확인 필요(같은 경로를 타는 `/embed/*` 는 정상 동작 중).
- 색인·AI 인용 여부는 외부 판정(수일~수주).
