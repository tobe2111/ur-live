/**
 * ⏸️ 공개 `/api/_healthcheck/cron` 의 `paused` 필드 (2026-12-12).
 *
 * 왜: 유어애즈 레인이 의도적으로 멈춰 있어도 공개 응답은 `stale: []` 만 보여서 "다 돈다" 로 읽혔다
 *   (정지 판정은 `retired` 라벨 속에만 묻혀 있었다). 상태를 한 필드로 드러낸다.
 *
 * 지키는 것:
 *   ① 전체 정지 → `['ads']`, 도메인 정지 → `ads:<도메인>`(정렬), 정지 아님·표식 낡음 → `[]`
 *   ② 표식 행 본문을 그대로 싣지 않는다 — 모르는 도메인 이름은 버린다(고정 어휘만 공개)
 *   ③ `getCronHealth` 의 세 반환(빈 기록·전면 침묵·정상) 모두 `paused` 를 싣는다
 *   ④ `ok` 판정식에 `paused` 가 끼어들지 않는다(정지는 상태이지 사고가 아니다)
 *
 * 못 막는 것: 라이브 D1 의 표식 행 형식이 바뀌는 것(그건 `ads-lanes-pause.test.ts` 가 양쪽 이름을 대조한다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { pausedLabelsFrom, ADS_PAUSE_BEAT_NAME, ADS_PAUSE_FRESH_MIN } from '@/worker/utils/cron-heartbeat'

const beat = (result: string, age = 5) => [{ name: ADS_PAUSE_BEAT_NAME, age_minutes: age, result }]
const HB = readFileSync('src/worker/utils/cron-heartbeat.ts', 'utf8')
const BODY = HB.slice(HB.indexOf('export async function getCronHealth'))

describe('pausedLabelsFrom — 공개 라벨', () => {
  it('① 전체 정지 / 도메인 정지 / 정지 아님', () => {
    expect(pausedLabelsFrom(beat('paused=true'))).toEqual(['ads'])
    expect(pausedLabelsFrom(beat('paused=false paused_domains=prospect,company'))).toEqual(['ads:company', 'ads:prospect'])
    expect(pausedLabelsFrom(beat('paused=false'))).toEqual([])
    expect(pausedLabelsFrom([])).toEqual([])
  })
  it('① 표식이 낡으면 정지로 안 본다(ads cron 자체가 죽은 것과 구분)', () => {
    expect(pausedLabelsFrom(beat('paused=true', ADS_PAUSE_FRESH_MIN + 1))).toEqual([])
  })
  it('② 모르는 도메인 이름은 공개하지 않는다', () => {
    expect(pausedLabelsFrom(beat('paused=false paused_domains=company,secretlane'))).toEqual(['ads:company'])
  })
})

describe('getCronHealth 배선', () => {
  it('③ 세 반환 모두 paused 를 싣는다', () => {
    expect(BODY.match(/^\s+paused: (\[\]|pausedLabelsFrom\(beats\)),?$/gm)?.length).toBe(3)
  })
  it('④ ok 판정식은 stale·never_fired 만 본다', () => {
    expect(BODY).toMatch(/ok: stale\.length === 0 && neverFired\.length === 0,/)
  })
})
