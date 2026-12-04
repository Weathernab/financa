// Profiles, login, loading and migrating saved data, backups, saving, profile themes.
"use strict";

async function hashProfileKey(value) {
  const bytes = new TextEncoder().encode(`financa:v1:${String(value || "")}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function profileStorageKey(profileId = currentProfile?.id) {
  return `${PROFILE_DATA_PREFIX}${profileId}`;
}

function createProfileId(name = "") {
  const base = normalizeText(name)
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "user";
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
}

function cleanProfileId(value) {
  return String(value || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
}

function isValidProfileId(value) {
  const id = cleanProfileId(value);
  return Boolean(id && id.length <= 80);
}

function normalizeProfile(profile, fallbackHash = "") {
  if (!profile || typeof profile !== "object") return null;
  let id = cleanProfileId(profile.id || profile.profileId || "");
  if (!isValidProfileId(id)) id = createProfileId(profile.name || "uporabnik");
  return {
    ...profile,
    id,
    keyHash: profile.keyHash || fallbackHash,
    active: profile.active !== false,
  };
}

function normalizedProfilesForSync() {
  const seen = new Set();
  const cleaned = [];
  for (const profile of profiles || []) {
    let next = normalizeProfile(profile);
    if (!next) {
      const name = String(profile?.name || "Uporabnik").trim();
      next = normalizeProfile({ ...profile, id: createProfileId(name), name });
    }
    if (next && !isValidProfileId(next.id)) {
      next = { ...next, id: createProfileId(next.name || "uporabnik") };
    }
    if (!next || seen.has(next.id)) continue;
    seen.add(next.id);
    cleaned.push(next);
  }
  const adminSource = profiles.find((profile) => profile.role === "admin") || currentProfile;
  const adminHash = adminSource?.keyHash || profiles.find((profile) => profile.id === "admin")?.keyHash || "";
  const admin = {
    ...adminSource,
    id: "admin",
    name: adminSource?.name || "Skrbnik",
    role: "admin",
    keyHash: adminHash,
    active: true,
  };
  const withoutDuplicateAdmin = cleaned
    .filter((profile) => profile.id !== "admin")
    .map((profile) => profile.role === "admin" ? { ...profile, role: "user" } : profile);
  return [admin, ...withoutDuplicateAdmin];
}

function currentCloudProfile() {
  if (currentProfile?.role === "admin") {
    return { ...currentProfile, id: "admin", role: "admin", name: currentProfile.name || "Skrbnik" };
  }
  const normalized = normalizeProfile(currentProfile);
  if (normalized) return normalized;
  return null;
}

function saveProfiles() {
  localStorage.setItem(PROFILE_REGISTRY_KEY, JSON.stringify(profiles));
}

function loadBackendConfig() {
  try {
    const stored = JSON.parse(localStorage.getItem(BACKEND_CONFIG_KEY) || "{}");
    const legacy = state?.settings?.googleSheets || {};
    const merged = {
      enabled: Boolean(DEFAULT_CLOUD_ENDPOINT),
      endpoint: DEFAULT_CLOUD_ENDPOINT,
      syncKey: "",
      lastSyncByProfile: {},
      configByProfile: {},
      ...legacy,
      ...stored,
    };
    if (!merged.configByProfile || typeof merged.configByProfile !== "object") merged.configByProfile = {};
    if (!merged.lastSyncByProfile || typeof merged.lastSyncByProfile !== "object") merged.lastSyncByProfile = {};
    return {
      ...merged,
      configByProfile: merged.configByProfile,
      lastSyncByProfile: merged.lastSyncByProfile,
    };
  } catch {
    return { enabled: Boolean(DEFAULT_CLOUD_ENDPOINT), endpoint: DEFAULT_CLOUD_ENDPOINT, syncKey: "", lastSyncByProfile: {}, configByProfile: {} };
  }
}

function saveBackendConfig() {
  localStorage.setItem(BACKEND_CONFIG_KEY, JSON.stringify(backendConfig));
}

function normalizeSecret(value) {
  return String(value || "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .trim();
}

async function initializeProfileSystem() {
  let storedProfiles = [];
  try {
    storedProfiles = JSON.parse(localStorage.getItem(PROFILE_REGISTRY_KEY) || "[]");
  } catch {
    storedProfiles = [];
  }
  if (!Array.isArray(storedProfiles) || !storedProfiles.length) {
    storedProfiles = [{
      id: "admin",
      name: "Skrbnik",
      role: "admin",
      keyHash: await hashProfileKey("admin"),
      createdAt: new Date().toISOString(),
      active: true,
      mustChangeKey: true,
    }];
    localStorage.setItem(PROFILE_REGISTRY_KEY, JSON.stringify(storedProfiles));
  } else {
    const defaultAdminHash = await hashProfileKey("admin");
    storedProfiles = storedProfiles.map((profile) =>
      profile.role === "admin" && profile.mustChangeKey === undefined
        ? { ...profile, mustChangeKey: profile.keyHash === defaultAdminHash }
        : profile
    );
    localStorage.setItem(PROFILE_REGISTRY_KEY, JSON.stringify(storedProfiles));
  }
  const legacyData = localStorage.getItem(STORAGE_KEY);
  const adminKey = `${PROFILE_DATA_PREFIX}admin`;
  if (legacyData && !localStorage.getItem(adminKey)) {
    localStorage.setItem(adminKey, legacyData);
  }
  const sessionProfileId = sessionStorage.getItem(PROFILE_SESSION_KEY);
  const activeProfile = storedProfiles.find((profile) => profile.id === sessionProfileId && profile.active !== false) || null;
  return { profiles: storedProfiles, currentProfile: activeProfile };
}

async function loginWithKey(key) {
  if (loginPending) return;
  const enteredKey = normalizeSecret(key);
  let localAdmin = profiles.find((item) => item.role === "admin" && item.active !== false);
  if (enteredKey === "admin" && !canUseCloudEndpoint()) {
    const keyHash = await hashProfileKey(enteredKey);
    if (!localAdmin) {
      localAdmin = {
        id: "admin",
        name: "Skrbnik",
        role: "admin",
        keyHash,
        createdAt: new Date().toISOString(),
        active: true,
        mustChangeKey: true,
      };
      profiles = [...profiles.filter((item) => item.id !== "admin"), localAdmin];
      saveProfiles();
    }
    sessionCredentialHash = keyHash;
    currentProfile = localAdmin;
    sessionStorage.setItem(PROFILE_SESSION_KEY, localAdmin.id);
    sessionStorage.setItem(PROFILE_CREDENTIAL_SESSION_KEY, keyHash);
    state = loadState();
    active = state.settings.setupCompleted ? "dashboard" : "setup";
    authMessage = "";
    cloudReady = false;
    render();
    initializeGoogleSheetsSync();
    return;
  }
  const cloudConfig = googleSheetsConfig();
  if (canUseCloudEndpoint(cloudConfig) && hasValidSyncKey(cloudConfig) && enteredKey === cloudConfig.syncKey) {
    const keyHash = await hashProfileKey(enteredKey);
    const adminProfile = {
      ...(localAdmin || {}),
      id: "admin",
      name: localAdmin?.name || "Skrbnik",
      role: "admin",
      keyHash,
      active: true,
      mustChangeKey: false,
      createdAt: localAdmin?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    profiles = [...profiles.filter((item) => item.id !== "admin"), adminProfile];
    saveProfiles();
    sessionCredentialHash = keyHash;
    currentProfile = adminProfile;
    sessionStorage.setItem(PROFILE_SESSION_KEY, adminProfile.id);
    sessionStorage.setItem(PROFILE_CREDENTIAL_SESSION_KEY, keyHash);
    state = loadState();
    active = state.settings.setupCompleted ? "dashboard" : "setup";
    authMessage = "";
    cloudReady = false;
    render();
    initializeGoogleSheetsSync();
    return;
  }
  loginPending = true;
  authMessage = "";
  render();
  try {
    const keyHash = await hashProfileKey(enteredKey);
    let profile = normalizeProfile(profiles.find((item) => item.active !== false && item.keyHash === keyHash) || null, keyHash);
    if (!profile) {
      const result = await Promise.race([
        remoteProfileLogin(keyHash, enteredKey),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Prijava se ni odzvala v 20 sekundah. Preveri povezavo in poskusi znova.")), 20000)),
      ]);
      profile = normalizeProfile(result.profile, keyHash);
      if (!profile) throw new Error("Profil nima veljavnega ID-ja.");
      profiles = [...profiles.filter((item) => item.id !== profile.id), { ...profile, keyHash }];
      saveProfiles();
    }
    if (!profile) throw new Error("Ključ ni pravilen.");
    sessionCredentialHash = keyHash;
    currentProfile = profile;
    sessionStorage.setItem(PROFILE_SESSION_KEY, profile.id);
    sessionStorage.setItem(PROFILE_CREDENTIAL_SESSION_KEY, keyHash);
    state = loadState();
    active = state.settings.setupCompleted ? "dashboard" : "setup";
    authMessage = "";
    cloudReady = false;
    loginPending = false;
    applyThemeAttribute();
    render();
    if (isLizaProfile()) triggerHeartBurst();
    initializeGoogleSheetsSync();
  } catch (error) {
    authMessage = String(error?.message || "Ključ ni pravilen.")
      .replace(/^Error invoking remote method '[^']+': Error:\s*/i, "");
  } finally {
    if (loginPending) {
      loginPending = false;
      render();
    }
  }
}

function logout() {
  clearTimeout(cloudSaveTimer);
  cloudPendingSave = false;
  sessionStorage.removeItem(PROFILE_SESSION_KEY);
  sessionStorage.removeItem(PROFILE_CREDENTIAL_SESSION_KEY);
  currentProfile = null;
  sessionCredentialHash = "";
  state = emptyState({ setupCompleted: false });
  active = "login";
  cloudReady = false;
  cloudStatus = { state: "local", message: "Podatki so shranjeni lokalno." };
  applyThemeAttribute();
  render();
}

function loadState() {
  if (!currentProfile) return emptyState({ setupCompleted: false });
  const raw = localStorage.getItem(profileStorageKey());
  if (!raw) return emptyState({ setupCompleted: false });
  try {
    const loaded = { ...emptyState(), ...JSON.parse(raw) };
    loaded.settings = { ...seedData.settings, ...(loaded.settings || {}) };
    normalizeStateDateFields(loaded);
    cleanupLegacySeedData(loaded);
    cleanupInvalidEmptyEntries(loaded);
    ensureUniqueRecordIds(loaded);
    loaded.accounts = dedupeFinancialItems(loaded.accounts || [], canonicalAssetKey);
    loaded.liabilities = dedupeFinancialItems(loaded.liabilities || [], canonicalDebtKey);
    loaded.transactions = Array.isArray(loaded.transactions) ? loaded.transactions : [];
    loaded.transactions = migrateTransactions(loaded);
    reconcileLedgerLinks(loaded);
    if (loaded.settings.designVersion !== 2) {
      loaded.settings.theme = "dark";
      loaded.settings.designVersion = 2;
    }
    if (loaded.settings.setupCompleted === undefined) {
      loaded.settings.setupCompleted = Boolean(loaded.accounts.length || loaded.liabilities.length || loaded.snapshots.length);
    }
    ensureDailyBackup(loaded);
    return loaded;
  } catch {
    return emptyState({ setupCompleted: false });
  }
}

function cleanupInvalidEmptyEntries(data) {
  data.expenses = (data.expenses || []).filter((item) =>
    String(item.name || "").trim() || Number(item.amount || 0) !== 0
  );
  data.transactions = (data.transactions || []).filter((item) =>
    String(item.description || "").trim() || Number(item.amount || 0) !== 0
  );
}

function ensureUniqueRecordIds(data) {
  const collections = ["incomes", "expenses", "transactions", "accounts", "investments", "liabilities", "taxes", "goals", "snapshots", "monthlyNotes", "importHistory", "categoryRules", "budgets", "recurringTransactions", "monthClosures", "analysisTargets"];
  for (const collection of collections) {
    const seen = new Set();
    data[collection] = (data[collection] || []).map((item) => {
      const originalId = String(item.id || "");
      if (originalId && !seen.has(originalId)) {
        seen.add(originalId);
        return item;
      }
      const id = crypto.randomUUID();
      seen.add(id);
      const repaired = { ...item, id };
      if (collection === "incomes" || collection === "expenses") {
        repaired.linkedTransactionId = "";
      }
      if (collection === "transactions") {
        repaired.linkedIncomeId = "";
        repaired.linkedExpenseId = "";
      }
      return repaired;
    });
  }
}

function cleanupLegacySeedData(data) {
  const hasSetupData = [...(data.accounts || []), ...(data.liabilities || [])].some((item) => item.setupKey);
  if (!hasSetupData) return;
  const legacyAccounts = new Map([
    ["banka", 2700],
    ["gotovina", 500],
    ["ibkr", 3236],
    ["crypto", 535],
    ["avto", 5000],
    ["vespa", 3300],
  ]);
  data.accounts = (data.accounts || []).filter((item) => {
    if (item.setupKey) return true;
    const expected = legacyAccounts.get(normalizeText(item.name));
    return expected === undefined || Math.abs(Number(item.balance || 0) - expected) > 0.02;
  }).map((item) =>
    item.setupKey === "avto" && normalizeText(item.name) === "avto"
      ? { ...item, name: "BMW" }
      : item
  );
  data.liabilities = (data.liabilities || []).filter((item) => {
    if (item.setupKey) return true;
    const name = normalizeText(item.name);
    if (name === "jadrnica" && Math.abs(Number(item.amount || 0) - 1200) < 0.02) return false;
    if (name === "davki" && Math.abs(Number(item.amount || 0) - 4000) < 0.02) return false;
    return true;
  });
  data.snapshots = (data.snapshots || []).filter((item) => {
    const blankNote = !String(item.note || "").trim();
    const legacyFirst = Number(item.assets) === 12800 && Number(item.liabilities) === 5200 && Number(item.netWorth) === 7600;
    const legacySecond = Number(item.assets) === 14700 && Number(item.liabilities) === 5000 && Number(item.netWorth) === 9700;
    return !(blankNote && (legacyFirst || legacySecond));
  });
  data.investments = (data.investments || []).filter((item) => {
    const name = normalizeText(item.name);
    const legacyIbkr = name === "ibkr portfelj" && Number(item.currentValue) === 3236;
    const legacyCrypto = name === "crypto portfelj" && Number(item.currentValue) === 535;
    return !(legacyIbkr || legacyCrypto);
  });
  data.monthlyNotes = (data.monthlyNotes || []).filter((item) =>
    !(item.good === "Začetni pregled je postavljen."
      && item.bad === "Podatki so še testni."
      && item.next === "Zamenjaj seed podatke z realnimi vnosi.")
  );
}

function canonicalAssetKey(item) {
  if (item.setupKey) return item.setupKey;
  const name = normalizeText(item.name);
  const type = normalizeText(item.type);
  if (name === "banka" || name.includes("glavni racun") || type.includes("glavni bancni racun")) return "banka";
  if (name.includes("revolut") || type === "revolut") return "revolut";
  if (name.includes("gotovina") || type === "gotovina") return "gotovina";
  if (name.includes("varceval") || type.includes("varcevalni")) return "varcevalni";
  if (name.includes("ibkr") || type === "ibkr") return "ibkr";
  if (name.includes("crypto") || type === "crypto") return "crypto";
  if (name === "avto") return "avto";
  if (name === "vespa") return "vespa";
  if (name.includes("jadrnica")) return "jadrnica";
  if (name.includes("nepremic")) return "nepremicnine";
  return "";
}

function canonicalDebtKey(item) {
  if (item.setupKey) return item.setupKey;
  const name = normalizeText(item.name);
  if (name === "davki" || name.includes("davcna obveznost")) return "davki";
  if (name === "dolg" || name === "dolgovi") return "dolgovi";
  if (name.includes("kreditna kartic")) return "kreditne_kartice";
  if (name === "kredit" || name.includes("stanovanjski kredit")) return "kredit";
  if (name.includes("leasing")) return "leasing";
  if (name.includes("vecja") && name.includes("placil")) return "vecja_placila";
  if (name === "servisi" || name === "servis") return "servisi";
  if (name.includes("zavarovanja za placilo")) return "zavarovanja";
  return "";
}

function categoryGroupFor(category) {
  if (RETIRED_EXPENSE_CATEGORIES[category]) return categoryGroupFor(RETIRED_EXPENSE_CATEGORIES[category].category);
  const normalized = normalizeText(category);
  const entry = Object.entries(expenseCategoryGroupMap).find(([key]) => normalizeText(key) === normalized);
  return entry?.[1] || "Drugo / za pregled";
}

function withCategoryGroup(item, { force = false } = {}) {
  if (!item || !item.category) return item;
  return { ...item, categoryGroup: !force && item.categoryGroup ? item.categoryGroup : categoryGroupFor(item.category) };
}

function dedupeFinancialItems(items, keyFn) {
  const known = new Map();
  const unknown = [];
  for (const item of items) {
    const canonical = keyFn(item);
    const key = canonical ? `${canonical}|${normalizeText(item.name)}` : "";
    if (!key) {
      unknown.push(item);
      continue;
    }
    const previous = known.get(key);
    if (!previous || financialItemPriority(item) >= financialItemPriority(previous)) known.set(key, item);
  }
  return [...known.values(), ...unknown];
}

function financialItemPriority(item) {
  return (item.setupKey ? 100 : 0) + (item.updatedAt ? new Date(item.updatedAt).getTime() / 1e13 : 0);
}

function migrateTransactions(data) {
  const existing = data.transactions || [];
  if (existing.length) return existing;
  const incomeTransactions = (data.incomes || []).map((item) => ({
    id: crypto.randomUUID(),
    date: item.date,
    description: item.name,
    amount: Number(item.amount || 0),
    currency: item.currency || "EUR",
    category: item.category,
    subcategory: item.subcategory || "",
    account: item.account || item.source || "",
    type: "prihodek",
    status: "pripravljeno",
    source: item.importSource || "ročno",
    confidence: item.importConfidence || "manual",
    linkedIncomeId: item.id,
    note: item.note || "",
  }));
  const expenseTransactions = (data.expenses || []).map((item) => ({
    id: crypto.randomUUID(),
    date: item.date,
    description: item.name,
    amount: -Math.abs(Number(item.amount || 0)),
    currency: item.currency || "EUR",
    category: item.category,
    subcategory: item.subcategory || "",
    account: item.account || "",
    type: "strošek",
    status: "pripravljeno",
    source: item.importSource || "ročno",
    confidence: item.importConfidence || "manual",
    linkedExpenseId: item.id,
    note: item.note || "",
  }));
  return [...incomeTransactions, ...expenseTransactions].sort((a, b) => new Date(b.date) - new Date(a.date));
}

function reconcileLedgerLinks(data) {
  const expenses = new Map((data.expenses || []).map((item) => [item.id, item]));
  const incomes = new Map((data.incomes || []).map((item) => [item.id, item]));
  for (const tx of data.transactions || []) {
    if (tx.status !== "pripravljeno") continue;
    if (Number(tx.amount) < 0 && tx.linkedExpenseId && !expenses.has(tx.linkedExpenseId)) {
      const expense = {
        id: tx.linkedExpenseId,
        linkedTransactionId: tx.id,
        date: tx.date,
        name: tx.description || "Strošek",
        amount: Math.abs(Number(tx.amount || 0)),
        category: tx.category || "drugo",
        subcategory: tx.subcategory || "",
        account: tx.account || "",
        kind: "variabilen",
        note: tx.note || "Obnovljeno iz povezane transakcije",
        currency: tx.currency || "EUR",
        importSource: tx.source,
        importConfidence: tx.confidence,
        balanceAccountId: "",
        balanceImpact: 0,
      };
      data.expenses = [expense, ...(data.expenses || [])];
      expenses.set(expense.id, expense);
    }
    if (Number(tx.amount) > 0 && tx.linkedIncomeId && !incomes.has(tx.linkedIncomeId)) {
      const income = {
        id: tx.linkedIncomeId,
        date: tx.date,
        name: tx.description || "Prihodek",
        amount: Number(tx.amount || 0),
        category: tx.category || "drugo",
        source: tx.account || tx.source || "",
        note: tx.note || "Obnovljeno iz povezane transakcije",
      };
      data.incomes = [income, ...(data.incomes || [])];
      incomes.set(income.id, income);
    }
  }
}

function backupStorageKey(profileId = currentProfile?.id) {
  return `${BACKUP_STORAGE_PREFIX}${profileId || "unknown"}`;
}

function backupHistory() {
  try {
    const backups = JSON.parse(localStorage.getItem(backupStorageKey()) || "[]");
    return Array.isArray(backups) ? backups : [];
  } catch {
    return [];
  }
}

function createBackup(reason = "ročno", sourceState = state) {
  if (!currentProfile || !sourceState || importDryRun) return null;
  const existing = backupHistory();
  const newest = existing[0];
  if (newest && newest.sourceUpdatedAt === (sourceState.meta?.updatedAt || "") && Number(newest.data?.meta?.revision) === Number(sourceState.meta?.revision)) {
    return newest;
  }
  const backup = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    reason,
    sourceUpdatedAt: sourceState.meta?.updatedAt || "",
    summary: syncDataSummary(sourceState),
    data: structuredClone(sourceState),
  };
  return writeBackups([backup, ...existing].slice(0, 12)) ? backup : null;
}

// Mobile browsers allow ~5 MB of localStorage per site, shared with the app data itself.
const BACKUP_BUDGET_CHARS = 1500000;

function writeBackups(backups) {
  let kept = [];
  let total = 0;
  for (const backup of backups) {
    const size = JSON.stringify(backup).length;
    if (kept.length && total + size > BACKUP_BUDGET_CHARS) break;
    kept.push(backup);
    total += size;
  }
  while (kept.length) {
    try {
      localStorage.setItem(backupStorageKey(), JSON.stringify(kept));
      return true;
    } catch {
      kept = kept.slice(0, -1);
    }
  }
  try {
    localStorage.removeItem(backupStorageKey());
  } catch {}
  return false;
}

// Frees space by dropping the oldest backups when the device storage is full.
function persistState() {
  const key = profileStorageKey();
  const json = JSON.stringify(state);
  try {
    localStorage.setItem(key, json);
    return true;
  } catch {}
  let backups = backupHistory();
  while (backups.length) {
    backups = backups.slice(0, -1);
    try {
      if (backups.length) localStorage.setItem(backupStorageKey(), JSON.stringify(backups));
      else localStorage.removeItem(backupStorageKey());
    } catch {}
    try {
      localStorage.setItem(key, json);
      return true;
    } catch {}
  }
  return false;
}

let storageFullWarned = false;

function ensureDailyBackup(sourceState = state) {
  if (!currentProfile || !hasMeaningfulFinancialData(sourceState)) return;
  const today = new Date().toISOString().slice(0, 10);
  if (backupHistory().some((backup) => backup.createdAt?.slice(0, 10) === today && backup.reason === "dnevna")) return;
  createBackup("dnevna", sourceState);
}

function restoreBackup(backupId) {
  const backup = backupHistory().find((item) => item.id === backupId);
  if (!backup?.data) return;
  const currentTime = timestampValue(state.meta?.updatedAt);
  const backupTime = timestampValue(backup.sourceUpdatedAt || backup.createdAt);
  const warning = backupTime < currentTime
    ? "Ta kopija je starejša od trenutnih podatkov. Nadaljevanje bo zamenjalo novejše lokalne podatke."
    : "Obnovim izbrano različico podatkov?";
  if (!confirm(warning)) return;
  createBackup("pred obnovitvijo", state);
  state = importedState(backup.data);
  state.meta = { ...(state.meta || {}), updatedAt: new Date().toISOString(), revision: Number(state.meta?.revision || 0) + 1 };
  save();
  cloudAutoSyncPaused = true;
  cloudStatus = { state: "local", message: "Kopija je obnovljena lokalno. Pred pošiljanjem v Sheets preveri podatke." };
  render();
}

function deleteBackup(backupId) {
  const backups = backupHistory().filter((item) => item.id !== backupId);
  localStorage.setItem(backupStorageKey(), JSON.stringify(backups));
  render();
}

function isLizaProfile(profile = currentProfile) {
  return normalizeText(profile?.name) === "liza";
}

function applyThemeAttribute() {
  const theme = isLizaProfile() ? "liza" : (state.settings.theme || "dark");
  document.documentElement.dataset.theme = theme;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.content = theme === "liza" ? "#ff4f93" : theme === "light" ? "#eef3f8" : "#07101c";
}

function triggerHeartBurst() {
  const layer = document.createElement("div");
  layer.className = "heart-burst";
  const hearts = ["💗", "💖", "💕", "💓", "❤️"];
  for (let i = 0; i < 18; i += 1) {
    const span = document.createElement("span");
    span.textContent = hearts[i % hearts.length];
    span.style.left = `${Math.random() * 100}%`;
    span.style.animationDelay = `${Math.random() * 0.8}s`;
    span.style.animationDuration = `${2.6 + Math.random() * 1.8}s`;
    span.style.fontSize = `${18 + Math.random() * 22}px`;
    layer.appendChild(span);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 5000);
}

let miniHeartThrottle = 0;

function triggerMiniHeartBurst(x, y) {
  const now = Date.now();
  if (now - miniHeartThrottle < 120) return;
  miniHeartThrottle = now;
  const layer = document.createElement("div");
  layer.className = "heart-pop-layer";
  const hearts = ["💗", "💖", "💕"];
  const count = 4 + Math.floor(Math.random() * 3);
  for (let i = 0; i < count; i += 1) {
    const span = document.createElement("span");
    span.textContent = hearts[i % hearts.length];
    span.style.left = `${x}px`;
    span.style.top = `${y}px`;
    span.style.setProperty("--drift", `${Math.round(Math.random() * 70 - 35)}px`);
    span.style.animationDelay = `${Math.random() * 0.1}s`;
    span.style.fontSize = `${12 + Math.random() * 10}px`;
    layer.appendChild(span);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 1000);
}

function save({ touch = true } = {}) {
  if (!currentProfile || importDryRun) return;
  state.meta = {
    schemaVersion: DATA_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    ...(state.meta || {}),
  };
  if (touch) {
    state.meta = {
      ...(state.meta || {}),
      schemaVersion: DATA_SCHEMA_VERSION,
      appVersion: APP_VERSION,
      updatedAt: new Date().toISOString(),
      revision: Number(state.meta?.revision || 0) + 1,
    };
  }
  if (!persistState()) {
    cloudStatus = { state: "error", message: "Shramba na tej napravi je polna, zato sprememba ni shranjena lokalno. Poskušam jo shraniti v Google Sheets." };
    if (!storageFullWarned) {
      storageFullWarned = true;
      alert("Shramba na tej napravi je polna. Sprememba ni shranjena lokalno - pred zapiranjem aplikacije počakaj, da se sinhronizira z Google Sheets.");
    }
  }
  applyThemeAttribute();
  if (touch) {
    try {
      markCloudSavePending();
    } catch {}
    queueCloudSave();
  }
}
