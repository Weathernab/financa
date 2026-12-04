// Start-up: version, shared state, event bindings.
"use strict";

const APP_VERSION = "132";

// Shared state. profiles, currentProfile, state, backendConfig, active and sessionCredentialHash are set in startApp.
let profiles;
let currentProfile;
// The import preview runs the import on a copy of the data (see importBalancePreview).
let importDryRun = false;
let importPreviewCache = { key: "", report: null };
let state;
let backendConfig;
let active;
let modal = null;
let addMenuOpen = false;
let rowMenuOpen = "";
let settingsTab = "general";
let authMessage = "";
let loginPending = false;
let sessionCredentialHash;
let importDraft = null;
let importFilter = "all";
let filters = { month: currentMonth, year: currentYear, category: "", source: "", account: "" };
let cloudReady = false;
let cloudSaveTimer = null;
let cloudRetryTimer = null;
let cloudSyncInFlight = false;
let cloudAutoSyncPaused = false;
let cloudPendingSave = false;
let lastRemoteProfileCount = null;
let profileRegistrySupported = null;
let cloudStatus = { state: "local", message: "Podatki so shranjeni lokalno." };
// True while the app loads the newest data after opening a profile; the screen may still change.
let initialSyncRunning = false;
let lastCloudPayload = "";
let deferredInstallPrompt = null;
let mobileNavScrollLeft = 0;

// Binds a handler to every element matching the selector: handler(element, event).
function bindEach(selector, type, handler) {
  document.querySelectorAll(selector).forEach((element) => element.addEventListener(type, (event) => handler(element, event)));
}

// Binds a form's submit: the default submit is stopped and handler gets the form values (and the form).
function onSubmit(selector, handler) {
  bindEach(selector, "submit", (form, event) => {
    event.preventDefault();
    return handler(Object.fromEntries(new FormData(form).entries()), form);
  });
}

// Buttons with data-action="name" that call one function.
const CLICK_ACTIONS = {
  logout,
  close: closeModal,
  "close-month": openMonthCloseModal,
  "skip-confirmed-rows": skipRowsBeforeConfirmedBalance,
  "install-pwa": installPwa,
  "sync-profiles": forceSyncProfiles,
  "fill-current-setup": () => render(),
  "remove-import-duplicates": removeImportDuplicates,
  "confirm-import": confirmImportDraft,
  "undo-last-import": undoLastImport,
  "apply-category-migration": applyCategoryMigration,
  "export-json": () => download("finance-dashboard.json", JSON.stringify(state, null, 2), "application/json"),
  "export-csv": () => download("finance-dashboard.csv", csvExport(), "text/csv"),
  "cloud-pull": () => pullGoogleSheets({ confirmOverwrite: true }),
  "cloud-push": () => pushGoogleSheets({ confirmOverwrite: true }),
  "link-review-reimbursements": () => openReimbursementDialog(reviewReimbursements().map((tx) => ({ kind: "tx", id: tx.id }))),
};

// Buttons with data-name="value" that call one function with the value.
const VALUE_ACTIONS = {
  nav: setActive,
  "unusual-oneoff": markExpenseOneOff,
  "unusual-dismiss": dismissUnusualExpense,
  "create-recurring": createRecurringTransaction,
  "duplicate-transaction": duplicateTransaction,
  "recurring-from-transaction": createRecurringFromTransaction,
  "reset-profile-key": resetProfileKey,
  "toggle-profile": toggleProfile,
  "delete-profile": openDeleteProfileModal,
  "reimbursement-dismiss": dismissPossibleReimbursement,
  "health-ok": markHealthReviewed,
  "shared-expense": openSharedExpenseModal,
  "expense-paybacks": openExpensePaybacksDialog,
  "shared-settle": settleSharedExpense,
  "rule-from-transaction": rememberRuleFromTransaction,
  "restore-backup": restoreBackup,
  "simple-month": (value) => shiftFilterMonth(Number(value)),
  "simple-mode": (value) => setSimpleMode(value === "on"),
  "link-reimbursement": (id) => openReimbursementDialog([{ kind: "income", id }]),
};

function bind() {
  const mobileNav = document.querySelector(".sidebar .nav");
  if (mobileNav) {
    mobileNav.addEventListener("scroll", () => {
      mobileNavScrollLeft = mobileNav.scrollLeft;
    }, { passive: true });
  }
  Object.entries(CLICK_ACTIONS).forEach(([name, action]) => bindEach(`[data-action='${name}']`, "click", () => action()));
  Object.entries(VALUE_ACTIONS).forEach(([name, action]) => bindEach(`[data-${name}]`, "click", (element) => action(element.getAttribute(`data-${name}`))));
  onSubmit("[data-login-form]", (values) => loginWithKey(values.key));
  bindEach("[data-add]", "click", (btn) => {
    addMenuOpen = false;
    openModal(btn.dataset.add, btn.textContent.trim());
  });
  bindEach("[data-action='toggle-add-menu']", "click", () => {
    addMenuOpen = !addMenuOpen;
    rowMenuOpen = "";
    render();
  });
  bindEach("[data-row-menu]", "click", (btn) => {
    rowMenuOpen = rowMenuOpen === btn.dataset.rowMenu ? "" : btn.dataset.rowMenu;
    addMenuOpen = false;
    render();
  });
  bindEach("[data-category-visibility]", "change", (checkbox) => {
    setCategoryHidden(checkbox.dataset.categoryVisibility, !checkbox.checked);
    save();
    render();
  });
  bindEach("[data-action='show-all-categories']", "click", () => {
    state.settings.hiddenCategories = [];
    save();
    render();
  });
  bindEach("[data-settings-tab]", "click", (btn) => {
    settingsTab = btn.dataset.settingsTab;
    render();
  });
  bindEach("[data-action='cloud-status']", "click", () => {
    settingsTab = "sync";
    setActive("settings");
  });
  bindEach("[data-edit]", "click", (btn) => {
    const [collection, id] = btn.dataset.edit.split(":");
    const item = state[collection].find((row) => row.id === id);
    if (collection === "transactions" && item?.balanceAdjustment) {
      alert("Uskladitve stanja ni mogoče urejati. Če ni pravilna, jo izbriši - stanje računa se povrne.");
      return;
    }
    if (collection === "transactions" && item?.transferManaged) {
      openModal("transfers", "Prenos med računi", item);
      return;
    }
    openModal(collection, collection, item);
  });
  bindEach("[data-delete]", "click", (btn) => {
    const [collection, id] = btn.dataset.delete.split(":");
    removeItem(collection, id);
  });
  bindEach("[data-filter]", "input", (input) => {
    const numericFilters = ["month", "year"];
    filters[input.dataset.filter] = numericFilters.includes(input.dataset.filter) ? Number(input.value) : input.value;
    render();
  });
  bindEach("[data-setting]", "input", (input) => {
    state.settings[input.dataset.setting] = input.type === "checkbox" ? input.checked : input.value;
    save();
    render();
  });
  bindEach("[data-action='set-closure-net-worth']", "click", () => {
    const month = Number(filters.month);
    const year = Number(filters.year);
    const current = snapshotForMonth(month, year);
    const assets = promptEuroAmount(`Premoženje na koncu meseca ${monthLabel(month, year)} (€):`, current?.assets);
    if (assets === null) return;
    const liabilities = promptEuroAmount(`Obveznosti na koncu meseca ${monthLabel(month, year)} (€):`, current?.liabilities);
    if (liabilities === null) return;
    if (!confirm(`Neto vrednost za ${monthLabel(month, year)}: ${money(assets - liabilities)}. Shranim?`)) return;
    setClosedMonthNetWorth(month, year, assets, liabilities);
    save();
    render();
  });
  bindEach("[data-action='rebuild-month-closure']", "click", () => {
    const month = Number(filters.month);
    const year = Number(filters.year);
    if (!confirm(`Ponovno izračunam analitiko zaključka za ${monthLabel(month, year)} iz trenutnih podatkov? Popravki vnosov v tem mesecu se v neto vrednost že prištejejo sami; če je neto vrednost napačna, uporabi "Popravi neto vrednost". Pred tem bo ustvarjena varnostna kopija.`)) return;
    refreshClosedMonthsAfterCorrection([{ month, year, key: `${year}-${pad(month)}` }], `Ročni popravek zaključka za ${monthLabel(month, year)}`);
    save();
    render();
  });
  onSubmit("[data-close-month-form]", (values) => closeMonth(values));
  bindEach("[data-recurring-expense-toggle]", "change", (toggle) => {
    const container = toggle.closest(".recurring-expense-option");
    const dayField = container?.querySelector("[data-recurring-expense-day]");
    const dayInput = dayField?.querySelector("input");
    if (!dayField || !dayInput) return;
    dayField.hidden = !toggle.checked;
    dayInput.disabled = !toggle.checked;
    if (toggle.checked) dayInput.focus();
  });
  document.querySelectorAll("[data-simple-entry-form]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());
      if (!values.category) {
        const error = form.querySelector("[data-simple-error]");
        if (error) error.hidden = false;
        return;
      }
      saveSimpleEntry(values);
    });
    const accountSelect = form.querySelector("[data-simple-account]");
    let accountTouched = false;
    accountSelect?.addEventListener("change", () => { accountTouched = true; });
    let accountByCategory = {};
    try { accountByCategory = JSON.parse(form.dataset.categoryAccounts || "{}"); } catch {}
    form.querySelectorAll("input[name='category']").forEach((radio) => radio.addEventListener("change", () => {
      const error = form.querySelector("[data-simple-error]");
      if (error) error.hidden = true;
      const usual = accountByCategory[radio.value];
      if (!accountTouched && accountSelect && usual && [...accountSelect.options].some((item) => item.value === usual)) accountSelect.value = usual;
    }));
  });
  bindEach("[data-simple-kind]", "click", (btn) => {
    const amount = btn.closest("form")?.elements?.amount?.value || "";
    modal = { ...modal, item: { kind: btn.dataset.simpleKind, amount } };
    render();
  });
  bindEach("[data-month-today]", "click", () => {
    filters.month = currentMonth;
    filters.year = currentYear;
    render();
  });
  onSubmit("[data-quick-entry-form]", (values) => saveQuickEntry(values));
  bindEach("[data-quick-entry-form] select[name='kind']", "change", (select) => updateQuickEntryCategories(select.form));
  bindEach("[data-quick-preset]", "click", (btn) => {
    const tx = (state.transactions || []).find((item) => item.id === btn.dataset.quickPreset);
    const form = btn.closest("form");
    if (!tx || !form) return;
    form.elements.kind.value = Number(tx.amount || 0) < 0 ? "strošek" : "prihodek";
    updateQuickEntryCategories(form, tx.category || "drugo");
    form.elements.amount.value = Math.abs(Number(tx.amount || 0));
    form.elements.description.value = tx.description || "";
    form.elements.account.value = tx.account || "";
  });
  bindEach("[data-action='theme']", "click", () => {
    state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
    save();
    render();
  });
  onSubmit("form[data-form]", (values, form) => upsert(form.dataset.form, values));
  bindEach("form[data-form] select[name='category']", "change", (select) => {
    const group = select.form?.querySelector("select[name='categoryGroup']");
    const next = categoryGroupFor(select.value);
    if (group && [...group.options].some((item) => item.value === next)) group.value = next;
    // Another category's subcategories: the text's usual one for the new category, or the old one if it has it.
    const subcategory = select.form?.querySelector("[data-subcategory-select]");
    if (subcategory) {
      const text = select.form.elements.name?.value || select.form.elements.description?.value || select.form.elements.keyword?.value || "";
      subcategory.innerHTML = subcategoryOptionsHtml(select.value, subcategoryForCategory(text, select.value, subcategory.value));
    }
    const reimbursement = select.form?.querySelector("[data-reimbursement-fields]");
    if (reimbursement) {
      const active = select.value === REIMBURSEMENT_CATEGORY;
      reimbursement.hidden = !active;
      reimbursement.querySelectorAll("select").forEach((field) => { field.disabled = !active; });
    }
  });
  bindEach("[data-subcategory-select]", "focus", (select) => { select.dataset.previous = select.value; });
  bindEach("[data-subcategory-select]", "change", (select) => {
    if (select.value !== ADD_SUBCATEGORY) return;
    const category = select.form?.elements.category?.value || "";
    const added = addCustomSubcategory(category, prompt(`Nova podkategorija za "${category}":`) || "");
    select.innerHTML = subcategoryOptionsHtml(category, added || select.dataset.previous || "");
  });
  onSubmit("[data-google-sheets-form]", async (formValues, form) => {
    // Without the address fields (user profiles) the check runs with the saved connection.
    const saved = googleSheetsConfig();
    const values = form.querySelector("[name='endpoint']") ? formValues : { endpoint: saved.endpoint, syncKey: saved.syncKey };
    cloudReady = false;
    saveGoogleSheetsConfigForCurrentProfile(values);
    cloudAutoSyncPaused = false;
    const config = googleSheetsConfig();
    if (!hasValidSyncKey(config) && !hasServerManagedCloudAuth()) {
      cloudStatus = { state: "error", message: "Izberi dolg zasebni ključ in istega vpiši tudi v Code.gs." };
      render();
      return;
    }
    const endpointError = googleSheetsEndpointError(config.endpoint);
    if (endpointError) {
      cloudStatus = { state: "error", message: endpointError };
      cloudAutoSyncPaused = true;
      render();
      return;
    }
    try {
      cloudAutoSyncPaused = true;
      await testGoogleSheetsConnection();
      cloudReady = true;
      cloudAutoSyncPaused = false;
      lastCloudPayload = cloudPayload();
      cloudStatus = { state: "success", message: `Povezava je preverjena za profil "${currentProfile.name}". Podatki tega profila se sinhronizirajo loceno.` };
      if (hasPendingCloudSave()) queueCloudSave();
      render();
    } catch {
      cloudReady = true;
      render();
    }
  });
  onSubmit("[data-change-profile-key]", (values) => changeCurrentProfileKey(values));
  onSubmit("[data-create-profile]", (values) => createUserProfile(values));
  onSubmit("[data-delete-profile-form]", (values, form) => deleteUserProfile(form.dataset.deleteProfileForm, values));
  onSubmit("[data-setup-form]", (values, form) => saveSetupMode(form));
  bindEach("[data-action='save-setup']", "click", () => {
    const form = document.querySelector("[data-setup-form]");
    if (form) saveSetupMode(form);
  });
  bindEach("[data-action='add-setup-vehicle']", "click", () => {
    const list = document.querySelector("[data-setup-vehicles]");
    if (list) list.insertAdjacentHTML("beforeend", setupVehicleField());
    bindSetupVehicleRemove();
  });
  bindSetupVehicleRemove();
  bindEach("[data-action='import-json']", "change", async (importInput) => {
    const file = importInput.files[0];
    if (!file) return;
    try {
      const incoming = importedState(JSON.parse(await file.text()));
      const incomingTime = timestampValue(incoming.meta?.updatedAt);
      const currentTime = timestampValue(state.meta?.updatedAt);
      if (incomingTime && currentTime && incomingTime < currentTime && !confirm("Uvožena datoteka je starejša od trenutnih podatkov. Vseeno nadaljujem?")) return;
      createBackup("pred JSON uvozom", state);
      state = incoming;
      save();
      render();
    } catch {
      alert("Datoteke ni bilo mogoče uvoziti. Preveri, ali vsebuje veljaven izvoz aplikacije.");
      importInput.value = "";
    }
  });
  bindEach("[data-action='import-revolut-csv']", "change", async (revolutInput) => {
    const file = revolutInput.files[0];
    if (!file) return;
    await loadRevolutCsv(file);
  });
  bindEach("[data-map]", "change", (select) => {
    importDraft.mapping[select.dataset.map] = select.value;
    forgetDroppedStatementRows();
    rebuildImportDraft();
    render();
  });
  bindEach("[data-import-account]", "change", (input) => {
    importDraft.account = input.value || "Revolut";
    forgetDroppedStatementRows();
    rebuildImportDraft();
    render();
  });
  bindEach("[data-import-category]", "change", (select) => {
    const tx = importDraft.transactions[Number(select.dataset.importCategory)];
    tx.category = select.value;
    tx.categoryGroup = categoryGroupFor(tx.category);
    tx.subcategory = subcategoryForCategory(tx.description, tx.category, tx.subcategory);
    tx.confidence = "manual";
    tx.ruleSource = "ročno potrjeno";
    tx.manualChanged = true;
    rebuildImportDraft();
    render();
  });
  bindEach("[data-remember-rule]", "change", (checkbox) => {
    const tx = importDraft.transactions[Number(checkbox.dataset.rememberRule)];
    tx.rememberRule = checkbox.checked;
    render();
  });
  bindEach("[data-import-reconcile]", "change", (checkbox) => {
    if (importDraft) importDraft.reconcile = checkbox.checked;
  });
  bindEach("[data-review-category]", "change", (select) => confirmReviewCategory(select.dataset.reviewCategory, select.value));
  bindEach("[data-review-confirm]", "click", (btn) => {
    const select = document.querySelector(`[data-review-category="${CSS.escape(btn.dataset.reviewConfirm)}"]`);
    const tx = (state.transactions || []).find((item) => item.id === btn.dataset.reviewConfirm);
    confirmReviewCategory(btn.dataset.reviewConfirm, select?.value || tx?.category);
  });
  bindEach("[data-simple-review]", "click", (btn) => confirmReviewCategory(btn.dataset.simpleReview, btn.dataset.category));
  onSubmit("[data-link-reimbursement-form]", (values) => saveReimbursementLink(values));
  bindEach("[data-link-reimbursement-form] [data-action='reimbursement-skip']", "click", () => advanceReimbursementDialog());
  bindEach("[data-link-reimbursement-form] [data-action='reimbursement-not']", "click", () => rejectReimbursement());
  bindEach("[data-link-reimbursement-form] [data-reimbursement-search], [data-expense-paybacks-form] [data-reimbursement-search]", "input", (search) => {
    const query = normalizeText(search.value).trim();
    search.form.querySelectorAll("[data-reimbursement-choice]").forEach((row) => { row.hidden = Boolean(query) && !row.dataset.reimbursementChoice.includes(query); });
  });
  bindEach("[data-open-month]", "click", (btn) => {
    const [year, month] = btn.dataset.openMonth.split("-").map(Number);
    filters.year = year;
    filters.month = month;
    setActive("monthly");
  });
  bindEach("[data-expense-paybacks-form]", "submit", (form, event) => {
    event.preventDefault();
    saveExpensePaybacks(new FormData(form).getAll("payback"));
  });
  onSubmit("[data-shared-expense-form]", (values) => saveSharedExpense(values));
  bindEach("[data-shared-expense-form] [data-action='shared-clear']", "click", () => clearSharedExpense());
  bindEach("[data-shared-expense-form] input[name='people']", "input", (people) => {
    const form = people.form;
    const expected = form.querySelector("input[name='expected']");
    const count = Math.round(Number(people.value || 0));
    const amount = Number(form.dataset.amount || 0);
    if (count > 1 && expected) expected.value = (Math.round(amount * (count - 1) / count * 100) / 100).toFixed(2);
  });
  bindEach("[data-savings-goal]", "change", (input) => {
    const value = Math.round(Number(input.value || 0));
    if (!(value > 0 && value < 100)) return;
    state.settings.savingsGoalPercent = value;
    save();
    render();
  });
  bindEach("[data-import-filter]", "click", (btn) => {
    importFilter = btn.dataset.importFilter;
    render();
  });
  bindEach("[data-action='reparse-import']", "click", () => {
    rebuildImportDraft();
    render();
  });
  bindEach("[data-action='create-backup']", "click", () => {
    createBackup("ročna", state);
    render();
  });
  bindEach("[data-action='repair-income-balances']", "click", () => {
    if (!confirm("Povežem prihodke brez računa z ustreznim računom? To popravi izračun preteklih mesecev. Trenutna stanja računov se NE spremenijo - če stanje ni pravilno, ga uredi ročno. Pred popravilom bo ustvarjena varnostna kopija.")) return;
    const result = repairMissingIncomeBalances();
    if (result.fixed === 0 && result.unmatched === 0) {
      alert("Ni bilo najdenih prihodkov brez povezanega računa.");
      return;
    }
    alert(`Povezanih prihodkov: ${result.fixed} (skupaj ${result.totalAmount.toFixed(2)} €). Stanja računov niso bila spremenjena.${result.refreshedMonths ? ` Osvežena analitika za ${result.refreshedMonths} zaključenih mesecev.` : ""}${result.unmatched ? ` Opozorilo: pri ${result.unmatched} prihodkih računa ni bilo mogoče samodejno prepoznati, preveri jih ročno.` : ""}`);
  });
  bindEach("[data-action='rebuild-all-closures']", "click", () => {
    const closures = state.monthClosures || [];
    if (!confirm(`Ponovno izračunam vseh ${closures.length} zaključenih mesecev iz trenutnih podatkov? Uporabi to po ročnem popravku stanja računa. Pred tem bo ustvarjena varnostna kopija.`)) return;
    refreshClosedMonthsAfterCorrection(
      closures.map((closure) => ({ month: Number(closure.month), year: Number(closure.year), key: `${closure.year}-${pad(Number(closure.month))}` })),
      "Ročni preračun vseh zaključenih mesecev"
    );
    save();
    render();
    alert(`Ponovno izračunanih zaključenih mesecev: ${closures.length}.`);
  });
  bindEach("[data-action='relink-account-references']", "click", () => {
    if (!confirm("Popravim povezave starih stroškov/prihodkov/prenosov na trenutne račune (npr. po ponovnem zagonu Setup-a so dobili nove ID-je)? To tudi ponovno izračuna vse zaključene mesece. Pred popravilom bo ustvarjena varnostna kopija.")) return;
    createBackup("pred popravilom povezav na račune", state);
    const result = relinkOrphanedAccountReferences();
    const closures = state.monthClosures || [];
    closures.forEach((closure) => rebuildMonthClosure(Number(closure.month), Number(closure.year), "Popravilo povezav na stare račune"));
    save();
    render();
    alert(`Ponovno povezanih zapisov: ${result.relinked}.${closures.length ? ` Ponovno izračunanih zaključenih mesecev: ${closures.length}.` : ""}${result.unmatched ? ` Opozorilo: pri ${result.unmatched} zapisih računa ni bilo mogoče samodejno prepoznati, preveri jih ročno.` : ""}`);
  });
  bindEach("[data-delete-backup]", "click", (btn) => {
    if (confirm("Izbrišem to lokalno varnostno kopijo?")) deleteBackup(btn.dataset.deleteBackup);
  });
  bindEach("[data-action='cloud-disconnect']", "click", () => {
    if (!confirm(`Odklopim Google Sheets za profil "${currentProfile.name}"? Lokalni podatki bodo ostali nespremenjeni.`)) return;
    clearTimeout(cloudSaveTimer);
    cloudPendingSave = false;
    backendConfig = {
      ...backendConfig,
      configByProfile: {
        ...(backendConfig.configByProfile || {}),
        [currentProfile.id]: {
          ...(backendConfig.configByProfile?.[currentProfile.id] || {}),
          enabled: false,
        },
      },
    };
    cloudAutoSyncPaused = false;
    saveBackendConfig();
    cloudStatus = { state: "local", message: `Google Sheets je odklopljen za profil "${currentProfile.name}". Podatki ostajajo lokalno.` };
    save();
    render();
  });
  bindEach("[data-action='local-backup']", "click", async (btn) => {
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Shranjujem...";
    try {
      const response = await fetch("/api/local-backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state, null, 2),
      });
      if (!response.ok) throw new Error("Backup failed");
      btn.textContent = "Kopija shranjena";
    } catch {
      btn.textContent = "Shranjevanje ni uspelo";
    } finally {
      setTimeout(() => {
        btn.disabled = false;
        btn.textContent = original;
      }, 1800);
    }
  });
  bindEach("[data-action='clear']", "click", () => {
    const answer = prompt("To izbriše vse finančne podatke tega profila, tudi v Google Sheets. Za potrditev vpiši IZBRIŠI.");
    if (String(answer || "").trim().toUpperCase() !== "IZBRIŠI") return;
    createBackup("pred izbrisom vseh podatkov", state);
    state = emptyState({
      theme: state.settings.theme,
      currency: state.settings.currency,
      setupCompleted: false,
    });
    active = "setup";
    save();
    render();
  });
}

// Confirms the category of a transaction waiting for review (or opens the payback dialog for a payback).
function confirmReviewCategory(id, category) {
  const existing = (state.transactions || []).find((item) => item.id === id);
  if (!existing) return;
  if (category === REIMBURSEMENT_CATEGORY && Number(existing.amount) > 0) {
    openReimbursementDialog([{ kind: "tx", id }]);
    return;
  }
  const type = Number(existing.amount) < 0 ? "strošek" : "prihodek";
  const saved = upsertTransaction({ id, category, type });
  const income = (state.incomes || []).find((item) => item.id === saved.linkedIncomeId);
  refreshClosedMonthsAfterCorrection(closedPeriodsForDates([existing.date, ...reimbursementReportingDates(income)]), `Pregled transakcije "${existing.description || "transakcija"}"`);
  save();
  render();
}

function bindSetupVehicleRemove() {
  document.querySelectorAll("[data-action='remove-setup-vehicle']").forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = "true";
    btn.addEventListener("click", () => {
      const row = btn.closest("[data-setup-vehicle]");
      if (!row) return;
      const list = row.parentElement;
      row.remove();
      if (list && !list.querySelector("[data-setup-vehicle]")) {
        list.insertAdjacentHTML("beforeend", setupVehicleField());
        bindSetupVehicleRemove();
      }
    });
  });
}


// Runs once when the page loads (after all files in js/ are loaded).
async function startApp() {
  const profileSystem = await initializeProfileSystem();
  profiles = profileSystem.profiles;
  currentProfile = profileSystem.currentProfile;
  state = currentProfile ? loadState() : emptyState({ setupCompleted: false });
  if (currentProfile) applyThemeAttribute();
  backendConfig = loadBackendConfig();
  active = currentProfile ? (state.settings.setupCompleted ? "dashboard" : "setup") : "login";
  sessionCredentialHash = sessionStorage.getItem(PROFILE_CREDENTIAL_SESSION_KEY) || "";

  const requestedView = new URLSearchParams(location.search).get("view");
  if (currentProfile && navItems.some(([id]) => id === requestedView)) {
    active = requestedView;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (active === "settings") render();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (active === "settings") render();
  });

  window.addEventListener("offline", () => {
    if (!currentProfile) return;
    cloudStatus = { state: "local", message: "Brez povezave. Spremembe so varno shranjene na tej napravi." };
    render();
  });

  window.addEventListener("online", () => {
    if (!currentProfile) return;
    cloudAutoSyncPaused = false;
    cloudStatus = { state: "pending", message: "Povezava je obnovljena. Sinhroniziram spremembe ..." };
    render();
    queueCloudSave();
  });

  window.addEventListener("pointerdown", (event) => {
    if (!isLizaProfile()) return;
    triggerMiniHeartBurst(event.clientX, event.clientY);
  });

  render();
  if (currentProfile) initializeGoogleSheetsSync();
}

// A start-up error is reported like any other page error (index.html then shows "Zagon ni uspel").
const appReady = startApp();
appReady.catch((error) => {
  if (typeof reportError === "function") reportError(error);
  else setTimeout(() => { throw error; });
});
