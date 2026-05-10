// @ts-nocheck
const listId = "adminUsersList";
let allAppeals = [];
let allLogs = [];

function $(id) {
  return document.getElementById(id);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function safeText(text) {
  return text === null || text === undefined ? "" : String(text);
}

async function fetchJson(url, opts = {}) {
  const resp = await fetch(url, { credentials: "include", ...opts });
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    const err = new Error(
      `Request failed ${resp.status}: ${text.slice(0, 300)}`,
    );
    err.status = resp.status;
    throw err;
  }
  return await resp.json();
}

function showToast(message) {
  const toast = $("toast");
  if (!toast) return;
  const msg = toast.querySelector("span");
  if (msg) msg.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3000);
}

document.querySelectorAll(".AdminTab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".AdminTab").forEach((t) => {
      t.classList.remove("active");
    });
    document.querySelectorAll(".AdminPanel").forEach((p) => {
      p.classList.remove("active");
    });
    tab.classList.add("active");
    const panel = document.getElementById(`panel-${tab.dataset.tab}`);
    if (panel) panel.classList.add("active");
  });
});

async function loadAdminUsers() {
  try {
    const data = await fetchJson("/api/admin/connected");
    const users = Array.isArray(data?.users) ? data.users : [];
    const list = document.getElementById(listId);
    list.innerHTML = "";

    if (users.length === 0) {
      list.innerHTML =
        '<div class="EmptyState"><p>Нет администраторов</p></div>';
      return;
    }

    users.forEach((u) => {
      const row = el("button", "UserRow");
      row.type = "button";
      row.setAttribute("data-profile-id", u.id);

      const avatar = el("div", "UserAvatar");
      if (u.avatarUrl) {
        const img = document.createElement("img");
        img.src = u.avatarUrl;
        img.alt = "avatar";
        avatar.appendChild(img);
      } else {
        avatar.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
      }

      const rank = el("div", "UserCell UserRank", safeText(u.rank));
      const name = el("div", "UserCell UserName", safeText(u.name));
      const id = el("div", "UserCell UserId", safeText(u.id));

      row.appendChild(avatar);
      row.appendChild(rank);
      row.appendChild(name);
      row.appendChild(id);

      row.addEventListener("click", () => {
        window.location.href = `/profile.html?id=${encodeURIComponent(u.id)}`;
      });

      list.appendChild(row);
    });
  } catch (e) {
    const list = document.getElementById(listId);
    if (list)
      list.innerHTML = `<div class="EmptyState"><p>Ошибка загрузки: ${safeText(e?.message || e)}</p></div>`;
  }
}

async function loadRanks() {
  const container = $("ranksContainer");
  if (!container) return;

  container.innerHTML = '<div class="Spinner"></div>';

  try {
    const data = await fetchJson("/api/admin/ranks");
    const ranks = Array.isArray(data?.ranks) ? data.ranks : [];

    if (ranks.length === 0) {
      container.innerHTML = '<div class="EmptyState"><p>Ранги не найдены</p></div>';
      return;
    }

    container.innerHTML = "";
    ranks.forEach((rank) => {
      const section = document.createElement("div");
      section.className = "RankSection";

      const header = document.createElement("div");
      header.className = "RankHeader";
      header.innerHTML = `<strong>${safeText(rank.name)}</strong> <span class="Muted">${rank.members.length} чел.</span>`;

      const list = document.createElement("div");
      list.className = "RankMembers";

      rank.members.forEach((m) => {
        const item = document.createElement("a");
        item.className = "RankMember";
        item.href = `/profile.html?id=${encodeURIComponent(m.id)}`;
        item.innerHTML = `
          ${m.avatarUrl ? `<img src="${m.avatarUrl}" alt="" class="RankMemberAvatar">` : '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="RankMemberAvatar"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>'}
          <span>${safeText(m.name)}</span>
        `;
        list.appendChild(item);
      });

      section.appendChild(header);
      section.appendChild(list);
      container.appendChild(section);
    });
  } catch (e) {
    container.innerHTML = `<div class="EmptyState"><p>Ошибка загрузки рангов: ${safeText(e?.message || e)}</p></div>`;
  }
}

function updateStats(appeals) {
  const total = appeals.length;
  const pending = appeals.filter(
    (a) => a.status === "pending" || a.status === "reviewing",
  ).length;
  const approved = appeals.filter((a) => a.status === "approved").length;
  const rejected = appeals.filter((a) => a.status === "rejected").length;

  const statAppeals = $("statAppeals");
  const statPending = $("statPending");
  const statApproved = $("statApproved");
  const statRejected = $("statRejected");
  const counter = $("appealsCounter");

  if (statAppeals) statAppeals.textContent = total;
  if (statPending) statPending.textContent = pending;
  if (statApproved) statApproved.textContent = approved;
  if (statRejected) statRejected.textContent = rejected;

  if (counter) {
    counter.textContent = pending;
    if (pending === 0) {
      counter.classList.add("muted");
    } else {
      counter.classList.remove("muted");
    }
  }
}

function renderAppeals(appeals) {
  const container = $("adminAppealsList");
  const loading = $("appealsLoading");
  if (!container) return;

  if (loading) loading.style.display = "none";
  container.innerHTML = "";

  if (appeals.length === 0) {
    container.innerHTML = '<div class="EmptyState"><p>Нет апелляций</p></div>';
    return;
  }

  const statusColors = {
    pending: "pending",
    approved: "approved",
    rejected: "rejected",
    reviewing: "reviewing",
  };
  const statusLabels = {
    pending: "Ожидает",
    approved: "Одобрена",
    rejected: "Отклонена",
    reviewing: "На рассмотрении",
  };

  appeals.forEach((a) => {
    const div = document.createElement("div");
    div.className = "AppealItem";

    div.innerHTML = `
      <div class="AppealHeader">
        <div>
          <strong>${safeText(a.discordTag)}</strong>
          <span class="Muted" style="font-size: 13px; margin-left: 8px;">ID: ${safeText(a.discordId)}</span>
        </div>
        <span class="AppealBadge ${statusColors[a.status] || "pending"}">${statusLabels[a.status] || a.status}</span>
      </div>
      <div class="AppealText">
        <strong>Тип:</strong> ${safeText(a.appealType)}<br>
        ${a.banReason ? `<strong>Причина бана:</strong> ${safeText(a.banReason)}<br>` : ""}
        <strong>Объяснение:</strong> ${safeText(a.appealText).slice(0, 300)}${(a.appealText || "").length > 300 ? "..." : ""}
        ${a.adminComment ? `<br><strong>Комментарий админа:</strong> ${safeText(a.adminComment)}` : ""}
      </div>
      ${
        a.status === "pending" || a.status === "reviewing"
          ? `
      <div class="AppealActions" style="margin-top: 12px;">
        <button class="button small success" onclick="adminAppealAction('${a.id}', 'approve')">Одобрить</button>
        <button class="button small danger" onclick="adminAppealAction('${a.id}', 'reject')">Отклонить</button>
        ${a.status === "pending" ? `<button class="button small" onclick="adminAppealAction('${a.id}', 'review')">Взять в работу</button>` : ""}
      </div>
      `
          : ""
      }
    `;

    container.appendChild(div);
  });
}

function filterAppeals(query) {
  if (!query || query.trim() === "") {
    renderAppeals(allAppeals);
    return;
  }

  const q = query.toLowerCase().trim();
  const filtered = allAppeals.filter((a) => {
    const id = (a.discordId || "").toLowerCase();
    const tag = (a.discordTag || "").toLowerCase();
    const text = (a.appealText || "").toLowerCase();
    return id.includes(q) || tag.includes(q) || text.includes(q);
  });

  renderAppeals(filtered);
}

async function loadAppeals() {
  const container = $("adminAppealsList");
  const loading = $("appealsLoading");
  if (!container) return;

  if (loading) loading.style.display = "block";
  container.innerHTML = "";

  try {
    const data = await fetchJson("/api/appeals");
    allAppeals = Array.isArray(data?.appeals) ? data.appeals : [];

    updateStats(allAppeals);
    renderAppeals(allAppeals);
  } catch (e) {
    if (loading) loading.style.display = "none";
    container.innerHTML = `<div class="EmptyState"><p>Ошибка загрузки апелляций: ${safeText(e?.message || e)}</p></div>`;
  }
}

async function adminAppealAction(appealId, action) {
  const comment = prompt(
    action === "approve"
      ? "Комментарий к одобрению:"
      : action === "reject"
        ? "Причина отклонения:"
        : "Комментарий:",
  );
  if (comment === null) return;

  try {
    await fetchJson("/api/admin/appeals/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appealId, action, comment }),
    });
    showToast("Апелляция обновлена!");
    loadAppeals();
  } catch (e) {
    showToast(`Ошибка: ${e?.message || "Неизвестная ошибка"}`);
  }
}

function renderLogs(logs) {
  const container = $("adminLogs");
  if (!container) return;

  container.innerHTML = "";

  if (logs.length === 0) {
    container.innerHTML = '<div class="EmptyState"><p>Логов пока нет</p></div>';
    return;
  }

  logs.forEach((log) => {
    const entry = document.createElement("div");
    entry.className = "LogEntry";

    const time = new Date(log.timestamp).toLocaleString("ru-RU");

    entry.innerHTML = `
      <span class="LogTime">${time}</span>
      <span class="LogAction">${safeText(log.action)}</span>
      <span class="LogDetails">${safeText(log.details)}</span>
    `;

    container.appendChild(entry);
  });
}

function filterLogs(query) {
  if (!query || query.trim() === "") {
    renderLogs(allLogs);
    return;
  }

  const q = query.toLowerCase().trim();
  const filtered = allLogs.filter((l) => {
    const action = (l.action || "").toLowerCase();
    const details = (l.details || "").toLowerCase();
    const userId = (l.userId || "").toLowerCase();
    return action.includes(q) || details.includes(q) || userId.includes(q);
  });

  renderLogs(filtered);
}

async function loadLogs() {
  const container = $("adminLogs");
  if (!container) return;

  container.innerHTML = '<div class="Spinner"></div>';

  try {
    const data = await fetchJson("/api/admin/logs");
    allLogs = Array.isArray(data?.logs) ? data.logs : [];
    renderLogs(allLogs);
  } catch (e) {
    container.innerHTML = `<div class="EmptyState"><p>Ошибка загрузки логов: ${safeText(e?.message || e)}</p></div>`;
  }
}

async function checkAuth() {
  try {
    const data = await fetchJson("/api/me/admin");
    if (data && data.isAdmin === true) return true;
    window.location.href = "/";
    return false;
  } catch (_e) {
    window.location.href = "/";
    return false;
  }
}

$("syncMembersBtn")?.addEventListener("click", async () => {
  const result = $("syncResult");
  result.style.display = "block";
  result.innerHTML =
    '<div class="Spinner" style="width: 24px; height: 24px; margin: 8px auto;"></div>';
  try {
    await fetchJson("/api/users");
    result.innerHTML =
      '<p style="color: var(--success); font-weight: 700;">Синхронизация завершена!</p>';
    setTimeout(() => {
      result.style.display = "none";
    }, 3000);
  } catch (e) {
    result.innerHTML = `<p style="color: var(--danger); font-weight: 700;">Ошибка: ${safeText(e?.message || e)}</p>`;
  }
});

$("refreshDataBtn")?.addEventListener("click", async () => {
  loadAppeals();
  loadLogs();
  loadAdminUsers();
  showToast("Данные обновлены!");
});

function setupSearch() {
  const appealsSearch = $("appealsSearch");
  const logsSearch = $("logsSearch");

  if (appealsSearch) {
    appealsSearch.addEventListener("input", (e) =>
      filterAppeals(e.target.value),
    );
  }

  if (logsSearch) {
    logsSearch.addEventListener("input", (e) => filterLogs(e.target.value));
  }
}

async function init() {
  setupSearch();

  const authed = await checkAuth();
  if (!authed) return;

  loadAdminUsers();
  loadRanks();
  loadAppeals();
  loadLogs();

  document.querySelectorAll("[data-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      const panel = tab.dataset.tab;
      if (panel === "appeals") loadAppeals();
      if (panel === "logs") loadLogs();
      if (panel === "ranks") loadRanks();
      if (panel === "users") loadAdminUsers();
    });
  });
}

window.adminAppealAction = adminAppealAction;

init().catch((e) => {
  console.error(e);
});
