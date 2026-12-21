/**
 * 📝 사장님이 쓴 글을 **읽히게** 그린다 (2026-12-21 대표 *"이렇게 가독성이 떨어지는 페이지들 유어딜에서 한번 전체적으로 봐야할 것 같아"*).
 *
 * ## 무엇이 문제였나
 * 이용권 상세의 '상품 구성'·'가게 소개' 는 사장님 글을 `white-space: pre-line` 한 덩어리로 그렸다.
 * 라이브 `/group-buy/3123`(휴일도) 은 사장님이 `- 구성: …` `- 사용 기간: …` 처럼 **이미 정리해서** 썼는데
 * 화면엔 하이픈 문자가 그대로 찍힌 회색 문단 7줄로 나왔다 — 무엇이 항목 이름이고 무엇이 값인지 눈으로 갈라야 했다.
 * 글 첫 줄도 `상품 구성` 이라 **바로 위 제목을 한 번 더** 읽게 했다.
 *
 * ## 이 부품이 하는 일 (글자는 하나도 안 바꾼다 — 모양만)
 *   - `-`·`·`·`•` 로 시작하는 줄 → 점 + 항목
 *   - 그 항목이 `이름: 값` 이면 → 이름을 앞 칸에, 값을 뒤 칸에(이름이 8자 넘으면 한 줄로 둔다)
 *   - 첫 줄이 바로 위 제목과 같으면 → 그 줄을 뺀다
 *   - 나머지 줄 → 그대로 문단
 * 정리 안 된 평범한 글은 종전과 똑같이 보인다(줄마다 문단 = pre-line 과 같은 결과).
 *
 * ⚠️ 이용권 상세는 첫 화면 무게 예산이 빡빡하다(surface budgets) — 애니메이션·라이브러리 없이 계산 한 번.
 * 숙소 소개의 `[제목]` 탭(`stay-detail/StayIntroTabs`)은 별개다 — 거기는 지연 로드라 움직임을 넣었다.
 */

export type SellerLine =
  | { kind: 'gap' }
  | { kind: 'para'; text: string }
  | { kind: 'item'; text: string; label?: string }

const BULLET = /^\s*[·•∙‧\-–]\s*/
const LABEL = /^([^:：]{1,8})\s*[:：]\s*(\S.*)$/

/** 글 → 줄 목록. 순수 함수라 시험이 직접 부른다. */
export function sellerTextLines(text: string | null | undefined, heading?: string): SellerLine[] {
  const rows = String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
  const squash = (v: string) => v.replace(/\s+/g, '')
  // 첫 '내용 있는' 줄이 바로 위 제목과 같으면 뺀다 — 제목을 두 번 읽히지 않는다.
  const first = rows.findIndex((r) => r.trim())
  if (heading && first >= 0 && squash(rows[first]) === squash(heading)) rows.splice(first, 1)

  const out: SellerLine[] = []
  for (const raw of rows) {
    const line = raw.trimEnd()
    if (!line.trim()) {
      // 빈 줄은 한 칸만, 맨 앞·연속은 버린다.
      if (out.length && out[out.length - 1].kind !== 'gap') out.push({ kind: 'gap' })
      continue
    }
    if (BULLET.test(line)) {
      const body = line.replace(BULLET, '').trim()
      if (!body) continue
      const m = LABEL.exec(body)
      out.push(m ? { kind: 'item', label: m[1].trim(), text: m[2].trim() } : { kind: 'item', text: body })
      continue
    }
    out.push({ kind: 'para', text: line.trim() })
  }
  while (out.length && out[out.length - 1].kind === 'gap') out.pop()
  return out
}

const TEXT = { fontSize: 15, lineHeight: 1.72, color: 'var(--gbd-ink2)' } as const

export default function SellerText({ text, heading, top = 12 }: { text: string; heading?: string; top?: number }) {
  const lines = sellerTextLines(text, heading)
  if (!lines.length) return null
  return (
    <div style={{ marginTop: top }} data-seller-text="">
      {lines.map((l, k) => {
        if (l.kind === 'gap') return <div key={k} aria-hidden="true" style={{ height: 8 }} />
        if (l.kind === 'para') return <p key={k} style={{ margin: 0, ...TEXT }}>{l.text}</p>
        return (
          <div key={k} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginTop: 4 }}>
            <span aria-hidden="true" style={{ flex: '0 0 auto', width: 4, height: 4, marginTop: 12, borderRadius: 4, background: 'var(--gbd-accent)' }} />
            {l.label ? (
              <span style={{ display: 'flex', gap: 8, flex: 1, minWidth: 0 }}>
                <span style={{ ...TEXT, flex: '0 0 auto', minWidth: 72, fontWeight: 500, color: 'var(--gbd-ink)' }}>{l.label}</span>
                <span style={{ ...TEXT, flex: 1, minWidth: 0 }}>{l.text}</span>
              </span>
            ) : (
              <span style={{ ...TEXT, flex: 1, minWidth: 0 }}>{l.text}</span>
            )}
          </div>
        )
      })}
    </div>
  )
}
