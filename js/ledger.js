// Money helpers, paybacks, monthly totals, net worth reconstruction, records and account balances.
"use strict";

function money(value) {
  return EUR.format(Number(value || 0));
}

function sum(items, key = "amount") {
  return items.reduce((total, item) => total + Number(item[key] || 0), 0);
}

function sameMonth(item, dateKey = "date", month = filters.month, year = filters.year) {
  const [itemYear, itemMonth] = String(item?.[dateKey] || "").split("-").map(Number);
  return itemMonth === Number(month) && itemYear === Number(year);
}

function monthLabel(month, year) {
  return new Date(year, month - 1, 1).toLocaleDateString("sl-SI", { month: "long", year: "numeric" });
}

// "v novembru 2026": the month as it reads after "v".
const MONTHS_LOCATIVE = ["januarju", "februarju", "marcu", "aprilu", "maju", "juniju", "juliju", "avgustu", "septembru", "oktobru", "novembru", "decembru"];

function monthLabelIn(month, year) {
  return `${MONTHS_LOCATIVE[Number(month) - 1] || ""} ${year}`;
}

// Shared expenses: when you pay for a group and friends pay you back, the money that comes back is not
// income and the part you paid for others is not your spending. Account balances stay untouched (the
// money really moved); only reporting nets the reimbursement against the expense it covers.
const REIMBURSEMENT_CATEGORY = "vračilo deljenega stroška";
const REIMBURSEMENT_IGNORED_EXPENSE_CATEGORIES = new Set(["interni transfer", "za pregled", "investicije"]);
const SHARED_EXPENSE_CATEGORIES = new Set(["restavracije/kava", "potovanja", "prosti čas", "hrana", "darila", "šport", "gorivo", "plačano za druge"]);

// Money you paid on someone else's behalf (e.g. #withPAY): it leaves the account but is not your
// spending. It stays in the ledger and balances, and is left out of every analysis, together with
// the paybacks linked to it.
const PAID_FOR_OTHERS = "plačano za druge";
const NOT_MY_EXPENSE_CATEGORIES = new Set([PAID_FOR_OTHERS]);

function isNotMyExpense(expense) {
  return NOT_MY_EXPENSE_CATEGORIES.has(expense?.category);
}

const REIMBURSEMENT_DAYS_BEFORE = 60;
const REIMBURSEMENT_DAYS_AFTER = 60;

function isReimbursementIncome(income) {
  return income?.category === REIMBURSEMENT_CATEGORY;
}

function roundCents(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

// How much of each expense is covered by reimbursements, plus "offset" rows (negative amounts) for
// reimbursements that are not tied to an existing expense or exceed the expense they point to.
function reimbursementAllocations(excludeIncomeId = "") {
  const expensesById = new Map((state.expenses || []).map((expense) => [expense.id, expense]));
  const byExpense = new Map();
  const offsets = [];
  for (const income of state.incomes || []) {
    if (!isReimbursementIncome(income) || income.id === excludeIncomeId) continue;
    const amount = Math.abs(Number(income.amount || 0));
    if (!amount) continue;
    const expense = income.reimbursedExpenseId ? expensesById.get(income.reimbursedExpenseId) : null;
    let rest = amount;
    if (expense) {
      const already = byExpense.get(expense.id) || 0;
      const applied = Math.min(rest, Math.max(0, Math.abs(Number(expense.amount || 0)) - already));
      if (applied > 0) byExpense.set(expense.id, roundCents(already + applied));
      rest = roundCents(rest - applied);
    }
    if (rest > 0.004) {
      const category = expense?.category || income.reimbursementCategory || "drugo";
      offsets.push({
        id: `vracilo:${income.id}`,
        date: expense?.date || income.date,
        name: `Vračilo: ${income.name || "deljen strošek"}`,
        amount: -rest,
        category,
        categoryGroup: expense?.categoryGroup || categoryGroupFor(category),
        kind: expense?.kind || "variabilen",
        account: expense?.account || income.account || "",
        balanceAccountId: expense?.balanceAccountId || income.balanceAccountId || "",
        reimbursementOffset: true,
        reimbursementIncomeId: income.id,
      });
    }
  }
  return { byExpense, offsets };
}

function reimbursedAmount(expenseId, allocations = reimbursementAllocations()) {
  return allocations.byExpense.get(expenseId) || 0;
}

function netExpenseAmount(expense, allocations = reimbursementAllocations()) {
  return Math.max(0, roundCents(Math.abs(Number(expense.amount || 0)) - reimbursedAmount(expense.id, allocations)));
}

// Expenses as they count for analytics: each reduced by what friends paid back, plus offset rows.
function reportingExpenses(month, year, allocations = reimbursementAllocations()) {
  const rows = (state.expenses || [])
    .filter((item) => sameMonth(item, "date", month, year) && !isNotMyExpense(item))
    .map((expense) => {
      const reimbursed = reimbursedAmount(expense.id, allocations);
      return reimbursed ? { ...expense, amount: netExpenseAmount(expense, allocations), grossAmount: expense.amount, reimbursedAmount: reimbursed } : expense;
    });
  return [...rows, ...allocations.offsets.filter((item) => sameMonth(item, "date", month, year) && !isNotMyExpense(item))];
}

// Money paid back for what the user paid for others is not income, as that payment is not an expense.
function reportingIncomes(month, year) {
  return (state.incomes || []).filter((item) => sameMonth(item, "date", month, year) && !isReimbursementIncome(item) && !isNotMyExpense(item));
}

// The month a reimbursement changes in analytics: the covered expense's month, else its own.
function reimbursementReportingDates(income) {
  if (!isReimbursementIncome(income)) return [];
  const expense = income.reimbursedExpenseId ? (state.expenses || []).find((item) => item.id === income.reimbursedExpenseId) : null;
  return [income.date, expense?.date].filter(Boolean);
}

function closedPeriodsForDates(dates) {
  const keys = (dates || []).map(periodFromDate).filter(Boolean).map((period) => period.key).sort();
  if (!keys.length) return [];
  return (state.monthClosures || [])
    .map((closure) => periodFromDate(`${closure.year}-${pad(Number(closure.month))}-01`))
    .filter((period) => period && period.key >= keys[0])
    .sort((a, b) => a.key.localeCompare(b.key))
    .filter((period, index, list) => index === 0 || list[index - 1].key !== period.key);
}

// Expenses a reimbursement most likely belongs to, best first. A friend usually pays back an equal
// share of a bill paid in the weeks before, so a bill that is a multiple of the amount ranks high.
function reimbursementCandidates(income, limit = 25, extraExpenses = []) {
  const date = income?.date || iso(currentYear, currentMonth, now.getDate());
  const amount = Math.abs(Number(income?.amount || 0));
  const from = shiftIsoDate(date, -REIMBURSEMENT_DAYS_BEFORE);
  const to = shiftIsoDate(date, REIMBURSEMENT_DAYS_AFTER);
  const allocations = reimbursementAllocations(income?.id || "");
  const payer = payerName(income);
  const usual = payerUsualCategories(payer, income?.id || "");
  return [...(state.expenses || []), ...extraExpenses]
    .filter((expense) =>
      expense.date >= from
      && expense.date <= to
      && Math.abs(Number(expense.amount || 0)) > 0
      && !REIMBURSEMENT_IGNORED_EXPENSE_CATEGORIES.has(expense.category)
    )
    .map((expense) => {
      const total = Math.abs(Number(expense.amount || 0));
      const already = reimbursedAmount(expense.id, allocations);
      const remaining = roundCents(total - already);
      let score = 0;
      if (amount > 0) {
        score += remaining >= amount - 0.01 ? 50 : -40;
        const ratio = total / amount;
        if (ratio >= 1.5 && ratio <= 20 && Math.abs(ratio - Math.round(ratio)) <= 0.08) score += 25;
      }
      if (already > 0 && remaining > 0) score += 15;
      if (SHARED_EXPENSE_CATEGORIES.has(expense.category)) score += 10;
      if (usual.has(expense.category)) score += 12;
      if (billExpectsPayer(expense, payer, allocations)) score += sharedPeopleNames(expense).length ? 25 : 12;
      score -= Math.abs(daysBetween(expense.date, date)) * 0.6;
      if (expense.date > date) score -= 10;
      return { expense, remaining, score };
    })
    .sort((a, b) => b.score - a.score || b.expense.date.localeCompare(a.expense.date))
    .slice(0, limit);
}

// Links a reimbursement to its most likely expense unless the link was already decided.
function linkReimbursement(income) {
  if (!isReimbursementIncome(income)) return income;
  if (income.reimbursedExpenseId !== undefined && income.reimbursedExpenseId !== "auto") return income;
  const best = reimbursementCandidates(income, 1)[0];
  const linked = best && best.score >= 20 ? best.expense : null;
  return {
    ...income,
    reimbursedExpenseId: linked?.id || "",
    reimbursementCategory: linked?.category || income.reimbursementCategory || "drugo",
    reimbursementAuto: true,
  };
}

function linkReimbursementById(id) {
  const income = (state.incomes || []).find((item) => item.id === id);
  if (!income) return null;
  const linked = linkReimbursement(income);
  if (linked !== income) replaceRecordById("incomes", id, linked);
  return linked;
}

// Incomes that look like a friend paying back (person transfers) but still count as income.
function possibleReimbursementIncomes() {
  return (state.incomes || [])
    .filter((income) =>
      !isReimbursementIncome(income)
      && !income.notReimbursement
      && ["prihodki", "drugo"].includes(income.category)
      && isPersonTransferText(income.originalDescription || income.name || "", "transfer")
    )
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function monthlyData(month = filters.month, year = filters.year) {
  const incomes = reportingIncomes(month, year);
  const expenses = reportingExpenses(month, year);
  const investments = state.investments.filter((item) => sameMonth(item, "date", month, year));
  const selectedSnapshot = snapshotForMonth(month, year);
  const isCurrent = Number(month) === currentMonth && Number(year) === currentYear;
  const breakdown = netWorthBreakdown();
  const snapshotAssets = Number(selectedSnapshot?.assets || 0);
  const snapshotLiabilities = Number(selectedSnapshot?.liabilities || 0);
  const snapshotNetWorth = selectedSnapshot ? Number(selectedSnapshot.netWorth || snapshotAssets - snapshotLiabilities) : null;
  const openLiabilities = !isCurrent && selectedSnapshot ? snapshotLiabilities : breakdown.liabilityTotal;
  const assets = !isCurrent && selectedSnapshot ? snapshotAssets : breakdown.assetTotal;
  const netWorth = !isCurrent && selectedSnapshot ? snapshotNetWorth : assets - openLiabilities;
  const comparisonValue = isCurrent ? netWorth : selectedSnapshot ? Number(selectedSnapshot.netWorth || 0) : null;
  const previous = comparisonValue !== null ? latestSnapshotBefore(month, year) : null;
  const incomeTotal = sum(incomes);
  const expenseTotal = sum(expenses);
  const saved = incomeTotal - expenseTotal;
  const reimbursedTotal = roundCents(expenses.reduce((total, item) => total + Number(item.reimbursedAmount || 0) - (item.reimbursementOffset ? Number(item.amount || 0) : 0), 0));
  return {
    incomes,
    expenses,
    reimbursedTotal,
    investments,
    incomeTotal,
    expenseTotal,
    saved,
    invested: sum(investments, "addedThisMonth"),
    savingsRate: incomeTotal ? (saved / incomeTotal) * 100 : 0,
    assets,
    liabilities: openLiabilities,
    accountAssets: breakdown.accountTotal,
    investmentAssets: breakdown.investmentTotal,
    countedAccounts: breakdown.accounts,
    countedInvestments: breakdown.investments,
    countedLiabilities: breakdown.liabilities,
    netWorth,
    netWorthSource: !isCurrent && selectedSnapshot ? "snapshot" : "trenutno stanje",
    netWorthSnapshot: selectedSnapshot,
    netWorthChange: previous ? comparisonValue - Number(previous.netWorth || 0) : null,
  };
}

function netWorthBreakdown() {
  const accounts = dedupeFinancialItems(state.accounts || [], canonicalAssetKey);
  const liabilities = dedupeFinancialItems(
    (state.liabilities || []).filter((item) => item.status !== "plačano" && item.status !== "preklicano"),
    canonicalDebtKey,
  );
  const hasSetupIbkr = accounts.some((item) => item.setupKey === "ibkr");
  const hasSetupCrypto = accounts.some((item) => item.setupKey === "crypto");
  const securities = (state.investments || []).filter((item) => normalizeText(item.type) !== "crypto");
  const crypto = (state.investments || []).filter((item) => normalizeText(item.type) === "crypto");
  const securitiesTotal = sum(securities, "currentValue");
  const cryptoTotal = sum(crypto, "currentValue");
  const countedInvestments = (state.investments || []).filter((item) => {
    if (hasSetupCrypto && normalizeText(item.type) === "crypto") return false;
    if (hasSetupIbkr && normalizeText(item.type) !== "crypto") return false;
    return true;
  });
  const countedAccounts = accounts.filter((item) => {
    const key = canonicalAssetKey(item);
    if (item.setupKey) return true;
    if (key === "ibkr" && securitiesTotal > 0 && Math.abs(Number(item.balance || 0) - securitiesTotal) < 0.02) return false;
    if (key === "crypto" && cryptoTotal > 0 && Math.abs(Number(item.balance || 0) - cryptoTotal) < 0.02) return false;
    return true;
  });
  return {
    accounts: countedAccounts,
    investments: countedInvestments,
    liabilities,
    accountTotal: sum(countedAccounts, "balance"),
    investmentTotal: sum(countedInvestments, "currentValue"),
    liabilityTotal: sum(liabilities),
    assetTotal: sum(countedAccounts, "balance") + sum(countedInvestments, "currentValue"),
  };
}

function latestSnapshotBefore(month, year) {
  const target = year * 12 + month;
  return [...state.snapshots]
    .filter((item) => Number(item.year) * 12 + Number(item.month) < target)
    .sort((a, b) => Number(b.year) * 12 + Number(b.month) - (Number(a.year) * 12 + Number(a.month)))[0];
}

function historicalEntryAsOf(history, cutoffDate) {
  if (!Array.isArray(history) || !history.length) return undefined;
  const applicable = history.filter((entry) => entry.date <= cutoffDate);
  if (!applicable.length) return null; // history exists but starts after cutoff - didn't exist yet
  return applicable.reduce((latest, entry) => (entry.date >= latest.date ? entry : latest));
}

function reconstructLiabilitiesAsOf(cutoffDate) {
  return (state.liabilities || [])
    .map((item) => {
      const entry = historicalEntryAsOf(item.history, cutoffDate);
      if (entry === undefined) return item; // no history tracked yet - fall back to current (legacy record)
      if (entry === null) return null; // didn't exist as of cutoff
      return { ...item, amount: entry.amount, status: entry.status };
    })
    .filter(Boolean);
}

function reconstructInvestmentsAsOf(cutoffDate) {
  return (state.investments || [])
    .map((item) => {
      const entry = historicalEntryAsOf(item.history, cutoffDate);
      if (entry === undefined) return item;
      if (entry === null) return null;
      return { ...item, currentValue: entry.currentValue };
    })
    .filter(Boolean);
}

// laterIds: records of the cutoff day that came after the moment being reconstructed.
function reconstructAccountsAsOf(cutoffDate, laterIds = new Set()) {
  const original = state.accounts;
  state.accounts = structuredClone(original || []);
  const after = (item) => item.date > cutoffDate || (item.date === cutoffDate && laterIds.has(item.id));
  try {
    (state.expenses || []).filter(after).forEach(restoreExpenseBalance);
    (state.incomes || []).filter(after).forEach(restoreIncomeBalance);
    (state.transactions || []).filter((item) => item.transferManaged && item.date > cutoffDate).forEach(restoreTransferBalance);
    (state.transactions || []).filter((item) => item.balanceAdjustment && item.date > cutoffDate).forEach(restoreBalanceAdjustment);
    return state.accounts;
  } finally {
    state.accounts = original;
  }
}

function reconstructNetWorthAsOf(month, year) {
  const maxDay = new Date(Number(year), Number(month), 0).getDate();
  const cutoff = iso(Number(year), Number(month), maxDay);
  const reconstructedAccounts = reconstructAccountsAsOf(cutoff);
  const reconstructedLiabilities = reconstructLiabilitiesAsOf(cutoff);
  const reconstructedInvestments = reconstructInvestmentsAsOf(cutoff);
  const originalAccounts = state.accounts;
  const originalLiabilities = state.liabilities;
  const originalInvestments = state.investments;
  state.accounts = reconstructedAccounts;
  state.liabilities = reconstructedLiabilities;
  state.investments = reconstructedInvestments;
  const breakdown = netWorthBreakdown();
  state.accounts = originalAccounts;
  state.liabilities = originalLiabilities;
  state.investments = originalInvestments;
  return { assets: breakdown.assetTotal, liabilities: breakdown.liabilityTotal, netWorth: breakdown.assetTotal - breakdown.liabilityTotal, cutoff };
}

function snapshotForMonth(month, year) {
  return (state.snapshots || []).find((item) =>
    Number(item.month) === Number(month) && Number(item.year) === Number(year)
  ) || null;
}

function emptyState(settings = {}) {
  return {
    meta: { updatedAt: "", revision: 0, schemaVersion: DATA_SCHEMA_VERSION, appVersion: APP_VERSION },
    settings: { ...seedData.settings, setupCompleted: false, ...settings },
    incomes: [],
    expenses: [],
    transactions: [],
    accounts: [],
    investments: [],
    liabilities: [],
    taxes: [],
    goals: [],
    snapshots: [],
    monthlyNotes: [],
    importHistory: [],
    categoryRules: [],
    budgets: [],
    recurringTransactions: [],
    monthClosures: [],
    analysisTargets: [],
  };
}

function importedState(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Neveljaven JSON");
  assertCompatibleRemoteState(data);
  const next = { ...emptyState(), ...data };
  next.meta = {
    updatedAt: "",
    revision: 0,
    ...(data.meta && typeof data.meta === "object" ? data.meta : {}),
    schemaVersion: DATA_SCHEMA_VERSION,
    appVersion: APP_VERSION,
  };
  const collections = ["incomes", "expenses", "transactions", "accounts", "investments", "liabilities", "taxes", "goals", "snapshots", "monthlyNotes", "importHistory", "categoryRules", "budgets", "recurringTransactions", "monthClosures", "analysisTargets"];
  for (const key of collections) {
    if (!Array.isArray(next[key])) next[key] = [];
  }
  next.settings = { ...seedData.settings, ...(data.settings || {}) };
  normalizeStateDateFields(next);
  cleanupInvalidEmptyEntries(next);
  cleanupLegacySeedData(next);
  ensureUniqueRecordIds(next);
  next.accounts = dedupeFinancialItems(next.accounts, canonicalAssetKey);
  next.liabilities = dedupeFinancialItems(next.liabilities, canonicalDebtKey);
  next.transactions = migrateTransactions(next);
  reconcileLedgerLinks(next);
  if (next.settings.setupCompleted === undefined) {
    next.settings.setupCompleted = Boolean(next.accounts.length || next.liabilities.length || next.snapshots.length);
  }
  return next;
}

function normalizeDateValue(value) {
  if (!value) return "";
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw.slice(0, 10);
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

function normalizeStateDateFields(data) {
  for (const [collection, definitions] of Object.entries(fields)) {
    if (!Array.isArray(data[collection])) continue;
    const dateKeys = definitions.filter(([, type]) => type === "date").map(([name]) => name);
    if (!dateKeys.length) continue;
    data[collection] = data[collection].map((item) => {
      const normalized = { ...item };
      for (const key of dateKeys) {
        if (normalized[key]) normalized[key] = normalizeDateValue(normalized[key]);
      }
      return normalized;
    });
  }
}

function upcomingLiabilities() {
  const today = new Date();
  const limit = new Date();
  limit.setDate(today.getDate() + 30);
  return state.liabilities
    .filter((item) => item.status !== "plačano" && item.status !== "preklicano")
    .filter((item) => new Date(item.dueDate) >= today && new Date(item.dueDate) <= limit)
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
}

function setActive(id) {
  active = id;
  addMenuOpen = false;
  rowMenuOpen = "";
  render();
}

function activeNavParent(id = active) {
  if (isSimpleMode()) {
    if (["transactions", "incomes", "expenses", "imports"].includes(id)) return "transactions";
    if (["settings", "setup"].includes(id)) return "settings";
    if (["overview", "goals", "monthly", "analytics", "reviews"].includes(id)) return "overview";
    return "dashboard";
  }
  if (["transactions", "incomes", "expenses"].includes(id)) return "transactions";
  if (["wealth", "accounts", "investments", "networth"].includes(id)) return "wealth";
  if (["liabilities", "taxes"].includes(id)) return "liabilities";
  if (["goals", "monthly", "analytics"].includes(id)) return "reviews";
  if (["settings", "setup"].includes(id)) return "settings";
  if (id === "imports") return "transactions";
  return id;
}

function sectionTabs(items) {
  return `<div class="section-tabs">${items.map(([id, label]) =>
    `<button class="${active === id || (id === "wealth" && active === "accounts") ? "active" : ""}" data-nav="${id === "wealth" ? "accounts" : id}">${label}</button>`
  ).join("")}</div>`;
}

function openModal(collection, title, item = null) {
  modal = { collection, title, item: item ? { ...item } : null };
  rowMenuOpen = "";
  addMenuOpen = false;
  render();
}

function openDeleteProfileModal(profileId) {
  if (currentProfile?.role !== "admin" || profileId === currentProfile.id) return;
  const profile = profiles.find((item) => item.id === profileId);
  if (!profile) return;
  modal = { collection: "deleteProfile", title: "Izbris profila", item: { profileId, profileName: profile.name } };
  rowMenuOpen = "";
  render();
}

function closeModal() {
  modal = null;
  render();
}

function upsert(collection, values) {
  const clean = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, numericField(key) ? Number(value || 0) : value]));
  const editingId = modal?.collection === collection ? modal.item?.id : "";
  if (editingId) clean.id = editingId;
  if (clean.category && !clean.categoryGroup) clean.categoryGroup = categoryGroupFor(clean.category);
  const original = clean.id ? (state[collection] || []).find((item) => item.id === clean.id) : null;
  if (["budgets", "analysisTargets"].includes(collection)) {
    const duplicate = (state[collection] || []).find((item) => item.id !== clean.id && item.category === clean.category);
    if (duplicate) {
      alert("Za to kategorijo vnos že obstaja. Uredi obstoječega.");
      return;
    }
  }
  if (collection === "transfers") {
    const originalTransfer = clean.id ? (state.transactions || []).find((item) => item.id === clean.id) : null;
    if (!upsertTransfer(clean)) return;
    refreshClosedMonthsAfterCorrection(
      affectedClosedPeriods(originalTransfer?.date, clean.date),
      `Popravek prenosa "${clean.description || "prenos"}"`
    );
    save();
    closeModal();
    return;
  }
  if (collection === "transactions") {
    const savedTransaction = upsertTransaction(clean);
    refreshClosedMonthsAfterCorrection(
      affectedClosedPeriods(original?.date, savedTransaction?.date),
      `Popravek datuma transakcije "${savedTransaction?.description || "transakcija"}"`
    );
    save();
    closeModal();
    return;
  }
  if (collection === "expenses") {
    const makeRecurring = clean.makeRecurring === "da";
    const recurringDay = Number(clean.recurringDay || String(clean.date || "").slice(8, 10) || 1);
    delete clean.makeRecurring;
    delete clean.recurringDay;
    const savedExpense = upsertExpense(clean, true);
    replaceOrInsertRecord("expenses", savedExpense);
    if (makeRecurring) upsertRecurringRuleFromExpense(savedExpense, recurringDay);
    refreshClosedMonthsAfterCorrection(
      affectedClosedPeriods(original?.date, savedExpense.date),
      `Popravek datuma stroška "${savedExpense.name || "strošek"}"`
    );
    focusFiltersOnExpense(savedExpense);
    save();
    closeModal();
    return;
  }
  if (collection === "incomes") {
    const originalDates = original ? [original.date, ...reimbursementReportingDates(original)] : [];
    const savedIncome = upsertIncome(clean, true);
    refreshClosedMonthsAfterCorrection(
      closedPeriodsForDates([...originalDates, savedIncome.date, ...reimbursementReportingDates(savedIncome)]),
      `Popravek datuma prihodka "${savedIncome.name || "prihodek"}"`
    );
    save();
    closeModal();
    return;
  }
  if (collection === "liabilities" || collection === "investments") {
    clean.history = nextHistoryEntries(collection, original, clean);
  }
  if (collection === "accounts" && original?.name && clean.name && original.name !== clean.name) {
    renameAccountReferences(original.name, clean.name);
  }
  if (clean.id) {
    replaceRecordById(collection, clean.id, { ...(original || {}), ...clean });
  } else {
    state[collection] = [{ ...clean, id: crypto.randomUUID() }, ...state[collection]];
  }
  save();
  closeModal();
}

function nextHistoryEntries(collection, original, clean, entryDate = iso(currentYear, currentMonth, now.getDate())) {
  const history = [...(original?.history || [])];
  if (collection === "liabilities") {
    const amount = Number(clean.amount || 0);
    const status = clean.status || "odprto";
    const last = history[history.length - 1];
    if (!last || Number(last.amount) !== amount || last.status !== status) {
      history.push({ date: entryDate, amount, status });
    }
    return history;
  }
  const currentValue = Number(clean.currentValue || 0);
  const last = history[history.length - 1];
  if (!last || Number(last.currentValue) !== currentValue) {
    history.push({ date: entryDate, currentValue });
  }
  return history;
}

function applyLiabilityReduction(expense) {
  if (!expense.linkedLiabilityId) return { linkedLiabilityId: "", liabilityImpact: 0 };
  const liability = (state.liabilities || []).find((item) => item.id === expense.linkedLiabilityId);
  if (!liability) return { linkedLiabilityId: "", liabilityImpact: 0 };
  // Only the part that actually reduced the debt is recorded, so deleting an overpayment restores the right amount.
  const impact = Math.min(Math.abs(Number(expense.amount || 0)), Math.max(0, Number(liability.amount || 0)));
  const nextAmount = Math.max(0, Number(liability.amount || 0) - impact);
  const nextStatus = nextAmount <= 0.004 ? "plačano" : liability.status;
  const updated = {
    ...liability,
    amount: nextAmount,
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  };
  updated.history = nextHistoryEntries("liabilities", liability, updated, expense.date);
  replaceRecordById("liabilities", liability.id, updated);
  return { linkedLiabilityId: liability.id, liabilityImpact: impact };
}

function restoreLiabilityReduction(expense) {
  const impact = Number(expense?.liabilityImpact || 0);
  if (!expense?.linkedLiabilityId || impact <= 0) return;
  const liability = (state.liabilities || []).find((item) => item.id === expense.linkedLiabilityId);
  if (!liability) return;
  const restoredAmount = Number(liability.amount || 0) + impact;
  const restoredStatus = restoredAmount > 0.004 && liability.status === "plačano" ? "odprto" : liability.status;
  const updated = {
    ...liability,
    amount: restoredAmount,
    status: restoredStatus,
    updatedAt: new Date().toISOString(),
  };
  updated.history = nextHistoryEntries("liabilities", liability, updated, expense.date);
  replaceRecordById("liabilities", liability.id, updated);
}

function replaceRecordById(collection, id, replacement) {
  const index = (state[collection] || []).findIndex((item) => item.id === id);
  if (index < 0) return false;
  state[collection] = [...state[collection]];
  state[collection][index] = replacement;
  return true;
}

function replaceOrInsertRecord(collection, record) {
  if (!replaceRecordById(collection, record.id, record)) {
    state[collection] = [record, ...(state[collection] || [])];
  }
  return record;
}

function removeRecordById(collection, id) {
  const index = (state[collection] || []).findIndex((item) => item.id === id);
  if (index < 0) return null;
  const rows = [...state[collection]];
  const [removed] = rows.splice(index, 1);
  state[collection] = rows;
  return removed;
}

function accountKeyFromReference(reference) {
  const value = normalizeText(reference);
  if (!value) return "";
  if (value.includes("revolut")) return "revolut";
  if (value === "banka" || value.includes("glavni") || value.includes("bancni")) return "banka";
  if (value.includes("gotovina")) return "gotovina";
  if (value.includes("varceval")) return "varcevalni";
  if (value.includes("ibkr")) return "ibkr";
  if (value.includes("crypto") || value.includes("kripto")) return "crypto";
  return "";
}

function isSpendableAccount(account) {
  const key = canonicalAssetKey(account);
  const type = normalizeText(account.type);
  return !["avto", "vespa", "jadrnica", "nepremicnine"].includes(key)
    && !type.includes("vozilo")
    && !type.includes("nepremic");
}

function isPrimaryPaymentAccount(account) {
  const key = canonicalAssetKey(account);
  return key === "banka" || key === "revolut";
}

function isPrimaryPaymentAccountReference(reference) {
  const account = findExpenseAccount(reference);
  return Boolean(account && isPrimaryPaymentAccount(account));
}

// Entries name their account; a renamed account takes its entries along.
function renameAccountReferences(oldName, newName) {
  const old = normalizeText(oldName);
  const rename = (item, keys) => {
    const changed = keys.filter((key) => normalizeText(item[key]) === old);
    return changed.length ? { ...item, ...Object.fromEntries(changed.map((key) => [key, newName])) } : item;
  };
  state.expenses = (state.expenses || []).map((item) => rename(item, ["account"]));
  state.incomes = (state.incomes || []).map((item) => rename(item, ["account", "source"]));
  state.transactions = (state.transactions || []).map((item) => rename(item, ["account"]));
  state.recurringTransactions = (state.recurringTransactions || []).map((item) => rename(item, ["account"]));
}

function findExpenseAccount(reference) {
  const normalized = normalizeText(reference);
  if (!normalized) return null;
  const exact = (state.accounts || []).find((item) =>
    normalizeText(item.name) === normalized || normalizeText(item.type) === normalized
  );
  if (exact) return exact;
  const key = accountKeyFromReference(reference);
  return key ? (state.accounts || []).find((item) => canonicalAssetKey(item) === key) || null : null;
}

function accountByCanonicalKey(key) {
  return (state.accounts || []).find((account) => canonicalAssetKey(account) === key) || null;
}

function restoreExpenseBalance(expense) {
  const impact = Number(expense?.balanceImpact || 0);
  const savingsImpact = Number(expense?.roundUpSavingsImpact || 0);
  state.accounts = (state.accounts || []).map((account) => {
    if (expense?.balanceAccountId && impact > 0 && account.id === expense.balanceAccountId) {
      return { ...account, balance: Number(account.balance || 0) + impact };
    }
    if (expense?.roundUpSavingsAccountId && savingsImpact > 0 && account.id === expense.roundUpSavingsAccountId) {
      return { ...account, balance: Number(account.balance || 0) - savingsImpact };
    }
    return account;
  });
}

function applyExpenseBalance(expense) {
  const account = findExpenseAccount(expense.account);
  const amount = Math.abs(Number(expense.amount || 0));
  const roundUp = bankExpenseRoundUp(amount, account);
  const impact = roundUp.roundedAmount || amount;
  if (!account || impact <= 0) {
    return clearExpenseBalanceMeta(expense);
  }
  state.accounts = state.accounts.map((item) =>
    item.id === account.id
      ? { ...item, balance: Number(item.balance || 0) - impact }
      : roundUp.savingsAccount && item.id === roundUp.savingsAccount.id
        ? { ...item, balance: Number(item.balance || 0) + roundUp.savingsImpact }
      : item
  );
  return {
    ...expense,
    balanceAccountId: account.id,
    balanceImpact: impact,
    roundUpSavingsAccountId: roundUp.savingsAccount?.id || "",
    roundUpSavingsImpact: roundUp.savingsImpact,
    roundUpBaseAmount: amount,
    roundUpRoundedAmount: roundUp.roundedAmount || amount,
  };
}

function clearExpenseBalanceMeta(expense) {
  return {
    ...expense,
    balanceAccountId: "",
    balanceImpact: 0,
    roundUpSavingsAccountId: "",
    roundUpSavingsImpact: 0,
    roundUpBaseAmount: 0,
    roundUpRoundedAmount: 0,
  };
}

function bankExpenseRoundUp(amount, account) {
  if (!state.settings.roundUpBankExpenses || !account || canonicalAssetKey(account) !== "banka") {
    return { roundedAmount: amount, savingsImpact: 0, savingsAccount: null };
  }
  const savingsAccount = roundUpSavingsAccount();
  if (!savingsAccount || savingsAccount.id === account.id) {
    return { roundedAmount: amount, savingsImpact: 0, savingsAccount: null };
  }
  const cents = Math.round(amount * 100);
  const roundedCents = Math.ceil(cents / 100) * 100;
  const savingsImpact = Math.max(0, (roundedCents - cents) / 100);
  return {
    roundedAmount: roundedCents / 100,
    savingsImpact,
    savingsAccount: savingsImpact > 0 ? savingsAccount : null,
  };
}

function roundUpSavingsAccount() {
  const configuredId = state.settings.roundUpSavingsAccountId;
  return (state.accounts || []).find((account) => account.id === configuredId)
    || (state.accounts || []).find((account) => canonicalAssetKey(account) === "varcevalni")
    || null;
}

function restoreIncomeBalance(income) {
  const impact = Number(income?.balanceImpact || 0);
  if (!income?.balanceAccountId || impact <= 0) return;
  state.accounts = (state.accounts || []).map((account) =>
    account.id === income.balanceAccountId
      ? { ...account, balance: Number(account.balance || 0) - impact }
      : account
  );
}

function relinkOrphanedAccountReferences() {
  const validIds = new Set((state.accounts || []).map((account) => account.id));
  let relinked = 0;
  let unmatched = 0;

  state.expenses = (state.expenses || []).map((expense) => {
    let row = expense;
    if (row.balanceAccountId && !validIds.has(row.balanceAccountId)) {
      const account = findExpenseAccount(row.account);
      if (account) {
        row = { ...row, balanceAccountId: account.id };
        relinked += 1;
      } else {
        unmatched += 1;
      }
    }
    if (row.roundUpSavingsAccountId && !validIds.has(row.roundUpSavingsAccountId)) {
      const savings = roundUpSavingsAccount();
      if (savings) {
        row = { ...row, roundUpSavingsAccountId: savings.id };
        relinked += 1;
      } else {
        unmatched += 1;
      }
    }
    return row;
  });

  state.incomes = (state.incomes || []).map((income) => {
    if (!income.balanceAccountId || validIds.has(income.balanceAccountId)) return income;
    const account = findExpenseAccount(income.account);
    if (account) {
      relinked += 1;
      return { ...income, balanceAccountId: account.id };
    }
    unmatched += 1;
    return income;
  });

  state.transactions = (state.transactions || []).map((tx) => {
    if (!tx.transferManaged) return tx;
    let row = tx;
    const [fromName, toName] = String(tx.account || "").split(/→|->/).map((part) => part.trim());
    if (row.fromAccountId && !validIds.has(row.fromAccountId)) {
      const account = findExpenseAccount(fromName);
      if (account) {
        row = { ...row, fromAccountId: account.id };
        relinked += 1;
      } else {
        unmatched += 1;
      }
    }
    if (row.toAccountId && !validIds.has(row.toAccountId)) {
      const account = findExpenseAccount(toName);
      if (account) {
        row = { ...row, toAccountId: account.id };
        relinked += 1;
      } else {
        unmatched += 1;
      }
    }
    return row;
  });

  return { relinked, unmatched };
}

function repairMissingIncomeBalances() {
  const affected = (state.incomes || []).filter(
    (income) => Math.abs(Number(income.amount || 0)) > 0 && !income.balanceAccountId
  );
  if (!affected.length) return { fixed: 0, totalAmount: 0, unmatched: 0, refreshedMonths: 0 };
  createBackup("pred popravilom manjkajočih stanj prihodkov", state);
  let fixed = 0;
  let totalAmount = 0;
  let unmatched = 0;
  const touchedDates = [];
  // Links only: live balances are typically set manually (Setup) after these incomes and already include them.
  for (const income of affected) {
    const account = findExpenseAccount(income.account || income.source);
    if (!account) {
      unmatched += 1;
      continue;
    }
    const updated = { ...income, balanceAccountId: account.id, balanceImpact: Math.abs(Number(income.amount || 0)) };
    replaceRecordById("incomes", income.id, updated);
    fixed += 1;
    totalAmount += Number(updated.balanceImpact || 0);
    touchedDates.push(updated.date);
  }
  const periods = closedPeriodsForDates(touchedDates);
  if (periods.length) {
    periods.forEach((period) => rebuildMonthClosure(period.month, period.year, "Popravilo manjkajočih stanj prihodkov"));
  }
  save();
  render();
  return { fixed, totalAmount, unmatched, refreshedMonths: periods.length };
}

function applyIncomeBalance(income, previousAccountId = "") {
  const account = findExpenseAccount(income.account) || (state.accounts || []).find((item) => previousAccountId && item.id === previousAccountId) || null;
  const impact = Math.abs(Number(income.amount || 0));
  if (!account || impact <= 0) {
    return { ...income, balanceAccountId: "", balanceImpact: 0 };
  }
  state.accounts = state.accounts.map((item) =>
    item.id === account.id
      ? { ...item, balance: Number(item.balance || 0) + impact }
      : item
  );
  return { ...income, balanceAccountId: account.id, balanceImpact: impact };
}

function syncExpenseTransaction(expense) {
  const existing = (state.transactions || []).find((item) =>
    item.id === expense.linkedTransactionId || item.linkedExpenseId === expense.id
  );
  if (!isPrimaryPaymentAccountReference(expense.account)) {
    if (existing) removeRecordById("transactions", existing.id);
    return { ...expense, linkedTransactionId: "" };
  }
  const transaction = {
    ...(existing || {}),
    id: existing?.id || crypto.randomUUID(),
    date: expense.date,
    description: expense.name,
    amount: -Math.abs(Number(expense.amount || 0)),
    currency: expense.currency || "EUR",
    category: expense.category,
    subcategory: expense.subcategory || "",
    account: expense.account || "",
    type: "strošek",
    status: "pripravljeno",
    source: expense.importSource || "ročno",
    confidence: expense.importConfidence || "manual",
    linkedExpenseId: expense.id,
    note: expense.note || "",
  };
  if (existing) {
    replaceRecordById("transactions", transaction.id, transaction);
  } else {
    state.transactions = [transaction, ...(state.transactions || [])];
  }
  return { ...expense, linkedTransactionId: transaction.id };
}

function syncIncomeTransaction(income) {
  const existing = (state.transactions || []).find((item) =>
    item.id === income.linkedTransactionId || item.linkedIncomeId === income.id
  );
  if (!isPrimaryPaymentAccountReference(income.account || income.source)) {
    if (existing) removeRecordById("transactions", existing.id);
    const linkedIncome = { ...income, linkedTransactionId: "" };
    replaceRecordById("incomes", linkedIncome.id, linkedIncome);
    return linkedIncome;
  }
  const transaction = {
    ...(existing || {}),
    id: existing?.id || crypto.randomUUID(),
    date: income.date,
    description: income.name,
    amount: Math.abs(Number(income.amount || 0)),
    currency: income.currency || "EUR",
    category: income.category,
    subcategory: income.subcategory || "",
    account: income.account || income.source || "",
    type: "prihodek",
    status: "pripravljeno",
    source: income.importSource || existing?.source || "ročno",
    confidence: income.importConfidence || "manual",
    linkedIncomeId: income.id,
    note: income.note || "",
  };
  replaceOrInsertRecord("transactions", transaction);
  const linkedIncome = { ...income, linkedTransactionId: transaction.id };
  replaceRecordById("incomes", linkedIncome.id, linkedIncome);
  return linkedIncome;
}

function focusFiltersOnExpense(expense) {
  const [year, month] = String(expense.date || "").split("-").map(Number);
  if (year && month) {
    filters.year = year;
    filters.month = month;
  }
  filters.category = "";
  filters.account = "";
}

function warnIfBalanceNotApplied(entry) {
  if (entry.account && !entry.balanceAccountId) {
    alert(`Opozorilo: vnos "${entry.name || entry.account}" ni bil pripisan nobenemu računu, ker račun "${entry.account}" ne obstaja. Stanje računa se ni spremenilo - preveri izbiro računa.`);
  }
}

function upsertExpense(clean, syncTransaction = false, options = {}) {
  const existing = (state.expenses || []).find((item) => item.id === clean.id);
  if (existing) {
    restoreExpenseBalance(existing);
    restoreLiabilityReduction(existing);
  }
  let row = {
    ...(existing || {}),
    ...clean,
    id: clean.id || crypto.randomUUID(),
    date: clean.date || existing?.date || iso(currentYear, currentMonth, now.getDate()),
    amount: Math.abs(Number(clean.amount || 0)),
    balanceAccountId: "",
    balanceImpact: 0,
    linkedLiabilityId: clean.linkedLiabilityId || "",
    liabilityImpact: 0,
  };
  row = withCategoryGroup(row);

  // Commit the ledger row first so a later balance or transaction update
  // can never leave the account reduced without a recorded expense.
  if (existing) {
    replaceRecordById("expenses", row.id, row);
  } else {
    state.expenses = [row, ...state.expenses];
  }

  row = applyExpenseBalance(row);
  row = { ...row, ...applyLiabilityReduction(row) };
  replaceRecordById("expenses", row.id, row);

  if (syncTransaction) {
    row = syncExpenseTransaction(row);
    replaceRecordById("expenses", row.id, row);
  }
  if (row.category) state.settings.lastExpenseCategory = row.category;
  if (row.account) state.settings.lastExpenseAccount = row.account;
  if (!options.silent) warnIfBalanceNotApplied(row);
  return row;
}

function upsertIncome(clean, syncTransaction = false, options = {}) {
  const existing = (state.incomes || []).find((item) => item.id === clean.id);
  if (existing) restoreIncomeBalance(existing);
  let row = {
    ...(existing || {}),
    ...clean,
    id: clean.id || crypto.randomUUID(),
    date: clean.date || existing?.date || iso(currentYear, currentMonth, now.getDate()),
    amount: Math.abs(Number(clean.amount || 0)),
    incomeType: isRegresIncome(clean) ? "sezonski" : clean.incomeType || existing?.incomeType || "reden",
    balanceAccountId: "",
    balanceImpact: 0,
  };
  if (!isReimbursementIncome(row)) {
    delete row.reimbursedExpenseId;
    delete row.reimbursementCategory;
    delete row.reimbursementAuto;
  } else if (!options.deferReimbursementLink) {
    const explicitLink = "reimbursedExpenseId" in clean && clean.reimbursedExpenseId !== "auto";
    // An income that just became a reimbursement gets a fresh link; an empty value synced from
    // Google Sheets (every row gets every column there) is not a decision.
    if (!explicitLink && !isReimbursementIncome(existing)) row.reimbursedExpenseId = "auto";
    if (explicitLink) row.reimbursementAuto = false;
    row = linkReimbursement(row);
  }
  replaceOrInsertRecord("incomes", row);
  row = applyIncomeBalance(row, existing && (clean.account === undefined || clean.account === existing.account) ? existing.balanceAccountId : "");
  replaceRecordById("incomes", row.id, row);
  if (syncTransaction) {
    row = syncIncomeTransaction(row);
    replaceRecordById("incomes", row.id, row);
  }
  if (row.category) state.settings.lastIncomeCategory = row.category;
  if (row.account) state.settings.lastIncomeAccount = row.account;
  if (!options.silent) warnIfBalanceNotApplied(row);
  return row;
}

function upsertRecurringRuleFromExpense(expense, day) {
  const existing = (state.recurringTransactions || []).find((item) =>
    item.kind === "strošek"
    && normalizeText(item.name) === normalizeText(expense.name)
    && normalizeText(item.account) === normalizeText(expense.account)
  );
  const rule = {
    ...(existing || {}),
    id: existing?.id || crypto.randomUUID(),
    kind: "strošek",
    name: expense.name,
    amount: Math.abs(Number(expense.amount || 0)),
    category: expense.category || "drugo",
    account: expense.account || "",
    day: Math.max(1, Math.min(31, Number(day || 1))),
    active: "aktivno",
    note: expense.note || "Ustvarjeno ob vnosu stroška",
  };
  replaceOrInsertRecord("recurringTransactions", rule);
  return rule;
}

function deleteExpenseRecord(id, removeTransaction = false) {
  const expense = (state.expenses || []).find((item) => item.id === id);
  if (!expense) return;
  restoreExpenseBalance(expense);
  restoreLiabilityReduction(expense);
  removeRecordById("expenses", id);
  // Paybacks of this bill wait for a bill again; their money stays where it is.
  state.incomes = (state.incomes || []).map((income) => (income.reimbursedExpenseId === id
    ? { ...income, reimbursedExpenseId: "", reimbursementCategory: income.reimbursementCategory || expense.category || "drugo" }
    : income));
  if (removeTransaction) {
    const linked = (state.transactions || []).find((item) =>
      item.id === expense.linkedTransactionId || item.linkedExpenseId === id
    );
    if (linked) removeRecordById("transactions", linked.id);
  }
}

function deleteIncomeRecord(id, removeTransaction = false) {
  const income = (state.incomes || []).find((item) => item.id === id);
  if (!income) return;
  restoreIncomeBalance(income);
  removeRecordById("incomes", id);
  if (removeTransaction) {
    const linked = (state.transactions || []).find((item) =>
      item.id === income.linkedTransactionId || item.linkedIncomeId === id
    );
    if (linked) removeRecordById("transactions", linked.id);
  }
}

function restoreTransferBalance(transfer) {
  const amount = Math.abs(Number(transfer?.balanceImpact || transfer?.amount || 0));
  if (!transfer?.fromAccountId || !transfer?.toAccountId || amount <= 0) return;
  state.accounts = (state.accounts || []).map((account) => {
    if (account.id === transfer.fromAccountId) return { ...account, balance: Number(account.balance || 0) + amount };
    if (account.id === transfer.toAccountId) return { ...account, balance: Number(account.balance || 0) - amount };
    return account;
  });
}

function upsertTransfer(clean) {
  const existing = (state.transactions || []).find((item) => item.id === clean.id);
  const fromAccount = (state.accounts || []).find((account) => account.id === clean.fromAccountId && isSpendableAccount(account));
  const toAccount = (state.accounts || []).find((account) => account.id === clean.toAccountId && isSpendableAccount(account));
  const amount = Math.abs(Number(clean.amount || 0));
  if (!fromAccount || !toAccount) {
    alert("Izberi izvorni in ciljni račun.");
    return false;
  }
  if (fromAccount.id === toAccount.id) {
    alert("Izvorni in ciljni račun morata biti različna.");
    return false;
  }
  if (amount <= 0) {
    alert("Vnesi znesek prenosa, večji od 0.");
    return false;
  }
  if (existing?.transferManaged) restoreTransferBalance(existing);
  const transfer = {
    ...(existing || {}),
    ...clean,
    id: clean.id || crypto.randomUUID(),
    date: clean.date || iso(currentYear, currentMonth, now.getDate()),
    description: clean.description || `Prenos: ${fromAccount.name} → ${toAccount.name}`,
    amount,
    currency: "EUR",
    category: "interni transfer",
    type: "interni transfer",
    status: "interni transfer",
    account: `${fromAccount.name} → ${toAccount.name}`,
    source: "ročno",
    confidence: "manual",
    fromAccountId: fromAccount.id,
    toAccountId: toAccount.id,
    balanceImpact: amount,
    transferManaged: true,
    linkedIncomeId: "",
    linkedExpenseId: "",
  };
  replaceOrInsertRecord("transactions", transfer);
  state.accounts = state.accounts.map((account) => {
    if (account.id === fromAccount.id) return { ...account, balance: Number(account.balance || 0) - amount };
    if (account.id === toAccount.id) return { ...account, balance: Number(account.balance || 0) + amount };
    return account;
  });
  return true;
}

function upsertTransaction(clean) {
  const existing = (state.transactions || []).find((item) => item.id === clean.id);
  const tx = {
    ...(existing || {}),
    ...clean,
    amount: Number(clean.amount ?? existing?.amount ?? 0),
    confidence: clean.category && clean.category !== "za pregled" ? "manual" : existing?.confidence || "low",
    source: existing?.source || "ročno",
  };
  Object.assign(tx, withCategoryGroup(tx, { force: true }));
  // The Tip field decides the direction: an expense is money out, an income money in.
  if (tx.type === "strošek") tx.amount = -Math.abs(tx.amount);
  if (tx.type === "prihodek") tx.amount = Math.abs(tx.amount);
  const transferCategory = ["interni transfer", "transfer"].includes(normalizeText(tx.category));
  const categoryChanged = Boolean(existing) && "category" in clean && clean.category !== existing.category;
  const keptStatus = ["možen dvojnik", "nepopolno"].includes(clean.status ?? existing?.status) && !categoryChanged;
  tx.status = tx.category === "za pregled" || tx.type === "za pregled"
    ? "za pregled"
    : tx.type === "interni transfer" || transferCategory
      ? "interni transfer"
      : keptStatus
        ? (clean.status ?? existing?.status)
        : "pripravljeno";
  if (tx.status === "interni transfer") tx.type = "interni transfer";
  // A booked expense or income already moved money. A bare transfer row moves none, so turning it into
  // one would give the money back to the account; a transfer between own accounts is entered as Prenos.
  if (tx.status === "interni transfer" && (existing?.linkedExpenseId || existing?.linkedIncomeId)) {
    alert("Ta vnos je že knjižen kot strošek ali prihodek, zato ga ni mogoče spremeniti v interni prenos (stanje računa bi se vrnilo). Če gre za prenos med tvojimi računi, ga izbriši in vnesi kot Prenos z obema računoma.");
    return existing;
  }
  if (!existing && !tx.id) tx.id = crypto.randomUUID();
  if (existing) {
    replaceRecordById("transactions", tx.id, tx);
  } else {
    state.transactions = [tx, ...(state.transactions || [])];
  }
  syncTransactionToLedger(tx);
  return tx;
}

function syncTransactionToLedger(tx) {
  if (tx.status !== "pripravljeno" || !Number(tx.amount)) {
    removeLinkedLedger(tx);
    return;
  }
  if (Number(tx.amount) < 0) {
    const linkedExpense = (state.expenses || []).find((item) => item.id === tx.linkedExpenseId);
    const row = {
      id: tx.linkedExpenseId || crypto.randomUUID(),
      date: tx.date,
      name: tx.description,
      amount: Math.abs(Number(tx.amount || 0)),
      category: tx.category,
      categoryGroup: tx.categoryGroup || categoryGroupFor(tx.category),
      subcategory: tx.subcategory || "",
      account: tx.account || "",
      kind: linkedExpense?.kind || "variabilen",
      // A debt link remembered while the row was out of the ledger is used once, when the expense is made again.
      linkedLiabilityId: linkedExpense ? linkedExpense.linkedLiabilityId || "" : tx.linkedLiabilityId || "",
      note: tx.note || "Sinhronizirano iz transakcije",
      currency: tx.currency || "EUR",
      originalAmount: tx.amount,
      originalDescription: tx.description,
      importId: tx.importId,
      importSource: tx.source,
      importConfidence: tx.confidence,
    };
    const savedExpense = upsertExpense(row);
    tx.linkedExpenseId = savedExpense.id;
    tx.linkedLiabilityId = "";
    if (tx.linkedIncomeId) deleteIncomeRecord(tx.linkedIncomeId);
    tx.linkedIncomeId = "";
  } else if (Number(tx.amount) > 0) {
    const row = {
      id: tx.linkedIncomeId || crypto.randomUUID(),
      date: tx.date,
      name: tx.description,
      amount: Number(tx.amount || 0),
      category: tx.category,
      categoryGroup: tx.categoryGroup || categoryGroupFor(tx.category),
      source: tx.account || "",
      note: tx.note || "Sinhronizirano iz transakcije",
      currency: tx.currency || "EUR",
      account: tx.account || "",
      originalAmount: tx.amount,
      originalDescription: tx.description,
      importId: tx.importId,
      importSource: tx.source,
      importConfidence: tx.confidence,
    };
    const savedIncome = upsertIncome(row);
    tx.linkedIncomeId = savedIncome.id;
    if (tx.linkedExpenseId) deleteExpenseRecord(tx.linkedExpenseId);
    tx.linkedExpenseId = "";
  }
  replaceRecordById("transactions", tx.id, tx);
}

function removeLinkedLedger(tx) {
  const linkedExpense = tx.linkedExpenseId ? (state.expenses || []).find((item) => item.id === tx.linkedExpenseId) : null;
  if (linkedExpense?.linkedLiabilityId) tx.linkedLiabilityId = linkedExpense.linkedLiabilityId;
  if (tx.linkedIncomeId) deleteIncomeRecord(tx.linkedIncomeId);
  if (tx.linkedExpenseId) deleteExpenseRecord(tx.linkedExpenseId);
  tx.linkedIncomeId = "";
  tx.linkedExpenseId = "";
  replaceRecordById("transactions", tx.id, tx);
}

function removeItem(collection, id) {
  if (!confirm("Izbrišem ta vnos?")) return;
  const removed = (state[collection] || []).find((item) => item.id === id);
  const linkedPaybacks = collection === "expenses" ? (state.incomes || []).filter((income) => removed && income.reimbursedExpenseId === removed.id) : [];
  const removedDates = removed
    ? [removed.date, ...(collection === "incomes" ? reimbursementReportingDates(removed) : []), ...linkedPaybacks.map((income) => income.date)]
    : [];
  if (collection === "transactions") {
    const tx = (state.transactions || []).find((item) => item.id === id);
    if (tx?.transferManaged) restoreTransferBalance(tx);
    if (tx?.balanceAdjustment) restoreBalanceAdjustment(tx);
    if (tx) removeLinkedLedger(tx);
  }
  if (collection === "expenses") {
    deleteExpenseRecord(id, true);
  } else if (collection === "incomes") {
    deleteIncomeRecord(id, true);
  } else {
    removeRecordById(collection, id);
  }
  if (["transactions", "expenses", "incomes"].includes(collection)) {
    refreshClosedMonthsAfterCorrection(closedPeriodsForDates(removedDates), `Izbris vnosa "${removed?.name || removed?.description || "vnos"}"`);
  }
  save();
  render();
}
