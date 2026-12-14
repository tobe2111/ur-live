/** 🌐🔑 2026-12-14 api.urdeal.kr · 어드민 키 개별 회수 — 가드: src/tests/unit/open-api-host-admin-keys-2026-12-14.test.ts */
const TEST = 'src/tests/unit/open-api-host-admin-keys-2026-12-14.test.ts'

export default [
  {
    name: '[api-host] 키 관리 경로를 api 호스트로 넘긴다',
    file: 'src/features/open-api/api-host.ts',
    find: "  if (pathname === '/v1' || pathname.startsWith('/v1/')) return `/api/open${pathname}`",
    replace: "  if (pathname === '/v1' || pathname.startsWith('/v1/')) return `/api/open${pathname}`\n  if (pathname.startsWith('/api/')) return pathname",
    test: TEST,
    why: '쿠키 세션 경로(키 만들기·어드민)가 api 호스트에서도 열린다 — 이 호스트는 읽기 API 전용이다.',
  },
  {
    name: '[api-host] 넘길 때 메서드를 잃는다(POST /mcp 가 GET 이 된다)',
    file: 'src/features/open-api/api-host.ts',
    find: '    method: request.method,\n',
    replace: '',
    test: TEST,
    why: 'MCP 는 POST 다 — 메서드를 잃으면 api.urdeal.kr/mcp 가 통째로 죽는다(Node 실측 사고).',
  },
  {
    name: '[api-host] 워커 맨 앞 배선이 사라진다',
    file: 'src/worker/index.ts',
    find: 'if (host === API_HOST) { const r = routeApiHost(request); return r instanceof Response ? r : app.fetch(r, env as never, ctx as never); }',
    replace: '',
    test: TEST,
    why: '도메인은 붙었는데 api 호스트가 소비자 앱 셸을 내준다.',
  },
  {
    name: '[admin-keys] 회수에 사유를 안 받는다',
    file: 'src/features/open-api/admin-partner-keys.routes.ts',
    find: "    if (!reason) return c.json({ success: false, error: '회수 사유를 적어 주세요' }, 400)\n",
    replace: '',
    test: TEST,
    why: '감사 기록에 왜 끊었는지가 안 남는다.',
  },
  {
    name: '[admin-keys] CS 도 회수할 수 있다',
    file: 'src/shared/admin-roles.ts',
    find: "/^\\/api\\/admin\\/partner-keys\\/[^/]+\\/revoke(?:$|[/?])/, allow: ['ops'] }",
    replace: "/^\\/api\\/admin\\/partner-keys\\/[^/]+\\/revoke(?:$|[/?])/, allow: ['ops', 'cs'] }",
    test: TEST,
    why: '회수는 운영 판단이다 — 역할 표가 넓어지면 조용히 열린다.',
  },
  {
    name: '[admin-keys] 목록이 키 해시를 고른다',
    file: 'src/features/open-api/partner-keys.ts',
    find: '`SELECT k.id, k.user_id, u.name AS user_name, u.handle, k.name, k.key_prefix, k.created_at, k.last_used_at, k.revoked_at\n       FROM user_api_keys k LEFT JOIN users u ON u.id = k.user_id\n      ${where',
    replace: '`SELECT k.id, k.user_id, u.name AS user_name, u.handle, k.name, k.key_prefix, k.token_hash, k.created_at, k.last_used_at, k.revoked_at\n       FROM user_api_keys k LEFT JOIN users u ON u.id = k.user_id\n      ${where',
    test: TEST,
    why: '해시가 어드민 화면·로그로 새면 무차별 대입의 표적이 된다.',
  },
]
