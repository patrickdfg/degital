# 디지털배움터 예약

**경상북도 AI·디지털배움터 2시간 무료 출강 수업**(전 국민 디지털 역량강화 교육)의 예약 사이트입니다.
화면은 **무료 안내 → 달력 → 시간 선택·신청서** 세 단계만 남긴 간결한 구성입니다.
GitHub Pages에서 동작하는 정적 웹앱이며, 예약 저장·확정 일정·관리자 예약 관리는 `https://codemaru.kr/api/degital/*`(Cloudflare Worker + D1)와 연동합니다.

- 사업: **경상북도 AI·디지털배움터** 무료 출강 (전 국민 디지털 역량강화 교육)
- 수업 진행: **문경 지역** (문경시 내 기관·시설 등 협의 장소)

## 주소

https://patrickdfg.github.io/degital/

## 기능

| 구분 | 내용 |
| --- | --- |
| 구성 | 무료 출강 한 줄 소개 → 달력 → 시간 선택·신청서. 히어로·수업 안내 카드·주간 시간표·이용 안내·캘린더 임베드는 두지 않음 |
| 날짜 선택 | 오늘부터 4주 달력. 날짜 칸에 오전줄(10:00)·오후줄(12:30)을 표시하고, 확정된 자리는 시간 대신 **확정**으로 보임 (화요일 오후·토요일 오전은 늘 확정, 일요일 휴무). **디지털배움터 수업이 확정된 자리만 초록색**, `blockedSlots`·고정 불가 시간은 **회색** 배지 |
| 시간 선택 | 오전·오후 두 버튼만(회당 2시간 고정). 빈 시간은 [오전 선택]·[오후 선택], 확정된 시간은 **[확정]**으로 비활성(수업 확정은 초록 칩, 다른 일정·고정 불가는 회색 칩). 누르면 바로 신청서로 이동 |
| 확정 일정 | `config.js`의 `confirmedBookings`와 `GET https://codemaru.kr/api/degital/schedule`(D1 확정 일정, `date`·`slot`·`status`만)을 합쳐 달력 칸·시간 선택·하단 요약에 실시간 반영 (겹치는 일정은 중복 표시하지 않음). 관리자가 확정/취소하면 즉시 달력에 반영 |
| 관리자 | 상단 헤더의 **관리자** 버튼 → 원장님 Google 계정 로그인(Google Identity Services) → 예약 관리 패널. **달력**·**목록** 보기를 전환할 수 있고 달력이 기본입니다. 달력은 날짜 칸에 그날 건을 시간·기관/신청자와 함께 보여 주고 **확정(초록)·예약 대기(주황)·취소(회색)** 로 색·배지를 구분하며, 이전 달·다음 달·일정 있는 달 바로가기로 **2026년 12월~2027년 4월**까지 모두 볼 수 있습니다. 날짜(또는 그 안의 건)를 누르면 오른쪽(모바일은 아래)에 **그날 상세**가 열려 신청자·연락처·과정·인원·수업 시간·상태·메모를 보고 바로 **[수정 저장]·[확정(완료)]·[대기]·[취소]·[삭제]** 할 수 있습니다. 빈 날짜를 누르면 **새 일정 입력 카드**가 바로 열립니다. 목록 보기에는 상태 필터(전체·대기·확정·취소)가 있습니다. **수업 시간**은 빠른 선택(10:00~12:00, 12:30~14:30, 13:00~15:00 등)이나 30분 단위 시작·종료 시각으로 고르며, 카드 머리글과 저장(`time_range`)에 그대로 반영되고 `[확정(완료)]`에도 함께 저장됨. 로그아웃 상태에서는 신청 내역·개인정보를 불러오지 않음 |
| 예약 신청 | `POST https://codemaru.kr/api/degital/bookings`로 예약 DB(D1)에 `pending` 저장 + FormSubmit으로 담당자 메일(`egibynote105g@gmail.com`) 알림을 함께 발송. `_subject`는 `[디지털배움터 예약] 12/16(수) 오전 10:00 ~ 12:00 - 홍길동` 형식 |
| 신청 항목 | 수업 날짜·시간(자동), 성함, 연락처, 인원(**직접 입력**, 1명~), **희망 수업 장소(문경 내 기관·주소)**, **희망 내용·시간 변경 요청·메모**(희망 과정과 수업 시간 변경 요청을 함께 적을 수 있음) |
| 완료 화면 | 신청 요약 + **Google 캘린더에 추가**(원클릭 URL) + **.ics 내려받기** |
| 내 신청 내역 | `localStorage`에 저장해 새로고침 후에도 확인·삭제 가능 |
| 공유 | 모바일 공유 시트(카카오톡 등) / 링크 복사 |
| 상단 탭 | 헤더 아래 **수업 예약 / 홍보 안내 / 주요 커리큘럼** 세 탭. 예약 탭이 기본이고, `#booking`·`#promo`·`#curriculum` 주소로 바로 열 수 있음 |
| 홍보 안내 | 경상북도 AI디지털배움터 리플렛 2장(`assets/leaflet-1.jpg` 앞면, `assets/leaflet-2.jpg` 뒷면)을 카드로 보여 주고, 누르면 라이트박스로 크게 보기(이전·다음, `원본 크기로 열기`). 아래에 교육 기간·대상·문의 요약과 **수업 예약하러 가기** 버튼 |
| 모바일 뒷면 | 화면 폭 900px 이하에서는 뒷면을 접힘선에서 자른 `assets/leaflet-2-left.jpg`(위)·`assets/leaflet-2-right.jpg`(아래)로 위아래로 붙여 보여 줘 글씨를 크게 읽을 수 있음. 라이트박스에서도 두 쪽이 각각 열리고, 누르면 확대되어 밀어 볼 수 있음 |
| 주요 커리큘럼 | 파견 교육 **47개 과정**을 카드 그리드(PC 3열·2열, 모바일 1열)로 표시. 과정구분 필터(전체 47·기초 13·생활 21·심화 13)와 과정명·교육내용 검색, 카드마다 `이 과정으로 예약`(예약 탭으로 이동해 신청서 메모에 과정명 자동 입력) |
| 신청서 내려받기 | 커리큘럼 탭 상단에서 **파견 교육 운영 신청서(.hwp)** 원본을 내려받을 수 있음 (`assets/ai-digital-baeumteo-application-2026.hwp`) |

수업 장소가 입력되지 않으면 캘린더 일정의 장소는 `문경 지역 (협의)`로 들어갑니다.

## 파일 구성

```
index.html      화면 마크업
styles.css      디자인(모바일 우선, 인쇄 대응)
config.js       설정값 — 사업 표기, 수업 시간표, 확정 예약, 캘린더·폼 주소, 예약 API·Google 클라이언트 ID
curriculum.js   주요 커리큘럼 47개 과정 자료(신청서 별첨 표 그대로, 과정명·교육내용·과정구분)
app.js          달력·시간표·예약 폼·캘린더 링크·.ics 생성, 서버 확정 일정 실시간 병합, 상단 탭·리플렛 확대 보기·커리큘럼 목록
admin.js        관리자 버튼·Google 로그인·예약 관리 패널(달력·목록·날짜 상세·새 일정 추가·수정 저장·확정/대기/취소/삭제)
assets/         홍보 리플렛 이미지(leaflet-1.jpg 앞면, leaflet-2.jpg 뒷면, leaflet-2-left/right.jpg 모바일용 뒷면 두 쪽),
                파견 교육 운영 신청서(ai-digital-baeumteo-application-2026.hwp)
.nojekyll       GitHub Pages에서 Jekyll 처리 없이 그대로 배포
```

## 자주 고치는 곳 (`config.js`)

```js
// 0) 사업 표기 — 화면·캘린더 일정·.ics에 쓰는 이름 (사설 업체 이름·주소는 넣지 않습니다)
program: { name: "경상북도 AI·디지털배움터", label: "디지털배움터 무료 출강" },

// 1) 요일별 시간표 (0=일 … 6=토, null이면 수업 없음)
//    날마다 슬롯은 오전·오후 두 개. closedReason 이 있으면 그 시간은 예약 불가(확정).
schedule: {
  1: { label: "월요일", slots: [
       { key: "am", label: "오전", start: "10:00", end: "12:00" },
       { key: "pm", label: "오후", start: "12:30", end: "14:30" } ] },
  2: { label: "화요일", slots: [
       { key: "am", label: "오전", start: "10:00", end: "12:00" },
       { key: "pm", label: "오후", start: "12:30", end: "14:30", closedReason: "확정된 시간" } ] },
  6: { label: "토요일", slots: [
       { key: "am", label: "오전", start: "10:00", end: "12:00", closedReason: "확정된 시간" },
       { key: "pm", label: "오후", start: "14:00", end: "16:00" } ] },
  // 3·4·5 = 1과 동일, 0 = null(일요일 수업 없음)
}

// 2) 회당 수업 시간(분) — 2시간 고정
slotMinutes: 120,

// 3-1) 개인·외부 일정으로 잠글 시간 — 사이트에는 이유를 쓰지 않고 '확정'으로만 막습니다.
blockedSlots: [
  { date: "2026-12-15", start: "10:00", end: "12:00" },
],

// 3) 확정된 예약 일정 — 달력에 '확정' 배지, 목록에 표시, 겹치는 시간대는 [완료]
confirmedBookings: [
  { date: "2026-12-17", start: "10:00", end: "12:00",
    place: "문경시 영순면", note: "예약 확정" },
],

// 4) 예약 접수 메일
form.endpoint = "https://formsubmit.co/ajax/egibynote105g@gmail.com"

// 5) 예약 DB·관리자 API (Cloudflare Worker)
api: {
  base: "https://codemaru.kr",
  googleClientId: "596341215480-...apps.googleusercontent.com",
}
```

### 확정 예약 추가하기

`confirmedBookings` 배열에 `{ date: "YYYY-MM-DD", start: "HH:MM", end: "HH:MM", place: "문경 내 장소", note: "예약 확정" }`를 추가하고 커밋하면 됩니다.
목록은 날짜·시간 순으로 자동 정렬되고, 해당 날짜 칸에 `확정` 배지가 붙습니다.
같은 시간대(겹치는 시간 포함)는 날짜를 골랐을 때 **[완료]**로 비활성화됩니다.
기본 모집 시간(예: 목요일 오전 10:00~12:00)은 그대로 유지되므로, 다른 시간에 잡힌 확정 일정이 있어도 그 요일의 정규 수업(오후)은 계속 예약할 수 있습니다.

## 예약 DB · 관리자 연동 (Cloudflare Worker `codemaru-platform`)

- 예약 신청은 `POST https://codemaru.kr/api/degital/bookings`로 D1 `degital_bookings`에 `pending`으로 저장되고, 동시에 기존 FormSubmit 메일도 발송됩니다.
- 달력은 `GET https://codemaru.kr/api/degital/schedule`에서 확정(`confirmed`) 일정의 `date`·`slot`·`status`만 받아 실시간으로 마감 표시합니다(개인정보 없음).
- 관리자 패널은 `GET/PATCH/DELETE https://codemaru.kr/api/degital/admin/bookings...`를 `Authorization: Bearer <Google ID token>`으로 호출합니다. 허용 계정은 Worker 의 관리자 목록(`egibynote105g@gmail.com` + `HQ_EMAILS` + `DEGITAL_ADMIN_EMAILS`)으로 제한됩니다.
- 예약마다 `time_range`(예: `10:00 ~ 12:00`)를 저장합니다. 기본값은 오전 `10:00 ~ 12:00`, 오후 `12:30 ~ 14:30`(12/21 이연수 건은 `13:00 ~ 15:00`)이고, 관리자 카드에서 직접 바꿔 저장할 수 있습니다.
- CORS 는 `/api/degital/*` 에 한해 `https://codingai.kr`, `https://patrickdfg.github.io` 만 허용됩니다. Google OAuth 웹 클라이언트의 승인된 JavaScript 원본에도 두 주소가 등록되어 있어야 합니다.

## FormSubmit 접수

- 첫 제출 때 `egibynote105g@gmail.com`으로 **인증 메일**이 올 수 있습니다. 받은편지함(또는 스팸함)에서 `Activate` 링크를 한 번 눌러야 이후 접수가 정상 전달됩니다.
- 이미 PROM 문의 폼에서 같은 주소를 활성화한 적이 있어 바로 동작할 가능성이 높습니다.
- 전송 실패 시 신청서 화면에 `메일로 보내기`(mailto) 대체 링크가 나타납니다.

## 예약 마감 동기화로 확장 (선택)

Google Apps Script 웹앱을 배포해 `config.js`의 `appsScriptUrl`에 주소를 넣으면,
`{ "booked": [ { "date": "2026-12-17", "count": 4, "capacity": 4 } ] }` 응답으로 마감된 날짜를 표시할 수 있게 확장할 수 있습니다.
기본값은 비어 있어 FormSubmit 접수 + 안내 방식으로 동작합니다.

## 배포

`main` 브랜치에 푸시하면 GitHub Pages(`build_type: legacy`, `source: main /`)가 그대로 게시합니다.
