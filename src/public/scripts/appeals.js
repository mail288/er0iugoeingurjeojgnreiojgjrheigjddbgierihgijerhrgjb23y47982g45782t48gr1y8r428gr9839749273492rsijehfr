function $(id) {
  return document.getElementById(id);
}

function showToast(message, duration = 3000) {
  const toast = $("toast");
  if (!toast) return;
  const msg = toast.querySelector("span");
  if (msg) msg.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), duration);
}

async function submitAppeal(formData) {
  const response = await fetch("/api/appeals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(formData),
    credentials: "include",
  });

  if (response.status === 409) {
    const data = await response.json();
    throw new Error(data.detail || "У вас уже есть активная апелляция");
  }

  if (!response.ok) {
    throw new Error(`Ошибка ${response.status}: ${response.statusText}`);
  }

  return await response.json();
}

async function checkAppealStatus(discordId) {
  const response = await fetch(
    `/api/appeals/${encodeURIComponent(discordId)}`,
    {
      credentials: "include",
    },
  );

  if (response.status === 404) {
    return { found: false };
  }

  if (!response.ok) {
    throw new Error(`Ошибка ${response.status}: ${response.statusText}`);
  }

  const result = await response.json();
  return { found: true, appeals: result.appeals || [] };
}

function renderAppealResult(success, message) {
  const resultDiv = $("appealResult");
  if (!resultDiv) return;

  resultDiv.style.display = "block";
  resultDiv.innerHTML = `
    <div style="padding: 18px; border: 1px solid var(--border); border-radius: 12px; background: var(--panel);">
      <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;">
        <span style="font-size: 24px;">${success ? "✅" : "❌"}</span>
        <h4 style="margin: 0; font-size: 1.1rem; color: ${success ? "var(--success)" : "var(--danger)"}">
          ${success ? "Апелляция отправлена!" : "Ошибка"}
        </h4>
      </div>
      <p style="margin: 0; color: var(--text-secondary);">${message}</p>
    </div>
  `;
}

function renderAppealStatus(data) {
  const statusDiv = $("appealStatus");
  if (!statusDiv) return;

  if (!data.found) {
    statusDiv.innerHTML = `
      <div style="padding: 18px; border: 1px solid var(--border); border-radius: 12px; background: var(--panel);">
        <p style="margin: 0; color: var(--text-secondary);">Апелляции с таким Discord ID не найдены.</p>
      </div>
    `;
    return;
  }

  const appeals = data.appeals || [];
  const latest = appeals[appeals.length - 1];

  if (!latest) {
    statusDiv.innerHTML = `
      <div style="padding: 18px; border: 1px solid var(--border); border-radius: 12px; background: var(--panel);">
        <p style="margin: 0; color: var(--text-secondary);">Апелляции не найдены.</p>
      </div>
    `;
    return;
  }

  const statusColors = {
    pending: "var(--warning)",
    approved: "var(--success)",
    rejected: "var(--danger)",
    reviewing: "var(--info)",
  };
  const statusLabels = {
    pending: "Ожидает рассмотрения",
    approved: "Одобрена",
    rejected: "Отклонена",
    reviewing: "На рассмотрении",
  };

  const allAppeals = appeals
    .map(
      (a) => `
    <div style="padding: 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg); margin-top: 12px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <span style="font-weight: 700;">Апелляция #${a.id || "N/A"}</span>
        <span style="padding: 4px 10px; border-radius: 6px; background: ${statusColors[a.status] || "var(--muted)"}; color: #fff; font-weight: 700; font-size: 12px;">
          ${statusLabels[a.status] || a.status}
        </span>
      </div>
      <div style="color: var(--text-secondary); font-size: 14px;">
        <p style="margin: 2px 0;"><strong>Тип:</strong> ${a.appealType || "—"}</p>
        <p style="margin: 2px 0;"><strong>Дата:</strong> ${a.submittedAt ? new Date(a.submittedAt).toLocaleString("ru-RU") : "Неизвестно"}</p>
        ${a.reviewedAt ? `<p style="margin: 2px 0;"><strong>Рассмотрено:</strong> ${new Date(a.reviewedAt).toLocaleString("ru-RU")}</p>` : ""}
        ${a.adminComment ? `<p style="margin: 2px 0;"><strong>Комментарий:</strong> ${a.adminComment}</p>` : ""}
      </div>
    </div>
  `,
    )
    .join("");

  statusDiv.innerHTML = `
    <div style="padding: 18px; border: 1px solid var(--border); border-radius: 12px; background: var(--panel);">
      <h4 style="margin: 0 0 8px; font-size: 1.1rem;">Ваши апелляции</h4>
      ${allAppeals}
    </div>
  `;
}

$("appealForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();

  const formData = {
    discordId: $("discordId").value.trim(),
    discordTag: $("discordTag").value.trim(),
    banReason: $("banReason").value.trim(),
    appealType: $("appealType").value,
    appealText: $("appealText").value.trim(),
    evidence: $("evidence").value.trim(),
  };

  if (
    !formData.discordId ||
    !formData.discordTag ||
    !formData.appealType ||
    !formData.appealText
  ) {
    showToast("Пожалуйста, заполните все обязательные поля");
    return;
  }

  try {
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.innerHTML =
      '<div class="Spinner" style="width: 20px; height: 20px; margin: 0;"></div>';

    await submitAppeal(formData);

    renderAppealResult(
      true,
      "Ваша апелляция успешно отправлена! Мы рассмотрим её в течение 24-48 часов и свяжемся с вами через Discord.",
    );
    showToast("Апелляция отправлена успешно!");
    e.target.reset();
  } catch (error) {
    renderAppealResult(
      false,
      `Не удалось отправить апелляцию: ${error.message}. Пожалуйста, попробуйте позже или свяжитесь с администрацией напрямую.`,
    );
    showToast("Ошибка при отправке апелляции");
  } finally {
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = false;
    submitBtn.innerHTML = `✅ Отправить апелляцию`;
  }
});

$("checkAppealBtn")?.addEventListener("click", async () => {
  const discordId = $("checkAppealId").value.trim();

  if (!discordId) {
    showToast("Введите Discord ID");
    return;
  }

  try {
    const btn = $("checkAppealBtn");
    btn.disabled = true;
    btn.innerHTML =
      '<div class="Spinner" style="width: 20px; height: 20px; margin: 0;"></div>';

    const status = await checkAppealStatus(discordId);
    renderAppealStatus(status);
  } catch (error) {
    showToast("Ошибка при проверке статуса");
    const statusDiv = $("appealStatus");
    if (statusDiv) {
      statusDiv.innerHTML = `
        <div style="padding: 18px; border: 1px solid var(--border); border-radius: 12px; background: var(--panel);">
          <p style="margin: 0; color: var(--danger);">Ошибка: ${error.message}</p>
        </div>
      `;
    }
  } finally {
    const btn = $("checkAppealBtn");
    btn.disabled = false;
    btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg> Проверить';
  }
});
