// Settings pages: general, data, categories, sync, PWA install and profiles.
"use strict";

function settingsView() {
  const tabs = [
    ["general", "Splošno"],
    ["data", "Podatki"],
    ["categories", "Kategorije"],
    ["sync", "Sinhronizacija"],
    ...(currentProfile.role === "admin" ? [["profiles", "Profili"]] : []),
  ];
  if (!tabs.some(([id]) => id === settingsTab)) settingsTab = "general";
  const content = {
    general: settingsGeneralView,
    data: settingsDataView,
    categories: settingsCategoriesView,
    sync: settingsSyncView,
    profiles: () => adminProfilesView(),
  };
  return `<div class="settings-panel">
    <div class="settings-tabs">${tabs.map(([id, label]) => `<button class="${settingsTab === id ? "active" : ""}" type="button" data-settings-tab="${id}">${label}</button>`).join("")}</div>
    ${content[settingsTab]()}
  </div>`;
}

function settingsGeneralView() {
  return `${pwaInstallView()}
    ${simpleModeSettingsCard()}
    <div class="card profile-settings">
      <div class="card-header"><div><h3>Moj profil</h3><p>Prijavljen kot ${escapeHtml(currentProfile.name)}.</p></div><div class="profile-head-actions"><span class="pill">${currentProfile.role === "admin" ? "Skrbnik" : "Uporabnik"}</span><button class="button secondary" type="button" data-action="logout">${icon("logout")} Odjava</button></div></div>
      <div class="card-body"><form class="form-grid" data-change-profile-key>
        <label>Trenutni ključ<input type="password" name="currentKey" autocomplete="current-password" required></label>
        <label>Novi ključ<input type="password" name="newKey" autocomplete="new-password" minlength="4" required></label>
        <label>Ponovi novi ključ<input type="password" name="confirmKey" autocomplete="new-password" minlength="4" required></label>
        <div class="profile-form-action"><button class="button" type="submit">Spremeni ključ</button></div>
      </form></div>
    </div>
    <div class="card"><div class="card-header"><h3>Videz</h3></div><div class="card-body form-grid">
      <label>Tema<select data-setting="theme"><option value="light" ${state.settings.theme === "light" ? "selected" : ""}>Svetla</option><option value="dark" ${state.settings.theme === "dark" ? "selected" : ""}>Temna</option></select></label>
      ${currentProfile.role === "admin" ? `<label>Začetni mesec<input type="month" data-setting="startMonth" value="${state.settings.startMonth}"></label>` : ""}
    </div></div>
    ${currentProfile.role === "admin" ? roundUpSavingsSettingsView() : ""}`;
}

function settingsDataView() {
  const localBackupButton = currentProfile.role === "admin" && location.protocol.startsWith("http")
    ? `<button class="button secondary" data-action="local-backup">Shrani kopijo za namizno aplikacijo</button>`
    : "";
  return `<div class="card"><div class="card-header"><div><h3>Podatki in varnostne kopije</h3><p>Izvoz, obnovitev in začetni popis podatkov.</p></div></div><div class="card-body">
    <div class="settings-action-grid">
      <button class="button" data-action="create-backup">Ustvari kopijo</button>
      <button class="button secondary" data-action="export-json">Izvozi JSON</button>
      <button class="button secondary" data-action="export-csv">Izvozi CSV</button>
      ${localBackupButton}
      <label class="button secondary">Uvozi JSON<input type="file" accept="application/json" data-action="import-json" hidden></label>
      <button class="button secondary" data-nav="setup">Popis stanj in premoženja</button>
      ${currentProfile.role === "admin" ? `<button class="button secondary" data-action="repair-income-balances">Poveži prihodke brez računa</button>` : ""}
      ${currentProfile.role === "admin" && (state.monthClosures || []).length ? `<button class="button secondary" data-action="rebuild-all-closures">Preračunaj vse zaključene mesece</button>` : ""}
      ${currentProfile.role === "admin" ? `<button class="button secondary" data-action="relink-account-references">Popravi povezave na stare račune</button>` : ""}
    </div>
  </div></div>
  ${backupHistoryView()}
  <div class="card"><div class="card-body">
    <p class="settings-note">Uvoz bančnih/Revolut transakcij je zdaj dostopen prek gumba <strong>+ Dodaj → Uvozi transakcije</strong> na strani Transakcije.</p>
    <button class="button secondary" type="button" data-nav="imports">Odpri uvoz transakcij</button>
  </div></div>
  <div class="card danger-zone"><div class="card-header"><div><h3>Izbris vseh podatkov</h3><p>Izbriše vse vnose, račune in zaključke tega profila na vseh napravah. Pred tem se na tej napravi naredi kopija.</p></div></div><div class="card-body">
    <button class="button danger ghost" type="button" data-action="clear">Izbriši vse podatke</button>
  </div></div>`;
}

function categoryUsageCounts() {
  const counts = new Map();
  for (const item of [...(state.expenses || []), ...(state.incomes || [])]) {
    if (item.category) counts.set(item.category, (counts.get(item.category) || 0) + 1);
  }
  return counts;
}

function categoryVisibilityView() {
  const hidden = hiddenCategorySet();
  const counts = categoryUsageCounts();
  const chip = (category) => {
    const locked = ALWAYS_VISIBLE_CATEGORIES.has(category);
    const count = counts.get(category) || 0;
    return `<label class="category-toggle${hidden.has(category) ? " off" : ""}${locked ? " locked" : ""}" title="${locked ? "To kategorijo aplikacija potrebuje, zato je ni mogoče skriti." : ""}">
      <input type="checkbox" data-category-visibility="${escapeAttr(category)}" ${hidden.has(category) ? "" : "checked"} ${locked ? "disabled" : ""}>
      <span>${escapeHtml(category)}</span><small>${count ? `${count}×` : "neuporabljena"}</small>
    </label>`;
  };
  const expenseGroups = expenseCategoryGroups
    .map((group) => [group, expenseCategories.filter((category) => categoryGroupFor(category) === group)])
    .filter(([, categories]) => categories.length);
  const incomeList = incomeCategories.filter((category) => !expenseCategories.includes(category));
  return `<div class="card">
    <div class="card-header">
      <div><h3>Vidnost kategorij</h3><p>Izklopi kategorije, ki jih ne uporabljaš - izginejo iz izbirnih seznamov in samodejnega razvrščanja pri uvozu. Obstoječi vnosi ostanejo nespremenjeni in se še vedno štejejo v analitiko.</p></div>
      <span class="pill">${hidden.size ? `${hidden.size} ${["skritih", "skrita", "skriti", "skrite", "skrite"][hidden.size % 100 < 5 ? hidden.size % 100 : 0]}` : "vse vidne"}</span>
    </div>
    <div class="card-body">
      <div class="category-visibility">
        ${expenseGroups.map(([group, categories]) => `<section><strong>${escapeHtml(group)}</strong><div class="category-toggles">${categories.map(chip).join("")}</div></section>`).join("")}
        <section><strong>Prihodki</strong><div class="category-toggles">${incomeList.map(chip).join("")}</div></section>
      </div>
      ${hidden.size ? `<div class="actions" style="margin-top:14px"><button class="button secondary" type="button" data-action="show-all-categories">Pokaži vse kategorije</button></div>` : ""}
    </div>
  </div>`;
}

function settingsCategoriesView() {
  const plan = categoryMigrationPlan();
  return `${categoryVisibilityView()}
  <div class="card">
    <div class="card-header">
      <div><h3>Kategorije stroškov</h3><p>Skupine, kategorije in njihove podkategorije. Svojo podkategorijo dodaš v obrazcu stroška (»+ dodaj svojo«).</p></div>
      <span class="pill">${expenseCategoryGroups.length} skupin</span>
    </div>
    <div class="card-body">
      <div class="category-group-grid">${expenseCategoryGroups.map((group) => {
        const categories = expenseCategories.filter((category) => categoryGroupFor(category) === group);
        return `<article><strong>${escapeHtml(group)}</strong>${categories.map((category) => {
          const subcategories = subcategoriesFor(category);
          return `<span><b>${escapeHtml(category)}</b>${subcategories.length ? `: ${subcategories.map(escapeHtml).join(", ")}` : ""}</span>`;
        }).join("") || "<span>-</span>"}</article>`;
      }).join("")}</div>
    </div>
  </div>
  <div class="card">
    <div class="card-header">
      <div><h3>Prenos obstoječih vnosov</h3><p>Vnose prestavi v trenutno strukturo kategorij: opuščene kategorije (gorivo, telefon, kozmetika, spletni nakupi) dobijo novo mesto, podkategorije dobijo enoten zapis, ostanki prejšnje kategorije se odstranijo, prazne pa se dopolnijo po pravilih uvoza. Zneski, datumi, računi in opisi ostanejo nespremenjeni.</p></div>
      <span class="pill">${plan.totalChanges} sprememb</span>
    </div>
    <div class="card-body">
      <div class="category-migration-summary">
        <div><span>Stroški</span><strong>${plan.byCollection.expenses || 0}</strong></div>
        <div><span>Transakcije</span><strong>${plan.byCollection.transactions || 0}</strong></div>
        <div><span>Pravila</span><strong>${plan.byCollection.categoryRules || 0}</strong></div>
        <div><span>Drugo</span><strong>${(plan.byCollection.budgets || 0) + (plan.byCollection.recurringTransactions || 0) + (plan.byCollection.analysisTargets || 0)}</strong></div>
      </div>
      <div class="table-wrap" style="margin-top:14px">${categoryMigrationTable(plan)}</div>
      <div class="actions" style="margin-top:14px">
        <button class="button" type="button" data-action="apply-category-migration" ${plan.totalChanges ? "" : "disabled"}>Uporabi prenos</button>
      </div>
      <p class="settings-note">Pred uporabo se ustvari lokalna varnostna kopija. Zaključeni meseci se po prenosu preračunajo samo po kategorijah.</p>
    </div>
  </div>`;
}

const CATEGORY_MIGRATION_COLLECTIONS = ["expenses", "transactions", "budgets", "recurringTransactions", "analysisTargets", "categoryRules"];

// Old spellings and subcategories of earlier rules, and what they are called now.
const SUBCATEGORY_ALIASES = {
  "bencinski servis": "gorivo",
  bencin: "gorivo",
  parkirnina: "parkiranje",
  serivs: "servis",
  stroski: "stroški bloka",
  software: "programi/AI",
  storitve: "frizer",
  pregledi: "optika",
  "gradbeni material": "material",
  "zascitna oprema": "orodje",
  prevoz: "prevoz na potovanju",
  najem: "najem vozila",
};

// Expenses that were filed under an income category, and where they go now: they wait for the user
// (the ones from earlier were withPAY payments, which can be anything).
const EXPENSE_FOR_INCOME_CATEGORY = { "povračilo stroškov": { category: "za pregled", subcategory: "" } };

// Subcategory names of the expense structure (also older ones): on a category that does not have them,
// they are what was left from an earlier category.
const EXPENSE_SUBCATEGORY_NAMES = new Set([
  ...Object.values(expenseSubcategories).flat(),
  ...Object.keys(SUBCATEGORY_ALIASES),
  "gostinstvo", "zavarovanje", "agencija", "oprema doma",
].map((name) => normalizeText(name)));

// Where a record goes in the current structure: a retired category moves; on a category with
// subcategories the subcategory takes its spelling there, else the rules' one for the text, else none;
// on other categories a subcategory of the expense structure is dropped.
function migratedCategory(item, collection = "expenses") {
  let subcategory = String(item.subcategory || "").trim();
  // Income, money in and income rules keep their category; only expense leftovers are dropped.
  const moneyIn = (collection === "transactions" && Number(item.amount || 0) >= 0)
    || (collection === "recurringTransactions" && item.kind === "prihodek")
    || (collection === "categoryRules" && item.appliesTo === "prihodki");
  const text = item.originalDescription || item.name || item.description || item.keyword || "";
  // Money out under an income category: the shop the rules know for sure, else its listed place.
  // A rule moves only when it is for expenses alone: one for both directions also files paybacks.
  // A rule on a word that is never used (e.g. PLACANO) stays as it is, for the user to delete.
  const expensesOnly = collection !== "categoryRules" || (item.appliesTo === "stroški" && !ruleIsIgnored(item));
  const expenseSide = !moneyIn && expensesOnly && EXPENSE_FOR_INCOME_CATEGORY[item.category];
  if (expenseSide) {
    const sure = matchRule(text, SYSTEM_EXPENSE_RULES);
    const next = sure?.confidence === "high" ? sure : expenseSide;
    return { category: next.category, subcategory: next.subcategory, categoryGroup: categoryGroupFor(next.category) };
  }
  if (moneyIn || !(expenseCategories.includes(item.category) || RETIRED_EXPENSE_CATEGORIES[item.category])) {
    if (EXPENSE_SUBCATEGORY_NAMES.has(normalizeText(subcategory).trim())) subcategory = "";
    return { category: item.category, subcategory, categoryGroup: categoryGroupFor(item.category) };
  }
  const retired = RETIRED_EXPENSE_CATEGORIES[item.category];
  let category = retired ? retired.category : item.category;
  if (retired?.subcategory) subcategory = retired.subcategory;
  // "drugo" is what is left over: a text the rules know for sure goes to its category (e.g. Parkirnina → avto).
  const sure = category === "drugo" && matchRule(text, SYSTEM_EXPENSE_RULES);
  if (sure?.confidence === "high") ({ category, subcategory } = sure);
  // Earlier rules filed taxis and Bolt under potovanja · prevoz; now they are prevoz (travel buses stay).
  const local = category === "potovanja" && normalizeText(subcategory) === "prevoz" && matchRule(text, SYSTEM_EXPENSE_RULES);
  if (local?.category === "prevoz") ({ category, subcategory } = local);
  if (expenseSubcategories[category]) {
    const alias = SUBCATEGORY_ALIASES[normalizeText(subcategory).trim()];
    subcategory = subcategoryInCategory(category, subcategory)
      || (alias && subcategoryInCategory(category, alias))
      || subcategoryForCategory(text, category, "");
  } else if (EXPENSE_SUBCATEGORY_NAMES.has(normalizeText(subcategory).trim())) {
    subcategory = "";
  }
  // Retired online shopping has no category any more: on "drugo" it waits for the user to file it.
  if (item.category === "spletni nakupi") subcategory = "za pregled";
  return { category, subcategory, categoryGroup: categoryGroupFor(category) };
}

// Budgets and analysis targets are one per category: ones that land on the same category are added up.
const MERGED_PER_CATEGORY = { budgets: "monthlyAmount", analysisTargets: "targetShare" };

function mergeSameCategory(collection, list) {
  const field = MERGED_PER_CATEGORY[collection];
  if (!field) return list;
  const kept = new Map();
  for (const item of list) {
    const first = kept.get(item.category);
    if (first) first[field] = Number(first[field] || 0) + Number(item[field] || 0);
    else kept.set(item.category, { ...item });
  }
  return [...kept.values()];
}

function categoryMigrationPlan() {
  const rows = [];
  const byCollection = {};
  for (const collection of CATEGORY_MIGRATION_COLLECTIONS) {
    const taken = new Set();
    for (const item of state[collection] || []) {
      if (!item.category) continue;
      const next = migratedCategory(item, collection);
      if (MERGED_PER_CATEGORY[collection]) {
        if (taken.has(next.category)) next.merged = true;
        taken.add(next.category);
      }
      const groupChanges = collection !== "categoryRules" || item.categoryGroup;
      if (!next.merged && next.category === item.category && next.subcategory === (item.subcategory || "") && (!groupChanges || next.categoryGroup === item.categoryGroup)) continue;
      byCollection[collection] = (byCollection[collection] || 0) + 1;
      rows.push({
        collection,
        id: item.id,
        name: item.name || item.description || item.keyword || item.category,
        date: item.date || "",
        from: { category: item.category, subcategory: item.subcategory || "" },
        next,
      });
    }
  }
  return { rows, byCollection, totalChanges: rows.length };
}

function categoryMigrationTable(plan) {
  if (!plan.rows.length) return `<div class="notice-good">Vsi vnosi so že v trenutni strukturi kategorij.</div>`;
  const label = ({ category, subcategory }) => `${escapeHtml(category)}${subcategory ? ` · <small>${escapeHtml(subcategory)}</small>` : ""}`;
  const rows = [...plan.rows].sort((a, b) => a.collection.localeCompare(b.collection) || String(b.date).localeCompare(String(a.date)));
  return `<table><thead><tr><th>Tip</th><th>Vnos</th><th>Prej</th><th>Potem</th></tr></thead><tbody>
    ${rows.map((row) => `<tr><td>${escapeHtml(collectionLabel(row.collection))}</td><td>${escapeHtml(row.name || "-")}${row.date ? ` <small class="muted">${escapeHtml(row.date)}</small>` : ""}</td><td>${label(row.from)}</td><td><strong>${label(row.next)}</strong>${row.next.merged ? " <small>(prišteto k obstoječemu)</small>" : ""}</td></tr>`).join("")}
  </tbody></table>`;
}

function collectionLabel(collection) {
  const labels = {
    expenses: "Strošek",
    transactions: "Transakcija",
    budgets: "Budget",
    recurringTransactions: "Ponavljajoče",
    analysisTargets: "Cilj analitike",
    categoryRules: "Pravilo",
  };
  return labels[collection] || collection;
}

function applyCategoryMigration() {
  const plan = categoryMigrationPlan();
  if (!plan.totalChanges) return;
  if (!confirm(`Prestavim ${plan.totalChanges} vnosov v novo strukturo kategorij?`)) return;
  createBackup("pred prenosom kategorij", state);
  const changes = new Map(plan.rows.map((row) => [`${row.collection}:${row.id}`, row.next]));
  for (const collection of CATEGORY_MIGRATION_COLLECTIONS) {
    state[collection] = (state[collection] || []).map((item) => {
      const next = changes.get(`${collection}:${item.id}`);
      if (!next) return item;
      const moved = { ...item, category: next.category, subcategory: next.subcategory };
      return collection === "categoryRules" && !item.categoryGroup ? moved : { ...moved, categoryGroup: next.categoryGroup };
    });
    state[collection] = mergeSameCategory(collection, state[collection]);
  }
  const retired = (category) => RETIRED_EXPENSE_CATEGORIES[category]?.category || category;
  state.incomes = (state.incomes || []).map((income) => (RETIRED_EXPENSE_CATEGORIES[income.reimbursementCategory]
    ? { ...income, reimbursementCategory: retired(income.reimbursementCategory) } : income));
  state.settings.lastExpenseCategory = retired(state.settings.lastExpenseCategory || "") || state.settings.lastExpenseCategory;
  state.settings.hiddenCategories = [...hiddenCategorySet()].filter((category) => !RETIRED_EXPENSE_CATEGORIES[category]);
  refreshAllClosedMonthCategoryAnalytics("Prenos kategorij");
  save();
  render();
}

function refreshAllClosedMonthCategoryAnalytics(reason) {
  const closures = [...(state.monthClosures || [])];
  closures.forEach((closure) => rebuildMonthClosure(Number(closure.month), Number(closure.year), reason));
}

function backupHistoryView() {
  const backups = backupHistory();
  return `<div class="card"><div class="card-header"><div><h3>Zadnje različice</h3><p>Samodejna dnevna in ročno ustvarjena stanja te naprave.</p></div><span class="pill">${backups.length} ${backups.length % 100 === 1 ? "kopija" : backups.length % 100 === 2 ? "kopiji" : [3, 4].includes(backups.length % 100) ? "kopije" : "kopij"}</span></div><div class="card-body">
    ${backups.length ? `<div class="backup-list">${backups.map((backup) => `<article class="backup-row">
      <div><strong>${formatSyncTime(backup.createdAt)}</strong><span>${escapeHtml(backup.reason || "kopija")} · ${escapeHtml(backup.summary || "")}</span></div>
      <div class="actions"><button class="button secondary" type="button" data-restore-backup="${escapeAttr(backup.id)}">Obnovi</button><button class="icon-btn" type="button" title="Izbriši kopijo" data-delete-backup="${escapeAttr(backup.id)}">X</button></div>
    </article>`).join("")}</div>` : `<div class="empty">Varnostna kopija bo ustvarjena ob prvi dnevni uporabi ali ročno.</div>`}
  </div></div>`;
}

// Users only check, send and fetch; the connection itself (address, key, disconnect) is the admin's.
function settingsSyncView() {
  const sheets = googleSheetsConfig();
  const serverManagedAuth = hasServerManagedCloudAuth();
  const canEditConnection = currentProfile?.role === "admin";
  return `<div class="card cloud-settings">
    <div class="card-header"><div><h3>Google Sheets</h3><p>Sinhronizacija med napravami.</p></div><span class="sync-badge ${cloudStatus.state}">${cloudStatus.state === "success" ? "Povezano" : cloudStatus.state === "pending" ? "Povezujem" : "Preveri povezavo"}</span></div>
    <div class="card-body">
      <div class="sync-status ${cloudStatus.state}"><span class="sync-dot"></span><div><strong>${escapeHtml(cloudStatus.message)}</strong></div></div>
      <form class="form-grid" data-google-sheets-form>
        ${canEditConnection ? `<label class="full">URL spletne aplikacije<input type="url" name="endpoint" value="${escapeAttr(sheets.endpoint)}" placeholder="https://script.google.com/macros/s/.../exec"></label>
        <label class="full">Sinhronizacijski ključ<input type="password" name="syncKey" value="${escapeAttr(sheets.syncKey)}" autocomplete="off" placeholder="${serverManagedAuth ? "Nastavljen v okolju" : "Enak ključ kot v Apps Script kodi"}" ${serverManagedAuth ? "" : "required"}></label>` : ""}
        <div class="full cloud-actions"><button class="button" type="submit">Preveri povezavo</button>${sheets.enabled ? `<button class="button secondary" type="button" data-action="cloud-pull">Prenesi</button><button class="button secondary" type="button" data-action="cloud-push">Pošlji</button>${canEditConnection ? `<button class="button danger ghost" type="button" data-action="cloud-disconnect">Odklopi</button>` : ""}` : ""}</div>
      </form>
      <p class="settings-note">${canEditConnection
        ? `Ta povezava velja samo za profil ${escapeHtml(currentProfile.name)}. Samodejna sinhronizacija deluje po vsaki spremembi; profili se med seboj ne prepisujejo.`
        : sheets.enabled
          ? "Spremembe se same pošljejo po vsakem vnosu. Prenesi prinese podatke iz drugih naprav, Pošlji pa pošlje podatke s te naprave."
          : "Sinhronizacija na tej napravi še ni nastavljena. Nastavi jo skrbnik."}</p>
    </div>
  </div>`;
}


function roundUpSavingsSettingsView() {
  const bank = (state.accounts || []).find((account) => canonicalAssetKey(account) === "banka");
  const savings = roundUpSavingsAccount();
  const savingsOptions = (state.accounts || [])
    .filter((account) => canonicalAssetKey(account) === "varcevalni")
    .map((account) => `<option value="${escapeAttr(account.id)}" ${account.id === (state.settings.roundUpSavingsAccountId || savings?.id) ? "selected" : ""}>${escapeHtml(account.name)} · ${money(account.balance)}</option>`)
    .join("");
  const status = state.settings.roundUpBankExpenses
    ? bank && savings
      ? `Aktivno: stroški iz računa ${escapeHtml(bank.name)} se zaokrožijo navzgor, razlika gre na ${escapeHtml(savings.name)}.`
      : "Aktivirano, vendar manjka bančni ali varčevalni račun."
    : "Izklopljeno. Stanja računov se spreminjajo samo za realni znesek stroška.";
  return `<div class="card savings-rule-card">
    <div class="card-header">
      <div><h3>Zaokroževanje bančnih stroškov</h3><p>${status}</p></div>
      <span class="sync-badge ${state.settings.roundUpBankExpenses ? "success" : "local"}">${state.settings.roundUpBankExpenses ? "Aktivno" : "Izklopljeno"}</span>
    </div>
    <div class="card-body form-grid">
      <label class="toggle-row full">
        <input type="checkbox" data-setting="roundUpBankExpenses" ${state.settings.roundUpBankExpenses ? "checked" : ""}>
        <span>Za stroške na bančnem računu zaokroži dvig na poln evro</span>
      </label>
      <label class="full">Varčevalni račun
        <select data-setting="roundUpSavingsAccountId" ${savingsOptions ? "" : "disabled"}>
          ${savingsOptions || `<option value="">Najprej dodaj varčevalni račun</option>`}
        </select>
      </label>
      <p class="settings-note full">Primer: strošek 3,75 € ostane zabeležen kot 3,75 €, bančni račun se zmanjša za 4,00 €, 0,25 € pa se prišteje varčevalnemu računu.</p>
    </div>
  </div>`;
}

function isStandalonePwa() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function pwaInstallView() {
  const installed = isStandalonePwa();
  const status = installed
    ? "Aplikacija je nameščena in se odpira samostojno."
    : isIosDevice()
      ? "V Safariju tapni Deli in nato Dodaj na začetni zaslon."
      : "Namesti Financo na napravo za hitrejši dostop in celozaslonski prikaz.";
  return `<div class="card install-card">
    <div class="card-header">
      <div><h3>Financa na tej napravi</h3><p>${status}</p></div>
      <span class="sync-badge ${installed ? "success" : "local"}">${installed ? "Nameščeno" : "Ni nameščeno"}</span>
    </div>
    <div class="card-body install-card-body">
      <div class="install-icon"><img src="./icons/icon-192.png" alt=""></div>
      <div>
        <strong>${installed ? "Pripravljeno za uporabo" : "Namesti aplikacijo"}</strong>
        <p>Podatki ostanejo ločeni po profilu. Osnovni vmesnik deluje tudi brez povezave, sinhronizacija pa se nadaljuje, ko je internet znova na voljo.</p>
      </div>
      ${installed ? "" : `<button class="button" type="button" data-action="install-pwa">Namesti</button>`}
    </div>
  </div>`;
}

async function installPwa() {
  if (isStandalonePwa()) return;
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    render();
    return;
  }
  if (isIosDevice()) {
    alert("V Safariju tapni gumb Deli, nato izberi »Dodaj na začetni zaslon«.");
    return;
  }
  alert("V meniju brskalnika izberi »Namesti aplikacijo« ali »Dodaj na začetni zaslon«.");
}

function adminProfilesView() {
  return `<div class="card profile-admin">
    <div class="card-header">
      <div><h3>Uporabniški profili</h3><p>Vsak profil ima svoj ključ in popolnoma ločene finančne podatke.</p></div>
      <div class="actions"><button class="icon-btn top-icon" type="button" title="Sinhroniziraj profile" aria-label="Sinhroniziraj profile" data-action="sync-profiles">${icon("sync")}</button><span class="pill">${profiles.filter((profile) => profile.active !== false).length} aktivnih</span></div>
    </div>
    <div class="card-body">
      <form class="profile-create" data-create-profile>
        <label>Ime profila<input name="name" type="text" placeholder="npr. Ana" required></label>
        <label>Začetni ključ<input name="key" type="password" minlength="4" autocomplete="new-password" required></label>
        <button class="button" type="submit">Dodaj profil</button>
      </form>
      <div class="profile-list">
        ${profiles.map((profile) => `<article class="profile-row ${profile.active === false ? "inactive" : ""}">
          <div class="avatar">${profileInitials(profile.name)}</div>
          <div class="profile-row-main">
            <strong>${escapeHtml(profile.name)}</strong>
            <span>${profile.role === "admin" ? "Skrbnik" : "Uporabnik"} · ${profile.active === false ? "neaktiven" : "aktiven"}</span>
          </div>
          ${profile.id !== currentProfile.id ? profileActionMenu(profile) : `<span class="pill">Trenutni profil</span>`}
        </article>`).join("")}
      </div>
    </div>
  </div>`;
}

function profileActionMenu(profile) {
  const key = `profile:${profile.id}`;
  return `<div class="row-menu-wrap">
    <button class="icon-btn row-menu-trigger" type="button" title="Več možnosti" aria-label="Več možnosti" data-row-menu="${escapeAttr(key)}">${icon("more")}</button>
    ${rowMenuOpen === key ? `<div class="row-menu">
      <button type="button" data-reset-profile-key="${escapeAttr(profile.id)}">Ponastavi ključ</button>
      <button type="button" data-toggle-profile="${escapeAttr(profile.id)}">${profile.active === false ? "Aktiviraj" : "Deaktiviraj"}</button>
      <button class="danger-text" type="button" data-delete-profile="${escapeAttr(profile.id)}">Izbriši</button>
    </div>` : ""}
  </div>`;
}
