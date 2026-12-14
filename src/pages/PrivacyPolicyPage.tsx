import { ChevronLeft } from 'lucide-react'
import { isKorea } from '@/shared/config/region'
import SEO from '@/components/SEO'
import { CONSUMER_SURFACE_SEO } from '@/shared/seo/consumer-surfaces'
import InstagramConnectSection from './privacy/InstagramConnectSection'
import { useSafeBack } from '@/hooks/useSafeBack'

export default function PrivacyPolicyPage() {
  const goBack = useSafeBack('/')
  const isKR = isKorea()

  return (
    <div className="min-h-screen bg-white dark:bg-[#11141C] pb-20">
      <SEO title={CONSUMER_SURFACE_SEO['/privacy'].title} description={CONSUMER_SURFACE_SEO['/privacy'].description} url="/privacy" />

      {/* Header */}
      <div className="sticky top-0 md:top-14 z-40 bg-white/90 dark:bg-[#11141C]/90 backdrop-blur border-b border-gray-100 dark:border-[#2C2F35]">
        <div className="ur-content-medium flex items-center justify-between px-5 py-3">
          <button onClick={goBack} aria-label="뒤로 가기" className="text-gray-900 dark:text-white">
            <ChevronLeft className="w-6 h-6" />
          </button>
          <h1 className="text-[16px] font-semibold text-gray-900 dark:text-white">
            {isKR ? '개인정보 처리방침' : 'Privacy Policy'}
          </h1>
          <div className="w-6" />
        </div>
      </div>

      {/* Content */}
      <div className="ur-content-medium px-5 pt-6">
        <p className="text-[12px] text-gray-400 dark:text-gray-500 mb-8">
          {isKR ? '시행일: 2024년 1월 15일 · 최종 개정: 2026년 11월 26일 | 유어딜 (유어팀)' : 'Effective: January 15, 2024 | YourDeal (UrTeam)'}
        </p>

        {!isKR && (
          <div className="space-y-0">
            <section>
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">1. Information We Collect</h2>
              <p className="text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">We collect the following personal information to provide our Service:</p>
              <ul className="list-disc ml-5 mt-2 space-y-1 text-[13px] text-gray-600 dark:text-gray-300">
                <li>Account information: name, email, profile image (from Kakao/Google login)</li>
                <li>Purchase information: shipping address, phone number, payment details</li>
                <li>Usage data: browsing history, search queries, group-buy and content viewing history</li>
                <li>Device information: IP address, browser type, operating system</li>
              </ul>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">2. How We Use Your Information</h2>
              <ul className="list-disc ml-5 space-y-1 text-[13px] text-gray-600 dark:text-gray-300">
                <li>To provide, maintain, and improve the Service</li>
                <li>To process orders and payments</li>
                <li>To send notifications about orders, group-buys, and promotions</li>
                <li>To prevent fraud and ensure security</li>
                <li>To comply with legal obligations</li>
              </ul>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">3. Data Sharing</h2>
              <p className="text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">We do not sell your personal information. We may share data with:</p>
              <ul className="list-disc ml-5 mt-2 space-y-1 text-[13px] text-gray-600 dark:text-gray-300">
                <li>Payment processors (Toss Payments, Stripe) for transaction processing</li>
                <li>Shipping carriers for order delivery</li>
                <li>Sellers for order fulfillment</li>
                <li>Law enforcement when required by law</li>
              </ul>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">4. Data Retention</h2>
              <p className="text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">We retain personal data for as long as necessary to provide the Service. Account data is deleted upon request. Transaction records are retained for 5 years as required by law.</p>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">5. Your Rights</h2>
              <p className="text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">You have the right to:</p>
              <ul className="list-disc ml-5 mt-2 space-y-1 text-[13px] text-gray-600 dark:text-gray-300">
                <li>Access your personal data</li>
                <li>Request correction of inaccurate data</li>
                <li>Request deletion of your account and data</li>
                <li>Withdraw consent for data processing</li>
                <li>Data portability (request a copy of your data)</li>
              </ul>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">6. Cookies</h2>
              <p className="text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">We use cookies and similar technologies for authentication, preferences, and analytics. You can disable cookies in your browser settings.</p>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">7. Security</h2>
              <p className="text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">We implement industry-standard security measures including HTTPS encryption, secure authentication, and regular security audits.</p>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">8. Contact</h2>
              <p className="text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">For privacy inquiries, contact us at: jiwon@ur-team.com</p>
            </section>

            <InstagramConnectSection number="9" />
          </div>
        )}

        {isKR && (
          <div className="space-y-0">
            {/* 사업자 정보 */}
            <section>
              <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4 space-y-1">
                <p className="text-[13px] font-medium text-gray-900 dark:text-white mb-2">사업자 정보</p>
                <p className="text-[13px] text-gray-600 dark:text-gray-300">• 상호명: 유어팀</p>
                <p className="text-[13px] text-gray-600 dark:text-gray-300">• 대표자: 정지원</p>
                <p className="text-[13px] text-gray-600 dark:text-gray-300">• 사업자등록번호: 479-09-02930</p>
                <p className="text-[13px] text-gray-600 dark:text-gray-300">• 통신판매업신고번호: 2025-부산금정-0540</p>
                <p className="text-[13px] text-gray-600 dark:text-gray-300">• 사업장주소: 부산광역시 금정구 놀이마당로 26, 1402호(청룡동, 금정산롯데인벤스84)</p>
                <p className="text-[13px] text-gray-600 dark:text-gray-300">• 대표이메일: jiwon@ur-team.com</p>
              </div>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">1. 개인정보의 처리 목적</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>유어팀(상호명: 유어팀, 대표자: 정지원, 이하 "회사")은 다음의 목적을 위하여 개인정보를 처리합니다.
                  처리하고 있는 개인정보는 다음의 목적 이외의 용도로는 이용되지 않으며,
                  이용 목적이 변경되는 경우에는 「개인정보 보호법」 제18조에 따라 별도의 동의를 받는 등 필요한 조치를 이행할 예정입니다.</p>

                <div className="mt-3 space-y-3">
                  <div>
                    <h3 className="text-[13px] font-medium text-gray-900 dark:text-white mb-1">① 회원 가입 및 관리</h3>
                    <p className="ml-3">회원 가입의사 확인, 회원제 서비스 제공에 따른 본인 식별·인증, 회원자격 유지·관리,
                      서비스 부정이용 방지, 각종 고지·통지 목적으로 개인정보를 처리합니다.</p>
                  </div>

                  <div>
                    <h3 className="text-[13px] font-medium text-gray-900 dark:text-white mb-1">② 재화 또는 서비스 제공</h3>
                    <p className="ml-3">물품배송, 서비스 제공, 계약서·청구서 발송, 콘텐츠 제공, 맞춤서비스 제공,
                      본인인증, 요금결제·정산을 목적으로 개인정보를 처리합니다.</p>
                  </div>

                  <div>
                    <h3 className="text-[13px] font-medium text-gray-900 dark:text-white mb-1">③ 고충처리</h3>
                    <p className="ml-3">민원인의 신원 확인, 민원사항 확인, 사실조사를 위한 연락·통지,
                      처리결과 통보 목적으로 개인정보를 처리합니다.</p>
                  </div>
                </div>
              </div>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">2. 개인정보의 처리 및 보유기간</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>① 회사는 법령에 따른 개인정보 보유·이용기간 또는 정보주체로부터 개인정보를 수집 시에
                  동의받은 개인정보 보유·이용기간 내에서 개인정보를 처리·보유합니다.</p>

                <p className="mt-3">② 각각의 개인정보 처리 및 보유 기간은 다음과 같습니다:</p>

                <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4 mt-2 space-y-2">
                  <p><span className="font-medium text-gray-900 dark:text-white">회원 가입 및 관리:</span> 회원 탈퇴 시까지</p>
                  <p className="text-[12px] text-gray-500 dark:text-gray-400 ml-3">
                    다만, 다음의 사유에 해당하는 경우에는 해당 사유 종료 시까지
                  </p>
                  <ul className="list-disc list-inside ml-5 text-[12px] space-y-1">
                    <li>관계 법령 위반에 따른 수사·조사 등이 진행중인 경우: 해당 수사·조사 종료 시까지</li>
                    <li>서비스 이용에 따른 채권·채무관계 잔존 시: 해당 채권·채무관계 정산 완료 시까지</li>
                  </ul>
                </div>

                <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4 mt-2 space-y-2">
                  <p><span className="font-medium text-gray-900 dark:text-white">재화 또는 서비스 제공:</span> 재화·서비스 공급완료 및 요금결제·정산 완료 시까지</p>
                  <p className="text-[12px] text-gray-500 dark:text-gray-400 ml-3">
                    다만, 다음의 사유에 해당하는 경우에는 해당 기간 종료 시까지
                  </p>
                  <ul className="list-disc list-inside ml-5 text-[12px] space-y-1">
                    <li>「전자상거래 등에서의 소비자 보호에 관한 법률」에 따른 표시·광고, 계약내용 및 이행 등 거래에 관한 기록
                      <ul className="list-disc list-inside ml-5 mt-1">
                        <li>표시·광고에 관한 기록: 6개월</li>
                        <li>계약 또는 청약철회, 대금결제, 재화 등의 공급기록: 5년</li>
                        <li>소비자 불만 또는 분쟁처리에 관한 기록: 3년</li>
                      </ul>
                    </li>
                    <li>「국세기본법」에 따른 원천징수·지급명세서 관련 기록(실명·주민등록번호 포함): 5년</li>
                  </ul>
                </div>
              </div>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">3. 처리하는 개인정보의 항목</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>회사는 다음의 개인정보 항목을 처리하고 있습니다:</p>

                <div className="space-y-2 mt-3">
                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <h3 className="text-[13px] font-medium text-gray-900 dark:text-white mb-1">① 회원 가입 및 관리</h3>
                    <p>필수항목: 이름, 이메일, 비밀번호, 휴대전화번호</p>
                    <p className="text-gray-500 dark:text-gray-400 mt-1">선택항목: 프로필 사진</p>
                  </div>

                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <h3 className="text-[13px] font-medium text-gray-900 dark:text-white mb-1">② 재화 또는 서비스 제공</h3>
                    <p>필수항목: 이름, 휴대전화번호, 배송지 주소, 이메일</p>
                    <p className="text-gray-500 dark:text-gray-400 mt-1">선택항목: 전화번호, 배송 메시지</p>
                  </div>

                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <h3 className="text-[13px] font-medium text-gray-900 dark:text-white mb-1">③ 결제 서비스 제공</h3>
                    <p>신용카드 결제시: 카드사명, 카드번호 등</p>
                    <p>계좌이체시: 은행명, 계좌번호 등</p>
                    <p className="text-gray-500 dark:text-gray-400 mt-1">
                      * 결제 정보는 토스페이먼츠를 통해 안전하게 처리되며, 회사는 최소한의 정보만 보관합니다.
                    </p>
                  </div>

                  {/* 🪪 2026-11-25 개인 소개자·개인 에이전시 원천징수 — 주민등록번호 수집(법령 근거, 암호화 보관) */}
                  <div className="bg-surface rounded-lg p-4">
                    <h3 className="text-[13px] font-medium text-gray-900 dark:text-white mb-1">⑤ 소개비·에이전시 수수료 지급(개인)</h3>
                    <p>필수항목: 실명, 주민등록번호, 정산 계좌(은행명·계좌번호·예금주)</p>
                    <p className="mt-1">해외 거주자: 거주 국가, 영문 이름, 받는 곳(해외 은행명·계좌번호 또는 IBAN·SWIFT 코드, 또는 Wise·PayPal 이메일), 받을 통화</p>
                    <p className="text-gray-500 dark:text-gray-400 mt-1">
                      * 개인에게 소개비·수수료를 지급할 때 소득세를 원천징수하고 국세청에 지급명세서를 제출하기 위해 「소득세법」에 따라 처리합니다(개인정보 보호법 제24조의2). 주민등록번호와 해외 받는 곳은 암호화해 보관하며 지급·신고 목적 외에는 쓰지 않습니다. 해외 송금은 송금 대행 업체(Wise 등)나 은행을 거칩니다.
                    </p>
                  </div>

                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <h3 className="text-[13px] font-medium text-gray-900 dark:text-white mb-1">④ 자동 수집 항목</h3>
                    <p>IP주소, 쿠키, 방문일시, 서비스 이용 기록, 불량 이용 기록</p>
                  </div>
                </div>
              </div>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">4. 개인정보의 제3자 제공</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>① 회사는 정보주체의 개인정보를 제1조(개인정보의 처리 목적)에서 명시한 범위 내에서만 처리하며,
                  정보주체의 동의, 법률의 특별한 규정 등 「개인정보 보호법」 제17조에 해당하는 경우에만
                  개인정보를 제3자에게 제공합니다.</p>

                <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4 mt-2 space-y-1">
                  <p><span className="font-medium text-gray-900 dark:text-white">개인정보를 제공받는 자:</span> 판매자(상품 판매 업체)</p>
                  <p>제공받는 자의 이용 목적: 상품 배송, 주문 확인</p>
                  <p>제공하는 항목: 구매자 이름, 휴대전화번호, 배송지 주소</p>
                  <p>제공받는 자의 보유·이용기간: 배송 완료 후 3개월</p>
                </div>
              </div>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">5. 개인정보처리의 위탁</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>① 회사는 원활한 개인정보 업무처리를 위하여 다음과 같이 개인정보 처리업무를 위탁하고 있습니다:</p>

                <div className="space-y-2 mt-2">
                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <p className="font-medium text-gray-900 dark:text-white">토스페이먼츠</p>
                    <p>위탁업무: 전자결제 처리</p>
                    <p>위탁기간: 회원 탈퇴 시 또는 위탁계약 종료 시</p>
                  </div>

                  <div className="bg-surface rounded-lg p-4">
                    <p className="font-medium text-gray-900 dark:text-white">팝빌(주식회사 링크허브)</p>
                    <p>위탁업무: 매장 수수료 전자세금계산서 발행·국세청 전송(상호·대표자명·사업자번호·이메일·주소)</p>
                    <p>위탁기간: 위탁계약 종료 시(발행된 세금계산서는 관계 법령에 따른 기간 보관)</p>
                  </div>

                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <p className="font-medium text-gray-900 dark:text-white">Cloudflare</p>
                    <p>위탁업무: 클라우드 인프라 제공</p>
                    <p>위탁기간: 회원 탈퇴 시 또는 위탁계약 종료 시</p>
                  </div>
                </div>

                <p className="mt-3">② 회사는 위탁계약 체결 시 「개인정보 보호법」 제26조에 따라 위탁업무 수행목적 외
                  개인정보 처리금지, 기술적·관리적 보호조치, 재위탁 제한, 수탁자에 대한 관리·감독,
                  손해배상 등 책임에 관한 사항을 계약서 등 문서에 명시하고,
                  수탁자가 개인정보를 안전하게 처리하는지를 감독하고 있습니다.</p>
              </div>
            </section>


            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">6. 개인정보의 국외 이전</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>① 회사는 서비스 제공을 위해 아래와 같이 개인정보를 국외로 이전(보관·처리 위탁)합니다. 이전은 서비스를 이용할 때 정보통신망을 통해 수시로 이루어집니다.</p>
                <div className="space-y-2 mt-2">
                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <p className="font-medium text-gray-900 dark:text-white">Cloudflare, Inc.</p>
                    <p>이전 국가: 미국 등 Cloudflare 해외 데이터센터</p>
                    <p>연락처: privacyquestions@cloudflare.com</p>
                    <p>이전 항목: 회원·주문·결제 기록 등 서비스 이용 중 생기는 데이터</p>
                    <p>이용 목적: 서버 운영과 데이터 저장</p>
                    <p>보유·이용 기간: 회원 탈퇴 또는 위탁계약 종료 시까지</p>
                  </div>

                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <p className="font-medium text-gray-900 dark:text-white">Anthropic PBC</p>
                    <p>이전 국가: 미국</p>
                    <p>연락처: privacy@anthropic.com</p>
                    <p>이전 항목: 고객이 남긴 문의 내용</p>
                    <p>이용 목적: 문의 내용 자동 분류(상담 접수 처리)</p>
                    <p>보유·이용 기간: 분류 처리 후 Anthropic 정책에 따른 기간(최대 30일) 안에 삭제</p>
                  </div>

                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <p className="font-medium text-gray-900 dark:text-white">Plus Five Five, Inc.(Resend)</p>
                    <p>이전 국가: 미국</p>
                    <p>연락처: support@resend.com</p>
                    <p>이전 항목: 이메일 주소, 보내는 메일 내용</p>
                    <p>이용 목적: 안내·인증 메일 발송</p>
                    <p>보유·이용 기간: 발송 기록 보관 기간 또는 위탁계약 종료 시까지</p>
                  </div>

                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <p className="font-medium text-gray-900 dark:text-white">Google LLC(Firebase)</p>
                    <p>이전 국가: 미국</p>
                    <p>연락처: Google 개인정보 문의 양식(support.google.com/policies)</p>
                    <p>이전 항목: 기기 알림 토큰</p>
                    <p>이용 목적: 앱 푸시 알림 발송</p>
                    <p>보유·이용 기간: 알림 수신 해제, 회원 탈퇴 또는 위탁계약 종료 시까지</p>
                  </div>

                  <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4">
                    <p className="font-medium text-gray-900 dark:text-white">Stripe, Inc.</p>
                    <p>이전 국가: 미국</p>
                    <p>연락처: privacy@stripe.com</p>
                    <p>이전 항목: 해외 카드로 결제할 때의 결제 정보(이름, 이메일, 결제 수단 정보)</p>
                    <p>이용 목적: 해외 카드 결제 처리</p>
                    <p>보유·이용 기간: 관계 법령에 따른 거래 기록 보관 기간까지</p>
                  </div>
                </div>
                <p className="mt-3">② 정보주체는 국외 이전을 원하지 않으면 회원 탈퇴 또는 해당 기능(알림 수신 등) 사용 중지로 거부할 수 있습니다. 다만 Cloudflare로의 이전은 서비스 제공에 꼭 필요하므로, 거부하면 서비스를 이용할 수 없습니다.</p>
              </div>
            </section>
            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">7. 정보주체의 권리·의무 및 행사방법</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>① 정보주체는 회사에 대해 언제든지 다음 각 호의 개인정보 보호 관련 권리를 행사할 수 있습니다:</p>
                <ol className="list-decimal list-inside space-y-2 ml-2">
                  <li>개인정보 열람요구</li>
                  <li>오류 등이 있을 경우 정정 요구</li>
                  <li>삭제요구</li>
                  <li>처리정지 요구</li>
                </ol>
                <p className="mt-2">② 제1항에 따른 권리 행사는 회사에 대해 서면, 전화, 전자우편 등을 통하여 하실 수 있으며
                  회사는 이에 대해 지체없이 조치하겠습니다.</p>
              </div>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">8. 개인정보의 파기</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>① 회사는 개인정보 보유기간의 경과, 처리목적 달성 등 개인정보가 불필요하게 되었을 때에는
                  지체없이 해당 개인정보를 파기합니다.</p>
                <p>② 개인정보 파기의 절차 및 방법은 다음과 같습니다:</p>
                <div className="ml-3 space-y-2 mt-2">
                  <div>
                    <h3 className="text-[13px] font-medium text-gray-900 dark:text-white">파기절차</h3>
                    <p>
                      회사는 파기 사유가 발생한 개인정보를 선정하고, 회사의 개인정보 보호책임자의 승인을 받아 개인정보를 파기합니다.
                    </p>
                  </div>
                  <div>
                    <h3 className="text-[13px] font-medium text-gray-900 dark:text-white">파기방법</h3>
                    <p>
                      전자적 파일 형태의 정보는 기록을 재생할 수 없는 기술적 방법을 사용합니다.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">9. 개인정보의 안전성 확보조치</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>회사는 개인정보의 안전성 확보를 위해 다음과 같은 조치를 취하고 있습니다:</p>
                <ol className="list-decimal list-inside space-y-2 ml-2">
                  <li>관리적 조치: 내부관리계획 수립·시행, 정기적 직원 교육 등</li>
                  <li>기술적 조치: 개인정보처리시스템 등의 접근권한 관리, 접근통제시스템 설치,
                    고유식별정보 등의 암호화, 보안프로그램 설치</li>
                  <li>물리적 조치: 전산실, 자료보관실 등의 접근통제</li>
                </ol>
              </div>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">10. 개인정보 보호책임자</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>① 회사는 개인정보 처리에 관한 업무를 총괄해서 책임지고,
                  개인정보 처리와 관련한 정보주체의 불만처리 및 피해구제 등을 위하여 아래와 같이 개인정보 보호책임자를 지정하고 있습니다:</p>

                <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4 mt-2 space-y-1">
                  <p className="font-medium text-gray-900 dark:text-white">개인정보 보호책임자</p>
                  <p>담당부서: 운영팀</p>
                  <p>이메일: jiwon@ur-team.com</p>
                </div>

                <p className="mt-3">② 정보주체는 회사의 서비스를 이용하시면서 발생한 모든 개인정보 보호 관련 문의, 불만처리,
                  피해구제 등에 관한 사항을 개인정보 보호책임자에게 문의하실 수 있습니다.
                  회사는 정보주체의 문의에 대해 지체없이 답변 및 처리해드릴 것입니다.</p>
              </div>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">11. 권익침해 구제방법</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>정보주체는 개인정보침해로 인한 구제를 받기 위하여 개인정보분쟁조정위원회,
                  한국인터넷진흥원 개인정보침해신고센터 등에 분쟁해결이나 상담 등을 신청할 수 있습니다.</p>

                <div className="bg-gray-50 dark:bg-[#1D1F29] rounded-lg p-4 mt-2 space-y-1">
                  <p><span className="font-medium text-gray-900 dark:text-white">개인정보분쟁조정위원회:</span> 1833-6972 (www.kopico.go.kr)</p>
                  <p><span className="font-medium text-gray-900 dark:text-white">개인정보침해신고센터:</span> (국번없이) 118 (privacy.kisa.or.kr)</p>
                  <p><span className="font-medium text-gray-900 dark:text-white">대검찰청:</span> (국번없이) 1301 (www.spo.go.kr)</p>
                  <p><span className="font-medium text-gray-900 dark:text-white">경찰청:</span> (국번없이) 182 (ecrm.cyber.go.kr)</p>
                </div>
              </div>
            </section>

            <section className="border-t border-gray-100 dark:border-[#2C2F35] pt-6 mt-6">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-3">12. 개인정보 처리방침의 변경</h2>
              <div className="space-y-2 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">
                <p>① 이 개인정보 처리방침은 2024년 1월 15일부터 적용됩니다.</p>
                <p>② 이전의 개인정보 처리방침은 아래에서 확인하실 수 있습니다:</p>
                <p className="ml-3 text-gray-500 dark:text-gray-400">- 해당 사항 없음</p>
                <p>③ 2026년 10월 1일: 제12조(인스타그램 연결) 신설.</p>
                <p>④ 2026년 12월 14일: 제6조(개인정보의 국외 이전) 신설, 이후 조항 번호를 한 칸씩 뒤로 옮김(인스타그램 연결은 제13조).</p>
              </div>
            </section>

            <InstagramConnectSection number="13" />
          </div>
        )}
      </div>
    </div>
  )
}
