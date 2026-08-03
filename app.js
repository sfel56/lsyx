"use strict";

const API_BASE = "https://api.xiaoyu17love.top/API/lsyx.php";
const API_KEY = "69352d027d924c4023e246d5bf1b4fb9901699ca56a7c11f9bd1493227228ab7";
const MAIL_TTL = 10 * 60 * 1000;
const AUTO_REFRESH_INTERVAL = 30 * 1000;
const COUNTDOWN_INTERVAL = 1000;

const state = {
    uuid: null,
    email: null,
    expiresAt: null,
    mails: [],
    selected: null,
    autoRefresh: false,
    countdownTimer: null,
    refreshTimer: null,
    loading: false,
};

const $ = (id) => document.getElementById(id);

const mailEmpty = $("mail-empty");
const mailReady = $("mail-ready");
const mailAddress = $("mail-address");
const mailUuid = $("mail-uuid");
const mailCountdown = $("mail-countdown");
const inboxState = $("inbox-state");
const mailList = $("mail-list");
const autoRefreshCheck = $("auto-refresh");
const inboxTimer = $("inbox-timer");
const toastEl = $("toast");

function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.add("hidden"), 2200);
}

async function apiRequest(params) {
    const url = new URL(API_BASE);
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") url.searchParams.append(k, v);
    });
    url.searchParams.append("_t", Date.now());

    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error("请求失败（HTTP " + res.status + "）");
    const data = await res.json();

    if (Number(data.code) !== 200) {
        throw new Error(data.msg || "接口返回异常");
    }
    return data.data;
}

function fmtTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const pad = (n) => String(n).padStart(2, "0");
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const hm = pad(d.getHours()) + ":" + pad(d.getMinutes());
    if (sameDay) return hm;
    return pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + hm;
}

function fmtCountdown(ms) {
    if (ms <= 0) return "已过期";
    const total = Math.floor(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

function renderMailBox() {
    if (!state.email) {
        mailEmpty.classList.remove("hidden");
        mailReady.classList.add("hidden");
        return;
    }
    mailEmpty.classList.add("hidden");
    mailReady.classList.remove("hidden");
    mailAddress.textContent = state.email;
    mailUuid.textContent = state.uuid;
}

function startCountdown() {
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    const tick = () => {
        const remain = state.expiresAt - Date.now();
        mailCountdown.textContent = "剩余 " + fmtCountdown(remain);
        mailCountdown.classList.toggle("warning", remain <= 2 * 60 * 1000);
        if (remain <= 0) {
            clearInterval(state.countdownTimer);
            state.countdownTimer = null;
        }
    };
    tick();
    state.countdownTimer = setInterval(tick, COUNTDOWN_INTERVAL);
}

async function createMail() {
    try {
        const data = await apiRequest({ apikey: API_KEY, type: "getemail" });
        if (!data || !data.uuid || !data.email) throw new Error("接口返回数据不完整");
        state.uuid = data.uuid;
        state.email = data.email;
        state.expiresAt = Date.now() + MAIL_TTL;
        state.mails = [];
        state.selected = null;
        renderMailBox();
        startCountdown();
        renderInbox();
        showToast("临时邮箱创建成功");
    } catch (err) {
        showToast(err.message);
    }
}

async function refreshMails(silent) {
    if (state.loading) return;
    if (!state.uuid) {
        renderInbox();
        return;
    }
    state.loading = true;
    if (!silent) renderLoading("正在刷新邮件…");
    try {
        const data = await apiRequest({ apikey: API_KEY, type: "gettext", uuid: state.uuid });
        state.mails = Array.isArray(data) ? data : [];
        renderInbox();
        showToast("邮件已刷新");
    } catch (err) {
        if (!silent) {
            renderError(err.message);
        }
    } finally {
        state.loading = false;
    }
}

function renderLoading(text) {
    mailList.classList.add("hidden");
    inboxState.classList.remove("hidden");
    inboxState.innerHTML = '<div class="spin"></div><div>' + text + "</div>";
}

function renderError(text) {
    mailList.classList.add("hidden");
    inboxState.classList.remove("hidden");
    inboxState.textContent = text;
}

function renderEmpty() {
    mailList.classList.add("hidden");
    inboxState.classList.remove("hidden");
    inboxState.textContent = "暂无邮件，等待收信中…";
}

function renderInbox() {
    if (!state.uuid) {
        mailList.classList.add("hidden");
        inboxState.classList.remove("hidden");
        inboxState.textContent = "请先获取临时邮箱";
        return;
    }
    if (!state.mails.length) {
        renderEmpty();
        return;
    }
    inboxState.classList.add("hidden");
    mailList.classList.remove("hidden");
    mailList.innerHTML = "";
    state.mails.forEach((mail, idx) => {
        const li = document.createElement("li");
        li.className = "mail-item" + (idx === 0 ? " unread" : "");
        li.dataset.idx = idx;

        const dot = document.createElement("span");
        dot.className = "mail-item-read-dot";

        const content = document.createElement("div");
        content.className = "mail-item-content";
        const subject = document.createElement("div");
        subject.className = "mail-item-subject";
        subject.textContent = mail.subject || "(无标题)";
        const from = document.createElement("div");
        from.className = "mail-item-from";
        from.textContent = mail.from || "";
        content.appendChild(subject);
        content.appendChild(from);

        const time = document.createElement("span");
        time.className = "mail-item-time";
        time.textContent = fmtTime(mail.created_at);

        li.appendChild(dot);
        li.appendChild(content);
        li.appendChild(time);
        li.addEventListener("click", () => openMail(idx));
        mailList.appendChild(li);
    });
}

function openMail(idx) {
    const mail = state.mails[idx];
    if (!mail) return;
    state.selected = mail;
    $("modal-subject").textContent = mail.subject || "(无标题)";

    const meta = $("modal-meta");
    meta.innerHTML = "";
    const rows = [
        ["发件人", mail.from],
        ["收件人", mail.to],
        ["抄送", mail.cc],
        ["时间", mail.created_at],
    ];
    rows.forEach(([label, value]) => {
        if (!value) return;
        const p = document.createElement("p");
        p.innerHTML = "<strong>" + label + "：</strong>" + escapeHtml(String(value));
        meta.appendChild(p);
    });

    $("modal-body").textContent = mail.body_text || "（邮件内容为空）";
    $("mail-modal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
}

async function openRaw() {
    if (!state.selected || !state.selected.id) {
        showToast("该邮件缺少 ID");
        return;
    }
    $("btn-raw").disabled = true;
    try {
        const data = await apiRequest({ apikey: API_KEY, type: "getysmail", id: state.selected.id });
        const source = data && data.source !== undefined ? String(data.source) : "(无原始内容)";
        $("modal-body").textContent = source;
        showToast("已加载原始内容");
    } catch (err) {
        showToast(err.message);
    } finally {
        $("btn-raw").disabled = false;
    }
}

function closeModal() {
    $("mail-modal").classList.add("hidden");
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

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch (err) {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try {
            ok = document.execCommand("copy");
        } catch (e) {
            ok = false;
        }
        document.body.removeChild(ta);
        return ok;
    }
}

function updateAutoRefresh() {
    if (state.autoRefresh) {
        state.refreshTimer = setInterval(() => refreshMails(true), AUTO_REFRESH_INTERVAL);
        showToast("自动刷新已开启（每 30 秒）");
    } else {
        if (state.refreshTimer) clearInterval(state.refreshTimer);
        state.refreshTimer = null;
        showToast("自动刷新已关闭");
    }
}

$("btn-create").addEventListener("click", createMail);
$("btn-refresh").addEventListener("click", () => refreshMails(false));
$("btn-new").addEventListener("click", createMail);
$("btn-copy-address").addEventListener("click", async () => {
    if (!state.email) return;
    const ok = await copyText(state.email);
    showToast(ok ? "邮箱地址已复制" : "复制失败");
});
$("btn-raw").addEventListener("click", openRaw);

autoRefreshCheck.addEventListener("change", () => {
    state.autoRefresh = autoRefreshCheck.checked;
    updateAutoRefresh();
});

document.querySelectorAll("[data-close-modal]").forEach((el) => {
    el.addEventListener("click", closeModal);
});

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
});

window.addEventListener("beforeunload", () => {
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    if (state.refreshTimer) clearInterval(state.refreshTimer);
});
