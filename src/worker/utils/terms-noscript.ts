/**
 * ⚖️ 약관 문서 → 크롤러 본문(`<noscript>`) (2026-12-12 분리 — `crawler-noscript.ts` 가 600줄 상한이라).
 *
 * 문구는 **그 문서 자체**(`TermsDoc`)에서만 파생한다 — 손으로 요약하지 않는다(개정되면 갈린다).
 *
 * - **`/terms`(소비자 약관)**: 서버 첫 화면(`legal-first-screen.ts`)이 전문을 그린다 ⇒ 여기선 제목·시행일·조항 제목만
 *   (전문을 두 번 싣지 않는다 — `thin-surface-copy` ③ 가 고정).
 * - **`/terms/seller`(판매자 약관)**: 첫 화면이 없다 ⇒ noscript 가 크롤러가 받는 **유일한 본문**이다. 라이브 실측(Yeti, 2026-12-12)
 *   **222자**(조항 제목 목록뿐)였다. 화면(`SellerTermsPage` → `TermsDocument`)이 그리는 것과 같은 전문 — 머리말·조항 제목·
 *   문단·항목·사업자 정보 줄 — 을 싣는다(약 2.5천 자). 사람 화면은 JS 가 돌면 noscript 를 렌더하지 않는다.
 */
import { esc as escRaw } from './crawler-noscript-rows'
import { emailOff } from './email-off'
import { termsEffectiveLine } from '../../shared/terms-page'
import type { TermsDoc } from '../../pages/terms/terms-types'

/** 📧 이메일이 든 줄은 Cloudflare 가리기에서 뺀다(첫 화면 `legal-first-screen.ts` 와 같은 처리). */
const esc = (t: string): string => emailOff(escRaw(t))

/** @param head 제목 `<h1>` 조립은 `crawler-noscript.ts` 의 `h1Of` 한 곳에서 — 호출자가 넘긴다. */
export function termsNoscript(doc: TermsDoc, head: string, full: boolean): string {
  if (!full) {
    const heads = doc.sections.map((x) => x.title).filter(Boolean)
    return `<noscript>${head}<p>시행 ${esc(doc.effective)} · v${esc(doc.version)}</p><ul>`
      + heads.map((h) => `<li>${esc(h)}</li>`).join('') + '</ul></noscript>'
  }
  const pre = (doc.preamble ?? []).map((p) => `<p>${esc(p)}</p>`).join('')
  const secs = doc.sections.map((s) => (s.chapter ? `<p>${esc(s.chapter)}</p>` : '') + (s.title ? `<h2>${esc(s.title)}</h2>` : '')
    + (s.paras ?? []).map((p) => `<p>${esc(p)}</p>`).join('')
    + (s.items?.length ? `<ol>${s.items.map((it) => `<li>${esc(it)}</li>`).join('')}</ol>` : '')).join('')
  return `<noscript>${head}<p>${esc(termsEffectiveLine(doc.effective, doc.version))}</p>${pre}${secs}`
    + (doc.footer ? `<p>${esc(doc.footer)}</p>` : '') + '</noscript>'
}
