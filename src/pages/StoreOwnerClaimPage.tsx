/**
 * 🙋 **내 가게 찾기 (소유권 신청)** — `/store/find` · 설계 §5(a), 3단계
 *
 * 대표 확정 2026-09-09. 중개자가 대신 올린 매장의 진짜 사장님이 **직접 오는 문**이다.
 *
 * ## 🕳️ 이게 없던 자리 = 막다른 길
 * `StoreRegisterModal` 의 중복(409) 화면이 *"사장님이신데 들어갈 수 없다면 … 상담으로 알려주세요"*
 * 라고 말하고 끝났다. 상담은 창구가 아니라 **부재의 완곡어**였다 — 받은 뒤에 주인을 바꿀 수단이
 * 코드에 아예 없었다(`POST /stores/:id/operators` 는 이미 주인인 사람만 부를 수 있고 역할도
 * `'operator'` 로 못 박혀 있다).
 *
 * ## 🔒 번호 일치는 증명이 아니다
 * 사업자번호는 인터넷에 공개돼 있다. 그래서 이 화면은 **찾기만** 하고, 증명은 등록증 사본을
 * 사람이 확인한다(2026-08-26 에 번호만으로 자동 승인되던 매장 등록 경로를 이미 한 번 막았다).
 * 화면이 그 사실을 숨기지 않는다 — "바로 됩니다" 라고 쓰면 기다리는 사람이 화를 낸다.
 */
import { useEffect, useState, useCallback } from 'react'
import { StoreIcon } from '@/components/icons/urdeal-icons'
import { useNavigate, useSearchParams } from 'react-router-dom'
import SEO from '@/components/SEO'
import api from '@/lib/api'
import BusinessCertUpload from '@/components/BusinessCertUpload'
import { toast } from '@/hooks/useToast'
import { isLoggedInSync } from '@/utils/auth'
import { formatKSTDate } from '@/utils/date'
import { ChevronLeft } from 'lucide-react'

import BrokerTermsConsent, { type BrokerTerms } from './store-claim/BrokerTermsConsent'
import { formatBizNo } from '@/utils/format-kr' // 🔢 사업자등록번호 000-00-00000 자동 하이픈(2026-11-03 대표 — 모든 입력란)
import { useSafeBack } from '@/hooks/useSafeBack'
import { formatPhone } from '@/utils/format-phone' // 📞 휴대폰 000-0000-0000 자동 하이픈(2026-11-03 대표)
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
// 🎬 2026-11-03 15차 ⑥ — 1·2·3 동그라미가 차례로 톡 켜지고, 사이 선이 아래로 이어진다(PC 안내 열 · 들어올 때 한 번).
injectMotionCss('ur-m-ownerclaim', `@keyframes ur-so-pop { 0% { opacity: 0; transform: scale(.4); } 60% { opacity: 1; transform: scale(1.15); } 100% { transform: none; } }@keyframes ur-so-up { from { opacity: 0; transform: translateY(8px); } }@keyframes ur-so-line { from { transform: scaleY(0); } }.ur-so-n { animation: ur-so-pop .35s cubic-bezier(.3,1.3,.5,1) backwards; animation-delay: calc(var(--i) * 260ms + 100ms); }.ur-so-t { animation: ur-so-up .35s cubic-bezier(.2,.9,.3,1) backwards; animation-delay: calc(var(--i) * 260ms + 150ms); }.ur-so-line { transform-origin: top; animation: ur-so-line .25s ease backwards; animation-delay: calc(var(--i) * 260ms + 300ms); }@media (prefers-reduced-motion: reduce){.ur-so-n,.ur-so-t,.ur-so-line{animation:none!important}}`)

interface FoundStore {
  seller_id: number; business_name: string | null; name: string | null
  address: string | null; status: string | null; has_owner: boolean; is_mine: boolean
  broker_terms?: BrokerTerms | null // 🤝 중개 매장이면 대행사가 정한 조건(2026-10-10)
}
interface MyClaim {
  id: number; seller_id: number; status: string; decision_reason: string | null
  decided_at: string | null; created_at: string | null
  business_name: string | null; store_name: string | null
}

const STATUS_LABEL: Record<string, string> = {
  pending: '심사 중', approved: '승인됨', rejected: '거절됨', cancelled: '종료됨',
}

/**
 * 🖥️ PC 왼쪽 칸 — **이 화면이 무엇을 하는 곳인가.** 형제 `/store/new`(안 B, 2026-09-23)와 같은 모양이다.
 *
 * ⚠️ 폰에서는 안 그린다(`hidden lg:*`). 09-23 에 `/store/new` 를 고치며 배운 것 —
 *   폰은 세로가 귀해서 설명을 다 펴면 **정작 입력 칸이 첫 화면에서 사라진다.**
 *   폰의 안내는 이미 헤더 제목 + 그 아래 한 문단이 하고 있으므로 거기에 더 얹지 않는다.
 *
 * 🔒 문구는 전부 이 화면이 이미 말하던 사실이다(아래 본문·주의 문구와 같은 말) — 새로 약속하지 않는다.
 *   특히 **"바로 됩니다" 라고 쓰지 않는다**: 이 파일 머리말이 적어 둔 그대로, 번호 일치는 증명이 아니고
 *   등록증은 사람이 본다. 화면이 그걸 숨기면 기다리는 사장님이 화를 낸다.
 */
const STEPS = [
  { n: '1', title: '가게를 찾습니다', desc: '받은 코드 또는 사업자등록번호로' },
  { n: '2', title: '사업자등록증을 확인합니다', desc: '자동이 아니라 사람이 직접 봅니다' },
  { n: '3', title: '소유자로 등록해 드립니다', desc: '그때부터 그 매장의 주인이 됩니다' },
] as const
const FACTS = [
  { value: '등록증 1장', label: '준비물' },
  { value: '사람이 확인', label: '심사 방식' },
  { value: '이력 그대로', label: '넘겨받는 것' },
] as const

export default function StoreOwnerClaimPage() {
  const navigate = useNavigate()
  const goBack = useSafeBack('/')
  const [params] = useSearchParams()
  const [bno, setBno] = useState('')
  // 🔑 2026-09-19 (대표 확정 플로우 3번): 대행사가 준 **사장님 승계 코드**로 매장을 찾는다 — 사업자번호 조회의 대안 입구.
  const [claimCode, setClaimCode] = useState('')
  const [stores, setStores] = useState<FoundStore[] | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [certUrl, setCertUrl] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [mine, setMine] = useState<MyClaim[]>([])
  // 🤝 중개 조건 — 조회로 알거나(코드·번호), 매장이 미리 정해진 경로면 신청 때 서버가 돌려준다(409).
  const [serverTerms, setServerTerms] = useState<BrokerTerms | null>(null)
  const [termsAgreed, setTermsAgreed] = useState(false)

  useEffect(() => {
    // 🔑 `?code=` 를 잃지 않는다 — 로그인 왕복 뒤에도 코드가 남아 있어야 자동으로 찾는다.
    if (!isLoggedInSync()) navigate(`/login?returnUrl=${encodeURIComponent(`/store/find${window.location.search || ''}`)}`, { replace: true })
  }, [navigate])

  // 중복 등록 화면(`STORE_EXISTS`)에서 넘어오면 매장이 이미 정해져 있다 — 찾기를 건너뛴다.
  useEffect(() => {
    const pre = Number(params.get('seller_id'))
    if (Number.isFinite(pre) && pre > 0) setPicked(pre)
  }, [params])
  // 링크(`/store/find?code=`)로 왔으면 코드를 채우고 바로 찾는다 — 로그인 왕복 뒤에도 쿼리가 남아 있다(returnUrl 보존).
  useEffect(() => {
    const c = String(params.get('code') || '').trim()
    if (c && isLoggedInSync()) { setClaimCode(c); void lookupByCode(c) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  async function lookupByCode(raw?: string) {
    const c = String(raw ?? claimCode).replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    if (c.length < 6) { toast.error('코드를 확인해주세요'); return }
    setBusy(true)
    try {
      const res = await api.get(`/api/seller/store-claims/lookup-by-code?code=${encodeURIComponent(c)}`)
      const st = res.data?.data?.store as FoundStore | undefined
      if (!st) throw new Error(res.data?.error || '매장을 찾지 못했어요')
      setStores([st]); setPicked(st.seller_id)
      setNote((n) => n || `승계 코드 ${c} 로 신청`)
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { error?: string } }; message?: string }
      toast.error(ax.response?.data?.error || ax.message || '코드 조회에 실패했어요')
    } finally { setBusy(false) }
  }

  const loadMine = useCallback(async () => {
    try {
      const res = await api.get('/api/seller/store-claims/mine')
      setMine(res.data?.data?.claims || [])
    } catch { /* 내역이 안 뜨는 것으로 신청 자체를 막지 않는다 */ }
  }, [])
  useEffect(() => { void loadMine() }, [loadMine])

  async function lookup() {
    const n = bno.replace(/-/g, '')
    if (!/^\d{10}$/.test(n)) { toast.error('사업자번호를 숫자 10자리로 입력해주세요'); return }
    setBusy(true)
    try {
      const res = await api.get(`/api/seller/stores/lookup-by-business?business_number=${n}`)
      const list: FoundStore[] = res.data?.data?.stores || []
      setStores(list)
      if (list.length === 1) setPicked(list[0].seller_id)
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '조회에 실패했어요')
    } finally { setBusy(false) }
  }

  async function submit() {
    if (!picked) { toast.error('신청할 매장을 선택해주세요'); return }
    if (!certUrl) { toast.error('사업자등록증 사본을 첨부해주세요'); return }
    if (brokerTerms && !termsAgreed) { toast.error('정산 조건을 확인하고 동의해주세요'); return }
    setBusy(true)
    try {
      const res = await api.post('/api/seller/store-claims', {
        seller_id: picked,
        business_number: bno.replace(/-/g, '') || undefined,
        business_cert_url: certUrl,
        contact_phone: phone || undefined,
        note: note || undefined,
        ...(brokerTerms ? { broker_terms_agreed: termsAgreed, broker_terms_seen: brokerTerms } : {}),
      })
      if (res.data?.success) {
        toast.success('신청이 접수됐어요. 확인 후 알려드릴게요')
        setCertUrl(''); setNote(''); setPicked(null); setStores(null)
        await loadMine()
      } else toast.error(res.data?.error || '신청에 실패했어요')
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { error?: string; code?: string; broker_terms?: BrokerTerms } } }
      // 🤝 조건을 아직 못 봤거나 그 사이 바뀌었다 — 새 조건을 보여 주고 다시 동의를 받는다.
      if (ax.response?.data?.code === 'BROKER_TERMS_REQUIRED' && ax.response.data.broker_terms) {
        setServerTerms(ax.response.data.broker_terms); setTermsAgreed(false)
      }
      toast.error(ax.response?.data?.error || '신청에 실패했어요')
    } finally { setBusy(false) }
  }

  const pickedStore = stores?.find((s) => s.seller_id === picked) || null
  const brokerTerms: BrokerTerms | null = serverTerms || pickedStore?.broker_terms || null

  return (
    /* 🕳️ `force-light-theme` — 전역 `.dark input`(특이도 0,5,1)이 `text-gray-900`(0,1,0)을 이겨
       다크모드에서 흰 배경 위 흰 글자가 된다. 형제 `/store/new` 가 같은 이유로 이미 붙여 뒀다. */
    <div className="force-light-theme min-h-[100dvh] bg-gray-50">
      <SEO title="내 가게 찾기 - 유어딜" description="이미 등록된 내 가게의 소유권을 신청하세요" noindex />

      {/* 📱 폰 전용 헤더 — PC 는 아래 왼쪽 칸의 h1 이 제목을 맡으므로 같은 말이 두 층에 겹치지 않는다. */}
      <header className="lg:hidden sticky top-0 z-10 bg-white border-b border-gray-100">
        <div className="max-w-lg mx-auto px-5 h-14 flex items-center gap-2">
          <button onClick={goBack} className="p-1 -ml-1 text-gray-600" aria-label="뒤로">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="text-[15px] font-bold text-gray-900">내 가게 찾기</h1>
        </div>
      </header>

      {/* 📏 높이는 페이지가 정하지 않는다(`min-h` 만) — `main` 이 이미 하단 네비 자리를
          `padding-bottom:56px` 로 예약한다. 09-23 에 `/store/new` 를 `h-[100dvh]` 로 잡았다가
          카드 아래가 네비 밑으로 잘렸다(CLAUDE.md 모바일 뷰포트 룰). */}
      <main className="mx-auto w-full max-w-[1180px] px-5 pt-5 pb-6 lg:px-10 lg:pt-8 lg:pb-16">
        {/* PC 전용 뒤로 — 폰은 위 sticky 헤더가 같은 일을 한다. */}
        <button onClick={goBack} aria-label="뒤로"
          className="hidden lg:flex -ml-1 mb-2 w-9 h-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100">
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_460px] lg:gap-12">
          {/* 왼쪽(PC) · 위(폰) — 무엇을 하는 곳인가 */}
          <div className="lg:pt-4">
            <h1 className="hidden lg:block text-[40px] font-bold tracking-[-0.03em] leading-[1.22] text-gray-900">
              내 가게<br /> 찾기
            </h1>
            <p className="text-[13px] lg:text-[16px] lg:mt-5 text-gray-600 leading-relaxed lg:max-w-[460px]">
              이미 유어딜에 등록된 가게의 <b className="text-gray-900">진짜 사장님</b>이시면, 사업자등록증을 올려
              소유권을 신청해주세요. 확인되면 그 매장의 주인으로 등록해 드립니다.
              <b className="text-gray-900"> 지금까지 쌓인 상품·주문·리뷰·정산 이력은 그대로 남습니다.</b>
            </p>

            <ol className="hidden lg:flex mt-8 flex-col gap-3 lg:max-w-[460px]">
              {STEPS.map(({ n, title, desc }, i) => (
                <li key={n} className="relative flex gap-3 items-start" style={{ '--i': i } as React.CSSProperties}>
                  {i < STEPS.length - 1 && <span aria-hidden="true" className="ur-so-line absolute left-[11px] top-[32px] -bottom-3 w-[2px] bg-brand/30" />}
                  <span className="ur-so-n relative mt-1 shrink-0 w-6 h-6 rounded-full bg-brand text-white text-[12px] font-medium flex items-center justify-center">{n}</span>
                  <div className="ur-so-t min-w-0">
                    <p className="text-[15px] font-bold text-gray-900">{title}</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-gray-500">{desc}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="hidden lg:flex mt-8 pt-5 border-t border-rule gap-8 lg:max-w-[460px]">
              {FACTS.map(({ value, label }) => (
                <div key={label}>
                  <div className="text-[16px] font-semibold text-gray-900">{value}</div>
                  <div className="mt-1 text-[12px] text-gray-500">{label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* 오른쪽(PC) · 아래(폰) — 찾기·신청·내역 그대로 */}
          <div className="mt-5 lg:mt-0 lg:self-start space-y-5">

        {/* ── ① 찾기 ─────────────────────────────────────── */}
        {!picked && (
          <section className="bg-white rounded-2xl p-5">
            {/* 🔑 코드 입구 — 대행사가 매장을 대신 등록했다면 사장님은 코드를 받았다. 번호 조회는 그 아래 그대로. */}
            <label className="block text-[13px] font-medium mb-2 text-gray-900">받은 코드가 있나요?</label>
            <div className="flex gap-2 mb-5">
              <input
                value={claimCode} onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => { if (e.key === 'Enter') void lookupByCode() }}
                placeholder="예: AB3K-9QXP" maxLength={12}
                className="flex-1 min-w-0 border border-gray-200 rounded-xl px-3 h-12 text-[15px] tabular-nums tracking-wider text-gray-900"
              />
              <button onClick={() => void lookupByCode()} disabled={busy}
                className="shrink-0 whitespace-nowrap px-5 h-12 rounded-xl bg-brand text-white text-[15px] font-bold disabled:opacity-40">
                찾기
              </button>
            </div>
            <p className="text-[12px] text-gray-500 mb-5 -mt-2">대행사가 매장을 대신 등록했다면 이 코드를 받으셨을 거예요. 없으면 아래에서 사업자번호로 찾아주세요.</p>
            <label className="block text-[13px] font-medium mb-2 text-gray-900">사업자등록번호</label>
            <div className="flex gap-2">
              <input
                value={bno} onChange={(e) => setBno(formatBizNo(e.target.value))}
                onKeyDown={(e) => { if (e.key === 'Enter') void lookup() }}
                inputMode="numeric" maxLength={12} placeholder="000-00-00000"
                className="flex-1 min-w-0 border border-gray-200 rounded-xl px-3 h-12 text-[15px] text-gray-900"
              />
              <button onClick={() => void lookup()} disabled={busy}
                className="shrink-0 whitespace-nowrap px-5 h-12 rounded-xl bg-brand text-white text-[15px] font-bold disabled:opacity-40">
                찾기
              </button>
            </div>

            {stores && stores.length === 0 && (
              <p className="mt-3 text-[13px] text-gray-600 leading-relaxed">
                이 번호로 등록된 매장이 없어요. 아직 유어딜에 없는 가게라면{' '}
                <button onClick={() => navigate('/store/new')} className="text-brand-text underline font-medium">
                  매장 등록
                </button>
                {' '}으로 바로 시작하실 수 있어요.
              </p>
            )}
            {stores && stores.length > 0 && (
              <ul className="mt-3 space-y-2">
                {stores.map((s) => (
                  <li key={s.seller_id}>
                    <button onClick={() => setPicked(s.seller_id)}
                      className="w-full text-left border border-gray-200 rounded-xl p-3 hover:bg-gray-50">
                      <p className="text-[15px] font-medium text-gray-900">
                        <StoreIcon className="w-4 h-4 inline mr-1 text-gray-400" />
                        {s.business_name || s.name || `매장 ${s.seller_id}`}
                      </p>
                      {s.address && <p className="text-[12px] text-gray-500 mt-1">{s.address}</p>}
                      <p className="text-[12px] mt-1">
                        {s.is_mine
                          ? <span className="text-green-700">이미 사장님 매장입니다</span>
                          : s.has_owner
                            ? <span className="text-gray-500">현재 다른 분이 소유자로 등록돼 있어요</span>
                            : <span className="text-gray-500">아직 소유자가 없는 매장이에요</span>}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* ── ② 신청 ─────────────────────────────────────── */}
        {picked && (
          <section className="bg-white rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[15px] font-medium text-gray-900">
                {pickedStore?.business_name || pickedStore?.name || `매장 #${picked}`}
              </p>
              <button onClick={() => { setPicked(null); setCertUrl(''); setServerTerms(null); setTermsAgreed(false) }} className="text-[12px] text-gray-500">
                다시 찾기
              </button>
            </div>

            {brokerTerms && <BrokerTermsConsent terms={brokerTerms} agreed={termsAgreed} onChange={setTermsAgreed} />}

            <BusinessCertUpload value={certUrl} onChange={setCertUrl} required />

            <div>
              <label className="block text-[13px] font-medium mb-2 text-gray-900">연락처 (선택)</label>
              <input value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} inputMode="tel" maxLength={13}
                placeholder="010-0000-0000"
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-[15px] text-gray-900" />
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-2 text-gray-900">남길 말 (선택)</label>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500}
                placeholder="예: 제가 이 가게 대표입니다. 대행사와 계약이 끝났어요."
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-[15px] text-gray-900" />
            </div>

            <button onClick={() => void submit()} disabled={busy || !certUrl || (!!brokerTerms && !termsAgreed)}
              className="w-full py-3 rounded-xl bg-brand hover:bg-brand-dark text-white text-[15px] font-bold disabled:opacity-40 transition">
              {busy ? '접수 중…' : '소유권 신청하기'}
            </button>
            <p className="text-[12px] text-gray-400 leading-relaxed">
              신청하면 유어딜이 등록증을 확인한 뒤 소유자로 등록해 드립니다. 사업자번호가 같다는 것만으로는
              바로 넘겨드릴 수 없어요 — 번호는 누구나 볼 수 있기 때문이에요.
            </p>
          </section>
        )}

        {/* ── ③ 내 신청 내역 ─────────────────────────────── */}
        {mine.length > 0 && (
          <section className="bg-white rounded-2xl p-5">
            <p className="text-[15px] font-medium text-gray-900 mb-2">내 신청 내역</p>
            <ul className="divide-y divide-gray-100">
              {mine.map((m) => (
                <li key={m.id} className="py-2">
                  <p className="text-[13px] text-gray-900">
                    {m.business_name || m.store_name || `매장 ${m.seller_id}`}
                    <span className="ml-2 text-[12px] text-gray-500">{STATUS_LABEL[m.status] || m.status}</span>
                  </p>
                  {m.decision_reason && <p className="text-[12px] text-gray-500 mt-1">{m.decision_reason}</p>}
                  <p className="text-[12px] text-gray-400 mt-1">
                    {m.created_at ? formatKSTDate(m.created_at) : ''}
                    {m.decided_at ? ` · 처리 ${formatKSTDate(m.decided_at)}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
          </div>
        </div>
      </main>
    </div>
  )
}
