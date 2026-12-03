(function () {
  const L = window.HabitLogic;
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  const tgUser = tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user : null;
  const userId = tgUser ? String(tgUser.id) : "demo";
  const userName = tgUser && tgUser.first_name ? tgUser.first_name : "друг";
  const storageKey = "ritm:v1:" + userId;

  let state = loadState();
  let view = "today";
  let editingId = null;

  const app = document.getElementById("app");
  const dialog = document.getElementById("habit-dialog");
  const form = document.getElementById("habit-form");
  const nameDialog = document.getElementById("name-dialog");
  const nameForm = document.getElementById("name-form");
  const importInput = document.getElementById("import-input");
  const toastEl = document.getElementById("toast");

  function normalize(input) {
    if (typeof input.profileName !== "string") input.profileName = "";
    input.habits.forEach(function (habit) {
      if (!habit.dailyTarget) habit.dailyTarget = 1;
      if (typeof habit.unit !== "string") habit.unit = "";
    });
    Object.keys(input.marks).forEach(function (id) {
      const marks = input.marks[id] || {};
      Object.keys(marks).forEach(function (date) {
        if (marks[date] === true) marks[date] = 1;
        else if (marks[date] === false) delete marks[date];
        else if (typeof marks[date] !== "number") marks[date] = 1;
      });
    });
    return input;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.habits) && parsed.marks) return normalize(parsed);
      }
    } catch (error) {}
    return { habits: [], marks: {}, profileName: "" };
  }

  function displayName() {
    return state.profileName || userName;
  }

  function saveState() {
    localStorage.setItem(storageKey, JSON.stringify(state));
  }

  function today() {
    return L.todayISO();
  }

  function activeHabits() {
    return state.habits.filter(function (habit) { return !habit.archived; });
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function plural(count, one, few, many) {
    const abs = Math.abs(count) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  }

  function formatLongDate(value) {
    const text = new Intl.DateTimeFormat("ru-RU", {
      weekday: "long",
      day: "numeric",
      month: "long"
    }).format(L.parseISODate(value));
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function render() {
    document.querySelectorAll(".tab").forEach(function (tab) {
      tab.classList.toggle("is-active", tab.dataset.view === view);
    });
    if (view === "today") app.innerHTML = renderToday();
    if (view === "habits") app.innerHTML = renderHabits();
    if (view === "stats") app.innerHTML = renderStats();
    bindView();
  }

  function emptyState(title, text) {
    return '<div class="empty"><h2>' + escapeHtml(title) + '</h2><p>' + escapeHtml(text) + '</p>' +
      '<div class="empty-actions"><button class="btn btn-primary" data-action="add" type="button">Добавить привычку</button>' +
      '<button class="btn btn-ghost" data-action="demo" type="button">Загрузить пример</button></div></div>';
  }

  function renderToday() {
    const date = today();
    const habits = activeHabits();
    const doneCount = habits.filter(function (habit) {
      return L.isDone(habit, state.marks, date);
    }).length;
    const total = habits.length;
    const progressSum = habits.reduce(function (sum, habit) {
      return sum + L.dayProgress(habit, state.marks, date);
    }, 0);
    const percent = total ? Math.round(progressSum / total * 100) : 0;
    const hasSteps = habits.some(function (habit) { return (habit.dailyTarget || 1) > 1; });
    let body = "";
    if (!total) {
      body = emptyState("Пока нет привычек", "Добавь первую привычку или загрузи пример, чтобы посмотреть, как всё работает.");
    } else {
      body = '<div class="list">' + habits.map(function (habit) {
        const stats = L.computeStats(habit, state.marks, date);
        const target = habit.dailyTarget || 1;
        const count = L.countFor(habit, state.marks, date);
        const done = count >= target;
        const streakText = stats.streak ? " · серия " + stats.streak + " " + plural(stats.streak, "день", "дня", "дней") : "";
        if (target > 1) {
          const percent = Math.min(100, Math.round(count / target * 100));
          return '<article class="habit-row counter' + (done ? " is-done" : "") + '">' +
            '<div class="habit-main">' +
            '<div class="habit-name">' + escapeHtml(habit.name) + '</div>' +
            '<div class="habit-meta">' + (habit.unit ? escapeHtml(habit.unit) : "шагов") + streakText + '</div>' +
            '<div class="mini-bar"><span style="width:' + percent + '%;background:' + habit.color + '"></span></div>' +
            '</div>' +
            '<div class="stepper">' +
            '<button class="step" data-dec="' + habit.id + '" type="button" aria-label="Минус"' + (count <= 0 ? " disabled" : "") + '>−</button>' +
            '<span class="step-value">' + count + "/" + target + '</span>' +
            '<button class="step" data-inc="' + habit.id + '" type="button" aria-label="Плюс"' + (count >= target ? " disabled" : "") + '>+</button>' +
            '</div></article>';
        }
        return '<article class="habit-row' + (done ? " is-done" : "") + '">' +
          '<button class="toggle" data-toggle="' + habit.id + '" role="checkbox" aria-checked="' + done + '" aria-label="' + escapeHtml(habit.name) + '" type="button">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
          '</button>' +
          '<div class="habit-main">' +
          '<div class="habit-name">' + escapeHtml(habit.name) + '</div>' +
          '<div class="habit-meta">' + escapeHtml(habit.category) + streakText + '</div>' +
          '</div>' +
          '<span class="dot" style="background:' + habit.color + '"></span>' +
          '</article>';
      }).join("") + '</div>';
    }
    return '<section class="hero">' +
      '<div class="hero-top"><p class="eyebrow">' + escapeHtml(formatLongDate(date)) + '</p>' +
      '<p class="hello">Привет, ' + escapeHtml(displayName()) + '</p></div>' +
      '<div class="progress-card">' +
      '<div class="ring" style="--p:' + percent + '"><span>' + percent + '%</span></div>' +
      '<div class="progress-text"><strong>' + doneCount + ' из ' + total + '</strong>' +
      '<span>' + (total ? "привычек закрыто сегодня" + (hasSteps ? ", процент с учётом шагов" : "") : "привычек пока нет") + '</span></div>' +
      '</div>' +
      '</section>' + body;
  }

  function renderHabits() {
    const habits = activeHabits();
    let list = "";
    if (!habits.length) {
      list = emptyState("Список пуст", "Добавь привычку: название, категорию и сколько дней в неделю её выполнять.");
    } else {
      list = '<div class="list">' + habits.map(function (habit) {
        return '<article class="manage-row">' +
          '<span class="dot" style="background:' + habit.color + '"></span>' +
          '<div class="habit-main"><div class="habit-name">' + escapeHtml(habit.name) + '</div>' +
          '<div class="habit-meta">' + escapeHtml(habit.category) + " · " + habit.goalPerWeek + " " + plural(habit.goalPerWeek, "день", "дня", "дней") + " в неделю" + (habit.dailyTarget > 1 ? " · " + habit.dailyTarget + " " + escapeHtml(habit.unit || "шагов") + " в день" : "") + '</div></div>' +
          '<div class="row-actions">' +
          '<button class="icon-btn" data-edit="' + habit.id + '" type="button">Изменить</button>' +
          '<button class="icon-btn danger" data-delete="' + habit.id + '" type="button">Удалить</button>' +
          '</div></article>';
      }).join("") + '</div>';
    }
    return '<section class="section"><div class="section-head"><h1>Привычки</h1>' +
      '<button class="btn btn-primary btn-small" data-action="add" type="button">Добавить</button></div>' +
      list + '</section>' +
      '<section class="section"><div class="section-head"><h2>Данные</h2></div>' +
      '<div class="data-card"><p>Таблица из Google Sheets: столбцы с датами, в клетках TRUE или FALSE.</p>' +
      '<div class="data-actions"><button class="btn btn-ghost" data-action="import" type="button">Импорт CSV</button>' +
      '<button class="btn btn-ghost" data-action="export" type="button">Экспорт CSV</button></div></div></section>';
  }

  function renderStats() {
    const habits = activeHabits();
    if (!habits.length) {
      return '<section class="section">' + emptyState("Статистики пока нет", "Отметь привычки за несколько дней, и здесь появятся проценты и серии.") + '</section>';
    }
    const date = today();
    const overall = habits.reduce(function (acc, habit) {
      const month = L.rangeStats(habit, state.marks, date, 30);
      acc.done += month.done;
      acc.total += month.total;
      return acc;
    }, { done: 0, total: 0 });
    const overallPercent = overall.total ? Math.round(overall.done / overall.total * 100) : 0;
    const cards = habits.map(function (habit) {
      const stats = L.computeStats(habit, state.marks, date);
      const month = L.rangeStats(habit, state.marks, date, 30);
      return '<article class="stat-card">' +
        '<div class="stat-head"><span class="dot" style="background:' + habit.color + '"></span>' +
        '<div class="habit-main"><div class="habit-name">' + escapeHtml(habit.name) + '</div>' +
        '<div class="habit-meta">' + escapeHtml(habit.category) + '</div></div>' +
        '<strong class="stat-percent">' + month.percent + '%</strong></div>' +
        '<div class="bar"><span style="width:' + month.percent + '%;background:' + habit.color + '"></span></div>' +
        '<div class="stat-grid">' +
        '<div><span>Серия</span><strong>' + stats.streak + '</strong></div>' +
        '<div><span>За 30 дней</span><strong>' + month.done + " из " + month.total + '</strong></div>' +
        '<div><span>Дней за неделю</span><strong>' + stats.weekDone + " из " + stats.weekGoal + '</strong></div>' +
        '</div></article>';
    }).join("");
    return '<section class="section"><div class="section-head"><h1>Статистика</h1></div>' +
      '<div class="overall-card"><div class="ring small" style="--p:' + overallPercent + '"><span>' + overallPercent + '%</span></div>' +
      '<div class="progress-text"><strong>Общий прогресс</strong><span>за последние 30 дней</span></div></div>' +
      cards + '</section>';
  }

  function bindView() {
    app.querySelectorAll("[data-toggle]").forEach(function (button) {
      button.addEventListener("click", function () { toggleHabit(button.dataset.toggle); });
    });
    app.querySelectorAll("[data-inc]").forEach(function (button) {
      button.addEventListener("click", function () { changeCount(button.dataset.inc, 1); });
    });
    app.querySelectorAll("[data-dec]").forEach(function (button) {
      button.addEventListener("click", function () { changeCount(button.dataset.dec, -1); });
    });
    app.querySelectorAll("[data-edit]").forEach(function (button) {
      button.addEventListener("click", function () { openDialog(button.dataset.edit); });
    });
    app.querySelectorAll("[data-delete]").forEach(function (button) {
      button.addEventListener("click", function () { removeHabit(button.dataset.delete); });
    });
    app.querySelectorAll("[data-action]").forEach(function (button) {
      button.addEventListener("click", function () { handleAction(button.dataset.action); });
    });
  }

  function handleAction(action) {
    if (action === "add") openDialog(null);
    if (action === "demo") loadDemo();
    if (action === "import") importInput.click();
    if (action === "export") exportCsv();
  }

  function haptic() {
    if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred("light");
  }

  function toggleHabit(id) {
    const date = today();
    if (!state.marks[id]) state.marks[id] = {};
    if (state.marks[id][date]) delete state.marks[id][date];
    else state.marks[id][date] = 1;
    saveState();
    haptic();
    render();
  }

  function changeCount(id, delta) {
    const habit = state.habits.find(function (item) { return item.id === id; });
    if (!habit) return;
    const date = today();
    const target = habit.dailyTarget || 1;
    const current = L.countFor(habit, state.marks, date);
    const next = Math.min(target, Math.max(0, current + delta));
    if (!state.marks[id]) state.marks[id] = {};
    if (next <= 0) delete state.marks[id][date];
    else state.marks[id][date] = next;
    saveState();
    haptic();
    render();
  }

  function openDialog(id) {
    editingId = id || null;
    const habit = id ? state.habits.find(function (item) { return item.id === id; }) : null;
    document.getElementById("dialog-title").textContent = habit ? "Изменить привычку" : "Новая привычка";
    form.elements.name.value = habit ? habit.name : "";
    form.elements.category.value = habit ? habit.category : "";
    form.elements.goal.value = habit ? habit.goalPerWeek : 7;
    form.elements.dailyTarget.value = habit ? habit.dailyTarget || 1 : 1;
    form.elements.unit.value = habit ? habit.unit || "" : "";
    dialog.showModal();
    setTimeout(function () { form.elements.name.focus(); }, 50);
  }

  function removeHabit(id) {
    const habit = state.habits.find(function (item) { return item.id === id; });
    if (!habit) return;
    if (!confirm("Удалить привычку «" + habit.name + "» вместе с отметками?")) return;
    state.habits = state.habits.filter(function (item) { return item.id !== id; });
    delete state.marks[id];
    saveState();
    render();
    showToast("Привычка удалена");
  }

  function loadDemo() {
    const date = today();
    const source = [
      { name: "Вода", category: "Здоровье", goalPerWeek: 7, dailyTarget: 8, unit: "стаканов" },
      { name: "Зарядка", category: "Здоровье", goalPerWeek: 5, dailyTarget: 1, unit: "" },
      { name: "Чтение", category: "Развитие", goalPerWeek: 7, dailyTarget: 4, unit: "по 5 минут" },
      { name: "Прогулка", category: "Спорт", goalPerWeek: 5, dailyTarget: 1, unit: "" }
    ];
    const savedName = state.profileName || "";
    state = { habits: [], marks: {}, profileName: savedName };
    source.forEach(function (item, index) {
      const habit = {
        id: "demo" + index,
        name: item.name,
        category: item.category,
        goalPerWeek: item.goalPerWeek,
        dailyTarget: item.dailyTarget,
        unit: item.unit,
        color: L.palette[index % L.palette.length],
        createdAt: L.addDays(date, -13),
        archived: false
      };
      state.habits.push(habit);
      state.marks[habit.id] = {};
      for (let back = 13; back >= 1; back--) {
        const day = L.addDays(date, -back);
        const count = Math.floor(Math.random() * (item.dailyTarget + 1));
        if (count > 0) state.marks[habit.id][day] = count;
      }
      state.marks[habit.id][date] = item.dailyTarget;
    });
    saveState();
    render();
    showToast("Пример загружен");
  }

  function importCsv(file) {
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const parsed = L.parseWideCsv(String(reader.result));
        if (state.habits.length && !confirm("Заменить текущие привычки данными из файла?")) return;
        state = { habits: parsed.habits, marks: parsed.marks, profileName: state.profileName || "" };
        saveState();
        render();
        showToast("Загружено привычек: " + parsed.habits.length);
      } catch (error) {
        showToast(error.message || "Не удалось прочитать файл");
      }
    };
    reader.readAsText(file, "utf-8");
  }

  function exportCsv() {
    const csv = "\uFEFF" + L.toWideCsv(state.habits, state.marks);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ritm-" + today() + ".csv";
    link.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  let toastTimer = null;
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("is-visible"); }, 2200);
  }

  document.querySelectorAll(".tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      view = tab.dataset.view;
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    const name = form.elements.name.value.trim();
    if (!name) {
      form.elements.name.focus();
      return;
    }
    const category = form.elements.category.value.trim() || "Другое";
    let goal = parseInt(form.elements.goal.value, 10);
    if (!goal || goal < 1) goal = 1;
    if (goal > 7) goal = 7;
    let dailyTarget = parseInt(form.elements.dailyTarget.value, 10);
    if (!dailyTarget || dailyTarget < 1) dailyTarget = 1;
    if (dailyTarget > 50) dailyTarget = 50;
    const unit = form.elements.unit.value.trim();
    if (editingId) {
      const habit = state.habits.find(function (item) { return item.id === editingId; });
      if (habit) {
        habit.name = name;
        habit.category = category;
        habit.goalPerWeek = goal;
        habit.dailyTarget = dailyTarget;
        habit.unit = unit;
      }
    } else {
      const habit = {
        id: "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: name,
        category: category,
        goalPerWeek: goal,
        dailyTarget: dailyTarget,
        unit: unit,
        color: L.palette[state.habits.length % L.palette.length],
        createdAt: today(),
        archived: false
      };
      state.habits.push(habit);
      state.marks[habit.id] = {};
    }
    saveState();
    dialog.close();
    render();
  });

  dialog.querySelectorAll("[data-close]").forEach(function (button) {
    button.addEventListener("click", function () { dialog.close(); });
  });

  dialog.addEventListener("click", function (event) {
    if (event.target === dialog) dialog.close();
  });

  function updateUserName() {
    document.getElementById("user-name").textContent = displayName();
  }

  function openNameDialog() {
    nameForm.elements.profileName.value = state.profileName || "";
    nameDialog.showModal();
    setTimeout(function () { nameForm.elements.profileName.focus(); }, 50);
  }

  nameForm.addEventListener("submit", function (event) {
    event.preventDefault();
    const value = nameForm.elements.profileName.value.trim();
    state.profileName = value;
    saveState();
    updateUserName();
    nameDialog.close();
    render();
    showToast(value ? "Имя сохранено" : "Будем звать тебя " + userName);
  });

  nameDialog.querySelectorAll("[data-close-name]").forEach(function (button) {
    button.addEventListener("click", function () { nameDialog.close(); });
  });

  nameDialog.addEventListener("click", function (event) {
    if (event.target === nameDialog) nameDialog.close();
  });

  document.getElementById("user-name").addEventListener("click", openNameDialog);

  importInput.addEventListener("change", function () {
    if (importInput.files && importInput.files[0]) importCsv(importInput.files[0]);
    importInput.value = "";
  });

  if (tg) {
    tg.ready();
    tg.expand();
  }

  updateUserName();
  render();
})();
