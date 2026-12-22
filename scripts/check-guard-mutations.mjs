#!/usr/bin/env node
/**
 * 🧬 **가드가 실제로 실패할 수 있는지 기계가 확인한다** (되돌려-검증 자동화).
 *
 * ## 왜 (2026-08-01~02 하루에 **세 번** 났다)
 * 이 레포의 반복 사고는 "검사가 실패한다"가 아니라 **"검사가 실패할 수 없다"** 이다.
 * 배포는 초록불이고 아무도 모른다. 같은 날 내가 만든 가드 세 개가 전부 그랬다:
 *
 * 1. `배열을 reverse 해도 같은가` — 15개 배열의 reverse 는 인덱스 i→14−i 라 **홀짝이 보존**돼
 *    2조 분할에 영향이 0 이었다. 정렬을 통째로 지워도 초록불.
 * 2. `phase 이름이 바뀌면 조가 흔들린다` — `maintenance?…` 의 이웃이 `?` 앞에서 이미 갈려
 *    실제로는 안 일어나는 일이었다. 쿼리 제거를 무력화해도 초록불.
 * 3. `한 회차가 예산을 넘지 않는다` — 픽스처에 **일 1회 레인이 하나도 없어** `always` 가 늘
 *    빈 배열이었다. 라이브에선 예산 8 에 12개가 떠서 3개가 잘리고 있었는데도 초록불.
 *
 * 셋 다 **손으로 주입해 보고서야** 알았다. 손으로 하면 다음 세션은 안 한다.
 *
 * ## 무엇을 하는가
 * 아래 `MUTATIONS` 의 각 항목에 대해: 소스에 알려진 결함을 심고 → 지정 테스트를 돌리고 →
 * **빨간불이 안 뜨면 실패**시킨다. 그리고 원본을 복원한다.
 *
 * 두 가지를 동시에 잡는다:
 *   ① **헛도는 가드** — 결함을 심었는데 테스트가 통과 = 그 가드는 아무것도 안 지키고 있다.
 *   ② **낡은 지도** — `find` 문자열이 소스에 없음 = 코드가 옮겨갔는데 이 검증만 남았다.
 *      (이 레포가 잠금표에서 겪은 바로 그 클래스. 조용히 통과시키지 않고 **실패**로 다룬다.)
 *
 * ## ⚠️ 안전
 * 소스를 **실제로 수정**하므로 반드시 복원한다: try/finally + 프로세스 시그널 훅 + 종료 시 재확인.
 * 원본은 메모리에 담고, 어떤 경로로 끝나도 되돌린다. (그래도 중단됐다면 `git diff` 로 확인할 것.)
 *
 * ## 새 가드를 만들면 여기에 한 줄 추가하라
 * 이게 이 레포의 "깨뜨려서 확인" 규율의 **기계 버전**이다. 항목이 없는 가드는 다음 세션에
 * 조용히 헛돌 수 있다.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { changedScope, inScope, testReadsChangedFile } from './guard-mutations-scope.mjs'
import { GUARD_RUNNER, touchesGuardScripts } from './guard-mutations-scope.mjs'
import {
  changedInjectionNames, foldDuplicateInjections, runnerLogicChanged, testSpawnsSubprocess,
} from './guard-mutations-manifest-diff.mjs'
import { assignShards, parseShard } from './guard-mutations-shard.mjs'
import { unknownArgs } from './guard-mutations-args.mjs'
import { parseHunks, pickNearEdits } from './guard-mutations-near-edits.mjs'

// 🚫 모르는 인자 = 시작하지 않는다 — 조용히 전수로 떨어져 소스를 망가뜨리는 사고가 두 번 있었다(근거: guard-mutations-args.mjs).
{
  const bad = unknownArgs(process.argv.slice(2))
  if (bad.length) {
    console.error(`❌ check-guard-mutations: 모르는 인자 ${bad.join(' · ')} — 아무것도 주입하지 않고 멈춘다.`)
    console.error('   쓸 수 있는 것: -s · --only <이름 일부> · --changed · --shard k/n · --near-edits [--budget-sec N] · --verify-clean · --map-only · --count · --dump-manifest · --scope-json')
    console.error('   (`--plan` 은 guard-mutations-shard.mjs 의 인자다)')
    process.exit(2)
  }
}

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const STRICT = process.argv.includes('-s') || process.argv.includes('--strict')
/**
 * 🔍 `--only <부분문자열>` — 한 건만 돌린다(이름 부분일치).
 * 전수는 45회 vitest 라 ~1.5분이고, 주입 하나를 손보는 동안 그걸 매번 기다리면 결국 **확인을
 * 건너뛰게 된다** — 이 레포가 반복해서 당한 자리다. CI 는 인자 없이 전수로 돈다.
 */
const ONLY = (() => {
  // 🩸 `--only=X`(등호형)도 받는다 — 2026-08-31 에 등호형으로 부르니 `indexOf('--only')` 가 -1 이라
  //    **필터 없이 567건 전수**가 조용히 돌았다(주입이 남의 파일에 들어간 채 12분). 이 레포가 반복해
  //    당한 "검사가 조용히 다른 걸 한다" 클래스라, 모르고 지나가느니 형태를 둘 다 받는 게 맞다.
  const eq = process.argv.find(a => a.startsWith('--only='))
  if (eq) return eq.slice('--only='.length)
  const i = process.argv.indexOf('--only')
  return i !== -1 ? process.argv[i + 1] : null
})()

/**
 * 🧹 `--verify-clean` — **아무것도 주입하지 않고**, 작업트리에 주입 잔재가 남아 있는지만 본다(수초).
 *
 * 왜 별도 모드인가: 이 스크립트는 끝에서 복원을 확인하지만 그건 **끝까지 갔을 때** 얘기다.
 * 전수는 100건 넘는 vitest 라 오래 걸려서 중간에 끊기기 쉽고(타임아웃·Ctrl-C·`kill -9`),
 * 그러면 마지막에 주입된 파일이 **그대로 남는다**. 2026-08-03 실측: 끊긴 harness 가
 * `lane-aimd.ts`·`lane-cadence.ts`·`influencer-auto-collect.ts` 3개를 바꿔 놓은 채였고,
 * 그중 하나는 **같은 날 다른 세션이 고친 커서 버그를 되살리는** 내용이었다 — `git add -A` 로
 * 하마터면 그대로 커밋될 뻔했다.
 *
 * ⇒ **harness 를 중간에 끊었으면 커밋 전에 이걸 돌려라.** `git diff` 로 눈으로 보는 것보다 확실하다
 *   (주입 한 줄은 정상 코드와 구분이 안 간다).
 */
const VERIFY_CLEAN = process.argv.includes('--verify-clean')
/**
 * 🗺️ `--map-only` — **아무것도 주입하지 않고**, 각 주입의 `find` 가 코드에 유일하게 있는지만 본다(수초).
 *
 * 왜 필요한가: 전수는 500건 넘는 vitest 라 20분+ 걸려 로컬에서 돌리기 어렵다. 그래서 코드를 고친 뒤
 * **그 파일의 기존 주입이 낡았는지**를 로컬에서 못 보고 CI 에 가서야 알게 된다 — 2026-08-27 에
 * `aboveFold={i < 4 …}` 를 상수로 바꾸면서 정확히 그렇게 한 사이클을 태웠다.
 * 지도가 낡았는지(`find` 부재·주석에만 존재·2곳 이상)는 **테스트 없이 문자열 검사만으로** 판정되므로,
 * 그 부분만 떼어 즉시 돌린다. ⚠️ 이 모드는 "가드가 실제로 실패할 수 있는가"는 **검사하지 않는다** —
 * 그건 전수(또는 `--only`)의 몫이다. 커밋 전 지도 점검용이지 되돌려-검증의 대체가 아니다.
 */
const MAP_ONLY = process.argv.includes('--map-only')

/**
 * ⏱️ `--changed` — **PR 에서는 이 변경이 건드린 주입만** 돌린다 (2026-09-08 대표 지시).
 *
 * 실측: Verify 48분 29초 중 이 스크립트가 **37분 24초 = 77%**(job 101957335695 스텝 타이밍).
 * 그 뒤로도 주입 수를 따라 자랐다 — 1,963건 `77.4분`(2026-09-26) → **2,230건 `82.3분`**(2026-09-30,
 * run 36667310778 · Verify 전체 95.5분). 그래서 **전수는 "몇 분" 이 아니라 job 결론으로 판정한다.**
 * 950건을 넘어 선형으로 는다. 그 길이의 2차 피해가 더 컸다 — CI 가 도는 동안 main 이 움직이고,
 * 거의 모든 PR 이 이 매니페스트를 건드리니 **머지마다 충돌**했다(하루 4번 중 3번이 405 conflict).
 *
 * 판정은 `guard-mutations-scope.mjs` 에 있다 — **순수 함수라 테스트가 동작을 직접 잰다.**
 * 여기 두면 그것을 지키는 주입의 `find` 가 이 파일의 매니페스트 안에도 있어 **자기참조**가 된다
 * (실제로 "주입 대상이 2곳" 으로 잡혀 이 파일에서 뽑아냈다).
 * 🔴 좁힌 만큼은 `guard-mutations-full.yml`(main push + 야간)이 전수로 되찾는다 — 둘은 짝이다.
 */
/**
 * 📤 `--dump-manifest` — 주입 목록만 JSON 으로 찍고 **아무것도 하지 않고** 끝낸다.
 *
 * 왜: `--changed` 가 "이 PR 이 실제로 바꾼 주입" 을 고르려면 **base(main) 의 목록**이 필요한데,
 * 이 파일은 최상위 스크립트라 import 하면 그대로 실행돼 버린다. 그래서 base 소스를 임시로 풀어
 * 이 모드로 **하위 프로세스에서** 한 번 찍게 한다(소스 접근·자물쇠 이전에 끝난다).
 */
const DUMP_MANIFEST = process.argv.includes('--dump-manifest')
const CHANGED = process.argv.includes('--changed')
/**
 * 🎯 `--near-edits` — **올리기 전**(pre-push)에 내가 고친 자리 근처의 주입만 돈다 (2026-11-10).
 * 고르는 규칙·근거·못 하는 것: `guard-mutations-near-edits.mjs` 머리말. CI 는 계속 `--changed` 를 돈다.
 * `--budget-sec N` — 그 시간을 넘기면 남은 주입은 **건너뛰고 그렇다고 말한다**(푸시가 하염없이 늘지 않게).
 */
const NEAR = process.argv.includes('--near-edits')
const BUDGET_MS = (() => {
  const eq = process.argv.find((a) => a.startsWith('--budget-sec='))
  const i = process.argv.indexOf('--budget-sec')
  const v = Number(eq ? eq.slice('--budget-sec='.length) : i >= 0 ? process.argv[i + 1] : NaN)
  return Number.isFinite(v) && v > 0 ? v * 1000 : 0
})()
/**
 * 🧩 `--shard k/n` — **전수를 n 조각으로 갈라 그중 k 번째만** 돈다 (2026-10-01).
 *
 * 왜: 전수 벽시계가 주입 수에 선형이라 `timeout-minutes: 90` 을 향해 기어올랐다(3주에 42→77분).
 * 조각을 쓰면 벽시계가 `O(주입수 / n)` 이 되고, n 은 야간 워크플로의 계획 작업이 **세어서** 정한다.
 * 근거·상수·분배 규칙: `guard-mutations-shard.mjs` 머리주석.
 *
 * ⚠️ `--changed`·`--only` 와 **같이 쓰지 않는다** — 둘 다 이미 "일부만" 고르는 장치라, 겹치면
 * 무엇이 돌았는지가 둘의 교집합이 되어 *초록이 무엇을 보증하는지* 말할 수 없게 된다.
 */
const SHARD = parseShard(process.argv)
// ⏱️ 2026-11-03: `--changed --shard k/n` 은 허용한다 — **변경분을 n 대가 나눠** 돈다(PR 검사가 한 대에서
//   14~27분 걸려, 그 사이 새 푸시·main 이동으로 42% 가 취소됐다). 그때 조각 배분은 ALL 이 아니라
//   **변경분 목록**에서 한다(아래 SHARD_PICK) — 그래야 n 개 조각의 합이 정확히 변경분이다.
//   `--only` 와는 여전히 같이 쓰지 않는다(이름 필터 위에 조각을 얹으면 무엇이 돌았는지 말할 수 없다).
if (SHARD && ONLY) {
  console.error('❌ --shard 는 --only 와 같이 쓸 수 없다 — 초록이 무엇을 보증하는지 모호해진다.')
  process.exit(1)
}
// 🎯 `--near-edits` 는 그 자체로 "일부만" 고르는 장치다 — 다른 거르개와 겹치면 초록이 무엇을 보증하는지 말할 수 없다.
if (NEAR && (ONLY || SHARD || CHANGED)) {
  console.error('❌ --near-edits 는 --only · --shard · --changed 와 같이 쓸 수 없다.')
  process.exit(1)
}
const SCOPE = changedScope({
  enabled: CHANGED,
  baseRef: process.env.GUARD_MUTATIONS_BASE,
  run: (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }),
})

/**
 * @typedef {{name:string, file:string, find:string, replace:string, test:string, why:string}} Mutation
 * `find` 는 소스에 **정확히 한 번** 나타나는 문자열이어야 한다(여러 번이면 첫 번째만 바뀌어
 * 의도한 결함이 아닐 수 있다 — 그래서 개수도 검사한다).
 */
/** @type {Mutation[]} */
const MUTATIONS = [
  // ── 🧭 대시보드 Rinda 껍데기 (2026-09-14 대표 시안) — docs/design/dashboard-rinda-2026-09.md ──
  {
    name: '🧭 라이트 래퍼가 --brand-tint 를 안 되박는다 (다크 모드에서 활성 메뉴가 검어진다)',
    file: 'src/index.css',
    // ⚠️ 2026-09-15: 앵커가 `}\n.light-island` 로 **다음 블록에 붙어** 있었다. 그 사이에 주석 한 줄이
    //    들어오자(같은 날 다른 세션의 되박기 설명) 지도가 낡아 CI 가 빨간불을 냈다.
    //    ⇒ 블록 **자기 끝**만 가리킨다 — 옆 블록이 무엇이든 상관없게.
    find: '  --brand-tint: #EAF1FE;\n  --brand-text: #1C69EF;\n}',
    replace: '}',
    test: 'src/tests/unit/dashboard-rinda-shell.test.ts',
    why:
      '사이드바가 흰 면이 되면서 비로소 도달 가능해진 경로다. 사용자가 OS/앱 다크 모드를 켜 두면 ' +
      ':root.dark 의 --brand-tint(#16243D, 남색)가 새어 들어와 활성 메뉴 알약이 검게 뜬다. ' +
      'index.css 가 --lift 에 대해 이미 경고해 둔 사고의 재발이고, 화면엔 "색이 좀 이상하다"로만 보인다.',
  },
  {
    name: '🧭 사이드바 CTA 필터가 검색 색인까지 먹는다 (이용권 등록이 ⌘K 에서 사라진다)',
    file: 'src/components/seller-layout/useSellerNavModel.ts',
    find: '...orderedNavGroups.flatMap((g) => g.items.map',
    replace: '...renderedNavGroups.flatMap((g) => g.items.map',
    test: 'src/tests/unit/dashboard-rinda-shell.test.ts',
    why:
      "'이용권 등록'을 파란 CTA 로 뽑아내면서 **그리는 목록만** 걸러야 한다. 색인 원본까지 거르면 " +
      '그 페이지는 메뉴에도 검색에도 없어진다 — 이 레포가 반복해 겪은 "페이지는 있는데 닿을 수 없다".',
  },
  {
    name: '뒤로가기 복원 — /browse POP 조회 무력화',
    file: 'src/pages/browse/list-restore.ts',
    find: "navType === 'POP' ? readListView<BrowseViewState>(keyRef.current) : null",
    replace: 'null',
    test: 'src/tests/unit/list-view-restore-2026-09-13.test.ts',
    why: '귀속 지점. 이 한 줄을 무력화하면 뒤로 왔을 때 목록이 1페이지로 무너지고 맨 위 항목이 달라진다.',
  },
  {
    name: '뒤로가기 복원 — /browse 마운트 리셋 스킵 제거',
    file: 'src/pages/BrowsePage.tsx',
    find: 'if (browseSkipFirstRef.current) { browseSkipFirstRef.current = false; return }',
    replace: 'if (false) { return }',
    test: 'src/tests/unit/list-view-restore-2026-09-13.test.ts',
    why: "setProducts([]) 가 복원본을 지우고 1페이지만 다시 받아 목록이 도로 짧아진다.",
  },
  {
    name: '뒤로가기 복원 — /map 모듈 캐시 동기 소비 제거',
    file: 'src/hooks/queries/useMapProducts.ts',
    find: 'useState<Entry>(() => seedOf(cacheKey)',
    replace: 'useState<Entry>(() => (null as Entry | null)',
    test: 'src/tests/unit/list-view-restore-2026-09-13.test.ts',
    why: '/map 은 이미 정상인데(실측) 이 한 줄이 사라지면 뒤로가기가 1페이지로 무너진다 — 그 장치를 잠근다.',
  },
  {
    name: '뒤로가기 복원 — 유어샵 메모리 캐시 소비 제거',
    file: 'src/pages/CuratorPage.tsx',
    find: 'return getCuratorCache(handle)',
    replace: 'return null',
    test: 'src/tests/unit/list-view-restore-2026-09-13.test.ts',
    why: '유어샵도 이미 정상인데 이 줄이 사라지면 재진입마다 cold fetch 로 되돌아간다.',
  },
  {
    name: '뒤로가기 복원 — POP 조회를 무력화',
    // 🔀 2026-09-15: 이 판정이 `VouchersPage` → `vouchers/warm-seed.ts` 로 **옮겨졌다**(웜 시드와
    //    한 자리에 모으면서). 불변식은 그대로라 주입을 지우지 않고 새 자리로 재조준한다.
    file: 'src/pages/vouchers/warm-seed.ts',
    find: "const restored = navType === 'POP' ? readListView<S>(viewKey) : null",
    replace: 'const restored = null',
    test: 'src/tests/unit/list-view-restore-2026-09-13.test.ts',
    why: '이 한 줄이 이 사고의 귀속 지점이다(되돌려-검증: 브라우저 실측 4항목 전부 빨간불).',
  },
  {
    name: '뒤로가기 복원 — 마운트 재fetch 스킵 제거',
    file: 'src/pages/VouchersPage.tsx',
    find: 'if (restored != null || ssrSeedRef.current != null) return',
    replace: 'if (ssrSeedRef.current != null) return',
    test: 'src/tests/unit/list-view-restore-2026-09-13.test.ts',
    why: '재fetch 하면 응답이 1페이지뿐이라 되살린 목록이 도로 20개로 잘린다(증상 재발).',
  },
  {
    name: "뒤로가기 복원 — '더보기' cap 리셋 스킵 제거",
    file: 'src/pages/VouchersPage.tsx',
    find: 'if (embedResetSkipRef.current) { embedResetSkipRef.current = false; return }',
    replace: 'if (false) { return }',
    test: 'src/tests/unit/list-view-restore-2026-09-13.test.ts',
    why: '마운트에서 cap 이 8 로 돌아가 문서가 짧아지고, 그러면 스크롤 복원도 같이 깨진다.',
  },
  {
    name: '뒤로가기 복원 — 필터 스탬프 검사 제거',
    file: 'src/pages/VouchersPage.tsx',
    find: 'productsKeyRef.current !== viewKey) return',
    replace: 'false) return',
    test: 'src/tests/unit/list-view-restore-2026-09-13.test.ts',
    why: '필터 전환 중에 보관하면 새 키에 옛 카테고리 목록이 들어간다.',
  },
  {
    name: '🏷️ 매장명이 없어도 빈 줄이 남는다 (카드 높이가 갈린다)',
    file: 'src/components/home/UrShortsRail.tsx',
    find: '          {item.store_name && (',
    replace: '          {true && (',
    test: 'src/tests/unit/urshorts-card-info.test.ts',
    why:
      '매장이 안 붙은 이용권에서 빈 줄이 남아 카드마다 글자 시작 높이가 달라진다. ' +
      '화면엔 그냥 여백으로 보여서 아무도 버그로 안 읽고, 레일만 들쭉날쭉해진다.',
  },
  {
    name: '🏷️ 재생시간 배지가 아래로 내려가 가격 위에 얹힌다',
    file: 'src/components/home/UrShortsRail.tsx',
    find: 'className="absolute right-1.5 top-1.5 rounded bg-black/60',
    replace: 'className="absolute right-1.5 bottom-1.5 rounded bg-black/60',
    test: 'src/tests/unit/urshorts-card-info.test.ts',
    why:
      '글자가 네 줄이라 카드 아래쪽은 스크림이 다 차지한다. 배지를 내리면 판매가 위에 겹쳐 ' +
      '가격이 가려지는데, 시간이 없는 영상에서는 안 겹쳐서 일부 카드에서만 깨진다.',
  },
  {
    name: '🏷️ 레일 카드가 할인율을 또 자체 계산한다 (세 번째 정의)',
    file: 'src/components/home/UrShortsRail.tsx',
    find: '  const pd = priceDisplay(item)',
    replace: '  const pd = { ...priceDisplay(item), discount: Number(item.discount_rate) || 0 }',
    test: 'src/tests/unit/urshorts-card-info.test.ts',
    why:
      '같은 상품이 홈 딜 카드·구매 바·레일 카드에서 서로 다른 %를 보이게 된다. ' +
      '셋 다 에러를 안 내므로 사용자가 신고할 때까지 아무도 모른다.',
  },
  {
    name: '🔎 이용권을 다시 숫자 ID 로 넣게 한다 (고르는 칸 제거)',
    file: 'src/pages/AdminUrShortsPage.tsx',
    find: '                  <ProductPicker',
    replace: '                  <input placeholder="상품 ID" /> && <ProductPicker',
    test: 'src/tests/unit/urshorts-admin-usability.test.ts',
    why:
      '번호를 아는 사람은 아무도 없고, **틀린 번호를 넣어도 아무 에러가 안 난다** — 존재하는 ' +
      '다른 상품이면 엉뚱한 이용권에 영상이 조용히 붙어 그대로 홈에 나간다.',
  },
  {
    name: '🔎 고르는 목록이 꺼진 상품까지 보여 준다 (붙여도 홈에 안 나온다)',
    file: 'src/pages/admin-urshorts/ProductPicker.tsx',
    find: '`/api/admin/products?status=active&limit=20&q=${encodeURIComponent(term)}`',
    replace: '`/api/admin/products?limit=20&q=${encodeURIComponent(term)}`',
    test: 'src/tests/unit/urshorts-admin-usability.test.ts',
    why:
      '공개 쿼리가 `p.is_active = 1` 로 거르므로 꺼진 상품에 연결하면 홈에 영영 안 나온다. ' +
      '어드민 화면은 "연결됨"으로 보여서 왜 안 뜨는지 알 길이 없다.',
  },
  {
    name: '📝 제목·채널 자동 채우기가 사라진다 (snippet 제거)',
    file: 'src/features/urshorts/api/urshorts.routes.ts',
    find: 'part=contentDetails,snippet',
    replace: 'part=contentDetails',
    test: 'src/tests/unit/urshorts-admin-usability.test.ts',
    why:
      'videos.list 는 파트를 늘려도 1 unit 이라 snippet 은 공짜인데, 빼면 화면이 다시 ' +
      '"채널 미상"이 되고 사람이 제목을 손으로 적어야 한다. 쿼터는 한 푼도 안 아낀다.',
  },
  {
    name: '📝 유튜브 값이 사람이 고쳐 쓴 제목을 덮어쓴다',
    file: 'src/features/urshorts/api/urshorts.routes.ts',
    find: "(body?.title ?? '').slice(0, 200) || verdict.title",
    replace: "verdict.title || (body?.title ?? '').slice(0, 200)",
    test: 'src/tests/unit/urshorts-admin-usability.test.ts',
    why:
      '운영자가 다듬어 놓은 제목이 유튜브 원제로 되돌아간다. 저장은 성공하므로 다시 고칠 ' +
      '때까지 아무도 모르고, 고쳐도 다음 저장에 또 덮인다.',
  },
  {
    name: '📝 쇼츠 주소가 메타 조회 실패만으로 거부된다 (fail-soft 상실)',
    file: 'src/features/urshorts/api/urshorts.routes.ts',
    find: '      : { ok: true, duration: null, title: null, channel: null }',
    replace: "      : { ok: false, reason: '영상을 찾지 못했습니다' }",
    test: 'src/tests/unit/urshorts-admin-usability.test.ts',
    why:
      '`/shorts/` 주소는 그 자체로 쇼츠임을 증명하므로 원래 키 없이도 넣을 수 있었다. ' +
      '메타 조회에 묶으면 키가 만료되거나 유튜브가 잠깐 흔들릴 때 등록이 통째로 막힌다.',
  },
  {
    name: '🧾 홈 카드와 구매 바의 할인율 정의가 다시 두 벌이 된다 (SSOT 이탈)',
    file: 'src/pages/main-home/GroupBuyFeedCard.tsx',
    find: '  const { price, originalPrice, discount } = priceDisplay({',
    replace: '  const { price, originalPrice, discount } = ((x) => x)({',
    test: 'src/tests/unit/videos-buy-bar.test.ts',
    why:
      '같은 상품이 홈 카드에서 30%, 유어쇼츠 구매 바에서 0% 로 보이게 된다. 어느 쪽도 에러를 ' +
      '내지 않으므로 사용자가 신고할 때까지 아무도 모르고, 신고가 와도 "어느 쪽이 맞나" 부터 다퉈야 한다.',
  },
  {
    name: '🧾 구매 바에서 정가가 사라진다 (대표 확정 "기존 가격정보도 넣어라" 무력화)',
    file: 'src/pages/VideosPage.tsx',
    find: '              {pd.showOriginal && (',
    replace: '              {false && (',
    test: 'src/tests/unit/videos-buy-bar.test.ts',
    why:
      '할인율만 남고 정가가 사라지면 "30% 29,500원" 이 무엇에서 30% 인지 알 수 없다. ' +
      '화면은 멀쩡해 보이고 숫자도 맞아서 회귀를 눈으로 못 잡는다.',
  },
  {
    name: '🧾 가격 줄이 여러 줄로 깨진다 (nowrap 제거 — 6자리 가격에서 바가 커진다)',
    file: 'src/pages/VideosPage.tsx',
    find: 'flex items-baseline whitespace-nowrap text-[15px]',
    replace: 'flex items-baseline text-[15px]',
    test: 'src/tests/unit/videos-buy-bar.test.ts',
    why:
      '숙소처럼 6~7자리 가격에서 줄이 접혀 바가 높아지고 영상을 더 가린다. 보통 가격에서는 ' +
      '멀쩡해 보여서 개발 중에는 안 드러나고, 비싼 상품에서만 나타난다.',
  },
  {
    name: '🧾 상품명 줄이 사라진다 (안 B → 안 A 로 되돌아감)',
    file: 'src/pages/VideosPage.tsx',
    find: '            {cur.product_name && (',
    replace: '            {false && cur.product_name && (',
    test: 'src/tests/unit/videos-buy-bar.test.ts',
    why:
      '무엇을 사는지 모른 채 구매 버튼을 누르게 된다. 매장명과 가격만으로는 그 매장의 어떤 ' +
      '이용권인지 알 수 없는데, 화면은 깔끔해 보여서 문제로 안 읽힌다.',
  },
  {
    name: '🎬 이용권 없는 영상이 다시 홈에서 사라진다 (LEFT → INNER)',
    file: 'src/features/urshorts/api/urshorts.routes.ts',
    find: '    LEFT JOIN products p ON p.id = s.product_id\n   WHERE s.is_active = 1',
    replace: '    JOIN products p ON p.id = s.product_id\n   WHERE s.is_active = 1',
    test: 'src/tests/unit/urshorts-core.test.ts',
    why:
      '대표가 2026-09-08 에 "이용권 정보를 입력하지 않으면 그냥 정보 없이 두는걸로" 를 확정했다. ' +
      'INNER 로 되돌리면 영상을 넣어 놓고 이용권을 못 고른 순간 레일이 통째로 비는데, 에러가 없어 ' +
      '"왜 홈에 안 나오지" 를 다시 사람이 물어야 드러난다(실제로 그렇게 드러났다).',
  },
  {
    name: '🎬 LEFT JOIN 이 조용히 INNER 가 된다 (NULL 가드 제거)',
    file: 'src/features/urshorts/api/urshorts.routes.ts',
    find: '     AND (p.id IS NULL OR p.is_active = 1)',
    replace: '     AND p.is_active = 1',
    test: 'src/tests/unit/urshorts-core.test.ts',
    why:
      'SQL 은 LEFT JOIN 인데 WHERE 가 NULL 을 걸러 결과는 INNER 와 같아진다. 이게 더 나쁘다 — ' +
      '쿼리를 읽으면 고쳐진 것처럼 보이는데 레일은 여전히 비고, 아무 에러도 안 난다.',
  },
  {
    name: '🎬 이용권 없는 카드에 빈 검정 띠가 남는다',
    file: 'src/components/home/UrShortsRail.tsx',
    find: '        {hasInfo && (',
    replace: '        {true && (',
    test: 'src/tests/unit/urshorts-card-info.test.ts',
    why:
      '값이 하나도 없는데 그라디언트만 그리면 사진 아래가 이유 없이 어두워진다. "정보 없음" 이 ' +
      '아니라 렌더가 깨진 것처럼 보이는데, 콘솔에는 아무것도 안 찍힌다.',
  },
  {
    name: '🎬 살 게 없는 영상에 구매 버튼이 뜬다 (/group-buy/null)',
    file: 'src/pages/VideosPage.tsx',
    find: '      {cur && cur.product_id ? (',
    replace: '      {cur ? (',
    test: 'src/tests/unit/videos-buy-bar.test.ts',
    why:
      '이용권이 안 붙은 영상에서 "구매" 를 누르면 /group-buy/null 로 간다. 404 화면이 아니라 ' +
      '상세 페이지가 빈 채로 뜨는 경로라, 사는 사람은 자기가 뭘 잘못 눌렀다고 생각한다.',
  },
  {
    name: '🎬 허락 게이트가 되살아나 어드민 영상이 홈에서 사라진다',
    file: 'src/features/urshorts/api/urshorts.routes.ts',
    find: '     AND (p.id IS NULL OR p.is_active = 1)\n   ORDER BY s.sort_order',
    replace: '     AND (p.id IS NULL OR p.is_active = 1)\n     AND s.consent = 1\n   ORDER BY s.sort_order',
    test: 'src/tests/unit/urshorts-core.test.ts',
    why:
      '2026-09-08 대표가 "허락 받은 유무 상관없이 메인에 보여지도록" 확정했다. 게이트가 돌아오면 ' +
      '어드민이 올린 영상이 조용히 홈에서 사라지는데, 에러가 없어서 "왜 또 안 나오지" 를 사람이 ' +
      '다시 물어야 드러난다(이 프로젝트에서 이미 한 번 그렇게 드러났다).',
  },
  {
    name: '🎬 어드민 화면이 홈 노출 규칙을 거짓으로 말한다',
    file: 'src/pages/AdminUrShortsPage.tsx',
    find: '확인 안 해도 홈에는 나갑니다',
    replace: '홈에는 안 나갑니다',
    test: 'src/tests/unit/urshorts-core.test.ts',
    why:
      '서버는 내보내는데 화면이 "안 나간다" 고 하면 대표가 있지도 않은 체크를 찾아 헤맨다. ' +
      '코드가 아니라 문구만 낡는 종류라 테스트 말고는 아무도 안 잡는다.',
  },
  {
    name: '🎬 셀러가 남의 상품에 영상을 걸 수 있다 (소유권 검사 제거)',
    file: 'src/features/urshorts/api/urshorts.routes.ts',
    find: 'SELECT id, name FROM products WHERE id = ? AND seller_id = ?',
    replace: 'SELECT id, name FROM products WHERE id = ?',
    test: 'src/tests/unit/urshorts-core.test.ts',
    why:
      '화면이 보낸 product_id 를 그대로 믿으면 아무 셀러나 남의 상품에 영상을 건다(IDOR). ' +
      'A 매장 이용권 옆에 B 매장 영상이 붙어 홈에서 그대로 팔리는데, 에러가 안 나서 신고가 와야 안다.',
  },
  {
    name: '🎬 /videos 가 몰 슬러그 예약어에서 빠진다',
    file: 'src/shared/mall/slug.ts',
    find: "'u', 'urshorts', 'user', 'v', 'videos', 'vouchers',",
    replace: "'u', 'urshorts', 'user', 'v', 'vouchers',",
    test: 'src/tests/unit/mall-branding.test.ts',
    why:
      '`urdeal.kr/{몰슬러그}` 는 한 세그먼트라, 어떤 몰이 videos 를 슬러그로 잡으면 유어쇼츠 뷰어가 ' +
      '통째로 죽는다. 개설되기 전까지는 아무 일도 안 일어나서 몇 달 뒤에 터진다.',
  },
  {
    name: '🎬 재생기가 여러 개 살아남는다 (iframe key 제거)',
    file: 'src/pages/VideosPage.tsx',
    find: '          key={cur.video_id}',
    replace: '          data-key={cur.video_id}',
    test: 'src/tests/unit/urshorts-core.test.ts',
    why:
      'key 가 없으면 React 가 같은 iframe 을 재사용하지 않고 넘길 때마다 새 재생기가 쌓인다. ' +
      '폰에서 목록이 길어질수록 조용히 느려지다 멈춘다 — 에러는 끝까지 안 난다.',
  },
  {
    // 🔁 2026-10-12 재조준: 신호가 둘로 갈렸다(목록 1,200px `nearData` · 썸네일 300px `near`).
    //   결함은 그대로 — 목록 fetch 를 스크롤 게이트 밖으로 꺼낸다.
    name: '🎬 홈 레일이 마운트하자마자 데이터를 부른다',
    file: 'src/components/home/UrShortsRail.tsx',
    find: '    if (!nearData) return\n    let alive = true',
    replace: '    let alive = true',
    test: 'src/tests/unit/urshorts-core.test.ts',
    why:
      '홈을 여는 모든 사람이 요청을 하나 더 내게 된다. 대부분은 레일까지 스크롤하지 않으므로 ' +
      '그 요청은 통째로 낭비다 — 화면은 똑같아 보여서 아무도 못 알아챈다.',
  },
  {
    name: '🎬 쇼츠가 아닌 영상도 통과시킨다 (길이 확인 생략)',
    file: 'src/features/urshorts/api/urshorts.routes.ts',
    find: '  if (meta.duration > URSHORTS_MAX_DURATION_SEC) {',
    replace: '  if (false) {',
    test: 'src/tests/unit/urshorts-core.test.ts',
    why:
      '가로 10분짜리가 9:16 카드에 들어가면 위아래 검은 띠가 생기고 구매 바를 띄울 화면도 아니다. ' +
      '깨지는 게 아니라 그냥 못생겨지므로 배포까지 간다.',
  },
  {
    name: '🏪 채널 미지정 좌석이 고르지 않고도 1단계를 넘는다 (결재 Q3-3 "미지정 폴백 폐지" 무력화)',
    file: 'src/pages/SellerMealVoucherNewPage.tsx',
    find: '    if (s === 0 && channelSet === false) {',
    replace: '    if (false && channelSet === false) {',
    test: 'src/tests/unit/store-channel-required-2026-09-07.test.ts',
    why:
      '게이트가 빠지면 옛 매장이 채널을 안 고른 채 이용권을 등록하고, 화면은 "운영 방식 미선택" 만 ' +
      '띄운 채 정산은 조용히 중개 폴백으로 걷힌다 — 에러가 없어 아무도 모른다.',
  },
  {
    name: '🏷️ 할인율이 다시 브랜드 블루로 (행동 색과 가격 색이 섞인다)',
    file: 'src/pages/main-home/GroupBuyFeedCard.tsx',
    find: "font-bold text-sale\">{discount}%",
    replace: "font-bold text-brand\">{discount}%",
    test: 'src/tests/unit/discount-is-sale-red.test.ts',
    why:
      '블루는 "누르는 것", 할인 빨강은 "가격 이득" 이다. 할인율이 블루로 돌아가면 목록에서 파랑이던 ' +
      '것이 상세에서 빨강이 되는 종전 상태로 되돌아간다 — 같은 상품의 같은 숫자인데 색이 바뀐다.',
  },
  {
    name: '🏷️ --sale 이 대비 미달 값으로 바뀐다 (할인율이 안 읽힌다)',
    file: 'src/index.css',
    find: '    --sale: #DC2626;',
    replace: '    --sale: #F23E4D;',
    test: 'src/tests/unit/discount-is-sale-red.test.ts',
    why:
      '공구 상세가 쓰던 #F23E4D 는 흰 카드 위 3.77:1 로 본문 크기 글자엔 AA 미달이다(그쪽은 빨강 ' +
      '**면** 위 흰 글자라 기준이 다르다). 눈으로는 "비슷한 빨강" 이라 그냥 지나간다.',
  },
  {
    name: '🎨 홈 정렬 칩이 다시 잉크 검정으로 (선택 색이 서비스 안에서 둘이 된다)',
    file: 'src/pages/pc-home/PcHomePage.tsx',
    // 정렬 칩은 두 벌(현위치 칩 + SORT_CHIPS 루프)이라 같은 문자열이 두 번 나온다.
    // 들여쓰기가 유일하게 갈라 주는 자리다 — 루프 쪽(22칸)을 앵커로 쓴다.
    find: "                      ? 'bg-brand text-white border-brand'",
    replace: "                      ? 'bg-gray-900 text-white border-gray-900'",
    test: 'src/tests/unit/home-selected-is-brand.test.ts',
    why:
      '지도·유어샵·교환권 칩은 전부 블루다. 홈만 검정으로 돌아가면 같은 서비스에서 "선택됨"이 ' +
      '두 색이 되어 사용자가 규칙을 못 배운다 — 에러는 안 난다.',
  },
  {
    name: '🎨 카테고리 칩만 검정으로 남는다 (같은 줄에 선택 색 둘)',
    file: 'src/pages/main-home/GroupBuyFeed.tsx',
    find: "                    ? 'bg-brand text-white'",
    replace: "                    ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900'",
    test: 'src/tests/unit/home-selected-is-brand.test.ts',
    why:
      '카테고리 칩과 정렬 칩은 홈에서 위아래로 붙어 있다. 한쪽만 되돌아가면 **한 화면 안에서** ' +
      '선택 색이 갈린다 — 고치기 전보다 나쁘다.',
  },
  {
    name: '🎨 섹션 더보기가 다시 테두리 알약이 된다 (표면 규칙 ① 위반)',
    file: 'src/components/home/HomeSections.tsx',
    find: '                  className="shrink-0 text-[13px] text-gray-500 dark:text-gray-400 hover:underline underline-offset-4 whitespace-nowrap"',
    replace: '                  className="shrink-0 px-3.5 py-1.5 rounded-full border border-gray-200 text-[12.5px] font-medium text-gray-600 whitespace-nowrap"',
    test: 'src/tests/unit/home-selected-is-brand.test.ts',
    why:
      '우리 표면 규칙 첫 줄이 테두리 0 이다. 이게 돌아오면 화면에서 **가장 안 중요한 것이 제일 ' +
      '진하게** 보인다 — 섹션마다 반복돼 눈에 띄는데도 아무도 결함으로 신고하지 않는 종류다.',
  },
  {
    name: '🖼️ 히어로 사진이 다시 클릭 불가가 된다 (안내 문구도 없이)',
    file: 'src/components/home/HomeHeroDefault.tsx',
    find: "          aria-label=\"이 사진의 딜 보기\"\n",
    replace: '',
    test: 'src/tests/unit/pc-home-hero-controls.test.ts',
    why:
      '사진은 `alt=""`(장식)라 링크가 이름을 갖지 않으면 스크린리더에 **빈 링크**로 읽힌다. ' +
      '눈으로는 멀쩡해 보여서 아무도 못 잡는 클래스다.',
  },
  {
    name: '🖼️ 사진 링크가 사진과 다른 자를 쓴다 (사진 밖으로 나가거나 덜 덮는다)',
    file: 'src/components/home/HomeHeroDefault.tsx',
    find: '          className="hidden md:block absolute z-20 inset-y-0 w-[46%] lg:w-[54%] right-',
    replace: '          className="hidden md:block absolute z-20 inset-y-0 w-[40%] lg:w-[40%] right-',
    test: 'src/tests/unit/pc-home-hero-controls.test.ts',
    why:
      '폭이 사진과 어긋나면 사진 오른쪽이 죽은 영역이 되거나 링크가 사진 밖 색면까지 먹는다. ' +
      '둘은 **같이 고쳐야 하는 한 쌍**인데 소스에서는 20줄 떨어져 있어 한쪽만 고치기 쉽다.',
  },
  {
    name: '🖼️ 사진 링크가 콘텐츠 층 아래로 내려간다 (눌러도 아무 일도 안 난다)',
    file: 'src/components/home/HomeHeroDefault.tsx',
    find: 'className="hidden md:block absolute z-20 inset-y-0',
    replace: 'className="hidden md:block absolute z-0 inset-y-0',
    test: 'src/tests/unit/pc-home-hero-controls.test.ts',
    why:
      '콘텐츠 층(z-10)이 `w-full` 이라 사진 위까지 덮는다. 그 아래로 내려가면 투명한 div 가 클릭을 ' +
      '먼저 가로채 **커서만 바뀌고 이동은 안 된다** — 에러가 없어 배포까지 간다.',
  },
  {
    name: '🤖 결정권 매트릭스에서 머니 경로를 C 에서 B 로 낮춤',
    file: 'docs/design/ai-team-operating-model.md',
    find: '| 결제·정산·요율·환불·원장·커미션 코드 | **C** |',
    replace: '| 결제·정산·요율·환불·원장·커미션 코드 | B |',
    test: 'src/tests/unit/ai-team-operating-model.test.ts',
    why:
      '운영 SSOT 의 한 칸이 바뀌면 여섯 역할 에이전트가 그 칸을 읽고 머니 코드를 "보고 후 진행"으로 밀어붙인다. ' +
      '대표(2026-09-07)가 "완성됐다고 판단했는데 문제가 숨어 있던" 원인으로 지목한 것이 바로 이런 정의의 드리프트다.',
  },
  {
    name: '🤖 개발 역할 파일에서 완료 판정 절 삭제',
    file: '.claude/agents/dev.md',
    find: '## 완료 판정 (§4)',
    replace: '## 참고',
    test: 'src/tests/unit/ai-team-operating-model.test.ts',
    why:
      '완료 판정 절이 없으면 그 역할은 E3(머지·배포)에서 "완료"라고 말하게 된다 — 이 레포가 반복해 당한 클래스. ' +
      '절 이름만 바꿔도 테스트가 잡아야 한다(주석에 E4 가 남아 있어도 절 헤더가 없으면 빨강).',
  },
  {
    name: '🎛️ 새 게이트를 표에서 뗀다 (켤 화면이 있는지 아무도 안 묻는다)',
    file: 'src/features/admin/api/admin-system-monitoring.routes.ts',
    find: "{ key: 'outreach_auto_send', kind: 'setting'",
    replace: "{ key: 'outreach_auto_send_UNREGISTERED', kind: 'setting'",
    test: 'src/tests/unit/gate-registry-and-display-2026-09-07.test.ts',
    why:
      '등재가 곧 검사 범위다. 표에서 빠지면 ops-gate-reachable 이 "켤 화면이 있나"를 묻지 않고, ' +
      '그 스위치는 D1 직접 수정으로만 켤 수 있게 된다 — 담기 적립 주 스위치가 정확히 그랬다.',
  },
  {
    name: '🪙 소비자 목록에서 적립 표시 게이트를 뗀다 (꺼진 적립을 다시 약속한다)',
    file: 'src/features/products/repositories/ProductRepository.ts',
    find: 'gateAffiliateRows(result.results || [], affiliateOn)',
    replace: '(result.results || [])',
    test: 'src/tests/unit/gate-registry-and-display-2026-09-07.test.ts',
    why:
      '이게 #1372 이전 상태다 — 프로그램은 꺼졌는데 화면은 "담으면 2%" 를 약속했다. ' +
      '🩸 첫 판정이 `src.includes(\'gateAffiliateRows\')` 라 **이름만 남겨도 통과**했다(주입으로 잡았다). ' +
      '지금은 호출 형태를 요구한다.',
  },
  {
    name: '🎛️ 담기 적립 스위치를 어드민에서 다시 뗀다 (켤 손잡이가 사라진다)',
    file: 'src/pages/admin-platform-settings/money-switch-fields.ts',
    // 🩸 2026-09-30: 앵커에 **라벨을 담고 있었다** — 라벨의 동그라미 번호를 걷어내자
    //   `stale-mutation-anchors` 가 즉시 빨간불을 냈다(pre-push 23.5초). 지키려는 것은
    //   *손잡이가 배열에 있는가* 이고 라벨은 표시일 뿐이므로, **키만** 앵커로 쓴다.
    find: "    key: 'affiliate_program_enabled',",
    replace: "    key: 'affiliate_program_enabled_REMOVED',",
    test: 'src/tests/unit/admin-money-switch-ui-2026-09-07.test.ts',
    why:
      '이게 없던 것이 원래 상태다 — 읽는 곳 둘, 쓰는 화면 0. 머니 스위치를 D1 직접 수정으로만 ' +
      '켤 수 있으면 오타값이 저장돼도 read-site 가 조용히 OFF 로 읽는다. ' +
      '앵커는 키만 쓴다 — 라벨을 담으면 문구를 다듬을 때마다 이 주입이 낡는다.',
  },
  {
    name: "🎛️ 스위치 옵션 값을 'True' 로 (켠 줄 알지만 꺼진 채로 돈다)",
    file: 'src/pages/admin-platform-settings/money-switch-fields.ts',
    find: "{ value: 'true', label: 'ON — 담아서 팔면 소개비 적립' }",
    replace: "{ value: 'True', label: 'ON — 담아서 팔면 소개비 적립' }",
    test: 'src/tests/unit/admin-money-switch-ui-2026-09-07.test.ts',
    why:
      "read-site 둘 다 `=== 'true'` strict 비교다. 대문자 하나면 화면엔 ON 인데 지급도 배지도 " +
      '안 켜진다 — 에러가 없어 "왜 안 켜지지" 로 며칠 간다.',
  },
  {
    name: '💸 요율 폴백을 Number() 로 (칸을 비우면 수수료가 0% 가 된다)',
    file: 'src/worker/utils/ledger-commission-policy.ts',
    find: "    const pct = Number.parseFloat(row?.value ?? '')",
    replace: "    const pct = Number(row?.value ?? '')",
    test: 'src/tests/unit/admin-money-switch-ui-2026-09-07.test.ts',
    why:
      "Number('') 는 0 이고 0 은 0~100 범위를 통과한다 — 폴백(10%/5%)으로 안 가고 **0% 로 걷힌다**. " +
      '이번에 요율 입력칸을 만들면서 "비울 수 있는 입구"가 처음 생겼으므로 이 폴백이 곧 안전판이다.',
  },
  {
    name: '🖼️ 피드가 섹션 상품을 미루지 않는다 (같은 사진이 위아래로 두 번)',
    file: 'src/pages/main-home/GroupBuyFeed.tsx',
    find: 'deferSeeded(sortBand(src), nearKey ? NO_DEFER : sectionIds)',
    replace: 'sortBand(src)',
    test: 'src/tests/unit/home-feed-defers-section-items.test.ts',
    why:
      '라이브 실측에서 섹션 8개가 **전부** 피드에도 있었고 4개는 피드 앞 14번 안이었다. ' +
      '배선 한 줄이 빠지면 화면은 정확히 그 상태로 돌아간다 — 에러는 안 난다.',
  },
  {
    name: '🖼️ 미루기가 밴드 경계를 넘는다 (스크롤하면 이미 본 카드가 움직인다)',
    file: 'src/shared/home-section-ids.ts',
    find: '  return head.concat(tail)',
    replace: '  return tail.concat(head)',
    test: 'src/tests/unit/home-feed-defers-section-items.test.ts',
    why:
      '앞뒤가 뒤집히면 섹션 상품이 오히려 맨 앞으로 온다. 순서 계약이 조용히 반대가 되는 ' +
      '클래스라 눈으로는 "그냥 정렬이 좀 다르네" 로 보인다.',
  },
  {
    name: '🖼️ 피드가 섹션 상품을 아예 빼 버린다 (전체 목록이 거짓말이 된다)',
    file: 'src/shared/home-section-ids.ts',
    find: '    ;(typeof id === \'number\' && ids.has(id) ? tail : head).push(p)',
    replace: '    if (!(typeof id === \'number\' && ids.has(id))) head.push(p)',
    test: 'src/tests/unit/home-feed-defers-section-items.test.ts',
    why:
      '반복이 사라지니 화면은 오히려 깔끔해 보인다 — 그래서 위험하다. 전체 목록에서 그 상품을 ' +
      '찾는 사람은 영영 못 만나고, 아무 에러도 안 난다.',
  },
  {
    name: '🖼️ 섹션 id 가 매 렌더 새로 만들어진다 (스크롤 중 카드가 재배치된다)',
    file: 'src/pages/main-home/GroupBuyFeed.tsx',
    find: '  const sectionIds = useMemo(() => seededSectionProductIds(sectionNearKey0), [sectionNearKey0])',
    replace: '  const sectionIds = new Set<number>()',
    test: 'src/tests/unit/home-feed-defers-section-items.test.ts',
    why:
      'useMemo 가 빠지면 참조가 매 렌더 바뀌어 목록 useMemo 가 통째로 다시 돈다. 게다가 빈 Set 이라 ' +
      '미루기 자체가 죽는다 — 화면은 수정 전으로 돌아가고 카드는 스크롤 중에 움직인다.',
  },
  {
    name: '🖼️ 홈 섹션이 서로 겹치는지 다시 안 본다 (같은 사진이 위아래로 두 번)',
    file: 'src/features/sections/api/sections.routes.ts',
    find: '            excludeIds: [...claimed],\n',
    replace: '',
    test: 'src/tests/unit/home-section-no-duplicate.test.ts',
    why:
      '리졸버가 배제를 받아도 라우트가 안 넘기면 화면은 그대로다. 라이브 실측에서 인기 4개 중 ' +
      '3개가 바로 아래 숙소 섹션에 그대로 다시 나왔다 — 에러가 없어 아무도 못 봤다.',
  },
  {
    name: '🖼️ 섹션 배제의 바인드가 앞으로 끼어든다 (에러 없이 결과만 틀린다)',
    file: 'src/features/sections/api/section-rules.ts',
    find: '    binds.push(...excl)',
    replace: '    binds.unshift(...excl)',
    test: 'src/tests/unit/home-section-no-duplicate.test.ts',
    why:
      '`NOT IN` 은 SQL 에서 CROSS JOIN 분모 **뒤**에 온다. 바인드를 앞에 끼우면 카테고리와 id 가 ' +
      '어긋나 **SQL 은 통과하고 결과만 조용히 틀린다**. 문자열 검사로는 절대 못 잡는 클래스다.',
  },
  {
    name: '🖼️ 수동 큐레이션이 규칙에 밀린다 (사람이 고른 상품이 사라진다)',
    file: 'src/features/sections/api/sections.routes.ts',
    find: "          if (normalizeSectionSource(s.source) !== 'manual') continue;",
    replace: "          if (normalizeSectionSource(s.source) === 'manual') continue;",
    test: 'src/tests/unit/home-section-no-duplicate.test.ts',
    why:
      '어드민이 그 줄에 그 상품을 직접 골라 넣었는데 위 규칙 섹션이 먼저 집어갔다고 사라지면, ' +
      '사람이 내린 결정이 질의에 밀리는 것이다. manual 이 먼저 자기 몫을 확정해야 한다.',
  },
  {
    name: '🗑️ 부수 머니 삭제 플래그가 cascade 없이도 먹는다(실수로 열린다)',
    file: 'src/features/admin/api/admin-sellers/purge-seller.ts',
    find: "    const purgeAncillary = cascade && /^(1|true|yes)$/i.test(c.req.query('purge_ancillary') || '');",
    replace: "    const purgeAncillary = /^(1|true|yes)$/i.test(c.req.query('purge_ancillary') || '');",
    test: 'src/tests/unit/seller-purge-safety.test.ts',
    why:
      '되돌릴 수 없는 삭제라 문을 둘 다 열어야 한다. `cascade &&` 가 빠지면 쿼리 하나만 붙여도 ' +
      '후원·교환권 발송 기록이 지워진다 — 오타 한 번의 거리다.',
  },
  {
    name: '🗑️ 부수 머니를 감사 로그 박제 없이 지운다(사본이 사라진다)',
    file: 'src/features/admin/api/admin-sellers/purge-seller.ts',
    find: "          DB.prepare('SELECT * FROM donations WHERE seller_id = ?').bind(sellerId).all(),",
    replace: '          Promise.resolve({ results: [] }),',
    test: 'src/tests/unit/seller-purge-safety.test.ts',
    why:
      '이 삭제에서 감사 로그는 **유일한 사본**이다. 스냅샷이 비면 개수만 남고 금액·상대·외부 ' +
      '주문번호가 통째로 사라진다 — 지운 뒤에는 복원할 방법이 없다.',
  },
  {
    name: '🗑️ 주문·정산이 부수 머니 플래그로 함께 풀린다(정산 있는 매장이 사라진다)',
    file: 'src/features/admin/api/admin-sellers/purge-seller.ts',
    find: "    if (stl > 0) blockers.push(`정산 ${stl}건`);",
    replace: '    if (stl > 0 && !purgeAncillary) blockers.push(`정산 ${stl}건`);',
    test: 'src/tests/unit/seller-purge-safety.test.ts',
    why:
      '이 플래그가 덮는 것은 후원·교환권 발송 **둘뿐**이다. 정산·주문·이용권·원장까지 풀리면 ' +
      '쿼리 하나로 회계 원장이 있는 매장이 사라진다 — 그건 이 도구가 손댈 자리가 아니다.',
  },
  {
    name: '🗑️ 매장 purge 가 후원·교환권 발송을 안 센다(돈 기록이 조용히 사라진다)',
    file: 'src/features/admin/api/admin-sellers/purge-seller.ts',
    find: "    if (vord > 0) blockers.push(`교환권 발송 ${vord}건`);",
    replace: '    // (제거)',
    test: 'src/tests/unit/seller-purge-safety.test.ts',
    why:
      '2026-09-06 라이브에서 실제로 났다. `voucher_orders` 는 FK 가 **ON DELETE CASCADE** 라 매장을 ' +
      '지우면 KT 교환권 발송 기록이 함께 조용히 없어진다 — 에러도 로그도 없다. `donations` 는 ' +
      'RESTRICT 라 DB 가 막아 500 이 났는데, 그건 설계가 아니라 운이었다.',
  },
  {
    name: '🗑️ 매장 purge 가 seller_business_info 를 안 지운다(매장이 영영 안 지워진다)',
    file: 'src/features/admin/api/admin-sellers/purge-seller.ts',
    find: "    await DB.prepare('DELETE FROM seller_business_info WHERE seller_id = ?').bind(sellerId).run().catch(swallow('admin:purge-seller:bizinfo'));",
    replace: '    // (제거)',
    test: 'src/tests/unit/seller-purge-safety.test.ts',
    why:
      '그 FK 는 ON DELETE 절이 없어 RESTRICT 다. 남아 있으면 sellers DELETE 가 던지고 ' +
      '`safeAdminError` 가 "Internal server error" 로 덮어 원인이 안 보인다 — 라이브에서 매장 5가 ' +
      '**상품 9건만 지워진 채** 남았다(부분 적용).',
  },
  {
    name: '🌇 소개서 생성기에 에이전시 도메인이 되살아난다(없는 덱의 숫자를 다시 뽑는다)',
    file: 'scripts/generate-proposal-refs.mjs',
    find: "const DOMAINS = ['wholesale', 'offline-groupbuy', 'online-listing', 'linkshop']",
    replace: "const DOMAINS = ['wholesale', 'offline-groupbuy', 'online-listing', 'linkshop', 'agency']",
    test: 'src/tests/unit/agency-sunset-final.test.ts',
    why:
      '에이전시 덱이 자랑하던 코드는 전부 삭제됐다. 도메인이 남으면 생성기가 그 덱의 숫자를 다시 ' +
      '뽑으려다 "[추출실패—수동확인]" 을 내고, 커버리지 매트릭스가 **있지도 않은 기능**을 셈한다 — ' +
      '대표가 사업계획서 C-2 에서 지적한 것과 같은 클래스(대외 자료가 없는 서비스를 판다).',
  },
  {
    name: '🌇 영입 사전등록이 다시 agencies 를 조회한다(초대 링크에 ?agency= 가 되살아난다)',
    file: 'src/features/seller-prospects/api/seller-prospects.routes.ts',
    find: "  const introducerType = 'influencer'",
    replace: "  const introducerType = 'influencer'; await c.env.DB.prepare('SELECT id FROM agencies WHERE id = ?')",
    test: 'src/tests/unit/agency-sunset-final.test.ts',
    why:
      '1차 일몰은 읽는 쪽(대시보드·커미션)만 지웠고 **쓰는 쪽**이 살아 있었다. 이 라우트가 발급하던 ' +
      '`?agency=` 초대 링크가 가입 폼의 유령 입력칸을 채워 요금(직접 10% / 중개 5%)을 갈랐다.',
  },
  {
    name: '🌇 어드민이 매장을 다시 에이전시에 붙일 수 있다(화면 없는 쓰기 경로)',
    file: 'src/features/admin/api/admin-sellers/reassign-introducer.ts',
    find: "    existsTable: 'users',",
    replace: "    existsTable: 'agencies',",
    test: 'src/tests/unit/agency-sunset-final.test.ts',
    why:
      '어드민 UI 는 reassign-influencer 하나만 부르는데 agency 쪽 라우트가 화면 없이 살아 있었다. ' +
      '일몰된 개념에 매장을 붙일 수 있는 문은 남기지 않는다(2026-09-05 대표 "잔재 다 삭제").',
  },
  {
    name: '🏪 매장 등록 모달이 "누가 운영하나요?" 없이 제출된다',
    file: 'src/components/seller/StoreRegisterModal.tsx',
    // 🩸 2026-09-21: 등록증이 **선택**이 되면서 제출 가드에서 `!certOk` 가 빠졌다.
    //   앵커가 낡으면 주입이 조용히 적용되지 않는다 — 이 불변식(채널 없이 제출 금지)은 그대로다.
    find: '    if (!picked || !channel || !managerOk || submitting) return',
    replace: '    if (!picked || !managerOk || submitting) return',
    test: 'src/tests/unit/signup-store-channel-2026-09-04.test.ts',
    why:
      '에이전시 일몰 후 brokered 를 만들 수 있는 문은 여기 하나다. 이 강제가 풀리면 채널 미지정 ' +
      '매장이 다시 생기고, 미지정은 조용히 5% 로 떨어진다.',
  },
  {
    name: '컨테이너 스크롤을 capture 없이 들어 영원히 못 받는다',
    file: 'src/components/ScrollToTop.tsx',
    find: "{ passive: true, capture: true }",
    replace: '{ passive: true }',
    test: 'src/tests/unit/scroll-restoration.test.ts',
    why:
      'scroll 이벤트는 **버블하지 않는다** — window 리스너만으로는 내부 스크롤 영역(지도 목록)의 ' +
      '위치를 한 번도 못 받는다. 저장이 조용히 0건이 되고 화면은 그대로라 아무도 모른다.',
  },
  {
    // 🔁 2026-10-12 재조준: 대표 확정으로 자동 넘김이 **의도**가 됐다(*"자동으로 넘어가게 해줘"*).
    //   옛 결함("저절로 넘어간다")은 이제 정답이라, 지키려던 것 — 읽는 사람을 방해하지 않는다 — 을
    //   안전장치 쪽에서 깨뜨린다: 멈춤·동작 줄이기·화면 밖을 무시하고 계속 돈다.
    name: '🎠 상단 배너 자동 넘김이 멈춤·동작 줄이기·화면 밖을 무시한다',
    file: 'src/components/home/HomeBannerStrip.tsx',
    find: '    if (!many || paused || reduceMotion || !onScreen) return',
    replace: '    if (!many) return',
    test: 'src/tests/unit/home-top-banner-and-near-default.test.ts',
    why:
      '자동 넘김은 대표 확정이지만, 멈춤 버튼을 눌렀는데 계속 넘어가거나 동작 줄이기를 켠 사람에게 ' +
      '움직이는 첫 화면을 강요하면 "읽던 사람이 방해받는다"는 옛 우려가 그대로 돌아온다.',
  },
  {
    name: '🎠 상단 배너가 손가락이 닿아도 계속 넘어간다',
    file: 'src/components/home/HomeBannerStrip.tsx',
    find: '        onPointerDown={many ? hold : undefined}',
    replace: '        data-x="1"',
    test: 'src/tests/unit/home-top-banner-and-near-default.test.ts',
    why: '사람이 고르고 있는 장을 타이머가 빼앗아 간다 — 자동 캐러셀이 미움받는 가장 흔한 이유다.',
  },
  {
    name: '🎫 한 장짜리 상단 배너에 조작부(멈춤·1/1)가 덩그러니 남는다',
    file: 'src/components/home/HomeBannerStrip.tsx',
    find: '  const many = banners.length > 1',
    replace: '  const many = true',
    test: 'src/tests/unit/home-top-banner-and-near-default.test.ts',
    why:
      '한 장을 74% 폭으로 두면 오른쪽에 빈 자리가 생기고 점 하나짜리 인디케이터가 남는다. ' +
      '시안(안 3)에서 바로 이 점을 약점으로 적었고, 그래서 한 장이면 꽉 채우기로 했다.',
  },
  {
    name: '떠난 페이지가 스크롤 저장을 0 으로 덮어쓴다',
    file: 'src/components/ScrollToTop.tsx',
    find: '      if (currentKeyRef.current !== keyAtAttach) return',
    replace: '      if (false) return',
    test: 'src/tests/unit/scroll-restoration.test.ts',
    why:
      '2026-09-01 대표 "어떠한 페이지든 무조건 맨 위로 나옴". 복원 코드는 두 달간 있었는데도 ' +
      '동작하지 않았다 — 떠나는 순간 옛 키로 0 이 저장돼 "저장된 자리 없음" 폴백을 탔다. ' +
      '귀속 검증에서 이 한 줄만이 되돌리면 깨지는 유일한 변경이었다(실측 3/3 → 0/3).',
  },
  {
    name: '🏷️ 교환권 행(VoucherRow) 할인율이 다시 썸네일 위로',
    // 🔁 2026-09-05 재조준: VoucherRow 가 `DealRow`(줄 SSOT)에 위임하며 옛 앵커
    //   (`shared.tsx` 의 `{/* 🎨 본문 — 우측.`)가 사라졌다. 지키는 불변식(할인율이 썸네일을
    //   가리면 안 된다)은 **그대로**이고, 이제 그 할인율을 그리는 자리가 `DealRow` 다
    //   — 테스트도 위임을 감지하면 그 파일을 본다. 그러니 주입도 거기로 옮긴다.
    file: 'src/components/deal/DealRow.tsx',
    find: `        {thumb ?? (imageUrl ? (`,
    replace: `        {discountPct > 0 && (
          <span className="absolute top-1.5 left-1.5 text-[10px] font-extrabold bg-[#d1d5db] rounded px-1 py-0.5">{discountPct}%</span>
        )}
        {thumb ?? (imageUrl ? (`,
    test: 'src/tests/unit/voucher-card-discount-once.test.ts',
    why:
      '모바일 목록 행도 같은 클래스였다 — 게다가 회색 배지라 눈에 띄지도 않으면서 썸네일만 가렸다. ' +
      '카드만 고치고 행을 두면 같은 화면 안에서 규칙이 갈린다.',
  },
  {
    name: '🎟️ 손으로 친 바우처 코드가 다시 대소문자를 가린다 (폴백이 반쪽이 된다)',
    file: 'src/components/voucher/scan-code.ts', // 2026-10-08 VoucherScanner 에서 옮김(600줄 상한)
    find: "  const v = (raw || '').replace(/\\s+/g, '').toUpperCase()",
    replace: "  const v = (raw || '').trim()",
    test: 'src/tests/unit/store-scan-manual-code.test.ts',
    why:
      '발급 코드는 전부 대문자인데 서버 조회는 BINARY 대조다(라이브 실측: 소문자 조회 0건). ' +
      '폰 키보드는 소문자로 시작하므로, 정규화가 빠지면 유효한 바우처에 404 가 뜬다.',
  },
  {
    name: '🎟️ 계산대 입력칸이 다시 소문자 키보드로 시작한다',
    file: 'src/components/voucher/VoucherScanner.tsx',
    find: '            autoCapitalize="characters"',
    replace: '            data-removed-autocapitalize="characters"',
    test: 'src/tests/unit/store-scan-manual-code.test.ts',
    why:
      '정규화가 있어도 이 속성이 빠지면 사장님이 친 글자와 화면 글자가 달라 보인다 — ' +
      '"내가 맞게 쳤나"를 손님 앞에서 의심하게 만든다.',
  },
  {
    // 🔁 2026-11-02 재조준 — 대표 확정(모바일 안 1)으로 배너가 첫 섹션 **뒤**(midBanner 자리)로 갔다.
    name: '🎫 모바일 상단 띠 배너 배선이 빠진다 (조용한 부재)',
    file: 'src/pages/mobile-home/MobileHomePage.tsx',
    find: 'midBanner={<><HomeBannerStrip variant="strip" /><HomeBannerStrip variant="inline" /></>}',
    replace: 'midBanner={<><HomeBannerStrip variant="inline" /></>}',
    test: 'src/tests/unit/home-top-banner-and-near-default.test.ts',
    why:
      '배선이 빠지면 에러 없이 그냥 안 뜬다 — ' +
      '이 레포가 반복해 겪은 "조용한 부재" 클래스라 배선 자체를 고정한다.',
  },
  {
    name: '🎫 배너 자리 규격이 다시 엇갈려 참조된다 (안내 문구만 거짓말)',
    file: 'src/components/home/HomeBannerStrip.tsx',
    find: 'const bg = b.image_url ? cfImage(b.image_url, { width: BANNER_SLOT_SPECS.wide.requestWidth, quality: 76 }) : \'\'',
    replace: 'const bg = b.image_url ? cfImage(b.image_url, { width: BANNER_SLOT_SPECS.inline.requestWidth, quality: 76 }) : \'\'',
    test: 'src/tests/unit/home-top-banner-and-near-default.test.ts',
    why:
      '엇갈려 참조해도 **사진 크기는 맞아서** 증상이 없다. 대신 어드민 안내가 반대로 나가 ' +
      '가로 전체 배너에 "800px 권장"을 보여 준다 — 그대로 올리면 흐려진다.',
  },
  {
    name: '🧭 홈 기본 정렬이 다시 인기순으로 굳는다 (위치를 알아도 무시)',
    file: 'src/pages/mobile-home/MobileHomePage.tsx',
    // 🗺️ 2026-09-08: 대표 *"거리순이 가장 우선"* 으로 규칙에서 지역 조건이 빠졌다 — 지도도 따라간다.
    //    (안 옮기면 "낡은 지도"로 빨간불이고, 그게 이 검사가 하라고 만든 일이다. 실제로 그렇게 잡혔다.)
    find: "    () => (homeStartLoc() ? 'near' : 'popular'),",
    replace: "    () => 'popular',",
    test: 'src/tests/unit/home-top-banner-and-near-default.test.ts',
    why:
      '대표 지시 *"기본 디폴트가 현재 위치에서 가까운 순대로"*. 정렬 기본값은 화면 어디에도 ' +
      '"왜 이 순서인가"를 안 적으므로, 되돌아가도 아무도 눈치채지 못한다.',
  },
  {
    name: '🧭 홈이 진입하자마자 위치 권한 팝업을 띄운다',
    file: 'src/pages/mobile-home/MobileHomePage.tsx',
    find: '  const dong = useCurrentDong(userLoc)',
    replace: '  const dong = useCurrentDong(userLoc); if (typeof navigator !== \'undefined\') navigator.geolocation?.getCurrentPosition(() => {})',
    test: 'src/tests/unit/home-top-banner-and-near-default.test.ts',
    why:
      '"가까운 순"을 확실히 하려고 홈에서 측위를 시작하고 싶은 유혹이 생긴다. 홈 진입에 ' +
      '권한 팝업을 띄우는 건 과하고, 거부당하면 어차피 캐시 경로로 돌아온다.',
  },
  {
    name: '🔎 인기 검색어가 없을 때 빈 섹션 제목만 남는다',
    file: 'src/pages/SearchPage.tsx',
    find: '{relatedKeywords.length > 0 && (',
    replace: '{true && (',
    test: 'src/tests/unit/search-popular-keywords.test.ts',
    why:
      '서버가 빈 목록을 주면 *"인기 검색어"* 제목과 구분선만 덩그러니 남는다. ' +
      '보여줄 게 없으면 자리도 차지하지 않는 것이 맞다.',
  },
  {
    name: '🔎 빈 검색 화면이 다시 자체 fetch 를 한다 (두 화면의 인기 검색어가 갈린다)',
    file: 'src/components/search/SearchStates.tsx',
    find: '  const popular = usePopularSearches(10)',
    replace: '  const popular: string[] = []',
    test: 'src/tests/unit/search-popular-keywords.test.ts',
    why:
      '같은 값을 두 화면이 각자 들고 있으면 결국 갈린다 — 실제로 한쪽은 진짜 API 를 부르고 ' +
      '다른 쪽은 하드코딩 6개를 띄우고 있었다(2026-09-04 수리). 공유 훅이 그 상태로 돌아가지 않게 한다.',
  },
  {
    name: '💸 반품 환불이 카드에 총액 기준 환불액을 요청한다 (부분결제 주문에서 실패하거나 과다 환불)',
    file: 'src/features/returns/api/returns.routes.ts',
    find: '      refundSplit.card,',
    replace: '      returnRecord.refund_amount || undefined,',
    test: 'src/tests/unit/refund-partial-deal-split.test.ts',
    why:
      '`refund_amount` 는 **총액 기준**인데 부분결제 주문의 카드 승인액은 그보다 `deal_used` 만큼 적다. ' +
      '총액을 넣으면 `EXCEED_CANCEL_AMOUNT` 로 환불이 실패하고, 카드 몫 이하를 넣으면 아래 딜 복원이 ' +
      '**따로 더** 나가 총 환불이 의도를 넘는다(10,000·딜2,000 주문에서 5,000 환불 → 실제 6,000).',
  },
  {
    name: '💸 딜 섞인 주문 환불이 카드에 총액을 요청한다 (환불이 통째로 막힌다)',
    file: 'src/worker/utils/order-refund.ts',
    find: 'opts.reason, cardAmount)',
    replace: 'opts.reason, amount)',
    test: 'src/tests/unit/refund-partial-deal-split.test.ts',
    why:
      '부분결제 주문의 `total_amount` 는 **총액**이고 카드 승인액은 그보다 `deal_used` 만큼 적다. ' +
      '총액을 취소 요청하면 Toss 가 `EXCEED_CANCEL_AMOUNT` 로 거부하고 그 자리에서 return 하므로 ' +
      '**상태 전이도 딜 복원도 도달하지 못한다** — 고객이 환불을 아예 못 받는다(2026-09-04 실측 결함).',
  },
  {
    name: '💸 환불이 잔여액보다 많은 딜을 되돌린다 (부분반품 뒤 조용한 과다 환불)',
    file: 'src/features/group-buy/api/partial-deal.ts',
    find: '  const deal = Math.min(remaining, refund)',
    replace: '  const deal = remaining',
    test: 'src/tests/unit/refund-partial-deal-split.test.ts',
    why:
      '부분반품이 이미 일부를 돌려준 뒤라면 잔여 환불액(`amount`)이 `deal_used` 보다 작을 수 있다. ' +
      '클램프가 없으면 그 초과분이 **에러 없이** 유저 지갑으로 더 나간다.',
  },
  {
    name: '🪙 결제 화면이 딜 사용을 안 보여준다 (10,000원을 눌렀는데 8,000원이 뜬 이유가 사라진다)',
    file: 'src/pages/TossWidgetPayPage.tsx',
    // 🔀 2026-09-19 재조준(불변식 그대로): C안으로 조건이 `summary.dealUsed`(URL 초기값) →
    //    `goodsAmount > chargeAmount`(이 화면에서 고른 딜까지 본다)로 바뀌었다. 낡은 앵커는 안 잡힌다.
    find: '{goodsAmount > chargeAmount ? (',
    replace: '{false ? (',
    test: 'src/tests/unit/pay-screen-summary.test.ts',
    why:
      '부분결제는 청구액이 상품값보다 **적다**. 그 차액을 화면이 설명하지 않으면 사용자는 ' +
      '왜 금액이 달라졌는지 모른 채 결제한다 — 에러가 없어 아무도 신고하지 않는 종류의 결함이다.',
  },
  {
    name: '🪙 딜 사용액을 화면이 잔액으로 추정한다 (게이트가 꺼지면 그 안내가 거짓말이 된다)',
    file: 'src/pages/GroupBuyDetailPage.tsx',
    find: 'dealUsed: Number(serverDealUsed) || undefined,',
    replace: 'dealUsed: dealBalance || undefined,',
    test: 'src/tests/unit/pay-screen-summary.test.ts',
    why:
      '화면은 서버 게이트(`voucher_partial_deal_enabled`)가 켜졌는지 **모른다**. 잔액만 보고 ' +
      '"2,000딜 쓰여요" 를 지어내면 게이트가 꺼진 순간 실제로는 전액이 청구되고 안내만 틀린다. ' +
      '그래서 싣는 값은 반드시 `/join` 이 계산해 돌려준 것이어야 한다.',
  },
  {
    name: '🧾 토스 위젯 상자에서 light-island 가 빠진다 — 다크에서 이메일 칸이 흰 글자 on 흰 배경',
    file: 'src/pages/TossWidgetPayPage.tsx',
    find: 'className="light-island min-h-[180px] bg-white rounded-2xl shadow-lift overflow-hidden"',
    replace: 'className="min-h-[180px] bg-white rounded-2xl shadow-lift overflow-hidden"',
    test: 'src/tests/unit/pay-screen-summary.test.ts',
    why: '위젯은 흰색으로 렌더되는데 전역 `.dark input`(0,5,1)이 그 입력 글자를 덮는다 — 09-03 지도 검색창과 같은 사고.',
  },
  {
    name: '🧾 결제 화면 주 행동이 다시 검정 알약으로',
    file: 'src/pages/TossWidgetPayPage.tsx',
    find: 'className="w-full py-4 bg-brand hover:bg-brand-dark text-white',
    replace: 'className="w-full py-3.5 bg-gray-800 text-white',
    test: 'src/tests/unit/pay-screen-summary.test.ts',
    why: '화면에서 가장 강한 행동이 브랜드가 아닌 색이면 결제 직전에 다른 서비스처럼 보인다.',
  },
  {
    name: '🧾 결제 요약이 사진 없는 주문에서 터진다 (셀러 결제·구 링크)',
    file: 'src/pages/TossWidgetPayPage.tsx',
    find: '{summary.image && (',
    replace: '{true && (',
    test: 'src/tests/unit/pay-screen-summary.test.ts',
    why: '요약은 전부 선택값이다 — 딜 충전·셀러 결제·예전에 만들어진 링크에는 사진이 없다.',
  },
  {
    name: '🎨 브랜드 강조가 다시 회색으로 — 구 로즈(pink) 유틸이 되돌아온다',
    file: 'src/components/gift/GiftSendModal.tsx',
    find: 'bg-brand text-white rounded-xl font-bold text-[15px] flex items-center justify-center gap-2 hover:bg-brand-dark',
    replace: 'bg-pink-500 text-white rounded-xl font-bold text-[15px] flex items-center justify-center gap-2 hover:bg-pink-600',
    test: 'src/tests/unit/brand-color-migration.test.ts',
    why: 'tailwind 이 pink 를 MONO 로 중화한다 — 라이브 실측 .bg-pink-500 → rgb(110 107 104). 주 버튼이 조용히 회색이 된다.',
  },
  {
    name: '🚦 대시보드가 다시 상태를 회색으로 — 반려와 승인이 픽셀 단위로 같아진다',
    file: 'tailwind.config.js',
    find: "          ok: { DEFAULT: 'var(--tone-ok)', bg: 'var(--tone-ok-bg)' },",
    replace: '          ok: MONO,',
    test: 'src/tests/unit/status-tone-tokens.test.ts',
    why: '라이브 실측: .bg-rose-50 == .bg-emerald-50 == rgb(248 247 252). 에러가 안 나서 몇 달간 안 드러났다.',
  },
  {
    name: '🚦 always-light 래퍼가 상태 색을 안 되박는다 — 흰 카드 위에 다크용 밝은 초록',
    file: 'src/index.css',
    // 🔀 2026-09-15: 목록에 `.seller-light-theme` 가 추가됐다(표면 토큰을 변수로 돌리며 그 스코프만 빠져 있었다).
    find: `.light-island, .force-light-theme, .admin-light-theme, .agency-light-theme, .seller-light-theme {`,
    replace: `.zz-removed-always-light {`,
    test: 'src/tests/unit/status-tone-tokens.test.ts',
    why: '대시보드는 화이트 고정인데 html.dark 면 :root 의 다크 토큰이 새어 들어온다(--lift 가 09-02 에 같은 사고).',
  },
  {
    name: '💸 딜 없는 사람에게도 소개 링크를 준다 — 첫 정산에서 0원을 본다',
    file: 'src/pages/InfluencerDiscoverPage.tsx',
    find: 'p.my_deal_pct != null ? (',
    replace: 'true ? (',
    test: 'src/tests/unit/discover-deal-gate.test.ts',
    why:
      '2026-09-03 에 이 블록을 카드 통일 리팩토링으로 **통째로 지웠고** CI 가 잡았다. ' +
      '버그가 아니라 약속 위반이라 되돌리는 비용(환급 + 신뢰)이 훨씬 크다 — 주입 지도에 박아 둔다.',
  },
  {
    name: '🎫 홈 우리 동네딜이 다시 자체 미니 카드로 — 형태가 넷이 된다',
    file: 'src/components/main/HomeDongneDealSection.tsx',
    find: '<DealMiniCard',
    replace: '<div data-not-a-card',
    test: 'src/tests/unit/deal-card-shapes.test.ts',
    why: '미니 형태를 화면이 직접 그리기 시작하면 09-02 표면 개편이 또 한쪽에만 지나간다(이번에 그래서 대표색 카드가 3개월 남았다).',
  },
  {
    name: '🎫 쇼핑 카드가 다시 대표색 그라데이션 자체 카드로',
    file: 'src/pages/browse/BrowseProductCard.tsx',
    find: '<GroupBuyFeedCard',
    replace: '<div data-own-card',
    test: 'src/tests/unit/deal-card-shapes.test.ts',
    why: '이름만 남은 어댑터가 자체 마크업을 되살리면 격자 카드가 두 벌이 된다 — 쇼핑을 재오픈하는 순간 옛 룩이 같이 살아난다.',
  },
  {
    name: '🎫 교환권 카드가 다시 원 단위를 하드코딩 — 같은 상품이 화면마다 원/딜로 갈린다',
    file: 'src/pages/main-home/GroupBuyFeedCard.tsx',
    find: "const unitLabel = Number(p.deal_only) === 1 ? ' 딜' : '원'",
    replace: "const unitLabel = '원'",
    test: 'src/tests/unit/deal-card-shapes.test.ts',
    why: '유어샵 핀에 담긴 교환권이 격자에서 원, /vouchers 목록에서 딜 로 보이던 실제 결함이다.',
  },
  {
    name: '🎫 이용권 딜 결제를 끌 수 없게 된다 (서버 키가 느슨해져 스위치가 사라진다)',
    file: 'src/features/group-buy/api/gb-purchase-guards.ts',
    find: "  return gate?.value === 'true'",
    replace: '  return true',
    test: 'src/tests/unit/voucher-deal-payment.test.ts',
    why:
      '2026-09-04 클라 플래그를 켜면서(대표 지시, 선행 조건 `influencer_deal_bonus_pct=0` 실측 확인) ' +
      '**유일한 스위치가 이 서버 키 하나**가 됐다. 여기가 truthy 로 느슨해지면 어드민에서 ' +
      "`false` 로 내려도 안 꺼진다 — 적자든 사고든 **끌 방법이 없어진다**. " +
      '(종전 이 자리는 클라 플래그의 기본 OFF 를 지켰는데, 그 플래그가 켜져 위험의 무게가 여기로 옮겨왔다.)',
  },
  {
    name: '🎫 이용권 딜 결제 게이트가 교환권까지 막는다 (기프티콘 결제 전면 중단)',
    file: 'src/features/group-buy/api/gb-purchase-guards.ts',
    find: '  if (product.deal_only === 1) return true',
    replace: '  if (false) return true',
    test: 'src/tests/unit/voucher-deal-payment.test.ts',
    why:
      '이 가드는 **이용권에만** 걸려야 한다. 교환권(`deal_only=1`)은 원래 딜 전용이라 ' +
      '여기 걸리면 게이트가 꺼진 기본 상태에서 기프티콘 구매가 통째로 400 이 된다. ' +
      '⚠️ `deal_only` 가 SELECT 목록(PRODUCT_DETAIL_FIELDS)에서 빠져도 같은 사고가 난다.',
  },
  {
    name: '🩸 near 와 sort 를 같이 보낸다 — 서버가 sort 를 무시해 정렬이 조용히 틀린다',
    file: 'src/pages/restaurant-map/useFeedWindow.ts',
    find: "const near = eff === 'distance' ? userLoc : null",
    replace: 'const near = userLoc',
    test: 'src/tests/unit/map-feed-demand-loading.test.ts',
    why: '서버는 baseOrder = hasNear ? 거리 : sort — near 가 이긴다. 전량 로딩을 걷어낸 뒤로는 이게 곧 틀린 목록이다.',
  },
  {
    name: '🚦 홈 피드 다음 페이지가 정렬 없이 나간다 — 스크롤할수록 순서가 섞인다',
    file: 'src/pages/main-home/GroupBuyFeed.tsx',
    find: '&page=${nextPage}&limit=50${feedParams}',
    replace: '&page=${nextPage}&limit=50',
    test: 'src/tests/unit/feed-sort-and-sentry-noise.test.ts',
    why: '정렬을 서버로 넘긴 뒤에는 page2 부터도 같은 정렬이어야 한다 — 빠지면 최신순 페이지가 인기순 목록에 붙는다.',
  },
  {
    name: '🔇 Sentry 노이즈 필터가 스택을 안 보고 메시지만 본다 — 우리 코드의 진짜 버그를 삼킨다',
    file: 'src/lib/sentry-noise.ts',
    find: '&& isSentryOwnVitalsFrame(event, rawStack)) return true',
    replace: ') return true',
    test: 'src/tests/unit/feed-sort-and-sentry-noise.test.ts',
    why: "같은 'startTime' 메시지는 우리 코드도 낼 수 있다. 좁게 거르지 않으면 조용히 실명한다.",
  },
  {
    name: '🚦 서버 인기순이 다시 group_buy_current 만 본다 — 화면의 정의와 갈린다',
    file: 'src/features/group-buy/api/group-buy-public.routes.ts',
    find: "popular: 'COALESCE(p.sold_count, p.group_buy_current, 0) DESC",
    replace: "popular: 'p.group_buy_current DESC",
    test: 'src/tests/unit/feed-sort-and-sentry-noise.test.ts',
    why: 'sparse 컬럼만 보면 인기순이 사실상 최신순이 된다(2026-07-16 대표 신고 "PC 정렬 무반응"의 원인).',
  },
  {
    name: '🚦 목록이 다시 전량을 걷는다 — 진입마다 338건·요청 7회',
    file: 'src/hooks/queries/useMapProducts.ts',
    find: '    const refresh = async () => {\n      const res = await fetchFirstPage(category, near, sort)',
    replace: '    const refresh = async () => {\n      for (let page = 1; page < 99; page++) { await fetchPage(category, page, near, sort) }\n      const res = await fetchFirstPage(category, near, sort)',
    test: 'src/tests/unit/map-feed-demand-loading.test.ts',
    why: '2026-09-03 실측: 활성 338건을 진입할 때마다 7회·66KB 로 전부 받았다. 화면엔 10~20장 뜨는데.',
  },
  {
    name: '🚦 스크롤이 서버 다음 페이지를 안 부른다 — 50개에서 목록이 끝난다',
    file: 'src/pages/restaurant-map/RestaurantList.tsx',
    find: '      if (localMore) setVisibleCount(v => v + PAGE)\n      else onLoadMore?.()',
    replace: '      if (localMore) setVisibleCount(v => v + PAGE)',
    test: 'src/tests/unit/map-feed-demand-loading.test.ts',
    why: '전량 순회를 걷어낸 대가로 이 센티넬이 유일한 다음-페이지 경로다. 빠지면 목록이 조용히 잘린다.',
  },
  {
    name: '🔢 "N곳" 이 다시 로드된 수를 센다 — 338곳을 50곳이라 말한다',
    file: 'src/features/group-buy/api/group-buy-public.routes.ts',
    // 🙈 2026-10-12 재조준: 응답 배열이 `toPublicProductRows(...)` 로 감싸졌다(데모 식별자 제거).
    //   결함은 그대로 — **total 을 응답에서 떼어낸다**. 앵커만 새 모양으로 옮겼다.
    find: 'data: toPublicProductRows(withOnnuri), ...(total != null ? { total } : {})',
    replace: 'data: toPublicProductRows(withOnnuri)',
    test: 'src/tests/unit/map-feed-demand-loading.test.ts',
    why: '전량을 안 받으므로 개수는 서버만 안다. 응답에서 빠지면 화면이 로드된 수로 폴백해 거짓말을 한다.',
  },
  {
    name: '🎟️ 앉을 수 없는(정지) 매장까지 세어 게이트만 열린다 — 이용권이 개인 좌석으로 등록된다',
    file: 'src/features/seller/api/seller-stores.routes.ts',
    find: 'operableCount = mine.filter(x => isSeatableStoreStatus(x.status)).length',
    replace: 'operableCount = mine.length',
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: '좌석 토큰과 같은 판정(isSeatableStoreStatus — 2026-09-20 부터 대기·반려 포함, 정지 제외)으로 세야 한다. 그 밖을 세면 게이트는 열리고 좌석은 안 바뀐다(잘못된 매장으로 팔린다).',
  },
  {
    name: '🎟️ 화면이 승인 대기 매장을 고를 수 있는 것처럼 보여준다',
    file: 'src/pages/seller-meal-voucher/StoreStep.tsx',
    find: '    if (!seatable(s)) {',
    replace: '    if (false) {',
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: '고르라고 해 놓고 서버가 거부하면 사용자는 원인을 알 수 없다.',
  },
  {
    name: '🎟️ 위저드가 다시 없어진 카테고리를 내민다 — 고른 것과 다른 게 저장된다',
    file: 'src/pages/seller-meal-voucher/VoucherInfoStep.tsx',
    find: "{ key: 'etc_voucher' as const",
    replace: "{ key: 'activity_voucher' as const",
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: 'health/pet/activity 는 2026-05-17 통합으로 사라진 값 — 고르게 두면 서버가 조용히 다른 값으로 접어 넣는다.',
  },
  {
    name: '🎟️ 위저드 카테고리 타입이 다시 자체 목록으로 — SSOT 와 갈린다',
    file: 'src/pages/seller-meal-voucher/voucher-form.ts',
    find: "import type { VoucherCategory as PlatformVoucherCategory } from '@/shared/constants/voucher-categories'",
    replace: "type PlatformVoucherCategory = 'meal_voucher' | 'beauty_voucher' | 'stay_voucher' | 'etc_voucher'",
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: '목록을 두 벌 가지면 SSOT 가 바뀔 때 화면만 낡는다(이번 사고가 정확히 그것이다).',
  },
  {
    name: '🕳️ 숙소 내 예약 경로가 다시 /:productId 그림자로 — 화면이 통째로 실패한다',
    file: 'src/features/group-buy/api/stays-public.routes.ts',
    find: "staysPublicRoutes.get('/stays/my-bookings'",
    replace: "staysPublicRoutes.get('/stays/zz-shadowed-my-bookings'",
    test: 'src/tests/unit/live-defects-2026-09-02.test.ts',
    why: '2026-09-02 라이브: 400 "Invalid productId" — /my-stays 가 로그인과 무관하게 항상 깨져 있었다.',
  },
  {
    name: '🕳️ 큐레이터 추천 경로가 다시 /:handle 그림자로',
    file: 'src/worker/routes/curator.routes.ts',
    find: "curatorRoutes.get('/recommendations'",
    replace: "curatorRoutes.get('/zz-shadowed-recommendations'",
    test: 'src/tests/unit/live-defects-2026-09-02.test.ts',
    why: '2026-09-02 라이브: 404 "큐레이터를 찾을 수 없습니다".',
  },
  {
    name: '🕳️ 그림자 가드가 정규식 제약을 무시한다 — 멀쩡한 라우트에 오탐(가드가 꺼진다)',
    file: 'scripts/check-route-shadowing.mjs',
    find: "const isOpenParam = (seg) => seg.startsWith(':') && !seg.includes('{')",
    replace: "const isOpenParam = (seg) => seg.startsWith(':')",
    test: 'src/tests/unit/live-defects-2026-09-02.test.ts',
    why: '/sellers/:id{[0-9]+} 는 /sellers/unlinked 를 안 가린다(라이브 200 실측) — 오탐은 가드를 죽인다.',
  },
  {
    name: '🏷️ 주문내역이 이용권을 다시 "공구" 라 부른다',
    file: 'src/components/mypage/OrdersTab.tsx',
    find: "t('ordersTab.kindGroupbuy', { defaultValue: '이용권' })",
    replace: "t('ordersTab.kindGroupbuy', { defaultValue: '공구' })",
    test: 'src/tests/unit/live-defects-2026-09-02.test.ts',
    why: '2026-06-27 명칭 SSOT 가 "공구권 → 이용권" 으로 정한 바로 그 종류다(대표 신고).',
  },
  {
    name: '🎟️ 교환권 주문이 다시 이용권 지갑으로 — 빈 화면에 도착한다',
    file: 'src/components/mypage/OrdersTab.tsx',
    find: "to={kind === 'voucher' ? '/my-gifticons' : '/my-vouchers'}",
    replace: 'to="/my-vouchers"',
    test: 'src/tests/unit/live-defects-2026-09-02.test.ts',
    why: '2026-08-31 부터 /my-vouchers 는 이용권 전용이고 교환권은 /my-gifticons 다.',
  },
  {
    name: '🎟️ 메타 저장 실패가 다시 매장 등록을 되돌린다 (행은 남고 사용자는 재시도 → 중복)',
    file: 'src/features/seller/api/seller-stores.routes.ts',
    find: '    }).catch(() => { /* 메타 실패 — 매장은 유지(프로필 수정으로 채울 수 있다) */ })',
    replace: '    })',
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: '행이 만들어진 뒤의 실패를 "등록 실패" 로 보고하면 사용자가 다시 눌러 같은 가게가 두 번 등록된다.',
  },
  {
    name: '🎟️ 권한 연결 재시도가 사라진다 — 방금 만든 매장에 아무도 못 들어간다',
    file: 'src/features/seller/api/seller-stores.routes.ts',
    find: 'if (!granted) granted = await tryGrant()',
    replace: '// no retry',
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: 'linked_user_id 를 비워 두는 설계라 접근 경로가 seller_operators 하나뿐이다.',
  },
  {
    name: '🧹 마이페이지에 에이전시 모집 CTA 가 다시 들어온다',
    file: 'src/pages/user-profile/RoleCtaGrid.tsx',
    // 🔁 2026-09-28 재조준: `ShoppingBag` → `ShopPlusIcon`(장바구니는 '사는 행위'로 읽혔다).
    //    불변식("에이전시 모집 CTA 가 소비자 마이에 들어오지 않는다")은 그대로다.
    find: "      { Icon: ShopPlusIcon, title: t('roleCta.openShop'",
    replace: "      { Icon: ShopPlusIcon, title: t('roleCta.agencyBiz', { defaultValue: '\uc5d0\uc774\uc804\uc2dc \uc0ac\uc5c5' }), desc: '', to: '/agency/register/business', show: () => true },\n      { Icon: ShopPlusIcon, title: t('roleCta.openShop'",
    test: 'src/tests/unit/mypage-cleanup-2026-09-02.test.ts',
    why: '\uc5d0\uc774\uc804\uc2dc\ub294 B2B \uc870\uc9c1 \ubaa8\uc9d1\uc774\ub77c \uc18c\ube44\uc790 \ub9c8\uc774\ud398\uc774\uc9c0 \ub3d9\uc120\uc5d0 \uc11e\uc744 \uc790\ub9ac\uac00 \uc544\ub2c8\ub2e4(\ub300\ud45c \uc9c0\uc2dc).',
  },
  {
    name: '🧹 /my-orders 배송 칩이 다시 무조건 뜬다 (누르면 언제나 0건)',
    file: 'src/pages/MyOrdersPage.tsx',
    find: '    ...(hasShippingOrders ? [',
    replace: '    ...(true ? [',
    test: 'src/tests/unit/mypage-cleanup-2026-09-02.test.ts',
    why: '\uc774\uc6a9\uad8c/\uad50\ud658\uad8c\ub9cc \uc0b0 \uc0ac\ub78c\uc5d0\uac8c \ubc30\uc1a1 \uce69\uc740 \uc601\uc6d0\ud788 \ube48 \uce78\uc774\ub2e4.',
  },
  {
    name: '🧹 전화번호 필수 검사가 사라진다 (교환권이 갈 곳이 없어진다)',
    /* ✏️ 2026-10-11 재조준 — 프로필 편집이 모달에서 A-2 시트로 옮겨갔다(결함 동일, 앵커만 이동). */
    file: 'src/pages/user-profile/profile-edit/ProfileEditSheet.tsx',
    find: "    if (!v) { toast.error(t('accountSettings.phoneRequired'",
    replace: "    if (false) { toast.error(t('accountSettings.phoneRequired'",
    test: 'src/tests/unit/mypage-cleanup-2026-09-02.test.ts',
    why: '\uad50\ud658\uad8c\uc740 MMS \ub85c \uadf8 \ubc88\ud638\uc5d0 \ubc1c\uc1a1\ub41c\ub2e4 \u2014 \ubc88\ud638\uac00 \uc5c6\uc73c\uba74 \uc0b0 \ubb3c\uac74\uc774 \ub3c4\ucc29\ud560 \uacf3\uc774 \uc5c6\ub2e4.',
  },
  {
    name: '🎟️ 매장 등록 email 이 다시 빈 문자열 — 두 번째 매장부터 UNIQUE 로 100% 실패',
    file: 'src/features/seller/api/seller-stores.routes.ts',
    find: "      ) VALUES (?, ?, '', ?, ?, ?, ?, ?, 'store_owner', ?, datetime('now'), datetime('now'))",
    replace: "      ) VALUES (?, '', '', ?, ?, ?, ?, ?, 'store_owner', ?, datetime('now'), datetime('now'))",
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: "2026-09-02 라이브: sellers(email) 부분 UNIQUE 는 ''를 NULL 로 안 본다 — 첫 매장이 슬롯을 잡고 그 뒤는 전부 실패했다.",
  },
  {
    name: '🎟️ /support-contact 가 다시 /:id 뒤로 — 영원히 400',
    file: 'src/features/seller/api/seller-gb.routes.ts',
    find: "app.get('/support-contact', async (c) => {",
    replace: "app.get('/zz-moved-support-contact', async (c) => {",
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: 'Hono 는 등록 순서로 매칭한다 — 정적 경로가 /:id 뒤면 id="support-contact" 로 잡혀 400 이 난다.',
  },
  {
    name: '🎟️ 매장 게이트가 다시 좌석만 본다 — 매장 운영자가 등록을 요구받는다',
    file: 'src/features/seller/api/seller-stores.routes.ts',
    find: 'store_ready: data.store_ready || operableCount > 0',
    replace: 'store_ready: data.store_ready',
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: '라이브: user 3 은 매장 14 의 운영자인데 개인 좌석에 앉아 있어 게이트가 닫혔다(등록해도 중복만 생긴다).',
  },
  {
    name: '🎟️ 매장 선택 칩이 다시 2곳부터 — 매장 1개인 사람은 고를 수가 없다',
    file: 'src/pages/seller-meal-voucher/StoreStep.tsx',
    find: '{stores.some(s => s.seller_id !== currentId) && (',
    replace: '{stores.length >= 2 && (',
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: '매장 1개 + 개인 좌석이면 칩이 0개가 되어 자기 매장을 고를 방법이 사라진다.',
  },
  {
    name: '🎟️ 화이트 고정 대시보드 안에서 dark: 가 다시 살아난다 — 흰 배경에 흰 글자',
    file: 'tailwind.config.js',
    find: ':not(.seller-light-theme *)',
    replace: '',
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: "대표 신고 '글자도 잘 안보이네 흰색 글자라서' — 공용 컴포넌트의 정상적인 dark: 가 화이트 고정 대시보드에서 살아났다.",
  },
  {
    name: '🎟️ 판매 마감이 다시 변환 없이 저장 — 셀러가 고른 시각보다 9시간 늦게 걸린다',
    file: 'src/pages/SellerMealVoucherNewPage.tsx',
    find: 'group_buy_deadline: kstInputToUTC(form.group_buy_deadline) || null,',
    replace: 'group_buy_deadline: form.group_buy_deadline || null,',
    test: 'src/tests/unit/voucher-flow-audit-2026-09-02.test.ts',
    why: 'datetime-local 은 타임존 없는 KST 벽시계인데 워커·cron 은 UTC 로 읽는다.',
  },
  {
    name: '🩸 미지 호스트를 다시 cdn-cgi 로 — 403(err=9408) 으로 사진이 사라진다',
    file: 'src/utils/cf-image.ts',
    find: '    if (!isSupported && !isExternalProxyable) return src  // 미지원 도메인 → 원본',
    replace: '    if (!isSupported && !isExternalProxyable) return `/cdn-cgi/image/width=${opts.width || 400},quality=85,format=auto,onerror=redirect/${cdnCgiSafe(src)}`',
    test: 'src/tests/unit/qa-image-host-coverage.test.ts',
    why: '2026-09-02 실측: onerror=redirect 는 이 존에서 302 가 아니라 403(err=9408) 이라 폴백이 안 돈다. 미실측 호스트를 태우면 원본이면 보였을 사진이 깨진다.',
  },
  {
    name: '🔎 정비 큐가 다시 id 순서로 — 언론사 사진이 순번을 기다린다',
    file: 'src/worker/cron/demo-image-rehost.ts',
    find: "      ORDER BY CASE WHEN ${blockedPhotoSql('p.image_url')} THEN 0 ELSE 1 END, p.id\n",
    replace: '      ORDER BY p.id\n',
    test: 'src/tests/unit/qa-image-host-coverage.test.ts',
    why: '2026-09-02 QA: 동아일보 사진이 만화카페 카드에 라이브. 백로그 40건·시간당 3건이라 13시간이 남아 있었다.',
  },
  {
    name: '🔎 실측 승격 호스트가 cdn-cgi 검증 목록에서 빠져 원본 직행으로 되돌아간다',
    file: 'src/utils/cf-image.ts',
    // 🔁 2026-10-12 재조준: 앵커가 배열 **끝**(`]`)에 붙어 있어서, 2026-10-12 에 유튜브 썸네일 호스트
    //   둘을 뒤에 붙이자 낡았다(`check-stale-mutation-anchors` 가 잡았다). 지키려던 것은 그대로다 —
    //   **실측 승격 호스트가 목록에서 빠지면 원본 직행으로 되돌아간다**. 끝에 기대지 않게 고쳤다.
    find: ", 'cloudfront.net'",
    replace: '',
    test: 'src/tests/unit/qa-image-host-coverage.test.ts',
    why: '2026-09-02 라이브 홈 실측: 목록에 없는 호스트 5장이 리사이저를 안 거치고 원본으로 내려왔다.',
  },
  {
    name: '🎞️ 카드 넘김이 painted 대신 shown 을 따라 클릭 순간 빈 칸이 다시 보인다',
    file: 'src/components/deal/DealCardMedia.tsx',
    find: 'opacity: i === painted ? (waiting ? 0.8 : 1) : 0,',
    replace: 'opacity: i === shown ? 1 : 0,',
    test: 'src/tests/unit/deal-card-swipe-continuity.test.ts',
    why: '2026-09-02 대표 신고: 화살표를 누르면 이전 사진이 사라지고 새 사진이 올 때까지 회색 칸(콜드 0.3~2초).',
  },
  {
    name: '🎞️ 받는 중인데 직전 사진이 선명하게 남아 "안 넘어갔다"로 보인다 (블러 신호 소실)',
    file: 'src/components/deal/DealCardMedia.tsx',
    find: "                filter: i === painted ? (waiting ? 'blur(10px)' : 'blur(0px)') : 'blur(8px)',\n",
    replace: "                filter: i === painted ? 'blur(0px)' : 'blur(8px)',\n",
    test: 'src/tests/unit/deal-card-swipe-continuity.test.ts',
    why:
      '2026-09-06 대표 신고: 모바일 4G 첫 넘김이 **2,180ms** 인데 그동안 직전 사진이 0.65 로 어둡게만 ' +
      '남아 있었다. 밝은 사진에선 그 차이가 거의 안 보이고, 도트는 이미 다음 칸에 가 있어 ' +
      '"점은 넘어갔는데 사진은 그대로" = 안 넘어간 것으로 읽힌다. 블러가 유일한 즉시 신호다.',
  },
  {
    name: '👁️ 스쳐 지나간 카드까지 미리 받는다 (머문-시간 게이트 소실 → 트래픽 낭비)',
    file: 'src/components/deal/DealCardMedia.tsx',
    find: '      }, DWELL_MS)\n',
    replace: '      }, 0)\n',
    test: 'src/tests/unit/deal-card-swipe-continuity.test.ts',
    why:
      '"일찍 받기" 는 공짜가 아니다 — 2026-09-06 실측으로 같은 스크롤에서 +27%(2,624→3,326KB) 였다. ' +
      '머문 250ms 를 조건으로 걸어야 빠르게 훑고 지나가는 카드가 걸러진다. 이 게이트가 사라져도 ' +
      '화면은 완전히 똑같고 오히려 더 빨라 보여서 — 데이터만 조용히 더 쓴다.',
  },
  {
    name: '⏱️ 카드 프리페치가 다시 늦게 시작한다 (화면에 다 들어온 뒤 · idle 2초)',
    file: 'src/components/deal/DealCardMedia.tsx',
    find: "    }, { threshold: 0, rootMargin: '400px' })",  // 2026-09-06 머문-시간 게이트와 짝
    replace: '    }, { threshold: 0.6 })',
    test: 'src/tests/unit/deal-card-swipe-continuity.test.ts',
    why:
      '2026-09-06 실측(4G · 카드가 보인 뒤 다음 장 준비까지): 4,650ms · 435ms · >5,000ms · 1,048ms. ' +
      '스크롤로 만난 카드를 바로 넘기면 그 대기를 정면으로 맞는다. 되돌려도 **화면은 멀쩡하고 에러도 ' +
      '없어서** 느려진 것을 아무도 모른다. (트래픽은 +27% 늘지만 그건 머문-시간 게이트가 맡는 몫이다.)',
  },
  {
    name: '🎞️ 보이는 카드의 idle 프리페치 게이트가 뒤집혀 커버 로드 전에도 안 도는(=영영 안 도는) 상태',
    file: 'src/components/deal/DealCardMedia.tsx',
    find: '    if (!multi || !coverLoaded || idleDone.current) return\n',
    replace: '    if (true) return\n',
    test: 'src/tests/unit/deal-card-swipe-continuity.test.ts',
    why: '2026-09-02: hover 뒤에야 받기 시작하면 클릭 시점엔 늦다 — 화면에 들어온 카드는 idle 에 다음 한 장을 미리.',
  },
  {
    name: '🧵 상세 감시 <img> 의 isDesktop 게이트를 없애 폰이 PC 폭(1200)·썸네일(600×2)을 도로 받는다',
    file: 'src/pages/group-buy/DetailGallery.tsx',
    find: '    if (!isDesktop) return list\n',
    replace: '',
    test: 'src/tests/unit/detail-image-continuity.test.ts',
    why: '2026-09-02 라이브 워터폴: 폰에서 화면에 없는 1200 폭 179KB 가 첫 사진과 대역폭을 나눴다.',
  },
  {
    name: '🧵 상세 슬라이드 ±1 게이트를 없애 갤러리 5장을 다시 한꺼번에 받는다',
    file: 'src/pages/group-buy/DetailGallery.tsx',
    find: "            const hi = src && near ? heroUrl(src, DETAIL_HERO_MOBILE_WIDTH) : ''\n",
    replace: "            const hi = src ? heroUrl(src, DETAIL_HERO_MOBILE_WIDTH) : ''\n",
    test: 'src/tests/unit/detail-image-continuity.test.ts',
    why: '2026-09-02 라이브 워터폴: 슬라이드 넷(각 136~220KB, 콜드 2.3~4.4s)이 첫 사진과 동시에 내려왔다.',
  },
  {
    name: '🖥️ PC 대형 CSS 프레임만 바뀌어 서버 크롭 비율과 갈린다 (에러 없이 피사체가 밀린다)',
    file: 'src/pages/group-buy/DetailGallery.tsx',
    find: "aspectRatio: multi ? '4 / 3' : '16 / 9'",
    replace: "aspectRatio: multi ? '3 / 2' : '16 / 9'",
    test: 'src/tests/unit/detail-hero-crop.test.ts',
    why:
      '서버가 4:3 으로 자른 사진을 3:2 칸에 넣으면 브라우저가 **한 번 더** 자른다 — gravity=auto 로 ' +
      '찾아 놓은 피사체가 다시 밀려난다. 화면은 그럴듯하게 채워지고 에러도 로그도 없어 아무도 모른다.',
  },
  {
    name: '🧵 워커 preload 가 옛 width:900(크롭 없음)으로 되돌아가 갤러리 URL 과 갈린다',
    file: 'src/worker/utils/home-card-preload.ts',
    find: '      : isMobile ? detailHeroMobileUrl(heroSrc) : detailCropUrl(heroSrc, DETAIL_HERO_DESKTOP_WIDTH, pcRatio)\n',
    replace: "      : cfImage(heroSrc, { width: 900, format: 'auto' })\n",
    test: 'src/tests/unit/detail-image-continuity.test.ts',
    why: '08-31 크롭 도입 뒤 실제로 이 상태였다 — preload 111KB 를 받고 버린 뒤 같은 사진을 다시 받았다.',
  },
  {
    name: '🗺️ 미니맵 관측 여백이 300px 로 돌아가 폰 첫 화면에서 지도 SDK 가 히어로와 동시에 내려온다',
    file: 'src/components/RestaurantMiniMap.tsx',
    find: "      { rootMargin: '120px' },",
    replace: "      { rootMargin: '300px' },",
    test: 'src/tests/unit/loading-followups-2026-09-02.test.ts',
    why: '2026-09-02 클릭 프로브: SDK 0.28초 · 타일 1.3초 — 히어로 사진과 같은 순간이었다.',
  },
  {
    name: '🗺️ 미니맵이 교차 즉시 SDK 를 불러 idle 지연이 사라진다',
    file: 'src/components/RestaurantMiniMap.tsx',
    find: '          if (e.isIntersecting) {\n            arm()\n',
    replace: '          if (e.isIntersecting) {\n            setShouldLoadSdk(true)\n',
    test: 'src/tests/unit/loading-followups-2026-09-02.test.ts',
    why: '2026-09-02: 교차 판정과 SDK 호출 사이에 idle 을 두어야 히어로가 대역폭을 먼저 쓴다.',
  },
  {
    name: '📈 vitals 표본율이 1% 로 돌아가 실사용자 LCP 가 다시 하루 1건이 된다',
    file: 'src/worker/routes/analytics.routes.ts',
    find: 'const VITALS_SAMPLE_RATE = 0.25\n',
    replace: 'const VITALS_SAMPLE_RATE = 0.01\n',
    test: 'src/tests/unit/loading-followups-2026-09-02.test.ts',
    why: '2026-09-02 실측: 4일간 LCP 표본 0 — 표본율 1% 로는 실사용자 판정이 불가능했다.',
  },
  {
    name: '🍽️ app-utils-deferred 규칙이 catch-all 뒤로 밀려 영원히 안 걸린다',
    file: 'vite.config.ts',
    find: "          // 🍽️ 2026-09-02 [UNLOCK_LOADING] (대표 \"모두 다 진행\" — 로딩 후속 ②): **app-utils 다이어트.**\n",
    replace: "          if (id.includes('/src/utils/') || id.includes('/src/hooks/') || id.includes('/src/lib/')) return 'app-utils'\n          // 🍽️ 2026-09-02 [UNLOCK_LOADING] (대표 \"모두 다 진행\" — 로딩 후속 ②): **app-utils 다이어트.**\n",
    test: 'src/tests/unit/app-utils-diet.test.ts',
    why: '2026-09-02: 홈 미도달 73.8KB 가 다시 app-utils 로 — 규칙은 있는데 순서 때문에 죽는 클래스.',
  },
  {
    name: '💰 교환권 마진 SSOT 가 0 을 도로 20 으로 삼킨다 (어드민에서 0% 를 못 만든다)',
    file: 'src/features/admin/api/admin-kt-alpha/markup.ts',
    // ⚠️ 앵커에 앞줄을 붙여 둔 이유: 2026-09-14 에 같은 파일로 **셀러 축**
    //    `resolveKtSellerMarkupPct` 가 들어오면서 클램프 줄이 byte-동일로 두 번이 됐다.
    //    `Math.min(...)` 한 줄만으로는 어느 함수인지 못 가린다 — 줄이지 말 것.
    find:
      '  if (!Number.isFinite(n)) return KT_CONSUMER_MARKUP_DEFAULT_PCT\n' +
      '  return Math.min(100, Math.max(0, n))\n',
    replace:
      '  if (!Number.isFinite(n)) return KT_CONSUMER_MARKUP_DEFAULT_PCT\n' +
      '  return Math.min(100, Math.max(0, n || KT_CONSUMER_MARKUP_DEFAULT_PCT))\n',
    test: 'src/tests/unit/kt-alpha-markup-zero.test.ts',
    why: '2026-09-02 라이브: 설정 20 → 교환권 2,260개가 액면가 ×1.19. 0 을 넣어도 `|| 20` 이 삼켰다.',
  },
  {
    name: '🏪 실상품 이관이 정상 CDN(giftishow) 사진까지 옮긴다 (범위 확장 사고)',
    file: 'src/worker/cron/demo-image-rehost.ts',
    find: 'isExternalImageUrl(u) && (isDemo || isHotlinkBlockedUrl(u))',
    replace: 'isExternalImageUrl(u)',
    test: 'src/tests/unit/hotlink-rehost-scope.test.ts',
    why: '2026-09-02: 실상품은 리사이즈가 안 되는 차단 호스트만 옮긴다 — 정상 CDN 2,260건을 R2 로 복사하면 안 된다.',
  },
  {
    name: '🏪 실상품에도 lastTry 삭제가 적용돼 사업자 사진이 지워진다',
    file: 'src/worker/cron/demo-image-rehost.ts',
    find: '    const lastTry = isDemo && tries + 1 >= MAX_TRIES',
    replace: '    const lastTry = tries + 1 >= MAX_TRIES',
    test: 'src/tests/unit/hotlink-rehost-scope.test.ts',
    why: '2026-09-02: 실상품은 비파괴 — 못 옮겨도 사진을 지우지 않는다.',
  },
  {
    name: '🚀 유어샵 상품 동봉이 빠져 마지막 왕복이 되살아난다(콘텐츠 완성이 다시 fetch 뒤로)',
    file: 'src/worker/routes/curator.routes.ts',
    // 🐢 2026-11-02 셀러 페이로드와 나란히 받도록 바뀌어 앵커를 옮겼다(동봉 자체는 그대로).
    find: ', linked_seller_products: linkedSellerProducts,',
    replace: ',',
    test: 'src/tests/unit/linkshop-products-seed.test.ts',
    why:
      '2026-09-02 실측: 셀러 시드 뒤에도 /api/products?seller_id 가 JS 실행 후 나가 콘텐츠 완성(0.9~1.6s)을 정했다. ' +
      '이 한 줄이 빠지면 클라는 조용히 폴백 fetch 로 돌아가고 아무 에러도 없다.',
  },
  {
    name: '🚀 유어샵이 동봉 상품을 받고도 fetch 를 또 한다(왕복이 안 줄고 D1 만 두 번 읽는다)',
    file: 'src/pages/SellerPublicPage.tsx',
    find: '      if (seededProducts || embeddedComplete) return // 동봉분이 곧 /api/products?seller_id 의 data — 같은 서비스, 같은 필터\n',
    replace: '',
    test: 'src/tests/unit/linkshop-products-seed.test.ts',
    why: '동봉 소비의 절반 — 시드를 그리고도 fetch 를 하면 왕복은 그대로고 서버는 같은 100행을 두 번 읽는다.',
  },
  {
    name: '📱 xl 전용 레일이 폰에서도 마운트돼 QR 라이브러리 82KB 를 내려받는다',
    file: 'src/components/MobileAppLayout.tsx',
    find: '{showFrameRails && isXl && <Suspense',
    replace: '{showFrameRails && <Suspense',
    test: 'src/tests/unit/linkshop-products-seed.test.ts',
    why:
      '레일은 `hidden xl:flex` 라 안 보일 뿐 마운트는 되고, 안의 lazy QR 이 import 를 발사한다' +
      '(실측: /u 모바일 워터폴 922ms 에 codes 82KB). ' +
      '🔁 2026-09-02 표적 교체 — 옛 표적 `LinkshopVisitorRails` 는 그날 삭제됐다(유어샵이 lg+ 에서 액자를 벗어 ' +
      '거터가 없다). 같은 불변식을 남은 레일(`ConsumerFrameRails`)에서 지킨다. ' +
      '⚠️ 이 주입은 8-17 병합 사고로 위 항목과 한 객체에 융합돼 **한동안 아예 안 돌고 있었다** — ' +
      '되살리자마자 낡은 지도로 드러났다.',
  },
  {
    name: '💰 현금 정산 수수료 기본값이 0 이 아니게 된다 (머지만으로 라이브 정산이 움직인다)',
    file: 'src/shared/influencer-payout-math.ts',
    find: 'export const CASH_PAYOUT_FEE_DEFAULT_PCT = 0',
    replace: 'export const CASH_PAYOUT_FEE_DEFAULT_PCT = 10',
    test: 'src/tests/unit/influencer-cash-fee.test.ts',
    why:
      '2026-08-31 확정 방향(상품 마진 0 · 현금 출구에 수수료)의 코드는 **기본 0** 으로 들어간다 — ' +
      '대표가 어드민에서 율을 넣기 전에는 1원도 안 바뀌어야 한다. 기본값이 0 이 아니게 되면 ' +
      '머지되는 순간 모든 현금 정산이 줄어들고, 인플루언서는 통보 없이 덜 받는다.',
  },
  {
    name: '💰 원천징수 과세표준에서 수수료를 안 뺀다 (실지급 3,300원 차이)',
    file: 'src/shared/influencer-payout-math.ts',
    find: '  const withholding = Math.floor(taxableBase * withholdingRate)',
    replace: '  const withholding = Math.floor(gross * withholdingRate)',
    test: 'src/tests/unit/influencer-cash-fee.test.ts',
    why:
      '100만원·수수료 10%·사업소득이면 870,300원 vs 867,000원으로 갈린다. ' +
      '⚠️ "수수료 먼저냐 원천징수 먼저냐"는 갈림이 아니다(둘 다 곱셈이라 순서 무관) — ' +
      '갈리는 것은 **과세표준에서 수수료를 빼느냐** 이고, 그게 세무 확인 대상이다.',
  },
  {
    name: '💰 어드민 송금 화면이 자체 계산으로 회귀 (화면과 실지급이 갈린다)',
    file: 'src/pages/AdminInfluencerPayoutsPage.tsx',
    // 🌍 2026-11-26 두 자리가 `cashOf()` 로 합쳐졌다 — 그 함수 본체를 자체 계산으로 바꾼다.
    find: '  const cashOf = (r: PayoutRow) => computeCashPayout({ gross: r.available_amount, taxType: r.tax_type, businessNumber: r.business_number, feePct: cashFeePct, withholdingRateOverride: r.overseas ? overseasPct / 100 : undefined })',
    replace: '  const cashOf = (r: PayoutRow) => ({ gross: r.available_amount, taxableBase: r.available_amount, net: r.available_amount, withholdingPct: 0, withholding: 0, fee: 0, feePct: 0 })',
    test: 'src/tests/unit/influencer-cash-fee.test.ts',
    why:
      '원천징수가 cron · 라우트 · 이 화면 **세 곳**에서 따로 계산되고 있었다. 수수료를 얹으면 ' +
      '네 번째가 된다. 갈리면 "화면엔 90만원인데 실제로 보내야 할 건 87만원" 이 되고, ' +
      '송금은 사람이 손으로 하므로 그 숫자가 곧 오지급이다.',
  },
  {
    name: '🏠 홈 청크 규칙에서 components/home 이 빠져 app-components 281KB 가 홈 preload 로 돌아온다',
    file: 'vite.config.ts',
    find: "            id.includes('/src/components/home/') || id.includes('/src/pages/pc-home/PcHomeLocationBar') ||\n",
    replace: "            id.includes('/src/pages/pc-home/PcHomeLocationBar') ||\n",
    test: 'src/tests/unit/home-chunk-diet.test.ts',
    why:
      '2026-09-02 번들러 실측: 홈이 닿는 21개 모듈이 app-components(66모듈 281KB)에 섞여 있어 통째로 preload 됐고, ' +
      '그 봉투의 안 쓰는 모듈들이 tailwind-merge 97KB·radix·kakao-sdk·app-features 까지 끌고 왔다. 규칙 한 줄이 빠지면 조용히 되돌아간다.',
  },
  {
    name: '🏠 deal/ 폴더를 통째로 app-home 에 넣어 DetailFloatingHeader 가 app-components 를 도로 끌고 온다',
    file: 'vite.config.ts',
    find: "            id.includes('/src/components/deal/DealCardMedia') || id.includes('/src/components/deal/WishlistHeart') ||\n",
    replace: "            id.includes('/src/components/deal/') ||\n",
    test: 'src/tests/unit/home-chunk-diet.test.ts',
    why: '2차 실측에서 실제로 밟았다 — 폴더 규칙은 상세 전용 헤더까지 홈 청크로 넣어 간선을 끊지 못했다.',
  },
  {
    name: '📏 실리뷰 최근 2,000건 인덱스의 WHERE 가 쿼리와 달라져 플래너가 함의를 못 본다',
    file: 'src/worker/routes/repair-schema/index-repairs.ts',
    find: 'ON product_reviews(created_at DESC) WHERE COALESCE(is_generated,0) = 0`',
    replace: 'ON product_reviews(created_at DESC) WHERE is_generated = 0`',
    test: 'src/tests/unit/d1-diet-round2.test.ts',
    why:
      '2026-09-02 첫 계량: auto-seed-reviews 가 시간당 12.7만 행(하루 300만) — product_reviews 12만 행을 매시간 정렬했다. ' +
      '부분 인덱스는 쿼리 WHERE 와 글자까지 같아야 쓰인다 — `is_generated = 0` 으로 "단순화"하면 인덱스는 남고 효과만 사라진다.',
  },
  // 🪦 2026-09-05: '공구 마감 부분 인덱스' 주입은 **대상이 사라져서** 뺐다. 그 인덱스의 유일한
  //   독자였던 `group-buy-deadline-push` cron 을 통째로 제거했기 때문이다(마감 개념 폐지).
  //   대신 같은 테스트가 "그 cron 이 되살아나지 않는가" 를 지키고, 그쪽 주입을 아래에 새로 넣었다.
  {
    name: '🪦 마감 push cron 이 디스패처에 되살아난다 — 0건을 위해 하루 150만 행',
    file: 'src/worker/scheduled.ts',
    find: "    // 🪦 2026-09-05: '공구 마감 3시간/1시간 전 push' cron 제거",
    replace: "    ctx.waitUntil(safeCron('group-buy-deadline-push', () => Promise.resolve()));\n    // 🪦 2026-09-05: '공구 마감 3시간/1시간 전 push' cron 제거",
    test: 'src/tests/unit/d1-diet-round2.test.ts',
    why:
      '마감 개념이 없어져 그 조회는 영구히 0건인데, 5분마다 products 를 창 3개로 훑고(하루 ~150만 행) ' +
      '매번 ALTER 를 두 번 시도했다. 09-02 에 이 계정은 D1 일일 읽기 한도로 소비자 API 가 통째로 500 이었다.',
  },
  {
    name: '🕐 생성물에 생성 시각이 되살아난다 — 모든 커밋이 그 파일을 건드린다',
    file: 'scripts/generate-guide-references.mjs',
    find: ' * Generated by: scripts/generate-guide-references.mjs\n',
    replace: ' * Generated by: scripts/generate-guide-references.mjs\n * Generated at: ${new Date().toISOString()}\n',
    test: 'src/tests/unit/generated-file-determinism.test.ts',
    why:
      'pre-commit 이 매 커밋마다 이 생성기를 돌리므로, 시각을 박으면 내용이 안 바뀌어도 파일이 늘 달라진다 — ' +
      '동시에 도는 두 PR 이 **코드가 전혀 안 겹쳐도** 그 줄에서 충돌한다(2026-09-07 하루 세 번). 읽는 곳은 없었다.',
  },
  {
    name: '🧭 현재 위치 훅이 없는 경로(/api/proxy/...)를 부른다',
    file: 'src/hooks/useCurrentDong.ts',
    find: 'api.get(`/api/kakao/coord2region',
    replace: 'api.get(`/api/proxy/kakao/coord2region',
    test: 'src/tests/unit/button-system.test.ts',
    why:
      '라우터는 `app.route(\'/api\', proxyRoutes)` 로 붙어 실제 경로에 `proxy` 세그먼트가 없다(파일 이름이 ' +
      'proxy.routes.ts 라 헷갈린다). 훅의 `.catch` 가 404 를 조용히 삼켜 화면은 \'내 주변\' 으로 폴백하므로 ' +
      '콘솔을 안 보면 영영 모른다 — 종전 가드는 두 문자열의 **존재만** 봐서 이 어긋남을 못 박고 있었다.',
  },
  {
    name: '🪦 은퇴한 cron 식이 기대 목록으로 되돌아간다 — 헬스체크 영구 빨강',
    file: 'src/worker/utils/cron-expected.ts',
    find: "  '2,17,32,47 * * * *',\n]",
    replace: "  '2,17,32,47 * * * *',\n  '0 20 * * 0',\n]",
    test: 'src/tests/unit/cron-expected.test.ts',
    why:
      '`0 20 * * 0` 은 2026-08-25 에 트리거에서 빠졌는데 기대 목록에 남아, `findNeverFired` 가 매번 잡아내 ' +
      '`/api/_healthcheck/cron` 이 13일간 503 이었다. 영원한 빨간불 하나가 경보 채널 전체를 침묵시킨다 — ' +
      '진짜 cron 이 죽어도 같은 503 이라 구분이 안 된다(#1056 에서 같은 방식으로 21일을 잃었다).',
  },
  {
    name: '🪦 은퇴한 cron 식의 디스패처 분기가 사라진다 — 잔존 트리거가 unmatched',
    file: 'src/worker/scheduled.ts',
    find: "cron === '2,17,32,47 * * * *' || cron === '0 20 * * 0' || cron === '0 20 * * SUN' || cron === '0 20 * * 7'",
    replace: "cron === '2,17,32,47 * * * *'",
    test: 'src/tests/unit/cron-expected.test.ts',
    why:
      '은퇴는 "기대하지 않는다"이지 "받지 않는다"가 아니다. 분기를 지우면 대시보드에 남은 옛 주간 트리거의 ' +
      '회차가 `cron-unmatched` 로 조용히 버려진다 — 아무 일도 안 일어나는데 에러도 안 난다.',
  },
  {
    name: '📉 키워드 수율 재계산 6h 게이트가 헛돈다(회차마다 전수 GROUP BY)',
    file: 'src/features/marketing/api/influencer-keyword-yield.ts',
    find: '  if (row?.value === bucket) return { skipped: \'bucket\', bucket }\n',
    replace: '',
    test: 'src/tests/unit/urads-d1-diet.test.ts',
    why:
      '2026-09-02: 정비 reclassify 슬롯이 회차마다(92회/일) 15.3만 행 GROUP BY 를 돌려 유어애즈 최대 단일 읽기(1,410만/일). ' +
      '게이트가 빠져도 답은 같아서 아무도 모른다.',
  },
  {
    name: '🩸 유입 감시 sendable 두 축이 다시 한 문장(교차 DB)으로 돌아간다',
    file: 'src/features/marketing/api/inflow-watchdog.ts',
    find: "    DB.prepare(`SELECT COUNT(*) AS n FROM ad_company_leads WHERE merged_into IS NULL AND email IS NOT NULL AND email <> ''`).first<{ n: number }>().catch(() => null),",
    replace: "    DB.prepare(`SELECT COUNT(*) AS n FROM ad_company_leads, ad_influencer_leads WHERE 1=0`).first<{ n: number }>().catch(() => null),",
    test: 'src/tests/unit/urads-d1-diet.test.ts',
    why:
      '두 테이블이 다른 D1 에 살아 라우터가 문장 하나를 한 DB 로만 보낸다 — 교차 문장은 예외→catch→null 로 ' +
      '대표의 유일한 성공 지표(sendable_*)가 조용히 판정에서 빠진다. 실제로 그 상태였다.',
  },
  {
    name: '📉 sitemap 엣지 캐시가 빠져 크롤러마다 D1 을 다시 읽는다',
    file: 'src/worker/index.ts',
    find: "app.use('/sitemap.xml', publicCache(3600));",
    replace: '',
    test: 'src/tests/unit/d1-request-diet.test.ts',
    why:
      '2026-09-02: sitemap 은 캐시 미들웨어가 없어 Yeti/Googlebot/Bingbot·uptime 프로브가 부를 때마다 ' +
      'products 1,000행 + sellers EXISTS + 지역 집계 전수를 돌렸다. 한 줄이 빠지면 조용히 그대로 돌아간다.',
  },
  {
    name: '📉 봇 OG 의 셀러 조회가 다시 OR 전수 스캔이 된다',
    file: 'src/worker/index.ts',
    find: ": await DB.prepare('SELECT name, bio, profile_image FROM sellers WHERE username = ?').bind(param).first<any>();",
    replace: ": await DB.prepare('SELECT name, bio, profile_image FROM sellers WHERE slug = ? OR username = ?').bind(param, param).first<any>();",
    test: 'src/tests/unit/d1-request-diet.test.ts',
    why:
      '`slug = ? OR username = ?` 는 OR 라 인덱스를 못 써 크롤러가 /profile/*·/s/* 를 칠 때마다 sellers 전수. ' +
      '두 점 조회로 나눈 것이 되돌아가도 에러가 없다.',
  },
  {
    name: '📉 청소 GC 티어 게이트가 사라져 5분마다 전수 스캔으로 돌아간다',
    file: 'src/worker/cron/scheduled-cleanup.ts',
    find: '  if (tiers.daily) await runDailyCleanup(DB, results)',
    replace: '  await runDailyCleanup(DB, results)',
    test: 'src/tests/unit/d1-read-diet.test.ts',
    why:
      '2026-09-02: 5분 cron 이 인덱스 없는 GC 문장 ~33개를 288회/일 돌려 본진 읽기의 3대 원인이 됐다. ' +
      '게이트 하나가 빠지면 그 섹션이 조용히 5분 주기로 되돌아간다 — 에러도 하트비트 변화도 없다.',
  },
  {
    name: '📉 피드 캐시 지문 게이트가 헛돈다(항상 전체 갱신)',
    file: 'src/worker/cron/group-buy-feed-cache.ts',
    find: 'if (prevFp === fp && Date.now() - prevAt < FEED_FORCE_REFRESH_MS) {',
    replace: 'if (false) {',
    test: 'src/tests/unit/d1-read-diet.test.ts',
    why:
      '상품이 안 바뀐 새벽에도 20개 정렬 쿼리를 5분마다 돌리던 것을 지문으로 막는다. 게이트가 죽으면 ' +
      '종전 비용으로 조용히 돌아간다(결과는 같아서 아무도 모른다).',
  },
  {
    name: '📉 예열 동적 워밍이 다시 5분마다 돈다',
    file: 'src/worker/cron/cache-prewarm.ts',
    find: '  if (env.DB && doDynamic) {',
    replace: '  if (env.DB) {',
    test: 'src/tests/unit/d1-read-diet.test.ts',
    why:
      '셀러/상품/큐레이터 상세 12개를 5분마다 콜드 렌더하던 것을 30분으로. 옵션을 안 읽으면 호출부가 ' +
      '무엇을 넘기든 종전 주기로 돈다 — "만든 것·넘긴 것·읽는 것" 이 셋 다 다르다.',
  },
  {
    name: '📉 읽기 예산 초과가 cron kick 을 못 막는다(paused 에 안 합쳐짐)',
    file: 'src/worker-ads/index.ts',
    find: '  const paused = lanesPaused(env) || budgetBlocked(budget) // ✍️',
    replace: '  const paused = lanesPaused(env) // ⏸️',
    test: 'src/tests/unit/ads-read-budget.test.ts',
    why:
      '2026-09-02: 유어애즈가 자기 몫(기본 150만 행)을 넘기면 스스로 멈춰야 유어딜이 산다. 이 `||` 하나가 빠지면 ' +
      '원장은 정확히 세면서 아무것도 안 막는다 — 하트비트엔 over=true 가 찍히는데 레인은 계속 읽는다.',
  },
  {
    name: '📉 DO 알람 레인이 읽기 예산 게이트를 건너뛴다',
    file: 'src/worker-ads/lane-alarm.ts',
    find: '    if (budgetBlocked(budgetView) || laneCut(budgetView, this.lane)) {',
    replace: '    if (false) {',
    test: 'src/tests/unit/ads-read-budget.test.ts',
    why:
      '알람 레인은 cron 을 안 거치므로 cron 진입의 게이트가 안 미친다 — DO 안에 자기 게이트가 있어야 한다. ' +
      '빠지면 측정·발굴 레인(읽기의 대부분)이 예산과 무관하게 돈다.',
  },
  {
    name: '📉 cron 경로 레인이 읽기량을 원장에 안 보고한다(원장이 절반만 센다)',
    file: 'src/worker-ads/self-beat.ts',
    find: '    await reportReadUsage(env, readEnvMeter(env)?.rr, readEnvMeter(env)?.rw, beat)\n',
    replace: '',
    test: 'src/tests/unit/ads-read-budget.test.ts',
    why:
      'cron kick 레인은 self-beat 가 유일한 회차 종료 지점이다. 여기서 안 보고하면 원장은 알람 레인만 세어 ' +
      '예산이 실제의 절반쯤에서 헛돈다 — 넘겨도 over 가 늦게 뜬다.',
  },
  {
    name: '⏸️ 유어애즈 일시정지 스위치가 레인을 안 막는다',
    file: 'src/worker-ads/index.ts',
    find: '    if (paused && !pauseExempt(path)) return // ⏸️ 등록은 하고(known_lanes 보존) 띄우지만 않는다\n',
    replace: '',
    test: 'src/tests/unit/ads-lanes-pause.test.ts',
    why:
      '2026-09-02: D1 읽기 한도(계정 단위 500만/일)에 닿아 유어딜 API 전체가 500. 유어애즈를 멈추는 길이 ' +
      '15개 env 로 흩어져 있어 하나를 빠뜨리면 조용히 계속 읽는다 — 스위치 하나가 실제로 kick 을 막아야 한다.',
  },
  {
    name: '📏 DO 알람 레인의 D1 읽기량이 스탬프에서 빠진다',
    file: 'src/worker-ads/lane-alarm.ts',
    find: 'alarmLaneGapMinutes(Math.max(1, Math.round(60 / Math.max(1, cap)))), this.meter)',
    replace: 'alarmLaneGapMinutes(Math.max(1, Math.round(60 / Math.max(1, cap)))))',
    test: 'src/tests/unit/ads-lanes-pause.test.ts',
    why:
      '8/27 수리 뒤 아무도 재지 않았고, 잴 수단이 DB 총량뿐이라 "어느 레인이" 를 끝내 못 가렸다. ' +
      '알람 레인은 인보케이션이 DO 라 엔트리 래핑이 안 미친다 — 스탬프에 직접 실어야 보인다.',
  },
  {
    name: '📏 유어딜 cron 작업이 계량기 밖에서 돈다',
    file: 'src/worker/scheduled.ts',
    find: 'out = await runInMeter(meter, task);',
    replace: 'out = await task();',
    test: 'src/tests/unit/d1-read-meter.test.ts',
    why:
      '계량기를 만들어도 safeCron 이 그 안에서 작업을 안 돌리면 rr 은 영원히 0 이다 — "만든 것·등록된 것·' +
      '실제로 도는 것" 이 셋 다 다르다는 이 레포의 교훈 그대로.',
  },
  {
    name: '백필 건수가 화면까지 못 간다',
    file: 'src/pages/admin-dongnedeal-import/seedStayDemos.ts',
    find: "t.descHealed && ` · 소개 문구 ${t.descHealed}개 교체`,",
    replace: '',
    test: 'src/tests/unit/detail-page-plainness.test.ts',
    why:
      '2026-08-31: 서버가 고친 건수를 보내는데 화면이 안 읽어, 대표가 버튼을 눌러도 무엇이 몇 개 ' +
      '됐는지 알 수 없었다. 서버만 고치면 절반이다 — 값이 사람 눈까지 닿아야 판정이 된다.',
  },
  {
    name: '돌긴 했는데 못 한 cron 을 아무도 안 본다',
    file: 'src/worker/cron/cron-stale-watch.ts',
    find: '  for (const b of blocked) {',
    replace: '  for (const b of []) {',
    test: 'src/tests/unit/cron-bindings.test.ts',
    why:
      '이 감시는 "안 돌았다"(age)만 보던 탓에 2026-08-31 사고를 넉 달간 못 봤다 — 그 cron 은 ' +
      '멈춘 적이 없고 5분마다 성실히 돌면서 아무것도 못 했다. 이 루프가 그 나머지 절반이다.',
  },
  {
    name: '대시보드 R2 바인딩 프로브가 종료코드에 안 실린다',
    file: 'scripts/check-live-contracts.mjs',
    find: 'process.exit(failures.length || robots || r2 ? 1 : 0)',
    replace: 'process.exit(failures.length || robots ? 1 : 0)',
    test: 'src/tests/unit/cron-bindings.test.ts',
    why:
      'Pages 바인딩은 대시보드에만 있어 레포 가드가 못 본다. 유일한 창이 이 프로브인데, 결과가 ' +
      '종료코드에 안 실리면 워크플로가 초록으로 끝나 아무에게도 안 닿는다(만들어 놓고 안 부르는 것과 같다).',
  },
  {
    name: 'cron 이 쓰는 R2 바인딩이 wrangler.toml 에서 다시 주석 처리된다',
    file: 'wrangler.toml',
    find: '[[r2_buckets]]\nbinding = "MEDIA_BUCKET"',
    replace: '# [[r2_buckets]]\n# binding = "MEDIA_BUCKET"',
    test: 'src/tests/unit/cron-bindings.test.ts',
    why:
      '2026-08-31 실측: 이 줄이 주석이라 이미지 이관 cron 이 넉 달간 한 건도 못 옮겼다. 큐 338건이 ' +
      '전부 시도조차 안 된 채였고 하트비트는 ok:true 였다. cron 은 Pages 대시보드가 아니라 이 파일로 ' +
      '바인딩을 받으므로, 주석으로 되돌아가면 같은 침묵이 그대로 재발한다.',
  },
  {
    name: '바인딩이 없어 못 돈 것을 "할 일 없었음" 과 구분하지 않는다',
    file: 'src/worker/cron/demo-image-rehost.ts',
    find: "return { ...result, skipped: 'NO_MEDIA_BUCKET' }",
    replace: 'return result',
    test: 'src/tests/unit/cron-bindings.test.ts',
    why:
      '사고를 넉 달간 못 본 진짜 이유. 전부 0 으로 반환하면 하트비트에서 정상 회차와 글자 하나 ' +
      '다르지 않다 — 못 한 것과 안 해도 됐던 것이 같은 모양으로 찍힌다.',
  },
  {
    name: '이용권 지갑에 교환권 링크가 다시 들어온다',
    file: 'src/pages/MyGifticonsPage.tsx',
    find: "        onBack={() => navigate('/vouchers')}",
    replace: "        onBack={() => navigate('/my-vouchers')}",
    test: 'src/tests/unit/voucher-wallet-split.test.ts',
    why:
      '두 지갑을 나눈 뒤 남는 위험은 "다시 섞이는 것"이다 — 교환권 보관함의 뒤로가기가 이용권 지갑을 ' +
      '가리키면 두 축이 한 흐름으로 이어져 버린다. 대표가 "교환권은 교환권 페이지에만" 이라고 못 박은 그 경계다.',
  },
  {
    name: '교환권 페이지에서 보관함으로 가는 길이 사라진다',
    file: 'src/pages/vouchers/VouchersTopBar.tsx',
    find: '<VoucherHeaderActions />',
    replace: '',
    test: 'src/tests/unit/voucher-wallet-split.test.ts',
    why:
      '산 자리(교환권 카탈로그)에서 보관함으로 가는 유일한 모바일 진입점이다. 사라져도 화면은 멀쩡하고 ' +
      '"내가 산 교환권을 못 찾는" 상태만 남는다 — 이 분리 이전의 문제로 그대로 되돌아간다.',
  },
  {
    name: '지갑이 다크 모드에서 흰 배경 + 흰 글자가 된다',
    file: 'src/components/wallet/WalletAtoms.tsx',
    // 🔀 2026-09-15: 표면 토큰 채택으로 `bg-[#F8F7FC] dark:bg-[#11141C]` → `bg-warm`(같은 값).
    find: 'bg-warm text-gray-900 dark:text-white',
    replace: 'bg-[#F8F7FC] text-gray-900',
    test: 'src/tests/unit/voucher-wallet-split.test.ts',
    why:
      '2026-08-31 시안 캡처에서 실측으로 잡은 결함이다 — 래퍼가 배경을 인라인/라이트 고정으로 칠하는데 ' +
      '내용은 dark: variant 를 갖고 있어 다크 모드에서 제목과 섹션 라벨이 통째로 사라졌다. ' +
      '인라인·라이트 고정은 클래스 기반 테마 가드의 사각지대라 이 테스트가 유일한 방어선이다.',
  },
  {
    name: '이용권 지갑이 교환권을 다시 섞어 보여준다',
    file: 'src/pages/MyVouchersPage.tsx',
    find: 'vouchers.filter(isStoreVoucher)',
    replace: 'vouchers',
    test: 'src/tests/unit/voucher-wallet-split.test.ts',
    why:
      '2026-08-31 에 지갑을 둘로 나눈 이유가 바로 이 섞임이다(교환권을 샀는데 이용권 탭에서 찾아야 했다). ' +
      '필터가 빠져도 화면은 멀쩡히 그려지고 목록만 다시 섞인다 — 에러가 없어 안 보인다.',
  },
  {
    name: '교환권 보관함이 이용권을 담는다(판정 반전)',
    file: 'src/pages/MyGifticonsPage.tsx',
    find: '.filter(isGifticonVoucher)',
    replace: '.filter(isStoreVoucher)',
    test: 'src/tests/unit/voucher-wallet-split.test.ts',
    why:
      '두 보관함이 같은 배열을 각자 거르므로 판정이 한쪽만 뒤집혀도 "내 교환권"에 매장 이용권이 뜬다. ' +
      '두 페이지가 서로의 것을 담으면 분리 자체가 무의미해진다.',
  },
  {
    name: '교환권을 사고 나면 옛 이용권 지갑으로 떨어진다',
    file: 'src/shared/product-flow.ts',
    find: "    successPath: '/my-gifticons',",
    replace: "    successPath: '/my-vouchers',",
    test: 'src/tests/unit/voucher-wallet-split.test.ts',
    why:
      '결제 직후 도착지가 옛 지갑이면 방금 산 교환권이 없는 화면을 보게 된다 — "결제됐는데 아무것도 없다" ' +
      '클래스. 결제는 성공했으므로 로그·에러 어디에도 흔적이 없다.',
  },
  {
    name: '🔓 원장 CHECK 제거가 타입을 뭉갠다 (18행의 종류가 전부 charge 로)',
    file: 'src/worker/utils/point-ledger-unlock.ts',
    find: "    await DB.prepare(`UPDATE point_transactions SET type = COALESCE(_type_bak, 'charge')`).run()",
    replace: '    // 복원 생략',
    test: 'src/tests/unit/point-ledger-unlock.test.ts',
    why:
      '컬럼을 갈아끼우는 절차라 복원 한 줄이 빠지면 **원장의 종류가 통째로 사라진다**. ' +
      '되돌릴 수 없는 DDL 이고, 그래서 코드가 전후를 스스로 대조하게 만들었다.',
  },
  {
    name: '🔢 판별식이 다시 `IS NOT NULL` 로 (모던 행의 적립이 통째로 사라진다)',
    file: 'src/worker/utils/ledger-integrity-checks.ts',
    find: '  WHEN COALESCE(pt.points_amount, 0) != 0 THEN',
    replace: '  WHEN pt.points_amount IS NOT NULL THEN',
    test: 'src/tests/unit/point-ledger-unlock.test.ts',
    why:
      '라이브 컬럼은 `points_amount INTEGER NOT NULL DEFAULT 0` 이다. 모던 행은 NULL 이 아니라 **0** 이라, ' +
      '`IS NOT NULL` 로 가르면 전부 레거시로 몰려 0 으로 집계된다 — 원장 쓰기가 되살아나는 순간 전 유저가 불일치가 된다.',
  },
  {
    name: '🩹 잔액 수리 도구의 dry-run 이 사라진다 (보기만 하려다 돈이 움직인다)',
    file: 'src/worker/utils/points-reconcile.ts',
    find: '  if (!apply) return { found, results, applied: false }',
    replace: '  if (false) return { found, results, applied: false }',
    test: 'src/tests/unit/points-reconcile.test.ts',
    why:
      '이 도구는 사람이 **무엇을 쓸지 먼저 눈으로 보고** 누르는 것이 전제다. dry-run 이 없어지면 ' +
      '조회 한 번이 곧 잔액 변경이 된다.',
  },
  {
    name: '🩹 고아 병합의 멱등(원장 dedup)이 사라진다 (재실행 = 이중적립)',
    file: 'src/worker/utils/points-reconcile.ts',
    find: 'if (amount > 0 && !dup) {',
    replace: 'if (amount > 0) {',
    test: 'src/tests/unit/points-reconcile.test.ts',
    why:
      '병합은 재시도·부분실패로 두 번 돌 수 있다. 원장 dedup 이 유일한 이중적립 방어다 ' +
      '(CLAUDE.md 머니 룰 3 — 멱등은 조회가 아니라 기록으로).',
  },
  {
    name: '🩹 정합 보정이 잔액까지 바꾼다 (감사 기록이어야 하는데 지급이 된다)',
    file: 'src/worker/utils/points-reconcile.ts',
    find: "  const { recordPointTransaction } = await import('./point-ledger')",
    replace: "  const { adjustUserPoints: recordPointTransaction } = await import('./point-ledger')",
    test: 'src/tests/unit/points-reconcile.test.ts',
    why:
      '보정행은 *출처 불명* 을 원장에 적는 **기록**이지 지급이 아니다. 잔액을 함께 움직이면 ' +
      '설명하려던 금액을 두 배로 만든다.',
  },
  {
    name: '⏰ 만회가 아무 기록도 안 남긴다 (돌았는지 아무도 모른다)',
    file: 'src/worker/scheduled.ts',
    // ⚠️ 주입은 **줄을 통째로 지운다.** 처음엔 호출을 죽은 화살표로 감쌌는데, 소스에 문자열이
    //   그대로 남아 판정(문자열 검사)이 통과했다 — 주입이 아무것도 안 한 셈이라 초록이 떴다.
    find: "    ctx.waitUntil(recordCronBeat(env, '__catchup', true, 0, cron, summarizeCatchup(catchup), expectedMaxAgeMinutes('55 * * * *') ?? undefined)); // cron-heartbeat-ok: 작업이 아니라 하트비트 **자체**다(__tick 과 동일 이유)",
    replace: "    // 기록 생략",
    test: 'src/tests/unit/cron-catchup.test.ts',
    why:
      '만회는 정상인 날 아무 흔적도 안 남긴다. 이 한 줄이 빠지면 "돌았는데 할 일이 없었다"와 ' +
      '"아예 안 돌았다"가 구분되지 않는다 — 이 기능이 고치려는 병을 이 기능 자신이 앓게 된다.',
  },
  {
    name: '⏰ 건너뛴 수를 안 센다 (요약이 늘 0 이라 관측이 무의미해진다)',
    file: 'src/worker/cron-catchup.ts',
    find: '  if (ranThisPeriod(state.lastRun.get(name), start)) { state.skipped += 1; return false }',
    replace: '  if (ranThisPeriod(state.lastRun.get(name), start)) return false',
    test: 'src/tests/unit/cron-catchup.test.ts',
    why:
      'skipped 가 0 으로 굳으면 만회 회차 기록이 `started=0 skipped=0` 뿐이라 ' +
      '**정상 회차와 아무 일도 안 한 회차가 같은 모양**이 된다.',
  },
  {
    name: '⏰ 만회가 정시 틱에서도 켜진다 (일간 작업이 5분마다 돈다)',
    file: 'src/worker/cron-catchup.ts',
    find: '  if (tick.getUTCMinutes() !== CATCHUP_MINUTE) return null',
    replace: '  if (false) return null',
    test: 'src/tests/unit/cron-catchup.test.ts',
    why:
      '만회는 :55 틱 전용이다. 이 한 줄이 없으면 정산·원장·교환권 배치가 **5분마다** 돌고, ' +
      '그게 곧 서브리퀘스트 예산을 말려 원래 고치려던 굶주림을 되살린다.',
  },
  {
    name: '⏰ 하트비트를 못 읽어도 만회한다 (이미 끝난 정산을 다시 돌린다)',
    file: 'src/worker/cron-catchup.ts',
    find: '  if (!lastRun) return null // 읽기 실패 = 만회 안 함(fail-closed)',
    replace: '  if (!lastRun) return { lastRun: new Map(), started: 0 }',
    test: 'src/tests/unit/cron-catchup.test.ts',
    why:
      '빈 맵은 "아무도 안 돌았다"로 읽힌다. D1 조회가 한 번 실패한 것뿐인데 그날 돈 작업 전부를 ' +
      '재실행하게 된다 — 모르는 상태에서 머니 배치를 다시 돌리느니 쉬는 게 낫다.',
  },
  {
    name: '⏰ 이번 주기에 이미 돈 작업을 또 돌린다 (일간 배치 이중 실행)',
    file: 'src/worker/cron-catchup.ts',
    find: '  if (ranThisPeriod(state.lastRun.get(name), start)) { state.skipped += 1; return false }',
    replace: '  if (false) return false',
    test: 'src/tests/unit/cron-catchup.test.ts',
    why:
      '만회 틱은 시간당 온다. 이 검사가 없으면 정상인 날에도 일간 정산이 **하루 다섯 번** 돈다 ' +
      '(그리고 그게 만회의 비용을 0 으로 만드는 유일한 장치다).',
  },
  {
    name: '⏰ 만회 한 틱의 시작 한도가 사라진다 (만회가 예산을 다시 말린다)',
    file: 'src/worker/cron-catchup.ts',
    find: '  if (state.started >= CATCHUP_MAX_JOBS) { state.deferred += 1; return false }',
    replace: '  if (false) return false',
    test: 'src/tests/unit/cron-catchup.test.ts',
    why:
      '밀린 작업이 20개면 한 인보케이션이 전부 시작하고 서브리퀘스트가 마른다 — 고치려던 병을 ' +
      '만회가 그대로 재현한다. 시간당 기회가 24번이라 나눠 돌면 된다.',
  },
  {
    name: '⏰ 주기 경계가 사라진다 (어제 것을 오늘 새벽에 끌어와 돌린다)',
    file: 'src/worker/cron-catchup.ts',
    find: '  return nowMs >= start ? start : null',
    replace: '  return start',
    test: 'src/tests/unit/cron-catchup.test.ts',
    why:
      '슬롯 시각 전에도 주기가 열리면 자정~18시 사이 만회 틱이 **오늘 아직 오지도 않은** 18시 ' +
      '배치를 돌린다. 만회의 범위는 그날 안으로 닫혀 있어야 추론이 된다.',
  },
  {
    name: '🖱️ 정비 화면의 확인 창이 사라진다 (검사하려다 실행된다)',
    file: 'src/pages/admin-system-monitoring/PointsRepairTab.tsx',
    find: "        confirmText: '제거한다', danger: true,",
    replace: "        confirmText: '제거한다',",
    test: 'src/tests/unit/points-repair-ui.test.ts',
    why:
      '서버가 dry-run 기본이어도 **화면이 곧장 실행을 보내면** 그 방어는 무의미하다. ' +
      '되돌릴 수 없는 DDL 이라 확인 창이 마지막 관문이다.',
  },
  {
    name: '🖱️ 실행 버튼이 검사 없이도 뜬다 (무엇이 바뀔지 모르고 누른다)',
    file: 'src/pages/admin-system-monitoring/PointsRepairTab.tsx',
    find: '{unlock?.had_check && !unlock.applied && <B on={() => runUnlock(true)}',
    replace: '{<B on={() => runUnlock(true)}',
    test: 'src/tests/unit/points-repair-ui.test.ts',
    why:
      '이 화면의 전제는 "먼저 보고 누른다" 다. 검사 결과 없이 실행 버튼이 열리면 ' +
      '제약이 없는 DB 에도 DDL 을 돌리게 된다.',
  },
  {
    name: '💸 원장 정합 검사가 다시 amount 를 우선한다 (충전=원화·차감=양수 → 숫자가 거짓)',
    file: 'src/worker/utils/ledger-integrity-checks.ts',
    // 2026-08-31: 판별식이 `IS NOT NULL` → `COALESCE(...) != 0` 로 바뀌어 이 find 도 따라 옮겼다
    //   (가드가 "낡은 지도"로 잡아 줬다 — 이 검사가 존재하는 이유가 정확히 이것이다).
    find: '  WHEN COALESCE(pt.points_amount, 0) != 0 THEN',
    replace: '  WHEN COALESCE(pt.amount, 0) != 0 THEN pt.amount\n  WHEN FALSE THEN',
    test: 'src/tests/unit/ledger-balance-mismatch.test.ts',
    why:
      '레거시 행은 `amount` 가 충전이면 **원화**(10,000 vs 딜 8,500)이고 차감도 양수다. ' +
      '그걸 부호 있는 딜 델타로 읽으면 매일 뜨는 원장 알림의 숫자가 통째로 거짓이 된다 ' +
      '(2026-08-31 실측: 유저 3 이 −82,480 으로 나왔는데 계산 오류였다).',
  },
  {
    name: '💸 레거시 차감(donate)의 부호가 사라진다 (빼야 할 것을 더한다)',
    file: 'src/worker/utils/ledger-integrity-checks.ts',
    find: 'CASE WHEN pt.type IN ${LEGACY_SPEND_TYPES} THEN -pt.points_amount ELSE pt.points_amount END',
    replace: 'pt.points_amount',
    test: 'src/tests/unit/ledger-balance-mismatch.test.ts',
    why:
      '후원·공구 사용은 잔액을 깎는데 레거시 규약에서는 **양수로 저장**된다. 부호를 안 붙이면 ' +
      '차감이 적립으로 집계돼 멀쩡한 유저가 불일치로 잡힌다.',
  },
  {
    name: '영입 2% 게이트가 credit 쪽에서 빠진다(중개 매장에 지급)',
    file: 'src/worker/utils/influencer-store-intro-commission.ts',
    find: '    if (!(await isDirectChannelStore(DB, Number(order.seller_id)))) return\n',
    replace: '',
    test: 'src/tests/unit/store-intro-direct-only.test.ts',
    why:
      '중개(5%) 매장에 영입 2% 를 얹으면 5% − PG준비금 2.75% − 2% = +0.25% 로 사실상 0 이고, ' +
      '커미션이 하나만 더 겹치면 적자다. 게이트가 빠져도 에러는 안 나고 돈만 나간다.',
  },
  {
    name: '영입 2% 게이트가 compute 쪽에서만 빠진다(예산이 새는 쪽으로 샌다)',
    file: 'src/worker/utils/influencer-store-intro-commission.ts',
    find: '    if (!(await isDirectChannelStore(DB, Number(order.seller_id)))) return 0\n',
    replace: '',
    test: 'src/tests/unit/store-intro-direct-only.test.ts',
    why:
      'compute 와 credit 이 갈리면 예산 아비터가 요청액을 잡아 두고 적립은 0 이 된다. ' +
      '한쪽만 고치기 쉬운 자리라 두 방향을 따로 심는다.',
  },
  {
    name: '미지정 매장을 direct 로 간주한다(관대 방향 폴백)',
    file: 'src/worker/utils/influencer-store-intro-commission.ts',
    find: "    return meta?.store_channel === 'direct'",
    replace: "    return meta?.store_channel !== 'brokered'",
    test: 'src/tests/unit/store-intro-direct-only.test.ts',
    why:
      '2026-08-31 대표 확정은 "미지정 = 미지급" 이다. 미지급은 채널을 채우고 소급 판단할 수 있지만 ' +
      '과지급은 못 되돌린다. 실측상 매장 대부분이 미지정이라 이 폴백 하나로 전부가 지급 대상이 된다.',
  },
  {
    name: '평면 그라디언트가 다시 들어온다(단색인데 그라디언트인 척)',
    //   🔁 2026-09-29 세 번째(안 C): `TeamPointsCard` 자체가 사라졌다 — 딜 잔액이 상단 숫자 한 줄로
    //      옮겨갔다. 불변식(평면 그라디언트 탐지)은 그대로라 그 줄의 컨테이너로 옮긴다.
    file: 'src/pages/user-profile/MyStats.tsx',
    // 🔁 2026-09-28 재조준: 앵커였던 검정 슬래브(`bg-ink …`)가 사라졌다 — 마이 잔액이 교환권 탭과
    //   **같은 흰 카드 부품**을 쓰게 됐기 때문이다. 지키려는 불변식(평면 그라디언트 탐지)은 그대로라
    //   같은 파일에 남아 있는 줄로 옮긴다.
    //   🔁 같은 날 두 번째: 그 줄의 `py-3` 도 사라졌다(딜 잔액에 그룹 라벨이 붙으면서 바깥 여백을
    //      라벨이 가져갔다). 파일 안에서 **가장 안 흔들리는 줄**(부품 호출)로 다시 옮긴다.
    //   🔁 2026-10-11 네 번째(안 5): 띠 모드가 생겨 그 줄이 템플릿 리터럴이 됐다. 같은 자리로 옮긴다.
    find: '    <div className={`flex items-start divide-x divide-rule',
    replace: '    <div className="bg-gradient-to-r from-gray-800 to-gray-800" />\n    <div className={`flex items-start divide-x divide-rule',
    test: 'src/tests/unit/button-system.test.ts',
    why:
      'from/to 가 같은 색이면 브라우저는 그라디언트를 계산하는데 화면엔 단색이 나온다. ' +
      '2026-06-19 흑백 리매핑에서 85곳이 이렇게 붕괴해 있었고 아무도 몰랐다 — 에러가 없다.',
  },
  {
    name: '아이콘 굵기 규칙이 전면으로 번져 명시값을 덮어쓴다',
    file: 'src/index.css',
    find: "  svg.lucide[stroke-width='2'] { stroke-width: 1.75; }",
    replace: '  svg.lucide { stroke-width: 1.75; }',
    test: 'src/tests/unit/button-system.test.ts',
    why:
      '속성 필터를 빼면 개발자가 일부러 정한 획 굵기 155곳(강조 3 · 섬세 1.5 등)을 ' +
      '통째로 덮어써 의도를 지운다. 화면은 그럴듯해 보이고 에러도 안 나서 안 보인다.',
  },
  {
    name: '버튼 테두리가 축약형 border:0 으로 조용히 사라진다',
    file: 'src/index.css',
    find: '    border-width: 0;\n    cursor: pointer;',
    replace: '    border: 0;\n    cursor: pointer;',
    test: 'src/tests/unit/button-system.test.ts',
    why:
      '축약형 `border: 0` 은 border-style 까지 none 으로 리셋해 Tailwind preflight 의 ' +
      '`border-style: solid` 를 지운다 → `border border-gray-200` 을 붙인 테두리 버튼이 ' +
      'width 만 1px 이고 style 은 none 이라 **선이 안 보인다**. 에러가 없어 안 보인다.',
  },
  {
    name: '모서리 위계가 무너져 lg 와 xl 이 같은 값이 된다',
    file: 'tailwind.config.js',
    find: "        xl: '0.875rem',",
    replace: "        xl: '0.625rem',",
    test: 'src/tests/unit/radius-scale.test.ts',
    why:
      'xl 이 lg 와 같은 값으로 드리프트하면 `rounded-lg`(2,217곳)와 `rounded-xl`(1,499곳)이 ' +
      '완전히 겹친다 — 칩도 버튼도 카드도 같은 곡률이 되어 화면이 평평해진다(실제로 그랬다). ' +
      '**에러가 나지 않고 빌드도 초록불**이라, 가드가 없으면 다음 세션이 조용히 되돌린다.',
  },
  {
    name: '유어샵 라이트에서 바탕과 카드가 다시 같은 흰색이 된다',
    file: 'src/pages/seller-public/theme.ts',
    find: "bg: 'bg-warm', card: 'bg-white'",
    replace: "bg: 'bg-white', card: 'bg-white'",
    test: 'src/tests/unit/surface-token-separation.test.ts',
    why:
      '바탕과 카드가 같은 색이면 카드를 구분할 방법이 1px 실선뿐이라 화면 전체가 테두리에 ' +
      '의존하게 된다. 대표가 "테두리가 정말 AI스럽다"고 지적한 것의 근본 원인이고, ' +
      '다크는 멀쩡했기 때문에 **라이트만 깨진 채 아무도 몰랐다.**',  },
  {
    name: '유어샵 핀 딜 매칭이 무음으로 항상 실패한다',
    file: 'src/worker/routes/curator.routes.ts',
    // 2026-09-16: 파일 크기 래칫 때문에 `p.seller_id` 줄에 deal_only 를 접어 넣었다.
    //   의도는 그대로 — SELECT 에서 **seller_id 만** 뺀다(deal_only 는 남긴다).
    find: '                p.seller_id, COALESCE(p.deal_only, 0) AS deal_only,',
    replace: '                COALESCE(p.deal_only, 0) AS deal_only,',
    test: 'src/tests/unit/urshop-earn-ladder.test.ts',
    why:
      '핀↔딜 매칭 키가 SELECT 목록에서 빠지면 `deal_pct` 가 전부 null 이 되어 "내 계약 매장" ' +
      '섹션이 영원히 비고, 소개자는 계약이 있는데도 없는 화면을 본다. 에러가 없어 안 보인다.',
  },
  {
    name: '소개자 검색 모수가 가입자 전원으로 넓어진다',
    file: 'src/features/group-buy/api/marketing/discovery.ts',
    find: "      '(pin.n > 0 OR COALESCE(p.is_open, 0) = 1)',\n",
    replace: '',
    test: 'src/tests/unit/urshop-earn-ladder.test.ts',
    why:
      '핸들은 가입 시 자동 발급된다 — 활동 조건이 빠지면 **가입자 전원이 사업자에게 노출**된다. ' +
      '모수가 커져 보이므로 개선처럼 보이는 것이 이 회귀의 위험한 점이다.',
  },
  {
    name: '유어샵 담은 핀에서 소개비 귀속이 조용히 사라진다',
    file: 'src/pages/seller-public/CuratorPinsSection.tsx',
    find: '              to={`/u/${handle}/p/${pin.product_id}`}\n',
    replace: '',
    test: 'src/tests/unit/urshop-card-unify.test.ts',
    why:
      '담은 핀은 `/u/{handle}/p/{id}` 로 가야 클릭이 기록되고 `?aff=` 귀속이 붙는다. 카드가 목적지를 ' +
      '스스로 정하므로 이 prop 을 빠뜨리면 **화면은 똑같은데 소개비 귀속만 사라진다** — 에러가 없어 ' +
      '아무도 모르고, 소개자는 팔고도 0원을 받는다(2026-08-27 카드 통일 중 실제로 날 뻔했다).',
  },
  {
    name: '유어샵 카드가 다시 옛 세대로 갈린다',
    file: 'src/pages/seller-public/VouchersTab.tsx',
    find: '<GroupBuyFeedCard key={p.id}',
    replace: '<BrowseProductCard key={p.id}',
    test: 'src/tests/unit/urshop-card-unify.test.ts',
    why:
      '2026-08-19 에 카드를 한 벌로 합칠 때 홈만 갈아 끼우고 유어샵이 빠져 두 세대가 공존했다. ' +
      '각각은 멀쩡해 보여 나란히 놓고 봐야만 드러난다 — 대표가 화면을 보고 신고했다.',
  },
  {
    name: '대행사 계정에 유어애즈 인플루언서 DB 가 다시 열린다',
    file: 'src/worker/utils/ads-db-access.ts',
    find: "  if (ch?.value === 'brokered') return { allowed: false, code: 'ADS_DB_AGENCY_BLOCKED', error: AGENCY_MSG }",
    replace: '',
    test: 'src/tests/unit/ads-db-access.test.ts',
    why:
      '`ad_influencer_leads` 는 몇 달을 들여 모은 자산이고 값은 명단이 아니라 큐레이션에 있다. ' +
      '중개(관리 대행)로 등록한 계정에 열리면 우리 상품을 그대로 내주는 것이고, 한 번 복사되면 ' +
      '되돌릴 방법이 없다(2026-08-27 대표 지시). 연락처를 가려도 handle 하나로 다 찾는다.',
  },
  {
    name: '등록 유형이 없는 레거시 매장까지 통째로 막힌다',
    file: 'src/worker/utils/ads-db-access.ts',
    find: "  return { allowed: true, reason: ch?.value === 'direct' ? 'direct' : 'unclassified' }",
    replace: "  return ch?.value === 'direct' ? { allowed: true, reason: 'direct' } : { allowed: false, code: 'ADS_DB_AGENCY_BLOCKED', error: AGENCY_MSG }",
    test: 'src/tests/unit/ads-db-access.test.ts',
    why:
      '수수료 계산은 미지정을 brokered 로 폴백하는데, 그 폴백을 열람 판정까지 끌고 오면 등록 유형이 ' +
      '생기기 전에 만들어진 매장 10곳이 전부 막힌다. 대표 지시는 "대행사로 가입하면"이지 ' +
      '"분류가 없으면"이 아니다 — 반대 방향의 오작동이라 조용히 지나가기 쉽다.',
  },
  {
    name: '탐색 엔드포인트가 게이트를 부르지 않는다(판정만 맞고 문은 열림)',
    file: 'src/features/seller/api/seller-influencers.routes.ts',
    find: '    const denied = await gateAdsDb(c as Ctx, { quota: true })\n    if (denied) return denied\n',
    replace: '',
    test: 'src/tests/unit/ads-db-access.test.ts',
    why:
      '순수함수가 아무리 맞아도 라우트가 안 부르면 DB 는 그대로 열려 있다. 이 레포에서 반복된 ' +
      '"가드는 있는데 안 돎" 클래스라 판정이 아니라 **호출**을 검사한다.',
  },
  {
    name: '홈 카드가 다시 두 벌로 갈린다(피드만 대표색 카드)',
    file: 'src/pages/main-home/GroupBuyFeedCard.tsx',
    // 2026-09-03: 루트에 `className` prop 이 붙으면서 리터럴이 템플릿이 됐다.
    //   대표색 카드로 되돌리는 주입은 이제 **사진 자리 플레이스홀더 색을 카드 배경으로 끌어올리는 것**으로 표현한다.
    find: '      className={`block group active:scale-[0.98] flex flex-col ${className}`}',
    replace: '      className={`block group active:scale-[0.98] flex flex-col ${className}`} style={{ backgroundColor: cardColor || undefined }}',
    test: 'src/tests/unit/home-card-unify.test.ts',
    why:
      '섹션은 흰 카드, 피드는 모바일에서 대표색 그라데이션 카드였다 — 같은 화면 위아래에 다른 ' +
      '카드가 놓여 한 서비스로 안 보였다(2026-08-27 대표 "첫번째 형태로 통일"). 각각은 멀쩡해 ' +
      '보여서 나란히 놓고 봐야만 드러난다.',
  },
  {
    name: '모바일 홈에서 섹션 더보기가 다시 죽는다',
    file: 'src/pages/mobile-home/MobileHomePage.tsx',
    find: '  useHomeQuerySync({ setCategory, setSort, gridHeaderRef })',
    replace: '',
    test: 'src/tests/unit/home-card-unify.test.ts',
    why:
      "섹션 '더보기'는 `/?sort=popular` 같은 쿼리 전용 이동이라, 홈이 쿼리를 읽지 않으면 눌러도 " +
      '**아무 일도 안 일어난다**(에러도 없어 고장으로 안 보인다). 이 동기화가 PC 홈에만 있어 ' +
      '폰에서만 죽어 있었다 — 대표가 실제로 신고했다.',
  },
  {
    name: '카드 사진 스와이프가 상세 페이지 이동으로 샌다',
    file: 'src/components/deal/DealCardMedia.tsx',
    find: '      onClickCapture={onClickCaptureMedia}',
    replace: '',
    test: 'src/tests/unit/home-card-unify.test.ts',
    why:
      '카드는 `<Link>` 안이다. 스와이프 뒤 이어지는 클릭을 취소하지 않으면 사진을 넘기려던 손짓이 ' +
      '**상세 페이지 이동**이 된다 — 사진은 한 장 넘어가고 화면도 바뀌어 버린다.',
  },
  {
    name: '홈 카드가 다시 표시폭의 2~3배 사진을 받는다(모바일 첫 화면이 느려짐)',
    file: 'src/pages/main-home/GroupBuyFeedCard.tsx',
    find: '        width={imgWidth}',
    replace: '        width={pc ? 400 : 300}',
    test: 'src/tests/unit/home-card-image-width.test.ts',
    why:
      '`pc` 는 카드 **룩** 플래그인데 이미지 해상도까지 겸하고 있었고, HomeSections 가 룩을 위해 ' +
      '`pc` 를 하드코딩으로 넘겨 모바일·태블릿도 PC용 큰 사진을 받았다(실측 필요폭의 2.3배, ' +
      '모바일 카드 하나가 259KB). 화면은 멀쩡해 보여서 **느리다는 체감으로만** 드러난다.',
  },
  {
    name: '태블릿 홈이 다시 옛 디자인이 된다(헤더는 md, 본문은 lg 로 갈림)',
    file: 'src/shared/route-surface.ts',
    find: "export const HOME_DESKTOP_QUERY = '(min-width: 768px)'",
    replace: "export const HOME_DESKTOP_QUERY = '(min-width: 1024px)'",
    test: 'src/tests/unit/home-tablet-breakpoint.test.ts',
    why:
      '상단 헤더는 `hidden md:block`(768) 인데 이 분기가 lg(1024) 면 **768~1023 구간만 헤더는 새 ' +
      '디자인, 본문은 옛 디자인**이 된다. 아이패드 세로(810)에서 차콜 색면도 히어로도 없이 흰 배경이 ' +
      '나오던 실제 신고(2026-08-24). 두 값은 한 화면의 위아래를 나누는 같은 선이다.',
  },
  {
    name: '태블릿 홈에서 전역 헤더가 통째로 사라진다',
    file: 'src/components/main/DesktopTopNav.tsx',
    find: "const LEGACY_OWN_HEADER = ['/vouchers', '/stays', '/group-buy', '/map']",
    replace: "const LEGACY_OWN_HEADER = ['/', '/vouchers', '/stays', '/group-buy', '/map']",
    test: 'src/tests/unit/home-tablet-breakpoint.test.ts',
    why:
      '홈이 이 목록에 있으면 <lg 에서 `return null` 한다 — 예전엔 홈이 자체 헤더를 가져 맞는 규칙 ' +
      '이었지만, md~lg 홈이 `PcHomePage`(자체 헤더 없음)로 바뀐 뒤로는 **태블릿에 헤더가 하나도 안 ' +
      '남는다.** 분기 변경 직후 실제로 그 회귀를 냈고 이 가드로 잡았다.',
  },
  {
    name: '상세 빵부스러기가 죽은 링크를 가리킨다',
    file: 'src/components/deal/DetailBreadcrumb.tsx',
    find: "    { label: '숙소', to: '/stays' },",
    replace: "    { label: '숙소', to: '/meal-vouchers' },",
    test: 'src/tests/unit/detail-breadcrumb.test.ts',
    why:
      '빵부스러기의 값은 **길이라는 것**에 있다. 목적지가 없으면 장식이고, 이 레포는 이미 그걸로 ' +
      '데였다 — `/stays` 카테고리 칩이 죽은 링크여서 2026-07-20 에 고쳤고 `/meal-vouchers` 는 ' +
      '구조적으로 영구 0건이라 별칭으로 접었다. 링크는 App.tsx 라우트와 대조해야 한다.',
  },
  {
    name: '상세 제목이 다시 번역투가 된다(무엇을 기대하세요?)',
    // 🔄 2026-09-15: 제목이 옮겨졌다. '딜 안내'(하드코딩 3줄) 블록이 사라지고 그 자리에
    //   실제 스펙표 `UsageGuide`(제목 '이용 안내')가 올라왔다 — 앵커를 그 파일로 옮긴다.
    file: 'src/pages/group-buy/UsageGuide.tsx',
    // 🌐 2026-11-02: 제목이 번역 함수로 들어갔다(외국인 손님 영어화) — 앵커를 한국어 기본값으로 옮긴다.
    find: "defaultValue: '이용 안내' })}</h2>",
    replace: "defaultValue: '무엇을 기대하세요?' })}</h2>",
    test: 'src/tests/unit/detail-page-plainness.test.ts',
    why:
      'What to expect 를 그대로 옮긴 제목이었다. 한국 커머스에선 아무도 그렇게 안 쓰고, ' +
      '대표가 "AI 티 안나는 디자인으로" 라고 지적한 그 티의 대표 사례다(2026-08-30).',
  },
  {
    name: '숙소 시설이 다시 3분할 카드가 된다',
    file: 'src/pages/StayDetailPage.tsx',
    find: '<AmenityGrid items=',
    replace: '<div className="grid grid-cols-3 sm:grid-cols-4" /><AmenityGrid items=',
    test: 'src/tests/unit/detail-page-plainness.test.ts',
    why:
      '"무료 주차" 세 글자마다 테두리 하나를 두르던 3분할 카드. 모든 블록이 같은 무게의 ' +
      '흰 카드가 되면 위계가 사라지고 화면이 자동 생성된 것처럼 읽힌다.',
  },
  {
    name: '홈 색면이 다시 리터럴 hex 로 흩어진다(페이지와 히어로가 갈림)',
    file: 'src/pages/pc-home/PcHomePage.tsx',
    find: '<div className="bg-[var(--home-field)] min-h-[100dvh]">',
    replace: '<div className="bg-[#16181C] min-h-[100dvh]">',
    test: 'src/tests/unit/home-color-field.test.ts',
    why:
      '색면은 페이지 전체와 히어로 두 군데서 그려진다. 두 값이 다르면 **이음매가 그대로 보이는데** ' +
      '한쪽만 고쳐도 빌드는 통과하고 테스트도 없으면 조용히 어긋난다. 2026-08-23 차콜 전환 때 ' +
      '토큰 하나로 묶었다.',
  },
  {
    name: '어드민 배너 안내가 다시 손으로 적은 규격 문장이 된다',
    file: 'src/pages/AdminBannersPage.tsx',
    find: 'const spec = BANNER_SLOT_SPECS[formData.banner_slot as BannerSlot]',
    replace: 'const spec = { recommendedWidth: 1600, recommendedHeight: 500, renderedNote: \'\', notes: [] } as never',
    test: 'src/tests/unit/banner-slot-specs.test.ts',
    why:
      '2026-08-19 히어로 개편 때 안내만 옛 값으로 남아 "1600×500 / 500KB / dots / 그라디언트 4종" 이 ' +
      '전부 사실과 달랐다. 틀린 안내는 사진 올리는 사람을 헛수고시키고 **코드 리뷰로는 안 걸린다**.',
  },
  {
    name: '🏢 업체 판정이 리드 판정보다 뒤로 밀린다(업체가 새 DB로 안 가고 옛 DB로 샌다)',
    file: 'src/shared/ads/leads-db.ts',
    find: "    (touchesAdsCompanyTable(sql) ? 'company' : touchesAdsLeadsTable(sql) ? 'ads' : 'main')",
    replace: "    (touchesAdsLeadsTable(sql) ? 'ads' : touchesAdsCompanyTable(sql) ? 'company' : 'main')",
    test: 'src/tests/unit/ads-company-db.test.ts',
    why:
      '업체 테이블은 ADS_LEADS_TABLES 에도 들어 있다 — 리드를 먼저 보면 **전부 옛 DB로 샌다.** ' +
      '그런데 화면은 멀쩡히 뜬다(옛 DB에도 아직 데이터가 있으므로). 옛 테이블을 정리한 뒤에야 ' +
      '0건으로 드러나고, 그때는 원인이 이 한 줄이라는 걸 아무도 모른다.',
  },
  {
    name: '🏢 ADS_COMPANY_DB 미바인딩 폴백이 사라진다(배선 선배포에 업체 화면이 통째로 0건)',
    file: 'src/shared/ads/leads-db.ts',
    find: "  const company = companyDb && typeof companyDb.prepare === 'function' ? companyDb : ads",
    replace: '  const company = companyDb as D1Like',
    test: 'src/tests/unit/ads-company-db.test.ts',
    why:
      '바인딩은 대시보드 소관이라 코드보다 늦게 붙을 수 있다. 폴백이 없으면 그 사이 업체 쿼리가 ' +
      '`undefined.prepare` 로 죽는다 — 배포는 초록불인데 업체 수집·화면만 조용히 멎는다.',
  },
  {
    name: '🏢 batch 혼합 판정이 실제 DB가 아니라 이름으로 돌아간다(폴백 창에 수집 레인 정지)',
    file: 'src/shared/ads/leads-db.ts',
    find: '      const targets = new Set(sides.map(dbOf))',
    replace: '      const targets = new Set(sides) as unknown as Set<D1Like>',
    test: 'src/tests/unit/ads-company-db.test.ts',
    why:
      '`ADS_COMPANY_DB` 미바인딩이면 company 와 ads 는 **같은 DB** 다. 그때 이름으로 세면 ' +
      '멀쩡한 batch 가 예외로 죽어 배선 선배포 창에서 수집 레인이 통째로 멈춘다 — 폴백을 둔 의미가 ' +
      '사라진다. CI 가 실제로 이 회귀를 잡았다(2026-08-24, 기존 ads-leads-db 테스트가 빨강).',
  },
  {
    name: '🗄️ 백업이 다시 시간당 1회로 줄어든다(전체 스냅샷 60시간 → 일 1회 불가)',
    file: 'src/worker/scheduled.ts',
    // 📉 2026-09-02: `*/5` 슬롯 배열은 제거됐다(전용 트리거와 중복 — 하루 110만 행). 이제 좌표는 전용 트리거의 분 목록.
    find: "cron === '2,17,32,47 * * * *' ||",
    replace: "cron === '2 * * * *' ||",
    test: 'src/tests/unit/backup-cadence.test.ts',
    why:
      '실측: cron 1회차가 약 12,500행이고 유어애즈 DB 는 약 754,000행이다. 시간당 1회면 **60시간** — ' +
      '"일 1회 백업"이 원리적으로 불가능해지고, 한 벌이 2.5일에 걸쳐 만들어져 **시점이 어긋난 스냅샷**이 ' +
      '된다. 그런데 화면·로그 어디에도 티가 안 난다 — 백업은 여전히 "돌고 있다"고 보이기 때문이다.',
  },
  {
    name: '🕓 분 목록 cron 을 "매시 1회"로 오해석한다(멈춰도 경보가 안 울린다)',
    // 🩸 2026-08-25: 주기 계산이 cron-cadence.ts 로 이사했다 — 좌표를 안 옮기면 '낡은 지도'.
    file: 'src/worker/utils/cron-cadence.ts',
    find: "else if (hour === '*') base = Math.max(1, Math.floor(60 / Math.max(1, (min || '').split(',').length)))",
    replace: "else if (hour === '*') base = 60",
    test: 'src/tests/unit/backup-cadence.test.ts',
    why:
      '`5,20,35,50 * * * *` 는 시간당 4회인데 60분 기준으로 읽으면 기대 간격이 4배 느슨해진다 — ' +
      '15분마다 돌아야 할 작업이 **2시간 멈춰도 조용하다**. 침묵을 잡으려고 만든 장치가 침묵을 봐 준다.',
  },
  {
    name: '예열 cron 이 다시 서브리퀘스트 예산을 넘는다(뒤쪽이 조용히 실패)',
    file: 'src/worker/cron/cache-prewarm.ts',
    find: 'export const DYNAMIC_PREWARM_BUDGET = 12;',
    replace: 'export const DYNAMIC_PREWARM_BUDGET = 40;',
    test: 'src/tests/unit/cache-prewarm-budget.test.ts',
    why:
      '무료 플랜 서브리퀘스트 상한은 인보케이션당 50 이고 fetch 뿐 아니라 KV·D1 도 센다. 초과분은 ' +
      '`catch { dynFailed++ }` 가 삼켜 **에러 없이** 실패한다 — 그래서 몇 달간 아무도 몰랐고, 실제로 ' +
      '`CACHE_KV` 의 `ssr:` 키가 0개였다(전역 워밍이 한 번도 기록된 적 없음). 리뷰로는 못 잡는다.',
  },
  {
    name: '예열 회전이 사라져 뒷부분이 영영 안 데워진다',
    file: 'src/worker/cron/cache-prewarm.ts',
    find: '  return [...items.slice(start), ...items.slice(0, start)].slice(0, budget);',
    replace: '  void start; return [...items].slice(0, budget);',
    test: 'src/tests/unit/cache-prewarm-budget.test.ts',
    why:
      '예산 안으로 줄일 때 앞에서 자르면 목록 뒤쪽(큐레이터 링크샵 등)은 **한 번도** 예열되지 않는다. ' +
      '회전이라 조용히 사라져도 로그가 같아 보인다 — 회차마다 다른 구간을 쏘는지 테스트가 지킨다.',
  },
  {
    name: '히어로가 다시 단일 폭이 된다(레티나에서 0.43배로 흐려짐)',
    file: 'src/components/home/HomeHeroDefault.tsx',
    find: 'srcSet={cfSrcSet(photoSrc, BANNER_SLOT_SPECS.hero.srcSetBase!)}',
    replace: '',
    test: 'src/tests/unit/hero-image-resolution.test.ts',
    why:
      '2026-08-22 대표 "이미지 화질이 깨지는 문제" — 실측으로 규명한 유일한 진짜 결함. 히어로는 PC 에서 ' +
      '1,037px 폭인데 width=900 한 장만 요청했다(레티나 필요 2,074px). ⚠️ 리사이저는 정상이라 ' +
      'quality 를 올려도 안 고쳐진다 — 요청 폭이 원인이다. 지워도 흐릿함은 "원본이 안 좋아서"로 ' +
      '오해되기 쉬워 리뷰로 안 걸린다.',
  },
  {
    name: '홈 피드가 화면 밖 4장을 다시 최우선으로 받는다',
    file: 'src/pages/main-home/GroupBuyFeed.tsx',
    find: 'aboveFold={firstScreen && idx < 4}',
    replace: 'aboveFold={idx < 4}',
    test: 'src/tests/unit/home-image-priority.test.ts',
    why:
      '2026-08-22 라이브 실측: 홈에서 이 피드는 [히어로 → 편성 섹션 2개] 아래 **세 번째 블록**이라 ' +
      '첫 행이 모바일 1,605px / PC 1,385px 에 있다(뷰포트 844 / 1,080). 위치와 무관하게 앞 4장을 ' +
      'eager+fetchPriority=high 로 받으면 낭비일 뿐 아니라 **진짜 첫 화면 이미지와 대역폭을 다툰다** ' +
      '(레티나 PC 약 240KB). 화면은 똑같이 보이므로 리뷰로는 절대 안 걸린다.',
  },
  {
    name: '편성 섹션의 aboveFold 까지 꺼 버린다(과잉 수정)',
    file: 'src/components/home/HomeSections.tsx',
    // 🔁 2026-08-27: 개수가 리터럴 4 → `HOME_CARD_ABOVE_FOLD` 상수가 됐다(워커의 카드 preload 가
    //   **같은 수**만 당겨야 해서 SSOT 로 뺐다). 가드가 "낡은 지도" 로 잡아 줘서 함께 옮긴다.
    find: 'aboveFold={i < HOME_CARD_ABOVE_FOLD && sIdx === 0}',
    replace: 'aboveFold={false}',
    test: 'src/tests/unit/home-image-priority.test.ts',
    why:
      '피드 쪽을 끄면서 "섹션도 같이" 끄고 싶어지는 자리다. 하지만 실측상 첫 섹션 카드는 259·516px 로 ' +
      '**실제 화면 안**이고, 끄면 진짜 LCP 이미지가 우선순위를 잃는다 — 고치려다 더 느려진다.',
  },
  {
    name: '🗄️ 백업이 빈 테이블 목록을 "완료"로 기록한다(있다고 믿는 빈 백업)',
    file: 'src/worker/cron/d1-backup-chunked.ts',
    find: "  if (!tables.length) {",
    replace: "  if (false) {",
    test: 'src/tests/unit/d1-backup-chunked.test.ts',
    why:
      '이 DB 를 백업하는 길은 이 모듈뿐이다(서버측 export 는 2026-08 에 두 번 다 실패). ' +
      '읽기가 실패해 목록이 비면 루프를 한 번도 안 돌고 manifest 를 쓰고 커서를 지우고 done:true 를 ' +
      '반환한다 — 아무것도 안 담긴 백업이 성공으로 남는다. 백업에서 이건 없는 것보다 나쁘다.',
  },
  {
    name: '🗄️ 페이지 읽기 실패를 빈 결과로 삼킨다(그 테이블의 남은 행이 통째로 빠진다)',
    file: 'src/worker/cron/d1-backup-chunked.ts',
    find: "        readFail = `${t} rowid>${last}: ${(e as Error)?.message || e}`",
    replace: "        void e; rows = []",
    test: 'src/tests/unit/d1-backup-chunked.test.ts',
    why:
      '빈 결과는 "테이블 끝"으로 해석돼 drained 처리된다 — 즉 읽기 실패가 **정상 완료**로 둔갑하고 ' +
      '남은 행은 백업에서 조용히 사라진다. 복구 시점에야 알게 되는데, 그때는 늦다.',
  },
  {
    name: '매장 전환이 권한 검사 없이 토큰을 내준다 (IDOR)',
    file: 'src/features/seller/api/seller-operators.routes.ts',
    find: 'const access = await canOperateStore(c.env.DB, userId, sellerId)',
    replace: "const access = { ok: true, role: 'operator' as const, source: 'grant' as const }",
    test: 'src/tests/unit/seller-operators-invariants.test.ts',
    why:
      '2026-08-19 매장 운영 주체 모델 2단계. 셀러 대시보드의 모든 라우트는 seller_token 의 seller_id 로 ' +
      '**자동 스코프**되므로, 다른 매장 토큰을 받는 순간 그 매장의 주문·정산·상품이 전부 열린다. ' +
      '이 한 줄이 유일한 방어선이고, 없어져도 화면은 멀쩡히 동작해서 리뷰로는 안 걸린다.',
  },
  {
    name: '매장 운영자가 사장님을 로그아웃시킨다 (좌석 분리 제거)',
    file: 'src/worker/utils/dashboard-session.ts',
    find: "    return Number.isFinite(id) && id > 0 ? { role: 'seller_operator', id } : null",
    replace: '    return null',
    test: 'src/tests/unit/seller-operators-invariants.test.ts',
    why:
      '좌석을 안 나누면 운영자 토큰의 시트가 (seller, 매장id) 라, 운영자가 매장에 들어가는 순간 ' +
      '**그 매장 사장님이 SESSION_SUPERSEDED 로 튕긴다.** 단일 세션 강제의 부작용이라 기능 테스트로는 ' +
      '절대 안 잡히고, 라이브에서 "갑자기 로그아웃돼요" 로만 나타난다.',
  },
  {
    name: '운영자가 다른 운영자를 부르거나 자를 수 있게 된다 (권한 확산)',
    file: 'src/features/seller/api/seller-operators.routes.ts',
    find: '  if (!(await isStoreOwner(c.env.DB, userId, sellerId))) {',
    replace: '  if (false) {',
    test: 'src/tests/unit/seller-operators-invariants.test.ts',
    why:
      '운영자가 운영자를 추가할 수 있으면 소유자가 모르는 사이에 접근이 번진다(회수해도 다시 부른다). ' +
      '운영자 관리는 소유자만 — 이 게이트가 그 경계다.',
  },
  {
    name: '이용권 수정 폼이 다시 식사 이용권 전용이 된다',
    file: 'src/pages/SellerProductEditPage.tsx',
    find: '{isVoucherCategory(formData.category) && (',
    replace: "{formData.category === 'meal_voucher' && (",
    test: 'src/tests/unit/seller-voucher-limit.test.ts',
    why:
      '2026-08-22 대표 "1인당 이용권 구매 갯수를 셀러가 설정할 수 있도록". 진짜 결함이 이것이었다 — ' +
      '서버는 원래 카테고리를 안 가리는데 **이 화면만** meal_voucher 로 막혀 뷰티·숙박·기타 이용권은 ' +
      '한도를 처음부터 끝까지 설정할 수 없었다. 식사 이용권으로 테스트하면 멀쩡해 보인다.',
  },
  {
    name: '레거시 이용권 카테고리 정규화가 사라진다(등록되는데 안 뜬다)',
    file: 'src/features/seller/api/seller-orders.routes.ts',
    find: '    const category = canonicalCategory(body.category) ?? undefined;',
    replace: '    const category = body.category;',
    test: 'src/tests/unit/seller-voucher-limit.test.ts',
    why:
      '등록 화면은 헬스/반려/액티비티를 고르게 해 주는데 그 값들은 소비자 피드 필터' +
      '(`category IN VOUCHER_CATEGORIES`)와 공구 활성화 판정에 **둘 다 안 걸린다**. 정규화를 빼면 ' +
      '셀러는 "등록 완료" 화면을 보고 상품은 유어딜 어디에도 안 뜬다 — 에러가 0 이라 아무도 모른다.',
  },
  {
    name: '한도 재검증(과금 직전)이 사라져 다른 탭으로 뚫린다',
    file: 'src/features/group-buy/api/group-buy.routes.ts',
    find: '    const lim2 = await recheck(DB, productId, userId, qty, mppRaw)',
    replace: '    const lim2 = { ok: true } as { ok: true } | { ok: false; error: string }',
    test: 'src/tests/unit/seller-voucher-limit.test.ts',
    why:
      '두 지점(사전검증 / 과금 직전 레이스 차단) 중 하나만 지워도 정상 구매는 전부 통과해서 ' +
      '눈으로는 못 본다. ⚠️ 이 가드는 처음에 "파일에 쿼리가 있는가" 로 판정해 **헛돌았다** — ' +
      '되돌려-검증에서 잡아 개수 판정으로 고쳤다. 🔁 2026-09-14: 두 벌이던 인라인 판정을 ' +
      '`purchase-cap.ts` 헬퍼로 합치면서 이 주입의 **대상이 사라졌다**(낡은 지도로 CI 가 잡았다) — ' +
      '호출 자리를 겨냥하도록 재조준.',
  },
  {
    name: '즐겨찾기가 다시 localStorage 단독 저장이 된다',
    file: 'src/components/AdminLayout.tsx',
    find: "    void api.put('/api/admin/me/prefs/nav_pins', { value: next }).catch(() => null)",
    replace: '    /* 서버 저장 제거 */',
    test: 'src/tests/unit/admin-nav-pins.test.ts',
    why:
      '2026-08-22 대표 신고 "즐겨찾기가 계속 초기화 돼". 원인은 저장 **위치**였다 — localStorage 는 ' +
      '오리진·브라우저·프로필마다 따로이고 시크릿창·사이트데이터삭제·기기변경에 조용히 사라진다. ' +
      '이 줄을 지워도 **그 브라우저에서는 멀쩡히 동작**해서(로컬 캐시가 받친다) 리뷰로 절대 안 걸린다.',
  },
  {
    name: '최초 진입의 기본값이 계정에 승격 저장되지 않는다',
    file: 'src/components/AdminLayout.tsx',
    find: '        setPinnedPaths((prev) => { persistPins(prev); return prev })',
    replace: '        /* 승격 안 함 */',
    test: 'src/tests/unit/admin-nav-pins.test.ts',
    why:
      '원래 버그의 **절반**이 이것이었다: 기본 4개를 화면에는 보여 주면서 저장은 안 했다. ' +
      '그래서 저장소가 비는 순간(다른 기기·시크릿창) 항상 기본값으로 돌아갔다 = "초기화". ' +
      '지워도 화면은 똑같아서 눈으로는 못 본다.',
  },
  {
    name: '어드민 개인설정이 `me` 세그먼트를 통째로 열어 RBAC 를 우회한다',
    file: 'src/shared/admin-roles.ts',
    find: "  if (/^\\/api\\/admin\\/me\\/prefs\\/[a-z0-9_]+$/i.test(String(pathname || ''))) return true;",
    replace: "  if (adminPathSegment(pathname) === 'me') return true;",
    test: 'src/tests/unit/admin-nav-pins.test.ts',
    why:
      '"me = 본인 것이니 다 열어도 된다" 는 자연스러운 단순화지만, 그러면 앞으로 `/api/admin/me/*` 에 ' +
      '붙는 **모든** 라우트가 역할 검사를 조용히 건너뛴다(읽기전용 viewer 도 포함). 개인 취향 설정만 열고 ' +
      '나머지는 닫아 둬야 한다.',
  },
  {
    name: '수확 봇 차단이 공개 콘텐츠 API 에서 사라진다',
    file: 'src/worker/index.ts',
    find: "app.use('/api/group-buy/*', contentScrapeGuard);",
    replace: '',
    test: 'src/tests/unit/content-protection.test.ts',
    why:
      '2026-08-22 대표 지시 "크롤링도 마찬가지". 배선을 지워도 화면은 100% 동일하고 에러도 없다 — ' +
      '수확 봇만 조용히 다시 들어온다. 리뷰로는 절대 안 걸리는 자리다.',
  },
  {
    name: '수확 차단이 빈 UA 까지 막는다(인앱 웹뷰가 조용히 깨진다)',
    file: 'src/worker/middleware/bot-detection.ts',
    find: "  if (!userAgent || userAgent.trim() === '') return false;",
    replace: "  if (!userAgent || userAgent.trim() === '') return true;",
    test: 'src/tests/unit/content-protection.test.ts',
    why:
      '옆에 있는 `detectBot()` 은 빈 UA 를 의심으로 본다 — 그 판정을 여기로 "통일"하기 쉬운데, ' +
      '공개 목록에 적용하면 UA 를 안 보내는 정상 클라이언트가 403 이 된다. 우리 눈엔 안 보이고 ' +
      '그 사용자만 빈 화면을 본다.',
  },
  {
    name: '드래그 차단이 사진 판정을 안 거친다(글자 드래그까지 죽는다)',
    file: 'src/lib/image-protect.ts',
    // 🔁 2026-11-18 재조준: 종전 항목은 "우클릭을 페이지 전체에서 막는다" 였다 — 대표가 그 규칙을 바꿨다
    //    (*"오른쪽 마우스 금지하게끔"*). 우클릭 쪽 불변식(입력 칸·대시보드 예외)은 mutations/copy-deterrent-2026-11-18.mjs 가 지킨다.
    //    여기 남는 것은 드래그 — 사진에만 건다. 이 줄은 이제 파일에 한 번뿐이다.
    find: `      if (!imageAtEvent(e.target)) return\n`,
    replace: '',
    test: 'src/tests/unit/content-protection.test.ts',
    why: '글자를 끌어 선택·이동하는 정상 사용까지 막힌다.',
  },
  {
    name: 'iOS 길게 눌러 저장 차단(CSS)이 사라진다',
    file: 'src/index.css',
    // ⚠️ 같은 속성이 `html.native-app *` 규칙에도 있다 — 셀렉터까지 포함해 유일하게 잡는다.
    find: `img,
picture,
canvas {
  -webkit-touch-callout: none;`,
    replace: `img,
picture,
canvas {
  /* 제거됨 */`,
    test: 'src/tests/unit/content-protection.test.ts',
    why:
      'iOS Safari 는 길게 눌러도 `contextmenu` 를 안 쏜다 — JS 만 남기면 **모바일에서는 아무것도 ' +
      '안 막힌 것**이 된다. 우리 트래픽 대부분이 모바일이라 그 상태는 기능이 없는 것과 같은데, ' +
      'PC 에서 테스트하면 멀쩡해 보인다.',
  },
  {
    name: '홈 섹션 API 가 다시 엣지 캐시를 안 탄다',
    file: 'src/features/sections/api/sections.routes.ts',
    find: "sectionsRoutes.get('/', publicCache(120), async (c) => {", // 2026-11-17 publicCache(로그인 손님도 캐시)
    replace: "sectionsRoutes.get('/', async (c) => {",
    test: 'src/tests/unit/home-first-paint.test.ts',
    why:
      '2026-08-19 실측: `cf-cache-status: DYNAMIC` · 응답 0.6~1.2s — 미들웨어가 아예 안 붙어 있었다. ' +
      '그래서 홈에서 "지금 인기 이용권"만 늦게 끼어들었다(동네딜은 SSR 0-RTT). ' +
      '⚠️ 소스 주석은 "on top of edge cache" 라고 적혀 있었다 — **주석을 믿으면 다시 놓친다.**',
  },
  {
    name: '히어로 사진이 다시 lazy 가 된다',
    file: 'src/components/home/HomeHeroDefault.tsx',
    find: 'loading="eager"',
    replace: 'loading="lazy"',
    test: 'src/tests/unit/home-first-paint.test.ts',
    why:
      '히어로 사진은 첫 화면 최상단 = 사실상 LCP 요소다. lazy 로 두면 다른 자원을 다 받은 뒤에야 ' +
      '시작해 늦게 나타난다(대표 신고). 예전 가드가 오히려 lazy 를 **요구**하고 있었으므로, ' +
      '근거를 모르면 "원래대로" 되돌리기 쉬운 자리다.',
  },
  {
    name: '모바일 메인이 지도로 되돌아간다',
    file: 'src/pages/pc-home/HomeRoute.tsx',
    find: '<MobileHomePage />',
    replace: '<RestaurantMapPage home mode="map" />',
    test: 'src/tests/unit/mobile-home.test.ts',
    why:
      '2026-08-19 대표 확정(그루폰 모바일 홈 시안) — 모바일 메인은 딜 피드다. 2026-07-15 의 ' +
      '"홈=지도" 결정을 대체한 것이라, 옛 결정을 근거로 되돌리기 쉬운 자리다.',
  },
  {
    name: '모바일 홈에서 지도로 가는 유일한 통로가 사라진다',
    file: 'src/pages/mobile-home/MapPill.tsx', // 2026-10-14 위쪽 전환 → 떠 있는 지도 알약으로 옮겨갔다
    find: 'to="/map"',
    replace: 'to="/"',
    test: 'src/tests/unit/mobile-home.test.ts',
    why:
      '홈이 지도였으므로 이 배너가 없으면 사용자는 지도를 찾을 방법이 없다 — 하단 탭에도 지도가 없다 ' +
      '(대표 확정 "안 넣기 — 상단 배너만"). 지워도 화면은 멀쩡해 보여 리뷰로는 안 걸린다.',
  },
  {
    name: '/map 패널 칩이 다시 줄바꿈된다(카카오맵 한 줄이 깨진다)',
    file: 'src/pages/restaurant-map/MapTopBar.tsx',
    find: "panel ? 'grid grid-cols-7 gap-1'",
    replace: "panel ? 'flex flex-wrap gap-2'",
    test: 'src/tests/unit/groupon-detail-map.test.ts',
    why:
      '2026-08-19 대표 시안(카카오맵) — 같은 날 한 번 뒤집힌 자리다. 알약 칩은 400px 에 7개가 안 들어가 ' +
      '2줄이 되는데, 화면은 "그냥 좀 큰 칩"으로 보여서 리뷰로는 안 걸린다.',
  },
  {
    name: '/map 헤더에 딜 카테고리가 되살아난다(좌측 패널과 두 벌)',
    file: 'src/components/main/DesktopTopNav.tsx',
    find: '{!hideDealCats && DEAL_CATS.map',
    replace: '{DEAL_CATS.map',
    test: 'src/tests/unit/groupon-detail-map.test.ts',
    why:
      '헤더 칩과 패널 칩은 **다른 상태**를 쓴다 — 헤더는 홈의 `?category=` 로 이동시키고, 패널은 지도 ' +
      '필터를 그 자리에서 바꾼다. 두 벌이 보이면 어느 쪽이 지금 걸린 필터인지 알 수 없다.',
  },
  {
    name: '상세 갤러리가 썸네일의 죽은 사진을 감시하지 않는다',
    file: 'src/pages/group-buy/DetailGallery.tsx',
    find: 'for (const t of images.slice(1, 1 + PC_THUMBS)) list.push({ src: t, url: pcThumbUrl(t) })', // 2026-09-06 PC 크롭으로 재조준
    replace: '/* 감시 제거됨 */',
    test: 'src/tests/unit/groupon-detail-map.test.ts',
    why:
      '실측(2026-08-19, 활성 50개·갤러리 226장): 앱 경로로도 죽는 7장 중 **6장이 커버가 아닌 갤러리 사진**. ' +
      '사진을 CSS background-image 로 그려서 **오류 이벤트가 없고**, 실패하면 그냥 회색 칸이 된다 — ' +
      '에러도 로그도 없어 대표가 말해 주기 전엔 아무도 모른다(실제로 그렇게 신고받았다).',
  },
  {
    name: '🧭 커서가 우선 픽까지 세어 전진한다(회전 자리가 영구 사각지대)',
    file: 'src/features/marketing/api/company-keyword-pick.ts',
    find: '  return used.filter(k => !k.fresh).length',
    replace: '  return used.length',
    test: 'src/tests/unit/company-fresh-keyword-slots.test.ts',
    why:
      '2026-08-23 라이브에서 실제로 났다 — 우선 자리를 4→9 로 넓히자 회전은 3칸만 읽는데 커서는 ' +
      '12칸 전진해 **매 회차 9칸이 영영 조회되지 않았다.** 증상이 조용한 것이 가장 위험한 점이다: ' +
      '에러 없이 백로그 감소가 14.6/h → 11.4/h 로 *느려졌을* 뿐이었다(늘어야 정상인 자리에서).',
  },
  {
    name: '🌱 신선도 자리가 다시 고정된다(미실행 백로그가 30일씩 방치)',
    file: 'src/features/marketing/api/company-keyword-pick.ts',
    find: '    Math.max(FRESH_KEYWORD_SLOTS, Math.floor(batchSize * FRESH_MAX_SHARE))))',
    replace: '    FRESH_KEYWORD_SLOTS))',
    test: 'src/tests/unit/company-fresh-keyword-slots.test.ts',
    why:
      '실측(2026-08-23): 한 회차 안에서 이미 훑은 키워드는 saved 0, 첫 실행은 saved 10/10 이었다. ' +
      '자리가 4로 고정이면 미실행 2,843개가 30일간 방치되고 회전은 가장 마른 구간을 돈다 — ' +
      '수집량이 조용히 낮게 유지될 뿐이라 에러로는 절대 안 드러난다.',
  },
  {
    name: '🌱 신선도가 회전 몫을 통째로 먹는다(다음 백로그를 만든다)',
    file: 'src/features/marketing/api/company-keyword-pick.ts',
    find: 'export const FRESH_MAX_SHARE = 0.75',
    replace: 'export const FRESH_MAX_SHARE = 1',
    test: 'src/tests/unit/company-fresh-keyword-slots.test.ts',
    why:
      '신선도만 쫓으면 이미 도는 키워드가 갱신을 못 받아 **그것이 다음 백로그**가 된다. ' +
      '회전 몫을 남기는 것이 이 배분의 절반이다.',
  },
  {
    name: '🏠 웹문서 레인에 홀짝 시각 게이트가 붙는다(회차 절반 소멸)',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: "      if (env.ADS_WEBKR_LANE_DISABLED === 'true') return { skipped: 'gate_off' }",
    replace: "      if (new Date().getUTCHours() % 2 !== 1) return { skipped: 'even_hour' }",
    test: 'src/tests/unit/ads-webkr-lane.test.ts',
    why:
      '이 레인이 존재하는 이유가 "회차를 못 받아 굶는다" 다(실측 keywords:3 · deadline_hit:true). ' +
      '홀짝 게이트를 달면 하루 24회가 12회로 반토막 나는데 화면·로그 어디에도 티가 안 난다 — ' +
      '수집량이 줄 뿐이고 그건 외부 요인으로 오인되기 쉽다(이번 세션이 실제로 그 오진을 반복했다).',
  },
  {
    name: '🏠 웹문서 레인 커서가 계획분만큼 전진한다(그 자리는 영영 안 돌아온다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: 'const nextCursor = total > 0 ? (cursor + rotationAdvance(usedKw)) % total : 0',
    replace: 'const nextCursor = total > 0 ? (cursor + batchSize) % total : 0',
    test: 'src/tests/unit/ads-webkr-lane.test.ts',
    why:
      'company-collect 가 2026-08-02 에 실제로 당한 사고의 복제다 — 예산·마감으로 못 돈 키워드를 ' +
      '건너뛰면 전진폭이 창 크기와 같아져 회전 경계가 고정되고 **같은 자리가 매 바퀴 빠진다**. ' +
      '지연이 아니라 영구 사각지대이고, 집계상으로는 "그 키워드는 결과가 없었나 보다"로 읽힌다.',
  },
  {
    name: '🏠 웹문서 레인이 collect-company 커서를 같이 쓴다',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: "const STATS_KEY = 'ads_webkr_stats'",
    replace: "const STATS_KEY = 'ads_company_stats'",
    test: 'src/tests/unit/ads-webkr-lane.test.ts',
    why:
      '두 레인이 한 커서를 나눠 쓰면 서로의 진행분을 건너뛴다(각자 자기가 전진시킨 만큼만 알고 있다). ' +
      '게다가 스냅샷을 서로 덮어써 상태줄이 어느 레인 것인지 알 수 없게 된다 — 관측이 먼저 죽는다.',
  },
  {
    name: '🏠 웹문서 레인이 조기 스냅샷을 안 남긴다(죽는 회차가 영원히 안 보인다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: "    diag: { configured: true, error: 'partial: 회차 진행 중(정상 종료 시 덮어씀)' } })",
    replace: '    diag: { configured: true } })',
    test: 'src/tests/unit/ads-webkr-lane.test.ts',
    why:
      '2026-08-23 라이브에서 실제로 일어난 일 — 행은 저장되는데 ads_webkr_stats 도 레인 하트비트도 ' +
      '11시간 동안 0. 끝에서만 쓰면 중간에 죽는 회차는 기록이 영원히 없고, 수집은 돌고 있어서 ' +
      '**관측면만 죽은 상태**가 가장 알아채기 어렵다.',
  },
  {
    name: '🏠 웹문서 레인이 D1 을 예산에서 빼먹는다(예약 몫이 헛돈다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: '  spendD1(UPFRONT_D1 - 1)',
    replace: '  void UPFRONT_D1;',
    test: 'src/tests/unit/ads-webkr-lane.test.ts',
    why:
      '무료 인보케이션의 서브리퀘스트 50에는 **D1 도 포함**된다. fetch 만 세면 BOOKKEEPING_RESERVE 가 ' +
      '8을 남겼다고 믿는 동안 한도는 이미 말라 회차 끝의 기록 쓰기가 조용히 실패한다.',
  },
  {
    name: '🏠 웹문서 레인이 예산을 0까지 태운다(회차가 자기 기록을 못 남긴다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: 'budget.left > BOOKKEEPING_RESERVE',
    replace: 'budget.left > 0',
    test: 'src/tests/unit/ads-webkr-lane.test.ts',
    why:
      'CI 의 check-budget-bookkeeping 이 첫 판에서 실제로 잡은 결함이다. 루프가 예산을 다 쓰면 ' +
      '저장·부기·스냅샷·네이버 flush 가 못 나가서, 수집은 했는데 상태줄이 안 갱신된다 — ' +
      '"돌았는데 안 돈 것"으로 보이는 이 모양이 원인 규명이 가장 어렵다.',
  },
  {
    name: '🏠 웹문서 레인이 키워드 부기를 건건이 쓴다(예산을 부기에 태운다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: '    await DB.batch(stmts).catch(() => null)',
    replace: '    for (const st of stmts) await st.run().catch(() => null)',
    test: 'src/tests/unit/ads-webkr-lane.test.ts',
    why:
      '무료 플랜은 인보케이션당 서브리퀘스트 50이라 키워드 12개면 부기만 12(예산의 24%)다. ' +
      'enrich 레인이 2026-07-28 에 정확히 이걸로 굶었다 — 크롤에 쓸 예산을 도장 찍는 데 썼다.',
  },
  {
    name: '🚧 오픈API 차단(429/403) 게이트가 계측 뒤로 밀린다(막힌 채 쿼터만 태운다)',
    file: 'src/features/marketing/api/webkr-search.ts',
    find: '  if (naverOpenapiBlocked()) return null',
    replace: '  // gate removed',
    test: 'src/tests/unit/ads-naver-openapi-block.test.ts',
    why:
      '실패 응답도 네이버 쿼터를 먹는다. 게이트가 없으면 막힌 회차가 남은 조를 전부 헛쏘고, ' +
      '호출부는 429 와 "결과 없음"을 구분하지 못해 수율 학습이 멀쩡한 키워드를 나쁘다고 배운다 ' +
      '(naver-crawl-block 헤더가 기록한 오염 경로와 같은 모양).',
  },
  {
    name: '🚧 laneFetch 가 응답 상태코드를 기록하지 않는다(차단이 관측 밖)',
    file: 'src/features/marketing/api/webkr-search.ts',
    find: '    noteOpenapiStatus(res.status)',
    replace: '    void res;',
    test: 'src/tests/unit/ads-naver-openapi-block.test.ts',
    why:
      '연속(streak)을 세는 유일한 입력이다. 안 기록하면 차단 판정이 영원히 거짓이고 ' +
      '`ads_naver_openapi_block` 도 비어 있어 사람이 대조할 근거조차 없다.',
  },
  {
    name: '🚧 webkr 회차 루프가 차단 상태를 안 본다(막힌 채 남은 조를 헛돈다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: '!budget.limitHit && !naverOpenapiBlocked() &&',
    replace: '!budget.limitHit &&',
    test: 'src/tests/unit/ads-naver-openapi-block.test.ts',
    why:
      'laneFetch 가 null 을 주더라도 루프는 계속 돌아 그 회차 12 키워드가 전부 0건으로 기록된다. ' +
      '수율 0 과 차단이 구분되지 않는 것이 이 클래스의 핵심 피해다.',
  },
  {
    name: '🚧 차단 관측을 flush 하지 않는다(회차가 끝나면 증거가 사라진다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: '  await flushOpenapiBlock(DB, Date.now(), ',
    replace: '  void flushOpenapiBlock; void (',
    test: 'src/tests/unit/ads-naver-openapi-block.test.ts',
    why:
      '모듈 스코프 카운터는 인보케이션이 끝나면 소멸한다. 일별 누적을 안 남기면 ' +
      '"어제 몇 번 막혔나"를 사후에 알 방법이 전혀 없다(소프트 스로틀 판정의 유일한 근거이기도 하다).',
  },
  {
    name: '🧭 저수율 업종이 전국 그리드에 섞인다(회전만 길어지고 발송 대상은 안 는다)',
    file: 'src/features/marketing/api/company-keyword-grid.ts',
    find: "  { kw: '외식업 컨설팅', category: '창업', subcategory: '창업 컨설팅', tier: 1 },",
    replace: "  { kw: '주방설비 납품', category: '인테리어', subcategory: '주방설비', tier: 1 },",
    test: 'src/tests/unit/company-keyword-grid-s4.test.ts',
    why:
      '실측 이메일 수율 — 창업 컨설팅 34.8% vs 주방설비 0% · 인테리어 0.5%(2,876행 중 14건). ' +
      '이 레인은 사이트를 전제로 도는데 매장 생태계 업종은 사이트 보유율 자체가 낮다. ' +
      'CLAUDE.md 가 못 박은 지표는 총계가 아니라 "제안 보낼 수 있는 리드 수" 다.',
  },
  {
    name: '🧭 4단계가 배열 중간에 끼어든다(시드 이어받기가 0 으로 떨어진다)',
    file: 'src/features/marketing/api/company-keyword-grid.ts',
    // 🔁 2026-11-02: 5단계가 4단계 뒤에 붙어 배열의 끝이 바뀌었다 — 앵커를 새 끝(5단계 도시 줄)으로 옮겼다.
    find: "    ...CITY_REGIONS.flatMap(r => S5_TRADES_PROFESSION_CITY.map(t => ({ keyword: `${r} ${t.kw}`, category: t.category, subcategory: t.subcategory, region: r, tier: t.tier }))),\n  ]",
    replace: "    ...CITY_REGIONS.flatMap(r => S5_TRADES_PROFESSION_CITY.map(t => ({ keyword: `${r} ${t.kw}`, category: t.category, subcategory: t.subcategory, region: r, tier: t.tier }))),\n  ].sort((a, b) => a.keyword.localeCompare(b.keyword))",
    test: 'src/tests/unit/company-keyword-grid-s4.test.ts',
    why:
      'seedPrefixHash 는 앞부분이 그대로일 때만 이어받는다. 재정렬하면 지문이 어긋나 0 으로 떨어지고 ' +
      '회당 500행 × 10회 = 반나절 뒤에야 새 업종이 들어간다(앞 4,500행은 아무것도 안 바뀌는데).',
  },
  {
    name: '🧭 시드 버전을 안 올린다(새 키워드가 기존 배포에 영영 안 들어간다)',
    file: 'src/features/marketing/api/company-collect.ts',
    find: 'const KEYWORD_SEED_VERSION = 6', // 2026-11-02 5단계로 6
    replace: 'const KEYWORD_SEED_VERSION = 4',
    test: 'src/tests/unit/company-keyword-grid-s4.test.ts',
    why:
      '버전 게이트가 완료 상태면 platform_settings 조회 1회로 끝난다 — 에러 없이 아무 일도 안 일어난다. ' +
      '이 레포가 GUIDE/BLOG 시드에서 두 번 겪은 무음 스킵과 정확히 같은 구조다.',
  },
  {
    name: '🎯 증거 부족 업종도 은퇴시킨다(갓 넣은 업종이 태어나자마자 죽는다)',
    file: 'src/features/marketing/api/company-subcat-yield.ts',
    find: '  if (r.tried < SUBCAT_EVIDENCE_MIN) return false',
    replace: '  if (false) return false',
    test: 'src/tests/unit/company-subcat-yield.test.ts',
    why:
      'webkr 리드는 발굴 시점에 이메일이 없다 — 크롤이 나중에 붙인다. 증거 게이트가 없으면 ' +
      '새 업종이 무조건 0%로 찍혀 즉시 은퇴하고, 은퇴하면 더 수집이 안 되니 증거도 영영 안 갱신된다. ' +
      '우리 백로그를 업종 탓으로 돌리는 구조(influencer-keyword-yield 헤더가 경고하는 바로 그것).',
  },
  {
    name: '🎯 탐침 회차가 사라진다(은퇴가 영구 배제로 굳는다)',
    file: 'src/features/marketing/api/company-subcat-yield.ts',
    find: '  if (!blob || roundIndex % SUBCAT_PROBE_EVERY === 0) return new Set()',
    replace: '  if (!blob) return new Set()',
    test: 'src/tests/unit/company-subcat-yield.test.ts',
    why:
      '은퇴한 업종은 더 이상 수집되지 않으므로 증거가 갱신되지 않는다. 주기적 통과가 없으면 ' +
      '판정이 틀렸어도 스스로 뒤집힐 수 없다 — 그건 자동 조율이 아니라 조용한 축 삭제다.',
  },
  {
    name: '🎯 미실행 키워드까지 은퇴 대상에 든다(새 지역을 시험할 기회가 사라진다)',
    file: 'src/features/marketing/api/company-subcat-yield.ts',
    find: '  pool.forEach((k, i) => { if (!k.fresh && k.subcategory && suppress.has(k.subcategory)) idx.add(i) })',
    replace: '  pool.forEach((k, i) => { if (k.subcategory && suppress.has(k.subcategory)) idx.add(i) })',
    test: 'src/tests/unit/company-subcat-yield.test.ts',
    why:
      '한 번도 안 돈 키워드는 증거가 없다. 같은 업종의 기존 성적으로 막으면 탐색이 통째로 죽고, ' +
      '그 업종은 영원히 옛 지역의 성적으로만 평가된다.',
  },
  {
    name: '🎯 회전 몫이 전부 막혀도 억제한다(그 축이 통째로 멈춘다)',
    file: 'src/features/marketing/api/company-subcat-yield.ts',
    find: '  return idx.size >= rotationCount ? new Set() : idx',
    replace: '  return idx',
    test: 'src/tests/unit/company-subcat-yield.test.ts',
    why:
      '전부 저조하면 빈 회차가 된다 — 고칠 것은 업종이지 수집이 아니다. 이 레포는 같은 클래스를 ' +
      '이미 겪었다(집중 축 커서 동결 → 커버리지 붕괴).',
  },
  {
    name: '🎯 수율 분모가 전체 행이 된다(새 업종이 0%로 낙인)',
    file: 'src/features/marketing/api/company-subcat-yield.ts',
    find: "             SUM(CASE WHEN enrich_checked_at IS NOT NULL THEN 1 ELSE 0 END) AS tried,",
    replace: '             COUNT(*) AS tried,',
    test: 'src/tests/unit/company-subcat-yield.test.ts',
    why:
      '분모가 이 설계의 핵심이다. 크롤이 안 가 본 행까지 세면 갓 넣은 업종은 구조적으로 0%가 되어 ' +
      '증거 게이트를 통과하는 순간 은퇴한다.',
  },
  {
    name: '🎯 승격 문턱이 은퇴 문턱과 같아진다(경계 업종이 진동한다)',
    file: 'src/features/marketing/api/company-subcat-yield.ts',
    find: 'export const SUBCAT_PROMOTE_RATE = 0.25',
    replace: 'export const SUBCAT_PROMOTE_RATE = 0.15',
    test: 'src/tests/unit/company-subcat-yield.test.ts',
    why:
      '이력현상(hysteresis)이 없으면 경계에 있는 업종이 승격(수천 행 삽입)과 은퇴를 반복한다. ' +
      '승격은 되돌리기가 비싸므로 더 보수적이어야 한다.',
  },
  {
    name: '🎯 건너뛴 자리를 커서가 소비하지 않는다(회전이 제자리에 갇힌다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: '      usedKw.push(r.kw) // 건너뛴 자리도 회전에서는 소비된 것 — 위 주석 참조\n      if (r.skip) { skipped.push(r.kw.keyword); continue }',
    replace: '      if (r.skip) { skipped.push(r.kw.keyword); continue }\n      usedKw.push(r.kw)',
    test: 'src/tests/unit/company-subcat-yield.test.ts',
    why:
      '2026-08-23 에 실제로 겪은 사고와 같은 클래스 — 읽은 자리를 커서가 안 넘기면 다음 회차가 ' +
      '같은 자리를 또 읽는다. 에러가 없고 백로그만 안 줄어 원인 규명이 가장 어렵다.',
  },
  {
    name: '🎯 건너뛴 키워드에 0건 부기를 남긴다(자기 판정을 자기가 정당화한다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: '      if (r.skip) { skipped.push(r.kw.keyword); continue }',
    replace: '      if (r.skip) { skipped.push(r.kw.keyword); perKeyword.set(r.kw.id, 0) }',
    test: 'src/tests/unit/company-subcat-yield.test.ts',
    why:
      '쏘지도 않고 0건을 기록하면 "재 봤더니 없더라"로 읽힌다. 은퇴가 스스로를 뒷받침하는 증거를 ' +
      '만들어 내면 탐침 회차가 있어도 뒤집히지 않는다.',
  },
  {
    name: '🚧 회차 간 백오프가 사라진다(막힌 채 매 회차 헛쏜다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: '  if (isBackedOff(blockBlob, Date.now())) {',
    replace: '  if (false) {',
    test: 'src/tests/unit/company-subcat-yield.test.ts',
    why:
      '모듈 스코프는 인보케이션마다 초기화된다 — 저장된 시각이 없으면 다음 회차가 아무것도 기억 못 하고 ' +
      '다시 쏜다. 실패 응답도 쿼터를 먹으므로 막힘이 길수록 손해가 누적된다.',
  },
  {
    name: '📮 응답 못 받은 키워드도 부기한다(429 한 번에 신규 자격을 잃는다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: '      if (!r.answered) { unanswered.push(r.kw.keyword); continue }',
    replace: '      if (!r.answered) { unanswered.push(r.kw.keyword) }',
    test: 'src/tests/unit/webkr-unanswered-bookkeeping.test.ts',
    why:
      '2026-08-24 라이브 실측 — 429 가 하루 16건(요청의 15%)이다. 부기하면 last_run_at 이 찍혀 ' +
      '`pickCompanyKeywords` 의 우선 픽 조건(last_run_at IS NULL)에서 탈락한다 ⇒ 08-23 에 넣은 ' +
      '신규 1,410개가 **물어보지도 못한 채** 회전 뒤로 밀린다. 에러가 없어 안 보인다.',
  },
  {
    name: '📮 429 를 성공 응답으로 센다(못 물어본 것이 증거가 된다)',
    file: 'src/features/marketing/api/webkr-search.ts',
    find: '    if (!res || !res.ok) break\n    if (outcome) outcome.responded = true',
    replace: '    if (outcome) outcome.responded = true\n    if (!res || !res.ok) break',
    test: 'src/tests/unit/webkr-unanswered-bookkeeping.test.ts',
    why:
      '순서가 뒤집히면 429·타임아웃도 "물어봤다"가 되어 부기 제외 장치가 통째로 무의미해진다. ' +
      '이 한 줄이 "결과 0건"과 "못 물어봤다"를 가르는 유일한 근거다.',
  },
  {
    name: '📮 outcome 객체를 병렬 조가 공유한다(서로 덮어써 판정이 섞인다)',
    file: 'src/features/marketing/api/webkr-collect.ts',
    find: '      const outcome: SearchOutcome = {}',
    replace: '      const outcome: SearchOutcome = sharedOutcome',
    test: 'src/tests/unit/webkr-unanswered-bookkeeping.test.ts',
    why:
      '폭 4 로 병렬 실행하므로 한 객체를 나눠 쓰면 하나만 성공해도 넷 다 "응답 받음"이 된다 — ' +
      '429 를 받은 키워드가 부기돼 위 사고가 그대로 재발한다.',
  },
  {
    name: '🎯 company 레인이 은퇴를 무시한다(은퇴한 업종이 다른 문으로 들어온다)',
    file: 'src/features/marketing/api/company-collect.ts',
    find: '    if (!webBlocked && (kw.tier ?? 9) <= webTierMax && !outOfBudget(budget)) {',
    replace: '    if ((kw.tier ?? 9) <= webTierMax && !outOfBudget(budget)) {',
    test: 'src/tests/unit/company-lane-web-suppression.test.ts',
    why:
      '2026-08-24 3회차 점검에서 드러난 실제 누락 — 은퇴를 collect-webkr 에만 걸어 뒀는데 이 레인도 ' +
      '같은 웹문서 검색으로 같은 source=webkr 행을 만든다. 수율 표가 두 레인의 행을 합쳐 세므로 ' +
      '은퇴한 업종이 이쪽으로 계속 들어와 **자기 판정 근거를 스스로 갱신**한다(반쪽만 잠긴 상태).',
  },
  {
    name: '🎯 company 레인이 수율 표를 안 읽는다(은퇴 집합이 늘 비어 있다)',
    file: 'src/features/marketing/api/company-collect.ts',
    find: '  const webSuppress = suppressedSubcats(parseSubcatYield(pick(SUBCAT_YIELD_KEY)), prev?.total_runs || 0)',
    replace: '  const webSuppress = new Set()',
    test: 'src/tests/unit/company-lane-web-suppression.test.ts',
    why:
      '표를 안 읽으면 판정 자체가 없다. 조용히 통과하는 형태라 화면에도 로그에도 티가 안 나고, ' +
      'web_suppressed 가 늘 빈 배열이라 "저수율 업종이 없다"로 오독된다.',
  },
  {
    name: '🎯 company 레인이 은퇴 시 레인 전체를 멈춘다(지도·카카오까지 죽는다)',
    file: 'src/features/marketing/api/company-collect.ts',
    find: '    if (webBlocked) webSkipped.push(kw.keyword)',
    replace: '    if (webBlocked) { webSkipped.push(kw.keyword); continue }',
    test: 'src/tests/unit/company-lane-web-suppression.test.ts',
    why:
      '수율 표는 source=webkr 만 센다 — 지역검색·카카오는 심판한 적이 없다. 통째로 막으면 ' +
      '판정 근거가 없는 수집까지 죽고, 그 손실은 웹문서 절약분보다 크다.',
  },
  {
    name: '🔢 저장 관문이 고유키가 아니라 행 수로 신규를 센다(중복이 신규 2건이 된다)',
    file: 'src/features/marketing/api/company-save.ts',
    find: '    const uniqKeys = [...new Set(slice.map(l => companyKey(l)))]',
    replace: '    const uniqKeys = slice.map(l => companyKey(l))',
    test: 'src/tests/unit/company-save-count.test.ts',
    why:
      '같은 업체가 두 소스로 잡히면 한 청크에 같은 키가 두 번 들어온다. 행 수로 세면 한 업체를 ' +
      '신규 2건으로 보고해 "수집 잘 된다" 착시를 만든다 — 대표가 실제로 지적했던 오독(저장 2.4만이 ' +
      '대부분 재확인이었던 건)과 같은 클래스다.',
  },
  {
    name: '🔢 사전확인 실패를 신규 0 으로 보고한다("수집 죽음"으로 오독된다)',
    file: 'src/features/marketing/api/company-save.ts',
    // 🔁 2026-11-17: 반환에 진단(error)이 붙어 앵커를 앞부분으로 좁혔다 — 주입하는 결함(countOk 무시)은 그대로.
    find: '  return { inserted: countOk ? fresh : saved, upserted: saved,',
    replace: '  return { inserted: fresh, upserted: saved,',
    test: 'src/tests/unit/company-save-count.test.ts',
    why:
      'D1 이 흔들려 사전확인이 실패하면 fresh 가 0 인 채로 남는다. 그걸 그대로 보고하면 상태줄이 ' +
      '"신규 0" 이 되어 수집이 죽은 것으로 읽힌다. 모를 때는 시도 수로 폴백하는 쪽이 덜 위험하다.',
  },
  {
    name: '🔗 링크인바이오 부분 인덱스가 사라진다(15.3만 행을 읽고 0건을 낸다)',
    file: 'src/features/marketing/api/influencer-schema.ts',
    find: "  'CREATE INDEX IF NOT EXISTS idx_ad_inf_leads_bio_links ON ad_influencer_leads(account_id, id) WHERE links IS NOT NULL AND bio_checked_at IS NULL',",
    replace: '',
    test: 'src/tests/unit/influencer-bio-scan.test.ts',
    why:
      '실측 — 이 인덱스가 없으면 대상 선택 1회가 rows_read 153,223 · 168ms · 결과 0건이다. ' +
      '`bio_checked_at IS NULL` 이 99.9%를 통과시켜 기존 인덱스는 거르는 일을 못 한다. ' +
      '결과가 0건이라 상태줄에 흔적이 없어 **조용히** 하루 수억 행을 태운다.',
  },
  {
    name: '🔗 인덱스 못 타는 정렬이 되살아난다(전수 임시정렬)',
    file: 'src/features/marketing/api/influencer-bio-enrich.ts',
    find: '    ORDER BY id DESC LIMIT ?`).bind(POOL_ACCOUNT_ID, max)',
    replace: '    ORDER BY subscriber_count DESC, id DESC LIMIT ?`).bind(POOL_ACCOUNT_ID, max)',
    test: 'src/tests/unit/influencer-bio-scan.test.ts',
    why:
      'subscriber_count 는 인덱스에 없어 조건에 걸린 행 전부를 임시 B-트리로 정렬한다 — 부분 인덱스를 ' +
      '넣어도 이 한 줄이 다시 붙으면 비용이 원래대로 돌아간다. 후보가 평생 74명이라 우선순위 이득도 없다.',
  },
  {
    name: '🔗 부분 인덱스 조건 하나가 WHERE 에서 빠진다(인덱스가 안 쓰인다)',
    file: 'src/features/marketing/api/influencer-bio-enrich.ts',
    find: "      AND links IS NOT NULL AND (links LIKE '%linktr.ee%'",
    replace: "      AND (links LIKE '%linktr.ee%'",
    test: 'src/tests/unit/influencer-bio-scan.test.ts',
    why:
      '부분 인덱스는 쿼리 WHERE 가 인덱스의 WHERE 를 함의할 때만 쓰인다. `links IS NOT NULL` 이 빠지면 ' +
      'LIKE 만으로는 함의가 성립하지 않아 옵티마이저가 인덱스를 버리고 전수 스캔으로 돌아간다 — ' +
      '결과는 같아서 테스트로만 잡힌다.',
  },
  {
    name: '⭐ 리뷰 조회 인덱스가 사라진다(조회마다 11.9만 행 전수 스캔)',
    file: 'src/worker/routes/repair-schema/index-repairs.ts',
    find: "  { name: 'idx_product_reviews_product', sql: `CREATE INDEX IF NOT EXISTS idx_product_reviews_product ON product_reviews(product_id, is_visible, created_at DESC)` },",
    replace: '',
    test: 'src/tests/unit/product-reviews-index.test.ts',
    why:
      '실측 — 인덱스가 없으면 `EXPLAIN` 이 `SCAN product_reviews` 이고 리뷰 8건을 얻는 데 ' +
      'rows_read 119,292 · 17.6ms 다. product_reviews 는 본진 최대 테이블(다음이 3,790)이라 ' +
      '상품 상세를 열 때마다 이 비용이 든다.',
  },
  {
    name: '⭐ 리뷰 인덱스 컬럼 순서가 어긋난다(있어도 안 쓰인다)',
    file: 'src/worker/routes/repair-schema/index-repairs.ts',
    find: 'ON product_reviews(product_id, is_visible, created_at DESC)',
    replace: 'ON product_reviews(created_at, is_visible, product_id)',
    test: 'src/tests/unit/product-reviews-index.test.ts',
    why:
      '지배적 쿼리가 `WHERE product_id = ? AND is_visible = 1 ORDER BY created_at DESC` 다. ' +
      '선두 컬럼이 product_id 가 아니면 탐색에 못 쓰이고, created_at 이 끝에 없으면 정렬이 ' +
      '임시 B-트리로 떨어진다 — 인덱스는 존재하는데 비용은 그대로다.',
  },
  {
    name: '⭐ 리뷰 인덱스가 선언만 되고 복구 목록에 안 펼쳐진다',
    file: 'src/worker/routes/repair-schema.routes.ts',
    find: '    ...INDEX_REPAIRS,',
    replace: '',
    test: 'src/tests/unit/product-reviews-index.test.ts',
    why:
      '선언(모듈)과 배선(spread)은 다른 일이다. 배선이 빠지면 목록은 멀쩡해 보이고 인덱스는 ' +
      '**영원히 생성되지 않는다** — 이 레포가 반복해 만난 "실패가 아니라 조용한 부재".',
  },
  {
    name: '🏪 운영 요약이 남의 매장까지 센다 (스코프 소실)',
    file: 'src/features/seller/api/seller-operators.routes.ts',
    // ⚠️ `listOperableStores(...)` 호출은 파일에 2곳(/my-stores · /operating-summary)이라
    //    그 줄만으로는 앵커가 유일하지 않다. 뒤따르는 조기반환까지 붙여 좁힌다.
    find: '    const stores = await listOperableStores(c.env.DB, userId)\n    if (stores.length === 0) return c.json({ success: true, data: [] })',
    replace: "    const stores = ((await c.env.DB.prepare('SELECT id AS seller_id FROM sellers').all()).results || [])",
    test: 'src/tests/unit/store-operator-scope.test.ts',
    why:
      '`listOperableStores` 가 이 화면의 유일한 스코프다. 빠지면 아무 셀러나 **모든 매장의 매출**을 본다 — ' +
      '에러도 없고 화면도 정상이라 목록이 길어진 걸 누가 이상하게 여기기 전엔 모른다.',
  },
  {
    name: '🏪 운영 요약이 미결제 주문까지 매출로 센다',
    file: 'src/features/seller/api/seller-operators.routes.ts',
    find: 'const PAID = "status IN (\'PAID\',\'DONE\',\'PREPARING\',\'SHIPPING\',\'DELIVERED\')"',
    replace: 'const PAID = "status IN (\'PENDING\',\'PAID\',\'DONE\')"',
    test: 'src/tests/unit/store-operator-scope.test.ts',
    why:
      '이 숫자는 중개사가 매장에 청구할 근거다. 결제도 안 된 주문이 섞이면 그 청구가 부풀려지고, ' +
      '사장님은 정산서와 안 맞는 금액을 요구받는다.',
  },
  {
    name: '🏪 운영자가 매장 정산계좌를 갈아끼울 수 있게 된다',
    file: 'src/features/seller/api/seller-profile.routes.ts',
    find: '      if (!actor.isOwner) {\n        return c.json({ success: false, error: `정산 계좌는 ${OWNER_ONLY_MESSAGE}` }, 403);',
    replace: '      if (false) {\n        return c.json({ success: false, error: `정산 계좌는 ${OWNER_ONLY_MESSAGE}` }, 403);',
    test: 'src/tests/unit/store-operator-scope.test.ts',
    why:
      '위임받은 중개사가 계좌를 바꾸면 그 매장의 돈이 통째로 딴 데로 간다. PIN 은 *운영자 자신의* ' +
      'PIN 이라 못 막는다 — 권한으로 끊는 이 한 줄이 유일한 방어선이다.',
  },
  {
    name: '🏪 행위자 판별이 linked_user_id 폴백으로 되돌아간다',
    file: 'src/worker/utils/store-actor.ts',
    find: '  const opRaw = Number(p.operator_user_id)',
    replace: '  const opRaw = Number(p.linked_user_id)',
    test: 'src/tests/unit/store-operator-scope.test.ts',
    why:
      '`linked_user_id` 는 *호출자*가 아니라 **매장 주인**의 id 다. 그걸로 판정하면 세션 없는 요청에서 ' +
      '운영자가 주인으로 오판되고, 위의 모든 게이트가 한 번에 무의미해진다.',
  },
  {
    name: '🏪 사업자정보 시드 폴백만 마스킹을 빠뜨린다',
    file: 'src/features/seller/api/seller-profile/business-info.ts',
    find: "      const a0 = await resolveStoreActor(c.req.header('Authorization'), c.env.JWT_SECRET, c.env.DB);",
    replace: '      const a0 = { isOwner: true };',
    test: 'src/tests/unit/store-operator-scope.test.ts',
    why:
      '"사업자정보 행이 아직 없는 매장"에서만 원본이 샌다. 신규 매장은 흔한 상태인데 ' +
      '평소 경로는 멀쩡해 보여서 눈에 안 띈다 — 이 레포가 반복해 만난 "조용한 부재".',
  },
  {
    name: '🗑️ cascade 가 머니 잔여물 검사까지 건너뛴다 (매출 있는 매장이 사라진다)',
    file: 'src/features/admin/api/admin-sellers/purge-seller.ts',
    find: "    const ords = await countOr('주문', 'SELECT COUNT(*) AS n FROM orders WHERE seller_id = ?', [sellerId]);\n    if (ords > 0) blockers.push(`주문 ${ords}건`);",
    replace: "    const ords = 0;",
    test: 'src/tests/unit/seller-purge-safety.test.ts',
    why:
      'cascade 는 상품·운영자·유저연결만 덮어야 한다. 주문 검사가 그 분기 안으로 들어가거나 사라지면 ' +
      '**매출이 있는 매장이 한 번에 사라진다** — 되돌릴 수 없고, 화면상 "정리됐다"로 보인다.',
  },
  {
    name: '🗑️ 매장 완전 삭제가 잔여물 검사를 건너뛴다 (되돌릴 수 없는 파괴)',
    file: 'src/features/admin/api/admin-sellers/purge-seller.ts',
    find: '    if (blockers.length > 0) {',
    replace: '    if (false) {',
    test: 'src/tests/unit/seller-purge-safety.test.ts',
    why:
      '거부 분기가 죽으면 상품·주문이 있는 매장도 그냥 지워진다. 되돌릴 수 없고, ' +
      '삭제 직후엔 화면상 "정리됐다"로 보여서 사고를 나중에야 안다.',
  },
  {
    name: '🗑️ 매장 완전 삭제가 super 권한 없이 열린다',
    file: 'src/features/admin/api/admin-sellers/purge-seller.ts',
    find: "adminSellersRoutes.delete('/sellers/:id/purge', cors(), requireAdminRole('super'), require2FA(), async (c) => {",
    replace: "adminSellersRoutes.delete('/sellers/:id/purge', cors(), async (c) => {",
    test: 'src/tests/unit/seller-purge-safety.test.ts',
    why:
      '파괴적 작업이 일반 어드민 토큰만으로 실행된다. 계정 하나가 새면 매장이 통째로 사라진다.',
  },
  {
    name: '🌇 일몰한 에이전시 API 가 워커에 다시 마운트된다',
    file: 'src/worker/index.ts',
    find: "app.route('/api/invite', inviteRewardRoutes);",
    replace: "app.route('/api/invite', inviteRewardRoutes);\napp.route('/api/agency', agencyRoutes);",
    test: 'src/tests/unit/agency-sunset-final.test.ts',
    why:
      '에이전시는 이 레포에서 **두 번** 일몰됐고(08-19 축소 · 08-31 커미션 폐지) 두 번 다 잔재가 남아 ' +
      '다음 세션이 "아직 쓰는 모델"로 읽었다. 09-04 완전 삭제 뒤에도 마운트 한 줄이면 되살아난다.',
  },
  {
    name: '🌇 일몰한 /agency 라우트가 앱에 다시 그려진다',
    file: 'src/App.tsx',
    // 🗑️ 2026-09-16: 앵커를 갱신했다. `/business` 랜딩(BusinessLandingPage)은 삭제됐고 그 경로는
    //    `/partners` 로 가는 리다이렉트만 남았다. 주입의 목적은 **`/agency` 라우트를 되살리는 것**이라
    //    앵커가 무엇이든 상관없다 — 살아 있는 줄이기만 하면 된다.
    find: '            <Route path="/business" element={<Navigate to="/partners" replace />} />',
    replace: '            <Route path="/agency" element={<Navigate to="/partners" replace />} />\n            <Route path="/business" element={<Navigate to="/partners" replace />} />',
    test: 'src/tests/unit/agency-sunset-final.test.ts',
    why:
      '중개사는 별도 대시보드가 아니라 셀러 대시보드를 쓴다(대표 확정). /agency 가 다시 생기면 ' +
      '같은 역할에 문이 둘이 되고, 그게 정확히 대표가 "헷갈리지 말자" 고 한 상태다.',
  },
  {
    name: '🕳️ 일몰이 소비자 친구초대까지 삼킨다',
    file: 'src/worker/index.ts',
    find: "app.route('/api/invite', inviteRewardRoutes);",
    replace: '/* referral 초대 마운트 제거 */',
    test: 'src/tests/unit/agency-sunset-final.test.ts',
    why:
      '에이전시 초대코드가 **같은 `/api/invite`** 에 얹혀 있었다. 이름만 보고 지우면 마이페이지의 ' +
      "'내 추천 링크'(GET /api/invite/my)가 통째로 죽는데, 화면엔 빈 카드로 보여 신고가 안 들어온다.",
  },
  {
    name: '이용권 상세 PC 제목이 사라진다',
    file: 'src/pages/GroupBuyDetailPage.tsx',
    find: '<DetailTitleHeader name',
    replace: '<span data-broken name',
    test: 'src/tests/unit/groupon-detail-map.test.ts',
    why:
      '2026-10-31 대표 "이용권 이름을 사진 밑으로"(08-19 1안 대체) — PC 제목은 갤러리 바로 아래에 있다. ' +
      '빠져도 화면은 멀쩡해 보여서 리뷰로는 안 걸린다.',
  },
  {
    name: '상세가 서버 raw 할인율로 되돌아간다(카드와 숫자가 갈린다)',
    file: 'src/pages/GroupBuyDetailPage.tsx',
    // 🩸 2026-08-31: `discountPct={displayDiscountPct}` 만으로는 더 이상 유일하지 않다 — 같은 날 신설된
    //    공용 상단바(DetailFloatingHeader)도 같은 prop 이름을 쓴다. 원래 대상인 **구매 박스**로 좁힌다.
    find: 'name={detail.name}\n          discountPct={displayDiscountPct}',
    replace: 'name={detail.name}\n          discountPct={detail.current_discount_pct}',
    test: 'src/tests/unit/groupon-detail-map.test.ts',
    why:
      '실측(2026-08-19, id 2846 정가 32,000→23,800): 홈 카드는 -26%, 상세는 할인 표시 없음이었다. ' +
      '가격 표시가 화면마다 다르면 UI 불일치가 아니라 **신뢰 문제**다. 되돌리면 조용히 다시 갈린다.',
  },
  {
    name: '/map 지도 위 컨트롤 오버레이가 PC 에서 되살아난다',
    file: 'src/pages/restaurant-map/MapTopBar.tsx',
    find: "'light-island lg:hidden absolute top-0",
    replace: "'light-island absolute top-0",
    test: 'src/tests/unit/groupon-detail-map.test.ts',
    why:
      '2026-08-19 대표 지시 — 검색·필터 칩을 왼쪽 리스트 상단으로 옮기고 지도는 지도만 보이게. ' +
      '오버레이가 되살아나면 좌측 패널과 **같은 컨트롤이 두 벌**이 되고 지도 상단이 다시 가려진다.',
  },
  {
    name: '죽은 사진을 그대로 보여 준다(카드가 빈 칸으로 남는다)',
    file: 'src/components/deal/DealCardMedia.tsx',
    find: 'const shown = dead.has(idx) ? (alive[0] ?? idx) : idx',
    replace: 'const shown = idx',
    test: 'src/tests/unit/deal-card-gallery.test.ts',
    why:
      '2026-08-19 라이브에 실제로 있었다 — 커버가 403 인데 갤러리 4장은 멀쩡한 상품(보드람치킨 id 2822). ' +
      '`cfImageOnError` 는 [리사이저 → 원본 → 숨김] 까지만 하므로 **에러도 안 나고 화면만 빈다.** ' +
      '대표가 "사진이 안 뜬다"고 말해 주기 전엔 아무도 모르는 종류라, 지워져도 조용히 되돌아간다.',
  },
  {
    name: '히어로 사진이 리사이저를 건너뛴다(첫 화면에 원본 1MB)',
    file: 'src/components/home/HomeHeroDefault.tsx',
    // 2026-08-19: 히어로가 어드민 지정 사진을 받게 되면서 변수명이 `photo.src` → `photoSrc` 로 바뀌었다.
    //   (`find` 가 소스에 없으면 이 검증은 **낡은 지도**로 판정돼 RED 가 뜬다 — 실제로 그렇게 잡혔다.)
    find: 'cfImage(photoSrc',
    replace: 'String(photoSrc',
    test: 'src/tests/unit/home-showcase.test.ts',
    why:
      '히어로는 화면 맨 위라 사진이 곧 첫인상이자 첫 바이트다. 2026-08-19 실측에서 카카오 CDN 원본이 ' +
      '**957KB** 였다 — 리사이저를 거치면 53KB 다. 원본 직결은 화면이 똑같이 보여서 리뷰로는 안 걸리고, ' +
      '느려진 것만 남는다(대표 신고 "사진 불러오는게 많이 느리네?" 가 정확히 그 증상이었다).',
  },
  {
    name: '홈 편성 섹션 시드가 전역 KV 워밍에서 빠진다(콜드 콜로에서 그 섹션만 스켈레톤)',
    file: 'src/worker/cron/cache-prewarm.ts',
    find: "  '/api/sections',                                                 // SECTIONS(홈 편성 섹션)",
    replace: '',
    test: 'src/tests/unit/home-seed-layers.test.ts',
    why:
      '홈 한 화면이 시드 **두 개**로 그려진다(피드 MAIN · 편성 섹션 SECTIONS). 그런데 SECTIONS 만 ' +
      '전역 KV 계층이 없어, 콜로 엣지가 cold 면 곧장 self-fetch 로 떨어지고 콜드 D1 이 타임아웃되면 ' +
      '**시드 없이** 내려갔다 → 그 섹션만 스켈레톤 + 클라 왕복(2026-08-27 대표 신고 "인기 이용권·숙소가 ' +
      '안 보인다"). 피드는 세 계층이 다 있어 멀쩡했고, **fail-soft 라 에러 로그도 안 남는다** — ' +
      '그래서 몇 주를 아무도 몰랐다.',
  },
  {
    name: '홈 편성 섹션 self-fetch 가 1500ms 로 되돌아간다(콜드에서 자주 끊긴다)',
    file: 'src/worker/utils/ssr-payload.ts',
    find: "    slot === 'SECTIONS'\n  ) return 2000;",
    replace: '  ) return 2000;',
    test: 'src/tests/unit/home-seed-layers.test.ts',
    why:
      '2000ms 는 2026-06-30 에 상세/셀러/큐레이터가 **정확히 같은 증상**(콜드 timeout → 스켈레톤 노출)으로 ' +
      '받은 처방인데 SECTIONS 만 그 목록에서 빠져 있었다. 되돌리면 홈 섹션이 다시 콜드 콜로에서 깜빡인다.',
  },
  {
    name: '홈 카드 preload 가 렌더와 다른 URL 을 만든다(같은 사진을 두 번 받는다)',
    file: 'src/components/home/HomeSections.tsx',
    find: 'const cardImgWidth = homeCardImgWidth(isLgViewport, isRowViewport, !rail)',
    replace: 'const cardImgWidth = isLgViewport ? 480 : 240',
    test: 'src/tests/unit/home-card-preload.test.ts',
    why:
      '워커가 홈 첫 화면 카드 사진을 `<link rel=preload as=image>` 로 미리 당긴다(2026-08-27 — ' +
      '사진 URL 은 이미 HTML 안에 있는데 React 가 <img> 를 만들 때까지 다운로드가 안 시작되던 병목). ' +
      '그런데 preload 는 **URL 이 byte-일치할 때만** 쓰인다 — 한 글자만 달라도 브라우저는 그걸 버리고 ' +
      '같은 사진을 다시 받는다. **에러도 없고 화면도 멀쩡한데 더 느려지고 트래픽만 두 배**가 된다. ' +
      '폭이 뷰포트로 갈리므로(2·3열 200 ↔ 4열 400) 특히 어긋나기 쉬워, 양쪽이 SSOT 상수를 읽게 했다.',
  },
  {
    name: '숙소 상세 사진만 여백이 생긴다(다른 상세는 풀블리드)',
    // 🔀 2026-10-12 재조준: 치수 클래스가 `shared/stay-head.ts`(SSOT)로 옮겨갔다 — 화면과 워커
    //    첫 화면이 같은 상수를 쓴다. 불변식은 그대로이고 앵커만 그 상수로 옮긴다.
    file: 'src/shared/stay-head.ts',
    find: "  heroWrap: 'relative -mx-4 -mt-5 lg:mx-0 lg:mt-0 bg-gray-100",
    replace: "  heroWrap: 'relative bg-gray-100",
    test: 'src/tests/unit/stay-detail-gallery-bleed.test.ts',
    why:
      '2026-08-30 대표 신고. 숙소는 갤러리를 본문과 같은 `px-4 py-5` 래퍼 **안**에 둬서, 같은 ' +
      '`DetailGallery` 를 쓰는데도 사진만 들여쓰기됐다(실측 390px: 공구 x[0..390] top 0 ↔ 숙소 ' +
      'x[16..374] top 20). 🔁 **숙소는 상세 개선에서 반복적으로 빠진다** — 2026-08-19 에도 같은 ' +
      '이유로 고쳤는데 그때는 제목·갤러리만 맞추고 바깥 여백을 놓쳤다. 되돌아가도 에러가 없고 ' +
      '**PC 에서는 티가 안 나서**(PC 는 원래 카드로 떠 있다) 폰으로 보기 전엔 아무도 모른다.',
  },
  {
    name: '히어로가 남의 사진(외부 호스트 데모)을 홈 얼굴로 쓴다',
    // 🚚 2026-08-29: 고르는 규칙이 `HomeHeroDefault` → `shared/home-hero-photo` 로 이사했다
    //   (워커가 히어로를 preload 하려면 **같은 사진**을 골라야 해서 SSOT 로 뽑았다).
    //   ⚠️ 그때 이 경로를 안 고쳐 CI 가 "낡은 지도" 로 잡아냈다 — 코드를 옮기면 주입 지도도 같이 옮긴다.
    file: 'src/shared/home-hero-photo.ts',
    // 🔁 2026-08-27: 예전엔 `slug.startsWith('demo-deal-')` 를 지웠다(=데모 전면 허용). 그런데
    //   그 금지가 라이브 카탈로그 100% 데모 상황에서 히어로를 영구 빈 색면으로 만들어, 규칙의 축을
    //   "데모냐" → "출처가 우리냐"로 옮겼다. 그래서 지켜야 할 선도 **출처 검사**로 옮긴다.
    find: 'if (!ownDemo && isOwnMedia(img)) ownDemo = hit',
    replace: 'if (!ownDemo) ownDemo = hit',
    test: 'src/tests/unit/home-showcase.test.ts',
    why:
      '홈 최상단 사진은 서비스의 얼굴이다. 남의 사진이 그 자리에 올라와도 **에러가 없고 그림도 멀쩡**해서 ' +
      '아무도 모른다 — 2026-08-04 에 데모 사진에 타사 워터마크 보도사진(YONHAP)이 섞여 있었다. ' +
      '그때 처방은 "데모 전면 금지"였는데, 라이브 카탈로그가 100% 데모가 되자 그 규칙이 히어로를 ' +
      '**영구 빈 색면**으로 만들었다(2026-08-27 대표 신고). 사고의 원인은 데모라는 사실이 아니라 ' +
      '**남의 사진**이었으므로, 금지의 축을 출처(우리 R2 인가)로 옮겼다. 이 검사가 사라지면 외부 호스트 ' +
      '사진이 다시 홈 얼굴이 된다 — 되돌아가는 곳이 정확히 원래 사고다.',
  },
  {
    name: '카드 캐러셀 화살표에서 preventDefault 를 없앤다(사진 넘기려던 클릭이 상세로 튄다)',
    file: 'src/components/deal/DealCardMedia.tsx',
    // ⚠️ 2026-08-27: 맨 `e.preventDefault()` 였는데 스와이프 배선이 들어오며 **같은 파일에 두 곳**이 됐다
    //   (화살표 · 스와이프 후 클릭 취소). 유일성 검사가 그걸 잡아 줬다 — 화살표 쪽으로 앵커한다.
    find: 'e.preventDefault()\n    e.stopPropagation()\n    step(delta)',
    replace: 'step(delta)',
    test: 'src/tests/unit/deal-card-gallery.test.ts',
    why:
      '카드 캐러셀은 `<Link>` **안**에 있다 — 화살표가 기본동작을 막지 않으면 사진을 넘기려는 클릭이 ' +
      '매번 상세 페이지로 튄다. 에러가 없고 화면도 멀쩡해서 **직접 눌러 보기 전엔 아무도 모르는** 종류다. ' +
      '2026-08-19 그루폰 카드 도입과 함께 들어온 안전장치라, 나중에 리팩토링하다 지워질 위험이 크다.',
  },
  {
    name: '맨 위 카드 prefetch 가 첫 화면 요청과 동시에 발사된다',
    file: 'src/pages/main-home/GroupBuyFeedCard.tsx',
    find: '      return runAfterLoad(() => { prefetch(p.id); prefetchDetailChunk() })',
    replace: '      return runAfterLoad(() => {})',
    test: 'src/tests/unit/home-boot-cost.test.ts',
    why:
      '이 주입은 **prefetch 를 통째로 없앤다** — 그러면 카드 클릭이 fetch 워터폴이 되는데(잠금표가 ' +
      '지키는 성질) 화면은 멀쩡해서 아무 신호가 없다. 미루기(2026-08-27 대표 승인)와 제거는 다르고, ' +
      '가드는 **둘 다** 잡아야 한다. ⚠️ 실제로 처음 짠 테스트는 이걸 통과시켰다 — 슬라이스 안에 ' +
      '아래 IntersectionObserver 가지의 같은 호출이 들어와서다. `run` 정의로 앵커해 교정했다.',
  },
  {
    name: '지역 선택 패널이 버튼에 붙어 화면 밖으로 나간다',
    file: 'src/pages/pc-home/PcHomeLocationBar.tsx',
    find: "isWide ? 'absolute left-0 top-[calc(100%+8px)] w-[520px]' : 'fixed left-2 right-2'",
    replace: "'absolute left-0 top-[calc(100%+8px)] w-[520px] max-w-[90vw]'",
    test: 'src/tests/unit/region-picker-viewport.test.ts',
    why:
      '2026-08-27 대표가 폰 스크린샷으로 신고한 실제 버그다. 패널이 버튼(모바일 헤더 오른쪽)에 붙어 ' +
      '오른쪽으로 삐져나가 **문서를 화면보다 넓게** 만들었다(실측 360→420 · 390→477 · 430→553). ' +
      '⚠️ 이 replace 는 `max-w-[90vw]` 를 되살리는데 **그게 정확히 안 통하던 방어책**이다 — 문서가 ' +
      '넓어지면 vw 도 같이 커져 자기를 못 잡는다. 그래서 이 회귀는 "화면밖 0px" 로 측정되고 ' +
      '**패널만 보면 멀쩡해 보인다** — 페이지가 밀리는 걸 봐야 안다. 눈으로 놓치기 쉬운 종류다.',
  },
  {
    name: '히어로 preload 가 보이지 않는 폭에서도 받는다',
    file: 'src/worker/utils/home-card-preload.ts',
    // 🎞️ 2026-09-28: 히어로 기본 미디어가 [사진 한 장] → [흐르는 띠]가 되면서 preload 도 타일을
    //   당긴다. 불변식(안 보이는 폭에서 받지 않는다)은 그대로라 앵커만 새 자리로 재조준했다.
    find: 'links.push(`<link rel="preload" as="image" fetchpriority="high" media="${HOME_HERO_MEDIA_QUERY}"',
    replace: 'links.push(`<link rel="preload" as="image" fetchpriority="high"',
    test: 'src/tests/unit/home-hero-preload.test.ts',
    why:
      '히어로 띠는 `hidden md:block` 이라 768px 미만에서 **보이지 않는다**. media 게이트를 빼면 ' +
      '폰이 96KB 를 헛되이 받는다 — 고치려던 것(늦게 뜬다)보다 나쁜 회귀인데 **PC 에서는 아무 차이가 ' +
      '없어 눈으로 못 잡는다.** ⚠️ 이 파일엔 카드 preload 도 있어 문자열이 겹친다 — 앵커는 히어로 쪽으로.',
  },
  {
    name: '히어로 preload URL 이 클라이언트 렌더와 어긋난다',
    file: 'src/worker/utils/home-card-preload.ts',
    // 🎞️ 2026-09-28: 당기는 대상이 타일로 바뀌었다. 같은 불변식(양쪽이 **같은 SSOT 함수**로 URL 을
    //   만든다)을 새 자리에 다시 건다 — 여기서 손으로 조립하면 그 순간 갈린다.
    find: 'const href = heroTileUrl(tile.src)',
    replace: "const href = cfImage(tile.src, { width: 400 })",
    test: 'src/tests/unit/home-hero-preload.test.ts',
    why:
      'preload 는 URL 이 **byte-일치할 때만** 쓰인다. 한쪽만 바뀌면 브라우저가 preload 를 ' +
      '버리고 같은 사진을 **두 번** 받는다 — 에러도 없고 화면도 멀쩡한데 더 느려지고 트래픽만 두 배다. ' +
      '눈으로는 절대 안 보이는 종류라 가드가 유일한 방어다(2026-08-22 에 실제로 900→1280 으로 바뀐 값이다).',
  },
  {
    name: 'PC 전용 헤더가 모바일에서도 렌더된다(CSS 로만 숨김)',
    file: 'src/components/main/DesktopTopNav.tsx',
    find: '  if (!isDesktop) return null',
    replace: '',
    test: 'src/tests/unit/pc-only-render-gate.test.ts',
    why:
      '2026-08-27 대표 폰 신고("로딩이 심각한 문제")의 실제 원인이다. 루트가 `hidden md:block` 이라 ' +
      '**CSS 는 숨기지만 React 는 다 만든다** — 라이브 프로파일에서 self 548ms 로 홈 최대였고 ' +
      'DOM 노드가 539→308(43%) 줄었다. ⚠️ 이 게이트를 지워도 **화면은 완전히 똑같다**(어차피 안 보인다) ' +
      '— 그래서 "불필요한 조건 같은데" 하고 지워지기 딱 좋고, 지워져도 아무 신호가 없다.',
  },
  {
    name: '카테고리 스크롤 화살표가 렌더마다 강제 리플로를 돈다',
    file: 'src/components/main/DesktopTopNav.tsx',
    find: '  }, [syncCatArrow, catLabelSig])',
    replace: '  })',
    test: 'src/tests/unit/home-boot-cost.test.ts',
    why:
      '2026-08-27 라이브 CPU 프로파일에서 **홈에서 가장 비싼 JS**(self 1,108ms)로 잡힌 실제 결함이다. ' +
      '의존성 배열이 없으면 렌더마다 `scrollWidth`/`clientWidth`/`scrollLeft` 를 읽어 강제 동기 레이아웃을 ' +
      '돌고 resize 리스너를 해제+재등록한다. **에러도 없고 화면도 멀쩡해서** 프로파일을 떠 보기 전엔 ' +
      '아무도 모른다 — dep 배열은 리팩토링 중 "어차피 매번 갱신해야 하니까"로 되돌아가기 쉽다.',
  },
  {
    name: '대표색 추출이 첫 페인트 한복판에서 동기로 돈다',
    file: 'src/pages/main-home/GroupBuyFeedCard.tsx',
    find: "if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 2000 })",
    replace: 'run()',
    test: 'src/tests/unit/home-boot-cost.test.ts',
    why:
      '`getImageData` 는 GPU→CPU 리드백을 강제한다. 사진 `onLoad` 안에서 동기로 돌면 첫 화면을 그리는 ' +
      '중에 카드 수만큼 그 비용을 낸다(2026-08-27 프로파일 self 166ms). 미루기는 한 줄이라 ' +
      '"간단하게" 되돌리기 쉬운데, 되돌아가도 **기능은 멀쩡히 동작해서** 아무 신호가 없다.',
  },
  {
    name: 'materialized 피드 캐시가 라이브 쿼리와 컬럼이 갈린다',
    file: 'src/worker/cron/group-buy-feed-cache.ts',
    find: "const dominantColorFrag = (withDominant: boolean) => withDominant ? 'p.dominant_color,' : ''",
    replace: 'const dominantColorFrag = (_withDominant: boolean) => \'\'',
    test: 'src/tests/unit/home-boot-cost.test.ts',
    why:
      '이 짝은 **이미 두 번 갈렸다** — `images`(2026-08-19 수습) · `dominant_color`(2026-05-28 에 라이브 ' +
      '쿼리에만 들어가고 캐시엔 3개월간 없었다). 홈 기본 피드는 이 캐시가 서빙하므로 캐시에 빠진 컬럼은 ' +
      '**소비자에게 영원히 안 간다**. 응답에 키가 아예 없을 뿐 에러가 없어서, 카드가 대표색을 매번 다시 ' +
      '뽑고 있어도 아무도 몰랐다.',
  },
  {
    name: '섹션 더보기가 쿼리를 잃는다(버튼이 통째로 사라진다)',
    file: 'src/components/home/section-more-href.ts',
    find: "const rawQuery = cut === -1 ? '' : moreHref.slice(cut)",
    replace: "const rawQuery = ''",
    test: 'src/tests/unit/section-more-href.test.ts',
    why:
      '이 한 줄에서 같은 신고가 **세 번** 났다(08-17 플래시 · 08-19 쿼리유실 · 08-27 버튼실종). ' +
      '`safeInternalPath` 는 경로 검증기이자 **쿼리 제거기**라, 그 결과에서 쿼리를 찾으면 이미 없다 — ' +
      '08-19 의 수정이 정확히 그래서 **한 번도 동작하지 않았고 소스만 고쳐진 것처럼 보였다.** ' +
      '쿼리가 죽으면 `/?sort=popular` 가 `/` 로 납작해지고, 죽은 링크 규칙에 걸려 버튼이 사라진다.',
  },
  {
    name: '쿼리가 붙은 더보기까지 죽은 링크로 친다(멀쩡한 버튼을 숨긴다)',
    file: 'src/components/home/section-more-href.ts',
    find: "return href === '' || href === '/'",
    replace: "return href === '' || href.startsWith('/')",
    test: 'src/tests/unit/section-more-href.test.ts',
    why:
      '"죽은 버튼은 없느니만 못하다"가 반대로 작동하면 **멀쩡한 버튼이 사라진다** — 2026-08-27 에 ' +
      '실제로 그렇게 됐다. 숨김 규칙은 맨 `/` 에만 걸려야 하고, 쿼리가 있으면 목적지가 있는 링크다.',
  },
  {
    name: '스와이프 후 클릭 취소가 사라진다(사진을 넘겼는데 상세로 튄다)',
    file: 'src/components/deal/DealCardMedia.tsx',
    find: 'if (!didSwipe.current) return',
    replace: 'if (true) return',
    test: 'src/tests/unit/deal-card-gallery.test.ts',
    why:
      '화살표와 **정확히 같은 사고**인데 손가락 쪽이다(2026-08-27 대표 지시로 스와이프 추가). ' +
      '터치를 떼면 브라우저가 클릭을 합성하는데, 카드가 `<Link>` 안이라 그 클릭이 그대로 상세로 간다 — ' +
      '즉 **사진을 넘길 때마다 페이지가 이동**한다. 이 가드가 없으면 폰에서 직접 문질러 보기 전엔 모른다.',
  },
  {
    name: '카드가 갤러리를 전부 미리 로드한다(첫 화면 트래픽 몇 배)',
    file: 'src/components/deal/DealCardMedia.tsx',
    find: 'if (!seen.has(i)) return null',
    replace: 'if (false) return null',
    test: 'src/tests/unit/deal-card-gallery.test.ts',
    why:
      '홈 한 화면에 카드가 50개다. 캐러셀 장면을 전부 `<img>` 로 만들면 **첫 화면 이미지 요청이 4배**가 된다 — ' +
      '이 레포가 로딩 최적화 잠금으로 지켜 온 값을 한 줄로 되돌리는 셈이다. 사용자가 실제로 넘긴 장면만 ' +
      '받는다는 규칙이라, 안 지켜져도 **화면은 똑같아 보여서** 리뷰로는 안 걸린다.',
  },
  {
    name: '공구가 킬스위치를 어드민 화면에서 뺀다(돈 새는 중에 멈출 손잡이가 사라진다)',
    // 🩸 2026-09-07: 머니 스위치 배열이 페이지에서 이 모듈로 빠졌다(페이지가 600줄 래칫에 닿았다).
    //   이 지도를 안 따라가면 "주입 대상을 못 찾음(낡은 지도)" 로 빨간불이 난다 — 실제로 났다.
    file: 'src/pages/admin-platform-settings/money-switch-fields.ts',
    find: "key: 'gb_pricing_enabled'",
    replace: "key: 'gb_pricing_REMOVED'",
    test: 'src/tests/unit/ops-gate-reachable.test.ts',
    why:
      '게이트를 만들어 놓고 **켜고 끌 화면을 안 만드는** 사고가 2026-08-03·08-12 에 세 번 났다. ' +
      '가장 나빴던 것이 `gb_pricing_enabled` — *"잘못된 공구가로 과소청구가 날 때 false 로 내려 즉시 상시가로 ' +
      '되돌린다"* 는 **긴급 킬스위치인데 당길 손잡이가 어느 화면에도 없었다**(돈이 새는 중에 멈출 방법 0). ' +
      '⚠️ 게이트가 OFF 인 것을 "안 켰다"로 읽으면 안 된다 — **"못 켰다"** 일 수 있고, 그 상태는 ' +
      '에러가 없어 아무도 모른다. 의도적으로 안 켤 게이트는 turn_on_when 에 "켜지 않는다"로 면제된다.',
  },
  {
    name: '내부 링크 가드에서 객체 리터럴 `to:` 패턴을 없앤다(칩·탭 링크가 다시 무검사)',
    file: 'scripts/check-internal-links.mjs',
    find: '\\bto:\\s*',
    replace: '\\bto_DISABLED:\\s*',
    test: 'src/tests/unit/internal-links-target-patterns.test.ts',
    why:
      '`check-internal-links` 는 "죽은 링크 0" 이라고 초록을 띄우지만 그 0 은 **정규식이 본 것 안에서의 0** 이다. ' +
      '2026-08-12 실측: JSX 속성 `to=` 만 보고 **객체 리터럴 `to: "/x"` 를 안 봤다** — 링크를 배열로 선언하고 ' +
      '`.map()` 으로 렌더하는 흔한 패턴(NotFoundPage 의 "인기 페이지 둘러보기", 각종 칩·탭 목록)이 통째로 ' +
      '사각지대였고, 패턴 한 줄을 지우면 검사 타깃이 **904 → 868** 로 준다(무검사 36건). ' +
      '⚠️ 이 패턴이 조용히 사라져도 가드는 계속 초록이라 **사람이 알아챌 신호가 전혀 없다** — 그래서 주입으로 고정한다.',
  },
  {
    name: '공정위 연도 파라미터를 `yr` 로 되돌린다(코드 11 로 다시 0건)',
    file: 'src/features/marketing/api/franchise-collect.ts',
    find: "export const FRANCHISE_YR_PARAM = 'jngBizCrtraYr'",
    replace: "export const FRANCHISE_YR_PARAM = 'yr'",
    test: 'src/tests/unit/ads-public-api-params.test.ts',
    why:
      '이 레인이 몇 달간 0건이던 진짜 원인이 **이 이름 하나**였다(포털 요청변수는 `jngBizCrtraYr`). ' +
      '2026-08-11 에 나는 자가치유가 2025·2026·2024 를 다 시도하고도 실패한 것을 보고 *"연도 가설 기각"* ' +
      '이라고 적었는데 **반만 맞았다** — 값이 아니라 **키**가 틀렸으니 어떤 값도 코드 11 이었다. ' +
      '⚠️ 이 환경은 `apis.data.go.kr` 프록시 차단이라 되돌아가도 **개발 중엔 아무 증상이 없다**(라이브에서만 0건).',
  },
  {
    name: '기업마당 주소를 옛 값으로 되돌린다(코드 12 로 다시 0건)',
    file: 'src/features/marketing/api/notice-scan.ts',
    find: "const BIZINFO_BASE = 'https://apis.data.go.kr/1421000/bizinfo'",
    replace: "const BIZINFO_BASE = 'https://apis.data.go.kr/1421000/hpsBnaSituService'",
    test: 'src/tests/unit/ads-public-api-params.test.ts',
    why:
      '옛 값은 주소·오퍼레이션이 **둘 다** 틀렸고, 게이트웨이는 그걸 코드 12 하나로만 답한다 — ' +
      '*주소 부재*와 *오퍼레이션 오타*가 구분되지 않아 몇 달간 원인을 못 좁혔다. ' +
      '대표가 공유한 포털 화면(2026-08-12)으로 확정된 값이라 **추측으로 되돌아가면 안 된다.**',
  },
  {
    name: '회차 퍼널을 UTC 로 묶는다(한국 기준 하루가 두 날로 갈린다)',
    file: 'src/features/marketing/api/influencer-collect-funnel.ts',
    find: 'export const kstDay = (ms: number): string => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10)',
    replace: 'export const kstDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10)',
    test: 'src/tests/unit/ads-collect-funnel.test.ts',
    why:
      '워커 런타임은 UTC 다. UTC 로 자르면 **한국 기준 하루가 두 날에 갈려** 일별 비교가 통째로 무의미해진다 — ' +
      '이 시계열의 존재 이유가 "어제와 오늘이 왜 다른가"인데 그 축이 어긋난다. ' +
      '이 레포가 반복해 틀린 자리라(CLAUDE.md 시각 규칙 · `check-utc-date-parse`) 경계값으로 못 박았다.',
  },
  {
    name: '회차 퍼널이 이전 값을 안 이어받는다(매 회차 리셋 — 시계열이 안 쌓인다)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: '    funnel: appendCollectFunnel(prev?.funnel, {',
    replace: '    funnel: appendCollectFunnel(undefined, {',
    test: 'src/tests/unit/ads-collect-funnel.test.ts',
    why:
      '`prev?.funnel` 을 안 넘기면 매 회차 빈 시계열로 시작해 **하루치 한 줄만 남는다** — 화면엔 값이 보이니 ' +
      '고장으로 안 읽히고, 다음 세션은 또 "기록이 없다"로 시작한다(2026-08-11 조사가 오래 걸린 이유가 정확히 그것). ' +
      '⚠️ 첫 초안의 주입은 `...(false ? {` 로 감싸는 것이었는데 **원본 문자열이 그대로 남아** 배선 검사가 계속 초록이었다 — ' +
      '되돌려-검증도 틀릴 수 있다는 걸 또 확인했다.',
  },
  {
    name: '나라장터 업체 레인이 코드 12 밖에서도 후보 오퍼레이션을 돌린다(예산 낭비)',
    file: 'src/features/marketing/api/nara-vendor-collect.ts',
    find: "    if (i === 0 && !r.items.length && r.code === '12' && !envOp) {",
    replace: '    if (i === 0 && !r.items.length && !envOp) {',
    test: 'src/tests/unit/ads-nara-vendor.test.ts',
    why:
      '코드 12(주소 부재)는 **오퍼레이션 오타와 구분되지 않아** 후보를 한 번 더 쏘는 게 맞다. 그런데 조건을 ' +
      '넓혀 키·트래픽·파라미터 오류에도 순회하면 **같은 실패를 N배로 반복**해 인보케이션당 50뿐인 ' +
      '서브리퀘스트를 잘 도는 레인에서 빼앗는다(공정위 레인에서 실제로 겪었다). ' +
      '⚠️ 이 레인은 바로 그 코드 12 를 "주소가 폐기됐다"로 오독해 2026-08-04 에 **통째로 삭제됐던** 것이다.',
  },
  {
    name: '나라장터 업체 레인에 회차 마감선이 없다(커서 전진 0 으로 같은 페이지 무한 반복)',
    file: 'src/features/marketing/api/nara-vendor-collect.ts',
    find: "    if (Date.now() >= runDeadline) { stoppedBy = 'deadline'; break }",
    replace: '    // (제거)',
    test: 'src/tests/unit/ads-nara-vendor.test.ts',
    why:
      '커서 저장이 루프 **뒤**에 있으므로, 마감선이 없으면 인보케이션 한도에 맞아 죽을 때 저장에 도달하지 ' +
      '못하고 다음 회차가 **같은 페이지를 또 훑는다(전진 0)**. 에러가 안 뜨니 "느린가 보다"로 읽힌다 — ' +
      'commerce(08-02)·quality(08-03)가 정확히 그렇게 조용히 멈췄고, **지워진 옛 버전의 이 레인에는 ' +
      '이 마감선이 없었다**(그래서 되살리면서 넣었다).',
  },
  {
    name: '레인 주기가 cron 과 알람에서 갈린다(증설이 조용히 발효 안 된다)',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: "      if (new Date().getUTCHours() % 4 !== 1) return { skipped: 'off_hour' }",
    replace: "      if (new Date().getUTCHours() !== 21) return { skipped: 'off_hour' }",
    test: 'src/tests/unit/ads-lane-cadence-parity.test.ts',
    why:
      '2026-08-10 에 대표 지시로 공고 스캔을 일 1회 → 4시간마다로 올렸는데, cron 게이트만 고쳤고 그 게이트는 ' +
      '`!laneAlarmDrivesEnrich(env)` 뒤에 있다(**라이브는 알람이 몬다**). 등록부는 `!== 21` 그대로라 ' +
      '**증설이 배포는 됐는데 한 번도 발효되지 않았다**(`ads_notice_stats`: last_run 21:00 · total_runs 11). ' +
      '에러도 경보도 없다 — 이 레포의 "실패가 아니라 조용한 부재" 클래스이고, 이번엔 대표가 요청한 기능 자체가 그렇게 사라졌다.',
  },
  {
    name: '상호 판정이 앰퍼샌드까지 잡는다(진짜 상호가 제목으로 오인된다)',
    file: 'src/features/marketing/api/company-classify.ts',
    find: "  if (/&(?:gt|lt|quot);|[|｜＞>《》＜<]/.test(n)) return true",
    replace: '  if (/&[a-z]{2,6};|[|｜＞>《》＜<]/.test(n)) return true',
    test: 'src/tests/unit/kr-phone-format.test.ts',
    why:
      '초안이 정확히 이 넓은 형태였고 **라이브에서 진짜 상호 14건을 오탐**했다 — `SM C&C 성수`(대형 ' +
      '광고대행사) · `S&K세무회계컨설팅` · `H&L 컴퍼니` · `한결 A&C`. `&amp;` 는 그냥 `&` 이고 ' +
      '앰퍼샌드는 상호에 흔하다. 여기서 오탐이 나면 **멀쩡한 업체가 이름을 사이트 이름으로 덮어쓰인다.** ' +
      '좁힌 규칙(breadcrumb 구분자)은 52→29건이 되고 그 29건은 전부 진짜 제목 파편이었다.',
  },
  {
    name: '엔티티 디코딩에서 앰퍼샌드를 먼저 푼다(이중 디코딩)',
    file: 'src/features/marketing/api/company-lead-hygiene.ts',
    find: "  return s\n    .replace(/&lt;/g, '<')",
    replace: "  return s\n    .replace(/&amp;/g, '&')\n    .replace(/&lt;/g, '<')",
    test: 'src/tests/unit/kr-phone-format.test.ts',
    why:
      '앰퍼샌드 디코딩을 **맨 앞으로** 옮긴다. 그러면 `&amp;lt;` 가 `&lt;` → `<` 로 **이중 디코딩**돼 ' +
      '원문에 없던 글자가 생긴다(이름이 조용히 변조된다). 유닛이 그 값을 직접 고정한다.\n' +
      '🩸 초안은 *주석만 지우는* 변형이었다 — 동작이 안 바뀌니 테스트가 통과했고 하네스가 ' +
      '"이 가드는 아무것도 안 지킨다"로 잡아 냈다. **주입은 반드시 동작을 바꿔야 한다.**',
  },
  {
    name: '변화율이 tier COALESCE 를 변화로 센다(등록부 이탈률이 부풀어 좁히기가 부당해 보인다)',
    file: 'src/features/marketing/api/reclassify-verdict-delta.ts',
    // ⚠️ 2026-08-17 병합 사고 흔적 — main 통합을 **유니온**으로 풀다가 이 객체에 `find`/`replace` 가
    //   **두 벌**이 됐다(HEAD 의 `written.tier` + main 의 옛 `after.tier`). JS 는 뒤엣것이 이기므로
    //   낡은 쪽이 실제 값이 되어 CI 가 "낡은 지도"로 잡았다 — **충돌 마커도 없고 파싱도 되는** 형태라
    //   더 위험하다. 유니온 해소는 *목록*엔 안전해도 **객체 리터럴 안**에선 이렇게 조용히 깨진다.
    find: '      || (before.tier == null && written.tier != null)',
    replace: '      || before.tier !== written.tier',
    test: 'src/tests/unit/reclassify-verdict-delta.test.ts',
    why:
      'UPDATE 가 `COALESCE(tier, ?)` 라 **옛 tier 가 있으면 안 바뀐다.** 그걸 변화로 세면 tier 가 이미 ' +
      '박힌 행이 전부 "판정이 달라졌다"로 잡혀 **변화율이 부풀고**, 그러면 "등록부도 규칙에 반응한다" 는 ' +
      '거짓 결론이 나와 **랩 좁히기(38일→2일)가 부당해 보인다.** 계측은 결론을 뒤집는 숫자다.',
  },
  {
    name: '최소 간격을 다시 시각의 짝수성으로(유실 회차가 영구 손실)',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: '    minIntervalHours: 2,\n    run: async (env) => {\n      if ((env as unknown as { ADS_COMMERCE_ENABLED?: string }).ADS_COMMERCE_ENABLED !== \'true\') return { skipped: \'gate_off\' }',
    replace: '    run: async (env) => {\n      if ((env as unknown as { ADS_COMMERCE_ENABLED?: string }).ADS_COMMERCE_ENABLED !== \'true\') return { skipped: \'gate_off\' }\n      if (new Date().getUTCHours() % 2 !== 0) return { skipped: \'odd_hour\' }',
    test: 'src/tests/unit/lane-min-interval.test.ts',
    why:
      '알람은 가끔 안 깨어난다. 짝수성 판정이면 부트의 재무장이 **홀수시에 착지해 그냥 skip** 되고 ' +
      '그 회차(~990건)가 영영 사라진다 — 자가치유가 돌았는데 아무것도 못 건진다. 실측(5일·짝수시 12칸): ' +
      '각 칸이 3~5일만 채워져 **무작위로 1/4 유실**, commerce 기준 하루 ~2,300건. 경과 시간 판정이면 ' +
      '다음 시간이 이어받는다(그때는 2시간이 지났으므로).',
  },
  {
    name: 'skip 회차에도 lastRunAt 을 찍는다(간격이 영원히 안 차 레인이 멎는다)',
    file: 'src/worker-ads/lane-alarm.ts',
    // 🔄 2026-08-18: 조건에 `(!entry || entry.ok)` 가 붙어 앵커를 갱신했다(실패 회차도 슬롯을 안 먹는다).
    //   이 주입이 지키는 것은 그대로 **"skip 은 안 찍는다"** 이므로 `due` 를 지우는 형태를 유지한다.
    find: '    if (runs < cap && due && (!entry || entry.ok || !retryable)) put.lastRunAt = t0',
    replace: '    put.lastRunAt = t0',
    test: 'src/tests/unit/lane-min-interval.test.ts',
    why:
      'skip 에도 시각을 찍으면 매 회차 기준점이 갱신돼 **경과가 영원히 N시간에 못 닿는다** — 간격 게이트가 ' +
      '스스로를 잠가 그 레인이 통째로 멎는다. 에러도 경보도 없이 조용히 0 이 되는 클래스라 특히 위험하다.',
  },
  {
    name: '에폭 은퇴를 승격 차단에 넣는다(자가치유가 막혀 30일 영구 배제)',
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: '  `NOT ((${AUTO_RETIRE_WHERE.f30}) OR (${AUTO_RETIRE_WHERE.barren}) OR (${AUTO_RETIRE_WHERE.yield}))`',
    replace: '  `NOT ((${AUTO_RETIRE_WHERE.f30}) OR (${AUTO_RETIRE_WHERE.barren}) OR (${AUTO_RETIRE_WHERE.yield}) OR (${AUTO_RETIRE_WHERE.epoch}))`',
    test: 'src/tests/unit/influencer-keyword-epoch.test.ts',
    why:
      '평생 카운터 셋은 재승격 시 조건이 그대로 참이라 차단이 필요하지만, **에폭은 승격 시 리셋**되므로 ' +
      'livelock 이 성립하지 않는다. 여기 넣으면 한 번 마른 키워드가 증거 유통기한(30일)까지 **영구 배제**된다 — ' +
      '대표가 2026-08-09 에 명시로 거부한 바로 그것이다. 겉보기엔 "더 안전해 보이는" 변경이라 더 위험하다.',
  },
  {
    name: '승격이 에폭을 리셋하지 않는다(재승격자가 즉시 재은퇴 — livelock)',
    file: 'src/features/marketing/api/influencer-keyword-promote.ts',
    find: "SET active = 1, activated_at = datetime('now'), epoch_runs = 0, epoch_saved = 0 WHERE id = ?",
    replace: "SET active = 1, activated_at = datetime('now') WHERE id = ?",
    test: 'src/tests/unit/influencer-keyword-epoch.test.ts',
    why:
      '에폭을 안 지우면 재승격자는 **은퇴시킨 그 에폭 그대로** 살아나 다음 회차에 즉시 다시 은퇴된다. ' +
      '한 번도 안 돌고 승격 슬롯만 태우는 순환 — 2026-08-09 에 평생 카운터로 겪은 livelock 과 같은 모양이다. ' +
      '리셋이 곧 "재도전은 백지에서" 이고, 그게 이 은퇴를 자가치유로 만드는 유일한 장치다.',
  },
  {
    name: '에폭 은퇴가 retired_at 을 안 찍는다(쿨다운이 무력 — churn 복귀)',
    file: 'src/features/marketing/api/influencer-keyword-store.ts',
    find: "UPDATE ad_discovery_keywords SET active = 0, retired_at = datetime('now') WHERE id IN",
    replace: 'UPDATE ad_discovery_keywords SET active = 0 WHERE id IN',
    test: 'src/tests/unit/influencer-keyword-epoch.test.ts',
    why:
      '`retired_at` 이 NULL 이면 쿨다운 조건이 항상 참이라 **갓 은퇴한 키워드가 다음 회차에 바로 재승격**된다. ' +
      '`hits DESC` 정렬이 옛 활성 키워드를 대기 큐 앞에 세우므로, 그 키워드는 8회 시험을 무한 반복하며 ' +
      '슬롯을 태운다 — 대기 11,720개가 밖에 있는 채로.',
  },
  {
    name: '🌱 신규 키워드 우선 자리를 뺀다(새 키워드가 72일을 기다린다)',
    file: 'src/features/marketing/api/company-keyword-pick.ts',
    // 2026-08-23: 자리 수가 고정 → 재고에 따라 스스로 넓히는 식으로 바뀌었다(같은 불변식, 새 표현).
    find: '    Math.max(FRESH_KEYWORD_SLOTS, Math.floor(batchSize * FRESH_MAX_SHARE))))',
    replace: '    0))',
    test: 'src/tests/unit/company-fresh-keyword-slots.test.ts',
    why:
      '실측: 활성 4,555 중 **미실행 3,279** · 커서 시간당 1.9칸 → 끝까지 72일. tier 우선 정렬만으로는 ' +
      '부족하다(새 키워드는 같은 tier 안에서 id 가 뒤라 맨 끝에 선다). 대표가 요청한 체험단 9개가 ' +
      '전부 그 줄 끝에 `last_run_at IS NULL` 로 있었다.',
  },
  {
    name: '우선 픽을 정렬(ORDER BY)로 구현한다(OFFSET 창에 건너뜀·중복)',
    file: 'src/features/marketing/api/company-keyword-pick.ts',
    find: "  const seen = new Set(kws.map(k => k.id))",
    replace: '  const seen = new Set()',
    test: 'src/tests/unit/company-fresh-keyword-slots.test.ts',
    why:
      '`last_run_at IS NULL` 을 ORDER BY 에 넣으면 키워드가 돌 때마다 순서가 바뀌어 OFFSET 창에 ' +
      '건너뜀·중복이 생긴다(이 블록의 원래 주석이 경고하는 바로 그것). 그래서 **앞에 끼워 넣고** ' +
      'id 중복만 제거한다 — dedup 이 빠지면 같은 키워드를 한 회차에 두 번 호출한다.',
  },
  {
    name: '🗄️ 감시가 이사 전 DB를 본다(바인딩 후 감시가 가장 먼저 눈이 먼다)',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: 'maybeAlertInflow(env, adsLeadsDb(env as never) as never)',
    replace: 'maybeAlertInflow(env, env.DB)',
    test: 'src/tests/unit/inflow-watchdog.test.ts',
    why:
      '`ad_influencer_leads`·`ad_company_leads` 는 `ADS_DB` 로 이사한다. `env.DB` 를 넘기면 대표가 ' +
      '바인딩을 붙이는 순간 "테이블이 없다"로 조용히 깨지고, 하필 **감시가 가장 먼저** 눈이 먼다 — ' +
      '그러면 다음 하락도 아무도 모른다.',
  },
  {
    name: '🩺 소진 레인을 실패로 싣는다(매일 "완료"를 경보로 보낸다)',
    file: 'src/features/marketing/api/lane-health-report.ts',
    find: '    .filter(h => h.runs > 0 && h.fails / h.runs >= REPORT_FAIL_RATIO)',
    replace: '    .filter(h => h.runs > 0 && (h.barren || h.fails / h.runs >= REPORT_FAIL_RATIO))',
    test: 'src/tests/unit/lane-health-report.test.ts',
    why:
      '소진(성공하는데 수확 0)은 손해가 아니라 **완료**다 — 매일 경보로 보내면 채널이 곧 무시당하고, ' +
      '그러면 정작 실패가 났을 때도 안 보인다. 소진은 `isBarren` 감속이 조용히 처리한다.',
  },
  {
    name: '레인 상태를 경보 없이도 붙인다(정상인 날에도 소음)',
    file: 'src/features/marketing/api/inflow-watchdog.ts',
    find: "        if (bad.length) lines.push('', '**레인 상태**', ...bad)",
    replace: "        lines.push('', '**레인 상태**', ...bad)",
    test: 'src/tests/unit/lane-health-report.test.ts',
    why:
      '실패한 레인이 없으면 한 줄도 안 늘어나야 한다. 빈 헤더만 매번 붙으면 경보가 길어지고, ' +
      '길어진 경보는 안 읽힌다 — 오경보와 같은 클래스의 실패다.',
  },
  {
    name: '📈 보강이 실패 중인 레인도 올린다(실패가 3배가 된다)',
    file: 'src/worker-ads/lane-alarm.ts',
    find: '      const accept = runs > 0 && laneCanAbsorb(hist)',
    replace: '      const accept = runs > 0',
    test: 'src/tests/unit/lane-boost.test.ts',
    why:
      '보강은 외부 API 를 더 두드리는 일이다. 이미 실패 중인 레인을 3배로 돌리면 얻는 것 없이 ' +
      '실패만 3배가 되고, 상대 쪽에서 보면 장애 중에 요청이 3배로 늘어난다.',
  },
  {
    name: '보강에 기한이 없다(켜진 채 잊혀 영구 증설이 된다)',
    file: 'src/worker-ads/lane-boost.ts',
    find: '  if (Number(b.until) <= now) return 0',
    replace: '  // 기한 무시',
    test: 'src/tests/unit/lane-boost.test.ts',
    why:
      '기한이 없으면 감시가 멎어도 보강이 남는다 — 사람이 모르는 채 외부 호출이 3배로 유지된다. ' +
      '이 레포가 반복해 온 "켜 놓고 잊는" 클래스이고, 유효기간이 그 클래스를 구조적으로 막는다.',
  },
  {
    name: '회복해도 보강을 안 걷는다(한 번 오르면 영구)',
    file: 'src/worker-ads/lane-boost-apply.ts',
    find: 'runs=${runs > 1 ? runs : 0}',
    replace: 'runs=${runs}',
    test: 'src/tests/unit/lane-boost.test.ts',
    why:
      '올리기만 하고 안 내리면 제어 루프가 아니라 일회성 증설이다. 회복 시 0 을 보내는 것이 ' +
      '이 호출의 절반이다(조이기·감속과 같은 대칭).',
  },
  {
    name: '🔒 인플루언서 collect 를 보강 대상에 넣는다(대표 확인 사항을 자동화가 넘본다)',
    file: 'src/worker-ads/lane-boost.ts',
    find: "  company: ['collect-company'],",
    replace: "  company: ['collect-company'], influencer: ['collect'],",
    test: 'src/tests/unit/lane-boost.test.ts',
    why:
      '그 레인의 `runsPerHour: 1` 은 **직접 크롤 차단 리스크** 때문에 정해진 값이고, CLAUDE.md 가 ' +
      '"올리려면 대표 확인" 이라고 명시했다. 공식 API 쿼터 문제인 collect-company 와 성격이 다르다 — ' +
      '자동 루프가 넘볼 자리가 아니다.',
  },
  {
    name: '🩸 재시도 상한을 failStreak(예외 전용)으로 센다 — 정작 필요할 때 안 걸린다',
    file: 'src/worker-ads/lane-alarm.ts',
    find: 'failStreakFromHistory(runHistory) <= RETRY_MAX_FAIL_STREAK',
    replace: 'nextFail <= RETRY_MAX_FAIL_STREAK',
    test: 'src/tests/unit/lane-adaptive-interval.test.ts',
    why:
      '2026-08-19 라이브: commerce 가 4회 연속 실패한 직후인데 `fail_streak: 0` 이었다 — 그 카운터는 ' +
      '**예외를 던진 회차만** 세는데 실제 장애는 예외 없이 `diag.error` 로만 온다. ' +
      'failStreak 에 상한을 걸면 그 상한이 **정작 필요한 경우에 한 번도 안 걸린다.**',
  },
  {
    name: '🌵 마른 레인 감속을 뺀다(0건에 CPU·서브리퀘스트를 계속 쓴다)',
    file: 'src/worker-ads/lane-adaptive-interval.ts',
    find: '  if (isBarren(history)) return base * BARREN_INTERVAL_MULT',
    replace: '  if (false) return base * BARREN_INTERVAL_MULT',
    test: 'src/tests/unit/lane-adaptive-interval.test.ts',
    why:
      '실측: storeinfo 가 1,700/일 → 0 으로 소진됐는데도 2시간마다 계속 돈다. 얻는 건 0인데 ' +
      '희소 자원(서브리퀘스트·CPU)을 써서 **실제로 캐는 레인의 예산을 갉는다.**',
  },
  {
    name: '실패를 마름으로 센다(장애 때 주기를 늘려 회복을 늦춘다)',
    file: 'src/worker-ads/lane-adaptive-interval.ts',
    find: '  const ran = history.filter(r => r && r.ok && typeof r.n === \'number\')',
    replace: "  const ran = history.filter(r => r && typeof r.n === 'number')",
    test: 'src/tests/unit/lane-adaptive-interval.test.ts',
    why:
      '실패(고장)와 소진은 처방이 정반대다 — 고장은 재시도, 소진은 감속. 섞으면 외부 API 가 잠깐 ' +
      '죽었을 때 주기를 3배로 늘려 **복구를 스스로 늦춘다.**',
  },
  {
    name: '🎯 발송 가능 축을 감시에서 뺀다(총량만 보면 지표가 안 보인다)',
    file: 'src/features/marketing/api/inflow-watchdog.ts',
    find: "    axes.push({ key: 'sendable_influencer', label: '발송가능(인플루언서)', v: sendable.sendable_influencer || null })",
    replace: '',
    test: 'src/tests/unit/inflow-watchdog.test.ts',
    why:
      'CLAUDE.md 가 못 박은 유일한 성공 지표는 "제안 보낼 수 있는 리드 수"다. 총량은 늘어도 ' +
      '수율 낮은 축만 늘면 발송 가능 리드는 제자리다(실측: youtube 38.3% vs commerce 13.2%).',
  },
  {
    name: '누계 감소를 하락으로 센다(반송 억제 청소 때마다 경보)',
    file: 'src/features/marketing/api/inflow-watchdog.ts',
    find: '    out.push({ d: days[i], n: Math.max(0, cur - prev) })',
    replace: '    out.push({ d: days[i], n: cur - prev })',
    test: 'src/tests/unit/inflow-watchdog.test.ts',
    why:
      '반송 억제(`ad_email_suppress`)로 이메일이 비워지면 누계가 줄 수 있다. 그건 "발굴이 멈췄다"가 ' +
      '아니라 "정리했다"이고, 하락으로 세면 청소할 때마다 경보가 떠 채널이 무시당한다.',
  },
  {
    name: '⚡ 벌크 전진이 첫 분류 행까지 건너뛴다(영영 미분류로 남는다)',
    file: 'src/features/marketing/api/reclassify-registry-fastpath.ts',
    find: "  + ` AND category IS NOT NULL AND COALESCE(classified_v, 0) < ? AND id > ?`",
    replace: "  + ` AND COALESCE(classified_v, 0) < ? AND id > ?`",
    test: 'src/tests/unit/reclassify-registry-fastpath.test.ts',
    why:
      '`classify_confidence = \'registry\'` 와 `category IS NOT NULL` 이 이 최적화의 안전핀이다 — ' +
      '건너뛰는 것이 *재판정*이지 *첫 판정*이 아님을 보장한다. 빠지면 한 번도 분류 안 된 행에 ' +
      '도장만 찍혀 영영 분류되지 않는다(에러 없는 부재).',
  },
  {
    name: '표본이 바뀌어도 벌크를 강행한다(규칙 변경이 등록부에 안 닿는다)',
    file: 'src/features/marketing/api/reclassify-registry-fastpath.ts',
    find: "  if (regChanged > 0) return { allow: false, reason: `등록부 판정이 바뀌는 중(${regChanged}/${regSeen}) — 전수 재판정 유지` }",
    replace: '  // 표본 무시',
    test: 'src/tests/unit/reclassify-registry-fastpath.test.ts',
    why:
      '"등록부는 안 바뀐다"를 상수로 믿으면, 앞으로 규칙이 등록부를 흔드는 순간 그 변경이 조용히 ' +
      '반영되지 않는다. 매 회차 표본이 그 판단 근거를 새로 만드는 것이 이 설계의 핵심이다.',
  },
  {
    name: '벌크 UPDATE 실패에도 커서를 옮긴다(그 구간이 영영 미분류)',
    file: 'src/features/marketing/api/reclassify-registry-fastpath.ts',
    find: '  if (done) { return { cursor: Number(span.m), reason: `${d.reason} · ${span.n}행` } }',
    replace: '  { return { cursor: Number(span.m), reason: `${d.reason} · ${span.n}행` } }',
    test: 'src/tests/unit/reclassify-registry-fastpath.test.ts',
    why:
      '커서만 넘어가고 도장은 안 찍히면 그 5,000행은 다음 랩(며칠 뒤)까지 미분류로 남는다. ' +
      '실패를 성공처럼 취급하는 것이 이 레포가 반복해 온 사고 모양이다.',
  },
  {
    name: '🐕 유입 감시에서 B2B 축을 뺀다(−70% 가 또 6일간 안 잡힌다)',
    file: 'src/features/marketing/api/inflow-watchdog.ts',
    find: "  { key: 'company', label: '업체(B2B)', table: 'ad_company_leads',",
    replace: "  { key: 'company_disabled', label: '업체(B2B)', table: 'ad_influencer_leads',",
    test: 'src/tests/unit/inflow-watchdog.test.ts',
    why:
      '기존 경보는 인플루언서 전용이었고, 정작 −70% 로 무너진 건 B2B 였다(13,409 → 4,223, 6일간 무음). ' +
      'B2B 축이 빠지면 이 모듈의 존재 이유가 사라진다.',
  },
  {
    name: '날짜 구멍을 0 으로 안 채운다(완전 정지가 "정상"으로 읽힌다)',
    file: 'src/features/marketing/api/inflow-watchdog.ts',
    find: '    out.push({ d, n: by.get(d) ?? 0 })',
    replace: '    if (by.has(d)) out.push({ d, n: by.get(d) ?? 0 })',
    test: 'src/tests/unit/inflow-watchdog.test.ts',
    why:
      '수집이 0이면 GROUP BY 결과에 그 날짜가 **아예 안 나온다**. 구멍을 안 채우면 최근 3일이 ' +
      '예전 잘 되던 날들로 채워져 완전 정지가 "정상"이 된다 — 에러 없이 조용히 틀리는 그 클래스다.',
  },
  {
    name: '오늘(진행 중인 날)을 판정에 넣는다(매일 아침 오경보)',
    file: 'src/features/marketing/api/inflow-watchdog.ts',
    find: '  for (let i = span; i >= 1; i--) {',
    replace: '  for (let i = span; i >= 0; i--) {',
    test: 'src/tests/unit/inflow-watchdog.test.ts',
    why:
      '진행 중인 날은 항상 낮다. 넣으면 매일 아침 "하락" 경보가 뜨고, 그 채널은 곧 무시당한다 — ' +
      '오경보는 감시의 고장이지 부작용이 아니다.',
  },
  {
    name: '먼 기준선을 뺀다(완만한 하락이 창 비교를 빠져나간다)',
    file: 'src/features/marketing/api/inflow-watchdog.ts',
    find: '  const baseline = Math.max(near ?? 0, far ?? 0) || null',
    replace: '  const baseline = near',
    test: 'src/tests/unit/inflow-watchdog.test.ts',
    why:
      '천천히 내려가면 **기준선도 같이 내려간다** — 어제와 비교하면 어제도 나쁘다. 실측 인플루언서 ' +
      '하락이 직전 7일 기준으로는 76%(무경보)였다. 먼 기준선이 그 사각지대를 닫는다.',
  },
  {
    name: '기준선을 평균으로 바꾼다(17배 스파이크 하나가 이후를 전부 하락으로 만든다)',
    file: 'src/features/marketing/api/inflow-watchdog.ts',
    find: '  const s = [...xs].sort((a, b) => a - b)',
    replace: '  return xs.reduce((a, b) => a + b, 0) / xs.length; const s = [...xs].sort((a, b) => a - b)',
    test: 'src/tests/unit/inflow-watchdog.test.ts',
    why:
      '이 시스템의 일별 진폭은 17배다(07-21 12,533 vs 07-30 1건). 평균 기준선이면 스파이크 하나가 ' +
      '기준선을 들어 올려 그 뒤 정상 구간이 전부 "하락"으로 보인다.',
  },
  {
    name: '무너진 동안 매일 경보를 보낸다(채널이 곧 무시당한다)',
    file: 'src/features/marketing/api/inflow-watchdog.ts',
    find: '        if (!escalated) continue',
    replace: '        if (false) continue',
    test: 'src/tests/unit/inflow-watchdog.test.ts',
    why:
      '같은 사실을 매일 반복해 보내면 사람은 그 채널을 끈다. 그러면 **다음에 진짜로 다른 것이 ' +
      '무너졌을 때도** 안 보인다 — 감시가 스스로를 무력화하는 경로다.',
  },
  {
    name: '실패 재시도에 상한이 없다(영구 장애 소스를 하루 24번 두드린다)',
    file: 'src/worker-ads/lane-alarm.ts',
    find: '    const retryable = failStreakFromHistory(runHistory) <= RETRY_MAX_FAIL_STREAK',
    replace: '    const retryable = true',
    test: 'src/tests/unit/lane-adaptive-interval.test.ts',
    why:
      '`nextWakeAt` 은 회차를 쓴 뒤엔 다음 정시로 잡으므로 failStreak 백오프가 이 경로엔 안 걸린다. ' +
      '상한이 없으면 죽은 소스를 영원히 하루 24번 두드린다 — 서브리퀘스트는 이 시스템의 희소 자원이다.',
  },
  {
    name: '🔁 주기 자가조율을 고정 상수로 되돌린다(잘 돌아도 확대가 없다)',
    file: 'src/worker-ads/lane-alarm.ts',
    find: 'adaptiveIntervalHours(lane.minIntervalHours ?? 0, prevHistory)',
    replace: 'lane.minIntervalHours ?? 0',
    test: 'src/tests/unit/lane-adaptive-interval.test.ts',
    why:
      'B2B 수집은 회차당 수확(~990)이 CPU 가드에 막혀 못 올리고, 남은 손잡이는 주기뿐이다. ' +
      '고정 상수로 되돌리면 소스가 98% 신규를 주고 있어도 하루 12회에 영원히 갇힌다.',
  },
  {
    name: '실패한 회차가 슬롯을 먹는다(다음 간격까지 통째로 버려진다)',
    file: 'src/worker-ads/lane-alarm.ts',
    find: 'if (runs < cap && due && (!entry || entry.ok || !retryable)) put.lastRunAt = t0',
    replace: 'if (runs < cap && due) put.lastRunAt = t0',
    test: 'src/tests/unit/lane-adaptive-interval.test.ts',
    why:
      '2026-08-18 00:00 회차가 외부 API 네트워크 오류로 0건이었는데 스탬프가 찍혀 01:00 이 통째로 ' +
      '유휴가 됐고 02:00 에야 982건을 받았다. 실패한 회차에 자리를 내주면 그 슬롯(≈1,000건)은 영영 못 찾는다.',
  },
  {
    name: '조인 간격을 ceil 대신 floor 로 계산한다(외부 호출이 3배까지 튄다)',
    file: 'src/worker-ads/lane-adaptive-interval.ts',
    find: 'Math.max(MIN_INTERVAL_HOURS, Math.ceil(base / 2))',
    replace: 'Math.max(MIN_INTERVAL_HOURS, Math.floor(base / 2))',
    test: 'src/tests/unit/lane-adaptive-interval.test.ts',
    why:
      'base 3 이 floor 로 1 이 되면 하루 8회 → 24회로 **3배**다. 공공 API 일일 한도를 모르는 상태에서 ' +
      '두 배는 감수하기로 한 위험이고 세 배는 아니다. 지금 모든 레인이 base 2 라 겉으론 같아 보이는 것이 함정이다.',
  },
  {
    name: '신규율 게이트를 뺀다(마른 소스를 두 배로 두드린다)',
    file: 'src/worker-ads/lane-adaptive-interval.ts',
    find: '  if (nov == null || nov < TIGHTEN_MIN_NOVELTY) return base',
    replace: '  if (false) return base',
    test: 'src/tests/unit/lane-adaptive-interval.test.ts',
    why:
      '소진된 레인(storeinfo 실측: found 50 · saved 0)은 오류가 없어 무사고로 보인다. 신규율 게이트가 ' +
      '없으면 그런 레인까지 조여져 **중복만 두 배**로 긁는다 — 얻는 것 없이 외부 호출만 늘어난다.',
  },
  {
    name: '🚰 대기 큐 배수를 뺀다(자리가 열려도 이번 회차 태그만 들어간다)',
    file: 'src/features/marketing/api/influencer-keyword-promote.ts',
    find: "      ORDER BY hits DESC LIMIT ?`)\n      .bind(AUTO_PROMOTE_HITS, Math.min(QUEUE_SCAN_MAX, left * QUEUE_OVERFETCH))",
    replace: "      ORDER BY hits DESC LIMIT 0`)\n      .bind(AUTO_PROMOTE_HITS, Math.min(QUEUE_SCAN_MAX, left * QUEUE_OVERFETCH))",
    test: 'src/tests/unit/ads-promote-queue-drain.test.ts',
    why:
      '이걸 빼면 승격 후보가 다시 `keyword IN (이번 회차 해시태그)` 로 묶인다 — 대기 11,720개는 ' +
      '같은 태그가 우연히 재채굴될 때만 뽑히는 **큐 아닌 큐**로 돌아간다. 2026-08-18 실측에서 ' +
      '39.8건/회차짜리 협찬·체험단 후보 34개가 그 상태로 놀고 있었다(기존 활성 평균 16.4).',
  },
  {
    name: '빈 회차에 조기 반환한다(자리가 비어 있어도 큐를 안 본다)',
    file: 'src/features/marketing/api/influencer-keyword-promote.ts',
    find: '  if (topTags.length) await DB.batch(topTags.map',
    replace: '  if (!topTags.length) return { promoted }\n  if (topTags.length) await DB.batch(topTags.map',
    test: 'src/tests/unit/ads-promote-queue-drain.test.ts',
    why:
      '대기 큐 배수는 **이번 회차가 무엇을 채굴했는지와 무관해야** 한다. 조기 반환이 있으면 ' +
      '태그를 못 캔 회차엔 자리가 남아도 아무도 안 들어간다 — 그게 "큐"가 아니게 되는 지점이다.',
  },
  {
    name: '🎞️ 회차 이력을 안 남긴다(유실↔실패를 다시 못 가른다)',
    file: 'src/worker-ads/lane-alarm.ts',
    find: "          put.bind(`${LANE_RUNS_KEY}:${this.lane}`, serializeRunHistory(runHistory)),",
    replace: '',
    test: 'src/tests/unit/lane-run-history.test.ts',
    why:
      '2026-08-17 에 매장/업체 수집의 빈 칸을 "알람 유실"로 단정했다가, 다음 날 실측에서 ' +
      '**레인은 돌았고 외부 API 가 네트워크 오류**였음이 드러났다. 마지막 1건만 남기면 나머지 칸이 ' +
      '유실인지 실패인지 구조적으로 알 수 없다 — 이 줄이 그 구분을 만든다.',
  },
  {
    name: 'skip 회차도 이력에 쌓는다(12칸이 skip 으로 차서 돈 회차가 밀려난다)',
    file: 'src/worker-ads/lane-run-history.ts',
    find: "  if (!error && s && typeof s.skipped === 'string') return null",
    replace: '  // skip 도 남긴다',
    test: 'src/tests/unit/lane-run-history.test.ts',
    why:
      '간격 게이트에 걸린 회차는 매시간 발생한다. 그것까지 남기면 12칸이 skip 으로 가득 차서 ' +
      '정작 보려던 "실제로 돈 회차"가 밀려난다 — 이력이 스스로를 지운다.',
  },
  {
    name: 'diag.error 만 있는 실패를 성공으로 센다(조용한 0건이 정상으로 보인다)',
    file: 'src/worker-ads/lane-run-history.ts',
    find: '  const e = error || softErr',
    replace: '  const e = error',
    test: 'src/tests/unit/lane-run-history.test.ts',
    why:
      '라이브 실측의 실패는 예외가 아니었다 — 34.9초 정상 종료 + found 0 + `diag.error` 였다. ' +
      '예외만 실패로 세면 그 회차는 "성공인데 0건"으로 남아, 다시 원인을 못 찾는다.',
  },
  {
    name: '스탬프를 다시 잘라 쓴다(라이브에서 JSON 이 실제로 깨졌던 그 코드)',
    file: 'src/worker-ads/lane-alarm.ts',
    find: '          }, stats ? JSON.parse(JSON.stringify(stats)) : null)),',
    replace: '            stats: stats ? JSON.parse(JSON.stringify(stats)) : null,\n          }).slice(0, 2000)),',
    test: 'src/tests/unit/lane-run-history.test.ts',
    why:
      '2026-08-18 실측: `collect`·`scan-notices` 스탬프가 **정확히 2000자**로 잘려 파싱 불가였다. ' +
      '`collect` 는 인플루언서 발굴 본체라 그 값을 읽는 쪽이 전부 조용히 실패하고 있었다. ' +
      '자르는 대신 가장 큰 조각(stats)을 통째로 빼야 한다.',
  },
  {
    name: '🩸 변화율이 기록값 대신 classifyLead 날것을 본다(라이브에서 실제로 난 오계상)',
    file: 'src/features/marketing/api/company-discovery.ts',
    find: "      lead_type: registry && c.lead_type === 'unknown' && !suspect ? 'partner' : c.lead_type,",
    replace: '      lead_type: c.lead_type,',
    test: 'src/tests/unit/reclassify-verdict-delta.test.ts',
    why:
      '**2026-08-17 라이브에서 실제로 난 사고다.** 호출부는 `classifyLead` 결과를 그대로 안 쓴다 — ' +
      '등록부는 `unknown → partner` 로 매핑해서 쓴다. 그 매핑을 빼고 날것으로 비교하면 등록부 행 ' +
      '대부분(원래 partner · 기록값도 partner)이 **"바뀜"으로 오계상**돼 실측이 `reg 8,333/8,500 = 98%` ' +
      '라는 거짓값을 냈다. 그 숫자로 판단했으면 **랩 좁히기(38일→2일)를 근거 없이 포기**했을 것이다.\n' +
      '⚠️ 이 주입은 동작도 바꾼다(등록부에 unknown 이 기록된다) — 계측 버그가 곧 데이터 버그였다는 뜻.',
  },
  {
    name: '오염된 옛 세대 누계를 그대로 이어받는다(비율이 두 세대의 혼합이 된다)',
    file: 'src/features/marketing/api/reclassify-verdict-delta.ts',
    find: '  const p = Number(raw.v) === VERDICT_DELTA_VERSION ? raw : {}',
    replace: '  const p = raw',
    test: 'src/tests/unit/reclassify-verdict-delta.test.ts',
    why:
      '비교 규칙이 바뀌면 옛 값과 새 값은 **다른 것을 센 숫자**다. 더하면 어느 쪽도 아닌 비율이 되고, ' +
      'v1 이 쌓은 8,333/8,500(98%) 위에 새 값이 얹히면 **한참 동안 거짓 결론이 유지된다** — 새 표본이 ' +
      '옛 누계를 넘어서야 겨우 씻긴다.',
  },
  {
    name: '변화율 분모에 첫 분류를 넣는다(새 행이 전부 "바뀜"으로 잡힌다)',
    file: 'src/features/marketing/api/reclassify-verdict-delta.ts',
    find: '  if (!(Number(classifiedV) > 0)) { d.first++; return }',
    replace: '  if (false) { d.first++; return }',
    test: 'src/tests/unit/reclassify-verdict-delta.test.ts',
    why:
      '처음 분류되는 행은 이전 판정이 없어 **무조건 "달라졌다"** 로 잡힌다. 그걸 분모에 넣으면 ' +
      '변화율이 유입량에 끌려다녀 **규칙 변화와 무관한 숫자**가 된다 — 재려던 것을 못 재게 된다.',
  },
  {
    name: '변화율을 회차마다 덮어쓴다(표본이 250건에 갇혀 누적이 무의미)',
    file: 'src/features/marketing/api/reclassify-verdict-delta.ts',
    find: '    delta: mergeDelta(prevDelta, s.delta),',
    replace: '    delta: s.delta,',
    test: 'src/tests/unit/reclassify-verdict-delta.test.ts',
    why:
      '회차당 250행이라 **한 회차 표본으로는 96%/4% 를 가를 수 없다.** 덮어쓰면 계측이 도는 것처럼 ' +
      '보이면서(값이 매시간 갱신된다) 실제로는 마지막 250건만 남는다 — 조용히 틀린 근거로 ' +
      '38일짜리 구조를 바꾸게 된다.',
  },
  {
    name: '위생 스윕이 매칭 0 인 창을 완료로 읽는다(뒤쪽 결함이 영영 남는다)',
    file: 'src/features/marketing/api/company-hygiene-sweep.ts',
    find: '  const done = hi >= maxId',
    replace: '  const done = rows.length === 0',
    test: 'src/tests/unit/company-hygiene-sweep.test.ts',
    why:
      '결함은 30만 행 중 900건이라 **대부분의 창이 매칭 0** 이다. 그걸 완료로 읽으면 스윕이 첫 창에서 ' +
      '끝나고 도장을 찍어 **다시는 안 돈다** — 에러도 카운터 변화도 없이 조용히 끝난다. ' +
      '완주 판정은 매칭 건수가 아니라 **테이블 끝(MAX(id))** 이어야 한다.',
  },
  {
    name: '위생 스윕 실패가 재분류 본업을 막는다',
    file: 'src/features/marketing/api/reclassify-lane.ts',
    find: '  const hygiene = await sweepCompanyHygiene(adsLeadsDb(env)).catch(() => null)',
    replace: '  const hygiene = await sweepCompanyHygiene(adsLeadsDb(env))',
    test: 'src/tests/unit/company-hygiene-sweep.test.ts',
    why:
      '부가 작업이 본업을 죽이면 안 된다. 스윕이 던지면 **재분류 레인 전체가 그 회차를 통째로 잃고**, ' +
      '이 레인은 시간당 1회뿐이라 손실이 곧 하루치다.',
  },
  {
    name: '국번 술어가 정상 번호까지 잡는다(멀쩡한 행을 매 회차 헛돌린다)',
    file: 'src/features/marketing/api/company-hygiene-sweep.ts',
    find: "    OR (phone LIKE '01%'  AND phone NOT LIKE '01_-%')",
    replace: "    OR (phone LIKE '01%')",
    test: 'src/tests/unit/company-hygiene-sweep.test.ts',
    why:
      '술어는 *좁히개* 라 위양성이 무해해 보이지만, 010 전체가 잡히면 **회차 예산이 멀쩡한 행으로 채워져** ' +
      '진짜 결함이 뒤로 밀린다(스윕이 사실상 랩으로 되돌아간다). 실제 SQLite 로 정상 모양을 고정한다.',
  },
  {
    name: 'webkr 이름 확인을 다시 신뢰도로 거른다(evidence 158건이 영영 확인 밖)',
    file: 'src/features/marketing/api/enrich-name-heal.ts',
    find: '        AND COALESCE(name_verified, 0) = 0',
    replace: "        AND classify_confidence IN ('none', 'keyword')",
    test: 'src/tests/unit/kr-phone-format.test.ts',
    why:
      '`evidence` 는 *"이름에 업종어가 있다"* 는 뜻이지 *"진짜 상호다"* 가 아니다 — 페이지 제목에도 ' +
      '업종어는 흔하다(`골목상권 분포`·`현장교육 > 현장교육조회`). 실측 778건 중 **158건**이 그 필터 ' +
      '때문에 영영 확인 대상 밖이었다. webkr 은 이름 출처가 **검색결과 제목**이라 신뢰도로 거를 근거가 ' +
      '처음부터 없다 — 전수 1회가 맞고, `name_verified` 도장이 그 1회를 보장한다.',
  },
  {
    name: '크롤이 한도·시간에 잘려도 확인 도장을 찍는다(그 행이 영영 미확인으로 굳는다)',
    file: 'src/features/marketing/api/enrich-name-heal.ts',
    find: "    if (c.reason !== 'subreq_limit' && c.reason !== 'deadline') verified.push(t.id)",
    replace: '    verified.push(t.id)',
    test: 'src/tests/unit/kr-phone-format.test.ts',
    why:
      '한도·시간 초과는 **사이트의 문제가 아니라 우리 사정**이다. 그때 도장을 찍으면 전수 1회의 ' +
      '"1회"를 **빈손으로 써 버려** 그 행은 영영 이름이 안 고쳐진다. 에러도 안 나고 카운터도 안 움직여 ' +
      '조용하다 — 이 레포가 반복해 만난 "실패가 아니라 조용한 부재" 클래스.',
  },
  {
    name: 'webkr 상호 개명을 다시 suspectCompanyName 뒤에 가둔다',
    file: 'src/features/marketing/api/enrich-lane.ts',
    find: "        if (norm(c.siteName) !== norm(t.company_name || '')) {",
    replace: '        if (false) {',
    test: 'src/tests/unit/kr-phone-format.test.ts',
    why:
      '`suspectCompanyName` 은 **"업체명이 아닌 것"을 열거**하는 방식이라 `고객지원`·`군포 중고차 장기렌트` 를 ' +
      '하나도 못 잡는다(실측 webkr 1,772건 중 플래그 330건뿐). 그 게이트 뒤에 개명을 가두면 대표가 신고한 ' +
      '**이름↔연락처 불일치가 그대로 남는다.** 사이트가 스스로 밝힌 이름이 검색결과 제목보다 항상 권위 있다.',
  },
  {
    name: '플랫폼 자기 페이지에서 긁은 연락처를 그대로 둔다(남의 번호가 리드에 붙는다)',
    file: 'src/features/marketing/api/company-lead-hygiene.ts',
    find: "  if (r.contact_source === 'homepage' && (r.phone || r.email) && isPlatformRootUrl(r.website)) {",
    replace: '  if (false) {',
    test: 'src/tests/unit/kr-phone-format.test.ts',
    why:
      '실측: `이루더스` 에 당근마켓 대표번호(1877-9737), `블라인드` 에 teamblind 번호가 붙어 있었다. ' +
      '대표가 그 번호로 제휴 제안을 보내면 **엉뚱한 회사에 연락**하게 된다. ' +
      '⚠️ 경로 있는 사용자 페이지(`blog.naver.com/{handle}`)는 그 업체 채널이라 건드리면 안 된다 — ' +
      '그 경계는 `isPlatformRootUrl` 이 지키고 유닛이 양쪽을 고정한다.',
  },
  {
    name: '전화번호를 국번 무시하고 자리수로만 끊는다(하이픈이 엉뚱한 자리에)',
    file: 'src/features/marketing/api/contact-enrich.ts',
    find: "  const head = d.startsWith('02') ? 2 : d.startsWith('050') ? 4 : 3",
    replace: '  const head = 3',
    test: 'src/tests/unit/kr-phone-format.test.ts',
    why:
      '2026-08-12 대표 신고. 이전 포맷 `(\\d{2,4})(\\d{3,4})(\\d{4})$` 는 `{2,4}` 가 탐욕적이라 앞 4자리를 ' +
      '먼저 먹어 `010-4233-5119` 를 **`0104-233-5119`** 로 찍었다. 라이브 `ad_company_leads` 8,850건 중 ' +
      '**873건**(10%)이 그 상태였다. 숫자는 맞고 하이픈만 틀려서 **에러가 안 나고**, 대표가 화면을 보고 ' +
      '신고할 때까지 아무도 몰랐다 — 이 레포의 "실패가 아니라 조용한 오염" 클래스.',
  },
  {
    name: '기존 행 전화 소급 교정이 계산만 하고 UPDATE 를 안 만든다',
    file: 'src/features/marketing/api/company-lead-hygiene.ts',
    find: "    if (fixed && fixed !== r.phone) out.push(prep('UPDATE ad_company_leads SET phone = ? WHERE id = ?').bind(fixed, r.id))",
    replace: '    void fixed',
    test: 'src/tests/unit/kr-phone-format.test.ts',
    why:
      '포맷 함수만 고치면 **앞으로 들어올 번호**만 맞고 **이미 저장된 873건은 영원히 틀린 채** 남는다. ' +
      '이 레포에서 반복된 "고쳤는데 소급이 없어 라이브는 그대로" 클래스라, 배선 자체를 가드로 고정한다.',
  },
  {
    name: '손실 분포 누적이 이전 값을 참조로 물고 온다(어제 값이 조용히 바뀐다)',
    file: 'src/features/marketing/api/enrich-telemetry.ts',
    find: '    const acc: Record<string, number> = { ...(rollup?.day === day ? rollup.crawl_reason || {} : {}) }',
    replace: '    const acc: Record<string, number> = (rollup?.day === day ? rollup.crawl_reason || {} : {})',
    test: 'src/tests/unit/enrich-rollup.test.ts',
    why:
      '누적 레코드는 65행에서 **얕은 복사**되므로 객체 필드를 그대로 물고 온다 — 여기서 더하면 ' +
      '**호출부가 들고 있는 이전 누적본까지 함께 바뀐다.** 같은 파일의 `deaths` 가 정확히 이 함정에 ' +
      '빠진 전례가 있어 그때도 유닛으로 못 박았다. 오염되면 멱등 검사와 하루 경계가 동시에 거짓말을 하고, ' +
      '그 위에서 "수율을 어디서 올릴까"를 판단하게 된다.',
  },
  {
    name: '일 1회 레인을 다시 cron 으로 되돌린다(혼잡한 시각의 꼬리가 되어 굶는다)',
    file: 'src/worker-ads/cron-public-data.ts',
    find: "  if (!laneAlarmDrivesEnrich(env) && e.ADS_FRANCHISE_ENABLED === 'true') {",
    replace: "  if (e.ADS_FRANCHISE_ENABLED === 'true') {",
    test: 'src/tests/unit/ads-lane-cadence-parity.test.ts',
    why:
      '`dailyAt` 은 `isDeferrable=false`(=`always`) 라 **회차 예산이 못 막는다.** 부모가 그 시각 레인을 다 띄우다 ' +
      'CPU 로 죽으면 `waitUntil` 이 안 비워져 뒤쪽 자식은 **시작조차 못 한다**. 실측(`ads_tick_history` 08-11): ' +
      'h=17·h=22 만 `ran=8 p:1` 이었고 침묵한 레인도 정확히 그 둘(sweep-mx·collect-franchise)이었다. ' +
      '매시간 레인은 다음 정각이 있지만 **일 1회 레인은 그날이 끝**이고 에러가 없어 경보도 안 울린다 — ' +
      '실제로 공정위 파라미터 수정이 그래서 이틀간 한 번도 실행되지 못했다.',
  },
  {
    name: '알람이 모는 레인을 cron 도 무조건 킥한다(같은 큐를 두 번 집는다)',
    file: 'src/worker-ads/index.ts',
    find: "  if (!laneAlarmOn && (env as unknown as { ADS_HIRA_ENABLED?: string }).ADS_HIRA_ENABLED === 'true') {",
    replace: "  if ((env as unknown as { ADS_HIRA_ENABLED?: string }).ADS_HIRA_ENABLED === 'true') {",
    test: 'src/tests/unit/ads-lane-cadence-parity.test.ts',
    why:
      '알람과 cron 이 같이 돌면 **같은 큐를 두 번 집는다** — 이 큐의 SELECT 는 선점이 아니라 정렬+LIMIT 이라 ' +
      '중복이 조용하고 예산만 탄다(`lane-alarm-boot.ts` 헤더). 게다가 그 중복이 부모 CPU 를 두 배로 태워 ' +
      '꼬리 레인을 자른다. ⚠️ 이 판정은 **바로 감싸는 `if`** 를 봐야 한다 — 첫 초안은 "위 8줄 안에 가드가 ' +
      '있으면 통과" 였는데, 바로 위 블록의 가드를 자기 것으로 착각해 `enrich-prospects` 를 통과시켰다.',
  },
  {
    name: '도메인 예산 재분배가 총량을 늘린다(부모가 CPU 로 죽는다)',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: '    if (spare > 0) { out[d] -= spare; slack += spare }',
    replace: '    if (spare > 0) { slack += spare }',
    test: 'src/tests/unit/ads-dispatch-slack.test.ts',
    why:
      '총량은 CPU 한도가 정한다 — `FREE_LANES_PER_TICK` docblock 의 실측대로 8 로 두면 **절반이 죽었다**' +
      '(자식 CPU 가 호출자 몫이라 동시 레인 수 × 각자 시간으로 쌓인다). 재분배는 **같은 총량 안에서 자리를 ' +
      '옮기는 것**이지 늘리는 게 아니다. 이 한 줄이 빠지면 잉여를 빼지 않고 나눠 주기만 해서 Σ 가 커지고, ' +
      '그 실측을 무시하고 부모를 죽이던 자리로 되돌아간다.',
  },
  {
    name: '침묵 요약이 임계를 반올림한다(150분을 "3시간"이라 말한다)',
    file: 'src/worker-ads/silence-digest.ts',
    find: '(임계 ${fmtDur(l.gap_min)})',
    replace: '(임계 ${Math.round(l.gap_min / 60)}시간)',
    test: 'src/tests/unit/ads-silence-digest-accuracy.test.ts',
    why:
      '대표 신고 2026-08-11 *"디스코드 알람이 부정확한가봐"*. 실제 임계 **150분**이 `Math.round(2.5)` = ' +
      '**3시간** 으로 찍혀, 메시지가 *"3.0시간째 침묵 (임계 3시간)"* — **넘지도 않은 것처럼** 읽혔다. ' +
      '숫자가 맞아도 **경보가 자기 근거를 틀리게 말하면 틀린 경보**이고, 그러면 다음부터 안 읽힌다.',
  },
  {
    name: '침묵 요약이 한 번만 표본을 뜬다(자기와 같은 회차를 못 본다)',
    file: 'src/worker-ads/silence-digest.ts',
    find: '      silent = confirmSilent(first, pickSilentLanes(await listCronHeartbeats(DB)))',
    replace: '      silent = first',
    test: 'src/tests/unit/ads-silence-digest-accuracy.test.ts',
    why:
      '이 요약은 `gates.dailyAt(23)` 로 **레인들과 같은 정각 회차**에 도는데, 하트비트는 묶어서 나중에 ' +
      '쓴다(`beat-batch.ts` — 대기 3초 + 레인 실행시간, 실측 최장 26초). 그래서 스냅샷 시점엔 **그 회차 ' +
      '실행분이 아직 기록에 없다.** 2026-08-11 실측: 23:00:26Z 요약이 `collect-maker` 를 "3.0시간째 침묵" ' +
      '이라 했는데 그 레인의 마지막 실행은 **23:00Z(같은 회차)** 였다 — 멈춘 적이 없다. ' +
      '⇒ 순간값 한 번으로 지속 상태를 단정하지 않는다. 두 표본의 **교집합**만 신고한다.',
  },
  {
    name: '삭제된 레인을 나이로만 판정한다(16일간 "진짜 침묵"으로 보인다)',
    file: 'src/worker/utils/cron-beat-retirement.ts',
    find: "  if (knownBaseNames?.size && raw.startsWith('ads:') && !knownBaseNames.has(beatBaseName(raw)) && age > RETIRED_MIN_AGE_MIN) return 'retired'",
    replace: '  // (제거)',
    test: 'src/tests/unit/cron-heartbeat-verdict.test.ts',
    why:
      '은퇴 임계가 자기 주기의 **8배**라, 48시간 주기 레인은 코드에서 삭제돼도 **16일 동안 "진짜 침묵"** 으로 ' +
      '보인다. 2026-08-10 에 그 때문에 오진했다: `collect-nara-vendor` 는 `collect-nara-contract` 로 대체되며 ' +
      '**코드에서 사라진** 레인인데 "114시간째 멈춤"으로 보고돼, 대표에게 **필요 없는 API 화면 캡처를 요청**했다. ' +
      '나이는 은퇴를 늦게 말하지만 **"디스패처가 안 부른다"는 사실은 즉시 알 수 있다**(orphanLaneBeats 와 같은 신호).',
  },
  // 🗑️ **삭제(2026-08-14)** — `이름 치유가 keyword 행을 빼놓는다`.
  //   그 주입은 `classify_confidence IN ('none','keyword')` 를 `= 'none'` 으로 되돌리는 것이었는데,
  //   같은 날 **신뢰도 필터 자체를 폐기**했다(`evidence` 는 "이름에 업종어가 있다"는 뜻이지
  //   "진짜 상호다"가 아니라서 — webkr 은 이름 출처가 검색결과 제목이다). 대상 문자열이 사라져
  //   하네스가 **"낡은 지도"** 로 잡아 냈다 — 정확히 그러라고 만든 검사다.
  //   ⚠️ 지키던 불변식은 사라진 게 아니라 **더 넓은 것으로 대체**됐다: 위쪽
  //   `webkr 이름 확인을 다시 신뢰도로 거른다` 가 *어떤* 신뢰도 필터든 되돌아오면 빨간불을 낸다.
  {
    name: '공정위 연도를 코드에 박는다(내년에 같은 자리에서 또 죽는다)',
    file: 'src/features/marketing/api/franchise-collect.ts',
    find: '  const y = new Date(nowMs).getUTCFullYear()',
    replace: '  const y = 2026',
    test: 'src/tests/unit/franchise-op-fallback.test.ts',
    why:
      '이 레인은 **오퍼레이션 이름 하나로 21회**를 버렸다. 봉투 오독을 고치자 같은 클래스의 두 번째 함정이 ' +
      '드러났다 — 코드 12(주소 없음)가 사라지고 **코드 11(필수 파라미터 누락)** 이 나왔다(`yr` 미전송). ' +
      '연도를 박으면 **해가 바뀌는 순간 조용히 0건**이 되고, 이 환경은 `apis.data.go.kr` 이 프록시 차단이라 ' +
      '개발 중에 못 찔러 본다 → 또 몇 주를 버린다. 그래서 실측으로 스스로 정하게 둔다.',
  },
  {
    name: '공정위 연도 순회를 모든 오류에서 돈다(같은 실패를 N배로)',
    file: 'src/features/marketing/api/franchise-collect.ts',
    find: '    if (i === 0 && !count && (!msg || /ESSENTIAL_PARAMETER_ERROR|필수.*파라미터/i.test(msg))) {',
    replace: '    if (i === 0 && !count) {',
    test: 'src/tests/unit/franchise-op-fallback.test.ts',
    why:
      '키 오류·트래픽 초과에 연도 후보를 돌리면 **같은 실패를 N배로 반복**해 서브리퀘스트만 태운다. ' +
      '무료 플랜은 인보케이션당 50~60 이라 그 낭비가 다른 레인의 예열 실패로 번진다(2026-07-29 실측 클래스). ' +
      '🔧 **2026-08-12 앵커 갱신**: 게이트를 *"코드 11 **또는** 오류 없이 0건"* 으로 의도적으로 넓히면서 ' +
      '이 `find` 가 낡은 지도가 됐고 **CI 가 그걸 잡았다**(harness 의 두 번째 목적이 정확히 이것). ' +
      '지키는 뜻은 그대로다 — 넓힌 것은 "성공 응답인데 0건"까지이고, **키·트래픽 오류는 여전히 순회하지 않는다.** ' +
      '⚠️ 이 사고의 교훈: 가드가 붙은 코드를 고쳤으면 `--only` 로 **그 파일의 기존 주입까지** 돌려 볼 것 ' +
      '(내 새 항목만 돌리고 푸시했다가 CI 에서 걸렸다).',
  },
  {
    name: '규칙 버전이 올라가도 우선순위 커서를 리셋 안 함(우선순위가 1회용이 된다)',
    file: 'src/features/marketing/api/reclassify-priority.ts',
    find: '      if (rulesVersion != null && Number(p.v) !== rulesVersion) return { tier: 0, cursor: 0 }',
    replace: '      // (제거)',
    test: 'src/tests/unit/ads-reclassify-priority.test.ts',
    why:
      '2026-08-11 라이브에서 **실제로 물렸다.** 판정 때 webkr 잔량이 981 에서 한 건도 안 줄어 있었는데 ' +
      '레인은 정상이었다(ok=true, 47분 전) — `phase=prio:local` 이었다. **커서가 webkr 을 지나쳐 다음 ' +
      '티어로 넘어간 뒤에 버전이 올라갔고**, 그 981건은 다시 대상이 됐지만 커서가 지나간 자리라 ' +
      '**한 바퀴(38일) 전엔 안 본다.** 버전 bump 의 의미는 "전부 다시 봐라" 이고, 그러면 우선순위 큐도 ' +
      '앞줄부터 다시 서야 한다 — 안 그러면 우선순위가 **"첫 배포 때 한 번만" 듣는 장치**가 된다.',
  },
  {
    name: '우선순위 상태에 규칙 버전을 안 적음(커서가 영영 전진 못 함)',
    file: 'src/features/marketing/api/reclassify-priority.ts',
    find: 'JSON.stringify({ tier, cursor, v: rulesVersion })',
    replace: 'JSON.stringify({ tier, cursor })',
    test: 'src/tests/unit/ads-reclassify-priority.test.ts',
    why:
      '위 리셋 판정의 짝이다. 버전을 안 적으면 읽을 때 `undefined !== 현행` 이 **항상 참**이라 매 회차 ' +
      'tier 0·cursor 0 으로 되돌아간다 → 앞 250건만 무한 반복하고 뒤는 영영 안 본다. ' +
      '리셋과 기록은 **한 쌍으로만 의미가 있다** — 한쪽만 있으면 반대 방향으로 고장난다.',
  },
  {
    name: '재검사 우선순위에 등록부 소스가 들어간다(우선순위가 무의미해진다)',
    file: 'src/features/marketing/api/reclassify-priority.ts',
    find: "export const RECLASSIFY_PRIORITY_TIERS: readonly (readonly string[])[] = [['webkr'], ['local']]",
    replace: "export const RECLASSIFY_PRIORITY_TIERS: readonly (readonly string[])[] = [['webkr'], ['local'], ['commerce']]",
    test: 'src/tests/unit/ads-reclassify-priority.test.ts',
    why:
      '등록부 소스는 **풀의 96%** 다. 앞줄에 넣으면 우선순위가 통째로 등록부로 채워져 원래의 38일 크롤과 ' +
      '같아진다 — 우선순위의 값은 "작고 틀리기 쉬운 것"에 있다. 실측: 회차당 250행·시간당 1회라 23만 건 ' +
      '한 바퀴가 38일이고, 오염된 webkr 1,092건은 전부 커서(id 55,380) 뒤에 있었다(69,053~471,880).',
  },
  {
    name: '우선순위가 전체 크롤을 대체한다(등록부 행이 영영 재검사 안 됨)',
    file: 'src/features/marketing/api/company-discovery.ts',
    find: '  const prioDone = !prio',
    replace: '  const prioDone = false',
    test: 'src/tests/unit/ads-reclassify-priority.test.ts',
    why:
      '우선순위는 크롤을 **대체하는 게 아니라 앞에 끼워 넣는 것**이다. 폴백이 끊기면 등록부 20만 건이 ' +
      '규칙 변경에도 영영 재검사되지 않는다 — 에러 없이 조용히. 이 레포가 반복해 만난 "실패가 아니라 부재" 클래스.',
  },
  {
    name: '우선순위 회차가 전체 크롤 커서를 민다(그만큼 조용히 건너뛴다)',
    file: 'src/features/marketing/api/company-discovery.ts',
    find: "  if (prioDone) await DB.prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)').bind(RECLASSIFY_CURSOR, String(nextCursor)).run().catch(() => null)",
    replace: "  if (true) await DB.prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)').bind(RECLASSIFY_CURSOR, String(nextCursor)).run().catch(() => null)",
    test: 'src/tests/unit/ads-reclassify-priority.test.ts',
    why:
      '커서를 섞으면 우선순위 회차가 전체 크롤 커서를 **그만큼 앞으로 밀어**, 건너뛴 등록부 행이 이번 랩에서 ' +
      '영영 재검사되지 않는다. 그리고 그 누락은 로그에도 안 남는다 — 커서는 그냥 전진했을 뿐이다.',
  },
  {
    name: '랩 완료 시 우선순위 상태를 리셋 안 함(우선순위가 1회용이 된다)',
    file: 'src/features/marketing/api/company-discovery.ts',
    find: '    await writePrioState(DB, 0, 0, CLASSIFY_RULES_VERSION)',
    replace: '    // (제거)',
    test: 'src/tests/unit/ads-reclassify-priority.test.ts',
    why:
      '티어가 끝에 고정되면 **다음 랩부터는 우선순위가 없다.** 규칙은 앞으로도 계속 바뀌므로 우선순위가 ' +
      '1회용이면 이번만 고치고 다음 규칙 변경 때 다시 38일을 기다리게 된다.',
  },
  {
    name: '하트비트 목록이 유령 판정을 안 싣는다(화면과 경보가 갈라진다)',
    file: 'src/worker/utils/cron-heartbeat.ts',
    find: '    for (const r of rows) r.verdict = classifyBeat({ name: r.name, age_minutes: r.age_minutes, max_gap_min: r.max_gap_min }, freshBases, knownBases)',
    replace: '    // (제거)',
    test: 'src/tests/unit/cron-heartbeat-verdict.test.ts',
    why:
      '게이트·경보는 `classifyBeat` 로 유령(개명·승계된 옛 이름)을 걸러 조용한데 **사람이 보는 목록만** ' +
      '안 걸렀다 — 화면 12건 vs 실제 알림 2건. 그 격차는 소음이 아니라 **오진**을 만들었다: 2026-08-08 에 ' +
      '두 세션이 이 목록을 읽고 "유어애즈 레인 4개가 침묵 중"이라고 보고했지만 진짜로 멈춘 것은 ' +
      '`collect-nara-vendor` 하나였다. 유령이 진짜를 덮는 것이 이 레포가 반복해 만난 경보 무력화의 형태다.',
  },
  {
    name: '어드민 화면이 유령을 빨갛게 칠한다(서버만 고치면 화면은 그대로다)',
    // 2026-08-09: 카드 UI 가 600줄 래칫으로 HeartbeatCards.tsx 로 추출 — 표적도 따라간다.
    file: 'src/pages/admin-system-monitoring/HeartbeatCards.tsx',
    find: '                  {realStale && <span className="shrink-0 px-1.5 py-0.5 rounded bg-red-50 text-red-700 font-bold">멈춤 의심</span>}',
    replace: '                  {h.stale && <span className="shrink-0 px-1.5 py-0.5 rounded bg-red-50 text-red-700 font-bold">멈춤 의심</span>}',
    test: 'src/tests/unit/cron-heartbeat-verdict.test.ts',
    why:
      '**여기까지 안 오면 고친 게 아니다.** 서버가 판정을 실어 주고 집계에서 빼도, 화면이 행마다 ' +
      '`h.stale` 을 빨갛게 칠하면 **사람이 보는 것은 그대로 12건**이다. 실제로 이 세션이 서버만 고쳐 놓고 ' +
      '끝났다고 할 뻔했고, 대표가 "이제 영구적이냐"고 물어 다시 확인하다 발견했다 — 같은 커밋에서 ' +
      '"계산해 놓고 안 쓰면 소용없다"고 적어 놓고 자기가 그 함정에 걸린 것이라, 이 배선은 기계가 지킨다.',
  },
  {
    name: '어드민 침묵 목록이 유령까지 센다',
    file: 'src/features/admin/api/admin-system-monitoring.routes.ts',
    // 🔁 2026-10-14 재조준 — 임계값이 고정 24h 에서 행의 `stale` 로 옮겨가며 이 줄의 글자가 바뀌었다.
    //    지키는 불변식(**유령 제외가 사라지면 안 된다**)은 그대로이므로 앵커만 옮겼다.
    find: "  const stale = items.filter(i => i.stale === true && (i.verdict ?? 'judge') === 'judge').map(i => i.name)",
    replace: '  const stale = items.filter(i => i.stale === true).map(i => i.name)',
    test: 'src/tests/unit/cron-heartbeat-verdict.test.ts',
    why:
      '판정을 계산해 놓고 **쓰지 않으면** 화면은 그대로다 — "가드는 있는데 그 자리에 안 붙어 있다" 클래스. ' +
      '이 한 줄이 되돌아가면 유령 11건이 다시 침묵으로 집계되고, 다음 세션이 또 같은 오진을 한다.',
  },
  {
    name: '업종어뿐인 이름을 근거로 인정한다(검색어가 상호가 되어 영구히 굳는다)',
    file: 'src/features/marketing/api/company-classify.ts',
    find: '    if (nameIsGeneric) continue                     // 이름이 업종어뿐 — 그건 상호가 아니라 설명이다',
    replace: '    // (제거)',
    test: 'src/tests/unit/company-classify-webkr-noise.test.ts',
    why:
      '2026-08-10 대표 신고 "파트너들 이름이 왜이래" 의 가장 나쁜 행이 `마케팅 대행` 이었다 — 검색어가 그대로 ' +
      '상호가 됐는데 하필 BIZ_RULES 의 `마케팅\\s*대행` 에 **이름으로** 맞아 `대행사 tier1 · evidence` 가 됐다. ' +
      '`evidence` 는 이름 치유의 **제외 조건**이라 그 이름이 **영구히 굳는다**(가장 나쁜 조합). ' +
      '진짜 상호에는 업종어 말고 자기만의 토큰이 있다(`남부`종합광고기획) — 남는 게 없으면 설명이지 이름이 아니다.',
  },
  {
    name: '업종어 판정을 등록부 상호에까지 적용한다(원부가 준 값을 의심)',
    file: 'src/features/marketing/api/company-classify.ts',
    find: '  const nameIsGeneric = bodyUntrusted && isGenericPhrase(name)',
    replace: '  const nameIsGeneric = isGenericPhrase(name)',
    test: 'src/tests/unit/company-classify-webkr-noise.test.ts',
    why:
      '⚠️ **넓히는 방향의 결함.** 등록부 상호는 정부가 신고받은 값이라 우리가 의심할 대상이 아니다 — ' +
      '`commerce` 는 제안 가능 리드의 95.7% 라 그 근거 등급을 내리면 명단의 심장을 깎는다. ' +
      '🩸 이 주입은 처음에 **초록으로 통과했다**: 테스트가 `ok` 를 봤는데 이 규칙은 행을 버리지 않고 ' +
      '**근거 등급만** 내리기 때문이다. 재는 값을 `confidence` 로 바꿔서야 빨강이 됐다.',
  },
  {
    name: '잘린 제목 파편이 상호가 된다(webkr — 공공기관이 대행사 tier1 로)',
    file: 'src/features/marketing/api/company-classify.ts',
    find: "  if (DESC_IS_PAGE_BODY.has(input.source || '') && unbalancedBracket(name)) return reject('TRUNCATED_TITLE')",
    replace: '  // (제거)',
    test: 'src/tests/unit/company-classify-webkr-noise.test.ts',
    why:
      '제목을 구분자로 자르다 괄호 안에서 끊기면(`[광주 - 동구] …` → `[광주`) 그 파편이 상호가 되고, ' +
      '이름에 `진흥원` 이 안 남아 **기관 어휘 검사를 통과한다**. 대표가 잡은 전남중소기업일자리경제진흥원이 ' +
      '정확히 그 경로로 `대행사 tier1`(콜드 접촉 풀 최상단)에 앉아 있었다. 리드가 하나 섞이는 문제가 아니라 ' +
      '**"제안 보낼 수 있는 리드 수"라는 유일한 성공 지표가 거짓으로 부풀어 있는** 문제다.',
  },
  {
    name: '잘린-제목 규칙을 전 소스에 적용한다(등록부 실업체 56건 삭제)',
    file: 'src/features/marketing/api/company-classify.ts',
    find: "  if (DESC_IS_PAGE_BODY.has(input.source || '') && unbalancedBracket(name)) return reject('TRUNCATED_TITLE')",
    replace: "  if (unbalancedBracket(name)) return reject('TRUNCATED_TITLE')",
    test: 'src/tests/unit/company-classify-webkr-noise.test.ts',
    why:
      '⚠️ **넓히는 방향의 결함** — 좁히는 것만 결함이 아니다. 라이브에서 괄호 불균형을 전 소스로 재면 ' +
      '`주)다산케인엔케이통상` 류 **정부 등록부 실업체 56건**이 잡힌다(등록부가 앞 `(` 를 흘린 표기지 우리가 ' +
      '자른 파편이 아니다). 그리고 `commerce` 는 **제안 가능 리드의 95.7%** 다 — 이 한 줄이 넓어지면 명단의 ' +
      '심장을 깎는다. 실제로 이 규칙을 설계할 때 전 소스 적용이 첫 안이었고, 라이브 측정이 막았다.',
  },
  {
    name: 'or.kr(비영리 전용 도메인)을 기관으로 안 본다',
    file: 'src/features/marketing/api/company-classify.ts',
    find: '      orgByHost = NONPROFIT_HOST.test(host)',
    replace: '      orgByHost = false',
    test: 'src/tests/unit/company-classify-webkr-noise.test.ts',
    why:
      '`or.kr` 은 등록 요건상 비영리기관만 받는다 — 이름을 안 봐도 확정인 신호다. 이게 필요한 이유는 ' +
      '**이름이 늘 믿을 수 있는 게 아니기 때문**: 상공회의소가 `「2025년 제1회 부산진구` 라는 잘린 제목으로 ' +
      '들어와 파트너로 앉아 있었다. 이름 어휘 검사는 이름이 남아 있을 때만 통하고, **호스트는 잘리지 않는다.** ' +
      '소스 주석은 예전부터 "or.kr 은 org 로 분류만" 이라고 약속했는데 **그 코드가 없었다**(의도만 있던 자리).',
  },
  {
    name: '페이지 본문을 업종 근거로 인정한다(webkr)',
    file: 'src/features/marketing/api/company-classify.ts',
    find: '    if (bodyUntrusted && !r.re.test(name)) continue',
    replace: '    // (제거)',
    test: 'src/tests/unit/company-classify-webkr-noise.test.ts',
    why:
      'webkr 의 `description` 은 검색결과 **페이지 본문**이다. 진흥원이 지원사업 보도자료에 "온라인 마케팅 ' +
      '활성화" 라고 쓰면 대행사 규칙에 걸려 기관이 파트너가 된다. 더 나쁜 건 그렇게 붙은 `evidence` 가 ' +
      '**이름 치유(Phase 3)의 제외 조건**이라 잘린 이름까지 영구히 굳는다는 것 — 조용히 틀린 채 남는다. ' +
      '⚠️ `local`(지도)의 description 은 지도 API 업종 문자열이라 진짜 근거이고, 5,932건이 거기 걸려 있다.',
  },
  {
    name: '공정위 응답 오류코드를 header 에서만 읽는다(실패가 성공처럼 보인다)',
    file: 'src/features/marketing/api/franchise-collect.ts',
    find: '  const codeSrc = (resp.header ?? resp ?? data) as Record<string, unknown>',
    replace: '  const codeSrc = (resp.header ?? {}) as Record<string, unknown>',
    test: 'src/tests/unit/franchise-op-fallback.test.ts',
    why:
      '이 API 응답은 **평평하다**(Swagger `getBrandinfo_response { resultCode, …, items }`) — `header` 래퍼가 ' +
      '없다. header 에서만 읽으면 `rc`/`rm` 이 빈 문자열이 되고 실패 판정이 **무조건 통과**해서 라이브에 ' +
      '`found 0 · error 없음` 만 남는다(실측 3회 반복). 에러가 없는 게 아니라 **에러를 읽는 자리가 비어 ' +
      '있는 것**이라 화면상 정상으로 보인다 — 이 레포가 반복해 만난 "조용한 실패" 클래스의 교과서적 형태.',
  },
  {
    name: '정체 불명 리드가 발송 대상(partner)으로 남음',
    file: 'src/features/marketing/api/company-save.ts',
    find: "const t = c.lead_type === 'unknown' && !suspect ? 'partner' : c.lead_type",
    replace: "const t = c.lead_type === 'unknown' ? 'partner' : c.lead_type",
    test: 'src/tests/unit/ads-suspect-name-lead-type.test.ts',
    why:
      '대표 신고("나라장터 담당자가 섞였다")를 실측했더니 회사명이 `[광주` — "[광주] …" 공고 제목을 ' +
      '파싱하다 남은 **파편**이었다(id 401793). 이름이 없으니 기관 어휘 규칙이 잡을 수가 없고, ' +
      '`suspectCompanyName` 은 confidence 만 낮추고 lead_type 은 partner 로 뒀다. 게다가 ' +
      "`unknown ? 'partner'` 승격이 저장·재분류 두 곳에 있어 분류기가 '모르겠다'고 해도 발송 대상이 됐다. " +
      '이 DB 의 유일한 성공 지표가 "제안 보낼 수 있는 리드 수"라, 보낼 수 없는 리드가 섞이면 그 수가 거짓이 된다.',
  },
  {
    name: '가맹 레인이 틀린 오퍼레이션 이름에서 못 빠져나온다',
    file: 'src/features/marketing/api/franchise-collect.ts',
    find: "    if (i === 0 && !count && msg && /NO_OPENAPI_SERVICE_ERROR/i.test(msg)) {",
    replace: '    if (false) {',
    test: 'src/tests/unit/franchise-op-fallback.test.ts',
    why:
      '이 레인은 오퍼레이션 이름 하나(`getBrandList` → 실제 `getBrandinfo`)가 틀려 **22회 연속 0건**이었다. ' +
      '승인·활용기간·키 전부 정상이라 화면상 아무 문제가 없어 보였고, 소스 주석은 "웹 확인"이라 단언하고 ' +
      '있었다 — 이 환경은 `apis.data.go.kr` 이 프록시 차단이라 **개발 중에 검증할 수가 없기 때문**이다. ' +
      '자가회복이 빠지면 다음에 이름이 또 바뀔 때 같은 몇 주가 반복되고, **실패가 조용해서 아무도 모른다.**',
  },
  {
    name: '추출 규칙 지문이 정규식 변경을 놓친다(재추출이 영원히 안 돈다)',
    file: 'src/features/marketing/api/influencer-discovery.ts',
    find: 'const NOT_EMAIL_SUFFIX = /\\.(png|jpg|jpeg|gif|webp|svg|mp4|webm)$/i',
    replace: 'const NOT_EMAIL_SUFFIX = /\\.(pngX|jpg|jpeg|gif|webp|svg|mp4|webm)$/i',
    test: 'src/tests/unit/reextract-rules-fingerprint.test.ts',
    why:
      '`REEXTRACT_RULES_VERSION` 은 시간 폴백이 없어, 안 올리면 개선된 추출기가 기존 36,880행에 ' +
      '**영원히** 안 닿는다. 그 판정을 이 지문이 대신하므로 지문이 규칙 변경을 놓치면 가드가 통째로 ' +
      '무의미해진다. ⚠️ 실제로 놓쳤었다 — 첫 판은 `_RE` 로 끝나는 **이름**만 골라 이 상수를 빠뜨렸고 ' +
      '정규식을 바꿔도 초록이었다. 이름이 아니라 **값의 모양**으로 고르게 고친 뒤 빨강을 확인했다.',
  },
  {
    name: 'B2B 수집 페이지가 다시 마운트마다 917KB 를 받는다',
    file: 'src/pages/admin/AdminPartnerPoolPage.tsx',
    find: 'useEffect(() => { loadMeta(); loadStats() }, [loadMeta, loadStats])',
    replace: 'useEffect(() => { loadMeta(); loadStats(); loadKeywords() }, [loadMeta, loadStats, loadKeywords])',
    test: 'src/tests/unit/partner-pool-lazy-keywords.test.ts',
    why:
      '키워드 패널은 `showOps` 안이고 **기본이 접힘**인데 그 917KB(4,546개)를 마운트마다 받고 있었다 — ' +
      '한 번도 화면에 그려지지 않은 채로. 렌더 쪽은 이미 최적화돼 있어(상위 80 미리보기·useMemo) ' +
      '"이 패널은 최적화됨"으로 읽혔고, **비용이 렌더가 아니라 전송에 있다는 걸 아무도 안 쟀다.** ' +
      '되돌려도 화면은 똑같이 동작한다 — 느려질 뿐이라 사람 눈으로는 못 잡는다.',
  },
  {
    name: '`rules-version-ok` 탈출구가 다시 죽는다(매치가 숫자에서 끊김)',
    file: 'scripts/check-rules-version-bump.mjs',
    // ⚠️ 백슬래시가 많은 구간이라 **역슬래시 없는 꼬리**만 집는다(이스케이프 두 겹으로 첫 시도가 빗나갔다).
    find: ".*$`, 'm').exec(src)",
    replace: "`, 'm').exec(src)",
    test: 'src/tests/unit/rules-version-exemption.test.ts',
    why:
      '가드가 안내하는 유일한 예외 통로가 **문서에만 있고 코드에는 없던** 상태로 돌아간다 — 매치가 ' +
      '숫자에서 끝나면 같은 줄의 주석이 `cur.line` 에 안 들어와 예외가 절대 안 걸린다. ' +
      '막다른 길에 몰린 세션은 그러면 **더 나쁜 선택**(불필요한 bump 로 3.6만 행 재처리, 혹은 가드 끄기)을 ' +
      '한다. 되돌려도 에러가 없고, 예외를 쓰려는 사람만 조용히 막힌다.',
  },
  {
    name: '차단당한 회차가 백로그를 그대로 스탬프한다(학습 오염)',
    file: 'src/features/marketing/api/influencer-performance.ts',
    find: "      if (naverCrawlBlocked()) { diag.blocked = (diag.blocked || 0) + 1; return }",
    replace: '      // (차단 가드 제거)',
    test: 'src/tests/unit/naver-crawl-block.test.ts',
    why:
      '연락처는 오픈API 가 아니라 공개 페이지 크롤(`m.blog`·`rss.blog`)로 캔다 — 쿼터도 승인도 없고, ' +
      '실측 하루 8천 요청이다. 막히면 본문이 0인데 이 가드가 없으면 **스탬프가 찍힌다**: ' +
      '`perf_checked_at` 이 `nb_measured`(연락처 수율의 분모)를 부풀려 `suppressLowRotationYield` 가 ' +
      '멀쩡한 키워드를 "나쁘다"고 학습하고, 억제된 키워드는 증거가 갱신되지 않아 **차단이 풀려도 ' +
      '안 돌아온다.** 게다가 그동안 백로그가 한 바퀴 통째로 소모된다. 되돌려도 에러는 안 난다.',
  },
  {
    name: '타임아웃까지 차단으로 세어 멀쩡한 레인을 멈춘다',
    file: 'src/features/marketing/api/naver-crawl-block.ts',
    find: '  if (isBlockStatus(status)) { streak += 1; blocked += 1; return }\n  if (typeof status === \'number\') { streak = 0; ok += 1 }',
    replace: '  streak += 1; blocked += 1',
    test: 'src/tests/unit/naver-crawl-block.test.ts',
    why:
      '*"느리다"는 "막혔다"가 아니다* — 2026-07-29 `shouldNoindexMissingEntity` 에서 타임아웃을 ' +
      '"없음"으로 읽으면 멀쩡한 상품이 색인에서 빠진다고 배운 것과 같은 규칙이다. 예외·404 까지 세면 ' +
      '삭제된 블로그 세 개에 측정 레인이 통째로 멈추고, 성공이 연속을 못 끊어 **한 번 막히면 영영 멈춘다.**',
  },
  {
    name: '네이버 일일 목표 게이트를 호출부가 무시한다(반환값 버림)',
    file: 'src/features/marketing/api/fetch-with-err.ts',
    find: "  if (!noteNaverCall(url)) return { res: null, err: 'NaverQuota: 일일 목표(90%) 소진' }",
    replace: '  noteNaverCall(url)',
    test: 'src/tests/unit/api-daily-target.test.ts',
    why:
      '게이트는 계측 함수의 **반환값**으로만 작동한다 — 예전처럼 값을 버리고 부르면 상수와 장전은 ' +
      '그대로 남은 채 아무도 안 막힌다(이 레포가 반복해 만난 "검사가 실패할 수 없다" 클래스). ' +
      '유료 전환으로 서브리퀘스트가 ×15 되면 그대로 쿼터를 넘겨 429 를 받고, 실패 호출도 쿼터를 ' +
      '먹으므로 **회차 후반 작업이 통째로 버려진다.**',
  },
  {
    name: '네이버 게이트를 아무도 장전하지 않는다(항상 무제한)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: '  armNaverDailyAllowance(parseNaverUsed(settings[NAVER_USED_KEY], kstDayKey(Date.now())))',
    replace: '  void armNaverDailyAllowance',
    test: 'src/tests/unit/api-daily-target.test.ts',
    why:
      '허용량 기본값은 **무제한(`null`)** 이다 — 무장을 잊은 레인이 조용히 멈추는 것보다 낫기 때문이다. ' +
      '그 설계의 대가로, 장전 한 줄이 사라지면 게이트가 **에러 없이 전면 무효**가 된다. ' +
      '상수도 테스트도 그대로 초록이라 사람 눈으로는 못 잡는다.',
  },
  {
    name: '유튜브 검색 예산을 100 으로 되돌린다(측정 몫 0)',
    // 2026-08-11: 쿼터 정책이 `influencer-yt-quota.ts` 로 분리(600줄 래칫) — 표적도 따라간다.
    //   원 모듈은 재수출만 하므로 여기서 바꿔야 실제 상수가 변이된다.
    file: 'src/features/marketing/api/influencer-yt-quota.ts',
    find: 'export const YT_SEARCH_BUDGET_DEFAULT = 90',
    replace: 'export const YT_SEARCH_BUDGET_DEFAULT = 100',
    test: 'src/tests/unit/api-daily-target.test.ts',
    why:
      'search.list 1회 = 100 units 라 검색 100회면 하루 쿼터 10,000 이 검색으로 전부 나간다 → ' +
      '성과측정(각 1 unit)이 **하루 종일 403**(2026-07-27 실사고). 90 은 임의값이 아니라 ' +
      '`쿼터 × 90% ÷ 단가` 이고, 남는 1,000 units 가 측정 몫이다.',
  },
  {
    name: 'CPU 자기교정 — 감지 호출이 사라짐(학습이 조용히 멈춘다)',
    file: 'src/worker-ads/beat-batch.ts',
    find: '    await learnCpuQuanta(env, list).catch(() => undefined)',
    replace: '    void list',
    test: 'src/tests/unit/ads-cpu-quantum.test.ts',
    why:
      'CPU 로 죽은 레인은 자기 하트비트를 못 쓰므로 **항상 부모가** 기록한다 — 그 기록이 지나는 ' +
      '이 한 곳이 유일한 감지 지점이다. 빠지면 자동수리가 통째로 멈추는데 **에러도 경고도 없다** ' +
      '(레인은 여전히 죽고, 아무도 줄여 주지 않을 뿐이다).',
  },
  {
    name: 'CPU 자기교정 — 레인 이름에서 `ads:` 접두어가 빠짐',
    file: 'src/features/marketing/api/collect-budget.ts',
    find: "export const RECLASSIFY_LANE = 'ads:reclassify-company?passes=5'",
    replace: "export const RECLASSIFY_LANE = 'reclassify-company?passes=5'",
    test: 'src/tests/unit/ads-cpu-quantum.test.ts',
    why:
      '학습 표의 키는 하트비트 이름(`adsBeat` 이 `ads:` 를 붙인다)이다. 접두어가 어긋나면 표를 못 찾아 ' +
      '**학습값이 있어도 상한이 안 줄어든다** — 조회는 성공하고 값만 기본값이라 에러가 없다. ' +
      '이 레포가 반복해 만난 "이름 한 칸 어긋나서 조용히 no-op" 클래스.',
  },
  {
    name: 'CPU 자기교정 — 학습표가 레인 조회에서 빠짐(적히기만 하고 아무도 안 읽는다)',
    file: 'src/features/marketing/api/cpu-quantum.ts',
    find: 'const want = lane ? [...keys, CPU_QUANTA_KEY] : [...keys]',
    replace: 'const want = [...keys]',
    test: 'src/tests/unit/ads-cpu-quantum.test.ts',
    why:
      '이 한 줄이 감지와 소비를 잇는다. 빠지면 CPU 사망은 계속 표에 적히는데 **어떤 레인도 그 값을 ' +
      '안 읽어** 작업량이 그대로다 — 조회는 성공하고 `q` 만 늘 1 이라 에러도 경고도 없다. ' +
      '자동수리가 도는 것처럼 보이면서 실제로는 아무 일도 안 일어나는, 정확히 그 상태가 된다.',
  },
  {
    name: 'commerce anyEmail 빠른 길이 태그 감싼 이메일을 놓침',
    file: 'src/features/marketing/api/commerce-notify-collect.ts',
    find: "    if (!raw.includes('@')) continue",
    replace: "    if (raw.includes('<')) continue",
    test: 'src/tests/unit/ads-commerce-record-cpu.test.ts',
    why:
      '최적화는 "빠른 길"을 **추가**하는 것이라 조용히 결과를 바꿀 수 있다 — 그리고 이 함수가 바꾸는 결과는 ' +
      '**리드의 이메일 유무**, 즉 이 DB 의 유일한 성공 지표다. 그래서 속도가 아니라 **옛 구현과의 동치성**을 ' +
      "고정한다(참조 구현을 테스트에 박아 대조). 이 주입은 '@' 대신 '<' 로 끊어 태그 감싼 이메일을 놓치게 만든다.",
  },
  {
    name: 'CPU 위험 판정이 벽시계(ms)로 되돌아감',
    file: 'src/worker/utils/cron-heartbeat.ts',
    find: 'cpu_risk: cpuRiskFromDeaths(deaths.get(name)?.n, deaths.get(name)?.at, now),',
    replace: 'cpu_risk: cpuRisk(ms),',
    test: 'src/tests/unit/cron-cpu-death-risk.test.ts',
    why:
      '워커에서 Date.now() 는 I/O 에서만 흐르므로 ms 는 CPU 와 무관하다. 라이브에서 실제로 **반대로** 찍혔다: ' +
      'd1-backup 146,975ms 는 멀쩡한데 danger, collect-commerce 는 13,921ms 에 죽었는데 null. ' +
      '이 지표를 읽고 "문턱에 붙은 레인 6개" 라는 잘못된 목록이 만들어졌다 — 되돌아가면 그 오진이 반복된다.',
  },
  {
    name: 'commerce 레코드 상한(=진짜 CPU 가드)이 죽던 값으로 되돌아감',
    file: 'src/features/marketing/api/commerce-notify-collect.ts',
    find: 'const MAX_RECORDS_PER_RUN = 700',
    replace: 'const MAX_RECORDS_PER_RUN = 1_500',
    test: 'src/tests/unit/ads-commerce-deadline-calibration.test.ts',
    why:
      '한 회차가 태우는 CPU 의 **천장**이다. 워커가 CPU 시간을 안 주므로 남은 여유를 볼 수 없고, ' +
      '죽는 지점은 레인이 아니라 **그 회차의 성질**이다(08-09 실측: storeinfo 가 13,833ms 에 죽고 ' +
      '20,668ms 에 살았다 — 코드 변경 0). 맞출 대상이 없으니 할 수 있는 건 우리 몫을 작게 두는 것뿐이고, ' +
      '그래서 이 값은 **올리는 것만 막는 천장**이다. 주석에만 적어 두면 다음 세션이 "느리니까" 되돌린다.',
  },
  {
    name: 'CPU 자기교정 — collect-hira 가 배수를 무시한다',
    file: 'src/features/marketing/api/hira-hospital-collect.ts',
    find: 'const maxPages = maxPagesArg ?? applyQuantum(envPlanValue(undefined, 3, 12, env), cfg.q, 1)',
    replace: 'const maxPages = maxPagesArg ?? envPlanValue(undefined, 3, 12, env)',
    test: 'src/tests/unit/ads-cpu-quantum.test.ts',
    why:
      '페이지 수가 이 레인의 작업량 노브다(한 장이 곧 파싱량). 배수가 안 걸리면 학습이 돌아도 ' +
      '이 레인만 예전 크기로 계속 돌아 **또 CPU 로 죽는다** — 2026-08-04 실측 6,409ms 사망 레인이라 ' +
      '조절기의 첫 시험대이기도 하다. 되돌아가도 초록불이라 사람이 못 잡는다.',
  },
  {
    name: '침묵 경보가 은퇴 분류를 다시 건너뛴다(유령이 사람에게 간다)',
    file: 'src/worker/cron/cron-stale-watch.ts',
    find: "    && classifyBeat({ name: b.name, age_minutes: b.age_minutes, max_gap_min: b.max_gap_min }, fresh) === 'judge')",
    replace: '    )',
    test: 'src/tests/unit/cron-stale-watch-retirement.test.ts',
    why:
      '2026-08-04 에 만든 은퇴 분류가 `/api/_healthcheck/cron` 게이트에만 붙고 **이 경로엔 안 붙어** ' +
      '디스코드·`cron_failures`·어드민 벨이 유령을 계속 신고했다(08-05 실측 `stale:*` 16건 중 대부분). ' +
      '⚠️ 나쁜 이유는 소음이 아니라 **진짜를 덮는 것**이다 — 그 목록 안에 3일 멈춘 레인이 묻혀 있었다. ' +
      '되돌아가도 경보는 계속 울리므로(오히려 더 울린다) **사람이 이상을 못 느낀다.**',
  },
  {
    name: 'CPU 자기교정 — 라이브에서 죽는 레인이 배수를 다시 무시한다',
    file: 'src/features/marketing/api/commerce-notify-collect.ts',
    find: "readLaneSettings(DB, [STATS_KEY], 'ads:collect-commerce')",
    replace: "readLaneSettings(DB, [STATS_KEY], 'collect-commerce')",
    test: 'src/tests/unit/ads-cpu-quantum.test.ts',
    why:
      '2026-08-05 라이브에서 이 레인은 24시간에 3회 CPU 한도로 죽었고 학습표에 q=0.5 가 **실제로 적혔다**. ' +
      '그런데 배포 직후에는 읽는 곳이 없어 아무 일도 안 일어났다 — 조절기가 도는데 효과가 0 인, ' +
      '이 레포가 반복해 만난 조용한 no-op 이다. `ads:` 한 칸만 어긋나도 조회는 성공하고 값만 기본값이라 ' +
      '**에러도 경고도 없이** 그 상태로 되돌아간다.',
  },
  {
    name: '침묵 기준이 회전을 다시 잊는다(계산만 하고 안 띄움)',
    file: 'src/worker-ads/lane-runner.ts',
    find: 'runLanes(runWithGap, {',
    replace: 'runLanes(sel.run, {',
    test: 'src/tests/unit/ads-rotation-gap.test.ts',
    why:
      '회전 임계를 계산해 놓고 원본을 그대로 띄우면 **아무것도 안 바뀐다** — 코드는 멀쩡해 보이고 ' +
      '타입도 통과하는데 하트비트엔 옛 기준이 실린다. 그러면 정상 동작 중인 매시간 레인이 ' +
      '다시 매번 경보가 되고(2026-08-05 실측 5건), 그 소음이 진짜 침묵 하나를 덮는다.',
  },
  {
    name: '회전 계산이 `always` 레인을 빼지 않는다(기준이 과하게 느슨해짐)',
    file: 'src/worker-ads/lane-cadence.ts',
    find: 'const running = Math.max(0, (d?.run?.length ?? 0) - Math.max(0, Math.floor(Number(d?.always) || 0)))',
    replace: 'const running = d?.run?.length ?? 0',
    test: 'src/tests/unit/ads-rotation-gap.test.ts',
    why:
      '`always` 레인(지정 시각에만 열리는 게이트)은 예산과 무관하게 항상 돈다 — 경쟁자가 아니다. ' +
      '안 빼면 회전이 부풀고(company 4→7) 임계가 필요 이상으로 커져 **진짜 멈춘 레인도 오래 안 울린다.** ' +
      '완화가 과해지는 방향이라 경보가 조용히 무력해지고, 조용해진 것과 정상인 것이 구분되지 않는다.',
  },
  {
    name: '카카오 스윕이 다시 tier 순만 보고 뒷줄을 굶긴다',
    // ⚠️ 2026-08-05: SQL 이 `kakao-sweep-query.ts` 로 이사했다(자주 틀리는 자리라 분리).
    // ⚠️ 2026-08-30: 창 함수가 사라지고 안쪽 정렬이 `KAKAO_SWEEP_INNER_ORDER` 상수 한 줄이 됐다.
    //   지키는 불변식은 그대로 — 미조회·연락처없음 키를 빼면 tier 가 다시 줄을 세워 뒷줄이 굶는다.
    file: 'src/features/marketing/api/kakao-sweep-query.ts',
    find: "  `(kakao_checked_at IS NOT NULL) ASC, (email IS NOT NULL AND email <> '') ASC, (tier IS NULL) ASC, tier ASC, id ASC`",
    replace: '  `(tier IS NULL) ASC, tier ASC, id ASC`',
    test: 'src/tests/unit/kakao-sweep-order.test.ts',
    why:
      '라이브 실측: 적격 148,297 중 tier4 가 129,049 라, 그 뒤의 storeinfo 15,518건은 하루 360조회로 ' +
      '**358일** 뒤에나 차례가 온다. 게다가 30일 쿨다운이 만료된 앞줄이 계속 재적격돼 커서 없는 이 ' +
      '설계에서는 앞줄만 반복된다 — 실제로 storeinfo 17,979건의 카카오 조회 이력이 **0건**이었다. ' +
      '이 키가 빠지면 그 상태로 조용히 돌아가고, **스윕은 계속 성공으로 보인다**(앞줄은 잘 처리되므로).',
  },
  {
    name: '소스별 인터리브가 사라져 큰 소스가 작은 소스를 굶긴다',
    file: 'src/features/marketing/api/kakao-sweep-query.ts',
    // 🗺️ 2026-08-30 앵커 이사 — 인터리브가 SQL 창 함수에서 **코드**로 나갔다(창은 60건 뽑으려고
    //   전 대상의 등수를 다 매겨야 해서 회당 165만 행을 읽었다). 지키는 불변식은 그대로:
    //   "소스를 번갈아 뽑는가". 등수별로 묶지 않고 이어 붙이면 큰 소스가 앞을 통째로 가져간다.
    find: '    const tie = perSource.map(a => a[rank]).filter(Boolean) as KakaoSweepRow[]',
    replace: '    const tie = (perSource[rank] ?? []) as KakaoSweepRow[]',
    test: 'src/tests/unit/kakao-sweep-order.test.ts',
    why:
      '미조회 우선(위 항목)만으로는 안 닿았다 — 미조회끼리는 tier 가 줄을 세워 대기열이 ' +
      '`t3 storeinfo 2,742 → t4 commerce 111,256(벽) → t5 storeinfo 15,518` 이 된다(309일). ' +
      '파티션이 빠지면 **소스 하나가 예산을 통째로 가져가고**, 굶는 쪽은 조회 이력이 0이라 ' +
      '"그 소스는 수율이 낮다"로 오독된다(실제로 그렇게 오판해 storeinfo 를 잘라낼 뻔했다).',
  },
  {
    name: 'CPU 상한 — 파트너 수집 회차에 벽시계 마감선이 없다',
    file: 'src/features/marketing/api/company-collect.ts',
    find: ' || Date.now() - startedAt > runDeadlineMs) break',
    replace: ') break',
    test: 'src/tests/unit/ads-cpu-work-cap-callsites.test.ts',
    why:
      '이 레인은 예산(요청 수)만 볼 뿐 회차가 얼마나 오래 도는지는 안 봤다. 실측 `ms=27,410` 으로 ' +
      '**사망 기준선 26,000 을 넘긴 회차가 "성공"으로 기록**됐다 — 화면 어디에도 경고가 없다. ' +
      '마감선이 빠지면 그 상태로 돌아가고, 되돌아가도 **성공으로 보이므로 사람이 못 잡는다.**',
  },
  {
    name: 'CPU 상한 — 카카오 스윕이 예산 밖 행까지 다시 읽는다',
    file: 'src/features/marketing/api/kakao-sweep-lane.ts',
    // ⚠️ 2026-08-05: SQL 이 `kakao-sweep-query.ts` 로 나가면서 인라인 타입이 `KakaoSweepRow` 가 됐다.
    // ⚠️ 2026-08-30: 소스별 조회가 되면서 바인딩이 `(src, rowCap)` 이 됐다. 지키는 것은 이름이 아니라
    //   **cap 이 아니라 rowCap 을 바인딩하는가** — 예산이 못 쓸 행은 읽지도 않는다는 계약.
    find: '      .bind(src, rowCap).all<KakaoSweepRow>',
    replace: '      .bind(src, cap).all<KakaoSweepRow>',
    test: 'src/tests/unit/ads-cpu-work-cap-callsites.test.ts',
    why:
      '예산 천장이 무료 캡(기본 60)이라 시도 가능한 행은 ~50개인데 `LIMIT 600` 으로 읽고 있었다. ' +
      '나머지 550행은 역직렬화만 되고 루프 `break` 에 버려지는데, 그 계산이 무료 플랜 CPU 를 태운다 ' +
      '(실측 6,640ms 에 CPU 한도 사망 — 벽시계 마감 12s 는 닿지도 못했다). **행은 그대로 처리되고 ' +
      '에러도 안 난다** — 되돌아가도 화면에는 아무 변화가 없어 사람이 못 잡는다.',
  },
  {
    name: 'CPU 상한 — 재분류가 시간만 보고 행 총량을 안 본다',
    // 🗺️ 2026-08-05 앵커 이사 — 본문이 `reclassify-lane.ts` 로 추출됐다(알람 이관: cron·알람 두 경로 공용).
    file: 'src/features/marketing/api/reclassify-lane.ts',
    find: 'passes < 5 && !last.done && rows < maxRows && Date.now() - t0 < deadlineMs',
    replace: 'passes < 5 && !last.done && Date.now() - t0 < deadlineMs',
    test: 'src/tests/unit/ads-cpu-work-cap-callsites.test.ts',
    why:
      '08-03 에 이 자리에 붙인 처방이 벽시계 마감선이었는데, 08-04 에 `ms=1316` 으로 **자기 마감선 ' +
      '1,800ms 에 닿기도 전에** CPU 한도로 죽었다. 외부 호출이 없는 DB-only 정규식 루프는 벽시계가 ' +
      '안 흐르는데 CPU 만 탄다 — 시간 조건만 남기면 08-04 상태 그대로다.',
  },
  {
    name: '키워드 목적함수가 다시 "몇 명 모았나"로 되돌아감',
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: ' - yieldPenalty(k) - contactPenalty(k.yt_leads, k.yt_contacts)',
    replace: ' - yieldPenalty(k)',
    test: 'src/tests/unit/influencer-keyword-yield.test.ts',
    why:
      '대표 지시로 목적함수를 **연락처 확보율**로 바꿨다. 이 한 항이 빠지면 점수식은 다시 `saved` 만 ' +
      '보고, 라이브 실측처럼 **연락처 0%인 키워드가 우수로 평가된다**(금천 네일 리드 118 · 이메일 0 · ' +
      '감점 0). 리드 수는 오히려 늘어나므로 **대시보드로는 개선처럼 보인다** — 그게 이 회귀의 위험이다.',
  },
  {
    name: '키워드 성과 재계산이 빠져 감점이 영원히 0',
    file: 'src/features/marketing/api/influencer-maintenance.ts',
    find: '; out.kwyield = await recomputeKeywordContactYieldBucketed(DB).catch(() => null) }',
    replace: ' }',
    test: 'src/tests/unit/influencer-keyword-yield.test.ts',
    why:
      '감점은 `yt_leads`/`yt_contacts` 가 채워져 있어야 작동한다. 재계산 호출이 사라지면 두 값이 ' +
      '영원히 0 이고 `contactPenalty` 는 **증거 부족으로 항상 0 을 돌려준다** — 코드는 그대로인데 ' +
      '목적함수만 조용히 옛것으로 되돌아간다. 에러도 경고도 없다(이 레포가 "헛도는 가드"라 부르는 형태).',
  },
  {
    name: '나라장터 계약 — 마스킹된 전화를 진짜 연락처로 센다',
    file: 'src/features/marketing/api/nara-contract-collect.ts',
    find: "  return raw.includes('*') ? '' : raw",
    replace: '  return raw',
    test: 'src/tests/unit/nara-contract-collect.test.ts',
    why:
      '이 원부는 수주사 전화를 `***********` 로 가려서 준다(실측). 그대로 저장하면 **"연락처 있음"** 으로 ' +
      '집계돼 액션풀(active=1)에 들어간다 — 유어애즈의 유일한 지표가 *"제안 보낼 수 있는 리드 수"* 인데 ' +
      '그 숫자가 거짓이 된다. 전화하면 그제서야 안다. 200 도 받고 저장도 되니 **에러가 어디에도 안 뜬다.**',
  },
  {
    name: '나라장터 계약 — 상권 필터가 풀려 26k 계약이 통째로 유입',
    file: 'src/features/marketing/api/nara-contract-collect.ts',
    find: '  if (!DISTRICT_CONTRACT_RE.test(cntrctNm)) return []',
    replace: '  if (!cntrctNm) return []',
    test: 'src/tests/unit/nara-contract-collect.test.ts',
    why:
      '원부 26,445건 중 상권 계약은 소수이고 나머지는 대학·병원 물품 구매다. 필터가 풀리면 ' +
      '**수집이 성공한 것처럼 보이면서**(저장 수가 오히려 폭증한다) 상권 리드가 잡음에 덮인다. ' +
      '수치가 커지는 방향의 고장이라 대시보드로는 절대 못 알아챈다.',
  },
  {
    name: '나라장터 계약 — 굳은 파라미터 판정이 코드 수정을 이긴다',
    file: 'src/features/marketing/api/nara-contract-collect.ts',
    find: '  if (Number(v || 0) !== NARA_PARAM_STATE_VERSION) return null',
    replace: '  void v',
    test: 'src/tests/unit/nara-contract-collect.test.ts',
    why:
      '레인이 측정한 파라미터 모드를 D1 에 굳히는데, 버전 잠금이 빠지면 **코드 기본값을 고쳐 배포해도 ' +
      'DB 의 옛 판정이 이겨 라이브가 안 변한다.** 인허가 레인에서 정확히 이 사고를 겪었고 ' +
      '(`LICENSE_STATE_VERSION` 이 그 수습이다) 원인을 찾는 데 하루가 갔다 — 배포는 초록불이었다.',
  },
  {
    name: '데모 추첨 자가치유가 발화 안 하는 cron 슬롯에 배선됨',
    // 🌆 2026-08-25: 일간 작업이 `cron/daily-lane.ts` 로 이사했다 — 좌표도 같이 옮긴다.
    //   (안 옮기면 '낡은 지도'로 빨간불이고, 그게 이 가드가 하라고 만든 일이다.)
    file: 'src/worker/cron/daily-lane.ts',
    find: "    ctx.waitUntil(run('demo-fcfs-renew', () => renewDemoFcfs(env)))",
    replace: "    if (cron === '0 * * * *') { ctx.waitUntil(safeCron('demo-fcfs-renew', () => renewDemoFcfs(env))); }",
    test: 'src/tests/unit/cron-slot-registered.test.ts',
    why:
      '숙박 데모 72개가 **추첨 배지 없이** 89,000원짜리 진짜 숙박권으로 보이고 있어 자가치유 백필을 ' +
      '`demo-fcfs-renew` 에 넣고 배포했는데 라이브가 그대로였다. 그 cron 이 `0 * * * *` 블록 안에 있고 ' +
      '그 표현식은 wrangler.toml crons 에 **없다**(3단계 보류) — 즉 한 번도 발화한 적이 없다(하트비트 ' +
      '실측: 시간당 32건이 전부 ads:* 별도 워커, 메인 워커 0건). **에러가 없어** 배포는 초록불이고 ' +
      '리뷰에도 안 걸린다. 짝인 check-cron-heartbeat 는 "safeCron 으로 감쌌는가"만 보므로 못 잡는다.',
  },
  {
    name: '서비스 지도가 낡아 공구 서비스 일을 유어딜 일로 오인',
    file: 'docs/design/urdeal-platform-model.md',
    find: '| **🏪 공구 서비스** (운영자 SaaS)',
    replace: '| ~~삭제된 행~~',
    test: 'src/tests/unit/service-map-currency.test.ts',
    why:
      '지도가 오래 3-서비스였고 도매몰을 여전히 "B2B 도매"로만 적어, 그 사이 도매몰 코드를 용도 변경해 ' +
      '만들어진 **공구 서비스**(운영자 SaaS)가 지도에 없었다. 2026-08-03 세션이 그 서비스의 오픈 차단 ' +
      '항목(미수령 고지·브랜딩·실결제)을 **"유어딜 일"로 대표에게 보고**했다 — 서로 다른 서비스의 할 일이 ' +
      '한 목록에 섞였고 대표가 바로잡았다. 지도는 세션이 "이건 어느 서비스인가"를 판단하는 유일한 근거다.',
  },
  {
    name: '결제수단을 카테고리로 정해 이용권이 카드 결제에서 빠짐',
    file: 'src/pages/GroupBuyDetailPage.tsx',
    find: 'const { flow } = resolveProductFlow(detail)',
    replace: "const flow = isVoucherCategory(detail.category) ? 'voucher_deal' : 'group_buy_toss'",
    test: 'src/tests/unit/payment-flow-naming.test.ts',
    why:
      '결제수단 SSOT 는 `getProductFlow`(deal_only=1 → 딜 / group_buy_status=active → 카드)이고 ' +
      '**카테고리는 판정 기준이 아니다**. `meal_voucher` 인 김밥천국 할인권은 카드 결제다. ' +
      '2026-08-03 에 세션이 낡은 주석을 믿고 "이용권은 카드로 못 산다"고 대표에게 보고했고, ' +
      '그 결과 존재하는 테스트 상품을 두고 새로 만들라고 안내할 뻔했다. 카테고리로 판정하면 ' +
      '이용권 전체가 카드 결제에서 빠진다.',
  },
  {
    name: '데모 판정이 좁은 접두사로 되돌아가 새 데모 종류가 소비자에게 판매 상품으로 보임',
    file: 'src/features/group-buy/api/group-buy-public.routes.ts',
    find: "const DEMO_LAST = `(CASE WHEN ${demoSlugSql('p')} THEN 1 ELSE 0 END)`",
    replace: `const DEMO_LAST = "(CASE WHEN COALESCE(p.slug,'') LIKE 'demo-deal-%' THEN 1 ELSE 0 END)"`,
    test: 'src/tests/unit/demo-raffle-coverage.test.ts',
    why:
      '2026-08-03 실측: `demo-deal-` 접두사가 6군데에 하드코딩돼 있었고, 나중에 생긴 `demo-stay-*` 72개가 ' +
      '어디에도 안 걸렸다. 추첨 설정이 0이라 배지 렌더 `{fcfs && <FcfsBadge/>}` 가 아무것도 안 그렸고 ' +
      '소비자 눈엔 **89,000원짜리 진짜 숙박권**으로 보였다. 후순위 정렬에도 안 걸려 **피드 첫 50건을 전부 점유** ' +
      '(같은 시점 실상품은 3개뿐). 에러가 없어 몇 주간 아무도 몰랐다 — 대표가 화면을 보고 물어서 드러났다.',
  },
  {
    name: '심평원 수집이 마감선 없이 25초짜리 페이지를 3장 연다(67초, 최다)',
    file: 'src/features/marketing/api/hira-hospital-collect.ts',
    find: "if (Date.now() - startedAt > runDeadlineMs) { stoppedBy = 'deadline'; break }",
    replace: '',
    test: 'src/tests/unit/ads-lane-deadlines-final.test.ts',
    why:
      '페이지 한 장이 `AbortSignal.timeout(25000)` 까지 버티고 무료 maxPages=3 ⇒ 최악 75초(+재시도 8초). ' +
      '실측 67초로 유어애즈 최다였다. 부모 cron 이 그걸 못 버티고 죽으면 매달린 자식이 전부 끌려간다. ' +
      '⚠️ per-fetch 25초는 다른 세션의 재시도 실험 변수라 건드리지 않는다 — 이 마감선은 페이지 수만 묶는다.',
  },
  {
    name: '야간 재스캔의 하위작업이 고정 순서라 마지막(naver)이 영구 미실행',
    file: 'src/features/marketing/api/influencer-maintenance.ts',
    find: 'for (const idx of rotatedOrder(from, jobs.length))',
    replace: 'for (const idx of jobs.map((_, i) => i))',
    test: 'src/tests/unit/ads-lane-deadlines-final.test.ts',
    why:
      '하위작업 셋을 순차 실행하는데 마감선을 넣으면서 순서를 고정하면, 앞의 둘이 시간을 다 쓸 때 ' +
      '`naver` 는 매 회차 잘린다. **하루 1회 레인이라 그건 곧 영구 미실행이다.** ' +
      '`sweep-mx` 블록에서 겪은 것과 같은 구조적 기아 — 마감선과 회전은 짝이다.',
  },
  {
    name: '꼬리가 워커 금지 조합(동적 alias import)으로 되돌아감',
    file: 'src/worker-ads/tail-bound.ts',
    find: "const waited = resolvePlan(env as never) === 'paid' ? TAIL_WAIT_MS_PAID : TAIL_WAIT_MS",
    replace: "const { envPlanValue } = await import('@/features/marketing/api/collect-budget')\n  const waited = envPlanValue(undefined, TAIL_WAIT_MS, TAIL_WAIT_MS_PAID, env as never)",
    test: 'src/tests/unit/ads-tail-bound.test.ts',
    why:
      'CLAUDE.md 가 금지하는 조합이다(워커에서 dynamic import + `@/` alias). 이 꼬리에서 던지면 ' +
      '**기록이 통째로 안 남아** 고치려던 고장과 증상이 같아진다 — 원인 규명이 한 바퀴 더 돈다. ' +
      '같은 폴더 `resolvePlan` 을 정적 상대 import 로 쓴다(`tick-history-write.ts` 와 동일).',
  },
  {
    name: '앞 단계가 던지면 요약·스탬프가 통째로 생략됨',
    file: 'src/worker-ads/tail-bound.ts',
    find: '  try {\n    await writeTickSummary(o.DB as never, o.at, o.hourUTC, judgedLaneNames(o.ranNames, r.settled), o.beats.seenBeats, o.env as never)\n  } catch { /* 스탬프까지는 남긴다 */ }',
    replace: '  await writeTickSummary(o.DB as never, o.at, o.hourUTC, judgedLaneNames(o.ranNames, r.settled), o.beats.seenBeats, o.env as never)',
    test: 'src/tests/unit/ads-tail-bound.test.ts',
    why:
      '이 꼬리의 존재 이유가 **기록이 남는 것**이다. 대기·flush·요약 중 하나가 던져서 뒤가 생략되면 ' +
      '고장 그대로다(실제로 배포 첫 회차에 기록이 또 안 남았고, 원인 후보가 바로 이 취약성이었다).',
  },
  {
    name: '꼬리 상한이 25s 로 되돌아감(부모가 못 버티는 값)',
    file: 'src/worker-ads/tail-bound.ts',
    find: 'export const TAIL_WAIT_MS = 10_000',
    replace: 'export const TAIL_WAIT_MS = 25_000',
    test: 'src/tests/unit/ads-tail-bound.test.ts',
    why:
      '25s 로는 밤사이 10회차 중 3회 꼬리가 안 돌았고 `cap` 이 4→2 로 되물러났다(2026-08-04 실측). ' +
      '상한이 있으면 최대 그만큼만 기다리므로, 그래도 못 남긴다는 건 **부모가 25s 조차 못 버틴다**는 뜻이다. ' +
      '값을 다시 올리려면 라이브 근거(이력 구멍 감소 실측)가 먼저 있어야 한다.',
  },
  {
    name: '회차 꼬리가 다시 무한정 기다림(학습기 갱신 자리가 통째로 사라짐)',
    file: 'src/worker-ads/tail-bound.ts',
    find: 'await Promise.race([Promise.all(tracked), deadline])',
    replace: 'await Promise.all(tracked)',
    test: 'src/tests/unit/ads-tail-bound.test.ts',
    why:
      '`cap` 을 갱신하는 자리는 회차 꼬리 하나뿐인데, 띄운 레인이 전부 끝나기를 기다리면 부모가 못 버틸 때 ' +
      '요약도 학습도 **통째로 실행되지 않는다**. 실측: 이력이 09:00 KST 에서 5시간 정지했는데 디스패치 기록은 ' +
      '매 회차 정상이고 cron_failures 는 0이었다(예외 없이 잘려 실패로도 안 남는다). 그래서 학습기가 바닥 2 에 고착됐다.',
  },
  {
    name: '못 기다린 레인을 판정에 넘김 — 회차가 늘 해로움이 되는 부호 반대 고착',
    file: 'src/worker-ads/tail-bound.ts',
    find: 'judgedLaneNames(o.ranNames, r.settled)',
    replace: 'o.ranNames',
    test: 'src/tests/unit/ads-tail-bound.test.ts',
    why:
      '`tickHarmed` 는 `fail + miss` 로 판정하고 `miss` 는 *띄웠는데 하트비트가 없는* 레인이다. ' +
      '상한을 넣고도 아직 도는 레인을 그대로 넘기면 전부 miss 로 잡혀 **모든 회차가 항상 해로움**이 된다 — ' +
      '고치려던 것과 **부호만 반대인 같은 고착**이다. 끝난 레인만 판정 대상이어야 한다.',
  },
  {
    name: '🧾 게이트가 없는 검증 절차를 가리켜도 통과한다 (엉뚱한 절차로 머니 게이트를 켠다)',
    file: 'src/features/admin/api/admin-system-monitoring.routes.ts',
    find: "staging_ref: 'S7'",
    replace: "staging_ref: 'S99'",
    test: 'src/tests/unit/ops-gate-reachable.test.ts',
    why:
      'CLAUDE.md 는 게이트를 만들 때 체크리스트 항목을 함께 추가하라고 규정하는데 **그 참조가 맞는지는 ' +
      '아무도 안 봤다.** 실측: 이 게이트를 등록하며 S1(커미션 예산 캡)을 붙였다 — 켜려는 사람이 ' +
      '엉뚱한 검증 절차를 읽게 된다. 게이트가 없어서 나는 사고보다 잘못된 절차로 켜서 나는 사고가 더 비싸다.',
  },
  {
    name: '🧪 복원 훈련이 다시 옛 백업으로 초록불을 낸다 (신선도 검사 제거)',
    file: '.github/workflows/d1-restore-drill.yml',
    find: '          if [ "$AGE_DAYS" -gt 14 ]; then',
    replace: '          if [ "$AGE_DAYS" -gt 99999 ]; then',
    test: 'src/tests/unit/backup-failure-visible.test.ts',
    why:
      '훈련은 "가장 최근 *성공*" 을 집어오므로 백업이 몇 주째 실패해도 옛 성공분으로 초록을 낸다. ' +
      '실측: 마지막 성공이 26일 전(07-29)인데 08-01 훈련은 초록이었고 09-01 도 그대로면 또 초록이다. ' +
      '"복원 가능한 백업이 있다"가 사실이 아닌데 초록인 상태 — 이 레포의 조용한 부재 클래스다.',
  },
  {
    name: '🚨 백업 실패 통보가 다시 디스코드 훅 하나에만 걸린다 (그 훅은 비어 있었다)',
    file: '.github/workflows/d1-backup.yml',
    find: '              await github.rest.issues.create({',
    replace: '              await Promise.resolve({ /* 이슈 생성 제거 */ } && {',
    test: 'src/tests/unit/backup-failure-visible.test.ts',
    why:
      '`DISCORD_WEBHOOK_URL` 이 실제로 비어 있어 08-05·08-12·08-19 3주 연속 실패가 통보 0 이었다. ' +
      '그 artifact 가 월간 복원 훈련의 입력이라, 결과적으로 07-29 이후 "복원되는 것이 확인된 백업"이 0 이다. ' +
      '설정되지 않은 시크릿에 알림을 걸면 알림이 없는 것과 같다.',
  },
  {
    name: '🚨 wrangler 실패가 다시 원인을 안 남긴다 (3주치 로그가 그 상태였다)',
    file: '.github/workflows/d1-backup.yml',
    find: ' > tables.json 2> wrangler.err; then',
    replace: ' > tables.json; then',
    test: 'src/tests/unit/backup-failure-visible.test.ts',
    why:
      'stdout 만 파일로 보내고 stderr 를 안 붙잡으면 `bash -e` 가 그 자리에서 죽어 로그에 원인이 ' +
      '한 줄도 안 남는다. 실패를 3주간 못 고친 이유가 정확히 이것이다 — 무엇이 틀렸는지 알 수가 없었다.',
  },
  {
    name: '🪦 사라진 하트비트 이름을 그냥 보내 준다 (영원한 빨간불이 채널을 침묵시킨다)',
    file: 'scripts/check-beat-name-retirement.mjs',
    find: '  return removed.filter((n) => !mapped.has(n) && !String(mapSrc || \'\').includes(`${ALLOW_MARK} ${n}`))',
    replace: '  return []',
    test: 'src/tests/unit/beat-name-retirement.test.ts',
    why:
      '이 판정을 빼면 이름을 조용히 없애도 아무 말이 없다. 그 결과가 #1056 이다 — 죽은 이름 하나로 ' +
      '경보 채널이 21일 침묵했고, 그 사이 정산 16개 누락이 신호 0 이었다. 하루에 두 번 난 사고다.',
  },
  {
    name: '🫀 표식을 안 심어 같은 변화를 매 회차 반복 보고한다 (#845 재발)',
    file: '.github/workflows/uptime.yml',
    find: `                const body = String(open.body || '').replace(/<!-- stale:[^>]* -->/, '').trimEnd()`,
    replace: '                const body = String(open.body || \'\')  // 표식 갱신 제거',
    test: 'src/tests/unit/uptime-silence-behavior.test.ts',
    why:
      '비교 기준(표식)을 갱신하지 않으면 다음 회차가 같은 diff 를 또 낸다 — 10분마다 코멘트가 쌓여 ' +
      '#845 처럼 84개가 되고 아무도 안 읽게 된다. 이 경보를 죽이는 두 가지 방법 중 하나다(다른 하나는 침묵).',
  },
  {
    name: '🔑 빈 자격 값이 다시 페이로드에 실린다 (저장만 눌러도 토큰이 지워진다)',
    file: 'src/pages/admin-platform-settings/settings-payload.ts',
    find: "    if (!v || base[k] === v) continue",
    replace: '    if (base[k] === v) continue',
    test: 'src/tests/unit/admin-settings-save-payload.test.ts',
    why:
      "'교체' 를 누르면 입력칸이 빈 채로 열린다. 그 상태로 저장하면 빈 문자열이 upsert 돼 " +
      '**저장돼 있던 토큰이 지워진다.** 화면엔 "저장되었습니다" 만 뜨고 자격은 사라진다.',
  },
  {
    name: '💾 저장이 다시 전체 스냅샷을 보낸다 (서브리퀘스트 한도 → 무조건 저장 실패)',
    file: 'src/pages/admin-platform-settings/settings-payload.ts',
    find: '    if (base[k] !== v) payload[k] = v',
    replace: '    payload[k] = v',
    test: 'src/tests/unit/admin-settings-save-payload.test.ts',
    why:
      '이 폼은 `platform_settings` **전체**로 시드된다(하트비트만 129행). 전부 보내면 서버가 ' +
      '키당 write 를 돌려 무료 플랜 서브리퀘스트 50 을 넘고 **한 줄도 저장되지 않는다** — ' +
      '2026-08-25 에 대표가 무엇을 넣어도 "저장 실패" 만 뜨던 진짜 이유다.',
  },
  {
    name: '💾 서버가 다시 키당 왕복으로 쓴다 (호출부가 커지면 같은 사고 재발)',
    file: 'src/features/admin/api/admin-tools.routes.ts',
    find: '    await c.env.DB.batch(entries.slice(i, i + 100).map(([key, value]) => stmt.bind(key, String(value))))',
    replace: '    for (const [key, value] of Object.entries(body)) { await stmt.bind(key, String(value)).run() }',
    test: 'src/tests/unit/admin-settings-save-payload.test.ts',
    why:
      'batch 는 몇 개를 담든 왕복 1회다. 키당 왕복으로 돌아가면 페이로드 크기가 곧 생사가 되고, ' +
      '호출부가 언제든 다시 커질 수 있다(실제로 그렇게 8월 내내 먹통이었다).',
  },
  {
    name: '🔑 저장 실패가 다시 이유를 안 말한다 (원인 불명 왕복)',
    file: 'src/pages/AdminPlatformSettingsPage.tsx',
    find: '        detail ? `저장 실패 — ${detail}`',
    replace: "        false ? `저장 실패` ",
    test: 'src/tests/unit/admin-creds-save-ux.test.ts',
    why:
      '서버는 400 과 함께 **어느 키가 왜 틀렸는지**를 준다. 그걸 버리고 "저장 실패" 만 띄우면 ' +
      '대표는 토큰을 넣어도 왜 안 되는지 알 길이 없다 — 2026-08-25 에 그것 때문에 왕복이 네 번 났다.',
  },
  {
    name: '🔑 자격 카드의 저장 버튼이 사라진다 (맨 위 헤더까지 스크롤해야 함)',
    file: 'src/pages/admin-platform-settings/CloudflareCredsSection.tsx',
    find: '        <button onClick={onSave} disabled={saving}',
    replace: '        <button disabled={saving}',
    test: 'src/tests/unit/admin-creds-save-ux.test.ts',
    why:
      '입력칸은 페이지 맨 아래인데 저장 버튼이 맨 위 헤더에만 있으면, 붙여넣고 저장을 못 찾는다. ' +
      '실제로 대표가 그래서 저장을 못 했고 D1 값이 23일째 옛것이었다.',
  },
  {
    name: '🔑 토큰 권한 안내가 다시 D1 Read 로 좁아진다 (주간 백업이 죽는다)',
    file: 'src/pages/admin-platform-settings/CloudflareCredsSection.tsx',
    find: "만료일은 비워 두세요(무기한). 권한: Account → D1 / Workers Scripts / Workers KV / Workers R2 / Pages = Edit",
    replace: "권한은 D1 = Read 하나면 됩니다",
    test: 'src/tests/unit/admin-creds-save-ux.test.ts',
    why:
      'wrangler d1 export 는 **D1 = Edit** 이 필요하다. 화면이 Read 만 시키면 그대로 만들어지고, ' +
      '그 토큰으로 주간 백업이 3주 연속 실패했다(2026-08-05·12·19 실측). 안내문이 사고를 만든 사례다.',
  },
  {
    name: '🫀 cron 침묵 경보가 다시 이진 판정으로 — 열려 있으면 영원히 조용해진다',
    file: '.github/workflows/uptime.yml',
    find: '            } else if (down && open && parsed) {',
    replace: '            } else if (false) {',
    test: 'src/tests/unit/uptime-cron-silence.test.ts',
    why:
      '이슈 #1056 이 08-04 부터 21일째 열린 채 한 줄도 갱신되지 않았다. 그 사이 08-24 에 일간 16개 ' +
      '(정산 성숙·원장 정합 포함)가 통째로 빠졌는데 **새 신호가 0** 이었다 — 이미 열려 있었기 때문이다. ' +
      '죽은 이름을 걷어내는 것만으로는 부족하다: 오래 사는 빨간불은 또 생기고, 그때마다 채널이 통째로 죽는다.',
  },
  {
    name: '🫀 침묵 목록 파싱 실패가 "전부 회복"으로 읽힌다 (거짓 해소)',
    file: '.github/workflows/uptime.yml',
    find: "            const parsed = raw === '?' ? null : raw.split(',').map(s => s.trim()).filter(Boolean)",
    replace: "            const parsed = raw.split(',').map(s => s.trim()).filter(Boolean)",
    test: 'src/tests/unit/uptime-cron-silence.test.ts',
    why:
      '응답을 못 받았을 때(타임아웃·5xx)와 "침묵 0건"은 정반대인데 둘 다 빈 목록이 된다. 섞으면 ' +
      '헬스체크가 죽은 순간 **전부 해소됐다는 코멘트**가 나가고, 그게 이 경보의 신뢰를 끝낸다.',
  },
  {
    name: '개명 지도가 빠져 죽은 이름이 5주 더 빨간불 (상시 빨강이 진짜 다운을 가린다)',
    file: 'src/worker/utils/cron-beat-retirement.ts',
    find: "  if (successor && freshBaseNames.has(successor)) return 'superseded'",
    replace: '  // (개명 판정 제거)',
    test: 'src/tests/unit/cron-beat-retirement.test.ts',
    why:
      '`d1-backup` 은 08-02 에 OOM 으로 죽고 `d1-backup-chunked` 가 이어받았는데 옛 하트비트 행은 남았다. ' +
      '나이 규칙(8배)은 주간 임계(10,440분) 기준이라 **58일**을 기다린다 — 라이브 실측 3.1× 라 아직 `judge`, ' +
      '즉 5주를 더 빨갛게 있는다. 이 파일 자신이 적어 둔 대로 상시 빨강은 진짜 다운을 가린다.',
  },
  {
    name: '개명 대체가 후임의 고장까지 숨긴다 (사각지대 자가생성)',
    file: 'src/worker/utils/cron-beat-retirement.ts',
    find: "  if (successor && freshBaseNames.has(successor)) return 'superseded'",
    replace: "  if (successor) return 'superseded'",
    test: 'src/tests/unit/cron-beat-retirement.test.ts',
    why:
      '후임이 신선할 때만 대체로 쳐야 한다. 신선도 검사를 빼면 후임이 죽어도 옛 이름이 조용해져, ' +
      '백업이 통째로 멎었는데 아무 데도 안 뜨는 상태가 된다 — 걷어내려던 것보다 나쁜 사고다.',
  },
  {
    name: 'BACKUP_BUCKET 요구가 죽은 슬롯에만 남는다 (명부가 평가되지 않음)',
    file: 'src/worker/utils/cron-required-env.ts',
    find: "  '2,17,32,47 * * * *': [",
    replace: "  'ZZ 죽은 슬롯 * * * *': [",
    test: 'src/tests/unit/cron-required-env.test.ts',
    why:
      '백업은 `2,17,32,47` 전용 트리거로 이사했다. 요구사항이 옛 `0 20 * * 0` 에만 붙어 있으면 ' +
      '그 슬롯은 등록돼 있지 않아 **한 번도 평가되지 않는다** — BACKUP_BUCKET 이 사라져도 명부가 침묵한다.',
  },
  {
    name: '개명된 하트비트가 다시 게이트를 물어 영구 503 (사이트 다운 감지가 가려짐)',
    file: 'src/worker/utils/cron-beat-retirement.ts',
    find: "  if (raw.includes('?') && freshBaseNames.has(beatBaseName(raw))) return 'superseded'",
    replace: '  // (superseded 판정 제거)',
    test: 'src/tests/unit/cron-beat-retirement.test.ts',
    why:
      '하트비트 행은 레인보다 오래 산다. 개명·DO알람 인수된 이름은 아무도 갱신하지 않아 **영원히 stale** 이고, ' +
      '그러면 `/api/_healthcheck/cron` 이 영구 503 이 된다. 실측 피해가 크다: uptime 프로브가 그 503 을 ' +
      '"사이트 다운"과 같은 바구니로 세어, 장애 이슈 #845 가 6일째 열린 채 코멘트 84개가 쌓이는 동안 ' +
      '**진짜 다운을 감지할 수 없었다**. 이 주입은 그 회귀를 재현한다.',
  },
  {
    name: '기아 방지 슬롯 배선이 빠짐 — 미실행 키워드가 다시 무한 연기',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: '  const rescue = pickStarvationRescue(kws, new Set(interleaved.map(p => p.id)))\n  const finalPicks = rescue ? [rescue, ...interleaved.slice(0, Math.max(0, totalPick - 1))] : interleaved',
    replace: '  const finalPicks = interleaved',
    test: 'src/tests/unit/ads-rotation-health.test.ts',
    why:
      '함수(`pickStarvationRescue`)가 있어도 **배선이 빠지면 아무 일도 안 한다** — 이 레포의 "코드에 있다 ≠ ' +
      '살아 있다" 클래스. 라이브 실측: 자동확장 키워드 24개가 생성 14.9일째 실행 0회(커서 거리 275 ≈ 10일 더). ' +
      'starved 경보가 실전에서 처음 잡은 사고의 수리 지점이라, 배선 소실 = 그 사고의 무음 재발이다.',
  },
  {
    name: '순환 경보가 다시 "해제될 수 없는" 임계로 회귀',
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: 'export const ROTATION_STARVE_CYCLES = 3',
    replace: 'export const ROTATION_STARVE_CYCLES = 2',
    test: 'src/tests/unit/ads-rotation-health.test.ts',
    why:
      '이 경보의 병은 "안 울리는 것"이 아니라 **꺼질 수 없는 것**이었다(임계 2일 < 한 바퀴 6.5일 → 완벽해도 80% 가 걸림). ' +
      '배수를 실측 최악(2.21바퀴)보다 낮추면 정상 상태가 다시 경보가 된다 — 매일 울리는 경보는 곧 안 읽히는 경보다. ' +
      '이 주입은 그 회귀를 재현한다.',
  },
  {
    name: '매시간 레인이 gap 없이 등록돼 침묵 판정에서 통째로 빠짐',
    // 🔁 2026-08-03: 조립이 `lane-cadence.laneCadenceFields` 로 추출되면서 이 줄이 이사했다
    //   (같은 필드가 미루기 판정에도 쓰여 매시간 레인을 통째로 `always` 로 만들던 것을 끊으면서).
    //   불변식은 그대로다 — **기본값 없이 undefined 를 그대로 넘기면** 그 레인이 침묵 판정에서 빠진다.
    file: 'src/worker-ads/lane-cadence.ts',
    find: '  const gapMin = opts?.gap ?? hourlyGapMinutes()',
    replace: '  const gapMin = opts?.gap as number',
    test: 'src/tests/unit/ads-lane-gap-judgeable.test.ts',
    why:
      '자식 하트비트(`writeSelfBeat`)는 설계상 cron 식을 안 싣고 부모가 넘긴 `gap` 만 믿는데, ' +
      '자식 쓰기가 **나중**이라 부모가 실어 둔 `cron` 을 덮는다. 둘 다 없으면 `getCronHealth` 가 ' +
      '그 레인을 `missing` 으로 빼고 stale 검사를 **안 한다** — 게다가 `missing` 은 `ok` 를 안 깬다. ' +
      '⇒ 그 레인은 조용히 멈춰도 dead-man\'s switch 가 초록이다. 실측: `ads:sweep-kakao-chain`(매시간 17초)이 ' +
      '정확히 그 상태였고, "안 도는 것"과 "판정 대상이 아닌 것"이 화면에서 똑같이 생겼다.',
  },
  {
    name: '요금제 유료값을 만들어 놓고 선택부를 안 붙임(파일 경계를 넘는 배선)',
    file: 'src/features/marketing/api/influencer-maintenance.ts',
    find: 'envPlanValue(undefined, RESCAN_DEADLINE_MS, RESCAN_DEADLINE_MS_PAID, env)',
    replace: 'RESCAN_DEADLINE_MS',
    test: 'src/tests/unit/ads-plan-knobs.test.ts',
    why:
      '상수를 만드는 것과 **그 상수가 선택되는 것**은 다른 일이다 — 후자가 빠지면 유료로 바꿔도 ' +
      '그 축은 안 오르고 **에러는 안 난다**. 이 항목은 특히 **선언과 선택이 다른 파일**인 경우를 고정한다: ' +
      '600줄 캡 때문에 회전 정책을 모듈로 뺀 순간 파일-지역 판정이 오탐을 냈고, 그 교정판의 첫 시도는 ' +
      '`import` 줄에 남은 이름 때문에 **주입에도 초록**이 떴다(텍스트 존재는 구조의 증거가 아니다).',
  },
  {
    name: '회전 커서를 읽어 놓고 항상 0번부터 시작(회전이 죽음)',
    file: 'src/features/marketing/api/rescan-rotation.ts',
    find: 'const start = normalizeOrder(String(from), len)',
    replace: 'const start = 0',
    test: 'src/tests/unit/ads-lane-deadlines-final.test.ts',
    why:
      '배선(호출)은 남아 있는데 산술만 죽으면 **텍스트 검사는 통과**한다 — 위 항목이 못 보는 자리다. ' +
      '그래서 회전은 문자열이 아니라 **동작**으로도 검증한다(회차당 1개만 돌아도 3회차에 셋 다 선두를 받는가).',  },
  {
    name: '주간 D1 백업이 인덱스/트리거/뷰를 안 담아 복구본에서 멱등 UNIQUE 가 사라짐',
    file: 'src/worker/cron/d1-backup.ts',
    find: 'if (objects.length > 0) {',
    replace: 'if (false) {',
    test: 'src/tests/unit/d1-backup-restorable.test.ts',
    why:
      '덤프가 `type=\'table\'` 만 뽑던 시절의 동작이다. 프로덕션 실측 인덱스 610(UNIQUE 46) · 트리거 7 · 뷰 1 이 ' +
      '전부 백업에서 빠지고, 복구하면 `INSERT OR IGNORE + partial UNIQUE` 로 지키던 멱등(머니 룰 #3)이 없어져 ' +
      '**같은 ref 로 두 번 적립이 통과**한다(2026-08-03 축소판 복구 리허설에서 재현). 백업은 ok=true 로 성공하고 ' +
      '복구 검증 쿼리도 행 수만 세므로 **어디서도 빨간불이 안 뜬다** — 그래서 테스트로 박았다.',
  },
  {
    name: 'FTS5 그림자 테이블을 덤프에 실어 BLOB 손상 + 매주 무결성 경고',
    file: 'src/worker/cron/d1-backup.ts',
    find: '.filter((n) => !isInternalTable(n) && !isFtsShadowTable(n, virtualTables))',
    replace: '',
    test: 'src/tests/unit/d1-backup-restorable.test.ts',
    why:
      '`products_fts` 는 외부콘텐츠(content=products) FTS 라 그림자 테이블은 색인 내부구조다. ' +
      '`_data`/`_docsize` 는 BLOB 이라 문자열로 뭉개지고, `_idx`/`_config` 와 D1 내부 `_cf_KV` 는 ' +
      'WITHOUT ROWID 라 `SELECT rowid` 가 실패해 dump 실패 테이블로 남는다. 복구 후 `rebuild` 한 번이면 ' +
      '색인은 원본에서 정확히 재생성되므로 깨진 그림자를 실어 나를 이유가 없다.',
  },
  {
    name: "dead-man's switch 의 의도된 503 을 5xx 로 세어 채널을 영구 점유",
    file: 'src/worker/middleware/error-rate-monitor.ts',
    find: "if (status === 503 && new URL(c.req.url).pathname === '/api/_healthcheck/cron') return;",
    replace: '',
    test: 'src/tests/unit/five-xx-observability.test.ts',
    why:
      '경로 계측을 붙이자 24시간 유일한 5xx 가 `/api/_healthcheck/cron` 이었다 — 고장이 아니라 ' +
      '**cron 침묵을 알리는 설계상 503** 이고, 외부 프로브가 10분마다 두드린다. 그걸 세면 5xx 채널이 ' +
      '영구 점유돼 **진짜 5xx 가 와도 구분이 안 된다**(같은 PR 이 고친 거짓 경보와 같은 클래스). ' +
      '침묵 자체는 uptime.yml + 자가진단이 각자 채널로 이미 보고하므로 여기서 빼도 잃는 정보가 없다.',
  },
  {
    name: '5xx 경보가 1건을 "스파이크"라 불러 매일 거짓 ⚠️ 를 냄',
    file: 'src/worker/cron/daily-self-diagnostic.ts',
    find: 'if (Number(row?.worst || 0) >= 10) issues.push',
    replace: 'if (true) issues.push',
    test: 'src/tests/unit/five-xx-observability.test.ts',
    why:
      '실측상 모든 창이 `count=1`(시간당 1건)인데 화면엔 ⚠️ 로 떴다. 스파이크 임계는 10/분이므로 ' +
      '그건 스파이크가 아니다 — 거짓 경보이고, **진짜 스파이크가 왔을 때 구분이 안 된다.** ' +
      '임계 미만은 정보로 남기고 🔴 는 실제로 넘었을 때만 올린다.',
  },
  {
    name: '5xx 경보에 무엇이 실패했는지가 없어 조치 불가',
    file: 'src/worker/middleware/error-rate-monitor.ts',
    find: "VALUES (?, '5xx_path', ?, 1)",
    replace: "VALUES (?, 'x', ?, 1)",
    test: 'src/tests/unit/five-xx-observability.test.ts',
    why:
      '이 표엔 숫자만 있었다(`key=global`). "5xx 가 있었다"는 알아도 **어디서** 났는지 알 수 없어 ' +
      '경보를 받고도 손에 쥔 것이 없었다. `key` 에 경로를 넣어 같은 표·같은 인덱스로 분포를 얻는다 ' +
      '(스파이크 판정은 global 합계 그대로 — 경로가 갈려도 잡힌다).',
  },
  {
    name: '카카오 전화 스윕이 마감선 없이 회차를 늘림(31초, 침묵 1위)',
    file: 'src/features/marketing/api/kakao-sweep-lane.ts',
    find: "if (Date.now() - startedAt > runDeadlineMs) { stoppedBy = 'deadline'; break }",
    replace: '',
    test: 'src/tests/unit/ads-lane-deadlines.test.ts',
    why:
      '예산(`budget.left`)은 **요청 수**만 세고 응답이 얼마나 걸리는지는 안 본다. 예산이 남아 있는 한 ' +
      '느린 카카오 조회가 계속 쌓여 부모 cron 의 CPU 를 태우고, 부모가 죽으면 매달린 자식이 전부 끌려간다.',
  },
  {
    name: 'MX 스윕이 블록 고정 순서라 두 번째 블록이 영구히 굶음',
    file: 'src/features/marketing/api/email-mx-sweep.ts',
    find: 'if (firstIsCompany) { await runCompany(); await runProspects() }',
    replace: 'await runCompany(); await runProspects()',
    test: 'src/tests/unit/ads-lane-deadlines.test.ts',
    why:
      '마감선은 일을 줄이는 게 아니라 **미루는** 것이다. 블록 ①→② 순서가 고정이면 ①에서 마감선에 ' +
      '걸릴 때 ②(매장 후보)는 **매 회차 한 번도 안 돌아** `cursorS` 가 영원히 멈춘다. ' +
      '마감선을 넣으면서 이 회전을 빼면 **없던 기아를 새로 만드는 것**이다.',  },
  {
    name: '공고 스캐너가 마감선 없이 회차를 늘려 부모 CPU 를 태움',
    file: 'src/features/marketing/api/notice-scan.ts',
    find: "if (Date.now() - startedAt > runDeadlineMs) { stoppedBy = 'deadline'; break }",
    replace: '',
    test: 'src/tests/unit/notice-scan-deadline.test.ts',
    why:
      '이 레인은 실측 31초(cpu_risk=danger)였는데 예산 20 에 실제 호출은 6번뿐이라 **예산이 한 번도 안 걸린다**. ' +
      '비용은 요청 수가 아니라 시간인데 시간을 재는 것이 없었다 — 공공 API 하나가 15초까지 버티니 최악 90초다. ' +
      '부모 cron 이 그걸 못 버텨 자식을 끌고 죽는다(`dispatch-budget.ts` 가 기록한 그 구조).',
  },
  {
    name: '마감선만 넣고 회전을 빼 뒤쪽 키워드가 영원히 굶음',
    file: 'src/features/marketing/api/notice-scan.ts',
    find: 'const kw = KEYWORDS[(kwFrom + i) % KEYWORDS.length]',
    replace: 'const kw = KEYWORDS[i]',
    test: 'src/tests/unit/notice-scan-deadline.test.ts',
    why:
      '마감선은 일을 줄이는 게 아니라 **미루는** 것이다. 시작점을 고정하면 매 회차 같은 앞쪽만 돌고 ' +
      '뒤쪽 키워드는 **한 번도** 조회되지 않는다 — 레인 단위에서 이미 겪은 구조적 기아를 키워드 단위에서 ' +
      '반복하는 셈이다. 마감선과 회전 커서는 반드시 같이 간다.',
  },
  {
    name: '주간 백업이 products·sellers 를 조용히 빼먹음(커서 한 칸이 컬럼 한도 초과)',
    file: 'src/worker/cron/d1-backup.ts',
    find: 'SELECT * FROM ${table} WHERE ${pk} > ?',
    replace: 'SELECT rowid, * FROM ${table} WHERE ${pk} > ?',
    test: 'src/tests/unit/d1-backup-wide-tables.test.ts',
    why:
      'D1 결과 컬럼 한도는 100 인데 `products`·`sellers` 는 **이미 정확히 100컬럼**이다. ' +
      '페이징용 `rowid` 한 칸을 더하면 101 이 되어 `too many columns in result set` 으로 ' +
      '**그 두 테이블만** dump 에서 통째로 빠진다. 2026-08-03 첫 회차가 그렇게 나갔다 — ' +
      '파일은 19MB 로 멀쩡해 보였고 알림도 "완료"였다. 그 백업으로 복구하면 상품도 셀러도 없다.',
  },
  {
    name: '백업 실패를 catch 가 삼켜 하트비트에 ok:true 로 남음',
    file: 'src/worker/cron/d1-backup.ts',
    find: 'throw err instanceof Error ? err : new Error(msg);',
    replace: 'return { success: false, error: msg };',
    test: 'src/tests/unit/d1-backup-wide-tables.test.ts',
    why:
      '`safeCron` 은 **예외가 나야** ok:false 를 남기고 cron_failures 에 기록한다. 그냥 반환하면 ' +
      '실패한 백업이 하트비트에서 성공처럼 보인다 — 재해복구에서 이건 가장 나쁜 거짓말이다. ' +
      '같은 파일의 `BACKUP_BUCKET` 미바인딩이 2026-06-12 에 throw 로 바뀐 것과 같은 이유.',
  },
  {
    name: '이용권 정산이 없는 컬럼(products.commission_rate)을 읽어 회차 전체가 죽음',
    file: 'src/worker/cron/auto-settlement.ts',
    find: 'COALESCE(s.commission_rate, ?)',
    replace: 'COALESCE(p.commission_rate, ?)',
    test: 'src/tests/unit/auto-settlement-rail-a.test.ts',
    why:
      '`products` 에 `commission_rate` 는 **존재한 적이 없다**(프로덕션 pragma 0 · baseline 97컬럼에도 없음). ' +
      '그래서 이 SELECT 는 매일 03:00 KST 에 `no such column` 으로 던지고 정산 회차가 통째로 죽었다. ' +
      '셀러별 수수료의 SSOT 는 `sellers.commission_rate` 다. SELECT 절은 `check-sql-column-exists` 의 ' +
      '**명시된 사각지대**(JOIN/alias 복잡도로 skip)라 정적 가드가 못 봤다 — 그래서 테스트로 박았다.',
  },
  {
    name: '정산 cron 이 Rail A 를 스스로 프로비저닝해 이중지급을 깨움',
    file: 'src/worker/cron/auto-settlement.ts',
    find: 'if (!(await railAProvisioned(DB))) {',
    replace: 'if (false) {',
    test: 'src/tests/unit/auto-settlement-rail-a.test.ts',
    why:
      'Rail A(`restaurant_settlements`)는 프로덕션에 **테이블조차 없다** — 한 행도 만든 적이 없다. ' +
      '실제 지급은 Rail B(원장→payouts)가 한다. 여기서 게이트를 없애면 과거 사용분 전체가 Rail A 에 ' +
      '한꺼번에 적재되고, 두 레일은 서로의 멱등 마커를 안 보므로 **같은 매출을 두 번 지급**한다. ' +
      '`settlement-reconciliation.md` §Severe 3 이 머니 경로로 파킹해 둔 자리다.',
  },
  {
    name: '컬럼 가드의 SELECT 패스가 보간 쿼리를 통째로 건너뛰어 헛돎',
    file: 'scripts/check-sql-column-exists.mjs',
    find: "      let prev\n      do { prev = stmt; stmt = stmt.replace(/\\$\\{[^{}]*\\}/g, ' ') } while (stmt !== prev)",
    replace: '      continue',
    test: 'src/tests/unit/auto-settlement-rail-a.test.ts',
    why:
      '첫 구현이 `${}` 보간을 보면 statement 를 건너뛰었는데, **이 사건의 원본 쿼리**' +
      '(`auto-settlement` 의 `${ledgerSkipClause}`)가 정확히 그 형태라 주입 검증에서 초록이 떴다. ' +
      '보간 조각만 지우고 나머지 리터럴은 검사해야 한다 — 안 그러면 SELECT 패스를 붙여 놓고도 ' +
      '정작 그것 때문에 만들어진 결함을 못 본다.',
  },
  {
    name: '일일 진단이 캐리어에 없는 Pages 전용 키로 매일 거짓 🔴 를 냄',
    file: 'src/worker/cron/daily-self-diagnostic.ts',
    find: 'const carrierKeys = [...new Set(',
    replace: "const carrierKeys = ['JWT_SECRET', ...new Set(",
    test: 'src/tests/unit/diagnostic-carrier-scope.test.ts',
    why:
      '`JWT_SECRET`·`REFRESH_TOKEN_SECRET`·`KAKAO_REST_API_KEY` 는 **Pages** 에 있고 cron 캐리어엔 ' +
      '없는 게 정상인데, 진단이 자기 env 에서 찾아 매일 🔴 3건을 냈다(라이브 `/api/version` 은 셋 다 present). ' +
      '거짓 경보 옆에 진짜가 섞이면 구분이 안 된다 — 늑대소년은 알림을 켜는 순간이 아니라 이미 시작돼 있었다.',
  },
  {
    name: '매장 보강이 크롤 불가 URL 에 슬롯을 낭비함',
    file: 'src/features/marketing/api/prospect-enrich.ts',
    find: '${COOL} AND ${platformNot}',
    replace: '${COOL}',
    test: 'src/tests/unit/prospect-enrich-platform-url.test.ts',
    why:
      '이 레인은 회차당 **8건**만 처리하는데(deadline) 실측상 그중 **4건이 차단 호스트**(인스타·블로그·카페)였다. ' +
      '소상공인의 홈페이지가 대부분 그것이라 이메일이 구조적으로 없는데 LIMIT 슬롯과 예산은 똑같이 먹는다 — ' +
      '진짜 사이트가 영영 안 뽑힌다. 파트너 레인이 07-28 에 같은 실측으로 이미 받은 처방이다.',
  },
  {
    name: '무수확 판정이 풀 포화를 고장으로 오인(오경보)',
    file: 'src/features/marketing/api/lane-yield-health.ts',
    find: 'if (totalSaved > 0 && found === 0 && err)',
    replace: 'if (totalSaved > 0 && err)',
    test: 'src/tests/unit/lane-yield-health.test.ts',
    why:
      '발굴은 되는데 저장이 0 인 것은 **정상**이다(풀 포화 = 전부 중복). `found` 조건을 빼면 그 회차가 ' +
      '매번 고장으로 신고돼 경보가 신뢰를 잃는다. ⚠️ 이 항목의 첫 픽스처엔 `diag.error` 가 없어 ' +
      '**주입해도 초록불이었다** — "가드가 막는다는 그 경우"가 픽스처에 실재해야 한다는 것을 직접 증명했다.',
  },
  {
    name: '후보 경로 프로브가 임의 호스트를 허용(SSRF)',
    file: 'src/features/marketing/api/public-data-probe.ts',
    // 2026-08-02: 호스트가 단수 상수 → **열거 목록**이 되어 지도를 갱신했다.
    // 2026-08-03: 표준데이터 게이트웨이(`api.data.go.kr`)를 넓히며 또 갱신 — 두 번 다
    //   ⚠️ **갱신을 알려 준 게 이 검사 자신이다**("낡은 지도" 모드가 실제로 일하고 있다는 증거).
    find: "export const PROBE_ALLOWED_HOSTS = ['apis.data.go.kr', 'www.localdata.go.kr', 'api.data.go.kr'] as const",
    replace: "export const PROBE_ALLOWED_HOSTS = ['apis.data.go.kr', 'www.localdata.go.kr', 'api.data.go.kr', 'evil.example.com'] as const",
    test: 'src/tests/unit/ads-public-data-probe.test.ts',
    why:
      '어드민 인증이 있어도 임의 URL 을 받으면 서버측 요청 위조다 — 내부 메타데이터 주소(169.254.169.254)까지 ' +
      '우리 워커 이름으로 찌를 수 있게 된다. 호스트는 **열거된 정부 도메인으로 고정**한다(리터럴 목록 + `.go.kr` 경계 이중).',
  },
  {
    name: '프로브 URL 이 레인 상수와 갈라짐(거짓말하는 프로브)',
    file: 'src/features/marketing/api/public-data-probe.ts',
    find: 'B551182/hospInfoServicev2/getHospBasisList',
    replace: 'B551182/hospInfoServiceXX/getHospBasisList',
    test: 'src/tests/unit/ads-public-data-probe.test.ts',
    why:
      '프로브가 레인과 **다른 주소**를 찌르면 "프로브는 초록인데 레인은 죽는다"가 되어 진단이 오히려 오도한다. ' +
      '진단 도구의 유일한 가치는 레인과 같은 것을 본다는 것이다.',
  },
  {
    name: '프로브가 레인과 **다른 오퍼레이션**을 찌름(서비스명만 같음)',
    file: 'src/features/marketing/api/public-data-probe.ts',
    // ⚠️ 2026-08-05: 프로브가 문자열 대신 **레인 상수를 import** 하게 바뀌었다(두 벌이면 갈라지므로).
    //   그래서 주입도 "상수를 쓰지 말고 옛 문자열을 도로 박는다" 형태여야 같은 사고를 재현한다.
    find: '`${FRANCHISE_BASE}/${FRANCHISE_OP}?serviceKey=',
    replace: '`https://apis.data.go.kr/1130000/FftcBrandRlsInfo2_Service/getBrandReleaseInfo?serviceKey=',
    test: 'src/tests/unit/ads-public-data-probe.test.ts',
    why:
      '2026-08-02 라이브에서 실제로 일어난 일이다. 기존 대조는 **서비스명**(FftcBrandRlsInfo2_Service)만 봐서 ' +
      '오퍼레이션이 다른 것을 통과시켰고, 레인은 HTTP 404 · 프로브는 400 NO_OPENAPI_SERVICE_ERROR 로 **다른 답**을 ' +
      '받았다. 그 400 을 근거로 "서비스가 폐기됐다"고 결론 낼 뻔했다 — 진단 도구가 오진의 재료가 되는 최악의 모양이다.',
  },
  {
    name: '전진 0 가드가 헛돎(신규를 통과시킴)',
    file: 'scripts/check-cursor-after-loop.mjs',
    find: 'if (TIME_BOUND.test(body)) continue               // 시간 상한이 있다 — 통과',
    replace: 'if (true) continue',
    test: 'src/tests/unit/ads-cursor-after-loop-guard.test.ts',
    why:
      '이 가드가 막는 실패는 **에러가 안 보인다** — 하트비트는 "느린가 보다"로 읽히고 저장 0 의 이유가 ' +
      '커서 미전진이라는 건 코드를 열어야 안다. 판정을 무력화하면 신규 레인이 그대로 통과해 ' +
      '**세 번째 전진 0** 이 조용히 생긴다(이미 commerce·quality 두 번 났다).',
  },
  {
    name: '전화 매칭이 대표번호를 통과시킴(남의 매장에 본사 이메일)',
    file: 'src/features/marketing/api/registry-phone-match.ts',
    find: '  if (!d || isSharedLine(d)) return null',
    replace: '  if (!d) return null',
    test: 'src/tests/unit/registry-phone-match.test.ts',
    why:
      '1588·1544·080 같은 대표번호는 **한 번호에 매장이 수백 개**다. 그대로 이으면 전혀 다른 매장에 ' +
      '본사 이메일이 붙고, 잘못 붙은 주소로 보낸 메일은 **반송·스팸신고**가 되어 도메인 평판을 깎는다 — ' +
      '그건 되돌리기 어렵다. 이 필터가 이 기능의 안전장치 절반이다.',
  },
  {
    name: '전화 매칭이 모호한 다중 매칭을 통과시킴',
    file: 'src/features/marketing/api/registry-phone-match.ts',
    find: "  if (emails.length > 1) return { skip: 'ambiguous_phone' }",
    replace: '  // (removed)',
    test: 'src/tests/unit/registry-phone-match.test.ts',
    why:
      '같은 번호에 서로 다른 이메일이 둘 이상이면 **어느 쪽인지 모른다**. 아무거나 고르면 절반은 틀린다 — ' +
      '연락처 품질은 양보다 정확도가 먼저다(틀린 주소 하나가 도메인 전체를 깎는다).',
  },
  {
    name: '두 사업 명단이 보류(연락처 없음)까지 셈',
    // 📌 2026-08-31: 세그먼트 집계가 큐브 한 번 스캔에 흡수됐다 — 앵커만 옮긴다(계약 불변).
    file: 'src/features/marketing/api/company-stats-cube.ts',
    find: "merged_into IS NULL AND active = 1 AND category = '온라인판매'",
    replace: "merged_into IS NULL AND category = '온라인판매'",
    test: 'src/tests/unit/ads-export-filter-parity.test.ts',
    why:
      '화면 맨 위의 두 숫자는 **"지금 제안을 보낼 수 있는 수"** 다. 보류(active=0 = 연락처 없어 제외된 행)를 ' +
      '섞으면 17만 총계와 다를 바 없어지고, 대표가 그 숫자를 믿고 명단을 뽑으면 **보낼 수 없는 행이 섞여 나온다.**',
  },
  {
    name: '페이백 명단을 전화로도 셈(이메일 발송인데)',
    file: 'src/features/marketing/api/company-stats-cube.ts',
    find: "AND category = '온라인판매' AND email IS NOT NULL AND email != '' THEN 1 ELSE 0 END) AS seg_payback",
    replace: "AND category = '온라인판매' AND phone IS NOT NULL THEN 1 ELSE 0 END) AS seg_payback",
    test: 'src/tests/unit/ads-export-filter-parity.test.ts',
    why:
      '두 사업은 **도달 채널이 다르다** — 페이백은 이메일 발송이라 전화만 있는 행은 명단이 아니고, ' +
      '대행사는 전화도 채널이다. 이 구분이 무너지면 숫자는 커지는데 실제로 보낼 수 있는 건 줄어든다.',
  },
  {
    name: '루트별 수율이 총계로 뭉개짐(어디에 예산 쓸지 못 봄)',
    file: 'src/features/marketing/api/store-prospects.ts',
    find: "SUM(CASE WHEN (phone IS NOT NULL AND phone != '') OR (email IS NOT NULL AND email != '') THEN 1 ELSE 0 END) AS with_any",
    replace: 'COUNT(*) AS with_any',
    test: 'src/tests/unit/ads-export-filter-parity.test.ts',
    why:
      '총계만 보면 "5만 건 모았다"로 읽힌다. 실측은 `neis_academy` 49,315건에 **이메일 7건**이고 ' +
      '대표 우선업종은 **0건**이라는 전혀 다른 이야기를 한다 — 둘 다 총계로는 안 보인다. ' +
      '⚠️ 이 항목의 첫 시험은 파일 전체에서 컬럼명을 찾아 **주입해도 초록불이었다**(같은 이름이 다른 쿼리에도 있다). ' +
      '"가드가 막는다는 그 자리"로 범위를 좁혀야 실제로 깨진다.',
  },
  {
    name: '내보내기가 화면 필터를 무시(손에 안 잡히는 지표)',
    file: 'src/features/marketing/api/partner-pool.routes.ts',
    find: 'list: (limit, notExported) => listCompanyLeads(adsLeadsDb(c.env), { ...filter, notExported, limit }),',
    replace: 'list: (limit, notExported) => listCompanyLeads(adsLeadsDb(c.env), { notExported, limit }),',
    // 2026-08-03: 파싱이 `pool-export.ts` 로 이동. 2026-10-25: 넘기는 지점이 `runBatchExport` 의
    //   `list` 콜백으로 옮겨갔다 — **불변식(화면 필터가 파일까지 간다)은 그대로**이고 앵커만 따라갔다.
    test: 'src/tests/unit/ads-export-filter-parity.test.ts',
    why:
      '이 DB 의 성공 지표는 총 인원이 아니라 **"제안 보낼 수 있는 리드 수"** 다. 화면은 그 정의로 세는데 ' +
      '내보내기가 안 따르면 지표가 **화면에만 있고 손에는 안 잡힌다** — 실측상 파트너 풀은 이메일 보유가 12%뿐이라 ' +
      '무필터 5,000행에 실제 발송 가능분은 ~600건이고 보류(active=0)까지 섞인다.',
  },
  {
    name: '내보내기 조립이 목록과 두 벌로 갈라짐',
    file: 'src/pages/admin/AdminStoreProspectsPage.tsx',
    // 2026-10-25: 세 버튼이 `PoolExportButtons` 로 묶이며 조립을 **prop 으로** 넘긴다.
    //   결함은 같다 — 목록이 쓰는 조립(`buildQuery`)을 안 쓰고 빈 조립을 넘긴다.
    find: 'query={buildQuery} batchHint=',
    replace: 'query={() => new URLSearchParams()} batchHint=',
    test: 'src/tests/unit/ads-export-filter-parity.test.ts',
    why:
      '매장 풀은 **95%가 학원**이다(인허가 레인 사망으로 음식점·카페·미용·숙박 0). 화면 필터가 파일까지 ' +
      '안 이어지면 대표 우선업종은 **내보내기로 도달 자체가 불가능**하다 — 서버만 고치고 화면을 안 고치면 ' +
      '정확히 그 상태로 되돌아간다.',
  },
  {
    name: '품질 패스가 시간 상한을 잃음(전진 0 복귀)',
    file: 'src/features/marketing/api/influencer-quality.ts',
    find: "    if (Date.now() - t0 >= deadlineMs) { stoppedBy = 'deadline'; break }",
    replace: '',
    test: 'src/tests/unit/ads-quality-deadline.test.ts',
    why:
      '상한이 **행 수(8,000)뿐**이라 한 인보케이션이 16페이지를 통째로 채점하다 CPU 한도로 죽었다(`ms=3649`). ' +
      '🩸 재분류보다 나쁘다 — **커서 저장이 루프 뒤**라 죽으면 그 줄에 도달하지 못하고 다음 회차가 같은 지점을 ' +
      '또 훑고 또 죽는다 ⇒ **영원히 전진 0**(통신판매에서 확정된 그 실패 모양).',
  },
  {
    name: '품질 패스 마감선 중단이 done=true 로 커서를 리셋',
    file: 'src/features/marketing/api/influencer-quality.ts',
    find: "if (Date.now() - t0 >= deadlineMs) { stoppedBy = 'deadline'; break }",
    replace: 'if (Date.now() - t0 >= deadlineMs) { done = true; break }',
    test: 'src/tests/unit/ads-quality-deadline.test.ts',
    why:
      '`done` 은 "한 바퀴 다 돌았다" 는 뜻이고 커서를 **0 으로 리셋**한다. 시간 때문에 멈춘 것을 완주로 표시하면 ' +
      '매 회차가 처음부터 다시 돌아 **풀 뒷부분은 영영 채점되지 않는다** — 조용히, 에러 없이.',
  },
  {
    name: '재분류 패스 루프가 마감선을 잃음(매시간 CPU 사망 복귀)',
    // 🗺️ 2026-08-05 앵커 이사 — 본문이 `reclassify-lane.ts` 로 추출됐다(위 CPU 상한 항목과 동일).
    file: 'src/features/marketing/api/reclassify-lane.ts',
    // 🗺️ 2026-08-04 앵커 갱신 — 같은 줄에 **행 총량 조건이 추가**됐다(`rows < maxRows`). 옛 앵커를
    //   그대로 두면 주입 대상을 못 찾아 이 불변식이 조용히 사라진다(가드가 실제로 그렇게 잡았다).
    //   지우는 건 여전히 **시간 조건만** — 행 조건은 별도 항목(`CPU 상한 — 재분류가 …`)이 지킨다.
    find: 'passes < 5 && !last.done && rows < maxRows && Date.now() - t0 < deadlineMs',
    replace: 'passes < 5 && !last.done && rows < maxRows',
    test: 'src/tests/unit/ads-reclassify-deadline.test.ts',
    why:
      '이 레인은 **매시간 CPU 한도로 죽고 있었다**(`ok=false ms=3880`). 5패스 × 1,000행 × 행당 정규식 ~20개 = ' +
      '10만 회를 한 인보케이션에서 돈다 — `ads-cpu-work-cap` 이 세운 교리(*"페이지가 아니라 인보케이션당 총량"*)를 ' +
      '**호출부**가 어긴 것이다. 커서가 이어받으므로 일찍 멈춰도 커버리지 손실은 0 이다. ' +
      '⚠️ 08-04 실측에서 이 마감선만으론 부족함이 확인됐지만(`ms=1316` 에 마감선 1,800ms 를 못 닿고 사망) ' +
      '**빼면 안 된다** — D1 이 느린 회차는 행 수가 아니라 시간이 먼저 닿는다(둘은 병행 안전판이다).',
  },
  {
    name: '미사용 env 신고가 평상시에도 울림(경보 신뢰 상실)',
    file: 'src/worker-ads/env-drift.ts',
    find: "return u.length ? { env_unused: u.join(',') } : {}",
    replace: "return { env_unused: u.join(',') }",
    test: 'src/tests/unit/ads-env-drift.test.ts',
    why:
      '이상 없을 때도 키가 붙으면 하트비트 사유줄이 매 회차 오염되고, 진짜 신호가 그 안에 묻힌다. ' +
      '이 레포가 무수확 레인 판정에서 배운 것과 같다 — **평상시 조용하지 않은 경보는 아무도 안 본다.**',
  },
  {
    name: '미사용 env 목록이 낡음(새 노브를 오신고)',
    file: 'src/worker-ads/env-drift.ts',
    find: "'ADS_HIRA_ROWS',",
    replace: '',
    test: 'src/tests/unit/ads-env-drift.test.ts',
    why:
      '목록은 **코드가 읽는 키의 SSOT** 다. 새 노브를 코드에 넣고 목록에 안 넣으면 런타임이 그 키를 ' +
      '"설정했는데 안 쓰임"으로 **오신고**한다 — 정상 설정을 결함으로 부르는 순간 이 신호는 죽는다. ' +
      '(첫 작성에서 내가 손으로 적다가 실제로 64개를 빠뜨렸고, 이 시험이 즉시 잡았다.)',
  },
  {
    name: '표준데이터 호스트가 키를 못 받음(SERVICE_KEY_IS_NULL)',
    file: 'src/features/marketing/api/public-data-probe.ts',
    find: "export const PORTAL_KEY_HOSTS = ['apis.data.go.kr', 'api.data.go.kr'] as const",
    replace: "export const PORTAL_KEY_HOSTS = ['apis.data.go.kr'] as const",
    test: 'src/tests/unit/ads-public-data-probe.test.ts',
    why:
      '판정이 단일 호스트 비교였을 때 같은 포털의 표준데이터 게이트웨이(`api.data.go.kr`, ‘s’ 없음)가 조건에서 ' +
      '빠져 **키 없이 나갔고** 라이브가 `SERVICE_KEY_IS_NULL`(code 20)로 답했다. 그러면 *"우리 키가 이 데이터셋에 ' +
      '열려 있는가"* 를 영영 판정 못 한다 — **이 프로브의 존재 이유가 바로 그 판정인데 스스로 막고 있었다.** ' +
      '상권/상인회 축의 유일한 연락처 소스가 이 호스트에만 있다.',
  },
  {
    name: '전통시장 레인이 금지 파라미터를 실어 보냄',
    file: 'src/features/marketing/api/market-collect.ts',
    find: '&numOfRows=${rows}&type=json`',
    replace: '&numOfRows=${rows}&pageIndex=${page}&type=json`',
    test: 'src/tests/unit/market-collect.test.ts',
    why:
      '표준데이터 게이트웨이는 모르는 파라미터를 **거부**한다(`INVALID_REQUEST_PARAMETER_ERROR (pageIndex)`). ' +
      '다른 레인을 베끼다 "혹시 몰라" 한 줄 얹으면 **인증까지 통과한 요청이 죽는다** — 그리고 그 실패는 ' +
      '`found:0` 으로만 보여서 주소 문제로 오진하게 된다.',
  },
  {
    name: '전통시장 전화 필드 매핑이 끊김(연락 불가 명단이 된다)',
    file: 'src/features/marketing/api/market-collect.ts',
    find: "g(it, 'phoneNumber') || null",
    replace: "null",
    test: 'src/tests/unit/market-collect.test.ts',
    why:
      '상권 축에서 **전화가 이 소스의 존재 이유**다(나머지 세 소스는 연락처가 아예 없다). 필드명이 어긋나면 ' +
      'HTTP 200 에 행까지 오는데 **연락 불가 명단**만 쌓인다 — 인허가에서 실제로 당한 클래스(200 은 성공이 아니다).',
  },
  {
    name: '표준데이터에 모르는 파라미터를 실어 보냄(INVALID_REQUEST_PARAMETER)',
    file: 'src/features/marketing/api/public-data-probe.ts',
    find: "  return host === 'api.data.go.kr' ? 'std' : 'both'",
    replace: "  return 'both'",
    test: 'src/tests/unit/ads-public-data-probe.test.ts',
    why:
      '게이트웨이마다 **모르는 파라미터를 대하는 태도가 다르다.** 기관별 서비스는 조용히 무시하지만 ' +
      '표준데이터는 거부한다 — 라이브가 `INVALID_REQUEST_PARAMETER_ERROR (pageIndex)` 로 말해 줬다. ' +
      '즉 인증·주소가 다 맞은 요청을 **우리 편의 문법이 죽인다**(진단 도구가 스스로 만든 실패). ' +
      '상권 축의 유일한 연락처 소스가 이 게이트웨이에 있다.',
  },
  {
    name: '인허가 경로에서 오퍼레이션(/info)이 사라짐',
    file: 'src/features/marketing/api/license-url.ts',
    find: "export const LICENSE_OPERATION = 'info'",
    replace: "export const LICENSE_OPERATION = ''",
    test: 'src/tests/unit/license-url-variant.test.ts',
    why:
      '이 한 칸이 없어서 인허가 레인 전체가 며칠간 0건이었다. 게이트웨이는 `NO_OPENAPI_SERVICE_ERROR`(code 12)로 ' +
      '답하는데 그 코드는 **폐기와 경로 오타를 구분하지 못한다** — 실제로 이전 세션이 "서비스 폐기 확정"이라고 ' +
      '오판했다. 대표 우선업종(음식점·카페·미용·숙박)이 통째로 이 경로에 달려 있다.',
  },
  {
    name: '낡은 변종 판정을 그대로 믿음(옛 형태에 영구히 갇힘)',
    file: 'src/features/marketing/api/license-url.ts',
    find: 'return Number(state.v || 0) === LICENSE_STATE_VERSION ? state : null',
    replace: 'return state',
    test: 'src/tests/unit/license-url-variant.test.ts',
    why:
      '라이브 DB 에 **주소가 틀렸던 시절의 판정**(`{"id":"v1"}` + code 12 실패 이력)이 남아 있었다. 저장된 값이 ' +
      '항상 이기므로 기본값을 고쳐도 안 지워지고, 프로브는 *실패했을 때만* 도는데 경로가 고쳐진 뒤로는 v1 도 ' +
      '200 을 받는다(페이징 키가 조용히 무시될 뿐) → 실패가 없다 → 프로브가 안 돈다 → **영원히 v1**. ' +
      '에러 없이 같은 페이지만 긁는 "조용한 전진 0" 이다.',
  },
  {
    name: '인허가 기본 후보가 무시되는 페이징 키로 되돌아감',
    file: 'src/features/marketing/api/license-url.ts',
    find: "{ id: 'v4', pageParam: 'pageNo', sizeParam: 'numOfRows'",
    replace: "{ id: 'v4', pageParam: 'pageIndex', sizeParam: 'pageSize'",
    test: 'src/tests/unit/license-url-variant.test.ts',
    why:
      '라이브 응답 봉투가 `{"numOfRows":…,"pageNo":…}` 를 echo 한다 = 이 둘이 실제로 읽히는 키다. ' +
      '`pageIndex`/`pageSize` 는 같이 보내도 **조용히 무시**되므로 그쪽으로 되돌리면 **200 을 받으면서 ' +
      '영원히 1페이지만** 긁는다 — 에러가 없어 안 보이는 실패(이 레포가 "조용한 전진 0"이라 부르는 것).',
  },
  {
    name: '인허가 대문자 필드 별칭이 사라짐(200 인데 저장 0)',
    file: 'src/features/marketing/api/localdata-collect.ts',
    find: "g(it, 'mgtno', 'mgtNo', 'MNG_NO')",
    replace: "g(it, 'mgtno', 'mgtNo')",
    test: 'src/tests/unit/license-field-aliases.test.ts',
    why:
      '이관된 포털은 대문자 스네이크(`MNG_NO`/`BPLC_NM`/`TELNO`)를 쓴다. 옛 소문자 이름만 읽으면 ' +
      '**HTTP 200 에 실제 행이 와도** 전부 빈 문자열로 파싱돼 복합키가 성립하지 않고 행이 통째로 버려진다. ' +
      '경로만 고치고 이걸 빠뜨리면 증상(0건)이 그대로라 "아직도 안 된다"로 오진하게 된다.',
  },
  {
    name: '사망 지점 흔적이 이전 누적본을 오염시킴(제자리 push)',
    file: 'src/features/marketing/api/enrich-telemetry.ts',
    find: 'r.deaths = [...(r.deaths || []), at].slice(-DEATH_TRAIL_MAX)',
    replace: '{ (r.deaths ||= []).push(at); r.deaths = r.deaths.slice(-DEATH_TRAIL_MAX) }',
    test: 'src/tests/unit/enrich-rollup.test.ts',
    why:
      '`foldRound` 는 이전 누적본을 **얕은 복사**해 배열을 참조로 물고 온다. 제자리 push 면 아직 저장되지 ' +
      '않은 원본까지 함께 늘어나 **멱등 검사가 거짓말을 한다**(같은 라운드를 두 번 센 것처럼 보인다). ' +
      '계측이 틀리면 그 위에 세운 처방이 전부 틀린다 — 이 레코드의 존재 이유가 무너진다.',
  },
  {
    name: '심평원 재시도가 실험이 아니게 됨(같은 크기로 재시도)',
    file: 'src/features/marketing/api/hira-hospital-collect.ts',
    find: 'Math.max(20, Math.floor(numRows / 5))',
    replace: 'numRows',
    test: 'src/tests/unit/hira-retry-experiment.test.ts',
    why:
      '이 재시도의 목적은 회복이 아니라 **원인 판별**이다 — 작은 페이지로 성공하면 "페이지 크기 문제"(무배포 노브로 해결), ' +
      '작은 페이지도 실패하면 "크기 무관"(동시성·외부)이다. 같은 크기로 다시 쏘면 두 경우가 구분되지 않아 ' +
      '60회 무수확의 원인을 **또 모르는 채로** 남는다.',
  },
  {
    name: '심평원 재시도 상한이 사라짐(페이지마다 재시도)',
    file: 'src/features/marketing/api/hira-hospital-collect.ts',
    find: '      retried = true',
    replace: '      retried = false',
    test: 'src/tests/unit/hira-retry-experiment.test.ts',
    why:
      '무료 요금제의 서브리퀘스트 천장은 인보케이션당 ~50 이다. 회차당 1회 상한이 없으면 페이지마다 재시도가 붙어 ' +
      '**같은 회차의 다른 레인 예산까지 잡아먹는다** — 이 레포가 이미 여러 번 당한 자리다.',
  },
  {
    name: 'code 12 힌트가 "폐기 확정"으로 읽히게 약해짐',
    file: 'src/features/marketing/api/public-data-diag.ts',
    // 2026-08-03: 대조군을 하나 더 얻어(미신청=code 30) 문구가 정밀해졌다 — 지도를 갱신했다.
    //   ⚠️ 알려 준 게 이 검사 자신이다("낡은 지도" 모드).
    find: '🔑 단, **활용신청 문제는 아니다** — 미신청은 code 30(403)으로 따로 온다',
    replace: '',
    test: 'src/tests/unit/public-data-diag.test.ts',
    why:
      '2026-08-03 에 **내가 직접 이 오추론을 했다** — code 12 를 보고 "공정위 서비스 폐기 확정"이라고 인계에 적었다. ' +
      '대조군을 찔러 보니 살아있는 `MllBs_2Service`(같은 키로 200·264만건)도 오퍼레이션을 틀리면 **같은 code 12** 였다. ' +
      '두 가능성을 나열만 하는 문구는 읽는 사람이 자기 가설에 맞는 쪽을 고르게 둔다 — 오추론을 **명시적으로 막아야** 한다.',
  },
  {
    name: '레인 일감이 요금제를 모름(예산만 커지고 일은 그대로)',
    file: 'src/features/marketing/api/nps-workplace-enrich.ts',
    find: 'const maxLeads = maxLeadsArg ?? envPlanValue(undefined, 40, 120, env)',
    replace: 'const maxLeads = maxLeadsArg ?? 40',
    test: 'src/tests/unit/ads-cpu-deadline.test.ts',
    why:
      '축이 둘이다 — 예산만 키우고 회차당 처리 건수가 고정이면 **늘어난 예산이 그냥 남는다**. ' +
      '⚠️ 이 축은 예산과 달리 **비율로 유도하면 안 된다**(40×15=600 · NEIS 3×15=45 는 죽는 값이다) — ' +
      '그래서 `envLaneBudget` 이 아니라 명시값 `envPlanValue` 를 쓴다.',
  },
  {
    name: '유료 마감선을 만들어 놓고 분기가 안 씀',
    file: 'src/features/marketing/api/store-kakao-collect.ts',
    find: 'if (Date.now() - startedAt > runDeadlineMs)',
    replace: 'if (Date.now() - startedAt > RUN_DEADLINE_MS)',
    test: 'src/tests/unit/store-kakao-voucher-grid.test.ts',
    why:
      '상수를 추가해도 **분기가 안 보면** 아무 일도 안 일어난다 — 유료 CPU 한도가 커져도 회차는 12초에 끊긴다.',
  },
  {
    name: '노브 등기부 강제 무력화',
    file: 'scripts/check-plan-knob-coverage.mjs',
    find: 'if (bad) process.exit(STRICT ? 1 : 0)',
    replace: 'if (false) process.exit(1)',
    test: 'src/tests/unit/ads-plan-knobs.test.ts',
    why: '등기부 누락·배선 누락을 통과시키면 다음 노브도 조용히 요금제를 못 받는다(하루에 세 번 만난 결함).',
  },
  {
    name: 'DO 알람이 요금제를 다시 모름',
    file: 'src/worker-ads/lane-alarm-policy.ts',
    find: "  if (!Number.isFinite(n) || n <= 0) return paidPlan(env) ? ALARM_INTERVAL_MS_PAID : ALARM_INTERVAL_MS_DEFAULT",
    replace: '  if (!Number.isFinite(n) || n <= 0) return ALARM_INTERVAL_MS_DEFAULT',
    test: 'src/tests/unit/ads-plan-scaling.test.ts',
    why: '지금 실제로 보강을 돌리는 레인이다 — 요금제가 못 닿으면 유료로 바꿔도 처리량이 한 톨도 안 는다.',
  },
  {
    name: '레인 예산이 요금제를 다시 모름',
    file: 'src/features/marketing/api/collect-budget.ts',
    find: '  if (resolvePlan(env) !== \'paid\') return freeDefault',
    replace: '  return freeDefault; if (false)',
    test: 'src/tests/unit/ads-plan-scaling.test.ts',
    why: '실제 예산은 min(envBudget, learnedCap, platformCap) — env 가 80 이면 천장을 900 으로 올려도 80 에서 멈춘다.',
  },
  {
    name: '레인이 raw parseInt 로 예산 기본값 회귀',
    file: 'src/features/marketing/api/enrich-lane.ts',
    find: "envLaneBudget(env.ADS_ENRICH_BUDGET || env.ADS_COMPANY_SUBREQUEST_BUDGET, 300, env)",
    replace: "(parseInt(env.ADS_ENRICH_BUDGET || env.ADS_COMPANY_SUBREQUEST_BUDGET || '', 10) || 300)",
    test: 'src/tests/unit/ads-plan-scaling.test.ts',
    why: '함수가 옳아도 레인이 안 쓰면 요금제가 닿을 길이 없다 — 오늘 같은 자리에서 이미 당했다.',
  },
  {
    name: 'miss 를 이름 대신 뺄셈으로 계산(음수 재발)',
    file: 'src/worker-ads/tick-history.ts',
    find: '    miss: [...ran].filter(nm => !beatNames.has(nm)).length,',
    replace: '    miss: ran.size - lanes.length,',
    test: 'src/tests/unit/ads-tick-history.test.ts',
    why: '예산 밖 레인이 자기 하트비트를 남기면 음수가 된다 — 08-02 19:00 회차에서 실제로 나온 값.',
  },
  {
    name: '회차 요약이 flush 로 비워짐(붕괴 과소보고)',
    file: 'src/worker-ads/beat-batch.ts',
    find: '      seen.push({ name: beat.name, ok: beat.ok, ms: beat.ms })',
    replace: '      if (!pending.length) seen.length = 0; seen.push({ name: beat.name, ok: beat.ok, ms: beat.ms })',
    test: 'src/tests/unit/ads-tick-history.test.ts',
    why: 'seen 이 pending 처럼 비워지면 마지막 flush 시점에 앞쪽 묶음이 사라져 요약이 실제보다 작아진다.',
  },
  {
    name: '회차 이력이 이름 대신 개수를 씀(miss 음수)',
    // 📍 2026-08-03: 꼬리가 `index.ts` 인라인 → `tail-bound.ts` `closeTick` 으로 이사해 앵커를 옮겼다.
    //   (이 이사를 낡은 지도 검사가 그 자리에서 잡았다 — 안 잡혔으면 이 불변식이 조용히 사라졌을 것이다.)
    file: 'src/worker-ads/tail-bound.ts',
    find: 'judgedLaneNames(o.ranNames, r.settled), o.beats.seenBeats',
    replace: 'o.beats.seenBeats.map(b => b.name.slice(4)), o.beats.seenBeats',
    test: 'src/tests/unit/ads-tick-history.test.ts',
    why: '이름 대조를 버리면 miss 가 0 이 되거나(개수 뺄셈이면) 음수가 된다 — 라이브 실측 "띄운7 기록9".',
  },
  {
    name: '같은 회차가 두 줄로 갈림',
    file: 'src/worker-ads/tick-history.ts',
    find: 'const list = readTickHistory(prev).filter(t => t.at !== entry.at)',
    replace: 'const list = readTickHistory(prev)',
    test: 'src/tests/unit/ads-tick-history.test.ts',
    why: 'flush 가 두 번이면 한 회차가 두 줄이 되어 회차 수가 부풀고 "얼마나 자주 도는가"를 오판한다.',
  },
  {
    name: 'cron 팬아웃이 다시 안 기다림(자식 취소)',
    file: 'src/worker-ads/index.ts',
    find: "kick('/__ads/enrich-influencer-driver?sync=1'",
    replace: "kick('/__ads/enrich-influencer-driver'",
    test: 'src/tests/unit/ads-fanout-cron-sync.test.ts',
    why: '드라이버가 0.6초에 반환하면 부모 waitUntil 이 풀려 손자가 취소된다 — 실측 prev_landed:false 2회 연속.',
  },
  {
    name: '팬아웃 신고가 띄운 뒤로 이동(비교 기준 사후값)',
    file: 'src/worker-ads/enrich.routes.ts',
    find: '    await reportFanout(c.env as never, K, rounds)\n    const kids = Array.from(',
    replace: '    const kids = Array.from(',
    test: 'src/tests/unit/ads-fanout-cron-sync.test.ts',
    why: 'lane_before 가 이번 라운드 전진 후 값이 되면 다음 회차가 영원히 "전진 없음"으로 오판한다.',
  },
  {
    name: 'sync 전멸을 초록으로 반환',
    file: 'src/worker-ads/enrich.routes.ts',
    find: 'ok: landed > 0, fanout: K, sync: true, landed, slices }, landed > 0 ? 200 : 500',
    replace: 'ok: true, fanout: K, sync: true, landed, slices }, 200',
    test: 'src/tests/unit/ads-fanout-cron-sync.test.ts',
    why: '"띄웠다 = 성공" 오해가 sync 경로로 되살아난다 — 자식이 전멸해도 화면이 초록.',
  },
  {
    name: '스냅샷이 조건부로 회귀(붕괴 판정의 분모 소실)',
    file: 'src/worker-ads/lane-runner.ts',
    find: "  const writes = [\n    env.DB.prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)').bind('ads_dispatch_last', snap),\n  ]\n  if (sel.deferred.length) {",
    replace: "  const writes = []\n  if (sel.deferred.length) {\n    writes.push(env.DB.prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)').bind('ads_dispatch_last', snap))",
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why: '미룬 게 없는 회차에 띄운 레인 수가 안 남는다 — 06:00Z 에서 실제로 "4개를 띄웠나 8개가 죽었나"를 못 갈랐다.',
  },
  {
    name: '도메인 격리 제거(예산이 다시 섞임)',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: '    const sel = selectLanesForTick(group, budgets[d], cursors[d] ?? 0, share)',
    replace: '    const sel = selectLanesForTick(group, perTick, cursors[d] ?? 0, share)',
    test: 'src/tests/unit/ads-lane-domains.test.ts',
    why: '도메인마다 전체 예산을 주면 격리가 없어진다 — B2B 레인이 늘면 인플루언서가 깎이던 그 상태.',
  },
  {
    name: '작은 도메인 최소 1자리 보장 제거',
    file: 'src/worker-ads/lane-domains.ts',
    find: 'for (const e of exact) { out[e.d] = Math.max(1, Math.floor(e.v)); used += out[e.d] }',
    replace: 'for (const e of exact) { out[e.d] = Math.floor(e.v); used += out[e.d] }',
    test: 'src/tests/unit/ads-lane-domains.test.ts',
    why: '몫이 작은 도메인(매장후보·도매)이 반올림에서 0 이 되어 영원히 안 돈다 — 부재 사고의 교과서적 형태.',
  },
  {
    name: '레인 도메인 표 누락(남의 예산을 씀)',
    file: 'src/worker-ads/lane-domains.ts',
    find: "  'enrich-influencer-driver': 'influencer',",
    replace: '',
    test: 'src/tests/unit/ads-lane-domains.test.ts',
    why: '표에서 빠진 레인은 FALLBACK 으로 흘러가 돌기는 도는데 남의 조 예산을 쓴다(에러 없음).',
  },
  {
    name: '유료 천장이 무료와 같아짐(요금제 반쪽)',
    file: 'src/features/marketing/api/collect-budget.ts',
    find: 'export const SUBREQ_PLATFORM_CAP_PAID = 900',
    replace: 'export const SUBREQ_PLATFORM_CAP_PAID = 60',
    test: 'src/tests/unit/ads-plan-scaling.test.ts',
    why: '유료로 바꿔도 레인당 처리가 60 에 묶이던 08-02 이전 상태. "레인 수만 늘고 일은 그대로".',
  },
  {
    name: '레인이 요금제를 우회(raw env 직접 전달)',
    file: 'src/features/marketing/api/enrich-lane.ts',
    find: 'envSubreqCap(env)',
    replace: 'platformSubreqCap(env.ADS_SUBREQ_PLATFORM_CAP)',
    test: 'src/tests/unit/ads-plan-scaling.test.ts',
    why: '13개 파일이 전부 이 형태였다 — 함수가 옳아도 레인이 안 쓰면 요금제가 닿을 길이 없다.',
  },
  {
    name: '무료 보폭이 바뀜(라이브 회귀)',
    file: 'src/features/marketing/api/collect-budget.ts',
    find: 'return Math.max(RECOVER_STEP, Math.round(scaleBase(ceiling, learnedCap) / 30))',
    replace: 'return Math.max(RECOVER_STEP, Math.round(scaleBase(ceiling, learnedCap) / 10))',
    test: 'src/tests/unit/ads-plan-scaling.test.ts',
    why: '유료 축을 넣다가 무료 학습 곡선을 흔드는 것 — 에러 없이 수확만 줄어드는 종류의 회귀.',
  },
  {
    name: 'AIMD 불변식 위반(하향 ≤ 회복)',
    file: 'src/features/marketing/api/collect-budget.ts',
    find: 'return Math.max(ABANDON_STEP, Math.round(scaleBase(ceiling, learnedCap) / 15))',
    replace: 'return Math.max(ABANDON_STEP, Math.round(scaleBase(ceiling, learnedCap) / 60))',
    test: 'src/tests/unit/ads-plan-scaling.test.ts',
    why: '하향이 회복보다 작으면 회차가 계속 죽는 동안에도 상한이 순증해 영영 못 내려온다.',
  },
  {
    name: '보폭이 생활점 대신 천장 기준으로 회귀',
    file: 'src/features/marketing/api/collect-budget.ts',
    find: 'const live = learnedCap && learnedCap > 0 ? Math.min(learnedCap, ceiling) : ceiling',
    replace: 'const live = ceiling',
    test: 'src/tests/unit/collect-budget-cap.test.ts',
    why: '첫 판이 그랬다 — 천장이 크고 실제 한도가 작은 배치(ADS_PLAN=paid 인데 계정은 무료)에서 낭비가 늘었다.',
  },
  {
    name: '예산 차감 제거(라이브 결함 재현)',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: 'const cap = budget <= 0 ? 0 : Math.max(1, budget - always.length)',
    replace: 'const cap = budget <= 0 ? 0 : budget',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why: '미룰 수 없는 레인이 예산 위에 얹히던 08-02 결함. 예산 8 에 12개가 떠 꼬리 3개가 CPU 한도로 잘렸다.',
  },
  {
    name: 'cap 하한 1 제거',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: 'const cap = budget <= 0 ? 0 : Math.max(1, budget - always.length)',
    replace: 'const cap = budget <= 0 ? 0 : Math.max(0, budget - always.length)',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why: '0 이면 그 시간대가 반복될 때 커서가 영원히 안 움직인다(= 부재).',
  },
  {
    // 2026-08-02: 커서가 역할별로 갈리며 전진 지점이 `pickFrom` 안으로 옮겨졌다(이전 대상
    //   `nextCursor: (c + cap) % n` 은 소멸). 지도를 안 고치면 이 주입이 조용히 안 돈다.
    name: '커서 전진 제거',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: 'next: (c + take) % n',
    replace: 'next: c',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why: '커서가 안 움직이면 매 회차 같은 레인만 돌고 나머지는 영원히 굶는다.',
  },
  {
    name: '커서 저장 제거(배선)',
    file: 'src/worker-ads/lane-runner.ts',
    // 역할별 커서라 숫자 하나로는 못 남긴다 — 저장이 JSON 으로 바뀌었다(2026-08-02).
    find: 'bind(DISPATCH_CURSOR_KEY, JSON.stringify(sel.nextCursors))',
    replace: 'bind(DISPATCH_CURSOR_KEY, "0")',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why: '순수 로직이 맞아도 저장을 안 하면 라운드로빈이 매번 0에서 다시 시작한다.',
  },
  {
    name: '역할 몫 무력화(측정 기아 재발)',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: "return assignKey(lane.beat).startsWith('enrich') ? 'measure' : 'other'",
    replace: "return 'other'",
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why: '역할 판정이 죽으면 몫이 다시 **레인 개수**로 정해진다 — 수집 소스를 붙일 때마다 측정의 몫이 깎이는 한 방향 드리프트가 재발한다(08-02 라이브: 수집 13 : 측정 1, nb_unmeasured 상승).',
  },
  {
    name: '진단 노출 제거',
    file: 'src/features/marketing/api/ads-pool-diag.ts',
    find: "    dispatch: parseJson(find('ads_dispatch_last')),",
    replace: '',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why: '스냅샷을 쓰기만 하고 노출을 안 해 #919 첫 판정에서 ran/deferred 를 못 봤다.',
  },
  {
    name: '일 1회 레인 보호 제거',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: '  return gap <= 60',
    replace: '  return true',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why: '일 1회 레인을 미루면 그 시간이 지나 영영 안 돈다 — 침묵이 아니라 부재라 경보에도 안 잡힌다.',
  },
  {
    name: '유료 확대 무력화',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: 'export const PAID_LANES_PER_TICK = 64',
    replace: 'export const PAID_LANES_PER_TICK = 8',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why: '대표 지시 "유료 전환 시 자연히 늘어나게" 의 실체 — 이게 죽으면 유료로 올려도 그대로다.',
  },
  {
    name: '예산 우회 래칫 무력화',
    file: 'scripts/check-ads-dispatch-bypass.mjs',
    find: "const added = found.filter(k => !baseline.includes(k))",
    replace: 'const added = []',
    test: 'src/tests/unit/ads-dispatch-bypass.test.ts',
    why: '래칫이 신규 우회를 안 잡으면 예산 밖 레인이 조용히 늘어난다(부모 CPU 직격).',
  },
  {
    name: '수집 타임라인 KST 보정 제거',
    file: 'src/features/marketing/api/pool-timeline.ts',
    find: "DATE(${tsColumn}, '+9 hours') AS d",
    replace: 'DATE(${tsColumn}) AS d',
    test: 'src/tests/unit/ads-pool-timeline.test.ts',
    why: 'D1 값은 Z 없는 UTC 라 보정 없이 DATE() 하면 한국 사용자에게 하루 밀린 날짜를 보여준다(실사고 4건 클래스).',
  },
  {
    name: '수집 타임라인 풀 컬럼 혼동',
    file: 'src/features/marketing/api/pool-timeline.ts',
    find: "company: { table: 'ad_company_leads', tsColumn: 'collected_at' },",
    replace: "company: { table: 'ad_company_leads', tsColumn: 'created_at' },",
    test: 'src/tests/unit/ads-pool-timeline.test.ts',
    why: '2026-08-02 라이브 실사고 재현: created_at 으로 적어 배포했더니 no such column 을 catch 가 삼켜 **에러 없이 allTime 0**(17만 건 풀이 빈 것처럼). 둘 다 collected_at 이다.',
  },
  {
    name: '팬아웃 자기신고 무력화(띄웠다=성공)',
    file: 'src/features/marketing/api/enrich-fanout-health.ts',
    find: '    ok: verdict.landed !== false,',
    replace: '    ok: true,',
    test: 'src/tests/unit/ads-enrich-fanout-health.test.ts',
    why: '필드만 추가하고 ok 를 안 뒤집으면 화면은 여전히 초록이다 — 자식이 전멸해도 6시간을 모른다(08-02 실측).',
  },
  {
    name: '마감 창 가드 제거(확정 실패 + 가짜 도장)',
    file: 'src/features/marketing/api/collect-budget.ts',
    find: 'return deadline - now >= FETCH_TIMEOUT_FLOOR_MS',
    replace: 'return true',
    test: 'src/tests/unit/ads-invocation-lifetime.test.ts',
    why:
      '바닥값(1.5s)을 줄 수 없는데도 항목을 집으면 **확정적으로 마감을 넘겨 실패**하고, 그 리드는 ' +
      '데이터 없이 perf_checked_at 도장을 받아 22,000 깊이 큐 뒤로 밀린다(nb_unmeasured 에서도 빠진다). ' +
      '08-02 실측: tried 9 / failed 3 — 실패 3 = 동시성 3(워커마다 마지막 1건). 전수 시뮬레이션상 ' +
      '가드를 지우면 잔여 1~1,499ms 구간 1,499건이 전부 마감 초과가 된다.',
  },
  {
    name: '풀 스캔 작업 상한 제거',
    file: 'src/features/marketing/api/pool-scan-budget.ts',
    find: 'if (n >= POOL_SCAN_MAX_ROWS) return true',
    replace: 'if (false) return true',
    test: 'src/tests/unit/ads-cpu-work-cap.test.ts',
    why: '상한이 없으면 한 인보케이션이 4만 행을 훑어 CPU 한도를 넘긴다(#908).',
  },
  {
    name: '스키마 매니페스트에 로직 유입',
    file: 'src/worker/routes/repair-schema/column-repairs.ts',
    find: 'export const COLUMN_REPAIRS: ColumnRepair[] = [',
    replace: 'const mk = (t) => ({ desc: t, sql: `ALTER TABLE ${t} ADD x TEXT` })\nexport const COLUMN_REPAIRS: ColumnRepair[] = [\n    mk("zz"),',
    test: 'src/tests/unit/repair-schema-manifest.test.ts',
    why:
      '이 파일은 "순수 데이터"라는 이유로 600줄 캡을 면제받았다. 로직이 들어오면 그 근거가 사라져 ' +
      '단지 "린트를 끈 1,000줄짜리 파일"이 된다. 이 주입은 처음엔 **초록이 떴다** — 검사가 배열 ' +
      '본문만 봐서 선언 위에 심은 헬퍼를 못 봤다. 파일 전체를 보게 고친 뒤 빨강.',
  },
  // 🗑️ 2026-10-16 — '추천 보너스 원장 폴백 제거' 주입을 **지웠다**. 앵커 파일
  //   `src/features/group-buy/api/referral-bonus.ts` 가 같은 날 삭제됐다(대표 "0.5%는 안주는거야").
  //   그 자리를 대신하는 주입은 `scripts/mutations/referral-bonus-single-source-2026-10-16.mjs` 7건.
  {
    name: '회차 조건 clamp 를 순진한 Number 로',
    file: 'src/features/marketing/api/store-trades.ts',
    find: "  const ok = (typeof v === 'number' && Number.isFinite(v))",
    replace: '  const ok = Number.isFinite(Number(v))',
    test: 'src/tests/unit/store-collect-config.test.ts',
    why:
      '`Number(null)` · `Number([])` · `Number("")` 은 전부 **0** 이라 "값 없음"이 기본값이 아니라 ' +
      '**하한**으로 조용히 바뀐다. 이 레포는 같은 함정으로 `{amount: []}` 가 0원 환불로 통과한 적이 있다(#941). ' +
      '이 항목은 시험이 실제로 잡아낸 결함이다.',
  },
  {
    name: '파트너 커서가 계획한 창 크기로 전진(영구 사각지대)',
    file: 'src/features/marketing/api/company-collect.ts',
    find: 'const nextCursor = total > 0 ? (cursor + consumed) % total : 0',
    replace: 'const nextCursor = total > 0 ? (cursor + batch) % total : 0',
    test: 'src/tests/unit/company-keyword-grid.test.ts',
    why:
      '이 레인은 거의 매 회차 예산이 먼저 마른다(실측 `keywords 11 · limit_hit true`). ' +
      '계획한 12칸을 전진하면 못 돈 1개가 **건너뛰어지고**, 전진폭이 창 크기와 같아 창 경계가 ' +
      '영원히 고정되므로 **매 회전 같은 자리**가 빠진다 — 지연이 아니라 영구 사각지대다. 오류도 안 난다.',
  },
  {
    name: '카카오 매장 회차가 다시 완주를 전제함(중간 정산 제거)',
    file: 'src/features/marketing/api/store-kakao-collect.ts',
    find: 'if (cursorKey && rows.length >= FLUSH_ROWS) await flushAt(cursorKey,',
    replace: 'if (false) await flushAt(cursorKey,',
    test: 'src/tests/unit/store-kakao-voucher-grid.test.ts',
    why:
      '맨 끝에서 한 번만 저장·전진하면 회차가 중간에 죽을 때 **캔 것도 전진도 통째로** 사라지고, ' +
      '다음 회차가 같은 키워드를 또 훑는다 — 또 죽으면 영원히 0 이다(#927 이 그 구조로 며칠 멈췄다). ' +
      '08-02 실측: 부모가 ms≈3.6초에 CPU 한도로 죽는데 이 레인의 완주 시간은 8,097ms 다. 완주가 예외다.',
  },
  {
    name: '수동 트리거가 ur-ads 에 없는 경로를 부름',
    file: 'src/features/marketing/api/store-prospects.routes.ts',
    find: "['/collect-store-kakao', 'collect-store-kakao'],",
    replace: "['/collect-store-kakao', 'collect-store-kakao-x'],",
    test: 'src/tests/unit/store-collect-config.test.ts',
    why:
      '위임 `kick()` 이 fail-soft 라 대상이 틀려도 `{success:true, started:true}` 가 돌아간다 — ' +
      '화면엔 "수집 시작" 토스트가 뜨고 **아무 일도 안 일어난다**. 404 보다 나쁜 건 404 가 성공처럼 보이는 것이고, ' +
      '이 레인은 5회차에 한 번 도는 터라 "곧 되겠지"와 구분조차 안 된다.',
  },
  {
    name: '지역 권역 매칭 0 → 전국 폴백 제거',
    file: 'src/features/marketing/api/store-kakao-collect.ts',
    find: '  return picked.length ? picked : S2_REGIONS // 아무것도 안 잡히면 전국(설정 오타로 수집이 0 이 되면 안 된다)',
    replace: '  return picked',
    test: 'src/tests/unit/store-collect-config.test.ts',
    why: '설정 오타 하나로 그리드가 0 이 되면 레인이 **에러 없이** 아무것도 안 캔다 — 침묵하는 0 보다 넓게 도는 편이 낫다.',
  },
  {
    name: '매장 업태 — 빈 배열도 상수로 폴백(끈 게 되살아남)',
    file: 'src/features/marketing/api/store-kakao-collect.ts',
    find: 'const voucherTrades = dbTrades ? (dbTrades.voucher || []) : VOUCHER_TRADES',
    replace: 'const voucherTrades = (dbTrades?.voucher?.length ? dbTrades.voucher : VOUCHER_TRADES)',
    test: 'src/tests/unit/store-trades-config.test.ts',
    why:
      '"조회 실패" 와 "의도적으로 다 끔" 은 둘 다 비어 있지만 뜻이 정반대다. 후자에 폴백하면 ' +
      '화면은 OFF 인데 수집은 계속 돈다 — 설정이 무력화되는 가장 나쁜 실패이고, 에러도 안 난다.',
  },
  {
    name: '매장 업태 시드가 설정을 덮어씀',
    file: 'src/features/marketing/api/store-trades.ts',
    find: 'INSERT OR IGNORE INTO ad_store_trades (block, kw, category) VALUES',
    replace: 'INSERT OR REPLACE INTO ad_store_trades (block, kw, category) VALUES',
    test: 'src/tests/unit/store-trades-config.test.ts',
    why: 'REPLACE 면 대표가 끈 업태가 **매 배포마다** 되살아난다 — 설정이 배포에 지워진다.',
  },
  {
    name: '수집 업종 토글이 집계와 다른 식을 씀',
    file: 'src/features/marketing/api/company-trades.ts',
    find: 'UPDATE ad_company_keywords SET active = ? WHERE ${TRADE_EXPR} = ?',
    replace: 'UPDATE ad_company_keywords SET active = ? WHERE subcategory = ?',
    test: 'src/tests/unit/company-trades-toggle.test.ts',
    why:
      '집계(화면)와 토글(실행)이 다른 식을 쓰면 대표가 끈 줄 아는 업종이 계속 캐진다. ' +
      '서브카테고리가 빈 업종은 아예 안 꺼진다 — 에러 없이.',
  },
  {
    name: '마지막 활성 업종 가드 제거',
    file: 'src/features/marketing/api/company-trades.ts',
    find: "if ((Number(self?.n) || 0) > 0 && activeTrades <= 1) return { ok: false, error: 'LAST_ACTIVE_TRADE' }",
    replace: '',
    test: 'src/tests/unit/company-trades-toggle.test.ts',
    why:
      '전부 끄면 회전 쿼리가 0행을 받아 수집이 **에러 없이** 멈추고 하트비트는 초록으로 남는다 ' +
      '(레인은 정상 실행되고 할 일이 없을 뿐이다). 클릭 한 번으로 그 상태가 될 수 있다.',
  },
  {
    name: '우선업종 category 오타(조용한 0 순위)',
    file: 'src/features/marketing/api/store-kakao-collect.ts',
    find: "{ kw: '한식', category: '일반음식점' }",
    replace: "{ kw: '한식', category: '음식점' }",
    test: 'src/tests/unit/store-kakao-voucher-grid.test.ts',
    why:
      'category 는 `PRIORITY_UPJONG`(인허가 한글 업종명)과 글자까지 같아야 우선순위 SQL 에 걸린다. ' +
      '한 글자만 달라도 에러 없이 **0 순위**가 되고 어드민 업종 필터에서도 별개 항목으로 갈린다 ' +
      '— store-prospects.ts 주석이 이미 경고한 함정이다.',
  },
  {
    name: '카카오 매장 수집 마감선 제거',
    file: 'src/features/marketing/api/store-kakao-collect.ts',
    // 2026-08-02: 마감선이 요금제 인지 지역변수(`runDeadlineMs`)로 바뀌어 이 지도를 갱신했다.
    //   ⚠️ 갱신을 알려 준 게 이 검사 자신이다("낡은 지도" 모드) — 그게 이 파일의 존재 이유다.
    find: "if (Date.now() - startedAt > runDeadlineMs) { stoppedBy = 'deadline'; break outer }",
    replace: '',
    test: 'src/tests/unit/store-kakao-voucher-grid.test.ts',
    why:
      '커서 저장이 루프 뒤에 있다. CPU 한도로 죽으면 커서가 안 올라가 다음 회차가 같은 키워드를 ' +
      '또 훑는다 ⇒ **영원히 전진 0**. 통신판매 레인이 정확히 그렇게 며칠간 멈춰 있었다(#927).',
  },
  {
    name: '무인 블록 최소 몫 보장 제거',
    file: 'src/features/marketing/api/store-kakao-collect.ts',
    find: 'const unmanned = Math.max(1, Math.round(total * (1 - voucherShare)))',
    replace: 'const unmanned = Math.floor(total * (1 - voucherShare))',
    test: 'src/tests/unit/store-kakao-voucher-grid.test.ts',
    why:
      '몫이 0 이면 그 레인은 **에러 없이** 멈춘다 — 커서도 안 움직여서 아무도 모른다. ' +
      '대표가 07-28 에 요청한 무인 레인을 조용히 죽이는 경로다.',
  },
  {
    name: '카카오 매장 블록이 커서를 공유',
    file: 'src/features/marketing/api/store-kakao-collect.ts',
    find: "const CURSOR_KEY_VOUCHER = 'ads_store_kakao_cursor_v'",
    replace: "const CURSOR_KEY_VOUCHER = 'ads_store_kakao_cursor'",
    test: 'src/tests/unit/store-kakao-voucher-grid.test.ts',
    why:
      '두 블록(우선업종·무인)이 한 커서를 쓰면 서로의 진행을 덮어써 어느 쪽도 한 바퀴를 못 돈다 ' +
      '— 레인별 학습 상한을 공유해 같은 사고가 났던 `ads_subreq_cap` 과 똑같은 구조다(2026-07-28).',
  },

  // ── 🎚️ 회차당 레인 수 학습기 (2026-08-02) — 손으로 잰 상수를 대체한 제어 루프
  {
    name: '학습기가 예산 밖 기록(off)을 해로 셈',
    file: 'src/worker-ads/lane-aimd.ts',
    find: '  Math.max(0, t.fail || 0) + Math.max(0, t.miss || 0) >= HARM_MIN_LANES',
    replace: '  Math.max(0, t.fail || 0) + Math.max(0, t.miss || 0) + Math.max(0, t.off || 0) >= HARM_MIN_LANES',
    test: 'src/tests/unit/ads-lane-aimd.test.ts',
    why:
      '`off` 는 DO 알람·우회 레인이 자기 하트비트를 남긴 정상 동작이다(라이브 "띄운7 기록9"). ' +
      '이걸 해로 세면 학습기가 매 회차 물러나 **영원히 바닥에 눌린다** — 처리량을 스스로 반으로 깎고 아무도 모른다.',
  },
  {
    name: '자기신고 1건에도 함대를 깎음',
    file: 'src/worker-ads/lane-aimd.ts',
    find: 'export const HARM_MIN_LANES = 2',
    replace: 'export const HARM_MIN_LANES = 1',
    test: 'src/tests/unit/ads-lane-aimd.test.ts',
    why:
      '`enrich-influencer-fanout` 은 CPU 와 무관하게 스스로 ok=false 를 남긴다(라이브 실재). ' +
      '문턱이 1 이면 그 자기신고 하나가 매 회차 레인 수를 깎는다 — CPU 고갈은 떼로 죽인다(실측 5·2·4).',
  },
  {
    name: '물러남이 반올림으로 제자리가 됨',
    file: 'src/worker-ads/lane-aimd.ts',
    find: 'const backed = Math.min(base - 1, Math.floor(base * BACKOFF_FACTOR))',
    replace: 'const backed = Math.ceil(base * BACKOFF_FACTOR)',
    test: 'src/tests/unit/ads-lane-aimd.test.ts',
    why: '"최소 1 은 반드시 줄인다"가 없으면 작은 값에서 물러남이 사라져 학습이 멈춘다(계속 죽으면서 그 자리를 지킨다).',
  },
  {
    name: '유료 전환이 배운 자리를 버리고 천장에서 시작',
    file: 'src/worker-ads/lane-aimd.ts',
    find: '  const base = clampCap(prev?.cap ?? start, top)',
    replace: '  const base = clampCap(start, top)',
    test: 'src/tests/unit/ads-lane-aimd.test.ts',
    why:
      '이 축의 한도는 요금제가 아니라 인보케이션당 CPU 다(유료 기본값도 30초). 배운 자리를 버리고 ' +
      '`PAID_LANES_PER_TICK`(64)에서 시작하면 **유료로 바꾼 첫 정각에 무너진다** — 대표 요구사항의 정반대.',
  },
  {
    name: '학습값이 디스패처에 안 닿음',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: '  if (Number.isFinite(learned as number) && (learned as number) >= 1) return Math.floor(learned as number)',
    replace: '  if (false) return 0',
    test: 'src/tests/unit/ads-lane-aimd.test.ts',
    why:
      '배우기만 하고 안 쓰면 오늘 세 번 겪은 그 상태(닿지 않는 노브)가 그대로다 — 에러가 없어서 ' +
      '학습이 도는 것처럼 보이는데 회차 수는 상수 그대로다.',
  },
  {
    name: '바닥 고착 탈출이 사라짐',
    file: 'src/worker-ads/lane-aimd.ts',
    find: '  if (pinned >= PROBE_AFTER_PINNED) return { cap: Math.min(top, MIN_LANES_PER_TICK + 1), clean: 0, pinned: 0 }',
    replace: '  if (pinned >= 999999) return { cap: Math.min(top, MIN_LANES_PER_TICK + 1), clean: 0, pinned: 0 }',
    test: 'src/tests/unit/ads-lane-aimd.test.ts',
    why:
      '하트비트를 아예 안 남기는 레인이 하나만 있어도 `miss` 가 영구 1 이라 바닥에 영원히 눌린다. ' +
      '탈출이 없으면 그 상태가 신호 없이 지속된다("실패가 아니라 조용한 부재").',
  },
  {
    name: 'cron 계정 한도 초과(스케줄 PUT 전면 거부)',
    file: 'wrangler.toml',
    // 🔁 2026-08-25: 4번째 슬롯이 주간 백업 → 백업 전용 `*/15` 로 교체됐다(대표 트리거 변경).
    find: 'crons = ["*/5 * * * *", "0 18 * * *", "0 19 * * *", "2,17,32,47 * * * *"]',
    replace: 'crons = ["*/5 * * * *", "0 18 * * *", "0 19 * * *", "2,17,32,47 * * * *", "0 21 * * SUN"]',
    test: 'src/tests/unit/cron-schedule.test.ts',
    why:
      '무료 플랜은 **계정당** cron 5개다(code 10072). 이 계정은 지금 정확히 5(ur-live 4 + ads 1) — 6번째를 넣으면 ' +
      '스케줄 PUT 이 통째로 거부되고 **그 뒤 모든 worker-deploy 가 이 단계에서 실패**해 cron 코드 ' +
      '배포가 전면 정지한다. 2026-08-02 13:19Z 에 실제로 그렇게 됐고, 한 파일만 보는 검사로는 못 잡는다.',
  },
  {
    name: '🩸 트리거끼리 분이 겹침(등록됐는데 한 번도 안 울린다)',
    file: 'wrangler.toml',
    find: '"2,17,32,47 * * * *"]',
    replace: '"*/15 * * * *"]',
    test: 'src/tests/unit/cron-schedule.test.ts',
    why:
      '2026-08-25 실사고 재현. 백업 전용 트리거를 `*/15` 로 넣었더니 **등록은 됐는데 발화 기회 ' +
      '3/3(07:45·08:00·08:15) 전부 미실행**이었다. 그 분(:00/:15/:30/:45)이 전부 `*/5` 의 분이라 ' +
      '같은 스크립트·같은 분에서 가려진다. 에러도 경보도 없다 — 새 트리거를 넣을 때 봐야 하는 건 ' +
      '"슬롯 게이트와 겹치나"가 아니라 **"기존 트리거의 분과 겹치나"** 다.',
  },
  {
    name: '백업 전용 트리거 미등록(코드만 있고 발화 0)',
    file: 'wrangler.toml',
    find: '"2,17,32,47 * * * *"]',
    replace: ']',
    test: 'src/tests/unit/cron-schedule.test.ts',
    why:
      '분할 백업은 `*/5` 틱 위 게이트로 돌 때 **작업 40개와 서브리퀘스트 예산(무료 ~50)을 나눠 써** ' +
      '하루 7시간씩 굶었다 — 에러 0, 하트비트만 늙는다. 전용 트리거가 배열에서 빠지면 코드 분기는 ' +
      '멀쩡한데 **한 번도 발화하지 않는다**(이 레포가 반복해 만난 "실패가 아니라 조용한 부재").',
  },
  {
    name: '백업 분기가 등록된 식을 안 받음(cron-unmatched 로 버려짐)',
    file: 'src/worker/scheduled.ts',
    find: "if (cron === '2,17,32,47 * * * *' || cron === '0 20 * * 0'",
    replace: "if (cron === '0 20 * * 0'",
    test: 'src/tests/unit/cron-schedule.test.ts',
    why:
      'CF 는 **등록된 문자열 그대로** event.cron 에 넣는다. 등록은 `*/15` 인데 분기가 주간 표기만 ' +
      '받으면 매 회차가 `cron-unmatched` 로 버려진다 — 트리거도 있고 코드도 있는데 백업이 0.',
  },
  {
    name: '백업 슬롯 분이 전용 트리거와 겹침(커서 동시 갱신)',
    file: 'src/worker/scheduled.ts',
    find: "cron === '2,17,32,47 * * * *' ||", // 📉 2026-09-02: */5 슬롯 배열 제거 → 전용 트리거의 분이 */5 격자와 겹치는지로
    // 🩸 2026-08-25: 전용 트리거가 `*/15`(:00/…) → `2,17,32,47` 로 옮겨서 주입값도 :2 로 바꾼다.
    //   옛 `0` 은 이제 아무와도 안 겹쳐 **주입해도 초록**이 된다(= 이 가드가 헛돌게 된다).
    replace: "cron === '5,17,32,47 * * * *' ||",
    test: 'src/tests/unit/backup-cadence.test.ts',
    why:
      '`*/5` 폴백 슬롯(:05/:20/:35/:50)과 전용 `*/15`(:00/:15/:30/:45)이 같은 분에 겹치면 ' +
      '두 인보케이션이 **같은 백업 커서를 동시에 민다** — 청크가 어긋나 스냅샷이 조용히 깨진다.',
  },
  {
    name: '죽은 전체덤프 백업 복귀(OOM 으로 08-02 부터 안 돌던 것)',
    file: 'src/worker/scheduled.ts',
    find: 'm.handleChunkedBackup(env as never)',
    replace: 'handleD1Backup(env as never)',
    test: 'src/tests/unit/cron-schedule.test.ts',
    why:
      '`handleD1Backup` 은 DB 전체를 메모리에 덤프한다. DB 가 263 MB 로 자라 워커 메모리를 넘겨 ' +
      '2026-08-02 이후 **조용히 실패**했고, 그 사실이 분할 백업을 만든 이유다. 되돌리면 백업이 ' +
      '다시 0 이 되는데 배포는 초록불이다.',
  },
  {
    name: 'cron day-of-week 0 재유입(배열 전체 거부)',
    file: 'wrangler.toml',
    // 🔁 2026-08-02: 원래 좌표는 `"0 20 * * SUN"` 이었는데, 무료 한도로 그 항목을 잠깐 뺐을 때
    //   **뺀 이유를 적은 주석에 같은 문자열이 남아** 주입이 주석에 걸렸다. 주석을 고쳐 봐야
    //   동작이 안 바뀌니 테스트가 통과했고 *"가드가 헛돈다"* 로 오진됐다(진실은 "낡은 지도").
    //   ⇒ 좌표를 **항상 살아 있는** 항목으로 옮긴다. 지키려는 것은 특정 cron 이 아니라
    //   **배열 안 어떤 dow 든 0 이면 안 된다** 이므로 어느 항목이든 무방하다.
    find: '"0 18 * * *"',
    replace: '"0 18 * * 0"',
    test: 'src/tests/unit/cron-schedule.test.ts',
    why:
      '표준 crontab 에선 0=일요일이라 맞아 보이지만 Cloudflare 는 1-7/MON-SUN 만 받는다(code 10100). ' +
      '스케줄 PUT 이 원자적 전체 교체라 이 한 줄이 배열 **전체**를 무효화한다 — 주간 D1 백업이 ' +
      '몇 달간 등록조차 안 된 채였고(재해복구 0) 에러는 배포 로그 안에만 있었다. ' +
      '⚠️ 위 계정-한도 항목과 별개다: 하나는 개수, 이것은 문법이며 서로를 대체하지 않는다.',
  },
  {
    name: '바인딩을 주석으로 되돌림(배포가 지운다)',
    file: 'wrangler.toml',
    find: '[[r2_buckets]]\nbinding = "BACKUP_BUCKET"',
    replace: '# [[r2_buckets]]\n# binding = "BACKUP_BUCKET"',
    test: 'src/tests/unit/worker-bindings-declared.test.ts',
    why:
      '`wrangler deploy` 는 이 파일이 선언한 것으로 워커 설정을 **통째로 교체**한다 — 주석은 ' +
      '"추가 안 함"이 아니라 **삭제**다. 2026-08-02~03 에 두 번 당했고(CACHE_KV · BACKUP_BUCKET), ' +
      '두 번째는 **백업 cron 을 켜는 그 배포가 백업이 쓸 버킷을 지웠다**. 에러는 안 나고 ' +
      '주간 회차가 올 때(일주일 뒤) 조용히 실패한다.',
  },

  // ── 🚚 ur-ads 배포가 조용히 안 나감 (2026-08-02 실사고)
  {
    name: 'env 밖 요금제 쌍(_PAID)이 다시 사각지대로',
    file: 'scripts/check-plan-knob-coverage.mjs',
    find: 'if (orphanPaid.size) {',
    replace: 'if (false) {',
    test: 'src/tests/unit/ads-plan-knobs.test.ts',
    why:
      '요금제 축의 절반은 env 가 아니라 파일 안 상수 쌍(RUN_DEADLINE_MS/_PAID 등)이다 — 등기부에도 R2 에도 ' +
      '안 걸린다. `_PAID` 를 만들고 선택부를 안 붙이면 **유료로 바꿔도 그 축은 안 오른다**(에러 없음).',
  },
  {
    name: 'bad 집계 변수 소실(R3 위반 시 ReferenceError)',
    file: 'scripts/check-plan-knob-coverage.mjs',
    find: 'let bad = false',
    replace: 'globalThis.__bad_removed = 1',
    test: 'src/tests/unit/ads-plan-knobs.test.ts',
    why:
      'R3 는 `bad = true` 로 집계한다 — 선언이 사라지면 위반이 났을 때 ReferenceError 로 죽는다. ' +
      '⚠️ 통과할 땐 멀쩡하고 **실패할 때만** 깨지는 모양이라 눈으로는 못 본다(첫 판이 실제로 그 상태였다: ' +
      'R3 를 선언보다 앞에 뒀다). 위치·존재 검사가 없으면 그대로 머지된다.',
  },
  {
    name: 'PR 검증이 다시 건너뛰어짐(미검증 코드 머지)',
    file: '.github/workflows/verify.yml',
    find: '  pull_request:\n    branches: [main]\n  # 🔴 `push:`',
    replace: "  pull_request:\n    branches: [main]\n    paths-ignore: ['docs/**']\n  # 🔴 `push:`",
    test: 'src/tests/unit/ci-verify-coverage.test.ts',
    why:
      '문서 커밋을 코드 커밋 뒤에 밀면 concurrency 가 앞 run 을 취소하고 뒤 커밋은 자기 run 을 안 만든다 ' +
      '— PR 에 실패한 체크가 하나도 없는데 코드는 한 번도 검증되지 않은 상태가 된다(2026-08-03 실제 발생).',
  },
  {
    name: '고아 레인 판정이 나이를 다시 안 봄',
    file: 'src/worker-ads/lane-cadence.ts',
    find: '      return (age as number) > staleMinutes       // 🔴 최근에 뛰고 있으면 고아가 아니다',
    replace: '      return true',
    test: 'src/tests/unit/ads-lane-cadence.test.ts',
    why:
      'DO 알람·우회로 도는 레인은 디스패처 목록에 없다 — 나이를 안 보면 **멀쩡히 도는 레인이 전부 고아**로 ' +
      '찍힌다(실측 16건 중 대부분). 고칠 게 없는 경보 16줄이 진짜 하나(sweep-kakao-phone 4일 정지)를 묻는다.',
  },
  {
    name: 'never_fired 가 다시 비대칭 정규화',
    file: 'src/worker-ads/lane-cadence.ts',
    find: '  return known.filter(k => !fired.has(baseLaneName(k))).sort()',
    replace: '  return known.filter(k => !fired.has(k)).sort()',
    test: 'src/tests/unit/ads-lane-cadence.test.ts',
    why:
      '`known` 은 쿼리를 단 채 들어오는데 하트비트 쪽만 쿼리를 떼면, 쿼리 있는 레인은 기록이 멀쩡히 있어도 ' +
      '**영원히 "한 번도 안 돌았다"** 로 찍힌다(실측 2건). 오탐이 경보 전체의 신뢰를 깎는다.',
  },
  {
    name: 'ur-ads 배포 백오프가 초 단위로 회귀',
    file: '.github/workflows/deploy-ads.yml',
    find: 'WAIT=$(( i == 1 ? 60 : (i == 2 ? 150 : 300) ))',
    replace: 'WAIT=$(( i * 10 ))',
    test: 'src/tests/unit/deploy-retry-backoff.test.ts',
    why:
      'Cloudflare 10429 는 초 단위로 안 풀린다 — 실측에서 3회 재시도가 40초 안에 소진돼 배포가 실패했고 ' +
      'ur-ads 가 낡은 코드로 계속 돌았다(머지 2건이 조용히 미배포). 라이브는 멀쩡해 보인다.',
  },
  {
    name: '소비자 Pages 배포 백오프가 초 단위로 회귀',
    file: '.github/workflows/main.yml',
    find: "                SLEEP=$(( i == 1 ? 60 : (i == 2 ? 150 : 300) ))",
    replace: "                SLEEP=$((i * 10))",
    test: 'src/tests/unit/deploy-retry-backoff.test.ts',
    why:
      '소비자 사이트 배포가 같은 10429 로 **연속 4회** 실패했다(22:53·23:37·23:47·23:56 KST). ' +
      '라이브가 4개 머지만큼 뒤처졌는데 화면은 멀쩡해 보인다 — 한 곳만 고치면 다른 곳이 같은 이유로 죽는다.',
  },
  {
    name: '빈 회차를 해로 안 셈(학습기 관측 편향 재발)',
    file: 'src/worker-ads/lane-aimd.ts',
    find: '  if (!tickHarmed(tick) && missed <= 0) {',
    replace: '  if (!tickHarmed(tick)) {',
    test: 'src/tests/unit/ads-lane-aimd.test.ts',
    why:
      '부모가 flush 전에 죽은 회차는 요약이 없다 — 즉 **가장 심하게 무너진 회차일수록 학습기 눈에 안 띈다**. ' +
      '빈자리를 안 세면 학습기가 살아남은 회차만 보고 영영 안 물러난다(실측: 관측된 회차 5중 2).',
  },
  {
    name: '빈 회차를 이력 덧붙인 *뒤* 에 셈(항상 0)',
    file: 'src/worker-ads/tick-history-write.ts',
    find: "    const prev = [...hist].reverse().find(t => t.at !== at) ?? null\n    const next = appendTick(pick(TICK_HISTORY_KEY), tick)",
    replace: "    const next = appendTick(pick(TICK_HISTORY_KEY), tick)\n    const prev = readTickHistory(next).at(-1) ?? null",
    test: 'src/tests/unit/ads-tick-history.test.ts',
    why:
      '덧붙인 뒤 마지막 항목은 **방금 만든 이 회차**라 간격이 항상 0 이 된다 — 검사가 통째로 헛돈다 ' +
      '(이 레포가 반복해 만난 "헛도는 가드" 의 교과서적 형태). ' +
      '2026-08-06 부터는 디스패치가 같은 `at` 으로 잠정 항목을 먼저 박으므로 `.at(-1)` 자체가 늘 이 회차다.',
  },
  {
    name: '잠정 회차를 해로 셈(관측 실패를 붕괴로 오독 — cap 자해)',
    file: 'src/worker-ads/lane-aimd.ts',
    find: '  if (prev.p === 1) return 0\n',
    replace: '',
    test: 'src/tests/unit/ads-provisional-tick.test.ts',
    why:
      '이 한 줄이 2026-08-06 사고의 수리다. 빈자리를 붕괴로 읽어 **레인이 전부 ok=true 인 밤사이에** ' +
      'cap 이 6 → 2(바닥)로 자해했다. 빼면 "관측만 죽은 회차"가 다시 해로 잡혀 사고가 그대로 재현된다.',
  },
  {
    name: '디스패치가 잠정 회차를 안 남김(꼬리 실패 = 영구 빈자리)',
    file: 'src/worker-ads/lane-runner.ts',
    find: '  if (opts.at) {',
    replace: '  if (false) {',
    test: 'src/tests/unit/ads-provisional-tick.test.ts',
    why:
      '잠정 항목이 없으면 부모가 꼬리까지 못 산 회차는 이력에 빈자리로 남고, 그 빈자리가 다시 ' +
      '붕괴 신호가 된다 — 수리 이전 상태로 통째 회귀한다.',
  },
  {
    name: '배포 워크플로가 자기 자신을 경로에서 잃음',
    file: '.github/workflows/deploy-ads.yml',
    find: "      - '.github/workflows/deploy-ads.yml'",
    replace: '',
    test: 'src/tests/unit/deploy-retry-backoff.test.ts',
    why:
      '자기 자신이 paths 에 없으면 **이 워크플로의 수리가 배포되지 않는다** — 깨진 배포 경로를 고쳐도 ' +
      '무관한 코드 변경을 기다려야 적용된다(수리를 검증할 방법이 없는 자기참조적 사각지대).',
  },
  {
    name: '읽는 설정 키를 배치 목록에서 뺌(에러 없이 기본값으로 떨어짐)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: 'CAFE_GATE_KEY, AXIS_CARRY_KEY,',
    replace: 'CAFE_GATE_KEY,',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      'readSettings 목록에 없는 키는 **에러가 아니라 undefined** 로 온다 → 조용히 기본값. ' +
      '#930 이 그렇게 났다(집중 축 커서: 읽기 배선 누락 → 항상 0 → 대행사 키워드 18개 중 앞 4개만 무한 반복, ' +
      '`focus_n: 4` 는 정상이라 통계만 봐선 멀쩡했다). 그 커서는 2026-08-24 에 사라졌지만 **같은 실패 모드가 ' +
      'carry 에 그대로 남아 있다** — carry 가 영구 0 이면 작은 축이 매 회차 0 슬롯(불변식 ④ 소멸).',
  },
  {
    name: '체험단 분류 룰 소실 — 승격 게이트가 그 축을 영구 차단(hits 78 이 영원히 대기)',
    file: 'src/features/marketing/api/influencer-classify.ts',
    find: "  { cat: '체험단', re: /체험단(?!\\s*(모집|대행|운영))|서포터즈|협찬|리뷰어/i },\n",
    replace: '',
    test: 'src/tests/unit/ads-experience-group-axis.test.ts',
    why:
      '분류 불가는 category=\'자동\' 이 되고 `canAutoPromote` 가 막는다 → **hits 가 아무리 쌓여도 승격 0**. ' +
      '라이브 실측(2026-08-17): 체험단(78) · 블로그체험단(40) · 협찬플러스(21) · 제품협찬(12) 이 그 상태로 ' +
      '대기하고 있었다. 키워드 정원을 늘려도 소용없다 — 게이트가 정원보다 먼저 막는다. 에러 없이 축 하나가 통째로 꺼진다.',
  },
  {
    name: '체험단이 승격 허용목록에서 빠짐(분류는 되는데 게이트가 막음)',
    file: 'src/features/marketing/api/influencer-classify.ts',
    find: "  '체험단',                                     // 이미 브랜드 협업을 받아 본 층(행위 신호 — 위 룰 docblock 실측)\n",
    replace: '',
    test: 'src/tests/unit/ads-experience-group-axis.test.ts',
    why:
      '분류와 게이트는 **다른 층**이다 — 룰이 살아 있어도 허용목록에 없으면 승격이 0 이다. 두 곳을 함께 ' +
      '봐야 하는 구조라 한쪽만 고치는 실수가 나기 쉽고, 그 결과는 "분류는 잘 되는데 왜 안 늘지" 다.',
  },
  {
    name: '체험단 lookahead 소실 — 대행사(집중 축)를 통째로 훔친다',
    file: 'src/features/marketing/api/influencer-classify.ts',
    find: "re: /체험단(?!\\s*(모집|대행|운영))|서포터즈|협찬|리뷰어/i",
    replace: 're: /체험단|서포터즈|협찬|리뷰어/i',
    test: 'src/tests/unit/ads-experience-group-axis.test.ts',
    why:
      '`체험단 모집`·`체험단 대행` 은 체험단을 **운영하는** 대행사이고, 대행사는 리드 1건이 매장 N건으로 ' +
      '곱해지는 유일한 축(집중 전용 슬롯)이다. lookahead 가 없으면 그 신호가 전부 체험단으로 흘러 ' +
      '**집중 축이 조용히 비고** 전용 슬롯은 스스로 반납된다(=대행사 발굴 정지). 축을 지키는 것은 룰 순서가 아니라 이 lookahead 다.',
  },
  {    name: '신선도 조율기의 차단 동결이 사라짐(확장이 네이버 차단을 부른다)',
    file: 'src/features/marketing/api/influencer-freshness-control.ts',
    find: "  if ((Number(s?.blocked) || 0) > 0) return { cap: cur, reason: 'blocked-freeze', ...base }",
    replace: '',
    test: 'src/tests/unit/ads-freshness-control.test.ts',
    why:
      '조율기는 수확이 떨어지면 캡을 넓히는데, 차단 중에 넓히면 **차단을 더 세게 부른다**. 차단은 발굴 ' +
      '전체를 멎게 하고(라이브에서 blocked>0 이면 크롤이 통째로 정지) 되돌리기도 어렵다(평판·IP). ' +
      '그래서 하락 중이어도 차단이면 동결이 옳다 — 이 가드가 없으면 자동화가 스스로 목을 조른다.',
  },
  {
    name: '신선도 조율기가 하락을 감지하지 못함(발굴량이 마르는 걸 방치)',
    file: 'src/features/marketing/api/influencer-freshness-control.ts',
    find: '  const declining = before > 0 && after < before * FRESHNESS_DECLINE_RATIO',
    replace: '  const declining = false',
    test: 'src/tests/unit/ads-freshness-control.test.ts',
    why:
      '이 한 줄이 조율기의 존재 이유다. 없으면 항상 stable 로 떨어져 **캡이 영구 고정** = 사람이 상수를 ' +
      '올려 줄 때만 발굴량이 오르는 종전 구조로 회귀한다. 라이브 실측: 그 구조에서 08-12 6,366명 → ' +
      '08-16 3,773명(−41%)이 났고 신규 활성화가 7일간 0 이었다. 에러가 없어 조용히 마른다.',
  },
  {
    name: '조율기가 정한 캡을 저장하지 않음(계산만 하고 아무 일도 안 함)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: '    [FRESHNESS_CAP_KEY, String(fresh.cap)],\n',
    replace: '',
    test: 'src/tests/unit/ads-freshness-control.test.ts',
    why:
      '#930 집중 커서와 **정확히 같은 실패 모드**: 매 회차 계산은 하는데 저장이 없어 다음 회차가 항상 ' +
      '옛 캡을 읽는다. 통계에는 새 캡이 찍히므로 화면만 보면 조율이 되는 것처럼 보인다.',
  },
  // 🗑️ **삭제(2026-08-17)** — `다 훑은 키워드 은퇴가 승격 차단에서 빠짐`.
  //   #1163 의 `exhausted` 조각을 **에폭으로 통합**하면서(대표 "에폭으로 통합해서 머지해줘")
  //   그 조각 자체가 사라졌다. 그리고 에폭은 **차단에 넣으면 안 된다** — 승격이 리셋하므로 livelock 이
  //   성립하지 않고, 넣으면 30일 영구 배제가 된다. 즉 이 주입의 전제가 반대로 뒤집혔다.
  //   지키던 것은 두 갈래로 살아 있다: 평생 카운터 셋의 차단 포함(`ads-freshness-control` ·
  //   `ads-keyword-promotion-room`)과, 그 역방향 주입 `에폭 은퇴를 승격 차단에 넣는다`.
  {
    name: '축 이월(carry) 적립을 버림 — 선언한 배수 3:2:1 이 조용히 뒤집힌다',
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: '  if (wSum > 0) for (let i = 0; i < 3; i++) credit[i] += (budget * w[i]) / wSum',
    replace: '  for (let i = 0; i < 3; i++) credit[i] = 0\n  if (wSum > 0) for (let i = 0; i < 3; i++) credit[i] += (budget * w[i]) / wSum',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '이월을 버리면 매 회차 0 에서 시작하니 비례 배분만 남고, 정수 슬롯 경쟁에서 **작은 축이 매 회차 0** 이 된다. ' +
      '반대로 옛 바닥(매 회차 최소 1슬롯)을 되살리면 폭이 좁을 때 세금이 22% 가 되어 본업 축이 가장 느려진다 — ' +
      '2026-08-12 라이브 실측: 우선 358개(전체 78% · 이메일 수율 24.4%)가 평균 7.04일 미실행(최악 15.94일)인 반면 ' +
      '일반 76개는 3.26일 · 집중 25개는 1.34일. 선언한 정책이 코드에서 뒤집힌 것을 아무도 못 봤다.',
  },
  {
    name: '축 이월을 저장하지 않음(carry 영구 0 — 불변식 ④ 가 조용히 사라짐)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: '    [AXIS_CARRY_KEY, serializeAxisCarry(nextAxisCarry)],\n',
    replace: '',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '집중 축 커서(#930)와 **정확히 같은 실패 모드**: 계산은 매 회차 하는데 저장이 없어 다음 회차가 항상 0 을 읽는다. ' +
      '에러가 없고 슬롯 합계도 정상이라 통계만 보면 멀쩡하다 — 작은 축이 영구 0 이 되는 것만 달라진다.',
  },
  {
    name: '축 선택이 위치 커서로 회귀(길이 변하는 풀 → 편식 재발)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: 'const genPicks = pickStalest(genPool, nGen, pickNow)',
    replace: 'const genPicks = genPool.slice(0, nGen)',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '`pool[(cursor+i) % pool.length]` 는 **풀 길이가 회차마다 변하면**(저수율 억제 5회차 중 4회차 · ' +
      '승격/은퇴) 같은 인덱스가 다른 키워드를 가리켜 어떤 자리는 영영 안 걸린다. 라이브 실측(2026-08-24): ' +
      '한 바퀴 3.5일이어야 하는데 최악 28.1일 · 7일+ 밀린 것 168개(26%) · 집중 축은 25개인데 최악 13.6일 ' +
      '(하루 24회차면 못 도는 게 불가능한 크기). 에러도 경보도 없이 조용히 굶는다.',
  },
  {
    name: "bare '마케터' 가 소개글까지 대행사로(이용권 축에서 훔쳐옴)",
    file: 'src/features/marketing/api/influencer-classify.ts',
    find: '광고\\s*(운영|세팅|집행)/i,\n    nameRe:',
    replace: '광고\\s*(운영|세팅|집행)|마케터/i,\n    nameRe:',
    test: 'src/tests/unit/ads-classify-marketer.test.ts',
    why:
      '라이브 실측: 대행사 273명 중 **45명(16%)이 오직 이 단어 하나로** 들어왔고, 원래 자리는 ' +
      '맛집 10 · 외식창업 8 · IT/재테크 5 · 카페 5 · 숙소 4 · 여행 2 · 패션 1 · 미분류 10 — ' +
      '대부분 이용권 본체 축이다. "15년차 마케터. 75개국 여행" 이 여행 블로거를 대행사로 만든다.',
  },
  {
    name: '이름 전용 신호를 안 봄(진짜 마케터가 사라짐)',
    file: 'src/features/marketing/api/influencer-classify.ts',
    find: 'if (!r.re.test(text) && !(r.nameRe && r.nameRe.test(name))) continue',
    replace: 'if (!r.re.test(text)) continue',
    test: 'src/tests/unit/ads-classify-marketer.test.ts',
    why:
      '좁히기의 짝이다. `nameRe` 를 안 보면 싱어송마케터·지역전문마케터·QR마케터처럼 **이름으로 자기를 ' +
      '선언한 실제 마케터 14명**이 통째로 빠진다 — 오탐을 줄이려다 정탐을 버리는 형태.',
  },
  {
    name: '규칙이 거부하는 옛 카테고리를 안 비움(영구 고착)',
    file: 'src/features/marketing/api/influencer-classify.ts',
    find: "  if (stored === '마케팅대행사') {",
    replace: "  if (false && stored === '마케팅대행사') {",
    test: 'src/tests/unit/ads-classify-marketer.test.ts',
    why:
      '재분류는 `classifyCategory` 가 **null 이면 그대로 둔다.** 규칙을 좁히면 어느 규칙에도 안 걸리는 ' +
      '행이 생기는데(실측 45 중 10건), 안 비우면 옛 값이 영구히 굳는다 — `shouldClearCategory` docblock 이 ' +
      '입주 시공업체 27명 실측으로 이미 경고한 바로 그 형태("측정하면 점진 교정된다"는 낙관은 틀렸다).',
  },
  {
    name: '시트 미러가 사이클 스냅샷을 넘어 그리드 밖을 씀',
    file: 'src/features/marketing/api/sheets-sync.ts',
    find: 'Math.min(PAGE, ROWS_PER_RUN - wrote, room)',
    replace: 'Math.min(PAGE, ROWS_PER_RUN - wrote)',
    test: 'src/tests/unit/ads-sheets-sync.test.ts',
    why:
      '그리드는 사이클 **시작 시점 total** 로만 넓힌다(`ensurePoolSheet(total+2)`, `off===0` 분기 안). ' +
      '읽기 루프에 그 상한이 없으면 사이클 도중 늘어난 행을 그리드 밖에 쓰고 Sheets 400 이 난다. ' +
      '실패는 커서를 그 자리에 저장하고 끝나므로 `off` 가 0 으로 돌아갈 길이 없다 = **영구 고착**' +
      '(2026-08-03 라이브: `{off:44000, total:43597}`, 24시간 7회 실패).',
  },
  {
    name: '지나친 커서를 되돌리지 않아 그리드 확장이 영영 안 불림',
    file: 'src/features/marketing/api/sheets-sync.ts',
    find: 'return cur.total > 0 && cur.off >= cur.total ? { off: 0, total: 0 } : cur',
    replace: 'return cur',
    test: 'src/tests/unit/ads-sheets-sync.test.ts',
    why:
      '위 상한은 *앞으로* 안 넘어가게 할 뿐, **이미 넘어가 있는 라이브 커서는 안 푼다.** 이 되돌림이 ' +
      '없으면 배포해도 같은 행에서 400 이 계속 나고, 2~3칸뿐인 회차 예산에서 한 칸을 계속 태운다. ' +
      '⚠️ `total` 을 0 으로 되돌리는 것까지가 수리다 — 그래야 호출부가 총계를 다시 세고 그리드를 넓힌다.',
  },
  {
    name: '알람이 모는 수집 레인을 부모도 던짐(부모 CPU 이중 소모)',
    file: 'src/worker-ads/index.ts',
    find: "if (!laneAlarmOn && env.ADS_AUTO_COLLECT_ENABLED === 'true')",
    replace: "if (env.ADS_AUTO_COLLECT_ENABLED === 'true')",
    test: 'src/tests/unit/ads-lane-alarm.test.ts',
    why:
      '리스가 이중 *실행* 은 막지만 **던지는 것 자체가 부모 CPU 를 먹는다** — 그게 애초에 이 레인을 죽인 ' +
      '원인이다(2026-08-03 실측: 디스패치 3초 뒤 `ads:collect  Worker exceeded CPU time limit`).',
  },
  {
    name: 'laneAlarmOn 선언이 첫 사용보다 아래로(런타임 TDZ)',
    file: 'src/worker-ads/index.ts',
    find: '  const laneAlarmOn = laneAlarmDrivesEnrich(env)\n',
    replace: '',
    test: 'src/tests/unit/ads-lane-alarm.test.ts',
    why:
      '`const` 는 TDZ 라 선언보다 먼저 쓰면 **런타임에 ReferenceError** 인데 **타입체크는 통과한다**. ' +
      '수집 게이트가 보강 블록보다 위에 있어 작성 중 실제로 밟았다. 이 주입은 선언을 통째로 지워 ' +
      '"순서" 불변식이 위치를 실제로 보는지 확인한다.',
  },
  {
    name: '시트 미러가 알람과 cron 에서 동시에 돎 (리스 없음 → 시트 행 중복)',
    file: 'src/worker-ads/index.ts',
    find: "if (!laneAlarmOn && env.ADS_SHEETS_SYNC_ENABLED === 'true')",
    replace: "if (env.ADS_SHEETS_SYNC_ENABLED === 'true')",
    test: 'src/tests/unit/ads-lane-alarm.test.ts',
    why:
      '시트 미러는 리스가 없다(커서 기반 append) — collect 는 겹쳐도 리스가 한쪽을 걸러 주지만 이 레인은 ' +
      '`!laneAlarmOn` 게이트가 이중 실행의 **유일한** 방어다. 게이트가 빠지면 알람과 cron 이 같은 정각에 ' +
      '겹쳐 돌아 구글시트에 행이 중복되고, 에러가 없어 아무도 모른다. 이 주입은 그 게이트 소실을 재현한다.',
  },
  {
    name: '수집 레인 시간당 상한이 조용히 증설됨',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: '  collect: {\n    runsPerHour: 3,\n',
    replace: '  collect: {\n',
    test: 'src/tests/unit/ads-lane-alarm.test.ts',
    why:
      '빼면 정책 기본값(12회/시간)을 받는다 = 대표 승인값(3)의 4배 증설이고, **네이버로 나가는 ' +
      '요청량이 늘어나는 변경**이라 대표 판단 사항이다. 게다가 12배면 하루 쓴 행이 예산 150만을 ' +
      '넘겨 차단기가 자정 전에 수집을 멈춘다 — 늘리려다 오히려 줄어든다.',
  },
  {
    name: '3차 이관 match-registry cron 게이트 소실(알람과 이중 디스패치)',
    file: 'src/worker-ads/index.ts',
    find: "if (!laneAlarmOn) kick('/__ads/match-registry'",
    replace: "kick('/__ads/match-registry'",
    test: 'src/tests/unit/ads-lane-alarm.test.ts',
    why:
      '이관 후 유일하게 계속 죽던 레인(×3, 2026-08-06 까지)이라 3차로 옮겼다. 게이트가 빠지면 ' +
      '알람과 cron 이 같은 정각에 겹쳐 던지고, 던지는 것 자체가 부모 CPU 를 먹는다 — ' +
      '그게 애초에 이 레인 계열을 죽인 원인이다(2·3차 공통 규약).',
  },
  {
    name: '키워드 수율 은퇴 소실 — 고갈 auto 가 슬롯을 영구 점유(신선도 회전 정지)',
    // 2026-08-09: SQL 이 rotation SSOT 조각(AUTO_RETIRE_WHERE)으로 이사 — 주입 표적도 따라간다.
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: 'yield: `COALESCE(found_total, 0) >= 50',
    replace: 'yield: `COALESCE(found_total, 0) >= 999999',
    test: 'src/tests/unit/ads-keyword-promotion-room.test.ts',
    why:
      'barren_streak 은 저장 0 회차 연속만 세므로 "가끔 1명씩 떨궈 streak 을 리셋하는"(found 50+/saved<10) ' +
      '저수율 auto 는 영영 은퇴하지 않는다(실측: 동작카페 91/2 · 중랑네일 94/3 이 자리 점유, ' +
      '승격 대기 2,981개가 밖). 임계를 사실상 무한대로 올리는 이 주입은 은퇴를 무력화한다.',
  },
  {
    name: 'enrich 킬스위치가 알람 러너에서 소실(죽은 손잡이 재발)',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: "if ((env as unknown as { ADS_INFLUENCER_ENRICH_DISABLED?: string }).ADS_INFLUENCER_ENRICH_DISABLED === 'true') return { skipped: 'disabled' }",
    replace: '',
    test: 'src/tests/unit/ads-enrich-shards.test.ts',
    why:
      '게이트가 cron 폴백 호출부에만 있으면 알람 모드(라이브)에서 스위치를 켜도 아무 일도 안 ' +
      '일어난다 — 2026-08-02 알람 이관 때 실제로 그렇게 유실됐고 2026-08-09 에 발견됐다. ' +
      '행동 테스트(run() 이 skipped 반환)가 잡는다.',
  },
  {
    name: '카페 게이트 폴백 소실 — 배포만으로 카페가 켜져 회차 예산을 먹는다',
    // 2026-08-11: 600줄 래칫으로 `collect-track-gates.ts` 로 분리 — 표적도 따라간다.
    file: 'src/features/marketing/api/collect-track-gates.ts',
    find: "  return (env as { ADS_COLLECT_CAFE_ENABLED?: string } | undefined)?.ADS_COLLECT_CAFE_ENABLED !== 'false'",
    replace: '  return true',
    test: 'src/tests/unit/ads-collect-gates.test.ts',
    why:
      '라이브 env 는 ADS_COLLECT_CAFE_ENABLED=false(카페 OFF)이고, 설정이 비어 있는 동안에는 그 env 를 ' +
      '따라야 한다. 폴백을 true 로 만들면 배포하는 순간 카페가 켜져 키워드당 1 서브리퀘스트를 먹는다 — ' +
      '지금은 회차 예산(56)이 캡이라 그만큼 키워드 폭이 줄어 발굴량이 직접 감소한다(카페 이메일은 0건).',
  },
  {
    name: 'YT 콜 세부 계측이 집계에서 탈락(예산 60% 트랙의 낭비율을 영영 못 봄)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: "          ytCalls.videos_empty = (ytCalls.videos_empty ?? 0) + (r.calls.videos_empty ?? 0)",
    replace: '',
    test: 'src/tests/unit/ads-collect-gates.test.ts',
    why:
      'DiscoverCalls 는 videos 콜의 성과(email/contact/cat/empty)를 이미 세는데 집계부가 3개만 옮겨 ' +
      '스냅샷에 도달하지 못했다("계산해 놓고 안 쓰면 소용없다"). videos_empty 가 곧 잘라도 되는 몫이라 ' +
      '이 줄이 빠지면 예산 60%를 쓰는 트랙을 다시 추측으로만 논하게 된다.',
  },
  {
    name: '순환 나이가 등록일 기준으로 회귀(승격 물결마다 가짜 starved 경보)',
    file: 'src/features/marketing/api/collect-health-alert.ts',
    find: "MAX(julianday('now') - julianday(COALESCE(last_run_at, activated_at, created_at))) AS oldest_days",
    replace: "MAX(julianday('now') - julianday(COALESCE(last_run_at, created_at))) AS oldest_days",
    test: 'src/tests/unit/ads-rotation-health.test.ts',
    why:
      '미실행 키워드 나이를 등록일로 재면 몇 주 잠자던 후보가 승격되는 순간 "N주 굶음"으로 보인다 — ' +
      '2026-08-10 실측: 댕댕이(07-21 생성→08-09 승격)가 즉시 3.7바퀴 starved 로 잡혀 대표에게 ' +
      '가짜 경보가 나갔다. cap 상향·가석방 복귀 등 승격 물결마다 재발하는 클래스.',
  },
  {
    name: '가석방 소실 — 은퇴 증거 유통기한이 빠지면 차단이 다시 영구 배제가 됨',
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: ' AND COALESCE(saved_total, 0) < 10 AND ${FRESH_EVIDENCE}`',
    replace: ' AND COALESCE(saved_total, 0) < 10`',
    test: 'src/tests/unit/ads-keyword-promotion-room.test.ts',
    why:
      '대표 확정(2026-08-09) "영구 배제가 되면 안된다" — 은퇴 조건은 증거 신선도(30일)로 만료돼야 ' +
      '승격 차단(그 부정)도 함께 만료된다. 신선도 절을 빼면 그 클래스의 좀비는 영영 재도전을 못 받는다.',
  },
  {
    name: '은퇴↔승격 livelock 재무장 — 즉시-재은퇴 좀비가 승격 슬롯을 태움',
    file: 'src/features/marketing/api/influencer-keyword-promote.ts',
    // ⚠️ 2026-08-17 앵커 갱신 — 같은 줄에 `PROMOTE_COOLDOWN_SQL` 이 추가됐다. 옛 replace(`AND keyword IN`)는
    //   새 줄의 **부분문자열이라 잔재 검사가 상시 오탐**을 냈다(실제로 그렇게 잡혔다). 두 조각을 다 적어 유일하게 만든다.
    find: 'AND ${PROMOTE_NOT_RETIRABLE_SQL} AND ${PROMOTE_COOLDOWN_SQL} AND keyword IN',
    replace: 'AND ${PROMOTE_COOLDOWN_SQL} AND keyword IN',
    test: 'src/tests/unit/ads-keyword-promotion-room.test.ts',
    why:
      '은퇴는 active=0 만 쓰고 hits 는 재채굴마다 쌓인다 — 이 가드가 빠지면 은퇴자가 hits DESC 로 ' +
      '신선 큐를 제치고 재승격되고, 수율/F-30/barren 은 평생 카운터라 다음 회차 시작에 한 번도 안 돌고 ' +
      '재은퇴된다(2026-08-09 실측 좀비 5 · 게이트 통과 4). 승격 슬롯이 좀비에게 새는 livelock.',
  },
  {
    name: '자동 키워드 cap 이 조용히 60 으로 회귀(신선 유입 재차단)',
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: 'export const MAX_AUTO_KEYWORDS = 120',
    replace: 'export const MAX_AUTO_KEYWORDS = 60',
    test: 'src/tests/unit/ads-keyword-promotion-room.test.ts',
    why:
      '07-21 발굴 스파이크(12,533/일)의 재현 조건이 신선 키워드 유입인데, cap 60 은 라이브에서 ' +
      'room 0 으로 꽉 차 있었다. 회귀하면 발굴이 다시 고갈 셋 반복으로 돌아간다 — 네이버 호출량과 ' +
      '무관한 값이라(회차 폭 6 은 별도 상수) 리스크 근거로 되돌릴 이유도 없다.',
  },
  {
    name: '4차 이관 daily-batch cron 게이트 소실(알람과 이중 실행 — 일일 배치는 멱등 보장이 없다)',
    file: 'src/worker-ads/index.ts',
    find: "if (!laneAlarmOn) gates.dailyAt(18, '/__ads/daily-batch'",
    replace: "gates.dailyAt(18, '/__ads/daily-batch'",
    test: 'src/tests/unit/ads-lane-alarm.test.ts',
    why:
      '일 1회 레인 7개를 4차로 알람에 옮겼다(08-08 하루에만 5개가 부모 사망 회차에서 발화 실종). ' +
      'daily-batch 는 5단계 순차 배치라 알람과 cron 이 같은 18시에 겹치면 가격→순위→스냅샷이 ' +
      '두 번 돌며 이력이 이중 기록된다 — 게이트가 유일한 방어다.',
  },
  {
    name: '정비 알람이 재보정 시각 양보를 잃음(리스 경합 — 진 쪽이 흔적 없이 사라진다)',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: "if (new Date().getUTCHours() === RESCAN_HOUR_UTC) return { skipped: 'rescan_hour' }",
    replace: '',
    test: 'src/tests/unit/ads-lane-alarm.test.ts',
    why:
      'cron 시절 `hourlySchedule(PHASES, [RESCAN_HOUR_UTC])` 가 하던 양보를 알람 러너가 잃으면, ' +
      '시간당 최대 12회 도는 정비가 19시 내내 MAINT_LEASE 를 쥐어 일 1회뿐인 야간 재보정이 ' +
      '리스를 못 잡고 조용히 사라진다 — 침묵 경보 3.2일의 재발 경로다.',
  },
  {
    name: '3차 이관 commerce cron 게이트 소실 — 다른 파일(cron-public-data)이라 따로 지킨다',
    file: 'src/worker-ads/cron-public-data.ts',
    find: "if (!laneAlarmDrivesEnrich(env) && e.ADS_COMMERCE_ENABLED === 'true')",
    replace: "if (e.ADS_COMMERCE_ENABLED === 'true')",
    test: 'src/tests/unit/ads-lane-alarm.test.ts',
    why:
      'commerce 의 cron 등록은 index.ts 가 아니라 cron-public-data.ts 에 있다 — index.ts 만 지키는 ' +
      '검사라면 이 파일의 게이트가 사라져도 초록이다(낡은 지도 클래스). 08-08 23:00 KST 한 회차에 ' +
      'hira·commerce·storeinfo 가 몰살한 그 자리의 재발 방지.',
  },
  {
    name: '미루기 판정이 주기 대신 침묵 임계를 봄(매시간 레인이 통째로 always)',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: '  const period = Number(lane.periodMin)\n  if (Number.isFinite(period) && period > 0) return period <= 60\n',
    replace: '',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why:
      '`gapMin` 은 `staleGapMinutes` = 주기×2+30 으로 **부풀린** 침묵 판정 임계다. 이 분기를 지우면 ' +
      '매시간 레인의 150 이 `> 60` 으로 읽혀 **전부 `always`** 가 된다(2026-08-03 12:00 KST 실측: ' +
      '네 도메인 전부 `deferred: 0`, 레인 14). 예산·학습기는 미룰 수 있는 레인에만 작용하므로 ' +
      '통제 대상이 0 개가 되고, #1007(예산 0 구속) 수리가 옳고도 무력해진다.',
  },
  {
    name: '게이트 레인에도 periodMin 60 을 실어 일 1회 레인이 미뤄짐',
    file: 'src/worker-ads/lane-cadence.ts',
    find: "  return opts?.gap === undefined ? { gapMin, periodMin: 60 } : { gapMin }",
    replace: '  return { gapMin, periodMin: 60 }',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why:
      '반대 방향의 사고 — 명시 `gap` 을 받은 게이트 레인(일 1회·N시간·스케줄)까지 매시간으로 표시하면 ' +
      '**미룰 수 있게** 되고, 그 레인의 조 차례가 지정 시각이 아닌 때 걸리는 순간 **영영 안 돈다**. ' +
      '침묵이 아니라 부재라 경보에도 안 잡힌다(`isDeferrable` docblock 이 경고하는 바로 그 형태).',
  },
  {
    name: '은퇴 축 리드를 안 비움(유령 카테고리 영구 잔존)',
    file: 'src/features/marketing/api/influencer-classify.ts',
    find: '  if (retired.has(stored)) return true',
    replace: '  if (false) return true',
    test: 'src/tests/unit/ads-category-retire.test.ts',
    why:
      '축을 접어도 리드의 카테고리 값은 남는다 — 아무 규칙도 안 만드는 유령 값이 영구 잔존한다. ' +
      '재분류는 `classifyCategory` 가 null 이면 그대로 두므로 스스로 낫지 않는다.',
  },
  {
    name: '은퇴 축을 키워드 폴백이 다시 붙임(비우기와 무한 싸움)',
    file: 'src/features/marketing/api/influencer-classify.ts',
    find: '!NON_CATEGORIES.has(kc) && !retired.has(kc)',
    replace: '!NON_CATEGORIES.has(kc)',
    test: 'src/tests/unit/ads-category-retire.test.ts',
    why:
      '비우기(①)만 있고 유입 차단(②)이 없으면 재분류가 지우고 저장이 다시 붙여 **영원히 제자리**다. ' +
      '두 경로는 짝이라 하나만 있으면 무의미하다.',
  },
  {
    name: '은퇴 축 키워드가 수집 슬롯을 계속 먹음',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: '.filter(k => !k.category || !RETIRED_CATEGORIES.has(k.category))',
    replace: '',
    test: 'src/tests/unit/ads-category-retire.test.ts',
    why:
      '수집은 시간당 1회 · 회차당 16픽뿐이다(실측). 접은 축 키워드가 계속 순번을 받으면 살아있는 축이 ' +
      '그만큼 굶는다 — 대행사 축이 19개 중 17개를 못 돌던 것과 같은 희소성 문제다.',
  },
  {
    name: '예산 0 을 "미설정"으로 읽어 기본값 6 으로 바꿔치기(제어 반전)',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: 'perTick >= 0 ? Math.floor(perTick)',
    replace: 'perTick >= 1 ? Math.floor(perTick)',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why:
      '`domainBudgets` 는 예산이 도메인 수보다 적으면 **일부러 0 을 주고 회전**시킨다(그 함수 docblock). ' +
      '여기서 0 을 걸러 기본값 6 으로 바꾸면 **조일수록 레인이 늘어나는 제어 반전**이 된다 — ' +
      '실측(2026-08-03 11:00 KST, 학습 cap 2): 예산 0 인 두 도메인이 3개·6개를 띄워 총 11개. ' +
      '그 붕괴가 부모 꼬리의 `writeTickSummary`·`sheets-sync` 를 지워 학습기가 더 조이는 폭주 고리였다.',
  },
  {
    name: '쉬는 회차에도 cap 하한 1 을 깔아 "쉬어라"가 무효화됨',
    file: 'src/worker-ads/dispatch-budget.ts',
    find: 'const cap = budget <= 0 ? 0 : Math.max(1, budget - always.length)',
    replace: 'const cap = Math.max(1, budget - always.length)',
    test: 'src/tests/unit/ads-dispatch-budget.test.ts',
    why:
      '위 수리의 짝이다. 0 을 제대로 읽어도 하한 1 이 남아 있으면 쉬는 조가 매 회차 1개씩 띄운다 — ' +
      '도메인 수만큼 곱해지면 학습기 판단(cap 2)이 다시 안 맞는다. 하한은 *자리를 받은* 조에만 있어야 한다.',
  },
  {
    // ⚠️ 2026-08-17 병합 사고 흔적 — 유니온 해소가 `},\n  {` 경계를 삼켜 **두 주입이 한 객체로 융합**됐다.
    //   JS 는 뒤엣 키가 이기므로 위 `쉬는 회차 cap 하한` 주입이 **통째로 사라져 있었다**(에러 없이).
    //   객체 리터럴을 유니온으로 풀 때의 두 번째 실패 형태다 — 첫째는 같은 키 두 벌(위 tier 주입).
    name: 'YT 건너뛴 행이 스탬프를 못 받아 영구 선두(재선택 churn)',
    // ⚠️ 2026-08-03 600줄 래칫으로 YT 성과가 이 파일로 분리됐다(순수 이동). 앵커가 안 따라오면
    //   이 주입은 "find 문자열이 소스에 없음"으로 낡은 지도 판정을 받는다 — 그게 이 러너의 모드 ②다.
    file: 'src/features/marketing/api/influencer-yt-performance.ts',
    find: "category_source = COALESCE(?, category_source), pub_checked_at = datetime('now') WHERE id = ?",
    replace: 'category_source = COALESCE(?, category_source) WHERE id = ?',
    test: 'src/tests/unit/ads-enrich-throughput.test.ts',
    why:
      '선택 순서가 `(pub_checked_at IS NULL) DESC` 다. 스탬프가 없으면 예산으로 건너뛴 행이 **다음 회차에도 ' +
      '맨 앞**이라 채널콜을 또 태운다. 실측: PT 하루 2,003 units 로 106행만 측정 = **19콜/행**(코드상 2~3콜).',
  },
  {
    name: 'YT 성과 상한이 고정으로 회귀(검색 유휴분을 못 씀)',
    file: 'src/features/marketing/api/influencer-enrich-lane.ts',
    find: 'resolveYtPerfCap(ytCalls.ads * YT_SEARCH_UNIT_COST + contentUnits, env.ADS_YT_PERF_UNITS)',
    replace: 'Math.min(9000, YT_PERF_UNITS_DEFAULT)',
    test: 'src/tests/unit/ads-enrich-throughput.test.ts',
    why:
      '실측: 검색 배정 9,000 중 2,200만 쓰는데 성과는 2,000 상한에 걸려 **그날 남은 시간 측정 0**. ' +
      '멎은 쪽이 수율이 더 높은 축이다(YT 45.2% vs 블로그 28.6%). 총 쿼터의 58%가 놀고 있었다.',
  },
  {
    name: '선두 기록 누락 — 교대가 성립하지 않음',
    file: 'src/features/marketing/api/influencer-enrich-lane.ts',
    find: "    led: naverFirst ? 'naver' : 'front',\n",
    replace: '',
    test: 'src/tests/unit/ads-enrich-throughput.test.ts',
    why:
      'DO 알람에선 `depth` 가 항상 0 이라 `depth % 2 === 1` 교대가 **영원히 거짓**이다. 직전 선두를 ' +
      '기록해야 교대가 성립한다. YT 상한을 푼 뒤에는 이게 없으면 블로거가 굶는다 — 두 수리는 한 몸이다.',
  },
  {
    name: '알람이 cron 시절 7초 창을 그대로 씀',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: "return runInfluencerEnrich(env, 0, undefined, k > 1 ? { i, k } : null, { driver: 'alarm', naverOnly: i > 0 })",
    replace: 'return runInfluencerEnrich(env)',
    test: 'src/tests/unit/ads-enrich-throughput.test.ts',
    why:
      '7초의 근거는 *"부모 인보케이션이 10.5초에 회수되고 자식이 함께 죽는다"* 였다. **알람엔 부모가 없다** — ' +
      '같은 알람의 collect 가 28,643ms 완주가 증거다. 전제가 사라진 값을 그대로 쓰면 창이 근거 없이 좁다.',
  },
  {
    name: '알람 부트스트랩이 죽은 체인을 못 살림(레인이 조용히 멎는다)',
    file: 'src/worker-ads/lane-alarm.ts',
    find: 'const kind = alarmReviveKind(cur, Date.now())',
    replace: "const kind = cur == null ? 'none' : 'alive'",
    test: 'src/tests/unit/ads-alarm-revive.test.ts',
    why:
      '이게 2026-08-09 사고 그 자체다 — `getAlarm()` 이 non-null 이면 "이미 걸려 있다"며 넘어가는데, ' +
      '**예약 시각이 3.5시간 과거인데 안 깨어난** 인스턴스가 정확히 그 상태였다. 매 정각 확인하면서 ' +
      '매 정각 못 살려 측정 갈래가 6시간 죽어 있었고, 하트비트는 계속 초록이었다.',
  },
  {
    name: '알람 사망 판정 여유가 간격보다 짧음(정상 지연을 덮어써 회차를 잃음)',
    file: 'src/worker-ads/lane-alarm-policy.ts',
    find: 'export const ALARM_DEAD_AFTER_MS = 30 * 60_000',
    replace: 'export const ALARM_DEAD_AFTER_MS = 30_000',
    test: 'src/tests/unit/ads-alarm-revive.test.ts',
    why:
      '**부호만 반대인 같은 고장.** 런타임의 알람 발화는 정확하지 않아 수십 초~수 분 지연이 정상인데, ' +
      '여유가 간격보다 짧으면 그 정상 지연을 죽음으로 오판해 알람을 계속 덮어쓴다 → 고치려던 것과 ' +
      '반대로 회차를 잃는다. 되살리기를 넣을 때 반드시 같이 고정해야 하는 짝이다.',
  },
  {
    name: '측정 샤드가 slice 를 안 넘김(같은 사람 중복 측정 — 늘린 만큼 손해)',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: 'k > 1 ? { i, k } : null',
    replace: 'null',
    test: 'src/tests/unit/ads-enrich-shards.test.ts',
    why:
      '이 큐는 선점이 아니라 정렬+LIMIT 이라, slice 없이 샤드를 늘리면 **전부 같은 앞머리**를 집는다. ' +
      '처리량은 그대로인데 예산만 샤드 수만큼 태운다. ⚠️ `sliceClause` 순수함수 검증만으로는 이걸 못 잡는다 ' +
      '(2026-08-09 주입 실험에서 실제로 초록이 떴다) — 러너의 배선을 직접 봐야 한다.',
  },
  {
    name: '측정 샤드 1+ 가 YT 도 돎(이미 초과인 일 쿼터를 샤드 수만큼 태움)',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: 'naverOnly: i > 0',
    replace: 'naverOnly: false',
    test: 'src/tests/unit/ads-enrich-shards.test.ts',
    why:
      '`enrichYouTubePerformance` 는 `slice` 를 안 받아 샤드마다 **통째로 반복**된다. YT 쿼터는 이미 ' +
      '초과 상태이고 미측정 백로그의 98%는 네이버다(youtube 667명뿐) — 순손해다.',
  },
  {
    name: 'naverOnly 가 앞 레인을 안 건너뜀(플래그만 있고 무력)',
    file: 'src/features/marketing/api/influencer-enrich-lane.ts',
    // 🗺️ 2026-08-12 앵커 이사: 이 분기에 여력 자동배치 폴백이 붙었다(블로그가 마르면 링크인바이오).
    //   지키는 불변식은 그대로 — **YT 는 여전히 안 부른다**(샤드 수만큼 쿼터가 곱해진다).
    find: '    await runNaver(0)\n    // ♻️ 여력 자동배치',
    replace: '    await runNaver(0); await runFront()\n    // ♻️ 여력 자동배치',
    test: 'src/tests/unit/ads-enrich-shards.test.ts',
    why:
      '플래그를 넘겨도 분기가 앞 레인(bio+YT)을 그대로 돌면 쿼터 보호가 무효다 — ' +
      '"스위치는 있는데 아무것도 안 끄는" 형태이고, 에러가 없어 조용히 통과한다.',
  },
  {
    name: '재업로드가 반응 시각을 덮음(COALESCE 제거)',
    file: 'src/features/marketing/api/outreach-status-ingest.ts',
    find: 'opened_at = COALESCE(opened_at, ?)',
    replace: 'opened_at = ?',
    test: 'src/tests/unit/ads-outreach-status-ingest.test.ts',
    why:
      '같은 파일을 두 번 올리면 "방금 열었다"로 덮여 반응 시점 분석이 망가진다. 멱등은 "에러가 안 난다"가 ' +
      '아니라 **최종 상태가 같다** 는 뜻이다.',
  },
  {
    name: 'sent 가 contacted_at 을 덮어 리마인더가 영원히 안 나감',
    file: 'src/features/marketing/api/outreach-status-ingest.ts',
    find: 'contacted_at = COALESCE(contacted_at, ?)',
    replace: 'contacted_at = ?',
    test: 'src/tests/unit/ads-outreach-status-ingest.test.ts',
    why:
      'contacted_at 은 발송 큐/리마인더의 "이미 보냈나·언제" 판정에 쓰인다. 재업로드가 갱신하면 D+N 창이 ' +
      '매번 밀려 **후속 발송이 구조적으로 0** 이 된다. 에러가 안 나서 안 보이는 종류다.',
  },
  {
    name: '수신거부가 opted_out 을 안 세움(또는 다른 상태가 세움)',
    file: 'src/features/marketing/api/outreach-status-ingest.ts',
    find: "case 'opt_out':",
    replace: "case 'sent2':",
    test: 'src/tests/unit/ads-outreach-status-ingest.test.ts',
    why:
      '수신거부는 법적 의사표시다. 안 세우면 다음 발송에 그 사람이 다시 뽑히고, 반대로 다른 상태가 세우면 ' +
      '멀쩡한 리드가 영구 제외된다(해제는 사람만 한다).',
  },
  {
    name: '미매칭을 안 세어 반쯤 먹힌 업로드가 성공으로 보임',
    file: 'src/features/marketing/api/outreach-status-ingest.ts',
    find: '    if (ch === 0) out.unmatched++',
    replace: '    if (false) out.unmatched++',
    test: 'src/tests/unit/ads-outreach-status-ingest.test.ts',
    why:
      '주소가 풀에 없으면 changes 0 인데 그걸 안 세면 응답이 "성공"이다. 이 레포가 반복해 만난 ' +
      '*"실패가 아니라 부재"* 클래스 — 유입구에서 특히 위험하다(대표는 넣었다고 믿는다).',
  },
  {
    name: 'YT 몫이 옛 비율로 회귀(서브리퀘스트당 이메일 2.5배를 버림)',
    file: 'src/features/marketing/api/influencer-enrich-plan.ts',
    find: 'Math.min(20, Math.floor(usable * 0.55))',
    replace: 'Math.min(20, Math.floor(usable * 0.35))',
    test: 'src/tests/unit/ads-enrich-yt-priority.test.ts',
    why:
      'YT 는 건당 1 fetch, 블로거는 2 인데 같은 날 수율은 YT 가 더 높다(26.7% vs 21.2%) — ' +
      '서브리퀘스트당 2.5배다. 비율이 돌아가면 같은 예산으로 얻는 이메일이 조용히 줄어든다.',
  },
  {
    name: '블로거 선두 회차가 YT 몫까지 먹음(그 회차 YT 0행)',
    file: 'src/features/marketing/api/influencer-enrich-lane.ts',
    find: 'naverRoomWithYtReserve(budget.left, naverMax, ytReserve)',
    replace: 'naverRoomFromRemaining(budget.left, naverMax)',
    test: 'src/tests/unit/ads-enrich-yt-priority.test.ts',
    why:
      '`naverRoomFromRemaining` 은 `max(planned, affordable)` 이라 선두일 때 예산 전체를 가져간다. ' +
      '그러면 **회차의 절반에서 YT 가 한 명도 못 재고**, ytMax 를 올린 의미가 통째로 사라진다. ' +
      '에러가 없어 안 보이는 종류 — 스냅샷의 yt 가 0 인 회차로만 드러난다.',
  },
  {
    name: '발송 큐가 중복 주소를 그대로 내보냄(같은 사람에게 두 번)',
    file: 'src/features/marketing/api/outreach-queue.ts',
    find: 'return dedupeByEmail((rows?.results || []) as T[]).slice(0, limit)',
    replace: 'return ((rows?.results || []) as T[]).slice(0, limit)',
    test: 'src/tests/unit/ads-outreach-dedupe-wiring.test.ts',
    why:
      '실측 130그룹/262행 — 그대로 두면 132통이 두 번째로 나간다. 상대는 짜증나고 브랜드가 깎이며, ' +
      '회신률 통계까지 흐려진다(같은 사람을 두 번 센다).',
  },
  {
    name: '연락 대상 내보내기가 중복 주소를 그대로 담음',
    file: 'src/features/marketing/api/influencer-pool-export.ts',
    find: "const outRows = opts?.contactable ? dedupeByEmail(rows) : rows",
    replace: 'const outRows = rows',
    test: 'src/tests/unit/ads-outreach-dedupe-wiring.test.ts',
    why:
      '대표의 실제 워크플로는 **엑셀 내보내기 → 직접 발송**이라, 큐만 고치고 내보내기를 빼면 ' +
      '정작 발송되는 경로에는 중복이 그대로 남는다(고친 줄 알고 안 고친 형태).',
  },
  {
    name: '결과 화면이 파서를 다시 짬(인식 건수와 실제 반영이 갈라짐)',
    file: 'src/pages/admin/influencer-pool/OutreachResultPanel.tsx',
    find: "  parseOutreachCsv, OUTREACH_STATUSES, OUTREACH_INGEST_MAX,",
    replace: "  OUTREACH_STATUSES, OUTREACH_INGEST_MAX,\n  parseOutreachCsv as _unusedParse,",
    test: 'src/tests/unit/ads-outreach-result-panel.test.tsx',
    why:
      '화면이 "인식 3건"이라 해놓고 서버가 다르게 세면 그 숫자는 **거짓말**이다. 파서 두 벌은 반드시 ' +
      '갈라진다 — 그러면 대표는 넣었다고 믿는데 절반만 들어간다(이 기능의 존재 이유가 그 오해를 없애는 것).',
  },
  {
    name: '결과 500 상한을 안 나눠 보냄(초과분 조용히 유실)',
    file: 'src/pages/admin/influencer-pool/OutreachResultPanel.tsx',
    find: 'i += OUTREACH_INGEST_MAX',
    replace: 'i += 100000',
    test: 'src/tests/unit/ads-outreach-result-panel.test.tsx',
    why:
      '서버는 500 초과를 400 으로 거절한다. 안 나누면 큰 파일이 통째로 실패하고, 대표는 파일을 ' +
      '손으로 쪼개야 한다 — 그 마찰이 곧 "결과가 안 들어옴"이고 이 화면을 만든 이유가 사라진다.',
  },
  {
    name: '미매칭이 화면에 안 남음(절반만 먹힌 업로드가 성공으로 보임)',
    file: 'src/pages/admin/influencer-pool/OutreachResultPanel.tsx',
    find: "{' · '}미매칭 <b>{formatNumber(result.unmatched)}</b>건",
    replace: '',
    test: 'src/tests/unit/ads-outreach-result-panel.test.tsx',
    why:
      '미매칭(풀에 없는 주소)은 **조용한 0건과 구분이 안 된다**. 토스트로 흘리면 사라지고, ' +
      '대표는 반영됐다고 믿는다 — 이 레포가 반복해 만난 *"실패가 아니라 부재"* 클래스.',
  },
  {
    name: '결과 화면이 페이지에서 떨어짐(엔드포인트만 남고 화면 0)',
    file: 'src/pages/admin/AdminInfluencerPoolPage.tsx',
    find: '            <OutreachResultPanel />',
    replace: '            {false && <OutreachResultPanel />}',
    test: 'src/tests/unit/ads-outreach-result-panel.test.tsx',
    why:
      '이 기능의 실패 모드는 "서버가 틀린다"가 아니라 **"사람이 못 넣는다"** 이다 — 실제로 ' +
      '엔드포인트만 있고 화면이 없어 라이브 email_status 가 0건이었다. 배선이 빠지면 그 상태로 되돌아간다.',
  },
  {
    name: 'CSV 파서가 열 순서를 강제함(첫 업로드가 통째로 invalid)',
    file: 'src/features/marketing/api/outreach-status-ingest.ts',
    find: '      email = cols.map(normEmail).find(Boolean) || null',
    replace: '      email = null',
    test: 'src/tests/unit/ads-outreach-status-ingest.test.ts',
    why:
      '메일 도구마다 열 구성이 다르고 우리는 대표가 쓰는 도구의 출력을 본 적이 없다. 순서를 강제하면 ' +
      '첫 파일이 통째로 무시되고, 그 왕복이 곧 "결과가 안 들어옴"이다.',
  },
  {
    name: '티스토리 수집만 되살아남(측정 안 될 행을 계속 쌓음)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: ".ADS_COLLECT_TISTORY_DISABLED !== 'false'",
    replace: ".ADS_COLLECT_TISTORY_DISABLED === 'true'",
    test: 'src/tests/unit/ads-tistory-enrich.test.ts',
    why:
      '2026-08-04 라이브 판정에서 실제로 이 반쪽 상태였다 — 측정 몫만 0 으로 했더니 ' +
      '`enrich tistory.tried 0` 인데 `collect spend_by.tistory 5 · found 17`. **영원히 측정 안 될 행을 ' +
      '회차당 5 서브리퀘스트 써서 쌓는** 상태로, 접기 전보다 나쁘다. 축은 둘 다 접거나 둘 다 켠다.',
  },
  {
    name: '티스토리가 조용히 되살아남(수율 3.0%)',
    file: 'src/features/marketing/api/influencer-tistory-performance.ts',
    find: 'export const TISTORY_ROOM = 0',
    replace: 'export const TISTORY_ROOM = 2',
    test: 'src/tests/unit/ads-tistory-enrich.test.ts',
    why:
      '2026-08-04 실측으로 접었다(측정 397 → 이메일 12 = 3.0%, 네이버 26.7%·유튜브 40.6%). 되살리려면 ' +
      '**수율이 왜 올랐는지 근거가 먼저**다. env(ADS_TISTORY_ROOM)로는 열려 있으니 코드 기본값은 0 이어야 한다.',
  },
  {
    name: '순환 축 억제가 되돌릴 수 없게 됨(탐침 회차 제거)',
    file: 'src/features/marketing/api/influencer-keyword-yield.ts',
    find: '  if (roundIndex % ROTATION_PROBE_EVERY === 0) return pool',
    replace: '  if (false) return pool',
    test: 'src/tests/unit/influencer-keyword-yield.test.ts',
    why:
      '억제된 키워드는 더 이상 수집되지 않아 **증거가 영영 갱신되지 않는다** — 판정이 틀려도 스스로 ' +
      '뒤집힐 수 없다. 밴딧에서 탐색(exploration)을 없애는 것과 같고, 그러면 자동 조율이 아니라 영구 배제다.',
  },
  {
    name: '순환 풀이 비어 그 축이 통째로 멈춤',
    file: 'src/features/marketing/api/influencer-keyword-yield.ts',
    find: '  return kept.length ? kept : pool',
    replace: '  return kept',
    test: 'src/tests/unit/influencer-keyword-yield.test.ts',
    why:
      '한 축의 키워드가 전부 저수율이면 풀이 빈 배열이 되어 그 축은 그 회차에 아무것도 안 돈다. ' +
      '고쳐야 할 건 키워드지 수집이 아니다(집중 축 커서 동결 → 커버리지 붕괴와 같은 클래스).',
  },
  {
    name: '순환 축이 표본 부족 키워드를 벌해 탐색이 죽음',
    file: 'src/features/marketing/api/influencer-keyword-yield.ts',
    find: '  if (m < ROTATION_EVIDENCE_MIN) return false',
    replace: '  if (false) return false',
    test: 'src/tests/unit/influencer-keyword-yield.test.ts',
    why:
      '새 키워드는 nb_measured 0 이라 수율도 0 이다. 게이트가 없으면 **모든 신규 키워드가 첫 회차에 낙인**' +
      '찍혀 영원히 억제된다 — 자동 조율이 아니라 신규 축 차단기가 된다.',
  },
  {
    name: '순환 축 분모에 **안 훑은 행**이 들어감(백로그를 키워드 탓으로)',
    file: 'src/features/marketing/api/influencer-keyword-yield.ts',
    find: 'AND perf_checked_at IS NOT NULL THEN 1 ELSE 0 END) AS nb_measured',
    replace: 'THEN 1 ELSE 0 END) AS nb_measured',
    test: 'src/tests/unit/influencer-keyword-yield.test.ts',
    why:
      '이 파일 상단이 경고한 바로 그 함정이다 — 네이버는 우리 측정 백로그 때문에 낮게 보인다. 분모를 ' +
      '**측정 완료**로 한정해야 "아직 안 훑은 키워드"가 낮게 나올 수가 없다. 이 조건이 빠지면 미측정 ' +
      '20,105행이 전부 분모에 들어가 **멀쩡한 키워드가 통째로 억제**된다.',
  },
  {
    name: '순환 풀이 억제를 안 부름(상수만 있고 배선 없음)',
    file: 'src/features/marketing/api/keyword-contact-yield.ts',
    find: '  const trim = (p: T[]) => suppressLowRotationYield(p, roundIndex)',
    replace: '  const trim = (p: T[]) => p',
    test: 'src/tests/unit/influencer-keyword-yield.test.ts',
    why:
      '정책 함수가 있어도 순환 풀이 안 부르면 네이버/일반은 그대로다. 유튜브 감점이 여기 안 닿는다는 것이 ' +
      '이 작업의 출발점이었다(방배동 맛집 0% 가 계속 돌던 이유).',
  },
  {
    name: '폭 분기 소실 — YT 쿼터 소진 회차가 예산 절반을 남기고 끝난다',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: '  const roundCap = naverOnlyRound ? naverOnlyRoundCap(env) : keywordsPerRoundCap(env)',
    replace: '  const roundCap = keywordsPerRoundCap(env)',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '라이브 실측(2026-08-12 06:00): YT 쿼터 소진 후 회차가 `spent 29 / 56` 으로 끝났다 — 폭 9 에서 멈춰 ' +
      '**예산 27 을 남기고** 종료. 네이버 전용은 키워드당 ~3.2 라 56 이면 ~17개를 돌 수 있다. ' +
      '분기가 사라지면 하루의 상당 시간(YT 쿼터는 이른 시간에 소진) 동안 예산 절반이 그냥 남는다.',
  },
  {
    name: '네이버 전용 캡이 YT 캡보다 좁아짐(확장이 축소로 뒤집힘)',
    file: 'src/features/marketing/api/influencer-round-width.ts',
    find: '  return Math.max(COLLECT_KEYWORDS_PER_ROUND, COLLECT_KEYWORDS_PER_ROUND_NAVER_ONLY)',
    replace: '  return Math.min(COLLECT_KEYWORDS_PER_ROUND, COLLECT_KEYWORDS_PER_ROUND_NAVER_ONLY)',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      'env 오타나 상수 되돌림으로 네이버 전용 폭이 YT 폭보다 좁아지면 이 수리가 **반대로 작동**한다 — ' +
      '유휴 예산을 회수하려던 회차가 오히려 더 좁아진다. 에러가 없어 관측만으로는 안 보인다.',
  },
  {
    name: '계획 폭이 두 형상을 섞음 — 폭 확장이 스스로를 영구 차단(부트스트랩 교착)',
    file: 'src/features/marketing/api/influencer-keyword-order.ts',
    find: '  return planRoundWidth(sameShape.map(f => Number(f.processed) || 0), hardMax)',
    replace: '  const src = sameShape.length ? sameShape : recent\n  return planRoundWidth(src.map(f => Number(f.processed) || 0), hardMax)',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '**2026-08-13 라이브 판정에서 실제로 당한 결함**이다(그 폴백이 첫 구현이었다). 네이버 전용 회차를 넓히려면 ' +
      '네이버 전용 이력이 필요한데, 넓혀진 적이 없으니 그 이력이 생길 수 없다 → 영원히 안 넓혀진다. ' +
      '실측: 08-13 15:00 회차가 yt지출 0 인데 `planned 9 · spent 34/56`(예산 22 유휴)로 끝났다. ' +
      '이 레포가 반복해 만난 "실패할 수 없는 가드"의 거울상 = **발동할 수 없는 정책**이고, 에러가 없어 안 보인다.',
  },
  {
    name: '수집 폭 동결이 풀림(측정이 병목인데 백로그가 증가 반전)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: '    if (processedIds.size >= roundCap) break',
    replace: '',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '네이버 enrichMax 축소로 키워드당 비용이 ~10.4 → ~6 이 되면 루프가 **자동으로** 회차당 5 → 9개를 돈다. ' +
      '실측: 블로그 유입 3,895/일 vs 측정 4,184/일(여유 +289). 폭을 1.8배로 넓히면 유입 ~7,000 → ' +
      '백로그가 매일 +2,800 으로 **증가 반전**한다. 새 행은 이메일 1.3% 라 행 수만 늘고 발송 가능 리드는 안 는다.',
  },
  {
    name: '네이버 수집 시점 보강이 원래대로(예산 54% 재소모)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: 'enrichMax: NAVER_COLLECT_ENRICH_MAX',
    replace: 'enrichMax: 5',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '실측 `spend_by` 에서 네이버가 회차 예산의 54%(28/56)를 쓰는데 그 산출은 미측정 행 이메일 **1.3%** 다. ' +
      '키워드당 발굴 69명 중 5명(7%)만 보강하기 때문 — 보강 레인은 같은 사람들을 100% 커버해 25% 로 만든다. ' +
      '즉 어차피 할 일의 7%를 미리 하면서 예산 절반을 쓰는 중복이다.',
  },
  {
    name: '집중 축이 다시 앞머리 독점(일반 풀 커서 동결 — 커버리지 붕괴)',
    // ⚠️ 앵커가 두 번 이사했다: 600줄 래칫으로 이 파일에 추출(2026-08-04) → 병합이 1:1:1 에서
    //   **몫 비례**로 바뀜(2026-08-11). 지키는 불변식(비지 않은 축이 앞 5개 안)은 그대로다.
    file: 'src/features/marketing/api/influencer-keyword-order.ts',
    find: '      const key = (taken[i] + 0.5) / pools[i].length   // 몫이 클수록 촘촘히 배치된다',
    replace: '      const key = i === 0 ? -1 : (taken[i] + 0.5) / pools[i].length',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '회차는 `planned 16 → processed 5`(예산 56/56 소진)다. 집중 축을 앞머리에 두면 4개가 앞자리를 먹고 ' +
      '일반 풀엔 1개만 남는다. `prefixDone` 은 처리된 **앞부분만** 세므로 뒤 풀은 커서도 안 움직여 ' +
      '**같은 키워드를 무한 재실행**한다 — 실측: 활성 399 중 323개가 이틀째 미실행, 24h 실행 54개뿐.',
  },
  {
    name: '병합이 다시 1:1:1(잘림이 비대칭 — 큰 축만 깎임)',
    file: 'src/features/marketing/api/influencer-keyword-order.ts',
    find: '      const key = (taken[i] + 0.5) / pools[i].length   // 몫이 클수록 촘촘히 배치된다',
    replace: '      const key = taken[i] + 0.5',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '세 축을 한 개씩 번갈아 놓으면 회차가 예산에서 끊길 때 **작은 축은 몫을 다 지키고 큰 축만 깎인다.** ' +
      '라이브 실측(2026-08-11): 풀 집중 25·우선 358·일반 76 에서 계획 1/6/2 인데 예산 5 에서 잘려 ' +
      '우선이 6→2 로 무너졌다. 키워드 1개당 회전율이 설계(1.5:1:0.5) 대비 **7.3 : 1 : 3.2** — ' +
      '대표가 정한 축 우선순위가 코드에서 뒤집혀 본업 축(맛집·뷰티·숙소·공동구매, 전체의 78%)이 가장 느렸다.',
  },
  {
    name: '회복 중에도 순환 경보가 울림(밀린 무리가 줄어도 starved)',
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: '    if (Number.isFinite(now) && Number.isFinite(prev) && now < prev) {',
    replace: '    if (false) {',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '`oldestDays` 는 최악값 하나라 밀린 키워드가 차례를 기다리는 동안 계속 커진다 — 수리가 먹혀 ' +
      '밀린 무리를 갚는 며칠 내내 경보가 울린다. 실측: 7일+ 밀린 수 107 → 60(−44%) 인데 worstCycles 는 ' +
      '3.46 으로 올랐다. 매일 울리는 경보는 진짜 정지를 덮는다(이 레포가 반복해 겪은 병).',
  },
  {
    name: '순환 경보가 무조건 침묵(진짜 정지도 안 울림)',
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: '    if (Number.isFinite(now) && Number.isFinite(prev) && now < prev) {',
    replace: '    if (true) {',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '억제 조건이 무조건 참이 되면 밀린 무리가 **늘어도** 조용하다. 경보를 끄는 수리가 경보를 ' +
      '죽이는 것으로 넘어가지 않게 양방향으로 고정한다(직전 표본이 없을 때도 울려야 한다).',
  },
  {
    name: '슬롯 cron 이 캐리어 주기로 기록됨(하루 1회 작업이 매일 오탐)',
    file: 'src/worker/scheduled.ts',
    // 🩹 2026-08-31: slotCron 이 만회 판정을 품으며 한 줄 → 블록이 됐다. find 를 그 안의 실제 신고 줄로 옮긴다.
    find: '    return safeCron(n, t, expectedMaxAgeMinutes(expr) ?? undefined);',
    replace: '    return safeCron(n, t);',
    test: 'src/tests/unit/cron-slot-cadence.test.ts',
    why:
      '소비자 cron 은 5분 캐리어에 얹혀 `slotDue` 로 자기 시각에만 도는데, 하트비트엔 캐리어 식이 기록된다. ' +
      '경보는 기대치를 **40분**(5×2+30)으로 잡아 하루 1회 작업을 23시간 내내 stale 로 신고한다 — ' +
      '2026-08-13 실측 `cron 실패 24h 8건`이 **전부** 이 오탐이었다. 매일 울리는 경보는 진짜를 덮는다.',
  },
  {
    name: '여력 자동배치가 바쁜 트랙을 뺏음(고를 행이 있어도 갈아탐)',
    file: 'src/features/marketing/api/enrich-capacity.ts',
    find: '  if (i.selected > 0) return false                                            // 할 일이 있었다',
    replace: '  if (false) return false',
    test: 'src/tests/unit/ads-enrich-capacity.test.ts',
    why:
      '폴백 판정은 `selected === 0`(고를 행이 하나도 없음)일 때만이어야 한다. 이 가드가 죽으면 ' +
      '**가장 바쁠 때** 블로그를 버리고 링크인바이오로 갈아탄다 — 백로그가 클수록 더 자주 갈아타는 최악의 형태다.',
  },
  {
    name: '여력 자동배치 배선이 사라짐(블로그가 말라도 샤드가 논다)',
    file: 'src/features/marketing/api/influencer-enrich-lane.ts',
    find: '      try { bio = await enrichPoolFromLinkInBio(DB, budget, bioMax) } catch (err) { note(err) }',
    replace: '      void bioMax',
    test: 'src/tests/unit/ads-enrich-capacity.test.ts',
    why:
      '측정 샤드 1~3번은 블로그 전용이라, 블로그 백로그가 마르면 **예산이 남는데 아무 일도 안 한다.** ' +
      '라이브(2026-08-12 20:35): 블로그 1,423(2시간 뒤 0) · 유튜브 667 미측정 · 측정 능력이 유입의 3.5배 — ' +
      '사람이 그때 설정을 바꿔 주지 않으면 능력의 3분의 2가 논다. 대표 지시 "여력 자동배치".',
  },
  {
    name: '앞자리 회전이 사라짐(뒤쪽 축 커서가 영구 동결)',
    file: 'src/features/marketing/api/influencer-keyword-order.ts',
    find: '    out.push(pools[lead][taken[lead]++])',
    replace: '    void lead',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '커서 전진은 `prefixDone`(처리된 **선행** 픽 수)인데 회차가 예산에서 잘린다(계획 16 → 처리 7). ' +
      '뒤쪽 축은 매번 잘려 prefixDone=0 → 커서가 영원히 제자리 → 다음 회차도 같은 키워드. ' +
      '라이브 실측: 앞자리를 집중→우선으로 바꾸자 움직이는 커서도 그대로 바뀌었다(집중 17 전진/우선 5 정지 ' +
      '→ 우선 5→51 전진/집중 1 정지). 우선 축 102개가 그 사이 15일간 순번을 못 받았다.',
  },
  {
    name: '회차 폭이 처리 능력을 무시(초과 계획 = 기아 장치)',
    file: 'src/features/marketing/api/influencer-keyword-order.ts',
    find: '  if (!seen.length) return cap                       // 증거 없음 → 종전 동작',
    replace: '  if (true) return cap',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '계획 16 · 처리 7 이면 9개가 매 회차 뽑혔다가 잘린다. 잘리는 자리의 축은 커서가 안 밀려 ' +
      '**다음 회차에 같은 키워드를 또 내놓는다** — 초과 계획은 여유가 아니라 기아를 만드는 장치였다. ' +
      '총 처리량은 어차피 예산이 상한이라 안 줄고, 줄어드는 건 "뽑아 놓고 버리는 수"뿐이다.',
  },
  {
    name: '티스토리가 블로거 뒤로 밀림(잔여를 다 뺏겨 영원히 0)',
    file: 'src/features/marketing/api/influencer-enrich-lane.ts',
    // 🗺️ 2026-08-04 앵커 이사: 몫이 상수 → `tistoryRoom(env)` 가 되고 `if (tisRoom > 0)` 으로 감싸졌다.
    //   🗺️ 2026-09-03 또 이사: 재측정 주기 필터가 env 를 읽어야 해서 인자가 하나 늘었다.
    //   지키는 불변식(티스토리가 블로거보다 **먼저**)은 두 번 다 그대로라 항목을 지우지 않고 따라간다.
    find: '      try { tistory = await enrichTistoryActivity(DB, budget, tisRoom, slice, env) } catch (err) { note(err) }\n',
    replace: '',
    test: 'src/tests/unit/ads-tistory-enrich.test.ts',
    why:
      '블로거는 `naverRoomFromRemaining` 으로 **잔여 전부**를 가져간다. 티스토리가 뒤에 서면 남는 예산이 없어 ' +
      '측정이 0으로 고착된다 — 에러 없이 조용히. ⚠️ 첫 판정이 `indexOf(\'enrichTistoryActivity\')` 라 맨 위 ' +
      '**import 문**을 먼저 찾아 초록이 떴다(import 는 언제나 첫 번째다) → 호출부로 앵커를 옮겼다. ' +
      '(현재 기본 몫은 0 이라 이 순서는 `ADS_TISTORY_ROOM` 으로 되살렸을 때를 위한 보험이다.)',
  },
  {
    name: '네이버 오픈API 계측이 래퍼에서 사라짐(그 레인이 통째로 계측 밖)',
    file: 'src/features/marketing/api/fetch-with-err.ts',
    // ⚠️ 2026-08-04: 이 줄이 `noteNaverCall(url)` 단독에서 **게이트 분기**로 바뀌었다(90% 목표).
    //   옛 find 는 그대로 두면 "주입 대상을 못 찾음(낡은 지도)"로 잡힌다 — 실제로 그렇게 잡혔다.
    find: "  if (!noteNaverCall(url)) return { res: null, err: 'NaverQuota: 일일 목표(90%) 소진' }\n  try {",
    replace: '  try {',
    test: 'src/tests/unit/ads-naver-api-usage.test.ts',
    why:
      '유튜브·카카오는 일별 실사용을 세는데 네이버만 카운터가 없어 "한도 안"이 **추정**이었다. 래퍼에서 빠지면 ' +
      '그 레인 호출이 통째로 계측 밖이 되고, 숫자는 그럴듯하게 남아 **더 위험하다**(0이 아니라 과소계상). ' +
      '⚠️ 이 주입은 *주석 처리* 다 — 첫 판정이 문자열만 봐서 초록이 떴고, 그래서 검사가 주석을 지우고 본다.',
  },
  {
    name: '네이버 계측이 회차당 두 번 take(뒤가 0 — 조용한 과소계상)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: '+ takeNaverCalls()',
    replace: '+ takeNaverCalls() + takeNaverCalls()',
    test: 'src/tests/unit/ads-naver-api-usage.test.ts',
    why:
      '`takeNaverCalls()` 는 **가져가며 비운다**. 두 번 부르면 두 번째가 항상 0이라 합계가 맞는 것처럼 보이지만, ' +
      '중간에 다른 코드가 끼면 그 사이 누적이 통째로 사라진다. 호출은 회차당 정확히 한 번이어야 한다.',
  },
  {
    name: 'B2B 레인이 네이버 누적을 안 비움(그 인보케이션 몫 유실)',
    file: 'src/features/marketing/api/company-collect.ts',
    find: '  await flushNaverCalls(DB, Date.now())',
    replace: '  // await flushNaverCalls(DB, Date.now())',
    test: 'src/tests/unit/ads-naver-api-usage.test.ts',
    why:
      '네이버 쿼터는 **앱 단위**라 B2B 몫도 같은 통에 들어가야 총계가 의미를 갖는다. 안 비우면 그 인보케이션 ' +
      '누적은 사라진다 — 아이솔레이트가 달라 인플루언서 레인이 걷어가지 못한다.',
  },
  {
    name: 'YT 성과 바닥이 남은 쿼터를 무시(무료 한도 초과)',
    file: 'src/features/marketing/api/influencer-enrich-lane.ts',
    find: 'const floor = Math.min(YT_PERF_UNITS_DEFAULT, Math.max(0, YT_DAILY_QUOTA_UNITS - used))',
    replace: 'const floor = YT_PERF_UNITS_DEFAULT',
    test: 'src/tests/unit/ads-enrich-throughput.test.ts',
    why:
      '바닥 2,000 을 무조건 보장하면 **검색 9,000(배정 90회) + 성과 2,000 = 11,000 > 10,000** 이 성립한다. ' +
      '초과의 대가는 청구서가 아니라 403 quotaExceeded — 그날 측정이 통째로 멎는다. 바닥보다 **총합**이 상위 불변식이다.',
  },
  {
    name: 'YT 영상 통계 루프가 저장 몫을 안 남김(쿼터 태우고 저장 0)',
    file: 'src/features/marketing/api/influencer-yt-performance.ts',
    find: 'allIds.length && budget.left > 1 && !outOfTime(budget)',
    replace: 'allIds.length && budget.left > 0 && !outOfTime(budget)',
    test: 'src/tests/unit/ads-enrich-throughput.test.ts',
    why:
      '루프 뒤 `DB.batch(stmts)` 가 이 회차 측정 전량의 **유일한** 쓰기다. D1 도 서브리퀘스트라 마지막 칸까지 ' +
      '쓰면 batch 가 던지고 `.catch(() => null)` 이 삼킨다 → 채널콜·영상콜 쿼터를 다 태우고 저장 0, 스탬프도 없어 ' +
      '그 행들이 다음 회차에도 맨 앞(이 PR 이 잡으려던 재선택 churn 을 되레 만든다).',
  },
  {
    name: '경보 채널이 비어 있다는 사실이 화면에서 안 보임',
    file: 'src/worker-ads/health.routes.ts',
    find: "      discord: e.DISCORD_WEBHOOK_URL ? '설정됨' : '🔴 미설정 — 아래 경보가 전부 무음',",
    replace: "      discord: '',",
    test: 'src/tests/unit/ads-alert-channel-visible.test.ts',
    why:
      '유어애즈 경보는 전부 `if (env.DISCORD_WEBHOOK_URL && …)` 라 값이 없으면 흔적 없이 건너뛴다 — ' +
      '**경보가 무음이라는 사실 자체가 무음**이다. 2026-08-03 실측: ur-ads 에 미설정이라 시트 미러가 ' +
      '이틀 멈춘 동안 디스코드 알림 0건. 같은 시점 메인(ur-live)엔 설정돼 있어 머니 경보는 정상이었고, ' +
      '**두 워커의 env 가 갈렸다는 걸 밖에서 확인할 방법이 없었다.** 값 설정은 대표 몫이지만 ' +
      '비어 있음이 보이는 것까지는 코드의 몫이다.',
  },
  {
    name: '경보 실발사 확인 라우트가 결과를 삼킴(자기 존재 이유 상실)',
    file: 'src/worker-ads/health.routes.ts',
    find: '    return c.json({ ok: res.ok, status: res.status, ms: Date.now() - t0',
    replace: '    return c.json({ ok: true, ms: Date.now() - t0',
    test: 'src/tests/unit/ads-alert-channel-visible.test.ts',
    why:
      '이 라우트는 "설정됨"과 "실제로 도착함"을 가르려고 만든 것이다. Discord 상태를 안 돌려주고 ' +
      '`ok: true` 만 주면 **오타난 웹훅도 초록**이라 라우트 자체가 같은 병에 걸린다 — 그러면 ' +
      '대표는 채널이 살아 있다고 믿고 다음 장애를 또 놓친다.',
  },
  {
    name: '실발사 확인 응답에 웹훅 URL 을 실음(채널 탈취)',
    file: 'src/worker-ads/health.routes.ts',
    find: "hint: res.ok ? '전송됨 — 채널에 도착했는지 눈으로 확인' : '웹훅 URL/채널 확인 필요'",
    replace: 'webhook: url',
    test: 'src/tests/unit/ads-alert-channel-visible.test.ts',
    why:
      'Discord 웹훅 URL 은 그 자체가 자격증명이다 — 아는 사람은 누구나 그 채널에 글을 쓸 수 있다. ' +
      '진단 응답에 실으면 어드민 화면·로그·스크린샷을 타고 새어 나간다.',
  },
  {
    name: '어드민 위임이 경보 확인 결과를 삼킴(오타난 웹훅이 초록)',
    file: 'src/features/marketing/api/admin-ads-pool-ops.routes.ts',
    find: 'return c.json({ success: !!j?.ok, status: j?.status ?? null',
    replace: 'return c.json({ success: true, status: null',
    test: 'src/tests/unit/ads-alert-channel-visible.test.ts',
    why:
      'ur-ads 가 Discord HTTP 상태를 그대로 돌려주도록 만들어 놨는데, 위임이 그걸 뭉개면 ' +
      '**오타난 웹훅·삭제된 채널도 초록**으로 보인다. 그러면 대표는 채널이 살아 있다고 믿고 ' +
      '다음 장애를 또 놓친다 — 이 경로 전체의 존재 이유가 사라지는 형태.',
  },
  {
    name: '풀 페이지 첫 페인트가 키워드 224KB 를 다시 받음',
    file: 'src/pages/admin/AdminInfluencerPoolPage.tsx',
    find: 'useEffect(() => { loadStats() }, [loadStats])',
    replace: 'useEffect(() => { loadMeta() }, [loadMeta])',
    test: 'src/tests/unit/ads-pool-page-lazy-keywords.test.ts',
    why:
      '첫 로딩 310KB 중 224KB(72%)가 키워드인데, 그걸 쓰는 패널은 접혀 있어 열기 전엔 본문도 안 그린다. ' +
      '되돌아가면 대부분의 방문이 그 224KB 를 받아 파싱만 하고 버린다 — 대표가 "느리다"고 한 그 자리다.',
  },
  {
    name: '정비 폴링이 10초마다 키워드까지 다시 받음',
    file: 'src/pages/admin/AdminInfluencerPoolPage.tsx',
    find: 'setInterval(() => { void loadStats() }, 10_000)',
    replace: 'setInterval(() => { void loadMeta() }, 10_000)',
    test: 'src/tests/unit/ads-pool-page-lazy-keywords.test.ts',
    why:
      '정비는 몇 분씩 걸린다. 그동안 10초마다 224KB 를 다시 받으면 첫 페인트를 고쳐 놓고 ' +
      '**보고 있는 내내** 같은 비용을 문다. 진행 표시에 필요한 건 통계뿐이다.',
  },
  {
    name: '축 몫이 풀 크기를 무시(작은 전략 축이 7배 빨리 돌아 큰 축이 굶음)',
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: '  const w = [avail[0] * mult.focus, avail[1] * mult.priority, avail[2] * mult.general]',
    replace: '  const w = [mult.focus, mult.priority, mult.general]',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '가중치에서 풀 크기를 빼면 옛 규칙(고정 비율)으로 되돌아간다. 라이브에서 그 규칙이 만든 결과는 ' +
      '집중 19개가 4슬롯 · 우선 315개가 9슬롯 = **키워드당 7배** 였고, 숙소 19개 중 12개가 한 번도 못 돌았다. ' +
      '에러가 없어 안 보이고, 키워드를 더 넣을수록 조용히 나빠진다.',
  },
  {
    // 🔁 **2026-08-12 표적 교체(낡은 지도 수리)**: 옛 주입은 바닥 루프
    //   `for (const i of order) { if (left > 0 && avail[i] > 0) { out[i] = 1; left-- } }` 를 지웠다.
    //   그 바닥 자체가 회차 간 이월(carry)로 대체돼 **코드에서 사라졌으므로** 그 표적은 더 이상 없다
    //   (그대로 두면 `guard-mutations` 가 "주입 대상을 못 찾음"으로 빨간불 — 실제로 그렇게 잡혔다).
    //   같은 불변식("작은 축이 굶지 않는다")의 새 형태는 위 '축 이월' 주입 2건이 지킨다. 이 자리는
    //   같은 함수의 **다른 미보호 불변식**(③ 가용분 초과 금지)으로 돌려 커버리지를 줄이지 않는다.
    name: '가용분 초과 가드가 사라짐(같은 키워드를 한 회차에 두 번 픽)',
    file: 'src/features/marketing/api/influencer-keyword-rotation.ts',
    find: '      if (out[i] >= avail[i]) continue                       // ③ 가용분 초과 금지',
    replace: '',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '몫이 가용 키워드 수를 넘으면 커서가 `pool[(cursor+i) % len]` 로 감싸며 **같은 키워드를 한 배치에 ' +
      '두 번** 내놓는다 — 희소한 회차(폭 9)를 중복에 쓰고, 그 키워드의 성과 카운터도 이중 계상된다. ' +
      '풀이 작아지는 순간(은퇴·고갈)에 터지는 형태라 평소 테스트로는 안 보인다.',
  },
  {
    // 📉 유입 추세 배지(2026-08-19 대표 "점점 줄어드는지도 봐줘").
    name: '진행 중인 오늘을 추세에 포함(오후마다 멀쩡한 날이 "폭락"으로 보인다)',
    file: 'src/shared/ads/inflow-trend.ts',
    find: ".filter(x => !!x?.d && (!todayKst || x.d !== todayKst))",
    replace: ".filter(x => !!x?.d)",
    test: 'src/tests/unit/ads-inflow-trend.test.ts',
    why:
      '오늘 막대는 지금까지 쌓인 만큼만 있다(실측: 13:47 시점 누적이 하루치의 57%). 그걸 평균에 넣으면 ' +
      '**하락이 아닌 날도 하락 판정**이 나고, 그 배지를 보고 멀쩡한 시스템을 파게 된다.',
  },
  {
    name: '인플루언서 페이지가 todayKst 를 안 넘김(배지·진행중 표시가 통째로 죽음)',
    file: 'src/pages/admin/AdminInfluencerPoolPage.tsx',
    find: '<InflowTimeline byDay={byDay} label="이메일" todayKst={todayKst} />',
    replace: '<InflowTimeline byDay={byDay} label="이메일" />',
    test: 'src/tests/unit/ads-inflow-trend.test.ts',
    why:
      '순수 함수가 맞아도 화면에 안 걸리면 아무 일도 안 일어난다 — 이 레포의 상습 사고("계산해 놓고 ' +
      '안 쓰는 계측"). prop 하나가 빠지면 오늘 막대가 완성된 날처럼 보여 절반짜리 값이 추세로 읽힌다.',
  },
  {
    // 📖 검색 깊이 커서(2026-08-19 대표 "왜 줄어드는지 원인을 파악하고 해결해줘 영구적으로").
    name: '검색 URL 에서 start 가 빠짐(다시 매번 같은 상위 100건만 본다)',
    file: 'src/features/marketing/api/influencer-discovery.ts',
    find: '&sort=${sort}&start=${depth.start}`',
    replace: '&sort=${sort}`',
    test: 'src/tests/unit/ads-search-depth.test.ts',
    why:
      '이 파라미터 하나가 없어서 발굴량이 말랐다 — 회차당 found 는 555~793 로 멀쩡한데 신규율만 ' +
      '8.4%~38.6% 였다(찾아온 사람의 62~92% 가 이미 DB 에 있음). 조용히 사라져도 아무 에러가 안 난다.',
  },
  {
    name: '다음 커서를 저장하지 않음(영원히 1페이지에 머문다)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: 'nb_start = COALESCE(?, nb_start), last_run_at',
    replace: 'last_run_at',
    test: 'src/tests/unit/ads-search-depth.test.ts',
    why:
      '읽기만 하고 저장을 안 하면 커서가 항상 1 이라 수정 전과 **동일하게** 동작한다. 그리고 그 상태는 ' +
      '에러도 경보도 안 낸다 — 이 레포의 "계산해 놓고 안 쓰는" 사고 클래스 그대로다.',
  },
  {
    // 🚀 커서 시딩(2026-08-19, 배포 +2.5h 실측 후) — 커서만 넣으면 효과가 몇 주 뒤에 온다.
    name: '커서 시딩이 사라짐(효과가 키워드마다 약 6일씩 밀린다)',
    file: 'src/features/marketing/api/influencer-keyword-ddl.ts',
    find: "  'UPDATE ad_discovery_keywords SET nb_start = 101 WHERE COALESCE(nb_start, 1) = 1 AND COALESCE(saved_total, 0) >= 100',",
    replace: '',
    test: 'src/tests/unit/ads-search-depth.test.ts',
    why:
      '커서는 "다음에 쓸 값"이라 첫 sim 회차는 **여전히 1페이지**를 읽고 101 을 저장만 한다. 한 키워드가 ' +
      '다시 뽑히는 주기가 ~3일이고 sim 은 그 절반이라 두 번째 sim 회차가 약 6일 뒤다 — 실측으로 확인했다' +
      '(배포 직후 sim 회차 신규율 8.9% = 기준선 동일, 그 회차엔 커서만 7개 올랐다).',
  },
  {
    name: '시딩 가드가 사라짐(신규 키워드의 1페이지를 건너뛰고, 재적용 때 깊은 커서를 되돌린다)',
    file: 'src/features/marketing/api/influencer-keyword-ddl.ts',
    find: 'WHERE COALESCE(nb_start, 1) = 1 AND COALESCE(saved_total, 0) >= 100',
    replace: 'WHERE 1=1',
    test: 'src/tests/unit/ads-search-depth.test.ts',
    why:
      '가드 둘이 각각 다른 사고를 막는다: `saved_total>=100` 이 없으면 **갓 만든 키워드의 미개척지인 ' +
      '1페이지**를 건너뛰고, `nb_start=1` 이 없으면 DDL 재적용 때 **901 까지 파 놓은 커서를 101 로 되돌린다**.',
  },
  {
    // 📺 유튜브 보강 예산(2026-08-22) — 회차 예산 56이 매번 100% 소진되므로 여기 1요청 = 네이버 6.59명 포기.
    name: '유튜브 보강 상한이 8로 되돌아감(예산 62%를 다시 유튜브가 먹는다)',
    file: 'src/features/marketing/api/influencer-round-width.ts',
    find: 'export const YT_COLLECT_ENRICH_MAX = 4',
    replace: 'export const YT_COLLECT_ENRICH_MAX = 8',
    test: 'src/tests/unit/ads-yt-enrich-budget.test.ts',
    why:
      '실측: YT 382요청 → 신규 77(0.20/요청) · 네이버 227요청 → 신규 1,497(6.59/요청). 그리고 유튜브 ' +
      '이메일은 보강 레인이 어차피 채운다(커버 96% · 미측정 13.3% → 측정됨 38.4%). 상한이 돌아가면 ' +
      '그 중복이 다시 예산의 절반을 먹는다 — 에러는 안 난다.',
  },
  {
    name: '보강 후보가 다시 넓어짐(이메일만 없는 채널까지 — 레인이 더 싸게 하는 일)',
    file: 'src/features/marketing/api/influencer-discovery.ts',
    find: '.filter(l => l._uploads && !classifyCategory(l.name, l.description))',
    replace: '.filter(l => l._uploads && (!l.email || !classifyCategory(l.name, l.description)))',
    test: 'src/tests/unit/ads-yt-enrich-budget.test.ts',
    why:
      '상한만 낮추고 대상을 안 좁히면 남은 4회를 **레인이 더 잘하는 일**(이메일)에 쓴다. 수집 시점의 ' +
      '고유 기여는 영상 제목뿐이다(분류율 73.0% → 82.1%, 더 어려운 코호트에서).',
  },
  {
    name: '호출부가 상수 대신 리터럴로 되돌아감(조정 지점이 두 곳이 된다)',
    file: 'src/features/marketing/api/influencer-auto-collect.ts',
    find: 'enrichMax: YT_COLLECT_ENRICH_MAX',
    replace: 'enrichMax: 8',
    test: 'src/tests/unit/ads-yt-enrich-budget.test.ts',
    why:
      '상수 옆에 근거(실측)를 적어 두는 이유가 사라진다. 리터럴로 돌아가면 다음 세션이 숫자를 ' +
      '못 보고 바꾼다 — 이 레포가 반복해 겪은 "근거 없는 되돌리기".',
  },
  {
    name: '나이순 정렬을 뒤집음(가장 최근 것부터 — 굶은 것이 영영 안 뽑힘)',
    file: 'src/features/marketing/api/influencer-keyword-staleness.ts',
    find: '(a.age > b.age ? -1 : 1)',
    replace: '(a.age > b.age ? 1 : -1)',
    test: 'src/tests/unit/ads-keyword-staleness.test.ts',
    why:
      '이 한 부호가 순환의 방향 전체다. 뒤집히면 방금 돈 키워드만 계속 돌고 굶은 꼬리는 영구 대기 — ' +
      '위치 커서 시절보다 나쁘다(그때는 최소한 커서가 앞으로는 갔다). 에러가 없고 회차당 처리량도 같아 ' +
      '통계로는 구분이 안 된다.',
  },
  {
    name: '미실행(last_run_at NULL)이 1순위에서 빠짐',
    file: 'src/features/marketing/api/influencer-keyword-staleness.ts',
    find: 'if (ran == null) return Number.POSITIVE_INFINITY',
    replace: 'if (ran == null) return 0',
    test: 'src/tests/unit/ads-keyword-staleness.test.ts',
    why:
      '나이 0 이면 **막 돈 것과 같은 취급**이라 신규/승격 키워드가 맨 뒤로 간다 — 우선순위 스케줄링의 ' +
      '고전적 기아(aging 없는 strict priority). 2026-08-04 에 이미 한 번 났다(자동확장 24개가 생성 14.9일 · ' +
      '실행 0회). 그때는 `pickStarvationRescue` 로 막았지만, 이제 1순위 보장은 여기 있다.',
  },
  {
    name: '저수율 나이 할인 제거(억제가 죽은 손잡이가 됨)',
    file: 'src/features/marketing/api/influencer-keyword-staleness.ts',
    find: 'return isLowRotationYield(k) ? age * LOW_YIELD_STALENESS_DISCOUNT : age',
    replace: 'return age',
    test: 'src/tests/unit/ads-keyword-staleness.test.ts',
    why:
      '할인이 없으면 저수율 키워드는 4/5 회차를 건너뛴 탓에 **항상 남들보다 늙어 있어** 탐침 회차마다 ' +
      '맨 앞을 싹쓸이한다 → 억제 이전과 같은 비율로 수렴(= `suppressLowRotationYield` 가 아무 일도 안 함). ' +
      '연락 수율 <15% 인 키워드에 예산이 새는데 어떤 에러도 나지 않는다.',
  },
  {
    name: 'D1 UTC-naive 시각을 로컬로 파싱(9시간 어긋남)',
    file: 'src/features/marketing/api/influencer-keyword-staleness.ts',
    find: "`${s.replace(' ', 'T')}Z`",
    replace: 's',
    test: 'src/tests/unit/ads-keyword-staleness.test.ts',
    why:
      "D1 `datetime('now')` 는 **`Z` 없는 UTC**(`'2026-08-24 01:02:03'`)라 그냥 파싱하면 런타임 TZ 로 " +
      '읽힌다. 이 레포의 상습 사고 클래스(`check-utc-date-parse` 가 존재하는 이유). ' +
      '⚠️ 이 주입은 **CI 컨테이너 TZ 가 UTC 라 그냥은 안 잡힌다** — 테스트가 TZ 를 KST 로 바꿔 놓기 때문에 ' +
      '빨간불이 뜬다(첫 판이 실제로 헛돌았고 되돌려-검증에서 잡혔다).',
  },
  {
    name: '🗄️ 백업 라벨 회전이 사라진다(메인 DB 가 영영 백업 안 된다)',
    file: 'src/worker/cron/d1-backup-chunked.ts',
    find: '    if (done?.value === today) continue',
    replace: '    if (false && done?.value === today) continue',
    test: 'src/tests/unit/d1-backup-chunked.test.ts',
    why:
      '이 줄이 없으면 진행 중인 커서가 없을 때 항상 목록 첫 번째(ads)를 잡는다. ads 는 끝나자마자 ' +
      '그날 것을 또 시작하므로 **main 차례가 영영 오지 않는다.** 2026-08-24 실측으로 확인된 실제 ' +
      '상태였고(`backup_chunk:main` 커서 부재 · 마지막 메인 백업 08-02), 백업은 없다는 걸 ' +
      '필요할 때까지 아무도 모른다.',
  },
  {
    name: '🗄️ 백업 완료 마커를 안 남긴다(회전 판단 근거가 사라진다)',
    file: 'src/worker/cron/d1-backup-chunked.ts',
    find: "    .bind(doneKey(label), cur.date).run().catch(() => null)",
    replace: "    .bind('backup_noop:' + label, cur.date).run().catch(() => null)",
    test: 'src/tests/unit/d1-backup-chunked.test.ts',
    why:
      '완료 마커는 커서와 분리돼야 한다 — 커서는 완료 시 지워지므로 그것만 보면 "진행 중인 게 없다" ' +
      '와 "오늘 것을 끝냈다"가 구분되지 않는다.',
  },
  {
    name: '🏢 분리된 업체 DB 가 백업 대상 목록에서 빠진다(백업 경로가 아예 없어진다)',
    file: 'src/worker/cron/d1-backup-chunked.ts',
    find: "    { db: env.ADS_COMPANY_DB, label: 'company' },",
    replace: '',
    test: 'src/tests/unit/d1-backup-chunked.test.ts',
    why:
      'DB 를 나눌 때 백업 대상 목록을 같이 안 늘리면 그 DB 는 **조용히 무방비**가 된다 — ' +
      '에러도 경고도 없고, 필요해질 때까지 아무도 모른다. 메인 DB 가 3주간 그 상태였다.',
  },
  {
    name: '💸 [INV-#44] flip 인데 플랫폼-펀딩 예산이 0 이 아니다(성장 커미션이 5% 를 잠식)',
    file: 'src/worker/utils/commission-budget.ts',
    find: '  if (p.flipOwnerFunded === true) return 0',
    replace: '  if (p.flipOwnerFunded === false) return 0',
    test: 'src/tests/unit/commission-budget.test.ts',
    why:
      '대표 확정(2026-07-08): 유어딜 5% 는 어떤 커미션에도 안 쓴다. flip 이 켜졌는데 예산이 ' +
      '0 이 아니면 그만큼 5% 가 잠식되고, 그건 정책 변경이 아니라 **버그**다. 화면엔 안 보이고 ' +
      '원장을 합산해야 드러난다.',
  },
  {
    name: '💸 사용시점 셰어의 debit 이 platform:revenue 로 하드코딩된다 (#44)',
    file: 'src/worker/utils/ledger.ts',
    // 🌇 2026-09-04: 앵커를 옮겼다. 이 자리를 지키던 `recordAgencyCommissionShare` 가
    //    에이전시 일몰로 삭제됐고, 같은 성질의 코드는 `creditUserCommission` 의 flip 분기다.
    // ⚠️ 주입 형태가 중요하다: 가드는 `debit_account: 'platform:revenue'` **리터럴**을 찾는다.
    //    `const debitAcct = 'platform:revenue'` 로 바꾸는 주입은 같은 결함인데도 가드가 못 본다
    //    (실제로 첫 판이 그렇게 초록불이었다). 가드가 실제로 보는 형태로 심는다.
    find: "      debit_account: debitAcct,\n      credit_account: `user:${params.userId}`,",
    replace: "      debit_account: 'platform:revenue',\n      credit_account: `user:${params.userId}`,",
    test: 'scripts/check-commission-budget.mjs',
    why:
      'flip 을 켜도 이 축만 조용히 5% 를 계속 잠식한다. 에러도 없고 화면도 멀쩡해서 ' +
      '원장을 열어보기 전엔 모른다 — 이 레포가 반복해 만난 "조용한 부재" 클래스다.',
  },
  {
    name: '축 지정을 검증만 하고 UPDATE 에 안 넣음(축이 영영 안 바뀐다)',
    file: 'src/features/marketing/api/admin-ads-influencers.routes.ts',
    find: 'SET active = ?, category = COALESCE(?, category), activated_at',
    replace: 'SET active = ?, activated_at',
    test: 'src/tests/unit/ads-keyword-category.test.ts',
    why:
      '요청은 200 으로 성공하고 화면도 지정한 대로 보이는데 **저장만 안 된다**. auto 키워드는 계속 ' +
      "`'자동'`(가장 느린 일반 축)으로 돌고, 대표가 중요하다고 지목한 키워드가 제일 늦게 돈다. " +
      '에러가 없어 아무도 모른다 — 이 레포의 "조용한 부재" 클래스.',
  },
  {
    name: '축 화이트리스트 검증 제거(오타가 존재하지 않는 축이 된다)',
    file: 'src/features/marketing/api/influencer-keyword-category.ts',
    find: 'if (raw && !isAssignableKeywordCategory(raw)) {',
    replace: 'if (false) {',
    test: 'src/tests/unit/ads-keyword-category.test.ts',
    why:
      "`'마케팅대행사 '`(뒤 공백) 같은 오타는 에러가 아니라 **아무 축에도 안 속하는 값**이 된다 → " +
      '그 키워드는 조용히 일반 축으로 떨어지는데 화면엔 지정한 대로 찍힌다. 400 으로 되돌려 줘야 ' +
      '사람이 그 자리에서 안다.',
  },
  {
    name: '은퇴 축 제외가 사라짐(켜도 안 도는 축에 배정)',
    file: 'src/features/marketing/api/influencer-keyword-category.ts',
    find: 'return ASSIGNABLE_KEYWORD_CATEGORIES.includes(v) && !retired.has(v)',
    replace: 'return ASSIGNABLE_KEYWORD_CATEGORIES.includes(v)',
    test: 'src/tests/unit/ads-keyword-category.test.ts',
    why:
      '`runAutoCollect` 는 `RETIRED_CATEGORIES` 축을 선택에서 뺀다. 은퇴 축으로 지정하면 **켜져 있는데 ' +
      '영원히 안 도는** 키워드가 되고, 목록에는 활성으로 보인다.',
  },
  {
    name: '축 목록을 SSOT 대신 하드코딩(축을 늘려도 지정 불가)',
    file: 'src/features/marketing/api/influencer-keyword-category.ts',
    find: '  ...FOCUS_CATEGORIES, ...PRIORITY_CATEGORIES,',
    replace: "  '맛집',",
    test: 'src/tests/unit/ads-keyword-category.test.ts',
    why:
      '목록이 두 벌이 되면 `PRIORITY_CATEGORIES` 에 축을 추가해도 어드민에서 **그 축으로 지정할 수 없다** ' +
      '— 한쪽만 늘어나는 전형적 드리프트(이 레포는 같은 클래스를 여러 번 겪었다).',
  },
  {
    name: '🗄️ 백업이 넓은 테이블을 한 번에 SELECT(D1 컬럼 한도 초과로 영구 정지)',
    file: 'src/worker/cron/d1-backup-chunked.ts',
    find: '    const COL_CHUNK = 60',
    replace: '    const COL_CHUNK = 9999',
    test: 'src/tests/unit/backup-wide-table.test.ts',
    why:
      'D1 은 결과셋 컬럼 한도(100)가 있고 products 는 그 한도까지 꽉 차 있다. 한 번에 읽으면 ' +
      '`too many columns in result set` 으로 **같은 자리에서 무한 재시도**한다 — 재시도가 실패를 ' +
      '보여 주긴 하지만 그 백업은 영원히 못 끝난다(= 백업이 없는 것과 같다). 2026-08-25 실측.',
  },
  {
    name: '🗄️ 나눠 읽은 컬럼을 안 합침(백업에 일부 컬럼이 통째로 빠진다)',
    file: 'src/worker/cron/d1-backup-chunked.ts',
    find: '            for (const m of more) Object.assign(byRid.get(Number(m.__rid)) ?? {}, m)',
    replace: '            void more',
    test: 'src/tests/unit/backup-wide-table.test.ts',
    why:
      '조각 파일도 생기고 매니페스트도 "완료"로 찍히는데 **행의 절반이 비어 있다.** ' +
      '복구를 시도하는 순간에야 안다 — 이 레포가 반복해 만난 "조용한 부재" 중 가장 비싼 종류.',
  },
  {
    name: '🔬 진단 tick 이 전역 키로 되돌아감(어느 트리거가 울렸는지 못 가린다)',
    file: 'src/worker/scheduled.ts',
    find: 'recordCronBeat(env, `__tick:${cron}`, true, 0, cron)',
    replace: "recordCronBeat(env, '__tick', true, 0, cron)",
    test: 'src/tests/unit/cron-tick-per-trigger.test.ts',
    why:
      '전역 키 하나면 같은 분에 여러 트리거가 울릴 때 **마지막 하나가 덮어쓴다.** 그러면 ' +
      '"안 울렸다"와 "울렸는데 덮였다"가 같아 보인다 — 2026-08-25 에 `*/15` 발화 여부와 ' +
      '08-24 `0 18` 누락 원인을 둘 다 이것 때문에 못 가렸다. 쓰기 비용은 같으니 되돌릴 이유가 없다.',
  },
  {
    name: '⏰ 일간 관용이 ×2 로 되돌아감(하루를 건너뛰어도 조용해진다)',
    // 🩸 2026-08-25: `staleToleranceMinutes` 가 cron-cadence.ts 로 이사했다 — 좌표도 같이.
    file: 'src/worker/utils/cron-cadence.ts',
    find: '  if (base >= 60 * 24) return base + Math.min(Math.floor(base / 4), 6 * 60)',
    replace: '  if (false) return 0',
    test: 'src/tests/unit/cron-stale-detection.test.ts',
    why:
      '×2 는 관용이 아니라 실명이다. 하루 1회 작업에 48.5시간을 주면 **한 회차를 통째로 건너뛰어도 ' +
      '정상**이다. 2026-08-24 에 `0 18` 블록 17개(정산 성숙·원장 정합 포함)가 그렇게 빠졌고 경보가 ' +
      '0이었다 — 사람이 하트비트를 손으로 세어서 알았다.',
  },
  {
    name: '⏰ ur-ads 관용 공식이 메인과 갈라짐',
    file: 'src/worker-ads/lane-cadence.ts',
    find: '  if (base >= 60 * 24) return base + Math.min(Math.floor(base / 4), 6 * 60)',
    replace: '  if (base >= 60 * 24) return base * 2 + 30',
    test: 'src/tests/unit/ads-lane-cadence.test.ts',
    why:
      'ur-ads 는 별도 워커라 공식을 **복제**한다. 갈라지면 같은 주기의 레인이 워커마다 다른 시점에 ' +
      '울린다(또는 한쪽만 조용하다). 동치성을 테스트로 못박은 이유가 이것이다.',
  },
  {
    name: '🌆 일간 레인 분리가 되돌아감(16개가 한 인보케이션으로)',
    file: 'src/worker/scheduled.ts',
    // 🩹 2026-08-31: 게이트가 `slotDue(...)` → `slotOpen(spec)`(정시 + 만회)로 바뀌었다.
    find: "  if (cron === '*/5 * * * *' && slotOpen({ minute: 10, hour: 18 })) {",
    replace: "  if (false) {",
    test: 'src/tests/unit/cron-heartbeat-dispatch.test.ts',
    why:
      '한 인보케이션에 16개를 몰면 서브리퀘스트 예산(무료 ~50)이 말라 뒤쪽이 **에러 없이 잘린다**. ' +
      '그리고 잘린 것과 정상이 구분되지 않는다 — 백업이 하루 7시간씩 굶은 것과 같은 가족이다.',
  },
  {
    name: '🌆 분리된 레인에 기록 안 하는 래퍼 주입(그룹 전체가 관측 밖)',
    file: 'src/worker/scheduled.ts',
    // 🩹 2026-08-31: money 레인이 `slotCron('0 18 * * *')` 를 받는다(만회 틱에서 '이미 돌았나'를
    //   판단하려면 자기 슬롯을 아는 래퍼여야 한다). 주입은 그대로 '기록 안 하는 래퍼'다.
    find: "runDailyLane('money', { env, ctx, run: slotCron('0 18 * * *'),",
    replace: "runDailyLane('money', { env, ctx, run: bareRun,",
    test: 'src/tests/unit/cron-heartbeat-dispatch.test.ts',
    why:
      '`run` 은 이름일 뿐이다. safeCron/slotCron 이 아닌 것을 넘기면 그 그룹 전체가 하트비트를 ' +
      '안 남기고, 안 남으면 침묵 판정 대상에서도 빠진다(부재는 침묵과 다르게 생겼다).',
  },
  {
    name: '💸 쇼핑 원장이 채널 요율을 안 본다(직접 입점도 5% 만)',
    file: 'src/worker/utils/order-ledger-credit.ts',
    find: '  const rate = channelRate !== undefined ? channelRate * 100 : Number(order.commission_rate) // 플랫폼 take %',
    replace: '  const rate = Number(order.commission_rate) // 플랫폼 take %',
    test: 'src/tests/unit/shopping-channel-rate.test.ts',
    why:
      '이용권은 10% 를 떼는데 쇼핑은 5% 만 떼면 **같은 매장이 상품 종류에 따라 갈린다.** ' +
      '화면·에러 어디에도 안 나타나고 원장 합계로만 드러난다.',
  },
  {
    name: '💸 채널별 요율 승격이 무효화된다(직접 입점도 5% 만 뗀다)',
    // ⚠️ 좌표는 **호출부**(ledger.ts)다 — 정책 함수는 ledger-commission-policy.ts 로 옮겼지만
    //   "그 함수를 실제로 부르는가"를 지키는 것이라 여기 남는다. 2026-08-25 추출 때 파일명을
    //   일괄 치환했다가 이 항목이 '낡은 지도'로 빨간불이 떴고, 그게 정확히 이 가드의 일이다.
    file: 'src/worker/utils/ledger.ts',
    find: '    platformRate = await channelPlatformRate(DB, params.merchant_id)',
    replace: '    platformRate = undefined',
    test: 'src/tests/unit/channel-platform-rate.test.ts',
    why:
      '대표 최종(2026-08-20) 직접 10% / 중개 5%. 이 줄이 없으면 실제 정산이 단일 요율로 돌아가 ' +
      '**직접 입점 매장에서 절반만 뗀다.** 화면·에러 어디에도 안 나타나고 원장 합계로만 드러난다 — ' +
      '실제로 이 규칙은 fee-resolver 에 두 달간 있었지만 그림자라 정산에 안 닿았다.',
  },
  {
    name: '💸 채널 미지정을 직접 입점으로 간주(모르는데 더 뗀다)',
    file: 'src/worker/utils/ledger-commission-policy.ts',
    find: "    if (channel !== 'direct' && channel !== 'brokered') return undefined  // 미지정 → 종전 경로",
    replace: "    if (channel === 'nope') return undefined",
    test: 'src/tests/unit/channel-platform-rate.test.ts',
    why:
      'fail-soft 방향이 뒤집힌다. **모르면** 종전 경로로 떨어져야 한다 — 잘못 10% 를 물리면 ' +
      '매장에서 더 뗀 것이고 되돌리기가 훨씬 비싸다(환급 + 신뢰). ' +
      '⚠️ 2026-08-27 재조준: 원래 앵커(`store_channel !== \'direct\'`)는 대행사도 undefined 로 보내던 ' +
      '옛 코드다. 그 줄이 사라지자 이 항목이 **낡은 지도**가 돼 CI 가 잡았다 — 검사기가 제 일을 했다.',
  },
  {
    name: '🏷️ 옛 이름 "링크샵" 이 사용자 화면으로 돌아온다',
    file: 'src/components/main/BottomNav.tsx',
    find: "label: t('nav.linkshop'",
    replace: "label: '링크샵' || t('nav.linkshop'",
    test: 'src/tests/unit/urshop-naming.test.ts',
    why:
      '이 레포는 같은 일괄 치환을 세 번 했고(식사권→공구권→이용권, 유통사→판매사, 링크샵→유어샵) ' +
      '매번 치환 직후엔 깨끗했다가 옛 이름이 슬금슬금 돌아왔다 — 새 문구를 쓰는 사람이 낡은 문서를 보고 쓴다.',
  },
  {
    name: '🏪 "내 가게 등록" 버튼이 다시 사업자 가입 폼으로 보낸다',
    file: 'src/pages/JoinChoicePage.tsx',
    // 🚪 2026-11-04 시안 B 로 다시 쓰면서 목록이 한 줄 객체가 됐다 — 앵커를 따라간다.
    find: "  { to: '/store/new', Icon: StoreIcon,",
    replace: "  { to: '/seller/register/supplier', Icon: StoreIcon,",
    test: 'src/tests/unit/urshop-naming.test.ts',
    why:
      '확정 순서는 **매장 등록이 선행**인데(StoreClaimPage 헤더), 문구는 "내 가게 등록"이면서 ' +
      '목적지가 사업자 가입 폼이면 등록하러 온 사장님이 사업자등록번호 화면에서 멈춘다. ' +
      '2026-08-26 실측으로 그런 진입점이 **14곳** 있었다 — 버튼은 눌리고 화면은 떠서 아무도 몰랐다.',
  },
  {
    name: '🏷️ 유어샵을 "새로 여는 것"처럼 다시 말한다',
    file: 'src/pages/user-profile/RoleCtaGrid.tsx',
    find: "t('roleCta.openShop', { defaultValue: '내 가게 이용권 팔기' })",
    replace: "t('roleCta.openShop', { defaultValue: '내 쇼핑몰 열기' })",
    test: 'src/tests/unit/urshop-naming.test.ts',
    why:
      '유어샵은 **가입 시점에 자동 생성**된다(KakaoAuthService.upsertUser). 새로 만드는 것은 매장이다. ' +
      '섞으면 이미 샵이 있는 사람에게 "만들기" 화면을 다시 들이밀게 된다 — 대표가 실제로 지적한 사고.',
  },
  {
    name: '🔎 검색결과 문구가 사람을 다시 신분으로 부른다',
    // 🗂️ 2026-11-01 표가 `consumer-surface-table.ts` 로 분리됐다(불변식 불변 — 대상 파일만 옮겨갔다).
    file: 'src/shared/seo/consumer-surface-table.ts',
    find: "    title: '동네 딜 소개하고 수익 받기',",
    replace: "    title: '크리에이터 모집',",
    test: 'src/tests/unit/urshop-naming.test.ts',
    why:
      '대표 확정 모델은 "사람을 인플루언서/대행사로 나누지 않고 행위 2개(담기·운영)로 말한다" 이고, ' +
      'SEO 표는 **검색결과에 그대로 노출**되는 자리다. 여기서 새면 우리가 안 쓰기로 한 말로 사람들이 우리를 찾는다.',
  },
  {
    name: '🌏 옛 이름이 라틴문자로 다시 돌아온다 (en/es/fr)',
    file: 'public/locales/en/translation.json',
    find: '"makeMine": "Make my own UrShop — earn by recommending"',
    replace: '"makeMine": "Make my own linkshop — earn by recommending"',
    test: 'src/tests/unit/urshop-naming.test.ts',
    why:
      '2026-08-26 실측: 한글 \'링크샵\' 만 지우고 "나머지는 번역돼 있으니 됐다" 로 넘긴 결과 ' +
      'en/es/fr 값에 linkshop 이 **25건** 살아 있었다. 옛 이름은 **언어를 바꿔서 돌아온다** — ' +
      'N1 이 한글만 보던 사각지대였다.',
  },
  {
    name: '🏪 "판매하세요" 가 비셀러를 다시 로그인 벽으로 보낸다',
    file: 'src/utils/seller-entry.ts',
    find: "  return hasSellerToken() ? '/seller' : '/partners'",
    replace: "  return '/seller'",
    test: 'src/tests/unit/urshop-naming.test.ts',
    why:
      '`/seller` 는 requireSeller 라 셀러 토큰이 없으면 `/seller/login` 으로 튕긴다. 입점에 관심을 ' +
      '보인 사장님이 안내가 아니라 문 닫힘을 만나는 것이고, 에러가 안 나서 아무도 모른다.',
  },
  {
    name: '☎️ 담당자 전화번호 없이 매장 등록이 통과된다',
    file: 'src/features/seller/api/seller-stores.routes.ts',
    find: '    if (!isManagerPhone(managerPhone)) {',
    replace: '    if (false && !isManagerPhone(managerPhone)) {',
    test: 'src/tests/unit/store-profile.test.ts',
    why:
      '선택 필드가 되면 아무도 안 넣는다. 그러면 승인 검토·사용 문의·정산 확인 때 남는 연락처가 ' +
      '카카오맵에서 긁어 온 매장 대표번호뿐이라, 매장 계정 뒤의 사람에게 닿을 방법이 사라진다.',
  },
  {
    name: '☎️ 담당자 개인 연락처가 소비자 상품 복사본으로 전파된다',
    file: 'src/worker/utils/store-profile.ts',
    find: '  if (phone) metaPatch.store_phone = phone',
    replace: '  if (phone) metaPatch.manager_phone = phone',
    test: 'src/tests/unit/store-profile.test.ts',
    why:
      '전파 모듈은 **소비자에게 보이는** 매장 복사본을 맞추는 장치다. 담당자 번호가 여기에 끼면 ' +
      '개인 휴대폰이 이용권 상세·지도·알림톡에 실린다 — 한 번 퍼지면 회수가 안 된다.',
  },
  // ── 📉 업체 DB 읽기 증폭 (2026-08-27) — 셋 다 되돌려도 **에러가 안 난다**. 한도만 조용히 다시 찬다.
  {
    name: '📉 보강 대상 인덱스의 정렬 키 순서가 어긋난다(플래너가 조용히 무시)',
    file: 'src/features/marketing/api/company-ddl-indexes.ts',
    find: 'active, id DESC) WHERE merged_into IS NULL`',
    replace: 'id DESC, active) WHERE merged_into IS NULL`',
    test: 'src/tests/unit/company-read-amplification.test.ts',
    why:
      '보강 대상 인덱스는 **정렬 키 순서가 쿼리의 ORDER BY 와 한 글자도 다르면** 플래너가 그냥 ' +
      '무시한다. 무시해도 결과는 똑같이 나오므로 아무도 모르고, 회당 70만 행 정렬이 돌아온다 ' +
      '(하루 7,400만 행). 그래서 가드가 문자열이 아니라 **EXPLAIN QUERY PLAN** 을 본다.',
  },
  {
    name: '📉 재분류 선검사를 부르기만 하고 조기 반환을 뺀다',
    file: 'src/features/marketing/api/reclassify-priority.ts',
    find: '  if (!await hasReclassifyWork(DB, rulesVersion)) return { rows: [], cursor }',
    replace: '  await hasReclassifyWork(DB, rulesVersion)',
    test: 'src/tests/unit/company-read-amplification.test.ts',
    why:
      '선검사를 부르기만 하고 **조기 반환을 빼면** 아무것도 안 아낀다 — 전수 스캔이 그대로 돈다. ' +
      '이 레포에서 이미 네 번 당한 모양(호출은 있는데 continue/return 이 없다)이라 분기 문장째로 잡는다.',
  },
  {
    name: '📉 잔여 COUNT 의 시각(remaining_at)이 스냅샷에서 빠진다',
    file: 'src/features/marketing/api/enrich-lane.ts',
    find: "      ...(typeof remainingAt === 'number' ? { remaining_at: remainingAt } : {}),",
    replace: '',
    test: 'src/tests/unit/company-read-amplification.test.ts',
    why:
      '잔여 COUNT 를 시간당 1회로 줄이는 장치의 **유일한 근거가 스냅샷의 `remaining_at`** 이다. ' +
      '이 줄이 빠지면 판정이 늘 "모른다"가 되어 매 회차 다시 세게 된다 — 수리가 조용히 무효화된다.',
  },
  {
    name: '⏳ 영입 커미션 유효기간이 사라져 무기한으로 돌아간다',
    file: 'src/worker/utils/influencer-store-intro-commission.ts',
    find: '    if (isStoreIntroExpired(sellerRow, await getStoreIntroMonths(DB))) return\n',
    replace: '    if (false) return\n',
    test: 'src/tests/unit/store-intro-commission.test.ts',
    why:
      '영입 커미션 2% 의 유효기간(1년, 2026-08-27 대표)은 **적립을 멈추는 쪽**이라, 검사가 죽으면 ' +
      '아무 에러 없이 무기한 지급으로 돌아간다 — 이 축은 원래 만료 검사가 없어 무기한이었고 ' +
      '(에이전시 1% 만 검사했다) 그 상태로 몇 달을 지났다. 실패가 아니라 침묵으로 되돌아가는 종류다.',
  },
  {
    name: '⏳ 만료 기산점이 백필의 COALESCE 순서와 갈린다',
    file: 'src/worker/utils/influencer-store-intro-commission.ts',
    find: '  const anchorStr = row.introduced_at || row.created_at',
    replace: '  const anchorStr = row.created_at',
    test: 'src/tests/unit/store-intro-commission.test.ts',
    why:
      '기준 시각 우선순위(introduced_at → created_at)는 repair-schema 백필의 COALESCE 와 짝이다. ' +
      '한쪽만 바뀌면 같은 매장의 만료일이 코드와 데이터에서 갈린다.',
  },
  {
    name: '💸 매장에 보여 주는 수수료가 결제 함수를 안 거친다',
    file: 'src/worker/utils/effective-platform-fee.ts',
    find: '    getSellerCommissionRate(DB, sellerId).catch(() => NaN),',
    replace: '    Promise.resolve(NaN),',
    test: 'src/tests/unit/fee-display-truth.test.ts',
    why:
      '표시 요율과 청구 요율이 갈리면 **매장이 실수령을 잘못 계산한다.** 실제로 갈려 있었다 — 등록에서 ' +
      '직접(10%)을 고른 매장에 10% 를 뗀 실수령을 보여 줬는데 결제는 5% 만 뗐다(더 받는 쪽이라 신고가 ' +
      '안 들어와 아무도 몰랐다). 두 파일이 "SSOT 라 갈릴 수 없다"고 주석으로 단언한 채였다.',
  },
  {
    name: '💸 게이트가 꺼져 있어도 채널 요율을 청구율로 쓴다',
    file: 'src/worker/utils/effective-platform-fee.ts',
    find: '  const chargedPct = active\n',
    replace: '  const chargedPct = true\n',
    test: 'src/tests/unit/fee-display-truth.test.ts',
    why:
      '`fee_channel_rates_enabled` 는 지금 꺼져 있다. 이 게이트를 무시하면 화면이 다시 설계값(10%)을 ' +
      '오늘의 청구액인 양 보여 준다 — 원래 사고와 정확히 같은 그림으로 되돌아간다.',
  },
  {
    name: '🖼️ 유어샵 카드 갤러리가 서버에서 안 잘려 원본 전량이 나간다',
    file: 'src/features/group-buy/api/card-gallery.ts',
    find: '    return { ...(r as object), images: sliceCardGallery(row.images, row.image_url) } as T',
    replace: '    return r',
    test: 'src/tests/unit/urshop-gallery-cap.test.ts',
    why:
      '카드 50장 × 갤러리 전량이면 첫 화면 응답이 몇 배가 된다(2026-08-19 잠금 항목의 트래픽 보호). ' +
      '자르기를 빼도 화면은 똑같이 보이고 **응답 크기만 조용히 커진다** — 대표에겐 "좀 느리다"로만 보인다. ' +
      '⚠️ 이 주입이 처음엔 **초록이었다**: 자르는 함수가 Repository 안의 비-export 지역 함수라 ' +
      '가드가 배선(호출 4곳)만 볼 수 있었다. 그래서 함수를 SSOT 로 끌어올려 동작을 테스트하게 고쳤다.',
  },
  {
    name: '🧹 주석 제거가 옛 정규식판으로 되돌아간다(라인 주석 속 `/*` 지뢰)',
    file: 'src/tests/helpers/source-text.ts',
    find: 'export function stripComments(text: string): string {',
    replace: 'export function stripComments(text: string): string {\n  return text.replace(/\\/\\*[\\s\\S]*?\\*\\//g, \' \').replace(/^\\s*\\/\\/.*$/gm, \'\')\n  // eslint-disable-next-line no-unreachable',
    test: 'src/tests/unit/strip-comments-scanner.test.ts',
    why:
      '정규식판은 **라인 주석 안의 `/*`** 를 블록 주석 시작으로 읽어 그 뒤 수천 자를 통째로 삼킨다. ' +
      '이 레포에서 실측 4곳(코드 문자열이 사라져 부정 단언이 늘 통과)이 있었고, 이 파일 주석이 ' +
      '"아무도 안 밟는 지뢰"라고 적어 둔 그 지뢰를 실제로 밟았다. 삼켜도 예외가 없어 **가드가 조용히 헛돈다.**',
  },
  // ── 🧱 유어애즈↔유어딜 경계 (2026-08-27 대표 지시). 셋 다 되돌려도 **에러가 안 난다** —
  //    유어딜이 인질이 되는 구조가 조용히 돌아올 뿐이다.
  {
    name: '🧱 유어애즈가 유어딜 업무 테이블에 쓰는 것을 허용한다',
    file: 'scripts/check-ads-urdeal-isolation.mjs',
    find: "  'orders', 'order_items', 'products', 'sellers', 'users', 'payments', 'carts', 'cart_items',",
    replace: "  'carts', 'cart_items',",
    test: 'src/tests/unit/ads-urdeal-isolation.test.ts',
    why:
      '이 목록이 곧 R1 이다. 여기서 orders·products·sellers·users·payments 를 빼면 유어애즈가 ' +
      '유어딜의 주문·상품·회원을 고쳐도 가드가 초록불이다 — quota 가 아니라 **데이터 사고**가 되는 축이다.',
  },
  {
    name: '🧱 유어딜 DB 에 유어애즈 테이블이 느는 것을 허용한다',
    file: 'scripts/check-ads-urdeal-isolation.mjs',
    find: "    if (m[1] === 'platform_settings' || allowed.has(m[1]) || exempt(src, m.index)) continue",
    replace: '    continue',
    test: 'src/tests/unit/ads-urdeal-isolation.test.ts',
    why:
      'R2 는 래칫이다 — 조건을 무조건 continue 로 만들면 새 유어애즈 테이블이 유어딜 DB 로 ' +
      '들어와도 아무 말이 없다. 494MB/99% 사고가 정확히 그렇게 자랐다.',
  },
  {
    name: '🧱 유어애즈 작업이 유어딜 워커 cron 에 붙는 것을 허용한다',
    file: 'scripts/check-ads-urdeal-isolation.mjs',
    find: '  if (knownLanes.has(lane)) continue',
    replace: '  continue',
    test: 'src/tests/unit/ads-urdeal-isolation.test.ts',
    why:
      'R3 이 죽으면 유어애즈 작업이 유어딜 워커의 CPU·서브리퀘스트를 먹어도 신호가 없다. ' +
      '이 레포는 CPU 한도로 레인이 죽은 적이 여러 번 있고, 그때 죽는 것은 무거운 쪽이 아니라 **뒤에 선 쪽**이다.',
  },
  {
    name: '💸 대행사 매장이 다시 종전 요율(10%)을 낸다',
    file: 'src/worker/utils/ledger-commission-policy.ts',
    find: "    if (channel !== 'direct' && channel !== 'brokered') return undefined  // 미지정 → 종전 경로",
    replace: "    if (channel !== 'direct') return undefined  // 미지정 → 종전 경로",
    test: 'src/tests/unit/channel-fee-precedence.test.ts',
    why:
      '대행사를 undefined 로 돌리면 "종전 경로가 마침 5% 다" 라는 전제에 다시 기대게 된다. ' +
      '그 전제는 라이브에서 이미 깨져 있었다 — 활성 매장 7곳 전부 sellers.commission_rate = 10 이라 ' +
      '대행사 매장이 두 배를 내고 있었다(대표 확정 모델은 5%). 매장이 손해 보는 방향이라 더 나쁘다.',
  },
  {
    name: '💸 채널이 매장별 요율보다 아래로 내려간다 (cron 이 덮어쓰는 자리)',
    // 2026-08-27: helpers.ts 에서 seller-commission-rate.ts 로 분리(파일 크기 래칫). `--map-only` 가 잡았다.
    file: 'src/features/group-buy/api/seller-commission-rate.ts',
    find: '    const byChannel = await channelPlatformRate(DB, sellerId)\n    if (byChannel !== undefined) return byChannel',
    replace: '    await channelPlatformRate(DB, sellerId)',
    test: 'src/tests/unit/channel-fee-precedence.test.ts',
    why:
      '`sellers.commission_rate` 는 쓰는 주체가 셋이다(어드민·tier cron·과거 잔재). 채널을 그 아래에 두면 ' +
      '**cron 이 돌 때마다 채널 요율이 조용히 지워진다** — 에러도 로그도 없다. 호출만 남기고 반환을 빼는 ' +
      '모양(이 레포가 네 번 당한 "부르기는 하는데 안 쓴다")까지 같이 잡는다.',
  },
  {
    name: '🏪 어드민 채널 지정이 어드민 라우터에서 빠진다',
    file: 'src/worker/index.ts',
    find: "adminApp.route('/', adminStoreChannelRoutes);",
    replace: '',
    test: 'src/tests/unit/admin-store-channel.test.ts',
    why:
      '파일만 있고 마운트가 없으면 **조용히 없는 기능**이다(빌드는 통과한다). 채널을 넣을 길이 없으면 ' +
      '요율 모델이 적용될 수 없다 — 실제로 활성 매장 7곳 중 6곳이 그래서 미기록이었다.',
  },
  // ── ☎️ 카카오 스윕 재작성 (2026-08-30) — 이 파일은 이미 두 번 고쳐졌고 두 번 다 **조용히 굶는**
  //    모양이었다. 세 번째 수리도 되돌리면 에러가 아니라 굶음으로 돌아간다.
  {
    name: '☎️ 인터리브의 동률 판정이 사라져 소스 순서가 순위를 정한다',
    file: 'src/features/marketing/api/kakao-sweep-query.ts',
    find: '      const an = a.tier == null ? 1 : 0, bn = b.tier == null ? 1 : 0',
    replace: '      const an = 0, bn = 0',
    test: 'src/tests/unit/kakao-sweep-order.test.ts',
    why:
      '같은 등수 안의 순서를 tier→id 로 두는 것이 인터리브의 절반이다. 빼면 배열에 먼저 담긴 ' +
      '소스가 늘 앞자리를 가져가고, 대상이 많은 소스가 다시 앞을 막는다(①②에서 고친 그 기아).',
  },
  {
    name: '☎️ 소스 목록 캐시가 안 늙는다(새 수집기의 소스가 영원히 안 보인다)',
    file: 'src/features/marketing/api/kakao-sweep-query.ts',
    find: '  const age = nowMs - cached.at\n  return age < 0 || age >= SWEEP_SOURCES_TTL_MS',
    replace: '  return false',
    test: 'src/tests/unit/kakao-sweep-order.test.ts',
    why:
      '캐시가 영원히 신선하면 DISTINCT 가 다시는 안 돌고, 새 수집기가 만든 소스는 목록에 들어올 ' +
      '길이 없다 — 이 파일이 두 번 고친 기아와 **같은 모양**이고 역시 에러가 안 난다.',
  },
  {
    name: '☎️ 스윕이 캐시를 무시하고 매 회차 35.5만 행을 다시 센다',
    file: 'src/features/marketing/api/kakao-sweep-lane.ts',
    find: '  if (refreshSources) {',
    replace: '  if (true) {',
    test: 'src/tests/unit/kakao-sweep-order.test.ts',
    why:
      '결과가 똑같이 나오므로 아무도 모른다. 회당 35.5만 행(하루 852만)이 조용히 돌아오고, ' +
      '그만큼 예산이 크롤 몫에서 빠진다 — 화면에는 "정상"으로 보인다.',
  },
  {
    name: '☎️ 캐시 시각을 저장하지 않는다(TTL 판정 자체가 불가능해진다)',
    file: 'src/features/marketing/api/kakao-sweep-lane.ts',
    find: '    sources, sources_at: sourcesAt,',
    replace: '    sources,',
    test: 'src/tests/unit/kakao-sweep-order.test.ts',
    why:
      '목록만 저장하면 다음 회차의 parse 가 매번 실패해 **캐시가 없는 것과 같아지거나**, 반대로 ' +
      '판정을 느슨히 고치면 안 늙는 캐시가 된다. 시각은 캐시의 절반이다.',
  },
  {
    name: '☎️ 대상 소스 목록을 코드에 박는다(새 수집기의 소스가 영원히 굶는다)',
    file: 'src/features/marketing/api/kakao-sweep-query.ts',
    find: '  `SELECT DISTINCT source FROM ad_company_leads WHERE ${KAKAO_SWEEP_WHERE}`',
    replace: "  `SELECT 'commerce' AS source`",
    test: 'src/tests/unit/kakao-sweep-order.test.ts',
    why:
      '소스 목록을 고정하면 새 수집기가 소스를 하나 더 만들었을 때 그 소스는 **한 번도 안 뽑힌다** — ' +
      '에러 없이, 통계에도 안 잡히고. 이 파일이 두 번 고친 사고가 정확히 그 모양이었다.',
  },
  {
    name: '🔔 완료 감지 폴링이 다시 무거운 /stats 로 간다(버튼 한 번 1.19억 행)',
    file: 'src/pages/admin/AdminPartnerPoolPage.tsx',
    find: '        const d = await fetchRunStatus(u => api.get(u))',
    replace: '        const d = await loadStats()',
    test: 'src/tests/unit/partner-pool-run-status.test.ts',
    why:
      '화면 동작은 완전히 같다 — 완료 토스트도 똑같이 뜬다. 다만 5초마다 전수 집계 8번을 돌아 ' +
      '버튼 한 번에 1.19억 행(D1 무료 한도의 24배)을 읽는다. 어디에도 에러가 안 난다.',
  },
  {
    name: '🔔 폴링 응답에서 레인 하나가 빠진다(그 버튼만 조용히 감지 실패)',
    file: 'src/features/marketing/api/partner-pool-run-status.ts',
    find: "  { key: 'ads_mxsweep_stats', field: 'mx', wrap: true },",
    replace: '',
    test: 'src/tests/unit/partner-pool-run-status.test.ts',
    why:
      '한 레인의 상태가 응답에서 빠지면 그 버튼만 완료를 못 알아채고 "아직 진행 중"으로 끝난다. ' +
      '작업은 실제로 성공했는데 화면만 모르는 상태라, 관리자가 같은 작업을 다시 누르게 된다.',
  },
  {
    name: '🔔 폴링 서버가 키마다 왕복한다(분리한 이득이 사라진다)',
    file: 'src/features/marketing/api/partner-pool-run-status.ts',
    find: "    `SELECT key, value FROM platform_settings WHERE key IN (${keys.map(() => '?').join(',')})`,",
    replace: "    'SELECT key, value FROM platform_settings',",
    test: 'src/tests/unit/partner-pool-run-status.test.ts',
    why:
      '같은 값을 돌려주지만 platform_settings 를 통째로 읽는다. 폴링이 5초마다 도는 경로라 ' +
      '"조금 더 읽는" 정도가 아니라 다시 곱셈이 된다 — 그리고 결과가 맞아서 아무도 모른다.',
  },
  {
    name: '🧊 큐브가 needs_review 를 차원에서 유도한다(빈 문자열까지 세어 숫자가 틀어진다)',
    file: 'src/features/marketing/api/company-stats-cube.ts',
    find: "    SUM(CASE WHEN lead_type IS NULL OR lead_type = 'unknown' THEN 1 ELSE 0 END) AS needs_review,",
    replace: '',
    test: 'src/tests/unit/company-stats-cube.test.ts',
    why:
      '축 `lt` 는 빈 문자열도 unknown 으로 접지만 예전 needs_review 는 그걸 안 셌다. 유도로 바꾸면 ' +
      '화면의 "분류 확인" 숫자가 조용히 커진다 — 실제로 이 구현에서 그렇게 틀렸고 유닛이 잡았다.',
  },
  {
    name: '🧊 큐브 소스 집계가 병합행을 센다(보유율이 부풀어 잘못된 결론)',
    file: 'src/features/marketing/api/company-stats-cube.ts',
    find: '    if (num(r.live)) {\n      const cur = src.get(r.src)',
    replace: '    if (true) {\n      const cur = src.get(r.src)',
    test: 'src/tests/unit/company-source-contact-rate.test.ts',
    why:
      '예전 SQL 의 `WHERE merged_into IS NULL` 이 접기로 옮겨졌다. 빠지면 중복(병합된) 행이 다시 ' +
      '세어져 수집원별 연락처 보유율이 부풀고, 그 표로 수집 전략을 정한다.',
  },
  {
    name: '🧊 큐브 상한 20 이 사라진다(화면 표가 무한정 길어진다)',
    file: 'src/features/marketing/api/company-stats-cube.ts',
    find: '  const bySource = [...src.values()].sort((a, b) => b.n - a.n).slice(0, 20)',
    replace: '  const bySource = [...src.values()].sort((a, b) => b.n - a.n)',
    test: 'src/tests/unit/company-source-contact-rate.test.ts',
    why:
      '예전 SQL 의 LIMIT 20 이 접기로 옮겨졌다. 빠져도 숫자는 맞아서 아무도 모르지만 응답이 커지고 ' +
      '화면 표가 예전과 달라진다(같은 클래스의 조용한 회귀).',
  },
  {
    name: '📉 파트너 풀 통계가 캐시를 건너뛴다(화면 한 번에 331만 행 복귀)',
    // 📍 2026-08-31 앵커 이동: 캐시 호출이 라우트에서 `company-stats-serve.ts` 로 빠지면서
    //    옛 앵커가 "낡은 지도"가 됐다(CI 가 잡았다). 지키는 것은 같다 — 캐시를 건너뛰면 빨간불.
    file: 'src/features/marketing/api/company-stats-serve.ts',
    find: 'await getCompanyStatsCached<Stats>(DB, fresh, () => companyStats(DB), bg)',
    replace: '{ stats: await companyStats(DB), at: Date.now() }',
    test: 'src/tests/unit/company-stats-cache.test.ts',
    why:
      '화면은 똑같이 동작하고 숫자도 맞다 — 다만 조회 1회가 331만 행이고, 레인 실행 뒤 5초마다 ' +
      '36번 폴링하므로 버튼 한 번이 1.19억 행이 된다(D1 무료 한도의 24배). 에러가 안 난다.',
  },
  {
    name: '📅 오늘 유입을 캐시에서 꺼내 쓴다(수집이 도는데 멈춘 것처럼 보인다)',
    file: 'src/features/marketing/api/company-stats-serve.ts',
    find: '  const today = await todayInflow(DB)',
    replace: '  const today = null as Awaited<ReturnType<typeof todayInflow>>',
    test: 'src/tests/unit/company-stats-serve.test.ts',
    why:
      '분포 표는 1시간 낡아도 되지만 오늘 유입은 아니다 — 대표가 "수집이 살아 있나"를 보는 숫자다. ' +
      '낡으면 멀쩡히 도는 레인이 멈춘 것처럼 보이고, 그건 성능 문제가 아니라 오보다.',
  },
  {
    name: '📅 오늘 집계가 범위 조건을 잃는다(다시 전수 스캔)',
    file: 'src/features/marketing/api/company-breakdown.ts',
    find: "   WHERE merged_into IS NULL AND collected_at >= datetime('now','-1 days')",
    replace: '   WHERE merged_into IS NULL',
    test: 'src/tests/unit/company-stats-serve.test.ts',
    why:
      '숫자는 똑같이 나온다(뒤의 DATE 비교가 거른다). 그런데 인덱스 범위를 못 써서 매 요청이 ' +
      '7,234행에서 46만행이 된다 — 결과가 맞아서 아무도 모르고, 매 요청이라 금방 쌓인다.',
  },
  {
    name: '🧹 자가-치유 부분 인덱스의 조건이 UPDATE 와 어긋난다(있는데 아무도 안 쓴다)',
    file: 'src/features/marketing/api/company-ddl-indexes.ts',
    find: "ON ad_company_leads(id) WHERE address IN ('N/A','n/a','N.A.','-','--','없음','미상','null')",
    replace: "ON ad_company_leads(id) WHERE address IN ('N/A','n/a')",
    test: 'src/tests/unit/company-read-amplification.test.ts',
    why:
      '부분 인덱스는 조건이 쿼리의 WHERE 와 맞아떨어질 때만 쓰인다. 목록이 하나만 달라도 인덱스는 ' +
      '만들어지고 저장 공간만 먹은 채 UPDATE 는 다시 회당 40만 행을 훑는다 — 에러가 없다.',
  },
  {
    name: '🧹 마스킹 이메일 정리가 다시 전수 스캔이 된다(하루 969만 행)',
    file: 'src/features/marketing/api/company-ddl-indexes.ts',
    find: "  `CREATE INDEX IF NOT EXISTS idx_company_leads_masked_email\n     ON ad_company_leads(id) WHERE email LIKE '%*%'`,\n",
    replace: '',
    test: 'src/tests/unit/company-read-amplification.test.ts',
    why:
      '고칠 게 없어도 매 회차 테이블을 통째로 훑는다. 결과는 똑같아서 아무도 모르고, ' +
      'D1 한도만 조용히 다시 찬다 — 이 레포가 반복해 만난 "실패가 아니라 조용한 부재".',
  },
  {
    name: '🧱 설정 표 생성이 다시 DDL 뒤로 간다(플래그가 안 남아 전수 마이그레이션 무한 반복)',
    file: 'src/features/marketing/api/ads-schema-guard.ts',
    find: "  await DB.prepare(SETTINGS_DDL).run().catch(() => null)\n  const row = await DB.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(key)",
    replace: "  const row = await DB.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(key)",
    test: 'src/tests/unit/ads-ddl-gate-persistence.test.ts',
    why:
      '표가 없는 DB 에서 그 사이의 플래그 조회가 전부 실패한다. 에러는 안 나고(전부 .catch) ' +
      '"1회만 도는" 전수 UPDATE/DELETE 가 매 부팅마다 다시 돈다 — 2026-09-02 에 그래서 D1 일일 한도가 탔다.',
  },
  {
    name: '🧱 기록이 안 남아도 비싼 마이그레이션을 강행한다(사고 재현)',
    file: 'src/features/marketing/api/company-discovery.ts',
    find: '  if (!gateStuck) return spent',
    replace: '',
    test: 'src/tests/unit/ads-ddl-gate-persistence.test.ts',
    why:
      '기억할 수 없는 DB 에서 "이미 했다"를 영영 못 적으니 전수 UPDATE/DELETE 가 무한 반복된다. ' +
      '회당 409,697행 × 하루 200여 회 — 데이터는 멀쩡한데 계정이 읽기 한도로 마비된다.',
  },
  {
    name: '⏰ 하루 1회 레인에 시각 고정이 되돌아온다(창 밖이면 영영 안 돈다)',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: "    minIntervalHours: DAILY_INTERVAL_HOURS,   // 📅 하루 1회 — 시각은 안 고른다(위 블록 주석)\n    run: async (env) => {\n      if ((env as unknown as { ADS_FRANCHISE_ENABLED?: string }).ADS_FRANCHISE_ENABLED !== 'true') return { skipped: 'gate_off' }",
    replace: "    run: async (env) => {\n      if ((env as unknown as { ADS_FRANCHISE_ENABLED?: string }).ADS_FRANCHISE_ENABLED !== 'true') return { skipped: 'gate_off' }\n      if (new Date().getUTCHours() !== 22) return { skipped: 'off_hour' }",
    test: 'src/tests/unit/ads-lane-hour-pinning.test.ts',
    why:
      '2026-09-05 실사고: 읽기 예산 차단기가 하루 창을 00~02시 UTC 로 줄이자, 자기 시각이 그 밖에 ' +
      '박힌 레인 9개가 영영 안 돌게 됐다(하트비트 skipped: off_hour, 에러도 경보도 없음). ' +
      'B2B 신규 수집이 하루 4,800~7,200건에서 78건으로 무너졌다. 시각 고정은 표현부터 잘못이다.',
  },
  {
    name: '⏰ 하루 1회 간격이 조여진다(공공 API 일일 한도를 두 배로 태운다)',
    file: 'src/worker-ads/lane-adaptive-interval.ts',
    find: '  if (base >= DAILY_INTERVAL_HOURS) return base',
    replace: '  // (제거)',
    test: 'src/tests/unit/ads-lane-hour-pinning.test.ts',
    why:
      '하루 1회를 쓰는 레인은 공공 API(지방행정 인허가·나라장터·국민연금·공정위 가맹)에 붙어 있고 ' +
      '그 일일 한도를 우리가 모른다. 조이면 호출이 두 배가 되는데, 한도 초과는 빈 배열로 조용히 ' +
      '돌아와 화면 어디에도 안 뜬다 — 잘못 조인 것을 알아챌 방법이 없다.',
  },
  {
    name: '📏 레인 하트비트가 회차별 읽기·쓰기를 다시 버린다(출처를 추측으로 돌아감)',
    file: 'src/worker-ads/lane-alarm.ts',
    find: 'rr: this.meter.rr || 0, rw: this.meter.rw || 0,',
    replace: 'rr: 0, rw: 0,',
    test: 'src/tests/unit/ads-lane-meter-visibility.test.ts',
    why:
      '계측기는 원래부터 회차마다 돌았는데 공용 원장에 더하고 레인별 값은 버렸다. 그래서 "하루 ' +
      '쓰기 37만·읽기 2억이 어느 레인 것인가"에 아무도 답을 못 했고, 그 자리를 추측으로 메우다 ' +
      '두 번 틀렸다(#1333·#1348 — 둘 다 배포 후 감소 0). 상수를 박으면 그 상태로 되돌아간다.',
  },
  {
    name: '🪞 재분류가 안 바뀐 판정도 다시 쓴다(업체 DB 쓰기 폭주 복귀)',
    file: 'src/features/marketing/api/company-discovery.ts',
    find: '    if (!changed) {',
    replace: '    if (false) {',
    test: 'src/tests/unit/ads-reclassify-noop.test.ts',
    why:
      '이 랩은 규칙 버전이 오를 때마다 업체 41만 행을 다시 판정한다. 라이브 실측상 실제로 판정이 ' +
      '바뀌는 비율은 0.14%(reg_seen 28,777 / reg_changed 40) — 이 분기가 죽으면 99.86% 가 다시 ' +
      '아무것도 안 바뀐 재기록이 되고, 행마다 판정 5개 컬럼의 인덱스 다발까지 다시 쓴다.',
  },
  {
    name: '🪞 재분류가 재검사 도장을 안 찍는다(그 행이 영영 미검사로 되돌아온다)',
    file: 'src/features/marketing/api/company-discovery.ts',
    find: 'if (r.classified_v !== CLASSIFY_RULES_VERSION) stampOnly.push(r.id)',
    replace: '// (제거)',
    test: 'src/tests/unit/ads-reclassify-noop.test.ts',
    why:
      '쓰기를 아끼려고 판정 컬럼을 건너뛰면서 도장까지 안 찍으면, 그 행은 매 회차 다시 읽히고 ' +
      '영영 "미검사"로 남는다 — 쓰기를 아끼려다 읽기를 무한히 태우는 반대편 사고다.',
  },
  {
    name: '🪞 재검사 도장이 행당 UPDATE 로 풀린다(묶음 해제 = 절약 소멸)',
    file: 'src/features/marketing/api/company-discovery.ts',
    find: 'UPDATE ad_company_leads SET classified_v = ? WHERE id IN',
    replace: 'UPDATE ad_company_leads SET classified_v = ? WHERE id = ? AND id IN',
    test: 'src/tests/unit/ads-reclassify-noop.test.ts',
    why:
      '도장을 100건씩 한 문장으로 묶어야 절약이 남는다. 행당 UPDATE 로 풀면 아끼려던 쓰기가 ' +
      '고스란히 돌아온다(행 수는 같고 문장 수만 늘어난다).',
  },
  {
    name: '🪞 백필이 거른 목록 대신 전체를 다시 쓴다(no-op 재기록 복귀)',
    file: 'src/features/marketing/api/influencer-save.ts',
    find: 'DB.batch(changed.map',
    replace: 'DB.batch(existing.map',
    test: 'src/tests/unit/ads-backfill-noop.test.ts',
    why:
      '거르는 함수를 불러 놓고 결과를 안 쓰면 절약이 정확히 0 이다 — 호출은 남아 있어 코드만 보면 ' +
      '고쳐진 것처럼 보인다. 그러면 값이 안 바뀐 재조우마다 행+인덱스 13개를 다시 써서 하루 쓰기 예산을 ' +
      '태우고, 차단기가 8~12시간 만에 걸려 남은 시간의 발굴이 통째로 멈춘다.',
  },
  {
    name: '🪞 백필 조회 실패를 fail-closed 로 바꾼다(갱신이 조용히 멎는다)',
    file: 'src/features/marketing/api/influencer-save.ts',
    find: 'if (!res?.results) return existing',
    replace: 'if (!res?.results) return []',
    test: 'src/tests/unit/ads-backfill-noop.test.ts',
    why:
      '읽기가 실패했을 때 "모르니까 안 쓴다"로 기울면 구독자수·소개글이 영원히 수집 당시 값에 머문다 — ' +
      '2026-07-23(F-32)이 고쳤던 그 스테일 사고가 에러 없이 돌아온다. 이 자리의 모름은 갱신이어야 한다.',
  },
  {
    name: '🗓️ 월 몫 소진 시 0 을 돌려준다(차단기가 꺼져 무제한이 된다)',
    file: 'src/worker-ads/read-budget.ts',
    find: '  if (!(left > 0)) return MONTH_SPENT_FLOOR',
    replace: '  if (!(left > 0)) return 0',
    test: 'src/tests/unit/ads-monthly-write-budget.test.ts',
    why:
      '이 파일에서 0 은 "끔"(무제한)이다. 월 몫이 다 떨어졌을 때 0 을 돌려주면 차단기가 꺼져 ' +
      '정확히 정반대 — 가장 조여야 할 순간에 무제한이 된다. 에러도 경보도 없이 그 달 요금이 터진다.',
  },
  {
    name: '🗓️ 월 누적이 달 경계에서 리셋 안 된다(다음 달이 지난달 값에 눌린다)',
    file: 'src/worker-ads/read-budget.ts',
    find: '    writtenMonth: (sameMonth ? prev.writtenMonth || 0 : 0) + pos(rw),',
    replace: '    writtenMonth: (prev?.writtenMonth || 0) + pos(rw),',
    test: 'src/tests/unit/ads-monthly-write-budget.test.ts',
    why:
      '포함분은 UTC 월 경계에서 리셋된다. 누적이 안 끊기면 11월 1일이 10월 실적에 눌려 ' +
      '바닥값으로 시작하고, 그 상태로 한 달이 간다 — 수집이 40분의 1인데 에러는 0 이다.',
  },
  {
    name: '🕐 일중 페이싱이 사라진다(하루치를 반나절에 태우고 절벽처럼 멈춘다)',
    file: 'src/worker-ads/read-budget.ts',
    find: '    writeOver: writeBudgetOver(next, writeBudget, nowMs) || pacedWriteOver(next, writeBudget, nowMs),',
    replace: '    writeOver: writeBudgetOver(next, writeBudget, nowMs),',
    test: 'src/tests/unit/ads-monthly-write-budget.test.ts',
    why:
      '2026-09-07 실측: 12시간에 하루치를 소진하고 나머지 12시간 수집이 0 이었다. 총량은 같은데 ' +
      '절반이 죽은 시간이 되고, 그 사이 창 밖 레인이 통째로 죽는다(9/4 B2B 붕괴가 그 모양). ' +
      '페이싱이 빠져도 하루 총량은 그대로라 요금 지표로는 안 보인다.',
  },
  {
    name: '🚨 9월 쓰기 스로틀이 스스로 안 풀린다(10월에도 3만에 묶인다)',
    file: 'src/worker-ads/read-budget.ts',
    find: '  return nowMs < SEPT_2026_THROTTLE_UNTIL_MS ? SEPT_2026_WRITE_THROTTLE : DEFAULT_DAILY_WRITE_BUDGET',
    replace: '  return SEPT_2026_WRITE_THROTTLE',
    test: 'src/tests/unit/ads-sept-write-throttle.test.ts',
    why:
      '한시 조치는 스스로 풀려야 한다. 날짜 조건이 빠지면 10월에도 하루 3만에 묶이는데 ' +
      '에러가 안 나서 아무도 모른다 — 수집이 40분의 1로 줄어든 채 몇 주가 갈 수 있다. ' +
      '이 레포가 반복해 만난 "실패가 아니라 조용한 부재" 를 이 자리에서 만들지 않는다.',
  },
  {
    name: '🚨 9월 쓰기 스로틀이 env 를 덮어쓴다(대표가 되돌릴 수 없게 된다)',
    file: 'src/worker-ads/read-budget.ts',
    find: '  if (explicit) return resolveBudget(env, WRITE_BUDGET_ENV, DEFAULT_DAILY_WRITE_BUDGET)',
    replace: '  if (false) return resolveBudget(env, WRITE_BUDGET_ENV, DEFAULT_DAILY_WRITE_BUDGET)',
    test: 'src/tests/unit/ads-sept-write-throttle.test.ts',
    why:
      'env 를 명시하면 그 값이 이겨야 한다 — 그게 대표가 코드 배포 없이 되돌리는 유일한 손잡이다. ' +
      '코드가 env 를 덮으면 라이브에서 값을 바꿔도 아무 일이 안 일어나고, 화면엔 바꾼 값이 보여서 ' +
      '"반영됐다"고 오판하게 된다(2026-08-02 platform-settings 저장 UI 사고와 같은 모양).',
  },
  {
    name: '🗂️ 매장정보 재보강 큐 인덱스가 사라진다(20건 뽑으려고 38.7만 행)',
    file: 'src/features/marketing/api/company-ddl-indexes.ts',
    find: '`CREATE INDEX IF NOT EXISTS idx_company_leads_storeinfo_queue ON ad_company_leads(source, id)',
    replace: '`CREATE INDEX IF NOT EXISTS idx_company_leads_storeinfo_queue ON ad_company_leads(active, id)',
    test: 'src/tests/unit/company-read-amplification.test.ts',
    why:
      'source 가 선두 키가 아니면 등호 하나로 범위가 안 잡히고 정렬 키가 id 로 안 끝나 임시 B-트리가 ' +
      '되돌아온다. 2026-09-07 라이브: 이 큐가 20건을 뽑으려고 387,003행을 읽었고 2시간마다 돌아 ' +
      '하루 460만 행이었다 — 그 대가로 얻은 신규는 6일 연속 0. 결과는 똑같아서 눈에 안 보인다.',
  },
  {
    name: '🎯 링크인바이오 조회가 계획기에 맡겨진다(19만 행 전수 스캔 복귀)',
    file: 'src/features/marketing/api/influencer-bio-enrich.ts',
    find: "  const res = await pick(' INDEXED BY idx_ad_inf_leads_bio_links') || await pick('')",
    replace: "  const res = await pick('')",
    test: 'src/tests/unit/ads-bio-scan-index.test.ts',
    why:
      '부분 인덱스가 있어도 계획기는 idx_ad_inf_leads_bio 를 고른다 — bio_checked_at IS NULL 이 전체의 ' +
      '99.9%라 거르는 일을 못 하는데 통계가 없으니 모른다. 라이브 실측 193,898행 vs 2,573행(75배). ' +
      '2026-09-06 실사고: 큐가 고갈돼 결과가 0건이라 상태줄에 흔적이 없는 채, 샤드 4개 × 시간당 30회차가 ' +
      '시간당 2,330만 행을 읽고 아무 일도 안 했다. 그 읽기가 일일 예산을 태워 B2B 수집이 멈췄다.',
  },
  {
    name: '🎯 링크인바이오 WHERE 에서 부분 인덱스 조건이 빠진다(인덱스가 조용히 무효)',
    file: 'src/features/marketing/api/influencer-bio-enrich.ts',
    find: 'account_id = ? AND bio_checked_at IS NULL AND (email IS NULL OR instagram IS NULL)',
    replace: 'account_id = ? AND (email IS NULL OR instagram IS NULL)',
    test: 'src/tests/unit/ads-bio-scan-index.test.ts',
    why:
      '부분 인덱스는 WHERE 가 그 조건을 함의할 때만 쓰인다. 하나만 빠져도 SQLite 는 못 쓴다고 판단하는데 ' +
      '**결과는 똑같아서** 눈에 안 보인다 — 비용만 75배가 된다(2026-08-27 주석이 이미 경고한 함정).',
  },
  {
    name: '🪞 백필 조회가 platform 을 빼먹는다(회차마다 계정 전체를 훑는다)',
    file: 'src/features/marketing/api/influencer-save.ts',
    find: 'WHERE account_id = ? AND platform = ? AND channel_id IN',
    replace: 'WHERE account_id = ? AND channel_id IN',
    test: 'src/tests/unit/ads-backfill-noop.test.ts',
    why:
      '유니크 인덱스가 (account_id, platform, channel_id) 복합이라 platform 이 빠지면 그 인덱스를 못 타고 ' +
      '18.9만 행을 훑는다. 2026-09-05 실사고: collect 레인이 회차당 883만 행을 읽어 3시간 실측 2억의 39%를 ' +
      '혼자 썼고, 그 읽기가 일일 예산을 태워 레인 창을 3시간으로 좁혀 창 밖 B2B 레인이 통째로 죽었다. ' +
      '느려지는 것이 아니라 다른 서비스가 멈춘다 — 그리고 에러는 하나도 안 난다.',
  },
  {
    name: '🪞 백필 판정에서 소개글 규칙이 사라진다(재분류가 낡은 글로 판정)',
    file: 'src/features/marketing/api/influencer-backfill-diff.ts',
    find: "  if (inc.description !== '' && (cur.description ?? null) !== inc.description) return true",
    replace: '  // (제거)',
    test: 'src/tests/unit/ads-backfill-noop.test.ts',
    why:
      '이 순수함수는 backfillSql 의 SET 절 거울이라, 규칙 하나가 빠지면 그 컬럼만 조용히 갱신이 멎는다. ' +
      '소개글은 카테고리 재분류의 입력이므로 낡으면 분류 전체가 낡는다 — 화면에는 아무 에러도 안 뜬다.',
  },
  {
    name: '🔁 재측정 필터가 배선에서 빠진다(쓰기 2배 초과로 복귀 · 에러 0)',
    file: 'src/features/marketing/api/influencer-performance.ts',
    find: '  rows = dueForRemeasure(rows, env)',
    replace: '  rows = rows',
    test: 'src/tests/unit/ads-remeasure-window.test.ts',
    why:
      '모듈이 있어도 레인이 안 부르면 아무 일도 안 일어난다. 그러면 전체 18만 건을 1.2일마다 다시 재던 ' +
      '상태로 돌아가고, D1 쓴 행이 월 9,900만(포함분 5,000만의 198%)이 되어 월 $49 가 붙는다.',
  },
  {
    name: '🔁 재측정 SELECT 가 perf_checked_at 을 안 뽑는다(필터가 전부 통과 = 무효)',
    file: 'src/features/marketing/api/influencer-performance.ts',
    find: 'median_long_views, perf_checked_at FROM ad_influencer_leads',
    replace: 'median_long_views FROM ad_influencer_leads',
    test: 'src/tests/unit/ads-remeasure-window.test.ts',
    why:
      '스탬프를 안 뽑으면 필터가 받는 값이 전부 undefined 이고, fail-open 규약상 **전부 통과**한다. ' +
      '필터는 그대로 있는데 효과만 0 인 상태 — 이 레포가 반복해 만난 "지키는 척하는 가드" 그 모양이다.',
  },
  {
    name: '🔁 빈 env 를 0(끔)으로 읽는다(기능이 꺼진 채 배포)',
    file: 'src/features/marketing/api/influencer-remeasure-window.ts',
    find: "  if (raw0 === '') return REMEASURE_AFTER_DAYS",
    replace: "  if (false) return REMEASURE_AFTER_DAYS",
    test: 'src/tests/unit/ads-remeasure-window.test.ts',
    why:
      "`Number('')` 은 NaN 이 아니라 0 이고 0 은 이 정책에서 '끔'이다. env 를 안 걸면(정상 상태) " +
      '기능이 통째로 꺼진 채 배포된다 — 에러도 로그도 없다. 실제로 첫 구현이 이 상태였고 시험이 잡았다.',
  },
  {
    name: '📉 수집 회차 수가 승인값에서 조용히 내려간다(라이브 총량을 정하는 유일한 축)',
    file: 'src/worker-ads/lane-alarm-runners.ts',
    find: '  collect: {\n    runsPerHour: 3,',
    replace: '  collect: {\n    runsPerHour: 1,',
    test: 'src/tests/unit/ads-lane-alarm.test.ts',
    why:
      '알람이 모는 구성에서 발굴 총량을 실제로 정하는 값은 이것 하나다(체인 회차·폭 cap 은 각각 ' +
      '게이트와 서브리퀘스트 예산에 막혀 안 먹는 것으로 2026-09-02 실측). 조용히 1 로 돌아가면 ' +
      '발굴이 3분의 1이 되는데 에러가 없다.',
  },
  {
    name: '📉 회차 기본값이 조용히 되돌아간다(발굴량 3분의 1, 에러 0)',
    file: 'src/worker-ads/chain.routes.ts',
    find: "ADS_COLLECT_ROUNDS || '', 10) || 12))",
    replace: "ADS_COLLECT_ROUNDS || '', 10) || 4))",
    test: 'src/tests/unit/ads-collect-gates.test.ts',
    why:
      '이 값은 env 로도 덮이므로 코드 기본값이 되돌아가도 라이브는 한동안 멀쩡해 보인다. ' +
      '그러다 env 를 지우는 순간 하루 발굴이 1.2만 → 4천으로 떨어지는데 에러가 없어 아무도 모른다.',
  },
  {
    name: '📉 회차 폭이 승인값에서 조용히 내려간다(같은 클래스, 곱해지는 축)',
    file: 'src/features/marketing/api/influencer-round-width.ts',
    find: 'export const COLLECT_KEYWORDS_PER_ROUND = 14',
    replace: 'export const COLLECT_KEYWORDS_PER_ROUND = 9',
    test: 'src/tests/unit/ads-keyword-focus-split.test.ts',
    why:
      '폭 × 회차 = 하루 발굴량이다. 폭은 네이버 차단 리스크를 지고 대표가 매번 판단한 값이라, ' +
      '승인 없이 오르내리면 안 된다(내리는 쪽도 마찬가지 — 조용한 후퇴는 안 보인다).',
  },
  {
    name: '🚧 레인 진입 초크포인트가 사라진다(자기-체인이 차단기를 우회)',
    file: 'src/worker-ads/lane-gate.ts',
    find: "    const blocked = await laneEntryBlock(",
    replace: "    const blocked = ''; void laneEntryBlock; if (false) await (async () => (",
    test: 'src/tests/unit/ads-read-budget.test.ts',
    why:
      '2026-09-02 라이브 실측: 원장이 over=true 인데도 레인이 계속 돌았다(10:15 collect rr 85,130 · ' +
      'collect-neis rw 40,004 · 10:24 enrich rr 194,610). 레인을 띄우는 길이 셋인데 게이트가 둘에만 ' +
      '있었기 때문이다 — 자기-체인 SELF.fetch 는 부모 판단을 한 번도 안 거친다. 같은 구멍이 수동 정지 ' +
      '스위치에도 있어, 대표가 껐다고 믿는 동안에도 체인이 돈다.',
  },
  {
    name: '🚧 초크포인트가 원장을 늘 묻는다(면제·정지에서도 서브리퀘스트 낭비)',
    file: 'src/worker-ads/lane-pause.ts',
    find: '  if (pauseExempt(path)) return \'\'\n  if (lanesPaused(env)) return \'paused\'',
    replace: '  const forced = await budgetFn(env, \'x\')\n  if (pauseExempt(path)) return \'\'\n  if (lanesPaused(env)) return \'paused\'\n  void forced',
    test: 'src/tests/unit/ads-read-budget.test.ts',
    why:
      '원장 조회는 서브리퀘스트 1 이다. 면제 경로(관측)와 수동 정지에서까지 물으면 정지 중에도 ' +
      '예산을 계속 태우고, 관측 창이 원장 장애에 함께 죽는다.',
  },

  // ── 🧾 레인 귀속 + 폭주 레인만 자르기 (2026-09-15) ────────────────────────
  {
    name: '🚨 폭주 절대 임계가 사라진다(한 회차가 월 포함분을 먹어도 통과)',
    file: 'src/worker-ads/read-budget.ts',
    find: "  if (rw >= RUNAWAY_ROUND_WRITES) return 'abs'",
    replace: "  if (false) return 'abs'",
    test: 'src/tests/unit/ads-lane-attribution.test.ts',
    why:
      '9/2 폭주는 쿼리 하나가 10만~15만 행을 썼다(시간당 350만, 하루 4,554만 = 월 포함분의 89%). ' +
      '이 한 줄이 절대 임계다 — 빠지면 배수 규칙만 남는데, 기준선이 없는 첫 회차는 배수로 못 잡으므로 ' +
      '"부팅 직후 폭주"가 정확히 무방비가 된다(9/2 가 바로 그 모양이었다).',
  },
  {
    name: '🚨 기준선 없는 첫 회차를 폭주로 잡는다(새 레인이 태어나자마자 잘림)',
    file: 'src/worker-ads/read-budget.ts',
    find: "  if (!baseline || !(baseline > 0)) return ''",
    replace: "  if (!baseline || !(baseline > 0)) return 'rel'",
    test: 'src/tests/unit/ads-lane-attribution.test.ts',
    why:
      '반대 방향의 사고 — 차단기가 정상을 자르는 경우다. 0 에서 시작한 레인의 첫 일이 폭주로 잡히면 ' +
      '새 레인은 영영 못 돈다. 대표 지시가 "관리가 안 된다"였지 "더 막아라"가 아니었다.',
  },
  {
    name: '🚨 폭주 회차가 기준선을 올린다(차단기가 스스로를 무디게 만든다)',
    file: 'src/worker-ads/read-budget.ts',
    find: '      base: verdict',
    replace: '      base: false',
    test: 'src/tests/unit/ads-lane-attribution.test.ts',
    why:
      '폭주를 EMA 에 섞으면 그 레인의 평소치가 폭주 쪽으로 끌려가, 다음 폭주가 "평소와 비슷함"이 된다. ' +
      '차단기가 자기 눈을 가리는 형태 — 처음엔 잡고 두 번째부터 못 잡는다.',
  },
  {
    name: '🚨 날이 바뀌며 기준선까지 버린다(매일 아침 배수 규칙이 눈을 감는다)',
    file: 'src/worker-ads/read-budget.ts',
    find: '    if (v?.base && v.base > 0) out[k] = { r: 0, w: 0, n: 0, base: v.base }',
    replace: '    void k; void v',
    test: 'src/tests/unit/ads-lane-attribution.test.ts',
    why:
      '오늘 계수(r/w/n)와 `cut` 은 날마다 버려야 하지만 `base` 는 학습값이다. 함께 버리면 매일 UTC 자정 ' +
      '이후 모든 레인이 "기준선 없음"이 되어, 배수 규칙이 하루의 첫 회차마다 통째로 쉰다.',
  },
  {
    name: '🚨 폭주 판정을 이번 회차를 **섞은 뒤** 기준선으로 한다',
    file: 'src/worker-ads/read-budget.ts',
    find: "  const verdict: RunawayVerdict = laneKeyed ? runawayRound(rw, prev?.lanes?.[laneKeyed]?.base) : ''",
    replace: "  const verdict: RunawayVerdict = ''",
    test: 'src/tests/unit/ads-lane-attribution.test.ts',
    why:
      '판정이 사라지면 원장은 레인별로 정확히 세면서 아무도 안 자른다 — 9/2 이전 상태로 되돌아간다. ' +
      '(섞은 뒤 기준선으로 재는 변형도 같은 클래스다: 폭주가 자기 기준선을 올려 스스로를 정상으로 만든다.)',
  },
  {
    name: '🧾 원장 기본 응답이 레인 전체 표를 싣는다(레인 인보케이션마다 96줄)',
    file: 'src/worker-ads/read-budget.ts',
    find: '  const { lanes: _allLanes, ...totals } = next',
    replace: '  const totals = next',
    test: 'src/tests/unit/ads-lane-attribution.test.ts',
    why:
      '이 뷰는 **레인이 돌 때마다** 읽힌다. 전체 표를 기본으로 실으면 게이트가 매번 96줄을 받는다 — ' +
      '작성 중 실제로 밟은 버그이고, 시험이 잡았다. 전체 표는 `?full=1` 일 때만.',
  },
  {
    name: '🚧 HTTP 초크포인트가 `_beat` 를 안 넘긴다(잘린 레인이 매칭되지 않는다)',
    file: 'src/worker-ads/lane-gate.ts',
    find: '      readBeatParams(c.req.url)?.beat,',
    replace: '      undefined,',
    test: 'src/tests/unit/ads-lane-attribution.test.ts',
    why:
      '원장에 보고하는 이름은 `_beat` 인데 게이트가 경로에서 뽑으면 둘이 갈린다 — ' +
      '`/__ads/enrich-company-driver` 는 beat 이름이 `enrich-company` 다. 그러면 그 레인은 잘려도 ' +
      '게이트를 그냥 통과한다(잘린 줄 알고 있는데 계속 도는, 이 레포가 가장 자주 당한 모양).',
  },
  {
    name: '📻 하트비트에서 `top` 이 다시 앞으로 와 사건 신호를 밀어낸다',
    file: 'src/worker-ads/read-budget.ts',
    find: '    // \ud83d\udea8 "\ub204\uac00 \uc798\ub838\ub098" \u2014 \uc0ac\uac74\uc774\ubbc0\ub85c \uc6d4 \uc0c1\ud0dc\ubcf4\ub2e4 \uc55e. \ud3c9\uc2dc\uc5d4 \ube44\uc5b4 \uc788\uc5b4 \ud55c \uae00\uc790\ub3c4 \uc548 \uba39\ub294\ub2e4.',
    replace: '    ...(top ? { top } : {}),',
    test: 'src/tests/unit/ads-lane-attribution.test.ts',
    why:
      '2026-09-16 라이브에서 실제로 터진 모양 그대로다. `summarizeResult` 는 160자에서 **자르는 게 아니라 ' +
      '루프를 멈춘다** — `top`(레인 이름 3개 = 70자+)이 앞에 있으면 뒤의 `cut`\u00b7`wmonth`\u00b7`mleft`\u00b7`dleft` 가 ' +
      '한 글자도 안 실린다. `cut` 이 밀려나는 것이 특히 나쁘다: 폭주 레인을 잘라 놓고 **운영자가 그 사실을 ' +
      '못 본다**(차단기를 만들고 발화를 안 보이게 한 셈). 전날 시험은 `budgetBeatFields` 의 반환 키만 봐서 ' +
      '전부 초록이었다 — 죽은 것은 그 다음 단계였다.',
  },
  {
    name: '📻 하트비트 top 레인 수 상한이 풀린다(다시 앞자리를 먹는다)',
    file: 'src/worker-ads/read-budget.ts',
    find: 'export const BEAT_TOP_LANES = 2',
    replace: 'export const BEAT_TOP_LANES = 5',
    test: 'src/tests/unit/ads-lane-attribution.test.ts',
    why:
      '맨 뒤로 옮겨도 길이를 안 묶으면 레인 이름이 길어질 때 다시 앞자리를 위협한다. 실측상 3개가 70자였다.',
  },
  {
    name: '🧾 원장이 잘린 레인 목록을 안 돌려준다(게이트가 볼 게 없다)',
    file: 'src/worker-ads/read-budget.ts',
    find: '    cutLanes: cutLaneNames(next, nowMs),',
    replace: '    cutLanes: [],',
    test: 'src/tests/unit/ads-lane-attribution.test.ts',
    why:
      '원장은 자르고 응답엔 안 싣는 형태 — 판정은 도는데 아무 효과가 없다. 실패가 아니라 부재라 ' +
      '배포는 초록이고 폭주 레인만 조용히 계속 돈다.',
  },
  {
    name: '✍️ 쓰기 예산이 게이트에서 빠진다(요금을 터뜨린 축이 다시 무방비)',
    file: 'src/worker-ads/index.ts',
    find: 'const paused = lanesPaused(env) || budgetBlocked(budget)',
    replace: 'const paused = lanesPaused(env) || budget.over',
    test: 'src/tests/unit/ads-read-budget.test.ts',
    why:
      '읽기 축만 보면 2026-09-02 와 같은 폭주(시간당 300만 쓰기, 월 $427)를 못 막는다. ' +
      '포함분 비율이 읽기 250억 : 쓰기 5,000만 = 500배라, 쓰기가 먼저 요금이 된다.',
  },
  {
    name: '🏆 인기 점수가 정규화를 잃는다(결제 하나가 혼자 결정)',
    file: 'src/features/sections/api/section-rules.ts',
    find: '* 1.0 / MAX(mx.ms, 1))',
    replace: ')',
    test: 'src/tests/unit/popular-score-2026-09-03.test.ts',
    why:
      '라이브 실측 결제 최대 259 vs 리뷰 최대 34 — 생값을 더하면 결제가 사실상 혼자 순서를 정해 ' +
      '종전(sold_count DESC)과 같아진다. 리뷰·클릭을 넣은 의미가 사라진다.',
  },
  {
    name: '👁️ 조회수 비콘이 세션 가드를 잃는다(새로고침이 순위를 흔든다)',
    file: 'src/hooks/useProductViewBeacon.ts',
    find: 'if (sessionStorage.getItem(key)) return',
    replace: 'if (false) return',
    test: 'src/tests/unit/popular-score-2026-09-03.test.ts',
    why:
      '클릭은 홈 인기순의 신호다. 세션당 1회 가드가 없으면 한 사람의 새로고침이 그 상품을 ' +
      '홈 상단으로 밀어 올린다 — 그리고 조회마다 D1 쓰기가 늘어 쓰기 예산도 먹는다.',
  },
  {
    name: '🧱 유어샵 핀 목록이 도매 원본 제외를 잃는다(카드는 뜨는데 클릭하면 404)',
    file: 'src/worker/routes/curator.routes.ts',
    // 2026-12-14 재조준: 그 사이에 택배 제외 줄이 들어와 앵커를 그 줄까지 늘렸다(지키는 것은 그대로).
    find: "AND ${consumerVisibleProductSql('p')}\n           AND ${notShippingProductSql('p')} -- 🚧 2026-12-14 대표",
    replace: "AND 1=1\n           AND ${notShippingProductSql('p')} -- 🚧 2026-12-14 대표",
    test: 'src/tests/unit/qa-round1-fixes-2026-09-03.test.ts',
    why:
      '2026-09-03 QA 실측: /u/jongmun 의 핀이 도매 원본(id 6)이라 소비자 API 어디에도 없는데 ' +
      '카드는 이름·가격·별점까지 그려졌다(핀 행이 products 를 JOIN 하니까). 클릭하면 404. ' +
      '같은 파일의 픽커 쿼리엔 이 조건이 있고 표시 쿼리엔 없던 것이 사고의 모양이다.',
  },
  {
    name: '🚦 /vouchers/:id 가 카드 결제 상품을 딜 결제 화면으로 그린다',
    file: 'src/pages/VoucherDetailPage.tsx',
    find: "if (flow !== 'voucher_deal') {",
    replace: 'if (false) {',
    test: 'src/tests/unit/qa-round1-fixes-2026-09-03.test.ts',
    why:
      '2026-09-03 QA 실측: 카드로 사는 숙박 이용권(2887)이 이 URL 에선 "209,000 딜 · 딜로 교환하기 · ' +
      '환불 불가" 로 떴다 — 결제 수단과 가격 단위가 통째로 틀린 화면이다. 반대 방향(ProductDetailPage)은 ' +
      '이미 막혀 있었다.',
  },
  {
    name: '✍️ 쓰기 예산이 본진 몫을 안 뺀 값으로 돌아간다(계정 합계가 포함분에 붙는다)',
    file: 'src/worker-ads/read-budget.ts',
    find: 'export const DEFAULT_DAILY_WRITE_BUDGET = 1_200_000',
    replace: 'export const DEFAULT_DAILY_WRITE_BUDGET = 1_500_000',
    test: 'src/tests/unit/ads-read-budget.test.ts',
    why:
      '포함분은 계정 단위인데 150만은 유어애즈만 보고 잡은 값이었다 — 본진 월 300만을 더하면 ' +
      '4,800만/5,000만 = 96%(여유 4%). 본진 트래픽은 사용자가 늘면 커지고, 그때 넘는 것은 ' +
      '유어애즈가 아니라 계정이라 유어딜이 같이 죽는다.',
  },
  {
    name: '✍️ 회차가 쓴 행을 보고하지 않는다(원장이 영원히 0 — 조용한 무방비)',
    file: 'src/worker-ads/lane-alarm.ts',
    find: 'reportReadUsage(this.env, this.meter.rr, this.meter.rw, this.lane)',
    replace: 'reportReadUsage(this.env, this.meter.rr)',
    test: 'src/tests/unit/ads-read-budget.test.ts',
    why:
      '차단기는 서 있는데 계량기가 0 만 보낸다. 초과가 영원히 안 잡히고, 에러도 로그도 없다 — ' +
      '이 레포가 반복해 만난 "실패가 아니라 조용한 부재" 그대로다.',
  },
  {
    name: '✍️ 읽기를 끄면 쓰기 감시까지 사라진다(한쪽만 꺼도 무제한)',
    file: 'src/worker-ads/read-budget.ts',
    find: '  if (budget <= 0 && writeBudget <= 0) return { ...idle, over: false, writeOver: false }',
    replace: '  if (budget <= 0) return { ...idle, over: false, writeOver: false }',
    test: 'src/tests/unit/ads-read-budget.test.ts',
    why:
      '읽기 예산을 0 으로 두는 건 흔한 조치인데(유료 전환 뒤 "읽기는 넉넉하니 끄자"), 그때 쓰기 ' +
      '차단기까지 같이 죽으면 요금 상한이 통째로 사라진다.',
  },
  {
    name: '🪦 거르지 못하는 bio 인덱스가 되살아난다(부분 인덱스를 이겨 다시 하루 4,111만 행)',
    file: 'src/features/marketing/api/influencer-schema.ts',
    find: "'DROP INDEX IF EXISTS idx_ad_inf_leads_bio',",
    replace: "'CREATE INDEX IF NOT EXISTS idx_ad_inf_leads_bio ON ad_influencer_leads(account_id, bio_checked_at)',",
    test: 'src/tests/unit/influencer-bio-scan.test.ts',
    why:
      '있어도 아무것도 안 걸러지는데(bio_checked_at IS NULL 이 99.9%) 플래너에겐 동등 조건 두 개로 ' +
      '보여 부분 인덱스를 이긴다. 2026-08-27 수리가 한 달 내내 안 먹은 이유가 정확히 이것이다.',
  },
  {
    name: '🔎 대소문자 무시 인덱스가 식을 잃는다(하루 4,626만 행 전수 스캔 복귀)',
    file: 'src/features/marketing/api/influencer-schema.ts',
    find: 'idx_ad_inf_leads_email_ci ON ad_influencer_leads(account_id, LOWER(email))',
    replace: 'idx_ad_inf_leads_email_ci ON ad_influencer_leads(account_id, email)',
    test: 'src/tests/unit/influencer-bio-scan.test.ts',
    why:
      '쿼리는 `LOWER(email) = LOWER(?)` 인데 인덱스가 생 컬럼이면 플래너가 못 쓴다. 결과는 같아서 ' +
      '아무도 모르고 회당 17만 행이 그대로 돌아온다 — 업체 DB 원부 전화와 같은 클래스.',
  },
  {
    name: '🏷️ 핸들 인덱스가 세 번째 키를 잃는다(IN 조회가 다시 훑는다)',
    file: 'src/features/marketing/api/influencer-schema.ts',
    find: 'idx_ad_inf_leads_handle ON ad_influencer_leads(account_id, platform, handle)',
    replace: 'idx_ad_inf_leads_handle ON ad_influencer_leads(account_id, platform)',
    test: 'src/tests/unit/influencer-bio-scan.test.ts',
    why:
      '`(account_id, platform)` 까지만 짚으면 그 아래는 전부 훑는다 — 고치기 전과 같은 상태(회당 14.7만).',
  },
  {
    name: '☎️ 원부 전화 인덱스가 식을 잃는다(다시 하루 2,270만 행 전수 스캔)',
    file: 'src/features/marketing/api/company-ddl-indexes.ts',
    find: "ON ad_company_leads(REPLACE(REPLACE(REPLACE(phone,'-',''),' ',''),'.',''))",
    replace: 'ON ad_company_leads(phone)',
    test: 'src/tests/unit/company-read-amplification.test.ts',
    why:
      '결과는 똑같이 나온다 — 다만 정규화가 왼쪽에 걸려 있어 플래너가 인덱스를 못 쓰고 회당 39만 행을 ' +
      '다시 훑는다. 에러도 로그도 없고, D1 무료 한도만 조용히 다시 찬다(실측 업체 DB 읽기의 22%).',
  },
  {
    name: '☎️ 원부 전화 인덱스의 부분조건이 쿼리와 어긋난다(인덱스가 있는데 안 쓰인다)',
    file: 'src/features/marketing/api/company-ddl-indexes.ts',
    find: "WHERE source = 'commerce' AND merged_into IS NULL AND phone IS NOT NULL AND phone != ''`",
    replace: 'WHERE merged_into IS NULL`',
    test: 'src/tests/unit/company-read-amplification.test.ts',
    why:
      '부분 인덱스는 조건이 쿼리의 WHERE 와 맞아떨어질 때만 쓰인다. 어긋나면 인덱스는 만들어지고 ' +
      '저장 공간만 먹은 채 아무도 안 쓴다 — "있으니 됐다"로 읽히는 가장 조용한 실패다.',
  },
  {
    name: '🚧 주입-중 가드가 argv 어디서든 이름만 봐도 막는다(멀쩡한 커밋이 막힘)',
    file: 'scripts/check-no-injection-in-progress.sh',
    find: "/^[^ ]*node( |$)/ && ",
    replace: '',
    test: 'src/tests/unit/injection-guard.test.ts',
    why:
      '2026-08-31 에 실제로 이랬다 — 커밋 명령줄이 그 파일 이름을 *언급만* 해도 셸 래퍼의 argv 에 ' +
      '걸려 커밋이 막혔다. 가드가 자기 자신을 잡는 클래스이고, 막히면 우회하게 되므로 가드가 죽는다.',
  },
  {
    name: '🚧 주입-중 가드가 절대경로 node 를 놓친다(진짜 주입이 통과)',
    file: 'scripts/check-no-injection-in-progress.sh',
    find: '^[^ ]*node( |$)',
    replace: '^node ',
    test: 'src/tests/unit/injection-guard.test.ts',
    why:
      'ps 는 `/usr/bin/node …` 처럼 절대경로로 찍히는 환경이 흔하다. 그러면 진짜 주입이 도는 중에도 ' +
      '가드가 통과시켜, 되돌려지지 않은 결함이 그대로 커밋된다 — 이 가드가 막으려던 바로 그 사고다.',
  },
  {
    name: '⏳ 낡은 값만 주고 갱신을 안 태운다(캐시가 영영 안 바뀐다)',
    file: 'src/features/marketing/api/company-stats-cache.ts',
    find: '    bg(compute().then(s => store(s, Date.now())).catch(() => null))',
    replace: '',
    test: 'src/tests/unit/company-stats-cache.test.ts',
    why:
      '낡은 값을 즉시 주는 것까지는 같아서 화면은 빨라 보인다. 그런데 갱신이 안 돌아 숫자가 ' +
      '그 자리에서 굳고, TTL 이 지나도 계속 같은 값이 나온다 — 에러도 로그도 없다.',
  },
  {
    name: '⏳ 낡은 값을 한계 없이 준다(몇 시간 전 숫자를 최신인 줄 본다)',
    file: 'src/features/marketing/api/company-stats-cache.ts',
    find: '  return age >= COMPANY_STATS_TTL_MS && age < COMPANY_STATS_MAX_STALE_MS',
    replace: '  return age >= COMPANY_STATS_TTL_MS',
    test: 'src/tests/unit/company-stats-cache.test.ts',
    why:
      '아무도 안 보다가 온 사람이 몇 시간 전 숫자를 최신으로 읽는다. 화면은 멀쩡해 보이고 ' +
      '숫자도 그럴듯해서, 대표가 그걸 근거로 판단하기 전까지 아무도 모른다.',
  },
  {
    name: '📉 통계 캐시가 안 늙는다(화면 숫자가 조용히 굳는다)',
    file: 'src/features/marketing/api/company-stats-cache.ts',
    find: '  const age = nowMs - cached.at\n  return age < 0 || age >= COMPANY_STATS_TTL_MS',
    replace: '  return false',
    test: 'src/tests/unit/company-stats-cache.test.ts',
    why:
      '캐시가 영원히 신선하면 수집이 계속 돌아도 화면 숫자가 안 변한다. "수집이 멈췄나"로 오독하게 ' +
      '되는데 실제로는 표시만 굳은 것이라, 대표가 잘못된 판단을 하게 만드는 종류의 조용한 오보다.',
  },
  {
    name: '📉 쓰기 뒤 통계 캐시를 안 버린다(추가·삭제가 화면에 안 뜬다)',
    file: 'src/features/marketing/api/partner-pool.routes.ts',
    find: "app.use('*', invalidateStatsOnWrite(adsLeadsDb as never) as never)",
    replace: '',
    test: 'src/tests/unit/company-stats-cache.test.ts',
    why:
      '리드를 추가·삭제한 직후 화면이 그대로면 관리자는 "저장이 안 됐다"로 읽고 같은 작업을 반복한다. ' +
      'TTL 이 결국 덮지만 그 5분 동안의 오해가 실제 중복 작업을 만든다.',
  },
  {
    name: '🐌 수집 크롤 인덱스에 source 를 키로 넣는다(정렬이 되살아난다)',
    file: 'src/features/marketing/api/company-ddl-indexes.ts',
    find: "     (CASE WHEN tier = 1 THEN 0 ELSE 1 END), id DESC)\n     WHERE merged_into IS NULL AND source IN ('local','webkr')",
    replace: "     source, (CASE WHEN tier = 1 THEN 0 ELSE 1 END), id DESC)\n     WHERE merged_into IS NULL",
    test: 'src/tests/unit/company-read-amplification.test.ts',
    why:
      'source 가 정렬 키 선두에 오면 두 소스 그룹을 합치느라 정렬이 되살아난다 — 쿼리는 똑같이 ' +
      '답을 내고 에러도 없지만 회당 40만 행 읽기가 그대로 돌아온다. 화면엔 아무 변화가 없다.',
  },
  {
    name: '☎️ 스윕 인덱스의 정렬 키가 쿼리와 어긋난다(전량 정렬로 복귀)',
    file: 'src/features/marketing/api/company-ddl-indexes.ts',
    find: "     source, (kakao_checked_at IS NOT NULL), (email IS NOT NULL AND email <> ''),",
    replace: "     source, (email IS NOT NULL AND email <> ''), (kakao_checked_at IS NOT NULL),",
    test: 'src/tests/unit/company-read-amplification.test.ts',
    why:
      '컬럼 순서가 한 칸만 어긋나도 플래너가 인덱스를 버리고 임시 B-트리로 전량 정렬한다. ' +
      '결과는 똑같이 나오므로 아무도 모르고, 회당 165만 행 읽기가 그대로 돌아온다.',
  },

  {
    name: '🛑 자동분이 되살아난다(매장이 합의 안 한 몫이 매장 지갑에서 나감)',
    file: 'src/features/group-buy/api/commission-rates.ts',
    find: '  const deal = ctx.deal_commission_pct ?? 0\n  return Math.max(0, Math.min(deal, DEAL_PCT_MAX))',
    replace:
      '  const cappedAuto = Math.min(rates.influencer_pct + ((ctx.is_referred_by_this_influencer && ctx.referral_bonus_active) ? rates.seller_referral_bonus_pct : 0), rates.max_influencer_commission_pct)\n' +
      '  const deal = ctx.deal_commission_pct ?? 0\n  return Math.max(cappedAuto, Math.min(deal, DEAL_PCT_MAX))',
    test: 'src/tests/unit/deal-only-commission.test.ts',
    why:
      '2026-08-30 대표 "자동분은 빼줘". 정산식이 `sellerAmount = 총액 − 유어딜 − 인플 − 유저보너스` 라 ' +
      '자동분은 **매장 지갑에서** 나간다 — 매장이 동의한 적 없는 차감이다. 되살아나도 금액이 작아(1%) ' +
      '화면상 티가 안 나고, 딜이 있는 주문에서는 max() 에 가려 아예 안 보인다.',
  },
  {
    name: '🛑 딜 제안이 다시 2% 에서 막힌다(계약 자체가 성립 불가)',
    // 🎯 2026-10-10 재앵커: 제안 양방향의 % 검증이 SSOT(`validateInfluencerDealPct`)로 옮겨갔다.
    file: 'src/worker/utils/broker-share.ts',
    find: '  if (!Number.isFinite(pct) || belowMin || pct > DEAL_PCT_MAX) {',
    replace: '  if (!Number.isFinite(pct) || belowMin || pct > 2) {',
    test: 'src/tests/unit/influencer-deal-pct-ssot-2026-10-10.test.ts',
    why:
      '정산은 딜을 90 까지 인정하는데 제안 문이 2 로 잠겨 있으면 **딜 계약이 한 건도 못 만들어진다** — ' +
      '라이브에서 실제로 그 상태였고(딜 0건) 아무도 에러로 보지 못했다. 400 이 나는 쪽은 매장이라 ' +
      '우리 로그엔 남지 않는다.',
  },
  {
    name: '💎 딜 수령자가 계좌 누락으로 조용히 보류된다',
    file: 'src/worker/cron/influencer-payout.ts',
    find: 'if (!wantsDeal && (!inf.bank_name',
    replace: 'if ((!inf.bank_name',
    test: 'src/tests/unit/deal-only-commission.test.ts',
    why:
      '딜을 고른 사람일수록 계좌를 안 넣는다. 가드가 빠지면 그들이 `missingBank` 로 빠져 어드민 ' +
      '지급대기 알림에 **영영 안 뜬다** — 에러가 아니라 부재라 아무도 모른다(라이브가 그 상태였다).',
  },
  {
    name: '💎 cron 이 직접 딜을 적립한다(세탁 루프 재개방)',
    file: 'src/worker/cron/influencer-payout.ts',
    find: '    let payoutCount = 0',
    replace: "    const { adjustUserPoints } = await import('../utils/point-ledger')\n    void adjustUserPoints\n    let payoutCount = 0",
    test: 'src/tests/unit/deal-only-commission.test.ts',
    why:
      'cron 은 알림까지만 하고 지급은 어드민 [처리]가 한다. cron 이 직접, 그것도 유상 버킷으로 적립하면 ' +
      '① 본인이 고른 payout_method 를 무시하고 ② 2026-07-05 에 닫은 [현금 100 → 딜 120 → 재출금] ' +
      '차익 세탁 루프가 다시 열린다. 2026-08-30 오전에 실제로 이렇게 만들었다가 같은 날 되돌렸다.',
  },
  {
    name: '💎 딜 수령자에게 최소 금액 문턱이 되돌아온다',
    file: 'src/worker/cron/influencer-payout.ts',
    find: "      WHERE available_amount > 0\n        AND (payout_method = 'deal' OR available_amount >= ?)",
    replace: '      WHERE available_amount >= ?',
    test: 'src/tests/unit/deal-payout-no-minimum.test.ts',
    why:
      '문턱(10만원)의 근거는 은행 송금 비용인데 딜엔 그 비용이 0 이다. 되돌아오면 소개자는 ' +
      '자기가 번 딜을 500만원어치 팔릴 때까지 못 만진다 — 화면엔 "잔액 있음"으로 보이는데 ' +
      '지급 목록에서만 사라지므로 에러가 아니라 **부재**로 나타난다.',
  },
  {
    name: '💎 어드민 지급목록이 cron 과 다른 조건을 쓴다',
    // ⚠️ 2026-08-31: 지급 엔드포인트가 `marketing.routes.ts` → `marketing/payouts.ts` 로 이동했다
    //   (파일크기 래칫). 함수 안으로 들어가며 **들여쓰기가 2칸 깊어져** find 문자열도 함께 바뀐다.
    file: 'src/features/group-buy/api/marketing/payouts.ts',
    find: "       WHERE available_amount > 0\n         AND (payout_method = 'deal' OR available_amount >= ?)",
    replace: '       WHERE available_amount >= ?',
    test: 'src/tests/unit/deal-payout-no-minimum.test.ts',
    why:
      '두 쿼리가 갈리면 "cron 알림엔 떴는데 어드민 목록엔 없다"가 된다 — 어드민이 지급하려고 ' +
      '들어갔는데 그 사람이 없다. 알림과 목록은 같은 조건이어야 한다.',
  },
  {
    name: '💰 매장 카드에서 채널 스위치가 사라진다(import 만 남음)',
    file: 'src/pages/AdminMerchantCommissionsPage.tsx',
    find: '<StoreChannelCard sellerId={cs.id} hasIntroducer={!!cs.introduced_by_influencer_id} />',
    replace: '<div />',
    test: 'src/tests/unit/store-channel-card.test.ts',
    why:
      '이 배선 전에는 채널 API 만 있고 **부르는 화면이 없었다** — 대표가 매장을 direct 로 바꿀 방법이 ' +
      '어디에도 없었고 아무도 몰랐다(에러가 아니라 부재라서). import 가 남아 있으면 눈으로도 안 보인다.',
  },
  {
    name: '💰 돈 갈림표가 영입자 없는 매장에도 2% 를 뺀다',
    file: 'src/pages/admin-merchant-commissions/StoreChannelCard.tsx',
    find: "const introPays = channel === 'direct' && hasIntroducer",
    replace: "const introPays = channel === 'direct'",
    test: 'src/tests/unit/store-channel-card.test.ts',
    why:
      '영입 2% 는 **직접 입점 + 영입자 지정** 둘 다여야 나간다. 한쪽만 보면 화면은 "나간다"인데 ' +
      '정산은 0 이라 대표가 실수령을 실제보다 낮게 보고 판단하게 된다.',
  },
  {
    name: '💰 PG 준비금이 셀러 API 로 샌다',
    file: 'src/features/seller/api/seller-stores.routes.ts',
    find: '    const certUrl =',
    replace: "    const _leak = 'pg_reserve_pct'\n    const certUrl =",
    test: 'src/tests/unit/store-channel-card.test.ts',
    why:
      '대표 지시 — 돈 갈림 계산은 어드민만 본다. PG 준비금과 유어딜 실수령이 매장 쪽으로 새면 ' +
      '우리 마진 구조가 그대로 노출된다.',
  },
  {
    name: '🩸 영입자 검증이 sellers 로 되돌아간다(엉뚱한 사람에게 2%)',
    file: 'src/features/admin/api/admin-sellers/reassign-introducer.ts',
    find: "    existsTable: 'users',",
    replace: "    existsTable: 'sellers',",
    test: 'src/tests/unit/introducer-id-space.test.ts',
    why:
      '`sellers.introduced_by_influencer_id` 를 적립·지급·조회·등록귀속 네 곳이 전부 `users.id` 로 읽는데 ' +
      '이 검증만 `sellers` 를 봤다. 두 id 공간이 라이브에서 겹쳐(셀러 3·5·6 ↔ 유저 3·5·6) ' +
      '**에러 없이 엉뚱한 사람에게 2% 가 간다** — 가장 조용한 머니 사고다.',
  },
  {
    name: '🔀 재배정 라우트가 영입자(users.id) 아닌 종류로 위임한다',
    file: 'src/features/admin/api/admin-sellers.routes.ts',
    find: "reassignIntroducer(c, 'influencer', safeAdminError)",
    replace: "reassignIntroducer(c, 'agency', safeAdminError)",
    test: 'src/tests/unit/introducer-id-space.test.ts',
    why:
      '두 재배정은 이제 한 함수를 종류 인자로 나눠 쓴다. 인자가 뒤바뀌면 `introduced_by_influencer_id` ' +
      '대신 `introduced_by_agency_id` 에 써서, 어드민이 "영입자 지정" 을 눌렀는데 에이전시가 박힌다 — ' +
      '화면도 응답도 성공이라 아무도 모른다.',
  },
  {
    name: '🤝 영입자를 확인 없이 지정할 수 있게 된다',
    file: 'src/pages/admin-merchant-commissions/IntroducerAssign.tsx',
    find: 'disabled={busy || !preview}',
    replace: 'disabled={busy}',
    test: 'src/tests/unit/introducer-id-space.test.ts',
    why:
      'id 공간이 겹치므로 번호만 보고 저장하면 오지정을 눈으로 잡을 기회가 사라진다. ' +
      '"이 사람이 맞나요?" 를 통과해야만 저장되는 것이 이 화면의 유일한 안전장치다.',
  },
  {
    name: '🛑 폐지한 에이전시 영입 1% 축이 타입으로 되살아난다',
    file: 'src/worker/utils/order-commissions.ts',
    // 🗺️ 2026-09-05: 크리에이터 영입 2% 폐지로 'influencer_intro' 가 타입에서 빠져 이 지도가 낡았다.
    //   (pre-commit 의 '낡은 지도' 검사가 잡았다 — 그게 이 검사의 두 번째 역할이다.)
    // 🌇 같은 날 에이전시 일몰로 `agency-intro-retired.test.ts` 가 `agency-sunset-final.test.ts` 로
    //   대체됐다(그 파일의 "역전은 남는다"가 일몰과 정반대라 지웠다) — 지키는 불변식은 동일하다.
    find: "export type CommissionAxis = 'affiliate' | 'multi_tier' | 'supplier'",
    replace: "export type CommissionAxis = 'affiliate' | 'multi_tier' | 'agency_intro' | 'supplier'",
    test: 'src/tests/unit/agency-sunset-final.test.ts',
    why:
      '타입에서 뺀 것이 이 폐지의 자물쇠다 — 호출부가 컴파일로 막힌다. 되살아나면 같은 행위(매장 영입)에 ' +
      '신분별 이중 보상이 돌아오고, 대행 5% 매장에서 유어딜이 0.25% 만 남는 적자 구간이 다시 열린다.',
  },
  {
    name: '🌇 일몰한 에이전시 환불 역전이 되살아난다',
    file: 'src/worker/utils/order-refund.ts',
    find: '  // 🌇 2026-09-04 에이전시 일몰 — `reverseAgencyStoreIntroOnRefund` 호출을 삭제했다. 적립은',
    replace: "  await (await import('./agency-store-intro-commission')).reverseAgencyStoreIntroOnRefund(DB, orderId, 'order_refund')\n  //",
    test: 'src/tests/unit/agency-sunset-final.test.ts',
    why:
      '2026-08-31 에는 "역전은 남긴다"가 맞았고 이 자리의 주입은 정반대 방향이었다. ' +
      '2026-09-04 대표 확정으로 에이전시가 통째로 일몰이라 방향이 뒤집혔다 — 라이브 ' +
      '`agency_store_intro_commissions` 0행이라 역전할 대상이 없고, 되살아나면 삭제한 파일을 다시 import 한다.',
  },
  {
    name: '🕳️ 빌드 CSS 가드를 워크플로에서 떼어낸다 (파일만 남고 안 돎)',
    file: '.github/workflows/verify.yml',
    find: '        run: node scripts/check-built-css.mjs',
    replace: '        run: echo skip',
    test: 'src/tests/unit/built-css-guard.test.ts',
    why:
      '이 레포에서 제일 자주 난 사고는 "가드가 실패한다"가 아니라 **"가드가 안 돈다"** 다. ' +
      '호출이 사라지면 스크립트는 그대로 남아 보호받는 것처럼 보인다. ' +
      '⚠️ 순서 단언(`Build client` 뒤)도 같은 주입에서 함께 빨개진다 — 호출 위치를 못 찾으므로.',
  },
  {
    name: '🕳️ 판정이 다시 유닛테스트로 돌아간다 (빌드 전이라 또 침묵)',
    file: 'src/tests/unit/button-system.test.ts',
    find: "const root = resolve(__dirname, '../../..')",
    replace: "const root = resolve(__dirname, '../../..')\nconst _dist = 'dist/client/assets'",
    test: 'src/tests/unit/built-css-guard.test.ts',
    why:
      '원래 사고가 정확히 이것이다 — dist 를 읽는 판정이 **빌드보다 먼저 도는** 유닛테스트 안에 있어 ' +
      '몇 달간 조용히 통과했다. 편해 보여서 다시 옮겨 오기 쉬운 자리라 이름으로 막는다.',
  },
  {
    name: '🕳️ 산출물이 없을 때 조용히 통과한다',
    file: 'scripts/check-built-css.mjs',
    find: "  console.error('   (예전엔 여기서 조용히 통과했고, 그래서 CI 에서 몇 달간 아무것도 검사하지 않았다.)')\n  process.exit(1)",
    replace: "  console.error('   (skip)')\n  process.exit(0)",
    test: 'src/tests/unit/built-css-guard.test.ts',
    why:
      '산출물 부재를 통과로 접으면 가드가 있어도 없는 것과 같다. 이 레포가 반복해 당한 ' +
      '"측정 0 = 통과" 클래스이고, 이 가드는 바로 그 사고를 수습하려고 만들어졌다.',
  },
  {
    name: '🪦 묘비 철거 DELETE 가 역할 전체로 번진다',
    file: 'src/features/guides/api/guide.routes.ts',
    find: "DELETE FROM operation_guides WHERE guide_type = ? AND section_key = ?')\n        .bind(t, k)",
    replace: "DELETE FROM operation_guides WHERE guide_type = ?')\n        .bind(t)",
    test: 'src/tests/unit/guide-unfreeze.test.ts',
    why:
      'section_key 가 빠지면 그 역할의 **가이드가 통째로 삭제**된다. 삭제는 되돌릴 수 없고, ' +
      '관리자가 손으로 쓴 절까지 사라진다 — 철거는 명시한 4개만이어야 한다.',
  },
  {
    name: '🪦 지운 절이 시드에 남아 되살아난다',
    file: 'src/features/guides/api/guide-seed-seller.ts',
    find: "key: 'seller-voucher-gift-model-2026-05'",
    replace: "key: 'live-broadcast'",
    test: 'src/tests/unit/guide-unfreeze.test.ts',
    why:
      '철거 블록은 시드 루프 **앞**에서 돈다. 시드에 그 키가 남아 있으면 같은 실행 안에서 ' +
      '`INSERT OR IGNORE` 가 되살려 삭제가 영원히 무효가 된다.',
  },
  {
    name: '🔓 2차 해동이 통째로 빠진다 (도매 가이드가 계속 폐기어를 가르침)',
    file: 'src/features/guides/api/guide.routes.ts',
    find: "const UNFREEZE2_MARKER = 'guide_unfreeze_2026_08_31_b'",
    replace: "const UNFREEZE2_MARKER = 'guide_unfreeze_disabled'",
    test: 'src/tests/unit/guide-unfreeze.test.ts',
    why:
      '2차가 빠지면 도매 가이드 15개 중 12개가 계속 **유통사**(2026-06-22 폐기)라고 말하고, ' +
      "admin 'deploy' 는 클라이언트만 빌드하는 옛 단독 명령을 가르친다 — CLAUDE.md 가 " +
      '2026-05-12 사고의 원인으로 지목해 금지한 그 명령이다(_worker.js 가 안 갱신된다).',
  },
  {
    name: '🔓 가이드 해동이 전체로 번진다 (관리자 문구까지 시드로 덮음)',
    file: 'src/features/guides/api/guide.routes.ts',
    // ⚠️ 같은 SQL 이 1차·2차 두 블록에 있다 → **catch 태그까지 포함해** 1차 블록만 지목한다.
    find: "AND section_key = ?`\n      ).bind(t, k).run().catch(swallow('guides:seed-sync:unfreeze'))",
    replace: "`\n      ).bind(t, k).run().catch(swallow('guides:seed-sync:unfreeze'))",
    test: 'src/tests/unit/guide-unfreeze.test.ts',
    why:
      '해동은 **실측으로 갈린 섹션 13개**를 되살리려는 것이지 관리자가 쓴 문구를 되돌리려는 것이 아니다. ' +
      '범위가 풀리면 운영자가 손으로 다듬은 가이드가 배포 한 번에 통째로 시드로 덮인다.',
  },
  {
    name: '📖 운영백서가 커미션 딜 수령을 무상으로 뭉갠다',
    file: 'src/features/guides/api/guide-seed-admin/ops-handbook-section.ts',
    find: '🔑 **네 번째는 무상이 아닙니다.**',
    replace: '네 번째도 무상입니다.',
    test: 'src/tests/unit/ops-handbook.test.ts',
    why:
      '소개자가 현금 대신 딜을 고르면 원금은 **원래 줄 돈**이고 유어딜이 새로 내는 건 보너스 % 뿐이다. ' +
      '이 구분이 사라지면 무상 딜 지출을 실제보다 크게 보고 정책을 잘못 잡는다 — ' +
      '대표가 "무상딜을 받을 수 있는 방법이 없는데?" 라고 물어 이 절이 생겼다.',
  },
  {
    name: '💸 후기 보너스 차감이 지급보다 먼저 돈다 (지급 없이 청구)',
    file: 'src/features/group-buy/api/review-bonus.routes.ts',
    find: "  const paid = await payBonus(DB, submission.user_id, bonusAmount, submission.voucher_id)",
    replace: "  await debitStoreForReviewBonus(DB, { submissionId: id, sellerId: submission.seller_id, amount: bonusAmount, fundedBy: bonusPolicy.fundedBy }).catch(() => {})\n  const paid = await payBonus(DB, submission.user_id, bonusAmount, submission.voucher_id)",
    test: 'src/tests/unit/review-bonus-debit.test.ts',
    why:
      '지급이 실패하면 상태가 원복되는데, 차감이 먼저 돌면 **손님은 딜을 못 받았는데 매장만 청구**된다. ' +
      '순서 자체가 안전장치라 코드가 아니라 배치가 계약이다.',
  },
  {
    name: '💸 후기 보너스 차감이 유어딜 부담 건까지 매장에 물린다',
    file: 'src/features/group-buy/api/review-bonus-funding.ts',
    find: "  if (params.fundedBy !== 'owner') return false",
    replace: "  if (false) return false",
    test: 'src/tests/unit/review-bonus-debit.test.ts',
    why:
      '게이트가 꺼져 있거나 매장이 금액을 안 정한 건은 **유어딜 부담**이다. 이 조건이 빠지면 ' +
      '매장이 아무것도 안 했는데 정산에서 빠진다 — 매장 입장에선 설명 없는 차감이다.',
  },
  {
    name: '🧾 후기 보너스 게이트가 없어져 매장이 모르는 사이 청구된다',
    file: 'src/features/group-buy/api/review-bonus-funding.ts',
    find: 'fundedBy: ownerGateOn && storeSet ? \'owner\' : \'platform\',',
    replace: "fundedBy: storeSet ? 'owner' : 'platform',",
    test: 'src/tests/unit/review-bonus-funding.test.ts',
    why:
      '게이트가 매장 부담의 유일한 경계다. 없어지면 값을 넣어 본 매장이 **모르는 사이에 청구**된다 — ' +
      '머니 경로는 게이트 OFF 로 들어와 staging 실결제 뒤에 켜는 것이 이 레포의 룰이다.',
  },
  {
    name: '🧾 후기 보너스 금액이 매장 설정을 무시한다',
    file: 'src/features/group-buy/api/review-bonus-funding.ts',
    find: '    amount: storeSet ? (storeAmount as number) : fallback,',
    replace: '    amount: fallback,',
    test: 'src/tests/unit/review-bonus-funding.test.ts',
    why:
      '매장이 셀러 대시보드에서 정한 값이 안 먹으면, 화면엔 3,000원이라고 떠 있는데 실제로는 ' +
      '플랫폼 기본값이 나간다 — 표시와 지급이 갈리는 이 레포의 단골 사고다.',
  },
  {
    name: '🪙 부분결제 게이트에서 딜 보너스 선행 조건이 사라진다',
    file: 'src/features/admin/api/admin-system-monitoring.routes.ts',
    find: "turn_on_when: '🔴 **먼저 influencer_deal_bonus_pct = 0**",
    replace: "turn_on_when: '딜 잔액이 남아 못 쓰는 유저가 생기면",
    test: 'src/tests/unit/voucher-partial-deal.test.ts',
    why:
      '켜는 사람은 어드민 화면의 이 한 줄로 판단한다. 선행이 지워지면 딜 보너스 20% 가 살아 있는 채 ' +
      '켜져서 **팔릴수록 적자**가 된다 — 에러도 경보도 없이 마진에서만 샌다.',
  },
  {
    name: '🪙 부분결제가 카드에 총액을 청구한다 (딜을 쓰고도 전액 결제)',
    file: 'src/features/group-buy/api/group-buy.routes.ts',
    find: '    amount: chargedAmount,\n  })',
    replace: '    amount: expectedAmount,\n  })',
    test: 'src/tests/unit/voucher-partial-deal.test.ts',
    why:
      '딜을 3,000 쓰기로 해 놓고 카드에서 10,000 을 긁으면 **유저가 13,000 을 낸다**. ' +
      '이 레포에서 금액을 두 갈래로 나눌 때 가장 먼저 나는 사고이고, 화면엔 아무 표시도 안 난다.',
  },
  {
    name: '🪙 부분결제가 매장 정산을 카드 청구액으로 줄인다',
    file: 'src/features/group-buy/api/group-buy.routes.ts',
    find: 'product.seller_id, expectedAmount, expectedAmount, paymentKey, paymentKey',
    replace: 'product.seller_id, chargedAmount, chargedAmount, paymentKey, paymentKey',
    test: 'src/tests/unit/voucher-partial-deal.test.ts',
    why:
      '딜도 유저가 현금으로 충전한 돈이라 매장 몫은 총액 기준이다(대표: "어차피 원래 정산을 ' +
      '해줬어야 하는 돈"). 여기가 카드 청구액으로 바뀌면 딜을 쓴 만큼 **매장이 덜 받는다**.',
  },
  {
    name: '🪙 부분결제 딜 차감의 잔액 가드가 사라진다 (마이너스 잔액)',
    file: 'src/features/group-buy/api/partial-deal.ts',
    find: "    type: 'usage',\n    guardBalance: true,",
    replace: "      type: 'usage',\n      orderId: orderNumber,",
    test: 'src/tests/unit/voucher-partial-deal.test.ts',
    why:
      '결제창에 머무는 동안 다른 탭에서 딜을 다 써도 차감이 그냥 통과한다 — 잔액이 음수가 되거나 ' +
      '실제로는 못 받은 돈으로 이용권이 나간다. 원자 CAS 가 이 레일의 유일한 진실이다.',
  },
  {
    name: '📖 운영백서 숫자표 검사를 CI 에서 뗀다 (다른 세션 변경이 문서에 안 닿음)',
    file: '.github/workflows/verify.yml',
    find: '        run: node scripts/generate-ops-handbook.mjs --check',
    replace: '        run: echo skip',
    test: 'src/tests/unit/ops-handbook.test.ts',
    why:
      'pre-commit 훅은 보장이 못 된다 — 원격 세션은 컨테이너가 새로 떠서 훅이 아예 없다(CLAUDE.md 실사고). ' +
      'CI 가 유일한 보장이라 여기서 떨어지면 요율을 바꾼 다른 세션의 변경이 문서에 안 닿고, ' +
      '매장 사장님이 틀린 요율을 읽게 된다 — 2026-08-31 에 실제로 그 상태였다.',
  },
  {
    name: '📖 어드민 가이드가 자동 생성 숫자표를 안 싣는다 (만들고 안 부르기)',
    file: 'src/features/guides/api/guide-seed-admin/ops-handbook-section.ts',
    find: '${OPS_HANDBOOK_AUTO}',
    replace: '(숫자표 생략)',
    test: 'src/tests/unit/ops-handbook.test.ts',
    why:
      '생성만 하고 안 실으면 아무 데도 안 보인다. 이 레포가 반복해 당한 "만들고 안 부르기" 클래스이고, ' +
      '파일이 존재하니 보호받는 것처럼 보인다는 게 이 사고의 특징이다.',
  },
  {
    name: '🎛️ 셀러 표면에 원시 주 버튼이 다시 들어온다',
    file: 'src/pages/SellerBundlesPage.tsx',
    find: 'className="ur-btn ur-btn-md ur-btn-block ur-btn-primary"',
    replace: 'className="w-full py-3 bg-gray-900 text-white rounded-xl"',
    test: 'scripts/check-dashboard-button-system.mjs',
    why:
      '2026-08-31 실측: 이 주입이 **초록불로 통과했다.** 원인은 감싸는 태그를 찾는 ' +
      "`lastIndexOf('<')` 이 바로 윗줄 `disabled={… < 2}` 의 **비교 연산자**를 태그 시작으로 " +
      '오인한 것 — 이름 매칭이 실패하자 "버튼 아님"으로 접혀 래칫이 통째로 헛돌았다. ' +
      '판정은 scripts/lib/jsx-enclosing-tag.mjs 로 옮겼고, 이 자리(비교 연산자가 바로 위에 있는 버튼)를 ' +
      '**일부러** 주입 지점으로 고정한다.',
  },
  {
    name: '🎛️ 버튼 래칫의 매칭이 죽는다 (baseline 0 은 죽어도 초록)',
    file: 'scripts/check-dashboard-button-system.mjs',
    find: "const PRIMARY_BG = /\\bbg-(?:gray-900|gray-800|black|brand|brand-dark)\\b/",
    replace: "const PRIMARY_BG = /\\bbg-NEVER-MATCHES-THIS\\b/",
    test: 'scripts/check-dashboard-button-system.mjs',
    why:
      '0 을 기대하는 래칫은 **매칭이 깨져도 0 이라 초록불**이다 — 이 레포가 반복해 당한 ' +
      '"검사가 실패할 수 없음" 클래스. 유일한 방어가 합성 대조(FIXTURE_BAD/OK)이고, ' +
      '매칭을 죽였을 때 그 대조가 실제로 빨간불을 내는지 여기서 확인한다.',
  },
  {
    name: '🖼️ cfImage <img> 에서 onError 가 사라진다 (깨진 이미지 아이콘 노출)',
    // 2026-09-03: 검색 카드가 격자 SSOT 어댑터가 되면서 자체 <img> 가 사라졌다.
    //   같은 불변식을 **지금 실제로 <img> 를 그리는** 미니 카드에서 지킨다.
    file: 'src/components/deal/DealMiniCard.tsx',
    find: 'onError={(e) => cfImageOnError(e.currentTarget, imageUrl)}',
    // ⚠️ 빈 문자열로 지우지 않는다 — `replace: ''` 는 --verify-clean 이 잔재를 **구분할 수 없다**
    //    (지웠는지 코드가 옮겨갔는지 같아 보인다). 눈에 띄는 표식을 남겨 잔재를 잡히게 한다.
    replace: 'data-mutation-removed-onerror',
    test: 'scripts/check-image-fallback.mjs',
    why:
      '2026-08-31 실측: cfImage 를 쓰는 <img> 92개 중 47개가 onError 없이 있었다. 리사이저나 원본이 ' +
      '죽으면 그 자리에 **깨진 이미지 아이콘**이 그대로 뜬다. 배선은 눈에 안 보여서 계속 새로 빠지므로 ' +
      '래칫으로 동결했고, 래칫이 실제로 잡는지 여기서 확인한다.',
  },
  {
    name: '🖼️ 이미지 폴백 래칫의 매칭이 죽는다 (baseline 0 은 죽어도 초록)',
    file: 'scripts/check-image-fallback.mjs',
    find: "    if (!/cfImage\\(|cfSrcSet\\(/.test(tag)) continue",
    replace: "    if (!/cfImageNEVERMATCH\\(/.test(tag)) continue",
    test: 'scripts/check-image-fallback.mjs',
    why:
      '2026-08-31 2차로 baseline 이 0 이 됐다. 0 을 기대하는 래칫은 **매칭이 깨져도 0 이라 초록불**이므로 ' +
      '유일한 방어가 합성 대조(FIXTURE_BAD/OK)다. 매칭을 죽였을 때 그 대조가 실제로 빨간불을 내는지 확인한다.',
  },
  {
    name: '📖 운영 가이드가 다시 한 번에 하나만 열린다 (40개를 하나씩)',
    file: 'src/components/guide/GuideViewer.tsx',
    find: 'const [openKeys, setOpenKeys] = useState<Set<string>>(new Set())',
    replace: 'const [openKeys, setOpenKeys] = useState<string | null>(null) as unknown as [Set<string>, (v: Set<string>) => void]',
    test: 'src/tests/unit/guide-reader.test.ts',
    why:
      '단일 open 으로 되돌아가면 섹션 40개를 하나씩 눌러야 한다 — 그래서 아무도 안 읽었다. ' +
      '⚠️ 첫 판은 변수만 덧붙이는 주입이라 **가드가 통과했다**(헛도는 주입). 상태 타입 자체를 되돌리게 고쳤다.',
  },
  {
    name: '📖 검색이 제목만 훑는다 (값으로 못 찾음)',
    file: 'src/components/guide/GuideViewer.tsx',
    find: "(s.section_title + ' ' + s.content_md).toLowerCase()",
    replace: 's.section_title.toLowerCase()',
    test: 'src/tests/unit/guide-reader.test.ts',
    why:
      '실제 용례는 "영입 2%" 처럼 **값으로 찾는 것**이다. 제목만 훑으면 요율·절차를 영영 못 찾고, ' +
      '검색창이 있다는 사실이 오히려 "없는 내용"이라는 오해를 만든다.',
  },
  {
    name: '💰 이용권 카드 할인율이 다시 사진 위로 (사진을 가린다)',
    file: 'src/pages/main-home/GroupBuyFeedCard.tsx',
    find: '          </>',
    replace: '          {discount > 0 && <span className="absolute bottom-2 left-2">{discount}%</span>}\n          </>',
    test: 'src/tests/unit/deal-card-price-block.test.ts',
    why:
      '이 자리는 2026-08-31 **하루에 두 번 뒤집혔다** — 6자리 가격 줄 깨짐을 고치려고 사진 위로 ' +
      '올렸다가, 대표가 "사진 안으로 들어가면 안돼" 로 되돌리게 했다. 다시 올라가기 쉬운 자리라 못으로 박는다.',
  },
  {
    name: '💰 정가와 판매가가 다시 한 줄로 (6자리 가격에서 줄 깨짐)',
    file: 'src/pages/main-home/GroupBuyFeedCard.tsx',
    find: `            </p>
          )}
          <p className="flex items-baseline gap-1 mt-1 leading-none">`,
    replace: '',
    test: 'src/tests/unit/deal-card-price-block.test.ts',
    why:
      '정가와 판매가를 한 줄에 두면 119,000원(숙소)에서 반드시 줄이 깨지고 그 카드만 높이가 늘어 ' +
      '그리드가 들쭉날쭉해진다. 쿠팡식 2줄이 그 구조적 깨짐의 해법이라, 한 줄로 되돌리는 것을 막는다.',
  },
  {
    name: '🎟️ 지갑 섹션 헤더가 요약 줄의 개수를 다시 말한다',
    file: 'src/pages/MyVouchersPage.tsx',
    // 🎫 2026-09-02: 섹션 헤더가 [사용 가능|사용 완료] 탭이 됐다 — 탭 라벨에 개수를 붙이는 주입.
    find: `t('voucher.groupUnused', { defaultValue: '사용 가능' })]`,
    replace: `t('voucher.groupUnused', { defaultValue: '사용 가능' }) + ' ' + unusedItems.length]`,
    test: 'src/tests/unit/wallet-and-slop.test.ts',
    why:
      '지갑 상단 요약(대표 승인 시안 4)이 이미 "사용 가능 N장" 을 말하는데 40px 아래 섹션 헤더가 ' +
      '같은 `unusedItems.length` 를 또 말했다. 섹션 헤더에 개수를 붙이는 건 늘 그럴듯해 보여서 ' +
      '다시 붙기 쉽다.',
  },
  {
    name: '🎟️ 지갑 카드에 가격이 다시 들어온다 (금액은 머리글 합계 한 번 — 2026-10-07 A안)',
    file: 'src/pages/my-vouchers/VoucherTicket.tsx',
    find: '{menu}</p>',
    replace: '{menu} {v.applied_price}</p>',
    test: 'src/tests/unit/wallet-and-slop.test.ts',
    why:
      '지갑의 이용권은 **이미 산 것**이라 카드 안 가격은 영수증 정보다. 24px 이면 상품명(18px)보다 ' +
      '크고 사용하기 버튼만큼 무거워 위계가 뒤집힌다. 자산 표시는 상단 합계가 맡는다.',
  },
  {
    name: '🎨 design-slop 가드가 변형(dark:) stop 을 다시 못 보게 된다',
    file: 'scripts/check-design-slop.mjs',
    find: 'const GRAD_LINE = /bg-gradient-to-[a-z]{1,2}\\b/',
    replace: 'const GRAD_LINE = /__never__/',
    test: 'src/tests/unit/wallet-and-slop.test.ts',
    why:
      '이 가드는 같은 결함을 **두 번** 놓쳤다 — 인라인 CSS 표기(08-31)와 `dark:` 변형 stop(09-01). ' +
      '후자 때문에 CouponClaimPage 가 다크에서 #11141C → #11141C 를 세 줄 갖고도 몇 달간 초록불이었다. ' +
      '가드 자신이 헛도는 것이 이 레포에서 가장 비싼 실패라 못으로 박는다.',
  },
  {
    name: '🏷️ 교환권 카드 할인율이 다시 사진 위로 (같은 숫자를 한 화면에 두 번)',
    file: 'src/pages/vouchers/shared.tsx',
    find: `      {/* 🎨 본문 — 클린 화이트`,
    replace: `        {discountRate > 0 && (
          <span className="absolute top-2 left-2 text-[11px] font-extrabold text-white bg-brand rounded-md px-1.5 py-0.5">{discountRate}%</span>
        )}
      {/* 🎨 본문 — 클린 화이트`,
    test: 'src/tests/unit/voucher-card-discount-once.test.ts',
    why:
      'PC /vouchers 를 실제로 렌더해 보니 카드마다 할인율이 사진 배지 + 가격 줄 **두 곳**에 있었다. ' +
      '값이 언제나 같으니 정보가 아니라 소음이고, 위쪽 배지는 상품 사진을 가린다. ' +
      '대표 2026-08-31 "할인율이 사진 안으로 들어가면 안돼" 를 형제 컴포넌트에도 적용한 것이라 못으로 박는다.',
  },
  {
    name: '🏷️ 교환권 행(VoucherRow)이 줄 SSOT 에 할인율을 안 넘긴다 — 화면에서 조용히 사라진다',
    file: 'src/pages/vouchers/shared.tsx',
    // 2026-09-03: 행 마크업이 `DealRow`(SSOT)로 옮겨져 옛 앵커(본문 주석)가 사라졌다.
    //   이제 위험한 것은 "배지를 사진 위로 되돌리는 것"이 아니라 **위임했는데 값을 안 넘기는 것**이다.
    find: 'discountPct={discountRate}',
    replace: 'discountPct={0}',
    test: 'src/tests/unit/voucher-card-discount-once.test.ts',
    why:
      '모바일 목록 행도 같은 클래스였다 — 게다가 회색 배지라 눈에 띄지도 않으면서 썸네일만 가렸다. ' +
      '카드만 고치고 행을 두면 같은 화면 안에서 규칙이 갈린다.',
  },
  {
    name: "🎫 교환권 '브랜드로 찾기' 접기 버튼이 되살아난다 (대표 10-14 \"괜히 공간만 차지\")",
    file: 'src/pages/VouchersPage.tsx',
    find: '          {embedded && (\n            <div className="flex items-center justify-end mb-2">',
    replace: '          <button type="button" className="text-[12px] font-bold">브랜드로 찾기</button>\n          {embedded && (\n            <div className="flex items-center justify-end mb-2">',
    test: 'src/tests/unit/vouchers-top-chrome.test.ts',
    why:
      '2026-10-14 대표가 그 줄을 지우라고 했다(첫 상품 위 층을 한 줄 덜기). 이런 층은 하나씩 다시 ' +
      '얹히기 쉬워서 2026-09-01 에 다섯이 됐다.',
  },
  {
    name: '🎫 브랜드 로고 줄이 다시 사라진다 (대표 09-02·10-14 "로고가 보이게")',
    file: 'src/pages/VouchersPage.tsx',
    find: '          <div className="flex gap-2 overflow-x-auto scrollbar-hide py-1 -mx-1 px-1">\n            {orderedBrands.map(b => (',
    replace: '          <div className="flex gap-2 overflow-x-auto scrollbar-hide py-1 -mx-1 px-1">\n            {[].map((b: never) => (',
    test: 'src/tests/unit/vouchers-top-chrome.test.ts',
    why:
      '브랜드가 이미 선택된 채 들어오면(공유 링크·재진입) 목록은 걸러져 있는데 그 이유가 화면에 ' +
      '안 보인다. 접기를 넣으면서 같이 생기는 사각지대라 못으로 박는다.',
  },
  {
    name: '/map B안 — 지도 위 칩이 다시 테마를 따른다(다크에서 남색 알약)',
    file: 'src/pages/restaurant-map/MapTopBar.tsx',
    find: "const OVERLAY_SURF = 'bg-white text-gray-800",
    replace: "const OVERLAY_SURF = 'bg-white dark:bg-[#11141C] text-gray-800",
    test: 'src/tests/unit/map-chips-b.test.ts',
    why:
      '2026-09-02 대표 신고 "색깔이 눈에 잘 안 들어와" — 카카오 지도 타일은 다크에서도 밝다. ' +
      '테마 가드는 dark: 추가를 오히려 권장하므로 이 회귀는 가드가 아니라 계약 테스트만 막는다.',
  },
  {
    name: '/map B안 — 현위치 버튼 켜짐이 다시 잉크 면(다크에서 꺼짐과 같은 그림)',
    file: 'src/pages/RestaurantMapPage.tsx',
    find: "(nearMeMode || locating) ? 'bg-brand text-white' : 'bg-white text-gray-800'",
    replace: "(nearMeMode || locating) ? 'bg-gray-900 text-white' : 'bg-white text-gray-800'",
    test: 'src/tests/unit/map-chips-b.test.ts',
    why: '2026-09-02 대표 신고 "눌렀는지 안눌렀는지 확인도 안돼". 켜짐은 블루 면이어야 다크·라이트 어디서든 갈린다.',
  },
  {
    // 🗺️ 2026-09-09 (안 D4): 핀이 원형 사진+링 → 알약이 되면서 `const ring = …` 이 사라졌다.
    //   지키는 규칙은 그대로 살아 있으므로(강조색은 브랜드 하나, 자리는 선택뿐) 새 구조로 재조준한다.
    //   ⚠️ 이 건은 CI 가 "낡은 지도"로 잡아 줬다 — 로컬에서 `--only='🗺️'` 로만 돌려 이름이
    //   `/map` 으로 시작하는 이 항목을 놓쳤다. 구조를 바꿀 땐 이름이 아니라 **파일**로 훑을 것.
    name: '/map B안 — 핀 강조색이 카테고리 팔레트로 되돌아간다',
    file: 'src/pages/restaurant-map/map-overlays.ts',
    find: "return { pillBg: '#fff', pillFg: PIN_RING_INK, iconFg: '#3D4350', discountFg: PIN_RING_INK,",
    replace: "return { pillBg: '#ec4899', pillFg: PIN_RING_INK, iconFg: '#10b981', discountFg: PIN_RING_INK,",
    test: 'src/tests/unit/map-chips-b.test.ts',
    why: '칩을 블루 하나로 정리해도 핀이 알록달록하면 정리가 무효다. 강조색은 하나, 자리는 선택뿐.',
  },
  {
    name: '유어샵 안3 — 헤더가 방문자에게 팔로우 버튼을 준다',
    file: 'src/pages/curator-page/CuratorHeader.tsx',
    // 🔄 2026-11-01 재조준(2안): 방문자 예약이 사라지며 삼항 → `&&`. 결함(팔로우 버튼)은 그대로.
    find: "{canEdit && (",
    replace: "{!canEdit && <button type=\"button\" className={btnCls}>팔로우</button>}\n      {canEdit && (",
    test: 'src/tests/unit/ushop-a3-p1.test.ts',
    why:
      '2026-09-02 대표: "그냥 방문자는 안보이면 되잖아". 시안 목업에 있던 "방문자일 때: 팔로우" 띠는 ' +
      '설명용이었고 대표가 그 자리를 비우라고 했다. 방문자 화면과 주인 화면의 차이는 버튼 하나의 부재뿐.',
  },
  {
    name: '유어샵 안3 — 주인 상단 안내 띠가 되살아난다',
    file: 'src/pages/CuratorPage.tsx',
    find: "        {/* 🩸 2026-08-26: `ownerView` 게이트라",
    replace: "        {isOwner && previewAsVisitor && <div className=\"sticky top-0\">{t('curator.ownerViewBar', { defaultValue: '내 유어샵' })}</div>}\n        {/* 🩸 2026-08-26: `ownerView` 게이트라",
    test: 'src/tests/unit/ushop-a3-p1.test.ts',
    why: '2026-09-02 대표 "편집하기 UI 가 번잡하다" — 편집 진입은 헤더 블루 버튼 하나여야 한다.',
  },
  {
    name: '유어샵 안P1 — 도구 화면(/u/me/add)까지 액자를 벗긴다',
    file: 'src/shared/pc-fullbleed.ts',
    find: "const USHOP_PC_RE = /^\\/(?:u|profile|s)\\/[^/]+$/",
    replace: "const USHOP_PC_RE = /^\\/(?:u|profile|s)\\//",
    test: 'src/tests/unit/ushop-a3-p1.test.ts',
    why: '/u/me/add·/u/me/earnings 는 폰 폭으로 만든 도구 화면이라 액자에 남아야 한다. startsWith 로 잡으면 같이 벗겨진다.',
  },
  {
    name: 'PC 마이 — 우측 칸이 다시 모바일 메뉴 목록으로(isPc 분기 제거)',
    file: 'src/pages/UserProfilePage.tsx',
    // 🎯 2026-09-28 재조준 — PC 1안("오늘이 머리")으로 `<SellerSection>` 이 `<AccountPcPane>` 위로
    //   올라가며 앵커 사이 줄이 바뀌었다. **불변식은 그대로다**(isPc 분기가 죽으면 PC 우측 칸이
    //   다시 모바일 메뉴 목록이 된다) → 삼항 자체를 앵커로 좁힌다(사이 줄에 안 묶인다).
    find: "      {isPc ? (\n      <>\n",
    replace: "      {false ? (\n      <>\n",
    test: 'src/tests/unit/account-pc-pane.test.ts',
    why: '2026-09-02 대표 "PC 모드 답지 않은 페이지야". 좌우가 같은 메뉴를 두 번 보여 주던 화면으로 돌아간다.',
  },
  {
    name: 'PC 마이 — 보라 그라디언트 헤더 띠가 되살아난다',
    file: 'src/pages/UserProfilePage.tsx',
    find: "<div className={isPc ? 'hidden' : ''}>",
    replace: "<div className={`bg-gradient-to-b from-white via-warm to-warm dark:from-[#171026] ${isPc ? 'hidden' : ''}`}>",
    test: 'src/tests/unit/account-pc-pane.test.ts',
    why: '표면 규칙 ⑥ 그라디언트 0. 다크의 #171026 보라는 체계 밖 색이었다.',
  },
  {
    name: '스크롤바 — thumb 이 브랜드 블루가 된다(가구가 강조색 예산을 먹음)',
    file: 'src/index.css',
    find: "  background: rgb(22 24 28 / .22);\n  border-radius: 99px;",
    replace: "  background: rgb(28 105 239 / .55);\n  border-radius: 99px;",
    test: 'src/tests/unit/scrollbar-ink.test.ts',
    why:
      '2026-09-03 대표 확정 "안 1". 스크롤바는 가구지 강조 대상이 아니다 — 이 서비스의 색은 파랑 ' +
      '하나이고 그 자리는 주 행동이 쓴다. 화면마다 파란 막대가 서면 정작 결제 버튼이 덜 띈다.',
  },
  {
    name: '스크롤바 — 4px 로 얇아져 마우스로 못 잡는다',
    file: 'src/index.css',
    find: "::-webkit-scrollbar {\n  width: 8px;",
    replace: "::-webkit-scrollbar {\n  width: 4px;",
    test: 'src/tests/unit/scrollbar-ink.test.ts',
    why: '시안 2안이 탈락한 이유. 윈도우 사용자는 지금도 막대를 끈다 — 4px 은 끌어 잡기 어렵다.',
  },
  {
    name: '스크롤바 — 늘 밝은 대시보드에서 다크 흰 막대가 그대로 이긴다',
    file: 'src/index.css',
    find: '.dark .admin-light-theme ::-webkit-scrollbar-thumb,\n',
    replace: '',
    test: 'src/tests/unit/scrollbar-ink.test.ts',
    why:
      '2026-09-03 — 처음엔 light-island 하나만 덮었다. 셀러·어드민·에이전시·도매 대시보드는 다크모드에서도 ' +
      '통째로 라이트라, 흰 배경 위에 흰 막대가 떠 스크롤바가 안 보였다. 어제 지도 검색창에서 잡은 ' +
      '"밝은 면 위 밝은 글자"를 스크롤바로 그대로 반복한 것.',
  },
  {
    name: '스크롤바 — 숨김 표기가 다시 즉석 arbitrary 로 갈린다(파이어폭스만 막대 남음)',
    file: 'src/pages/SellerPublicPage.tsx',
    find: 'overflow-x-auto -mx-1 px-1 scrollbar-hide',
    replace: 'overflow-x-auto -mx-1 px-1 [&::-webkit-scrollbar]:hidden',
    test: 'src/tests/unit/scrollbar-ink.test.ts',
    why:
      '이름이 셋(scrollbar-hide / no-scrollbar / noscroll)에 즉석 표기까지 섞여 있었고, 즉석 표기 몇은 ' +
      '웹킷만 끄고 scrollbar-width 를 빼먹어 파이어폭스에서만 막대가 남았다. 표기는 하나로 고정한다.',
  },
  {
    name: '지도 검색 — 결과 핀보다 지명 지오코딩을 먼저 한다(목록과 지도가 다른 도시)',
    file: 'src/pages/restaurant-map/pan-to-region.ts',
    find: '  if (fitToPins(map, pins)) return true\n  return panToPlaceQuery(map, query)',
    replace: '  const geo = await panToPlaceQuery(map, query)\n  return geo || fitToPins(map, pins)',
    test: 'src/tests/unit/map-search-follows-results.test.ts',
    why:
      '2026-09-03 대표 신고 "검색을 했을 때 무관한 지도 위치가 떠. 심각한 문제야". `커트` 결과는 동탄 2건인데 ' +
      '지도는 인천 부평으로 갔다 — 카카오 장소검색이 "커트"에 걸리는 아무 상호를 물어다 주기 때문. ' +
      '지도는 검색 결과를 따라가야 하고, 지명 해석은 결과가 0일 때만이다.',
  },
  {
    name: '지도 검색 — 서버 검색이 끝나기 전에 지명으로 단정한다',
    file: 'src/pages/restaurant-map/useSearchPan.ts',
    find: '    if (pins.length === 0 && resultsReadyFor !== key) return',
    replace: '',
    test: 'src/tests/unit/map-search-follows-results.test.ts',
    why:
      '클라가 들고 있는 딜만으로는 0건이어도 서버 q검색이 곧 결과를 준다. 그 사이에 지명으로 날아가면 ' +
      '결과가 도착해도 지도는 이미 엉뚱한 도시에 가 있다.',
  },
  {
    name: '홈 히어로 — 사진 소스가 하드로드 시드 하나로 되돌아간다(새로고침해야 보임)',
    file: 'src/components/home/useHeroPhoto.ts',
    find: 'for (const [, data] of qc.getQueriesData({ queryKey: FEED_PREFIX })) {',
    replace: 'for (const [, data] of [] as [unknown, unknown][]) {',
    test: 'src/tests/unit/hero-photo-source.test.ts',
    why:
      '2026-09-03 대표 신고 "히어로 이미지가 항상 새로고침을 해야 보이네..? 심각해". 사진 출처가 ' +
      '`__SSR_INITIAL_MAIN__` 시드 하나뿐이었는데 그 시드는 `/` **하드로드에서만** 문서에 들어간다. ' +
      '앱 안에서 홈 탭으로 들어오면 색면만 남았고 에러가 없어 아무도 몰랐다(어드민 히어로 배너 0건이라 ' +
      '대안도 없었다 — 라이브 실측).',
  },
  {
    name: '숙소 목록 — 카드가 다시 갈린다(네 번째 세대)',
    file: 'src/pages/StaysSearchPage.tsx',
    find: '<GroupBuyFeedCard',
    replace: '<div',
    test: 'src/tests/unit/urshop-card-unify.test.ts',
    why:
      '2026-09-03 대표 "여기 UI도 통일화 해야지". 숙소 목록은 테두리 카드 + hover 그림자 + 사진 위 배지 2개 ' +
      '+ 편의시설 pill 로 **네 번째 카드 세대**였다. 각 세대는 따로 보면 멀쩡해서 나란히 놓고 봐야만 드러난다.',
  },
  {
    name: '숙소 카드 — 날짜·인원을 잃는다(상세가 오늘 날짜로 다시 잡아 요금이 달라짐)',
    file: 'src/shared/stays-list.ts',
    find: '?check_in=${checkIn}&check_out=${checkOut}&guests=${guests}',
    replace: '',
    test: 'src/tests/unit/urshop-card-unify.test.ts',
    why:
      '카드 통일에서 조용히 빠지기 쉬운 자리. 화면엔 149,000원인데 상세는 다른 날짜 요금을 보여준다 — ' +
      '에러가 안 나고 사용자가 결제 직전에야 안다.',
  },
  {
    name: '유어샵 내 상품 — 옛 대표색 카드로 되돌아간다(같은 상품이 홈과 달라 보임)',
    file: 'src/pages/SellerPublicPage.tsx',
    find: '<GroupBuyFeedCard',
    replace: '<BrowseProductCard',
    test: 'src/tests/unit/urshop-card-unify.test.ts',
    why:
      '2026-09-03 대표 "홈 카드로 동일해야지 — 안 A". 8-27 유어샵 통일에서 **내 상품 그리드만 빠져** ' +
      '같은 상품이 홈에서는 사진+맨 텍스트, 유어샵에서는 사진 대표색 색면 카드(+사진 위 그라디언트, ' +
      '코랄 할인율)로 나왔다. 카드가 두 벌이면 반드시 갈린다 — 이 레포가 세 번째로 겪은 자리.',
  },
  {
    name: '딜 카드 격자 — 세로 간격이 다시 가로와 같아진다(카드 경계가 안 읽힌다)',
    file: 'src/shared/deal-card-grid.ts',
    find: "'gap-x-3 gap-y-8 lg:gap-x-3 lg:gap-y-8'", // 🔄 2026-11-03 공백 체계(PC 가로 16→12)
    replace: "'gap-x-3 gap-y-3 lg:gap-x-3 lg:gap-y-3'",
    test: 'src/tests/unit/deal-card-grid-gap.test.ts',
    why:
      '2026-09-03 대표 "이용권 간의 세로폭이 있어야할 것 같은데" → 안 1 확정. 카드 안 여백이 2~8px 인데 ' +
      '카드 사이가 12px 이면 안팎 차이가 없어 어디까지가 한 카드인지 안 끊긴다. 세로만 24px 로 벌린다.',
  },
  {
    name: '딜 카드 격자 — 한 화면만 간격을 손으로 적어 갈린다',
    file: 'src/pages/WishlistPage.tsx',
    find: 'xl:grid-cols-4 ${DEAL_GRID_GAP}`',
    replace: 'xl:grid-cols-4 gap-3`',
    test: 'src/tests/unit/deal-card-grid-gap.test.ts',
    why:
      '이 카드는 홈·찜·유어샵·편성 섹션이 같이 쓴다. 격자마다 gap 을 손으로 적으면 같은 상품이 화면마다 ' +
      '다른 간격으로 놓인다 — 카드 자체로 이미 한 번 겪은 일(홈 섹션 카드 ↔ 피드 카드가 두 벌이었다).',
  },
  {
    name: '지도 오버레이 — light-island 가 빠져 흰 검색창에 흰 글자',
    file: 'src/pages/restaurant-map/MapTopBar.tsx',
    find: "'light-island lg:hidden absolute top-0 left-0 right-0 z-40 px-3 pt-3 pointer-events-none'",
    replace: "'lg:hidden absolute top-0 left-0 right-0 z-40 px-3 pt-3 pointer-events-none'",
    test: 'src/tests/unit/light-island-inputs.test.ts',
    why:
      '2026-09-03 대표 신고 "글자가 또 하얘". 전역 .dark input(0,5,1)이 text-gray-900(0,1,0)을 언제나 ' +
      '이겨서, light-island 가 없으면 흰 검색창 글자가 다크에서 gray-100 이 된다(실측 대비 1.1:1). ' +
      'light-fixed 주석은 가드 면제일 뿐 런타임 효력이 없다.',
  },
  {
    name: '지도 패널 — 테마 대응이 사라진다(패널까지 light-island)',
    file: 'src/pages/restaurant-map/MapTopBar.tsx',
    find: "? 'hidden lg:block px-3 pt-3 pb-2 space-y-2 border-b border-gray-100 dark:border-[#2C2F35]'",
    replace: "? 'light-island hidden lg:block px-3 pt-3 pb-2.5 space-y-2 border-b border-gray-100'",
    test: 'src/tests/unit/light-island-inputs.test.ts',
    why: 'PC 리스트 패널은 지도 위가 아니라 앱 안이라 테마를 따라야 한다. 섬을 남발하면 다크에서 흰 덩어리가 된다.',
  },
  {
    name: 'light-island — placeholder/autofill 규칙에서 다시 빠진다',
    file: 'src/index.css',
    find: ".light-island input::placeholder, .light-island textarea::placeholder {",
    replace: ".light-island-DISABLED input::placeholder, .light-island-DISABLED textarea::placeholder {",
    test: 'src/tests/unit/light-island-inputs.test.ts',
    why:
      '색 규칙에만 있고 placeholder/autofill 에 빠져 있던 것이 2026-09-03 실측으로 드러났다. ' +
      '하나라도 빠지면 그 상태(빈 입력·자동완성)만 다크색으로 남는다.',
  },
  {
    name: 'PC 홈 히어로 — 위치 컨트롤이 다시 칩 둘로 쪼개진다',
    file: 'src/pages/pc-home/PcHomeLocationBar.tsx',
    find: "row: 'inline-flex items-stretch h-8 rounded-full overflow-hidden bg-white text-[#16181C]'",
    replace: "row: 'flex items-center gap-2'",
    test: 'src/tests/unit/pc-home-hero-controls.test.ts',
    why:
      '2026-09-03 대표 "AI 느낌" 의 정체는 위계 부재였다. "어디를 볼까" 하나의 일이 같은 무게 알약 ' +
      '둘로 쪼개지면 다시 그 화면이 된다.',
  },
  {
    name: 'PC 홈 히어로 — 흰 칩이 블루 버튼과 같은 높이가 된다',
    file: 'src/pages/pc-home/PcHomeLocationBar.tsx',
    find: 'inline-flex items-stretch h-8 rounded-full',
    replace: 'inline-flex items-stretch h-[38px] rounded-full',
    test: 'src/tests/unit/pc-home-hero-controls.test.ts',
    why:
      '대표 확정 "한 단계 작게". 같은 높이면 화면에서 가장 밝은 흰 덩어리가 주 행동(블루)보다 먼저 ' +
      '읽혀 위계가 뒤집힌다.',
  },
  {
    name: 'PC 홈 히어로 — 주 행동이 다시 테두리 고스트 알약이 된다',
    file: 'src/components/home/HomeHeroDefault.tsx',
    find: 'rounded-full bg-brand text-white text-[13px] font-medium hover:bg-[#1557C8]',
    replace: 'rounded-full border border-white/25 text-white text-[13px] font-medium hover:bg-white/10',
    test: 'src/tests/unit/pc-home-hero-controls.test.ts',
    why: '표면 규칙 ② 강조색 하나, 자리 셋 — 히어로에서 그 자리는 주 행동이다. 블루가 빠지면 넷 다 같은 무게로 돌아간다.',
  },
  {
    name: '홈 패널 라이트 섬 — darkMode variant 에서 예외가 사라진다',
    file: 'tailwind.config.js',
    find: "&:is(.dark *):not(.light-island *)",
    replace: "&:is(.dark *)",
    test: 'src/tests/unit/home-panel-light-island.test.ts',
    why: '2026-09-02 대표 확정 안A. 예외가 사라지면 패널 안 dark: 유틸이 다시 켜져 흰 패널 위에 흰 글자가 뜬다.',
  },
  {
    // 🔁 2026-10-12 **뒤집어 재조준** — 대표 확정으로 홈 패널이 테마를 따르게 됐다(09-02 "안 A" 대체).
    //   종전 결함("섬이 빠진다")이 이제 **정답**이라 그대로 두면 이 주입은 아무것도 검증하지 않는다.
    //   결함 방향만 반대로 돌린다: 섬이 **돌아오면** 다크에서 흰 판이 되살아난다.
    name: '홈 패널 — light-island 가 돌아와 다크에서 흰 판이 된다',
    file: 'src/pages/pc-home/PcHomePage.tsx',
    find: 'className="ur-home-panel !mb-0 flex gap-8 items-start"',
    replace: 'className="ur-home-panel !mb-0 flex gap-8 items-start light-island"',
    test: 'src/tests/unit/home-panel-light-island.test.ts',
    why: '섬을 붙이면 --surface 가 #FFFFFF 로 되박히고 안쪽 dark: 가 전부 꺼진다 = 되돌림의 증상 그 자체.',
  },
  {
    name: '🎫 이용권 리뷰가 다시 "구매만 하면" 쓸 수 있게 된다',
    file: 'src/features/reviews/api/review-eligibility.ts',
    find: "AND user_id = ? AND status = 'used' ORDER BY used_at DESC LIMIT 1",
    replace: "AND user_id = ? AND status IN ('unused','used') ORDER BY used_at DESC LIMIT 1",
    test: 'src/tests/unit/review-requires-voucher-use.test.ts',
    why:
      '이용권은 결제 즉시 주문이 DONE 이라 구매 기준으로는 매장에 가기 전에도 리뷰와 리워드가 났다. ' +
      '분기 하나가 죽으면 소리 없이 그 상태로 돌아간다.',
  },
  {
    name: '🎫 리뷰 이용권 게이트가 카테고리 조건을 잃어 배송 상품 구매자가 리뷰를 영영 못 쓴다',
    file: 'src/features/reviews/api/review-eligibility.ts',
    find: "getProductFlow(prod) === 'group_buy_toss' && isVoucherCategory(prod.category)",
    replace: "getProductFlow(prod) === 'group_buy_toss'",
    test: 'src/tests/unit/review-requires-voucher-use.test.ts',
    why:
      'migration 0146 이 `group_buy_status` 에 **모든 상품 DEFAULT active** 를 박아, 결제수단 판정만으로는 ' +
      '배송되는 물건까지 이용권으로 분류된다(2026-09-02 라이브 실측 8건 — 한우 등심·참기름·명란젓·밀키트· ' +
      '쌀조청·갈치·Canvas Tote Bag). 매장에서 쓸 일이 없으니 `used` 가 될 수 없고 ⇒ 리뷰가 **영구 차단**된다. ' +
      '첫 판이 실제로 그 상태로 배포됐다.',
  },
  {
    name: '🎫 리뷰 이용권 조회가 발급과 다른 user_id 정규화로 돌아간다',
    file: 'src/features/reviews/api/review-eligibility.ts',
    find: 'const voucherUserId = await resolveUserIdString(DB, userId, isDbId)',
    replace: 'const voucherUserId = String(userId)',
    test: 'src/tests/unit/review-requires-voucher-use.test.ts',
    why:
      '발급(`group-buy.routes`)은 `resolveUserIdString` 로 쓴다. 읽기만 raw 로 돌아가면 정규화가 갈리는 ' +
      '계정에서 **자기 이용권을 못 찾아** 매장에 다녀온 사람이 리뷰를 못 쓴다 — 에러가 아니라 "안 다녀온 것" 으로 보인다.',
  },
  {
    name: '🎫 리뷰 자격 조회 실패가 다시 "자격 없음" 으로 위장한다',
    file: 'src/features/reviews/api/review-eligibility.ts',
    find: "        error_code: 'REVIEW_ELIGIBILITY_UNAVAILABLE',",
    replace: "        error_code: 'VOUCHER_NOT_USED',",
    test: 'src/tests/unit/review-requires-voucher-use.test.ts',
    why:
      '조회 자체가 실패한 것(테이블 부재·일시 오류)을 403 자격 없음으로 말하면, 매장에 다녀온 사용자가 ' +
      '"다녀오라" 는 문구를 본다. 원인을 알 길이 없는 문구라 문의조차 못 한다 — 503 으로 갈라야 한다.',
  },
  {
    name: '🎟️ 발송 실패한 교환권을 다시 "내 교환권" 으로 센다',
    file: 'src/pages/user-profile/useMyCounts.ts',
    find: "isGifticonVoucher(v) && isUsableWalletItem(v)).length",
    replace: "isGifticonVoucher(v) && v.status === 'unused').length",
    test: 'src/tests/unit/gifticon-failed-not-counted.test.tsx',
    why:
      '대표가 지목한 숫자가 정확히 이것이다 — 문자조차 못 받은 교환권을 "내 교환권 1" 로 말하면 거짓이다. ' +
      'KT 병합이 발송 실패를 status:unused 로 눌러 담기 때문에 kt_status 를 안 보면 되살아난다. ' +
      '⚠️ 이 항목은 되돌려-검증에서 **처음엔 통과했다** — 지갑 페이지만 테스트하고 이 카운트를 안 봤다. ' +
      '🩸 2026-10-07 재조준: 그 줄이 `!isFailedGifticon(v)` → `isUsableWalletItem(v)` 로 바뀌어 앵커가 ' +
      '사라졌다(술어를 SSOT 로 합치면서). **불변식은 그대로 살아 있다** — 상태만 보고 실패분을 안 거르면 ' +
      '다시 되살아난다. 주입은 그 모양으로 옮겼다.',
  },
  {
    name: '🎟️ 교환권 지갑이 발송 실패분을 다시 사용가능·합계에 넣는다',
    file: 'src/pages/MyGifticonsPage.tsx',
    find: '  const owned = items.filter(v => !isFailedGifticon(v))',
    replace: '  const owned = items.filter(() => true)',
    test: 'src/tests/unit/gifticon-failed-not-counted.test.tsx',
    why:
      "실패분이 '사용 가능 N장' 과 상단 딜 합계에 섞이면 쓸 수 없는 것을 자산으로 표시하는 것이다. " +
      '카드는 계속 보여야 하지만(문의 경로) 세면 안 된다.',
  },
  {
    name: '📝 리뷰 버튼이 다시 글자 수로 hard-disable (잠기면 아무도 이유를 모른다)',
    file: 'src/pages/product-detail/ProductReviews.tsx',
    find: '          disabled={submitting}',
    replace: '          disabled={content.length < MIN_REVIEW_LEN || submitting}',
    test: 'src/tests/unit/review-gate-clicktime.test.tsx',
    why:
      '대표 신고가 정확히 이 상태였다 — 10자 이상인데 흐릿한 비활성. 클라 state 에 버튼을 묶으면 ' +
      'IME·재렌더·캐시와 desync 되는 순간 버튼이 잠기고, 잠긴 버튼은 이유를 말할 방법이 없다. ' +
      '2026-06-26 TossPaymentWidget 이 같은 사고를 내고 클릭-시점 검증으로 옮겼다.',
  },
  {
    name: '🎫 리뷰 자격을 미리 알리지 않고 다 쓴 뒤에 거절한다',
    file: 'src/pages/product-detail/ProductReviews.tsx',
    find: "              const r = await api.get(`/api/reviews/product/${productId}/eligibility`)",
    replace: '              const r = { data: { data: { ok: true } } }',
    test: 'src/tests/unit/review-gate-clicktime.test.tsx',
    why:
      '대표 지시 — "이용권 사용해야 리뷰 쓸 수 있게 해야지". 미리 안 물으면 사용자는 별점 고르고 ' +
      '사진 붙이고 열 줄 쓴 다음에야 안 된다는 걸 안다. 그 헛수고가 이 조회 한 번의 값이다.',
  },
  {
    name: '📝 서버 거절 사유가 토스트로만 간다 (화면 맨 위 — 리뷰 폼은 맨 아래)',
    file: 'src/pages/product-detail/ProductReviews.tsx',
    find: '                setHint(msg)',
    replace: '                void msg',
    test: 'src/tests/unit/review-gate-clicktime.test.tsx',
    why:
      '토스트는 `fixed top-4` 다. 리뷰 폼은 페이지 맨 아래이고 모바일은 키보드까지 올라와 있어 ' +
      '사용자에겐 "아무 일도 안 일어났다" 로 보인다 — 대표가 "안 눌러진다" 고 읽은 것이 이것일 수 있다.',
  },
  {
    name: '🔎 검색이 다시 접두사 매칭으로 — 단어 안쪽을 못 찾는다',
    file: 'src/features/products/repositories/search-query.ts',
    find: '      const like = `%${escapeLike(v)}%`',
    replace: '      const like = `${escapeLike(v)}%`',
    test: 'src/tests/unit/search-engine-rebuild.test.ts',
    why:
      '라이브가 정확히 이 상태였다(porter FTS 접두사 매칭) — `돈가스` 로 "치즈돈가스 2인 세트" 를 ' +
      '못 찾아 0건이었다. 한국어 상품명은 낱말이 붙어 있어 접두사만으로는 대부분 못 잡는다.',
  },
  {
    name: '🔎 검색 대상에서 매장명이 빠진다 (이용권은 매장이 본질)',
    file: 'src/features/products/repositories/search-query.ts',
    find: "export const SEARCH_COLUMNS = ['name', 'restaurant_name', 'restaurant_address', 'description', 'category'] as const",
    replace: "export const SEARCH_COLUMNS = ['name', 'restaurant_address', 'description', 'category'] as const",
    test: 'src/tests/unit/search-engine-rebuild.test.ts',
    why:
      '옛 FTS 인덱스가 이 상태였다 — name/description/category 만 담아 **매장명으로는 검색이 안 됐다.** ' +
      '"홍대돈가스" 처럼 매장으로 찾는 것이 이용권 검색의 절반인데 그 절반이 없었다.',
  },
  {
    name: '📝 검색 기록이 라이브에 없는 컬럼으로 쓴다 (search_logs 0행)',
    file: 'src/features/products/repositories/ProductRepository.ts',
    find: 'INSERT INTO search_logs (user_id, query, result_count, created_at)',
    replace: 'INSERT INTO search_logs (user_id, search_query, results_count, created_at)',
    test: 'src/tests/unit/search-category-words-and-log-2026-11-02.test.ts',
    why: '2026-11-02 실측 — 이 모양이라 INSERT 가 매번 실패하고 catch 가 삼켜 검색 기록이 한 줄도 없었다.',
  },
  {
    name: '🏷️ 분류 이름(숙소)으로 검색하면 0건',
    file: 'src/features/products/repositories/search-query.ts',
    find: "  숙소: 'stay_voucher', ",
    replace: '  ',
    test: 'src/tests/unit/search-category-words-and-log-2026-11-02.test.ts',
    why: '화면 분류 버튼이 숙소인데 그 말로 검색하면 0건이었다(숙소 이용권 20개가 있는데).',
  },
  {
    name: '📍 검색 대상에서 매장 주소가 빠진다 (지역 검색 전멸)',
    file: 'src/features/products/repositories/search-query.ts',
    find: "export const SEARCH_COLUMNS = ['name', 'restaurant_name', 'restaurant_address', 'description', 'category'] as const",
    replace: "export const SEARCH_COLUMNS = ['name', 'restaurant_name', 'description', 'category'] as const",
    test: 'src/tests/unit/search-region-address-2026-11-02.test.ts',
    why:
      '2026-11-02 대표 신고 — "부산" 검색에 이용권이 안 나왔다. 주소를 안 봐서 부산 매장 7개 중 1개만 걸렸다.',
  },
  {
    name: '📍 시·도 이름을 주소 어디서든 맞춘다 (대구 → 해운대구 오매칭)',
    file: 'src/features/products/repositories/search-query.ts',
    find: "whereParams.push(`${escapeLike(v)}%`, `% ${escapeLike(v)}%`)",
    replace: "whereParams.push(like, like)",
    test: 'src/tests/unit/search-region-address-2026-11-02.test.ts',
    why:
      '짧은 지명은 서로 겹친다 — `%대구%` 가 `부산 해운대구 …` 를 잡는다. 시·도는 주소의 낱말 첫머리에서만 맞춘다.',
  },
  {
    name: '📍 검색 화면이 scope 를 안 보낸다 (이용권·교환권·쇼핑이 다시 섞여 온다)',
    file: 'src/hooks/useSearch.ts',
    find: 'limit: String(SEARCH_PAGE_SIZE), scope })',
    replace: 'limit: String(SEARCH_PAGE_SIZE) })',
    test: 'src/tests/unit/search-region-address-2026-11-02.test.ts',
    why: '섞인 50개를 화면이 거르면 넓은 검색어(서울)는 첫 장의 일부만 이용권이다.',
  },
  {
    name: '📍 랭킹 검색이 이용권 범위를 무시한다',
    file: 'src/features/products/repositories/ProductRepository.ts',
    find: 'if (filter.voucherOnly) sql += ` AND COALESCE(p.deal_only, 0) = 0 AND p.category IN (${VOUCHER_CATEGORY_SQL_IN})`',
    replace: 'if (false) sql += ``',
    test: 'src/tests/unit/search-region-address-2026-11-02.test.ts',
    why: '라우트가 voucherOnly 를 세워도 SQL 이 안 거르면 범위가 조용히 사라진다.',
  },
  {
    name: '🎫 검색 결과가 다시 쇼핑 카드로 (이용권에 장바구니·무료배송 UI)',
    file: 'src/pages/SearchPage.tsx',
    find: "import RestaurantRow from '@/pages/restaurant-map/RestaurantRow'",
    replace: "import ProductCard from '@/components/search/ProductCard'",
    test: 'src/tests/unit/search-engine-rebuild.test.ts',
    why:
      '결과는 이용권만인데 그리는 옷이 배송 상품 것이었다(대표 신고). 홈과 같은 행을 쓰지 않으면 ' +
      '두 표면이 갈리고, 다음 사람은 어느 쪽이 정본인지 알 수 없다.',
  },
  {
    name: '🎟️ 이용권 셀프 사용 기본값이 다시 self_free 로 (설정 안 한 매장 전부 무방비)',
    file: 'src/worker/utils/redemption-settings.ts',
    find: "export const DEFAULT_REDEMPTION_MODE: RedemptionMode = 'store_code'",
    replace: "export const DEFAULT_REDEMPTION_MODE: RedemptionMode = 'self_free'",
    test: 'src/tests/unit/voucher-redeem-and-photos.test.ts',
    why:
      '2026-09-03 대표 확정 — "우리는 QR 아니면 매장 확인코드야". 기본이 느슨하면 사장님이 아무것도 ' +
      '안 한 매장에서 손님이 **집에서도 이용권을 소각**할 수 있다. 실제로 그 상태로 라이브에 있었다.',
  },
  {
    name: '🎟️ 판매자 없는 상품이 다시 셀프 사용 게이트를 통째로 건너뛴다',
    file: 'src/features/group-buy/api/group-buy-public.routes.ts',
    find: "; if (pre.status === 'unused') {",
    replace: "; if (pre.seller_id != null && pre.status === 'unused') {",
    test: 'src/tests/unit/voucher-redeem-and-photos.test.ts',
    why:
      '`seller_id != null` 조건 하나가 데모 이용권 100개 전량을 무방비로 두고 있었다. 게이트가 ' +
      '있는 것과 도달하는 것은 다른 일이다 — 조건이 되살아나면 조용히 그 상태로 돌아간다.',
  },
  {
    name: '🎟️ 셀프 사용 라우트가 게이트를 부르고도 거절을 무시한다',
    file: 'src/features/group-buy/api/group-buy-public.routes.ts',
    find: '        if (!gate.ok) return c.json({ success: false, code: gate.code, error: gate.error }, gate.status)',
    replace: '        void gate',
    test: 'src/tests/unit/voucher-redeem-and-photos.test.ts',
    why:
      '게이트를 별도 파일(self-redeem-gate)로 뽑고 나면 **배선이 눈에 안 보인다** — 판정을 부르고도 ' +
      '반환하지 않으면 라우트는 그대로 통과시킨다. 판정 로직이 아무리 옳아도 결과가 같다.',
  },
  {
    name: '🖼️ 커버 이관이 다시 갤러리 첫 칸을 안 고쳐 같은 사진이 두 장이 된다',
    file: 'src/worker/cron/demo-image-rehost.ts',
    find: 'const nextImages = replaceGalleryUrl(row.images, row.image_url, hosted)',
    replace: 'const nextImages: string | null = null',
    test: 'src/tests/unit/voucher-redeem-and-photos.test.ts',
    why:
      '`images[0]` 은 저장 시점의 커버인데 이관이 `image_url` 만 바꾸면 둘이 갈린다. R2 키가 랜덤 ' +
      'UUID 라 표시 쪽에선 사본임을 알 길이 없다 — 실측 활성 이용권 100개 중 99개가 그 상태였다.',
  },
  {
    name: '🖼️ 갤러리 정리 패스가 다시 넓게 골라 40건에서 조용히 멈춘다',
    file: 'src/worker/cron/demo-image-rehost.ts',
    find: "        AND json_extract(images, '$[0]') LIKE 'http%'`",
    replace: "        AND images LIKE '%http%'`",
    test: 'src/tests/unit/voucher-redeem-and-photos.test.ts',
    why:
      '갤러리는 3~5장이라 첫 칸을 고쳐도 뒤쪽 외부 주소 때문에 행이 후보로 남는다. 그렇게 고쳐진 ' +
      '행이 ORDER BY 창 앞자리를 채우다 40개를 넘기면 창 전체가 no-op — 에러 없이 멈춘다.',
  },
  {
    name: '🖼️ 갤러리 정리 패스가 R2 바인딩 조기반환 뒤로 밀린다 (영영 안 돎)',
    file: 'src/worker/cron/demo-image-rehost.ts',
    find: '  const gal = await repairGalleryCoverDrift(env).catch(() => ({ scanned: 0, fixed: 0, remaining: -1 }))',
    replace: '  const gal = { scanned: 0, fixed: 0, remaining: -1 }',
    test: 'src/tests/unit/voucher-redeem-and-photos.test.ts',
    why:
      '정리는 주소만 맞추는 DB 작업이라 버킷이 필요 없다. 조기반환 뒤에 두면 바인딩 없는 배포에서 ' +
      '한 번도 안 돈다 — 같은 자리에서 이관이 넉 달간 죽어 있던 전례가 이 파일 주석에 있다.',
  },
  {
    name: '📝 리뷰 최소 글자 안내가 사라져 버튼이 왜 안 눌리는지 아무도 모른다',
    file: 'src/pages/product-detail/ProductReviews.tsx',
    find: "          {content.length < MIN_REVIEW_LEN && t('reviews.minLength', {",
    replace: "          {false && t('reviews.minLength', {",
    test: 'src/tests/unit/voucher-redeem-and-photos.test.ts',
    why:
      '2026-09-03 대표 신고 — 두 글자 쓰고 "버튼이 아예 안 눌러진다". 규칙은 타당하지만 이유를 ' +
      '안 쓰면 사용자는 고장으로 읽고 떠나므로, 그 뒤에 붙는 서버 판정 문구를 볼 기회조차 없다.',
  },
  {
    name: '🎫 리뷰 라우트가 자격 판정을 부르고도 판정을 무시한다',
    file: 'src/features/reviews/api/reviews.routes.ts',
    find: '    if (!verdict.ok) {',
    replace: '    if (false) {',
    test: 'src/tests/unit/review-requires-voucher-use.test.ts',
    why:
      '판정을 모듈로 분리한 대가는 **배선이 눈에 안 보인다**는 것이다. 호출은 남고 판정만 죽으면 ' +
      '게이트가 통째로 사라지는데 에러도 로그도 없다 — 이 레포가 반복해 만난 "실패가 아니라 조용한 부재".',
  },
  {
    name: '🎫 담기 토스트가 409(이미 담김)를 다시 "오류" 로 보고한다',
    file: 'src/features/curator/hooks/usePinAction.ts',
    find: "      if (code === 'ALREADY_PINNED') {\n        const copied = await copyShareLink(productId, (user as { handle?: string })?.handle, user.id)\n        toast.info(MSG.already + (copied ? MSG.linkCopied : ''))\n      } else toast.error(error && error.length <= 30 ? error : MSG.failed)",
    replace: '      toast.error(MSG.failed)',
    test: 'src/tests/unit/consumer-popups-dark.test.ts',
    why:
      '서버 409 + ALREADY_PINNED 는 axios 가 throw 하므로 catch 안에서 읽어야 한다. 이 분기가 사라지면 ' +
      '이미 담은 상품을 또 누른 사용자에게 "오류" 가 뜬다 — 2026-09-02 대표 신고의 본체.',
  },
  {
    name: '🎫 리뷰 textarea 다크 배경이 다시 빠진다 (흰 바탕에 흰 글자)',
    file: 'src/pages/product-detail/ProductReviews.tsx',
    // 🔀 2026-09-15: 〃
    find: 'bg-warm text-[15px] text-gray-900 dark:text-white',
    replace: 'text-[15px] text-gray-900 dark:text-white',
    test: 'src/tests/unit/consumer-popups-dark.test.ts',
    why:
      '전역 `.dark textarea{color:gray-100}` 가 글자를 흰색으로 만들므로 배경이 없으면 브라우저 기본 흰 바탕에 ' +
      '흰 글자다. 테마 가드는 bg 토큰의 짝만 보고 "bg 가 아예 없음" 은 못 본다.',
  },
  {
    name: '🎫 장바구니 래퍼가 다시 라이트 단독 배경 (다크에서 화면 절반 회색)',
    file: 'src/shared/cart-page.ts', // 🧺 2026-11-10 뿌리 클래스가 SSOT 로 옮겨갔다(서버 첫 화면과 공유)
    // 🔀 2026-09-15: 〃
    find: "min-h-[100dvh] bg-warm'",
    replace: "min-h-[100dvh] bg-[#F4F4F4]'",
    test: 'src/tests/unit/consumer-popups-dark.test.ts',
    why:
      '장바구니 로그인 래퍼 하나만 dark: 가 없어 빈 장바구니 아래가 회색으로 남았다. 같은 파일의 다른 래퍼는 ' +
      '전부 짝이 있어서 눈으로는 안 잡힌다.',
  },
  {
    name: '🏨 숙소 달력 연박이 다시 막힌다 (체크아웃 단계가 죽음)',
    file: 'src/pages/stay-detail/StayDateGuestPicker.tsx',
    find: "  if (phase === 'out' && day > draftIn) return { draftIn, draftOut: day, phase: 'in' }",
    replace: '',
    test: 'src/tests/unit/stay-detail-pc-booking-panel.test.ts',
    why:
      '초기값이 늘 체크인+1박이라 "범위가 잡혔으면 새 체크인" 규칙으로는 체크아웃을 영영 못 찍었다. ' +
      '이 한 줄이 없으면 그 상태로 돌아가는데 화면에선 에러가 없다.',
  },
  {
    name: '🏨 숙소 달력이 다시 카카오맵 아래로 깔린다 (아사이드 z 제거)',
    file: 'src/pages/StayDetailPage.tsx',
    find: 'lg:sticky lg:top-[116px] lg:z-20">',
    replace: 'lg:sticky lg:top-[116px]">',
    test: 'src/tests/unit/stay-detail-pc-booking-panel.test.ts',
    why:
      'sticky 는 스택 컨텍스트를 만들고 z 가 없으면 지도 레이어(z≥1) 아래로 깔린다. 클래스 하나라 ' +
      '정리하다 지우기 쉽다.',
  },
  {
    name: '🗓️ 에이전시 위험 집계가 마감 기준으로 회귀 — 영구히 0 만 내는 지표',
    file: 'src/worker/routes/disputes.routes.ts',
    find: '        SELECT COUNT(*) AS active_count\n        FROM products p',
    replace: '        SELECT\n          COUNT(*) AS active_count,\n          SUM(CASE WHEN p.group_buy_deadline < ? THEN 1 ELSE 0 END) AS at_risk_count\n        FROM products p',
    test: 'src/tests/unit/no-deadline-sort.test.ts',
    why: '마감이 없어졌으므로 NULL 비교라 언제나 0 이다. 크래시가 아니라 조용한 부재 — 화면은 멀쩡해 보인다.',
  },
  {
    name: "🗓️ 홈·지도 피드 카드에 '마감 임박' 빨간 배지가 부활",
    file: 'src/pages/main-home/GroupBuyFeedCard.tsx',
    find: '  const brandName = p.brand_name',
    replace: "  const remaining = p.expires_at ? '\ub9c8\uac10 3\uc2dc\uac04' : null\n  const isUrgent = !!remaining\n  const brandName = p.brand_name",
    test: 'src/tests/unit/no-deadline-sort.test.ts',
    why: "리스트 API 가 판매 마감을 `p.group_buy_deadline AS expires_at` 으로 **이름을 바꿔** 내려서, 카드 코드만 보면 사용 기한처럼 읽힌다(원 필드명으로 grep 하면 안 걸린다). 게다가 시간·분 단위일 때만 떠서 평소엔 보이지도 않는다 — 2026-09-07 실측으로 09-09 부터 24시간만 켜질 예정이던 것을 잡았다.",
  },
  // 🌇 2026-09-05 에이전시 일몰 — `AgencyGroupBuyAlert.tsx` 주입 항목 삭제(파일이 없어졌다).
  //    그 불변식은 `no-deadline-sort.test.ts` 의 **파일 부재** 단언이 더 강하게 대신한다.
  {
    name: '🗓️ 찜 목록에 하는 일이 없는 \'마감 임박\' 정렬 칩이 부활',
    file: 'src/pages/wishlist/WishlistParts.tsx',
    find: "  { key: 'discount', label: '할인율', pcOnly: true },",
    replace: "  { key: 'deadline', label: '마감 임박' },\n  { key: 'discount', label: '할인율', pcOnly: true },",
    test: 'src/tests/unit/wishlist-signals.test.ts',
    why: '마감이 없으니 남은 일수가 전부 null = 정렬이 전부 동점 → 눌러도 순서가 그대로다. 하는 일이 없는 칩.',
  },
  {
    name: '🗓️ 찜 신호 모듈에 마감 정렬 키가 되살아난다',
    file: 'src/pages/wishlist/wishlist-signals.ts',
    find: "export type WishlistSort = 'recent' | 'drop' | 'discount'",
    replace: "export type WishlistSort = 'recent' | 'drop' | 'deadline' | 'discount'",
    test: 'src/tests/unit/wishlist-signals.test.ts',
    why: '타입이 먼저 살아나면 칩과 분기가 따라 들어온다 — 되살아나는 입구다.',
  },
  {
    name: '🪦 서버 라우트 중복 가드가 2겹 중복을 놓친다 (실제 사고가 딱 2겹이었다)',
    file: 'scripts/check-duplicate-hono-routes.mjs',
    find: 'if (at.length > 1) violations.push',
    replace: 'if (at.length > 2) violations.push',
    test: 'src/tests/unit/duplicate-hono-routes-2026-09-05.test.ts',
    why:
      '오늘 찾은 실제 중복은 정확히 **2겹**이었다(GET /products/:id). 임계를 하나만 올리면 그 사고가 ' +
      '그대로 통과한다. ⚠️ 오탐 필터(앵커·라우터명·경로 접두)는 서로 겹쳐 있어 하나 빼도 안 무너지므로 ' +
      '(실측 확인) 주입 지점으로 쓸 수 없다 — 판정 임계가 이 가드의 유일한 단일 실패점이다.',
  },
  {
    name: '💰 소개비 저장이 다시 등록 화면 전용이 된다 (한번 정하면 못 바꿈)',
    file: 'src/features/seller/api/seller-orders.routes.ts',
    find: `    // 💰 2026-09-05 (대표 확정 플로우 — 소개비는 매장이 정한다): 수정 화면에서도 변경 가능하게.
    await applySellerPromoRate(db, productId, sellerId, body)`,
    replace: '',
    test: 'src/tests/unit/promo-lever-manage-2026-09-05.test.ts',
    why:
      '가격·재고는 다 고칠 수 있는데 마케팅 예산만 못 고치는 상태로 되돌아간다. 화면은 그대로 ' +
      '입력을 받고 저장 성공처럼 보이므로 매장 입장에선 "바꿨는데 안 바뀐다" 가 된다.',
  },
  {
    name: '🚨 소개비 게이트가 사라진다 (매장이 건 소개비를 유어딜이 문다)',
    file: 'src/worker/utils/seller-promo-rate.ts',
    find: "if (gate?.value !== 'true' || !Number.isFinite(rate) || rate < 0 || rate > 0.5) return",
    replace: 'if (!Number.isFinite(rate) || rate < 0 || rate > 0.5) return',
    test: 'src/tests/unit/promo-lever-manage-2026-09-05.test.ts',
    why:
      '재원이 아직 플랫폼 부담(promo_funding_source≠owner)인데 게이트가 빠지면 매장이 건 소개비를 ' +
      '유어딜이 대신 문다(재원 설계의 −14% 누수). 화면 플래그만으론 못 막는다 — API 직접 호출이 통한다.',
  },
  {
    name: '🛑 꺼진 어필리에이트 적립이 다시 목록 API 로 새어 화면에 뜬다',
    file: 'src/features/products/repositories/ProductRepository.ts',
    find: 'return capGalleries(gateAffiliateRows(result.results || [], affiliateOn));',
    replace: 'return capGalleries(result.results || []);',
    test: 'src/tests/unit/affiliate-program-gate-2026-09-06.test.ts',
    why:
      '프로그램은 2026-08-22 에 꺼졌는데 유어샵 담기 화면이 "쓰면 2%" 를 약속하던 자리다. ' +
      '지급은 0 인데 화면만 약속하므로 사용자가 담고 팔아도 아무 일이 안 일어난다 — 에러도 안 난다.',
  },
  {
    name: '🛑 스위치를 못 읽을 때 적립을 약속하는 쪽으로 열린다 (fail-open 회귀)',
    file: 'src/worker/utils/affiliate-program.ts',
    find: `  } catch {
    on = false                    // 못 읽으면 약속하지 않는다`,
    replace: `  } catch {
    on = true                     // (주입) 못 읽으면 약속한다`,
    test: 'src/tests/unit/affiliate-program-gate-2026-09-06.test.ts',
    why:
      '설정 조회 실패는 "모름"이지 "켜짐"이 아니다. 이 자리가 열리면 D1 이 잠깐 흔들릴 때마다 ' +
      '꺼진 프로그램의 적립이 화면에 떴다 사라진다 — 재현도 안 되고 로그도 조용하다.',
  },
  {
    name: '💸 핀 관리가 적립 분수를 다시 100 으로 나눈다 (₩5,000 → ₩50)',
    file: 'src/pages/curator-page/PinManageList.tsx',
    find: 'const est = estRate != null ? Math.round(pin.price * estRate) : 0',
    replace: 'const est = estRate != null ? Math.round(pin.price * estRate / 100) : 0',
    test: 'src/tests/unit/affiliate-rate-ssot-2026-09-05.test.ts',
    why:
      'rate 는 분수(0.05)인데 퍼센트로 오해해 또 나누면 실제의 1/100 이 된다. 숫자가 뜨긴 떠서 ' +
      '화면만 보면 안 틀린 것처럼 보인다 — 사람을 모으는 화면이 수익을 100배 작게 말한다.',
  },
  {
    name: '💸 서버가 적립률 NULL 을 다시 0 으로 뭉갠다 (배지가 영원히 안 뜸)',
    file: 'src/worker/routes/curator.routes.ts',
    find: '              p.referral_commission_rate AS commission_rate, COALESCE(p.referral_enabled, 0) AS referral_enabled,',
    replace: '              COALESCE(p.referral_commission_rate, 0) AS commission_rate,',
    test: 'src/tests/unit/affiliate-rate-ssot-2026-09-05.test.ts',
    why:
      'NULL 은 "설정 없음 → 플랫폼 기본(2%)" 이고 0 은 "정말 0%" 다. 뭉개면 라이브 상품 전부가 ' +
      '(rate 가 전부 NULL 이라) 적립 없음으로 읽혀 안내가 통째로 사라진다. 에러는 안 난다.',
  },
  {
    name: '💸 적립 기본값이 다시 화면마다 갈린다 (worker 만 2%, 나머지 5%)',
    file: 'src/shared/affiliate-rate.ts',
    find: 'export const DEFAULT_AFFILIATE_RATE = 0.02',
    replace: 'export const DEFAULT_AFFILIATE_RATE = 0.05',
    test: 'src/tests/unit/affiliate-rate-ssot-2026-09-05.test.ts',
    why:
      '2026-06-17 대표 결정(5%→2%)이 적립 경로에만 반영되고 표시 상수는 5 로 남아 몇 달간 ' +
      '어드민 정책 표가 2.5배 틀린 숫자를 보여 줬다. 상수를 되돌리면 그 상태로 돌아간다.',
  },
  {
    name: '🏪 매장 등록 페이지가 다시 늘 흰 화면으로 (다크 미지원) (사장님이 자기 입력을 못 본다)',
    file: 'src/pages/StoreClaimPage.tsx',
    find: `<div className="h-dvh lg:h-auto lg:min-h-dvh bg-warm text-gray-900 dark:text-white flex flex-col">`,
    replace: `<div className="force-light-theme h-dvh lg:h-auto lg:min-h-dvh bg-white text-gray-900 flex flex-col">`,
    test: 'src/tests/unit/store-register-wizard.test.ts',
    why:
      '전역 `.dark input`(특이도 0,5,1)이 모달의 text-gray-900(0,1,0)을 이겨 **흰 배경 위 흰 글자**가 ' +
      '된다(브라우저 실측 1.00:1). 화면은 멀쩡해 보이고 에러도 없다 — 사장님이 사업자번호를 치는 ' +
      '동안 자기가 뭘 쳤는지 못 볼 뿐이다. 하필 매장 유치 퍼널의 유일한 문이다.',
  },
  {
    name: '🏪 이미 등록된 매장이 다시 막다른 alert 이 된다',
    file: 'src/components/seller/StoreRegisterModal.tsx',
    find: "      if (e?.response?.status === 409 && e?.response?.data?.code === 'STORE_EXISTS') {",
    replace: '      if (false) {',
    test: 'src/tests/unit/store-register-wizard.test.ts',
    why:
      '서버는 중복이면 그 매장의 seller_id 까지 돌려주는데(seller-stores.routes.ts:357) 분기를 지우면 ' +
      '화면은 "이미 등록된 매장입니다" 토스트 하나 띄우고 끝난다. 자기 매장을 다른 계정으로 등록해 둔 ' +
      '사장님은 거기서 갈 곳이 없다 — 실패가 아니라 **조용한 포기**라 우리는 영영 모른다.',
  },
  {
    name: '🏪 위저드가 다시 한 화면 네 질문으로 (회색 버튼 이유가 사라진다)',
    file: 'src/components/seller/StoreRegisterModal.tsx',
    find: '          {blocked && <p className="text-[12px] text-gray-500 text-center mt-2">{blocked}</p>}',
    replace: '',
    test: 'src/tests/unit/store-register-wizard.test.ts',
    why:
      'blockReason 을 계산만 하고 안 그리면 종전과 똑같다 — 사장님은 무엇이 빠졌는지 모른 채 회색 ' +
      '버튼을 바라본다. 이 레포가 토스 결제에서 한 번 고친 "구조적으로 잠기는 버튼" 클래스다.',
  },
  {
    name: '🏪 좌석 없는 소비자에게 requireSeller 경로를 권한다 (새 막다른 길)',
    file: 'src/components/seller/StoreRegisterModal.tsx',
    find: '              {hasSellerSeat && (',
    replace: '              {true && (',
    test: 'src/tests/unit/store-register-wizard.test.ts',
    why:
      '`/seller/stores` 는 requireSeller 다. 푸터로 들어온 소비자(seller_token 없음)에게 이 버튼을 ' +
      '보이면 셀러 로그인 화면으로 튕긴다 — 막다른 길을 없애러 와서 하나 더 놓는 셈이고, 화면상 ' +
      '멀쩡해 보여 리뷰에서도 안 잡힌다. 실제로 내가 첫 판에 이대로 썼다가 적대적 재독에서 잡았다.',
  },
  {
    name: '🏪 등록 안 했는데 "매장이 등록됐어요" 라고 말한다',
    file: 'src/pages/StoreClaimPage.tsx',
    find: `onEntered={() => navigate(MY_PATH, { replace: true })}`,
    replace: `onEntered={() => { toast.success('매장이 등록됐어요'); go('done') }}`,
    test: 'src/tests/unit/store-register-wizard.test.ts',
    why:
      '이미 갖고 있던 매장으로 들어간 경우엔 아무것도 등록되지 않았다. 그런데 같은 문구를 띄우면 ' +
      '사장님은 매장이 하나 더 생긴 줄 안다 — 거짓말이고, 좌석도 이미 잡혀 있어 재발급이 낭비다.',
  },
  {
    name: '🏪 등록 직전 요약에서 되돌아갈 길이 사라진다',
    file: 'src/components/seller/StoreRegisterModal.tsx',
    find: '                    <button onClick={() => setStep(r.to)} className="text-[13px] font-medium text-brand shrink-0 pt-0.5">수정</button>',
    replace: '',
    test: 'src/tests/unit/store-register-wizard.test.ts',
    why:
      '요약은 틀린 걸 발견하라고 있는 것이다. 발견해도 고칠 길이 없으면 불안만 주고, 사장님은 ' +
      '취소하고 처음부터 다시 하거나 그냥 잘못된 채로 등록한다. 화면은 멀쩡해 보인다.',
  },
  {
    name: '🏝️ 매장 등록 모달이 다시 흰 판 위 흰 글자가 된다 (light-island 소실)',
    file: 'src/components/seller/StoreRegisterModal.tsx',
    // ⚠️ 2026-09-23 재조준 — 안 B(PC 2단)가 패널 클래스를 `panelCls` 변수(overlay ↔ page 두 벌)로
    //    옮기면서 옛 앵커(`className="light-island …`)가 사라졌다. **낡은 앵커는 조용히 아무것도 주입하지 않는다.**
    //    ⚠️ 줄바꿈까지 앵커에 넣는다 — 409 패널 쪽 같은 문자열이 들여쓰기만 깊어 **부분일치로 2곳**이 잡혔다.
    find: "\n    : 'light-island w-full sm:max-w-lg bg-white rounded-t-2xl",
    replace: "\n    : 'w-full sm:max-w-lg bg-white rounded-t-2xl",
    test: 'src/tests/unit/store-claim-2026-09-07.test.ts',
    why:
      '이 패널은 bg-white 뿐이라 늘 흰데 소비자 라우트(/store/new)에서도 열린다. 전역 .dark input' +
      '(특이도 0,5,1)이 text-gray-900(0,1,0)을 이기므로 클래스 유틸로는 못 이기고, light-island 만이 ' +
      '안쪽 dark: 를 끈다. 2026-09-07 대표가 검색창에 친 글자를 못 봤다 — 이 레포 세 번째 재발.',
  },
  {
    name: '🔗 면제한 auth 페이지가 실제 렌더 측정 목록에서 빠진다 (아무도 안 보는 화면)',
    file: 'scripts/check-dark-contrast.mjs',
    find: "  { route: '/register', name: '가입', fill: true },",
    replace: '',
    test: 'src/tests/unit/theme-guard-pairing-2026-09-07.test.ts',
    why:
      'check-light-input-guard 의 CONSUMER_EXCLUDE 는 "이 페이지는 양 테마를 지원한다"는 선언이라 ' +
      '라이트 고정 검사를 면제한다. 그 선언이 사실인지는 dark-contrast 의 실제 렌더 측정만 안다. ' +
      '2026-09-07 에 RegisterPage 가 면제 목록에 있으면서 다크 이행이 반만 돼 있어 가입 폼 전체가 ' +
      '안 읽혔다(약관 링크 1.03:1 · 입력 1.00:1). 면제는 약속이고 이 짝이 그 약속을 지킨다.',
  },
  {
    name: '🚪 매장 등록 페이지가 다시 배경 클릭으로 꺼진다 (폼 통째로 날아감)',
    file: 'src/pages/StoreClaimPage.tsx',
    // ⚠️ 2026-09-23 재조준 — 안 B 에서 이 prop 이 2단 레이아웃 안쪽으로 들어가 들여쓰기가 바뀌었다.
    find: `              {handoff ? (`,
    replace: `              <div className="fixed inset-0 bg-black/40" onClick={goBack} />{handoff ? (`,
    test: 'src/tests/unit/store-claim-2026-09-07.test.ts',
    why:
      '/store/new 는 모달이 곧 페이지라 배경 뒤에 아무것도 없다. 사업자등록증까지 올린 폼이 ' +
      '스치는 클릭 한 번에 사라지고 화면을 떠난다(2026-09-07 대표 신고). 대시보드에서 겹쳐 뜰 때와 ' +
      '닫기의 의미가 다르다.',
  },
  {
    name: '🏝️ 409 안내 패널만 light-island 를 잃는다 (한 파일 안 두 표면 중 하나)',
    file: 'src/components/seller/StoreRegisterModal.tsx',
    // ⚠️ 2026-09-23 재조준 — 같은 이유(변수화). 409 패널도 overlay ↔ page 두 벌이 됐다.
    find: "          ? 'light-island w-full bg-white'",
    replace: "          ? 'w-full bg-white'",
    test: 'src/tests/unit/store-claim-2026-09-07.test.ts',
    why:
      '이 파일엔 늘-흰 패널이 **둘**이다(등록 폼 · 409 안내). 실제로 409 화면이 light-island 없이 ' +
      '들어왔고, 그때 가드가 `.find()` 로 첫 하나만 봐서 통과시켰다. 한 파일 안에 같은 성질의 표면이 ' +
      '둘이면 하나만 고치고 끝났다고 믿기 쉽다 — 그래서 둘 다 주입해 본다.',
  },
  {
    name: '💸 매칭 정산에 2% 상한이 되살아난다 (결재 Q2-1 "상한 없음" 무력화)',
    file: 'src/worker/utils/matching-settlement.ts',
    find: '  const pct = Math.max(0, Number(input.commissionPct) || 0)',
    replace: '  const pct = Math.min(2, Math.max(0, Number(input.commissionPct) || 0))',
    test: 'src/tests/unit/deal-pct-no-cap-2026-09-07.test.ts',
    why:
      '매장이 "10% 드릴게요" 라고 약속했는데 정산이 2% 만 적립하면 소개자는 약속의 1/5 을 받고 매장은 ' +
      '이유를 모른다 — 에러가 없어 아무도 모른다. 2026-08-30 에 제안 문에서 걷어낸 캡이 정산 쪽에서 되살아나는 모습.',
  },
  {
    name: '🔐 손바뀜 잔액 가드가 fail-open 이 된다 (모르면 통과)',
    file: 'src/worker/utils/store-handover-guard.ts',
    find: "  } catch {\n    return {\n      blocked: true,\n      receivable: 0,\n      prevUserId,\n      reason: '정산 잔액을 확인할 수 없어 소유자 변경을 보류했어요',",
    replace: "  } catch {\n    return {\n      blocked: false,\n      receivable: 0,\n      prevUserId,\n      reason: '',",
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      'D1 이 흔들리는 순간 손바뀜이 그대로 열린다. 돈이 걸린 판단에서 "모르겠으면 통과" 는 ' +
      '오지급으로 직행하고, 오지급은 되돌릴 수 없다.',
  },
  {
    name: '🔐 어드민 매장-유저 링크에서 잔액 가드가 빠진다',
    file: 'src/features/admin/api/admin-sellers.routes.ts',
    find: '    const handover = await checkStoreHandover(DB, Number(sellerId), userId);',
    replace: '    const handover = { blocked: false, receivable: 0 };',
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      '이 라우트가 손바뀜의 정문이다. 여기가 열리면 미지급 잔액이 남은 매장의 주인이 바뀌고, ' +
      '그 매장이 창업 이래 쌓은 돈이 다음 주 cron 에서 새 계좌로 통째로 나간다.',
  },
  {
    name: '🏷️ 판매자 없는 상품이 다시 seller:null 로 적립된다',
    file: 'src/worker/utils/ledger.ts',
    find: "  return Number.isFinite(id) && id > 0 ? `seller:${id}` : 'platform:revenue'",
    replace: '  return `seller:${sellerId}`',
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      'products.seller_id 는 nullable 인데(플랫폼 상품) 타입 선언은 number 라 컴파일러가 안 잡는다. ' +
      "라이브 원장에 실제로 'seller:null' 행이 있었고, 잔액이 최소출금액을 넘으면 계좌 없는 유령 payout 이 된다.",
  },
  {
    name: '🏷️ payout 이 숫자 아닌 계정 id 를 다시 통과시킨다',
    // 🎯 2026-10-01 재조준: 그 검사가 `payout-account.ts canonicalPayee()` 로 옮겨졌다
    //   (계정 해석을 한 곳에 모은 결과 — 결재 voucher-credit-double-rail). 불변식은 그대로.
    file: 'src/worker/utils/payout-account.ts',
    // ⚠️ 그 검사는 `canonicalPayee` 와 `canonicalPaidPayee` **두 곳**에 있다(지급 대상 해석의 두 입구).
    //   앵커는 유일해야 하므로 `canonicalPayee` 쪽(원장 계정 입구)을 앞 줄까지 포함해 집는다.
    find: "  const id = account.slice(i + 1)\n  if (!/^\\d+$/.test(id)) return null",
    replace: '  const id = account.slice(i + 1)',
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      "'seller:null' 은 split(':') 이 id='null'(truthy 문자열)을 내서 기존 `if (!id) continue` 를 " +
      '통과한다. 두 번째 방어선이 없으면 오염 계정 하나가 그대로 지급 큐에 들어간다.',
  },
  {
    name: '👥 운영자가 다시 합류 전 정산까지 본다',
    file: 'src/features/seller/api/seller-settlements/payouts.ts',
    // 🔗 2026-10-10 재앵커: payout 조회가 `loadSellerPayoutRows()` 로 추출됐다(store_owner 행도 보게).
    find: '        AND (? IS NULL OR created_at >= ?)',
    replace: '',
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      '기준(granted_at)을 계산해 놓고 WHERE 에 안 넣으면 종전과 똑같다 — 위임받아 들어온 사람에게 ' +
      '이전 주인의 정산 이력이 통째로 열리고, 합류 전 매출이 자기 실적으로 보인다.',
  },
  {
    name: '👥 운영자 범위 해석이 fail-open 이 된다 (관계를 못 찾으면 다 보여 준다)',
    file: 'src/worker/utils/settlement-scope.ts',
    find: "  const since = g?.granted_at || DENY_ALL",
    replace: '  const since = g?.granted_at || null',
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      'granted_at 이 NULL 이거나 조회가 실패했을 때 제한을 푸는 건, 게이트가 아예 없는 것과 같다. ' +
      '모르면 안 보여 주는 쪽이 언제나 싸다 — 못 본 정산은 물어보면 되지만, 본 정산은 되돌릴 수 없다.',
  },
  {
    name: '🕳️ 자물쇠가 두 번째 주인 자리를 다시 못 본다 (지금 만드는 모든 매장에서 무력)',
    // 🚚 2026-09-09: 주인 조회가 seller-operators.ts 로 이사했다(출금·자가구매 판정과 같은 규칙을
    //    쓰려고). 지키는 불변식은 그대로라 지우지 않고 **새 자리로 재조준**한다.
    file: 'src/worker/utils/seller-operators.ts',
    find: "      WHERE seller_id = ? AND role = 'owner' AND revoked_at IS NULL",
    replace: "      WHERE seller_id = ? AND role = 'nonexistent-role' AND revoked_at IS NULL",
    test: 'src/tests/unit/store-handover-behavior-2026-09-08.test.ts',
    why:
      '/store/new 는 linked_user_id 를 비우고 seller_operators.role=owner 로 주인을 적는다. ' +
      '앞쪽만 보면 라이브의 모든 매장에서 자물쇠가 통과만 한다 — 잠긴 것처럼 보이는데 안 잠긴다.',
  },
  {
    name: '🕳️ 주인 조회 실패를 "주인 없음"으로 접는다 (fail-open)',
    file: 'src/worker/utils/seller-operators.ts',   // 🚚 2026-09-09 이사 — 위 항목과 같은 사유
    find: '  if (owner === undefined) return undefined\n  return owner ? Number(owner.user_id) : null',
    replace: '  return owner ? Number(owner.user_id) : null',
    test: 'src/tests/unit/store-handover-behavior-2026-09-08.test.ts',
    why:
      '"모름"과 "없음"이 섞이면 모름이 곧 통과가 된다. 돈이 걸린 판단에서 그 둘을 구분하는 것이 ' +
      'fail-closed 의 전부다.',
  },
  {
    name: '🧭 위치 없이 거리순이면 정렬이 통째로 사라진다 (화면은 "거리순"이라 표시)',
    file: 'src/pages/restaurant-map/effective-sort.ts',
    find: "  return sortBy === 'distance' && !hasLocation ? NO_LOCATION_FALLBACK : sortBy",
    replace: '  return sortBy',
    test: 'src/tests/unit/map-sort-no-location-2026-09-09.test.ts',
    why:
      '위치가 없으면 서버 sort 는 비워지고(거리순이니까) near 도 없어서 기본 순서가 오고, ' +
      '클라 재정렬도 userLoc 가드에 걸려 건너뛴다 — 아무 정렬도 안 된 목록이 "거리순" 라벨을 단다. ' +
      '대표가 실제로 신고한 증상이다(동탄에서 거리순인데 서울 송파·서초가 먼저).',
  },
  {
    name: '🧭 서버 요청만 raw sortBy 로 돌아간다 (서버·클라 정렬이 갈린다)',
    file: 'src/pages/restaurant-map/useFeedWindow.ts',
    find: '  const eff = effectiveSort(sortBy, !!userLoc)',
    replace: '  const eff = sortBy',
    test: 'src/tests/unit/map-sort-no-location-2026-09-09.test.ts',
    why:
      '서버가 고른 50개와 클라가 매기는 순서가 다른 정의를 쓰면 조용히 틀린 목록이 된다 — ' +
      '2026-09-03 에 "인기순"이 인기순이 아니었던 그 클래스.',
  },
  {
    name: '🤝 이용권에 도장을 안 찍는다 (판정할 근거가 사라짐)',
    file: 'src/features/group-buy/api/experience-campaign.routes.ts',
    find: '    const introStamp = await resolveVoucherIntroStamp(DB, campaign.seller_id)',
    replace: '    const introStamp = { introducerId: null as number | null, stampedAt: null as string | null }',
    test: 'src/tests/unit/voucher-intro-stamp-2026-09-09.test.ts',
    why:
      '읽는 코드가 멀쩡해도 찍는 쪽이 비면 조용히 옛 규칙(소급)으로 떨어진다 — "실패가 아니라 부재".',
  },
  {
    name: '🪑 직접 등록 사장님이 다시 운영자로 오판된다 (정산 계좌 못 넣음 = 돈 못 받음)',
    file: 'src/worker/utils/store-actor.ts',
    // 🔐 2026-10-10 재조준: 위임(grant) 출처 사장님의 소유 판정은 이제 DB 역할(seat.role)이 한다 —
    //   claim 폴백 줄은 정체성 없는 토큰에만 닿아 이 결함을 더는 못 만든다. 결정하는 줄로 앵커를 옮긴다.
    find: "  if (seat.role) return { sellerId, operatorUserId, isOwner: seat.role === 'owner' }",
    replace: '  if (seat.role) return { sellerId, operatorUserId, isOwner: operatorUserId === null }',
    test: 'src/tests/unit/store-owner-judgment-2026-09-09.test.ts',
    why:
      '/store/new 는 설계상 linked_user_id 를 비워 두므로 직접 등록한 진짜 사장님도 source:grant 로 ' +
      '들어온다. 역할을 안 보면 그 사장님이 운영자로 오판돼 자기 매장 정산 계좌를 못 넣는다 — ' +
      '즉 그 매장은 돈을 받을 방법이 없다. 에러도 안 나고 "권한이 없습니다" 만 뜬다.',
  },
  {
    name: '🪑 토큰이 역할을 안 싣는다 (판정할 근거가 사라짐)',
    file: 'src/features/seller/api/seller-operators.routes.ts',
    find: '    if (access.role) payload.store_role = access.role',
    replace: '',
    test: 'src/tests/unit/store-owner-judgment-2026-09-09.test.ts',
    why:
      '판정 코드가 멀쩡해도 입력이 비면 조용히 옛 규칙으로 떨어진다 — 이 레포가 반복해 당한 ' +
      '"실패가 아니라 부재" 클래스다. 그래서 싣는 쪽과 읽는 쪽을 각각 고정한다.',
  },
  {
    name: '🔒 마감 행 취소가 무음으로 열린다 (돈이 새 주인에게)',
    file: 'src/features/admin/api/admin-payouts.routes.ts',
    find: "  if (row.kind === 'handover_closeout' && row.payee_user_id && row.payee_type === 'seller' && !body.confirm_release) {",
    replace: '  if (false) {',
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      '집계는 cancelled 를 안 뺀다 — 마감 행을 취소하면 금액이 원장으로 되살아나고, 주인이 이미 ' +
      '바뀌었다면 다음 주에 새 주인 계좌로 나간다. 대표 확정과 정반대 방향이다.',
  },
  {
    name: '🔒 마감 행에 "누구 것이었는지" 를 안 박는다',
    file: 'src/features/admin/api/admin-payouts/handover-closeout.ts',
    // 🏦 2026-10-10 재앵커: bank_name 칸이 끝에 붙었다(은행 일괄이체 파일에 실리게).
    find: "         VALUES ('seller', ?, ?, ?, ?, 'pending', ?, ?, ?, 'handover_closeout', ?, ?)`,",
    replace: "         VALUES ('seller', ?, ?, ?, ?, 'pending', ?, ?, ?, NULL, NULL, ?)`,",
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      'kind·payee_user_id 가 없으면 취소 게이트가 이 행을 알아보지 못한다. 게이트 코드가 멀쩡해도 ' +
      '입력이 비어 조용히 통과한다 — 이 레포가 반복해 당한 "실패가 아니라 부재" 클래스다.',
  },
  {
    name: '🖥️ 마감 창구가 화면에서 사라진다 (API 만 남음)',
    file: 'src/pages/AdminPayoutsPage.tsx',
    find: "      const res = await api.post('/api/admin/payouts/handover-closeout', { seller_id: sellerId, reason })",
    replace: '      const res = { data: { success: false } }',
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      '대표가 "마감 화면이 없다" 를 고치라고 했다. API 만 있고 화면이 없으면 아무도 못 쓰고, ' +
      '그러면 자물쇠는 그냥 손바뀜을 막는 장치로만 남는다.',
  },
  {
    name: '🧪 [행동] 마감해도 손바뀜이 안 열린다 — 가드가 순수 원장을 본다',
    file: 'src/worker/utils/store-handover-guard.ts',
    find: '    receivable = await getUnsettledBalance(DB, `seller:${sellerId}`)',
    replace: '    receivable = await getLedgerReceivable(DB, `seller:${sellerId}`)',
    test: 'src/tests/unit/store-handover-behavior-2026-09-08.test.ts',
    why:
      '이 인과 사슬(마감 → 잔액 0 → 자물쇠 열림)이 이 변경의 핵심 주장이다. 실제 DB 로 돌려서 ' +
      '깨지는지 본다 — 배선만 보는 짝 시험이 못 잡는 층이다.',
  },
  {
    name: '🧪 [행동] 배정 잔액이 pending 을 안 빼서 사슬이 끊긴다',
    file: 'src/worker/utils/ledger.ts',
    find: "      WHERE (payee_type || ':' || payee_id) IN (${paidPh}) AND status IN ('pending','approved','sent')",
    replace: "      WHERE (payee_type || ':' || payee_id) IN (${paidPh}) AND status IN ('approved','sent')",
    test: 'src/tests/unit/store-handover-behavior-2026-09-08.test.ts',
    why:
      '마감이 만드는 행은 pending 이다. 안 빼면 마감 직후에도 잔액이 그대로라 손바뀜이 안 열린다. ' +
      '실제 DB 로 돌려야 이 값이 정말 0 이 되는지 알 수 있다.',
  },
  {
    name: '🤝 손바뀜 가드가 순수 원장을 다시 본다 (마감해도 안 열리는 막다른 길)',
    file: 'src/worker/utils/store-handover-guard.ts',
    find: '    receivable = await getUnsettledBalance(DB, `seller:${sellerId}`)',
    replace: '    receivable = await getLedgerReceivable(DB, `seller:${sellerId}`)',
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      '순수 원장은 정산 마감을 해도 안 줄어든다. 그 값으로 막으면 마감을 마쳐도 손바뀜이 ' +
      '영원히 안 열려서, 자물쇠가 안전장치가 아니라 막다른 길이 된다(실제로 그렇게 짰다가 고쳤다).',
  },
  {
    name: '🤝 배정 잔액이 pending 을 안 뺀다 (마감이 문을 못 연다)',
    file: 'src/worker/utils/ledger.ts',
    find: "      WHERE (payee_type || ':' || payee_id) IN (${paidPh}) AND status IN ('pending','approved','sent')",
    replace: "      WHERE (payee_type || ':' || payee_id) IN (${paidPh}) AND status IN ('approved','sent')",
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      '마감이 만드는 행은 pending 이다. 그걸 안 빼면 마감 직후에도 잔액이 그대로라 손바뀜이 ' +
      '계속 막히고, payouts-generate 의 집계 공식과도 어긋난다.',
  },
  {
    name: '🤝 마감이 계좌를 스냅샷하지 않는다 (새 주인에게 송금)',
    file: 'src/features/admin/api/admin-payouts/handover-closeout.ts',
    // 🪑 2026-09-09 재앵커: payee_user_id 를 `seller.linked_user_id` → `resolveStoreOwnerUserId` 로
    //   바꾸면서 이 줄이 달라졌다(그 칸은 /store/new 매장에서 항상 비어 있다). 계좌 스냅샷만 잰다.
    // 🏦 2026-10-10 재앵커: 은행명·예금주(`holder`)도 스냅샷하게 되며 이 줄이 달라졌다. 계좌번호 스냅샷만 잰다.
    find: "      ).bind(String(sellerId), amount, today, today, seller.bank_account, holder, memo, ownerUserId ?? null, seller.bank_name || null).run()",
    replace: "      ).bind(String(sellerId), amount, today, today, null, holder, memo, ownerUserId ?? null, seller.bank_name || null).run()",
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      'payout 행이 계좌를 안 들고 있으면, 송금 시점에 sellers.bank_account 를 다시 읽게 되고 ' +
      '그때는 이미 **새 주인 계좌**다. 마감의 의미가 통째로 뒤집힌다.',
  },
  {
    name: '🤝 마감 창구가 finance 권한 없이 열린다',
    file: 'src/features/admin/api/admin-payouts.routes.ts',
    find: "adminPayoutsRoutes.post('/admin/payouts/handover-closeout',\n  requireAdminRole('finance'), require2FA(), auditLog('payouts.handover_closeout'),",
    replace: "adminPayoutsRoutes.post('/admin/payouts/handover-closeout',\n  requireAdmin(),",
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      '돈을 사람에게 배정하는 창구다. 일반 어드민 아무나 열 수 있으면 감사로그도 2FA 도 없이 ' +
      '남의 매장 잔액을 임의 계좌로 떼어 낼 수 있다.',
  },
  {
    name: '⏳ 새 영입자에게 이전 영입자의 만료일이 그대로 적용된다',
    file: 'src/features/admin/api/admin-sellers/reassign-introducer.ts',
    find: "      ? `, introduced_at = datetime('now'), referral_bonus_until = NULL`",
    replace: "      ? `, introduced_at = datetime('now')`",
    test: 'src/tests/unit/store-handover-money-2026-09-07.test.ts',
    why:
      'isStoreIntroExpired 는 referral_bonus_until 이 있으면 **그것만 보고** introduced_at 을 무시한다. ' +
      '안 지우면 새 영입자는 첫 주문부터 만료 처리될 수 있고, 아무 에러도 안 난다.',
  },
]

/**
 * 📁 **분할 매니페스트** — 새 주입은 `scripts/mutations/<도메인>.mjs` 에 넣는다 (2026-09-08).
 *
 * ## 왜 (실측)
 * 위 배열은 한 파일에 950건이 쌓여 **10,000줄이 넘는다.** 모든 PR 이 그 배열 **끝에 덧붙이니**
 * 충돌이 필연이었다 — 2026-09-08 하루 머지 충돌 4번 중 **3번이 이 파일**이었다.
 * 도메인별로 갈라 두면 서로 다른 영역을 만지는 세션은 **충돌 자체가 안 난다.**
 *
 * ## 🔴 위 배열은 **옮기지 않는다**
 * 지금 열려 있는 다른 세션의 브랜치들이 그 배열에 덧붙이고 있다. 통째로 옮기면 그 브랜치가
 * 전부 깨진다. 그래서 **읽는 곳만 늘린다** — 옛 배열은 그대로 두고 시간이 지나며 자연히 빈다.
 *
 * ## 계약
 * 각 파일은 `export default [ …주입… ]` 하나. 형태는 위와 같다(`name·file·find·replace·test·why`).
 * 이름은 **전체에서 유일**해야 한다 — `--only` 가 부분일치라 같은 이름이 둘이면 무엇이 돌았는지 모른다.
 */
const MUTATIONS_DIR = path.join(ROOT, 'scripts', 'mutations')
const SPLIT_FILES = fs.existsSync(MUTATIONS_DIR)
  ? fs.readdirSync(MUTATIONS_DIR).filter((f) => f.endsWith('.mjs')).sort()
  : []
/** @type {Mutation[]} */
const SPLIT = []
/** 파일 → 그 파일이 내보낸 주입 수. 무결성 검사가 소스 객체 수와 대조한다. */
const SPLIT_COUNT = new Map()
for (const f of SPLIT_FILES) {
  const rel = `scripts/mutations/${f}`
  const mod = await import(pathToFileURL(path.join(MUTATIONS_DIR, f)).href)
  const arr = mod.default
  if (!Array.isArray(arr)) {
    console.error(`❌ ${rel}: \`export default [ … ]\` 가 아니다 — 배열 하나만 내보낸다.`)
    process.exit(1)
  }
  // 🔴 형태를 여기서 막는다. 필드 하나가 비면 그 주입은 조용히 아무것도 안 한다.
  for (const m of arr) {
    for (const k of ['name', 'file', 'find', 'test', 'why']) {
      if (typeof m?.[k] !== 'string' || !m[k]) {
        console.error(`❌ ${rel}: \`${k}\` 가 없거나 빈 주입이 있다 — ${m?.name ?? '(이름 없음)'}`)
        process.exit(1)
      }
    }
    if (typeof m.replace !== 'string') {
      console.error(`❌ ${rel}: \`replace\` 가 문자열이 아니다 — ${m.name}`)
      process.exit(1)
    }
    SPLIT.push(m)
  }
  SPLIT_COUNT.set(f, arr.length)
}
/** 인라인 + 분할. 이 아래는 전부 이 목록으로 돈다. */
// 🪞 이름 중복: 글자까지 같은 것은 접고(두 세션이 같은 고침을 따로 넣은 것 — 근거: foldDuplicateInjections),
//    **같은 이름에 내용이 다를 때만** 멈춘다(그때 `--only` 가 무엇을 돌렸는지 알 수 없다).
const FOLDED = foldDuplicateInjections([...MUTATIONS, ...SPLIT])
const ALL = FOLDED.list
if (FOLDED.conflicts.length) {
  console.error(`❌ 주입 이름 중복 ${FOLDED.conflicts.length}건(내용이 다르다) — --only 가 무엇을 돌렸는지 알 수 없게 된다\n   • ${FOLDED.conflicts.join('\n   • ')}`)
  process.exit(1)
}
if (FOLDED.identical.length && !process.argv.includes('--count') && !process.argv.includes('--scope-json')) {
  console.warn(`⚠️ 글자까지 같은 주입 ${FOLDED.identical.length}건이 두 곳에 있다 — 하나로 접어 돌린다(한쪽을 지우면 이 경고가 사라진다)\n   • ${FOLDED.identical.join('\n   • ')}`)
}

/**
 * 🔢 `--count` — 주입 수만 찍는다. 야간 워크플로의 **계획 작업**이 조각 수를 정하려고 부른다.
 * `--dump-manifest` 로도 셀 수 있지만 그건 수 MB JSON 을 흘려보내는 일이고, 계획 작업은
 * `npm ci` 없이 수초에 끝나야 한다(이 파일은 node 내장 + 로컬 모듈만 import 한다).
 */
if (process.argv.includes('--count')) {
  process.stdout.write(String(ALL.length))
  process.exit(0)
}

// 📤 목록만 찍고 끝 — base 쪽을 이 모드로 부른다. 소스도 안 읽고 자물쇠도 안 건다.
if (DUMP_MANIFEST) {
  // ⚠️ `process.stdout.write` + `process.exit` 는 **flush 를 기다리지 않는다** — 파이프로 보내면
  //    큰 JSON 이 중간에서 잘린다(실측: 55,166자에서 끊겼다). 동기 write 로 끝까지 밀어 넣는다.
  fs.writeSync(1, JSON.stringify(
    ALL.map(({ name, file, find, replace, test }) => ({ name, file, find, replace, test })),
  ))
  process.exit(0)
}

/**
 * 🔎 **이 브랜치가 실제로 바꾼 주입** — `scripts/` 를 건드려도 전수로 안 가게 하는 자리.
 *
 * 근거·측정은 `guard-mutations-manifest-diff.mjs` 머리주석. 요약: 머지 PR 25건 중 23건이
 * 전수였고 그중 11건이 **이 파일에 주입을 한 줄 더한 것**뿐이었다. 규칙을 지킬수록 40분을 물었다.
 *
 * 🔴 **모든 실패는 전수로 떨어진다**(base 를 못 풀든, 앵커가 사라졌든, JSON 이 깨졌든).
 *    좁히다 틀리는 것보다 넓게 도는 쪽이 싸다.
 */
function scopeFromManifestDiff() {
  if (!CHANGED || SCOPE.full) return null
  const touched = SCOPE.files
  const runnerChanged = touched.has(GUARD_RUNNER)
  const manifestChanged = [...touched].some((f) => f.startsWith('scripts/mutations/'))
  const otherScripts = touchesGuardScripts(touched)
  if (!runnerChanged && !manifestChanged && !otherScripts) return null

  /** base 의 `scripts/` 만 풀어서 목록을 받아 온다(전체 체크아웃 아님 — 수백 ms). */
  let baseList = null
  let baseRunnerSrc = null
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-base-'))
  try {
    const baseRef = process.env.GUARD_MUTATIONS_BASE || 'origin/main'
    const tar = execFileSync('git', ['archive', baseRef, 'scripts'], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 })
    execFileSync('tar', ['-x', '-C', tmp], { input: tar, maxBuffer: 256 * 1024 * 1024 })
    baseRunnerSrc = fs.readFileSync(path.join(tmp, 'scripts', 'check-guard-mutations.mjs'), 'utf8')
    // 🔴 **부르기 전에 지원 여부를 본다.** 모르는 플래그를 받은 옛 러너는 무시하고 **전수를 돈다** —
    //    그러면 이 하위 프로세스가 40분을 태우고 소스에 주입까지 한다(실측으로 걸렸다).
    //    이 PR 이 머지되기 전까지는 base 에 이 모드가 없으므로, 여기서 조용히 전수로 떨어진다.
    if (!baseRunnerSrc.includes('--dump-manifest')) {
      return { full: true, why: 'base 러너에 --dump-manifest 가 없다(이 기능 이전 버전) — 전수로 돈다' }
    }
    const out = execFileSync(process.execPath, [path.join(tmp, 'scripts', 'check-guard-mutations.mjs'), '--dump-manifest'],
      { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 60_000 })
    baseList = JSON.parse(out)
  } catch (err) {
    return { full: true, why: `base 주입 목록을 못 읽었다(${String(err?.message ?? err).slice(0, 80)}) — 전수로 돈다` }
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { /* 최선 노력 */ }
  }

  // 러너의 **판정 로직**이 바뀌었으면 내가 안 건드린 주입도 다르게 판정될 수 있다 ⇒ 전수.
  if (runnerChanged) {
    const headSrc = fs.readFileSync(path.join(ROOT, GUARD_RUNNER), 'utf8')
    if (runnerLogicChanged(baseRunnerSrc, headSrc)) {
      return { full: true, why: `${GUARD_RUNNER} 의 판정 로직이 바뀌었다 — 전수` }
    }
  }

  const names = changedInjectionNames(baseList, ALL)

  // 🕳️ `scripts/check-*.mjs` 가 바뀌면, **하위 프로세스로 그 가드를 돌리는 테스트**(실측 14개)를
  //    쓰는 주입은 `file`·`test` 가 diff 에 없어도 판정이 달라질 수 있다. 그 구멍만 메운다.
  if (otherScripts) {
    const spawns = new Map()
    for (const m of ALL) {
      if (!spawns.has(m.test)) {
        let src = ''
        try { src = fs.readFileSync(path.join(ROOT, m.test), 'utf8') } catch { src = 'execFileSync(' }
        spawns.set(m.test, testSpawnsSubprocess(src))
      }
      if (spawns.get(m.test)) names.add(m.name)
    }
  }
  return { names }
}
const MANIFEST_SCOPE = scopeFromManifestDiff()
if (MANIFEST_SCOPE?.full) {
  SCOPE.full = true
  SCOPE.why = MANIFEST_SCOPE.why
}
/** 매니페스트 diff 로 추가로 골라야 하는 주입 이름(없으면 빈 집합). */
const CHANGED_NAMES = MANIFEST_SCOPE?.names ?? new Set()
// 🕳️ 시험이 읽는 데이터 파일(.json)이 바뀌면 그 주입도 고른다(#2101 사진 변경이 주입을 낡게 만든 사고 — 2026-11-02).
if (CHANGED && !SCOPE.full) {
  const srcOf = new Map()
  for (const m of ALL) {
    if (!srcOf.has(m.test)) {
      let src = ''
      try { src = fs.readFileSync(path.join(ROOT, m.test), 'utf8') } catch { /* 없는 시험 — 다른 검사가 잡는다 */ }
      srcOf.set(m.test, src)
    }
    if (testReadsChangedFile(srcOf.get(m.test), SCOPE.files)) CHANGED_NAMES.add(m.name)
  }
}

/**
 * 🧭 `--scope-json` — **이번 PR 이 전수로 떨어지는가** 만 JSON 으로 찍고 끝낸다 (2026-11-01).
 *
 * 왜: PR 에서 전수가 걸리면 주입 5천 건을 **한 대에서 순서대로** 돌아 약 3시간이 걸렸다(실측 — 야간 전수는
 * 같은 일을 16대가 나눠 대당 9~15분). `verify.yml` 의 판정 잡이 이 값을 읽어, 전수면 야간과 같은 **분할 잡**으로
 * 보낸다. 판정은 러너 **자신의** 스코프(위 `SCOPE` + 매니페스트 diff)를 그대로 쓴다 — 워크플로가 판정을
 * 따로 흉내 내면 둘이 갈라지고, 갈라지면 "전수여야 하는 PR 이 좁혀 돈다" 가 된다.
 * 소스를 안 고치고 자물쇠도 안 건다(그 아래로 가지 않는다).
 */
/** 변경분 판정(조각 배분과 `--scope-json` 이 같은 술어를 쓴다 — 둘이 갈리면 조각의 합이 변경분이 아니게 된다). */
const inChanged = (m) => inScope(m, SCOPE) || CHANGED_NAMES.has(m.name)
if (process.argv.includes('--scope-json')) {
  // changed·groups: 좁혀 돌 때 PR 검사가 변경분을 몇 대로 나눌지 정하는 재료(guard-mutations-shard.mjs --plan-changed).
  const picked = SCOPE.full ? [] : ALL.filter(inChanged)
  const groups = new Set(picked.map((m) => m.test)).size
  process.stdout.write(JSON.stringify({ full: !!SCOPE.full, why: SCOPE.full ? String(SCOPE.why || '') : '', total: ALL.length, changed: picked.length, groups }))
  process.exit(0)
}
/**
 * 🔒 **주입이 도는 동안 커밋을 막는 자물쇠** (2026-08-03 — 실제로 한 번 당한 뒤 추가).
 *
 * 이 스크립트는 소스에 **의도적 결함을 심었다 지운다**. 복원은 튼튼하지만(try/finally + 시그널 + exit),
 * 그 사이에 **다른 곳에서 `git add -A` 를 하면 결함이 그대로 스테이징된다.**
 * 실제로 그렇게 `Promise.all(tracked)`(무한 대기 — 그 PR 이 고치려던 바로 그 고장)가 커밋됐고,
 * CI 가 잡을 때까지 아무도 몰랐다. `git status` 의 낯선 변경이 유일한 신호였는데 그건 사람이 놓친다.
 *
 * `.git/` 안에 두므로 커밋 대상이 될 수 없다. pre-commit 훅이 이 파일을 보고 거절한다.
 */
const LOCK = path.join(ROOT, '.git', 'guard-mutations.lock')
function lockOn() { try { fs.writeFileSync(LOCK, `${process.pid} ${new Date().toISOString()}\n`) } catch { /* 최선 노력 */ } }
function lockOff() { try { fs.rmSync(LOCK, { force: true }) } catch { /* 최선 노력 */ } }

/** 복원해야 할 원본들 — 어떤 경로로 끝나도 되돌린다. */
const pending = new Map()
function restoreAll() {
  for (const [abs, src] of pending) { try { fs.writeFileSync(abs, src) } catch { /* 최선 노력 */ } }
  pending.clear()
  lockOff()   // 복원과 같은 자리에서 푼다 — 둘이 갈리면 자물쇠만 남아 커밋이 영영 막힌다
}
for (const sig of ['SIGINT', 'SIGTERM', 'uncaughtException']) {
  process.on(sig, (e) => { restoreAll(); if (e instanceof Error) console.error(e); process.exit(1) })
}
process.on('exit', restoreAll)
/**
 * 🎯 `--near-edits` 가 고른 주입(아니면 null — 거르지 않는다). 소스에 손대기 **전에** 정한다.
 * git 을 못 읽으면 아무것도 주입하지 않고 끝낸다 — 안내 검사라 막지 않는다(CI 가 다시 본다).
 * zero-scan-ok — 고른 주입 0건이 정상이다(문서만 바꾼 푸시 · 주입이 걸린 자리를 안 건드린 푸시).
 */
const NEAR_PICK = (() => {
  if (!NEAR) return null
  try {
    const baseRef = process.env.GUARD_MUTATIONS_BASE || 'origin/main'
    const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
    const base = git(['merge-base', 'HEAD', baseRef]).trim()
    const files = new Set(git(['diff', '--name-only', `${base}..HEAD`]).split('\n').filter(Boolean))
    const hunks = parseHunks(git(['diff', '-U0', '--no-color', `${base}..HEAD`]))
    const readSrc = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8') } catch { return null } }
    return pickNearEdits({ mutations: ALL, files, hunks, readSrc })
  } catch (err) {
    console.log(`⚠️ guard-mutations(--near-edits): 바뀐 줄을 못 읽었다(${String(err?.message ?? err).slice(0, 80)}) — 건너뛴다, CI 가 다시 본다.`)
    process.exit(0)
  }
})()
if (NEAR_PICK && NEAR_PICK.size === 0) {
  console.log('✅ guard-mutations(--near-edits): 고친 자리 근처에 걸린 주입이 없다 — 0건(정상).')
  process.exit(0)
}
const inNear = (m) => !NEAR_PICK || NEAR_PICK.has(m.name)
const T0 = Date.now()
let budgetSkipped = 0

lockOn()   // 여기서부터 소스에 손을 댄다 — pre-commit 이 이 자물쇠를 보고 커밋을 거절한다

/**
 * 🩸 **2026-08-25 — 이 함수 자신이 헛돌고 있었다.**
 *
 * `test` 가 `scripts/check-*.mjs` 를 가리키면 `vitest run <그 경로>` 는
 * **"No test files found" 로 exit 1** 을 낸다. 그 1 이 여기서 "실패(= 가드가 잡았다)"로 읽혀,
 * 가드를 **한 번도 실행하지 않고** ✅ 가 찍혔다. 헛도는 가드를 잡으려고 만든 도구 안에
 * 같은 병이 들어 있었던 것이다. 실측 피해: INV-#44(에이전시 share 가 `platform:revenue` 로
 * 되돌아가는 머니 불변식) 한 건이 그 상태였다.
 *
 * ⇒ 경로 모양으로 갈라 **스크립트는 node 로 직접** 돌린다. 그리고 아래 `baselineGreen` 이
 *   "주입 전에도 빨갛지 않은가"를 먼저 확인한다 — 그게 이 클래스 전체를 막는 쪽이다.
 */
const isScriptGuard = (p) => /^scripts\/.*\.(mjs|js|sh)$/.test(p)

function runTest(testPath) {
  try {
    if (isScriptGuard(testPath)) {
      const args = testPath.endsWith('.sh') ? [testPath, '-s'] : [testPath, '-s']
      execFileSync(testPath.endsWith('.sh') ? 'bash' : 'node', args, { cwd: ROOT, stdio: 'pipe', timeout: 180_000 })
    } else {
      execFileSync('npx', ['vitest', 'run', testPath], { cwd: ROOT, stdio: 'pipe', timeout: 180_000 })
    }
    return true   // 통과
  } catch { return false }  // 실패(= 우리가 원하는 것)
}

/**
 * 🟢 **주입 전에 초록인가** — 아니면 그 주입은 아무것도 증명하지 못한다.
 *
 * 빨간 것이 빨간 채로 남는 걸 "가드가 잡았다"로 읽으면 위 사고가 그대로 재발한다.
 * 테스트 경로별로 한 번만 재고, 결과를 캐시한다(대부분의 주입이 파일을 공유한다).
 */
const baselineCache = new Map()
function baselineGreen(testPath) {
  if (!baselineCache.has(testPath)) baselineCache.set(testPath, runTest(testPath))
  return baselineCache.get(testPath)
}

if (ALL.length === 0) {
  console.error('❌ guard-mutations: 등록된 주입이 0건 — 통과가 아니라 실패다.')
  process.exit(1)
}

/**
 * 💬 주석을 공백으로 덮은 사본을 만든다 — **길이와 인덱스는 원본과 같게.**
 *
 * 2026-08-02 실측: `"0 20 * * SUN"` 주입이 `wrangler.toml` 의 **주석**에 걸렸다. 무료 한도로
 * 그 cron 을 배열에서 뺐는데, 뺀 이유를 적은 주석 안에 같은 문자열이 남아 있었기 때문이다.
 * 결과는 조용한 오진이었다 — 주석을 고쳐 봐야 동작이 안 바뀌니 테스트는 통과했고, 이 도구는
 * 그걸 *"가드가 헛돈다"* 로 보고했다. **진실은 "지도가 낡았다"** 였고, 둘은 조치가 정반대다
 * (전자는 테스트 픽스처를 고치고, 후자는 주입 좌표를 옮긴다).
 *
 * CLAUDE.md 가 `check-lock-table-symbols` 에 대해 적어 둔 함정 *"주석에만 남아도 통과"* 와
 * 같은 클래스다. 이 도구 자체가 그 함정에 빠졌으니 여기서 막는다.
 *
 * ⚠️ **못 하는 것**: 문자열 리터럴 안의 `#`·`/*` 를 주석으로 오인할 수 있다. 그래도 안전한 쪽으로
 *    틀린다 — 과잉 마스킹의 결과는 "낡은 지도"라는 **시끄러운 실패**지 조용한 통과가 아니다.
 */
function maskComments(src, file) {
  const ext = path.extname(file)
  const js = ['.ts', '.tsx', '.js', '.mjs', '.cjs'].includes(ext)
  const hash = ['.toml', '.yml', '.yaml', '.sh', '.conf'].includes(ext)
  if (!js && !hash) return src

  // ⚠️ **정규식으로는 이 클래스를 못 가른다**(2026-08-02 실측). 첫 구현은
  //   `/\/\*[\s\S]*?\*\//` 로 블록 주석을 지웠는데, 어느 `//` 주석이 본문에 `` `/*` `` 라는
  //   **글자**를 담고 있어서 거기서부터 9줄을 통째로 삼켰다 — 그 안의 살아 있는 코드가
  //   "주석"이 되어 정상 주입이 "낡은 지도"로 오진됐다. 문자열 안의 `#`·`/*` 도 같은 문제다.
  //   ⇒ 왼쪽부터 상태를 들고 훑는다. 여는 기호는 **그때 상태가 code 일 때만** 의미가 있다.
  const out = src.split('')
  let i = 0
  const n = src.length
  let state = 'code' // code | line | block | sq | dq | tpl
  const blank = (k) => { if (out[k] !== '\n') out[k] = ' ' }
  while (i < n) {
    const c = src[i], d = src[i + 1]
    if (state === 'code') {
      if (js && c === '/' && d === '/') { state = 'line'; blank(i); blank(i + 1); i += 2; continue }
      if (js && c === '/' && d === '*') { state = 'block'; blank(i); blank(i + 1); i += 2; continue }
      if (hash && c === '#') { state = 'line'; blank(i); i += 1; continue }
      if (c === "'") state = 'sq'
      else if (c === '"') state = 'dq'
      else if (js && c === '`') state = 'tpl'
      i += 1; continue
    }
    if (state === 'line') { if (c === '\n') state = 'code'; else blank(i); i += 1; continue }
    if (state === 'block') {
      if (c === '*' && d === '/') { blank(i); blank(i + 1); state = 'code'; i += 2; continue }
      blank(i); i += 1; continue
    }
    // 문자열 — 내용은 그대로 두고(주입 대상이 문자열인 경우가 많다) 이스케이프만 건너뛴다.
    if (c === '\\') { i += 2; continue }
    if ((state === 'sq' && c === "'") || (state === 'dq' && c === '"') || (state === 'tpl' && c === '`')) state = 'code'
    else if (state !== 'tpl' && c === '\n') state = 'code' // 닫히지 않은 따옴표로 파일 전체가 문자열이 되는 것 방지
    i += 1
  }
  return out.join('')
}

const problems = []
let mapOk = 0  // --map-only: 지도가 성한 주입 수

// 🧹 잔재 확인 전용 모드 — 주입은 건드리지 않고 "지금 트리에 남아 있나"만 본다(위 VERIFY_CLEAN 주석).
if (VERIFY_CLEAN) {
  const dirty = []
  for (const m of ALL) {
    const abs = path.join(ROOT, m.file)
    if (!fs.existsSync(abs)) continue // 파일 이동은 전수 모드가 "낡은 지도"로 따로 보고한다
    const s = fs.readFileSync(abs, 'utf8')
    if (!m.replace) continue
    // 🩸 2026-08-31: 여기 있던 판정 `!s.includes(find) && s.includes(replace)` 는 **추가형 주입을
    //   통째로 못 봤다.** `replace` 가 `find` 를 품는 주입(줄을 바꾸는 게 아니라 **덧붙이는** 형태,
    //   예: `company: […],` → `company: […], influencer: ['collect'],`)은 주입된 뒤에도 `find` 가
    //   그대로 남아 있어 첫 조건이 거짓이 된다. 실제로 그날 harness 를 중간에 끊었더니
    //   `lane-boost.ts` 에 주입이 남았는데 `--verify-clean` 이 **"깨끗함"** 이라고 답했고,
    //   `git add -A` 로 하마터면 그대로 커밋될 뻔했다(대표 확인 사항인 레인 보강 대상을 넓히는 내용).
    //   ⇒ 추가형은 `replace` 존재만으로 판정한다(정상 코드엔 `replace` 가 있을 수 없다 — 더 긴 문자열).
    const additive = m.replace.includes(m.find)
    const injected = s.includes(m.replace) && (additive || !s.includes(m.find))
    if (injected) dirty.push(`${m.file} — ${m.name}`)
  }
  if (dirty.length) {
    console.error(`\n❌ 주입 잔재 ${dirty.length}건 — **커밋하지 말 것**\n`)
    for (const d of dirty) console.error(`   • ${d}`)
    console.error(`\n   복원: git checkout -- <위 파일들>\n`)
    process.exit(1)
  }
  console.log(`✅ 주입 잔재 0 — 작업트리 깨끗함 (${ALL.length}건 확인)`)
  process.exit(0)
}

/**
 * 🩸 자기 무결성 — **주입이 조용히 사라지는 세 번째 형태**: 병합이 `},\n  {` 경계를 삼켜
 *   두 항목이 **한 객체로 융합**된다. JS 객체 리터럴은 같은 키가 두 번 나오면 **뒤엣 것이 이기고**
 *   앞 항목은 통째로 사라진다 — 문법 오류도, 카운트 경고도, 빨간불도 없다.
 *
 *   이건 가정이 아니라 실측이다: 2026-08-17 에 한 건이 그렇게 사라진 흔적이 이 파일 주석에 남아 있고,
 *   2026-09-02 에 다시 세어 보니 **10건이 그 상태로 main 에 있었다**(694개가 도는데 지도에는 704개).
 *   그 10건 중 하나는 되살리자마자 "낡은 지도" 로 드러났다 — 즉 그동안 아무것도 안 지키고 있었다.
 *
 *   ⚠️ `MUTATIONS.length` 로는 절대 못 잡는다. 융합된 항목은 배열에서 애초에 세어지지 않는다.
 *   그래서 **소스 텍스트를 직접** 읽어 객체마다 중복 키가 있는지 본다.
 */
function scanIntegrity(self, anchor, expected, label) {
  const start = self.indexOf(anchor)
  if (start === -1) return [`${label}: \`${anchor}\` 를 못 찾았다`]
  // 문자열·주석을 건너뛰며 깊이 1(배열 바로 아래) 객체를 뜬다.
  let i = self.indexOf('[', start) + 1
  let depth = 0
  let objStart = -1
  const objects = []
  const n = self.length
  while (i < n) {
    const c = self[i]
    if (c === "'" || c === '"' || c === '`') {
      const q = c
      i += 1
      while (i < n) {
        if (self[i] === '\\') { i += 2; continue }
        if (self[i] === q) break
        i += 1
      }
      i += 1
      continue
    }
    if (c === '/' && self[i + 1] === '/') { while (i < n && self[i] !== '\n') i += 1; continue }
    if (c === '/' && self[i + 1] === '*') { i = self.indexOf('*/', i) + 2; continue }
    if (c === '{' || c === '[' || c === '(') { if (c === '{' && depth === 0) objStart = i; depth += 1; i += 1; continue }
    if (c === '}' || c === ']' || c === ')') {
      if (c === ']' && depth === 0) break
      depth -= 1
      if (depth === 0 && c === '}') objects.push(self.slice(objStart + 1, i))
      i += 1
      continue
    }
    i += 1
  }
  const bad = []
  for (const body of objects) {
    // 깊이 0 의 `키:` 만 센다(문자열 안의 콜론은 위 스캐너가 이미 건너뛴다).
    const seen = new Set()
    const dup = new Set()
    let d = 0
    let j = 0
    while (j < body.length) {
      const c = body[j]
      if (c === "'" || c === '"' || c === '`') {
        const q = c
        j += 1
        while (j < body.length) {
          if (body[j] === '\\') { j += 2; continue }
          if (body[j] === q) break
          j += 1
        }
        j += 1
        continue
      }
      if (c === '/' && body[j + 1] === '/') { while (j < body.length && body[j] !== '\n') j += 1; continue }
      if (c === '/' && body[j + 1] === '*') { j = body.indexOf('*/', j) + 2; continue }
      if (c === '{' || c === '[' || c === '(') { d += 1; j += 1; continue }
      if (c === '}' || c === ']' || c === ')') { d -= 1; j += 1; continue }
      if (d === 0) {
        const m = /^(name|file|find|replace|test|why)\s*:/.exec(body.slice(j, j + 12))
        if (m && (j === 0 || ' \n\t'.includes(body[j - 1]))) {
          if (seen.has(m[1])) dup.add(m[1])
          seen.add(m[1])
          j += m[0].length
          continue
        }
      }
      j += 1
    }
    if (dup.size) {
      const first = /name\s*:\s*'((?:[^'\\]|\\.)*)'/.exec(body)
      bad.push(`한 객체에 키가 두 벌 [${[...dup].join(', ')}] — 병합이 \`},{\` 경계를 삼켜 주입 둘이 융합됐다 (첫 항목: ${first ? first[1].slice(0, 40) : '?'})`)
    }
  }
  if (objects.length !== expected) {
    bad.push(`${label}: 소스의 객체 ${objects.length}개 ≠ 배열 ${expected}개 — 세지 못한 항목이 있다`)
  }
  return bad
}

/**
 * 🔴 **분할 파일도 같은 검사를 받는다.** 안 하면 융합-키 사고(주입이 조용히 사라지는 형태)가
 * 새 파일에서 그대로 재발한다 — 나누면서 보호만 빠지는 것이 가장 흔한 퇴행이다.
 */
const integrity = [
  ...scanIntegrity(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8'),
    'const MUTATIONS = [', MUTATIONS.length, 'check-guard-mutations.mjs'),
  ...SPLIT_FILES.flatMap((f) => scanIntegrity(
    fs.readFileSync(path.join(MUTATIONS_DIR, f), 'utf8'),
    // 🩸 앵커에 줄바꿈까지 넣는다 — `export default [` 만 쓰면 **헤더 주석 안의 설명 문장**
    //    ("요지는 `export default [ … ]` 하나")이 먼저 잡혀 거기서부터 훑고 객체 0개를 센다.
    //    첫 판이 실제로 그랬고, 이 무결성 검사가 그걸 잡았다.
    'export default [\n', SPLIT_COUNT.get(f) ?? 0, `scripts/mutations/${f}`,
  )),
]
if (integrity.length) {
  console.error('\n❌ guard-mutations 자기 무결성 실패 — 주입 지도가 조용히 항목을 잃었다\n')
  for (const b of integrity) console.error(`   • ${b}`)
  console.error('\n   조치: 융합된 객체를 `},\\n  {` 로 다시 가른다. JS 는 뒤엣 키가 이기므로 **앞 항목이 통째로 사라진 상태**다.\n')
  process.exit(1)
}

/**
 * 🧩 조각 선택 — `assignShards` 가 **테스트 파일 단위로 묶어** 배분한다.
 *
 * 🔑 같은 테스트를 쓰는 주입이 한 조각에 모이는 것이 요점이다. 아래 `baselineGreen` 이
 * 테스트 파일별로 baseline 을 한 번 돌므로, 흩뿌리면 그 baseline 이 **조각마다 중복**된다
 * (실측: 최대 조각 vitest 호출 396 → 245, −38%). 근거·수치는 `guard-mutations-shard.mjs`.
 * 조각이 아니면 전부 통과한다(`has` 가 null 이면 무조건 true).
 */
const SHARD_BASE = SHARD && CHANGED && !SCOPE.full ? ALL.filter(inChanged) : ALL
const SHARD_PICK = SHARD
  ? new Set(assignShards(SHARD_BASE, SHARD.total).map((k, i) => (k === SHARD.index ? SHARD_BASE[i].name : null)).filter(Boolean))
  : null
const inShard = (m) => !SHARD_PICK || SHARD_PICK.has(m.name)

const planned = ALL.filter((m) => (!ONLY || m.name.includes(ONLY)) && inShard(m) && inChanged(m) && inNear(m)).length
if (SHARD) {
  console.log(
    `🧬 guard-mutations(--shard ${SHARD.index}/${SHARD.total}): 전체 ${ALL.length}건 중 **${planned}건**.\n` +
      `   ⚠️ 이 조각 하나가 초록이라고 전수가 초록인 건 아니다 — 조각 ${SHARD.total}개가 모두 초록이어야 전수다.\n`,
  )
  // 🚨 조각이 0건을 고르면 **실패**다 — n 이 주입 수보다 크거나 분배가 깨진 것이고,
  //    그대로 두면 "조각 전부 초록" 이 실제로는 아무것도 안 돈 것일 수 있다(이 레포의 조용한 부재).
  if (planned === 0) {
    console.error(`❌ --shard ${SHARD.index}/${SHARD.total} 이 고른 주입이 0건이다 — 분배가 깨졌거나 n 이 과하다.`)
    process.exit(1)
  }
} else if (NEAR_PICK) {
  console.log(`🧬 guard-mutations(--near-edits): ${ALL.length}건 중 **${planned}건** — 고친 줄 근처·바꾼 시험에 걸린 것만.`)
  console.log('   ⚠️ 올리기 전 안내다. CI 는 변경분(--changed)을 다시 돈다.\n')
} else if (SCOPE.full) {
  console.log(`🧬 guard-mutations: ${ALL.length}개 주입 검증 (각각 소스를 잠깐 고쳤다가 되돌린다)\n`)
  if (CHANGED) console.log(`   ⚠️ 전수로 돈다 — ${SCOPE.why}\n`)
} else {
  console.log(`🧬 guard-mutations(--changed): ${ALL.length}건 중 **${planned}건** — 이 브랜치가 바꾼 파일 ${SCOPE.files.size}개에 걸린 것만.`)
  console.log('   ⚠️ 전수는 main push·야간(guard-mutations-full.yml)이 돈다. 여기서 초록이라고 전수가 초록인 건 아니다.\n')
}

let onlyMatched = 0
for (const m of ALL) {
  if (ONLY && !m.name.includes(ONLY)) continue
  if (ONLY) onlyMatched += 1
  if (!inShard(m)) continue
  if (!inNear(m)) continue
  if (BUDGET_MS && Date.now() - T0 > BUDGET_MS) { budgetSkipped += 1; continue }
  if (!inScope(m, SCOPE) && !CHANGED_NAMES.has(m.name)) continue
  const abs = path.join(ROOT, m.file)
  if (!fs.existsSync(abs)) { problems.push(`${m.name}: 파일 없음 — ${m.file} (코드가 옮겨갔다)`); continue }
  const src = fs.readFileSync(abs, 'utf8')
  // 🔑 세는 것도 고치는 것도 **주석 밖에서만** 한다. 주석을 고쳐 봐야 동작은 안 바뀌므로,
  //   주석에 걸린 주입은 "가드가 헛돈다"가 아니라 "지도가 낡았다"로 보고해야 맞다.
  const masked = maskComments(src, m.file)
  // 판정은 **매치가 코드에서 시작하는가**로 한다. 문자열 전체를 마스킹된 사본에서 찾으면,
  // 뒤쪽 주석을 앵커로 포함한 주입(`… : S2_REGIONS // 아무…`)을 거짓으로 "주석뿐"이라 부른다
  // — 실제로 그렇게 두 건을 오탐했다. 시작 위치만 보면 둘 다 정확히 갈린다.
  const inComment = (i) => masked[i] === ' ' && src[i] !== ' '
  const hits = []
  for (let i = src.indexOf(m.find); i !== -1; i = src.indexOf(m.find, i + 1)) hits.push(i)
  const live = hits.filter((i) => !inComment(i))
  const rawCount = hits.length
  const count = live.length
  if (count === 0) {
    problems.push(
      rawCount > 0
        ? `${m.name}: 주입 대상이 **주석에만** 있다 — ${m.file} 의 \`${m.find.slice(0, 50)}…\` (낡은 지도: 코드에서 사라졌고 설명만 남았다)`
        : `${m.name}: 주입 대상을 못 찾음 — ${m.file} 의 \`${m.find.slice(0, 50)}…\` (낡은 지도)`,
    )
    continue
  }
  if (count > 1) { problems.push(`${m.name}: 주입 대상이 ${count}곳 — 유일해야 한다(엉뚱한 곳을 고칠 수 있다)`); continue }
  // 주석에도 같은 문자열이 있을 수 있으므로 **코드 쪽 인덱스로** 바꾼다
  // (`String.replace` 는 첫 등장을 바꾸는데, 그게 주석일 수 있다).
  const at = live[0]
  // 🗺️ 지도만 보는 모드 — 여기까지 왔으면 `find` 가 코드에 유일하게 있다는 뜻이다. 주입은 하지 않는다.
  if (MAP_ONLY) { mapOk += 1; continue }

  pending.set(abs, src)
  let stillGreen
  try {
    fs.writeFileSync(abs, src.slice(0, at) + m.replace + src.slice(at + m.find.length))
    stillGreen = runTest(m.test)
  } finally {
    fs.writeFileSync(abs, src)
    pending.delete(abs)
  }
  if (stillGreen) problems.push(`${m.name}: 결함을 심었는데 \`${m.test}\` 가 **통과** — 이 가드는 아무것도 안 지킨다.\n      (${m.why})`)
  // 🟢 빨간 것이 빨간 채로 남은 걸 "잡았다"로 읽지 않는다 — 주입 전 상태를 확인한다.
  const base = stillGreen ? true : baselineGreen(m.test)
  if (!stillGreen && !base) {
    problems.push(`${m.name}: \`${m.test}\` 가 **주입 전에도 빨갛다** — 이 주입은 아무것도 증명하지 못한다.\n      (경로가 틀렸거나 그 테스트가 이미 깨져 있다)`)
  }
  console.log(`   ${stillGreen || !base ? '❌' : '✅'} ${m.name}`)
}

// 🔒 마지막 안전 확인 — 어떤 경로로든 소스가 바뀐 채 남지 않았는지.
for (const m of ALL) {
  const abs = path.join(ROOT, m.file)
  // 한 번만 읽는다 — 두 번 읽으면 그 사이 다른 프로세스가 쓰는 찰나에 앞뒤가 다른 내용을 비교한다.
  const now = m.replace && fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : ''
  if (now.includes(m.replace) && m.replace && !now.includes(m.find)) {
    problems.push(`⚠️ 복원 실패 의심: ${m.file} — \`git diff\` 로 확인할 것`)
  }
}

/**
 * 🚨 `--only` 가 아무것도 못 고르면 **실패**다 — `--map-only` 에서도 마찬가지다.
 *
 * 🩸 2026-09-15: 이 검사가 아래 `MAP_ONLY` **조기 종료 뒤에** 있었다. 그래서
 *    `--map-only --only <오타>` 는 `✅ 주입 지도 0건 성함` 을 찍고 **exit 0** 했다.
 *    하필 `--map-only` 가 커밋 전에 돌리는 모드라, 가짜 초록불이 가장 필요한 순간에 떴다.
 *    (실제로 파일명으로 불러서 그 초록불을 받았다 — 필터는 이름 부분일치다.)
 *    이 파일의 존재 이유가 "검사가 실패할 수 없음" 을 막는 것인데 그 구멍이 자기 안에 있었다.
 *
 * 🩸 2026-12-22: 이 검사가 아래 `problems` 보고보다 **뒤에** 있었다. 다른 파일에 문제가 하나라도 보이면
 *    그쪽이 먼저 `exit 0`(기본 모드)으로 끝내서 0건인데 또 초록불이 났고, 그 우연이 라이브 배포를 막았다.
 */
if (ONLY && onlyMatched === 0 && mapOk === 0) {
  console.error(`\n❌ guard-mutations: --only "${ONLY}" 에 걸린 주입이 0건이다.`)
  console.error('   이 필터는 정규식이 아니라 이름 **부분일치**다 — "a|b" 같은 건 안 먹고, 파일명도 안 먹는다.')
  console.error('   여러 건을 돌리려면 각각 따로 부르거나 인자 없이 전수로 돌려라.')
  process.exit(1)
}
if (problems.length) {
  console.error(`\n❌ guard-mutations: ${problems.length}건\n`)
  for (const p of problems) console.error(`   • ${p}`)
  console.error(`
   이 검사가 실패한다는 것은 **가드가 지키는 척만 하고 있다**는 뜻이다.
   조치: 그 테스트의 픽스처가 정말 그 경우를 담고 있는지 보라(오늘 세 번 다 픽스처 문제였다).
`)
  process.exit(STRICT ? 1 : 0)
}
if (MAP_ONLY) {
  console.log(`\n✅ guard-mutations(--map-only): 주입 지도 ${mapOk}건 성함 — find 가 코드에 유일하게 존재.`)
  console.log('   ⚠️ 이 모드는 **되돌려-검증을 하지 않는다**(가드가 실제로 실패하는지는 안 봄).')
  console.log('      커밋 전 지도 점검용 — 전수는 CI 가, 바꾼 항목은 `--only` 로 돌릴 것.')
  process.exit(0)
}
/**
 * 🚨 되돌려-검증 모드에서도 같은 판정(위에서 이미 걸렀으면 여기 안 온다).
 *   전에는 0건을 돌고도 "전부 빨간불 확인" 을 찍었다 — 2026-08-27 에 `--only "a|b|c"` 로 부르고
 *   (이 필터는 정규식이 아니라 **단순 부분일치**다) 초록불을 받았는데 실제로 돈 주입은 0건이었다.
 *   "검사가 실패할 수 없음" 이 이 레포가 반복해 당한 자리고, 하필 그 검사기 자신이 그랬다.
 */
if (ONLY && onlyMatched === 0) {
  console.error(`\n❌ guard-mutations: --only "${ONLY}" 에 걸린 주입이 0건이다.`)
  console.error('   이 필터는 정규식이 아니라 이름 **부분일치**다 — "a|b" 같은 건 안 먹는다.')
  console.error('   여러 건을 돌리려면 각각 따로 부르거나 인자 없이 전수로 돌려라.')
  process.exit(1)
}
if (NEAR_PICK) {
  const ran = planned - budgetSkipped
  console.log(`\n✅ guard-mutations(--near-edits): ${ran}건 빨간불 확인 (${Math.round((Date.now() - T0) / 1000)}초).`)
  if (budgetSkipped) console.log(`   ⚠️ 시간 한도로 ${budgetSkipped}건은 못 돌렸다 — CI 가 본다.`)
  process.exit(0)
}
console.log(`\n✅ guard-mutations: ${ONLY ? `${onlyMatched}개(--only "${ONLY}")` : `${planned}개`} 주입 전부 빨간불 확인 — 가드가 실제로 실패할 수 있다.`)
