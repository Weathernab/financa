// Start-up: version, shared state, event bindings.
"use strict";

const APP_VERSION = "127";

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

function bind() {
  const mobileNav = document.querySelector(".sidebar .nav");
  if (mobileNav) {
    mobileNav.addEventListener("scroll", () => {
      mobileNavScrollLeft = mobileNav.scrollLeft;
    }, { passive: true });
  }
  document.querySelectorAll("[data-login-form]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await loginWithKey(new FormData(form).get("key"));
  }));
  document.querySelectorAll("[data-action='logout']").forEach((btn) => btn.addEventListener("click", logout));
  document.querySelectorAll("[data-nav]").forEach((btn) => btn.addEventListener("click", () => setActive(btn.dataset.nav)));
  document.querySelectorAll("[data-add]").forEach((btn) => btn.addEventListener("click", () => {
    addMenuOpen = false;
    openModal(btn.dataset.add, btn.textContent.trim());
  }));
  document.querySelectorAll("[data-action='toggle-add-menu']").forEach((btn) => btn.addEventListener("click", () => {
    addMenuOpen = !addMenuOpen;
    rowMenuOpen = "";
    render();
  }));
  document.querySelectorAll("[data-row-menu]").forEach((btn) => btn.addEventListener("click", () => {
    rowMenuOpen = rowMenuOpen === btn.dataset.rowMenu ? "" : btn.dataset.rowMenu;
    addMenuOpen = false;
    render();
  }));
  document.querySelectorAll("[data-category-visibility]").forEach((checkbox) => checkbox.addEventListener("change", () => {
    setCategoryHidden(checkbox.dataset.categoryVisibility, !checkbox.checked);
    save();
    render();
  }));
  document.querySelectorAll("[data-action='show-all-categories']").forEach((btn) => btn.addEventListener("click", () => {
    state.settings.hiddenCategories = [];
    save();
    render();
  }));
  document.querySelectorAll("[data-settings-tab]").forEach((btn) => btn.addEventListener("click", () => {
    settingsTab = btn.dataset.settingsTab;
    render();
  }));
  document.querySelectorAll("[data-action='cloud-status']").forEach((btn) => btn.addEventListener("click", () => {
    settingsTab = "sync";
    setActive("settings");
  }));
  document.querySelectorAll("[data-edit]").forEach((btn) => btn.addEventListener("click", () => {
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
  }));
  document.querySelectorAll("[data-unusual-oneoff]").forEach((btn) => btn.addEventListener("click", () => markExpenseOneOff(btn.dataset.unusualOneoff)));
  document.querySelectorAll("[data-unusual-dismiss]").forEach((btn) => btn.addEventListener("click", () => dismissUnusualExpense(btn.dataset.unusualDismiss)));
  document.querySelectorAll("[data-delete]").forEach((btn) => btn.addEventListener("click", () => {
    const [collection, id] = btn.dataset.delete.split(":");
    removeItem(collection, id);
  }));
  document.querySelectorAll("[data-filter]").forEach((input) => input.addEventListener("input", () => {
    const numericFilters = ["month", "year"];
    filters[input.dataset.filter] = numericFilters.includes(input.dataset.filter) ? Number(input.value) : input.value;
    render();
  }));
  document.querySelectorAll("[data-setting]").forEach((input) => input.addEventListener("input", () => {
    state.settings[input.dataset.setting] = input.type === "checkbox" ? input.checked : input.value;
    save();
    render();
  }));
  document.querySelectorAll("[data-action='close']").forEach((btn) => btn.addEventListener("click", closeModal));
  document.querySelectorAll("[data-action='close-month']").forEach((btn) => btn.addEventListener("click", openMonthCloseModal));
  document.querySelectorAll("[data-action='set-closure-net-worth']").forEach((btn) => btn.addEventListener("click", () => {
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
  }));
  document.querySelectorAll("[data-action='rebuild-month-closure']").forEach((btn) => btn.addEventListener("click", () => {
    const month = Number(filters.month);
    const year = Number(filters.year);
    if (!confirm(`Ponovno izračunam analitiko zaključka za ${monthLabel(month, year)} iz trenutnih podatkov? Popravki vnosov v tem mesecu se v neto vrednost že prištejejo sami; če je neto vrednost napačna, uporabi "Popravi neto vrednost". Pred tem bo ustvarjena varnostna kopija.`)) return;
    refreshClosedMonthsAfterCorrection([{ month, year, key: `${year}-${pad(month)}` }], `Ročni popravek zaključka za ${monthLabel(month, year)}`);
    save();
    render();
  }));
  document.querySelectorAll("[data-create-recurring]").forEach((btn) => btn.addEventListener("click", () => createRecurringTransaction(btn.dataset.createRecurring)));
  document.querySelectorAll("[data-close-month-form]").forEach((form) => form.addEventListener("submit", (event) => {
    event.preventDefault();
    closeMonth(Object.fromEntries(new FormData(form).entries()));
  }));
  document.querySelectorAll("[data-recurring-expense-toggle]").forEach((toggle) => toggle.addEventListener("change", () => {
    const container = toggle.closest(".recurring-expense-option");
    const dayField = container?.querySelector("[data-recurring-expense-day]");
    const dayInput = dayField?.querySelector("input");
    if (!dayField || !dayInput) return;
    dayField.hidden = !toggle.checked;
    dayInput.disabled = !toggle.checked;
    if (toggle.checked) dayInput.focus();
  }));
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
  document.querySelectorAll("[data-simple-kind]").forEach((btn) => btn.addEventListener("click", () => {
    const amount = btn.closest("form")?.elements?.amount?.value || "";
    modal = { ...modal, item: { kind: btn.dataset.simpleKind, amount } };
    render();
  }));
  document.querySelectorAll("[data-action='skip-confirmed-rows']").forEach((btn) => btn.addEventListener("click", skipRowsBeforeConfirmedBalance));
  document.querySelectorAll("[data-simple-month]").forEach((btn) => btn.addEventListener("click", () => shiftFilterMonth(Number(btn.dataset.simpleMonth))));
  document.querySelectorAll("[data-month-today]").forEach((btn) => btn.addEventListener("click", () => {
    filters.month = currentMonth;
    filters.year = currentYear;
    render();
  }));
  document.querySelectorAll("[data-simple-mode]").forEach((btn) => btn.addEventListener("click", () => setSimpleMode(btn.dataset.simpleMode === "on")));
  document.querySelectorAll("[data-quick-entry-form]").forEach((form) => form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveQuickEntry(Object.fromEntries(new FormData(form).entries()));
  }));
  document.querySelectorAll("[data-quick-entry-form] select[name='kind']").forEach((select) => select.addEventListener("change", () => {
    updateQuickEntryCategories(select.form);
  }));
  document.querySelectorAll("[data-quick-preset]").forEach((btn) => btn.addEventListener("click", () => {
    const tx = (state.transactions || []).find((item) => item.id === btn.dataset.quickPreset);
    const form = btn.closest("form");
    if (!tx || !form) return;
    form.elements.kind.value = Number(tx.amount || 0) < 0 ? "strošek" : "prihodek";
    updateQuickEntryCategories(form, tx.category || "drugo");
    form.elements.amount.value = Math.abs(Number(tx.amount || 0));
    form.elements.description.value = tx.description || "";
    form.elements.account.value = tx.account || "";
  }));
  document.querySelectorAll("[data-duplicate-transaction]").forEach((btn) => btn.addEventListener("click", () => duplicateTransaction(btn.dataset.duplicateTransaction)));
  document.querySelectorAll("[data-recurring-from-transaction]").forEach((btn) => btn.addEventListener("click", () => createRecurringFromTransaction(btn.dataset.recurringFromTransaction)));
  document.querySelectorAll("[data-action='theme']").forEach((btn) => btn.addEventListener("click", () => {
    state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
    save();
    render();
  }));
  document.querySelectorAll("[data-action='install-pwa']").forEach((btn) => btn.addEventListener("click", installPwa));
  document.querySelectorAll("form[data-form]").forEach((form) => form.addEventListener("submit", (event) => {
    event.preventDefault();
    upsert(form.dataset.form, Object.fromEntries(new FormData(form).entries()));
  }));
  document.querySelectorAll("form[data-form] select[name='category']").forEach((select) => select.addEventListener("change", () => {
    const group = select.form?.querySelector("select[name='categoryGroup']");
    const next = categoryGroupFor(select.value);
    if (group && [...group.options].some((item) => item.value === next)) group.value = next;
    const reimbursement = select.form?.querySelector("[data-reimbursement-fields]");
    if (reimbursement) {
      const active = select.value === REIMBURSEMENT_CATEGORY;
      reimbursement.hidden = !active;
      reimbursement.querySelectorAll("select").forEach((field) => { field.disabled = !active; });
    }
  }));
  document.querySelectorAll("[data-google-sheets-form]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    // Without the address fields (user profiles) the check runs with the saved connection.
    const saved = googleSheetsConfig();
    const values = form.querySelector("[name='endpoint']")
      ? Object.fromEntries(new FormData(form).entries())
      : { endpoint: saved.endpoint, syncKey: saved.syncKey };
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
  }));
  document.querySelectorAll("[data-change-profile-key]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await changeCurrentProfileKey(Object.fromEntries(new FormData(form).entries()));
  }));
  document.querySelectorAll("[data-create-profile]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await createUserProfile(Object.fromEntries(new FormData(form).entries()));
  }));
  document.querySelectorAll("[data-reset-profile-key]").forEach((btn) => btn.addEventListener("click", () => resetProfileKey(btn.dataset.resetProfileKey)));
  document.querySelectorAll("[data-toggle-profile]").forEach((btn) => btn.addEventListener("click", () => toggleProfile(btn.dataset.toggleProfile)));
  document.querySelectorAll("[data-delete-profile]").forEach((btn) => btn.addEventListener("click", () => openDeleteProfileModal(btn.dataset.deleteProfile)));
  document.querySelectorAll("[data-delete-profile-form]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await deleteUserProfile(form.dataset.deleteProfileForm, Object.fromEntries(new FormData(form).entries()));
  }));
  document.querySelectorAll("[data-action='sync-profiles']").forEach((btn) => btn.addEventListener("click", forceSyncProfiles));
  document.querySelectorAll("[data-setup-form]").forEach((form) => form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveSetupMode(form);
  }));
  document.querySelectorAll("[data-action='save-setup']").forEach((btn) => btn.addEventListener("click", () => {
    const form = document.querySelector("[data-setup-form]");
    if (form) saveSetupMode(form);
  }));
  document.querySelectorAll("[data-action='fill-current-setup']").forEach((btn) => btn.addEventListener("click", () => render()));
  document.querySelectorAll("[data-action='add-setup-vehicle']").forEach((btn) => btn.addEventListener("click", () => {
    const list = document.querySelector("[data-setup-vehicles]");
    if (list) list.insertAdjacentHTML("beforeend", setupVehicleField());
    bindSetupVehicleRemove();
  }));
  bindSetupVehicleRemove();
  const importInput = document.querySelector("[data-action='import-json']");
  if (importInput) importInput.addEventListener("change", async () => {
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
  const revolutInput = document.querySelector("[data-action='import-revolut-csv']");
  if (revolutInput) revolutInput.addEventListener("change", async () => {
    const file = revolutInput.files[0];
    if (!file) return;
    await loadRevolutCsv(file);
  });
  document.querySelectorAll("[data-map]").forEach((select) => select.addEventListener("change", () => {
    importDraft.mapping[select.dataset.map] = select.value;
    forgetDroppedStatementRows();
    rebuildImportDraft();
    render();
  }));
  document.querySelectorAll("[data-import-account]").forEach((input) => input.addEventListener("change", () => {
    importDraft.account = input.value || "Revolut";
    forgetDroppedStatementRows();
    rebuildImportDraft();
    render();
  }));
  document.querySelectorAll("[data-import-category]").forEach((select) => select.addEventListener("change", () => {
    const tx = importDraft.transactions[Number(select.dataset.importCategory)];
    tx.category = select.value;
    tx.categoryGroup = categoryGroupFor(tx.category);
    tx.confidence = "manual";
    tx.ruleSource = "ročno potrjeno";
    tx.manualChanged = true;
    rebuildImportDraft();
    render();
  }));
  document.querySelectorAll("[data-remember-rule]").forEach((checkbox) => checkbox.addEventListener("change", () => {
    const tx = importDraft.transactions[Number(checkbox.dataset.rememberRule)];
    tx.rememberRule = checkbox.checked;
    render();
  }));
  document.querySelectorAll("[data-import-reconcile]").forEach((checkbox) => checkbox.addEventListener("change", () => {
    if (importDraft) importDraft.reconcile = checkbox.checked;
  }));
  const confirmReviewCategory = (id, category) => {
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
  };
  document.querySelectorAll("[data-review-category]").forEach((select) => select.addEventListener("change", () => confirmReviewCategory(select.dataset.reviewCategory, select.value)));
  document.querySelectorAll("[data-review-confirm]").forEach((btn) => btn.addEventListener("click", () => {
    const select = document.querySelector(`[data-review-category="${CSS.escape(btn.dataset.reviewConfirm)}"]`);
    const tx = (state.transactions || []).find((item) => item.id === btn.dataset.reviewConfirm);
    confirmReviewCategory(btn.dataset.reviewConfirm, select?.value || tx?.category);
  }));
  document.querySelectorAll("[data-simple-review]").forEach((btn) => btn.addEventListener("click", () => confirmReviewCategory(btn.dataset.simpleReview, btn.dataset.category)));
  document.querySelectorAll("[data-action='link-review-reimbursements']").forEach((btn) => btn.addEventListener("click", () => openReimbursementDialog(reviewReimbursements().map((tx) => ({ kind: "tx", id: tx.id })))));
  document.querySelectorAll("[data-link-reimbursement]").forEach((btn) => btn.addEventListener("click", () => openReimbursementDialog([{ kind: "income", id: btn.dataset.linkReimbursement }])));
  document.querySelectorAll("[data-link-reimbursement-form]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      saveReimbursementLink(Object.fromEntries(new FormData(form).entries()));
    });
    form.querySelector("[data-action='reimbursement-skip']")?.addEventListener("click", advanceReimbursementDialog);
    form.querySelector("[data-action='reimbursement-not']")?.addEventListener("click", rejectReimbursement);
    form.querySelector("[data-reimbursement-search]")?.addEventListener("input", (event) => {
      const query = normalizeText(event.target.value).trim();
      form.querySelectorAll("[data-reimbursement-choice]").forEach((row) => { row.hidden = Boolean(query) && !row.dataset.reimbursementChoice.includes(query); });
    });
  });
  document.querySelectorAll("[data-reimbursement-dismiss]").forEach((btn) => btn.addEventListener("click", () => dismissPossibleReimbursement(btn.dataset.reimbursementDismiss)));
  document.querySelectorAll("[data-health-ok]").forEach((btn) => btn.addEventListener("click", () => markHealthReviewed(btn.dataset.healthOk)));
  document.querySelectorAll("[data-open-month]").forEach((btn) => btn.addEventListener("click", () => {
    const [year, month] = btn.dataset.openMonth.split("-").map(Number);
    filters.year = year;
    filters.month = month;
    setActive("monthly");
  }));
  document.querySelectorAll("[data-shared-expense]").forEach((btn) => btn.addEventListener("click", () => openSharedExpenseModal(btn.dataset.sharedExpense)));
  document.querySelectorAll("[data-expense-paybacks]").forEach((btn) => btn.addEventListener("click", () => openExpensePaybacksDialog(btn.dataset.expensePaybacks)));
  document.querySelectorAll("[data-expense-paybacks-form]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      saveExpensePaybacks(new FormData(form).getAll("payback"));
    });
    form.querySelector("[data-reimbursement-search]")?.addEventListener("input", (event) => {
      const query = normalizeText(event.target.value).trim();
      form.querySelectorAll("[data-reimbursement-choice]").forEach((row) => { row.hidden = Boolean(query) && !row.dataset.reimbursementChoice.includes(query); });
    });
  });
  document.querySelectorAll("[data-shared-settle]").forEach((btn) => btn.addEventListener("click", () => settleSharedExpense(btn.dataset.sharedSettle)));
  document.querySelectorAll("[data-shared-expense-form]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      saveSharedExpense(Object.fromEntries(new FormData(form).entries()));
    });
    form.querySelector("[data-action='shared-clear']")?.addEventListener("click", clearSharedExpense);
    const people = form.querySelector("input[name='people']");
    const expected = form.querySelector("input[name='expected']");
    people?.addEventListener("input", () => {
      const count = Math.round(Number(people.value || 0));
      const amount = Number(form.dataset.amount || 0);
      if (count > 1 && expected) expected.value = (Math.round(amount * (count - 1) / count * 100) / 100).toFixed(2);
    });
  });
  document.querySelectorAll("[data-savings-goal]").forEach((input) => input.addEventListener("change", () => {
    const value = Math.round(Number(input.value || 0));
    if (!(value > 0 && value < 100)) return;
    state.settings.savingsGoalPercent = value;
    save();
    render();
  }));
  document.querySelectorAll("[data-import-filter]").forEach((btn) => btn.addEventListener("click", () => {
    importFilter = btn.dataset.importFilter;
    render();
  }));
  document.querySelectorAll("[data-rule-from-transaction]").forEach((btn) => btn.addEventListener("click", () => rememberRuleFromTransaction(btn.dataset.ruleFromTransaction)));
  document.querySelectorAll("[data-action='reparse-import']").forEach((btn) => btn.addEventListener("click", () => {
    rebuildImportDraft();
    render();
  }));
  document.querySelectorAll("[data-action='remove-import-duplicates']").forEach((btn) => btn.addEventListener("click", removeImportDuplicates));
  document.querySelectorAll("[data-action='confirm-import']").forEach((btn) => btn.addEventListener("click", confirmImportDraft));
  document.querySelectorAll("[data-action='undo-last-import']").forEach((btn) => btn.addEventListener("click", undoLastImport));
  document.querySelectorAll("[data-action='export-json']").forEach((btn) => btn.addEventListener("click", () => download("finance-dashboard.json", JSON.stringify(state, null, 2), "application/json")));
  document.querySelectorAll("[data-action='create-backup']").forEach((btn) => btn.addEventListener("click", () => {
    createBackup("ročna", state);
    render();
  }));
  document.querySelectorAll("[data-action='apply-category-migration']").forEach((btn) => btn.addEventListener("click", applyCategoryMigration));
  document.querySelectorAll("[data-action='repair-income-balances']").forEach((btn) => btn.addEventListener("click", () => {
    if (!confirm("Povežem prihodke brez računa z ustreznim računom? To popravi izračun preteklih mesecev. Trenutna stanja računov se NE spremenijo - če stanje ni pravilno, ga uredi ročno. Pred popravilom bo ustvarjena varnostna kopija.")) return;
    const result = repairMissingIncomeBalances();
    if (result.fixed === 0 && result.unmatched === 0) {
      alert("Ni bilo najdenih prihodkov brez povezanega računa.");
      return;
    }
    alert(`Povezanih prihodkov: ${result.fixed} (skupaj ${result.totalAmount.toFixed(2)} €). Stanja računov niso bila spremenjena.${result.refreshedMonths ? ` Osvežena analitika za ${result.refreshedMonths} zaključenih mesecev.` : ""}${result.unmatched ? ` Opozorilo: pri ${result.unmatched} prihodkih računa ni bilo mogoče samodejno prepoznati, preveri jih ročno.` : ""}`);
  }));
  document.querySelectorAll("[data-action='rebuild-all-closures']").forEach((btn) => btn.addEventListener("click", () => {
    const closures = state.monthClosures || [];
    if (!confirm(`Ponovno izračunam vseh ${closures.length} zaključenih mesecev iz trenutnih podatkov? Uporabi to po ročnem popravku stanja računa. Pred tem bo ustvarjena varnostna kopija.`)) return;
    refreshClosedMonthsAfterCorrection(
      closures.map((closure) => ({ month: Number(closure.month), year: Number(closure.year), key: `${closure.year}-${pad(Number(closure.month))}` })),
      "Ročni preračun vseh zaključenih mesecev"
    );
    save();
    render();
    alert(`Ponovno izračunanih zaključenih mesecev: ${closures.length}.`);
  }));
  document.querySelectorAll("[data-action='relink-account-references']").forEach((btn) => btn.addEventListener("click", () => {
    if (!confirm("Popravim povezave starih stroškov/prihodkov/prenosov na trenutne račune (npr. po ponovnem zagonu Setup-a so dobili nove ID-je)? To tudi ponovno izračuna vse zaključene mesece. Pred popravilom bo ustvarjena varnostna kopija.")) return;
    createBackup("pred popravilom povezav na račune", state);
    const result = relinkOrphanedAccountReferences();
    const closures = state.monthClosures || [];
    closures.forEach((closure) => rebuildMonthClosure(Number(closure.month), Number(closure.year), "Popravilo povezav na stare račune"));
    save();
    render();
    alert(`Ponovno povezanih zapisov: ${result.relinked}.${closures.length ? ` Ponovno izračunanih zaključenih mesecev: ${closures.length}.` : ""}${result.unmatched ? ` Opozorilo: pri ${result.unmatched} zapisih računa ni bilo mogoče samodejno prepoznati, preveri jih ročno.` : ""}`);
  }));
  document.querySelectorAll("[data-restore-backup]").forEach((btn) => btn.addEventListener("click", () => restoreBackup(btn.dataset.restoreBackup)));
  document.querySelectorAll("[data-delete-backup]").forEach((btn) => btn.addEventListener("click", () => {
    if (confirm("Izbrišem to lokalno varnostno kopijo?")) deleteBackup(btn.dataset.deleteBackup);
  }));
  document.querySelectorAll("[data-action='export-csv']").forEach((btn) => btn.addEventListener("click", () => download("finance-dashboard.csv", csvExport(), "text/csv")));
  document.querySelectorAll("[data-action='cloud-pull']").forEach((btn) => btn.addEventListener("click", () => pullGoogleSheets({ confirmOverwrite: true })));
  document.querySelectorAll("[data-action='cloud-push']").forEach((btn) => btn.addEventListener("click", () => pushGoogleSheets({ confirmOverwrite: true })));
  document.querySelectorAll("[data-action='cloud-disconnect']").forEach((btn) => btn.addEventListener("click", () => {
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
  }));
  document.querySelectorAll("[data-action='local-backup']").forEach((btn) => btn.addEventListener("click", async () => {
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
  }));
  document.querySelectorAll("[data-action='clear']").forEach((btn) => btn.addEventListener("click", () => {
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
  }));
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
