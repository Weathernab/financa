// Charts: bars, lines, columns, donut and net worth history.
"use strict";

function bars(entries) {
  const rows = Array.isArray(entries[0]) ? entries : [];
  if (!rows.length) return `<div class="empty">Ni podatkov za prikaz.</div>`;
  const max = Math.max(...rows.map(([, value]) => Number(value || 0)), 1);
  return `<div class="bars">${rows.filter(([, value]) => Number(value) > 0).sort((a, b) => b[1] - a[1]).map(([label, value]) => `<div class="bar-row"><span>${escapeHtml(label)}</span><div class="bar" style="--value:${Math.max(2, value / max * 100)}%"><span></span></div><strong>${money(value)}</strong></div>`).join("")}</div>`;
}

function groupBy(items, key, valueKey = "amount") {
  const map = new Map();
  for (const item of items) map.set(item[key] || "drugo", (map.get(item[key] || "drugo") || 0) + Number(item[valueKey] || 0));
  return [...map.entries()];
}

function groupByCategoryGroup(items, valueKey = "amount") {
  const map = new Map();
  for (const item of items) {
    const group = item.categoryGroup || categoryGroupFor(item.category);
    map.set(group, (map.get(group) || 0) + Number(item[valueKey] || 0));
  }
  return [...map.entries()];
}

function lineChart(points, suffix = "") {
  if (!points.length) return `<div class="empty">Ni podatkov za graf.</div>`;
  const values = points.map(([, value]) => Number(value || 0));
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const rawRange = rawMax - rawMin;
  const padding = rawRange > 0 ? rawRange * 0.22 : Math.max(Math.abs(rawMax) * 0.015, 1);
  const min = rawMin - padding;
  const max = rawMax + padding;
  const w = 720;
  const h = 220;
  const coords = points.map(([, value], index) => {
    const x = points.length === 1 ? w / 2 : (index / (points.length - 1)) * w;
    const y = h - ((Number(value || 0) - min) / Math.max(0.0001, max - min)) * (h - 30) - 10;
    return [x, y];
  });
  return `<div class="chart"><svg viewBox="0 0 ${w} ${h + 36}" role="img" aria-label="Graf">
    <polyline fill="none" stroke="var(--accent)" stroke-width="4" points="${coords.map((p) => p.join(",")).join(" ")}" />
    ${coords.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="5" fill="var(--accent)" /><text x="${x}" y="${h + 24}" text-anchor="middle" fill="var(--muted)" font-size="11">${i === 0 || i === coords.length - 1 ? points[i][0].slice(0, 3) : ""}</text><text x="${x}" y="${Math.max(14, y - 10)}" text-anchor="middle" fill="var(--text)" font-size="12">${suffix ? NUMBER.format(points[i][1]) + suffix : money(points[i][1])}</text>`).join("")}
  </svg></div>`;
}

function trendChart(points, suffix = "") {
  return points.length >= 2
    ? lineChart(points, suffix)
    : `<div class="empty">Za trend sta potrebna vsaj dva meseca podatkov.</div>`;
}

function netWorthHistory() {
  const byMonth = new Map();
  for (const snapshot of [...(state.snapshots || [])].reverse()) {
    byMonth.set(`${snapshot.year}-${snapshot.month}`, { ...snapshot });
  }
  const current = monthlyData();
  byMonth.set(`${currentYear}-${currentMonth}`, {
    id: "current",
    month: currentMonth,
    year: currentYear,
    assets: current.assets,
    liabilities: current.liabilities,
    netWorth: current.netWorth,
    note: "Trenutni izračun",
  });
  return [...byMonth.values()]
    .sort((a, b) => Number(a.year) * 12 + Number(a.month) - (Number(b.year) * 12 + Number(b.month)));
}

function netWorthSeries() {
  return netWorthHistory().slice(-6).map((s) => [monthLabel(s.month, s.year), s.netWorth]);
}

function weeklyExpenseBars(expenses) {
  const weeks = [1, 2, 3, 4, 5].map((week) => [`${week}. teden`, 0]);
  for (const expense of expenses) {
    const parsedDay = Number(String(expense.date || "").split("-")[2]);
    const day = Number.isFinite(parsedDay) && parsedDay >= 1 ? parsedDay : 1;
    const week = Math.max(0, Math.min(4, Math.floor((day - 1) / 7)));
    weeks[week][1] += Number(expense.amount || 0);
  }
  return weeks.map(([label, value]) => [label, Math.max(0, value)]);
}

function columnChart(entries, formatValue = money) {
  if (!entries.length) return `<div class="empty">Ni podatkov za prikaz.</div>`;
  const max = Math.max(...entries.map(([, value]) => value), 1);
  const axisMax = Math.ceil(max / 100) * 100;
  return `<div class="column-chart">
    <div class="column-axis">${[1, 0.75, 0.5, 0.25, 0].map((ratio) => `<span>${money(axisMax * ratio).replace(",00", "")}</span>`).join("")}</div>
    <div class="columns">${entries.map(([label, value]) => `<div class="column-item"><strong>${formatValue(value)}</strong><div class="column-track"><span style="height:${Math.max(3, value / max * 100)}%"></span></div><small>${label}</small></div>`).join("")}</div>
  </div>`;
}

function weeklyColumnChart(expenses) {
  return columnChart(weeklyExpenseBars(expenses));
}

function monthlyExpenseColumns(limit = 6) {
  return recordedActivityMonths(limit).map(([month, year]) => [
    new Date(year, month - 1, 1).toLocaleDateString("sl-SI", { month: "short" }),
    Number(analyticsMonthlyData(month, year).expenseTotal || 0),
  ]);
}

function donutChart(entries) {
  const rows = (Array.isArray(entries[0]) ? entries : []).filter(([, value]) => Number(value) > 0).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return `<div class="empty">Ni podatkov za prikaz.</div>`;
  const total = rows.reduce((sum, [, value]) => sum + Number(value || 0), 0);
  let offset = 25;
  const colors = ["#2f8cff", "#24d6b0", "#ffc857", "#9b7cff", "#ff765f", "#8fa8be"];
  const segments = rows.map(([label, value], index) => {
    const pct = Number(value || 0) / total * 100;
    const segment = `<circle r="38" cx="50" cy="50" fill="none" stroke="${colors[index % colors.length]}" stroke-width="15" stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="${offset}" pathLength="100" />`;
    offset -= pct;
    return segment;
  }).join("");
  return `<div class="donut-wrap"><div class="donut"><svg viewBox="0 0 100 100">${segments}<circle r="28" cx="50" cy="50" fill="var(--surface)" /></svg><div><strong>${money(total)}</strong><span>Skupaj</span></div></div><div class="donut-legend">${rows.map(([label, value], index) => `<div><i style="background:${colors[index % colors.length]}"></i><span>${escapeHtml(label)}</span><strong>${money(value)}</strong><small>${NUMBER.format(value / total * 100)} %</small></div>`).join("")}</div></div>`;
}

function goalSummary() {
  if (!state.goals.length) return `<div class="empty">Ni ciljev.</div>`;
  return state.goals.map((goal) => {
    const pct = Math.min(100, Number(goal.currentAmount || 0) / Math.max(1, Number(goal.targetAmount || 0)) * 100);
    return `<div style="margin-bottom:14px"><strong>${escapeHtml(goal.name)}</strong><div class="progress" style="--value:${pct}%"><span></span></div><small>${NUMBER.format(pct)} %</small></div>`;
  }).join("");
}

function recordedActivityMonths(limit = 6) {
  const periods = new Set();
  for (const item of [...(state.incomes || []), ...(state.expenses || [])]) {
    const [year, month] = String(item.date || "").split("-").map(Number);
    if (year && month) periods.add(`${year}-${pad(month)}`);
  }
  return [...periods]
    .sort()
    .slice(-limit)
    .map((period) => {
      const [year, month] = period.split("-").map(Number);
      return [month, year];
    });
}
