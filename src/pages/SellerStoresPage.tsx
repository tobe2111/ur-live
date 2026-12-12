/**
 * 🏪 매장 관리 — 매장 추가(카카오맵 지도 검색 — 공용 StoreRegisterModal)·삭제·위임·채널 (2026-08-20 대표 확정)
 *   설계 SSOT: docs/design/seller-dashboard-v2.md
 *
 * "매장 사전 등록이 아니라 그냥 매장 등록. 카카오맵으로 검색해서 나오게. 매장 관리 페이지에는
 *  매장 추가·삭제·위임 기능. 실제 사업주 확인은 국세청 사업자번호 조회."
 *
 * 수수료(최종): 직접(내 가게) = 유어딜 10% · 중개(관리 대행) = 유어딜 5% — 등록 시 선택.
 */
import { useEffect, useState, useCallback, lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import SellerLayout from '@/components/SellerLayout'
import SEO from '@/components/SEO'
import api from '@/lib/api'
import { Store, Plus, Loader2, Trash2, Users, KeyRound, Copy, Tag } from 'lucide-react'
import { toast } from '@/hooks/useToast'
import StoreRegisterModal from '@/components/seller/StoreRegisterModal'
import SellerWithdrawSection from '@/components/seller/SellerWithdrawSection'
import ReviewBonusCard from '@/components/seller/ReviewBonusCard'
import { alertDialog, confirmDialog, promptDialog } from '@/components/ui/confirm-dialog'
// 🏬 2026-10-17 프랜차이즈 — 지점 여러 곳 한 번에 등록 · 브랜드로 묶기(눌렀을 때 받는다)
const BranchBulkRegisterSheet = lazy(() => import('./seller-stores/BranchBulkRegisterSheet'))
const BrandManageSheet = lazy(() => import('./seller-stores/BrandManageSheet'))

interface OperableStore {
  seller_id: number; role: 'owner' | 'operator'; source: 'link' | 'grant'
  business_name: string | null; name: string | null; status: string | null; username: string | null
  /** 🔑 2026-09-19 — 내가 운영자이고 아직 주인이 없는 매장의 사장님 승계 코드(서버가 `/my-stores` 에 실어 준다). */
  has_owner?: boolean; owner_claim_code?: string | null
}

async function copyText(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast.success(`${what}를 복사했어요`) } catch { toast.error('복사에 실패했어요') }
}

export default function SellerStoresPage() {
  const [stores, setStores] = useState<OperableStore[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [bulk, setBulk] = useState(false)
  const [brandOpen, setBrandOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const r = await api.get('/api/seller/my-stores')
      if (!r.data?.success) throw new Error(r.data?.error)
      setStores(r.data.data || [])
    } catch (e: any) {
      setError(e?.response?.data?.error || '매장 목록을 불러오지 못했습니다')
    } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])

  async function closeStore(s: OperableStore) {
    const label = s.business_name || s.name || `매장 #${s.seller_id}`
    const isOwner = s.role === 'owner'
    // 🚪 2026-12-12 (가입 이탈 — 12-02 새벽 새 사장님이 등록·첫 이용권 뒤 52분 만에 직접 닫음, 관리자 조치 없음):
    //   승인 대기 매장은 "안 보이니 잘못 됐나" 로 닫기 쉽다. 닫기 전에 그게 정상 대기이고 고칠 곳이 있다는 걸 먼저 말한다.
    //   알림 문구는 실제 동작과 같다 — 승인 시 `notifyStoreOperatorsApproved` 가 운영자 전원에게 알림을 보낸다.
    const pendingNote = isOwner && s.status === 'pending'
      ? `지금은 승인을 기다리는 중이라 손님에게 아직 안 보여요. 잘못된 게 아니에요 — 보통 하루 안에 확인하고, 승인되면 알림으로 알려 드려요.\n정보가 틀렸다면 닫지 말고 [정보]에서 고칠 수 있어요.\n\n`
      : ''
    // 🚪 2026-12-12 (대표 "모두 해줘" — 닫을 때 이유 묻기): 소유자만 이유를 **선택으로** 받는다(빈칸이어도 닫힌다).
    //   이유는 서버가 `seller_meta.close_reason` 에 남기고 어드민 종(`store_closed`)에 한 줄로 올린다.
    let reason = ''
    if (isOwner) {
      const r = await promptDialog({ message: `${pendingNote}${label} 매장을 삭제(영업 종료)할까요?\n\n판매 노출이 중단됩니다. 주문·정산 이력은 보존됩니다.\n\n닫는 이유를 적어 주시면 더 나은 유어딜을 만드는 데 쓸게요. (선택)`,
        danger: true, prompt: { placeholder: '예: 승인이 늦어서, 수수료가 부담돼서, 잘못 등록해서' },
        ...(pendingNote ? { confirmText: '그래도 닫기', cancelText: '그대로 두기' } : {}) })
      if (r === null) return
      reason = r.trim()
    } else if (!(await confirmDialog({ message: `${label} 매장을 내 목록에서 뺄까요? (매장 자체는 유지됩니다)`, danger: true }))) return
    try {
      const r = await api.post(`/api/seller/stores/${s.seller_id}/close`, reason ? { reason } : {})
      if (!r.data?.success) throw new Error(r.data?.error)
      await load()
    } catch (e: any) { void alertDialog(e?.response?.data?.error || '처리에 실패했습니다') }
  }

  return (
    <SellerLayout title="매장 관리">
      <SEO title="매장 관리 - 유어딜 셀러" description="매장 추가·삭제·위임" noindex />
      <div className="mx-auto max-w-5xl space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs text-gray-600">내 가게든, 관리를 맡은 가게든 — 여기서 추가하고 전환해서 운영해요.</p>
          <button onClick={() => setAdding(true)}
            className="ur-btn ur-btn-md ur-btn-primary flex items-center gap-1.5 transition">
            <Plus className="w-4 h-4" /> 매장 등록
          </button>
        </div>
        {/* 🏬 2026-10-17 프랜차이즈 편의 — 지점이 여럿인 본사·점주. 규칙은 그대로(지점 단위, 그 지점 주인이 정한다). */}
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setBulk(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-[13px] font-semibold text-gray-700 hover:bg-gray-50">
            <Store className="w-4 h-4" /> 지점 여러 곳 한 번에 등록
          </button>
          {stores.length > 1 && (
            <button onClick={() => setBrandOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-[13px] font-semibold text-gray-700 hover:bg-gray-50">
              <Tag className="w-4 h-4" /> 브랜드로 묶기
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-xl bg-white border border-rule p-3 text-sm text-tone-bad">
            {error} <button onClick={load} className="underline font-semibold ml-1">다시 시도</button>
          </div>
        )}

        <div className="rounded-[var(--dash-radius,16px)] bg-white border border-gray-200 overflow-hidden">
          {loading ? (
            <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div>
          ) : stores.length === 0 ? (
            <div className="p-8 text-center">
              <Store className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="text-sm text-gray-500">아직 매장이 없어요. 카카오맵에서 내 가게를 찾아 등록해 보세요.</p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {stores.map(s => (
                <li key={s.seller_id} className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
                    <Store className="w-[18px] h-[18px] text-gray-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-gray-900 truncate">
                      {s.business_name || s.name || `매장 #${s.seller_id}`}
                      {s.role === 'owner'
                        ? <span className="ml-1.5 text-[10px] font-bold text-tone-ok bg-tone-ok-bg px-1.5 py-0.5 rounded">소유</span>
                        : <span className="ml-1.5 text-[10px] font-bold text-tone-warn bg-tone-warn-bg px-1.5 py-0.5 rounded">위임</span>}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {s.status === 'approved' || s.status === 'active' ? '운영 중' : s.status === 'pending' ? '승인 대기 (사업자 확인 중) · 보통 하루 안에 확인하고 알림으로 알려 드려요' : s.status}
                    </p>
                  </div>
                  {/* 🏪 2026-09-16 (대표 — "업체 정보 입력하는 페이지는 하나로 통일"): 모달 → 한 페이지.
                      모달은 좁아서 소개·사진·SNS 를 담을 수 없었고, 그래서 그것들이 다른 화면으로 흩어져 있었다. */}
                  <Link to={`/seller/store?id=${s.seller_id}`}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 text-[11px] font-semibold hover:bg-gray-50">
                    정보
                  </Link>
                  {s.role === 'owner' && (
                    <Link to="/seller/operators" className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 text-[11px] font-semibold hover:bg-gray-50">
                      <Users className="w-3.5 h-3.5" /> 위임
                    </Link>
                  )}
                  <button onClick={() => closeStore(s)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-500 text-[11px] font-semibold hover:bg-gray-50">
                    <Trash2 className="w-3.5 h-3.5" /> {s.role === 'owner' ? '삭제' : '목록에서 빼기'}
                  </button>
                </div>
                {/* 🔑 2026-09-19 (대표 확정 플로우 3번): 사장님 승계 코드 — 대행사가 사장님께 주고, 사장님이 `/store/find` 에서 넣는다.
                    주인이 생기면 서버가 코드를 더 안 내려주므로 이 줄은 저절로 사라진다. */}
                {s.role === 'operator' && s.has_owner === false && s.owner_claim_code && (
                  <div className="mt-2 ml-12 flex flex-wrap items-center gap-2 rounded-lg bg-gray-50 border border-gray-200 px-3 py-2">
                    <KeyRound className="w-3.5 h-3.5 text-gray-500" />
                    <span className="text-[11px] text-gray-600">사장님께 드릴 코드</span>
                    <span className="font-mono text-[13px] font-bold tracking-wider text-gray-900">{s.owner_claim_code}</span>
                    <button onClick={() => copyText(s.owner_claim_code!, '코드')} className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-gray-200 bg-white text-[11px] font-semibold text-gray-700 hover:bg-gray-50"><Copy className="w-3 h-3" /> 코드</button>
                    <button onClick={() => copyText(`https://urdeal.kr/store/find?code=${s.owner_claim_code!.replace('-', '')}`, '링크')} className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-gray-200 bg-white text-[11px] font-semibold text-gray-700 hover:bg-gray-50"><Copy className="w-3 h-3" /> 링크</button>
                    <span className="basis-full text-[11px] text-gray-500">사장님이 가입하며 이 코드를 넣으면 소유권 신청이 됩니다(사업자등록증 확인 뒤 승인). 그 전엔 정산 계좌를 넣을 사람이 없어 정산이 보류돼요.</span>
                  </div>
                )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="text-[11px] text-gray-400 leading-relaxed">
          {/* 🚫 2026-08-26 (대표): 채널별 수수료율 표기 제거 — 선택지 옆의 가격표는 '싼 쪽 고르기'를
              유도한다(채널은 사실이지 요금제가 아니다). 실제 수수료는 이용권 등록의 실수령가 카드가 건별로 보여 준다. */}
          매장을 전환하려면 상단의 매장 이름을 누르세요.
        </p>

        {/* 🧾 2026-08-31 (대표 "후기 보너스는 매장 사장님이 설정… 셀러 대시보드에서"):
            지금 전환된 매장 기준이다 — 매장을 바꾸면 그 매장 값이 뜬다. */}
        <ReviewBonusCard />

        {/* 🚪 2026-08-26 (대표 "셀러도 탈퇴를 할 수 있어야"): 소비자 탈퇴의 셀러판 — 조용한 자리에. */}
        <SellerWithdrawSection />
      </div>

      {adding && <StoreRegisterModal onClose={() => setAdding(false)} onDone={() => { setAdding(false); load() }} />}
      <Suspense fallback={null}>
        {bulk && <BranchBulkRegisterSheet onClose={() => setBulk(false)} onDone={load} />}
        {brandOpen && <BrandManageSheet stores={stores.map(s => ({ seller_id: s.seller_id, name: s.business_name || s.name || `매장 #${s.seller_id}` }))} onClose={() => setBrandOpen(false)} />}
      </Suspense>
    </SellerLayout>
  )
}
