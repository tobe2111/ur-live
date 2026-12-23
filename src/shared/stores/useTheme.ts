/**
 * 🛡️ 2026-05-02: 사용자 테마 토글 스토어 (CLAUDE.md A안 — 화이트 테마 페이지만 적용).
 *
 * - mode: 'system' | 'light' | 'dark' — 사용자 선호 (localStorage 영속)
 * - applied: 'light' | 'dark' — 실제 화면에 적용된 테마 (mode + 시스템 결합 결과)
 * - 초기값: 'system' (OS prefers-color-scheme 추적) — 2026-09-02 대표 지시로 복원(05-16~09-02 는 'light')
 *
 * Tailwind 의 `dark:` 변형은 <html class="dark"> 일 때만 활성화됨.
 * FOUC 방지를 위해 첫 렌더 전 (index.html inline script) 에 한 번 적용 후,
 * 이 스토어가 mount 되면서 React 트리에서 다시 동기화한다.
 *
 * 적용 범위: 화이트 테마 페이지 (BrowsePage / CartPage / CheckoutPage /
 *   ProductDetailPage / MyOrdersPage / SearchPage / WishlistPage 등).
 *   다크 테마 (홈/라이브/마이페이지) · 라이트 테마 (셀러/어드민) 는 이미 명시
 *   색상 클래스로 강제되어 있어 dark: 변형 무영향.
 */
import { create } from 'zustand'

export type ThemeMode = 'system' | 'light' | 'dark'
export type AppliedTheme = 'light' | 'dark'

const STORAGE_KEY = 'ur_theme_mode_v1'

function readMode(): ThemeMode {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch { /* SSR / private mode */ }
  // localStorage 차단 환경 (private mode / iframe sandbox) — sessionStorage 폴백
  try {
    const v = sessionStorage.getItem(STORAGE_KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch { /* full sandbox */ }
  // 🌓 2026-09-02 대표 지시 "시스템 테마에 따라가도록 해줘": 저장값 없는 사용자 = 'system'(OS 추적).
  //   2026-05-16 "신규 사용자 default = light" 를 대체한다 — 다크(#11141C)가 대표 확정 기본 화면이 되면서
  //   OS 다크 사용자가 라이트를 먼저 보는 쪽이 오히려 어긋난다. 직접 고른 light/dark 는 그대로 존중.
  //   ⚠️ index.html 부팅 스크립트(FOUC 방지)와 같은 규칙이어야 한다 — 한쪽만 바꾸면 첫 페인트가 튄다.
  return 'system'
}

function detectSystemTheme(): AppliedTheme {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function resolveApplied(mode: ThemeMode): AppliedTheme {
  return mode === 'system' ? detectSystemTheme() : mode
}

function applyToDocument(applied: AppliedTheme) {
  // 🛡️ 2026-05-03 (re-enable): 토글 복원 — 사용자 신고 "테마 변경하는게 없어".
  // 정책 (CLAUDE.md A안):
  //   - 화이트 테마 페이지 (쇼핑/결제/상세) = light 모드 → bg-white, dark 모드 → dark: variants 활성
  //   - 다크 테마 페이지 (홈/마이/라이브) = bg-[#11141C] 강제 → 토글 무영향 (의도)
  //   - 셀러/어드민/에이전시 = #F4F5F7 강제 + dark: variants 절대 금지 (pre-commit hook 차단)
  // 즉 토글은 쇼핑/결제 흐름에만 시각 적용. 사고 재발 방지를 위해 글로벌 CSS override 는 사용 안 함.
  try {
    const root = document.documentElement
    if (applied === 'dark') root.classList.add('dark')
    else root.classList.remove('dark')
    // data-theme 속성도 함께 설정 (CSS selector 다양화 — class 보다 우선 안전)
    root.setAttribute('data-theme', applied)
    // 🛡️ 2026-06-17 (사용자 신고 2건: "다크인데 PC 바깥 흰색" / "라이트인데 PC 바깥 검정"):
    //   index.html(line 262)이 FOUC 방지로 <body> 에 **인라인** background 를 한 번 칠하는데,
    //   인라인 스타일은 모든 CSS 규칙(html.dark body / body.app-frame-host …)을 이긴다.
    //   그런데 토글 시 이 인라인 값이 **갱신되지 않아** 직전 테마 색(흰/검)이 그대로 남았다.
    //   → 프레임 양옆(gutter)을 현재 테마에 직접 동기: 라이트 #e9ebef(은은한 회색·프레임 강조),
    //   다크 #0C0D10(2026-06-17 사용자 선택 — 순흑 #000 은 안쪽 페이지 #11141C 와 똑같아 프레임이 안 떠
    //   보였음. 살짝 밝은 다크그레이로 라이트모드처럼 '액자' 분리감). CSS 규칙(html.dark { })은 FOUC/폴백.
    // 📱 2026-12-23 액자는 PC(1024px 이상)에만 있다. 폰에도 이 회색을 칠해서, 로딩이 뜨는 모든 화면이
    //   흰색 → 회색(앱이 켜질 때) → 흰색(화면이 뜰 때)으로 번쩍였다(라이브 장면별 실측). 폰은 화면과 같은 색.
    const framed = typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1024px)').matches
    if (document.body) document.body.style.backgroundColor = framed ? (applied === 'dark' ? '#0C0D10' : '#e9ebef') : 'var(--bg)'
  } catch { /* SSR */ }
}

interface ThemeStore {
  mode: ThemeMode
  applied: AppliedTheme
  setMode: (mode: ThemeMode) => void
  /** 시스템 prefers-color-scheme 변화에 반응. ThemeProvider 가 1회 호출. */
  refreshSystem: () => void
}

const initialMode = readMode()
const initialApplied = resolveApplied(initialMode)
applyToDocument(initialApplied)

export const useTheme = create<ThemeStore>((set, get) => ({
  mode: initialMode,
  applied: initialApplied,
  setMode: (mode) => {
    let persisted = false
    try { localStorage.setItem(STORAGE_KEY, mode); persisted = true } catch { /* quota / private mode */ }
    // localStorage 실패 시 sessionStorage 폴백 (탭 닫으면 사라지지만 같은 세션 내 유지)
    if (!persisted) {
      try { sessionStorage.setItem(STORAGE_KEY, mode) } catch { /* sandbox */ }
    }
    const applied = resolveApplied(mode)
    applyToDocument(applied)
    set({ mode, applied })
  },
  refreshSystem: () => {
    if (get().mode !== 'system') return
    const applied = detectSystemTheme()
    applyToDocument(applied)
    set({ applied })
  },
}))

/**
 * 다른 탭에서 테마 변경 시 / 백그라운드 → 포그라운드 복귀 시 호출.
 * localStorage 를 다시 읽어 현재 store 상태와 다르면 동기화.
 */
export function syncFromStorage() {
  const mode = readMode()
  const current = useTheme.getState()
  if (current.mode === mode) {
    // mode 는 같아도 system 인 경우 OS 가 바뀌었을 수 있음
    if (mode === 'system') {
      const applied = detectSystemTheme()
      if (applied !== current.applied) {
        applyToDocument(applied)
        useTheme.setState({ applied })
      }
    }
    return
  }
  const applied = resolveApplied(mode)
  applyToDocument(applied)
  useTheme.setState({ mode, applied })
}

/**
 * 외부 코드가 <html class="dark"> 를 강제로 변경할 때 현재 store 상태로 복구.
 * MutationObserver 에서 호출 (ThemeProvider).
 */
export function reapplyCurrentTheme() {
  const { applied } = useTheme.getState()
  applyToDocument(applied)
}
