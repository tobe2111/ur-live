/**
 * 🗂️ **알람이 모는 레인 등록부** — "어떤 이름의 DO 가 무엇을 돌리는가" 한 곳.
 *
 * ## 왜 등록부인가
 * 시범(2026-08-02 `enrich-influencer`)이 통과하자 남은 레인으로 넓힐 차례가 됐는데, DO 클래스를 레인마다
 * 새로 만들면 `wrangler-ads.toml` 마이그레이션이 레인 수만큼 늘어난다. DO **인스턴스**는 이름으로 갈리므로
 * (`idFromName(lane)`), **클래스 하나 + 이름별 인스턴스**면 바인딩 변경 없이 레인을 늘릴 수 있다.
 * ⇒ DO 는 자기 이름(`ctx.id.name`)으로 이 표를 찾아 실행한다.
 *
 * ## 🩺 왜 이 두 레인부터인가 (라이브 근거)
 * ```
 *   enrich-influencer  알람 전: 마지막 실행 4시간 전 · 알람 후: 12회/시간, 시간당 ~150명 측정
 *   maintenance        커서가 KST 10:00 이후 13시간 제자리 · region_pending 32,761 불변
 *                      KST 21:00 사망(CPU) · 22:00 디스패치됐는데 성공·실패 어느 기록도 없음
 * ```
 * 정비는 단계가 `hourUTC` 에 묶여 **하루 3~4회차**뿐이라, 한 번 죽으면 다음 기회가 6~12시간 뒤다.
 * 알람으로 옮기면 회차가 시간당 12회가 되고 **검증 주기도 12시간 → 5분**이 된다.
 *
 * ⚠️ **아무 레인이나 얹지 말 것.** 알람은 자기 인보케이션을 쓰므로 무료 한도를 레인 수만큼 곱한다.
 *   얹을 근거는 "cron 회차를 못 받아 굶는다" 또는 "회차가 죽어 진도가 안 나간다" 여야 한다 —
 *   하루 1회면 충분한 배치(주간 리포트 등)는 cron 이 맞다.
 */
import { DAILY_INTERVAL_HOURS } from './lane-adaptive-interval'
import type { Env } from '@/worker/types/env'

export interface AlarmLane {
  /** 기본 간격 override(ms). 미지정이면 정책 기본(5분). */
  intervalMs?: number
  /** 시간당 상한 override. 미지정이면 정책 기본(12). */
  runsPerHour?: number
  /**
   * ⏳ 최소 실행 간격(시간). 지정하면 **경과 시간**으로 판정한다 — 시각의 짝수성으로 막으면
   *   유실된 회차를 다음 시간이 못 이어받는다(근거·실측은 `dueByElapsed`).
   */
  minIntervalHours?: number
  run: (env: Env) => Promise<unknown>
}

/**
 * 🔑 키가 곧 DO 인스턴스 이름이다. 이름을 바꾸면 **다른 인스턴스**가 되어 저장된 알람·카운터가 끊긴다
 *   (옛 인스턴스의 알람이 계속 깨어나 같은 큐를 두 번 집는다) — 이름은 함부로 바꾸지 말 것.
 */
/**
 * 🍰 **측정 샤드 수** — 인플루언서 보강을 몇 갈래로 나눠 돌릴까 (2026-08-09, 대표 승인 "2배부터").
 *
 * ## 왜 필요했나 (라이브 실측)
 * 측정이 **하루 ~4,200 에 묶여** 유입(6,000)을 못 따라가 백로그가 매일 +1,800 씩 늘고 있었다.
 * 그런데 한 회차는 이미 꽉 찼다 — `spent=44 / budget_total=45`, 처리 20행. **인보케이션당
 * 서브리퀘스트가 천장**이라 한 갈래로는 더 못 짠다.
 *
 * ⇒ 늘리는 유일한 길은 **갈래를 늘리는 것**이다. 알람 레인은 이름별 DO 인스턴스라 각자 자기
 *   인보케이션·자기 예산을 받는다 — **무료에서도 배수가 난다**(유료 전환 없이).
 *
 * ## 왜 지금까지 안 돌았나 — 이사 중 유실
 * 원래 `enrich-influencer-driver` 가 자식 K개를 띄웠는데, 그 kick 은 `if (!laneAlarmOn)` 게이트 뒤에 있다.
 * 2026-08-02 알람 전환 이후 **cron 은 "알람이 하겠지" 하고 손을 뗐고 알람 등록부엔 그 레인이 없었다.**
 * 그래서 4배 팬아웃이 **6일간 조용히 사라졌다**(하트비트 152시간 정지). `lane-alarm-boot.ts` 헤더가
 * 예고한 *"cron 킥은 게이트로 꺼져 있어 이 레인이 통째로 사라진다"* 가 실제로 일어난 것이다.
 *
 * ## 2 → 4 (2026-08-10, 대표 기승인 "차단 0이면 4배")
 * 2샤드로 하루를 돌린 실측이 조건을 채웠다:
 * ```
 *   차단 blocked 0 (ok 12,723)      샤드 둘 다 생존      백로그 28,759 → 26,057 (감소 유지)
 *   시간당 측정 180(1샤드) → 440    ← 14~19시 정상 구간 실측
 * ```
 * ⚠️ **네이버 부하가 또 배가 된다**(ok 12,723 → 2만대 후반 추정). **그 구간 데이터는 아직 없다** —
 *   올린 뒤 하루는 `blocked` 를 매일 봐야 하고, 차단이 뜨면 **즉시 이 값을 1 로** 되돌린다.
 *
 * ## 값을 올릴 때
 * ⚠️ **차단 수치를 먼저 본다.** 측정은 네이버를 직접 조회하므로 샤드 수만큼 부하가 곱해진다:
 *   `platform_settings.ads_naver_crawl_block` 의 `blocked` 가 0 을 유지하는지 하루 지켜본 뒤 올릴 것.
 *   차단당하면 측정이 통째로 멎어서, 얻는 것보다 잃는 게 크다.
 * 🔙 **롤백은 이 값을 1 로** — 그러면 `sliceClause` 가 조건을 안 붙여 샤딩 이전과 완전히 같아진다
 *   (남는 DO 인스턴스는 `lookupAlarmLane` 이 null 을 줘 조용히 멎는다 — 유령이 안 남는다).
 *   2 로 내리는 중간 롤백도 같은 방식으로 안전하다.
 */
export const ENRICH_SHARDS = 4

/**
 * 측정 샤드 레인들을 **생성**한다 — 손으로 나열하면 샤드 수와 `slice.k` 가 어긋나
 * 두 레인이 같은 사람을 재거나(중복) 일부가 영영 안 잡힌다(누락).
 *
 * 🔑 **샤드 0 의 이름은 `enrich-influencer` 그대로** — 이름이 곧 DO 인스턴스라, 바꾸면 기존
 *   알람·카운터가 끊기고 옛 인스턴스가 계속 깨어나 같은 큐를 두 번 집는다(위 주석).
 * 📗 샤드 1+ 는 **네이버 전용**(`naverOnly`) — YT 는 `slice` 를 안 받아 샤드마다 통째로 반복되는데
 *   YT 쿼터는 이미 초과이고 백로그의 98%가 네이버다(`naverOnly` docblock 에 실측).
 */
function enrichShardLanes(shards: number): Record<string, AlarmLane> {
  const k = Math.max(1, Math.floor(shards))
  const out: Record<string, AlarmLane> = {}
  for (let i = 0; i < k; i++) {
    out[i === 0 ? 'enrich-influencer' : `enrich-influencer-${i + 1}`] = {
      run: async (env) => {
        // 🔌 킬스위치 — 규약 "게이트는 러너 안"(§2차 이관). 이 줄이 없으면 알람 모드에서 스위치가
        //   죽은 손잡이가 된다(cron 폴백에만 게이트가 남는 "이사 중 유실" — 2026-08-09 발견·수리).
        if ((env as unknown as { ADS_INFLUENCER_ENRICH_DISABLED?: string }).ADS_INFLUENCER_ENRICH_DISABLED === 'true') return { skipped: 'disabled' }
        const { runInfluencerEnrich } = await import('@/features/marketing/api/influencer-enrich-lane')
        return runInfluencerEnrich(env, 0, undefined, k > 1 ? { i, k } : null, { driver: 'alarm', naverOnly: i > 0 })
      },
    }
  }
  return out
}

export const ALARM_LANES: Record<string, AlarmLane> = {
  ...enrichShardLanes(ENRICH_SHARDS),
  maintenance: {
    run: async (env) => {
      // 🐕 유입량 감시 — **매시간 들여다보고 하루 한 번만 판정**한다(날짜 도장). 일 1회 레인에 두면
      //   그 회차를 놓친 날이 통째로 비는데, 이 레포는 그 사고를 이미 겪었다(`daily-batch` 주석).
      //   완전 fail-soft 라 여기서 무슨 일이 나도 아래 정비 단계는 그대로 돈다.
      //   ⚠️ **rescan 양보보다 앞**이다 — 뒤에 두면 19시엔 감시가 통째로 안 돈다.
      try {
        const { maybeAlertInflow } = await import('@/features/marketing/api/inflow-watchdog')
        // 🗄️ **리드 테이블은 이사했다** — `ad_influencer_leads`·`ad_company_leads` 는 `ADS_DB` 로 간다.
        //   `env.DB` 를 그대로 넘기면 바인딩 후 "테이블이 없다"로 조용히 깨진다(감시가 먼저 눈이 먼다).
        //   라우터는 문장 단위라 같은 핸들로 `platform_settings`(안 옮김)도 정상 라우팅된다.
        const { adsLeadsDb } = await import('@/shared/ads/leads-db')
        const r = await maybeAlertInflow(env, adsLeadsDb(env as never) as never)
        // 📈 부족하면 **다른 레인을 더 돌린다** — 판정이 실제로 돈 회차에서만(매시간 밀어 넣으면 진동한다).
        if (r.ran && r.verdicts) { const { applyLaneBoost } = await import('./lane-boost-apply'); await applyLaneBoost(env, r.verdicts) }
      } catch { /* 감시가 정비를 멈추게 하지 않는다 */ }
      // 🤝 19시(UTC)는 야간 재보정에 양보 — cron 시절 `hourlySchedule(PHASES, [RESCAN_HOUR_UTC])` 의
      //   양보를 알람에서도 복원한다(2026-08-09 4차). 둘이 같은 MAINT_LEASE 를 다투면 진 쪽이
      //   스냅샷도 안 남기고 사라진다(maintenance-cron.ts 의 원 규약 — 시각 상수도 같은 SSOT).
      const { RESCAN_HOUR_UTC } = await import('./rescan-hour')
      if (new Date().getUTCHours() === RESCAN_HOUR_UTC) return { skipped: 'rescan_hour' }
      const { runNextMaintenancePhase } = await import('@/features/marketing/api/influencer-maintenance')
      return runNextMaintenancePhase(env)
    },
  },
  /**
   * 🎯 **인플루언서 발굴** — 대표의 유일한 우선순위인데 34개 레인 중 가장 굶고 있었다 (2026-08-03 실측).
   *
   * ## 왜 얹는가 (위 "얹을 근거" 둘 중 **둘 다** 해당)
   * ```
   *   KST 09:00 회차 (per_tick 3 · 무료)
   *     influencer  budget 1 → run:[inbound-onboarding]
   *                            deferred:[collect, consented-reminder, social-maintenance]
   * ```
   * 인플루언서 도메인은 **레인 4개가 시간당 예산 1칸**을 나눠 쓴다 → collect 는 잘해야 4시간에 한 번.
   * 그리고 그 한 번마저 죽는다:
   * ```
   *   22:00:35  디스패치 (run:['collect'])
   *   22:00:38  ads:collect  Worker exceeded CPU time limit.   ← 3초 뒤
   * ```
   * 자식 CPU 는 부모에게 청구되므로 B2B 29개와 같은 벽에 부딪힌다. 실측 결과: **마지막 성공 KST 03:01,
   * 6시간 20분 정지** — 그동안 리드 0건, 커서 0전진.
   * ⇒ 예산 재분배로는 못 푼다(누가 굶느냐만 바뀌고 벽은 그대로다). 자기 인보케이션이 있어야 한다.
   *
   * ## ⚠️ 처음 `runsPerHour: 1` 이었던 이유 — 처리량을 미는 게 아니라 **고장을 고치는 것**(현재 값은 3, 아래 🔓)
   * cron 이 원래 `0 * * * *`(시간당 1회)다. 기본 12회/시간을 그대로 받으면 그건 **설계 의도를 넘는**
   * 증설이고, 대표가 경계한 네이버 부하 증가가 된다. 여기서는 **의도한 값으로 복원만** 한다.
   *   · YT 검색은 `ytBudgetTotal`(하루 90~100)이 하드캡이라 회차 수와 무관하게 총량이 같다.
   *   · 네이버는 하루 25,000 쿼터에 실사용 ~2%.
   * ⚠️ 이 값을 올리려면 **네이버 차단 리스크를 다시 판단**할 것 — 대표 확인 사항이다.
   *
   * ## 🔓 1 → 3 (2026-09-02 대표 승인 "응 다 해줘" — 최대 수집)
   *
   * 🩸 **그 승인은 원래 다른 값에 대한 것이었고, 그게 이 항목이 생긴 이유다.** 같은 날 #1321 이
   * `ADS_COLLECT_ROUNDS`(체인 깊이) 4→12 와 폭 9→14 를 올렸는데, **라이브에서 둘 다 거의 안 먹었다**:
   * ```
   *   배포 후 첫 정각(17:00)   last_keywords[9]   total_runs 954 → 955 (+1)
   * ```
   * ① 체인은 `!laneAlarmOn` 일 때만 kick 된다(`index.ts`) — 지금은 **알람이 몰고 있어** 체인 자체를
   *    안 탄다. 즉 `ADS_COLLECT_ROUNDS` 는 이 구성에서 **죽은 손잡이**다.
   * ② 폭 cap 을 14 로 올려도 처리 수는 **인보케이션당 서브리퀘스트 예산**이 정한다(YT 동반 회차
   *    키워드당 ~6.2 → 예산 56 이면 ~9). cap 은 천장일 뿐 바닥을 못 민다.
   *
   * ⇒ **진짜 레버는 인보케이션 수**다 — 이 파일 위쪽 주석이 이미 그렇게 적어 뒀다("자기 인보케이션이
   *   있어야 한다"). 회차 하나 = 새 예산이므로, 시간당 회차를 늘리는 것만이 총량을 민다.
   *
   * **왜 12 가 아니라 3 인가** — 대표에게 보여 드리고 승인받은 숫자가 "3배"였고, 예산 검증도 3배로 했다:
   * ```
   *   collect 회차당 쓴 행 ~4,000~5,800 → 하루 ~117,000 (전체 쓰기 693,557 의 17%)
   *   3배 → +234,000 → 하루 ~927,000 / 예산 150만 = 62%     ✅
   *   12배 → +1,290,000 → 하루 ~190만 > 150만               ❌ 차단기가 자정 전에 멈춘다
   * ```
   * 승인 문구가 "다 해줘"라고 해서 **보여 드린 것보다 큰 값**을 넣지 않는다. 12 로 가려면 쓰기 예산과
   * 네이버 차단을 다시 재고 다시 판단받아야 한다.
   *
   * ⚠️ 네이버 검색 호출도 3배가 된다(하루 쿼터 25,000 대비 실사용 ~2% → ~6%). **하루 뒤
   *   `ads_naver_crawl_block.blocked` 가 0 이 아니면 즉시 1 로 되돌린다** — 이 숫자 하나가 롤백 전부다.
   *
   * 🔒 이중 실행은 리스(`ads_collect_lease`)가 막는다 — 알람과 cron 이 겹쳐도 한쪽만 잡는다.
   *   그래도 부모 쪽 디스패치는 게이트로 끈다(겹치면 순수 낭비이고, 부모 CPU 를 또 먹는다).
   */
  collect: {
    runsPerHour: 3,
    run: async (env) => {
      const { runInfluencerAutoCollect } = await import('@/features/marketing/api/influencer-auto-collect')
      return runInfluencerAutoCollect(env)
    },
  },
  /**
   * 📊 **구글시트 미러** — 전 레인 중 **최다 CPU 사망**이라 얹는다 (2026-08-04, 위 "얹을 근거" 충족).
   *
   * ```
   *   cron_failures 3일치:  ads:sheets-sync  Worker exceeded CPU time limit.  ×16
   * ```
   * 자기가 무거운 게 아니라 부모 `waitUntil` 꼬리에서 **부모가 죽을 때 끌려간다** — 대표가 이틀
   * 못 본 시트 정지(2026-08-03)가 이 모양이었다. 알람은 부모가 없어 자기 예산 30초를 받는다.
   *
   * ## ⚠️ `runsPerHour: 1` — collect 와 같은 이유(증설이 아니라 의도 복원)
   * cron 설계가 매시간 1회다. 더 돌리면 Sheets API 쿼터와 D1 페이지 읽기(풀 성장 비례)만 태운다.
   * 게이트(`ADS_SHEETS_SYNC_ENABLED`)는 러너 안에서 본다 — 알람은 매시간 무조건 깨므로.
   * 🔒 이중 실행: cron 쪽 디스패치는 `!laneAlarmOn` 게이트로 끊는다(collect·maintenance 와 동일).
   *   시트 미러는 리스가 없어(커서 기반 append) 겹치면 **행이 중복**된다 — 게이트가 유일한 방어다.
   */
  'sheets-sync': {
    runsPerHour: 1,
    run: async (env) => {
      const { runSheetsMirrorDirect } = await import('./sheets-mirror-lane')
      return runSheetsMirrorDirect(env)
    },
  },
  /**
   * 📊 **파트너 풀 · 매장후보 풀 → 구글시트** (2026-11-04 대표 "모두 다 연동하고픈데").
   * 두 풀을 한 레인에서 차례로 돈다(레인 하나 = 정각 부모 서브리퀘스트 +1 뿐). 한 풀의 실패가 다른 풀을
   * 막지 않게 각자 결과를 받는다(`syncPoolToSheets` 는 throw 하지 않는다). 시트 주소를 아직 안 정한 풀은 no-op.
   * 게이트는 인플루언서 미러와 같은 `ADS_SHEETS_SYNC_ENABLED`. 알람 전용이다(cron 대응 없음 — 새 레인이라 겹칠 cron 이 없다).
   */
  'sheets-sync-pools': {
    runsPerHour: 1,
    run: async (env) => {
      if (env.ADS_SHEETS_SYNC_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { syncPoolToSheets, SHEET_POOLS } = await import('@/features/marketing/api/pool-sheets-sync')
      const out: Record<string, unknown> = {}
      for (const p of SHEET_POOLS) out[p] = await syncPoolToSheets(env, p, 'cron')
      // 📒 광고주 이메일 시트(2026-12-02) — 대표가 넣은 사업자번호에 이메일을 채운다(advertiser-email-sheet.ts). 시트 주소 없으면 no-op.
      const { syncAdvertiserSheet } = await import('@/features/marketing/api/advertiser-email-sheet')
      out.advertiser = await syncAdvertiserSheet(env)
      return out
    },
  },
  /**
   * ⏰ **2차 이관 5레인** (2026-08-05 — sheets-sync 24h 판정 통과 후 확장).
   *
   * ## 근거 — 대조 실험이 라이브에서 완결됐다
   * ```
   *   10:00 KST 회차(역사적 최다 사망 시각):
   *     sheets-sync(알람)              ok=true 10.8s      ← 어제까지 매일 죽던 레인
   *     collect-company(cron 잔류)     CPU 사망
   *     sweep-kakao-chain(cron 잔류)   CPU 사망
   * ```
   * 이관 전 3일 사망: sheets-sync ×16 → 이관 후 24h **0**. 같은 회차에서 cron 잔류만 죽는다.
   *
   * ## 공통 규약 (sheets-sync 와 동일)
   * · `runsPerHour: 1` — 증설 아님, cron 의도 복원(외부 API 쿼터 불변)
   * · **게이트는 러너 안에서** — 알람은 매시간 무조건 깨므로 env 게이트를 여기서 본다(OFF = no-op)
   * · cron 쪽은 `!laneAlarmOn` 게이트로 손 뗌(이중 실행 차단 — index.ts 각 kick)
   * · 직접 호출(SELF 홉 없음) — 알람 인보케이션이 자기 예산이라 홉이 낭비다
   */
  'collect-company': {
    runsPerHour: 1,
    run: async (env) => {
      if (env.ADS_COMPANY_COLLECT_ENABLED !== 'true') return { skipped: 'gate_off' }
      // cron 시절 홀수시 격리(짝수시 storeinfo 와 예산 반토막 방지)는 **부모 예산을 나누던 시절의 이유**다.
      // 알람은 자기 예산이라 격리가 불필요하지만, 외부(네이버 지역검색) 호출량 의도는 보존한다 — 홀수시만.
      if (new Date().getUTCHours() % 2 !== 1) return { skipped: 'even_hour' }
      const { runCompanyAutoCollect } = await import('@/features/marketing/api/company-collect')
      return runCompanyAutoCollect(env)
    },
  },
  /**
   * 🏠 **홈페이지 출처 전용 발굴** (2026-08-22, 대표 *"홈페이지 출처 DB를 최대한 많이 확보할 수도 있어?"*)
   *
   * ## 승격 근거 = 이 등록부 헤더가 요구하는 "회차를 못 받아 굶는다" (라이브 실측)
   * ```
   *   ads_company_stats   keywords: 3 · spent: 12/50 · run_ms: 12,571 · deadline_hit: true
   * ```
   * 위 `collect-company` 는 키워드마다 [지역검색 → 카카오 → 웹문서] 를 순차로 돌고 **12초 마감**이라,
   * 줄의 맨 끝인 웹문서가 가장 먼저 잘린다. **예산이 아니라 벽시계가 천장**이라(12/50 밖에 안 썼다)
   * 예산을 키워도 안 늘어난다. 게다가 그 레인은 홀수시만 = 하루 12회다.
   * 웹문서는 **연락처 수율 1위 경로**다(webkr 29.0% vs commerce 13.2% vs storeinfo 0.2%).
   *
   * ⇒ 웹문서만 도는 별도 인스턴스를 준다. 알람 레인은 자기 인보케이션·자기 12초를 받으므로
   *   무료 플랜에서도 회차가 곱해진다. 매시간(홀짝 게이트 없음) — 네이버 쿼터는 0.7% 만 쓰고 있다.
   * 🔻 롤백: env `ADS_WEBKR_LANE_DISABLED='true'`.
   */
  'collect-webkr': {
    runsPerHour: 1,
    run: async (env) => {
      if (env.ADS_COMPANY_COLLECT_ENABLED !== 'true') return { skipped: 'gate_off' }
      if (env.ADS_WEBKR_LANE_DISABLED === 'true') return { skipped: 'gate_off' }
      const { runWebkrCollect } = await import('@/features/marketing/api/webkr-collect')
      return runWebkrCollect(env)
    },
  },
  /**
   * 📞 **시간당 3** (2026-11-02 대표 *"다 해줘"* — 파트너 풀 개선 목록 ④). 위 '2차 이관 공통 규약'의 1 에서 올렸다.
   *   근거(라이브): 하루 조회 1,092 = 카카오 로컬 무료 쿼터 10만/일의 **1%**, 그런데 전문서비스 전화 보유 10% ·
   *   인테리어 19% · 간판 26%. 회차는 `stopped_by: deadline` 으로 끝나는 자기 인보케이션이라(12초 마감 · 자기 예산)
   *   회차를 늘려도 다른 레인 예산을 안 뺏는다. 3 은 `MAX_BOOST_RUNS_PER_HOUR` 와 같은 안전선이다.
   *   🔻 롤백: 이 값을 1 로.
   */
  'sweep-kakao-chain': {
    runsPerHour: 3,
    run: async (env) => {
      if ((env as unknown as { ADS_ENRICH_DISABLED?: string }).ADS_ENRICH_DISABLED === 'true') return { skipped: 'gate_off' }
      const { runKakaoPhoneSweep } = await import('@/features/marketing/api/company-collect')
      return runKakaoPhoneSweep(env)
    },
  },
  // ⚠️ 키 = DO 인스턴스 이름 = 하트비트 이름. 쿼리 포함 이름을 **그대로** 쓴다 — 바꾸면 라이브의
  //   옛 행 `ads:reclassify-company?passes=5` 가 남아 stale watch 가 영원히 운다(이름은 못생겨도 안정이 먼저).
  'reclassify-company?passes=5': {
    runsPerHour: 1,
    run: async (env) => {
      if ((env as unknown as { ADS_ENRICH_DISABLED?: string }).ADS_ENRICH_DISABLED === 'true') return { skipped: 'gate_off' }
      const { runReclassifyLane } = await import('@/features/marketing/api/reclassify-lane')
      return runReclassifyLane(env)
    },
  },
  'collect-store-kakao': {
    runsPerHour: 1,
    run: async (env) => {
      if ((env as unknown as { ADS_STORE_KAKAO_ENABLED?: string }).ADS_STORE_KAKAO_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { runStoreKakaoCollect } = await import('@/features/marketing/api/store-kakao-collect')
      return runStoreKakaoCollect(env)
    },
  },
  'collect-neis': {
    runsPerHour: 1,
    run: async (env) => {
      if ((env as unknown as { ADS_NEIS_ENABLED?: string }).ADS_NEIS_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { runNeisAcademyCollect } = await import('@/features/marketing/api/neis-academy-collect')
      return runNeisAcademyCollect(env)
    },
  },
  /**
   * ⏰ **3차 이관 4레인** (2026-08-09 — 2차 판정 사흘 뒤).
   *
   * ## 근거 — 남은 사망이 전부 cron 잔류다 (D1 실측, 08-05 14:00 KST 2차 이관 이후)
   * ```
   *   이관된 9레인:                     사망 0 (사흘)
   *   match-registry(cron 잔류)         ×3 (마지막 08-06 10:00 KST)
   *   collect-hira ×2 · collect-commerce · collect-storeinfo   ← 08-08 23:00 KST 한 회차에 몰살
   * ```
   * hira·commerce·storeinfo 는 #1098 이 보정값(작업량 축소)으로 1시간 전에 처방했지만, 2차까지의
   * 실측이 말하는 건 **작업량이 아니라 부모 공유가 사인**이라는 것이다(자기 일에 지친 게 아니라
   * 부모가 죽을 때 끌려간다 — sheets-sync 가 이미 증명). 보정값은 방어로 유지하고(러너 안에서 그대로
   * 작동) 구조는 알람으로 옮긴다 — 두 처방은 겹치지 않는다.
   *
   * ## 규약은 2차와 동일
   * · `runsPerHour: 1` + 짝수시 레인은 러너 안에서 시각 보존(증설 아님 — cron 의도 복원)
   * · 게이트는 러너 안(알람은 매시간 무조건 깨므로) · cron 쪽은 `!laneAlarmOn` 으로 손 뗌
   * · ⚠️ match-registry 만 킬스위치 계열(`ADS_ENRICH_DISABLED` 기본 ON) — 게이트 방향이 반대다
   */
  'match-registry': {
    runsPerHour: 1,
    run: async (env) => {
      if ((env as unknown as { ADS_ENRICH_DISABLED?: string }).ADS_ENRICH_DISABLED === 'true') return { skipped: 'gate_off' }
      const { matchRegistryEmails } = await import('@/features/marketing/api/registry-email-match')
      // 라우트(`/__ads/match-registry`)와 같은 5패스 예산 루프 — 첫 판(1패스)은 처리량을 1/5 로
      //   줄이고 있었다(2026-08-09 04:00 KST 실측 scanned=400). 두 벌이 갈리면 이렇게 된다.
      const budget = { left: 45 }
      let last = await matchRegistryEmails(env, 400, budget)
      for (let i = 1; i < 5 && !last.done && budget.left > 8; i++) last = await matchRegistryEmails(env, 400, budget)
      return last
    },
  },
  'collect-hira': {
    runsPerHour: 1,
    run: async (env) => {
      if ((env as unknown as { ADS_HIRA_ENABLED?: string }).ADS_HIRA_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { runHiraHospitalCollect } = await import('@/features/marketing/api/hira-hospital-collect')
      return runHiraHospitalCollect(env)
    },
  },
  'collect-commerce': {
    runsPerHour: 1,
    // cron 시절 everyNHours(2,0) 의도 보존 — 외부(data.go.kr) 호출량은 그대로 하루 12회 상한.
    //   ⚠️ 짝수시 판정이 아니라 **경과 2시간**이다: 알람이 유실된 짝수시를 다음 시간이 이어받아야
    //   한다(짝수성이면 복구가 홀수시에 착지해 그냥 skip → 그 회차 ~990건이 영영 사라진다).
    minIntervalHours: 2,
    run: async (env) => {
      if ((env as unknown as { ADS_COMMERCE_ENABLED?: string }).ADS_COMMERCE_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { runCommerceCollect } = await import('@/features/marketing/api/commerce-notify-collect')
      // ⏸️ B2B 보류 중이면 수집은 건너뛰고 아래 단건 조회만 한다(이 레인은 도메인 정지에서 면제 — lane-domain-pause.ts).
      const { readPausedDomains } = await import('./lane-domain-pause')
      const r = (await readPausedDomains(env)).has('company') ? { skipped_collect: 'company_paused' } : await runCommerceCollect(env)
      // 🔗 같은 원부·같은 키라 여기 붙인다 — ur-team.com 광고주 중 풀에 없는 번호를 한 건씩 찾는다(company-bizno-queue.ts).
      //   실패해도 수집 결과는 그대로 돌려준다(대기열은 다음 회차가 다시 한다).
      const { processBiznoQueue } = await import('@/features/marketing/api/company-bizno-queue')
      const bizno = await processBiznoQueue(env).catch((e: unknown) => ({ error: String((e as Error)?.message || e).slice(0, 120) }))
      return { ...r, bizno }
    },
  },
  'collect-storeinfo': {
    runsPerHour: 1,
    minIntervalHours: 2,   // 위 commerce 와 같은 이유(유실 회차를 다음 시간이 이어받는다).
    run: async (env) => {
      if (env.ADS_STOREINFO_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { runStoreInfoCollect } = await import('@/features/marketing/api/store-info-collect')
      return runStoreInfoCollect(env)
    },
  },
  /**
   * ⏰ **4차 이관 — 일 1회 레인 7개** (2026-08-09, 대표가 붙여넣은 침묵 경보의 근본 수리).
   *
   * ## 왜 — 하루 한 번뿐인 기회가 부모 사망에 걸리면 통째로 증발한다 (D1 실측)
   * ```
   *   침묵 경보:  maintenance-rescan 3.2일 · collect-localdata-chain 2.1일
   *   08-08 하루에만:  nps(16h)·daily-batch(18h)·sweep-nts(19h)·scan-notices(21h)·nara-contract(23h)
   *                    전부 발화 실종 — 그 시각들의 회차 이력이 정확히 잠정(p:1 = 부모가 꼬리 전에 사망)
   * ```
   * 매시간 레인은 한 번 죽어도 다음 정각이 있지만 **일 1회 레인은 그날이 끝**이다. 알람은 부모가
   * 없어 자기 예산을 받는다 — 1~3차와 같은 처방을, 가장 취약한(기회가 가장 희소한) 레인에 적용.
   *
   * ## 규약 — 시각은 러너 안에서 보존(외부 호출량 불변), 나머지는 1~3차와 동일
   *
   * ⚠️ **이 자리에 있던 "sweep-mx·collect-franchise 는 발화를 놓친 적 없으니 남긴다"는 전제는 2026-08-12 에
   *   반증됐다** — 아래 5차 이관 참조. 전제를 적을 때는 *언제 다시 재는가*까지 적어야 낡지 않는다.
   */
  'maintenance-rescan': {
    runsPerHour: 1,
    minIntervalHours: DAILY_INTERVAL_HOURS,   // 📅 하루 1회 — 시각은 안 고른다(위 블록 주석)
    run: async (env) => {
      if ((env as unknown as { ADS_AUTO_MAINTENANCE_ENABLED?: string }).ADS_AUTO_MAINTENANCE_ENABLED === 'false') return { skipped: 'gate_off' }
      const { runNightlyRescan } = await import('@/features/marketing/api/influencer-maintenance')
      return runNightlyRescan(env)
    },
  },
  'collect-localdata-chain': {
    runsPerHour: 1,
    minIntervalHours: DAILY_INTERVAL_HOURS,   // 📅 하루 1회 — 시각은 안 고른다(위 블록 주석)
    run: async (env) => {
      if ((env as unknown as { ADS_LOCALDATA_ENABLED?: string }).ADS_LOCALDATA_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { runLocalDataCollect } = await import('@/features/marketing/api/localdata-collect')
      return runLocalDataCollect(env)
    },
  },
  // 🎉 2026-12-23 새로 연 가게(허가일로 하루씩) — `/new-openings`·`/area-report` 의 재료. 받을 날이 없으면 요청 0 으로 끝난다.
  //   자주 도는 이유: 처음 90일을 채우는 동안 한 회차(40요청)로는 이삼일 치뿐이다. 다 채운 뒤엔 하루 한 번만 요청이 나간다.
  'collect-openings': {
    runsPerHour: 3, // 2026-12-23 정부 서버가 자주 안 받는다(522). 한 시간에 한 번이면 90일을 채우는 데 며칠씩 걸린다
    run: async (env) => {
      if ((env as unknown as { ADS_LOCALDATA_ENABLED?: string }).ADS_LOCALDATA_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { runOpeningsCollect } = await import('@/features/marketing/api/openings-collect')
      return runOpeningsCollect(env)
    },
  },
  'collect-nps': {
    runsPerHour: 1,
    minIntervalHours: DAILY_INTERVAL_HOURS,   // 📅 하루 1회 — 시각은 안 고른다(위 블록 주석)
    run: async (env) => {
      if ((env as unknown as { ADS_NPS_ENABLED?: string }).ADS_NPS_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { runNpsWorkplaceEnrich } = await import('@/features/marketing/api/nps-workplace-enrich')
      return runNpsWorkplaceEnrich(env)
    },
  },
  'daily-batch': {
    runsPerHour: 1,
    minIntervalHours: DAILY_INTERVAL_HOURS,   // 📅 하루 1회 — 시각은 안 고른다(위 블록 주석)
    run: async (env) => {
      const { runAdsDailyBatch } = await import('./daily-batch')
      return runAdsDailyBatch(env)
    },
  },
  'sweep-nts': {
    runsPerHour: 1,
    minIntervalHours: DAILY_INTERVAL_HOURS,   // 📅 하루 1회 — 시각은 안 고른다(위 블록 주석)
    run: async (env) => {
      if (env.ADS_COMPANY_COLLECT_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { sweepBusinessStatus } = await import('@/features/marketing/api/business-status-sweep')
      return sweepBusinessStatus(env)
    },
  },
  // ⚠️ 나라장터는 **opt-out**(기본 ON — 2026-08-04 대표 "자동으로 데이터 나오게끔") — 게이트 방향 주의.
  'collect-nara-contract': {
    runsPerHour: 1,
    minIntervalHours: DAILY_INTERVAL_HOURS,   // 📅 하루 1회 — 시각은 안 고른다(위 블록 주석)
    run: async (env) => {
      if ((env as unknown as { ADS_NARA_CONTRACT_ENABLED?: string }).ADS_NARA_CONTRACT_ENABLED === 'false') return { skipped: 'gate_off' }
      const { runNaraContractCollect } = await import('@/features/marketing/api/nara-contract-collect')
      return runNaraContractCollect(env)
    },
  },
  /**
   * 🏛️ **나라장터 조달업체** — 대행사 새 수집 루트 (2026-08-11 대표 *"아직 손 안댄거 다 해줘"*).
   *   근거·왜 되살렸는지(코드 12 오독으로 지워졌던 레인)는 `nara-vendor-collect.ts` 헤더.
   *   ⚠️ 게이트는 **opt-out**(기본 ON) — 계약 레인과 같은 규약(2026-08-04 대표 "자동으로 데이터 나오게끔").
   */
  'collect-nara-vendor': {
    runsPerHour: 1,
    minIntervalHours: DAILY_INTERVAL_HOURS,   // 📅 하루 1회 — 시각은 안 고른다(위 블록 주석)
    run: async (env) => {
      if ((env as unknown as { ADS_NARA_VENDOR_ENABLED?: string }).ADS_NARA_VENDOR_ENABLED === 'false') return { skipped: 'gate_off' }
      const { runNaraVendorCollect } = await import('@/features/marketing/api/nara-vendor-collect')
      return runNaraVendorCollect(env)
    },
  },
  /**
   * ⏰ **5차 이관 — 마지막 cron 잔류 일 1회 레인 2개** (2026-08-12, 대표 *"남은거 다 해결하고 종료해야지"*).
   *
   * ## 왜 — 4차가 남겨 둔 전제("이 둘은 놓친 적 없다")가 반증됐다
   * `collect-franchise` 는 08-11 오전 7시(KST) 슬롯을, `sweep-mx` 는 08-11 새벽 2시 슬롯을 걸렀다.
   * 처음엔 배포 충돌로 읽었는데, **회차 이력(`ads_tick_history`)이 다른 답을 줬다**:
   * ```
   *   h=17  ran=8  p:1      ← sweep-mx 의 유일한 슬롯
   *   h=22  ran=8  p:1      ← collect-franchise 의 유일한 슬롯
   *   그날 24회차 중 ran=8 은 이 둘뿐이고, 침묵한 레인도 정확히 이 둘뿐이다.
   *   ran<=6 인 회차는 16개 전부 정상 마감(p 없음).
   * ```
   * `p:1` 은 *"띄운 건 안다, 결과는 모른다"* 지 실패가 아니다 — 그래서 **레인 자기 통계**로 갈랐다:
   * `ads_franchise_stats.last_run` 이 **08-10 그대로**였다. 부모가 센 `ran` 에는 있는데 자식이 자기
   * 기록을 못 남겼다 ⇒ 자식이 **시작조차 못 했다**(부모가 `waitUntil` 을 비우기 전에 CPU 로 죽었다).
   * `index.ts` 가 이미 적어 둔 *"같은 시각에 겹치면 부모 CPU 를 나눠 쓰다 꼬리가 잘린다"* 그대로다.
   *
   * 🔑 **`dailyAt` 은 `isDeferrable=false`(=`always`) 라 회차 예산이 못 막는다.** 예산을 조여도 이
   *   둘은 항상 실려 나가고, 16~23 시가 이미 포화라 **혼잡한 시각의 꼬리**가 된다. 그래서 예산 조정이
   *   아니라 이관이 처방이다 — 알람은 부모가 없어 자기 인보케이션 예산을 받는다(1~4차와 같은 처방).
   *
   * ## 남긴 것
   * `silence-digest`(23h)는 **cron 에 남긴다** — 같은 날 h=23 회차는 `ran=5`로 정상 마감했고
   * 하트비트도 08-11 23:01 로 실제 발화했다. 굶은 근거가 없다. (⚠️ 다음에 h=23 이 `ran>=7`+`p:1` 로
   * 관측되면 그때 같은 처방을 적용할 것 — 이번엔 "놓친 적 없다"를 **측정으로** 확인했다.)
   */
  'sweep-mx': {
    runsPerHour: 1,
    minIntervalHours: DAILY_INTERVAL_HOURS,   // 📅 하루 1회 — 시각은 안 고른다(위 블록 주석)
    run: async (env) => {
      if (env.ADS_COMPANY_COLLECT_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { sweepEmailMx } = await import('@/features/marketing/api/email-mx-sweep')
      return sweepEmailMx(env)
    },
  },
  'collect-franchise': {
    runsPerHour: 1,
    minIntervalHours: DAILY_INTERVAL_HOURS,   // 📅 하루 1회 — 시각은 안 고른다(위 블록 주석)
    run: async (env) => {
      if ((env as unknown as { ADS_FRANCHISE_ENABLED?: string }).ADS_FRANCHISE_ENABLED !== 'true') return { skipped: 'gate_off' }
      const { runFranchiseCollect } = await import('@/features/marketing/api/franchise-collect')
      return runFranchiseCollect(env)
    },
  },
  /**
   * 🩸 **주기가 두 벌로 갈려 있었다** (2026-08-11 라이브 실측).
   *   2026-08-10 에 cron 게이트를 `dailyAt(21)` → `everyNHours(4, 1)` 로 올렸는데(대표 "셋 다 해줘"),
   *   그 게이트는 `!laneAlarmDrivesEnrich(env)` 뒤에 있고 **라이브는 알람이 몬다.** 여기 등록부는
   *   `!== 21` 그대로였다 ⇒ **증설이 배포는 됐는데 한 번도 발효되지 않았다**(`ads_notice_stats`:
   *   `last_run 2026-08-10 21:00`, `total_runs 11` = 계속 일 1회). 에러도 경보도 없었다.
   *   ⇒ 같은 레인의 주기는 **두 곳이 반드시 같아야 한다** — `ads-lane-cadence-parity` 가 강제한다.
   */
  'scan-notices': {
    runsPerHour: 1,
    run: async (env) => {
      if ((env as unknown as { ADS_NOTICE_ENABLED?: string }).ADS_NOTICE_ENABLED !== 'true') return { skipped: 'gate_off' }
      if (new Date().getUTCHours() % 4 !== 1) return { skipped: 'off_hour' }
      const { runNoticeScan } = await import('@/features/marketing/api/notice-scan')
      return runNoticeScan(env)
    },
  },
}

export const ALARM_LANE_NAMES = Object.keys(ALARM_LANES)

/** 이름 → 레인. 모르는 이름이면 null(알람은 다음 회차를 걸지 않고 조용히 멎는다 — 유령 인스턴스 방지). */
export const lookupAlarmLane = (name: string | null | undefined): AlarmLane | null =>
  (name && Object.prototype.hasOwnProperty.call(ALARM_LANES, name) ? ALARM_LANES[name]! : null)
