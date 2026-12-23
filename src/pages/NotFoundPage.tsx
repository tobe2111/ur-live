import { Link } from 'react-router-dom'
import { HomeIcon } from '@/components/icons/urdeal-icons'
import { useTranslation } from '@/lib/i18n-lite'
import { ArrowLeft } from 'lucide-react'
import SEO from '@/components/SEO'
import Udal from '@/components/mascot/Udal'
import { useSafeBack } from '@/hooks/useSafeBack'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
// 🎬 2026-11-03 14차 ⑨ — '404' 글자가 톡 떨어지고, 아래 바로가기 버튼이 차례로 올라온다(유달이 그림은 그대로 — 대표 '유달이 움직임 금지').
injectMotionCss('ur-m-404', `@keyframes ur-nf-drop { 0% { opacity: 0; transform: translateY(-16px); } 70% { opacity: 1; transform: translateY(2px); } 100% { transform: none; } }@keyframes ur-nf-up { from { opacity: 0; transform: translateY(10px); } }.ur-nf-drop { animation: ur-nf-drop .45s cubic-bezier(.3,1.3,.5,1) .15s backwards; }.ur-nf-go > * { animation: ur-nf-up .4s cubic-bezier(.2,.9,.3,1) backwards; animation-delay: .3s; }.ur-nf-go > *:nth-child(2) { animation-delay: .37s; }.ur-nf-go > *:nth-child(3) { animation-delay: .44s; }.ur-nf-go > *:nth-child(4) { animation-delay: .51s; }.ur-nf-go > *:nth-child(5) { animation-delay: .58s; }@media (prefers-reduced-motion: reduce){.ur-nf-drop,.ur-nf-go > *{animation:none!important}}`)

export default function NotFoundPage() {
  const { t } = useTranslation()
  const goBack = useSafeBack('/')
  // 🧭 2026-08-11 (AB 스윕): 세 칩이 전부 낡아 있었다 —
  //   ① `라이브` 는 **영구 중단된 라이브커머스**(LIVE_COMMERCE_SUSPENDED) 라벨
  //   ② `맛집딜` 은 폐기 명칭(현재 SSOT: 동네딜 / 이용권 / 교환권)
  //   ③ `공동구매` 칩이 **`/referral`(추천 수익)** 으로 갔다 — 라벨과 목적지가 아예 다르다.
  //   길 잃은 사람을 다시 태우는 자리라 하단바 5탭과 같은 곳을 가리키게 맞춘다.
  const popularLinks = [
    { to: '/vouchers', label: t('notFound.linkVouchers', { defaultValue: '교환권' }) },
    { to: '/map', label: t('notFound.linkMap', { defaultValue: '내 주변 동네딜' }) },
  ]

  return (
    <>
      <SEO
        title={t('notFound.title')}
        description={t('notFound.seoDescription')}
        url="/404"
        noindex
      />

      <div className="flex min-h-[100dvh] items-center justify-center bg-surface px-4 py-12 dark:bg-[#11141C]">
        {/* 🛡️ 2026-05-20: PC 에서도 너무 좁지 않도록 lg:padding 추가 */}
        <div className="max-w-xl w-full text-center px-5 lg:px-8 animate-fade-in">
          {/* 🦦 2026-10-07 유달이 — 거대한 '404' 글자 대신 길 잃은(놀란) 얼굴.
              숫자는 작게 남긴다(무슨 일인지 아는 사람에겐 그게 가장 빠른 신호다). */}
          <Udal mood="lost" size={128} motion priority className="mx-auto" />
          <p className="mt-5 text-[13px] font-medium tracking-[0.2em] text-gray-400 dark:text-gray-500 ur-nf-drop" aria-hidden="true">404</p>

          <h1 className="mt-1 text-[20px] font-semibold text-gray-900 dark:text-white">
            {t('notFound.title')}
          </h1>

          {/* Description */}
          <p className="mt-3 text-[15px] text-gray-500 dark:text-gray-400">
            {t('notFound.description')}
          </p>

          {/* Action Buttons */}
          <div className="mt-12 grid grid-cols-2 gap-3 ur-nf-go">
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 h-12 rounded-xl bg-brand text-white font-medium text-[15px] active:opacity-80"
            >
              <HomeIcon className="h-4 w-4" />
              {t('notFound.goHome')}
            </Link>
            <button
              type="button" onClick={goBack} aria-label="뒤로 가기"
              className="inline-flex items-center justify-center gap-2 h-12 rounded-xl bg-wash text-ink font-medium text-[15px] active:opacity-80"
            >
              <ArrowLeft className="h-4 w-4" />
              {t('notFound.goBack')}
            </button>
          </div>

          <div className="mt-8 flex flex-wrap justify-center gap-x-5 ur-nf-go">
            {popularLinks.map(({ to, label }) => (
              <Link key={to} to={to} className="inline-flex min-h-[44px] items-center text-[13px] text-gray-500 active:opacity-60 dark:text-gray-400">{label}</Link>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
