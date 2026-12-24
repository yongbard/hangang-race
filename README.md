# hangang_race_261224 (한강 레이스)

## JIRA
없음 (취미)

## 목적
실제 지도로 만든 동네를 달리는 3D 레이싱. 폰과 PC 브라우저에서 돈다.

## 현재 상태
첫 판 완성, 거리 모습과 움직임을 고친 둘째 판, 빛 효과를 넣은 셋째 판, 차 뒷모습·물보라·노을 안개를 넣은 넷째 판 (2026-12-24). 코스 2개, 상대 차 5대, 드리프트·부스터, 코스별 최고 기록(기기에 저장).
- 배포: https://yongbard.github.io/hangang-race/ (레포 yongbard/hangang-race, main push → Actions 가 시험·빌드·배포)
- 남음: 실제 폰에서 프레임과 조작 확인

코스
1. 김포: 한강센트럴자이 단지 안 도로 → 태장로 → 김포한강2로23번길(라베니체 옆) → 김포한강2로 → 김포한강4로 → 장기역. 2.9km, 비 갠 노을
2. 여의도: 여의대로(파크원 앞) → 여의동로 → 여의대방로 → 국제금융로(IFC 와 파크원 사이). 2.8km 두 바퀴, 비 온 밤

## 데이터
- OpenStreetMap (ODbL, 화면에 출처 표시): 건물 외곽선·높이·층수·동 번호, 도로, 물, 공원, 역 출입구. 2026-12-24 에 받음
- 땅 높이: AWS Terrain Tiles (terrarium, z14). 김포만 쓴다. 건물·나무 높이가 섞여 있어 낮은 값을 골라 부드럽게 한다
- Poly Haven (CC0): 하늘 2개, 바닥 재질 5개(아스팔트, 보도블록, 벽돌 보도, 마른 풀, 낙엽), 나무 모형 2개(소나무, 활엽수), 덤불 1개
- 건물 외벽 그림 8장과 나무 그림은 Blender 로 직접 구웠다. 김포 거리 모습은 카카오맵 로드뷰(2025년 12월)를 눈으로 보고 맞췄고, 사진은 게임에 넣지 않았다
- 원본은 data/raw (git 에 안 넣음), 변환한 맵은 src/public/maps

실제와 다른 점
- 길 폭은 경주용으로 13m, 16m 로 맞췄다. 차는 연석에서 멈추고, 옆길로는 나갈 수 없다. 중앙분리대, 지하차도, 고가는 없다
- 건물 겉모습(창문, 색, 상가 간판)과 가로수·난간·산울타리 자리은 종류별로 만들어 붙인 것이다. 외곽선과 위치는 실제다
- 높이 정보가 없는 건물(김포의 주택·상가 대부분)은 종류와 넓이로 어림했다
- 파크원 빨간 기둥, 더현대 지붕 기둥, IFC, 국회의사당 돔은 따로 모양을 넣었다

## 모델(출처)
차: Car Concept, © 2024 Darmstadt Graphics Group GmbH (Eric Chadwick), CC BY 4.0. 삼각형을 줄이고 색을 바꿈. 글꼴: Black Han Sans (SIL OFL)

## 폴더 구조
```
hangang_race_261224/
├── README.md, HISTORY.md, package.json, vite.config.ts, tsconfig.json
├── .github/workflows/pages.yml   main push → 시험·빌드 → GitHub Pages
├── src/                          Vite 루트
│   ├── index.html, style.css     화면
│   ├── main.ts                   카메라, 입력, 화면 표시, 화질 자동 조절
│   ├── core.ts, core.test.ts     코스·차 움직임·상대 차·순위와 시험
│   ├── world.ts                  땅·둘레 길·건물 배치·표지판·랜드마크
│   ├── street.ts                 코스 길가: 아스팔트, 연석, 보도, 산울타리, 난간, 길바닥 글자, 나무
│   ├── fx.ts                     화면 효과: 젖은 길 반사, 차에 비치는 둘레(PC), 노을 안개, 물보라, 햇살, 속도감, 부스터 불꽃, 날리는 잎
│   ├── build.ts                  건물 세우기, 외벽 셰이더, 간판 글자
│   ├── car.ts, sound.ts          차 모델, 합성 소리
│   ├── public/                   배포되는 에셋과 맵
│   └── tools/                    bake-map(지도 변환), fetch-assets·fetch-trees·optimize-assets(에셋), blend/(Blender 로 외벽·나무 굽기), preview(지도 그림), shot(지점 캡처), play(끝까지 자동 주행), control(조작 확인)
├── data/                         원본, 캡처 (git 에 안 넣음)
└── conversations/                대화 기록 (git 에 안 넣음)
```

## 실행
게임: npm run dev (http://localhost:5190), 시험: npm test, 형 검사: npm run typecheck, 빌드: npm run build
맵 다시 만들기: node src/tools/bake-map.mjs (코스는 파일 위쪽 MAPS 의 via 좌표)
에셋 다시 만들기: fetch-assets.mjs, fetch-trees.mjs → Blender 5.3 으로 blend/facade.py, blend/trees.py(실행 줄은 파일 위쪽) → optimize-assets.mjs
화면 확인(개발 서버를 켠 뒤): node src/tools/play.mjs gimpo 1280 720, node src/tools/control.mjs phone, node src/tools/shot.mjs yeouido 60/2600
주소 옵션: ?q=0·1·2 화질 고정(폰은 1 에서 시작), ?map=yeouido 여의도 먼저, ?auto=1 자동 운전(숫자는 빠르기)

## 경로
로컬: C:\Users\USER\Desktop\yongbeom\hangang_race_261224 (서버 없음)
