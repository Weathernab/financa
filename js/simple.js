// Simple mode: home, entries, overview and quick entry.
"use strict";

function isSimpleMode() {
  const value = state.settings?.simpleMode;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return isLizaProfile();
}

const SIMPLE_VIEWS = new Set(["dashboard", "transactions", "overview", "settings", "imports", "setup"]);
const SIMPLE_TITLES = {
  dashboard: ["Domov", "Tvoj mesec na hitro"],
  transactions: ["Vnosi", "Vsi stroški in prihodki"],
  overview: ["Pregled", "Kam gre denar"],
};

const CATEGORY_EMOJI = {
  hrana: "🛒",
  "restavracije/kava": "☕",
  gorivo: "⛽",
  avto: "🚗",
  stanovanje: "🏠",
  zavarovanja: "🛡️",
  telefon: "📱",
  šport: "🏃",
  oblačila: "👕",
  kozmetika: "💄",
  študij: "🎓",
  "prosti čas": "🎉",
  naročnine: "📺",
  potovanja: "✈️",
  darila: "🎁",
  zdravje: "💊",
  "orodje/oprema": "🔧",
  davki: "🧾",
  gotovina: "💶",
  "spletni nakupi": "📦",
  "bančni stroški": "🏦",
  drugo: "✨",
  plača: "💼",
  "študentsko delo": "🧑‍💻",
  prihodki: "💰",
  "povračilo stroškov": "↩️",
  [REIMBURSEMENT_CATEGORY]: "🤝",
};

function categoryEmoji(category) {
  return CATEGORY_EMOJI[category] || "•";
}

function capitalize(text) {
  const value = String(text || "");
  return value ? value[0].toLocaleUpperCase("sl-SI") + value.slice(1) : value;
}

// Most used categories first, so the usual ones are one tap away.
function simpleEntryCategories(kind) {
  const usage = new Map();
  for (const item of kind === "prihodek" ? state.incomes || [] : state.expenses || []) {
    usage.set(item.category, (usage.get(item.category) || 0) + 1);
  }
  const fallbackOrder = kind === "prihodek"
    ? ["plača", "študentsko delo", "prihodki", REIMBURSEMENT_CATEGORY]
    : ["hrana", "restavracije/kava", "prosti čas", "oblačila", "kozmetika", "gorivo", "darila", "drugo"];
  return quickEntryCategories(kind)
    .filter((category) => kind !== "prihodek" || category !== REIMBURSEMENT_CATEGORY || usage.has(category))
    .map((category, index) => ({ category, score: (usage.get(category) || 0) * 100 + (fallbackOrder.includes(category) ? 50 - fallbackOrder.indexOf(category) : -index) }))
    .sort((a, b) => b.score - a.score)
    .map((item) => item.category);
}

function simpleDefaultAccount(kind) {
  const remembered = kind === "prihodek" ? state.settings.lastIncomeAccount : state.settings.lastExpenseAccount;
  const accounts = (state.accounts || []).filter(isSpendableAccount);
  return accounts.find((account) => account.name === remembered)?.name
    || accounts.find((account) => canonicalAssetKey(account) === "banka")?.name
    || accounts.find((account) => canonicalAssetKey(account) === "revolut")?.name
    || accounts[0]?.name
    || "";
}

// The account each category is usually paid from (last 120 days), so food on Revolut stays on Revolut.
function simpleAccountByCategory(kind, accounts) {
  const names = new Set(accounts.map((account) => account.name));
  const since = new Date(now.getTime() - 120 * 86400000).toISOString().slice(0, 10);
  const counts = new Map();
  for (const item of kind === "prihodek" ? state.incomes || [] : state.expenses || []) {
    if (!item.category || !names.has(item.account) || String(item.date || "") < since) continue;
    const byAccount = counts.get(item.category) || new Map();
    byAccount.set(item.account, (byAccount.get(item.account) || 0) + 1);
    counts.set(item.category, byAccount);
  }
  return Object.fromEntries([...counts].map(([category, byAccount]) => [category, [...byAccount].sort((a, b) => b[1] - a[1])[0][0]]));
}

function simpleEntryModalHtml() {
  const kind = modal.item?.kind === "prihodek" ? "prihodek" : "strošek";
  const categories = simpleEntryCategories(kind);
  const shown = categories.slice(0, 8);
  const more = categories.slice(8);
  const accounts = (state.accounts || []).filter(isSpendableAccount);
  const account = simpleDefaultAccount(kind);
  const accountByCategory = simpleAccountByCategory(kind, accounts);
  const chip = (category, checked) => `<label class="simple-chip"><input type="radio" name="category" value="${escapeAttr(category)}" ${checked ? "checked" : ""}><span><i>${categoryEmoji(category)}</i>${escapeHtml(capitalize(category))}</span></label>`;
  return `<div class="modal-backdrop"><form class="modal simple-entry-modal" data-simple-entry-form data-category-accounts="${escapeAttr(JSON.stringify(accountByCategory))}">
    <div class="modal-head"><h3>${kind === "prihodek" ? "Nov prihodek" : "Nov strošek"}</h3><button type="button" class="icon-btn" data-action="close">X</button></div>
    <div class="modal-body">
      <div class="simple-kind" role="tablist">
        <button type="button" class="${kind === "strošek" ? "active" : ""}" data-simple-kind="strošek">Strošek</button>
        <button type="button" class="${kind === "prihodek" ? "active" : ""}" data-simple-kind="prihodek">Prihodek</button>
      </div>
      <input type="hidden" name="kind" value="${kind}">
      <label class="simple-amount"><span>Znesek</span><input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0,00" value="${escapeAttr(modal.item?.amount || "")}" autofocus required><b>€</b></label>
      <div class="simple-chips">${shown.map((category) => chip(category, false)).join("")}</div>
      ${more.length ? `<details class="simple-more"><summary>Več kategorij</summary><div class="simple-chips">${more.map((category) => chip(category, false)).join("")}</div></details>` : ""}
      <p class="simple-error" data-simple-error hidden>Izberi kategorijo.</p>
      <label class="simple-account">${kind === "prihodek" ? "Prejeto na" : "Plačano z"}<select name="account" data-simple-account>${accounts.map((item) => option(item.name, account)).join("")}</select></label>
      <details class="simple-more">
        <summary>Opis in datum</summary>
        <div class="form-grid">
          <label class="full">Opis (neobvezno)<input name="description" type="text" placeholder="npr. Mercator"></label>
          <label>Datum<input name="date" type="date" value="${escapeAttr(iso(currentYear, currentMonth, now.getDate()))}"></label>
        </div>
      </details>
    </div>
    <div class="modal-foot"><button type="button" class="button secondary" data-action="close">Prekliči</button><button class="button" type="submit">Shrani</button></div>
  </form></div>`;
}

function saveSimpleEntry(values) {
  const amount = Math.abs(Number(String(values.amount || "").replace(",", ".")) || 0);
  if (!amount || !values.category) return;
  const description = String(values.description || "").trim() || capitalize(values.category);
  saveQuickEntry({ ...values, amount, description });
}

// Review rows as one question with a few answers.
function simpleReviewCard() {
  const rows = reviewTransactions().filter((tx) => tx.status === "za pregled").slice(0, 5);
  const paybacks = possibleReimbursementIncomes().slice(0, 3);
  const total = reviewTransactions().filter((tx) => tx.status === "za pregled").length + possibleReimbursementIncomes().length;
  if (!total) {
    return `<section class="card simple-card simple-todo"><div class="card-header"><h3>Za urediti</h3></div><div class="card-body"><div class="notice-good">✓ Vse urejeno. Ko bo aplikacija pri kakšni transakciji negotova, se bo pokazala tukaj.</div></div></section>`;
  }
  const answers = (tx) => {
    const kind = Number(tx.amount) < 0 ? "strošek" : "prihodek";
    const options = simpleEntryCategories(kind).slice(0, 5);
    if (tx.category && tx.category !== "za pregled" && !options.includes(tx.category)) options.unshift(tx.category);
    return options.slice(0, 5).map((category) => `<button type="button" class="simple-answer${category === tx.category ? " suggested" : ""}" data-simple-review="${escapeAttr(tx.id)}" data-category="${escapeAttr(category)}">${categoryEmoji(category)} ${escapeHtml(capitalize(category))}</button>`).join("")
      + `<select class="simple-answer-more" data-review-category="${escapeAttr(tx.id)}" aria-label="Druga kategorija"><option value="">Drugo …</option>${visibleCategories(kind === "prihodek" ? incomeCategories : expenseCategories).filter((category) => !["za pregled", "interni transfer"].includes(category)).map((category) => `<option value="${escapeAttr(category)}">${escapeHtml(category)}</option>`).join("")}</select>`;
  };
  return `<section class="card simple-card simple-todo"><div class="card-header"><h3>Za urediti</h3><span class="pill">${total}</span></div><div class="card-body">
    ${rows.map((tx) => `<div class="simple-question">
      <div class="simple-question-head"><strong>${escapeHtml(tx.description || "Transakcija")}</strong><b class="${Number(tx.amount) < 0 ? "negative" : "positive"}">${money(Number(tx.amount || 0))}</b></div>
      <small>${escapeHtml(shortDate(tx.date))} · Kaj je to?</small>
      <div class="simple-answers">${answers(tx)}</div>
    </div>`).join("")}
    ${paybacks.map((income) => `<div class="simple-question">
      <div class="simple-question-head"><strong>${escapeHtml(income.name || "Nakazilo")}</strong><b class="positive">${money(Math.abs(Number(income.amount || 0)))}</b></div>
      <small>${escapeHtml(shortDate(income.date))} · Ti je nekdo vrnil denar za skupni račun?</small>
      <div class="simple-answers"><button type="button" class="simple-answer" data-link-reimbursement="${escapeAttr(income.id)}">🤝 Da, vračilo</button><button type="button" class="simple-answer" data-reimbursement-dismiss="${escapeAttr(income.id)}">💰 Ne, prihodek</button></div>
    </div>`).join("")}
    ${total > rows.length + paybacks.length ? `<small class="muted">Še ${total - rows.length - paybacks.length} – prikažejo se, ko urediš te.</small>` : ""}
  </div></section>`;
}

// Month switching everywhere: arrows, plus a way back to the current month.
function simpleMonthNav() {
  const isCurrent = Number(filters.month) === currentMonth && Number(filters.year) === currentYear;
  const target = Number(filters.year) === currentYear ? new Date(currentYear, currentMonth - 1, 1).toLocaleDateString("sl-SI", { month: "long" }) : monthLabel(currentMonth, currentYear);
  const back = isCurrent ? "" : `<button type="button" class="month-nav-today" data-month-today>↩ Nazaj na ${escapeHtml(target)}</button>`;
  return `<div class="simple-month-nav"><button type="button" class="icon-btn" data-simple-month="-1" aria-label="Prejšnji mesec">‹</button><strong>${escapeHtml(capitalize(monthLabel(filters.month, filters.year)))}</strong><button type="button" class="icon-btn" data-simple-month="1" aria-label="Naslednji mesec" ${isFutureMonth(nextMonthPeriod(Number(filters.month), Number(filters.year)).month, nextMonthPeriod(Number(filters.month), Number(filters.year)).year) ? "disabled" : ""}>›</button>${back}</div>`;
}

function shiftFilterMonth(step) {
  const target = step < 0 ? previousMonthPeriod(Number(filters.month), Number(filters.year)) : nextMonthPeriod(Number(filters.month), Number(filters.year));
  if (isFutureMonth(target.month, target.year)) return;
  filters.month = target.month;
  filters.year = target.year;
  render();
}

function simpleEntryRows(month = filters.month, year = filters.year) {
  const expenses = (state.expenses || []).filter((item) => sameMonth(item, "date", month, year)).map((item) => ({ ...item, collection: "expenses", signedAmount: -Math.abs(Number(item.amount || 0)) }));
  const incomes = (state.incomes || []).filter((item) => sameMonth(item, "date", month, year)).map((item) => ({ ...item, collection: "incomes", signedAmount: Math.abs(Number(item.amount || 0)) }));
  return [...expenses, ...incomes].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function simpleEntryList(rows) {
  if (!rows.length) return `<div class="empty">Ta mesec še ni vnosov. Dodaj prvega z gumbom zgoraj.</div>`;
  let lastDate = "";
  return `<div class="simple-list">${rows.map((row) => {
    const header = row.date !== lastDate ? `<div class="simple-day">${escapeHtml(shortDate(row.date))}</div>` : "";
    lastDate = row.date;
    return `${header}<div class="simple-row">
      <i>${categoryEmoji(row.category)}</i>
      <div><strong>${escapeHtml(row.name || capitalize(row.category))}</strong><small>${escapeHtml(capitalize(row.category || "drugo"))}${row.account ? ` · ${escapeHtml(row.account)}` : ""}</small></div>
      <b class="${row.signedAmount < 0 ? "negative" : "positive"}">${money(row.signedAmount)}</b>
      ${rowActionMenu(row.collection, row.id)}
    </div>`;
  }).join("")}</div>`;
}

// What a month usually brings in: the median of the last three months that had income. Used while
// this month's pay has not arrived yet (or came at the end of the previous month).
function typicalMonthlyIncome(month = filters.month, year = filters.year) {
  const values = [];
  let period = { month: Number(month), year: Number(year) };
  for (let i = 0; i < 3; i += 1) {
    period = previousMonthPeriod(period.month, period.year);
    const total = recurringIncomeTotal(period.month, period.year);
    if (total > 0) values.push(total);
  }
  if (!values.length) return 0;
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

function simpleHomeView() {
  const data = monthlyData();
  const spent = data.expenseTotal;
  const income = data.incomeTotal;
  const budgetTotal = sum(state.budgets || [], "monthlyAmount");
  const isCurrent = Number(filters.month) === currentMonth && Number(filters.year) === currentYear;
  const typical = isCurrent ? typicalMonthlyIncome() : 0;
  const incomeBase = Math.max(income, typical);
  const limit = budgetTotal || incomeBase;
  const baseLabel = budgetTotal ? "do proračuna" : incomeBase > income ? "od običajnih mesečnih prihodkov" : "od prihodkov";
  const left = limit - spent;
  const percent = limit > 0 ? Math.min(100, spent / limit * 100) : 0;
  const topCategories = groupBy(data.expenses, "category").sort((a, b) => b[1] - a[1]).slice(0, 3);
  const recent = simpleEntryRows().slice(0, 5);
  return `${simpleMonthNav()}
    <section class="card simple-hero"><div class="card-body">
      <span class="muted">Porabljeno v ${escapeHtml(monthLabelIn(filters.month, filters.year))}</span>
      <strong class="simple-big">${money(spent)}</strong>
      ${limit > 0 ? `<div class="progress${percent >= 100 ? " over" : ""}" style="--value:${percent}%"><span></span></div>
      <p>${left >= 0 ? `Ostane še <b class="positive">${money(left)}</b>` : `Čez za <b class="negative">${money(-left)}</b>`} ${baseLabel}.</p>` : `<p class="muted">Ko vneseš prihodke ali proračun, bo tu pisalo, koliko ti še ostane.</p>`}
      <button class="button simple-add" type="button" data-add="quickEntry">${icon("plus")} Dodaj strošek</button>
    </div></section>
    ${simpleReviewCard()}
    <section class="card simple-card"><div class="card-header"><h3>Kam je šlo največ</h3><button class="button secondary" type="button" data-nav="overview">Več</button></div><div class="card-body">
      ${topCategories.length ? `<div class="simple-top">${topCategories.map(([category, value]) => `<div><i>${categoryEmoji(category)}</i><span>${escapeHtml(capitalize(category))}</span><b>${money(value)}</b></div>`).join("")}</div>` : `<div class="empty">Ta mesec še ni stroškov.</div>`}
    </div></section>
    <section class="card simple-card"><div class="card-header"><h3>Zadnji vnosi</h3><button class="button secondary" type="button" data-nav="transactions">Vsi</button></div><div class="card-body">${simpleEntryList(recent)}</div></section>`;
}

function simpleReviewOptions(tx) {
  const categories = Number(tx.amount) < 0 ? expenseCategories : incomeCategories;
  return visibleCategories(categories).filter((category) => !["za pregled", "interni transfer"].includes(category))
    .map((category) => `<option value="${escapeAttr(category)}">${categoryEmoji(category)} ${escapeHtml(capitalize(category))}</option>`).join("");
}

// Imported payments of this month that still wait for a category: not counted yet, but visible.
function simpleWaitingRows() {
  const waiting = reviewTransactions().filter((tx) => tx.status === "za pregled" && sameMonth(tx, "date", filters.month, filters.year));
  if (!waiting.length) return "";
  return `<div class="simple-waiting">
    <div class="simple-waiting-head"><strong>Čaka kategorijo (${waiting.length})</strong><small>Iz uvoza. Med stroške in prihodke se šteje, ko izbereš kategorijo.</small></div>
    ${waiting.map((tx) => `<div class="simple-row waiting">
      <i>❔</i>
      <div><strong>${escapeHtml(tx.description || "Transakcija")}</strong><small>${escapeHtml(shortDate(tx.date))}${tx.account ? ` · ${escapeHtml(tx.account)}` : ""}</small></div>
      <b class="${Number(tx.amount) < 0 ? "negative" : "positive"}">${money(Number(tx.amount || 0))}</b>
      <select class="simple-waiting-pick" data-review-category="${escapeAttr(tx.id)}" aria-label="Izberi kategorijo"><option value="">Izberi kategorijo …</option>${simpleReviewOptions(tx)}</select>
    </div>`).join("")}
  </div>`;
}

function simpleEntriesView() {
  const rows = simpleEntryRows();
  const spent = sum(rows.filter((row) => row.signedAmount < 0), "amount");
  const earned = sum(rows.filter((row) => row.signedAmount > 0), "amount");
  return `${simpleMonthNav()}
    <section class="card simple-card"><div class="card-header"><div class="simple-totals"><span>Stroški <b class="negative">${money(spent)}</b></span><span>Prihodki <b class="positive">${money(earned)}</b></span></div><button class="button" type="button" data-add="quickEntry">${icon("plus")} Dodaj</button></div>
    <div class="card-body">${simpleWaitingRows()}${simpleEntryList(rows)}</div></section>
    <p class="simple-footnote"><button class="link-button" type="button" data-nav="imports">Uvozi bančni izpisek</button></p>`;
}

function simpleOverviewView() {
  const data = monthlyData();
  const previous = previousMonthPeriod(Number(filters.month), Number(filters.year));
  const isCurrent = Number(filters.month) === currentMonth && Number(filters.year) === currentYear;
  const today = now.getDate();
  // A month in progress is compared with the same days of the previous month, not the whole month.
  const previousRows = monthlyData(previous.month, previous.year).expenses
    .filter((row) => !isCurrent || Number(String(row.date || "").slice(8, 10)) <= today);
  const before = new Map(groupBy(previousRows, "category"));
  const categories = groupBy(data.expenses, "category").sort((a, b) => b[1] - a[1]);
  const saved = data.incomeTotal - data.expenseTotal;
  return `${simpleMonthNav()}
    <section class="grid metrics simple-metrics">
      <article class="card metric"><span>Stroški</span><strong class="negative">${money(data.expenseTotal)}</strong></article>
      <article class="card metric"><span>Prihodki</span><strong class="positive">${money(data.incomeTotal)}</strong></article>
      <article class="card metric"><span>Ostalo</span><strong class="${saved >= 0 ? "positive" : "negative"}">${money(saved)}</strong></article>
    </section>
    <section class="card simple-card"><div class="card-header"><h3>Po kategorijah</h3><span class="pill">${isCurrent ? `primerjava s prvimi ${today} dnevi prejšnjega meseca` : "primerjava s prejšnjim mesecem"}</span></div><div class="card-body">
      ${categories.length ? `<div class="simple-top">${categories.map(([category, value]) => {
        const last = Number(before.get(category) || 0);
        const diff = value - last;
        return `<div><i>${categoryEmoji(category)}</i><span>${escapeHtml(capitalize(category))}<small>${last ? `prej ${money(last)}` : "prejšnji mesec nič"}</small></span><b>${money(value)}${last && Math.abs(diff) >= 1 ? `<small class="${diff > 0 ? "negative" : "positive"}">${diff > 0 ? "▲" : "▼"} ${money(Math.abs(diff))}</small>` : ""}</b></div>`;
      }).join("")}</div>` : `<div class="empty">V tem mesecu ni stroškov.</div>`}
    </div></section>
    ${openPaybacksCard()}
    <section class="card simple-card"><div class="card-header"><h3>Stroški po mesecih</h3></div><div class="card-body">${columnChart(monthlyExpenseColumns(), (value) => Math.round(value).toLocaleString("sl-SI"))}</div></section>`;
}

function simpleModeSettingsCard() {
  const simple = isSimpleMode();
  return `<div class="card"><div class="card-header"><div><h3>Način prikaza</h3><p>${simple ? "Preprost način: Domov, Vnosi in Pregled ter hiter vnos v treh dotikih." : "Polni način: vse funkcije, uvoz, premoženje, obveznosti in analitika."} Podatki so v obeh načinih enaki.</p></div></div><div class="card-body">
    <div class="simple-kind"><button type="button" class="${simple ? "active" : ""}" data-simple-mode="on">Preprost</button><button type="button" class="${simple ? "" : "active"}" data-simple-mode="off">Polni</button></div>
  </div></div>`;
}

function setSimpleMode(on) {
  state.settings.simpleMode = Boolean(on);
  active = on ? "dashboard" : "settings";
  save();
  render();
}
