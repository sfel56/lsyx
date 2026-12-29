"use strict";

/* 接口域名改直连 api.xiaoyu17.cn：旧域名 api.xiaoyu17love.top 会 301 跳转且跳转响应无 CORS 头，浏览器请求会被拦。参数不变。 */
var API_BASE = "https://api.xiaoyu17.cn/API/lsyx.php";
var API_KEY = "69352d027d924c4023e246d5bf1b4fb9901699ca56a7c11f9bd1493227228ab7";
var MAIL_TTL = 10 * 60 * 1000;
var AUTO_REFRESH_INTERVAL = 30 * 1000;
var COUNTDOWN_INTERVAL = 1000;

var state = {
    uuid: null,
    email: null,
    expiresAt: null,
    mails: [],
    selected: null,
    autoRefresh: false,
    countdownTimer: null,
    refreshTimer: null,
    loading: false,
    creating: false
};

function $(id) { return document.getElementById(id); }

var mailEmpty = $("mail-empty");
var mailReady = $("mail-ready");
var mailAddress = $("mail-address");
var mailUuid = $("mail-uuid");
var mailCountdown = $("mail-countdown");
var inboxState = $("inbox-state");
var mailList = $("mail-list");
var autoRefreshCheck = $("auto-refresh");
var inboxTimer = $("inbox-timer");
var toastEl = $("toast");
var statusLine = $("status-line");
var btnCreate = $("btn-create");
var btnRefresh = $("btn-refresh");
var btnNew = $("btn-new");
var btnCopy = $("btn-copy-address");
var btnRaw = $("btn-raw");
var copyFallback = $("copy-fallback");

function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.className = toastEl.className.replace(/\bhidden\b/g, "").replace(/\s+/g, " ");
    if (showToast._t) clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
        if (toastEl.className.indexOf("hidden") === -1) toastEl.className += " hidden";
    }, 2200);
}

function setStatus(kind, text) {
    if (!text) {
        statusLine.style.display = "none";
        statusLine.innerHTML = "";
        return;
    }
    statusLine.className = "query-status" + (kind ? " " + kind : "");
    statusLine.style.display = "block";
    if (kind === "loading") {
        statusLine.innerHTML = '<span class="query-spinner"></span>' + escapeHtml(text);
    } else {
        statusLine.textContent = text;
    }
}

function apiRequest(params, onOk, onErr) {
    var parts = [];
    var key;
    for (key in params) {
        if (params.hasOwnProperty(key)) {
            var v = params[key];
            if (v !== undefined && v !== null && v !== "") {
                parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(v));
            }
        }
    }
    parts.push("_t=" + Date.now());
    var url = API_BASE + "?" + parts.join("&");

    var xhr = new XMLHttpRequest();
    var done = false;
    function fail(msg) {
        if (done) return;
        done = true;
        onErr(new Error(msg));
    }
    xhr.open("GET", url, true);
    xhr.timeout = 20000;
    xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4 || done) return;
        if (xhr.status < 200 || xhr.status >= 300) {
            fail("请求失败（HTTP " + xhr.status + "）");
            return;
        }
        var data;
        try {
            data = JSON.parse(xhr.responseText);
        } catch (e) {
            fail("接口返回数据异常，无法解析");
            return;
        }
        if (Number(data.code) !== 200) {
            fail(data.msg || "接口返回异常");
            return;
        }
        done = true;
        onOk(data.data);
    };
    xhr.onerror = function () { fail("网络请求失败，请检查网络后重试"); };
    xhr.ontimeout = function () { fail("请求超时（20 秒），请稍后重试"); };
    try {
        xhr.send();
    } catch (e) {
        fail("请求发送失败：" + (e && e.message ? e.message : e));
    }
}

function pad2(n) { return (n < 10 ? "0" : "") + n; }

function fmtTime(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    var now = new Date();
    var hm = pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    if (d.toDateString() === now.toDateString()) return hm;
    return pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + " " + hm;
}

function fmtCountdown(ms) {
    if (ms <= 0) return "已过期";
    var total = Math.floor(ms / 1000);
    var m = Math.floor(total / 60);
    var s = total % 60;
    return pad2(m) + ":" + pad2(s);
}

function renderMailBox() {
    if (!state.email) {
        mailEmpty.className = mailEmpty.className.replace(/\bhidden\b/g, "");
        if (mailReady.className.indexOf("hidden") === -1) mailReady.className += " hidden";
        return;
    }
    if (mailEmpty.className.indexOf("hidden") === -1) mailEmpty.className += " hidden";
    mailReady.className = mailReady.className.replace(/\bhidden\b/g, "");
    mailAddress.textContent = state.email;
    mailUuid.textContent = state.uuid;
}

function startCountdown() {
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    function tick() {
        var remain = state.expiresAt - Date.now();
        mailCountdown.textContent = "剩余 " + fmtCountdown(remain);
        if (remain <= 2 * 60 * 1000) {
            if (mailCountdown.className.indexOf("warning") === -1) mailCountdown.className += " warning";
        } else {
            mailCountdown.className = mailCountdown.className.replace(/\bwarning\b/g, "");
        }
        if (remain <= 0) {
            clearInterval(state.countdownTimer);
            state.countdownTimer = null;
            setStatus("error", "邮箱已过期，请点「换一个邮箱」重新获取");
        }
    }
    tick();
    state.countdownTimer = setInterval(tick, COUNTDOWN_INTERVAL);
}

function setCreateBusy(busy) {
    state.creating = busy;
    btnCreate.disabled = busy;
    btnNew.disabled = busy;
    btnCreate.textContent = busy ? "获取中…" : "获取临时邮箱";
    btnNew.textContent = busy ? "获取中…" : "换一个邮箱";
}

function createMail() {
    if (state.creating) return;
    setCreateBusy(true);
    setStatus("loading", "正在获取临时邮箱…");
    var started = Date.now();
    apiRequest({ apikey: API_KEY, type: "getemail" }, function (data) {
        setCreateBusy(false);
        if (!data || !data.uuid || !data.email) {
            setStatus("error", "获取失败：接口返回数据不完整");
            showToast("接口返回数据不完整");
            return;
        }
        state.uuid = data.uuid;
        state.email = data.email;
        state.expiresAt = Date.now() + MAIL_TTL;
        state.mails = [];
        state.selected = null;
        copyFallback.className += (copyFallback.className.indexOf("hidden") === -1 ? " hidden" : "");
        renderMailBox();
        startCountdown();
        renderInbox();
        var secs = ((Date.now() - started) / 1000).toFixed(1);
        setStatus("success", "临时邮箱创建成功 · 用时 " + secs + " 秒，点「复制」即可使用");
        showToast("临时邮箱创建成功");
    }, function (err) {
        setCreateBusy(false);
        setStatus("error", "获取失败：" + err.message);
        showToast(err.message);
    });
}

function refreshMails(silent) {
    if (state.loading) return;
    if (!state.uuid) {
        renderInbox();
        if (!silent) setStatus("error", "请先获取临时邮箱");
        return;
    }
    state.loading = true;
    btnRefresh.disabled = true;
    btnRefresh.textContent = "刷新中…";
    if (!silent) {
        renderLoading("正在刷新邮件…");
        setStatus("loading", "正在刷新邮件…");
    }
    var started = Date.now();
    apiRequest({ apikey: API_KEY, type: "gettext", uuid: state.uuid }, function (data) {
        state.loading = false;
        btnRefresh.disabled = false;
        btnRefresh.textContent = "刷新邮件";
        state.mails = (data && data.length !== undefined && typeof data !== "string") ? data : [];
        renderInbox();
        var secs = ((Date.now() - started) / 1000).toFixed(1);
        if (state.mails.length) {
            setStatus("success", "刷新成功 · 共 " + state.mails.length + " 封邮件 · 用时 " + secs + " 秒");
        } else {
            setStatus("success", "刷新成功 · 暂无邮件 · 用时 " + secs + " 秒");
        }
        if (!silent) showToast("邮件已刷新");
    }, function (err) {
        state.loading = false;
        btnRefresh.disabled = false;
        btnRefresh.textContent = "刷新邮件";
        if (!silent) {
            renderError(err.message);
            setStatus("error", "刷新失败：" + err.message);
        } else {
            setStatus("error", "自动刷新失败：" + err.message);
        }
    });
}

function renderLoading(text) {
    if (mailList.className.indexOf("hidden") === -1) mailList.className += " hidden";
    inboxState.className = inboxState.className.replace(/\bhidden\b/g, "");
    inboxState.innerHTML = '<div class="spin"></div><div>' + escapeHtml(text) + "</div>";
}

function renderError(text) {
    if (mailList.className.indexOf("hidden") === -1) mailList.className += " hidden";
    inboxState.className = inboxState.className.replace(/\bhidden\b/g, "");
    inboxState.textContent = text;
}

function renderEmpty() {
    if (mailList.className.indexOf("hidden") === -1) mailList.className += " hidden";
    inboxState.className = inboxState.className.replace(/\bhidden\b/g, "");
    inboxState.textContent = "暂无邮件，等待收信中…";
}

function renderInbox() {
    if (!state.uuid) {
        if (mailList.className.indexOf("hidden") === -1) mailList.className += " hidden";
        inboxState.className = inboxState.className.replace(/\bhidden\b/g, "");
        inboxState.textContent = "请先获取临时邮箱";
        return;
    }
    if (!state.mails.length) {
        renderEmpty();
        return;
    }
    if (inboxState.className.indexOf("hidden") === -1) inboxState.className += " hidden";
    mailList.className = mailList.className.replace(/\bhidden\b/g, "");
    mailList.innerHTML = "";
    for (var idx = 0; idx < state.mails.length; idx++) {
        (function (i) {
            var mail = state.mails[i];
            var li = document.createElement("li");
            li.className = "mail-item" + (i === 0 ? " unread" : "");

            var dot = document.createElement("span");
            dot.className = "mail-item-read-dot";

            var content = document.createElement("div");
            content.className = "mail-item-content";
            var subject = document.createElement("div");
            subject.className = "mail-item-subject";
            subject.textContent = mail.subject || "(无标题)";
            var from = document.createElement("div");
            from.className = "mail-item-from";
            from.textContent = mail.from || "";
            content.appendChild(subject);
            content.appendChild(from);

            var time = document.createElement("span");
            time.className = "mail-item-time";
            time.textContent = fmtTime(mail.created_at);

            li.appendChild(dot);
            li.appendChild(content);
            li.appendChild(time);
            li.onclick = function () { openMail(i); };
            mailList.appendChild(li);
        })(idx);
    }
}

function openMail(idx) {
    var mail = state.mails[idx];
    if (!mail) return;
    state.selected = mail;
    $("modal-subject").textContent = mail.subject || "(无标题)";

    var meta = $("modal-meta");
    meta.innerHTML = "";
    var rows = [
        ["发件人", mail.from],
        ["收件人", mail.to],
        ["抄送", mail.cc],
        ["时间", mail.created_at]
    ];
    for (var i = 0; i < rows.length; i++) {
        if (!rows[i][1]) continue;
        var p = document.createElement("p");
        p.innerHTML = "<strong>" + rows[i][0] + "：</strong>" + escapeHtml(String(rows[i][1]));
        meta.appendChild(p);
    }

    $("modal-body").textContent = mail.body_text || "（邮件内容为空）";
    var modal = $("mail-modal");
    modal.className = modal.className.replace(/\bhidden\b/g, "");
    document.body.style.overflow = "hidden";
}

function openRaw() {
    if (!state.selected || !state.selected.id) {
        showToast("该邮件缺少 ID");
        return;
    }
    btnRaw.disabled = true;
    btnRaw.textContent = "加载中…";
    apiRequest({ apikey: API_KEY, type: "getysmail", id: state.selected.id }, function (data) {
        btnRaw.disabled = false;
        btnRaw.textContent = "查看原始内容";
        var source = (data && data.source !== undefined) ? String(data.source) : "(无原始内容)";
        $("modal-body").textContent = source;
        showToast("已加载原始内容");
    }, function (err) {
        btnRaw.disabled = false;
        btnRaw.textContent = "查看原始内容";
        showToast(err.message);
    });
}

function closeModal() {
    var modal = $("mail-modal");
    if (modal.className.indexOf("hidden") === -1) modal.className += " hidden";
    document.body.style.overflow = "";
    state.selected = null;
}

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function copyText(text) {
    copyFallback.value = text;
    copyFallback.className = copyFallback.className.replace(/\bhidden\b/g, "");
    copyFallback.focus();
    copyFallback.select();
    var ok = false;
    try {
        ok = document.execCommand("copy");
    } catch (e) {
        ok = false;
    }
    if (ok) {
        if (copyFallback.className.indexOf("hidden") === -1) copyFallback.className += " hidden";
    }
    return ok;
}

function updateAutoRefresh() {
    if (state.autoRefresh) {
        if (state.refreshTimer) clearInterval(state.refreshTimer);
        state.refreshTimer = setInterval(function () { refreshMails(true); }, AUTO_REFRESH_INTERVAL);
        inboxTimer.textContent = "每 30 秒";
        showToast("自动刷新已开启（每 30 秒）");
    } else {
        if (state.refreshTimer) clearInterval(state.refreshTimer);
        state.refreshTimer = null;
        inboxTimer.textContent = "";
        showToast("自动刷新已关闭");
    }
}

btnCreate.onclick = createMail;
btnNew.onclick = createMail;
btnRefresh.onclick = function () { refreshMails(false); };
btnCopy.onclick = function () {
    if (!state.email) return;
    var ok = copyText(state.email);
    if (ok) {
        showToast("邮箱地址已复制");
        setStatus("success", "邮箱地址已复制：" + state.email);
    } else {
        showToast("自动复制失败，请长按上方文本框手动复制");
        setStatus("error", "自动复制失败，地址已填入上方文本框并选中，请长按手动复制");
    }
};
btnRaw.onclick = openRaw;

autoRefreshCheck.onchange = function () {
    state.autoRefresh = autoRefreshCheck.checked;
    updateAutoRefresh();
};

var closeEls = document.querySelectorAll("[data-close-modal]");
for (var ci = 0; ci < closeEls.length; ci++) {
    closeEls[ci].onclick = closeModal;
}

document.onkeydown = function (e) {
    e = e || window.event;
    if (e.key === "Escape" || e.keyCode === 27) closeModal();
};

window.onbeforeunload = function () {
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    if (state.refreshTimer) clearInterval(state.refreshTimer);
};

/* ===== 深色/浅色切换 ===== */
var THEME_KEY = "lsyx-theme";
function isLightTheme() {
    return (" " + document.body.className + " ").indexOf(" light ") !== -1;
}
function applyTheme(light) {
    document.body.className = document.body.className.replace(/\blight\b/g, "").replace(/\s+/g, " ");
    if (light) document.body.className += " light";
    try {
        if (window.localStorage) localStorage.setItem(THEME_KEY, light ? "light" : "dark");
    } catch (e) {}
}
$("themeBtn").onclick = function () { applyTheme(!isLightTheme()); };
