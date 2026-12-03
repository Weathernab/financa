// Import page, setup wizard and import preview tables.
"use strict";

function importsView() {
  const history = state.importHistory || [];
  const rules = state.categoryRules || [];
  const preview = importDraft
    ? `<div class="card import-preview-card full-span">
        <div class="card-header"><h3>Predogled pred uvozom</h3>${importDraftActions()}</div>
        <div class="card-body">
          ${confirmedBalanceWarningHtml()}
          ${importPreviewFilters()}
          <div class="table-wrap">${importPreviewTable()}</div>
        </div>
      </div>`
    : "";
  return `<section class="grid two-col">
    <div class="card">
      <div class="card-header"><h3>Uvoz transakcij</h3><span class="pill">Banka / Revolut</span></div>
      <div class="card-body">
        <div class="import-drop">
          <label>Nalozi CSV, XML ali XLS datoteko
            <input type="file" accept=".csv,.xml,.xls,text/csv,text/xml,application/xml" data-action="import-revolut-csv">
          </label>
          <p>Datoteka se obdela lokalno v brskalniku. Podatki se ne pošiljajo zunanjim servisom.</p>
        </div>
        ${importDraft ? importMappingHtml() : `<div class="empty">Izberi CSV, XML ali XLS datoteko za predogled transakcij pred uvozom.</div>`}
      </div>
    </div>
    ${preview}
    <details class="card import-collapsible full-span">
      <summary class="card-header"><h3>Zgodovina uvozov</h3><span class="pill">${history.length} uvozov</span></summary>
      <div class="card-body">
        ${history.length ? `<div class="toolbar compact-toolbar"><button class="button secondary" data-action="undo-last-import">Razveljavi zadnji uvoz</button></div>` : ""}
        <div class="table-wrap">${importHistoryTable(history)}</div>
      </div>
    </details>
    <details class="card import-collapsible full-span">
      <summary class="card-header"><h3>Naučena pravila</h3><span class="pill">${rules.length} pravil</span></summary>
      <div class="card-body">
        <div class="toolbar compact-toolbar"><button class="button secondary" data-add="categoryRules">Dodaj pravilo</button></div>
        <div class="table-wrap">${categoryRulesTable(rules)}</div>
      </div>
    </details>
  </section>`;
}
function setupView() {
  const data = monthlyData();
  return `<form class="setup-mode" data-setup-form>
    <section class="setup-intro">
      <div>
        <span class="pill">${state.settings.setupCompleted ? "Posodobitev stanja" : "Prvi zagon"}</span>
        <h3>${state.settings.setupCompleted ? "Osveži finančno sliko" : "Nastavi začetno finančno sliko"}</h3>
        <p>Vnesi samo postavke, ki jih dejansko imaš. Prazna polja se ne bodo ustvarila.</p>
      </div>
    </section>
    <section class="grid metrics">
      ${metricCard(["Sredstva", data.assets, "trenutni izračun", "positive"])}
      ${metricCard(["Obveznosti", data.liabilities, "odprto", "warning"])}
      ${metricCard(["Neto vrednost", data.netWorth, "po zadnjih podatkih", data.netWorth >= 0 ? "positive" : "negative"])}
    </section>
    <section class="grid two-col" style="margin-top:18px">
      <div class="card">
        <div class="card-header"><h3>Premoženje</h3><span class="pill">sredstva</span></div>
        <div class="card-body setup-grid">
          ${setupAssets.map(([key, label, type]) => setupMoneyField("asset", key, label, assetSetupValue(key, label, type))).join("")}
        </div>
      </div>
      <div class="card">
        <div class="card-header"><h3>Dolgovi in obveznosti</h3><span class="pill">minus</span></div>
        <div class="card-body setup-grid">
          ${setupDebts.map(([key, label, category]) => setupMoneyField("debt", key, label, debtSetupValue(key, label, category))).join("")}
        </div>
      </div>
    </section>
    <section class="card" style="margin-top:18px">
      <div class="card-header"><h3>Vozila</h3><button class="button secondary" type="button" data-action="add-setup-vehicle">Dodaj vozilo</button></div>
      <div class="card-body">
        <div class="setup-vehicles" data-setup-vehicles>
          ${setupVehicleRows().map((vehicle) => setupVehicleField(vehicle)).join("")}
        </div>
        <p class="setup-hint">Primer: BMW · 12.000 € ali Vespa · 5.000 €. Vrednost naj bo trenutna ocenjena tržna vrednost.</p>
      </div>
    </section>
    <section class="card" style="margin-top:18px">
      <div class="card-header"><h3>Snapshot</h3><span class="pill">${monthLabel(currentMonth, currentYear)}</span></div>
      <div class="card-body form-grid">
        <label class="wide">Opomba posnetka<textarea name="setupNote">Najnovejši setup podatki</textarea></label>
        <label>Mesec<input type="number" min="1" max="12" name="setupMonth" value="${currentMonth}"></label>
        <label>Leto<input type="number" name="setupYear" value="${currentYear}"></label>
        <label class="remember-rule setup-checkbox"><input type="checkbox" name="replaceSetup" checked> Prepiši prejšnje setup zapise</label>
        <div class="full actions" style="justify-content:flex-start"><button class="button" type="submit">Shrani najnovejše stanje</button><button class="button secondary" type="button" data-action="fill-current-setup">Osveži iz obstoječih podatkov</button></div>
      </div>
    </section>
  </form>`;
}

function setupMoneyField(kind, key, label, value) {
  return `<label>${label}<input type="number" step="0.01" min="0" data-setup-${kind}="${key}" value="${Number(value || 0)}"></label>`;
}

function setupVehicleRows() {
  const vehicles = (state.accounts || []).filter((item) =>
    normalizeText(item.type) === "vozilo" || ["avto", "vespa"].includes(item.setupKey)
  );
  return vehicles.length ? vehicles : [{ id: "", name: "", balance: 0 }];
}

function setupVehicleField(vehicle = {}) {
  return `<div class="setup-vehicle-row" data-setup-vehicle data-existing-id="${escapeAttr(vehicle.id || "")}">
    <label>Naziv vozila<input type="text" data-vehicle-name value="${escapeAttr(vehicle.name || "")}" placeholder="npr. BMW"></label>
    <label>Ocenjena tržna vrednost<input type="number" step="0.01" min="0" data-vehicle-value value="${Number(vehicle.balance || 0)}"></label>
    <button class="icon-btn" type="button" title="Odstrani vozilo" data-action="remove-setup-vehicle">X</button>
  </div>`;
}

function assetSetupValue(key, label, type) {
  const byKey = state.accounts.find((item) => canonicalAssetKey(item) === key);
  if (byKey) return byKey.balance;
  const byName = state.accounts.find((item) => normalizeText(item.name) === normalizeText(label) || normalizeText(item.type) === normalizeText(type));
  return byName?.balance || 0;
}

function debtSetupValue(key, label, category) {
  const byKey = state.liabilities.find((item) => canonicalDebtKey(item) === key && item.status !== "plačano" && item.status !== "preklicano");
  if (byKey) return byKey.amount;
  const byName = state.liabilities.find((item) => normalizeText(item.name) === normalizeText(label) || item.category === category);
  return byName?.amount || 0;
}

// Setup keys of accounts whose balance comes from entries (not a market value like IBKR).
const LEDGER_SETUP_KEYS = new Set(["banka", "revolut", "gotovina", "varcevalni"]);

function balanceAdjustmentEntry(account, date, difference, { description, subcategory, source, note }) {
  return {
    id: crypto.randomUUID(),
    date,
    description,
    amount: difference,
    currency: "EUR",
    category: "interni transfer",
    categoryGroup: categoryGroupFor("interni transfer"),
    subcategory,
    account: account.name,
    type: "uskladitev",
    status: "uskladitev",
    source,
    confidence: "manual",
    note,
    balanceAdjustment: true,
    adjustmentAccountId: account.id,
    balanceImpact: difference,
  };
}

function saveSetupMode(form) {
  const formData = new FormData(form);
  const firstSetup = !state.settings.setupCompleted;
  const replaceSetup = formData.get("replaceSetup") === "on";
  const note = String(formData.get("setupNote") || "Najnovejši setup podatki");
  const month = Number(formData.get("setupMonth") || currentMonth);
  const year = Number(formData.get("setupYear") || currentYear);
  const assetRows = setupAssets.map(([key, label, type]) => ({
    key,
    label,
    type,
    amount: Number(form.querySelector(`[data-setup-asset="${key}"]`)?.value || 0),
  }));
  const debtRows = setupDebts.map(([key, label, category]) => ({
    key,
    label,
    category,
    amount: Number(form.querySelector(`[data-setup-debt="${key}"]`)?.value || 0),
  }));
  const vehicleRows = [...form.querySelectorAll("[data-setup-vehicle]")].map((row) => ({
    id: row.dataset.existingId || "",
    name: String(row.querySelector("[data-vehicle-name]")?.value || "").trim(),
    amount: Number(row.querySelector("[data-vehicle-value]")?.value || 0),
  })).filter((row) => row.name && row.amount > 0);
  const previousAccountsByKey = new Map((state.accounts || []).map((item) => [canonicalAssetKey(item), item]));
  const setupDate = iso(currentYear, currentMonth, now.getDate());
  const setupAdjustments = [];
  const previousLiabilitiesByKey = new Map((state.liabilities || []).map((item) => [canonicalDebtKey(item), item]));
  if (replaceSetup) {
    const assetKeys = new Set(setupAssets.map(([key]) => key));
    const debtKeys = new Set(setupDebts.map(([key]) => key));
    state.accounts = state.accounts.filter((item) =>
      !assetKeys.has(canonicalAssetKey(item)) && normalizeText(item.type) !== "vozilo"
    );
    state.liabilities = state.liabilities.filter((item) => !debtKeys.has(canonicalDebtKey(item)));
  }
  for (const asset of assetRows) {
    if (asset.amount <= 0) continue;
    // Keep the original account id (via previousAccountsByKey) even when replaceSetup
    // wiped it from state.accounts above - otherwise every expense/income that
    // references this account by balanceAccountId becomes permanently orphaned.
    const existing = previousAccountsByKey.get(asset.key);
    const row = {
      id: existing?.id || crypto.randomUUID(),
      name: asset.label,
      balance: asset.amount,
      type: asset.type,
      note,
      setupKey: asset.key,
      updatedAt: new Date().toISOString(),
    };
    // A new balance for an account that already has entries is recorded as a visible adjustment
    // dated today, so earlier months keep their balances and the change can be undone.
    const difference = roundCents(asset.amount - Number(existing?.balance || 0));
    if (!firstSetup && existing && LEDGER_SETUP_KEYS.has(asset.key) && Math.abs(difference) >= 0.01) {
      setupAdjustments.push(balanceAdjustmentEntry(row, setupDate, difference, {
        description: `Uskladitev stanja iz nastavitve (${row.name})`,
        subcategory: "uskladitev iz nastavitve",
        source: "Nastavitev stanj",
        note: `Vpisano stanje ${money(asset.amount)}, prej v aplikaciji ${money(Number(existing.balance || 0))}.`,
      }));
    }
    const stillInAccounts = existing && state.accounts.some((item) => item.id === existing.id);
    state.accounts = stillInAccounts ? state.accounts.map((item) => (item.id === existing.id ? row : item)) : [row, ...state.accounts];
  }
  if (setupAdjustments.length) state.transactions = [...setupAdjustments, ...(state.transactions || [])];
  for (const debt of debtRows) {
    if (debt.amount <= 0) continue;
    const existing = previousLiabilitiesByKey.get(debt.key);
    const row = {
      id: existing?.id || crypto.randomUUID(),
      name: debt.label,
      amount: debt.amount,
      dueDate: iso(currentYear, currentMonth, Math.min(now.getDate(), 28)),
      status: "odprto",
      category: debt.category,
      note,
      setupKey: debt.key,
      updatedAt: new Date().toISOString(),
      history: nextHistoryEntries("liabilities", existing, { amount: debt.amount, status: "odprto" }),
    };
    const stillInLiabilities = existing && state.liabilities.some((item) => item.id === existing.id);
    state.liabilities = stillInLiabilities ? state.liabilities.map((item) => (item.id === existing.id ? row : item)) : [row, ...state.liabilities];
  }
  for (const vehicle of vehicleRows) {
    const existing = state.accounts.find((item) => item.id === vehicle.id);
    const vehicleId = existing?.id || vehicle.id || crypto.randomUUID();
    const row = {
      id: vehicleId,
      name: vehicle.name,
      balance: vehicle.amount,
      type: "vozilo",
      note,
      setupKey: `vehicle_${vehicleId}`,
      updatedAt: new Date().toISOString(),
    };
    state.accounts = existing ? state.accounts.map((item) => (item.id === existing.id ? row : item)) : [row, ...state.accounts];
  }
  state.accounts = dedupeFinancialItems(state.accounts, canonicalAssetKey);
  state.liabilities = dedupeFinancialItems(state.liabilities, canonicalDebtKey);
  const assets = assetRows.reduce((total, row) => total + Number(row.amount || 0), 0)
    + vehicleRows.reduce((total, row) => total + Number(row.amount || 0), 0);
  const liabilities = debtRows.reduce((total, row) => total + Number(row.amount || 0), 0);
  const snapshot = {
    id: crypto.randomUUID(),
    month,
    year,
    assets,
    liabilities,
    netWorth: assets - liabilities,
    note,
  };
  state.snapshots = [snapshot, ...state.snapshots.filter((item) => !(Number(item.month) === month && Number(item.year) === year && String(item.note || "").includes("setup")))];
  state.settings.setupCompleted = true;
  refreshClosedMonthsAfterCorrection(setupAdjustments.length ? closedPeriodsForDates([setupDate]) : [], "Uskladitev stanja iz nastavitve");
  save();
  active = firstSetup ? "dashboard" : "networth";
  render();
  if (setupAdjustments.length) {
    alert(`Spremenjena stanja so zapisana kot uskladitve z današnjim datumom (vidiš jih med transakcijami):\n${setupAdjustments.map((item) => `${item.account}: ${signed(item.amount)}`).join("\n")}`);
  }
}

function importMappingHtml() {
  const headers = importDraft.headers;
  const stats = importStats();
  const mappingFields = [
    ["date", "datum"],
    ["description", "opis"],
    ["amount", "znesek"],
    ["debit", "breme"],
    ["credit", "dobro"],
    ["currency", "valuta"],
    ["balance", "stanje"],
    ["type", "tip"],
    ["reference", "reference / merchant"],
    ["product", "produkt (Revolut)"],
    ["fee", "provizija"],
    ["state", "stanje transakcije"],
  ];
  return `<div class="import-summary">
    <div><span>Datoteka</span><strong>${escapeHtml(importDraft.fileName)}</strong></div>
    <div><span>Vse transakcije</span><strong>${stats.total}</strong></div>
    <div><span>Avtomatsko kategorizirane</span><strong>${stats.autoCategorized}</strong></div>
    <div><span>Za pregled</span><strong>${stats.review}</strong></div>
    <div><span>Možni dvojniki</span><strong>${stats.duplicates}</strong></div>
    <div><span>Stroški</span><strong class="negative">${money(stats.expenseTotal)}</strong></div>
    <div><span>Prihodki</span><strong class="positive">${money(stats.incomeTotal)}</strong></div>
    <div><span>Interni transferji</span><strong>${money(stats.transferTotal)}</strong></div>
  </div>
  ${statementCheckHtml()}
  <div class="mapping-grid">
    ${mappingFields.map(([key, label]) => `<label>${label}<select data-map="${key}"><option value="">Ni stolpca</option>${headers.map((h) => option(h, importDraft.mapping[key])).join("")}</select></label>`).join("")}
    <label>Račun<input data-import-account value="${escapeAttr(importDraft.account)}"></label>
  </div>`;
}

function statementCheckHtml() {
  const balances = statementBalances();
  if (!balances.length) return "";
  return `<div class="statement-check">
    <strong>Stanje po izpisku</strong>
    ${balances.map((item) => {
      const account = statementAccount(item.account);
      const after = (importBalancePreview() || []).find((row) => normalizeText(row.account) === normalizeText(account?.name || item.account));
      const afterText = !after ? ""
        : Math.abs(after.difference) < 0.01 ? " · po uvozu se ujema"
        : ` · po uvozu razlika ${signed(after.difference)} (zapiše se kot uskladitev)`;
      const laterText = after?.later?.length ? `<br>Ne šteje se (po izvozu izpiska): ${escapeHtml(after.later.join(", "))}` : "";
      return `<div><span>${escapeHtml(item.account)}${account ? "" : " (nov račun)"}</span><b>${money(item.balance)}</b><small>na ${escapeHtml(item.date)}${afterText}${laterText}</small></div>`;
    }).join("")}
    <label class="remember-rule"><input type="checkbox" data-import-reconcile ${importDraft.reconcile === false ? "" : "checked"}> Po uvozu uskladi stanja z izpiskom</label>
  </div>`;
}

function importStats() {
  const rows = importDraft?.transactions || [];
  return {
    total: rows.length,
    autoCategorized: rows.filter((tx) => tx.status === "pripravljeno" && tx.confidence !== "low").length,
    review: rows.filter((tx) => tx.status === "za pregled" || tx.confidence === "low").length,
    duplicates: rows.filter((tx) => tx.status === "možen dvojnik").length,
    expenseTotal: rows.filter((tx) => tx.status === "pripravljeno" && tx.amount < 0).reduce((total, tx) => total + Math.abs(tx.amount), 0),
    incomeTotal: rows.filter((tx) => tx.status === "pripravljeno" && tx.amount > 0).reduce((total, tx) => total + tx.amount, 0),
    transferTotal: rows.filter((tx) => tx.status === "interni transfer" && tx.pocket !== "paired").reduce((total, tx) => total + Math.abs(tx.amount), 0),
  };
}

function importDraftActions() {
  const ready = importDraft.transactions.filter((t) => t.status === "pripravljeno").length;
  const removals = importDraft.transactions.filter((t) => t.removeStored).length;
  const replacing = importDraft.transactions.filter((t) => t.replacesStored).length;
  const duplicates = importDraft.transactions.filter((t) => t.status === "možen dvojnik").length;
  return `<div class="actions">
    <button class="button secondary" data-action="reparse-import">Osveži predogled</button>
    ${duplicates ? `<button class="button secondary" data-action="remove-import-duplicates">Izbriši ${duplicates} dvojnikov</button>` : ""}
    <button class="button" data-action="confirm-import" ${ready || removals ? "" : "disabled"}>Uvozi ${ready} transakcij${removals ? `, odstrani ${removals} preklicanih` : ""}${replacing ? `, zamenja ${replacing} rezervacij` : ""}</button>
  </div>`;
}

// The latest date an account's balance was set or confirmed (setup, month-end check, statement).
function balanceConfirmedThrough(account) {
  return (state.transactions || [])
    .filter((tx) => tx.balanceAdjustment && tx.adjustmentAccountId === account.id && tx.date)
    .reduce((latest, tx) => (tx.date > latest ? tx.date : latest), "");
}

// New rows dated on or before that date would change a balance that was already right.
function rowsBeforeConfirmedBalance() {
  if (!importDraft) return [];
  const groups = new Map();
  for (const tx of importDraft.transactions || []) {
    if (["možen dvojnik", ...SKIPPED_IMPORT_STATUSES].includes(tx.status) || tx.pocket === "paired") continue;
    const account = findExpenseAccount(tx.account);
    if (!account) continue;
    const through = balanceConfirmedThrough(account);
    if (!through || tx.date > through) continue;
    const group = groups.get(account.id) || { account, through, rows: [] };
    group.rows.push(tx);
    groups.set(account.id, group);
  }
  return [...groups.values()];
}

function confirmedBalanceWarningHtml() {
  const groups = rowsBeforeConfirmedBalance();
  if (!groups.length) return "";
  return `<div class="notice warning import-confirmed-warning">${groups.map(({ account, through, rows }) => {
    const total = roundCents(rows.reduce((sum, tx) => sum + Number(tx.amount || 0), 0));
    return `<p><strong>${rows.length} ${rows.length === 1 ? "vrstica je" : rows.length === 2 ? "vrstici sta" : rows.length < 5 ? "vrstice so" : "vrstic je"} z datumom do ${escapeHtml(shortDate(through))}</strong> (${signed(total)}) na računu ${escapeHtml(account.name)}. Stanje tega računa je bilo do tega dne že usklajeno, zato bi ga uvoz spremenil. Uvozi samo, če res manjkajo in stanje ob uskladitvi ni bilo pravilno.</p>`;
  }).join("")}<button class="button secondary" type="button" data-action="skip-confirmed-rows">Ne uvozi teh vrstic</button></div>`;
}

function skipRowsBeforeConfirmedBalance() {
  const skip = new Set(rowsBeforeConfirmedBalance().flatMap((group) => group.rows.map((tx) => tx.index)));
  if (!skip.size) return;
  importDraft.rows = importDraft.rows.filter((_, index) => !skip.has(index));
  importDraft.transactions = [];
  rebuildImportDraft();
  importFilter = "all";
  render();
}

function importPreviewFilters() {
  const items = [
    ["all", "Vse transakcije"],
    ["unclear", "Samo nejasne"],
    ["duplicates", "Samo možni dvojniki"],
    ["transfers", "Samo interni transferji"],
  ];
  return `<div class="segmented">${items.map(([id, label]) => `<button class="${importFilter === id ? "active" : ""}" data-import-filter="${id}">${label}</button>`).join("")}</div>`;
}

function importPreviewTable() {
  const rows = filteredImportTransactions();
  if (!rows.length) return `<div class="empty">CSV nima zaznanih transakcij.</div>`;
  return `<table class="import-table"><thead><tr>
    <th>Datum</th><th>Opis</th><th>Znesek</th><th>Valuta</th><th>Tip</th><th>Skupina</th><th>Kategorija</th><th>Zaupanje</th><th>Zapomni</th><th>Račun</th><th>Status</th>
  </tr></thead><tbody>${rows.map((tx) => `<tr class="${tx.status === "možen dvojnik" ? "duplicate-row" : tx.status === "za pregled" ? "review-row" : ""}">
    <td class="it-date">${escapeHtml(tx.date)}</td>
    <td class="it-desc">${escapeHtml(tx.description)}</td>
    <td class="it-amount"><strong class="${tx.amount < 0 ? "negative" : "positive"}">${tx.amount < 0 ? "−" : "+"}${money(Math.abs(tx.amount))}</strong></td>
    <td class="it-meta">${escapeHtml(tx.currency)}</td>
    <td class="it-meta">${escapeHtml(tx.kind)}</td>
    <td class="it-meta">${escapeHtml(tx.categoryGroup || categoryGroupFor(tx.category))}</td>
    <td class="it-category"><select data-import-category="${tx.index}" aria-label="Kategorija">${visibleCategories(importCategories, tx.category).map((c) => option(c, tx.category)).join("")}</select></td>
    <td class="it-confidence"><span class="pill confidence-${tx.confidence}">${confidenceLevels[tx.confidence] || tx.confidence}</span><br><small>${escapeHtml(tx.ruleSource || "")}</small></td>
    <td class="it-remember${tx.manualChanged ? "" : " is-empty"}">${tx.manualChanged ? `<label class="remember-rule"><input type="checkbox" data-remember-rule="${tx.index}" ${tx.rememberRule ? "checked" : ""}> Zapomni</label>` : `<span class="muted">-</span>`}</td>
    <td class="it-meta">${escapeHtml(tx.account)}</td>
    <td class="it-status"><span class="pill ${tx.status === "možen dvojnik" ? "warning" : ""}">${escapeHtml(tx.status)}</span></td>
  </tr>`).join("")}</tbody></table>`;
}

function filteredImportTransactions() {
  if (!importDraft) return [];
  if (importFilter === "unclear") return importDraft.transactions.filter((tx) => tx.status === "za pregled" || tx.confidence === "low");
  if (importFilter === "duplicates") return importDraft.transactions.filter((tx) => tx.status === "možen dvojnik");
  if (importFilter === "transfers") return importDraft.transactions.filter((tx) => tx.status === "interni transfer");
  return importDraft.transactions;
}

function forgetDroppedStatementRows() {
  delete importDraft.closingBalances;
  delete importDraft.droppedRows;
}

function removeImportDuplicates() {
  if (!importDraft) return;
  rebuildImportDraft();
  const duplicateIndexes = new Set(importDraft.transactions.filter((tx) => tx.status === "možen dvojnik").map((tx) => tx.index));
  if (!duplicateIndexes.size) return;
  if (!confirm(`Iz predogleda uvoza izbrišem ${duplicateIndexes.size} ponavljajočih se transakcij?`)) return;
  // Dropped rows still count as statement rows, so the rows left are judged the same way as before.
  const dropped = { ...(importDraft.droppedKeyCounts || {}) };
  const droppedStamps = { ...(importDraft.droppedStampCounts || {}) };
  importDraft.transactions.filter((tx) => tx.storedDuplicate).forEach((tx) => {
    const key = transactionKey(tx);
    if (tx.storedDuplicate === "count") dropped[key] = (dropped[key] || 0) + 1;
    if (tx.storedDuplicate === "stamp") droppedStamps[`${key}|${tx.startedAt}`] = (droppedStamps[`${key}|${tx.startedAt}`] || 0) + 1;
  });
  importDraft.droppedKeyCounts = dropped;
  importDraft.droppedStampCounts = droppedStamps;
  importDraft.closingBalances ||= { own: statementBalances(), all: statementBalances({ includeOtherAccounts: true }) };
  importDraft.droppedRows = [
    ...(importDraft.droppedRows || []),
    ...importDraft.transactions.filter((tx) => duplicateIndexes.has(tx.index))
      .map((tx) => ({ account: tx.account, date: tx.date, startedAt: tx.startedAt || "", key: transactionKey(tx), lookalikeIds: tx.lookalikeIds || [], storedId: tx.manualTransferId || "",
        amount: tx.amount, savingsTransfer: Boolean(tx.pocket) && isSavingsProduct(tx.product) })),
  ];
  importDraft.rows = importDraft.rows.filter((_, index) => !duplicateIndexes.has(index));
  importDraft.transactions = [];
  rebuildImportDraft();
  importFilter = "all";
  render();
}

function importHistoryTable(history) {
  if (!history.length) return `<div class="empty">Ni uvozov.</div>`;
  return `<table><thead><tr><th>Datum uvoza</th><th>Datoteka</th><th>Zaznano</th><th>Uvoženo</th><th>Preskočeno</th></tr></thead><tbody>
    ${history.map((item) => `<tr><td>${new Date(item.importedAt).toLocaleString("sl-SI")}</td><td>${escapeHtml(item.fileName)}</td><td>${item.detected}</td><td>${item.imported}</td><td>${item.skippedDuplicates}</td></tr>`).join("")}
  </tbody></table>`;
}

function categoryRulesTable(rules) {
  if (!rules.length) return `<div class="empty">Ni shranjenih pravil. Ob ročni spremembi kategorije lahko označiš “Zapomni”.</div>`;
  return `<table><thead><tr><th>Ključna beseda</th><th>Kategorija</th><th>Podkategorija</th><th>Velja za</th><th>Ustvarjeno</th><th></th></tr></thead><tbody>
    ${rules.map((rule) => `<tr><td>${escapeHtml(rule.keyword)}${ruleIsIgnored(rule) ? ` <span class="muted">(se ne uporablja: splošna beseda ali kraj)</span>` : ""}</td><td>${escapeHtml(rule.category)}</td><td>${escapeHtml(rule.subcategory || "")}</td><td>${escapeHtml(rule.appliesTo || "oboje")}</td><td>${escapeHtml(rule.createdAt || "")}</td><td>${rowActionMenu("categoryRules", rule.id)}</td></tr>`).join("")}
  </tbody></table>`;
}
