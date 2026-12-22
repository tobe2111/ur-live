import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * 🖼️ 데모 이미지 출처(provenance) 불변식 — 2026-08-17 UX 전수검사 실사고에서 도출.
 *
 * 라이브 /stays 첫 화면에 **연합뉴스 워터마크 사진**(demo-stay-80)이 떠 있었다. 08-08 에 언론사
 * 차단 목록(BLOCKED_PHOTO_HOSTS)을 만들었지만 세 개의 구멍으로 살아남았다:
 *   ① 7월에 이미 R2 로 이관(세탁)된 사진은 URL 호스트 검사가 영영 못 잡는다
 *   ② recondition 의 keepOld(옛 커버 유지)가 차단 검사를 안 했다
 *   ③ 이관 경로가 차단 URL 을 그대로 R2 로 옮겨 세탁을 계속 만들 수 있었다
 *
 * 2026-12-22 ①②는 원인째 사라졌다: 시범 상품은 우리 사진만 쓴다(demo-own-photos-2026-12-22.test.ts).
 *   여기서는 ③ 이관 경로만 소스로 고정한다.
 */

const cron = readFileSync(join(process.cwd(), 'src/worker/cron/demo-image-rehost.ts'), 'utf8')

describe('데모 이미지 출처 불변식 (demo-image-rehost)', () => {
  it('③ 이관(rehost)은 차단 출처 URL 을 R2 로 세탁하지 않는다 — 두 경로 모두', () => {
    // rehostImageToR2 호출 앞에 isBlockedPhotoUrl 게이트가 있어야 한다. 호출은 2곳
    // (bulk 1 + cron 스테이지② 1).
    const bulk = cron.match(/demo-bulk-rehost/g) ?? []
    expect(bulk.length).toBeGreaterThan(0)
    const bulkBlock = cron.match(/const fetched = await Promise\.all[\s\S]{0,600}?demo-bulk-rehost/)?.[0] ?? ''
    expect(bulkBlock).toMatch(/isBlockedPhotoUrl/)
    const stage2 = cron.match(/for \(const u of externals\) \{[\s\S]{0,600}?demo-image-rehost/)?.[0] ?? ''
    expect(stage2).toMatch(/isBlockedPhotoUrl\(u\)/)
  })
})
