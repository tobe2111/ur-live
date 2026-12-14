/**
 * 📚 개발자 사이트, API 레퍼런스(엔드포인트마다 한 페이지) + 참고(오류·한도·변경 이력·FAQ).
 * 파라미터 범위·카테고리·정렬은 `open-deals.ts` 상수에서 온다: 명세(`open-api-spec.ts`)와 같은 원본.
 * ⚠️ 대외 문구: em-dash 금지.
 */
import { OPEN_API_BASE, OPEN_CATEGORIES, OPEN_SORTS, OPEN_MAX_LIMIT, OPEN_MAX_PAGE, NARROWING_REQUIRED_MESSAGE } from '../open-deals'
import { PARTNER_PER_MIN, AUTH_FAIL_PER_MIN } from '../partner-keys'
import { API, LEGACY_API, DOCS_UPDATED, SAMPLE_DEAL, indent, pagePath, requestSamples } from './common'
import type { DocPage, Field } from './types'

const DEAL_FIELDS: Field[] = [
  { name: 'id', type: 'integer', desc: '이용권 id. 상세 조회에 씁니다' },
  { name: 'name', type: 'string', desc: '이용권 이름' },
  { name: 'category', type: 'string', desc: OPEN_CATEGORIES.map((c) => `\`${c.key}\``).join(' ') },
  { name: 'category_label', type: 'string', desc: '카테고리 한글 이름' },
  { name: 'price', type: 'integer', desc: '판매가(원)' },
  { name: 'original_price', type: 'integer | null', desc: '정가(원). 할인이 없으면 null' },
  { name: 'discount_percent', type: 'integer', desc: '할인율(%)' },
  { name: 'image_url', type: 'string | null', desc: '대표 사진' },
  { name: 'store', type: 'object', desc: '`name` `address` `phone` `lat` `lng` (없으면 null)' },
  { name: 'rating', type: 'number | null', desc: '평균 별점' },
  { name: 'review_count', type: 'integer', desc: '리뷰 수' },
  { name: 'sold_count', type: 'integer', desc: '판매 수' },
  { name: 'sale_ends_at', type: 'string | null', desc: '판매 마감 시각(UTC)' },
  { name: 'url', type: 'string', desc: '구매 페이지. 손님을 여기로 보냅니다' },
  { name: 'distance_km', type: 'number', desc: '`lat`·`lng` 를 준 요청에만' },
]

const LIST_PARAMS = [
  { name: 'q', in: 'query' as const, type: 'string', desc: '가게 이름이나 메뉴 키워드(40자까지). 예: `김밥`' },
  { name: 'area', in: 'query' as const, type: 'string', desc: '주소에 들어 있는 지역 이름(2자 이상). 예: `강남구`, `부산 해운대`' },
  { name: 'lat', in: 'query' as const, type: 'number', desc: '기준 위도. `lng` 와 함께 주면 가까운 순으로 정렬하고 `distance_km` 를 붙입니다' },
  { name: 'lng', in: 'query' as const, type: 'number', desc: '기준 경도' },
  { name: 'category', in: 'query' as const, type: 'string', desc: OPEN_CATEGORIES.map((c) => `\`${c.key}\` ${c.label}`).join(', ') },
  { name: 'sort', in: 'query' as const, type: 'string', desc: `${OPEN_SORTS.map((s) => `\`${s}\``).join(' ')} (기본 \`popular\`, \`distance\` 는 위치 필요)` },
  { name: 'limit', in: 'query' as const, type: 'integer', desc: `1~${OPEN_MAX_LIMIT} (기본 ${OPEN_MAX_LIMIT})` },
  { name: 'page', in: 'query' as const, type: 'integer', desc: `1~${OPEN_MAX_PAGE} (기본 1)` },
]

const KEY_ERRORS: Array<[string, string]> = [
  ['400', '키를 주소(`?key=`)에 넣었다. 그 키는 지우고 새로 만드세요'],
  ['401', '키 없음, 형식 오류, 지워졌거나 회수된 키'],
  ['429', `키당 분당 ${PARTNER_PER_MIN}회 초과, 또는 IP 하나의 인증 실패 분당 ${AUTH_FAIL_PER_MIN}회 초과(\`Retry-After\` 참고)`],
  ['503', '파트너 API 가 잠시 닫혀 있음'],
]

export const REFERENCE_PAGES: DocPage[] = [
  {
    slug: 'deals-list',
    group: 'API 레퍼런스',
    title: '이용권 검색',
    description: `GET /v1/deals 판매 중인 할인 이용권을 검색어, 지역, 위치, 카테고리로 찾습니다. 한 번에 최대 ${OPEN_MAX_LIMIT}건, 인증 없음.`,
    blocks: [{ t: 'p', text: `판매 중인 이용권을 찾습니다. **\`q\`, \`area\`, \`lat\`·\`lng\` 중 하나는 꼭** 있어야 합니다(없으면 400). 한 번에 최대 ${OPEN_MAX_LIMIT}건, ${OPEN_MAX_PAGE}쪽까지입니다.` }],
    endpoint: {
      method: 'GET', path: '/deals', auth: 'none',
      params: LIST_PARAMS,
      fields: [
        { name: 'data', type: 'Deal[]', desc: '이용권 목록. 각 항목의 필드는 아래 표' },
        { name: 'page', type: 'integer', desc: '지금 쪽' },
        { name: 'limit', type: 'integer', desc: '쪽당 건수' },
        { name: 'has_more', type: 'boolean', desc: '다음 쪽이 있는지' },
        ...DEAL_FIELDS.map((f) => ({ ...f, name: `data[].${f.name}` })),
      ],
      samples: requestSamples('/deals', { params: { lat: 37.4979, lng: 127.0276, category: 'meal', limit: 5 } }),
      response: `{\n  "success": true,\n  "data": [\n    ${indent(SAMPLE_DEAL, 4)}\n  ],\n  "page": 1,\n  "limit": 5,\n  "has_more": true\n}`,
      errors: [['400', NARROWING_REQUIRED_MESSAGE], ['503', '공개 API 가 잠시 닫혀 있음']],
      tryPath: '/api/open/v1/deals?area=서초구&limit=3',
    },
  },
  {
    slug: 'deals-get',
    group: 'API 레퍼런스',
    title: '이용권 상세',
    description: 'GET /v1/deals/{id} 이용권 하나의 설명, 사용 조건, 유효기간, 예약 필요 여부, 사진을 받습니다. 판매가 끝났거나 없는 id 는 404.',
    blocks: [{ t: 'p', text: `[이용권 검색](${pagePath('deals-list')}) 의 필드에 더해 설명, 사용 조건, 유효기간, 예약 필요 여부, 사진 목록을 줍니다.` }],
    endpoint: {
      method: 'GET', path: '/deals/{id}', auth: 'none',
      params: [{ name: 'id', in: 'path', type: 'integer', required: true, desc: '이용권 id(검색 결과의 `id`)' }],
      fields: [
        { name: '(검색 필드 전부)', type: '', desc: `[이용권 검색](${pagePath('deals-list')}) 표와 같습니다` },
        { name: 'description', type: 'string', desc: '설명(글자만)' },
        { name: 'terms', type: 'string', desc: '사용 조건' },
        { name: 'valid_until', type: 'string | null', desc: '유효기간(UTC)' },
        { name: 'booking_required', type: 'boolean', desc: '예약이 필요한지' },
        { name: 'images', type: 'string[]', desc: '사진 주소 목록' },
      ],
      samples: requestSamples('/deals/1234'),
      response: `{\n  "success": true,\n  "data": {\n    "id": 1234,\n    "name": "참치김밥 2줄",\n    "price": 8000,\n    "url": "${OPEN_API_BASE}/pass/1234",\n    "description": "...",\n    "terms": "포장 가능 / 1인 1매",\n    "valid_until": "2027-03-31T14:59:59.000Z",\n    "booking_required": false,\n    "images": ["https://..."]\n  }\n}`,
      errors: [['400', 'id 가 1 이상의 정수가 아님'], ['404', '판매 중인 이용권이 아님'], ['503', '공개 API 가 잠시 닫혀 있음']],
    },
  },
  {
    slug: 'categories-list',
    group: 'API 레퍼런스',
    title: '카테고리 목록',
    nav: '카테고리',
    description: 'GET /v1/categories 이용권 카테고리 키와 한글 이름 목록. 검색의 category 파라미터에 키를 넣습니다. 인증 없음.',
    blocks: [{ t: 'p', text: '검색의 `category` 에 넣을 키와 한글 이름입니다.' }],
    endpoint: {
      method: 'GET', path: '/categories', auth: 'none',
      params: [],
      fields: [{ name: 'data[].key', type: 'string', desc: '카테고리 키' }, { name: 'data[].label', type: 'string', desc: '한글 이름' }],
      samples: requestSamples('/categories'),
      response: `{\n  "success": true,\n  "data": [\n${OPEN_CATEGORIES.map((c) => `    { "key": "${c.key}", "label": "${c.label}" }`).join(',\n')}\n  ]\n}`,
      errors: [],
      tryPath: '/api/open/v1/categories',
    },
  },
  {
    slug: 'partner-me',
    group: 'API 레퍼런스',
    title: '내 파트너 정보',
    description: 'GET /v1/partner/me API 키 주인의 회원 번호, 유어샵 주소, 소개 링크에 붙는 ref 값을 받습니다. 파트너 키 필요, 서버 전용.',
    blocks: [{ t: 'p', text: '키가 맞게 붙었는지 확인할 때 먼저 부르기 좋습니다.' }],
    endpoint: {
      method: 'GET', path: '/partner/me', auth: 'key',
      params: [],
      fields: [
        { name: 'user_id', type: 'integer', desc: '내 회원 번호' },
        { name: 'handle', type: 'string | null', desc: '유어샵 핸들' },
        { name: 'ushop_url', type: 'string | null', desc: '내 유어샵 주소' },
        { name: 'referral_param', type: 'string', desc: '소개 링크에 붙는 값(`ref=…`)' },
      ],
      samples: requestSamples('/partner/me', { key: true }),
      response: `{\n  "success": true,\n  "data": {\n    "user_id": 42,\n    "handle": "myshop",\n    "ushop_url": "${OPEN_API_BASE}/u/myshop",\n    "referral_param": "ref=42"\n  }\n}`,
      errors: KEY_ERRORS,
    },
  },
  {
    slug: 'partner-deals',
    group: 'API 레퍼런스',
    title: '소개비 이용권',
    description: 'GET /v1/partner/deals 매장과 소개비 계약이 있는 판매 중 이용권과 각각의 소개비율, 내 소개 링크를 받습니다. 파트너 키 필요.',
    blocks: [{ t: 'p', text: '매장과 활성 소개비 계약이 있는 판매 중 이용권만 나옵니다. 검색 조건은 공개 검색과 같고, 생략해도 됩니다.' }],
    endpoint: {
      method: 'GET', path: '/partner/deals', auth: 'key',
      params: LIST_PARAMS.filter((p) => ['q', 'category', 'limit', 'page'].includes(p.name)),
      fields: [
        { name: 'data[]', type: 'Deal', desc: `[이용권 검색](${pagePath('deals-list')}) 필드 전부 + 아래 둘` },
        { name: 'data[].referral_pct', type: 'number', desc: '소개비율(%). 매장이 정합니다' },
        { name: 'data[].referral_url', type: 'string', desc: '내 소개 링크. 손님을 여기로 보냅니다' },
        { name: 'active_contracts', type: 'integer', desc: '소개비 계약이 있는 매장 수' },
        { name: 'page · limit · has_more', type: '', desc: '검색과 같습니다' },
      ],
      samples: requestSamples('/partner/deals', { key: true, params: { limit: 5 } }),
      response: `{\n  "success": true,\n  "data": [\n    {\n      "id": 1234,\n      "name": "참치김밥 2줄",\n      "price": 8000,\n      "url": "${OPEN_API_BASE}/pass/1234",\n      "referral_pct": 5,\n      "referral_url": "${OPEN_API_BASE}/pass/1234?ref=42&utm_source=urdeal_api"\n    }\n  ],\n  "page": 1,\n  "limit": 5,\n  "has_more": false,\n  "active_contracts": 3\n}`,
      errors: KEY_ERRORS,
    },
  },
  {
    slug: 'partner-stats',
    group: 'API 레퍼런스',
    title: '소개 성과',
    description: 'GET /v1/partner/stats 기간 안의 소개비를 상태별(확정 대기, 확정, 지급 완료, 취소) 건수와 금액, 이용권별 합계로 받습니다.',
    blocks: [{ t: 'p', text: '주문 번호나 구매자 정보는 주지 않습니다. 합계만 줍니다.' }],
    endpoint: {
      method: 'GET', path: '/partner/stats', auth: 'key',
      params: [{ name: 'days', in: 'query', type: 'integer', desc: '최근 며칠(1~365, 기본 90)' }],
      fields: [
        { name: 'period_days', type: 'integer', desc: '실제로 센 기간' },
        { name: 'totals[]', type: 'object', desc: '`status` `label` `count` `amount`(원). 상태: `pending` 확정 대기 · `available` 확정 · `paid` 지급 완료 · `clawed_back` 취소' },
        { name: 'by_deal[]', type: 'object', desc: '`deal_id` `name` `count` `amount` (취소 제외, 금액 큰 순 20개)' },
      ],
      samples: requestSamples('/partner/stats', { key: true, params: { days: 30 } }),
      response: `{\n  "success": true,\n  "data": {\n    "period_days": 30,\n    "totals": [\n      { "status": "pending", "label": "확정 대기(환불 가능 기간)", "count": 2, "amount": 800 },\n      { "status": "available", "label": "확정", "count": 5, "amount": 2000 }\n    ],\n    "by_deal": [\n      { "deal_id": 1234, "name": "참치김밥 2줄", "count": 7, "amount": 2800 }\n    ]\n  }\n}`,
      errors: KEY_ERRORS,
    },
  },
  {
    slug: 'errors',
    group: '참고',
    title: '응답 형식과 오류',
    nav: '오류 코드',
    description: '유어딜 API 의 성공·실패 응답 모양과 HTTP 상태 코드(400, 401, 404, 429, 503)별 의미와 대처 방법.',
    blocks: [
      { t: 'code', lang: 'json', label: '실패 응답', code: '{\n  "success": false,\n  "error": "사람이 읽는 한국어 설명"\n}' },
      {
        t: 'table',
        head: ['상태', '뜻', '할 일'],
        rows: [
          ['400', '요청이 잘못됨(검색 조건 없음, id 형식, 키를 주소에 넣음)', '`error` 문장대로 고칩니다'],
          ['401', '파트너 키 없음·틀림·회수됨', '키를 확인하고, 회수됐으면 새로 만듭니다'],
          ['404', '없는 주소, 또는 판매 중이 아닌 이용권', '주소와 id 를 확인합니다'],
          ['429', '요청 한도 초과', '`Retry-After` 초만큼 기다린 뒤 다시 보냅니다'],
          ['503', '유어딜이 API 를 잠시 닫음(남용 대응·점검)', '잠시 뒤 다시 시도합니다'],
        ],
      },
      { t: 'note', tone: 'info', text: '`error` 문장은 바뀔 수 있습니다. 분기는 HTTP 상태 코드로 하세요.' },
    ],
  },
  {
    slug: 'rate-limits',
    group: '참고',
    title: '요청 한도와 이용 규칙',
    nav: '한도와 규칙',
    description: '유어딜 API 요청 한도(MCP IP당 분당 60회, 파트너 키당 분당 한도), 캐시, 출처 표기, 응답 저장 기간 등 이용 규칙.',
    blocks: [
      {
        t: 'table',
        head: ['대상', '한도'],
        rows: [
          ['공개 API', `결과를 1~5분 캐시합니다. 같은 요청을 반복하지 말고 저장해 두세요(5분 이내). 한 번에 ${OPEN_MAX_LIMIT}건, ${OPEN_MAX_PAGE}쪽까지`],
          ['MCP', 'IP 하나당 분당 60회'],
          ['파트너 API', `키 하나당 분당 ${PARTNER_PER_MIN}회 · 인증 실패 IP 하나당 분당 ${AUTH_FAIL_PER_MIN}회`],
        ],
      },
      { t: 'h', id: 'rules', text: '이용 규칙' },
      {
        t: 'list',
        items: [
          '가격과 판매 상태는 바뀝니다. 응답을 5분 넘게 저장하지 말고, 구매 링크는 항상 응답의 `url` 을 쓰세요.',
          '이용권을 보여 줄 때 출처로 "유어딜" 을 밝혀 주세요.',
          '전체 목록을 긁어 모으는 용도로 쓰지 마세요. 그래서 검색 조건이 필수입니다.',
          '남용이 보이면 예고 없이 API 를 잠시 닫거나(503) 키를 회수할 수 있습니다.',
        ],
      },
    ],
  },
  {
    slug: 'changelog',
    group: '참고',
    title: '변경 이력',
    description: '유어딜 공개 API, 파트너 API, MCP 서버의 버전별 변경 이력. 새 주소, 새 엔드포인트, 동작이 바뀐 날짜를 순서대로 적습니다.',
    blocks: [
      {
        t: 'table',
        head: ['날짜', '변경'],
        rows: [
          [DOCS_UPDATED, `API 전용 주소 \`${API}\` 추가(예전 주소 \`${LEGACY_API}\` 도 유지) · 개발자 사이트 개편`],
          [DOCS_UPDATED, '파트너 API 추가(API 키, 소개비 이용권, 소개 링크, 소개 성과)'],
          [DOCS_UPDATED, 'v1 공개(이용권 검색·상세·카테고리, MCP 도구 3개)'],
        ],
      },
    ],
  },
]
