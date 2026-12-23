/** 📸 마이 마지막 화면 (2026-12-23) — 시험이 실제로 실패할 수 있는지 */
const TEST = 'src/tests/unit/my-snapshot-2026-12-23.test.tsx'
const BOOT = 'src/worker/utils/my-snapshot-boot.ts'
const HOOK = 'src/pages/user-profile/my-snapshot-save.ts'
export default [
  {
    name: '[마이 첫 화면] 다른 사람 화면이 뜬다',
    file: BOOT, find: "s.w!==id+'|'+a2.slice(-16)||", replace: '', test: TEST,
    why: '같은 폰을 둘이 쓰면 앞사람의 가게 이름과 메뉴가 뒷사람에게 보인다.',
  },
  {
    name: '[마이 첫 화면] 에이전시에게 로그인 전 화면이 남는다',
    file: BOOT, find: 'if(g)g.parentNode.removeChild(g);', replace: '', test: TEST,
    why: '로그인해 둔 에이전시가 3초 동안 "카카오로 시작하기" 를 본다(2026-12-23 실측).',
  },
  {
    name: '[마이 첫 화면] 어제 숫자가 보인다',
    file: HOOK, find: "if (len(el) <= 24) { el.style.visibility = 'hidden'; continue }", replace: 'if (len(el) <= 24) continue', test: TEST,
    why: '어제 매출이 오늘 매출 자리에 뜬다.',
  },
  {
    name: '[마이 첫 화면] 로그아웃해도 남는다',
    file: 'src/utils/auth.ts', find: 'const keysToRemove: string[] = [MY_SNAP_KEY]', replace: 'const keysToRemove: string[] = []', test: TEST,
    why: '나간 사람의 화면이 그 기기에 남는다.',
  },
  {
    name: '[마이 첫 화면] 에이전시 직원 좌석이 마이로 끌려간다',
    file: BOOT, find: "if(!id||ag)return;history.replaceState(null,'',T)", replace: "if(!id)return;history.replaceState(null,'',T)", test: TEST,
    why: '직원이 알림톡을 누르면 에이전시 화면 대신 자기 마이가 뜬다.',
  },
  {
    name: '[마이 첫 화면] 폰에서 로딩 바탕이 회색으로 번쩍인다',
    file: 'src/shared/stores/useTheme.ts', find: "window.matchMedia('(min-width: 1024px)').matches", replace: "window.matchMedia('(min-width: 0px)') !== null", test: TEST,
    why: '흰색 → 회색 → 흰색. 로딩이 뜨는 모든 화면이 번쩍인다.',
  },
  {
    name: '[마이 첫 화면] 사장님 구역 코드를 워커가 안 싣는다(죽은 맵)',
    file: 'src/worker/index.ts', find: 'owner: MY_DEVICE_CHUNKS.owner, ', replace: '', test: 'scripts/check-loader-continuity.mjs',
    why: '빌드는 표를 만들지만 아무도 안 받는다 — 사장님 가게 칸이 다시 늦게 뜬다.',
  },
]
