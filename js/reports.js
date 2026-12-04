// Accounts, investments, net worth, monthly review, month closing and analytics.
"use strict";

function recentTransactions(limit = 10) {
  return [...(state.transactions || [])].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, limit);
}

// Income categories have no expense group; show them as income instead of "Drugo / za pregled".
function transactionGroupLabel(tx) {
  if (Number(tx.amount) > 0 && incomeCategories.includes(tx.category) && !expenseCategories.includes(tx.category)) return "Prihodki";
  return tx.categoryGroup || categoryGroupFor(tx.category);
}

function shortDate(value) {
  const [year, month, day] = String(value || "").split("-").map(Number);
  if (!year || !month || !day) return escapeHtml(value || "");
  return year === currentYear ? `${day}. ${month}.` : `${day}. ${month}. ${year}`;
}

// review: rows of the "Za pregled" card get the category picker; elsewhere review rows only show their status.
function modernTransactionsTable(rows, { review = false, monthHeaders = false } = {}) {
  if (!rows.length) return `<div class="empty">Ni transakcij.</div>`;
  let lastMonth = "";
  const body = rows.map((tx) => {
    const amount = Number(tx.amount || 0);
    const pending = tx.status === "za pregled";
    const statusPill = tx.status && !["pripravljeno", "za pregled", tx.category].includes(tx.status) ? `<span class="pill status-pill">${escapeHtml(tx.status)}</span>` : "";
    const confidence = pending || tx.confidence === "low" ? ` · ${escapeHtml(confidenceLevels[tx.confidence] || "Nejasno")}` : "";
    const category = review && pending
      ? `<span class="review-pick"><select data-review-category="${escapeAttr(tx.id)}" aria-label="Kategorija">${visibleCategories(importCategories, tx.category).map((c) => option(c, tx.category)).join("")}</select>${tx.category && tx.category !== "za pregled" ? `<button class="button secondary review-confirm" type="button" title="Potrdi kategorijo" aria-label="Potrdi kategorijo" data-review-confirm="${escapeAttr(tx.id)}">✓</button>` : ""}</span>`
      : `<span class="pill${pending ? " warning" : ""}">${escapeHtml(pending ? "za pregled" : tx.category || "za pregled")}</span>${tx.subcategory && !pending ? `<small class="muted">${escapeHtml(tx.subcategory)}</small>` : ""}`;
    const monthKey = String(tx.date || "").slice(0, 7);
    let header = "";
    if (monthHeaders && monthKey !== lastMonth) {
      lastMonth = monthKey;
      const [year, month] = monthKey.split("-").map(Number);
      header = year && month ? `<tr class="tx-month"><td colspan="7">${escapeHtml(monthLabel(month, year))}</td></tr>` : "";
    }
    return `${header}<tr class="${pending ? "review-row" : ""}">
      <td class="tx-date" title="${escapeAttr(tx.date || "")}">${shortDate(tx.date)}</td>
      <td class="tx-desc"><strong>${escapeHtml(tx.description || "")}</strong> ${statusPill}<small class="muted">${escapeHtml(tx.source || "")}${confidence}</small><small class="tx-mobile-meta">${shortDate(tx.date)} · ${escapeHtml(tx.account || "")} · ${escapeHtml(transactionGroupLabel(tx))}</small></td>
      <td class="tx-group">${escapeHtml(transactionGroupLabel(tx))}</td>
      <td class="tx-category">${category}</td>
      <td class="tx-account">${escapeHtml(tx.account || "")}</td>
      <td class="tx-amount"><strong class="${amount < 0 ? "negative" : "positive"}">${money(amount)}</strong></td>
      <td class="tx-menu">${rowActionMenu("transactions", tx.id, { allowRule: !tx.transferManaged && !tx.balanceAdjustment, allowDuplicate: !tx.balanceAdjustment, allowRecurring: !tx.transferManaged && !tx.balanceAdjustment })}</td>
    </tr>`;
  }).join("");
  return `<table class="tx-table"><thead><tr><th>Datum</th><th>Opis</th><th>Skupina</th><th>Kategorija</th><th>Račun</th><th class="tx-amount">Znesek</th><th></th></tr></thead><tbody>${body}</tbody></table>`;
}

function liabilityColumns() {
  return [["Rok", (r) => escapeHtml(r.dueDate ?? "")], ["Naziv", (r) => escapeHtml(r.name ?? "")], ["Znesek", (r) => money(r.amount)], ["Status", (r) => `<span class="pill">${escapeHtml(r.status ?? "")}</span>`], ["Kategorija", (r) => escapeHtml(r.category ?? "")], ["Opomba", (r) => escapeHtml(r.note || "")]];
}

function taxColumns() {
  return [["Datum", (r) => escapeHtml(r.date ?? "")], ["Naziv", (r) => escapeHtml(r.name ?? "")], ["Vrsta", (r) => escapeHtml(r.type ?? "")], ["Znesek", (r) => money(r.amount)], ["Status", (r) => `<span class="pill">${escapeHtml(r.status ?? "")}</span>`], ["Rok", (r) => escapeHtml(r.dueDate ?? "")], ["Opomba", (r) => escapeHtml(r.note || "")]];
}

function accountsView() {
  const data = monthlyData();
  return `<section class="grid metrics">
    ${metricCard(["Sredstva na računih", data.accountAssets, "računi in premoženje", "positive"])}
    ${metricCard(["Investicije", data.investmentAssets, "ločeno prištete pozicije", "positive"])}
    ${metricCard(["Odprte obveznosti", data.liabilities, "brez dvojnikov", "warning"])}
  </section>
  <div class="card" style="margin-top:14px"><div class="card-header"><h3>Računi in premoženje</h3></div><div class="card-body table-wrap">${table("accounts", data.countedAccounts, [["Naziv", (r) => escapeHtml(r.name ?? "")], ["Stanje", (r) => `<strong>${money(r.balance)}</strong>`], ["Vrsta", (r) => escapeHtml(r.type ?? "")], ["Opomba", (r) => escapeHtml(r.note || "")]])}</div></div>`;
}

function investmentsView() {
  const portfolioAccounts = investmentAccounts();
  const standalonePositions = netWorthBreakdown().investments;
  const accountValue = sum(portfolioAccounts, "balance");
  const positionValue = sum(standalonePositions, "currentValue");
  const current = accountValue + positionValue;
  const positionsWithCost = state.investments.filter((item) => Number(item.quantity || 0) > 0 && Number(item.averagePrice || 0) > 0);
  const invested = positionsWithCost.reduce((total, item) => total + Number(item.quantity) * Number(item.averagePrice), 0);
  const valuedPositions = sum(positionsWithCost, "currentValue");
  const returnMetric = positionsWithCost.length
    ? metricCard(["Donos pozicij", valuedPositions - invested, "samo pozicije z nakupno ceno", valuedPositions - invested >= 0 ? "positive" : "negative"])
    : unavailableMetric("Donos", "Dodaj prvo investicijsko pozicijo");
  const allocation = [
    ...portfolioAccounts.map((account) => [account.name, account.balance]),
    ...standalonePositions.map((position) => [position.type || position.name, position.currentValue]),
  ];
  return `<section class="grid metrics">
    ${metricCard(["Skupna vrednost", current, `${portfolioAccounts.length} investicijskih računov`, "positive"])}
    ${metricCard(["Dodano ta mesec", sum(state.investments.filter((i) => sameMonth(i)), "addedThisMonth"), monthLabel(filters.month, filters.year), "positive"])}
    ${returnMetric}
  </section>
  <section class="grid two-col" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Investicijski računi</h3></div><div class="card-body">${portfolioAccounts.length ? netWorthItems(portfolioAccounts, "balance") : `<div class="empty">IBKR ali Crypto dodaj v začetnem setupu.</div>`}</div></div>
    <div class="card"><div class="card-header"><h3>Razdelitev portfelja</h3></div><div class="card-body">${bars(allocation)}</div></div>
  </section>
  <section class="card" style="margin-top:14px">
    <div class="card-header"><h3>Posamezne pozicije</h3><span class="pill">ročni vnosi</span></div>
    <div class="card-body table-wrap">${table("investments", state.investments, [["Datum", (r) => escapeHtml(r.date ?? "")], ["Naziv", (r) => escapeHtml(r.name ?? "")], ["Ticker", (r) => escapeHtml(r.ticker ?? "")], ["Vrsta", (r) => escapeHtml(r.type ?? "")], ["Količina", (r) => escapeHtml(r.quantity ?? "")], ["Trenutna vrednost", (r) => money(r.currentValue)], ["Donos", (r) => Number(r.quantity || 0) && Number(r.averagePrice || 0) ? money(Number(r.currentValue || 0) - Number(r.quantity) * Number(r.averagePrice)) : "-"]])}</div>
  </section>`;
}

function investmentAccounts() {
  return dedupeFinancialItems(state.accounts || [], canonicalAssetKey).filter((item) =>
    ["ibkr", "crypto"].includes(canonicalAssetKey(item))
  );
}

function netWorthSourceHtml(data) {
  const sourceLabel = data.netWorthSource === "snapshot"
    ? `Posnetek za ${monthLabel(filters.month, filters.year)}`
    : "Trenutno stanje računov";
  const detail = data.netWorthSource === "snapshot"
    ? "Za izbran pretekli mesec aplikacija uporabi posnetek, shranjen ob zaključku meseca. Današnje spremembe računov tega meseca ne prepisujejo več."
    : "Za trenutni mesec aplikacija sešteje trenutna sredstva in odšteje odprte obveznosti.";
  return `<section class="card" style="margin-top:14px">
    <div class="card-header"><div><h3>Vir net worth izračuna</h3><p>${escapeHtml(detail)}</p></div><span class="pill">${escapeHtml(sourceLabel)}</span></div>
    <div class="card-body nw-breakdown">
      <div><span>Sredstva v izračunu</span><strong class="positive">${money(data.assets)}</strong></div>
      <div><span>Obveznosti v izračunu</span><strong class="negative">${money(data.liabilities)}</strong></div>
      <div><span>Neto vrednost</span><strong>${money(data.netWorth)}</strong></div>
    </div>
  </section>`;
}

function flatNetWorthWarning(rows) {
  const recent = rows.slice(-3).filter((item) => Number.isFinite(Number(item.netWorth)));
  if (recent.length < 3) return "";
  const values = recent.map((item) => Math.round(Number(item.netWorth || 0) * 100));
  if (new Set(values).size !== 1) return "";
  return `<div class="notice warning" style="margin-bottom:12px">Zadnji trije posnetki imajo enako neto vrednost (${money(recent[0].netWorth)}). To običajno pomeni, da so bili pretekli meseci zaključeni z istim trenutnim stanjem računov. Popravi vrednosti v tabeli "Mesečni posnetki", če poznaš dejanska stanja za te mesece.</div>`;
}

function netWorthView() {
  const data = monthlyData();
  const snapshotRows = netWorthHistory();
  return `<div class="actions" style="justify-content:flex-start;margin-bottom:14px"><button class="button" data-nav="setup">Posodobi najnovejše stanje</button><span class="pill">Izračun brez podvojenih zapisov</span></div>
  <section class="grid metrics">
    ${metricCard(["Sredstva", data.assets, `${money(data.accountAssets)} premoženje + ${money(data.investmentAssets)} investicije`, "positive"])}
    ${metricCard(["Obveznosti", data.liabilities, `${data.countedLiabilities.length} odprtih postavk`, "warning"])}
    ${metricCard(["Neto vrednost", data.netWorth, "sredstva minus obveznosti", data.netWorth >= 0 ? "positive" : "negative"])}
  </section>
  ${netWorthSourceHtml(data)}
  <section class="grid three-col" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Premoženje</h3><strong class="positive">${money(data.accountAssets)}</strong></div><div class="card-body">${netWorthItems(data.countedAccounts, "balance")}</div></div>
    <div class="card"><div class="card-header"><h3>Investicije</h3><strong class="positive">${money(data.investmentAssets)}</strong></div><div class="card-body">${netWorthItems(data.countedInvestments, "currentValue")}</div></div>
    <div class="card"><div class="card-header"><h3>Obveznosti</h3><strong class="negative">${money(data.liabilities)}</strong></div><div class="card-body">${netWorthItems(data.countedLiabilities, "amount")}</div></div>
  </section>
  <section class="grid two-col" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Gibanje neto vrednosti</h3></div><div class="card-body">${flatNetWorthWarning(snapshotRows)}${trendChart(snapshotRows.map((s) => [monthLabel(s.month, s.year), s.netWorth]))}</div></div>
    <div class="card"><div class="card-header"><h3>Mesečni posnetki</h3></div><div class="card-body table-wrap">${table("snapshots", sortedSnapshots(), [["Mesec", (r) => `${r.month}/${r.year}`], ["Sredstva", (r) => money(r.assets)], ["Obveznosti", (r) => money(r.liabilities)], ["Neto vrednost", (r) => money(r.netWorth)], ["Opomba", (r) => escapeHtml(r.note || "")]])}</div></div>
  </section>`;
}

function netWorthItems(items, key) {
  if (!items.length) return `<div class="empty">Ni postavk.</div>`;
  return `<div class="nw-breakdown">${items.map((item) => `<div><span>${escapeHtml(item.name || item.ticker || "Postavka")}</span><strong>${money(item[key])}</strong></div>`).join("")}</div>`;
}

function goalsView() {
  return `<div class="grid three-col">${state.goals.map((goal) => {
    const pct = Math.min(100, Number(goal.currentAmount || 0) / Math.max(1, Number(goal.targetAmount || 0)) * 100);
    return `<article class="card metric goal-card"><div class="card-inline-head"><span>${escapeHtml(goal.priority || "")} prioriteta</span>${rowActionMenu("goals", goal.id)}</div><strong>${escapeHtml(goal.name)}</strong><small>${money(goal.currentAmount)} od ${money(goal.targetAmount)} do ${escapeHtml(goal.dueDate || "")}</small><div class="progress" style="--value:${pct}%"><span></span></div><small>${NUMBER.format(pct)} %</small></article>`;
  }).join("")}</div>`;
}

function monthlyView() {
  const data = monthlyData();
  const note = state.monthlyNotes.find((n) => Number(n.month) === Number(filters.month) && Number(n.year) === Number(filters.year));
  const closure = monthClosure(filters.month, filters.year);
  const displayed = closure?.analytics ? { ...data, ...closure.analytics } : data;
  const expenseCategories = closure?.analytics?.expenseByCategory || groupBy(data.expenses, "category");
  const netWorthMetric = displayed.netWorthChange === null
    ? unavailableMetric("Sprememba neto vrednosti", "Potrebna sta dva zaključena meseca")
    : metricCard(["Sprememba neto vrednosti", displayed.netWorthChange, "glede na prejšnji zaključen mesec", displayed.netWorthChange >= 0 ? "positive" : "negative"]);
  return `${filterHtml("expenses")}
    <div class="month-close-bar ${closure ? "closed" : ""}">
      <div><strong>${closure ? "Mesec je zaključen" : "Mesec še ni zaključen"}</strong><span>${closure ? `Zaključeno ${formatSyncTime(closure.closedAt)}. Analitične številke so zaklenjene.${closure.recalculatedAt ? ` Popravljeno ${formatSyncTime(closure.recalculatedAt)}.` : ""}` : "Zaključek shrani neto vrednost, komentar in budgete ter pripravi naslednji mesec."}</span></div>
      ${closure
        ? `<span class="sync-badge success">Zaklenjeno</span>${currentProfile.role === "admin" ? `<button class="button secondary" type="button" data-action="rebuild-month-closure">Osveži zaključek</button><button class="button secondary" type="button" data-action="set-closure-net-worth">Popravi neto vrednost</button>` : ""}`
        : isFutureMonth(filters.month, filters.year)
          ? `<span class="sync-badge">Mesec se še ni začel</span>`
          : `<button class="button" type="button" data-action="close-month">Zaključi mesec</button>`}
    </div>
    <section class="grid metrics" style="margin-top:14px">
      ${metricCard(["Prihodki", displayed.incomeTotal, monthLabel(filters.month, filters.year), "positive"])}
      ${metricCard(["Stroški", displayed.expenseTotal, Number(displayed.reimbursedTotal || 0) > 0 ? `tvoj del · vrnjeno ${money(displayed.reimbursedTotal)}` : "skupaj", "negative"])}
      ${metricCard(["Prihranek", displayed.saved, `${NUMBER.format(displayed.savingsRate)} % savings rate`, displayed.saved >= 0 ? "positive" : "negative"])}
      ${metricCard(["Investirano", displayed.invested, "ta mesec", "positive"])}
      ${netWorthMetric}
    </section>
    <section class="grid two-col" style="margin-top:14px">
      <div class="card"><div class="card-header"><h3>Največje kategorije stroškov</h3></div><div class="card-body">${bars(expenseCategories)}</div></div>
      <div class="card"><div class="card-header"><h3>Poraba po tednih</h3><span class="pill">${monthLabel(filters.month, filters.year)}</span></div><div class="card-body">${weeklyColumnChart(data.expenses)}</div></div>
    </section>
    <section class="card" style="margin-top:14px"><div class="card-header"><h3>Komentar meseca</h3>${note ? `<button class="button secondary" data-edit="monthlyNotes:${note.id}">Uredi</button>` : `<button class="button" data-add="monthlyNotes">Dodaj komentar</button>`}</div><div class="card-body">${noteHtml(note)}</div></section>
    ${monthlyBudgetView(filters.month, filters.year)}`;
}

function monthClosure(month, year) {
  return (state.monthClosures || []).find((item) => Number(item.month) === Number(month) && Number(item.year) === Number(year)) || null;
}

function previousMonthPeriod(month, year) {
  return month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
}

function nextMonthPeriod(month, year) {
  return month === 12 ? { month: 1, year: year + 1 } : { month: month + 1, year };
}

function budgetRowsForMonth(month, year) {
  const closure = monthClosure(month, year);
  if (Array.isArray(closure?.budgets)) {
    return closure.budgets.map((locked) => {
      const budget = (state.budgets || []).find((item) => item.category === locked.category);
      const available = Number(locked.available || 0);
      const spent = Number(locked.spent || 0);
      return {
        ...(budget || {}),
        ...locked,
        id: budget?.id || "",
        base: Number(budget?.monthlyAmount || available),
        carry: Math.max(0, available - Number(budget?.monthlyAmount || available)),
        percent: available > 0 ? spent / available * 100 : 0,
      };
    });
  }
  const expenses = reportingExpenses(month, year);
  const previous = previousMonthPeriod(Number(month), Number(year));
  const previousClosure = monthClosure(previous.month, previous.year);
  return (state.budgets || []).map((budget) => {
    const base = Number(budget.monthlyAmount || 0);
    const prior = previousClosure?.budgets?.find((item) => item.category === budget.category);
    const carry = budget.rollover === "da" ? Math.max(0, Number(prior?.unused || 0)) : 0;
    const available = base + carry;
    const spent = sum(expenses.filter((item) => item.category === budget.category));
    const percent = available > 0 ? spent / available * 100 : 0;
    return { ...budget, base, carry, available, spent, unused: Math.max(0, available - spent), percent };
  });
}

function monthlyBudgetView(month, year) {
  const rows = budgetRowsForMonth(month, year);
  const locked = Boolean(monthClosure(month, year));
  return `<section class="card" style="margin-top:14px"><div class="card-header"><div><h3>Budgeti</h3><p>Poraba glede na načrt za ${monthLabel(month, year)}.</p></div>${locked ? `<span class="pill">Zaklenjeno</span>` : `<button class="button secondary" data-add="budgets">Dodaj budget</button>`}</div><div class="card-body">
    ${rows.length ? `<div class="budget-grid">${rows.map((row) => `<article class="budget-item ${row.percent >= 100 ? "over" : row.percent >= 80 ? "warning" : ""}">
      <div class="card-inline-head"><strong>${escapeHtml(row.category)}</strong>${!locked && row.id ? rowActionMenu("budgets", row.id) : ""}</div>
      <div class="budget-values"><span>${money(row.spent)} porabljeno</span><b>${money(row.available)}</b></div>
      <div class="progress" style="--value:${Math.min(100, row.percent)}%"><span></span></div>
      <small>${NUMBER.format(row.percent)} %${row.carry ? ` · prenos ${money(row.carry)}` : ""}${row.percent >= 100 ? " · budget presežen" : row.percent >= 80 ? " · približuješ se meji" : ""}</small>
    </article>`).join("")}</div>` : `<div class="empty">Dodaj prvi mesečni budget po kategoriji.</div>`}
  </div></section>`;
}

function isFutureMonth(month, year) {
  return Number(year) > currentYear || (Number(year) === currentYear && Number(month) > currentMonth);
}

function openMonthCloseModal() {
  if (monthClosure(filters.month, filters.year) || isFutureMonth(filters.month, filters.year)) return;
  modal = { collection: "closeMonth", title: "Zaključi mesec", item: { month: filters.month, year: filters.year } };
  render();
}

function closeMonth(values) {
  const month = Number(modal?.item?.month || filters.month);
  const year = Number(modal?.item?.year || filters.year);
  if (monthClosure(month, year) || isFutureMonth(month, year)) return closeModal();
  const differences = isOwnerProfile() ? monthEndBalanceDifferences(month, year, values) : [];
  if (differences.some((item) => Math.abs(item.difference) >= MONTH_END_WARNING)) {
    const lines = differences.map((item) => `${item.account.name}: v aplikaciji ${money(item.app)}, dejansko ${money(item.actual)} (razlika ${signed(item.difference)})`);
    if (!confirm(`Stanje se ne ujema z aplikacijo:\n${lines.join("\n")}\n\nNekaj verjetno manjka ali je zapisano dvakrat (preveri "Zdravje podatkov"). Zapišem uskladitev na ${differences[0].date} in zaključim mesec?`)) return;
  }
  if (differences.length) createBackup(`pred uskladitvijo ob zaključku ${month}/${year}`, state);
  const monthEndAdjustments = differences.length ? applyMonthEndAdjustments(differences, month, year) : [];
  const data = monthlyData(month, year);
  const analytics = analyticsMonthlyData(month, year, { ignoreClosure: true });
  const reconstructed = reconstructNetWorthAsOf(month, year);
  createBackup(`pred zaključkom ${month}/${year}`, state);
  const snapshot = {
    id: snapshotForMonth(month, year)?.id || crypto.randomUUID(),
    month, year,
    assets: reconstructed.assets,
    liabilities: reconstructed.liabilities,
    netWorth: reconstructed.netWorth,
    note: `Zaključek meseca ${monthLabel(month, year)}`,
  };
  replaceOrInsertRecord("snapshots", snapshot);
  setClosureBaseline(month, year, reconstructed);
  const existingNote = state.monthlyNotes.find((item) => Number(item.month) === month && Number(item.year) === year);
  const note = {
    ...(existingNote || {}),
    id: existingNote?.id || crypto.randomUUID(),
    month, year,
    good: values.good || existingNote?.good || "",
    bad: values.bad || existingNote?.bad || "",
    next: values.next || existingNote?.next || "",
  };
  replaceOrInsertRecord("monthlyNotes", note);
  state.monthClosures = [{
    id: crypto.randomUUID(), month, year, closedAt: new Date().toISOString(),
    analytics: {
      version: 2,
      incomeTotal: analytics.incomeTotal,
      expenseTotal: analytics.expenseTotal,
      saved: analytics.saved,
      savingsRate: analytics.savingsRate,
      invested: data.invested,
      netWorth: reconstructed.netWorth,
      expenseByGroup: groupByCategoryGroup(data.expenses),
      expenseByCategory: groupBy(data.expenses, "category"),
      expenseByKind: groupBy(data.expenses, "kind"),
      recurringExpenseByCategory: groupBy(data.expenses.filter((item) => item.kind !== "enkratni večji"), "category"),
      recurringExpenseTotal: sum(data.expenses.filter((item) => item.kind !== "enkratni večji")),
      reimbursedTotal: data.reimbursedTotal,
      incomeByType: ["reden", "sezonski", "izreden"].map((type) => [type, sum(data.incomes.filter((item) => incomeClassification(item) === type))]),
    },
    budgets: budgetRowsForMonth(month, year).map(({ category, available, spent, unused }) => ({ category, available, spent, unused })),
  }, ...(state.monthClosures || [])];
  if (monthEndAdjustments.length) {
    const closedKey = `${year}-${pad(month)}`;
    refreshClosedMonthsAfterCorrection(
      closedPeriodsForDates([lastDayOfMonth(month, year)]).filter((period) => period.key !== closedKey),
      `Uskladitev ob zaključku ${monthLabel(month, year)}`
    );
  }
  const next = nextMonthPeriod(month, year);
  filters.month = next.month;
  filters.year = next.year;
  save();
  modal = null;
  render();
}

function periodFromDate(value) {
  const [year, month] = String(value || "").split("-").map(Number);
  return year && month ? { month, year, key: `${year}-${pad(month)}` } : null;
}

function affectedClosedPeriods(previousDate, nextDate) {
  return closedPeriodsForDates([previousDate, nextDate]);
}

function liveBudgetRowsForMonth(month, year) {
  const expenses = reportingExpenses(month, year);
  const previous = previousMonthPeriod(Number(month), Number(year));
  const previousClosure = monthClosure(previous.month, previous.year);
  return (state.budgets || []).map((budget) => {
    const base = Number(budget.monthlyAmount || 0);
    const prior = previousClosure?.budgets?.find((item) => item.category === budget.category);
    const carry = budget.rollover === "da" ? Math.max(0, Number(prior?.unused || 0)) : 0;
    const available = base + carry;
    const spent = sum(expenses.filter((item) => item.category === budget.category));
    return { category: budget.category, available, spent, unused: Math.max(0, available - spent) };
  });
}

// The month's net worth as it was confirmed, moved only by what the correction changed in the
// reconstruction (baseline = the reconstruction the stored values belong to). History before a
// setup that set balances directly cannot be reconstructed, so it is never used as a whole.
function correctedClosureValues(existing, snapshot, reconstructed) {
  const base = closureBaselines.get(`${existing.year}-${existing.month}`);
  if (!base || !snapshot) return { assets: reconstructed.assets, liabilities: reconstructed.liabilities };
  return {
    assets: roundCents(Number(snapshot.assets || 0) + reconstructed.assets - Number(base.assets || 0)),
    liabilities: roundCents(Number(snapshot.liabilities || 0) + reconstructed.liabilities - Number(base.liabilities || 0)),
  };
}

// Baseline of each closed month: the reconstruction as the app last showed the data, i.e. before the
// action that is now correcting it. Taken on every render when the data changed.
const closureBaselines = new Map();
let closureBaselineKey = "";

function ensureClosureBaselines({ force = false } = {}) {
  const key = JSON.stringify([currentProfile?.id, state.meta?.updatedAt, state.meta?.revision, (state.monthClosures || []).length,
    (state.transactions || []).length, (state.expenses || []).length, (state.incomes || []).length,
    (state.liabilities || []).map((item) => `${item.amount}|${(item.history || []).length}`).join(",")]);
  if (!force && key === closureBaselineKey) return;
  closureBaselineKey = key;
  closureBaselines.clear();
  for (const closure of state.monthClosures || []) {
    const reconstructed = reconstructNetWorthAsOf(closure.month, closure.year);
    closureBaselines.set(`${closure.year}-${closure.month}`, { assets: reconstructed.assets, liabilities: reconstructed.liabilities });
  }
}

function setClosureBaseline(month, year, reconstructed) {
  closureBaselines.set(`${year}-${month}`, { assets: reconstructed.assets, liabilities: reconstructed.liabilities });
}

function rebuildMonthClosure(month, year, reason) {
  const existing = monthClosure(month, year);
  if (!existing) return false;
  const data = monthlyData(month, year);
  const analytics = analyticsMonthlyData(month, year, { ignoreClosure: true });
  const reconstructed = reconstructNetWorthAsOf(month, year);
  const values = correctedClosureValues(existing, snapshotForMonth(month, year), reconstructed);
  const snapshot = {
    id: snapshotForMonth(month, year)?.id || crypto.randomUUID(),
    month,
    year,
    assets: values.assets,
    liabilities: values.liabilities,
    netWorth: roundCents(values.assets - values.liabilities),
    note: `Popravljen zaključek meseca ${monthLabel(month, year)}`,
  };
  replaceOrInsertRecord("snapshots", snapshot);
  setClosureBaseline(month, year, reconstructed);
  replaceRecordById("monthClosures", existing.id, {
    ...existing,
    recalculatedAt: new Date().toISOString(),
    correctionLog: [
      ...(existing.correctionLog || []),
      { at: new Date().toISOString(), reason },
    ],
    analytics: {
      ...(existing.analytics || {}),
      version: 2,
      incomeTotal: analytics.incomeTotal,
      expenseTotal: analytics.expenseTotal,
      saved: analytics.saved,
      savingsRate: analytics.savingsRate,
      invested: data.invested,
      netWorth: snapshot.netWorth,
      expenseByGroup: groupByCategoryGroup(data.expenses),
      expenseByCategory: groupBy(data.expenses, "category"),
      expenseByKind: groupBy(data.expenses, "kind"),
      recurringExpenseByCategory: groupBy(data.expenses.filter((item) => item.kind !== "enkratni večji"), "category"),
      recurringExpenseTotal: sum(data.expenses.filter((item) => item.kind !== "enkratni večji")),
      reimbursedTotal: data.reimbursedTotal,
      incomeByType: ["reden", "sezonski", "izreden"].map((type) => [type, sum(data.incomes.filter((item) => incomeClassification(item) === type))]),
    },
    budgets: liveBudgetRowsForMonth(month, year),
  });
  return true;
}

function setClosedMonthNetWorth(month, year, assets, liabilities) {
  const existing = monthClosure(month, year);
  if (!existing) return false;
  const reconstructed = reconstructNetWorthAsOf(month, year);
  createBackup(`pred ročnim popravkom neto vrednosti ${month}/${year}`, state);
  const netWorth = roundCents(assets - liabilities);
  replaceOrInsertRecord("snapshots", {
    id: snapshotForMonth(month, year)?.id || crypto.randomUUID(),
    month, year, assets: roundCents(assets), liabilities: roundCents(liabilities), netWorth,
    note: `Ročno popravljena neto vrednost ${monthLabel(month, year)}`,
  });
  setClosureBaseline(month, year, reconstructed);
  replaceRecordById("monthClosures", existing.id, {
    ...existing,
    recalculatedAt: new Date().toISOString(),
    correctionLog: [...(existing.correctionLog || []), { at: new Date().toISOString(), reason: `Ročno vpisana neto vrednost ${money(netWorth)}` }],
    analytics: { ...(existing.analytics || {}), netWorth },
  });
  return true;
}

function refreshClosedMonthsAfterCorrection(periods, reason) {
  if (!periods.length || importDryRun) return;
  createBackup(`pred popravkom zaključenega meseca`, state);
  periods.forEach((period) => rebuildMonthClosure(period.month, period.year, reason));
  cloudStatus = { state: "local", message: `Popravek je posodobil ${periods.length} zaključenih mesecev. Spremembe čakajo na sinhronizacijo.` };
}

function noteHtml(note) {
  if (!note) return `<div class="empty">Za ta mesec še ni komentarja.</div>`;
  return `<p><strong>Kaj je šlo dobro</strong><br>${escapeHtml(note.good || "-")}</p><p><strong>Kaj je šlo slabo</strong><br>${escapeHtml(note.bad || "-")}</p><p><strong>Kaj popraviti</strong><br>${escapeHtml(note.next || "-")}</p>`;
}

function analyticsView() {
  const completedMonths = completedActivityMonths(6);
  const months = completedMonths;
  const monthData = completedMonths.map(([month, year]) => analyticsMonthlyData(month, year));
  const incomeSeries = months.map(([m, y]) => [monthLabel(m, y), recurringIncomeTotal(m, y)]);
  const expenseSeries = months.map(([m, y]) => [monthLabel(m, y), analyticsMonthlyData(m, y).expenseTotal]);
  const savingsSeries = months.map(([m, y]) => {
    const d = analyticsMonthlyData(m, y);
    return [monthLabel(m, y), d.savingsRate];
  }).filter(([, rate], index) => recurringIncomeTotal(months[index][0], months[index][1]) > 0);
  const completedKeys = new Set(completedMonths.map(([month, year]) => `${year}-${pad(month)}`));
  const nwSeries = netWorthHistory().filter((s) => completedKeys.has(`${s.year}-${pad(s.month)}`)).map((s) => [monthLabel(s.month, s.year), s.netWorth]);
  const averageIncome = average(monthData.map((item) => item.incomeTotal));
  const averageExpenses = average(monthData.map((item) => item.expenseTotal));
  const averageSavings = average(monthData.map((item) => item.saved));
  const latestCompleted = completedMonths[completedMonths.length - 1];
  const focusMonth = latestCompleted?.[0] || filters.month;
  const focusYear = latestCompleted?.[1] || filters.year;
  const structure = analyticsExpenseEntries(focusMonth, focusYear, "kind");
  return `<section class="grid metrics">
    ${metricCard(["Povp. redni prihodki", averageIncome, `${completedMonths.length} zaključenih mesecev · brez regresa`, "positive"])}
    ${metricCard(["Povp. stroški", averageExpenses, `${completedMonths.length} zaključenih mesecev`, "negative"])}
    ${metricCard(["Povp. prihranek", averageSavings, "na zaključen mesec brez regresa", averageSavings >= 0 ? "positive" : "negative"])}
    ${countCard("Zaključeni meseci", completedMonths.length, completedMonths.length >= 3 ? "forecast je na voljo" : "za forecast so potrebni 3", completedMonths.length >= 3 ? "positive" : "warning")}
  </section>
  <section class="grid two-col" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Redni prihodki po mesecih</h3><span class="pill">brez regresa</span></div><div class="card-body">${trendChart(incomeSeries)}</div></div>
    <div class="card"><div class="card-header"><h3>Stroški po mesecih</h3></div><div class="card-body">${trendChart(expenseSeries)}</div></div>
    <div class="card"><div class="card-header"><h3>Savings rate</h3></div><div class="card-body">${trendChart(savingsSeries, "%")}</div></div>
    <div class="card"><div class="card-header"><h3>Neto vrednost</h3></div><div class="card-body">${trendChart(nwSeries)}</div></div>
    <div class="card"><div class="card-header"><h3>Stroški po skupinah</h3><span class="pill">${latestCompleted ? monthLabel(focusMonth, focusYear) : "ni zaključenih mesecev"}</span></div><div class="card-body">${bars(analyticsExpenseGroupEntries(focusMonth, focusYear))}</div></div>
    <div class="card"><div class="card-header"><h3>Stroški po kategorijah</h3><span class="pill">podrobno</span></div><div class="card-body">${bars(analyticsExpenseEntries(focusMonth, focusYear, "category"))}</div></div>
    <div class="card"><div class="card-header"><h3>Struktura stroškov</h3><span class="pill">${latestCompleted ? monthLabel(focusMonth, focusYear) : "ni zaključenih mesecev"}</span></div><div class="card-body">${donutChart(structure)}</div></div>
  </section>
  <section class="card" style="margin-top:14px">
    <div class="card-header"><div><h3>Podkategorije</h3><p>Kam gre denar znotraj kategorije, npr. pri avtu gorivo, parkiranje in servis.</p></div></div>
    <div class="card-body">${subcategoryBreakdownHtml()}</div>
  </section>
  <section class="card savings-goal-card" style="margin-top:14px">
    <div class="card-header"><div><h3>Cilj varčevanja</h3><p>Koliko rednih prihodkov privarčuješ in kaj bi zaprlo razliko do cilja.</p></div></div>
    <div class="card-body">${savingsGoalHtml()}</div>
  </section>
  <section class="analytics-deep" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Napoved denarnega toka</h3><span class="pill">3 / 6 / 12 mesecev</span></div><div class="card-body">${forecastHtml()}</div></div>
    <div class="card"><div class="card-header"><h3>Priporočena razporeditev</h3><span class="pill">zaključeni meseci</span></div><div class="card-body">${allocationGuidanceHtml()}</div></div>
  </section>
  <section class="card" style="margin-top:14px">
    <div class="card-header"><h3>Priložnosti za zmanjšanje porabe</h3><span class="pill">${completedMonths.length >= OWN_BASELINE_MIN_MONTHS ? "glede na tvojo običajno porabo" : completedMonths.length >= 3 ? "zadnji 3 zaključeni meseci" : "potrebni so 3 meseci"}</span></div>
    <div class="card-body">${spendingRecommendationsHtml()}</div>
  </section>
  <section class="card" style="margin-top:14px">
    <div class="card-header"><div><h3>Kje gre denar</h3><p>Trgovci in lokali po mesečnem znesku. Majhni pogosti nakupi se med kategorijami hitro izgubijo.</p></div></div>
    <div class="card-body">${merchantStatsHtml()}</div>
  </section>
  <section class="card" style="margin-top:14px">
    <div class="card-header"><div><h3>Zaznane naročnine</h3><p>Samodejno prepoznana mesečna plačila. Samo informativno.</p></div></div>
    <div class="card-body">${subscriptionsHtml()}</div>
  </section>
  <section class="grid two-col" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Primerjava s povprečjem</h3></div><div class="card-body">${monthComparisonHtml()}</div></div>
    <div class="card"><div class="card-header"><h3>Nenavadna poraba</h3></div><div class="card-body">${expenseAnomaliesHtml()}</div></div>
    <div class="card"><div class="card-header"><h3>Vrste prihodkov</h3></div><div class="card-body">${incomeClassificationHtml()}</div></div>
    <div class="card"><div class="card-header"><h3>Lastni ciljni deleži</h3><button class="button secondary" data-add="analysisTargets">Dodaj cilj</button></div><div class="card-body">${analysisTargetsHtml()}</div></div>
  </section>`;
}

function monthComparisonHtml() {
  const months = completedActivityMonths(6);
  if (!months.length) return `<div class="empty">Primerjava bo na voljo po prvem zaključenem mesecu.</div>`;
  const latest = months[months.length - 1];
  const prior = months.slice(0, -1).slice(-3);
  if (!prior.length) return `<div class="empty">Za primerjavo sta potrebna vsaj dva zaključena meseca.</div>`;
  const current = analyticsMonthlyData(latest[0], latest[1]);
  const priorData = prior.map(([month, year]) => analyticsMonthlyData(month, year));
  const rows = [
    ["Redni prihodki", current.incomeTotal, average(priorData.map((item) => item.incomeTotal))],
    ["Stroški", current.expenseTotal, average(priorData.map((item) => item.expenseTotal))],
    ["Prihranek", current.saved, average(priorData.map((item) => item.saved))],
  ];
  return `<div class="comparison-list">${rows.map(([label, value, avg]) => {
    const diff = value - avg;
    return `<div><span>${label}<small>${monthLabel(latest[0], latest[1])}</small></span><strong>${money(value)}</strong><b class="${diff >= 0 ? "positive" : "negative"}">${signed(diff)}</b></div>`;
  }).join("")}</div>`;
}

function expenseAnomaliesHtml() {
  const months = completedActivityMonths(6);
  if (months.length < 3) return `<div class="empty">Za zaznavanje odstopanj so potrebni vsaj trije zaključeni meseci.</div>`;
  const [latestMonth, latestYear] = months[months.length - 1];
  const history = months.slice(0, -1).slice(-3);
  const current = new Map(analyticsExpenseEntries(latestMonth, latestYear, "category"));
  const categories = [...current.keys()];
  const anomalies = categories.map((category) => {
    const baseline = average(history.map(([month, year]) => analyticsExpenseCategoryTotal(month, year, category)));
    const value = Number(current.get(category) || 0);
    const increase = value - baseline;
    const ratio = baseline > 0 ? value / baseline : value > 50 ? Infinity : 1;
    return { category, value, baseline, increase, ratio };
  }).filter((item) => Math.abs(item.increase) >= 30 && (item.ratio >= 1.3 || item.ratio <= 0.7)).sort((a, b) => Math.abs(b.increase) - Math.abs(a.increase));
  if (!anomalies.length) return `<div class="notice-good">V zadnjem zaključenem mesecu ni večjih odstopanj.</div>`;
  return `<div class="recommendation-list">${anomalies.map((item) => `<div class="recommendation ${item.increase < 0 ? "good" : ""}"><div><strong>${escapeHtml(item.category)}</strong><span>${money(item.value)} proti povprečju ${money(item.baseline)}</span></div><b class="${item.increase >= 0 ? "negative" : "positive"}">${signed(item.increase)}</b></div>`).join("")}</div>
  <p class="analysis-note">Odstopanje se označi, ko je zadnji zaključeni mesec najmanj 30 € in 30 % nad ali pod povprečjem prejšnjih mesecev.</p>`;
}

function incomeClassificationHtml() {
  const months = completedActivityMonths(6).slice(-3);
  if (!months.length) return `<div class="empty">Razčlenitev bo na voljo po prvem zaključenem mesecu.</div>`;
  const rows = ["reden", "sezonski", "izreden"].map((type) => [
    type,
    months.reduce((total, [month, year]) => {
      const value = analyticsIncomeTypeEntries(month, year).find(([name]) => name === type)?.[1];
      return total + Number(value || 0);
    }, 0),
  ]);
  const total = rows.reduce((sum, [, value]) => sum + value, 0);
  const regular = Number(rows.find(([type]) => type === "reden")?.[1] || 0);
  const regularShare = total ? regular / total * 100 : 0;
  return `${bars(rows)}<p class="analysis-note">Redni prihodki predstavljajo ${NUMBER.format(regularShare)} % vseh prihodkov v obdobju. Regres je vedno uvrščen med sezonske prihodke in ne vpliva na mesečno povprečje ali napoved.</p>`;
}

function analysisTargetsHtml() {
  const targets = state.analysisTargets || [];
  if (!targets.length) return `<div class="empty">Brez lastnih ciljev se uporabljajo orientacijski privzeti deleži.</div>`;
  return `<div class="target-list">${targets.map((item) => `<div><span>${escapeHtml(item.category)}</span><strong>${NUMBER.format(item.targetShare)} %</strong>${rowActionMenu("analysisTargets", item.id)}</div>`).join("")}</div>`;
}

function average(values) {
  return values.length ? values.reduce((total, value) => total + Number(value || 0), 0) / values.length : 0;
}

function completedActivityMonths(limit = 6) {
  return recordedActivityMonths(limit + 1).filter(([month, year]) =>
    year < currentYear || (year === currentYear && month < currentMonth)
  ).slice(-limit);
}

function isRegresIncome(item) {
  const searchable = [item?.name, item?.category, item?.source, item?.note]
    .map((value) => String(value || "").toLocaleLowerCase("sl-SI"))
    .join(" ");
  return /(^|\s)regres(\s|$)/i.test(searchable);
}

// Money back from an investment (sold, refunded) is never regular income (new entries get the type
// "reden" by default, so that type says nothing here).
function incomeClassification(item) {
  if (isRegresIncome(item)) return "sezonski";
  if (item?.category === "investicije") return item?.incomeType === "sezonski" ? "sezonski" : "izreden";
  if (["reden", "sezonski", "izreden"].includes(item?.incomeType)) return item.incomeType;
  return "reden";
}

function recurringIncomeTotal(month, year) {
  return sum(reportingIncomes(month, year).filter((item) => incomeClassification(item) === "reden"));
}

function analyticsMonthlyData(month, year, { ignoreClosure = false } = {}) {
  const closure = !ignoreClosure ? monthClosure(month, year) : null;
  const data = monthlyData(month, year);
  if (closure?.analytics) {
    if (Number(closure.analytics.version || 0) >= 2) return { ...data, ...closure.analytics, locked: true };
    const incomeTotal = recurringIncomeTotal(month, year);
    const expenseTotal = Number(closure.analytics.expenseTotal ?? data.expenseTotal);
    const saved = incomeTotal - expenseTotal;
    return { ...data, ...closure.analytics, incomeTotal, expenseTotal, saved, savingsRate: incomeTotal ? saved / incomeTotal * 100 : 0, locked: true };
  }
  const incomeTotal = recurringIncomeTotal(month, year);
  const saved = incomeTotal - data.expenseTotal;
  return {
    ...data,
    incomeTotal,
    saved,
    savingsRate: incomeTotal ? saved / incomeTotal * 100 : 0,
  };
}

function analyticsExpenseEntries(month, year, key = "category") {
  const closure = monthClosure(month, year);
  if (closure?.analytics) {
    const locked = key === "kind" ? closure.analytics.expenseByKind : closure.analytics.expenseByCategory;
    if (Array.isArray(locked)) return locked;
  }
  return groupBy(reportingExpenses(month, year), key);
}

function analyticsExpenseGroupEntries(month, year) {
  const closure = monthClosure(month, year);
  if (Array.isArray(closure?.analytics?.expenseByGroup)) return closure.analytics.expenseByGroup;
  return groupByCategoryGroup(reportingExpenses(month, year));
}

function analyticsExpenseCategoryTotal(month, year, category) {
  return Number(analyticsExpenseEntries(month, year, "category").find(([name]) => name === category)?.[1] || 0);
}

// Expenses of the given months as analytics counts them (paid-back parts taken off), with their month.
function periodExpenses(months) {
  const allocations = reimbursementAllocations();
  return months.flatMap(([month, year]) => reportingExpenses(month, year, allocations).map((item) => ({ item, month, year })));
}

const NO_SUBCATEGORY = "brez podkategorije";

function paymentCountLabel(count) {
  const n = count % 100;
  return `${count} ${n === 1 ? "plačilo" : n === 2 ? "plačili" : n === 3 || n === 4 ? "plačila" : "plačil"}`;
}

// A payback without a chosen bill (or more than its bill): it lowers the category, not one subcategory.
const PAYBACKS_LINE = "vračila brez izbranega stroška";

function periodLabel(count) {
  if (count === 1) return "Zadnji zaključeni mesec";
  if (count === 2) return "Zadnja 2 zaključena meseca";
  return `Zadnji ${count} zaključeni meseci`;
}

// Where a category's money goes: per subcategory the last month, the monthly average over the
// months and the payments (newest first); paybacks without a bill apart. Taken from the entries,
// also in closed months. Payments paid back in full are left out.
function subcategoryBreakdown(category, months = completedActivityMonths(3), entries = periodExpenses(months)) {
  const [lastMonth, lastYear] = months[months.length - 1] || [];
  const rows = new Map();
  const paybacks = { name: PAYBACKS_LINE, total: 0, latest: 0, items: [] };
  for (const { item, month, year } of entries) {
    const amount = Number(item.amount || 0);
    if (item.category !== category || Math.abs(amount) < 0.005) continue;
    const name = item.subcategory || NO_SUBCATEGORY;
    const row = item.reimbursementOffset ? paybacks : rows.get(name) || { name, total: 0, latest: 0, items: [] };
    row.total += amount;
    if (month === lastMonth && year === lastYear) row.latest += amount;
    row.items.push(item);
    if (!item.reimbursementOffset) rows.set(name, row);
  }
  const finish = (row) => ({ ...row, average: row.total / months.length, items: row.items.sort((a, b) => String(b.date).localeCompare(String(a.date))) });
  const list = [...rows.values()].map(finish).sort((a, b) => b.total - a.total);
  return { months, rows: list, total: list.reduce((sum, row) => sum + row.total, 0), paybacks: finish(paybacks) };
}

function subcategoryBreakdownHtml(months = completedActivityMonths(3)) {
  if (!months.length) return `<div class="empty">Razčlenitev bo na voljo po prvem zaključenem mesecu.</div>`;
  const entries = periodExpenses(months);
  const totals = new Map();
  for (const { item } of entries) if (item.category) totals.set(item.category, (totals.get(item.category) || 0) + Number(item.amount || 0));
  const choices = [...totals].filter(([, value]) => value >= 0.005).sort((a, b) => b[1] - a[1]).map(([category]) => category);
  if (!choices.length) return `<div class="empty">V zadnjih zaključenih mesecih ni stroškov.</div>`;
  const category = choices.includes(filters.analyticsCategory) ? filters.analyticsCategory : choices[0];
  const { rows, total, paybacks } = subcategoryBreakdown(category, months, entries);
  const [lastMonth, lastYear] = months[months.length - 1];
  const share = (value) => (total > 0 ? `${NUMBER.format(value / total * 100)} %` : "");
  const line = (row, shown) => `<details>
        <summary><span>${escapeHtml(row.name)} <small>${paymentCountLabel(row.items.length)}</small></span><strong>${money(row.latest)}</strong><strong>${money(row.average)}</strong><span>${shown}</span></summary>
        <div class="subcategory-payments">${row.items.map((item) => `<div><span>${shortDate(item.date)}</span><span>${escapeHtml(item.name || "")}</span><strong>${money(item.amount)}</strong></div>`).join("")}</div>
      </details>`;
  return `<label class="subcategory-pick">Kategorija<select data-filter="analyticsCategory">${choices.map((name) => option(name, category)).join("")}</select></label>
    <div class="subcategory-list">
      <div class="subcategory-head"><span>Podkategorija</span><span>${monthLabel(lastMonth, lastYear)}</span><span>Povprečje na mesec</span><span>Delež</span></div>
      ${rows.map((row) => line(row, share(row.total))).join("")}
      ${paybacks.items.length ? line(paybacks, "") : ""}
    </div>
    <p class="analysis-note">${periodLabel(months.length)}. Klikni podkategorijo za posamezna plačila. Vračila deljenih stroškov so že odšteta.</p>`;
}

function analyticsRecurringExpenseEntries(month, year) {
  const closure = monthClosure(month, year);
  if (Array.isArray(closure?.analytics?.recurringExpenseByCategory)) return closure.analytics.recurringExpenseByCategory;
  return groupBy(reportingExpenses(month, year).filter((item) => item.kind !== "enkratni večji"), "category");
}

function analyticsRecurringExpenseTotal(month, year) {
  const closure = monthClosure(month, year);
  if (closure?.analytics?.recurringExpenseTotal !== undefined) return Number(closure.analytics.recurringExpenseTotal || 0);
  return sum(reportingExpenses(month, year).filter((item) => item.kind !== "enkratni večji"));
}

function analyticsIncomeTypeEntries(month, year) {
  const closure = monthClosure(month, year);
  if (Number(closure?.analytics?.version || 0) >= 2 && Array.isArray(closure.analytics.incomeByType)) return closure.analytics.incomeByType;
  const incomes = reportingIncomes(month, year);
  return ["reden", "sezonski", "izreden"].map((type) => [type, sum(incomes.filter((item) => incomeClassification(item) === type))]);
}

function forecastHtml() {
  const months = completedActivityMonths(6);
  if (months.length < 3) {
    return `<div class="empty">Forecast bo na voljo po treh zaključenih mesecih. Trenutno jih je ${months.length}.</div>`;
  }
  const recent = months.slice(-6).map(([month, year]) => analyticsMonthlyData(month, year));
  const monthlyIncome = average(recent.map((item) => item.incomeTotal));
  const monthlyExpenses = average(recent.map((item) => item.expenseTotal));
  const monthlySurplus = monthlyIncome - monthlyExpenses;
  const historicalSurpluses = recent.map((item) => item.saved);
  const lowMonthly = Math.min(...historicalSurpluses);
  const highMonthly = Math.max(...historicalSurpluses);
  return `<div class="forecast-grid">
    ${[3, 6, 12].map((period) => `<div><span>Čez ${period} mesecev</span><strong class="${monthlySurplus >= 0 ? "positive" : "negative"}">${money(monthlySurplus * period)}</strong><small>zgodovinski razpon ${money(lowMonthly * period)} do ${money(highMonthly * period)}</small></div>`).join("")}
    <div><span>Pričakovani mesečni stroški</span><strong>${money(monthlyExpenses)}</strong><small>povprečje ${recent.length} zaključenih mesecev</small></div>
  </div><p class="analysis-note">Napoved uporablja samo redne prihodke in zaključene mesece. Razpon ni jamstvo, ampak pokaže najboljši in najslabši zgodovinski scenarij v uporabljenem obdobju.</p>`;
}

function trackedMonthsLabel(count) {
  if (count === 1) return "1 evidentirani mesec";
  if (count === 2) return "2 evidentirana meseca";
  return `${count} evidentiranih mesecev`;
}

function analyticsExpenseSample(months) {
  const selected = months.length ? months : recordedActivityMonths(1);
  const allocations = reimbursementAllocations();
  return selected.flatMap(([month, year]) => reportingExpenses(month, year, allocations));
}

const REVOLUT_BUDGET_IGNORED_CATEGORIES = new Set(["interni transfer", "investicije", "gotovina", "za pregled", "plačano za druge"]);

function isPaidFromAccount(expense, account) {
  if (expense.balanceAccountId) return expense.balanceAccountId === account.id;
  return findExpenseAccount(expense.account)?.id === account.id;
}

// Median of what was actually paid from Revolut per completed month (one-offs and transfers excluded).
function revolutBudget(months = completedActivityMonths(6)) {
  const revolut = accountByCanonicalKey("revolut");
  if (!revolut) return { value: 0, months: [] };
  const allocations = reimbursementAllocations();
  const monthly = months
    .map(([month, year]) => ({
      month,
      year,
      total: sum(reportingExpenses(month, year, allocations).filter((expense) =>
        expense.kind !== "enkratni večji"
        && !REVOLUT_BUDGET_IGNORED_CATEGORIES.has(expense.category)
        && isPaidFromAccount(expense, revolut)
      )),
    }))
    .filter((item) => item.total > 0);
  return { value: median(monthly.map((item) => item.total)), months: monthly };
}

function allocationGuidanceHtml() {
  const months = completedActivityMonths(6);
  if (!months.length) return `<div class="empty">Za priporočilo najprej dodaj prihodke in stroške.</div>`;
  const data = months.slice(-3).map(([month, year]) => analyticsMonthlyData(month, year));
  const monthlyIncome = average(data.map((item) => item.incomeTotal));
  const monthlyExpenses = average(months.slice(-3).map(([month, year]) => analyticsRecurringExpenseTotal(month, year)));
  if (!monthlyIncome && !monthlyExpenses) return `<div class="empty">Za priporočilo ni dovolj podatkov.</div>`;
  const discretionary = new Set(["restavracije/kava", "prosti čas", "naročnine", "oblačila", "potovanja"]);
  const discretionaryMonthly = average(months.slice(-3).map(([month, year]) =>
    analyticsRecurringExpenseEntries(month, year).reduce((total, [category, value]) => total + (discretionary.has(category) ? Number(value || 0) : 0), 0)
  ));
  const essentialMonthly = Math.max(0, monthlyExpenses - discretionaryMonthly);
  const revolut = revolutBudget(months);
  const cashTarget = Math.min(300, Math.max(100, essentialMonthly / 4));
  const bankTarget = monthlyExpenses * 1.5;
  const reserveTarget = essentialMonthly * 3;
  const investTarget = Math.max(0, (monthlyIncome - monthlyExpenses) * 0.6);
  const actual = accountAllocation();
  const revolutHint = revolut.months.length
    ? `mediana porabe z Revoluta, ${revolut.months.length} ${revolut.months.length === 1 ? "mesec" : revolut.months.length === 2 ? "meseca" : revolut.months.length < 5 ? "meseci" : "mesecev"}`
    : "ni porabe z Revolut računa";
  const rows = [
    ["Revolut mesečni budget", revolut.value, revolutHint],
    ["Fizična gotovina", cashTarget, `trenutno ${money(actual.cash)}`],
    ["Operativno na banki", bankTarget, `trenutno ${money(actual.bank)}`],
    ["Varnostna rezerva", reserveTarget, `trenutno ${money(actual.savings)}`],
    ["Mesečno za investiranje", investTarget, "predlagano na mesec"],
  ];
  return `<div class="allocation-list">${rows.map(([label, target, hint]) => `<div>
    <span>${label}</span>
    <strong>${money(target)}</strong>
    <small>${escapeHtml(hint)}</small>
  </div>`).join("")}</div>
  <p class="analysis-note">Revolut budget je mediana stroškov, plačanih z Revolut računa, v zadnjih do šestih zaključenih mesecih (brez prenosov, investicij, gotovine in enkratnih večjih stroškov). Ostali predlogi uporabljajo zadnje tri zaključene mesece brez regresa in enkratnih večjih stroškov. Varnostna rezerva je ocenjena na tri mesece osnovnih stroškov.</p>`;
}

function accountAllocation() {
  const accounts = state.accounts || [];
  const byKey = (key) => sum(accounts.filter((item) => canonicalAssetKey(item) === key), "balance");
  return {
    bank: byKey("banka"),
    revolut: byKey("revolut"),
    cash: byKey("gotovina"),
    savings: byKey("varcevalni") + byKey(REVOLUT_SAVINGS_KEY),
    investments: sum(investmentAccounts(), "balance") + sum(netWorthBreakdown().investments, "currentValue"),
  };
}

// Categories above a share of monthly spending: fixed orientation shares, overridden by your own targets.
function shareSuggestions(sampleMonths, monthlyExpense, onlyTargets = false) {
  const thresholds = new Map(onlyTargets ? [] : [
    ["restavracije/kava", 0.08],
    ["prosti čas", 0.08],
    ["naročnine", 0.04],
    ["oblačila", 0.05],
    ["potovanja", 0.15],
  ]);
  for (const target of state.analysisTargets || []) {
    const share = Number(target.targetShare || 0) / 100;
    if (target.category && share > 0) thresholds.set(target.category, share);
  }
  const categories = new Set(sampleMonths.flatMap(([month, year]) => analyticsRecurringExpenseEntries(month, year).map(([category]) => category)));
  return [...categories]
    .map((category) => {
      const values = sampleMonths.map(([month, year]) => Number(analyticsRecurringExpenseEntries(month, year).find(([name]) => name === category)?.[1] || 0));
      const value = average(values);
      const activeMonths = values.filter((item) => item > 0).length;
      const targetShare = thresholds.get(category);
      if (!targetShare || activeMonths < 2 || value <= monthlyExpense * targetShare) return null;
      return { category, value, saving: value - monthlyExpense * targetShare, share: value / monthlyExpense * 100, activeMonths };
    })
    .filter(Boolean)
    .sort((a, b) => b.saving - a.saving);
}

function shareSuggestionRow(item) {
  return `<div class="recommendation">
    <div><strong>${escapeHtml(item.category)}</strong><span>${NUMBER.format(item.share)} % mesečne porabe · povprečno ${money(item.value)} · prisotno ${item.activeMonths}/3 mesecev</span></div>
    <b>Možen prihranek ${money(item.saving)} / mesec</b>
  </div>`;
}

function spendingRecommendationsHtml() {
  const months = completedActivityMonths(6);
  if (months.length < 3) return `<div class="empty">Priporočila bodo na voljo po treh zaključenih mesecih. Trenutno jih je ${months.length}.</div>`;
  const sampleMonths = months.slice(-3);
  const monthlyExpense = average(sampleMonths.map(([month, year]) => analyticsRecurringExpenseTotal(month, year)));
  if (!monthlyExpense) return `<div class="empty">V izbranem obdobju ni stroškov.</div>`;
  const own = ownBaselineSuggestions(months);
  if (own) {
    const targeted = shareSuggestions(sampleMonths, monthlyExpense, true).filter((item) => !own.some((row) => row.category === item.category));
    if (!own.length && !targeted.length) {
      return `<div class="recommendation-list"><div class="recommendation good"><strong>Poraba je na tvoji običajni ravni</strong><span>Nobena kategorija v zadnjih treh mesecih ni izrazito nad tvojo mediano.</span></div></div>`;
    }
    return `<div class="recommendation-list">${own.map((item) => `<div class="recommendation">
      <div><strong>${escapeHtml(item.category)}</strong><span>zadnji 3 meseci povprečno ${money(item.value)} · običajno ${money(item.baseline)} na mesec</span></div>
      <b>Možen prihranek ${money(item.saving)} / mesec</b>
    </div>`).join("")}${targeted.map(shareSuggestionRow).join("")}</div>
    <p class="analysis-note">Vsaka kategorija se primerja s tvojo običajno porabo: mediano zadnjih ${months.length} zaključenih mesecev. Označena je, ko je povprečje zadnjih treh mesecev vsaj 15 % in 15 € nad njo. Stanovanje, davki in zavarovanja so izločeni.${targeted.length ? " Kategorije z lastnim ciljnim deležem se preverijo tudi po deležu." : ""}</p>`;
  }
  const suggestions = shareSuggestions(sampleMonths, monthlyExpense);
  if (!suggestions.length) {
    return `<div class="recommendation-list"><div class="recommendation good"><strong>Poraba je uravnotežena</strong><span>V pregledanih kategorijah ni izrazitega preseganja orientacijskih deležev.</span></div></div>`;
  }
  return `<div class="recommendation-list">${suggestions.map(shareSuggestionRow).join("")}</div>
  <p class="analysis-note">Metoda primerja povprečje največ zadnjih treh zaključenih mesecev s tvojimi ciljnimi deleži. Kjer lastnega cilja ni, se uporabijo orientacijski privzeti pragovi. Od ${OWN_BASELINE_MIN_MONTHS}. zaključenega meseca naprej se kategorije primerjajo s tvojo običajno porabo.</p>`;
}
