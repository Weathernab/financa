// Rendering, main pages, tables, recurring entries and payback dialogs.
"use strict";

function numericField(key) {
  return ["amount", "balance", "quantity", "averagePrice", "currentValue", "addedThisMonth", "targetAmount", "currentAmount", "monthlyAmount", "targetShare", "day", "recurringDay", "month", "year", "assets", "liabilities", "netWorth"].includes(key);
}

let portaledRowMenu = null;

function render() {
  if (importDryRun) return;
  ensureClosureBaselines();
  if (portaledRowMenu) {
    portaledRowMenu.remove();
    portaledRowMenu = null;
  }
  const previousNav = document.querySelector(".sidebar .nav");
  if (previousNav) mobileNavScrollLeft = previousNav.scrollLeft;
  if (!currentProfile) {
    document.getElementById("app").innerHTML = loginView();
    bind();
    return;
  }
  if (!navItems.some(([id]) => id === active)) {
    active = state.settings.setupCompleted ? "dashboard" : "setup";
  }
  save({ touch: false });
  const navItem = navItems.find(([id]) => id === active) || navItems[0];
  const simple = isSimpleMode();
  const titleKey = simple && !["imports", "setup", "settings"].includes(active) ? activeNavParent() : "";
  const item = SIMPLE_TITLES[titleKey] ? [active, ...SIMPLE_TITLES[titleKey]] : navItem;
  const groups = simple ? [{ title: "", items: ["dashboard", "transactions", "overview", "settings"] }] : navGroups;
  document.getElementById("app").innerHTML = `
    <div class="app-shell${simple ? " simple-mode" : ""}">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-mark"><span></span><span></span><span></span><span></span></div>
          <div>
            <h1>Financa <em>Pro</em></h1>
          </div>
        </div>
        <nav class="nav">
          ${groups.map((group) => `<div class="nav-group">${group.title ? `<span class="nav-label">${group.title}</span>` : ""}${group.items.map((id) => {
            const nav = navItems.find(([itemId]) => itemId === id);
            if (!nav) return "";
            const label = simple && SIMPLE_TITLES[id] ? SIMPLE_TITLES[id][0] : nav[1];
            const navTarget = id === "wealth" ? "accounts" : id === "reviews" ? "goals" : id;
            return `<button class="${activeNavParent() === id ? "active" : ""}" data-nav="${navTarget}"><span class="nav-icon">${navIcons[id]}</span><span>${label}</span></button>`;
          }).join("")}</div>`).join("")}
        </nav>
        ${simple ? "" : `<div class="sidebar-card">
          <span class="premium-mark">PRO</span>
          <strong>Pametnejši pregled</strong>
          <p>${reviewTransactions().length} transakcij čaka pregled. Pravila uvoza se učijo iz tvojih popravkov.</p>
          <button class="button sidebar-cta" data-nav="transactions">Uredi zdaj</button>
        </div>`}
        <div class="user-card">
          <div class="avatar">${profileInitials(currentProfile.name)}</div>
          <div><strong>${escapeHtml(currentProfile.name)}</strong><span>${currentProfile.role === "admin" ? "Skrbnik" : "Uporabnik"} · ${googleSheetsConfig().enabled ? "Sheets" : "lokalno"}</span></div>
          <button class="icon-btn logout-btn" title="Odjava" data-action="logout">${icon("logout")}</button>
        </div>
      </aside>
      <main class="main">
        <div class="topbar">
          <div>
            <h2>${item[1]}</h2>
            <p>${item[2]}</p>
          </div>
          <div class="actions">
            ${addActionMenu()}
            ${cloudStatusButton()}
          </div>
        </div>
        ${initialSyncRunning ? `<div class="sync-banner" role="status">${icon("sync")}<span>Nalagam najnovejše podatke … Prikaz se lahko še spremeni.</span></div>` : ""}
        ${view()}
      </main>
    </div>
    ${modal ? modalHtml() : ""}
  `;
  bind();
  const currentSidebar = document.querySelector(".sidebar");
  const currentNav = currentSidebar?.querySelector(".nav");
  if (currentSidebar && currentNav) {
    const updateNavEdge = () => {
      const atEnd = currentNav.scrollWidth - currentNav.clientWidth - currentNav.scrollLeft < 4;
      currentSidebar.classList.toggle("nav-at-end", atEnd);
    };
    requestAnimationFrame(() => {
      currentNav.scrollLeft = mobileNavScrollLeft;
      updateNavEdge();
    });
    currentNav.addEventListener("scroll", updateNavEdge, { passive: true });
  }
  if (rowMenuOpen) {
    const trigger = document.querySelector(`[data-row-menu="${rowMenuOpen}"]`);
    const menu = document.querySelector(".row-menu");
    if (trigger && menu) {
      const rect = trigger.getBoundingClientRect();
      document.body.appendChild(menu);
      portaledRowMenu = menu;
      menu.style.position = "fixed";
      menu.style.margin = "0";
      const menuHeight = menu.getBoundingClientRect().height;
      const openUpward = window.innerHeight - rect.bottom < menuHeight + 12 && rect.top > menuHeight + 12;
      menu.style.top = openUpward ? `${Math.max(8, rect.top - menuHeight - 6)}px` : `${rect.bottom + 6}px`;
      menu.style.left = "auto";
      menu.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;
    }
  }
}

function loginView() {
  return `<main class="login-screen">
    <section class="login-panel">
      <div class="login-brand">
        <div class="brand-mark"><span></span><span></span><span></span><span></span></div>
        <h1>Financa <em>Pro</em></h1>
      </div>
      <div>
        <span class="login-eyebrow">Zasebni dostop</span>
        <h2>Prijava</h2>
        <p>Vnesi svoj osebni ključ. Profil se prepozna samodejno.</p>
      </div>
      <form class="login-form" data-login-form>
        <label>Osebni ključ
          <input type="password" name="key" autocomplete="current-password" autofocus required>
        </label>
        ${authMessage ? `<div class="auth-error">${escapeHtml(authMessage)}</div>` : ""}
        <button class="button" type="submit" ${loginPending ? "disabled" : ""}>${loginPending ? "Preverjam ..." : "Vstopi v aplikacijo"}</button>
      </form>
      <small>Uporabi osebni ključ, ki ti ga je določil skrbnik.</small>
    </section>
  </main>`;
}

function profileInitials(name) {
  return String(name || "UP").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function addActionMenu() {
  // Simple mode has its own labelled add buttons on Domov and Vnosi.
  if (isSimpleMode()) return "";
  const actions = [
    ["quickEntry", "Hitri vnos", "plus"],
    ["incomes", "Prihodek", "arrowUp"],
    ["expenses", "Strošek", "arrowDown"],
    ["recurringTransactions", "Ponavljajoči vnos", "calendarCheck"],
    ["transfers", "Prenos", "sync"],
    ["investments", "Investicija", "trend"],
    ["liabilities", "Obveznost", "calendar"],
  ];
  return `<div class="action-menu-wrap">
    <button class="button add-main" type="button" aria-label="Dodaj" data-action="toggle-add-menu">${icon("plus")}<span>Dodaj</span></button>
    ${addMenuOpen ? `<div class="action-menu">${actions.map(([collection, label, iconName]) =>
      `<button type="button" data-add="${collection}"><span>${icon(iconName)}</span>${label}</button>`
    ).join("")}<button type="button" data-nav="imports"><span>${icon("upload")}</span>Uvozi transakcije</button></div>` : ""}
  </div>`;
}

const CLOUD_STATE_LABELS = { success: "Shranjeno", pending: "Shranjujem", error: "Preveri", local: "Na napravi" };

function cloudStatusButton() {
  const title = cloudStatus.message || "Stanje sinhronizacije";
  return `<button class="icon-btn top-icon cloud-indicator ${cloudStatus.state}" title="${escapeAttr(title)}" aria-label="${escapeAttr(title)}" data-action="cloud-status">${icon("sync")}<span>${CLOUD_STATE_LABELS[cloudStatus.state] || "Sinhronizacija"}</span><i></i></button>`;
}

function view() {
  const transactionTabs = [["transactions", "Vse"], ["incomes", "Prihodki"], ["expenses", "Stroški"]];
  const wealthTabs = [["wealth", "Računi"], ["investments", "Investicije"], ["networth", "Neto vrednost"]];
  const liabilityTabs = [["liabilities", "Obveznosti"], ["taxes", "Davki"]];
  const reviewTabs = [["goals", "Cilji"], ["monthly", "Mesečni pregled"], ["analytics", "Analitika"]];
  if (isSimpleMode()) {
    const simpleViews = {
      dashboard: simpleHomeView,
      transactions: simpleEntriesView,
      overview: simpleOverviewView,
      settings: settingsView,
      imports: importsView,
      setup: setupView,
    };
    return (simpleViews[active] || simpleViews[activeNavParent()] || simpleHomeView)();
  }
  const views = {
    dashboard: dashboardView,
    incomes: () => sectionTabs(transactionTabs) + collectionView("incomes", "Prihodki", null, filterHtml("incomes")),
    expenses: () => sectionTabs(transactionTabs) + collectionView("expenses", "Stroški", null, filterHtml("expenses")),
    transactions: () => sectionTabs(transactionTabs) + transactionsView(),
    accounts: () => sectionTabs(wealthTabs) + accountsView(),
    wealth: () => sectionTabs(wealthTabs) + accountsView(),
    investments: () => sectionTabs(wealthTabs) + investmentsView(),
    networth: () => sectionTabs(wealthTabs) + netWorthView(),
    liabilities: () => sectionTabs(liabilityTabs) + collectionView("liabilities", "Obveznosti", liabilityColumns()),
    taxes: () => sectionTabs(liabilityTabs) + collectionView("taxes", "Davčni dogodki", taxColumns()),
    goals: () => sectionTabs(reviewTabs) + goalsView(),
    monthly: () => sectionTabs(reviewTabs) + monthlyView(),
    analytics: () => sectionTabs(reviewTabs) + analyticsView(),
    imports: importsView,
    setup: setupView,
    settings: settingsView,
  };
  return (views[active] || dashboardView)();
}

function dashboardView() {
  const data = monthlyData();
  const reviewCount = reviewTransactions().length;
  const liquidAccounts = data.countedAccounts.filter(isSpendableAccount);
  const netWorthHint = data.netWorthChange === null
    ? "primerjava bo na voljo po naslednjem zaključenem mesecu"
    : `${signed(data.netWorthChange)} od prejšnjega meseca`;
  const metrics = [
    ["Prihodki", data.incomeTotal, monthLabel(filters.month, filters.year), "positive"],
    ["Stroški", data.expenseTotal, monthLabel(filters.month, filters.year), "negative"],
    ["Prihranek", data.saved, `${NUMBER.format(data.savingsRate)} % plače`, data.saved >= 0 ? "positive" : "negative"],
    ["Investirano", data.invested, "dodano v mesecu", "positive"],
    ["Neto vrednost", data.netWorth, netWorthHint, data.netWorthChange === null || data.netWorthChange >= 0 ? "positive" : "negative"],
    ["Obveznosti", data.liabilities, upcomingLiabilities().length ? `${upcomingLiabilities().length} z rokom v 30 dneh` : "ni rokov v naslednjih 30 dneh", "warning"],
  ];
  return `
    ${dataHealthDashboardNotice()}
    <div class="card month-bar"><div class="card-body filter-bar">${simpleMonthNav()}</div></div>
    <section class="grid metrics">${metrics.map(metricCard).join("")}</section>
    <section class="dashboard-charts" style="margin-top:14px">
      <div class="card dashboard-link" data-nav="networth">
        <div class="card-header"><h3>Gibanje neto vrednosti</h3><span class="pill">ob zaključkih mesecev</span></div>
        <div class="card-body">${trendChart(netWorthSeries())}</div>
      </div>
      <div class="card dashboard-link" data-nav="analytics">
        <div class="card-header"><h3>Stroški po mesecih</h3><span class="pill">zadnjih 6 mesecev</span></div>
        <div class="card-body">${columnChart(monthlyExpenseColumns(), (value) => Math.round(value).toLocaleString("sl-SI"))}</div>
      </div>
      <div class="card dashboard-link" data-nav="expenses">
        <div class="card-header"><h3>Stroški po skupinah</h3></div>
        <div class="card-body">${donutChart(groupByCategoryGroup(data.expenses))}</div>
      </div>
    </section>
    <section class="dashboard-widgets${hasRecurringRules() ? "" : " three"}" style="margin-top:14px">
      <div class="card dashboard-link" data-nav="accounts"><div class="card-header"><h3>Računi</h3></div><div class="card-body">${bars(liquidAccounts.map((a) => [a.name, a.balance]))}</div></div>
      <div class="card dashboard-link" data-nav="liabilities"><div class="card-header"><h3>Obveznosti v 30 dneh</h3></div><div class="card-body">${upcomingHtml()}</div></div>
      <div class="card dashboard-link" data-nav="goals"><div class="card-header"><h3>Cilji</h3></div><div class="card-body">${goalSummary()}</div></div>
      ${hasRecurringRules() ? `<div class="card dashboard-link" data-nav="transactions"><div class="card-header"><h3>Pričakovani vnosi</h3><span class="pill">${missingRecurringTransactions().length}</span></div><div class="card-body">${recurringAlertsHtml()}</div></div>` : ""}
    </section>
    <section class="card" style="margin-top:18px"><div class="card-header"><h3>Nedavne transakcije</h3><button class="button secondary" data-nav="transactions">Prikaži vse</button></div><div class="card-body table-wrap">${modernTransactionsTable(recentTransactions(6))}</div></section>
  `;
}

function metricCard([label, value, hint, tone]) {
  const target = dashboardNavTargets[label] || "";
  return `<article class="card metric ${target ? "dashboard-link" : ""}" ${target ? `data-nav="${target}"` : ""}><div class="metric-top"><span>${label}</span><i class="metric-icon ${tone}">${metricIcons[label] ? icon(metricIcons[label]) : "€"}</i></div><strong class="${tone}">${money(value)}</strong><small>${hint}</small></article>`;
}

function unavailableMetric(label, hint) {
  return `<article class="card metric"><div class="metric-top"><span>${label}</span><i class="metric-icon">-</i></div><strong>Ni podatka</strong><small>${hint}</small></article>`;
}

function signed(value) {
  return `${value >= 0 ? "+" : ""}${money(value)}`;
}

function upcomingHtml() {
  const items = upcomingLiabilities();
  if (!items.length) return `<div class="empty">Ni odprtih obveznosti v naslednjih 30 dneh.</div>`;
  return `<div class="notice">${items.map((item) => `<div class="notice-item"><strong>${escapeHtml(item.name)}</strong><br><span>${money(item.amount)} do ${escapeHtml(item.dueDate || "")}</span><br><span class="pill">${escapeHtml(item.category || "")}</span></div>`).join("")}</div>`;
}

function filterHtml(collection) {
  const extra = collection === "incomes"
    ? `<label>Kategorija<select data-filter="category"><option value="">Vse</option>${visibleCategories(incomeCategories, filters.category).map((c) => option(c, filters.category)).join("")}</select></label><label>Vir<input data-filter="source" value="${escapeAttr(filters.source)}"></label>`
    : `<label>Kategorija<select data-filter="category"><option value="">Vse</option>${visibleCategories(expenseCategories, filters.category).map((c) => option(c, filters.category)).join("")}</select></label><label>Račun<input data-filter="account" value="${escapeAttr(filters.account)}"></label>`;
  return `<div class="card"><div class="card-body filter-bar">
    ${simpleMonthNav()}
    <div class="filters">${extra}</div>
  </div></div>`;
}

function collectionView(collection, title, columns, filtersHtml = "") {
  let rows = [...state[collection]];
  if (collection === "incomes") {
    rows = rows.filter((item) => sameMonth(item)).filter((item) => !filters.category || item.category === filters.category).filter((item) => !filters.source || String(item.source || "").toLowerCase().includes(filters.source.toLowerCase()));
  }
  if (collection === "expenses") {
    rows = rows.filter((item) => sameMonth(item)).filter((item) => !filters.category || item.category === filters.category).filter((item) => !filters.account || String(item.account || "").toLowerCase().includes(filters.account.toLowerCase()));
  }
  return `${filtersHtml}<div class="card" data-collection="${collection}" data-total-rows="${state[collection].length}" data-visible-rows="${rows.length}" style="margin-top:14px"><div class="card-header"><h3>${title}</h3><span class="pill">${rows.length} vnosov</span></div><div class="card-body table-wrap">${table(collection, rows, columns)}</div></div>`;
}

function reimbursementTargetLabel(income) {
  const expense = income.reimbursedExpenseId ? (state.expenses || []).find((item) => item.id === income.reimbursedExpenseId) : null;
  if (expense) return `za: ${escapeHtml(expense.name || "strošek")} (${escapeHtml(expense.date)})${income.reimbursementAuto ? " · samodejno" : ""}`;
  return `zmanjša: ${escapeHtml(income.reimbursementCategory || "drugo")}`;
}

function ledgerTable(collection, rows) {
  if (!rows.length) return `<div class="empty">Ni vnosov.</div>`;
  const isExpense = collection === "expenses";
  const allocations = isExpense ? reimbursementAllocations() : null;
  const body = [...rows].sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).map((row) => {
    const amount = Math.abs(Number(row.amount || 0));
    const reimbursement = !isExpense && isReimbursementIncome(row);
    const groupLabel = isExpense ? row.categoryGroup || categoryGroupFor(row.category) : reimbursement ? "Vračilo" : `Prihodek · ${incomeClassification(row)}`;
    const reimbursed = isExpense ? reimbursedAmount(row.id, allocations) : 0;
    const details = [
      row.subcategory ? escapeHtml(row.subcategory) : "",
      isExpense && row.kind && row.kind !== "variabilen" ? escapeHtml(row.kind) : "",
      reimbursement ? reimbursementTargetLabel(row) : "",
    ].filter(Boolean).join(" · ");
    const extra = !isExpense && row.source && row.source !== row.account ? row.source : "";
    const note = [extra, row.note && !/^(Sinhronizirano|Uvoženo) /.test(row.note) ? row.note : ""].filter(Boolean).join(" · ");
    return `<tr>
      <td class="tx-date" title="${escapeAttr(row.date || "")}">${shortDate(row.date)}</td>
      <td class="tx-desc"><strong>${escapeHtml(row.name || "")}</strong>${note ? `<small class="muted">${escapeHtml(note)}</small>` : ""}<small class="tx-mobile-meta">${shortDate(row.date)} · ${escapeHtml(row.account || "brez računa")} · ${escapeHtml(groupLabel)}</small></td>
      <td class="tx-group">${escapeHtml(groupLabel)}</td>
      <td class="tx-category"><span class="pill">${escapeHtml(row.category || "drugo")}</span>${details ? `<small class="muted">${details}</small>` : ""}</td>
      <td class="tx-account">${escapeHtml(row.account || "Ni določen")}</td>
      <td class="tx-amount"><strong class="${isExpense ? "negative" : "positive"}">${money(isExpense ? -amount : amount)}</strong>${reimbursed ? `<small class="muted">povrnjeno ${money(reimbursed)} · tvoj del ${money(netExpenseAmount(row, allocations))}</small>` : ""}</td>
      <td class="tx-menu">${rowActionMenu(collection, row.id)}</td>
    </tr>`;
  }).join("");
  return `<table class="tx-table"><thead><tr><th>Datum</th><th>Opis</th><th>${isExpense ? "Skupina" : "Vrsta"}</th><th>Kategorija</th><th>Račun</th><th class="tx-amount">Znesek</th><th></th></tr></thead><tbody>${body}</tbody></table>`;
}

function sortedSnapshots() {
  return [...(state.snapshots || [])].sort((a, b) => Number(b.year) - Number(a.year) || Number(b.month) - Number(a.month));
}

function table(collection, rows, columns) {
  if (["incomes", "expenses"].includes(collection)) return ledgerTable(collection, rows);
  if (!rows.length) return `<div class="empty">Ni vnosov.</div>`;
  return `<table><thead><tr>${columns.map((c) => `<th>${c[0]}</th>`).join("")}<th></th></tr></thead><tbody>${rows.map((row) => `<tr>${columns.map(([, renderCell]) => `<td>${renderCell(row)}</td>`).join("")}<td>${rowActionMenu(collection, row.id)}</td></tr>`).join("")}</tbody></table>`;
}

function reimbursementIncomeForRow(collection, id) {
  if (collection === "incomes") {
    const income = (state.incomes || []).find((item) => item.id === id);
    return isReimbursementIncome(income) ? income.id : "";
  }
  if (collection === "transactions") {
    const tx = (state.transactions || []).find((item) => item.id === id);
    return tx?.category === REIMBURSEMENT_CATEGORY && tx.linkedIncomeId ? tx.linkedIncomeId : "";
  }
  return "";
}

function rowActionMenu(collection, id, { allowRule = false, allowDuplicate = false, allowRecurring = false } = {}) {
  const key = `${collection}:${id}`;
  const linkIncomeId = rowMenuOpen === key ? reimbursementIncomeForRow(collection, id) : "";
  const sharedExpenseId = rowMenuOpen === key ? sharedExpenseIdForRow(collection, id) : "";
  const paybackExpenseId = rowMenuOpen === key ? paybackExpenseIdForRow(collection, id) : "";
  return `<div class="row-menu-wrap">
    <button class="icon-btn row-menu-trigger" type="button" title="Več možnosti" aria-label="Več možnosti" data-row-menu="${escapeAttr(key)}">${icon("more")}</button>
    ${rowMenuOpen === key ? `<div class="row-menu">
      <button type="button" data-edit="${escapeAttr(key)}">Uredi</button>
      ${linkIncomeId ? `<button type="button" data-link-reimbursement="${escapeAttr(linkIncomeId)}">Poveži z računom</button>` : ""}
      ${paybackExpenseId ? `<button type="button" data-expense-paybacks="${escapeAttr(paybackExpenseId)}">Poveži z vračilom</button>` : ""}
      ${sharedExpenseId ? `<button type="button" data-shared-expense="${escapeAttr(sharedExpenseId)}">Deljen račun (čakam vračilo)</button>` : ""}
      ${allowDuplicate ? `<button type="button" data-duplicate-transaction="${escapeAttr(id)}">Podvoji</button>` : ""}
      ${allowRecurring ? `<button type="button" data-recurring-from-transaction="${escapeAttr(id)}">Nastavi kot ponavljajoče</button>` : ""}
      ${allowRule ? `<button type="button" data-rule-from-transaction="${escapeAttr(id)}">Zapomni pravilo</button>` : ""}
      <button class="danger-text" type="button" data-delete="${escapeAttr(key)}">Izbriši</button>
    </div>` : ""}
  </div>`;
}

function transactionsView() {
  const review = reviewTransactions();
  const ready = recentTransactions(200);
  const reviewCard = review.length
    ? `<section class="card review-card"><div class="card-header"><div><h3>Za pregled</h3><p>Te transakcije potrebujejo tvojo potrditev kategorije.</p></div><span class="pill">${review.length} odprtih</span></div>${reviewReimbursements().length ? `<div class="card-body review-bulk"><button class="button" type="button" data-action="link-review-reimbursements">Poveži vračila z računi (${reviewReimbursements().length})</button></div>` : ""}<div class="card-body table-wrap">${modernTransactionsTable(review, { review: true })}</div></section>`
    : "";
  const topCards = [dataHealthCard(), reviewCard, possibleReimbursementsCard(), openPaybacksCard(), unusualExpensesCard()].filter(Boolean);
  const transferCount = (state.transactions || []).filter((t) => t.status === "interni transfer").length;
  return `${topCards.join(`<div style="height:18px"></div>`)}
  ${hasRecurringRules() ? recurringTransactionsView() : ""}
  <section class="card"${topCards.length || hasRecurringRules() ? ` style="margin-top:18px"` : ""}><div class="card-header"><h3>Vse transakcije</h3><div class="tx-stats"><span><b>${(state.transactions || []).length}</b> skupaj</span>${review.length ? `<span class="warning"><b>${review.length}</b> za pregled</span>` : ""}${transferCount ? `<span><b>${transferCount}</b> ${["prenosov", "prenos", "prenosa", "prenosi", "prenosi"][transferCount % 100 < 5 ? transferCount % 100 : 0]}</span>` : ""}</div></div><div class="card-body table-wrap">${modernTransactionsTable(ready, { monthHeaders: true })}</div></section>`;
}

function hasRecurringRules() {
  return (state.recurringTransactions || []).length > 0;
}

function recurringTransactionsView() {
  const rows = state.recurringTransactions || [];
  const missing = missingRecurringTransactions(filters.month, filters.year);
  const upcoming = pendingRecurringTransactions(filters.month, filters.year)
    .filter((item) => !missing.some((missingItem) => missingItem.id === item.id));
  return `<section class="card" style="margin-top:18px"><div class="card-header"><div><h3>Ponavljajoče transakcije</h3><p>Pričakovani mesečni prihodki in stroški.</p></div><button class="button secondary" data-add="recurringTransactions">Dodaj pravilo</button></div><div class="card-body">
    ${missing.length ? `<div class="recurring-alerts">${missing.map((item) => `<div><span><strong>${escapeHtml(item.name)}</strong><small>manjka od ${item.day}. dne · ${money(item.amount)}</small></span><button class="button secondary" type="button" data-create-recurring="${escapeAttr(item.id)}">Potrdi vnos</button></div>`).join("")}</div>` : `<div class="notice-good">Ni zapadlih manjkajočih vnosov.</div>`}
    ${upcoming.length ? `<div class="recurring-upcoming"><strong>Prihajajoči vnosi</strong>${upcoming.map((item) => `<span>${escapeHtml(item.name)} <small>${item.day}. dan · ${money(item.amount)}</small></span>`).join("")}</div>` : ""}
    <div class="table-wrap" style="margin-top:14px">${table("recurringTransactions", rows, [["Naziv", (r) => escapeHtml(r.name ?? "")], ["Vrsta", (r) => escapeHtml(r.kind ?? "")], ["Znesek", (r) => money(r.amount)], ["Kategorija", (r) => escapeHtml(r.category ?? "")], ["Račun", (r) => escapeHtml(r.account ?? "")], ["Dan", (r) => escapeHtml(r.day ?? "")], ["Status", (r) => escapeHtml(r.active ?? "")]])}</div>
  </div></section>`;
}

function recurringMatchesEntry(rule, month, year) {
  const rows = rule.kind === "prihodek" ? state.incomes : state.expenses;
  return rows.some((item) =>
    sameMonth(item, "date", month, year)
    && normalizeText(item.name) === normalizeText(rule.name)
    && (!rule.account || normalizeText(item.account || item.source) === normalizeText(rule.account))
    && Math.abs(Number(item.amount || 0) - Number(rule.amount || 0)) < 0.02
  );
}

function recurringDueDate(rule, month, year) {
  const maxDay = new Date(Number(year), Number(month), 0).getDate();
  const day = Math.min(maxDay, Math.max(1, Number(rule.day || 1)));
  return new Date(Number(year), Number(month) - 1, day, 23, 59, 59, 999);
}

function pendingRecurringTransactions(month = currentMonth, year = currentYear) {
  return (state.recurringTransactions || []).filter((rule) =>
    rule.active !== "začasno ustavljeno" && !recurringMatchesEntry(rule, month, year)
  );
}

function missingRecurringTransactions(month = currentMonth, year = currentYear) {
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  return pendingRecurringTransactions(month, year).filter((rule) => recurringDueDate(rule, month, year) <= endOfToday);
}

function recurringAlertsHtml() {
  const missing = missingRecurringTransactions();
  if (!missing.length) return `<div class="empty">Ni manjkajočih pričakovanih vnosov.</div>`;
  return `<div class="compact-list">${missing.slice(0, 4).map((item) => `<div><span>${escapeHtml(item.name)}</span><strong>${money(item.amount)}</strong></div>`).join("")}</div>`;
}

function createRecurringTransaction(ruleId) {
  const rule = (state.recurringTransactions || []).find((item) => item.id === ruleId);
  if (!rule) return;
  const month = Number(filters.month || currentMonth);
  const year = Number(filters.year || currentYear);
  if (recurringMatchesEntry(rule, month, year)) return;
  const maxDay = new Date(year, month, 0).getDate();
  const date = iso(year, month, Math.min(maxDay, Math.max(1, Number(rule.day || 1))));
  if (rule.kind === "prihodek") {
    upsertIncome({ date, name: rule.name, amount: rule.amount, category: rule.category, incomeType: "reden", source: "Ponavljajoči vnos", account: rule.account, note: rule.note || "Ponavljajoči vnos" }, true);
  } else {
    upsertExpense({ date, name: rule.name, amount: rule.amount, category: rule.category, subcategory: "", account: rule.account, kind: rule.category === "naročnine" || rule.category === "zavarovanja" ? "fiksen" : "variabilen", note: rule.note || "Ponavljajoči vnos" }, true);
  }
  refreshClosedMonthsAfterCorrection(closedPeriodsForDates([date]), `Ponavljajoči vnos "${rule.name}"`);
  save();
  render();
}

function countCard(label, value, hint, tone) {
  return `<article class="card metric"><div class="metric-top"><span>${label}</span><i class="metric-icon ${tone}">${metricIcons[label] || "TR"}</i></div><strong class="${tone}">${NUMBER.format(value)}</strong><small>${hint}</small></article>`;
}

function reviewReimbursements() {
  return (state.transactions || []).filter((tx) => tx.status === "za pregled" && tx.category === REIMBURSEMENT_CATEGORY && Number(tx.amount) > 0);
}

// ---- Dialog for choosing the bill a payback covers ----

// Paybacks that arrived before their bill: still in review, or saved without a bill.
function earlierPaybacksForNewBills(newExpenses) {
  const bills = (newExpenses || []).filter((expense) => !REIMBURSEMENT_IGNORED_EXPENSE_CATEGORIES.has(expense.category));
  if (!bills.length) return [];
  const billAfter = (date) => bills.some((expense) => expense.date >= date && expense.date <= shiftIsoDate(date, REIMBURSEMENT_DAYS_AFTER));
  const pendingRows = reviewReimbursements()
    .filter((tx) => billAfter(tx.date))
    .map((tx) => ({ kind: "tx", id: tx.id }));
  const unlinked = (state.incomes || [])
    .filter((income) => isReimbursementIncome(income) && !income.reimbursedExpenseId && billAfter(income.date))
    .map((income) => ({ kind: "income", id: income.id }));
  return [...pendingRows, ...unlinked];
}

function reimbursementDialogEntry(entry) {
  if (!entry) return null;
  if (entry.kind === "income") {
    const income = (state.incomes || []).find((item) => item.id === entry.id);
    return income ? { ...entry, income, payback: { id: income.id, date: income.date, amount: Math.abs(Number(income.amount || 0)), name: income.name, originalDescription: income.originalDescription || "" } } : null;
  }
  const tx = (state.transactions || []).find((item) => item.id === entry.id);
  if (!tx) return null;
  const income = tx.linkedIncomeId ? (state.incomes || []).find((item) => item.id === tx.linkedIncomeId) : null;
  if (income) return { kind: "income", id: income.id, income, payback: { id: income.id, date: income.date, amount: Math.abs(Number(income.amount || 0)), name: income.name, originalDescription: income.originalDescription || "" } };
  return { ...entry, tx, payback: { id: "", date: tx.date, amount: Math.abs(Number(tx.amount || 0)), name: tx.description, originalDescription: tx.originalDescription || tx.description } };
}

// Bills a payback can cover: those it fits (bill not yet paid back in full) first, each group ordered
// by how close the bill is in time to the payback.
function reimbursementChoices(payback, limit = 40) {
  const allocations = reimbursementAllocations(payback.id || "");
  const payer = payerName(payback);
  const usual = payerUsualCategories(payer, payback.id || "");
  const from = shiftIsoDate(payback.date, -REIMBURSEMENT_DAYS_BEFORE);
  const to = shiftIsoDate(payback.date, REIMBURSEMENT_DAYS_AFTER);
  return (state.expenses || [])
    .filter((expense) => expense.date >= from && expense.date <= to && Math.abs(Number(expense.amount || 0)) > 0 && !REIMBURSEMENT_IGNORED_EXPENSE_CATEGORIES.has(expense.category))
    .map((expense) => {
      const total = Math.abs(Number(expense.amount || 0));
      const already = reimbursedAmount(expense.id, allocations);
      const days = daysBetween(expense.date, payback.date);
      const expected = billExpectsPayer(expense, payer, allocations);
      return { expense, total, already, days, fits: total - already >= payback.amount - 0.01, expected, preferred: expected || usual.has(expense.category) };
    })
    // Bills waiting for this person (or in categories they usually pay back) go first among those that fit.
    .sort((a, b) => Number(b.fits) - Number(a.fits) || Number(b.preferred) - Number(a.preferred) || Math.abs(a.days) - Math.abs(b.days) || b.days - a.days)
    .slice(0, limit);
}

function dayCountLabel(days) {
  const n = Math.abs(days);
  if (n === 0) return "isti dan";
  const word = n % 100 === 1 ? "dan" : n % 100 === 2 ? "dneva" : "dni";
  return `${n} ${word} ${days > 0 ? "prej" : "pozneje"}`;
}

function openReimbursementDialog(queue) {
  const entries = queue.filter((entry) => reimbursementDialogEntry(entry));
  if (!entries.length) return;
  modal = { collection: "linkReimbursement", title: "Poveži vračilo", item: { queue: entries, position: 0 } };
  rowMenuOpen = "";
  render();
}

function reimbursementDialogHtml() {
  const { queue, position } = modal.item;
  const entry = reimbursementDialogEntry(queue[position]);
  if (!entry) return "";
  const { payback, income } = entry;
  const choices = reimbursementChoices(payback);
  const best = reimbursementCandidates({ ...payback, category: REIMBURSEMENT_CATEGORY }, 1)[0];
  const suggestedId = best && best.score >= 20 ? best.expense.id : "";
  const decided = Boolean(income && isReimbursementIncome(income) && income.reimbursedExpenseId !== undefined && income.reimbursedExpenseId !== "auto");
  const currentId = decided ? income.reimbursedExpenseId : suggestedId;
  const linked = currentId ? (state.expenses || []).find((item) => item.id === currentId) : null;
  if (linked && !choices.some((choice) => choice.expense.id === linked.id)) {
    const total = Math.abs(Number(linked.amount || 0));
    choices.unshift({ expense: linked, total, already: reimbursedAmount(linked.id, reimbursementAllocations(payback.id || "")), days: daysBetween(linked.date, payback.date), fits: true });
  }
  const noneChecked = decided && !income.reimbursedExpenseId;
  const categories = visibleCategories(withCurrentCategory(expenseCategories, income?.reimbursementCategory), income?.reimbursementCategory).filter((category) => !REIMBURSEMENT_IGNORED_EXPENSE_CATEGORIES.has(category));
  const payer = payerName(payback);
  const usual = [...payerUsualCategories(payer, payback.id || "")].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const choiceHtml = ({ expense, total, already, days, fits, expected }) => `<label class="reimbursement-choice${expense.id === suggestedId ? " suggested" : ""}${fits ? "" : " too-small"}" data-reimbursement-choice="${escapeAttr(normalizeText(`${expense.name} ${expense.category}`))}">
      <input type="radio" name="target" value="${escapeAttr(expense.id)}" ${expense.id === currentId ? "checked" : ""} required>
      <span><strong>${escapeHtml(expense.name || "strošek")}</strong><small>${escapeHtml(expense.date)} · ${dayCountLabel(days)} · ${escapeHtml(expense.category || "")}${already ? ` · že vrnjeno ${money(already)}` : ""}${expected ? ` · čakaš vračilo${sharedPeopleNames(expense).length ? ` (${escapeHtml(sharedPeopleNames(expense).join(", "))})` : ""}` : ""}</small></span>
      <b>${money(total)}</b>${expense.id === suggestedId ? `<em>predlog</em>` : ""}
    </label>`;
  return `<div class="modal-backdrop">
    <form class="modal reimbursement-dialog" data-link-reimbursement-form>
      <div class="modal-head"><h3>Poveži vračilo${queue.length > 1 ? ` (${position + 1}/${queue.length})` : ""}</h3><button type="button" class="icon-btn" data-action="close">X</button></div>
      <div class="modal-body">
        <div class="payback-summary"><strong>${escapeHtml(payback.name || "Vračilo")}</strong><span>${escapeHtml(payback.date)} · <b class="positive">+${money(payback.amount)}</b></span></div>
        ${payer && usual.length ? `<p class="settings-note payer-hint">${escapeHtml(payer)} običajno vrača: ${usual.map(([category, count]) => `${escapeHtml(category)} (${count}×)`).join(", ")}</p>` : ""}
        <p class="settings-note">Izberi račun, ki ga to vračilo pokriva - lahko tudi poznejšega, če ti je kdo plačal vnaprej. Na vrhu so računi, ki se časovno najbolje ujemajo; zatemnjeni so manjši od vračila.</p>
        <input type="search" placeholder="Išči račun ali kategorijo" data-reimbursement-search aria-label="Išči račun">
        <div class="reimbursement-choices">
          ${choices.length ? choices.map(choiceHtml).join("") : `<div class="empty">V 60 dneh pred ali po vračilu ni računov.</div>`}
          <label class="reimbursement-choice none">
            <input type="radio" name="target" value="" ${noneChecked ? "checked" : ""} required>
            <span><strong>Brez računa</strong><small>zmanjša izbrano kategorijo v mesecu vračila</small></span>
            <select name="reimbursementCategory" aria-label="Kategorija">${categories.map((category) => option(category, income?.reimbursementCategory || "restavracije/kava")).join("")}</select>
          </label>
        </div>
      </div>
      <div class="modal-foot reimbursement-actions">
        <button type="button" class="button secondary" data-action="reimbursement-not">Ni vračilo</button>
        <button type="button" class="button secondary" data-action="reimbursement-skip">${position + 1 < queue.length ? "Preskoči" : "Kasneje"}</button>
        <button class="button" type="submit">Poveži</button>
      </div>
    </form>
  </div>`;
}

function advanceReimbursementDialog() {
  const next = modal?.item ? modal.item.position + 1 : 0;
  if (modal?.collection === "linkReimbursement" && next < modal.item.queue.length) {
    modal = { ...modal, item: { ...modal.item, position: next } };
  } else {
    modal = null;
  }
  save();
  render();
}

function saveReimbursementLink(values) {
  const entry = reimbursementDialogEntry(modal?.item?.queue?.[modal.item.position]);
  if (!entry) return advanceReimbursementDialog();
  const before = entry.income ? [entry.income.date, ...reimbursementReportingDates(entry.income)] : [entry.payback.date];
  let income = entry.income;
  if (!income) {
    const saved = upsertTransaction({ id: entry.tx.id, category: REIMBURSEMENT_CATEGORY, type: "prihodek" });
    income = (state.incomes || []).find((item) => item.id === saved.linkedIncomeId);
  }
  if (!income) return advanceReimbursementDialog();
  const target = values.target ? (state.expenses || []).find((item) => item.id === values.target) : null;
  const updated = upsertIncome({
    ...income,
    category: REIMBURSEMENT_CATEGORY,
    reimbursedExpenseId: target?.id || "",
    reimbursementCategory: target?.category || values.reimbursementCategory || "drugo",
  }, true, { silent: true });
  refreshClosedMonthsAfterCorrection(
    closedPeriodsForDates([...before, updated.date, ...reimbursementReportingDates(updated)]),
    `Vračilo deljenega stroška "${updated.name || "vračilo"}"`
  );
  advanceReimbursementDialog();
}

function rejectReimbursement() {
  const entry = reimbursementDialogEntry(modal?.item?.queue?.[modal.item.position]);
  if (entry?.income) {
    const before = [entry.income.date, ...reimbursementReportingDates(entry.income)];
    upsertIncome({ ...entry.income, category: "prihodki", notReimbursement: true }, true, { silent: true });
    refreshClosedMonthsAfterCorrection(closedPeriodsForDates(before), `Nakazilo "${entry.income.name || "prihodek"}" ni vračilo`);
  } else if (entry?.tx) {
    upsertTransaction({ id: entry.tx.id, category: "prihodki", type: "prihodek" });
    refreshClosedMonthsAfterCorrection(closedPeriodsForDates([entry.tx.date]), `Nakazilo "${entry.tx.description || "prihodek"}" ni vračilo`);
  }
  advanceReimbursementDialog();
}

// ---- The other direction: from a bill, choose the paybacks that cover it ----

// Salary-like incomes are never a friend paying back.
const PAYBACK_IGNORED_INCOME_CATEGORIES = new Set(["plača", "regres", "nadure", "študentsko delo", "dividende", "obresti", "interni transfer"]);

// By hand also an investment bought and refunded later (e.g. a Crowdcube round that was cancelled).
function canLinkPaybacks(expense) {
  return Boolean(expense) && Math.abs(Number(expense.amount || 0)) > 0 && (expense.category === "investicije" || !REIMBURSEMENT_IGNORED_EXPENSE_CATEGORIES.has(expense.category));
}

function paybackExpenseIdForRow(collection, id) {
  const expenseId = sharedExpenseIdForRow(collection, id);
  return canLinkPaybacks((state.expenses || []).find((expense) => expense.id === expenseId)) ? expenseId : "";
}

// Incomes (and paybacks still in review) that could pay back this bill: linked ones first, then
// paybacks without a bill and money back from an investment for an investment, then transfers from
// people, each group by how close in time.
function expensePaybackChoices(expense, limit = 40) {
  const from = shiftIsoDate(expense.date, -REIMBURSEMENT_DAYS_BEFORE);
  const to = shiftIsoDate(expense.date, REIMBURSEMENT_DAYS_AFTER);
  const expensesById = new Map((state.expenses || []).map((item) => [item.id, item]));
  const incomes = (state.incomes || [])
    .filter((income) =>
      income.reimbursedExpenseId === expense.id
      || (income.date >= from && income.date <= to && Number(income.amount || 0) > 0 && !PAYBACK_IGNORED_INCOME_CATEGORIES.has(income.category))
    )
    .map((income) => {
      const reimbursement = isReimbursementIncome(income);
      const linkedHere = reimbursement && income.reimbursedExpenseId === expense.id;
      const otherBill = reimbursement && !linkedHere && income.reimbursedExpenseId ? expensesById.get(income.reimbursedExpenseId) : null;
      const personTransfer = isPersonTransferText(income.originalDescription || income.name || "", "transfer");
      const sameCategory = !reimbursement && expense.category === "investicije" && income.category === "investicije";
      const rank = linkedHere ? 0 : (reimbursement && !otherBill) || sameCategory ? 1 : personTransfer || reimbursement ? 2 : 3;
      return { kind: "income", id: income.id, date: income.date, name: income.name, amount: Math.abs(Number(income.amount || 0)), category: income.category, linkedHere, otherBill, rank, days: daysBetween(expense.date, income.date) };
    });
  const pending = reviewReimbursements()
    .filter((tx) => !tx.linkedIncomeId && tx.date >= from && tx.date <= to)
    .map((tx) => ({ kind: "tx", id: tx.id, date: tx.date, name: tx.description, amount: Math.abs(Number(tx.amount || 0)), category: "za pregled", linkedHere: false, otherBill: null, rank: 1, days: daysBetween(expense.date, tx.date) }));
  return [...incomes, ...pending]
    .sort((a, b) => a.rank - b.rank || Math.abs(a.days) - Math.abs(b.days) || String(b.date).localeCompare(String(a.date)))
    .slice(0, limit);
}

function openExpensePaybacksDialog(expenseId) {
  const expense = (state.expenses || []).find((item) => item.id === expenseId);
  if (!canLinkPaybacks(expense)) return;
  modal = { collection: "expensePaybacks", title: "Poveži vračila", item: { id: expense.id } };
  rowMenuOpen = "";
  render();
}

function expensePaybacksModalHtml() {
  const expense = (state.expenses || []).find((item) => item.id === modal.item?.id);
  if (!expense) return "";
  const total = Math.abs(Number(expense.amount || 0));
  const received = reimbursedAmount(expense.id);
  const choices = expensePaybackChoices(expense);
  const choiceHtml = (choice) => `<label class="reimbursement-choice${choice.linkedHere ? " suggested" : ""}" data-reimbursement-choice="${escapeAttr(normalizeText(`${choice.name} ${choice.category}`))}">
      <input type="checkbox" name="payback" value="${escapeAttr(`${choice.kind}:${choice.id}`)}" ${choice.linkedHere ? "checked" : ""}>
      <span><strong>${escapeHtml(choice.name || "prihodek")}</strong><small>${escapeHtml(choice.date)} · ${dayCountLabel(-choice.days)} · ${escapeHtml(choice.category || "")}${choice.otherBill ? ` · zdaj pri računu ${escapeHtml(choice.otherBill.name || "strošek")}` : ""}</small></span>
      <b class="positive">+${money(choice.amount)}</b>${choice.linkedHere ? `<em>povezano</em>` : ""}
    </label>`;
  return `<div class="modal-backdrop">
    <form class="modal reimbursement-dialog" data-expense-paybacks-form>
      <div class="modal-head"><h3>Poveži vračila</h3><button type="button" class="icon-btn" data-action="close">X</button></div>
      <div class="modal-body">
        <div class="payback-summary"><strong>${escapeHtml(expense.name || "strošek")}</strong><span>${escapeHtml(expense.date)} · <b class="negative">${money(-total)}</b>${received ? ` · vrnjeno ${money(received)}` : ""}</span></div>
        <p class="settings-note">Označi prihodke, s katerimi so ti ta račun (delno) vrnili - lahko jih je več, npr. od vsakega prijatelja posebej. Izbrani prihodki se ne štejejo več med prihodke, ampak zmanjšajo ta strošek.</p>
        <input type="search" placeholder="Išči prihodek" data-reimbursement-search aria-label="Išči prihodek">
        <div class="reimbursement-choices">
          ${choices.length ? choices.map(choiceHtml).join("") : `<div class="empty">V 60 dneh pred ali po računu ni prihodkov, ki bi lahko bili vračilo.</div>`}
        </div>
      </div>
      <div class="modal-foot"><button type="button" class="button secondary" data-action="close">Prekliči</button><button class="button" type="submit">Shrani</button></div>
    </form>
  </div>`;
}

// selected: ["income:<id>", "tx:<id>"]. Unticking a linked payback keeps it a payback, without a bill.
function saveExpensePaybacks(selected) {
  const expense = (state.expenses || []).find((item) => item.id === modal?.item?.id);
  if (!expense) return closeModal();
  const chosen = new Set(selected || []);
  const dates = [expense.date];
  for (const income of (state.incomes || []).filter((item) => isReimbursementIncome(item) && item.reimbursedExpenseId === expense.id)) {
    if (chosen.has(`income:${income.id}`)) continue;
    upsertIncome({ ...income, reimbursedExpenseId: "", reimbursementCategory: expense.category || "drugo" }, true, { silent: true });
    dates.push(income.date);
  }
  for (const key of chosen) {
    const [kind, ...rest] = String(key).split(":");
    const id = rest.join(":");
    let income = null;
    if (kind === "tx") {
      const tx = (state.transactions || []).find((item) => item.id === id);
      if (!tx || Number(tx.amount) <= 0) continue;
      const saved = upsertTransaction({ id: tx.id, category: REIMBURSEMENT_CATEGORY, type: "prihodek" });
      income = (state.incomes || []).find((item) => item.id === saved.linkedIncomeId);
    } else {
      income = (state.incomes || []).find((item) => item.id === id);
    }
    if (!income || (isReimbursementIncome(income) && income.reimbursedExpenseId === expense.id)) continue;
    dates.push(income.date, ...reimbursementReportingDates(income));
    upsertIncome({ ...income, category: REIMBURSEMENT_CATEGORY, notReimbursement: false, reimbursedExpenseId: expense.id, reimbursementCategory: expense.category || "drugo" }, true, { silent: true });
  }
  refreshClosedMonthsAfterCorrection(closedPeriodsForDates(dates), `Vračila za račun "${expense.name || "strošek"}"`);
  save();
  closeModal();
}
