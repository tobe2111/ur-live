/**
 * 📘 공개 API 명세(OpenAPI 3.1) — `/api/open/v1/openapi.json` 으로 내보내고 `/developers` 화면이 같은 내용을 사람 말로 보여 준다.
 * 옛 `src/worker/openapi.ts`(라이브 방송·Firebase 시절, 프로덕션 빌드에서 빠짐)와 **다른 것**이다 — 그 파일은 내부용 잔재다.
 */
import { OPEN_CATEGORIES, OPEN_SORTS, OPEN_API_BASE, OPEN_MAX_LIMIT, OPEN_MAX_PAGE, NARROWING_REQUIRED_MESSAGE } from './open-deals'

const dealSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    name: { type: 'string' },
    category: { type: 'string', enum: OPEN_CATEGORIES.map((c) => c.key) },
    category_label: { type: 'string' },
    price: { type: 'integer', description: '판매가(원)' },
    original_price: { type: ['integer', 'null'], description: '정가(원). 할인이 없으면 null' },
    discount_percent: { type: 'integer' },
    image_url: { type: ['string', 'null'] },
    store: {
      type: 'object',
      properties: {
        name: { type: ['string', 'null'] },
        address: { type: ['string', 'null'] },
        phone: { type: ['string', 'null'] },
        lat: { type: ['number', 'null'] },
        lng: { type: ['number', 'null'] },
      },
    },
    rating: { type: ['number', 'null'] },
    review_count: { type: 'integer' },
    sold_count: { type: 'integer' },
    sale_ends_at: { type: ['string', 'null'], format: 'date-time', description: '판매 마감(UTC)' },
    url: { type: 'string', description: '구매 페이지' },
    distance_km: { type: 'number', description: 'lat·lng 를 준 요청에만' },
  },
}

export const openApiSpecV1 = {
  openapi: '3.1.0',
  info: {
    title: '유어딜 공개 API',
    version: '1.0.0',
    description: '판매 중인 동네 가게 할인 이용권을 조회합니다. 읽기 전용이며 인증 없이 쓸 수 있습니다.',
  },
  servers: [{ url: `${OPEN_API_BASE}/api/open/v1` }],
  paths: {
    '/deals': {
      get: {
        summary: '이용권 검색',
        description: NARROWING_REQUIRED_MESSAGE,
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string', maxLength: 40 }, description: '가게 이름·메뉴 키워드' },
          { name: 'category', in: 'query', schema: { type: 'string', enum: OPEN_CATEGORIES.map((c) => c.key) } },
          { name: 'area', in: 'query', schema: { type: 'string', maxLength: 30 }, description: '주소 일부(예: 강남구)' },
          { name: 'lat', in: 'query', schema: { type: 'number' } },
          { name: 'lng', in: 'query', schema: { type: 'number' } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: [...OPEN_SORTS], default: 'popular' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: OPEN_MAX_LIMIT, default: OPEN_MAX_LIMIT } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, maximum: OPEN_MAX_PAGE, default: 1 } },
        ],
        responses: {
          200: {
            description: '검색 결과',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean' },
                    data: { type: 'array', items: dealSchema },
                    page: { type: 'integer' },
                    limit: { type: 'integer' },
                    has_more: { type: 'boolean' },
                  },
                },
              },
            },
          },
          400: { description: NARROWING_REQUIRED_MESSAGE },
          503: { description: '운영자가 공개 API 를 잠시 닫음' },
        },
      },
    },
    '/deals/{id}': {
      get: {
        summary: '이용권 상세',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: '상세(목록 필드 + description · terms · valid_until · booking_required · images)' },
          404: { description: '없거나 판매 종료' },
        },
      },
    },
    '/categories': { get: { summary: '카테고리 목록', responses: { 200: { description: '카테고리 키와 이름' } } } },
  },
} as const
