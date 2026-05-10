// @ts-nocheck
const SOCIAL_ICONS = {
  telegram: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10s10-4.48 10-10S17.52 2 12 2m4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19c-.14.75-.42 1-.68 1.03c-.58.05-1.02-.38-1.58-.75c-.88-.58-1.38-.94-2.23-1.5c-.99-.65-.35-1.01.22-1.59c.15-.15 2.71-2.48 2.76-2.69a.2.2 0 0 0-.05-.18c-.06-.05-.14-.03-.21-.02c-.09.02-1.49.95-4.22 2.79c-.4.27-.76.41-1.08.4c-.36-.01-1.04-.2-1.55-.37c-.63-.2-1.12-.31-1.08-.66c.02-.18.27-.36.74-.55c2.92-1.27 4.86-2.11 5.83-2.51c2.78-1.16 3.35-1.36 3.73-1.36c.08 0 .27.02.39.12c.1.08.13.19.14.27c-.01.06.01.24 0 .38"/></svg>',
  twitter: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M10.488 14.651L15.25 21h7l-7.858-10.478L20.93 3h-2.65l-5.117 5.886L8.75 3h-7l7.51 10.015L2.32 21h2.65zM16.25 19L5.75 5h2l10.5 14z"/></svg>',
  github: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385c.6.105.825-.255.825-.57c0-.285-.015-1.23-.015-2.235c-3.015.555-3.795-.735-4.035-1.41c-.135-.345-.72-1.41-1.23-1.695c-.42-.225-1.02-.78-.015-.795c.945-.015 1.62.87 1.845 1.23c1.08 1.815 2.805 1.305 3.495.99c.105-.78.42-1.305.765-1.605c-2.67-.3-5.46-1.335-5.46-5.925c0-1.305.465-2.385 1.23-3.225c-.12-.3-.54-1.53.12-3.18c0 0 1.005-.315 3.3 1.23c.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23c.66 1.65.24 2.88.12 3.18c.765.84 1.23 1.905 1.23 3.225c0 4.605-2.805 5.625-5.475 5.925c.435.375.81 1.095.81 2.22c0 1.605-.015 2.895-.015 3.3c0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12"/></svg>',
  youtube: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.38.55A3.02 3.02 0 0 0 .5 6.19C0 8.1 0 12 0 12s0 3.9.5 5.81a3.02 3.02 0 0 0 2.12 2.14c1.88.55 9.38.55 9.38.55s7.5 0 9.38-.55a3.02 3.02 0 0 0 2.12-2.14C24 15.9 24 12 24 12s0-3.9-.5-5.81M9.55 15.57V8.43L15.82 12z"/></svg>',
};

function $(id) {
  return document.getElementById(id);
}

function getQueryId() {
  return new URLSearchParams(window.location.search).get("id");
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

let currentUserId = null;
let currentProfile = null;
let isOwnProfile = false;
let _linkCount = 0;
let currentDiscordUrl = "";

function getRankBadgeType(rank) {
  if (!rank || rank === "—") return "member";
  const r = rank.toLowerCase();
  if (r.includes("владелец") || r.includes("owner") || r.includes("мастер"))
    return "admin";
  if (r.includes("админ") || r.includes("модер") || r.includes("страж"))
    return "staff";
  return "member";
}

function renderProfileView(p) {
  currentProfile = p;
  currentDiscordUrl = p.discordUserUrl || `https://discord.com/users/${p.id}`;

  const avatar = $("profileAvatar");
  const name = $("profileName");
  const subtitle = $("profileSubtitle");
  const badges = $("profileBadges");
  const statusSection = $("statusSection");
  const status = $("profileStatus");
  const bioSection = $("bioSection");
  const bio = $("profileBio");
  const socialsSection = $("socialsSection");
  const socials = $("profileSocials");
  const linksSection = $("linksSection");
  const links = $("profileLinks");
  const discordBtn = $("openDiscordBtn");
  const editBtn = $("editProfileBtn");
  const copyIdBtn = $("copyIdBtn");
  const view = $("profileView");
  const edit = $("profileEdit");

  view.style.display = "block";
  edit.style.display = "none";

  if (p.avatarUrl) {
    avatar.innerHTML = `<img src="${p.avatarUrl}" alt="avatar">`;
  } else {
    avatar.innerHTML = '<svg width="48" height="48" viewBox="0 0 32 32" fill="currentColor"><path d="M21.214 0c-4.161 0-8.292 0-12.411.042c0 .063-.083.063-.12.104a14 14 0 0 0-4.88 3.427c-1.12 1.161-2.031 2.531-2.75 4a20 20 0 0 0-.734 1.599c-.026.109-.063.266-.172.333v8.297c.068.104.068.266.109.396a11.53 11.53 0 0 0 4.557 6.443c.042.042.068.12.146.078c-.036-.036-.036-.078-.078-.104c-.318-.479-.615-.922-.896-1.385a12.14 12.14 0 0 1-1.703-7.427a13.4 13.4 0 0 1 2.281-6.042a30.7 30.7 0 0 1 4.849-5.573a17.4 17.4 0 0 1 4.349-2.88A11.8 11.8 0 0 1 19.652.266c.938.083 1.854.229 2.76.359l.255.042c.104.042.172.042.281.042c-.51-.214-1.016-.443-1.521-.589c-.068-.026-.135-.026-.214-.104zM19 .88c-.573.026-1.12.068-1.693.172c-.99.188-1.922.479-2.87.776q-1.001.313-1.917.823c-.026 0-.109 0-.109.083h.068a37 37 0 0 1 4.068-.443c.682-.036 1.411 0 2.094.109c1.01.146 1.958.521 2.828 1.026a14.4 14.4 0 0 1 5.865 6.266a20.2 20.2 0 0 1 1.839 7.24c.083.87.083 1.786.042 2.693l-.109 1.521c-.036.443-.104.88-.182 1.323a8.5 8.5 0 0 1-.359 1.557a15.7 15.7 0 0 1-2.068 3.641c-.656.88-1.401 1.682-2.135 2.479c-.104.109-.172.172-.255.292c.083 0 .083-.036.109-.036a23 23 0 0 0 3.078-2.146a14.54 14.54 0 0 0 4.271-5.938l.224-.547h.042v7.828c0 .026 0-12.224.026-20c0 .026 0 .068-.026.094l-.042-.12a14.4 14.4 0 0 0-2.026-3.641a13 13 0 0 0-4.161-3.521A13 13 0 0 0 19.003.88z"/></svg>';
  }

  badges.innerHTML = "";
  const badgeType = getRankBadgeType(p.rank);
  const rankLabel = p.rank && p.rank !== "—" ? p.rank : "Участник";

  const badgeClass =
    badgeType === "admin"
      ? "admin"
      : badgeType === "staff"
        ? "staff"
        : "member";
  badges.innerHTML = `<div class="ProfileHeaderBadge ${badgeClass}">${rankLabel}</div>`;

  name.textContent = p.name || "—";
  subtitle.textContent = `ID: ${p.id || "—"}`;

  if (p.customStatus?.trim()) {
    statusSection.style.display = "block";
    status.textContent = p.customStatus;
  } else {
    statusSection.style.display = "none";
  }

  if (p.bio?.trim()) {
    bioSection.style.display = "block";
    bio.textContent = p.bio;
  } else {
    bioSection.style.display = "none";
  }

  links.innerHTML = "";
  if (p.links && p.links.length > 0) {
    linksSection.style.display = "block";
    p.links.forEach((link) => {
      const a = document.createElement("a");
      a.className = "ProfileLinkCard";
      a.href = link.url;
      a.target = "_blank";
      a.rel = "noopener";
      a.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg> <span>${link.label || link.url}</span>`;
      links.appendChild(a);
    });
  } else {
    linksSection.style.display = "none";
  }

  socials.innerHTML = "";
  let hasSocials = false;
  if (p.socials) {
    const socialOrder = ["telegram", "twitter", "github", "youtube"];
    socialOrder.forEach((key) => {
      const url = p.socials[key];
      if (!url) return;
      hasSocials = true;
      const a = document.createElement("a");
      a.className = "ProfileSocialButton";
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener";
      a.innerHTML = SOCIAL_ICONS[key] || "";
      a.title = key.charAt(0).toUpperCase() + key.slice(1);
      socials.appendChild(a);
    });
  }
  socialsSection.style.display = hasSocials ? "block" : "none";

  discordBtn.href = currentDiscordUrl;

  if (isOwnProfile) {
    editBtn.style.display = "inline-flex";
  } else {
    editBtn.style.display = "none";
  }

  if (copyIdBtn) {
    copyIdBtn.onclick = () => {
      navigator.clipboard
        .writeText(p.id)
        .then(() => {
          showToast("ID скопирован!");
        })
        .catch(() => {
          showToast("Не удалось скопировать");
        });
    };
  }
}

function renderEditForm() {
  const p = currentProfile;
  if (!p) return;

  $("profileView").style.display = "none";
  $("profileEdit").style.display = "block";

  $("editStatus").value = p.customStatus || "";
  $("editBio").value = p.bio || "";

  const linksContainer = $("editLinks");
  linksContainer.innerHTML = "";
  _linkCount = 0;

  const links = p.links || [];
  if (links.length === 0) {
    addLinkRow("", "");
  } else {
    links.forEach((l) => {
      addLinkRow(l.label || "", l.url || "");
    });
  }

  const socials = p.socials || {};
  $("editSocialTelegram").value = socials.telegram || "";
  $("editSocialTwitter").value = socials.twitter || "";
  $("editSocialGithub").value = socials.github || "";
  $("editSocialYouTube").value = socials.youtube || "";
}

function addLinkRow(label = "", url = "") {
  const container = $("editLinks");
  const row = document.createElement("div");
  row.className = "LinkRow";
  row.style.marginBottom = "8px";

  const labelInput = document.createElement("input");
  labelInput.type = "text";
  labelInput.className = "FormInput";
  labelInput.placeholder = "Название";
  labelInput.value = label;
  labelInput.style.flex = "0.4";

  const urlInput = document.createElement("input");
  urlInput.type = "url";
  urlInput.className = "FormInput";
  urlInput.placeholder = "https://...";
  urlInput.value = url;
  urlInput.style.flex = "1";

  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "RemoveLink";
  removeBtn.textContent = "×";
  removeBtn.addEventListener("click", () => row.remove());

  row.appendChild(labelInput);
  row.appendChild(urlInput);
  row.appendChild(removeBtn);
  container.appendChild(row);
  _linkCount++;
}

async function saveProfile() {
  const links = [];
  document.querySelectorAll("#editLinks .LinkRow").forEach((row) => {
    const inputs = row.querySelectorAll("input");
    const label = inputs[0]?.value.trim();
    const url = inputs[1]?.value.trim();
    if (url) links.push({ label: label || url, url });
  });

  const socials = {
    telegram: $("editSocialTelegram")?.value.trim() || "",
    twitter: $("editSocialTwitter")?.value.trim() || "",
    github: $("editSocialGithub")?.value.trim() || "",
    youtube: $("editSocialYouTube")?.value.trim() || "",
  };

  const body = {
    bio: $("editBio")?.value.trim() || "",
    links,
    socials: Object.fromEntries(Object.entries(socials).filter(([, v]) => v)),
    customStatus: $("editStatus")?.value.trim() || "",
  };

  try {
    await fetchJson(`/api/profiles/${currentUserId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    currentProfile = { ...currentProfile, ...body };
    renderProfileView(currentProfile);
    showToast("Профиль сохранён!");
  } catch (err) {
    showToast(`Ошибка: ${err?.message || "Неизвестная ошибка"}`);
  }
}

function showToast(message) {
  const toast = $("toast") || createToast();
  const msg = toast.querySelector("span");
  msg.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3000);
}

function createToast() {
  const toast = document.createElement("div");
  toast.className = "Toast";
  toast.innerHTML = "<span></span>";
  document.body.appendChild(toast);
  return toast;
}

async function init() {
  const id = getQueryId();
  if (!id) {
    renderProfileView({
      rank: "—",
      name: "—",
      id: "—",
      dsing: "Некорректный id",
    });
    return;
  }

  currentUserId = id;

  try {
    const me = await fetchJson("/api/me").catch(() => null);
    isOwnProfile = me && me.id === id;
  } catch {}

  try {
    const data = await fetchJson(`/api/users/${encodeURIComponent(id)}`);
    renderProfileView(data);
  } catch (err) {
    $("profileName").textContent = "Ошибка загрузки";
    $("profileSubtitle").textContent = err?.message || "";
  }
}

$("editProfileBtn")?.addEventListener("click", renderEditForm);
$("cancelEditBtn")?.addEventListener("click", () =>
  renderProfileView(currentProfile),
);
$("saveProfileBtn")?.addEventListener("click", saveProfile);
$("addLinkBtn")?.addEventListener("click", () => addLinkRow("", ""));

init();
