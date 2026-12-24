# 작업 이력

## 2026-12-24
- 한 일: 한강 레이스 첫 판. 실제 지도 자료로 김포(한강센트럴자이 → 장기역), 여의도(파크원 둘레) 코스를 만들고 3D 레이싱으로 배포
- 데이터: OpenStreetMap (김포 건물 1175개·도로 336개, 여의도 건물 466개·도로 453개), AWS Terrain Tiles z14 9장, Poly Haven 하늘 2·재질 3
- 모델·설정: Car Concept (CC BY 4.0) 삼각형 21만 개 → 내 차 5만 5천 개, 상대 차 1만 8천 개. Three.js 0.188, TypeScript, Vite 8
- 확인: 단위 시험 15개, 두 코스 자동 완주(play.mjs), 키보드·손가락 조작과 코스 바꾸기(control.mjs)
- 결과: src/public/maps, https://yongbard.github.io/hangang-race/
