import { useState, useEffect } from 'react'
import { PinIcon, BagIcon, TicketStubIcon, UrShopIcon } from '@/components/icons/urdeal-icons'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight } from 'lucide-react'
import SEO from '@/components/SEO'
import { CONSUMER_SURFACE_SEO } from '@/shared/seo/consumer-surfaces'
import { CONCEPT_FAQ } from '@/shared/seo/concept-content'
import UrDealLogo from '@/components/brand/UrDealLogo'
import api from '@/lib/api'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { priceDisplay } from '@/shared/price-display'
import { loginPathFromHere } from '@/utils/login-return'
import { PhotoHero } from './landing/premium'

// 🎨 2026-12-23 새로 그림: 검붉은 배경·영어 머리글·카드 겹치기를 걷어내고 `/about` 과 같은 밝은 면·헤어라인·블루로 맞췄다.
//   같이 뺀 것: 바탕에 묻혀 안 읽히던 제목 줄, 지어낸 상품이 든 폰 그림, 상품이 없을 때 뜨던 견본 네 칸, 근거 없는 '3초'.
//   환불 약속에는 예외(숙소)를 같이 적는다. 내 이용권 화면의 안내와 같은 사실이다.

// 📱 2026-09-28 (대표 확정 *"아직 앱은 하나도 없어"*): App Store·Google Play 배지를 **전부 삭제**했다.
//   여기 있던 링크는 실재하지 않는 앱의 스토어 주소(`id6745051422` · `com.urdeal.app`)라, 누르면
//   스토어의 **'앱을 찾을 수 없음'** 화면으로 떨어졌다 — 에러가 안 나니 아무도 신고하지 않는 종류다.
//   2026-09-24 에 지운 지어낸 실적 수치(`240만+ 누적 사용자`)와 같은 클래스: **없는 것을 있다고 말하지 않는다.**
//   유어딜은 지금 폰 브라우저에서 그대로 돌아가므로 각 자리는 웹 CTA 가 대신한다.
//   ⚠️ 앱이 실제로 나오면 되살리되, 그때 **스토어 URL 이 200 인지 먼저 확인**할 것(그게 이번에 빠진 단계다).

interface GbItem {
  id: number
  name: string
  restaurant_name?: string
  image_url?: string
  price?: number
  original_price?: number
}

/** `/faq` 와 같은 문답에서 이 소개 화면에 보일 여섯. 키가 사라지면 시험이 잡는다. */
export const INTRODUCE_FAQ_KEYS = ['faq.q10', 'faq.q13', 'faq.q15', 'faq.q16', 'faq.q11', 'faq.q7'] as const

export default function IntroducePage() {
  const navigate = useNavigate()
  const [deals, setDeals] = useState<GbItem[]>([])
  const [faqOpen, setFaqOpen] = useState<number | null>(0)

  useEffect(() => {
    api.get('/api/group-buy/products?status=active&limit=4')
      .then(r => { if (r.data.success) setDeals((r.data.data || []).slice(0, 4)) })
      .catch((_e) => { if (import.meta.env.DEV) console.warn(_e) })
  }, [])

  // 🧾 2026-10-18 — 이 FAQ 는 `/faq`·llms.txt 와 **같은 SSOT** 에서 고른다. 종전엔 이 화면만의
  //   여섯 문답이 i18n 키로 따로 있었고, 거기서 "7일 이내 환불·양도 자유", "앱에서 더 편하게"(앱이
  //   없다), "카카오페이" 같은 사실이 아닌 답이 굳어 있었다. 같은 질문에 답이 두 벌이면 반드시 갈린다.
  const faqs = INTRODUCE_FAQ_KEYS
    .map(k => CONCEPT_FAQ.find(f => f.key === k))
    .filter((f): f is (typeof CONCEPT_FAQ)[number] => !!f)
    .map(f => ({ q: f.question, a: f.answer }))

  const features = [
    { icon: BagIcon, title: '처음부터 한 가격', desc: '인원이 모일 때까지 기다리지 않아요. 지금 사도, 나중에 사도 같은 할인가예요.' },
    { icon: TicketStubIcon, title: '결제하면 바로 이용권', desc: '결제가 끝나면 내 이용권에 바로 들어와요. 매장에서 QR 또는 PIN을 보여 주면 끝이에요.' },
    { icon: PinIcon, title: '우리 동네 기반', desc: '맛집·뷰티·숙소까지. 지도에서 내 주변 이용권을 가까운 순으로 골라 보세요.' },
    { icon: UrShopIcon, title: '내 유어샵으로 소개', desc: '가입하면 내 유어샵이 생겨요. 좋았던 이용권을 담아 두면 링크 하나로 소개가 돼요.' },
  ]
  const h2 = 'text-[24px] lg:text-[40px] font-bold tracking-[-0.03em] text-ink leading-[1.2]'
  const wrap = 'ur-content-wide mx-auto px-5 lg:px-10'

  return (
    <div className="min-h-[100dvh] bg-warm text-ink ur-landing-type overflow-x-clip">
      <SEO title={CONSUMER_SURFACE_SEO['/introduce'].title} description={CONSUMER_SURFACE_SEO['/introduce'].description} url="/introduce" />

      <header className="sticky top-0 z-20 bg-warm border-b border-rule">
        <div className={`${wrap} flex items-center justify-between h-14 lg:h-16`}>
          <button onClick={() => navigate('/')} aria-label="유어딜 홈" className="flex items-center">
            <UrDealLogo size={19} />
          </button>
          <nav className="hidden md:flex items-center gap-5 text-[13px] font-medium text-ink-soft">
            <a href="#deals">동네 이용권</a>
            <a href="#how">이용 방법</a>
            <a href="#for-sellers">매장 입점</a>
            <a href="#faq">자주 묻는 질문</a>
          </nav>
          <button onClick={() => navigate('/')} className="h-9 lg:h-10 px-4 lg:px-5 rounded-full bg-brand text-white text-[12px] lg:text-[13px] font-medium">
            시작하기
          </button>
        </div>
      </header>

      <main>
        <PhotoHero photo="about">
          <div className="ur-photo-hero-copy px-5 pt-8 pb-12 lg:py-20 lg:pr-12 flex flex-col justify-center">
            <h1 className="text-[28px] sm:text-[40px] lg:text-[48px] leading-[1.22] font-bold tracking-[-0.035em]">
              우리 동네 맛집·뷰티·숙소,<br />할인가로 바로
            </h1>
            <p className="mt-5 lg:mt-8 text-[15px] lg:text-[16px] leading-[1.7] text-ink-soft max-w-[32em]">
              온라인에서 할인가로 미리 사고, 매장에서 QR로 바로 써요.
            </p>
            <button
              onClick={() => navigate('/')}
              className="mt-8 h-[52px] lg:h-[58px] sm:max-w-[20rem] rounded-2xl bg-brand text-white text-[15px] lg:text-[16px] font-bold active:scale-[0.98] transition-transform"
            >
              동네 이용권 둘러보기
            </button>
          </div>
        </PhotoHero>

        {/* 🔒 **여기 들어갈 수 있는 것은 두 가지뿐이다**: ⓐ 서버가 실제로 세어 준 값 ⓑ 코드가 보증하는 약속.
            🔴 2026-09-24 에 `240만+ 누적 사용자`·`4.8 App Store 평점` 을 지웠다(실측 유저 23명). 손으로 적은 실적은
            표시광고법 문제다. 만료 미사용분 환불은 `daily-lane.ts` 의 `handleExpiredVoucherRefunds` 가 매일 돌린다. */}
        <section className="border-b border-rule">
          <div className={`${wrap} py-8 lg:py-12`}>
            <dl className="grid grid-cols-2 gap-5">
              {[
                { n: '100%', l: '미사용 시 자동환불' },
                { n: '0원', l: '가입·이용료' },
              ].map(s => (
                <div key={s.l} className="flex flex-col-reverse">
                  <dt className="mt-1 text-[13px] lg:text-[15px] text-ink-soft">{s.l}</dt>
                  <dd className="text-[28px] lg:text-[48px] font-bold tracking-[-0.03em] leading-[1.1]">{s.n}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[12px] lg:text-[13px] text-ink-soft">쓰지 못한 이용권은 유효기간이 지난 뒤 환불돼요. 숙소 이용권은 자동환불에서 빠져요.</p>
          </div>
        </section>

        {/* 실제 이용권 — 못 받았거나 없으면 절을 통째로 비운다(견본으로 채우지 않는다). */}
        {deals.length > 0 && (
          <section id="deals" className={`${wrap} py-16 lg:py-28`}>
            <h2 className={h2}>지금 살 수 있는 이용권</h2>
            <p className="mt-3 text-[13px] lg:text-[16px] text-ink-soft">우리 동네 맛집·뷰티·숙소 이용권을 할인가로. 결제하면 내 이용권에 바로 들어와요.</p>
            <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-8 lg:gap-x-5">
              {deals.map(d => {
                const off = d.original_price && d.price && d.original_price > d.price ? priceDisplay(d).discount : 0
                return (
                  <button key={d.id} onClick={() => navigate(`/pass/${d.id}`)} className="flex flex-col justify-start text-left min-w-0">
                    <span className="block w-full aspect-square rounded-2xl overflow-hidden bg-gray-100 dark:bg-gray-800">
                      {d.image_url && (
                        <img
                          src={cfImage(d.image_url, { width: 320, format: 'auto' })}
                          alt=""
                          className="w-full h-full object-cover"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => cfImageOnError(e.currentTarget, d.image_url)}
                        />
                      )}
                    </span>
                    <span className="block w-full mt-3 text-[12px] text-ink-soft truncate">{d.restaurant_name}</span>
                    <span className="mt-1 text-[15px] font-medium leading-snug line-clamp-2">{d.name}</span>
                    {!!d.price && (
                      <span className="block mt-1 text-[16px] font-bold tabular-nums">
                        {off > 0 && <span className="text-sale mr-1">{off}%</span>}{d.price.toLocaleString('ko-KR')}원
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
            <button onClick={() => navigate('/')} className="mt-8 h-12 px-5 rounded-full border border-rule-strong inline-flex items-center gap-1 text-[15px] font-medium">
              전체 이용권 보기 <ChevronRight className="w-4 h-4" />
            </button>
          </section>
        )}

        <section id="features" className="border-t border-rule">
          <div className={`${wrap} py-16 lg:py-28 grid gap-8 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-20`}>
            <h2 className={h2}>유어딜은 이렇게 다릅니다</h2>
            <div className="border-t border-rule">
              {features.map(({ icon: Icon, title, desc }) => (
                <div key={title} className="flex items-start gap-3 lg:gap-5 py-5 lg:py-8 border-b border-rule">
                  <Icon className="w-5 h-5 lg:w-6 lg:h-6 shrink-0 mt-px text-brand-text" />
                  <div className="min-w-0">
                    <h3 className="text-[16px] lg:text-[24px] font-semibold tracking-[-0.02em]">{title}</h3>
                    <p className="mt-1 text-[13px] lg:text-[16px] text-ink-soft leading-relaxed max-w-[34em]">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="ur-panel-ink text-white">
          <div className={`${wrap} py-16 lg:py-28`}>
            <h2 className="text-[24px] lg:text-[40px] font-bold tracking-[-0.03em] leading-[1.2]">고르고, 사고, 매장에서 쓰기.</h2>
            <ol className="mt-8 lg:mt-12 grid gap-8 lg:grid-cols-3 lg:gap-12">
              {[
                { title: '이용권 고르기', desc: '홈이나 지도에서 지역·카테고리(맛집·뷰티·숙소 등)별로 이용권을 골라 보세요.' },
                { title: '할인가로 구매', desc: '인원과 상관없이 처음부터 같은 할인가. 결제하면 내 이용권에 바로 들어와요.' },
                { title: '매장 방문·사용', desc: '매장에서 QR 또는 PIN을 보여 주면 사용 처리돼요. 숙소는 예약한 날짜에 맞춰 이용하시면 돼요.' },
              ].map(s => (
                <li key={s.title} className="border-t border-white/20 pt-5">
                  <h3 className="text-[16px] lg:text-[24px] font-semibold">{s.title}</h3>
                  <p className="mt-2 text-[13px] lg:text-[15px] text-white/70 leading-relaxed">{s.desc}</p>
                </li>
              ))}
            </ol>
            <p className="mt-12 text-[13px] lg:text-[15px] text-white/70">카카오 로그인 한 번이면 시작할 수 있어요.</p>
            <button onClick={() => navigate('/')} className="mt-3 h-[52px] px-6 rounded-2xl bg-brand text-white text-[15px] font-bold">
              바로 시작하기
            </button>
          </div>
        </section>

        <section id="for-sellers" className={`${wrap} py-16 lg:py-28`}>
          <h2 className={h2}>사장님, 우리 가게도 올려 보세요</h2>
          <dl className="mt-8 lg:mt-12 grid gap-5 lg:grid-cols-3 lg:gap-12">
            {[
              { title: '가입비·월 고정비 0원', desc: '이용권이 팔렸을 때만 판매 수수료가 붙어요. 먼저 내는 돈은 없습니다.' },
              { title: '에이전시에 맡겨도 돼요', desc: '직접 운영이 어렵다면 에이전시가 이용권 등록과 관리를 대신할 수 있어요.' },
              { title: '주문·정산을 한 곳에서', desc: '사용 처리와 주문 확인, 정산까지 마이 페이지의 내 가게에서 해요.' },
            ].map(b => (
              <div key={b.title}>
                <dt className="text-[16px] font-semibold">{b.title}</dt>
                <dd className="mt-1 text-[13px] lg:text-[15px] text-ink-soft leading-relaxed">{b.desc}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-8 flex flex-wrap gap-3">
            <button onClick={() => navigate('/store/new')} className="h-[52px] px-6 rounded-2xl bg-brand text-white text-[15px] font-bold">
              입점 신청하기
            </button>
            <button
              onClick={() => navigate(loginPathFromHere('/user/profile'))} // 사장님 → 로그인 뒤 마이 '내 가게'
              className="h-[52px] px-6 rounded-2xl border border-rule-strong text-[15px] font-bold"
            >
              이미 가입했어요
            </button>
          </div>
        </section>

        <section id="faq" className="border-t border-rule">
          <div className={`${wrap} py-16 lg:py-28 grid gap-8 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-20`}>
            <h2 className={h2}>자주 묻는 질문</h2>
            <div className="border-t border-rule">
              {faqs.map((f, i) => (
                <div key={f.q} className="border-b border-rule">
                  <button
                    onClick={() => setFaqOpen(faqOpen === i ? null : i)}
                    aria-expanded={faqOpen === i}
                    className="w-full min-h-[56px] py-4 flex items-center justify-between gap-3 text-left text-[15px] lg:text-[16px] font-medium"
                  >
                    {f.q}
                    <ChevronDown className={`w-5 h-5 shrink-0 text-ink-soft transition-transform ${faqOpen === i ? 'rotate-180' : ''}`} />
                  </button>
                  {faqOpen === i && <p className="pb-5 text-[15px] text-ink-soft leading-relaxed max-w-[44em]">{f.a}</p>}
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule">
        <div className={`${wrap} py-12 text-[12px] text-ink-soft leading-relaxed`}>
          <UrDealLogo size={19} />
          <p className="mt-5 text-[12px]"><b className="font-medium">유어팀</b> · 대표: 정지원 · 사업자등록번호: 479-09-02930</p>
          <p className="text-[12px]">부산광역시 금정구 놀이마당로 26, 1402호(청룡동, 금정산롯데인벤스84) · 고객센터 평일 09:00~18:00</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button onClick={() => navigate('/terms')} className="min-h-[44px]">이용약관</button>
            <button onClick={() => navigate('/privacy')} className="min-h-[44px] font-bold">개인정보처리방침</button>
            <button onClick={() => navigate('/refund')} className="min-h-[44px]">배송/환불</button>
          </div>
        </div>
      </footer>
    </div>
  )
}
