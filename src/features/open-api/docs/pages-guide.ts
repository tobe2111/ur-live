/**
 * 📚 개발자 사이트, 가이드 페이지(시작하기 · AI · MCP · 파트너 가이드).
 * ⚠️ 대외 문구: em-dash 금지. 숫자는 상수에서.
 */
import { OPEN_API_BASE, OPEN_MAX_LIMIT, OPEN_MAX_PAGE } from '../open-deals'
import { MCP_TOOLS } from '../mcp-server'
import { PARTNER_KEY_MAX_ACTIVE, PARTNER_PER_MIN, AUTH_FAIL_PER_MIN } from '../partner-keys'
import { API, MCP_URL, OPENAPI_URL, LEGACY_API, KEYS_URL, DOCS_MD_PATH, AI_PROMPT, pagePath, requestSamples } from './common'
import type { DocPage } from './types'

export const GUIDE_PAGES: DocPage[] = [
  {
    slug: 'introduction',
    group: '시작하기',
    title: '시작하기',
    nav: '소개',
    description: '유어딜 공개 API 소개. 판매 중인 동네 가게 할인 이용권을 키 없이 무료로 조회하고, 회원 API 키로 내 소개 링크를 받습니다.',
    blocks: [
      { t: 'p', text: '유어딜은 동네 가게 할인 이용권 서비스입니다. 손님은 온라인에서 할인가로 이용권을 사고 가게에서 QR 로 씁니다. 이 API 로 판매 중인 이용권을 내 앱, 블로그, 지도, AI 비서에 보여 줄 수 있습니다.' },
      { t: 'h', id: 'two-apis', text: 'API 는 두 가지입니다' },
      {
        t: 'table',
        head: ['', '공개 API', '파트너 API'],
        rows: [
          ['누가', '누구나', '유어딜 회원'],
          ['인증', '없음', '`Authorization: Bearer urk_…`'],
          ['무엇을', '판매 중인 이용권 검색·상세·카테고리', '내가 소개비를 받는 이용권, 내 소개 링크, 내 소개 성과'],
          ['어디서', '브라우저·서버·AI 도구 어디서나', '서버에서만(브라우저 호출 차단)'],
          ['요금', '무료', '무료'],
        ],
      },
      { t: 'h', id: 'base-url', text: '기본 주소' },
      { t: 'code', lang: 'text', label: '기본 주소', code: API },
      { t: 'note', tone: 'info', text: `예전 주소 \`${LEGACY_API}\` 도 똑같이 됩니다. 새로 만드는 코드는 \`${API}\` 를 쓰세요.` },
      { t: 'h', id: 'basics', text: '공통 규칙' },
      { t: 'list', items: ['응답은 JSON 입니다. 성공은 `{ "success": true, "data": ... }`, 실패는 `{ "success": false, "error": "..." }`', '가격은 원(KRW) 정수, 시각은 UTC ISO 8601 입니다', '읽기 전용입니다. 구매는 각 이용권의 `url`(유어딜 페이지)에서 손님이 직접 합니다'] },
      { t: 'h', id: 'next', text: '다음 단계' },
      {
        t: 'cards',
        items: [
          { href: pagePath('quickstart'), title: '빠른 시작', text: '1분 안에 첫 요청 보내기' },
          { href: pagePath('ai'), title: 'AI 로 바로 구현하기', text: '프롬프트 하나로 연동 코드 만들기' },
          { href: pagePath('mcp'), title: 'MCP 서버 연결', text: 'Claude·ChatGPT·Cursor 에 붙이기' },
          { href: pagePath('deals-list'), title: 'API 레퍼런스', text: '주소·파라미터·응답 필드 전부' },
        ],
      },
    ],
  },
  {
    slug: 'quickstart',
    group: '시작하기',
    title: '빠른 시작',
    description: '유어딜 공개 API 에 첫 요청을 보내는 방법. 가입과 키 없이 cURL, JavaScript, Python 으로 바로 할인 이용권을 검색합니다.',
    blocks: [
      {
        t: 'steps',
        items: [
          '**키가 필요 없습니다.** 가입도 신청도 없이 바로 부르면 됩니다.',
          '**검색 조건을 하나 고릅니다.** 검색어(`q`), 지역(`area`), 위치(`lat`·`lng`) 중 하나는 꼭 있어야 합니다. 전체 목록은 주지 않습니다.',
          '**요청을 보냅니다.** 아래 예시를 그대로 실행해 보세요.',
          '**응답의 `url` 로 손님을 보냅니다.** 결제와 사용은 유어딜 페이지에서 이루어집니다.',
        ],
      },
      { t: 'h', id: 'first-request', text: '첫 요청' },
      { t: 'tabs', samples: requestSamples('/deals', { params: { area: '서초구', limit: 3 } }) },
      { t: 'h', id: 'what-you-get', text: '받는 것' },
      { t: 'p', text: `\`data\` 에 이용권이 최대 ${OPEN_MAX_LIMIT}건 들어 옵니다. 더 있으면 \`has_more\` 가 \`true\` 이고 \`page\` 를 올려 ${OPEN_MAX_PAGE}쪽까지 받습니다. 필드 설명은 [이용권 검색](${pagePath('deals-list')}) 에 있습니다.` },
      { t: 'note', tone: 'warn', text: '가격과 판매 상태는 바뀝니다. 응답을 5분 넘게 저장하지 말고, 구매 링크는 항상 응답의 `url` 을 쓰세요.' },
    ],
  },
  {
    slug: 'ai',
    group: '시작하기',
    title: 'AI 로 바로 구현하기',
    nav: 'AI 로 구현하기',
    description: 'Cursor, Claude Code, ChatGPT 같은 코딩 AI 에게 프롬프트 하나와 문서 주소만 주면 유어딜 할인 이용권 연동 코드를 만들어 줍니다.',
    blocks: [
      { t: 'p', text: 'Cursor, Claude Code, ChatGPT 같은 코딩 AI 에게 아래 프롬프트를 그대로 붙여 넣으세요. 문서 주소가 들어 있어 AI 가 필드와 규칙을 읽고 코드를 만듭니다.' },
      { t: 'code', lang: 'text', label: '복사해서 붙여 넣는 프롬프트', code: AI_PROMPT },
      { t: 'h', id: 'ai-docs', text: 'AI 에게 줄 주소' },
      {
        t: 'table',
        head: ['주소', '무엇'],
        rows: [
          [`[${OPEN_API_BASE}${DOCS_MD_PATH}](${DOCS_MD_PATH})`, '이 사이트 전체를 한 장의 마크다운으로'],
          [`[${OPENAPI_URL}](${OPENAPI_URL})`, 'OpenAPI 3.1 명세(코드 생성기·API 클라이언트용)'],
          [`[${OPEN_API_BASE}/llms.txt](/llms.txt)`, '유어딜 사이트 요약(AI 검색용)'],
        ],
      },
      { t: 'p', text: '페이지마다 오른쪽 위의 **마크다운** 버튼을 누르면 그 페이지만 마크다운으로 열립니다. 주소 끝에 `.md` 를 붙여도 됩니다.' },
    ],
  },
  {
    slug: 'mcp',
    group: '시작하기',
    title: 'MCP 서버 연결',
    nav: 'MCP 연결',
    description: '유어딜 MCP 서버를 Claude, ChatGPT, Cursor, VS Code 에 연결해 AI 가 대화 중에 동네 할인 이용권을 직접 찾게 합니다. 인증 없음.',
    blocks: [
      { t: 'p', text: `MCP 를 연결하면 AI 가 대화 중에 유어딜 이용권을 직접 찾습니다("방배동 점심 할인 있어?"). 주소는 \`${MCP_URL}\` 이고 인증은 없습니다(Streamable HTTP).` },
      { t: 'h', id: 'connect', text: '연결하기' },
      {
        t: 'tabs',
        samples: [
          { lang: 'bash', label: 'Claude Code', code: `claude mcp add --transport http urdeal ${MCP_URL}` },
          { lang: 'json', label: 'Cursor', code: `// .cursor/mcp.json\n{\n  "mcpServers": {\n    "urdeal": { "url": "${MCP_URL}" }\n  }\n}` },
          { lang: 'json', label: 'VS Code', code: `// .vscode/mcp.json\n{\n  "servers": {\n    "urdeal": { "type": "http", "url": "${MCP_URL}" }\n  }\n}` },
        ],
      },
      { t: 'p', text: `Claude 앱(claude.ai): 설정 > 커넥터 > 사용자 지정 커넥터 추가에서 주소 \`${MCP_URL}\` 를 넣습니다. ChatGPT 는 개발자 모드의 커넥터 추가에서 같은 주소를 넣습니다.` },
      { t: 'h', id: 'tools', text: '도구' },
      { t: 'table', head: ['도구', '하는 일'], rows: MCP_TOOLS.map((tool) => [`\`${tool.name}\``, tool.description]) },
      { t: 'note', tone: 'info', text: 'MCP 는 IP 하나당 분당 60회까지입니다. 결과는 공개 API 와 같은 이용권입니다.' },
    ],
  },
  {
    slug: 'authentication',
    group: '파트너',
    title: 'API 키와 인증',
    nav: 'API 키와 인증',
    description: '유어딜 파트너 API 키 발급, 보관, 회수 방법. Authorization 헤더로만 보내고 서버에만 두세요. 키당 분당 요청 한도 안내.',
    blocks: [
      { t: 'p', text: `파트너 API 는 유어딜 회원 키로 부릅니다. 공개 API 는 키가 필요 없습니다.` },
      { t: 'h', id: 'issue', text: '키 만들기' },
      { t: 'steps', items: [`유어딜에 로그인한 뒤 [내 API 키](${KEYS_URL}) 로 갑니다(마이 > 개발자 API).`, '이름을 적고 만들면 `urk_` 로 시작하는 키가 **한 번만** 보입니다. 바로 복사해 서버 환경변수에 넣으세요.', `한 사람당 활성 키는 ${PARTNER_KEY_MAX_ACTIVE}개까지입니다.`] },
      { t: 'h', id: 'send', text: '키 보내기' },
      { t: 'tabs', samples: requestSamples('/partner/me', { key: true }) },
      { t: 'h', id: 'rules', text: '꼭 지킬 것' },
      {
        t: 'list',
        items: [
          '**키는 서버에만 두세요.** 이 API 는 브라우저에서 부를 수 없게 막혀 있습니다(CORS 미허용). 웹페이지 코드, 앱 번들, 깃허브에 키를 넣지 마세요.',
          '키는 `Authorization: Bearer` 헤더로만 받습니다. 주소에 `?key=` 로 넣으면 거절하고, 그 키는 새었다고 보고 지우세요.',
          '유어딜도 키 원문을 갖고 있지 않습니다(복원 불가). 잃어버리면 지우고 새로 만드세요.',
          `키 하나당 분당 ${PARTNER_PER_MIN}회까지입니다. 인증 실패가 IP 하나에서 분당 ${AUTH_FAIL_PER_MIN}회를 넘으면 잠시 막힙니다.`,
          '키로는 읽기만 됩니다. 주문, 결제, 정산 계좌 변경은 할 수 없습니다.',
          '키가 새었거나 약관을 어긴 사용이 보이면 유어딜이 키를 회수할 수 있습니다. 회수된 키는 바로 401 을 받습니다.',
        ],
      },
    ],
  },
  {
    slug: 'referral',
    group: '파트너',
    title: '소개비 링크 흐름',
    nav: '소개비 링크',
    description: '파트너 API 로 소개비가 걸린 이용권과 내 소개 링크를 받아 손님에게 보여 주고, 24시간 안의 구매에 소개비가 쌓이는 흐름을 설명합니다.',
    blocks: [
      { t: 'p', text: '유어딜 회원은 이용권을 소개하고, 손님이 그 링크로 사면 **매장이 정한 소개비**를 받습니다. 파트너 API 는 이 흐름을 내 서비스에 자동으로 붙이는 도구입니다.' },
      {
        t: 'steps',
        items: [
          `[GET /partner/deals](${pagePath('partner-deals')}) 로 소개비가 걸린 이용권과 각각의 \`referral_url\`(내 링크)을 받습니다.`,
          '내 블로그, 앱, 뉴스레터에 이용권을 보여 주고 버튼 링크를 `referral_url` 로 겁니다.',
          '손님이 그 링크로 들어와 24시간 안에 사면 소개비가 쌓입니다.',
          `[GET /partner/stats](${pagePath('partner-stats')}) 로 상태별 건수와 금액을 확인합니다.`,
        ],
      },
      { t: 'h', id: 'notes', text: '알아 둘 것' },
      { t: 'list', items: ['내 링크로 내가 사면 소개비가 붙지 않습니다.', '소개비는 환불 가능 기간이 지나면 확정되고, 환불되면 취소됩니다. 지급은 유어딜 정산 규칙을 그대로 따릅니다.', '소개비율(%)은 매장이 정합니다. 바뀔 수 있으니 저장하지 말고 매번 받아 쓰세요.'] },
    ],
  },
]
