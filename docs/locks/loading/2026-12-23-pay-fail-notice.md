# 결제 실패 안내 줄 (2026-12-23) [LOADING_ADDITIVE]

대표 "응 모두 고쳐서 배포해줘". `GroupBuyDetailPage` 의 `?fail=1` 토스트를 결제 버튼 위 안내 줄로 바꿨다.
첫 화면 시드·지연 로딩은 그대로다. 안내의 속(`PayFailNoticeBody`)은 실패했을 때만 받는다. 처음에 정적으로 실었더니
장바구니 +1.9KB · 블로그 +1.6KB 로 예산을 넘었다.
