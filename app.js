/* ==========================================================================
   경북도청 디지털배움터 시간표 · 수업 예약 — app.js
   외부 라이브러리 없이 동작하는 단일 정적 앱입니다.
   ========================================================================== */
(function () {
  "use strict";

  var cfg = window.SITE_CONFIG;
  var STORE_KEY = "baeumteo.reservations.v1";
  var WD = ["일", "월", "화", "수", "목", "금", "토"];
  var MS_DAY = 86400000;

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
  function daySlots(dow, duration) {
    var d = dayOf(dow);
    return (d && d.slots && d.slots[duration]) ? d.slots[duration].slice() : [];
  }
  function dayWindow(dow) {
    var d = dayOf(dow);
    if (!d) return null;
    var starts = (d.slots[120] || []).concat(d.slots[180] || []);
    if (!starts.length) return null;
    var startMin = Math.min.apply(null, starts.map(mins));
    var ends = (d.slots[120] || []).map(function (x) { return mins(x) + 120; })
      .concat((d.slots[180] || []).map(function (x) { return mins(x) + 180; }));
    return { start: formatHM(startMin), end: formatHM(Math.max.apply(null, ends)) };
  }
  function formatHM(m) { return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
  function t12(hm) {
    var p = hm.split(":").map(Number);
    var ap = p[0] < 12 ? "오전" : "오후";
    var h12 = p[0] % 12; if (h12 === 0) h12 = 12;
    return { ap: ap, time: h12 + ":" + pad(p[1]) };
  }
  function fmtTime12(hm) { var t = t12(hm); return t.ap + " " + t.time; }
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
    today: startOfDay(new Date()),
    gridStart: null,
    gridDays: [],
    selectedDate: null,      // YYYY-MM-DD
    selectedStart: null,     // "16:00"
    duration: (cfg.defaultDuration || 120),
    confirmed: [],           // [{date,start,end,place,note}]
    confirmedByDate: {}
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
  }

  function renderConfirmed() {
    var ul = $("#confirmedList");
    var empty = $("#confirmedEmpty");
    $("#confirmedCount").textContent = state.confirmed.length + "건";

    if (!state.confirmed.length) {
      ul.innerHTML = "";
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    ul.innerHTML = state.confirmed.map(function (b) {
      var d = parseKey(b.date);
      return (
        '<li class="confirmed-item">' +
          '<div class="confirmed-date" aria-hidden="true">' +
            '<span class="confirmed-md">' + (d.getMonth() + 1) + "." + pad(d.getDate()) + "</span>" +
            '<span class="confirmed-wd">' + WD[d.getDay()] + "</span>" +
          "</div>" +
          '<div class="confirmed-body">' +
            '<p class="confirmed-time">' + esc(rangeLabel(b.start, b.end)) +
              ' <span class="chip chip-ok">' + esc(b.note || "예약 확정") + "</span></p>" +
            '<p class="confirmed-place">' + esc(b.place || cfg.classArea.fallbackPlace) + "</p>" +
            '<p class="confirmed-sub">' + esc(fmtLong(b.date)) + " · " + hoursOf(b.start, b.end) + "시간</p>" +
          "</div>" +
        "</li>"
      );
    }).join("");
  }

  /* ---------- 주간 시간표 카드 ---------- */
  function nextAvailableForDow(dow) {
    for (var i = 0; i < 400; i++) {
      var d = addDays(state.today, i);
      if (d.getDay() !== dow) continue;
      if (isBookable(d)) return d;
    }
    return null;
  }

  function renderWeekGrid() {
    var order = [1, 2, 3, 4, 5, 6, 0];
    var html = order.map(function (dow) {
      var day = dayOf(dow);
      if (!day) {
        return (
          '<article class="week-card week-card-off">' +
            '<div class="week-card-top"><span class="week-name">일요일</span><span class="chip chip-muted">휴무</span></div>' +
            '<p class="week-time week-time-off">수업 없음</p>' +
            '<p class="week-meta">일요일은 예약할 수 없습니다.</p>' +
          "</article>"
        );
      }
      var next = nextAvailableForDow(dow);
      var confirmedHere = state.confirmed.filter(function (b) {
        return parseKey(b.date).getDay() === dow && parseKey(b.date) >= state.today;
      });
      var meta = next
        ? "가장 빠른 날짜 " + fmtShort(keyOf(next)) + " · 4주간 " + availableCountForDow(dow) + "회"
        : "4주 안에 예약 가능한 날짜가 없습니다";
      var confLine = confirmedHere.length
        ? '<p class="week-confirmed">확정 ' + confirmedHere.length + "건 · " +
          confirmedHere.slice(0, 2).map(function (b) { return fmtShort(b.date) + " " + b.start; }).join(", ") + "</p>"
        : "";

      var times = "";
      if (day.am) {
        times += '<p class="week-time">' + esc(rangeLabel(day.am.from, day.am.to)) + "</p>";
      } else {
        times += '<p class="week-time-off">오전 수업 없음</p>';
      }
      if (day.pm) {
        times += '<p class="week-time' + (day.am ? " week-time-sub" : "") + '">' + esc(rangeLabel(day.pm.from, day.pm.to)) + "</p>";
      } else {
        times += '<p class="week-time-off week-time-sub">오후 수업 없음</p>';
      }

      return (
        '<article class="week-card" data-dow="' + dow + '">' +
          '<div class="week-card-top"><span class="week-name">' + day.label + '</span><span class="chip chip-soft">2·3시간</span></div>' +
          times +
          '<p class="week-meta">' + meta + "</p>" +
          confLine +
          '<button type="button" class="btn btn-soft btn-block" data-book-dow="' + dow + '"' + (next ? "" : " disabled") + ">이 요일로 예약</button>" +
        "</article>"
      );
    }).join("");
    $("#weekGrid").innerHTML = html;
  }

  function availableCountForDow(dow) {
    return state.gridDays.filter(function (d) {
      return d.getDay() === dow && isBookable(d);
    }).length;
  }

  /* ---------- 달력 ---------- */
  function isBookable(d) {
    var dow = d.getDay();
    if (!dayOf(dow)) return false;
    if (d < state.today) return false;
    var isToday = d.getTime() === state.today.getTime();
    var starts = daySlots(dow, 120).concat(daySlots(dow, 180));
    return starts.some(function (s) { return !(isToday && mins(s) <= nowMins()); });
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

    var cells = state.gridDays.map(function (d) {
      var k = keyOf(d);
      var day = dayOf(d.getDay());
      var win = dayWindow(d.getDay());
      var past = d < today;
      var todayCls = d.getTime() === today.getTime() ? " is-today" : "";
      var conf = state.confirmedByDate[k];
      var badge = conf
        ? '<span class="day-badge" title="' + esc(conf.map(function (b) { return b.start + "~" + b.end + " 예약 확정"; }).join(", ")) + '">확정</span>'
        : "";

      var classes = "day";
      var inner = '<span class="day-num">' + d.getDate() + "</span>";
      var label = fmtLong(k);
      var disabled = true;

      if (!day) {
        classes += " is-off";
        inner += '<span class="day-slot day-slot-off">휴무</span>';
        label += " 휴무";
      } else if (past || !isBookable(d)) {
        classes += " is-past";
        inner += '<span class="day-slot day-slot-past">' + win.start + "</span>";
        label += " " + win.start + "~" + win.end + " 지난 시간";
      } else if (capacityByDate[k]) {
        classes += " is-full";
        inner += '<span class="day-slot day-slot-past">마감</span>';
        label += " 예약 마감";
      } else {
        disabled = false;
        inner += '<span class="day-slot"><span class="ds-full">' + win.start + "~" + win.end + '</span><span class="ds-mini">' + win.start + "</span></span>";
        label += " " + win.start + "~" + win.end + " 예약 가능";
        if (conf) classes += " has-confirmed";
      }
      if (state.selectedDate === k) classes += " is-selected";

      var attrs = ' data-date="' + k + '" aria-label="' + esc(label) + '"';
      if (disabled) {
        var soft = !day;  // 일요일(휴무)은 눌러서 안내를 볼 수 있게 둡니다.
        return '<button type="button" class="' + classes + '"' + (soft ? ' aria-disabled="true"' : " disabled") + attrs + ">" + inner + badge + "</button>";
      }
      return '<button type="button" class="' + classes + '"' + attrs +
        ' aria-selected="' + (state.selectedDate === k) + '">' + inner + badge + "</button>";
    });

    $("#calendarGrid").innerHTML = cells.join("");
  }

  function selectDate(k) {
    var d = parseKey(k);
    if (!dayOf(d.getDay()) || !isBookable(d)) return;

    var sameDate = state.selectedDate === k;
    state.selectedDate = k;
    if (!sameDate) state.selectedStart = null;

    buildCalendar();
    renderTimeSlots();

    var panel = $("#selectedSlot");
    panel.hidden = false;
    if (state.selectedStart) {
      applySelectedTime();
    } else {
      $("#selectedSlotValue").textContent = fmtLong(k) + "  " + durLabel(state.duration / 60) + " 수업";
      $("#selectedSlotSub").textContent = "아래에서 수업 시간을 선택해 주세요.";
      $("#dateLabel").value = "";
      $("#timeSlot").value = "";
    }

    $("#calendarHint").textContent = fmtShort(k) + " 날짜를 선택했습니다. 아래에서 시간을 골라 주세요.";
    $("#calendarHint").classList.remove("is-error");
    clearFormStatus();
  }

  /* ---------- 시간 슬롯 ---------- */
  function overlapsConfirmed(dateKey, startM, endM) {
    return (state.confirmedByDate[dateKey] || []).some(function (b) {
      return startM < mins(b.end) && mins(b.start) < endM;
    });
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
    var d = parseKey(k);
    var day = dayOf(d.getDay());
    var isToday = d.getTime() === state.today.getTime();
    var available = 0;
    var starts = daySlots(d.getDay(), state.duration).sort(function (a, b) { return mins(a) - mins(b); });

    function buttonHtml(s) {
      var startM = mins(s);
      var endH = formatHM(startM + state.duration);
      var closed = overlapsConfirmed(k, startM, startM + state.duration);
      var past = isToday && startM <= nowMins();
      var cls = "time-btn";
      if (state.selectedStart === s) cls += " is-selected";
      if (closed) cls += " is-closed";
      else if (past) cls += " is-past";
      else available++;

      var tags = "";
      if (closed) tags += '<span class="time-badge is-closed-badge">예약 마감</span>';
      else if (past) tags += '<span class="time-badge is-muted">지난 시간</span>';

      return '<button type="button" class="' + cls + '" data-start="' + s + '" aria-pressed="' +
        (state.selectedStart === s) + '"' + (closed || past ? " disabled" : "") + ">" +
        '<span class="time-range">' + rangeLabel(s, endH) + "</span>" +
        (tags ? '<span class="time-tags">' + tags + "</span>" : "") +
        "</button>";
    }

    var groups = { "오전": [], "오후": [] };
    starts.forEach(function (s) {
      groups[mins(s) < 720 ? "오전" : "오후"].push(s);
    });

    var windows = { "오전": day.am, "오후": day.pm };

    box.innerHTML = ["오전", "오후"].reduce(function (html, group) {
      var title = group + (windows[group] ? " · " + rangeShort(windows[group].from, windows[group].to) : "");
      if (!groups[group].length) {
        var josa = group === "오전" ? "은" : "는";
        var msg;
        if (!windows[group]) msg = group + josa + " 학원 수업으로 예약할 수 없습니다.";
        else msg = group + josa + " " + durLabel(state.duration / 60) + " 수업을 운영하지 않습니다.";
        return html +
          '<div class="slot-group">' +
            '<p class="slot-group-title"><span>' + title + "</span></p>" +
            '<p class="slot-empty">' + msg + "</p>" +
          "</div>";
      }
      return html +
        '<div class="slot-group">' +
          '<p class="slot-group-title"><span>' + title + "</span></p>" +
          '<div class="timeslot-grid">' + groups[group].map(buttonHtml).join("") + "</div>" +
        "</div>";
    }, "");

    hint.textContent = available
      ? fmtShort(k) + " · " + durLabel(state.duration / 60) + " 수업 시간을 선택해 주세요."
      : "이 날은 선택 가능한 시간이 없습니다. 다른 날짜나 수업 시간을 골라 주세요.";
  }

  function applySelectedTime() {
    var k = state.selectedDate;
    var start = state.selectedStart;
    if (!k || !start) return;
    var end = addMin(start, state.duration);
    var hours = durLabel(state.duration / 60);

    $("#selectedSlot").hidden = false;
    $("#selectedSlotValue").textContent = fmtLong(k) + "  " + rangeLabel(start, end);
    var conf = state.confirmedByDate[k];
    $("#selectedSlotSub").textContent = conf
      ? "이 날은 " + conf.map(function (b) { return rangeLabel(b.start, b.end); }).join(", ") + "에 확정된 수업이 있습니다. 선택한 시간은 " + hours + " 수업입니다."
      : hours + " 수업 · 신청서에 자동으로 들어갑니다.";

    $("#dateLabel").value = fmtMid(k) + " " + rangeLabel(start, end);
    $("#timeSlot").value = start + "~" + end;
    $("#dateLabel").classList.remove("invalid");
    $("#calendarHint").textContent = fmtShort(k) + " " + rangeLabel(start, end) + " (" + hours + ")으로 선택되었습니다.";
    $("#calendarHint").classList.remove("is-error");
  }

  function selectTime(start) {
    if (!state.selectedDate) return;
    state.selectedStart = start;
    renderTimeSlots();
    applySelectedTime();
    $("#timeslotHint").classList.remove("is-error");
    clearFormStatus();
  }

  function setDuration(minutes) {
    state.duration = minutes;
    Array.prototype.forEach.call(document.querySelectorAll("#durToggle button"), function (b) {
      b.classList.toggle("is-active", Number(b.getAttribute("data-dur")) === minutes);
    });
    if (state.selectedStart && state.selectedDate) {
      var startM = mins(state.selectedStart);
      var d = parseKey(state.selectedDate);
      var closed = overlapsConfirmed(state.selectedDate, startM, startM + minutes);
      var past = d.getTime() === state.today.getTime() && startM <= nowMins();
      var allowed = daySlots(d.getDay(), minutes).indexOf(state.selectedStart) !== -1;
      if (closed || past || !allowed) state.selectedStart = null;
    }
    renderTimeSlots();
    if (state.selectedDate) {
      if (state.selectedStart) applySelectedTime();
      else {
        $("#selectedSlotValue").textContent = fmtLong(state.selectedDate) + "  " + durLabel(minutes / 60) + " 수업";
        $("#selectedSlotSub").textContent = "아래에서 수업 시간을 선택해 주세요.";
        $("#dateLabel").value = "";
        $("#timeSlot").value = "";
      }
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
    var empty = $("#myEmpty");
    if (!arr.length) {
      list.innerHTML = "";
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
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
    return "디지털배움터 수업 (" + (r.hours || hoursOf(r.start, r.end)) + "시간) — " + r.name;
  }
  function eventDetails(r) {
    var lines = [
      "경북도청 디지털배움터 " + (r.hours || hoursOf(r.start, r.end)) + "시간 수업 예약",
      "신청자: " + r.name,
      "인원: " + r.people + "명",
      "수업 시간: " + rangeLabel(r.start, r.end) + " (" + (r.hours || hoursOf(r.start, r.end)) + "시간)",
      "수업 장소: " + r.place
    ];
    if (r.memo) lines.push("희망 내용: " + r.memo);
    lines.push("운영: " + cfg.academy.name + " (" + cfg.academy.address + ")");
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
      "PRODID:-//codingharu//digital-baeumteo//KO",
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

  function handleSubmit(ev) {
    ev.preventDefault();
    clearFormStatus();

    var data = collect();
    if (!data.ok) return;

    var dateKey = state.selectedDate;
    var start = state.selectedStart;
    var end = addMin(start, state.duration);
    var hours = hoursOf(start, end);
    var place = data.place || cfg.classArea.fallbackPlace;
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

    fetch(cfg.form.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function (res) { return res.json().catch(function () { return {}; }); })
      .then(function (res) {
        var success = String(res && res.success).toLowerCase() === "true";
        if (!success) {
          var msg = String((res && (res.message || res.error)) || "");
          throw new Error(/activat/i.test(msg) ? "activation" : (msg || "failed"));
        }
        var arr = loadStore();
        arr.push(record);
        saveStore(arr);
        renderMy();
        showDone(record);
        setFormStatus("접수되었습니다. 확인 후 연락드립니다.", "ok");

        $("#place").value = "";
        $("#memo").value = "";
        $("#people").value = "1";
      })
      .catch(function (err) {
        var isActivation = err && /activation/.test(err.message);
        var mail = cfg.form.fallbackEmail;
        var subject = payload._subject;
        var body = Object.keys(payload).filter(function (k) { return k.charAt(0) !== "_"; })
          .map(function (k) { return k + ": " + payload[k]; }).join("\n");
        var mailto = "mailto:" + mail + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);

        setFormStatus(
          (isActivation
            ? "예약 접수 메일 인증이 아직 완료되지 않았습니다. "
            : "지금은 신청서를 보내지 못했습니다. ") +
          "아래 ‘메일로 보내기’로 신청하시거나 잠시 후 다시 시도해 주세요. ",
          "error"
        );
        var el = $("#formStatus");
        var a = document.createElement("a");
        a.href = mailto;
        a.className = "inline-link";
        a.textContent = "메일로 보내기";
        el.appendChild(a);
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
      title: "경북도청 디지털배움터 시간표 · 수업 예약",
      text: "디지털배움터 2·3시간 수업 시간표와 예약 안내입니다. (수업 진행: 문경 지역)",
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

  /* ---------- 캘린더 임베드 ---------- */
  function initEmbed() {
    var frame = $("#calFrame");
    var placeholder = $("#calPlaceholder");
    if (cfg.calendar && cfg.calendar.embedUrl) {
      frame.src = cfg.calendar.embedUrl;
      frame.hidden = false;
      placeholder.hidden = true;
    } else {
      frame.hidden = true;
      placeholder.hidden = false;
    }
    if (cfg.calendar && cfg.calendar.openUrl) $("#calOpenLink").href = cfg.calendar.openUrl;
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
      if (cell.disabled) return;
      selectDate(cell.getAttribute("data-date"));
    });

    $("#weekGrid").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-book-dow]");
      if (!btn) return;
      var dow = Number(btn.getAttribute("data-book-dow"));
      var target = nextAvailableForDow(dow);
      if (!target) return;
      selectDate(keyOf(target));
      scrollToBooking();
    });

    $("#bookingForm").addEventListener("submit", handleSubmit);

    $("#timeSlots").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-start]");
      if (!btn || btn.disabled) return;
      selectTime(btn.getAttribute("data-start"));
    });

    $("#durToggle").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-dur]");
      if (!btn) return;
      setDuration(Number(btn.getAttribute("data-dur")));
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
    $("#shareSchedule").addEventListener("click", function () {
      copyText(shareUrl("schedule"))
        .then(function () { toast("시간표 링크를 복사했습니다. 카카오톡에 붙여넣으세요."); })
        .catch(function () { toast("주소창의 링크를 복사해 주세요."); });
    });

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
    renderWeekGrid();
    renderConfirmed();
    renderMy();
    renderTimeSlots();
    initEmbed();
    bind();
    syncAvailability();

    // URL에 날짜가 있으면 바로 선택 (?date=2026-12-17)
    var m = location.search.match(/[?&]date=(\d{4}-\d{2}-\d{2})/);
    if (m) {
      var d = parseKey(m[1]);
      if (state.gridDays.some(function (x) { return keyOf(x) === m[1]; }) && isBookable(d)) {
        selectDate(m[1]);
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
