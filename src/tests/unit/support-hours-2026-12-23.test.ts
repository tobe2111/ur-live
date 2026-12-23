/** 2026-12-23 대표 "10시로 모든 화면 맞춰줘". 상담 시간은 평일 10:00~18:00 하나다. 화면·약관·번역 어디에도 9시가 남지 않는다. */
import { expect, it } from 'vitest'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { COMPANY } from '@/shared/company-info'

it('🔴 상담 시간이 9시로 적힌 곳이 없다', () => {
  expect(COMPANY.supportHours).toBe('평일 10:00~18:00')
  const files = execSync("git ls-files 'src/*.ts' 'src/*.tsx' 'public/*.html' 'public/locales/*.json'", { encoding: 'utf8', maxBuffer: 1 << 26 })
    .trim().split('\n').filter((f) => !f.startsWith('src/tests/'))
  expect(files.length).toBeGreaterThan(1000)
  expect(files.filter((f) => /0?9:00\s*[-~–]\s*18:00/.test(readFileSync(f, 'utf8')))).toEqual([])
})
