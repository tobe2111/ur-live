/**
 * 📋 글자 복사 — 레포에서 하나. `navigator.clipboard` 를 화면에서 직접 부르지 말 것.
 *
 * 🩸 2026-12-24 라이브: 권한이 없는 브라우저(카톡 안 창·옛 웹뷰)에서 "가게 링크 복사" 가 "복사하지 못했어요" 로 끝났다.
 *   같은 한 줄이 40여 곳에 따로 있었고, 막히면 다시 해 보는 곳은 셋뿐이었다. 복사하지 않고 "복사했어요" 라 말하는 곳도 있었다.
 */
/** 복사한다. 두 방법이 다 막히면 던진다 — 부르는 쪽이 성공 문구를 거짓으로 띄우지 않게. */
export async function copyText(text: string): Promise<void> {
  const value = String(text ?? '')
  if (!value) throw new Error('nothing to copy')
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return
    }
  } catch { /* 아래 방법으로 한 번 더 */ }
  const back = document.activeElement as HTMLElement | null
  const ta = document.createElement('textarea')
  ta.value = value
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.top = '0'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  try {
    ta.select()
    ta.setSelectionRange(0, value.length)
    if (!document.execCommand('copy')) throw new Error('copy blocked')
  } finally {
    ta.remove()
    back?.focus?.({ preventScroll: true })
  }
}

/** 성공 여부만 필요할 때 */
export const copyTextToClipboard = (text: string): Promise<boolean> => copyText(text).then(() => true, () => false)
