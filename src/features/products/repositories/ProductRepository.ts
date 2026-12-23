/**
 * Product Repository
 * 데이터 접근 계층 - DB 쿼리만 담당
 */

import { publicCategorySql } from '../../../shared/life-closed'
import { productDetailColsHealed, withColumnPruning } from '@/shared/db/product-columns';
import type { Product, ProductFilter, ProductCreateInput, ProductUpdateInput } from '../types';
import { VOUCHER_CATEGORIES, VOUCHER_CATEGORY_SQL_IN } from '@/shared/constants/voucher-categories';
import { capRowGalleries } from '@/features/group-buy/api/card-gallery'
import { buildSearchClause } from './search-query'
import { demoSlugSql } from '@/shared/constants/demo-products'
import { activeSellerProductSql } from '@/shared/db/consumer-visible-product'
import { stayPermitOkSql } from '@/shared/stay-permit'
import { isAffiliateProgramEnabled, gateAffiliateRows } from '../../../worker/utils/affiliate-program';

/**
 * 🖼️ 목록 응답의 갤러리를 **커버 제외 3장**으로 자른다 (2026-08-27).
 *
 * `findAll` 은 반환 지점이 셋(본 쿼리 + 폴백 2개)이다. 한 곳만 자르면 폴백을 탄 요청에서
 * **원본 전량이 나간다** — 그리고 그건 조용하다(에러가 없다). 그래서 세 곳이 같은 함수를 지난다.
 *
 * ⚠️ 자르는 규칙은 홈 카드와 **같은 SSOT**(`CARD_GALLERY_MAX`)다. 여기서 숫자를 따로 쓰면
 *   같은 카드가 화면마다 다른 장수를 받는다.
 */
const capGalleries = capRowGalleries

/**
 * 🛡️ 2026-05-19: 한국어 검색 동의어 사전 — 사용자가 다양한 표현으로 검색해도 매칭.
 *
 *   사용 예: 사용자가 "기프티콘" 검색 → expandSynonyms("기프티콘") = ["교환권", "쿠폰", "상품권"]
 *   → FTS 쿼리에 OR 로 묶임 → 모든 변형 검색 가능.
 *
 *   유지 보수: 양방향 동의어 그룹으로 정의. 각 토큰이 같은 그룹의 다른 토큰들과 매칭됨.
 *   추가 시 그룹에 토큰만 추가하면 자동 양방향.
 */
const SYNONYM_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ['기프티콘', '교환권', '쿠폰', '상품권', '바우처', 'voucher', 'coupon', 'gift'],
  ['카페', '커피', 'coffee', 'cafe'],
  ['편의점', 'cu', 'gs25', '세븐일레븐', '이마트24', 'convenience'],
  ['치킨', 'chicken', 'bhc', 'bbq', '교촌', '굽네'],
  ['피자', 'pizza', '도미노', '피자헛'],
  ['배달', 'delivery', '배민', '쿠팡이츠', '요기요'],
  ['숙박', '호텔', '펜션', '게스트하우스', 'hotel', 'stay'],
  ['뷰티', '미용', '화장품', '코스메틱', 'beauty', 'cosmetic'],
  ['도서', '책', 'book', '교보문고', '예스24'],
  ['스타벅스', 'starbucks', '별다방'],
  ['이디야', 'ediya'],
  ['투썸', 'twosome'],
  ['김밥', '분식', '떡볶이', '라면'],
  ['삼겹살', '돼지고기', '소고기', '한우'],
  // 📝 2026-11-02 표기 흔들림 — 상품명에 둘 다 쓰인다(라이브: 서로 다른 상품 1건씩).
  ['돈가스', '돈까스', '돈카츠'],
  // 🐶 2026-12-22 라이브: '강아지' 0건인데 '애견' 4건. 같은 손님이 쓰는 다른 말이다('펫' 은 '카펫' 을 끌고 와 뺀다).
  ['강아지', '반려견', '애견', '반려동물', '애견동반'],
  ['닭도리탕', '닭볶음탕'],
  ['찜질방', '사우나'],
]

function expandSynonyms(token: string): string[] {
  const lower = token.toLowerCase()
  for (const group of SYNONYM_GROUPS) {
    if (group.some(s => s.toLowerCase() === lower)) {
      return group.filter(s => s.toLowerCase() !== lower)
    }
  }
  return []
}

/**
 * 🏭 2026-06-05 (근본수정 — 느린 로딩 + 정렬 무시의 진짜 원인):
 *   products.dominant_color 컬럼이 미적용된 DB 에서는 LIST_COLUMNS 에 dominant_color 가 있어
 *   **모든 findAll 쿼리가 'no such column' 으로 1차 실패 → 재시도** 했음. 즉 매 요청마다
 *   쿼리 2번 + SELECT * 페이로드 폭증 → "상품 불러오는게 늦다" + (옛 폴백의) 정렬 무시.
 *
 *   해결: 컬럼 존재 여부를 워커 수명 동안 1회만 탐지해 모듈 레벨 캐시. 최초 1요청만 재시도 비용을
 *   내고, 이후 모든 요청은 1차 쿼리에서 바로 성공 → 빠른 로딩 + 슬림 페이로드 + 정렬 보존.
 *   (group-buy-public.routes 의 _dominantColorCol 패턴과 동일.)
 *   null = 미탐지(컬럼 포함 시도), false = 없음(영구 제외), true = 있음.
 */
let _dominantColorCol: boolean | null = null
// 🏁 2026-06-22 (대표 — 유어샵 picker 적립률 표시): referral_commission_rate(migration 0271) 를 목록
//   응답에 포함(추가만). dominant_color 와 동일한 optional-column 가드 — 미적용 DB 면 영구 제외(재시도 0).
let _referralCommissionCol: boolean | null = null

export class ProductRepository {
  constructor(private db: D1Database) {}
  
  /**
   * 상품 ID로 조회
   */
  async findById(id: number): Promise<Product | null> {
    // 🛡️ 2026-06-10 (사용자 신고 — GET /api/products/:id 500): 교환권 상세와 동일 자가치유.
    //   프로덕션에 없는 컬럼이 명시 목록에 섞이면 'no such column' → 해당 컬럼 prune 후 재시도
    //   (모듈 캐시 — repair-schema 가 컬럼 생성하면 새 isolate 부터 전체 복귀).
    const result = await withColumnPruning(() => this.db.prepare(`
      SELECT ${productDetailColsHealed('products')} FROM products WHERE id = ? AND is_active = 1
    `).bind(id).first<Product>());

    return result || null;
  }
  
  /**
   * 필터 조건으로 상품 목록 조회
   * 🛡️ 2026-05-24 (loading P0): SELECT * → 명시 컬럼.
   *   목록 카드에 안 쓰이는 큰 TEXT 컬럼 제외 — long_description / detail_images /
   *   voucher_terms / restaurant_address / kakao_chat_link 등.
   *   페이로드 ~50% 감소 + D1 read 비용 ↓.
   *   상세 페이지는 findById (SELECT *) 그대로 유지.
   */
  async findAll(filter: ProductFilter, offset: number = 0, limit: number = 20): Promise<Product[]> {
    // 🛡️ 2026-04-22: suspended/inactive seller 상품 숨김 (검색/브라우즈 방어)
    // seller_id NULL (cafe24 등) 은 통과, seller is_active=0 이면 상품 숨김.
    // 목록 카드에 필요한 컬럼만 (BrowsePage/VouchersPage/HomePage 카드 렌더 검증).
    const baseCols = [
      'id', 'name', 'price', 'original_price', 'discount_rate', 'image_url',
      'category', 'brand_name', 'seller_id', 'stock', 'stock_quantity',
      'sold_count', 'view_count', 'avg_rating', 'review_count',
      'is_active', 'status', 'product_type', 'deal_only', 'created_at',
      'group_buy_target', 'group_buy_current', 'group_buy_deadline', 'group_buy_status',
      'restaurant_name', 'voucher_expiry',
      // 🖼️ 2026-08-27 (대표 — 유어샵 카드도 홈처럼 사진 넘기기): 카드 캐러셀용 갤러리.
      //   ⚠️ **원본 그대로 내보내지 않는다** — 아래 `capGalleries` 가 SSOT(`CARD_GALLERY_MAX`=3)로 자른다.
      //   실측(2026-08-27): 활성 상품 중 images 보유 356개 · 평균 282B · 최대 1,252B → 목록 영향 미미.
      'images',
    ];
    // dominant_color: 미적용 DB 면 제외(영구 캐시) → 매 요청 실패-재시도 제거.
    if (_dominantColorCol !== false) baseCols.push('dominant_color');
    // referral_commission_rate / referral_enabled: 동일 가드(미적용 DB 영구 제외). 유어샵 picker 적립률 배지용.
    //   ⚠️ 둘은 **같은 마이그레이션(0271)** 이 만든 짝이라 가드 하나로 충분하다 — 하나만 있는 DB 는 없다.
    //   referral_enabled 를 같이 보내는 이유: 적립이 **꺼진** 상품에 "쓰면 2%" 를 약속하면 안 되기 때문
    //   (2026-09-05 — 그전엔 rate 만 보내서 화면이 꺼짐 여부를 알 방법이 없었다).
    if (_referralCommissionCol !== false) baseCols.push('referral_commission_rate', 'referral_enabled');
    const LIST_COLUMNS = baseCols.join(', ');
    let query = `SELECT ${LIST_COLUMNS} FROM products WHERE is_active = 1
      AND NOT EXISTS (SELECT 1 FROM sellers s WHERE s.id = products.seller_id AND s.is_active = 0)
      AND NOT (COALESCE(is_supply_product, 0) = 1 AND COALESCE(supply_source_id, 0) = 0)
      AND NOT (COALESCE(category, '') = 'general' AND seller_id IS NULL)
      AND ${stayPermitOkSql('products')}`;
    // 🛡️ 2026-06-26 (대표 신고 — 도매상품이 유어딜 소비자 쇼핑에 누수): 도매몰(/api/wholesale/*) 전용
    //   카탈로그 마스터(is_supply_product=1 AND supply_source_id 없음)는 소비자 목록/쇼핑/검색에서 제외.
    //   도매몰은 별도 엔드포인트라 영향 0. 판매사 사입 재판매본(supply_source_id 있음)·일반 상품은 그대로 노출.
    // 🛡️ 2026-07-02 (대표 신고 — 동네딜 general 누수 후속): 셀러 없는 'general'(예전 동네딜 데모 시드
    //   드립백/한라봉 등 orphan) 은 이행/정산 주체가 없어 소비자 쇼핑에 떠선 안 됨 → 배제. 셀러 있는
    //   일반 상품은 그대로(seller_id IS NULL 한정). 데이터 정리(데모삭제)와 별개의 안전망.
    const params: any[] = [];

    if (filter.sellerId) {
      query += ` AND seller_id = ?`;
      params.push(filter.sellerId);
    }
    
    if (filter.brand) {
      query += ` AND brand_name = ?`;
      params.push(filter.brand);
    }

    if (filter.category) {
      query += ` AND category = ?`;
      params.push(filter.category);
    }
    
    if (filter.status) {
      query += ` AND status = ?`;
      params.push(filter.status);
    }
    
    if (filter.minPrice !== undefined) {
      query += ` AND price >= ?`;
      params.push(filter.minPrice);
    }
    
    if (filter.maxPrice !== undefined) {
      query += ` AND price <= ?`;
      params.push(filter.maxPrice);
    }
    
    if (filter.search) {
      // 🛡️ 2026-04-22: LIKE wildcard escape — %, _ 가 user input 에 있을 때 정확 매칭
      // 🔎 2026-07-20 (대표 — 검색 커버리지): 상품명/설명 외 매장명(restaurant_name)도 매칭 →
      //   "스타벅스 강남"·"○○식당" 처럼 매장으로 검색해도 그 매장의 이용권이 잡힘. restaurant_name 은
      //   selected 컬럼이라 자가치유 안전(없으면 base products 에 존재).
      const escaped = String(filter.search).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
      // 📍 2026-11-02: 매장 주소도 — 랭킹 검색(search-query.ts)이 죽어 여기로 내려와도 지역 검색이 산다.
      query += ` AND (name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR restaurant_name LIKE ? ESCAPE '\\' OR restaurant_address LIKE ? ESCAPE '\\')`;
      params.push(`%${escaped}%`, `%${escaped}%`, `%${escaped}%`, `%${escaped}%`);
    }

    if (filter.productType) {
      query += ` AND product_type = ?`;
      params.push(filter.productType);
    }

    // 🛡️ 2026-05-19: deal_only 기반 분리 (/browse 는 일반 상품, /vouchers 는 교환권만).
    if (filter.voucherOnly) {
      // 📍 2026-11-02: 검색 범위 '이용권만' — searchByText 와 같은 조건(폴백에서도 범위가 안 새게).
      query += ` AND COALESCE(deal_only, 0) = 0 AND category IN (${VOUCHER_CATEGORY_SQL_IN})`;
      query += ` AND ${publicCategorySql('category')}`; // 🚧 생활 닫힘(`life-closed.ts`)
    } else if (filter.dealOnly) {
      query += ` AND deal_only = 1`;
    } else if (filter.excludeDealOnly) {
      // 🛡️ 2026-05-31: /browse = 쇼핑 전용 — 공구상품 제외.
      //   공구 식별 = deal_only=1 OR voucher 카테고리. (group_buy_status 는 기본값 'active' 라
      //   모든 상품에 붙어 식별 지표 아님 — 제외 조건에 쓰면 전 상품이 사라짐. mig 0146 DEFAULT 'active'.)
      query += ` AND (deal_only IS NULL OR deal_only = 0)`;
      query += ` AND (category IS NULL OR category NOT IN (${VOUCHER_CATEGORIES.map(() => '?').join(',')}))`;
      params.push(...VOUCHER_CATEGORIES);
    }

    // 정렬: ranking은 "실시간 인기" 가중합 (최근 24h 판매 + 전체 판매 + 평점 + 최신성)
    // COALESCE로 null-safe; id DESC secondary로 pagination tie-break
    let orderBy = 'created_at DESC, id DESC';
    if (filter.sort === 'popular') {
      orderBy = 'COALESCE(sold_count, 0) DESC, COALESCE(view_count, 0) DESC, id DESC';
    } else if (filter.sort === 'price_low') {
      orderBy = 'price ASC, id DESC';
    } else if (filter.sort === 'price_high') {
      orderBy = 'price DESC, id DESC';
    } else if (filter.sort === 'discount') {
      // 🏭 2026-06-05 (사용자 신고 — '할인율순' 죽은 컨트롤): 서버 ORDER BY 추가.
      //   original_price 있으면 실제 할인율, 없으면 discount_rate 컬럼 fallback.
      orderBy = `CASE WHEN COALESCE(original_price,0) > price THEN (original_price - price) * 100.0 / original_price ELSE COALESCE(discount_rate, 0) END DESC, id DESC`;
    } else if (filter.sort === 'rating') {
      orderBy = 'COALESCE(avg_rating, 0) DESC, COALESCE(review_count, 0) DESC, id DESC';
    } else if (filter.sort === 'ranking') {
      // 실시간 랭킹: 판매량 * 3 + 조회수 * 0.1 + 평점 * 20 + 최신 가중(최근 7일 bonus)
      orderBy = `(
        COALESCE(sold_count, 0) * 3
        + COALESCE(view_count, 0) * 0.1
        + COALESCE(avg_rating, 0) * 20
        + CASE WHEN datetime(created_at) > datetime('now', '-7 days') THEN 50 ELSE 0 END
      ) DESC, id DESC`;
    }

    query += ` ORDER BY ${orderBy} LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    try {
      const result = await this.db.prepare(query).bind(...params).all<Product>();
      if (_dominantColorCol === null) _dominantColorCol = true; // 1차 성공 → 컬럼 존재 확정(이후 항상 포함)
      if (_referralCommissionCol === null) _referralCommissionCol = true;
      // 🛑 2026-09-06: 어필리에이트 프로그램이 꺼져 있으면 적립 신호를 눕힌다 — 유어샵 담기 화면이
      //   꺼진 프로그램의 "쓰면 N%" 를 약속하던 것(2026-09-05 단위 버그 수정이 드러낸 자리).
      //   메모(60s) 라 워밍된 isolate 에서 D1 읽기 0.
      const affiliateOn = await isAffiliateProgramEnabled(this.db);
      return capGalleries(gateAffiliateRows(result.results || [], affiliateOn));
    } catch (err) {
      // 🏭 2026-06-05 (근본수정 — 정렬 무시 + 느린 로딩):
      //   1) dominant_color 미적용 DB → 모듈 캐시(_dominantColorCol=false) 후 1회 재귀.
      //      이번 요청만 재시도하고 **이후 모든 요청은 1차 쿼리에서 성공** → 빠름 + 정렬/슬림 페이로드 보존.
      //   2) 그 외 표시 컬럼 누락 → SELECT 만 'SELECT *' 로 바꾸고 요청 ORDER BY(정렬)는 보존
      //      (옛 폴백처럼 ORDER BY 를 created_at 로 덮어쓰지 않음). 정렬 컬럼까지 없는 드문 경우만 최종 폴백.
      const errMsg = (err as Error).message || '';
      if (/no such column/i.test(errMsg)) {
        if (/dominant_color/i.test(errMsg) && _dominantColorCol !== false) {
          _dominantColorCol = false;
          return this.findAll(filter, offset, limit);
        }
        if (/referral_commission_rate|referral_enabled/i.test(errMsg) && _referralCommissionCol !== false) {
          _referralCommissionCol = false;
          return this.findAll(filter, offset, limit);
        }
        // 🛡️ 2026-06-10: SELECT * 는 products 컬럼 한도 초과(D1 too many columns)로 그 자체가 실패 →
        //   명시 코어 컬럼 폴백 (LIST_COLUMNS 의 누락 컬럼 회피 + 한도 안전).
        //   healed + withColumnPruning: 폴백 목록에도 미존재 컬럼 있으면 prune 후 재시도(자가치유).
        const buildFallback = () => query.replace(/SELECT[\s\S]*?FROM products/, `SELECT ${productDetailColsHealed('products')} FROM products`);
        try {
          const r = await withColumnPruning(() => this.db.prepare(buildFallback()).bind(...params).all<Product>());
          return capGalleries(r.results || []);
        } catch {
          const safeQuery = buildFallback().replace(/ORDER BY[\s\S]*?LIMIT/, 'ORDER BY created_at DESC, id DESC LIMIT');
          const fallback = await this.db.prepare(safeQuery).bind(...params).all<Product>();
          return capGalleries(fallback.results || []);
        }
      }
      throw err;
    }
  }
  
  /**
   * 전체 개수 조회 (페이지네이션용)
   */
  async count(filter: ProductFilter): Promise<number> {
    let query = `SELECT COUNT(*) as count FROM products WHERE is_active = 1
      AND NOT EXISTS (SELECT 1 FROM sellers s WHERE s.id = products.seller_id AND s.is_active = 0)
      AND NOT (COALESCE(is_supply_product, 0) = 1 AND COALESCE(supply_source_id, 0) = 0)
      AND NOT (COALESCE(category, '') = 'general' AND seller_id IS NULL)
      AND ${stayPermitOkSql('products')}`;
    const params: any[] = [];

    if (filter.sellerId) {
      query += ` AND seller_id = ?`;
      params.push(filter.sellerId);
    }
    
    if (filter.brand) {
      query += ` AND brand_name = ?`;
      params.push(filter.brand);
    }

    if (filter.category) {
      query += ` AND category = ?`;
      params.push(filter.category);
    }
    
    if (filter.status) {
      query += ` AND status = ?`;
      params.push(filter.status);
    }
    
    if (filter.search) {
      // 🛡️ 2026-04-22: LIKE wildcard escape — %, _ 가 user input 에 있을 때 정확 매칭
      // 🔎 2026-07-20 (대표 — 검색 커버리지): 상품명/설명 외 매장명(restaurant_name)도 매칭 →
      //   "스타벅스 강남"·"○○식당" 처럼 매장으로 검색해도 그 매장의 이용권이 잡힘. restaurant_name 은
      //   selected 컬럼이라 자가치유 안전(없으면 base products 에 존재).
      const escaped = String(filter.search).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
      // 📍 2026-11-02: 매장 주소도 — 랭킹 검색(search-query.ts)이 죽어 여기로 내려와도 지역 검색이 산다.
      query += ` AND (name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR restaurant_name LIKE ? ESCAPE '\\' OR restaurant_address LIKE ? ESCAPE '\\')`;
      params.push(`%${escaped}%`, `%${escaped}%`, `%${escaped}%`, `%${escaped}%`);
    }

    if (filter.productType) {
      query += ` AND product_type = ?`;
      params.push(filter.productType);
    }

    // 🛡️ 2026-05-19: count 함수도 deal_only 필터 동일 적용.
    if (filter.dealOnly) {
      query += ` AND deal_only = 1`;
    } else if (filter.excludeDealOnly) {
      // 🛡️ 2026-05-31: /browse = 쇼핑 전용 — 공구상품 제외.
      //   공구 식별 = deal_only=1 OR voucher 카테고리. (group_buy_status 는 기본값 'active' 라
      //   모든 상품에 붙어 식별 지표 아님 — 제외 조건에 쓰면 전 상품이 사라짐. mig 0146 DEFAULT 'active'.)
      query += ` AND (deal_only IS NULL OR deal_only = 0)`;
      query += ` AND (category IS NULL OR category NOT IN (${VOUCHER_CATEGORIES.map(() => '?').join(',')}))`;
      params.push(...VOUCHER_CATEGORIES);
    }

    const result = await this.db.prepare(query).bind(...params).first<{ count: number }>();
    return result?.count || 0;
  }
  
  /**
   * 상품 생성
   */
  async create(data: ProductCreateInput): Promise<Product> {
    const imagesJson = data.images ? JSON.stringify(data.images) : null;
    
    const result = await this.db.prepare(`
      INSERT INTO products (
        seller_id, name, description, price, stock,
        category, images, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))
    `).bind(
      data.seller_id,
      data.name,
      data.description || null,
      data.price,
      data.stock_quantity ?? data.stock,
      data.category || null,
      imagesJson
    ).run();
    
    const productId = result.meta.last_row_id as number;
    const product = await this.findById(productId);
    
    if (!product) {
      throw new Error('Failed to create product');
    }
    
    return product;
  }
  
  /**
   * 상품 업데이트
   */
  async update(id: number, data: ProductUpdateInput): Promise<Product> {
    const updates: string[] = [];
    const params: any[] = [];
    
    if (data.name !== undefined) {
      updates.push('name = ?');
      params.push(data.name);
    }
    
    if (data.description !== undefined) {
      updates.push('description = ?');
      params.push(data.description);
    }
    
    if (data.price !== undefined) {
      updates.push('price = ?');
      params.push(data.price);
    }
    
    if (data.stock_quantity !== undefined || data.stock !== undefined) {
      updates.push('stock = ?');
      params.push(data.stock_quantity ?? data.stock);
    }
    
    if (data.category !== undefined) {
      updates.push('category = ?');
      params.push(data.category);
    }
    
    if (data.images !== undefined) {
      updates.push('images = ?');
      params.push(JSON.stringify(data.images));
    }
    
    if (data.status !== undefined) {
      updates.push('status = ?');
      params.push(data.status);
    }
    
    if (updates.length === 0) {
      throw new Error('No fields to update');
    }
    
    updates.push('updated_at = datetime(\'now\')');
    params.push(id);
    
    await this.db.prepare(`
      UPDATE products SET ${updates.join(', ')} WHERE id = ?
    `).bind(...params).run();
    
    const product = await this.findById(id);
    
    if (!product) {
      throw new Error('Product not found after update');
    }
    
    return product;
  }
  
  /**
   * 상품 삭제 (소프트 삭제)
   */
  async delete(id: number): Promise<void> {
    await this.db.prepare(`
      UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?
    `).bind(id).run();
  }
  
  /**
   * Full-Text Search (FTS5) - 고성능 검색
   */
  /** 🔦 직전 searchByText 가 정상(`ranked`)이었나 옛 검색으로 내려갔나(`fallback`). */
  lastSearchMode: 'ranked' | 'fallback' | undefined = undefined

  async searchByText(
    query: string,
    filter: Omit<ProductFilter, 'search'>,
    offset: number = 0,
    limit: number = 20
  ): Promise<Product[]> {
    // 🔎 2026-09-03 (대표 — "키워드 단어만 검색해도 되어야 하는데"): FTS 를 1급에서 내리고
    //   **부분매칭 + SQL 랭킹**으로 간다. 왜 그게 이 규모에서 이상적인지는 `search-query.ts` 머리말 참조
    //   (요약: 라이브 FTS 는 porter 토크나이저라 단어 *안쪽*을 못 잡고, trigram 으로 바꾸면 2글자
    //    검색어가 통째로 죽으며, FTS 인덱스엔 **매장명이 아예 없다**).
    const { where, rank, whereParams, rankParams, strong, strongParams } = buildSearchClause(query, expandSynonyms, 'p')
    if (!where) return []

    const params: any[] = []
    let sql = `
      SELECT ${productDetailColsHealed('p')}, (${rank}) AS _rank
      FROM products p
      WHERE ${where}
      AND p.is_active = 1
      AND ${activeSellerProductSql('p')}
      AND ${stayPermitOkSql('p')}
      AND NOT (COALESCE(p.is_supply_product, 0) = 1 AND COALESCE(p.supply_source_id, 0) = 0)
      AND NOT (COALESCE(p.category, '') = 'general' AND p.seller_id IS NULL)
    `;
    // 🔴 바인딩은 **SQL 텍스트 등장 순서**다 — 랭킹 식이 SELECT 에 있으니 `rank` 값이 먼저,
    //   그다음이 WHERE 값이다. (2026-09-30: 반대로 넣고 있었다. 개수가 맞아 예외가 안 나고
    //   값이 전부 LIKE 패턴이라 **틀린 결과가 조용히** 나왔다 — search-query.ts 머리말 참조.)
    params.push(...rankParams, ...whereParams)

    // 추가 필터 — 기존 계약 그대로 승계.
    if (filter.sellerId) { sql += ` AND p.seller_id = ?`; params.push(filter.sellerId) }
    if (filter.category) { sql += ` AND p.category = ?`; params.push(filter.category) }
    if (filter.status) { sql += ` AND p.status = ?`; params.push(filter.status) }
    if (filter.minPrice !== undefined) { sql += ` AND p.price >= ?`; params.push(filter.minPrice) }
    if (filter.maxPrice !== undefined) { sql += ` AND p.price <= ?`; params.push(filter.maxPrice) }
    // 📍 2026-11-02: 검색 범위를 서버가 거른다 — 이용권만 / 교환권만. (값은 상수 목록이라 사용자 입력 아님)
    if (filter.voucherOnly) sql += ` AND ${publicCategorySql('p.category')}` // 🚧 생활 닫힘(`life-closed.ts`)
    if (filter.voucherOnly) sql += ` AND COALESCE(p.deal_only, 0) = 0 AND p.category IN (${VOUCHER_CATEGORY_SQL_IN})`
    else if (filter.dealOnly) sql += ` AND p.deal_only = 1`

    // 동점은 많이 팔린 것 → 평점 → 최신 순. `_rank` 는 위 SELECT 의 별칭이라 재계산 없음.
    // 🔴 평점 컬럼은 `avg_rating` 이다 — `rating` 은 products 에 **없다**(라이브 100컬럼 실측).
    //   2026-09-03~09-30 동안 이 한 글자 때문에 랭킹 쿼리가 **매 검색마다** 'no such column' 으로
    //   죽고 아래 catch 가 findAll(통짜 문자열 LIKE)로 조용히 내려갔다 — 부분매칭·토큰 AND·동의어·
    //   랭킹·매장명까지 2026-09-03 재작성 전체가 라이브에서 한 번도 돈 적이 없다.
    // 🏪 2026-12-22 (대표 "데모는 항상 후순위"): 지금 살 수 있는 입점 매장이 먼저, 견본은 그 뒤. 지도·숙소 목록과 같은 규칙.
    //   종전엔 동네 이름으로 찾으면 입점 매장이 견본 뒤로 밀렸다(전주 5번째 · 숙소 21개 중 21번째).
    // 🎯 같은 날 고침: 설명 글에만 걸린 상품은 입점이어도 맨 뒤다('커피' 1등이 커피머신 있는 독채 숙소였다).
    sql += ` ORDER BY (CASE WHEN NOT ${strong} THEN 2 WHEN ${demoSlugSql('p')} THEN 1 ELSE 0 END), _rank DESC, COALESCE(p.sold_count,0) DESC, COALESCE(p.avg_rating,0) DESC, p.id DESC LIMIT ? OFFSET ?`
    params.push(...strongParams, limit, offset)

    try {
      const result = await this.db.prepare(sql).bind(...params).all<Product>();
      this.lastSearchMode = 'ranked'
      // 🖼️ 2026-08-27: 검색 결과도 카드로 그려지니 갤러리를 같은 규칙으로 자른다(페이로드 축소).
      return capGalleries(result.results || []);
    } catch (error) {
      // 컬럼 자가치유(productDetailColsHealed)로도 못 살린 환경 — 최소 조건 검색으로 폴백.
      // 🔦 2026-11-02: 내려간 사실을 응답에 싣는다(lastSearchMode → searchMode → `search_mode`).
      //   경고 한 줄만 남기면 아무도 안 본다 — 2026-09 에 4주를 그렇게 보냈다.
      this.lastSearchMode = 'fallback'
      console.error('[ProductRepository] ranked search failed, falling back to findAll:', error);
      return this.findAll({ ...filter, search: query }, offset, limit);
    }
  }
  
  /**
   * 검색 통계 기록
   */
  async logSearch(userId: number | null, searchQuery: string, resultsCount: number): Promise<void> {
    // 🛡️ 2026-05-19: search_logs + popular_searches 동시 갱신.
    //   migration 0273 으로 두 테이블 정식화. UPSERT 패턴으로 search_count 누적.
    const q = searchQuery.trim()
    if (!q || q.length < 1 || q.length > 200) return  // 비정상 입력 차단
    // 🩸 2026-11-02: 컬럼 이름이 라이브와 달랐다 — 라이브 search_logs 는 `query`·`result_count`
    //   (pragma_table_info 실측)인데 여기는 `search_query`·`results_count` 로 써서 **매번 실패**했고
    //   아래 catch 가 경고만 찍고 삼켰다. 그래서 테이블이 **0행**이다 — 무엇을 찾다 0건이 났는지
    //   한 번도 기록된 적이 없다(지역 검색 구멍을 손님 기록이 아니라 대표 신고로 알게 된 이유).
    try {
      await this.db.prepare(`
        INSERT INTO search_logs (user_id, query, result_count, created_at)
        VALUES (?, ?, ?, datetime('now'))
      `).bind(userId, q, resultsCount).run();
    } catch (error) {
      // 테이블 미존재 환경 graceful (migration 0273 미적용).
      if (typeof console !== 'undefined') console.warn('[ProductRepository] search_logs insert failed:', error);
    }
    // 결과 0건 인 검색은 popular 에 올리지 않음 (오타/노이즈 누적 방지).
    if (resultsCount > 0) {
      try {
        await this.db.prepare(`
          INSERT INTO popular_searches (keyword, search_count, last_searched_at)
          VALUES (?, 1, datetime('now'))
          ON CONFLICT(keyword) DO UPDATE SET
            search_count = search_count + 1,
            last_searched_at = datetime('now')
        `).bind(q).run();
      } catch (error) {
        if (typeof console !== 'undefined') console.warn('[ProductRepository] popular_searches upsert failed:', error);
      }
    }
  }
  
  /**
   * 인기 검색어 조회
   */
  async getPopularSearches(limit: number = 10, days: number = 7): Promise<Array<{ query: string; count: number }>> {
    try {
      const result = await this.db.prepare(`
        SELECT 
          query,
          COUNT(*) as count
        FROM search_logs
        WHERE created_at > datetime('now', '-' || ? || ' days')
        GROUP BY query
        ORDER BY count DESC
        LIMIT ?
      `).bind(days, limit).all<{ query: string; count: number }>();
      
      return result.results || [];
    } catch (error) {
      console.error('[ProductRepository] Failed to get popular searches:', error);
      return [];
    }
  }
}
