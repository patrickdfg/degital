/* ==========================================================================
   관리자 예약 관리 — 상단 '관리자' 버튼 · Google 로그인 · 신청 내역 조회/수정/확정/취소/삭제
   - 로그아웃 상태에서는 신청 내역을 불러오지 않고 아무 개인정보도 보여 주지 않습니다.
   - 관리자 API: https://codemaru.kr/api/degital/admin/bookings (Authorization: Bearer <Google ID token>)
   ========================================================================== */
(function () {
  "use strict";

  var cfg = window.SITE_CONFIG || {};
  var apiBase = cfg.api && cfg.api.base ? String(cfg.api.base).replace(/\/$/, "") : "";
  var clientId = cfg.api && cfg.api.googleClientId ? String(cfg.api.googleClientId) : "";
  var TOKEN_KEY = "degital.adminToken";

  // 상태 흐름: 신청(pending, 접수) → 확정(confirmed) — 공개 달력에는 pending 이 '예약'으로 보입니다.
  var STATUS_LABEL = { pending: "신청", confirmed: "확정", cancelled: "취소" };
  var WD = ["일", "월", "화", "수", "목", "금", "토"];
  // 자주 쓰는 수업 시간 빠른 선택 (두 번 탭으로 고르기)
  var TIME_PRESETS = [
    "10:00 ~ 12:00",
    "12:30 ~ 14:30",
    "13:00 ~ 15:00",
    "14:00 ~ 16:00",
    "15:00 ~ 17:00",
    "18:00 ~ 20:00"
  ];

  var state = {
    token: "",
    email: "",
    bookings: [],
    filter: "all",
    view: "calendar",   // calendar | list
    month: null,        // 달력에 보이는 달의 1일 (Date)
    day: null,          // 상세를 펼친 날짜 "YYYY-MM-DD"
    newDay: false,      // 상세 안에 새 일정 입력 카드를 띄울지
    focusId: null,      // 누른 항목을 강조
    scrollFocus: false,
    busy: false
  };

  var gsiPromise = null;

  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function parseKey(k) {
    var p = String(k || "").split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function fmtShort(k) {
    var p = String(k || "").split("-").map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    if (isNaN(d.getTime())) return k;
    return (d.getMonth() + 1) + "/" + d.getDate() + "(" + WD[d.getDay()] + ")";
  }
  function formatHM(t) {
    var p = String(t || "").split(":");
    return (p[0].length < 2 ? "0" + p[0] : p[0]) + ":" + (p[1] || "00");
  }
  function formatCreated(sec) {
    if (!sec) return "";
    var d = new Date(Number(sec) * 1000);
    if (isNaN(d.getTime())) return "";
    return (d.getMonth() + 1) + "/" + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function keyOfDate(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function monthOf(key) {
    var p = String(key || "").split("-").map(Number);
    return new Date(p[0] || 2026, (p[1] || 1) - 1, 1);
  }
  function keyOfMonth(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1); }
  function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  function addMonths(d, n) { return new Date(d.getFullYear(), d.getMonth() + n, 1); }
  function monthTitle(d) { return d.getFullYear() + "년 " + (d.getMonth() + 1) + "월"; }
  function todayKey() { return keyOfDate(new Date()); }
  function dayInfo(dateKey) {
    var d = parseKey(dateKey);
    if (isNaN(d.getTime()) || !cfg.schedule) return null;
    return cfg.schedule[d.getDay()] || null;
  }
  function bookingStart(b) { return bookingTimeRange(b).start; }
  // 날짜 → 그날 건들 (시간 순)
  function bookingsByDate() {
    var map = {};
    state.bookings.forEach(function (b) {
      var k = String(b.date || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
      (map[k] = map[k] || []).push(b);
    });
    Object.keys(map).forEach(function (k) {
      map[k].sort(function (a, b) {
        return bookingStart(a).localeCompare(bookingStart(b)) || String(a.name || "").localeCompare(String(b.name || ""));
      });
    });
    return map;
  }
  function passFilter(b) { return state.filter === "all" || b.status === state.filter; }

  function slotDef(dateKey, slotKey) {
    var d = parseKey(dateKey);
    var day = cfg.schedule ? cfg.schedule[d.getDay()] : null;
    if (day && day.slots) {
      for (var i = 0; i < day.slots.length; i++) {
        if (day.slots[i].key === slotKey) return day.slots[i];
      }
    }
    if (slotKey === "am") return { key: "am", label: "오전", start: "10:00", end: "12:00" };
    if (slotKey === "pm") return { key: "pm", label: "오후", start: "12:30", end: "14:30" };
    return null;
  }
  function slotLabelOf(dateKey, slotKey) {
    var s = slotDef(dateKey, slotKey);
    return s ? s.label : (slotKey === "am" ? "오전" : "오후");
  }
  // "13:00 ~ 15:00" / "13:00-15:00" 같은 문자열을 { start, end } 로 나눈다.
  function parseTimeRange(tr) {
    var m = String(tr || "").match(/^(\d{1,2}:\d{2})\s*[~\-–]\s*(\d{1,2}:\d{2})$/);
    if (!m) return null;
    return { start: formatHM(m[1]), end: formatHM(m[2]) };
  }
  function defaultTimeRange(dateKey, slotKey) {
    var s = slotDef(dateKey, slotKey);
    return s ? { start: s.start, end: s.end } : { start: "10:00", end: "12:00" };
  }
  // 저장된 time_range → 없으면 메모에 적힌 시간 → 없으면 시간표 기본 시각
  function bookingTimeRange(b) {
    var tr = parseTimeRange(b.time_range);
    if (tr) return tr;
    var m = String(b.memo || "").match(/(\d{1,2}:\d{2})\s*[~\-–]\s*(\d{1,2}:\d{2})/);
    if (m) return { start: formatHM(m[1]), end: formatHM(m[2]) };
    return defaultTimeRange(b.date, b.slot);
  }
  function timeTextOf(b) {
    var t = bookingTimeRange(b);
    return t.start + " ~ " + t.end;
  }
  function rangeKey(start, end) { return start + " ~ " + end; }
  // 30분 단위 선택지(07:00~22:00). 현재 값이 목록에 없으면 함께 넣는다.
  function timeOptionsHtml(selected, other) {
    var set = {};
    for (var m = 7 * 60; m <= 22 * 60; m += 30) set[pad(Math.floor(m / 60)) + ":" + pad(m % 60)] = true;
    if (selected) set[selected] = true;
    if (other) set[other] = true;
    return Object.keys(set).sort().map(function (t) {
      return '<option value="' + t + '"' + (t === selected ? " selected" : "") + ">" + t + "</option>";
    }).join("");
  }

  /* ---------- API ---------- */
  function api(path, method, body) {
    var headers = { Authorization: "Bearer " + state.token };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return fetch(apiBase + path, {
      method: method || "GET",
      headers: headers,
      cache: "no-store",
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data || {} };
      });
    }).catch(function () {
      return { ok: false, status: 0, data: { error: "인터넷 연결을 확인해 주세요." } };
    });
  }

  function loadToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; }
  }
  function storeToken(token) {
    try {
      if (token) sessionStorage.setItem(TOKEN_KEY, token);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch (e) { /* 저장소를 쓸 수 없는 환경 */ }
  }
  function clearToken() {
    state.token = "";
    state.email = "";
    storeToken("");
    setAdminButtonState();
  }
  function decodeEmail(token) {
    try {
      var part = String(token || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      while (part.length % 4) part += "=";
      var json = decodeURIComponent(Array.prototype.map.call(atob(part), function (c) {
        return "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(""));
      return JSON.parse(json).email || "";
    } catch (e) { return ""; }
  }

  function setAdminButtonState() {
    var btn = $("adminBtn");
    if (btn) btn.classList.toggle("is-on", !!state.token);
  }

  /* ---------- 화면 전환 ---------- */
  function setLoginMsg(msg) { $("adminLoginMsg").textContent = msg || ""; }
  function setMsg(msg, kind) {
    var el = $("adminMsg");
    if (!el) return;
    el.textContent = msg || "";
    el.className = "admin-msg" + (kind ? " is-" + kind : "");
  }
  function setLoading(on) {
    var el = $("adminLoading");
    if (el) el.hidden = !on;
  }

  function showLogin(msg) {
    $("adminLogin").hidden = false;
    $("adminPanel").hidden = true;
    $("adminWho").hidden = true;
    $("adminLogout").hidden = true;
    $("adminWho").textContent = "";
    setLoginMsg(msg || "");
    setupGoogleButton();
  }

  function showPanel() {
    $("adminLogin").hidden = true;
    $("adminPanel").hidden = false;
    $("adminWho").hidden = false;
    $("adminLogout").hidden = false;
    $("adminWho").textContent = "원장님" + (state.email ? " · " + state.email : "");
    setAdminButtonState();
  }

  function openAdmin() {
    var overlay = $("adminOverlay");
    if (!overlay) return;
    overlay.hidden = false;
    document.body.classList.add("is-locked");
    var close = $("adminClose");
    if (close) close.focus({ preventScroll: true });
    setMsg("", "");
    if (state.token) {
      $("adminLogin").hidden = true;
      $("adminPanel").hidden = false;
      $("adminWho").hidden = false;
      $("adminWho").textContent = state.email ? "원장님 · " + state.email : "원장님";
      $("adminLogout").hidden = false;
      renderViews();
      loadBookings();
    } else {
      state.bookings = [];
      state.day = null;
      state.newDay = false;
      showLogin("");
    }
  }

  function closeAdmin() {
    var overlay = $("adminOverlay");
    if (!overlay) return;
    overlay.hidden = true;
    document.body.classList.remove("is-locked");
    var btn = $("adminBtn");
    if (btn) btn.focus({ preventScroll: true });
  }

  /* ---------- Google 로그인 (Google Identity Services) ---------- */
  function loadGoogleScript() {
    if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve();
    if (!gsiPromise) {
      gsiPromise = new Promise(function (resolve, reject) {
        var s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client";
        s.async = true;
        s.defer = true;
        s.onload = function () { resolve(); };
        s.onerror = function () { gsiPromise = null; reject(new Error("gsi")); };
        document.head.appendChild(s);
      });
    }
    return gsiPromise;
  }

  function setupGoogleButton() {
    if (!clientId) {
      setLoginMsg("관리자 로그인 설정을 찾지 못했습니다.");
      return;
    }
    loadGoogleScript().then(function () {
      if (!(window.google && window.google.accounts && window.google.accounts.id)) {
        setLoginMsg("구글 로그인 화면을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: function (resp) {
          if (resp && resp.credential) onCredential(resp.credential);
        },
        auto_select: false,
        ux_mode: "popup",
        context: "signin"
      });
      var box = $("adminGoogleBtn");
      box.innerHTML = "";
      window.google.accounts.id.renderButton(box, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "signin_with",
        shape: "rect",
        logo_alignment: "left",
        locale: "ko"
      });
    }).catch(function () {
      setLoginMsg("구글 로그인 화면을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.");
    });
  }

  function onCredential(credential) {
    state.token = credential;
    storeToken(credential);
    state.email = decodeEmail(credential);
    setAdminButtonState();
    setLoginMsg("로그인 확인 중…");
    loadBookings().then(function (res) {
      if (res && !res.ok) return;
      setLoginMsg("");
    });
  }

  /* ---------- 신청 내역 불러오기 ---------- */
  function loadBookings() {
    if (!state.token) { showLogin(""); return Promise.resolve(null); }
    setLoading(true);
    return api("/api/degital/admin/bookings", "GET").then(function (res) {
      setLoading(false);
      if (res.ok) {
        state.bookings = Array.isArray(res.data.bookings) ? res.data.bookings : [];
        state.email = (res.data.admin && res.data.admin.email) || state.email || decodeEmail(state.token);
        showPanel();
        renderViews();
        return res;
      }
      if (res.status === 401 || res.status === 403) {
        clearToken();
        state.bookings = [];
        $("adminList").innerHTML = "";
        showLogin(res.status === 403 ? "허용된 관리자 계정이 아닙니다." : ((res.data && res.data.error) || "다시 로그인해 주세요."));
        return res;
      }
      setMsg((res.data && res.data.error) || "목록을 불러오지 못했습니다.", "error");
      return res;
    });
  }

  /* ---------- 목록 그리기 ---------- */
  function counts() {
    var out = { all: state.bookings.length, pending: 0, confirmed: 0, cancelled: 0 };
    state.bookings.forEach(function (b) {
      if (out[b.status] !== undefined) out[b.status]++;
    });
    return out;
  }

  function field(label, control) {
    return '<label class="admin-field"><span class="admin-field-label">' + esc(label) + "</span>" + control + "</label>";
  }

  function cardHtml(b) {
    var status = STATUS_LABEL[b.status] ? b.status : "pending";
    var time = bookingTimeRange(b);
    var timeText = rangeKey(time.start, time.end);
    var created = formatCreated(b.created_at);
    var hc = (b.headcount == null || b.headcount === "") ? "" : String(b.headcount);
    var slotText = slotLabelOf(b.date, b.slot);

    var opts = '<option value="am"' + (b.slot === "am" ? " selected" : "") + ">오전</option>" +
               '<option value="pm"' + (b.slot === "pm" ? " selected" : "") + ">오후</option>";

    var presets = TIME_PRESETS.map(function (p) {
      var on = p === timeText;
      return '<button type="button" class="admin-time-preset' + (on ? " is-on" : "") + '" data-preset="' + esc(p) + '" aria-pressed="' + (on ? "true" : "false") + '">' + esc(p.replace(/ ~ /g, "~")) + "</button>";
    }).join("");

    return '<li class="admin-card is-' + esc(status) + '" data-id="' + esc(b.id) + '" data-slot="' + esc(b.slot) + '">' +
      '<div class="admin-card-head">' +
        '<div class="admin-card-title">' +
          '<span class="admin-when">' +
            '<span data-date-label>' + esc(fmtShort(b.date)) + '</span> ' +
            '<span data-slot-label>' + esc(slotText) + '</span> ' +
            '<strong data-time-preview>' + esc(timeText) + '</strong>' +
          '</span>' +
          '<span class="admin-badge is-' + esc(status) + '">' + esc(STATUS_LABEL[status]) + "</span>" +
        "</div>" +
        (created ? '<span class="admin-created">접수 ' + esc(created) + "</span>" : "") +
      "</div>" +
      '<div class="admin-grid">' +
        field("신청자", '<input type="text" data-field="name" maxlength="40" value="' + esc(b.name) + '">') +
        field("연락처", '<input type="tel" data-field="phone" maxlength="20" value="' + esc(b.phone) + '">') +
        field("수업 날짜", '<input type="date" data-field="date" value="' + esc(b.date) + '">') +
        field("시간대", '<select data-field="slot">' + opts + "</select>") +
        field("인원", '<span class="admin-input-suffix"><input type="number" data-field="headcount" min="1" max="100" step="1" inputmode="numeric" value="' + esc(hc) + '"><span>명</span></span>') +
        field("기관", '<input type="text" data-field="org" maxlength="100" value="' + esc(b.org) + '">') +
      "</div>" +
      '<div class="admin-field admin-time-field">' +
        '<span class="admin-field-label">수업 시간</span>' +
        '<div class="admin-time-presets" role="group" aria-label="자주 쓰는 수업 시간">' + presets + "</div>" +
        '<div class="admin-time-selects">' +
          '<select data-field="time_start" aria-label="수업 시작 시각">' + timeOptionsHtml(time.start, time.end) + "</select>" +
          '<span class="admin-time-sep" aria-hidden="true">~</span>' +
          '<select data-field="time_end" aria-label="수업 종료 시각">' + timeOptionsHtml(time.end, time.start) + "</select>" +
        "</div>" +
      "</div>" +
      '<div class="admin-grid admin-grid-single">' +
        field("과정", '<input type="text" data-field="course" maxlength="120" value="' + esc(b.course) + '">') +
      "</div>" +
      field("메모", '<textarea data-field="memo" rows="2" maxlength="500">' + esc(b.memo) + "</textarea>") +
      '<div class="admin-card-actions">' +
        '<button type="button" class="btn btn-outline btn-sm admin-act" data-act="save">수정 저장</button>' +
        '<button type="button" class="btn btn-primary btn-sm admin-act" data-act="confirm"' + (status === "confirmed" ? " disabled" : "") + '>확정</button>' +
        '<button type="button" class="btn btn-ghost btn-sm admin-act" data-act="pending"' + (status === "pending" ? " disabled" : "") + '>신청</button>' +
        '<button type="button" class="btn btn-ghost btn-sm admin-act" data-act="cancel"' + (status === "cancelled" ? " disabled" : "") + '>취소</button>' +
        '<button type="button" class="btn btn-ghost btn-sm btn-danger admin-act admin-act-del" data-act="delete">삭제</button>' +
      "</div>" +
    "</li>";
  }

  function updateFilterChips() {
    var c = counts();
    Array.prototype.forEach.call(document.querySelectorAll("#adminFilters [data-filter]"), function (btn) {
      var f = btn.getAttribute("data-filter");
      btn.classList.toggle("is-active", f === state.filter);
      btn.setAttribute("aria-pressed", f === state.filter ? "true" : "false");
      var em = btn.querySelector("em");
      if (em) em.textContent = c[f] !== undefined ? c[f] : 0;
    });
  }

  function renderList() {
    updateFilterChips();

    var rows = state.bookings.filter(passFilter);
    var list = $("adminList");
    list.innerHTML = rows.map(cardHtml).join("");
    $("adminEmpty").hidden = rows.length > 0;
  }

  /* ---------- 관리자 달력 ---------- */
  function calItemHtml(b) {
    var status = STATUS_LABEL[b.status] ? b.status : "pending";
    var t = bookingTimeRange(b);
    var name = String(b.org || "").trim() || String(b.name || "").trim() || "신청";
    return '<span class="admin-cal-item is-' + esc(status) + '" data-item="' + esc(b.id) + '">' +
      '<i aria-hidden="true"></i>' +
      '<span class="admin-cal-time">' + esc(t.start) + '</span>' +
      '<span class="admin-cal-name">' + esc(name) + '</span>' +
      '<em>' + esc(STATUS_LABEL[status]) + '</em>' +
    "</span>";
  }

  function monthCounts(byDate, mk) {
    var out = { total: 0, pending: 0, confirmed: 0, cancelled: 0 };
    Object.keys(byDate).forEach(function (k) {
      if (k.slice(0, 7) !== mk) return;
      byDate[k].forEach(function (b) {
        if (!passFilter(b)) return;
        out.total++;
        if (out[b.status] !== undefined) out[b.status]++;
      });
    });
    return out;
  }

  function renderMonthJump(byDate) {
    var sel = $("adminCalJump");
    if (!sel) return;
    var cur = keyOfMonth(state.month);
    var keys = {};
    keys[cur] = true;
    Object.keys(byDate).forEach(function (k) { keys[k.slice(0, 7)] = true; });
    var list = Object.keys(keys).sort();
    sel.innerHTML = list.map(function (mk) {
      var d = monthOf(mk + "-01");
      var n = monthCounts(byDate, mk).total;
      return '<option value="' + mk + '"' + (mk === cur ? " selected" : "") + ">" +
        d.getFullYear() + "년 " + (d.getMonth() + 1) + "월" + (n ? " · " + n + "건" : "") + "</option>";
    }).join("");
    sel.hidden = list.length < 2;
  }

  function renderCalendar() {
    if (!state.month) state.month = startOfMonth(new Date());
    var m = state.month;
    var byDate = bookingsByDate();
    var mk = keyOfMonth(m);
    var tKey = todayKey();

    $("adminCalTitle").textContent = monthTitle(m);
    var mc = monthCounts(byDate, mk);
    $("adminCalSum").textContent = mc.total
      ? ("신청 " + mc.pending + " · 확정 " + mc.confirmed + (mc.cancelled ? " · 취소 " + mc.cancelled : ""))
      : "일정 없음";
    renderMonthJump(byDate);

    var firstDow = m.getDay();
    var lastDate = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    var total = Math.ceil((firstDow + lastDate) / 7) * 7;
    var cells = [];
    for (var i = 0; i < total; i++) {
      var d = new Date(m.getFullYear(), m.getMonth(), 1 - firstDow + i);
      var k = keyOfDate(d);
      var items = (byDate[k] || []).filter(passFilter);
      var cls = "admin-cal-day";
      if (d.getMonth() !== m.getMonth()) cls += " is-out";
      if (k === tKey) cls += " is-today";
      if (state.day === k) cls += " is-selected";
      if (d.getDay() === 0) cls += " is-sun";
      if (!dayInfo(k)) cls += " is-off";
      if (items.length) cls += " has-items";

      var shown = items.slice(0, 3);
      var inner = '<span class="admin-cal-daynum">' + d.getDate() + "</span>" +
        '<span class="admin-cal-items">' + shown.map(calItemHtml).join("") +
        (items.length > shown.length ? '<span class="admin-cal-more">+' + (items.length - shown.length) + "건</span>" : "") +
        "</span>";

      var label = (d.getMonth() + 1) + "월 " + d.getDate() + "일 (" + WD[d.getDay()] + ")";
      if (items.length) {
        label += " " + items.map(function (b) {
          var status = STATUS_LABEL[b.status] || "신청";
          return bookingTimeRange(b).start + " " + (String(b.org || "").trim() || String(b.name || "").trim()) + " " + status;
        }).join(", ");
      } else {
        label += " 일정 없음";
      }

      cells.push('<button type="button" class="' + cls + '" data-day="' + k + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + inner + "</button>");
    }
    $("adminCalGrid").innerHTML = cells.join("");
  }

  /* ---------- 새 일정 입력 카드 ---------- */
  function newCardHtml(dateKey) {
    var slots = (dayInfo(dateKey) && dayInfo(dateKey).slots) || [
      { key: "am", label: "오전", start: "10:00", end: "12:00" },
      { key: "pm", label: "오후", start: "12:30", end: "14:30" }
    ];
    var taken = {};
    (bookingsByDate()[dateKey] || []).forEach(function (b) {
      if (b.status === "confirmed") taken[b.slot] = true;
    });
    var slot = slots[0].key;
    for (var i = 0; i < slots.length; i++) {
      if (!taken[slots[i].key]) { slot = slots[i].key; break; }
    }
    var tr = defaultTimeRange(dateKey, slot);
    var opts = slots.map(function (s) {
      return '<option value="' + esc(s.key) + '"' + (s.key === slot ? " selected" : "") + ">" + esc(s.label) + "</option>";
    }).join("");
    var presets = TIME_PRESETS.map(function (p) {
      var on = p === rangeKey(tr.start, tr.end);
      return '<button type="button" class="admin-time-preset' + (on ? " is-on" : "") + '" data-preset="' + esc(p) + '" aria-pressed="' + (on ? "true" : "false") + '">' + esc(p.replace(/ ~ /g, "~")) + "</button>";
    }).join("");

    return '<div class="admin-card admin-card-new" data-id="" data-slot="' + esc(slot) + '">' +
      '<div class="admin-card-head">' +
        '<div class="admin-card-title">' +
          '<span class="admin-when">' +
            '<span data-date-label>' + esc(fmtShort(dateKey)) + "</span> " +
            '<span data-slot-label>' + esc(slotLabelOf(dateKey, slot)) + "</span> " +
            '<strong data-time-preview>' + esc(rangeKey(tr.start, tr.end)) + "</strong>" +
          "</span>" +
          '<span class="admin-badge is-new">새 일정</span>' +
        "</div>" +
      "</div>" +
      '<div class="admin-grid">' +
        field("신청자", '<input type="text" data-field="name" maxlength="40" placeholder="예: 홍길순" autocomplete="off">') +
        field("연락처", '<input type="tel" data-field="phone" maxlength="20" placeholder="010-0000-0000" inputmode="tel">') +
        field("수업 날짜", '<input type="date" data-field="date" value="' + esc(dateKey) + '">') +
        field("시간대", '<select data-field="slot">' + opts + "</select>") +
        field("인원", '<span class="admin-input-suffix"><input type="number" data-field="headcount" min="1" max="100" step="1" inputmode="numeric" value="1"><span>명</span></span>') +
        field("기관", '<input type="text" data-field="org" maxlength="100" placeholder="예: ○○경로당">') +
        field("상태", '<select data-field="status"><option value="pending" selected>신청 (달력에 예약으로 표시)</option><option value="confirmed">확정</option></select>') +
      "</div>" +
      '<div class="admin-field admin-time-field">' +
        '<span class="admin-field-label">수업 시간</span>' +
        '<div class="admin-time-presets" role="group" aria-label="자주 쓰는 수업 시간">' + presets + "</div>" +
        '<div class="admin-time-selects">' +
          '<select data-field="time_start" aria-label="수업 시작 시각">' + timeOptionsHtml(tr.start, tr.end) + "</select>" +
          '<span class="admin-time-sep" aria-hidden="true">~</span>' +
          '<select data-field="time_end" aria-label="수업 종료 시각">' + timeOptionsHtml(tr.end, tr.start) + "</select>" +
        "</div>" +
      "</div>" +
      field("과정", '<input type="text" data-field="course" maxlength="120" placeholder="예: 스마트폰 사진 정리">') +
      field("메모", '<textarea data-field="memo" rows="2" maxlength="500" placeholder="전화·방문으로 받은 내용"></textarea>') +
      '<p class="admin-new-note">전화·방문으로 받은 신청을 대신 넣거나 다른 일정을 잡을 때 씁니다. 저장하면 바로 목록·달력에 들어갑니다.</p>' +
      '<div class="admin-card-actions">' +
        '<button type="button" class="btn btn-primary btn-sm admin-act" data-act="create">일정 추가</button>' +
        '<button type="button" class="btn btn-ghost btn-sm admin-act" data-act="new-cancel">취소</button>' +
      "</div>" +
    "</div>";
  }

  /* ---------- 날짜 상세 패널 ---------- */
  function renderDay() {
    var box = $("adminDay");
    var cal = $("adminCal");
    if (!box) return;
    if (!state.day) {
      box.hidden = true;
      if (cal) cal.classList.remove("has-day");
      return;
    }
    box.hidden = false;
    if (cal) cal.classList.add("has-day");

    var k = state.day;
    var d = parseKey(k);
    $("adminDayTitle").textContent = (d.getMonth() + 1) + "월 " + d.getDate() + "일 (" + WD[d.getDay()] + ")";

    var all = bookingsByDate()[k] || [];
    var rows = all.filter(passFilter);
    var c = { pending: 0, confirmed: 0, cancelled: 0 };
    all.forEach(function (b) { if (c[b.status] !== undefined) c[b.status]++; });
    $("adminDaySub").textContent = all.length
      ? ("신청 " + c.pending + " · 확정 " + c.confirmed + (c.cancelled ? " · 취소 " + c.cancelled : "") + (state.filter !== "all" ? " (" + STATUS_LABEL[state.filter] + "만 보는 중)" : ""))
      : "등록된 일정이 없습니다";

    var html = "";
    if (state.newDay) html += newCardHtml(k);
    html += rows.map(cardHtml).join("");
    if (!rows.length && !state.newDay) {
      html += '<p class="admin-day-empty">이 날은 등록된 일정이 없습니다.<button type="button" class="btn btn-outline btn-sm admin-act" data-act="new">＋ 새 일정 추가</button></p>';
    }
    var body = $("adminDayBody");
    body.innerHTML = html;

    if (state.focusId) {
      var target = null;
      Array.prototype.forEach.call(body.querySelectorAll(".admin-card[data-id]"), function (el) {
        if (el.getAttribute("data-id") === state.focusId) target = el;
      });
      if (target) {
        target.classList.add("is-focus");
        if (state.scrollFocus && target.scrollIntoView) {
          target.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }
    }
    state.scrollFocus = false;
  }

  function openDay(k, opts) {
    opts = opts || {};
    var byDate = bookingsByDate();
    state.day = k;
    state.month = monthOf(k);
    state.focusId = opts.item || null;
    state.scrollFocus = !!opts.item;
    var allToday = byDate[k] || [];
    state.newDay = opts.new === true || (opts.new !== false && allToday.length === 0);
    if (state.view !== "calendar") state.view = "calendar";
    renderViews();
    var box = $("adminDay");
    if (box && !opts.item && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // 달을 바꾸면 그 달밖의 날짜 상세는 닫는다.
  function setMonth(m) {
    state.month = startOfMonth(m);
    if (state.day && state.day.slice(0, 7) !== keyOfMonth(state.month)) {
      state.day = null;
      state.newDay = false;
      state.focusId = null;
    }
    setMsg("", "");
    renderCalendar();
    renderDay();
  }

  function renderViews() {
    var isCal = state.view === "calendar";
    var modal = $("adminModal");
    if (modal) modal.classList.toggle("is-cal", isCal);
    Array.prototype.forEach.call(document.querySelectorAll("#adminPanel [data-view]"), function (btn) {
      var on = btn.getAttribute("data-view") === state.view;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    updateFilterChips();
    var cal = $("adminCal");
    var list = $("adminList");
    var empty = $("adminEmpty");
    if (cal) cal.hidden = !isCal;
    if (list) list.hidden = isCal;
    if (isCal) {
      if (empty) empty.hidden = true;
      renderCalendar();
      renderDay();
    } else {
      state.day = null;
      renderDay();
      renderList();
    }
  }

  /* ---------- 카드 편집값 읽기 ---------- */
  function readCard(card) {
    function val(name) {
      var el = card.querySelector('[data-field="' + name + '"]');
      return el ? el.value : "";
    }
    var date = val("date").trim();
    var slot = val("slot");
    var hcRaw = val("headcount").trim();
    var tStart = val("time_start"), tEnd = val("time_end");
    if (!/^\d{2}:\d{2}$/.test(tStart) || !/^\d{2}:\d{2}$/.test(tEnd)) return { error: "수업 시간을 확인해 주세요." };
    if (tEnd <= tStart) return { error: "수업 종료 시각은 시작 시각보다 늦어야 해요." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "수업 날짜를 확인해 주세요." };
    if (slot !== "am" && slot !== "pm") return { error: "시간대를 확인해 주세요." };
    var headcount = hcRaw === "" ? null : Number(hcRaw);
    if (headcount !== null && (!isFinite(headcount) || Math.floor(headcount) !== headcount || headcount < 1)) {
      return { error: "인원은 1명 이상 숫자로 입력해 주세요." };
    }
    if (!val("name").trim()) return { error: "신청자 성함을 입력해 주세요." };
    return {
      value: {
        name: val("name").trim(),
        phone: val("phone").trim(),
        date: date,
        slot: slot,
        time_range: rangeKey(tStart, tEnd),
        headcount: headcount,
        org: val("org").trim(),
        course: val("course").trim(),
        memo: val("memo").trim()
      }
    };
  }

  /* ---------- 수업 시간 선택 UI ---------- */
  function setCardTime(card, start, end) {
    var sEl = card.querySelector('[data-field="time_start"]');
    var eEl = card.querySelector('[data-field="time_end"]');
    if (!sEl || !eEl) return;
    // 현재 목록에 없는 시각이면 선택지를 만들어 넣는다.
    function ensure(sel, t) {
      if (!t) return;
      var found = false;
      for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === t) { found = true; break; }
      if (!found) {
        var o = document.createElement("option");
        o.value = t; o.textContent = t;
        sel.appendChild(o);
      }
    }
    ensure(sEl, start); ensure(eEl, end);
    sEl.value = start; eEl.value = end;
  }

  // 카드 머리글(날짜·시간대·수업 시간)과 빠른 선택 버튼 표시를 지금 입력값에 맞춘다.
  function syncTimeUi(card) {
    var dateEl = card.querySelector('[data-field="date"]');
    var slotEl = card.querySelector('[data-field="slot"]');
    var sEl = card.querySelector('[data-field="time_start"]');
    var eEl = card.querySelector('[data-field="time_end"]');
    if (!sEl || !eEl) return;
    var date = dateEl ? dateEl.value : "";
    var slot = slotEl ? slotEl.value : "pm";
    var text = rangeKey(sEl.value, eEl.value);
    var dateLabel = card.querySelector('[data-date-label]');
    if (dateLabel) dateLabel.textContent = fmtShort(date);
    var slotLabel = card.querySelector('[data-slot-label]');
    if (slotLabel) slotLabel.textContent = slotLabelOf(date, slot);
    var preview = card.querySelector('[data-time-preview]');
    if (preview) preview.textContent = text;
    Array.prototype.forEach.call(card.querySelectorAll('[data-preset]'), function (btn) {
      var on = btn.getAttribute("data-preset") === text;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function findBooking(id) {
    for (var i = 0; i < state.bookings.length; i++) {
      if (state.bookings[i].id === id) return state.bookings[i];
    }
    return null;
  }

  function setCardBusy(card, on) {
    Array.prototype.forEach.call(card.querySelectorAll("button[data-act]"), function (btn) {
      btn.disabled = on;
    });
  }

  function runAction(card, req, okMsg) {
    if (state.busy) return;
    state.busy = true;
    setCardBusy(card, true);
    setMsg("처리 중…", "");
    req.then(function (res) {
      state.busy = false;
      if (!card.isConnected) renderViews(); else setCardBusy(card, false);

      if (res.status === 401 || res.status === 403) {
        clearToken();
        state.bookings = [];
        $("adminList").innerHTML = "";
        showLogin((res.data && res.data.error) || "다시 로그인해 주세요.");
        return;
      }
      if (!res.ok) {
        setMsg((res.data && res.data.error) || "처리하지 못했습니다.", "error");
        if (res.status === 409) loadBookings();
        return;
      }

      if (res.data && res.data.booking) {
        var fresh = res.data.booking;
        var idx = -1;
        for (var i = 0; i < state.bookings.length; i++) {
          if (state.bookings[i].id === fresh.id) { idx = i; break; }
        }
        if (idx >= 0) state.bookings[idx] = fresh;
      }
      setMsg(okMsg, "ok");
      if (res.data && res.data.booking) renderViews();
      else loadBookings();  // 삭제처럼 목록에서 빠지는 변경은 서버 목록을 다시 받는다
      if (window.degitalRefreshSchedule) window.degitalRefreshSchedule();
    });
  }

  function handleListClick(ev) {
    var btn = ev.target.closest ? ev.target.closest("button[data-act]") : null;
    if (!btn || btn.disabled) return;
    var card = btn.closest(".admin-card");
    if (!card) return;
    var id = card.getAttribute("data-id");
    var b = findBooking(id);
    if (!b) return;
    var act = btn.getAttribute("data-act");
    var path = "/api/degital/admin/bookings/" + encodeURIComponent(id);

    if (act === "delete") {
      if (!window.confirm(fmtShort(b.date) + " " + slotLabelOf(b.date, b.slot) + " · " + (b.name || "") + " 신청을 삭제할까요?\n삭제하면 되돌릴 수 없습니다.")) return;
      runAction(card, api(path, "DELETE"), "삭제했습니다.");
      return;
    }
    if (act === "save" || act === "confirm") {
      var edit = readCard(card);
      if (edit.error) { setMsg(edit.error, "error"); return; }
      var body = edit.value;
      if (act === "confirm") body.status = "confirmed";
      runAction(card, api(path, "PATCH", body), act === "confirm" ? "확정했습니다. 달력에 바로 반영됩니다." : "수정 저장했습니다.");
      return;
    }
    if (act === "pending" || act === "cancel") {
      var status = act === "pending" ? "pending" : "cancelled";
      runAction(card, api(path, "PATCH", { status: status }), act === "pending" ? "신청으로 되돌렸습니다." : "취소했습니다.");
    }
  }

  /* ---------- 새 일정 추가 (빈 날짜·새 일정 버튼) ---------- */
  function createBooking(card) {
    if (state.busy) return;
    var edit = readCard(card);
    if (edit.error) { setMsg(edit.error, "error"); return; }
    var v = edit.value;
    var digits = String(v.phone || "").replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 12) {
      setMsg("연락처를 정확히 입력해 주세요. (예: 010-1234-5678)", "error");
      return;
    }
    var statusEl = card.querySelector('[data-field="status"]');
    var status = statusEl && statusEl.value === "confirmed" ? "confirmed" : "pending";

    state.busy = true;
    setCardBusy(card, true);
    setMsg("새 일정을 추가하는 중…", "");
    var body = {
      name: v.name,
      phone: v.phone,
      org: v.org,
      course: v.course,
      date: v.date,
      slot: v.slot,
      headcount: v.headcount == null ? 1 : v.headcount,
      memo: v.memo
    };
    return api("/api/degital/bookings", "POST", body).then(function (res) {
      if (!res.ok) {
        state.busy = false;
        if (card.isConnected) setCardBusy(card, false);
        setMsg((res.data && res.data.error) || "일정을 추가하지 못했습니다.", "error");
        return null;
      }
      var id = res.data && res.data.id;
      if (!id) {
        state.busy = false;
        state.newDay = false;
        setMsg("일정을 추가했습니다.", "ok");
        return loadBookings().then(function () { renderViews(); });
      }
      // 새 일정은 신청 상태로 들어가므로, 고른 수업 시간·상태를 바로 저장한다.
      var extra = { time_range: v.time_range };
      if (status === "confirmed") extra.status = "confirmed";
      return api("/api/degital/admin/bookings/" + encodeURIComponent(id), "PATCH", extra).then(function (patch) {
        state.busy = false;
        if (patch.status === 409) {
          setMsg("같은 날짜·시간에 확정된 예약이 있어 신청 상태로 추가했습니다.", "");
        } else if (!patch.ok) {
          setMsg((patch.data && patch.data.error) || "일정은 추가했지만 수업 시간 저장에 실패했습니다. 새로고침 후 수정해 주세요.", "error");
        } else {
          setMsg(status === "confirmed" ? "새 일정을 확정으로 추가했습니다." : "새 일정을 추가했습니다.", "ok");
        }
        state.newDay = false;
        state.day = v.date;
        state.month = monthOf(v.date);
        state.focusId = id;
        return loadBookings().then(function () { renderViews(); });
      });
    });
  }

  /* ---------- 이벤트 연결 ---------- */
  function bind() {
    var adminBtn = $("adminBtn");
    if (adminBtn) adminBtn.addEventListener("click", openAdmin);

    var close = $("adminClose");
    if (close) close.addEventListener("click", closeAdmin);

    var overlay = $("adminOverlay");
    if (overlay) overlay.addEventListener("click", function (ev) {
      if (ev.target === overlay) closeAdmin();
    });

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && overlay && !overlay.hidden) closeAdmin();
    });

    var logout = $("adminLogout");
    if (logout) logout.addEventListener("click", function () {
      clearToken();
      state.bookings = [];
      state.day = null;
      state.newDay = false;
      state.focusId = null;
      $("adminList").innerHTML = "";
      if (window.google && window.google.accounts && window.google.accounts.id) {
        try { window.google.accounts.id.disableAutoSelect(); } catch (e) { /* 무시 */ }
      }
      showLogin("로그아웃되었습니다.");
    });

    var refresh = $("adminRefresh");
    if (refresh) refresh.addEventListener("click", function () {
      setMsg("");
      loadBookings();
      if (window.degitalRefreshSchedule) window.degitalRefreshSchedule();
    });

    var filters = $("adminFilters");
    if (filters) filters.addEventListener("click", function (ev) {
      var chip = ev.target.closest ? ev.target.closest("[data-filter]") : null;
      if (!chip) return;
      state.filter = chip.getAttribute("data-filter") || "all";
      renderViews();
    });

    // 보기 전환 (달력 / 목록)
    var panel = $("adminPanel");
    if (panel) panel.addEventListener("click", function (ev) {
      var vb = ev.target.closest ? ev.target.closest("[data-view]") : null;
      if (!vb) return;
      state.view = vb.getAttribute("data-view") === "list" ? "list" : "calendar";
      renderViews();
    });

    // 달력 월 이동
    var calPrev = $("adminCalPrev");
    if (calPrev) calPrev.addEventListener("click", function () {
      setMonth(addMonths(state.month || startOfMonth(new Date()), -1));
    });
    var calNext = $("adminCalNext");
    if (calNext) calNext.addEventListener("click", function () {
      setMonth(addMonths(state.month || startOfMonth(new Date()), 1));
    });
    var calToday = $("adminCalToday");
    if (calToday) calToday.addEventListener("click", function () {
      setMonth(new Date());
    });
    var calJump = $("adminCalJump");
    if (calJump) calJump.addEventListener("change", function () {
      if (!calJump.value) return;
      setMonth(monthOf(calJump.value + "-01"));
    });
    var addNew = $("adminAddNew");
    if (addNew) addNew.addEventListener("click", function () {
      openDay(state.day || todayKey(), { new: true });
    });
    var dayClose = $("adminDayClose");
    if (dayClose) dayClose.addEventListener("click", function () {
      state.day = null;
      state.newDay = false;
      state.focusId = null;
      renderCalendar();
      renderDay();
    });

    if (panel) {
      panel.addEventListener("click", function (ev) {
        var t = ev.target;
        if (!t || !t.closest) return;

        // 달력: 항목을 누르면 그 건, 날짜 칸을 누르면 그날 상세가 열린다.
        var dayEl = t.closest("[data-day]");
        if (dayEl) {
          var itemEl = t.closest("[data-item]");
          var dk = dayEl.getAttribute("data-day");
          // 건을 누르면 그 건을, 날짜 칸을 누르면 그날 상세를 연다. 빈 날짜면 새 일정 입력이 바로 열린다.
          openDay(dk, itemEl ? { item: itemEl.getAttribute("data-item") } : {});
          return;
        }

        var actBtn = t.closest("button[data-act]");
        if (actBtn && !actBtn.disabled) {
          var act = actBtn.getAttribute("data-act");
          if (act === "new") { state.newDay = true; renderDay(); return; }
          if (act === "new-cancel") { state.newDay = false; renderDay(); return; }
          if (act === "create") {
            var newCard = actBtn.closest(".admin-card");
            if (newCard) createBooking(newCard);
            return;
          }
          handleListClick(ev);
          return;
        }

        // 자주 쓰는 수업 시간 빠른 선택
        var preset = t.closest("[data-preset]");
        if (preset) {
          var card = preset.closest(".admin-card");
          if (!card) return;
          var tr = parseTimeRange(preset.getAttribute("data-preset"));
          if (!tr) return;
          setCardTime(card, tr.start, tr.end);
          syncTimeUi(card);
          setMsg("", "");
        }
      });

      // 시간대를 바꾸면(직접 고른 시간이 없을 때) 기본 시간도 함께 맞춘다.
      panel.addEventListener("change", function (ev) {
        var el = ev.target;
        if (!el || !el.getAttribute) return;
        var card = el.closest ? el.closest(".admin-card") : null;
        if (!card) return;
        var fieldName = el.getAttribute("data-field");
        if (fieldName === "slot") {
          var dateEl = card.querySelector('[data-field="date"]');
          var sEl = card.querySelector('[data-field="time_start"]');
          var eEl = card.querySelector('[data-field="time_end"]');
          var prevSlot = card.getAttribute("data-slot") || "";
          var curKey = sEl && eEl ? rangeKey(sEl.value, eEl.value) : "";
          var oldDefault = prevSlot ? defaultTimeRange(dateEl ? dateEl.value : "", prevSlot) : null;
          if (!prevSlot || (oldDefault && curKey === rangeKey(oldDefault.start, oldDefault.end))) {
            var nd = defaultTimeRange(dateEl ? dateEl.value : "", el.value);
            setCardTime(card, nd.start, nd.end);
          }
          card.setAttribute("data-slot", el.value);
          syncTimeUi(card);
        } else if (fieldName === "time_start" || fieldName === "time_end") {
          syncTimeUi(card);
        } else if (fieldName === "date") {
          syncTimeUi(card);
        }
      });
    }

    // 새로고침해도 이 탭(sessionStorage) 안에서만 로그인 상태를 이어 간다
    state.token = loadToken();
    state.email = state.token ? decodeEmail(state.token) : "";
    setAdminButtonState();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
