# 사업자 정보 · 상품 등록 단순하게 (2026-12-23)

시안·이유: `docs/design/plain-forms-2026-12-23.md`

## 한 일
- `BusinessInfoForm` 을 필수 칸 여섯과 접힌 칸 넷으로. 주소는 칸 하나(우편번호 값은 그대로 저장된다). 버튼 '저장'.
- `SellerProductNewPage` 를 사진·이름·가격·재고·카테고리로. 옵션·상세 설명·상품 유형·엑셀은 `owner-kit/Fold`.
- `ProductOptionForm` 의 팁 상자 제거(어드민 상품 창도 같은 부품이라 같이 짧아진다).

## 이번에 틀렸던 판단
`/seller/store-info` 를 '빈 화면'으로 의심했는데 실제로는 없는 주소였다(코드 어디서도 그리로 보내지 않는다).

## 이어받는 세션의 첫 액션
라이브 `/seller/business-info` 와 `/seller/products/new` 를 점검 계정으로 열어 저장까지 되는지 본다(점검 계정만).
