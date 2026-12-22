/**
 * Error Boundary Component
 * React 컴포넌트 트리에서 발생한 에러를 포착하고 폴백 UI를 표시합니다.
 */

import { Component, ErrorInfo, ReactNode } from 'react';
import { isChunkLoadError, recoverFromChunkError, reloadWithCacheBust } from '@/utils/chunk-error';
import { reportError } from '@/lib/error-telemetry';
import Udal from '@/components/mascot/Udal';

/** 📵 오프라인 안내 문구(시험이 대조한다). */
export const OFFLINE_COPY = { title: '인터넷 연결이 끊겼어요', desc: '연결되면 자동으로 다시 불러올게요.' } as const
function isOfflineNow(): boolean {
  try { return typeof navigator !== 'undefined' && navigator.onLine === false } catch { return false }
}

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
  componentStack?: string;
  isChunkError?: boolean;
  chunkExhausted?: boolean;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    // 🛡️ 새 배포 후 옛 HTML 이 참조하는 옛 청크 해시 404 → lazy import 실패(ChunkLoadError).
    //   이 generic 바운더리가 라우트를 감싸므로 여기서도 감지해야 "문제가 발생했습니다" 대신 자동복구.
    const isChunkError = isChunkLoadError(error?.message);
    return { hasError: true, error, isChunkError };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    this.setState({ componentStack: errorInfo.componentStack || '' });
    if (import.meta.env.DEV) {
      console.error('[ErrorBoundary] caught:', error?.message || '(no message)', error, 'chunk?', isChunkLoadError(error?.message));
      console.error('[ErrorBoundary] component stack:', errorInfo.componentStack);
    }

    // 🛡️ 청크 에러(=새 배포 업데이트) 는 무서운 에러 대신 자동 새로고침(캐시버스트)으로 조용히 복구.
    //   단일 SSOT(recoverFromChunkError) — 인라인 부트가드·main.tsx 와 같은 가드(90초 3회·유예) 공유.
    //   가드 한도 초과(진짜 에러)면 chunkExhausted 로 수동 새로고침 UI 폴백.
    if (isChunkLoadError(error?.message)) {
      if (!recoverFromChunkError()) {
        this.setState({ chunkExhausted: true });
        reportError(error?.message || 'chunk load failed', { tag: '화면 멈춤(새로고침 실패)' });
      }
      return; // 청크 에러는 Sentry 전송 안 함(정상적 배포 전환 노이즈)
    }

    // 📮 2026-12-22: 우리 기록(frontend_errors)에도 남긴다. React 가 잡은 에러는 window.onerror 로 안 올라가고,
    //   아래 Sentry 는 할당량 초과(429)로 버려져서 "문제가 발생했습니다" 화면이 아무 데도 안 남고 있었다.
    reportError(error?.message || '(메시지 없음)', { tag: '화면 깨짐', stack: `${error?.stack || ''}\n--- 화면 ---${errorInfo.componentStack || ''}`.slice(0, 1900) });

    // 🛡️ 2026-04-29: 프로덕션 Sentry 전송 (window.Sentry 동적 사용 — 번들 영향 최소)
    try {
      const sentryGlobal = (window as unknown as { Sentry?: { captureException?: (e: Error, ctx?: unknown) => void } }).Sentry;
      if (sentryGlobal?.captureException) {
        sentryGlobal.captureException(error, {
          tags: { boundary: 'ErrorBoundary' },
          extra: { componentStack: errorInfo.componentStack },
        });
      }
    } catch { /* Sentry 미초기화 — 조용히 무시 */ }
  }

  private handleManualReload = () => { reloadWithCacheBust(); };

  // 소프트 재시도 — 전체 새로고침 없이 바운더리 상태만 리셋해 재렌더(일시적 렌더 에러 회복).
  private handleSoftRetry = () => {
    this.setState({ hasError: false, error: undefined, componentStack: undefined, isChunkError: undefined, chunkExhausted: undefined });
  };

  render() {
    if (this.state.hasError) {
      // 🛡️ 청크 에러(새 배포 업데이트) — 무서운 에러 대신 "업데이트 중" 안내.
      //   componentDidCatch 가 자동 새로고침(캐시버스트) 중이라 보통 즉시 사라짐.
      //   자동복구가 막힌 환경(storage/location 차단·2회차)에선 수동 버튼으로 폴백.
      // consumer-loader-ok: 이건 페이지 콘텐츠 로딩이 아니라 '배포-청크 자가복구' 에러 바운더리 UI
      //   (전용 문구 + 수동 새로고침 버튼) — 유어딜 BrandLoader 로 통일 대상 아님.
      if (this.state.isChunkError) {
        const exhausted = this.state.chunkExhausted;
        // 📵 2026-11-12 — 오프라인 실패는 배포 탓이 아니다. "새 버전이 배포됐어요" 는 거짓말이고, 새로고침 버튼은
        //   오프라인에서 브라우저 오류 화면으로 간다(쿼리 주소는 재방문 저장본이 안 받는다). 연결되면 chunk-error.ts 가 한 번 새로고침한다.
        if (isOfflineNow()) {
          return (
            <div className="min-h-[100dvh] flex items-center justify-center bg-warm px-4" data-testid="chunk-offline">
              <div className="max-w-sm w-full text-center">
                <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white mb-2">{OFFLINE_COPY.title}</h2>
                <p className="text-gray-500 dark:text-gray-400 text-[15px] leading-relaxed">{OFFLINE_COPY.desc}</p>
              </div>
            </div>
          );
        }
        return (
          <div className="min-h-[100dvh] flex items-center justify-center bg-warm px-4">
            <div className="max-w-sm w-full text-center">
              {!exhausted && (
                <div className="w-12 h-12 mx-auto mb-5 rounded-full border-2 border-line border-t-gray-900 dark:border-t-white animate-spin" />
              )}
              <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white mb-2">
                {exhausted ? '새 버전이 배포됐어요' : '화면을 업데이트하고 있어요'}
              </h2>
              <p className="text-gray-500 dark:text-gray-400 text-[15px] mb-8 leading-relaxed">
                {exhausted
                  ? '아래 버튼을 눌러 최신 화면으로 새로고침해 주세요.'
                  : <>새 버전이 배포되어 최신 화면으로 새로고침하고 있어요.<br />잠시만 기다려 주세요.</>}
              </p>
              <button
                onClick={this.handleManualReload}
                className="px-5 py-2 bg-brand text-white rounded-full text-[15px] font-bold hover:opacity-90"
              >
                지금 새로고침
              </button>
            </div>
          </div>
        );
      }

      // 커스텀 폴백 UI가 제공되면 사용
      if (this.props.fallback) {
        return this.props.fallback;
      }

      // 기본 폴백 UI
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-[#1D1F29] px-4">
          <div className="max-w-md w-full bg-surface rounded-2xl shadow-lg p-8 text-center">
            {/* 🦦 2026-10-07 유달이 — 빨간 경고 삼각형 대신 미안한 얼굴. 무서운 화면이 아니라 사과하는 화면이다. */}
            <Udal mood="oops" size={120} className="mx-auto mb-5" />

            <h2 className="text-[20px] font-semibold text-gray-900 dark:text-white mb-2">
              문제가 발생했습니다
            </h2>

            <p className="text-gray-600 dark:text-gray-300 mb-8">
              일시적인 오류가 발생했습니다. 페이지를 새로고침하거나 잠시 후 다시 시도해주세요.
            </p>

            {import.meta.env.DEV && this.state.error && (
              <details className="text-left mb-8">
                <summary className="cursor-pointer text-[15px] text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
                  오류 상세 보기 (개발 환경)
                </summary>
                <pre className="mt-2 text-[12px] bg-gray-100 dark:bg-[#1D1F29] p-3 rounded overflow-auto max-h-60">
                  {this.state.error.toString()}
                  {'\n\n--- Stack ---\n'}
                  {this.state.error?.stack || ''}
                  {this.state.componentStack ? '\n\n--- Component Tree ---\n' + this.state.componentStack : ''}
                </pre>
              </details>
            )}

            <div className="flex gap-3">
              {/* 소프트 재시도 — 전체 새로고침 없이 상태 리셋 후 재렌더(일시적 에러 회복). 지속되면 다시 이 화면. */}
              <button
                onClick={this.handleSoftRetry}
                className="flex-1 bg-brand text-white py-3 px-4 rounded-full font-medium hover:opacity-90 transition-opacity"
              >
                다시 시도
              </button>
              <button
                onClick={() => window.location.href = '/'}
                className="flex-1 bg-gray-100 dark:bg-[#1D1F29] text-gray-700 dark:text-gray-200 py-3 px-4 rounded-full font-medium hover:bg-gray-200 dark:hover:bg-[#2C2F35] transition-colors"
              >
                홈으로
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
