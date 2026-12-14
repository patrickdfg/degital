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

  /* 하단 개인 캘린더 임베드는 쓰지 않습니다(개인 일정 노출 방지). */
  /* 예약 마감 실시간 동기화 (선택) — Google Apps Script 웹앱 주소를 넣으면 켜집니다.
     응답 형식: { "booked": [ { "date": "2026-12-17", "count": 4, "capacity": 4 } ] } */
  appsScriptUrl: "",

  /* 예약 가능 기간(오늘부터 몇 주) · 회당 수업 시간(분, 2시간 고정) · 최대 인원 */
  bookingWeeks: 4,
  slotMinutes: 120,
  maxPeople: 30,

  /* 요일별 시간표 (0=일요일 … 6=토요일). null 이면 수업 없음(일요일).
     날마다 슬롯은 딱 두 개 — 오전(10:00~12:00)과 오후.
     오후 시각은 평일 12:30~14:30, 토요일 14:00~16:00.
     closedReason 이 있으면 그 시간은 학원 수업으로 예약할 수 없습니다(화요일 오후·토요일 오전). */
  schedule: {
    1: {
      label: "월요일",
      slots: [
        { key: "am", label: "오전", start: "10:00", end: "12:00" },
        { key: "pm", label: "오후", start: "12:30", end: "14:30" },
      ],
    },
    2: {
      label: "화요일",
      slots: [
        { key: "am", label: "오전", start: "10:00", end: "12:00" },
        { key: "pm", label: "오후", start: "12:30", end: "14:30", closedReason: "학원 수업" },
      ],
    },
    3: {
      label: "수요일",
      slots: [
        { key: "am", label: "오전", start: "10:00", end: "12:00" },
        { key: "pm", label: "오후", start: "12:30", end: "14:30" },
      ],
    },
    4: {
      label: "목요일",
      slots: [
        { key: "am", label: "오전", start: "10:00", end: "12:00" },
        { key: "pm", label: "오후", start: "12:30", end: "14:30" },
      ],
    },
    5: {
      label: "금요일",
      slots: [
        { key: "am", label: "오전", start: "10:00", end: "12:00" },
        { key: "pm", label: "오후", start: "12:30", end: "14:30" },
      ],
    },
    6: {
      label: "토요일",
      slots: [
        { key: "am", label: "오전", start: "10:00", end: "12:00", closedReason: "학원 수업" },
        { key: "pm", label: "오후", start: "14:00", end: "16:00" },
      ],
    },
    0: null,
  },

  /* 확정된 예약 일정 — 달력·시간표에 '확정' 배지로 표시되고,
     시간이 겹치는 슬롯은 [완료]로 비활성화됩니다.
     date: YYYY-MM-DD, start/end: HH:MM */
  /* 그 시간에만 잡혀 있는 개인 일정(=외부 수업) — 사이트에는 어떤 이름도 표시하지 않고,
     해당 날짜·시간 칸을 '확정'으로 잠그는 데만 씁니다. */
  blockedSlots: [
    { date: "2026-12-15", start: "10:00", end: "12:00" },
    { date: "2026-12-15", start: "12:30", end: "14:30" },
    { date: "2026-12-18", start: "10:00", end: "12:00" },
    { date: "2026-12-22", start: "10:00", end: "12:00" },
    { date: "2026-12-22", start: "12:30", end: "14:30" },
    { date: "2026-12-28", start: "10:00", end: "12:00" },
    { date: "2026-12-28", start: "12:30", end: "14:30" },
    { date: "2027-01-06", start: "10:00", end: "12:00" },
    { date: "2027-01-06", start: "12:30", end: "14:30" },
  ],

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
