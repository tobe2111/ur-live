/**
 * 🛡️ 2026-05-02: 화면 테마 선택 (시스템 / 라이트 / 다크) — 공용 섹션.
 *
 * 🛡️ 2026-05-04: 정책 변경 — 대시보드 (셀러/어드민/에이전시) 만 강제 라이트,
 *   나머지 모든 페이지 토글 영향 받음. 이 컴포넌트도 라이트/다크 양쪽 호환.
 *
 * 사용처:
 *   - /account/settings (계정 설정)
 *   - /user/profile (마이페이지) — 사용자가 자주 접근하는 곳
 */
import { useTranslation } from '@/lib/i18n-lite'
import { useTheme, type ThemeMode } from '@/shared/stores/useTheme'
import { ROW_GEOM_CLS, ROW_LABEL_CLS } from '@/pages/user-profile/list-grammar'
import { SettingsIcon } from '@/components/icons/urdeal-icons'
import { quietVt } from '@/lib/vt-quiet'

/**
 * 🎬 2026-11-03 18차 ② — 테마를 바꾸면 **누른 자리에서 새 색이 원으로 퍼지며** 화면 전체가 바뀐다.
 *   View Transitions 로 바꾸기 전/후 화면을 찍고, 새 화면에 원형 clip-path 를 Web Animations 로 건다(키프레임 0 —
 *   지도 알약(`ur-map-reveal`)과 같은 처방). 지원 안 되는 브라우저·동작 줄이기면 종전처럼 바로 바뀐다.
 */
export function revealTheme(e: { clientX: number; clientY: number }, apply: () => void) { // 🎬 로그아웃 마이의 '화면 테마' 줄도 같이 쓴다
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }
  let reduce = false
  try { reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { /* 미지원 */ }
  if (!doc.startViewTransition || reduce) { apply(); return }
  const x = e.clientX || window.innerWidth / 2, y = e.clientY || window.innerHeight / 2
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  const root = document.documentElement
  root.classList.add('ur-vt-theme')
  if (!document.getElementById('ur-vt-theme-css')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'ur-vt-theme-css', textContent: 'html.ur-vt-theme::view-transition-old(root),html.ur-vt-theme::view-transition-new(root){animation:none;mix-blend-mode:normal}' }))
  const vt = quietVt(doc.startViewTransition(apply))
  vt.ready.then(() => {
    root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })
      .finished.finally(() => root.classList.remove('ur-vt-theme'))
  }).catch(() => root.classList.remove('ur-vt-theme'))
}

/**
 * 🌗 2026-10-19 — 세 선택지 표시(화면 · 해 · 달)는 이 파일 안에서 그린다(24 그리드 · 획 1.6 · 둥근 끝).
 *   lucide `Monitor`·`Sun`·`Moon` 이 마이·로그아웃 마이 첫 화면에 아이콘 묶음(br 10KB)을 끌고 왔다.
 */
function Glyph({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5" aria-hidden="true">
      {children}
    </svg>
  )
}
const MonitorGlyph = () => <Glyph><rect x="3.4" y="4.4" width="17.2" height="11.6" rx="2" /><path d="M8.6 20h6.8M12 16v4" /></Glyph>
const SunGlyph = () => <Glyph><circle cx="12" cy="12" r="3.8" /><path d="M12 3.2v1.8M12 19v1.8M3.2 12H5M19 12h1.8M5.8 5.8l1.3 1.3M16.9 16.9l1.3 1.3M5.8 18.2l1.3-1.3M16.9 7.1l1.3-1.3" /></Glyph>
const MoonGlyph = () => <Glyph><path d="M19.6 14.4A8 8 0 0 1 9.6 4.4a8 8 0 1 0 10 10z" /></Glyph>

/**
 * 🌗 2026-12-23 (대표 *"마이 부분도 가장 이상적으로 개선하면 좋을듯"*) — **한 줄**이다. 종전엔 라벨 줄 아래 큰 알약 셋이 한 줄을 더
 *   먹어, 설정에서 가장 드물게 바꾸는 것이 가장 크게 보였다. 접지 않는다(2026-09-30 대표 *"왜 굳이 열고 닫게"*) — 셋 다 그 자리에 보인다.
 * 🎬 고르면 파란 칸이 그 자리로 미끄러진다(움직임 줄이기면 바로 옮긴다). 이어서 화면 색이 누른 자리에서 퍼진다(`revealTheme`).
 * 🏷️ 이름은 화면에 안 적고 읽어 주는 기기에만 준다(`aria-label`).
 */
export default function ThemeToggleSection({ className }: { className?: string }) {
  const { t } = useTranslation()
  const mode = useTheme(s => s.mode)
  const setMode = useTheme(s => s.setMode)

  const options: { key: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { key: 'system', label: t('theme.system', { defaultValue: '시스템' }), icon: <MonitorGlyph /> },
    { key: 'light', label: t('theme.light', { defaultValue: '라이트' }), icon: <SunGlyph /> },
    { key: 'dark', label: t('theme.dark', { defaultValue: '다크' }), icon: <MoonGlyph /> },
  ]
  const at = Math.max(0, options.findIndex(o => o.key === mode))
  // 고른 것 = 브랜드 블루 면(2026-10-19 — 선택 모양은 서비스 전체가 하나다).
  const activeClass = 'bg-brand text-white'

  return (
    /* ➖ PC 목록은 줄마다 선이 있어 위아래 선을 긋고, 폰 마이는 선이 없는 평면이라 여기도 안 긋는다. */
    <div className={`${className ?? 'ur-content-medium lg:px-4'} max-lg:border-y-0 border-y border-rule`}>
      <div className={ROW_GEOM_CLS}>
        <span className="shrink-0 text-gray-500 dark:text-gray-400">
          {/* 🎨 뜻 아이콘은 유어딜 세트에서 온다(CLAUDE.md 아이콘 규칙). 세 칸의 화면·해·달은
              선택지를 구별하는 조작 표시라 이 파일이 그린다(2026-10-19 — lucide 묶음 제거). */}
          <SettingsIcon className="w-[18px] h-[18px]" aria-hidden="true" />
        </span>
        <span className={ROW_LABEL_CLS}>{t('theme.title', { defaultValue: '화면 테마' })}</span>
        <div className="relative shrink-0 flex rounded-full bg-wash" role="radiogroup" aria-label={t('theme.title', { defaultValue: '화면 테마' })}>
          <span aria-hidden="true" style={{ transform: `translateX(${at * 100}%)` }}
            className={`absolute inset-y-0 left-0 w-10 rounded-full flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(.3,1.2,.5,1)] motion-reduce:transition-none ${activeClass}`}>
            {options[at].icon}
          </span>
          {options.map(o => (
            <button key={o.key} type="button" role="radio" aria-checked={mode === o.key} aria-label={o.label}
              onClick={(e) => { if (mode !== o.key) revealTheme(e, () => setMode(o.key)) }}
              className="w-10 h-8 flex items-center justify-center rounded-full text-gray-500 dark:text-gray-400">
              {o.icon}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
