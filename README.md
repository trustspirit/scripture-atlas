# 경전 지도 (Scripture Atlas)

성경과 몰몬경의 장소와 여정을 지도 위에서 따라가 보는 정적 웹사이트입니다. 빌드 과정 없이 ES 모듈과 MapLibre GL JS로 동작합니다.

- 공개 주소: https://trustspirit.github.io/scripture-atlas/
- 저장소: https://github.com/trustspirit/scripture-atlas

> **예수 그리스도 후기성도 교회의 공식 사이트가 아닙니다.** 개인이 만든 학습 보조 자료입니다.

## 자료의 바탕

- 경전 본문 참조(장·절), 경전 안내서, 성경 사전
- 교회 성경 지도와 사진, BYU 자료
- 몰몬경 지리에 대해 교회는 공식 입장을 취하지 않습니다. 이 사이트의 몰몬경 개략도는 본문 기록에서 읽어 낸 위치 관계를 도식으로 그린 것이며, 실제 지도 위의 위치를 주장하지 않습니다.

## 사용한 외부 자료와 라이선스

| 자료 | 용도 | 라이선스 / 출처 |
| --- | --- | --- |
| [OpenFreeMap](https://openfreemap.org) | 벡터 지도 타일 | 공개 서비스 |
| © [OpenMapTiles](https://www.openmaptiles.org/) | 지도 타일 스키마 | CC BY 4.0 |
| © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | 지도 데이터 | ODbL |
| Esri | 음영기복도, 위성 영상 | Esri 이용 약관 (지도에 출처 표시) |
| [OpenBible.info](https://www.openbible.info/geo/) Bible Geocoding Data | 성경 지명 좌표 | CC BY 4.0 |
| Wikimedia Commons | 장소 사진 | 사진마다 저작자와 라이선스를 카드에 표시 |
| YouTube 임베드 | 관련 영상 | 교회 공식 채널의 영상. 예외로 Beit Lehi Foundation 영상은 별도 표기 |
| [Pretendard](https://github.com/orioncactus/pretendard) | 글꼴 | SIL OFL 1.1 |
| [MapLibre GL JS](https://maplibre.org) 5.24.1 | 지도 렌더링 | BSD-3-Clause |

## 로컬 실행

    python3 -m http.server 8000

http://localhost:8000 을 엽니다. (GitHub Pages처럼 하위 경로에서 확인하려면 상위 폴더에서 서버를 띄우고 `/scripture-atlas/`로 접속합니다.)

## 테스트

    npm test

`data/`의 데이터(id, 참조, 좌표, 출처, 연대)와 핵심 로직을 검사합니다.

## 라이선스

아직 정하지 않음 (모든 권리 보유)
