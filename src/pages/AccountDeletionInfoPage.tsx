import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import SEO from '@/components/SEO'
import { CONSUMER_SURFACE_SEO } from '@/shared/seo/consumer-surfaces'
import { useSafeBack } from '@/hooks/useSafeBack'

/**
 * 🗑️ 2026-12-16 (대표 — 구글플레이 데이터 보안 선언): 로그인 없이 열리는 "계정 삭제 안내" 페이지.
 *   Google Play 는 데이터 보안 선언의 '계정 삭제 URL' 이 ① 앱 이름을 적고 ② 삭제 요청 단계를
 *   눈에 띄게 보여 주고 ③ 지워지는/보관되는 데이터와 보관 기간을 밝히길 요구한다.
 *   실제 탈퇴 화면(`/account/delete-warning`)은 로그인해야 열려서 그 링크로 쓸 수 없다 → 이 공개 페이지.
 *   보관 기간 문구는 개인정보처리방침(`PrivacyPolicyPage` 2항)과 같은 값이다.
 *   2026-12-16 오후: 구글 자동 점검이 JS 없이 읽어 내용이 비어 보였다 → 서버 본문(`surface-copy`)·메타(표)·sitemap 에 올렸다.
 *   그래서 단계 문장 안에 태그(<b>)를 두지 않는다 — 크롤러 본문 대조(클로킹 가드)가 문장을 통째로 찾는다.
 */
const CLS = {
  root: 'min-h-screen bg-warm pb-20',
  header: 'sticky top-0 md:top-14 z-40 bg-surface border-b border-rule',
  headerRow: 'ur-content-medium flex items-center justify-between px-5 py-3',
  title: 'text-[16px] font-semibold text-ink',
  content: 'ur-content-medium px-5 pt-6 space-y-8 text-[15px] leading-relaxed text-ink',
  h2: 'text-[15px] font-bold text-ink mb-2',
  list: 'list-decimal pl-5 space-y-1',
  bullets: 'list-disc pl-5 space-y-1',
  link: 'underline font-medium',
} as const

export const ACCOUNT_DELETION_CONTACT = 'jiwon@ur-team.com'

export default function AccountDeletionInfoPage() {
  const goBack = useSafeBack('/')
  return (
    <div className={CLS.root}>
      <SEO title={CONSUMER_SURFACE_SEO['/account-deletion'].title} description={CONSUMER_SURFACE_SEO['/account-deletion'].description} url="/account-deletion" />
      <div className={CLS.header}>
        <div className={CLS.headerRow}>
          <button onClick={goBack} aria-label="뒤로 가기" className="text-ink">
            <ChevronLeft className="w-6 h-6" />
          </button>
          <h1 className={CLS.title}>유어딜 계정 삭제 안내</h1>
          <div className="w-6" />
        </div>
      </div>

      <div className={CLS.content}>
        <p>유어딜(UR Deal, 운영: 유어팀) 앱과 웹사이트의 계정과 개인정보 삭제를 요청하는 방법입니다.</p>

        <section>
          <h2 className={CLS.h2}>1. 앱이나 웹사이트에서 직접 삭제하기</h2>
          <ol className={CLS.list}>
            <li>유어딜 앱 또는 urdeal.kr 에 로그인합니다.</li>
            <li>마이페이지(urdeal.kr/mypage)로 들어갑니다.</li>
            <li>화면 맨 아래 회원 탈퇴를 누릅니다.</li>
            <li>안내를 확인하고 탈퇴를 완료하면 계정이 삭제됩니다.</li>
          </ol>
          <p className="mt-2">
            로그인되어 있다면 <Link to="/account/delete-warning" className={CLS.link}>회원 탈퇴 화면</Link>으로 바로 갈 수 있습니다.
          </p>
        </section>

        <section>
          <h2 className={CLS.h2}>2. 이메일로 삭제 요청하기</h2>
          <p>
            앱에 로그인할 수 없다면 가입한 이메일 주소나 휴대전화번호를 적어{' '}
            <a href={`mailto:${ACCOUNT_DELETION_CONTACT}?subject=${encodeURIComponent('유어딜 계정 삭제 요청')}`} className={CLS.link}>{ACCOUNT_DELETION_CONTACT}</a>
            {' '}로 보내 주세요. 본인 확인 후 영업일 기준 7일 안에 처리하고 결과를 알려 드립니다.
          </p>
        </section>

        <section>
          <h2 className={CLS.h2}>3. 삭제되는 정보</h2>
          <ul className={CLS.bullets}>
            <li>회원 정보: 이름, 이메일, 휴대전화번호, 비밀번호, 프로필 사진</li>
            <li>배송지 주소, 찜 목록, 알림 설정, 알림용 기기 정보</li>
            <li>포인트·리워드 잔액 (삭제 후에는 되살릴 수 없습니다)</li>
          </ul>
        </section>

        <section>
          <h2 className={CLS.h2}>4. 법에 따라 보관되는 정보와 기간</h2>
          <p className="mb-2">아래 기록은 관계 법령에 따라 정해진 기간 동안 따로 보관한 뒤 지웁니다.</p>
          <ul className={CLS.bullets}>
            <li>계약 또는 청약철회, 대금결제, 재화 등의 공급기록: 5년 (전자상거래법)</li>
            <li>소비자 불만 또는 분쟁처리에 관한 기록: 3년 (전자상거래법)</li>
            <li>표시·광고에 관한 기록: 6개월 (전자상거래법)</li>
            <li>원천징수·지급명세서 관련 기록: 5년 (국세기본법, 해당하는 경우만)</li>
          </ul>
          <p className="mt-2">
            자세한 내용은 <Link to="/privacy" className={CLS.link}>개인정보처리방침</Link>을 확인해 주세요.
          </p>
        </section>

        <section>
          <h2 className={CLS.h2}>5. 계정은 두고 일부 정보만 삭제하기</h2>
          <p>
            배송지는 마이페이지의 배송지 관리에서 직접 지울 수 있습니다. 그 밖의 정보만 지우고 싶다면{' '}
            {ACCOUNT_DELETION_CONTACT} 로 요청해 주세요.
          </p>
        </section>
      </div>
    </div>
  )
}
