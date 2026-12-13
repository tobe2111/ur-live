/**
 * 🔧 2026-12-13 — Pages production 일반값 설정 장치(대표 영구 위임의 두 번째 ops 워크플로).
 * 고정하는 것: NAME=value 형식 · 비밀 아닌 짧은 값만 · 시크릿 덮어쓰기 금지 · 삭제 명령 없음 ·
 *   입력은 파일→env 로만(명령 주입 차단) · 넣은 뒤 배포를 다시 돌림.
 * ⚠️ 못 보는 것: 실제 Cloudflare PATCH 가 키 단위 병합인지(스크립트가 실행 뒤 "사라진 설정" 을 대조해 실패로 드러낸다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
// @ts-expect-error — .mjs 스크립트(타입 없음)
import { parsePairs, assertNotSecret } from '../../../scripts/ops/set-pages-var.mjs'

const SCRIPT = readFileSync('scripts/ops/set-pages-var.mjs', 'utf8')
const WF = readFileSync('.github/workflows/ops-set-pages-var.yml', 'utf8')

describe('ops: Pages 일반값 설정', () => {
  it('NAME=value 만, 주석·빈 줄은 건너뛴다', () => {
    expect(parsePairs('# c\nA_B=true\n\nCC=5')).toEqual({ A_B: 'true', CC: '5' })
    expect(() => parsePairs('lower=1')).toThrow()
    expect(() => parsePairs('')).toThrow()
  })
  it('값은 비밀 아닌 짧은 값만 — 공백·슬래시·긴 값 거절', () => {
    expect(() => parsePairs('A=has space')).toThrow()
    expect(() => parsePairs('A=a/b')).toThrow()
    expect(() => parsePairs(`A=${'x'.repeat(65)}`)).toThrow()
  })
  it('이미 시크릿인 이름은 덮어쓰지 않는다', () => {
    expect(() => assertNotSecret({ S: { type: 'secret_text' } }, { S: '1' })).toThrow()
    expect(() => assertNotSecret({ P: { type: 'plain_text', value: 'x' } }, { P: '1' })).not.toThrow()
  })
  it('삭제 없음 · 넣은 뒤 대조 · 사라진 설정 검사', () => {
    expect(SCRIPT).not.toMatch(/:\s*null/)
    expect(SCRIPT).toMatch(/넣은 뒤 사라진 설정/)
    expect(SCRIPT).toMatch(/after\[k\]\?\.value !== v/)
  })
  it('워크플로: 요청 파일 머지로만 돌고, 입력은 env 로 넘기며, 끝에 배포를 다시 돌린다', () => {
    expect(WF).toMatch(/paths: \['ops\/requests\/set-pages-var\.txt'\]/)
    expect(WF).not.toMatch(/\$\{\{\s*inputs\./)
    expect(WF).toMatch(/gh workflow run main\.yml/)
  })
})
