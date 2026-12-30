/* ==========================================================================
   경상북도 AI·디지털배움터 시간표 · 수업 예약 — app.js
   외부 라이브러리 없이 동작하는 단일 정적 앱입니다.
   ========================================================================== */
(function () {
  "use strict";

  var cfg = window.SITE_CONFIG;
  var SLOT = cfg.slotMinutes || 120;   // 회당 수업 시간(분) — 2시간 고정
  var STORE_KEY = "baeumteo.reservations.v1";
  var WD = ["일", "월", "화", "수", "목", "금", "토"];
  var MS_DAY = 86400000;

  /* ---------- 한국 시간(Asia/Seoul) 기준 오늘 ---------- */
  // 날짜 제한(최소 3일 전 신청)은 기기 시간대와 상관없이 항상 한국 시간으로 센다.
  function kstToday() {
    try {
      var p = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit"
      }).format(new Date()).split("-");
      return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    } catch (e) {
      return startOfDay(new Date());
    }
  }
  function kstNowMins() {
    try {
      var p = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      }).format(new Date()).split(":");
      return Number(p[0]) * 60 + Number(p[1]);
    } catch (e) {
      return nowMins();
    }
  }
  // 최소 며칠 전에 신청해야 하는지 — config.js 의 minBookingDaysAhead (기본 3일)
  function minDaysAhead() {
    var n = Number(cfg.minBookingDaysAhead);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
  function earliestBookable(today) {
    return addDays(today || state.today, minDaysAhead());
  }
  function bookingOpenFromKey() { return keyOf(earliestBookable()); }
  function tooSoonMessage() {
    return "최소 " + minDaysAhead() + "일 전까지 신청할 수 있습니다. " + fmtShort(bookingOpenFromKey()) + "부터 신청할 수 있어요.";
  }

  /* ---------- 작은 도우미 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function keyOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseKey(k) { var p = k.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function startOfDay(d) { var x = new Date(d.getTime()); x.setHours(0, 0, 0, 0); return x; }
  function mins(hm) { var p = hm.split(":").map(Number); return p[0] * 60 + p[1]; }
  function nowMins() { var n = new Date(); return n.getHours() * 60 + n.getMinutes(); }
  function fmtMonthDay(k) { var d = parseKey(k); return (d.getMonth() + 1) + "월 " + d.getDate() + "일"; }
  function fmtShort(k) { var d = parseKey(k); return (d.getMonth() + 1) + "/" + d.getDate() + "(" + WD[d.getDay()] + ")"; }
  function fmtMid(k) { var d = parseKey(k); return (d.getMonth() + 1) + "월 " + d.getDate() + "일 (" + WD[d.getDay()] + ")"; }
  function fmtLong(k) {
    var d = parseKey(k);
    return d.getFullYear() + "년 " + (d.getMonth() + 1) + "월 " + d.getDate() + "일 (" + WD[d.getDay()] + ")";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function dayOf(dow) { return cfg.schedule[dow] || null; }
  function daySlots(dow) {
    var d = dayOf(dow);
    return (d && d.slots) ? d.slots.slice() : [];
  }
  function slotShort(slot) { return rangeShort(slot.start, slot.end); }
  function formatHM(m) { return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
  function t12(hm) {
    var p = hm.split(":").map(Number);
    var ap = p[0] < 12 ? "오전" : "오후";
    var h12 = p[0] % 12; if (h12 === 0) h12 = 12;
    return { ap: ap, time: h12 + ":" + pad(p[1]) };
  }
  function rangeLabel(start, end) {
    var a = t12(start), b = t12(end);
    if (a.ap === b.ap) return a.ap + " " + a.time + " ~ " + b.time;
    // 오전 수업이 정오(12:00)에 끝나는 경우는 같은 오전으로 읽히게
    if (a.ap === "오전" && end === "12:00") return "오전 " + a.time + " ~ " + b.time;
    return a.ap + " " + a.time + " ~ " + b.ap + " " + b.time;
  }
  function rangeShort(start, end) {
    var a = t12(start), b = t12(end);
    return a.time + " ~ " + b.time;
  }
  function addMin(hm, add) { return formatHM(mins(hm) + add); }
  function hoursOf(start, end) { return Math.round((mins(end) - mins(start)) / 60); }
  function durLabel(n) { return n + "시간"; }

  /* ---------- 상태 ---------- */
  var state = {
    today: kstToday(),
    gridStart: null,
    gridDays: [],
    selectedDate: null,      // YYYY-MM-DD
    selectedStart: null,     // "16:00"
    confirmed: [],           // [{date,start,end,place,note}] — 수업 확정(confirmed)
    confirmedByDate: {},
    reserved: [],            // [{date,start,end}] — 신청 접수(pending)로 잡힌 '예약' 자리(개인정보 없음)
    reservedByDate: {},
    blockedByDate: {}        // 개인/외부 일정으로 잠근 날짜·시간 (이름은 표시하지 않음)
  };

  /* ---------- 확정 예약 ---------- */
  function initConfirmed() {
    var list = (cfg.confirmedBookings || []).slice().sort(function (a, b) {
      return (a.date + a.start).localeCompare(b.date + b.start);
    });
    state.confirmed = list;
    state.confirmedByDate = {};
    list.forEach(function (b) {
      (state.confirmedByDate[b.date] = state.confirmedByDate[b.date] || []).push(b);
    });
    state.reserved = [];
    state.reservedByDate = {};

    state.blockedByDate = {};
    (cfg.blockedSlots || []).forEach(function (b) {
      (state.blockedByDate[b.date] = state.blockedByDate[b.date] || []).push(b);
    });
  }

  function renderConfirmed() {
    var sec = $("#confirmed");
    var ul = $("#confirmedList");
    var todayKey = keyOf(state.today);
    var list = state.confirmed.filter(function (b) { return b.date >= todayKey; });
    $("#confirmedCount").textContent = list.length + "건";

    if (!list.length) {
      ul.innerHTML = "";
      if (sec) sec.hidden = true;
      return;
    }
    if (sec) sec.hidden = false;
    ul.innerHTML = list.map(function (b) {
      // 서버에서 온 확정 일정은 개인정보 없이 날짜·시간대만 받으므로, 이미 알고 있는 일정(place 있음)만 시각을 함께 적는다
      var when = b.staticEntry
        ? fmtShort(b.date) + " " + rangeLabel(b.start, b.end)
        : fmtShort(b.date) + " " + (b.slotLabel || "수업");
      var where = b.place || "수업 확정";
      return (
        '<li class="confirmed-item">' +
          '<span class="confirmed-when">' + esc(when) + "</span>" +
          '<span class="confirmed-where">' + esc(where) + "</span>" +
        "</li>"
      );
    }).join("");
  }

  /* ---------- 서버 확정 일정(/api/degital/schedule) 실시간 반영 ---------- */
  function slotFor(dateKey, slotKey) {
    var slots = daySlots(parseKey(dateKey).getDay());
    for (var i = 0; i < slots.length; i++) {
      if (slots[i].key === slotKey) return slots[i];
    }
    if (slotKey === "am") return { key: "am", label: "오전", start: "10:00", end: "12:00" };
    if (slotKey === "pm") return { key: "pm", label: "오후", start: "12:30", end: "14:30" };
    return null;
  }

  function applyRemoteSchedule(rows) {
    // 설정 파일의 확정 일정 + 서버 D1 의 확정 일정을 겹치지 않게 합치고,
    // 대기(pending) 중인 신청은 공개 달력에 '예약'으로 잡아 둔다.
    var list = (cfg.confirmedBookings || []).map(function (b) {
      return {
        date: b.date, start: b.start, end: b.end, place: b.place || "",
        note: b.note || "예약 확정", staticEntry: true
      };
    });
    var byKey = {};
    list.forEach(function (b) { byKey[b.date + "|" + b.start] = b; });
    var reserved = [];

    (rows || []).forEach(function (r) {
      if (!r) return;
      if (typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return;
      var s = slotFor(r.date, r.slot);
      if (!s) return;
      var k = r.date + "|" + s.start;
      if (r.status === "confirmed") {
        if (byKey[k]) return;  // 이미 알고 있는 확정 일정(표시 내용이 더 자세함)
        var b = {
          date: r.date, start: s.start, end: s.end, slotLabel: s.label,
          place: "", note: "예약 확정", staticEntry: false
        };
        list.push(b);
        byKey[k] = b;
      } else if (r.status === "pending") {
        reserved.push({ date: r.date, start: s.start, end: s.end, slotLabel: s.label });
      }
    });

    list.sort(function (a, b) { return (a.date + a.start).localeCompare(b.date + b.start); });
    state.confirmed = list;
    state.confirmedByDate = {};
    list.forEach(function (b) {
      (state.confirmedByDate[b.date] = state.confirmedByDate[b.date] || []).push(b);
    });

    // 확정된 자리는 '확정'으로만 보이게 하고, 나머지 대기 신청만 '예약'으로 잡는다.
    state.reserved = reserved.filter(function (b) { return !byKey[b.date + "|" + b.start]; });
    state.reservedByDate = {};
    state.reserved.forEach(function (b) {
      (state.reservedByDate[b.date] = state.reservedByDate[b.date] || []).push(b);
    });

    // 골라 둔 시간이 확정·예약되어 마감됐으면 선택을 풀어 준다
    if (state.selectedDate && state.selectedStart) {
      var sel = slotByStart(state.selectedDate, state.selectedStart);
      if (!sel || slotState(state.selectedDate, sel) !== "open") {
        state.selectedStart = null;
        var panel = $("#selectedSlot");
        if (panel) panel.hidden = true;
        $("#dateLabel").value = "";
        $("#timeSlot").value = "";
        $("#calendarHint").textContent = fmtShort(state.selectedDate) + " 선택한 시간이 예약·확정되었습니다. 다른 시간을 골라 주세요.";
      }
    }

    buildCalendar();
    renderConfirmed();
    renderTimeSlots();
  }

  function loadRemoteSchedule() {
    var apiBase = cfg.api && cfg.api.base ? String(cfg.api.base).replace(/\/$/, "") : "";
    if (!apiBase) return Promise.resolve();
    return fetch(apiBase + "/api/degital/schedule", { method: "GET", cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("schedule " + res.status);
        return res.json();
      })
      .then(function (data) {
        var rows = data && Array.isArray(data.schedule) ? data.schedule : [];
        applyRemoteSchedule(rows);
      })
      .catch(function () { /* 연결 전이거나 오프라인이면 설정 파일의 확정 일정으로 계속 표시 */ });
  }
  // 관리자 패널에서 확정·수정·취소했을 때 달력을 바로 다시 그리게 열어 둔다
  window.degitalRefreshSchedule = loadRemoteSchedule; 

  /* ---------- 달력 ---------- */
  function isSoon(d) {
    return d >= state.today && d < earliestBookable();
  }

  function isBookable(d) {
    if (!dayOf(d.getDay())) return false;
    if (d < earliestBookable()) return false;   // 최소 3일 전부터만 신청할 수 있다
    var k = keyOf(d);
    return daySlots(d.getDay()).some(function (s) { return slotState(k, s) === "open"; });
  }

  function buildCalendar() {
    var today = state.today;
    var start = addDays(today, -today.getDay());  // 이번 주 일요일
    state.gridStart = start;
    state.gridDays = [];
    var total = cfg.bookingWeeks * 7;
    for (var i = 0; i < total; i++) state.gridDays.push(addDays(start, i));

    var last = state.gridDays[state.gridDays.length - 1];
    $("#calendarRange").textContent =
      fmtLong(keyOf(start)) + " ~ " + fmtLong(keyOf(last)) + " · " + cfg.bookingWeeks + "주";

    var earliest = earliestBookable();
    var cells = state.gridDays.map(function (d) {
      var k = keyOf(d);
      var day = dayOf(d.getDay());
      var past = d < today;
      var soon = !past && d < earliest;   // 오늘~최소 일수 전 사이 — 아직 신청할 수 없는 날짜
      var todayCls = d.getTime() === today.getTime() ? " is-today" : "";
      var conf = state.confirmedByDate[k];
      var res = state.reservedByDate[k];

      var classes = "day";
      var inner = '<span class="day-num">' + d.getDate() + "</span>";
      var label = fmtLong(k);
      var disabled = true;
      var soft = false;   // true 면 disabled 대신 aria-disabled 로 두어, 눌렀을 때 안내를 보여 준다

      if (!day) {
        classes += " is-off";
        inner += '<span class="day-slots"><span class="day-slot-row is-closed">휴무</span></span>';
        label += " 휴무";
        disabled = true;
        soft = true;   // 일요일(휴무)은 눌러서 안내를 볼 수 있게 둔다
      } else {
        // 날짜 칸: 오전줄(10:00) / 오후줄(12:30) — 확정된 시간은 '확정', 신청 접수된 시간은 '예약'
        var rows = day.slots.map(function (s) {
          var st = slotState(k, s);
          // 화요일 오후·금요일 오후·토요일 오전은 늘 '확정' 고정
          var txt = slotRowText(st, s.start);
          return '<span class="day-slot-row is-' + st + '">' + esc(txt) + "</span>";
        }).join("");
        inner += '<span class="day-slots">' + rows + "</span>";

        var desc = day.slots.map(function (s) {
          var st = slotState(k, s);
          return s.label + " " + slotRowText(st, s.start);
        }).join(", ");
        label += " " + desc;
        if (res && res.length) classes += " has-reserved";

        if (past) {
          classes += " is-past";
          label += " 지난 시간";
        } else if (soon) {
          classes += " is-soon";
          label += " 최소 " + minDaysAhead() + "일 전부터 신청";
          soft = true;   // 눌렀을 때 "최소 3일 전까지 신청할 수 있습니다" 안내를 보여 준다
        } else if (!isBookable(d) || capacityByDate[k]) {
          classes += " is-full";
          label += (res && res.length) ? " 예약 있음" : " 예약 마감";
        } else {
          disabled = false;
          label += " 예약 가능";
          if (conf) classes += " has-confirmed";
        }
      }
      if (state.selectedDate === k) classes += " is-selected";
      if (todayCls) classes += todayCls;

      var attrs = ' data-date="' + k + '" aria-label="' + esc(label) + '"';
      if (disabled) {
        return '<button type="button" class="' + classes + '"' + (soft ? ' aria-disabled="true"' : " disabled") + attrs + ">" + inner + "</button>";
      }
      return '<button type="button" class="' + classes + '"' + attrs +
        ' aria-selected="' + (state.selectedDate === k) + '">' + inner + "</button>";
    });

    $("#calendarGrid").innerHTML = cells.join("");
  }

  /* 최소 일수 전 신청 안내와 달력 아래 상시 안내 문구 */
  function renderRuleNote() {
    var el = $("#calendarRule");
    if (!el) return;
    var n = minDaysAhead();
    if (!n) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.textContent = tooSoonMessage();
  }

  function showTooSoonHint(k) {
    var hint = $("#calendarHint");
    if (!hint) return;
    hint.textContent = (k ? fmtShort(k) + " 날짜는 " : "") + tooSoonMessage();
    hint.classList.add("is-error");
  }

  // 페이지를 오래 열어 둔 사이 자정이 지나 '오늘'이 바뀌면 달력·선택을 다시 맞춘다.
  function refreshToday() {
    var t = kstToday();
    if (t.getTime() === state.today.getTime()) return false;
    state.today = t;
    var sel = state.selectedDate ? parseKey(state.selectedDate) : null;
    if (sel && !isBookable(sel)) {
      state.selectedDate = null;
      state.selectedStart = null;
      var panel = $("#selectedSlot");
      if (panel) panel.hidden = true;
      var dl = $("#dateLabel");
      if (dl) dl.value = "";
      var ts = $("#timeSlot");
      if (ts) ts.value = "";
    }
    buildCalendar();
    renderRuleNote();
    renderTimeSlots();
    return true;
  }

  function selectDate(k) {
    var d = parseKey(k);
    if (!dayOf(d.getDay())) return;
    if (isSoon(d)) { showTooSoonHint(k); return; }
    if (!isBookable(d)) return;

    var sameDate = state.selectedDate === k;
    state.selectedDate = k;
    if (!sameDate) state.selectedStart = null;

    buildCalendar();
    renderTimeSlots();

    var panel = $("#selectedSlot");
    if (state.selectedStart) {
      panel.hidden = false;
      applySelectedTime();
    } else {
      panel.hidden = true;
      $("#dateLabel").value = "";
      $("#timeSlot").value = "";
    }

    $("#calendarHint").textContent = fmtShort(k) + " 날짜를 선택했습니다. 아래에서 시간을 골라 주세요.";
    $("#calendarHint").classList.remove("is-error");
    clearFormStatus();
  }

  /* ---------- 시간 슬롯 (오전 / 오후 두 개) ---------- */
  function overlapsConfirmed(dateKey, startM, endM) {
    return (state.confirmedByDate[dateKey] || []).some(function (b) {
      return startM < mins(b.end) && mins(b.start) < endM;
    });
  }

  /* 신청 접수(pending)로 '예약' 잡힌 시간인지 (개인정보 없이 날짜·시간대만) */
  function overlapsReserved(dateKey, startM, endM) {
    return (state.reservedByDate[dateKey] || []).some(function (b) {
      return startM < mins(b.end) && mins(b.start) < endM;
    });
  }

  /* 개인·외부 일정이 잡힌 시간인지 (사이트에는 이유를 표시하지 않음) */
  function overlapsBlocked(dateKey, startM, endM) {
    return (state.blockedByDate[dateKey] || []).some(function (b) {
      return startM < mins(b.end) && mins(b.start) < endM;
    });
  }

  /* 슬롯 상태: open(예약 가능) · reserved(신청 접수로 '예약' 잡힘) · done(디지털배움터 수업 확정)
     · blocked(다른 일정으로 확정) · closed(고정 불가 시간) · past(지난 시간) · soon(신청 기간 전).
     done(수업 확정), reserved(예약) 만 색 있는 배지를 씁니다. */
  function slotState(dateKey, slot) {
    if (overlapsConfirmed(dateKey, mins(slot.start), mins(slot.end))) return "done";
    if (overlapsReserved(dateKey, mins(slot.start), mins(slot.end))) return "reserved";
    if (overlapsBlocked(dateKey, mins(slot.start), mins(slot.end))) return "blocked";
    if (slot.closedReason) return "closed";
    var d = parseKey(dateKey);
    if (d < state.today) return "past";
    if (d < earliestBookable()) return "soon";   // 최소 3일 전 신청 제한(아직 신청 기간 전)
    if (d.getTime() === state.today.getTime() && mins(slot.start) <= kstNowMins()) return "past";
    return "open";
  }

  /* 확정으로 잠긴 시간인지 (디지털배움터 수업 확정 + 다른 일정 + 고정 불가) */
  function isLocked(st) {
    return st === "done" || st === "blocked" || st === "closed";
  }

  function slotRowText(st, start) {
    if (st === "reserved") return "예약";
    if (isLocked(st)) return "확정";
    return start;
  }

  function stateLabelOf(st, slot) {
    if (isLocked(st)) return "확정";
    if (st === "reserved") return "예약";
    if (st === "past") return "지난 시간";
    if (st === "soon") return "신청 기간 전";
    return slot.label + " 선택";
  }

  function slotByStart(dateKey, start) {
    return daySlots(parseKey(dateKey).getDay()).filter(function (s) { return s.start === start; })[0] || null;
  }

  function renderTimeSlots() {
    var box = $("#timeSlots");
    var hint = $("#timeslotHint");
    if (!state.selectedDate) {
      box.innerHTML = "";
      hint.textContent = "달력에서 날짜를 먼저 선택해 주세요.";
      return;
    }

    var k = state.selectedDate;
    var day = dayOf(parseKey(k).getDay());
    var openCount = 0;
    var reservedCount = 0;

    box.innerHTML = '<div class="slot-btn-grid">' + (day ? day.slots.map(function (s) {
      var st = slotState(k, s);
      var cls = "slot-btn is-" + st;
      if (st === "open" && state.selectedStart === s.start) cls += " is-selected";
      if (st === "open") openCount++;
      if (st === "reserved") reservedCount++;
      return '<button type="button" class="' + cls + '" data-start="' + s.start + '"' +
        ' aria-pressed="' + (st === "open" && state.selectedStart === s.start) + '"' +
        (st !== "open" ? " disabled" : "") + ">" +
        '<span class="slot-btn-label">' + esc(s.label) + "</span>" +
        '<span class="slot-btn-time">' + esc(slotShort(s)) + "</span>" +
        '<span class="slot-btn-state">' + esc(stateLabelOf(st, s)) + "</span>" +
        "</button>";
    }).join("") : "") + "</div>";

    hint.textContent = !day
      ? "이 날은 수업이 없습니다."
      : openCount
        ? fmtShort(k) + " · 오전이나 오후를 눌러 선택하세요."
        : reservedCount
          ? "이 날은 예약된 시간만 있습니다. 다른 날짜를 골라 주세요."
          : "이 날은 오전·오후 모두 선택할 수 없습니다. 다른 날짜를 골라 주세요.";
  }

  function applySelectedTime() {
    var k = state.selectedDate;
    var start = state.selectedStart;
    if (!k || !start) return;
    var slot = slotByStart(k, start);
    var end = slot ? slot.end : addMin(start, SLOT);
    var hours = hoursOf(start, end);
    var label = slot ? slot.label : "";

    $("#selectedSlot").hidden = false;
    $("#selectedSlotValue").textContent = label + " (" + rangeShort(start, end) + ")";
    var conf = state.confirmedByDate[k];
    $("#selectedSlotSub").textContent = fmtLong(k) + " · " + hours + "시간 수업" +
      (conf ? " (이 날 오전·오후 중 확정된 시간은 '확정'으로 표시됩니다.)" : "");

    $("#dateLabel").value = fmtMid(k) + " " + label + " (" + rangeShort(start, end) + ")";
    $("#timeSlot").value = start + "~" + end;
    $("#dateLabel").classList.remove("invalid");
    $("#calendarHint").textContent = fmtShort(k) + " " + label + " (" + rangeShort(start, end) + ")로 선택되었습니다.";
    $("#calendarHint").classList.remove("is-error");
  }

  function selectTime(start) {
    if (!state.selectedDate) return;
    var slot = slotByStart(state.selectedDate, start);
    if (!slot || slotState(state.selectedDate, slot) !== "open") return;
    state.selectedStart = start;
    renderTimeSlots();
    applySelectedTime();
    $("#timeslotHint").classList.remove("is-error");
    clearFormStatus();

    // 선택하면 바로 신청서로 이동
    var form = $("#bookingForm");
    if (form) {
      form.scrollIntoView({ behavior: "smooth", block: "center" });
      var name = $("#name");
      if (name) window.setTimeout(function () { name.focus({ preventScroll: true }); }, 350);
    }
  }

  function scrollToBooking() {
    var el = $("#booking");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------- 신청 내역 (localStorage) ---------- */
  function loadStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveStore(arr) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(arr)); } catch (e) { /* 저장 불가 환경 */ }
  }

  function renderMy() {
    var arr = loadStore().sort(function (a, b) { return (b.createdAt || "").localeCompare(a.createdAt || ""); });
    $("#myCount").textContent = arr.length + "건";
    var list = $("#myList");
    var sec = $("#my");
    if (!arr.length) {
      list.innerHTML = "";
      if (sec) sec.hidden = true;
      return;
    }
    if (sec) sec.hidden = false;
    list.innerHTML = arr.map(function (r) {
      return (
        '<li class="my-item" data-id="' + esc(r.id) + '">' +
          '<div class="my-main">' +
            '<p class="my-title">' + esc(fmtLong(r.date)) + " " + esc(rangeLabel(r.start, r.end)) +
              ' <span class="chip chip-soft">' + esc(r.people) + "명</span></p>" +
            '<p class="my-sub">' + esc(r.name) + " · " + esc(r.place) + "</p>" +
            (r.memo ? '<p class="my-sub my-memo">' + esc(r.memo) + "</p>" : "") +
          "</div>" +
          '<div class="my-actions">' +
            '<a class="btn btn-ghost btn-sm" href="' + esc(gcalUrlOf(r)) + '" target="_blank" rel="noopener noreferrer">캘린더</a>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-ics="' + esc(r.id) + '">.ics</button>' +
            '<button type="button" class="btn btn-ghost btn-sm btn-danger" data-del="' + esc(r.id) + '">삭제</button>' +
          "</div>" +
        "</li>"
      );
    }).join("");
  }

  /* ---------- 날짜 → 캘린더 ---------- */
  function utcStamp(dateKey, hm) {
    var p = dateKey.split("-").map(Number);
    var t = hm.split(":").map(Number);
    var dt = new Date(Date.UTC(p[0], p[1] - 1, p[2], t[0] - 9, t[1]));  // KST → UTC
    return dt.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  }

  function eventTitle(r) {
    return cfg.program.label + " (" + (r.hours || hoursOf(r.start, r.end)) + "시간) — " + r.name;
  }
  function eventDetails(r) {
    var lines = [
      cfg.program.name + " " + cfg.program.label + " " + (r.hours || hoursOf(r.start, r.end)) + "시간 수업 예약",
      "신청자: " + r.name,
      "인원: " + r.people + "명",
      "수업 시간: " + rangeLabel(r.start, r.end) + " (" + (r.hours || hoursOf(r.start, r.end)) + "시간)",
      "수업 장소: " + r.place
    ];
    if (r.memo) lines.push("희망 내용: " + r.memo);
    lines.push("구분: " + cfg.program.label + " (" + cfg.program.name + ")");
    return lines.join("\n");
  }

  function gcalUrlOf(r) {
    var q = [
      "action=TEMPLATE",
      "text=" + encodeURIComponent(eventTitle(r)),
      "dates=" + utcStamp(r.date, r.start) + "/" + utcStamp(r.date, r.end),
      "details=" + encodeURIComponent(eventDetails(r)),
      "location=" + encodeURIComponent(r.place),
      "ctz=" + encodeURIComponent("Asia/Seoul")
    ];
    return "https://calendar.google.com/calendar/render?" + q.join("&");
  }

  function icsEscape(s) {
    return String(s == null ? "" : s)
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\r?\n/g, "\\n");
  }
  function icsFold(line) {
    var enc = new TextEncoder();
    var parts = [];
    var cur = "";
    var limit = 73;  // 첫 줄 75옥텟 − CRLF 여유
    Array.from(line).forEach(function (ch) {
      if (enc.encode(cur + ch).length > limit) {
        parts.push(cur);
        cur = "";
        limit = 72;  // 이어지는 줄은 앞의 공백 1옥텟을 더 씀
      }
      cur += ch;
    });
    parts.push(cur);
    return parts.join("\r\n ");
  }

  function icsOf(r) {
    var local = function (hm) { return r.date.replace(/-/g, "") + "T" + hm.replace(":", "") + "00"; };
    var lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//digital-baeumteo//KO",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VTIMEZONE",
      "TZID:Asia/Seoul",
      "X-LIC-LOCATION:Asia/Seoul",
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      "TZOFFSETFROM:+0900",
      "TZOFFSETTO:+0900",
      "TZNAME:KST",
      "END:STANDARD",
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      "UID:" + r.id + "@patrickdfg.github.io",
      "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""),
      "DTSTART;TZID=Asia/Seoul:" + local(r.start),
      "DTEND;TZID=Asia/Seoul:" + local(r.end),
      "SUMMARY:" + icsEscape(eventTitle(r)),
      "LOCATION:" + icsEscape(r.place),
      "DESCRIPTION:" + icsEscape(eventDetails(r)),
      "STATUS:CONFIRMED",
      "TRANSP:OPAQUE",
      "END:VEVENT",
      "END:VCALENDAR"
    ];
    return lines.map(icsFold).join("\r\n") + "\r\n";
  }

  function downloadIcs(r) {
    var blob = new Blob([icsOf(r)], { type: "text/calendar;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "digital-baeumteo-" + r.date + "-" + (r.start || "1000").replace(":", "") + ".ics";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ---------- 완료 화면 ---------- */
  function showDone(r) {
    var dl = $("#doneSummary");
    dl.innerHTML = [
      ["수업 날짜", fmtLong(r.date)],
      ["수업 시간", rangeLabel(r.start, r.end) + " (" + (r.hours || hoursOf(r.start, r.end)) + "시간)"],
      ["수업 장소", r.place],
      ["신청자", r.name + " · " + r.people + "명"],
      ["연락처", r.phone]
    ].concat(r.memo ? [["희망 내용", r.memo]] : []).map(function (row) {
      return "<div><dt>" + esc(row[0]) + "</dt><dd>" + esc(row[1]) + "</dd></div>";
    }).join("");

    var gcal = $("#gcalBtn");
    gcal.href = gcalUrlOf(r);
    $("#icsBtn").onclick = function () { downloadIcs(r); };

    var done = $("#done");
    done.hidden = false;
    done.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  /* ---------- 폼 ---------- */
  function setFieldError(id, msg) {
    var input = $("#" + id);
    var box = document.querySelector('[data-error-for="' + id + '"]');
    if (input) {
      input.classList.toggle("invalid", !!msg);
      input.setAttribute("aria-invalid", msg ? "true" : "false");
    }
    if (box) box.textContent = msg || "";
  }

  function clearFormStatus() {
    var el = $("#formStatus");
    el.textContent = "";
    el.className = "form-status";
  }
  function setFormStatus(msg, kind) {
    var el = $("#formStatus");
    el.textContent = msg;
    el.className = "form-status" + (kind ? " is-" + kind : "");
  }

  function collect() {
    var name = $("#name").value.trim();
    var phoneRaw = $("#phone").value.trim();
    var phoneDigits = phoneRaw.replace(/[^0-9]/g, "");
    var place = $("#place").value.trim();
    var memo = $("#memo").value.trim();
    var peopleRaw = $("#people").value.trim();
    var peopleNum = Number(peopleRaw);

    var ok = true;
    if (!name) { setFieldError("name", "성함을 입력해 주세요."); ok = false; }
    else setFieldError("name", "");

    if (!phoneDigsValid(phoneDigits)) {
      setFieldError("phone", "휴대폰 번호를 정확히 입력해 주세요. (예: 010-1234-5678)");
      ok = false;
    } else setFieldError("phone", "");

    if (!peopleRaw || !isFinite(peopleNum) || peopleNum < 1 || Math.floor(peopleNum) !== peopleNum) {
      setFieldError("people", "신청 인원을 1명 이상 숫자로 입력해 주세요.");
      ok = false;
    } else if (peopleNum > (cfg.maxPeople || 30)) {
      setFieldError("people", "신청 인원은 " + (cfg.maxPeople || 30) + "명까지 입력할 수 있습니다. 더 많으면 메모에 적어 주세요.");
      ok = false;
    } else setFieldError("people", "");

    if (!state.selectedDate) {
      setFormStatus("달력에서 수업 날짜를 먼저 선택해 주세요.", "error");
      $("#calendarHint").textContent = "달력에서 날짜를 먼저 선택해 주세요.";
      $("#calendarHint").classList.add("is-error");
      scrollToBooking();
      ok = false;
    } else if (parseKey(state.selectedDate) < earliestBookable(kstToday())) {
      // 페이지를 열어 둔 사이 날짜가 가까워진 경우까지 제출 직전에 한국 시간 기준으로 다시 확인한다
      state.selectedDate = null;
      state.selectedStart = null;
      var soonPanel = $("#selectedSlot");
      if (soonPanel) soonPanel.hidden = true;
      $("#dateLabel").value = "";
      $("#timeSlot").value = "";
      refreshToday();
      setFormStatus(tooSoonMessage(), "error");
      showTooSoonHint();
      scrollToBooking();
      ok = false;
    } else if (!state.selectedStart) {
      setFormStatus("수업 시간을 먼저 선택해 주세요. 달력 아래 시간 버튼에서 고를 수 있습니다.", "error");
      $("#timeslotHint").classList.add("is-error");
      scrollToBooking();
      ok = false;
    }

    return {
      ok: ok,
      name: name,
      phone: phoneRaw,
      phoneDigits: phoneDigits,
      people: String(peopleNum),
      place: place,
      memo: memo
    };
  }

  function phoneDigsValid(d) {
    return /^0\d{8,10}$/.test(d) || /^82\d{9,11}$/.test(d);
  }

  // ‘이 과정으로 예약’으로 채운 메모에서 과정명을 꺼낸다 (예: "No.12 스마트폰 기초 과정으로 신청합니다.")
  function courseFromMemo(memo) {
    var m = String(memo || "").match(/No\.\s*\d+\s+(.+?)\s*과정으로\s*신청합니다\./);
    return m ? m[1].trim() : "";
  }

  function postJson(url, body) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data || {} };
      });
    });
  }

  /* ---------- 새 접수 알림 (이메일 — FormSubmit) ---------- */
  // 받는 메일은 config.js 의 notify.email 한 곳에서 정한다. (텔레그램 알림은 Worker 의 시크릿으로만 보냄)
  function notifyEmail() {
    return String((cfg.notify && cfg.notify.email) || (cfg.form && cfg.form.fallbackEmail) || "").trim();
  }
  function formEndpoint() {
    var custom = cfg.form && cfg.form.endpoint ? String(cfg.form.endpoint).trim() : "";
    if (custom) return custom;
    var email = notifyEmail();
    return email ? "https://formsubmit.co/ajax/" + email : "";
  }

  // FormSubmit 접수 메일 — 실패하면 잠시 뒤 한 번만 다시 보낸다(일시적 네트워크 오류 대비)
  function sendNotifyMail(endpoint, payload) {
    function once() {
      return postJson(endpoint, payload).then(function (res) {
        var success = String(res.data && res.data.success).toLowerCase() === "true";
        if (success) return { ok: true };
        var msg = String((res.data && (res.data.message || res.data.error)) || "");
        return { ok: false, activation: /activat/i.test(msg), message: msg || "failed" };
      });
    }
    return once().catch(function () { return { ok: false, activation: false, message: "failed" }; })
      .then(function (first) {
        if (first.ok || first.activation) return first;   // 인증 안내면 재시도해도 같다
        return new Promise(function (resolve) { setTimeout(resolve, 900); })
          .then(once)
          .catch(function () { return first; });
      });
  }

  // 오래 응답이 없는 요청은 화면이 계속 기다리지 않게 시간을 정해 둔다 (요청 자체는 백그라운드에서 계속 진행)
  function withTimeout(promise, ms, fallback) {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(fallback); } }, ms);
      promise.then(function (v) { if (!done) { done = true; clearTimeout(timer); resolve(v); } },
        function () { if (!done) { done = true; clearTimeout(timer); resolve(fallback); } });
    });
  }

  function handleSubmit(ev) {
    ev.preventDefault();
    clearFormStatus();

    var data = collect();
    if (!data.ok) return;

    var dateKey = state.selectedDate;
    var start = state.selectedStart;
    var slot = slotByStart(dateKey, start);
    var end = slot ? slot.end : addMin(start, SLOT);
    var hours = hoursOf(start, end);
    var place = data.place || cfg.classArea.fallbackPlace;
    var slotKey = (slot && slot.key) ? slot.key : (mins(start) < 12 * 60 ? "am" : "pm");
    var btn = $("#submitBtn");

    var record = {
      id: "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      date: dateKey,
      start: start,
      end: end,
      hours: hours,
      name: data.name,
      phone: data.phone,
      people: data.people,
      place: place,
      memo: data.memo,
      createdAt: new Date().toISOString()
    };

    var payload = {
      _subject: cfg.form.subjectPrefix + " " + fmtShort(dateKey) + " " + rangeLabel(start, end) + " - " + data.name,
      _template: "table",
      _captcha: "false",
      "성함": data.name,
      "연락처": data.phone,
      "신청 인원": data.people + "명",
      "수업 날짜": fmtLong(dateKey),
      "수업 시간": rangeLabel(start, end) + " (" + hours + "시간)",
      "수업 장소": place,
      "희망 내용": data.memo || "-",
      "접수 시각": new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })
    };

    btn.disabled = true;
    btn.textContent = "보내는 중…";
    setFormStatus("예약 신청서를 보내고 있습니다…");

    // 예약 DB 저장(codemaru.kr Worker)과 담당자 메일 알림(FormSubmit)을 함께 보낸다.
    var apiBase = cfg.api && cfg.api.base ? String(cfg.api.base).replace(/\/$/, "") : "";
    var dbRequest = apiBase
      ? postJson(apiBase + "/api/degital/bookings", {
          name: data.name,
          phone: data.phone,
          org: data.place || "",
          course: courseFromMemo(data.memo),
          date: dateKey,
          slot: slotKey,
          headcount: Number(data.people),
          memo: data.memo
        }).catch(function () { return { ok: false, status: 0, data: {} }; })
      : Promise.resolve({ ok: false, status: 0, data: {} });

    var endpoint = formEndpoint();
    var mailRequest = endpoint
      ? withTimeout(
          sendNotifyMail(endpoint, payload),
          8000, { ok: false, timeout: true, activation: false }
        )
      : Promise.resolve({ ok: false, activation: false, message: "no-endpoint" });

    Promise.all([dbRequest, mailRequest])
      .then(function (results) {
        var db = results[0] || { ok: false, status: 0, data: {} };
        var mail = results[1] || { ok: false };

        // 이미 확정된 시간(서버 409)이면 저장하지 않고 안내만 한다
        if (db.status === 409) {
          setFormStatus((db.data && db.data.error) || "이미 확정된 시간이에요. 다른 날짜·시간을 선택해 주세요.", "error");
          loadRemoteSchedule();
          return;
        }

        if (db.ok || mail.ok) {
          if (db.ok && db.data && db.data.id) record.id = db.data.id;
          var arr = loadStore();
          arr.push(record);
          saveStore(arr);
          renderMy();
          showDone(record);
          setFormStatus("접수되었습니다. 확인 후 연락드립니다.", "ok");
          if (db.ok) loadRemoteSchedule();   // 방금 넣은 신청 자리를 달력에 '예약'으로 바로 보이게

          $("#place").value = "";
          $("#memo").value = "";
          $("#people").value = "1";
          return;
        }

        var isActivation = !!mail.activation;
        var mailTo = notifyEmail();
        var subject = payload._subject;
        var body = Object.keys(payload).filter(function (k) { return k.charAt(0) !== "_"; })
          .map(function (k) { return k + ": " + payload[k]; }).join("\n");
        var mailto = mailTo ? "mailto:" + mailTo + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body) : "";

        setFormStatus(
          (isActivation
            ? "예약 접수 메일 인증이 아직 완료되지 않았습니다. "
            : "지금은 신청서를 보내지 못했습니다. ") +
          "아래 ‘메일로 보내기’로 신청하시거나 잠시 후 다시 시도해 주세요. ",
          "error"
        );
        var el = $("#formStatus");
        if (mailto) {
          var a = document.createElement("a");
          a.href = mailto;
          a.className = "inline-link";
          a.textContent = "메일로 보내기";
          el.appendChild(a);
        }
      })
      .then(function () {
        btn.disabled = false;
        btn.textContent = "예약 신청서 보내기";
      });
  }

  /* ---------- 공유 / 복사 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $("#toast");
    el.textContent = msg;
    el.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("is-show"); }, 2400);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); resolve(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }

  function shareUrl(which) {
    var url = location.origin + location.pathname;
    if (which === "schedule") url += "#schedule";
    return url;
  }

  function sharePage(which) {
    var url = shareUrl(which);
    var shareData = {
      title: "디지털배움터 예약",
      text: "디지털배움터 2시간 수업 시간표와 예약 안내입니다. (수업 진행: 문경 지역)",
      url: url
    };
    if (navigator.share) {
      navigator.share(shareData).catch(function (err) {
        if (err && err.name === "AbortError") return;
        copyText(url).then(function () { toast("링크를 복사했습니다."); }).catch(function () { toast("주소창의 링크를 복사해 주세요."); });
      });
      return;
    }
    copyText(url).then(function () { toast("링크를 복사했습니다. 카카오톡에 붙여넣으세요."); })
      .catch(function () { toast("주소창의 링크를 복사해 주세요."); });
  }

  /* ---------- 선택적: Apps Script 예약 현황 ---------- */
  var capacityByDate = {};
  function syncAvailability() {
    if (!cfg.appsScriptUrl) return;
    fetch(cfg.appsScriptUrl, { method: "GET" })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        capacityByDate = {};
        (data.booked || []).forEach(function (b) {
          if (b.capacity && b.count >= b.capacity) capacityByDate[b.date] = true;
        });
        buildCalendar();
      })
      .catch(function () { /* 연결 전에는 조용히 무시 */ });
  }

  /* ---------- 이벤트 연결 ---------- */
  function bind() {
    $("#calendarGrid").addEventListener("click", function (ev) {
      var cell = ev.target.closest(".day");
      if (!cell) return;
      if (cell.classList.contains("is-off")) {
        $("#calendarHint").textContent = "일요일은 휴무입니다. 다른 날짜를 선택해 주세요.";
        $("#calendarHint").classList.add("is-error");
        return;
      }
      if (cell.classList.contains("is-soon")) {
        // 최소 3일 전 신청 제한 안내 (오늘~3일 전 날짜)
        refreshToday();
        showTooSoonHint(cell.getAttribute("data-date"));
        return;
      }
      if (cell.disabled) return;
      selectDate(cell.getAttribute("data-date"));
    });

    $("#bookingForm").addEventListener("submit", handleSubmit);

    $("#timeSlots").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-start]");
      if (!btn || btn.disabled) return;
      selectTime(btn.getAttribute("data-start"));
    });

    $("#people").addEventListener("input", function () {
      var v = $("#people").value.trim();
      var n = Number(v);
      setFieldError("people", v && isFinite(n) && n >= 1 && Math.floor(n) === n ? "" : "신청 인원을 1명 이상 숫자로 입력해 주세요.");
    });

    $("#againBtn").addEventListener("click", function () {
      $("#done").hidden = true;
      scrollToBooking();
    });

    $("#shareTop").addEventListener("click", function () { sharePage("page"); });
    $("#myList").addEventListener("click", function (ev) {
      var del = ev.target.closest("[data-del]");
      var ics = ev.target.closest("[data-ics]");
      if (!del && !ics) return;
      var arr = loadStore();
      if (del) {
        var id = del.getAttribute("data-del");
        var target = arr.filter(function (r) { return r.id === id; })[0];
        if (!target) return;
        if (!window.confirm(fmtLong(target.date) + " " + target.start + " 신청 내역을 이 브라우저에서 지울까요?\n(접수된 예약 자체는 취소되지 않습니다.)")) return;
        saveStore(arr.filter(function (r) { return r.id !== id; }));
        renderMy();
        toast("목록에서 지웠습니다.");
        return;
      }
      if (ics) {
        var rec = arr.filter(function (r) { return r.id === ics.getAttribute("data-ics"); })[0];
        if (rec) downloadIcs(rec);
      }
    });

    $("#year").textContent = new Date().getFullYear();
  }

  /* ---------- 시작 ---------- */
  function init() {
    initConfirmed();
    buildCalendar();
    renderRuleNote();
    renderConfirmed();
    renderMy();
    renderTimeSlots();
    bind();
    syncAvailability();
    loadRemoteSchedule();   // D1 의 확정 일정을 불러와 달력에 실시간 반영
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) {
        refreshToday();   // 자정이 지나 '오늘'이 바뀌었을 수 있다
        loadRemoteSchedule();
      }
    });

    // URL에 날짜가 있으면 바로 선택 (?date=2026-12-17)
    var m = location.search.match(/[?&]date=(\d{4}-\d{2}-\d{2})/);
    if (m) {
      var d = parseKey(m[1]);
      if (state.gridDays.some(function (x) { return keyOf(x) === m[1]; })) {
        if (isSoon(d)) showTooSoonHint(m[1]);
        else if (isBookable(d)) selectDate(m[1]);
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

/* ==========================================================================
   상단 카테고리 탭(수업 예약 / 홍보 안내 / 주요 커리큘럼) + 리플렛 크게 보기
   ========================================================================== */
(function () {
  "use strict";

  var tabButtons = Array.prototype.slice.call(document.querySelectorAll("[data-tab]"));
  var panels = {
    booking: document.getElementById("panelBooking"),
    promo: document.getElementById("panelPromo"),
    curriculum: document.getElementById("panelCurriculum")
  };
  // 탭 이름 → 그 탭의 제목 요소(탭을 바꿀 때 초점을 옮겨 둔다)
  var titles = {
    booking: "booking-title",
    promo: "promo-title",
    curriculum: "curriculum-title"
  };
  if (!tabButtons.length || !panels.booking) return;

  var current = "booking";

  function activate(name, opts) {
    if (!panels[name]) name = "booking";
    var changed = name !== current;
    current = name;

    tabButtons.forEach(function (btn) {
      var on = btn.getAttribute("data-tab") === name;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
    });

    Object.keys(panels).forEach(function (key) {
      if (panels[key]) panels[key].hidden = key !== name;
    });

    if (opts && opts.hash) {
      var hash = "#" + name;
      if (location.hash !== hash) {
        try { history.replaceState(null, "", hash); } catch (e) { /* 무시 */ }
      }
    }

    if (!changed) return;
    if (opts && opts.silent) return;

    // 탭을 바꾸면 화면 맨 위부터 보여 준다.
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      window.scrollTo(0, 0);
    }
    if (opts && opts.focus) {
      var target = document.getElementById(titles[name] || "booking-title");
      if (target) {
        target.setAttribute("tabindex", "-1");
        target.focus({ preventScroll: true });
      }
    }
  }

  // 다른 블록(주요 커리큘럼의 ‘이 과정으로 예약’)에서도 탭을 바꿀 수 있게 열어 둔다.
  window.degitalTabs = { activate: activate };

  tabButtons.forEach(function (btn, i) {
    btn.addEventListener("click", function () {
      activate(btn.getAttribute("data-tab"), { hash: true });
    });
    btn.addEventListener("keydown", function (ev) {
      var next = null;
      if (ev.key === "ArrowRight") next = tabButtons[(i + 1) % tabButtons.length];
      else if (ev.key === "ArrowLeft") next = tabButtons[(i - 1 + tabButtons.length) % tabButtons.length];
      else if (ev.key === "Home") next = tabButtons[0];
      else if (ev.key === "End") next = tabButtons[tabButtons.length - 1];
      if (!next) return;
      ev.preventDefault();
      next.focus();
      activate(next.getAttribute("data-tab"), { hash: true });
    });
  });

  Array.prototype.slice.call(document.querySelectorAll("[data-goto]")).forEach(function (btn) {
    btn.addEventListener("click", function () {
      activate(btn.getAttribute("data-goto"), { hash: true });
    });
  });

  function fromHash() {
    var name = (location.hash || "").replace("#", "");
    if (panels[name]) activate(name, { silent: true });
  }
  window.addEventListener("hashchange", fromHash);
  fromHash();

  /* ---------- 리플렛 크게 보기 ---------- */
  var thumbs = Array.prototype.slice.call(document.querySelectorAll("[data-zoom]"));
  if (!thumbs.length) return;

  var box = null, stage = null, img = null, caption = null, counter = null, orig = null;
  var prevBtn = null, nextBtn = null, closeBtn = null, hint = null;
  var SPLIT_QUERY = "(max-width: 900px)";
  var items = [], index = 0, lastFocus = null, zoomed = false;

  function isSmall() {
    try { return window.matchMedia(SPLIT_QUERY).matches; }
    catch (e) { return window.innerWidth <= 900; }
  }

  // 모바일에서는 뒷면 리플렛을 접힘선에서 자른 두 장으로 각각 열어 준다.
  function buildItems() {
    var list = [];
    thumbs.forEach(function (btn) {
      var full = btn.getAttribute("data-zoom");
      var split = btn.getAttribute("data-zoom-split");
      var fullCaption = btn.getAttribute("data-caption") || "";
      if (isSmall() && split) {
        var srcs = split.split("|");
        var caps = (btn.getAttribute("data-caption-split") || "").split("|");
        srcs.forEach(function (src, k) {
          if (!src) return;
          list.push({ src: src, caption: (caps[k] || fullCaption).trim(), button: btn });
        });
      } else {
        list.push({ src: full, caption: fullCaption, button: btn });
      }
    });
    return list;
  }

  function resetZoom() {
    zoomed = false;
    if (!stage) return;
    stage.classList.remove("is-zoomed");
    img.style.width = "";
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
  }

  // 누르면 한 단계 확대하고, 그 상태에서 손가락·마우스로 밀어 볼 수 있게 한다.
  function toggleZoom() {
    if (!stage || !img || !img.naturalWidth) return;
    if (zoomed) { resetZoom(); return; }
    var shown = img.getBoundingClientRect().width;
    if (!shown) return;
    var target = Math.min(img.naturalWidth, Math.round(shown * 2.4));
    if (target < shown * 1.2) return;
    zoomed = true;
    stage.classList.add("is-zoomed");
    img.style.width = target + "px";
    stage.scrollLeft = Math.max(0, (target - stage.clientWidth) / 2);
    var tall = img.getBoundingClientRect().height;
    stage.scrollTop = Math.max(0, (tall - stage.clientHeight) / 2);
  }

  function build() {
    box = document.createElement("div");
    box.className = "lightbox";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "리플렛 크게 보기");
    box.hidden = true;
    box.innerHTML =
      '<button type="button" class="lightbox-close" aria-label="닫기">✕</button>' +
      '<button type="button" class="lightbox-nav lightbox-prev" aria-label="이전 이미지">‹</button>' +
      '<div class="lightbox-stage"><img class="lightbox-img" alt="" draggable="false"></div>' +
      '<button type="button" class="lightbox-nav lightbox-next" aria-label="다음 이미지">›</button>' +
      '<div class="lightbox-foot">' +
        '<p class="lightbox-caption"></p>' +
        '<a class="lightbox-orig" target="_blank" rel="noopener noreferrer">원본 크기로 열기</a>' +
        '<span class="lightbox-hint">이미지를 누르면 확대되어 밀어 볼 수 있습니다</span>' +
      '</div>';
    document.body.appendChild(box);

    stage = box.querySelector(".lightbox-stage");
    img = box.querySelector(".lightbox-img");
    caption = box.querySelector(".lightbox-caption");
    orig = box.querySelector(".lightbox-orig");
    hint = box.querySelector(".lightbox-hint");
    closeBtn = box.querySelector(".lightbox-close");
    prevBtn = box.querySelector(".lightbox-prev");
    nextBtn = box.querySelector(".lightbox-next");

    closeBtn.addEventListener("click", close);
    prevBtn.addEventListener("click", function () { show(index - 1); });
    nextBtn.addEventListener("click", function () { show(index + 1); });
    img.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleZoom();
    });
    box.addEventListener("click", function (ev) {
      if (ev.target === box || ev.target === stage) close();
    });
  }

  function show(i) {
    if (!items.length) return;
    if (i < 0) i = items.length - 1;
    if (i >= items.length) i = 0;
    index = i;
    var item = items[i];
    resetZoom();
    img.src = item.src;
    img.alt = item.caption;
    caption.innerHTML = "";
    caption.appendChild(document.createTextNode(item.caption));
    var n = document.createElement("span");
    n.textContent = " · " + (i + 1) + " / " + items.length;
    caption.appendChild(n);
    orig.href = item.src;
    var single = items.length < 2;
    prevBtn.hidden = single;
    nextBtn.hidden = single;
  }

  function open(btn) {
    if (!box) build();
    items = buildItems();
    var start = 0;
    for (var k = 0; k < items.length; k++) {
      if (items[k].button === btn) { start = k; break; }
    }
    lastFocus = btn || document.activeElement;
    show(start);
    box.hidden = false;
    document.body.classList.add("is-locked");
    closeBtn.focus({ preventScroll: true });
  }

  function close() {
    if (!box) return;
    box.hidden = true;
    resetZoom();
    img.removeAttribute("src");
    document.body.classList.remove("is-locked");
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  thumbs.forEach(function (btn) {
    btn.addEventListener("click", function () { open(btn); });
  });

  window.addEventListener("resize", function () {
    if (!box || box.hidden) return;
    resetZoom();
  });

  document.addEventListener("keydown", function (ev) {
    if (!box || box.hidden) return;
    if (ev.key === "Escape") { ev.preventDefault(); close(); }
    else if (ev.key === "ArrowRight") { ev.preventDefault(); show(index + 1); }
    else if (ev.key === "ArrowLeft") { ev.preventDefault(); show(index - 1); }
  });
})();

/* ==========================================================================
   주요 커리큘럼 탭 — 과정 카드 그리기 · 과정구분 필터 · 검색 · 이 과정으로 예약
   ========================================================================== */
(function () {
  "use strict";

  var list = Array.isArray(window.CURRICULUM) ? window.CURRICULUM : [];
  var grid = document.getElementById("curriGrid");
  if (!grid || !list.length) return;

  var filterButtons = Array.prototype.slice.call(document.querySelectorAll("[data-curri-filter]"));
  var searchInput = document.getElementById("curriSearch");
  var statusEl = document.getElementById("curriStatus");
  var emptyEl = document.getElementById("curriEmpty");

  var TYPE_CLASS = { "기초": "is-basic", "생활": "is-life", "심화": "is-deep" };
  var active = "전체";
  var query = "";
  var toastTimer = null;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function cardHtml(c) {
    var points = c.items.map(function (t) {
      return "<li>" + esc(t) + "</li>";
    }).join("");
    return '<li class="curri-card" data-type="' + esc(c.type) + '">' +
        '<div class="curri-card-head">' +
          '<span class="curri-no">No.' + pad2(c.no) + "</span>" +
          '<span class="curri-badge ' + (TYPE_CLASS[c.type] || "is-basic") + '">' + esc(c.type) + "</span>" +
        "</div>" +
        '<h3 class="curri-name">' + esc(c.name) + "</h3>" +
        '<ul class="curri-points">' + points + "</ul>" +
        '<button type="button" class="curri-book" data-book="' + c.no + '">' +
          '<span>이 과정으로 예약</span><span aria-hidden="true">→</span>' +
        "</button>" +
      "</li>";
  }

  function matches(c) {
    if (active !== "전체" && c.type !== active) return false;
    if (!query) return true;
    var words = query.split(/\s+/).filter(Boolean);
    var hay = (c.name + " " + c.items.join(" ")).toLowerCase();
    return words.every(function (w) { return hay.indexOf(w.toLowerCase()) !== -1; });
  }

  function render() {
    var shown = list.filter(matches);
    grid.innerHTML = shown.map(cardHtml).join("");
    grid.style.display = shown.length ? "" : "none";

    var parts = [];
    if (active !== "전체") parts.push(active);
    if (query) parts.push("‘" + query + "’");
    statusEl.textContent = parts.length
      ? parts.join(" · ") + " — " + shown.length + "개 과정"
      : "전체 " + list.length + "개 과정";

    emptyEl.hidden = shown.length > 0;
  }

  // 필터 버튼의 숫자를 자료에서 직접 세어 채운다.
  filterButtons.forEach(function (btn) {
    var f = btn.getAttribute("data-curri-filter");
    var n = f === "전체" ? list.length : list.filter(function (c) { return c.type === f; }).length;
    var num = btn.querySelector(".curri-chip-n");
    if (num) num.textContent = n;
  });

  filterButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      active = btn.getAttribute("data-curri-filter") || "전체";
      filterButtons.forEach(function (b) {
        var on = b === btn;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      render();
    });
  });

  if (searchInput) {
    searchInput.addEventListener("input", function () {
      query = searchInput.value.trim();
      render();
    });
    searchInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && searchInput.value) {
        ev.preventDefault();
        searchInput.value = "";
        query = "";
        render();
      }
    });
  }

  function showToast(msg) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.classList.remove("is-show"); }, 2800);
  }

  // 카드의 ‘이 과정으로 예약’ — 예약 탭으로 옮기고 신청서 메모에 과정명을 채운다.
  function bookCourse(course) {
    var tabs = window.degitalTabs;
    if (tabs && tabs.activate) tabs.activate("booking", { hash: true });
    else {
      var tabBtn = document.getElementById("tabBooking");
      if (tabBtn) tabBtn.click();
    }

    var memo = document.getElementById("memo");
    var line = "No." + course.no + " " + course.name + " 과정으로 신청합니다.";
    if (memo) {
      var now = (memo.value || "").trim();
      if (now.indexOf(line) === -1) {
        memo.value = now ? now + "\n" + line : line;
        try { memo.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) { /* 무시 */ }
      }
    }

    window.setTimeout(function () {
      if (!memo) return;
      try { memo.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { /* 무시 */ }
      try { memo.focus({ preventScroll: true }); } catch (e) { /* 무시 */ }
      memo.classList.add("is-flash");
      window.setTimeout(function () { memo.classList.remove("is-flash"); }, 2400);
      showToast("‘" + course.name + "’ 과정을 메모에 담았습니다. 날짜와 시간을 골라 주세요.");
    }, 420);
  }

  grid.addEventListener("click", function (ev) {
    var node = ev.target;
    while (node && node !== grid) {
      if (node.getAttribute && node.getAttribute("data-book")) {
        var no = parseInt(node.getAttribute("data-book"), 10);
        for (var i = 0; i < list.length; i++) {
          if (list[i].no === no) { bookCourse(list[i]); return; }
        }
        return;
      }
      node = node.parentNode;
    }
  });

  render();
})();
