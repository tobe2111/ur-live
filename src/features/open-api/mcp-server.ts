/**
 * 🤖 유어딜 MCP 서버 — 손님이 쓰는 AI(Claude·ChatGPT 등)가 유어딜 이용권을 찾게 한다 (2026-12-14 대표 *"토스페이먼츠처럼 MCP 도"*)
 *
 * 프로토콜: MCP **Streamable HTTP, 상태 없음(stateless)**. `POST /mcp` 에 JSON-RPC 2.0 메시지 하나를 받아
 * `application/json` 으로 답한다. SSE 스트림·세션 id 는 쓰지 않는다(모든 도구가 한 번에 끝나는 조회다).
 * SDK 를 들이지 않은 이유: 필요한 메서드가 넷(initialize·ping·tools/list·tools/call)뿐이고, 워커 번들 무게 예산이 빠듯하다.
 *
 * 이 파일은 **순수 처리기**다(DB 는 주입) — 라우트는 `mcp-public.routes.ts`, 데이터는 `open-deals.ts`(REST 와 같은 것).
 * 1단계라 **읽기 도구만** 있다. 결제·예약 같은 쓰기 도구를 더하려면 인증부터 설계해야 한다(3단계).
 */
import { normalizeSearch, searchOpenDeals, getOpenDeal, listOpenCategories, needsNarrowing, NARROWING_REQUIRED_MESSAGE, OPEN_CATEGORIES, OPEN_SORTS, OPEN_MAX_LIMIT, OPEN_MAX_PAGE } from './open-deals'

export const MCP_SERVER_NAME = 'urdeal'
export const MCP_SERVER_VERSION = '1.0.0'
/** 최신이 앞. 클라이언트가 이 중 하나를 말하면 그대로 돌려주고, 모르는 값이면 맨 앞을 제안한다(스펙의 협상 규칙). */
export const MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const

const INSTRUCTIONS = [
  '유어딜(urdeal.kr)은 한국의 동네 가게 할인 이용권 서비스입니다.',
  '손님은 온라인에서 할인가로 이용권을 사고, 가게에서 QR/PIN 으로 사용합니다(식사·미용·숙소·생활 서비스 등).',
  '도구는 모두 읽기 전용입니다. 구매는 각 이용권의 url 에서 사용자가 직접 합니다.',
  '가격은 원(KRW) 단위 정수, 시각은 UTC ISO 8601 입니다. 사용자에게 보여 줄 때는 한국 시간으로 바꿔 주세요.',
].join(' ')

export const MCP_TOOLS = [
  {
    name: 'search_deals',
    title: '이용권 검색',
    description:
      '유어딜에서 판매 중인 할인 이용권을 찾습니다. 키워드(가게 이름·메뉴), 카테고리, 지역(주소 일부, 예: "강남구", "부산"), ' +
      '또는 위도·경도(가까운 순)로 찾을 수 있습니다. query·area·위치 중 하나는 꼭 주세요(전체 목록은 주지 않습니다). ' +
      '결과의 url 로 사용자가 바로 구매할 수 있습니다.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '가게 이름이나 메뉴 키워드 (예: "김밥", "닭도리탕")', maxLength: 40 },
        category: { type: 'string', enum: OPEN_CATEGORIES.map((c) => c.key), description: OPEN_CATEGORIES.map((c) => `${c.key}=${c.label}`).join(', ') },
        area: { type: 'string', description: '주소에 포함된 지역 이름 (예: "서초구", "부산 강서구")', maxLength: 30 },
        latitude: { type: 'number', minimum: -90, maximum: 90, description: '기준 위치 위도 — longitude 와 함께 주면 가까운 순으로 정렬' },
        longitude: { type: 'number', minimum: -180, maximum: 180 },
        sort: { type: 'string', enum: [...OPEN_SORTS], description: 'popular(인기·기본) newest discount(할인율) price(낮은 가격) rating distance(위치 필요)' },
        limit: { type: 'integer', minimum: 1, maximum: OPEN_MAX_LIMIT, default: OPEN_MAX_LIMIT },
        page: { type: 'integer', minimum: 1, maximum: OPEN_MAX_PAGE, default: 1 },
      },
      additionalProperties: false,
    },
    annotations: { title: '이용권 검색', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'get_deal',
    title: '이용권 상세',
    description: '이용권 하나의 상세(설명·사용 조건·유효기간·예약 필요 여부·사진)를 봅니다. id 는 search_deals 결과에서 얻습니다.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'integer', minimum: 1, description: '이용권 id' } },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { title: '이용권 상세', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'list_categories',
    title: '카테고리 목록',
    description: '검색에 쓸 수 있는 이용권 카테고리 목록입니다.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: '카테고리 목록', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
] as const

export interface JsonRpcMessage {
  jsonrpc?: unknown
  id?: unknown
  method?: unknown
  params?: unknown
}

type JsonRpcId = string | number | null
export type JsonRpcResponse =
  | { jsonrpc: '2.0'; id: JsonRpcId; result: unknown }
  | { jsonrpc: '2.0'; id: JsonRpcId; error: { code: number; message: string } }

export const RPC = { PARSE: -32700, INVALID_REQUEST: -32600, METHOD_NOT_FOUND: -32601, INVALID_PARAMS: -32602, INTERNAL: -32603 } as const

const ok = (id: JsonRpcId, result: unknown): JsonRpcResponse => ({ jsonrpc: '2.0', id, result })
const fail = (id: JsonRpcId, code: number, message: string): JsonRpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } })

function toolResult(data: unknown, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
    isError,
  }
}

function isValidId(v: unknown): v is string | number {
  return typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))
}

/**
 * 메시지 하나 처리. 알림(id 없음)이면 `null` — 라우트는 202 로 답한다.
 * `getDb` 는 도구가 실제로 DB 를 쓸 때만 부른다(initialize·tools/list 는 DB 0).
 */
export async function handleMcpMessage(msg: unknown, getDb: () => D1Database): Promise<JsonRpcResponse | null> {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return fail(null, RPC.INVALID_REQUEST, 'Invalid Request')
  const m = msg as JsonRpcMessage
  if (m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
    return fail(isValidId(m.id) ? m.id : null, RPC.INVALID_REQUEST, 'Invalid Request')
  }
  // 알림: 답하지 않는다(notifications/initialized 등).
  if (m.id === undefined) return null
  if (!isValidId(m.id)) return fail(null, RPC.INVALID_REQUEST, 'Invalid Request')
  const id = m.id
  const params = (m.params && typeof m.params === 'object' ? m.params : {}) as Record<string, unknown>

  switch (m.method) {
    case 'initialize': {
      const asked = String(params.protocolVersion ?? '')
      const version = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0]
      return ok(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: MCP_SERVER_NAME, title: '유어딜', version: MCP_SERVER_VERSION, websiteUrl: 'https://urdeal.kr/developers' },
        instructions: INSTRUCTIONS,
      })
    }
    case 'ping':
      return ok(id, {})
    case 'tools/list':
      return ok(id, { tools: MCP_TOOLS })
    case 'resources/list':
      return ok(id, { resources: [] })
    case 'prompts/list':
      return ok(id, { prompts: [] })
    case 'tools/call': {
      const name = String(params.name ?? '')
      const args = (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Record<string, unknown>
      try {
        if (name === 'list_categories') return ok(id, toolResult({ categories: listOpenCategories() }))
        if (name === 'search_deals') {
          const p = normalizeSearch({
            q: args.query, category: args.category, area: args.area,
            lat: args.latitude, lng: args.longitude, sort: args.sort, page: args.page,
            limit: args.limit,
          })
          if (needsNarrowing(p)) return ok(id, toolResult({ error: NARROWING_REQUIRED_MESSAGE }, true))
          return ok(id, toolResult(await searchOpenDeals(getDb(), p)))
        }
        if (name === 'get_deal') {
          const dealId = Number(args.id)
          if (!Number.isInteger(dealId) || dealId <= 0) return fail(id, RPC.INVALID_PARAMS, 'id 는 1 이상의 정수여야 합니다')
          const deal = await getOpenDeal(getDb(), dealId)
          // 도구 실행 오류는 JSON-RPC 오류가 아니라 isError 결과로 — AI 가 읽고 다음 행동을 고를 수 있게(스펙 권장).
          if (!deal) return ok(id, toolResult({ error: '판매 중인 이용권이 아닙니다(없거나 판매 종료).' }, true))
          return ok(id, toolResult({ deal }))
        }
        return fail(id, RPC.INVALID_PARAMS, `알 수 없는 도구: ${name.slice(0, 60)}`)
      } catch {
        // 내부 오류 원문(DB 메시지 등)은 밖으로 내보내지 않는다 — safe-error 규칙.
        return ok(id, toolResult({ error: '일시적인 오류입니다. 잠시 후 다시 시도해 주세요.' }, true))
      }
    }
    default:
      return fail(id, RPC.METHOD_NOT_FOUND, 'Method not found')
  }
}
