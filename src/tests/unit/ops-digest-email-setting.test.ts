import { describe, it, expect } from 'vitest'

import { OPS_POLICY_FIELDS } from '../../pages/AdminPlatformSettingsPage'
import { validatePlatformSettings } from '../../worker/utils/platform-settings-validation'

/**
 * ✉️ **운영 요약 메일 받는 주소** 〔2026-12-14 대표 "칸 만들어줘"〕
 *
 * `worker/utils/ops-report.ts` 는 `platform_settings.ops_digest_email` 을 읽어 매일 요약·주간 리포트·
 * 정산 준비 알림을 메일로 보낸다. 그런데 **넣을 칸이 어느 화면에도 없어서** 대표가 주소를 바꿀 방법이
 * DB 직접 수정뿐이었다(회사 메일 jiwon@ur-team.com 으로 옮기려다 발견).
 *
 * 고정하는 것: ① 설정 화면에 칸이 있다 ② 비워 두는 건 허용(= 메일 안 보냄) ③ 오타 주소는 저장 단계에서 막는다.
 */
describe('운영 요약 메일 받는 주소 칸', () => {
  it('설정 화면의 운영 정책 섹션에 텍스트 칸으로 있다', () => {
    const f = OPS_POLICY_FIELDS.find((x) => x.key === 'ops_digest_email')
    expect(f, 'ops_digest_email 칸이 없다').toBeDefined()
    expect(f?.text).toBe(true)
  })

  it('빈 값과 올바른 주소는 저장된다', () => {
    expect(validatePlatformSettings({ ops_digest_email: '' })).toBeNull()
    expect(validatePlatformSettings({ ops_digest_email: 'jiwon@ur-team.com' })).toBeNull()
    expect(validatePlatformSettings({ ops_digest_email: '  jiwon@ur-team.com ' })).toBeNull()
  })

  it('오타·여러 주소는 저장을 거부한다', () => {
    for (const bad of ['jiwon', 'jiwon@ur-team', 'a@b.com,c@d.com', 'jiwon @ur-team.com']) {
      expect(validatePlatformSettings({ ops_digest_email: bad }), bad).toMatch(/^ops_digest_email: /)
    }
  })
})
