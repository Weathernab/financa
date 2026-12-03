// Unusual expenses, subscriptions, data health, month-end check, shared bills, merchants, savings goal.
"use strict";

function reviewTransactions() {
  return (state.transactions || []).filter((tx) => tx.status === "za pregled" || tx.confidence === "low").sort((a, b) => new Date(b.date) - new Date(a.date));
}

const UNUSUAL_EXPENSE_IGNORED_CATEGORIES = new Set(["interni transfer", "za pregled", "investicije", "plačano za druge"]);

function shiftIsoDate(dateString, days) {
  const date = new Date(`${dateString}T00:00:00`);
  date.setDate(date.getDate() + days);
  return iso(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// An expense is unusual when it is at least 3x the category median and at least 100 EUR above it.
// The baseline includes one-off expenses on purpose: excluding them would lower the median after
// each marking and surface new "unusual" expenses in a chain.
function unusualExpenses(today = iso(currentYear, currentMonth, now.getDate())) {
  // Judged on your own share: what friends paid back is not your spending.
  const allocations = reimbursementAllocations();
  const expenses = (state.expenses || [])
    .map((expense) => (reimbursedAmount(expense.id, allocations) ? { ...expense, amount: netExpenseAmount(expense, allocations) } : expense))
    .filter((expense) => Math.abs(Number(expense.amount || 0)) > 0);
  const since = shiftIsoDate(today, -120);
  return expenses
    .filter((expense) =>
      expense.date >= since
      && expense.date <= today
      && expense.kind !== "enkratni večji"
      && !expense.unusualReviewed
      && !UNUSUAL_EXPENSE_IGNORED_CATEGORIES.has(expense.category)
    )
    .map((expense) => {
      const yearBefore = shiftIsoDate(expense.date, -365);
      const others = expenses.filter((other) =>
        other.id !== expense.id
        && other.category === expense.category
        && other.date >= yearBefore
        && other.date <= today
      );
      if (others.length < 3) return null;
      const typical = median(others.map((other) => Math.abs(Number(other.amount || 0))));
      const amount = Math.abs(Number(expense.amount || 0));
      if (amount < typical * 3 || amount - typical < 100) return null;
      return { expense, typical, samples: others.length };
    })
    .filter(Boolean)
    .sort((a, b) => b.expense.date.localeCompare(a.expense.date));
}

const SUBSCRIPTION_IGNORED_CATEGORIES = new Set(["interni transfer", "za pregled", "investicije", "gotovina", "plačano za druge"]);

function subscriptionMerchantKey(name) {
  return normalizeText(name)
    .replace(/^vi[-\s]+/, "")
    .split(",")[0]
    .replace(/\d+/g, " ")
    .replace(/[^a-z*&.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function daysBetween(fromDate, toDate) {
  return Math.round((new Date(`${toDate}T00:00:00`) - new Date(`${fromDate}T00:00:00`)) / 86400000);
}

const chargeAmount = (charge) => Math.abs(Number(charge.amount || 0));

function clusterChargesByAmount(charges) {
  const clusters = [];
  charges.forEach((charge) => {
    const amount = chargeAmount(charge);
    const cluster = clusters.find((items) => Math.abs(chargeAmount(items[items.length - 1]) - amount) <= amount * 0.25);
    if (cluster) cluster.push(charge);
    else clusters.push([charge]);
  });
  return clusters;
}

// One charge per month, at least 3 months, ~monthly gaps, and all amounts but one within 25 % of the median
// (the exception covers a prorated first month or a single price change).
function subscriptionFromCharges(sorted, today) {
  const months = new Set(sorted.map((charge) => charge.date.slice(0, 7)));
  if (sorted.length < 3 || months.size !== sorted.length) return null;
  const gaps = sorted.slice(1).map((charge, index) => daysBetween(sorted[index].date, charge.date));
  if (gaps.some((gap) => gap < 20 || gap > 45)) return null;
  const amounts = sorted.map(chargeAmount);
  const typical = median(amounts);
  if (typical <= 0 || amounts.filter((amount) => Math.abs(amount - typical) > typical * 0.25).length > 1) return null;
  const last = sorted[sorted.length - 1];
  const lastAmount = chargeAmount(last);
  const previousAmount = chargeAmount(sorted[sorted.length - 2]);
  const nextDate = shiftIsoDate(last.date, Math.round(median(gaps)));
  return {
    name: last.name,
    category: last.category,
    amount: lastAmount,
    count: sorted.length,
    firstDate: sorted[0].date,
    lastDate: last.date,
    nextDate,
    active: daysBetween(nextDate, today) <= 10,
    previousAmount: Math.abs(lastAmount - previousAmount) >= 0.01 ? previousAmount : null,
  };
}

function detectSubscriptions(today = iso(currentYear, currentMonth, now.getDate())) {
  const since = shiftIsoDate(today, -400);
  const groups = new Map();
  (state.expenses || [])
    .filter((expense) => expense.date >= since && expense.date <= today && !SUBSCRIPTION_IGNORED_CATEGORIES.has(expense.category))
    .forEach((expense) => {
      const key = subscriptionMerchantKey(expense.name);
      if (key.length < 3) return;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(expense);
    });
  return [...groups.values()]
    .flatMap((charges) => {
      const sorted = [...charges].sort((a, b) => a.date.localeCompare(b.date));
      const monthCount = new Set(sorted.map((charge) => charge.date.slice(0, 7))).size;
      const candidates = monthCount === sorted.length ? [sorted] : clusterChargesByAmount(sorted);
      return candidates.map((candidate) => subscriptionFromCharges(candidate, today));
    })
    .filter(Boolean)
    .sort((a, b) => Number(b.active) - Number(a.active) || b.amount - a.amount);
}

function subscriptionsHtml() {
  const subscriptions = detectSubscriptions();
  if (!subscriptions.length) return `<div class="empty">Ni zaznanih naročnin. Naročnina se pokaže, ko je isti trgovec bremenil vsaj 3 mesece zapored s podobnim zneskom.</div>`;
  const active = subscriptions.filter((item) => item.active);
  const monthly = active.reduce((total, item) => total + item.amount, 0);
  return `<div class="subscription-summary"><div><span>Aktivne naročnine</span><strong>${active.length}</strong></div><div><span>Mesečno</span><strong>${money(monthly)}</strong></div><div><span>Letno</span><strong>${money(monthly * 12)}</strong></div></div>
    <div class="subscription-list">${subscriptions.map((item) => `<div class="subscription-row${item.active ? "" : " is-inactive"}">
      <div><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.category || "")} · ${item.count}× od ${escapeHtml(item.firstDate)}${item.previousAmount !== null ? ` · <span class="subscription-change">prej ${money(item.previousAmount)}</span>` : ""}</small></div>
      <div class="subscription-meta"><strong>${money(item.amount)}</strong><small>${item.active ? `naslednje ~${escapeHtml(item.nextDate)}` : `izostalo (pričakovano ${escapeHtml(item.nextDate)})`}</small></div>
    </div>`).join("")}</div>`;
}

function markExpenseOneOff(id) {
  const expense = (state.expenses || []).find((item) => item.id === id);
  if (!expense) return;
  replaceRecordById("expenses", id, { ...expense, kind: "enkratni večji", unusualReviewed: true });
  refreshClosedMonthsAfterCorrection(
    affectedClosedPeriods(expense.date, expense.date),
    `Strošek "${expense.name || "strošek"}" označen kot enkratni večji`
  );
  save();
  render();
}

function dismissUnusualExpense(id) {
  const expense = (state.expenses || []).find((item) => item.id === id);
  if (!expense) return;
  replaceRecordById("expenses", id, { ...expense, unusualReviewed: true });
  save();
  render();
}

function unusualExpensesCard() {
  const rows = unusualExpenses();
  if (!rows.length) return "";
  return `<section class="card review-card unusual-card"><div class="card-header"><div><h3>Nenavadno veliki stroški</h3><p>Precej večji od običajnega v svoji kategoriji. Enkratni večji stroški se ne štejejo v povprečja in budgete.</p></div><span class="pill">${rows.length}</span></div><div class="card-body">
    <div class="unusual-list">${rows.map(({ expense, typical }) => `<div class="unusual-row">
      <div><strong>${escapeHtml(expense.name || "Strošek")}</strong><small>${escapeHtml(expense.date)} · ${escapeHtml(expense.category || "")} · običajno ${money(typical)}</small></div>
      <strong class="negative">${money(Math.abs(Number(expense.amount || 0)))}</strong>
      <div class="unusual-actions"><button class="button" type="button" data-unusual-oneoff="${escapeAttr(expense.id)}">Enkratni večji</button><button class="button secondary" type="button" data-unusual-dismiss="${escapeAttr(expense.id)}">Je običajen</button></div>
    </div>`).join("")}</div>
  </div></section>`;
}

function markIncomeAsReimbursement(id) {
  const income = (state.incomes || []).find((item) => item.id === id);
  if (!income) return;
  const before = [income.date];
  const saved = upsertIncome({ ...income, category: REIMBURSEMENT_CATEGORY, reimbursedExpenseId: "auto" }, true, { silent: true });
  refreshClosedMonthsAfterCorrection(closedPeriodsForDates([...before, ...reimbursementReportingDates(saved)]), `Vračilo deljenega stroška "${saved.name || "prihodek"}"`);
  save();
  render();
}

function dismissPossibleReimbursement(id) {
  const income = (state.incomes || []).find((item) => item.id === id);
  if (!income) return;
  replaceRecordById("incomes", id, { ...income, notReimbursement: true });
  save();
  render();
}

function possibleReimbursementsCard() {
  const rows = possibleReimbursementIncomes();
  if (!rows.length) return "";
  return `<section class="card review-card unusual-card"><div class="card-header"><div><h3>Je to vračilo?</h3><p>Nakazila oseb se štejejo kot prihodek. Če ti je nekdo vrnil denar za skupni račun, ga označi kot vračilo - zmanjšal bo tisti strošek namesto da napihne prihodke.</p></div><span class="pill">${rows.length}</span></div><div class="card-body">
    <div class="unusual-list">${rows.slice(0, 12).map((income) => {
      const guess = reimbursementCandidates({ ...income, category: REIMBURSEMENT_CATEGORY }, 1)[0];
      const hint = guess && guess.score >= 20 ? `verjetno za: ${escapeHtml(guess.expense.name || "strošek")} (${escapeHtml(guess.expense.date)}, ${money(Math.abs(Number(guess.expense.amount || 0)))})` : "ujemajočega stroška nisem našel";
      return `<div class="unusual-row">
      <div><strong>${escapeHtml(income.name || "Nakazilo")}</strong><small>${escapeHtml(income.date)} · ${hint}</small></div>
      <strong class="positive">${money(Math.abs(Number(income.amount || 0)))}</strong>
      <div class="unusual-actions"><button class="button" type="button" data-link-reimbursement="${escapeAttr(income.id)}">Je vračilo</button><button class="button secondary" type="button" data-reimbursement-dismiss="${escapeAttr(income.id)}">Je prihodek</button></div>
    </div>`;
    }).join("")}</div>
  </div></section>`;
}

// ---- Owner tools: data health and month-end balance check (only the admin profile for now) ----

function isOwnerProfile(profile = currentProfile) {
  return profile?.role === "admin";
}

// Descriptions of real own-account moves; anything else marked "interni transfer" without moving a
// balance is most likely a purchase (e.g. "Notino" paired with a same-day top-up).
function isOwnTransferText(text) {
  const value = normalizeText(text);
  return isTransferLikeText(value) || /(revolut|withsave|varcevaln|savings|vault|pocket|top-?up|atm|bankomat|dvig|gotovin)/.test(value);
}

const HEALTH_STALE_REVIEW_DAYS = 14;
const HEALTH_ADJUSTMENT_DAYS = 90;
const HEALTH_ADJUSTMENT_MIN = 5;

function healthItem(date, label, amount, detail = "", buttons = []) {
  return { date: date || "", label: label || "vnos", amount: Number(amount || 0), detail, buttons };
}

function dataHealthIssues(today = iso(currentYear, currentMonth, now.getDate())) {
  const issues = [];
  const add = (key, title, hint, items, action = null) => {
    if (items.length) issues.push({ key, title, hint, items: items.sort((a, b) => String(b.date).localeCompare(String(a.date))), action });
  };
  const edit = (collection, id) => ({ label: "Uredi", attrs: `data-edit="${escapeAttr(`${collection}:${id}`)}"` });
  const ok = (collection, id, label = "V redu") => ({ label, attrs: `data-health-ok="${escapeAttr(`${collection}:${id}`)}"`, secondary: true });

  add(
    "incomes-without-account",
    "Prihodki brez povezanega računa",
    "Rekonstrukcija preteklih stanj in zaključeni meseci jih ne upoštevajo pravilno.",
    (state.incomes || [])
      .filter((income) => Math.abs(Number(income.amount || 0)) > 0 && !income.balanceAccountId && findExpenseAccount(income.account || income.source))
      .map((income) => healthItem(income.date, income.name, Math.abs(Number(income.amount || 0)), income.account || income.source)),
    { action: "repair-income-balances", label: "Poveži vse" }
  );

  const unknownAccount = [
    ...(state.expenses || []).map((item) => ({ item, collection: "expenses", sign: -1 })),
    ...(state.incomes || []).map((item) => ({ item, collection: "incomes", sign: 1 })),
  ].filter(({ item }) => item.account && !item.balanceAccountId && !findExpenseAccount(item.account) && !item.healthReviewed);
  add(
    "unknown-account",
    "Vnosi na neobstoječem računu",
    "Račun s tem imenom ne obstaja, zato vnos ni spremenil nobenega stanja.",
    unknownAccount.map(({ item, collection, sign }) => healthItem(item.date, item.name, sign * Math.abs(Number(item.amount || 0)), `račun "${item.account}"`, [edit(collection, item.id), ok(collection, item.id)]))
  );

  add(
    "purchase-as-transfer",
    "Nakupi, zapisani kot interni prenos",
    "Opis ni videti kot prenos med računi. Interni prenos ne spremeni stanja, zato je račun previsok.",
    (state.transactions || [])
      .filter((tx) =>
        tx.status === "interni transfer"
        && !tx.transferManaged
        && !tx.balanceAdjustment
        && !tx.healthReviewed
        && !isOwnTransferText(tx.originalDescription || tx.description)
      )
      .map((tx) => healthItem(tx.date, tx.description, Number(tx.amount || 0), tx.account, [edit("transactions", tx.id), ok("transactions", tx.id, "Je prenos")]))
  );

  const staleBefore = shiftIsoDate(today, -HEALTH_STALE_REVIEW_DAYS);
  const staleReview = (state.transactions || []).filter((tx) => tx.status === "za pregled" && tx.date && tx.date < staleBefore);
  add(
    "stale-review",
    "Dolgo nepregledane transakcije",
    `Starejše od ${HEALTH_STALE_REVIEW_DAYS} dni. Dokler niso potrjene, ne vplivajo na stanja.`,
    staleReview.map((tx) => healthItem(tx.date, tx.description, Number(tx.amount || 0), tx.account)),
    { action: "nav:transactions", label: "Odpri pregled" }
  );

  const expenseIds = new Set((state.expenses || []).map((expense) => expense.id));
  add(
    "broken-reimbursements",
    "Vračila brez računa",
    "Račun, ki ga je vračilo pokrivalo, je bil izbrisan.",
    (state.incomes || [])
      .filter((income) => isReimbursementIncome(income) && income.reimbursedExpenseId && income.reimbursedExpenseId !== "auto" && !expenseIds.has(income.reimbursedExpenseId))
      .map((income) => healthItem(income.date, income.name, Math.abs(Number(income.amount || 0)), "", [{ label: "Poveži", attrs: `data-link-reimbursement="${escapeAttr(income.id)}"` }]))
  );

  const adjustmentsSince = shiftIsoDate(today, -HEALTH_ADJUSTMENT_DAYS);
  add(
    "adjustments",
    "Uskladitve stanja",
    "Aplikacija se ni ujemala z izpiskom. Razlika pomeni, da nekaj manjka ali je zapisano dvakrat.",
    (state.transactions || [])
      .filter((tx) => tx.balanceAdjustment && tx.date >= adjustmentsSince && Math.abs(Number(tx.amount || 0)) >= HEALTH_ADJUSTMENT_MIN && !tx.healthReviewed)
      .map((tx) => healthItem(tx.date, tx.description, Number(tx.amount || 0), tx.source, [ok("transactions", tx.id)]))
  );

  const firstClosure = (state.monthClosures || []).map((closure) => `${closure.year}-${pad(Number(closure.month))}`).sort()[0];
  add(
    "unclosed-months",
    "Nezaključeni pretekli meseci",
    "Zaključek shrani neto vrednost in budgete ter omogoči preverjanje stanj ob koncu meseca.",
    completedActivityMonths(12)
      .filter(([month, year]) => !monthClosure(month, year) && (!firstClosure || `${year}-${pad(month)}` > firstClosure))
      .map(([month, year]) => healthItem(iso(year, month, 1), monthLabel(month, year), 0, "", [{ label: "Odpri", attrs: `data-open-month="${year}-${month}"` }]))
  );
  return issues;
}

function dataHealthCount(issues = dataHealthIssues()) {
  return issues.reduce((total, issue) => total + issue.items.length, 0);
}

function dataHealthCard() {
  if (!isOwnerProfile()) return "";
  const issues = dataHealthIssues();
  if (!issues.length) return "";
  const button = ({ label, attrs, secondary }) => `<button class="button${secondary ? " secondary" : ""}" type="button" ${attrs}>${escapeHtml(label)}</button>`;
  const actionButton = (action) => action.action.startsWith("nav:")
    ? `<button class="button secondary" type="button" data-nav="${escapeAttr(action.action.slice(4))}">${escapeHtml(action.label)}</button>`
    : `<button class="button secondary" type="button" data-action="${escapeAttr(action.action)}">${escapeHtml(action.label)}</button>`;
  return `<section class="card review-card health-card"><div class="card-header"><div><h3>Zdravje podatkov</h3><p>Stvari, zaradi katerih stanja računov ali analitika morda niso pravilni. Vidno samo v tvojem profilu.</p></div><span class="pill">${dataHealthCount(issues)}</span></div><div class="card-body">
    ${issues.map((issue) => `<div class="health-group">
      <div class="health-group-head"><div><strong>${escapeHtml(issue.title)} <span class="muted">(${issue.items.length})</span></strong><small>${escapeHtml(issue.hint)}</small></div>${issue.action ? actionButton(issue.action) : ""}</div>
      <div class="unusual-list">${issue.items.slice(0, 5).map((item) => `<div class="unusual-row">
        <div><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml([item.date && issue.key !== "unclosed-months" ? item.date : "", item.detail].filter(Boolean).join(" · "))}</small></div>
        ${item.amount ? `<strong class="${item.amount < 0 ? "negative" : "positive"}">${money(item.amount)}</strong>` : "<span></span>"}
        <div class="unusual-actions">${item.buttons.map(button).join("")}</div>
      </div>`).join("")}${issue.items.length > 5 ? `<small class="muted">in še ${issue.items.length - 5}</small>` : ""}</div>
    </div>`).join("")}
  </div></section>`;
}

function dataHealthDashboardNotice() {
  if (!isOwnerProfile()) return "";
  const count = dataHealthCount();
  if (!count) return "";
  return `<section class="card health-notice"><div class="card-body"><span><strong>Zdravje podatkov:</strong> ${count} ${count % 100 === 1 ? "opozorilo" : count % 100 === 2 ? "opozorili" : count % 100 === 3 || count % 100 === 4 ? "opozorila" : "opozoril"}</span><button class="button secondary" type="button" data-nav="transactions">Preglej</button></div></section>`;
}

function markHealthReviewed(key) {
  const [collection, id] = String(key || "").split(":");
  const item = (state[collection] || []).find((row) => row.id === id);
  if (!item) return;
  replaceRecordById(collection, id, { ...item, healthReviewed: true });
  save();
  render();
}

// Accounts whose real balance can be read from a bank app at month end.
function monthEndBalanceAccounts() {
  return (state.accounts || []).filter((account) => isSpendableAccount(account) && !["ibkr", "crypto"].includes(canonicalAssetKey(account)));
}

function lastDayOfMonth(month, year) {
  return iso(Number(year), Number(month), new Date(Number(year), Number(month), 0).getDate());
}

const MONTH_END_WARNING = 20;

// "1.234,56", "1234.56" or "1234,56" → 1234.56; empty or cancelled → null.
function promptEuroAmount(question, current) {
  const answer = prompt(question, current === undefined || current === null ? "" : String(current).replace(".", ","));
  if (answer === null || !String(answer).trim()) return null;
  if (!/^-?[\d.,\s€]+$/.test(String(answer).trim())) {
    alert("Vpiši znesek, npr. 1.234,56.");
    return null;
  }
  return parseAmount(answer);
}

function parseInputAmount(value) {
  const text = String(value ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!text) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function monthEndBalanceDifferences(month, year, values = {}) {
  const date = lastDayOfMonth(month, year);
  const reconstructed = reconstructAccountsAsOf(date);
  return monthEndBalanceAccounts().map((account) => {
    const actual = parseInputAmount(values[`actual:${account.id}`]);
    if (actual === null) return null;
    const app = Number(reconstructed.find((row) => row.id === account.id)?.balance || 0);
    const difference = roundCents(actual - app);
    return Math.abs(difference) >= 0.01 ? { account, actual, app, difference, date } : null;
  }).filter(Boolean);
}

function applyMonthEndAdjustments(differences, month, year) {
  const adjustments = differences.map(({ account, actual, app, difference, date }) => ({
    id: crypto.randomUUID(),
    date,
    description: `Uskladitev ob zaključku meseca (${account.name})`,
    amount: difference,
    currency: "EUR",
    category: "interni transfer",
    categoryGroup: categoryGroupFor("interni transfer"),
    subcategory: "uskladitev ob zaključku",
    account: account.name,
    type: "uskladitev",
    status: "uskladitev",
    source: "Zaključek meseca",
    confidence: "manual",
    note: `Dejansko stanje ${money(actual)} na ${date}, v aplikaciji ${money(app)} (${monthLabel(month, year)}).`,
    balanceAdjustment: true,
    adjustmentAccountId: account.id,
    balanceImpact: difference,
  }));
  const byAccount = new Map(differences.map((item) => [item.account.id, item.difference]));
  state.accounts = (state.accounts || []).map((account) => (byAccount.has(account.id) ? { ...account, balance: roundCents(Number(account.balance || 0) + byAccount.get(account.id)) } : account));
  state.transactions = [...adjustments, ...(state.transactions || [])];
  return adjustments;
}

function monthEndCheckHtml(month, year) {
  if (!isOwnerProfile()) return "";
  const accounts = monthEndBalanceAccounts();
  if (!accounts.length) return "";
  const date = lastDayOfMonth(month, year);
  const reconstructed = reconstructAccountsAsOf(date);
  return `<div class="full month-end-check">
    <strong>Dejanska stanja na ${escapeHtml(date)}</strong>
    <p class="settings-note">Vpiši stanje iz bančne aplikacije ali izpiska. Prazno polje se ne preverja. Razlika se zapiše kot vidna uskladitev na zadnji dan meseca.</p>
    <div class="month-end-grid">${accounts.map((account) => {
      const app = Number(reconstructed.find((row) => row.id === account.id)?.balance || 0);
      return `<label>${escapeHtml(account.name)}<input type="number" step="0.01" inputmode="decimal" name="actual:${escapeAttr(account.id)}" placeholder="${escapeAttr(app.toFixed(2))}"><small>v aplikaciji ${money(app)}</small></label>`;
    }).join("")}</div>
  </div>`;
}

// Bank statements are not reconciled automatically (their layout is not known well enough);
// after an import the owner sees how the closing balance compares.
function bankStatementMessages() {
  if (!isOwnerProfile()) return [];
  return statementBalances({ includeOtherAccounts: true })
    .filter((item) => !isRevolutAccountReference(item.account))
    .map((item) => {
      const account = statementAccount(item.account);
      if (!account) return "";
      const app = Number(reconstructAccountsAsOf(item.date).find((row) => row.id === account.id)?.balance || 0) + pendingReviewAmount(item.account, item.date);
      const difference = roundCents(item.balance - app);
      return Math.abs(difference) < 0.01
        ? `${account.name}: stanje se ujema z izpiskom (${money(item.balance)} na ${item.date}).`
        : `${account.name}: po izpisku ${money(item.balance)} na ${item.date}, v aplikaciji ${money(app)} (razlika ${signed(difference)}). Stanja nisem spremenil - preveri ga ob zaključku meseca.`;
    })
    .filter(Boolean);
}

// ---- Shared bills: who still owes you ----

function isSharedSettled(expense) {
  return expense?.sharedSettled === true || expense?.sharedSettled === "true";
}

function sharedPeopleNames(expense) {
  return String(expense?.sharedWith || "").split(/[,;\n]/).map((name) => name.trim()).filter(Boolean);
}

// "Transfer from MIHA KERN" -> "MIHA KERN"
function payerName(payback) {
  const text = String(payback?.originalDescription || payback?.name || payback?.description || "").split(" · ")[0].trim();
  const match = text.match(/^(?:transfer from|from|od)\s+(.+)$/i);
  return match ? match[1].replace(/\s+/g, " ").trim() : "";
}

function nameTokens(name) {
  return normalizeText(name).split(/[^a-z0-9]+/).filter((token) => token.length >= 2);
}

// "Miha" matches "MIHA KERN"; "Miha Novak" does not.
function namesMatch(first, second) {
  const a = nameTokens(first);
  const b = nameTokens(second);
  if (!a.length || !b.length) return false;
  const [small, large] = a.length <= b.length ? [a, b] : [b, a];
  return small.every((token) => large.includes(token));
}

function sharedExpectedAmount(expense) {
  return Math.min(Math.max(0, Number(expense?.sharedExpected || 0)), Math.abs(Number(expense?.amount || 0)));
}

function openPaybacks(allocations = reimbursementAllocations()) {
  return (state.expenses || [])
    .filter((expense) => sharedExpectedAmount(expense) > 0 && !isSharedSettled(expense))
    .map((expense) => {
      const expected = sharedExpectedAmount(expense);
      const received = reimbursedAmount(expense.id, allocations);
      const missing = roundCents(expected - received);
      const names = sharedPeopleNames(expense);
      const paybacks = (state.incomes || []).filter((income) => isReimbursementIncome(income) && income.reimbursedExpenseId === expense.id);
      let people = names.map((name) => {
        const share = expected / names.length;
        const paid = sum(paybacks.filter((payback) => namesMatch(payerName(payback), name)));
        return { name, share, paid, missing: Math.max(0, roundCents(share - paid)) };
      });
      // Paybacks without a recognisable name (e.g. bank "PLAČANO Z ...") still reduce what is owed.
      const named = people.reduce((total, person) => total + person.missing, 0);
      if (named > missing + 0.009 && named > 0) {
        const scale = Math.max(0, missing) / named;
        people = people.map((person) => ({ ...person, missing: roundCents(person.missing * scale) }));
      }
      return { expense, expected, received, missing, people };
    })
    .filter((item) => item.missing > 0.009)
    .sort((a, b) => String(a.expense.date).localeCompare(String(b.expense.date)));
}

function owedByPerson(open = openPaybacks()) {
  const totals = new Map();
  for (const item of open) {
    const people = item.people.length ? item.people : [{ name: "Brez imena", missing: item.missing }];
    for (const person of people) {
      if (person.missing <= 0.009) continue;
      const key = [...totals.keys()].find((name) => namesMatch(name, person.name)) || person.name;
      const current = totals.get(key) || { name: key, missing: 0, bills: 0 };
      totals.set(key, { ...current, missing: roundCents(current.missing + person.missing), bills: current.bills + 1 });
    }
  }
  return [...totals.values()].sort((a, b) => b.missing - a.missing);
}

function billCountLabel(count) {
  const n = count % 100;
  return `${count} ${n === 1 ? "račun" : n === 2 ? "računa" : n === 3 || n === 4 ? "računi" : "računov"}`;
}

function openPaybacksCard() {
  const open = openPaybacks();
  if (!open.length) return "";
  const total = roundCents(open.reduce((sum, item) => sum + item.missing, 0));
  const people = owedByPerson(open);
  return `<section class="card review-card owed-card"><div class="card-header"><div><h3>Kdo mi še dolguje</h3><p>Skupni računi, za katere še čakaš na vračilo.</p></div><span class="pill">${money(total)}</span></div><div class="card-body">
    ${people.length ? `<div class="owed-people">${people.map((person) => `<span><b>${escapeHtml(person.name)}</b> ${money(person.missing)} <small>${billCountLabel(person.bills)}</small></span>`).join("")}</div>` : ""}
    <div class="unusual-list">${open.map((item) => {
      const waiting = item.people.filter((person) => person.missing > 0.009).map((person) => person.name);
      return `<div class="unusual-row">
      <div><strong>${escapeHtml(item.expense.name || "strošek")}</strong><small>${escapeHtml(item.expense.date)} · račun ${money(Math.abs(Number(item.expense.amount || 0)))} · vrnjeno ${money(item.received)} od ${money(item.expected)}${waiting.length ? ` · čakaš: ${escapeHtml(waiting.join(", "))}` : ""}</small></div>
      <strong class="warning">${money(item.missing)}</strong>
      <div class="unusual-actions"><button class="button secondary" type="button" data-expense-paybacks="${escapeAttr(item.expense.id)}">Poveži vračilo</button><button class="button secondary" type="button" data-shared-expense="${escapeAttr(item.expense.id)}">Uredi</button><button class="button secondary" type="button" data-shared-settle="${escapeAttr(item.expense.id)}">Poravnano</button></div>
    </div>`;
    }).join("")}</div>
    <p class="analysis-note">Vračilo povežeš z gumbom "Poveži vračilo" ali pri prihodku (⋯ → Poveži z računom). Ko je vrnjeno vse, račun izgine s seznama. "Poravnano" uporabi, če so ti vrnili drugače (npr. z gotovino).</p>
  </div></section>`;
}

function sharedExpenseIdForRow(collection, id) {
  if (collection === "expenses") return (state.expenses || []).some((expense) => expense.id === id) ? id : "";
  if (collection === "transactions") {
    const tx = (state.transactions || []).find((item) => item.id === id);
    return tx && Number(tx.amount) < 0 && tx.linkedExpenseId && (state.expenses || []).some((expense) => expense.id === tx.linkedExpenseId) ? tx.linkedExpenseId : "";
  }
  return "";
}

function openSharedExpenseModal(expenseId) {
  const expense = (state.expenses || []).find((item) => item.id === expenseId);
  if (!expense) return;
  modal = { collection: "sharedExpense", title: "Deljen račun", item: { id: expense.id } };
  rowMenuOpen = "";
  render();
}

function sharedExpenseModalHtml() {
  const expense = (state.expenses || []).find((item) => item.id === modal.item?.id);
  if (!expense) return "";
  const amount = Math.abs(Number(expense.amount || 0));
  const expected = sharedExpectedAmount(expense);
  const peopleCount = Number(expense.sharedPeople || 0) || "";
  return `<div class="modal-backdrop"><form class="modal" data-shared-expense-form data-amount="${escapeAttr(amount)}">
    <div class="modal-head"><h3>Deljen račun</h3><button type="button" class="icon-btn" data-action="close">X</button></div>
    <div class="modal-body form-grid">
      <div class="payback-summary full"><strong>${escapeHtml(expense.name || "strošek")}</strong><span>${escapeHtml(expense.date)} · <b class="negative">${money(-amount)}</b></span></div>
      <label>Število oseb skupaj s tabo<input type="number" name="people" min="2" step="1" inputmode="numeric" value="${escapeAttr(peopleCount)}"></label>
      <label>Koliko ti morajo vrniti<input type="number" name="expected" min="0" step="0.01" inputmode="decimal" value="${expected ? escapeAttr(expected.toFixed(2)) : ""}"></label>
      <label class="full">Kdo ti mora vrniti<input type="text" name="sharedWith" placeholder="npr. Miha, Ana" value="${escapeAttr(expense.sharedWith || "")}"></label>
      <p class="settings-note full">Ko vpišeš število oseb, se znesek izračuna kot delež ostalih (enako razdeljeno). Imena so neobvezna; z njimi aplikacija pokaže, kdo ti še dolguje, in ob vračilu prepozna pravi račun.</p>
    </div>
    <div class="modal-foot">${expected ? `<button type="button" class="button secondary" data-action="shared-clear">Ni deljen</button>` : ""}<button type="button" class="button secondary" data-action="close">Prekliči</button><button class="button" type="submit">Shrani</button></div>
  </form></div>`;
}

function saveSharedExpense(values) {
  const expense = (state.expenses || []).find((item) => item.id === modal?.item?.id);
  if (!expense) return closeModal();
  const amount = Math.abs(Number(expense.amount || 0));
  const people = Math.max(0, Math.round(Number(values.people || 0)));
  const typed = parseInputAmount(values.expected);
  const expected = roundCents(Math.min(amount, typed !== null ? typed : people > 1 ? amount * (people - 1) / people : 0));
  const sharedWith = sharedPeopleNames({ sharedWith: values.sharedWith }).join(", ");
  replaceRecordById("expenses", expense.id, expected > 0
    ? { ...expense, sharedExpected: expected, sharedPeople: people > 1 ? people : "", sharedWith, sharedSettled: false }
    : { ...expense, sharedExpected: 0, sharedPeople: "", sharedWith: "", sharedSettled: false });
  save();
  closeModal();
}

function clearSharedExpense() {
  saveSharedExpense({ expected: "0", people: "", sharedWith: "" });
}

function settleSharedExpense(expenseId) {
  const expense = (state.expenses || []).find((item) => item.id === expenseId);
  if (!expense) return;
  replaceRecordById("expenses", expenseId, { ...expense, sharedSettled: true });
  save();
  render();
}

// Categories of bills a person paid back before: Miha usually pays back restaurants.
function payerUsualCategories(payer, excludeIncomeId = "") {
  const counts = new Map();
  if (!payer) return counts;
  const expenses = new Map((state.expenses || []).map((expense) => [expense.id, expense]));
  for (const income of state.incomes || []) {
    if (!isReimbursementIncome(income) || income.id === excludeIncomeId || !namesMatch(payerName(income), payer)) continue;
    const category = expenses.get(income.reimbursedExpenseId)?.category || (income.reimbursedExpenseId ? "" : income.reimbursementCategory);
    if (category) counts.set(category, (counts.get(category) || 0) + 1);
  }
  return counts;
}

// A bill marked as shared with this payer (or with nobody named) that is still waiting for money.
function billExpectsPayer(expense, payer, allocations) {
  if (sharedExpectedAmount(expense) <= 0 || isSharedSettled(expense)) return false;
  if (reimbursedAmount(expense.id, allocations) >= sharedExpectedAmount(expense) - 0.009) return false;
  const names = sharedPeopleNames(expense);
  return !names.length || (payer && names.some((name) => namesMatch(name, payer)));
}

// ---- Analysis: merchants, own baseline, savings goal ----

// Rent, taxes and insurance are one bill per month, not places you choose to visit.
const MERCHANT_IGNORED_CATEGORIES = new Set(["interni transfer", "za pregled", "investicije", "gotovina", "stanovanje", "davki", "zavarovanja", "plačano za druge"]);
const DISCRETIONARY_CATEGORIES = new Set(["restavracije/kava", "prosti čas", "naročnine", "oblačila", "potovanja", "spletni nakupi", "kozmetika", "šport", "darila"]);

function merchantLabel(name) {
  return String(name || "").replace(/^VI[-\s]+/i, "").split(",")[0].replace(/\s+/g, " ").trim() || "neznano";
}

function mostCommon(values) {
  const counts = new Map();
  values.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function merchantStats(months = completedActivityMonths(6)) {
  if (!months.length) return [];
  const allocations = reimbursementAllocations();
  const groups = new Map();
  months.flatMap(([month, year]) => reportingExpenses(month, year, allocations))
    .filter((expense) => !expense.reimbursementOffset && Math.abs(Number(expense.amount || 0)) > 0 && !MERCHANT_IGNORED_CATEGORIES.has(expense.category) && expense.kind !== "enkratni večji")
    .forEach((expense) => {
      const key = subscriptionMerchantKey(expense.name);
      if (!key) return;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(expense);
    });
  return [...groups].map(([key, list]) => {
    const total = roundCents(list.reduce((sum, expense) => sum + Math.abs(Number(expense.amount || 0)), 0));
    const perMonth = total / months.length;
    return {
      key,
      label: merchantLabel(mostCommon(list.map((expense) => expense.name))),
      category: mostCommon(list.map((expense) => expense.category)),
      visits: list.length,
      monthsActive: new Set(list.map((expense) => String(expense.date).slice(0, 7))).size,
      total,
      average: total / list.length,
      perMonth,
      perYear: perMonth * 12,
    };
  }).filter((item) => item.visits >= 2).sort((a, b) => b.perMonth - a.perMonth);
}

function visitCountLabel(count) {
  const n = count % 100;
  return `${count} ${n === 1 ? "obisk" : n === 2 ? "obiska" : n === 3 || n === 4 ? "obiski" : "obiskov"}`;
}

function inMonthsLabel(count) {
  return `v ${count} ${count === 1 ? "mesecu" : "mesecih"}`;
}

function isSmallFrequent(item, monthCount) {
  return item.average <= 20 && item.visits >= Math.max(4, monthCount * 1.5);
}

function merchantStatsHtml() {
  const months = completedActivityMonths(6);
  const stats = merchantStats(months).slice(0, 12);
  if (!stats.length) return `<div class="empty">Ko bo zaključen vsaj en mesec z več nakupi pri istem trgovcu, se bodo pokazali tukaj.</div>`;
  return `<div class="recommendation-list">${stats.map((item) => `<div class="recommendation merchant-row">
    <div><strong>${escapeHtml(item.label)}${isSmallFrequent(item, months.length) ? ` <span class="pill">majhno, pogosto</span>` : ""}</strong><span>${visitCountLabel(item.visits)} ${inMonthsLabel(item.monthsActive)} · povp. ${money(item.average)} · ${escapeHtml(item.category || "")}</span></div>
    <b>${money(item.perMonth)}/mes<small>~${money(item.perYear)}/leto</small></b>
  </div>`).join("")}</div>
  <p class="analysis-note">Zadnjih ${months.length} zaključenih mesecev, tvoj del (brez vračil), brez prenosov, gotovine, stanovanja, davkov, zavarovanj in enkratnih večjih stroškov. Mesečni znesek je skupaj deljeno s ${months.length} meseci.</p>`;
}

const OWN_BASELINE_MIN_MONTHS = 4;
const OWN_BASELINE_IGNORED_CATEGORIES = new Set(["interni transfer", "za pregled", "investicije", "stanovanje", "davki", "zavarovanja", "plačano za druge"]);

// Categories where the last three closed months are clearly above your usual level (median of up to six months).
function ownBaselineSuggestions(months = completedActivityMonths(6)) {
  if (months.length < OWN_BASELINE_MIN_MONTHS) return null;
  const recent = months.slice(-3);
  const entriesByMonth = months.map(([month, year]) => new Map(analyticsRecurringExpenseEntries(month, year)));
  const categories = new Set(entriesByMonth.flatMap((entries) => [...entries.keys()]));
  return [...categories]
    .filter((category) => !OWN_BASELINE_IGNORED_CATEGORIES.has(category))
    .map((category) => {
      const values = entriesByMonth.map((entries) => Number(entries.get(category) || 0));
      const baseline = median(values);
      const recentAverage = average(values.slice(-recent.length));
      const saving = roundCents(recentAverage - baseline);
      return { category, baseline, value: recentAverage, saving, activeMonths: values.filter((value) => value > 0).length };
    })
    .filter((item) => item.saving >= 15 && item.value >= item.baseline * 1.15)
    .sort((a, b) => b.saving - a.saving);
}

function savingsGoalPercent() {
  const value = Number(state.settings?.savingsGoalPercent);
  return Number.isFinite(value) && value > 0 && value < 100 ? value : 20;
}

function savingsGoalStatus(months = completedActivityMonths(6)) {
  const recent = months.slice(-3);
  if (!recent.length) return null;
  const data = recent.map(([month, year]) => analyticsMonthlyData(month, year));
  const income = average(data.map((item) => item.incomeTotal));
  const saved = average(data.map((item) => item.saved));
  const goal = savingsGoalPercent();
  const target = income * goal / 100;
  const gap = roundCents(Math.max(0, target - saved));
  const levers = [];
  const own = ownBaselineSuggestions(months);
  (own || []).forEach((item) => levers.push({ label: item.category, amount: item.saving, hint: `nad tvojo običajno ravnjo (${money(item.baseline)} na mesec)` }));
  const seenCategories = new Set(levers.map((item) => item.label));
  merchantStats(months)
    .filter((item) => DISCRETIONARY_CATEGORIES.has(item.category) && !seenCategories.has(item.category) && item.visits >= 3)
    .slice(0, 4)
    .forEach((item) => levers.push({ label: item.label, amount: roundCents(item.perMonth / 2), hint: `pol manj obiskov (zdaj ${money(item.perMonth)} na mesec)` }));
  let covered = 0;
  const plan = [];
  for (const lever of levers) {
    if (covered >= gap - 0.009) break;
    covered = roundCents(covered + lever.amount);
    plan.push({ ...lever, covered });
  }
  return { months: recent.length, income, saved, rate: income ? saved / income * 100 : 0, goal, target, gap, plan, covered };
}

function savingsGoalHtml() {
  const status = savingsGoalStatus();
  if (!status) return `<div class="empty">Cilj bo na voljo po prvem zaključenem mesecu.</div>`;
  const input = `<label class="goal-input">Cilj <input type="number" min="1" max="90" step="1" inputmode="numeric" value="${escapeAttr(status.goal)}" data-savings-goal> % rednih prihodkov</label>`;
  if (!status.income) return `${input}<div class="empty">V zadnjih zaključenih mesecih ni rednih prihodkov.</div>`;
  const progress = Math.max(0, Math.min(100, status.rate / status.goal * 100));
  const summary = `<div class="forecast-grid">
    <div><span>Povprečen prihranek</span><strong class="${status.saved >= 0 ? "positive" : "negative"}">${money(status.saved)}</strong><small>${NUMBER.format(status.rate)} % rednih prihodkov</small></div>
    <div><span>Cilj na mesec</span><strong>${money(status.target)}</strong><small>${NUMBER.format(status.goal)} % od ${money(status.income)}</small></div>
    <div><span>Manjka na mesec</span><strong class="${status.gap ? "negative" : "positive"}">${money(status.gap)}</strong><small>zadnji ${status.months} zaključeni meseci</small></div>
  </div>
  <div class="progress" style="--value:${progress}%"><span></span></div>`;
  if (!status.gap) return `${input}${summary}<div class="notice-good">Cilj dosegaš. Kar privarčuješ nad ciljem, lahko gre v rezervo ali investicije.</div>`;
  const plan = status.plan.length
    ? `<div class="recommendation-list">${status.plan.map((item) => `<div class="recommendation"><div><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml(item.hint)}</span></div><b class="positive">${money(item.amount)}<small>skupaj ${money(item.covered)}</small></b></div>`).join("")}</div>
      <p class="analysis-note">${status.covered >= status.gap - 0.009 ? "Te spremembe bi zaprle razliko." : `Te spremembe zaprejo ${money(status.covered)} od ${money(status.gap)}; preostanek zahteva večje spremembe (npr. stalni stroški ali višji prihodki).`} Ocene so groba orientacija, ker so podatki še kratki.</p>`
    : `<p class="analysis-note">V prostovoljnih kategorijah ni očitnih prihrankov; razlika je v stalnih stroških ali prihodkih.</p>`;
  return `${input}${summary}${plan}`;
}

// ---- Simple mode: three screens (Domov, Vnosi, Pregled) and a three-tap entry ----
// Per profile (state.settings.simpleMode). On by default for Liza's profile; data stays the same.
