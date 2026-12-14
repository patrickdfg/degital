/* ==========================================================================
   디지털배움터 시간표 · 예약 — 사이트 설정
   이 파일의 값만 바꾸면 화면이 그대로 반영됩니다.
   ========================================================================== */
window.SITE_CONFIG = {
  /* 운영 · 접수 (수업을 접수하고 확인하는 곳) */
  academy: {
    name: "코딩하루학원 경북도청센터",
    address: "경북 예천군 호명읍 새움3로 20",
  },

  /* 수업이 실제로 진행되는 지역 */
  classArea: {
    name: "문경 지역",
    description: "문경시 내 기관·시설 등 협의한 장소에서 진행합니다.",
    fallbackPlace: "문경 지역 (협의)",
  },

  /* 예약 신청서 접수 (FormSubmit) */
  form: {
    endpoint: "https://formsubmit.co/ajax/egibynote105g@gmail.com",
    fallbackEmail: "egibynote105g@gmail.com",
    subjectPrefix: "[디지털배움터 예약]",
  },

  /* Google 캘린더 — 공개 캘린더로 설정돼 있어야 아래 화면에 표시됩니다. */
  calendar: {
    embedUrl:
      "https://calendar.google.com/calendar/embed?src=egibynote105g%40gmail.com&ctz=Asia%2FSeoul&mode=MONTH&showTitle=0&showPrint=0&showTabs=0&showCalendars=0&showTz=0&hl=ko",
    openUrl: "https://calendar.google.com/calendar/r",
  },

  /* 예약 마감 실시간 동기화 (선택) — Google Apps Script 웹앱 주소를 넣으면 켜집니다.
     응답 형식: { "booked": [ { "date": "2026-12-17", "count": 4, "capacity": 4 } ] } */
  appsScriptUrl: "",

  /* 예약 창(오늘부터 몇 주) · 회당 수업 시간(분) 후보 · 시간 슬롯 후보 */
  bookingWeeks: 4,
  durationOptions: [120, 180],
  defaultDuration: 120,
  maxPeople: 30,
  slotCandidates: ["10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "16:30", "18:00"],

  /* 요일별 수업 시간 (0=일요일 … 6=토요일). null 이면 휴무. */
  schedule: {
    1: { label: "월요일", start: "16:00", end: "18:00" },
    2: { label: "화요일", start: "14:00", end: "16:00" },
    3: { label: "수요일", start: "16:00", end: "18:00" },
    4: { label: "목요일", start: "15:00", end: "17:00" },
    5: { label: "금요일", start: "16:30", end: "18:30" },
    6: { label: "토요일", start: "10:00", end: "12:00" },
    0: null,
  },

  /* 확정된 예약 일정 — 달력·시간표에 '확정' 배지로 표시됩니다.
     기본 수업 시간과 다른 시간에 잡힌 일정도 그대로 보여 줍니다.
     date: YYYY-MM-DD, start/end: HH:MM */
  confirmedBookings: [
    {
      date: "2026-12-17",
      start: "10:00",
      end: "12:00",
      place: "경북 문경시 영순면 포내1길 60",
      note: "예약 확정",
    },
  ],
};
