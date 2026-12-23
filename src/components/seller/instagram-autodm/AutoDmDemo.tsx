/**
 * 🎬 댓글이 DM 이 되는 모습 (2026-12-23 대표 *"모션그래픽은 넣어주면 좋겠고"*) — 연결하기 전 화면은 이 그림과 버튼 하나뿐이다.
 *   종전엔 안내 문단 · 규칙 상자 · 미리 보기 상자 · 기록 표가 연결 전에도 전부 비어서 서 있었다.
 */
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-autodm', `@keyframes ur-dm-up { from { transform: translateY(12px); opacity: 0; } to { transform: none; opacity: 1; } }.ur-dm-up { animation: ur-dm-up .45s cubic-bezier(.2,.8,.2,1) both; }@media (prefers-reduced-motion: reduce){.ur-dm-up{animation:none!important}}`)

export default function AutoDmDemo() {
  return (
    <div role="img" aria-label="손님이 게시물에 '링크'라고 댓글을 달면, 이용권 링크가 DM으로 바로 가요" className="space-y-6 rounded-xl bg-gray-50 px-5 py-8">
      <div className="ur-dm-up" style={{ animationDelay: '.15s' }}>
        <p className="mb-2 text-[12px] text-gray-500">댓글</p>
        <span className="inline-block rounded-xl rounded-tl-lg bg-white px-4 py-3 text-[15px] text-gray-900">링크 주세요</span>
      </div>
      <div className="ur-dm-up flex flex-col items-end" style={{ animationDelay: '1s' }}>
        <p className="mb-2 text-[12px] text-gray-500">DM</p>
        <span className="inline-flex items-center gap-3 rounded-xl rounded-tr-lg bg-brand px-4 py-3 text-[15px] text-white">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4zM15 6v12" /></svg>
          우리 가게 이용권 링크
        </span>
      </div>
    </div>
  )
}
