function setCounter(elementId, value) {
  const element = document.getElementById(elementId);
  if (!element) return;
  element.textContent = Number(value).toLocaleString();
}

async function fetchStats() {
  try {
    const response = await fetch("/api/stats");
    if (!response.ok)
      throw new Error(`Failed to fetch stats: ${response.status}`);
    const stats = await response.json();
    setCounter("memberCount", stats.memberCount);
    setCounter("onlineCount", stats.onlineCount);
    setCounter("channelCount", stats.channelCount);
    setCounter("roleCount", stats.roleCount);
  } catch (error) {
    console.error("Error fetching stats:", error.message);
  }
}

async function checkAuth() {
  try {
    const resp = await fetch("/api/me", { credentials: "include" });
    if (!resp.ok) return;
    const me = await resp.json();
    const loginBtn = document.querySelector(
      '.TopNavLink[href="/auth/discord"]',
    );
    if (loginBtn) {
      if (me.avatar) {
        loginBtn.innerHTML = `<img src="https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}?size=32" style="width:24px;height:24px;border-radius:50%;" alt=""> <span>${me.global_name || me.username}</span>`;
      } else {
        loginBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> <span>${me.global_name || me.username}</span>`;
      }
      loginBtn.href = `/profile.html?id=${me.id}`;
    }
  } catch {}
}

fetchStats();
checkAuth();
