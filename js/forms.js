// Dialogs and form fields, HTML escaping, export and profile administration.
"use strict";

const MODAL_SUBJECTS = {
  incomes: "prihodek",
  expenses: "strošek",
  transactions: "transakcijo",
  transfers: "prenos",
  accounts: "račun",
  investments: "investicijo",
  liabilities: "obveznost",
  taxes: "davek",
  goals: "cilj",
  snapshots: "posnetek",
  monthlyNotes: "mesečno opombo",
  categoryRules: "pravilo kategorije",
  budgets: "budget",
  recurringTransactions: "ponavljajoči vnos",
  analysisTargets: "ciljni delež",
};

function modalTitle() {
  const subject = MODAL_SUBJECTS[modal.collection];
  if (!subject) return `${modal.item ? "Uredi" : "Dodaj"}: ${modal.title}`;
  return `${modal.item ? "Uredi" : "Dodaj"} ${subject}`;
}

// Simple mode edits only what people think about: when, what, how much, which category and account.
const SIMPLE_FORM_FIELDS = new Set(["date", "name", "amount", "category", "account", "note"]);

function formFields(collection) {
  const list = fields[collection] || [];
  return isSimpleMode() && ["expenses", "incomes"].includes(collection) ? list.filter(([name]) => SIMPLE_FORM_FIELDS.has(name)) : list;
}

function modalHtml() {
  if (modal.collection === "deleteProfile") return deleteProfileModalHtml();
  if (modal.collection === "closeMonth") return closeMonthModalHtml();
  if (modal.collection === "quickEntry") return isSimpleMode() ? simpleEntryModalHtml() : quickEntryModalHtml();
  if (modal.collection === "linkReimbursement") return reimbursementDialogHtml();
  if (modal.collection === "sharedExpense") return sharedExpenseModalHtml();
  if (modal.collection === "expensePaybacks") return expensePaybacksModalHtml();
  const current = modal.item || defaults(modal.collection);
  return `<div class="modal-backdrop">
    <form class="modal" data-form="${modal.collection}">
      <div class="modal-head"><h3>${escapeHtml(modalTitle())}</h3><button type="button" class="icon-btn" data-action="close">X</button></div>
      <div class="modal-body form-grid">
        <input type="hidden" name="id" value="${current.id || ""}">
        ${formFields(modal.collection).map(([name, type, label, options]) => fieldHtml(name, type, label, current[name], options, current)).join("")}
        ${isSimpleMode() && !modal.item && modal.collection === "expenses" ? `<input type="hidden" name="kind" value="variabilen">` : ""}
        ${isSimpleMode() && !modal.item && modal.collection === "incomes" ? `<input type="hidden" name="incomeType" value="reden">` : ""}
        ${modal.collection === "expenses" && !modal.item && !isSimpleMode() ? recurringExpenseOptionHtml(current) : ""}
        ${modal.collection === "incomes" ? reimbursementFieldsHtml(current) : ""}
      </div>
      <div class="modal-foot"><button type="button" class="button secondary" data-action="close">Prekliči</button><button class="button" type="submit">Shrani</button></div>
    </form>
  </div>`;
}

function reimbursementFieldsHtml(current) {
  const active = isReimbursementIncome(current);
  const decided = current.reimbursedExpenseId !== undefined && current.reimbursedExpenseId !== "auto";
  const selected = decided ? current.reimbursedExpenseId : "auto";
  const candidates = reimbursementCandidates(current).map((item) => item.expense);
  const linked = decided && current.reimbursedExpenseId ? (state.expenses || []).find((item) => item.id === current.reimbursedExpenseId) : null;
  if (linked && !candidates.some((item) => item.id === linked.id)) candidates.unshift(linked);
  const expenseOption = (expense) => `<option value="${escapeAttr(expense.id)}" ${expense.id === selected ? "selected" : ""}>${escapeHtml(expense.date)} · ${escapeHtml(expense.name || "strošek")} · ${money(Math.abs(Number(expense.amount || 0)))}</option>`;
  const categories = visibleCategories(withCurrentCategory(expenseCategories, current.reimbursementCategory), current.reimbursementCategory).filter((category) => !REIMBURSEMENT_IGNORED_EXPENSE_CATEGORIES.has(category));
  return `<div class="reimbursement-fields full" data-reimbursement-fields ${active ? "" : "hidden"}>
    <p class="settings-note">Vračilo ni prihodek: zmanjša strošek, ki ga pokriva. Stanje na računu se ne spremeni.</p>
    <label>Za kateri strošek?<select name="reimbursedExpenseId" ${active ? "" : "disabled"}>
      <option value="auto" ${selected === "auto" ? "selected" : ""}>Samodejno poišči strošek</option>
      <option value="" ${selected === "" ? "selected" : ""}>Brez stroška – zmanjšaj kategorijo</option>
      ${candidates.map(expenseOption).join("")}
    </select></label>
    <label>Kategorija, če strošek ni izbran<select name="reimbursementCategory" ${active ? "" : "disabled"}>${categories.map((category) => option(category, current.reimbursementCategory || "restavracije/kava")).join("")}</select></label>
  </div>`;
}

function recurringExpenseOptionHtml(current) {
  const day = Math.max(1, Math.min(31, Number(String(current.date || "").slice(8, 10)) || now.getDate()));
  return `<div class="recurring-expense-option full">
    <label class="toggle-row">
      <input type="checkbox" name="makeRecurring" value="da" data-recurring-expense-toggle>
      <span><strong>Ponavljajoči strošek</strong><small>Po shranjevanju ustvari tudi mesečno pravilo.</small></span>
    </label>
    <label data-recurring-expense-day hidden>Dan v mesecu
      <input type="number" name="recurringDay" min="1" max="31" step="1" value="${day}" disabled>
    </label>
  </div>`;
}

function closeMonthModalHtml() {
  const month = Number(modal.item?.month || filters.month);
  const year = Number(modal.item?.year || filters.year);
  const note = state.monthlyNotes.find((item) => Number(item.month) === month && Number(item.year) === year) || {};
  return `<div class="modal-backdrop"><form class="modal" data-close-month-form>
    <div class="modal-head"><h3>Zaključi ${monthLabel(month, year)}</h3><button type="button" class="icon-btn" data-action="close">X</button></div>
    <div class="modal-body form-grid">
      <p class="settings-note full">Shranjeni bodo posnetek neto vrednosti, analitične številke, stanje budgetov in komentar. Zaključene analitike se pozneje ne preračunavajo.</p>
      ${monthEndCheckHtml(month, year)}
      <label class="full">Kaj je šlo dobro<textarea name="good">${escapeHtml(note.good || "")}</textarea></label>
      <label class="full">Kaj je šlo slabo<textarea name="bad">${escapeHtml(note.bad || "")}</textarea></label>
      <label class="full">Kaj popraviti naslednji mesec<textarea name="next">${escapeHtml(note.next || "")}</textarea></label>
    </div>
    <div class="modal-foot"><button type="button" class="button secondary" data-action="close">Prekliči</button><button class="button" type="submit">Zaključi in nadaljuj</button></div>
  </form></div>`;
}

function quickEntryModalHtml() {
  const recent = recentTransactions(12).filter((item) => item.status === "pripravljeno" && !item.transferManaged);
  const presets = [];
  const seen = new Set();
  for (const tx of recent) {
    const key = `${normalizeText(tx.description)}|${tx.category}|${tx.account}`;
    if (seen.has(key)) continue;
    seen.add(key);
    presets.push(tx);
    if (presets.length === 4) break;
  }
  const defaultType = state.settings.lastQuickType || "strošek";
  const defaultCategory = defaultType === "prihodek"
    ? state.settings.lastIncomeCategory || "plača"
    : state.settings.lastExpenseCategory || "hrana";
  const rememberedAccount = defaultType === "prihodek" ? state.settings.lastIncomeAccount : state.settings.lastExpenseAccount;
  const defaultAccount = rememberedAccount
    || (state.accounts || []).find((account) => canonicalAssetKey(account) === "banka")?.name
    || (state.accounts || []).find((account) => canonicalAssetKey(account) === "revolut")?.name
    || (state.accounts || []).find(isSpendableAccount)?.name
    || "";
  return `<div class="modal-backdrop"><form class="modal quick-entry-modal" data-quick-entry-form>
    <div class="modal-head"><h3>Hitri vnos</h3><button type="button" class="icon-btn" data-action="close">X</button></div>
    <div class="modal-body">
      ${presets.length ? `<div class="quick-presets">${presets.map((tx) => `<button type="button" data-quick-preset="${escapeAttr(tx.id)}"><span>${escapeHtml(tx.description)}</span><strong>${money(Math.abs(Number(tx.amount || 0)))}</strong></button>`).join("")}</div>` : ""}
      <div class="quick-entry-grid">
        <label>Vrsta<select name="kind">${option("strošek", defaultType)}${option("prihodek", defaultType)}</select></label>
        <label class="quick-amount">Znesek<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0,00" autofocus required></label>
        <label class="full">Naziv<input name="description" type="text" required></label>
        <label>Kategorija<select name="category" data-quick-category>${quickEntryCategories(defaultType).map((category) => option(category, defaultCategory)).join("")}</select></label>
        <label>Račun<select name="account">${(state.accounts || []).filter(isSpendableAccount).map((account) => option(account.name, defaultAccount)).join("")}</select></label>
      </div>
    </div>
    <div class="modal-foot"><button type="button" class="button secondary" data-action="close">Prekliči</button><button class="button" type="submit">Shrani vnos</button></div>
  </form></div>`;
}

function quickEntryCategories(kind) {
  const source = kind === "prihodek" ? incomeCategories : expenseCategories;
  return visibleCategories(source).filter((category) => !["interni transfer", "za pregled"].includes(category));
}

function updateQuickEntryCategories(form, preferredCategory = "") {
  const select = form?.elements?.category;
  const kind = form?.elements?.kind?.value || "strošek";
  if (!select) return;
  const categories = quickEntryCategories(kind);
  const fallback = kind === "prihodek"
    ? state.settings.lastIncomeCategory || "plača"
    : state.settings.lastExpenseCategory || "hrana";
  const selected = categories.includes(preferredCategory) ? preferredCategory : categories.includes(fallback) ? fallback : categories[0];
  select.innerHTML = categories.map((category) => option(category, selected)).join("");
}

function saveQuickEntry(values) {
  const amount = Math.abs(Number(values.amount || 0));
  if (!amount || !values.description) return;
  if (values.kind === "prihodek") {
    upsertIncome({ date: values.date || iso(currentYear, currentMonth, now.getDate()), name: values.description, amount, category: values.category, incomeType: "reden", source: "Hitri vnos", account: values.account, note: "" }, true);
    state.settings.lastIncomeCategory = values.category;
    state.settings.lastIncomeAccount = values.account;
  } else {
    upsertExpense({ date: values.date || iso(currentYear, currentMonth, now.getDate()), name: values.description, amount, category: values.category, subcategory: "", account: values.account, kind: "variabilen", note: "" }, true);
    state.settings.lastExpenseCategory = values.category;
    state.settings.lastExpenseAccount = values.account;
  }
  state.settings.lastQuickType = values.kind;
  save();
  closeModal();
}

function duplicateTransaction(transactionId) {
  const tx = (state.transactions || []).find((item) => item.id === transactionId);
  if (!tx || tx.balanceAdjustment) return;
  if (tx.transferManaged) {
    upsertTransfer({ date: iso(currentYear, currentMonth, now.getDate()), description: tx.description, amount: tx.amount, fromAccountId: tx.fromAccountId, toAccountId: tx.toAccountId, note: tx.note || "" });
  } else if (Number(tx.amount || 0) < 0) {
    upsertExpense({ date: iso(currentYear, currentMonth, now.getDate()), name: tx.description, amount: Math.abs(Number(tx.amount)), category: tx.category, subcategory: tx.subcategory || "", account: tx.account || "", kind: "variabilen", note: tx.note || "Podvojena transakcija" }, true);
  } else {
    upsertIncome({ date: iso(currentYear, currentMonth, now.getDate()), name: tx.description, amount: Number(tx.amount), category: tx.category, incomeType: incomeClassification(tx), source: tx.source || "Podvojena transakcija", account: tx.account || "", note: tx.note || "Podvojena transakcija" }, true);
  }
  save();
  rowMenuOpen = "";
  render();
}

function createRecurringFromTransaction(transactionId) {
  const tx = (state.transactions || []).find((item) => item.id === transactionId);
  if (!tx || tx.transferManaged) return;
  const exists = (state.recurringTransactions || []).some((item) => normalizeText(item.name) === normalizeText(tx.description) && normalizeText(item.account) === normalizeText(tx.account));
  if (exists) {
    alert("Za to transakcijo ponavljajoče pravilo že obstaja.");
    return;
  }
  const day = Math.max(1, Math.min(31, Number(String(tx.date || "").slice(8, 10)) || 1));
  state.recurringTransactions = [{
    id: crypto.randomUUID(),
    kind: Number(tx.amount || 0) < 0 ? "strošek" : "prihodek",
    name: tx.description || "Ponavljajoči vnos",
    amount: Math.abs(Number(tx.amount || 0)),
    category: tx.category || "drugo",
    categoryGroup: tx.categoryGroup || categoryGroupFor(tx.category),
    account: tx.account || "",
    day,
    active: "aktivno",
    note: "Ustvarjeno iz obstoječe transakcije",
  }, ...(state.recurringTransactions || [])];
  save();
  rowMenuOpen = "";
  render();
}

function deleteProfileModalHtml() {
  const profileName = modal.item?.profileName || "";
  return `<div class="modal-backdrop">
    <form class="modal" data-delete-profile-form="${escapeAttr(modal.item?.profileId || "")}">
      <div class="modal-head"><h3>Izbris profila</h3><button type="button" class="icon-btn" data-action="close">X</button></div>
      <div class="modal-body form-grid">
        <div class="full">
          <p class="settings-note">Profil "${escapeHtml(profileName)}" bo odstranjen iz seznama profilov. Uporabnik se po tem ne bo več mogel prijaviti. Lokalni podatki tega profila na tej napravi bodo izbrisani.</p>
        </div>
        <label class="toggle-row full">
          <input type="checkbox" name="confirmed" required>
          <span>Razumem, da želim izbrisati ta profil.</span>
        </label>
        <label class="full">Admin ključ
          <input type="password" name="adminKey" autocomplete="current-password" required autofocus>
        </label>
      </div>
      <div class="modal-actions">
        <button type="button" class="button secondary" data-action="close">Prekliči</button>
        <button class="button danger" type="submit">Izbriši profil</button>
      </div>
    </form>
  </div>`;
}

function defaults(collection) {
  const base = { date: iso(currentYear, currentMonth, now.getDate()), dueDate: iso(currentYear, currentMonth, now.getDate()), month: filters.month, year: filters.year };
  const bankAccount = (state.accounts || []).find((account) => canonicalAssetKey(account) === "banka")?.name || "Banka";
  const revolutAccount = (state.accounts || []).find((account) => canonicalAssetKey(account) === "revolut")?.name || "Revolut";
  const defaultsByCollection = {
    incomes: { ...base, amount: 0, category: "plača", incomeType: "reden", source: "", account: bankAccount, note: "" },
    expenses: { ...base, amount: 0, category: "hrana", categoryGroup: categoryGroupFor("hrana"), subcategory: "", account: bankAccount, kind: "variabilen", note: "" },
    transactions: { ...base, description: "", amount: 0, currency: "EUR", category: "za pregled", categoryGroup: categoryGroupFor("za pregled"), subcategory: "", account: revolutAccount, type: "za pregled", status: "za pregled", note: "" },
    transfers: { ...base, description: "", amount: 0, fromAccountId: "", toAccountId: "", note: "" },
    accounts: { name: "", balance: 0, type: "glavni bančni račun", note: "" },
    investments: { ...base, type: "ETF", quantity: 0, averagePrice: 0, currentValue: 0, addedThisMonth: 0, note: "" },
    liabilities: { ...base, amount: 0, status: "odprto", category: "davki", note: "" },
    taxes: { ...base, amount: 0, type: "dohodnina", status: "treba oddati", note: "" },
    goals: { name: "", targetAmount: 0, currentAmount: 0, dueDate: base.dueDate, priority: "srednja", note: "" },
    snapshots: { month: filters.month, year: filters.year, assets: monthlyData().assets, liabilities: monthlyData().liabilities, netWorth: monthlyData().netWorth, note: "" },
    monthlyNotes: { month: filters.month, year: filters.year, good: "", bad: "", next: "" },
    categoryRules: { keyword: "", category: "za pregled", categoryGroup: categoryGroupFor("za pregled"), subcategory: "", appliesTo: "oboje", createdAt: new Date().toISOString().slice(0, 10) },
    budgets: { category: "hrana", categoryGroup: categoryGroupFor("hrana"), monthlyAmount: 0, rollover: "ne" },
    recurringTransactions: { kind: "strošek", name: "", amount: 0, category: "naročnine", categoryGroup: categoryGroupFor("naročnine"), account: bankAccount, day: 1, active: "aktivno", note: "" },
    analysisTargets: { category: "restavracije/kava", categoryGroup: categoryGroupFor("restavracije/kava"), targetShare: 8 },
  };
  return defaultsByCollection[collection];
}

// A category the list no longer has (older records) stays first in the list.
function withCurrentCategory(list, current) {
  return current && !list.includes(current) ? [current, ...list] : list;
}

// The option that asks for a new subcategory name (handled in bind).
const ADD_SUBCATEGORY = "__add_subcategory__";

function subcategoryOptionsHtml(category, value = "") {
  const list = subcategoriesFor(category);
  const kept = value && !list.includes(value) ? [value] : [];
  return [`<option value="">${list.length || kept.length ? "brez podkategorije" : "ni podkategorij"}</option>`,
    ...[...kept, ...list].map((item) => option(item, value)),
    `<option value="${ADD_SUBCATEGORY}">+ dodaj svojo …</option>`].join("");
}

function fieldHtml(name, type, label, value = "", options = [], record = {}) {
  const cls = type === "textarea" ? "full" : "";
  const required = ["date", "name", "description", "amount", "account"].includes(name) ? "required" : "";
  if (type === "subcategory-select") {
    return `<label class="${cls}">${label}<select name="${name}" data-subcategory-select>${subcategoryOptionsHtml(record.category, value || "")}</select></label>`;
  }
  if (type === "select") {
    // A category the list no longer has (older records) stays shown instead of silently becoming the first one.
    const shown = name === "category" ? visibleCategories(withCurrentCategory(options, value), value) : options;
    return `<label class="${cls}">${label}<select name="${name}" ${required}>${shown.map((o) => option(o, value)).join("")}</select></label>`;
  }
  if (type === "account-select") {
    const accounts = (state.accounts || []).filter(isSpendableAccount);
    const hasCurrent = accounts.some((account) => account.name === value);
    const legacyOption = value && !hasCurrent ? `<option value="${escapeAttr(value)}" selected>${escapeHtml(value)}</option>` : "";
    const accountOptions = accounts.map((account) =>
      `<option value="${escapeAttr(account.name)}" ${account.name === value ? "selected" : ""}>${escapeHtml(account.name)} · ${money(account.balance)}</option>`
    ).join("");
    return `<label class="${cls}">${label}<select name="${name}" ${required}><option value="">Izberi račun</option>${legacyOption}${accountOptions}</select></label>`;
  }
  if (type === "account-id-select") {
    const accounts = (state.accounts || []).filter(isSpendableAccount);
    const accountOptions = accounts.map((account) =>
      `<option value="${escapeAttr(account.id)}" ${account.id === value ? "selected" : ""}>${escapeHtml(account.name)} · ${money(account.balance)}</option>`
    ).join("");
    return `<label class="${cls}">${label}<select name="${name}" required><option value="">Izberi račun</option>${accountOptions}</select></label>`;
  }
  if (type === "liability-id-select") {
    const liabilities = (state.liabilities || []).filter((item) => item.status !== "plačano" && item.status !== "preklicano" || item.id === value);
    const liabilityOptions = liabilities.map((item) =>
      `<option value="${escapeAttr(item.id)}" ${item.id === value ? "selected" : ""}>${escapeHtml(item.name)} · ${money(item.amount)} odprto</option>`
    ).join("");
    return `<label class="${cls}">${label}<select name="${name}"><option value="">Brez povezave</option>${liabilityOptions}</select></label>`;
  }
  if (type === "textarea") return `<label class="${cls}">${label}<textarea name="${name}">${escapeHtml(value || "")}</textarea></label>`;
  if (type === "date") return `<label class="${cls}">${label}<input name="${name}" type="date" value="${escapeAttr(normalizeDateValue(value))}" ${required}></label>`;
  return `<label class="${cls}">${label}<input name="${name}" type="${type}" step="0.01" value="${escapeAttr(value || "")}" ${required}></label>`;
}

function option(value, selected) {
  return `<option value="${escapeAttr(value)}" ${value === selected ? "selected" : ""}>${escapeHtml(value)}</option>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[m]));
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function csvExport() {
  const sections = ["transactions", "incomes", "expenses", "accounts", "investments", "liabilities", "taxes", "goals", "snapshots", "monthlyNotes", "importHistory", "categoryRules", "budgets", "recurringTransactions", "monthClosures", "analysisTargets"];
  return sections.map((section) => {
    const rows = state[section];
    if (!rows.length) return `${section}\n`;
    const keys = Object.keys(rows[0]);
    return `${section}\n${keys.join(",")}\n${rows.map((row) => keys.map((key) => `"${String(row[key] ?? "").replaceAll('"', '""')}"`).join(",")).join("\n")}`;
  }).join("\n\n");
}

async function changeCurrentProfileKey(values) {
  const currentHash = await hashProfileKey(values.currentKey);
  if (currentHash !== currentProfile.keyHash) {
    alert("Trenutni ključ ni pravilen.");
    return;
  }
  if (values.newKey !== values.confirmKey) {
    alert("Nova ključa se ne ujemata.");
    return;
  }
  if (String(values.newKey || "").length < 4) {
    alert("Novi ključ naj vsebuje vsaj 4 znake.");
    return;
  }
  const keyHash = await hashProfileKey(values.newKey);
  if (profiles.some((profile) => profile.id !== currentProfile.id && profile.keyHash === keyHash)) {
    alert("Ta ključ že uporablja drug profil.");
    return;
  }
  profiles = profiles.map((profile) =>
    profile.id === currentProfile.id ? { ...profile, keyHash, mustChangeKey: false, updatedAt: new Date().toISOString() } : profile
  );
  currentProfile = profiles.find((profile) => profile.id === currentProfile.id);
  saveProfiles();
  try {
    await syncProfileRegistry();
    sessionCredentialHash = keyHash;
    sessionStorage.setItem(PROFILE_CREDENTIAL_SESSION_KEY, keyHash);
  } catch (error) {
    alert(error.message || "Ključa ni bilo mogoče shraniti v Google Sheets.");
    return;
  }
  alert("Ključ je spremenjen.");
  render();
}

async function createUserProfile(values) {
  if (currentProfile?.role !== "admin") return;
  const name = String(values.name || "").trim();
  const key = String(values.key || "");
  if (!name || key.length < 4) {
    alert("Vnesi ime in ključ z vsaj 4 znaki.");
    return;
  }
  const keyHash = await hashProfileKey(key);
  if (profiles.some((profile) => profile.keyHash === keyHash)) {
    alert("Ta ključ že uporablja drug profil.");
    return;
  }
  const profile = {
    id: createProfileId(name),
    name,
    role: "user",
    keyHash,
    createdAt: new Date().toISOString(),
    active: true,
  };
  profiles = [...profiles, profile];
  saveProfiles();
  localStorage.setItem(profileStorageKey(profile.id), JSON.stringify(emptyState({ setupCompleted: false })));
  try {
    await syncProfileRegistry();
  } catch (error) {
    alert(error.message || "Profila ni bilo mogoče shraniti v Google Sheets.");
  }
  render();
}

async function resetProfileKey(profileId) {
  if (currentProfile?.role !== "admin") return;
  const profile = profiles.find((item) => item.id === profileId);
  if (!profile) return;
  const key = prompt(`Vnesi novi začasni ključ za profil "${profile.name}":`);
  if (key === null) return;
  if (key.length < 4) {
    alert("Ključ naj vsebuje vsaj 4 znake.");
    return;
  }
  const keyHash = await hashProfileKey(key);
  if (profiles.some((item) => item.id !== profileId && item.keyHash === keyHash)) {
    alert("Ta ključ že uporablja drug profil.");
    return;
  }
  profiles = profiles.map((item) =>
    item.id === profileId ? { ...item, keyHash, updatedAt: new Date().toISOString() } : item
  );
  saveProfiles();
  try {
    await syncProfileRegistry();
  } catch (error) {
    alert(error.message || "Ključa ni bilo mogoče shraniti v Google Sheets.");
    return;
  }
  alert("Začasni ključ je nastavljen.");
  render();
}

async function toggleProfile(profileId) {
  if (currentProfile?.role !== "admin" || profileId === currentProfile.id) return;
  const profile = profiles.find((item) => item.id === profileId);
  if (!profile) return;
  const nextActive = profile.active === false;
  if (!nextActive && !confirm(`Deaktiviram profil "${profile.name}"? Njegovi podatki bodo ostali shranjeni.`)) return;
  profiles = profiles.map((item) => item.id === profileId ? { ...item, active: nextActive } : item);
  saveProfiles();
  try {
    await syncProfileRegistry();
  } catch (error) {
    alert(error.message || "Spremembe profila ni bilo mogoče shraniti v Google Sheets.");
  }
  render();
}

async function deleteUserProfile(profileId, values = {}) {
  if (currentProfile?.role !== "admin" || profileId === currentProfile.id) return;
  const profile = profiles.find((item) => item.id === profileId);
  if (!profile) return;
  if (!values.confirmed) {
    alert("Za brisanje moraš potrditi, da razumeš posledice.");
    return;
  }
  const adminKey = values.adminKey || "";
  const adminHash = await hashProfileKey(normalizeSecret(adminKey));
  if (adminHash !== currentProfile.keyHash) {
    alert("Admin ključ ni pravilen. Profil ni bil izbrisan.");
    return;
  }
  try {
    const config = googleSheetsConfig();
    const cloudProfile = currentCloudProfile();
    await sendCloudRequest({
      action: "profile-delete",
      key: config.syncKey,
      credentialHash: sessionCredentialHash,
      profileId: cloudProfile.id,
      deleteProfileId: profileId,
    });
    profiles = profiles.filter((item) => item.id !== profileId);
    saveProfiles();
    localStorage.removeItem(profileStorageKey(profileId));
    cloudStatus = { state: "success", message: `Profil "${profile.name}" je izbrisan iz registra profilov.` };
  } catch (error) {
    cloudStatus = { state: "error", message: error.message || "Profila ni bilo mogoče varno izbrisati iz Google Sheets." };
  }
  closeModal();
  render();
}

async function forceSyncProfiles() {
  if (currentProfile?.role !== "admin") return;
  try {
    const pulled = await pullProfileRegistry();
    if (pulled === null) throw new Error("Backend ne podpira varne sinhronizacije profilov. Posodobi Apps Script in Vercel deployment.");
    await syncProfileRegistry();
    const remoteSummary = lastRemoteProfileCount === null ? "" : ` Sheets je vrnil ${lastRemoteProfileCount} profilov.`;
    cloudStatus = { state: "success", message: `Profili so sinhronizirani.${remoteSummary} Prikazanih je ${profiles.filter((profile) => profile.active !== false).length} aktivnih profilov.` };
  } catch (error) {
    const message = error.message || "Profilov ni bilo mogoce sinhronizirati.";
    cloudStatus = {
      state: "error",
      message: message.includes("Samo skrbnik")
        ? "Profilov ni bilo mogoce sinhronizirati: sinhronizacijski kljuc v aplikaciji se ne ujema z Apps Script CONFIG.SYNC_KEY ali Web App ni posodobljen na zadnjo verzijo."
        : message,
    };
  }
  render();
}
