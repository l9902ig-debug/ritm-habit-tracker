(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HabitLogic = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const palette = ["#5B8C6E", "#C98A5B", "#6B7FB5", "#A46B8E", "#7A9E5B", "#B58B4A"];

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function isoDate(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }

  function parseISODate(value) {
    const parts = String(value).split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function addDays(value, count) {
    const date = parseISODate(value);
    date.setDate(date.getDate() + count);
    return isoDate(date);
  }

  function todayISO() {
    return isoDate(new Date());
  }

  function dateRange(from, to) {
    const result = [];
    let current = from;
    let guard = 0;
    while (current <= to && guard < 5000) {
      result.push(current);
      current = addDays(current, 1);
      guard++;
    }
    return result;
  }

  function startOfWeek(value) {
    const date = parseISODate(value);
    const offset = (date.getDay() + 6) % 7;
    date.setDate(date.getDate() - offset);
    return isoDate(date);
  }

  function parseBool(value) {
    const text = String(value).trim().toLowerCase();
    return ["true", "1", "да", "истина", "yes", "y", "x", "+"].indexOf(text) !== -1;
  }

  function detectDelimiter(line) {
    const semicolons = (line.match(/;/g) || []).length;
    const commas = (line.match(/,/g) || []).length;
    return semicolons > commas ? ";" : ",";
  }

  function splitCsvLine(line, delimiter) {
    const cells = [];
    let current = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (quoted) {
        if (char === '"') {
          if (line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            quoted = false;
          }
        } else {
          current += char;
        }
      } else if (char === '"') {
        quoted = true;
      } else if (char === delimiter) {
        cells.push(current);
        current = "";
      } else {
        current += char;
      }
    }
    cells.push(current);
    return cells;
  }

  function parseWideCsv(text) {
    const clean = String(text).replace(/^\uFEFF/, "");
    const lines = clean.split(/\r?\n/).filter(function (line) { return line.trim() !== ""; });
    if (!lines.length) throw new Error("Файл пустой");
    const delimiter = detectDelimiter(lines[0]);
    const cells = lines.map(function (line) { return splitCsvLine(line, delimiter); });
    const header = cells[0].map(function (value) { return value.trim(); });
    let dateStart = -1;
    for (let i = 0; i < header.length; i++) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(header[i])) {
        dateStart = i;
        break;
      }
    }
    if (dateStart === -1) throw new Error("Не нашла столбцы с датами вида 2026-11-24");
    const goalIndex = header.findIndex(function (value) {
      const text = value.toLowerCase();
      return text === "цель в неделю" || text === "дней в неделю";
    });
    const dailyIndex = header.findIndex(function (value) { return value.toLowerCase() === "цель в день"; });
    const unitIndex = header.findIndex(function (value) { return value.toLowerCase() === "единица"; });
    const dates = header.slice(dateStart);
    const habits = [];
    const marks = {};
    for (let r = 1; r < cells.length; r++) {
      const row = cells[r];
      const name = (row[0] || "").trim();
      if (!name) continue;
      const id = "h" + r + "-" + Math.random().toString(36).slice(2, 7);
      const goal = parseInt(goalIndex !== -1 ? row[goalIndex] : row[2], 10);
      const dailyRaw = dailyIndex !== -1 ? parseInt(row[dailyIndex], 10) : 1;
      const dailyTarget = isNaN(dailyRaw) ? 1 : Math.min(50, Math.max(1, dailyRaw));
      habits.push({
        id: id,
        name: name,
        category: (row[1] || "Другое").trim(),
        goalPerWeek: isNaN(goal) ? 7 : Math.min(7, Math.max(1, goal)),
        dailyTarget: dailyTarget,
        unit: unitIndex !== -1 ? (row[unitIndex] || "").trim() : "",
        color: palette[habits.length % palette.length],
        createdAt: dates[0] || todayISO(),
        archived: false
      });
      marks[id] = {};
      dates.forEach(function (date, index) {
        const raw = (row[dateStart + index] || "").trim();
        let count = 0;
        if (/^\d+$/.test(raw)) count = parseInt(raw, 10);
        else if (parseBool(raw)) count = dailyTarget;
        if (count > 0) marks[id][date] = count;
      });
    }
    if (!habits.length) throw new Error("В таблице не нашлось ни одной привычки");
    return { habits: habits, marks: marks };
  }

  function escapeCell(value) {
    const text = value == null ? "" : String(value);
    if (/[",;\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function collectDates(habits, marks) {
    const set = {};
    Object.keys(marks).forEach(function (id) {
      Object.keys(marks[id] || {}).forEach(function (date) { set[date] = true; });
    });
    habits.forEach(function (habit) {
      if (habit.createdAt) set[habit.createdAt] = true;
    });
    const dates = Object.keys(set).sort();
    return dates.length ? dates : [todayISO()];
  }

  function toWideCsv(habits, marks) {
    const dates = collectDates(habits, marks);
    const rows = [];
    rows.push(["Привычка", "Категория", "Дней в неделю", "Цель в день", "Единица"].concat(dates).map(escapeCell).join(","));
    habits.forEach(function (habit) {
      const target = habit.dailyTarget || 1;
      const cells = [habit.name, habit.category, String(habit.goalPerWeek), String(target), habit.unit || ""];
      dates.forEach(function (date) {
        const count = (marks[habit.id] || {})[date] || 0;
        cells.push(target > 1 ? String(count) : (count ? "TRUE" : "FALSE"));
      });
      rows.push(cells.map(escapeCell).join(","));
    });
    return rows.join("\r\n");
  }

  function countFor(habit, marks, date) {
    const value = (marks[habit.id] || {})[date];
    if (value === true) return 1;
    const number = Number(value);
    return isNaN(number) ? 0 : number;
  }

  function isDone(habit, marks, date) {
    return countFor(habit, marks, date) >= (habit.dailyTarget || 1);
  }

  function dayProgress(habit, marks, date) {
    const target = Math.max(1, habit.dailyTarget || 1);
    return Math.min(1, countFor(habit, marks, date) / target);
  }

  function computeStats(habit, marks, today) {
    const created = habit.createdAt && habit.createdAt <= today ? habit.createdAt : today;
    const days = dateRange(created, today);
    const done = days.filter(function (date) { return isDone(habit, marks, date); }).length;
    const total = days.length;
    const percent = total ? Math.round(done / total * 100) : 0;
    let cursor = isDone(habit, marks, today) ? today : addDays(today, -1);
    let streak = 0;
    let guard = 0;
    while (cursor >= created && isDone(habit, marks, cursor) && guard < 5000) {
      streak++;
      cursor = addDays(cursor, -1);
      guard++;
    }
    const weekDays = dateRange(startOfWeek(today), today);
    const weekDone = weekDays.filter(function (date) { return isDone(habit, marks, date); }).length;
    const weekGoal = habit.goalPerWeek || 7;
    const weekPercent = Math.min(100, Math.round(weekDone / weekGoal * 100));
    return {
      done: done,
      total: total,
      percent: percent,
      streak: streak,
      weekDone: weekDone,
      weekGoal: weekGoal,
      weekPercent: weekPercent,
      todayCount: countFor(habit, marks, today),
      dailyTarget: habit.dailyTarget || 1
    };
  }

  function rangeStats(habit, marks, today, length) {
    const days = dateRange(addDays(today, -(length - 1)), today);
    const done = days.filter(function (date) { return isDone(habit, marks, date); }).length;
    return {
      done: done,
      total: days.length,
      percent: days.length ? Math.round(done / days.length * 100) : 0
    };
  }

  return {
    palette: palette,
    isoDate: isoDate,
    parseISODate: parseISODate,
    addDays: addDays,
    todayISO: todayISO,
    dateRange: dateRange,
    startOfWeek: startOfWeek,
    parseWideCsv: parseWideCsv,
    toWideCsv: toWideCsv,
    computeStats: computeStats,
    rangeStats: rangeStats,
    countFor: countFor,
    isDone: isDone,
    dayProgress: dayProgress
  };
});
