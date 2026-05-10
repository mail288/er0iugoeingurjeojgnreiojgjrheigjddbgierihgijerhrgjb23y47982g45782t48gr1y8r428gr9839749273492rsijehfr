// @ts-nocheck
async function fetchJson(url, opts = {}) {
  const resp = await fetch(url, { credentials: "include", ...opts });
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    const err = new Error(`Request failed ${resp.status}: ${text.slice(0, 300)}`);
    err.status = resp.status;
    throw err;
  }
  return await resp.json();
}

function updateNavForUser(user, isAdmin) {
  const navLinks = document.querySelector('.TopNavLinks');
  if (!navLinks) return;

  const loginLink = navLinks.querySelector('a[href="/auth/discord"]');
  if (!loginLink) return;

  if (!user) {
    loginLink.style.display = 'flex';
    const existingUserNav = document.querySelector('.UserNavWrapper');
    if (existingUserNav) existingUserNav.remove();
    return;
  }

  loginLink.style.display = 'none';

  let wrapper = document.querySelector('.UserNavWrapper');
  if (!wrapper) {
    wrapper = document.createElement('div');
    wrapper.className = 'UserNavWrapper';
    wrapper.style.position = 'relative';
    wrapper.style.display = 'flex';
    wrapper.style.alignItems = 'center';
    wrapper.style.gap = '10px';
    navLinks.appendChild(wrapper);
  }

  const avatarUrl = user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}?size=64`
    : '';

  wrapper.innerHTML = `
    <div class="UserNavInfo" id="userNavButton">
      <div class="UserNavAvatar">
        ${avatarUrl ? `<img src="${avatarUrl}" alt="avatar">` : '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>'}
      </div>
      <span class="UserNavName">${user.global_name || user.username || 'User'}</span>
      ${isAdmin ? '<span class="UserNavBadge">Админ</span>' : ''}
    </div>
    <div class="UserDropdown" id="userDropdown">
      <a class="UserDropdownItem" href="/profile.html?id=${user.id}">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> Мой профиль
      </a>
      ${isAdmin ? `
      <a class="UserDropdownItem" href="/admin">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 4v6c0 5-3.5 9.5-8 10-4.5-.5-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/></svg> Админ-панель
      </a>
      ` : ''}
      <div class="UserDropdownDivider"></div>
      <a class="UserDropdownItem danger" href="/auth/logout">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg> Выйти
      </a>
    </div>
  `;

  const userBtn = document.getElementById('userNavButton');
  const dropdown = document.getElementById('userDropdown');

  if (userBtn && dropdown) {
    userBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdown.classList.toggle('active');
    });

    document.addEventListener('click', () => {
      dropdown.classList.remove('active');
    });
  }
}

async function initNav() {
  try {
    const data = await fetchJson('/api/me/admin');
    if (data && data.id) {
      updateNavForUser(data, data.isAdmin === true);
    }
  } catch {
    updateNavForUser(null, false);
  }
}

document.addEventListener('DOMContentLoaded', initNav);
