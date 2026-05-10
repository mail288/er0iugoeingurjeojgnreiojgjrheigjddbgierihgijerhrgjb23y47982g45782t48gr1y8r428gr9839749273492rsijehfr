// @ts-nocheck
let allUsers = [];
let currentContextUser = null;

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

function showError(message) {
  document.getElementById("loadingSpinner").style.display = "none";
  const err = document.getElementById("errorMessage");
  document.getElementById("errorText").textContent = message;
  err.style.display = "block";
}

function showToast(message) {
  const toast = document.getElementById("toast");
  const msg = document.getElementById("toastMessage");
  if (!toast || !msg) return;
  msg.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3000);
}

function createUserCard(u) {
  const card = document.createElement("div");
  card.className = "UserGridCard";
  card.setAttribute("data-user-id", u.id);
  card.setAttribute(
    "data-discord-url",
    u.discordUserUrl || `https://discord.com/users/${u.id}`,
  );
  card.setAttribute("data-name", u.name || "");
  card.style.position = "relative";

  const avatar = document.createElement("div");
  avatar.className = "UserGridAvatar";
  if (u.avatarUrl) {
    const img = document.createElement("img");
    img.src = u.avatarUrl;
    img.alt = u.name;
    img.loading = "lazy";
    avatar.appendChild(img);
  } else {
    avatar.innerHTML = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
    avatar.style.display = "flex";
    avatar.style.alignItems = "center";
    avatar.style.justifyContent = "center";
    avatar.style.fontSize = "2rem";
  }

  const name = document.createElement("div");
  name.className = "UserGridName";
  name.textContent = u.name || "User";

  const rank = document.createElement("div");
  rank.className = "UserGridRank";
  rank.textContent = u.rank || "Участник";

  if (u.rank && u.rank !== "—") {
    const isSpecialRank =
      u.rank.toLowerCase().includes("админ") ||
      u.rank.toLowerCase().includes("модер") ||
      u.rank.toLowerCase().includes("owner") ||
      u.rank.toLowerCase().includes("владелец") ||
      u.rank.toLowerCase().includes("мастер") ||
      u.rank.toLowerCase().includes("страж");
    if (isSpecialRank) {
      rank.style.background = "var(--accent-gradient)";
      rank.style.color = "#fff";
      rank.style.borderColor = "transparent";
    }
  }

  card.appendChild(avatar);
  card.appendChild(name);
  card.appendChild(rank);

  card.addEventListener("click", (e) => {
    if (e.button === 0) {
      window.location.href = `/profile.html?id=${encodeURIComponent(u.id)}`;
    }
  });

  card.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    currentContextUser = u;
    showContextMenu(e.clientX, e.clientY, u);
  });

  return card;
}

function showContextMenu(x, y, _user) {
  const menu = document.getElementById("contextMenu");
  if (!menu) return;

  menu.classList.add("active");
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;

  const rect = menu.getBoundingClientRect();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  if (rect.right > viewportWidth) {
    menu.style.left = `${viewportWidth - rect.width - 10}px`;
  }
  if (rect.bottom > viewportHeight) {
    menu.style.top = `${viewportHeight - rect.height - 10}px`;
  }
}

function hideContextMenu() {
  const menu = document.getElementById("contextMenu");
  if (menu) {
    menu.classList.remove("active");
  }
  currentContextUser = null;
}

function renderUsers(users) {
  const grid = document.getElementById("usersGrid");
  grid.innerHTML = "";

  if (users.length === 0) {
    grid.innerHTML =
      '<div class="EmptyState"><p style="font-weight: 700;">Пользователи не найдены</p></div>';
    return;
  }

  users.forEach((u, index) => {
    const card = createUserCard(u);
    card.style.animationDelay = `${index * 0.03}s`;
    grid.appendChild(card);
  });
}

function filterUsers(query) {
  if (!query || query.trim() === "") {
    renderUsers(allUsers);
    return;
  }

  const q = query.toLowerCase().trim();
  const filtered = allUsers.filter((u) => {
    const name = (u.name || "").toLowerCase();
    const id = (u.id || "").toLowerCase();
    const rank = (u.rank || "").toLowerCase();
    return name.includes(q) || id.includes(q) || rank.includes(q);
  });

  renderUsers(filtered);
}

async function main() {
  try {
    const data = await fetchJson("/api/users");
    allUsers = Array.isArray(data?.users) ? data.users : [];

    document.getElementById("loadingSpinner").style.display = "none";

    if (allUsers.length > 0) {
      const searchBar = document.getElementById("searchBar");
      if (searchBar) searchBar.style.display = "block";
    }

    allUsers.sort((a, b) => {
      const rankOrder = {
        владелец: 0,
        owner: 0,
        мастер: 1,
        админ: 2,
        admin: 2,
        модер: 3,
        модератор: 3,
        страж: 4,
        художник: 5,
      };

      const aRank = (a.rank || "").toLowerCase();
      const bRank = (b.rank || "").toLowerCase();

      let aOrder = 999;
      let bOrder = 999;

      for (const [key, order] of Object.entries(rankOrder)) {
        if (aRank.includes(key)) aOrder = Math.min(aOrder, order);
        if (bRank.includes(key)) bOrder = Math.min(bOrder, order);
      }

      if (aOrder !== bOrder) return aOrder - bOrder;
      return (a.name || "").localeCompare(b.name || "");
    });

    renderUsers(allUsers);
  } catch (err) {
    showError(err?.message || "Неизвестная ошибка");
  }
}

function setupContextMenuHandlers() {
  const openProfile = document.getElementById("ctxOpenProfile");
  const openDiscord = document.getElementById("ctxOpenDiscord");
  const copyId = document.getElementById("ctxCopyId");

  if (openProfile) {
    openProfile.addEventListener("click", () => {
      if (currentContextUser) {
        window.location.href = `/profile.html?id=${encodeURIComponent(currentContextUser.id)}`;
      }
      hideContextMenu();
    });
  }

  if (openDiscord) {
    openDiscord.addEventListener("click", (_e) => {
      if (currentContextUser) {
        const url =
          currentContextUser.discordUserUrl ||
          `https://discord.com/users/${currentContextUser.id}`;
        window.open(url, "_blank");
      }
      hideContextMenu();
    });
  }

  if (copyId) {
    copyId.addEventListener("click", () => {
      if (currentContextUser) {
        navigator.clipboard
          .writeText(currentContextUser.id)
          .then(() => {
            showToast("ID скопирован!");
          })
          .catch(() => {
            showToast("Не удалось скопировать");
          });
      }
      hideContextMenu();
    });
  }

  document.addEventListener("click", (e) => {
    const menu = document.getElementById("contextMenu");
    if (menu && !menu.contains(e.target)) {
      hideContextMenu();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideContextMenu();
    }
  });
}

function setupSearch() {
  const searchInput = document.getElementById("searchInput");
  if (!searchInput) return;

  searchInput.addEventListener("input", (e) => {
    filterUsers(e.target.value);
  });

  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      searchInput.value = "";
      filterUsers("");
    }
  });
}

setupContextMenuHandlers();
setupSearch();
main();
