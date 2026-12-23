# `/introduce` 서버 첫 화면 (2026-12-23) [LOADING_ADDITIVE]

라이브(폰 4G · CPU 4배 3회) 첫 글자 1.6~2.0초. 새 디자인으로 바꾼 뒤에도 같았다(1.7~2.7초, 푸시 검사와 겹쳐 잰 값).
`/about` 등 안내 화면이 쓰던 `landing-first-screen` 에 이 경로를 더했다. 이 화면은 제목이 움직이며 나타나지 않아
제목·문장·버튼까지 서버가 그린다. 글과 모양은 `shared/landing-photo.ts` 의 `INTRO_HERO` 하나를 같이 읽는다.
로컬 대조: 폰·PC 다섯 요소 좌표 일치, 밀림 0. 배포 뒤 `measure-live-vitals /introduce` 로 판정한다.
