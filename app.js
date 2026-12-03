const EUR = new Intl.NumberFormat("sl-SI", { style: "currency", currency: "EUR" });
const NUMBER = new Intl.NumberFormat("sl-SI", { maximumFractionDigits: 1 });
const STORAGE_KEY = "osebni-financni-dashboard-v1";
const PROFILE_REGISTRY_KEY = "financa-profili-v1";
const PROFILE_SESSION_KEY = "financa-aktivni-profil-v1";
const PROFILE_CREDENTIAL_SESSION_KEY = "financa-prijava-hash-v1";
const PROFILE_DATA_PREFIX = `${STORAGE_KEY}:profil:`;
const BACKEND_CONFIG_KEY = "financa-google-backend-v1";
const BACKUP_STORAGE_PREFIX = "financa-varnostne-kopije-v1:";
const DEFAULT_CLOUD_ENDPOINT = "";
const APP_VERSION = "125";
const DATA_SCHEMA_VERSION = 3;

const now = new Date();
const currentYear = now.getFullYear();
const currentMonth = now.getMonth() + 1;
const pad = (value) => String(value).padStart(2, "0");
const iso = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`;

const incomeCategories = ["plača", "regres", "nadure", "študentsko delo", "povračilo stroškov", "vračilo deljenega stroška", "prodaja stvari", "dividende", "obresti", "prihodki", "interni transfer", "za pregled", "drugo"];
const expenseCategories = ["stanovanje", "hrana", "gorivo", "avto", "zavarovanja", "telefon", "šport", "oblačila", "kozmetika", "študij", "prosti čas", "naročnine", "restavracije/kava", "potovanja", "darila", "zdravje", "orodje/oprema", "davki", "gotovina", "investicije", "spletni nakupi", "bančni stroški", "plačano za druge", "interni transfer", "za pregled", "drugo"];
const expenseCategoryGroups = ["Bivanje", "Hrana", "Transport", "Zdravje in zavarovanja", "Življenjski slog", "Finance in davki", "Nakupi in oprema", "Izobraževanje", "Transferji", "Drugo / za pregled"];
const expenseCategoryGroupMap = {
  stanovanje: "Bivanje",
  hrana: "Hrana",
  "restavracije/kava": "Hrana",
  gorivo: "Transport",
  avto: "Transport",
  zavarovanja: "Zdravje in zavarovanja",
  zdravje: "Zdravje in zavarovanja",
  telefon: "Življenjski slog",
  šport: "Življenjski slog",
  "prosti čas": "Življenjski slog",
  naročnine: "Življenjski slog",
  potovanja: "Življenjski slog",
  darila: "Življenjski slog",
  davki: "Finance in davki",
  investicije: "Finance in davki",
  "bančni stroški": "Finance in davki",
  oblačila: "Nakupi in oprema",
  kozmetika: "Nakupi in oprema",
  študij: "Izobraževanje",
  "orodje/oprema": "Nakupi in oprema",
  "spletni nakupi": "Nakupi in oprema",
  gotovina: "Transferji",
  "interni transfer": "Transferji",
  "plačano za druge": "Transferji",
  transfer: "Transferji",
  "za pregled": "Drugo / za pregled",
  drugo: "Drugo / za pregled",
};
const importCategories = [...new Set([...expenseCategories, ...incomeCategories, "transfer"])];
// Categories the app itself relies on; they cannot be hidden.
const ALWAYS_VISIBLE_CATEGORIES = new Set(["za pregled", "interni transfer", "transfer", "drugo", "prihodki"]);

function hiddenCategorySet() {
  let hidden = state?.settings?.hiddenCategories || [];
  if (typeof hidden === "string") {
    try { hidden = JSON.parse(hidden); } catch { hidden = []; }
  }
  return new Set((Array.isArray(hidden) ? hidden : []).filter((category) => !ALWAYS_VISIBLE_CATEGORIES.has(category)));
}

function isCategoryHidden(category) {
  return hiddenCategorySet().has(category);
}

// Hidden categories disappear from pickers, but a value that is already in use stays selectable.
function visibleCategories(list, current = "") {
  const hidden = hiddenCategorySet();
  return list.filter((category) => !hidden.has(category) || category === current);
}

function setCategoryHidden(category, hidden) {
  if (ALWAYS_VISIBLE_CATEGORIES.has(category)) return;
  const next = hiddenCategorySet();
  if (hidden) next.add(category);
  else next.delete(category);
  state.settings.hiddenCategories = [...next];
}
const confidenceLevels = { high: "Visoko zaupanje", medium: "Srednje zaupanje", low: "Nizko zaupanje", manual: "Ročno potrjeno" };
const accountTypes = ["glavni bančni račun", "Revolut", "gotovina", "varčevalni račun", "IBKR", "crypto", "vozilo", "drugo"];
const investmentTypes = ["ETF", "delnice", "crypto", "obveznice", "cash", "drugo"];
const liabilityStatuses = ["odprto", "delno plačano", "plačano", "preklicano"];
const liabilityCategories = ["davki", "dolg", "nakup", "servis", "zavarovanje", "drugo"];
const taxTypes = ["dohodnina", "kapitalski dobički", "dividende", "obresti", "drugo"];
const taxStatuses = ["treba oddati", "oddano", "treba plačati", "plačano", "pozabljeno / za preveriti"];
const priorities = ["visoka", "srednja", "nizka"];
const setupAssets = [
  ["banka", "Banka / glavni račun", "glavni bančni račun"],
  ["revolut", "Revolut", "Revolut"],
  ["gotovina", "Gotovina", "gotovina"],
  ["varcevalni", "Varčevalni račun", "varčevalni račun"],
  ["ibkr", "IBKR", "IBKR"],
  ["crypto", "Crypto", "crypto"],
  ["nepremicnine", "Nepremičnine", "drugo"],
  ["drugo_premozenje", "Drugo premoženje", "drugo"],
];
const setupDebts = [
  ["davki", "Davki", "davki"],
  ["dolgovi", "Dolgovi", "dolg"],
  ["kredit", "Kredit", "dolg"],
  ["leasing", "Leasing", "dolg"],
  ["kreditne_kartice", "Kreditne kartice", "dolg"],
  ["vecja_placila", "Večja prihajajoča plačila", "nakup"],
  ["servisi", "Servisi", "servis"],
  ["zavarovanja", "Zavarovanja za plačilo", "zavarovanje"],
  ["drugo_obveznosti", "Druge obveznosti", "drugo"],
];

const fields = {
  incomes: [
    ["date", "date", "Datum"],
    ["name", "text", "Naziv"],
    ["amount", "number", "Znesek"],
    ["category", "select", "Kategorija", incomeCategories],
    ["incomeType", "select", "Vrsta prihodka", ["reden", "sezonski", "izreden"]],
    ["source", "text", "Vir"],
    ["account", "account-select", "Račun"],
    ["note", "textarea", "Opomba"],
  ],
  expenses: [
    ["date", "date", "Datum"],
    ["name", "text", "Naziv"],
    ["amount", "number", "Znesek"],
    ["category", "select", "Kategorija", expenseCategories],
    ["categoryGroup", "select", "Skupina", expenseCategoryGroups],
    ["subcategory", "text", "Podkategorija"],
    ["account", "account-select", "Račun"],
    ["kind", "select", "Vrsta", ["fiksen", "variabilen", "enkratni večji"]],
    ["linkedLiabilityId", "liability-id-select", "Poveži z obveznostjo (zmanjša dolg)"],
    ["note", "textarea", "Opomba"],
  ],
  transactions: [
    ["date", "date", "Datum"],
    ["description", "text", "Opis"],
    ["amount", "number", "Znesek"],
    ["currency", "text", "Valuta"],
    ["category", "select", "Kategorija", importCategories],
    ["categoryGroup", "select", "Skupina", expenseCategoryGroups],
    ["subcategory", "text", "Podkategorija"],
    ["account", "account-select", "Račun"],
    ["type", "select", "Tip", ["prihodek", "strošek", "interni transfer", "za pregled"]],
    ["status", "select", "Status", ["pripravljeno", "za pregled", "interni transfer", "možen dvojnik", "nepopolno"]],
    ["note", "textarea", "Opomba"],
  ],
  transfers: [
    ["date", "date", "Datum"],
    ["description", "text", "Opis"],
    ["amount", "number", "Znesek"],
    ["fromAccountId", "account-id-select", "Iz računa"],
    ["toAccountId", "account-id-select", "Na račun"],
    ["note", "textarea", "Opomba"],
  ],
  accounts: [
    ["name", "text", "Naziv"],
    ["balance", "number", "Trenutno stanje"],
    ["type", "select", "Vrsta računa", accountTypes],
    ["note", "textarea", "Opomba"],
  ],
  investments: [
    ["date", "date", "Datum nakupa/vnosa"],
    ["name", "text", "Naziv"],
    ["ticker", "text", "Ticker ali oznaka"],
    ["type", "select", "Vrsta", investmentTypes],
    ["quantity", "number", "Količina"],
    ["averagePrice", "number", "Povprečna nakupna cena"],
    ["currentValue", "number", "Trenutna vrednost"],
    ["addedThisMonth", "number", "Dodano ta mesec"],
    ["note", "textarea", "Opomba"],
  ],
  liabilities: [
    ["name", "text", "Naziv"],
    ["amount", "number", "Znesek"],
    ["dueDate", "date", "Rok plačila"],
    ["status", "select", "Status", liabilityStatuses],
    ["category", "select", "Kategorija", liabilityCategories],
    ["note", "textarea", "Opomba"],
  ],
  taxes: [
    ["date", "date", "Datum"],
    ["name", "text", "Naziv"],
    ["type", "select", "Vrsta davka", taxTypes],
    ["amount", "number", "Znesek"],
    ["status", "select", "Status", taxStatuses],
    ["dueDate", "date", "Rok"],
    ["note", "textarea", "Opomba"],
  ],
  goals: [
    ["name", "text", "Naziv"],
    ["targetAmount", "number", "Ciljni znesek"],
    ["currentAmount", "number", "Trenutni znesek"],
    ["dueDate", "date", "Rok"],
    ["priority", "select", "Prioriteta", priorities],
    ["note", "textarea", "Opomba"],
  ],
  snapshots: [
    ["month", "number", "Mesec"],
    ["year", "number", "Leto"],
    ["assets", "number", "Skupna sredstva"],
    ["liabilities", "number", "Skupne obveznosti"],
    ["netWorth", "number", "Neto vrednost"],
    ["note", "textarea", "Opomba"],
  ],
  monthlyNotes: [
    ["month", "number", "Mesec"],
    ["year", "number", "Leto"],
    ["good", "textarea", "Kaj je šlo dobro"],
    ["bad", "textarea", "Kaj je šlo slabo"],
    ["next", "textarea", "Kaj popraviti naslednji mesec"],
  ],
  categoryRules: [
    ["keyword", "text", "Ključna beseda"],
    ["category", "select", "Kategorija", importCategories],
    ["subcategory", "text", "Podkategorija"],
    ["appliesTo", "select", "Velja za", ["stroški", "prihodki", "oboje"]],
    ["createdAt", "date", "Datum nastanka"],
  ],
  budgets: [
    ["category", "select", "Kategorija", expenseCategories.filter((category) => !["interni transfer", "za pregled"].includes(category))],
    ["monthlyAmount", "number", "Mesečni budget"],
    ["rollover", "select", "Prenos neporabljenega", ["da", "ne"]],
  ],
  recurringTransactions: [
    ["kind", "select", "Vrsta", ["prihodek", "strošek"]],
    ["name", "text", "Naziv"],
    ["amount", "number", "Znesek"],
    ["category", "select", "Kategorija", importCategories.filter((category) => !["interni transfer", "transfer", "za pregled"].includes(category))],
    ["account", "account-select", "Račun"],
    ["day", "number", "Dan v mesecu"],
    ["active", "select", "Status", ["aktivno", "začasno ustavljeno"]],
    ["note", "textarea", "Opomba"],
  ],
  analysisTargets: [
    ["category", "select", "Kategorija", expenseCategories.filter((category) => !["interni transfer", "za pregled"].includes(category))],
    ["targetShare", "number", "Ciljni delež porabe (%)"],
  ],
};

const seedData = {
  settings: {
    currency: "EUR",
    startMonth: `${currentYear}-${pad(currentMonth)}`,
    theme: "dark",
    designVersion: 2,
    roundUpBankExpenses: false,
    roundUpSavingsAccountId: "",
  },
  incomes: [
    { id: crypto.randomUUID(), date: iso(currentYear, currentMonth, 5), name: "Plača", amount: 2100, category: "plača", source: "Zaposlitev", note: "Začetni seed podatek" },
  ],
  expenses: [
    { id: crypto.randomUUID(), date: iso(currentYear, currentMonth, 8), name: "Gorivo", amount: 120, category: "gorivo", subcategory: "avto", account: "Glavni bančni račun", kind: "variabilen", note: "" },
    { id: crypto.randomUUID(), date: iso(currentYear, currentMonth, 12), name: "Zavarovanje avta", amount: 73.5, category: "zavarovanja", subcategory: "avto", account: "Glavni bančni račun", kind: "fiksen", note: "" },
  ],
  transactions: [],
  accounts: [
    { id: crypto.randomUUID(), name: "Banka", balance: 2700, type: "glavni bančni račun", note: "" },
    { id: crypto.randomUUID(), name: "Gotovina", balance: 500, type: "gotovina", note: "" },
    { id: crypto.randomUUID(), name: "IBKR", balance: 3236, type: "IBKR", note: "" },
    { id: crypto.randomUUID(), name: "Crypto", balance: 535, type: "crypto", note: "" },
  ],
  investments: [
    { id: crypto.randomUUID(), date: iso(currentYear, currentMonth, 3), name: "IBKR portfelj", ticker: "ETF mix", type: "ETF", quantity: 1, averagePrice: 3000, currentValue: 3236, addedThisMonth: 250, note: "" },
    { id: crypto.randomUUID(), date: iso(currentYear, currentMonth, 4), name: "Crypto portfelj", ticker: "BTC/ETH", type: "crypto", quantity: 1, averagePrice: 500, currentValue: 535, addedThisMonth: 0, note: "" },
  ],
  liabilities: [
    { id: crypto.randomUUID(), name: "Davki", amount: 4000, dueDate: iso(currentYear, currentMonth, 25), status: "odprto", category: "davki", note: "Večja obveznost" },
  ],
  taxes: [
    { id: crypto.randomUUID(), date: iso(currentYear, currentMonth, 1), name: "Letna davčna evidenca", type: "dohodnina", amount: 4000, status: "treba plačati", dueDate: iso(currentYear, currentMonth, 25), note: "" },
  ],
  goals: [
    { id: crypto.randomUUID(), name: "Emergency fund", targetAmount: 6000, currentAmount: 1700, dueDate: iso(currentYear, 12, 31), priority: "visoka", note: "" },
    { id: crypto.randomUUID(), name: "Investicijski cilj", targetAmount: 10000, currentAmount: 3236, dueDate: iso(currentYear + 1, 6, 30), priority: "srednja", note: "" },
  ],
  snapshots: [],
  monthlyNotes: [
    { id: crypto.randomUUID(), month: currentMonth, year: currentYear, good: "Začetni pregled je postavljen.", bad: "Podatki so še testni.", next: "Zamenjaj seed podatke z realnimi vnosi." },
  ],
  importHistory: [],
  categoryRules: [],
  budgets: [],
  recurringTransactions: [],
  monthClosures: [],
  analysisTargets: [],
};

const navItems = [
  ["dashboard", "Dashboard", "Mesečni pregled glavnih številk"],
  ["transactions", "Transakcije", "Uvožene transakcije in pregled"],
  ["incomes", "Prihodki", "Vnos in filtriranje prihodkov"],
  ["expenses", "Stroški", "Fiksni, variabilni in večji stroški"],
  ["accounts", "Računi", "Denarnice in sredstva"],
  ["wealth", "Premoženje", "Računi, investicije in net worth"],
  ["investments", "Investicije", "Ročna evidenca portfelja"],
  ["networth", "Neto vrednost", "Sredstva minus obveznosti"],
  ["liabilities", "Obveznosti", "Roki in večja plačila"],
  ["taxes", "Davki", "Evidenca davčnih dogodkov"],
  ["goals", "Cilji", "Napredek finančnih ciljev"],
  ["monthly", "Mesečni pregled", "Kaj se je zgodilo ta mesec"],
  ["analytics", "Analitika", "Preprosti trendi in razdelitve"],
  ["overview", "Pregled", "Kam gre denar"],
  ["reviews", "Pregledi", "Cilji, mesečni pregled in analitika"],
  ["imports", "Uvoz podatkov", "Uvoz bančnih in Revolut transakcij"],
  ["setup", "Setup", "Vodeni popis premoženja in dolgov"],
  ["settings", "Nastavitve", "Uvoz, izvoz in tema"],
];

const navGroups = [
  { title: "Pregled", items: ["dashboard", "transactions", "wealth", "liabilities", "reviews"] },
  { title: "Sistem", items: ["settings"] },
];

const navIcons = {
  dashboard: icon("grid"),
  transactions: icon("receipt"),
  incomes: icon("arrowUp"),
  expenses: icon("arrowDown"),
  accounts: icon("wallet"),
  wealth: icon("wallet"),
  investments: icon("trend"),
  networth: icon("chart"),
  liabilities: icon("calendar"),
  taxes: icon("file"),
  goals: icon("target"),
  monthly: icon("calendarCheck"),
  analytics: icon("bars"),
  reviews: icon("bars"),
  overview: icon("chart"),
  imports: icon("upload"),
  setup: icon("sliders"),
  settings: icon("settings"),
};

const dashboardNavTargets = {
  "Prihodki": "incomes",
  "Stroški": "expenses",
  "Prihranek": "monthly",
  "Investirano": "investments",
  "Neto vrednost": "networth",
  "Obveznosti": "liabilities",
};

function icon(name) {
  const paths = {
    grid: `<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><rect x="14" y="14" width="6" height="6"/>`,
    receipt: `<path d="M6 3h12v18l-2-1.2-2 1.2-2-1.2-2 1.2-2-1.2L6 21V3z"/><path d="M9 8h6M9 12h6M9 16h4"/>`,
    arrowUp: `<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/><path d="M5 19h14"/>`,
    arrowDown: `<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/><path d="M5 5h14"/>`,
    wallet: `<path d="M4 7h16v12H4z"/><path d="M4 9l4-4h10v4"/><path d="M16 13h4"/>`,
    trend: `<path d="M4 17l5-5 4 3 7-8"/><path d="M16 7h4v4"/>`,
    chart: `<path d="M5 19V5"/><path d="M5 19h14"/><path d="M8 15l3-4 3 2 4-6"/>`,
    calendar: `<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>`,
    file: `<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/>`,
    target: `<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>`,
    calendarCheck: `<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/><path d="M8 15l2 2 5-5"/>`,
    bars: `<path d="M5 19V5"/><path d="M5 19h15"/><rect x="8" y="12" width="2.8" height="5"/><rect x="13" y="8" width="2.8" height="9"/><rect x="18" y="4" width="2.8" height="13"/>`,
    upload: `<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M5 16v4h14v-4"/>`,
    logout: `<path d="M10 5H5v14h5"/><path d="M14 8l4 4-4 4"/><path d="M8 12h10"/>`,
    sliders: `<path d="M5 7h14M5 17h14"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>`,
    plus: `<path d="M12 5v14M5 12h14"/>`,
    sync: `<path d="M20 7h-5V2"/><path d="M20 7a8 8 0 1 0 1 8"/>`,
    more: `<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>`,
    settings: `<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.1l2-1.5-2-3.4-2.4 1a7 7 0 0 0-1.9-1.1L14.3 3h-4.6L9.4 5.9A7 7 0 0 0 7.5 7l-2.4-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.1l-2 1.5 2 3.4 2.4-1a7 7 0 0 0 1.9 1.1l.3 2.9h4.6l.3-2.9a7 7 0 0 0 1.9-1.1l2.4 1 2-3.4-2-1.5c.1-.3.1-.7.1-1.1z"/>`,
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
}

const metricIcons = {
  Prihodki: "arrowUp",
  Stroški: "arrowDown",
  Prihranek: "wallet",
  Investirano: "trend",
  "Neto vrednost": "chart",
  Obveznosti: "calendar",
};

const profileSystem = await initializeProfileSystem();
let profiles = profileSystem.profiles;
let currentProfile = profileSystem.currentProfile;
// The import preview runs the import on a copy of the data (see importBalancePreview).
let importDryRun = false;
let importPreviewCache = { key: "", report: null };
let state = currentProfile ? loadState() : emptyState({ setupCompleted: false });
if (currentProfile) applyThemeAttribute();
let backendConfig = loadBackendConfig();
let active = currentProfile ? (state.settings.setupCompleted ? "dashboard" : "setup") : "login";
let modal = null;
let addMenuOpen = false;
let rowMenuOpen = "";
let settingsTab = "general";
let authMessage = "";
let loginPending = false;
let sessionCredentialHash = sessionStorage.getItem(PROFILE_CREDENTIAL_SESSION_KEY) || "";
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
    if (isTilenProfile()) triggerTankBattle();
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
  stopTankBattle();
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

function isTilenProfile(profile = currentProfile) {
  return normalizeText(profile?.name) === "tilen";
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

const TANK_TEAMS = {
  left: {
    name: "Zeleni",
    hull: ["#7d8f55", "#56683a", "#36431f"],
    turret: ["#8a9c60", "#4a5a30"],
    barrel: ["#6a7a48", "#3c4728", "#262d18"],
    camo: "#3f4d27",
    camoLight: "#4d5e31",
    skirt: "#4a5a30",
    hatch: "#5f7240",
    fume: "#3a4527",
    muzzle: "#2c3420",
    stroke: "#2c3519",
    antenna: "#2a3119",
  },
  right: {
    name: "Puščavski",
    hull: ["#dcc48e", "#b39a62", "#76623a"],
    turret: ["#e4cd96", "#9e8552"],
    barrel: ["#b09a66", "#7a663b", "#4f4224"],
    camo: "#8f7646",
    camoLight: "#a48b57",
    skirt: "#a48b57",
    hatch: "#c2a971",
    fume: "#7a663b",
    muzzle: "#4f4224",
    stroke: "#5a4a2a",
    antenna: "#4a3d22",
  },
};

function tankSvg(id, team) {
  const wheels = [30, 54, 78, 102, 126, 150, 174].map((cx) => `
    <g class="tank-wheel">
      <circle cx="${cx}" cy="87" r="10" fill="#4b513e" stroke="#1b1e15" stroke-width="2"/>
      <line x1="${cx - 7}" y1="87" x2="${cx + 7}" y2="87" stroke="#2b2f22" stroke-width="2"/>
      <line x1="${cx}" y1="80" x2="${cx}" y2="94" stroke="#2b2f22" stroke-width="2"/>
      <circle cx="${cx}" cy="87" r="3.5" fill="#2b2f22"/>
    </g>`).join("");
  return `
    <svg class="tank-svg" viewBox="0 0 220 110" aria-hidden="true">
      <defs>
        <linearGradient id="${id}-hull" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${team.hull[0]}"/><stop offset="0.55" stop-color="${team.hull[1]}"/><stop offset="1" stop-color="${team.hull[2]}"/>
        </linearGradient>
        <linearGradient id="${id}-turret" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${team.turret[0]}"/><stop offset="1" stop-color="${team.turret[1]}"/>
        </linearGradient>
        <linearGradient id="${id}-barrel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${team.barrel[0]}"/><stop offset="0.5" stop-color="${team.barrel[1]}"/><stop offset="1" stop-color="${team.barrel[2]}"/>
        </linearGradient>
      </defs>
      <ellipse cx="102" cy="104" rx="100" ry="5" fill="rgba(0,0,0,0.45)"/>
      <g class="tank-turret">
        <line class="tank-antenna" x1="76" y1="30" x2="64" y2="0" stroke="${team.antenna}" stroke-width="1.6" stroke-linecap="round"/>
        <g class="tank-barrel">
          <rect x="138" y="37" width="70" height="7" rx="2" fill="url(#${id}-barrel)"/>
          <rect x="172" y="35.5" width="11" height="10" rx="2.5" fill="${team.fume}"/>
          <rect class="tank-muzzle" x="204" y="34.5" width="12" height="12" rx="2" fill="${team.muzzle}"/>
        </g>
        <path d="M60 54 L72 32 Q76 26 86 26 L126 26 Q134 26 140 32 L150 46 L152 54 Z" fill="url(#${id}-turret)" stroke="${team.stroke}"/>
        <ellipse cx="96" cy="42" rx="14" ry="5" fill="${team.camoLight}" opacity="0.7"/>
        <ellipse cx="128" cy="36" rx="7" ry="3" fill="${team.camo}" opacity="0.7"/>
        <rect x="88" y="19" width="18" height="8" rx="3" fill="${team.hatch}" stroke="${team.stroke}"/>
      </g>
      <path d="M6 72 L22 52 L178 52 L204 64 L196 78 L12 78 Z" fill="url(#${id}-hull)" stroke="${team.stroke}"/>
      <ellipse cx="60" cy="62" rx="16" ry="5" fill="${team.camo}" opacity="0.6"/>
      <ellipse cx="150" cy="60" rx="12" ry="4" fill="${team.camo}" opacity="0.6"/>
      <rect x="16" y="71" width="176" height="7" rx="2" fill="${team.skirt}" stroke="${team.stroke}"/>
      <rect x="12" y="76" width="182" height="24" rx="12" fill="#23271c"/>
      <rect class="tank-tread" x="12" y="76" width="182" height="24" rx="12" fill="none" stroke="#454a38" stroke-width="3" stroke-dasharray="4 3"/>
      ${wheels}
    </svg>`;
}

function tankScoreKey(profile = currentProfile) {
  return `financa-tank-napovedi-v1:${profile?.id || "neznan"}`;
}

function readTankScore(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "{}");
    return { correct: Number(parsed.correct) || 0, total: Number(parsed.total) || 0, streak: Number(parsed.streak) || 0 };
  } catch {
    return { correct: 0, total: 0, streak: 0 };
  }
}

function writeTankScore(key, score) {
  try {
    localStorage.setItem(key, JSON.stringify(score));
  } catch {}
}

function tankScoreText(score) {
  if (!score.total) return "Še nobene napovedi.";
  const streak = score.streak > 1 ? ` · ${score.streak} zapored` : "";
  return `Pravilne napovedi: ${score.correct}/${score.total}${streak}`;
}

let stopTankBattle = () => {};

function triggerTankBattle() {
  stopTankBattle();
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const scoreKey = tankScoreKey();
  const rand = (min, max) => min + Math.random() * (max - min);
  const layer = document.createElement("div");
  layer.className = "tank-battle";
  layer.innerHTML = `
    <div class="tank tank-left"><div class="tank-drive"><div class="tank-jolt">${tankSvg("tank-l", TANK_TEAMS.left)}</div></div></div>
    <div class="tank tank-right"><div class="tank-drive"><div class="tank-jolt">${tankSvg("tank-r", TANK_TEAMS.right)}</div></div></div>
    <div class="tank-panel">
      <div class="tank-panel-title">Kdo bo zmagal?</div>
      <div class="tank-panel-sub">Napovej zmagovalca bitke.</div>
      <div class="tank-panel-actions">
        <button type="button" class="tank-pick tank-pick-left" data-tank-pick="left">${TANK_TEAMS.left.name}</button>
        <button type="button" class="tank-pick tank-pick-right" data-tank-pick="right">${TANK_TEAMS.right.name}</button>
      </div>
      <button type="button" class="tank-panel-link" data-tank-pick="">Brez napovedi</button>
      <div class="tank-panel-score">${escapeHtml(tankScoreText(readTankScore(scoreKey)))}</div>
    </div>
  `;
  document.body.appendChild(layer);

  const left = layer.querySelector(".tank-left");
  const right = layer.querySelector(".tank-right");
  const panel = layer.querySelector(".tank-panel");
  const timers = [];
  const intervals = [];
  const smokeTimers = new Map();
  const idleAnimations = new Map();
  let stopped = false;

  const cleanup = () => {
    stopped = true;
    timers.forEach(clearTimeout);
    intervals.forEach(clearInterval);
    smokeTimers.forEach(clearInterval);
    layer.remove();
    stopTankBattle = () => {};
  };
  stopTankBattle = cleanup;

  const wait = (ms) => new Promise((resolve) => timers.push(setTimeout(resolve, ms)));
  const sideOf = (tank) => (tank === left ? "left" : "right");
  const isLeft = (tank) => tank === left;
  const opponent = (tank) => (tank === left ? right : left);
  const tankWidth = () => left.getBoundingClientRect().width;

  const fx = (cls, x, y, size, keyframes, options) => {
    const el = document.createElement("div");
    el.className = `tank-fx ${cls}`;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.left = `${x - size / 2}px`;
    el.style.top = `${y - size / 2}px`;
    layer.appendChild(el);
    el.animate(keyframes, { fill: "both", ...options }).onfinish = () => el.remove();
    return el;
  };

  const ballistic = (vx, vy, gravity, duration, spin) => {
    const steps = 12;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const t = (i / steps) * (duration / 1000);
      return {
        offset: i / steps,
        opacity: i === steps ? 0 : 1,
        transform: `translate(${vx * t}px, ${vy * t + 0.5 * gravity * t * t}px) rotate(${(spin * i) / steps}deg)`,
      };
    });
  };

  const debris = (x, y, count, colors, speedRange, angleRange = [-165, -15]) => {
    for (let i = 0; i < count; i++) {
      const angle = rand(angleRange[0], angleRange[1]) * (Math.PI / 180);
      const speed = rand(speedRange[0], speedRange[1]);
      const duration = rand(900, 1400);
      const piece = fx("tank-debris", x, y, rand(3, 8), ballistic(Math.cos(angle) * speed, Math.sin(angle) * speed, 1100, duration, rand(-900, 900)), { duration, easing: "linear" });
      piece.style.background = colors[i % colors.length];
    }
  };

  const shake = (strength) => layer.animate([
    { transform: "translate(0, 0)" },
    { transform: `translate(${9 * strength}px, ${-6 * strength}px)` },
    { transform: `translate(${-8 * strength}px, ${5 * strength}px)` },
    { transform: `translate(${6 * strength}px, ${3 * strength}px)` },
    { transform: `translate(${-4 * strength}px, ${-3 * strength}px)` },
    { transform: `translate(${2 * strength}px, ${strength}px)` },
    { transform: "translate(0, 0)" },
  ], { duration: 450 + 150 * strength, easing: "ease-out" });

  const dust = (tank, count = 1) => {
    const rect = tank.querySelector(".tank-svg").getBoundingClientRect();
    const dir = isLeft(tank) ? 1 : -1;
    const x = isLeft(tank) ? rect.left + rect.width * 0.08 : rect.right - rect.width * 0.08;
    for (let i = 0; i < count; i++) {
      fx("tank-dust", x + rand(-8, 8), rect.bottom - 6, rand(0.12, 0.22) * rect.width, [
        { transform: "translate(0, 0) scale(0.4)", opacity: 0.8 },
        { transform: `translate(${-dir * rand(20, 60)}px, ${-rand(10, 35)}px) scale(1.6)`, opacity: 0 },
      ], { duration: rand(700, 1100), easing: "ease-out" });
    }
  };

  const smokePuff = (x, y, size, driftX, rise, duration, delay = 0) => fx("tank-smoke", x, y, size, [
    { transform: "translate(0, 0) scale(0.35)", opacity: 0 },
    { transform: `translate(${driftX * 0.3}px, ${-rise * 0.25}px) scale(0.9)`, opacity: 0.8, offset: 0.2 },
    { transform: `translate(${driftX}px, ${-rise}px) scale(1.9)`, opacity: 0 },
  ], { duration, delay, easing: "ease-out" });

  const explode = (x, y, power = 1) => {
    const w = tankWidth() * power;
    fx("tank-flash", x, y, w * 0.95, [
      { transform: "scale(0.15)", opacity: 1 },
      { transform: "scale(1)", opacity: 1, offset: 0.25 },
      { transform: "scale(1.35)", opacity: 0 },
    ], { duration: 550 * power, easing: "ease-out" });
    for (let i = 0; i < Math.round(7 * power); i++) {
      fx("tank-fire", x + rand(-0.15, 0.15) * w, y + rand(-0.1, 0.08) * w, rand(0.25, 0.45) * w, [
        { transform: "translate(0, 0) scale(0.2)", opacity: 1 },
        { transform: `translate(${rand(-15, 15)}px, ${-rand(10, 25)}px) scale(1)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${rand(-25, 25)}px, ${-rand(30, 60)}px) scale(1.3)`, opacity: 0 },
      ], { duration: rand(650, 1000), delay: i * 40, easing: "ease-out" });
    }
    debris(x, y, Math.round(18 * power), ["#ffcf5a", "#ff8a1e", "#2b2f22", "#4b513e", "#ffe9a8"], [220 * power, 560 * power]);
    for (let i = 0; i < Math.round(9 * power); i++) {
      smokePuff(x + rand(-0.15, 0.15) * w, y - rand(0, 0.1) * w, rand(0.3, 0.55) * w, rand(-40, 40), rand(90, 180), rand(1800, 2600), 150 + i * 70);
    }
    shake(power);
  };

  const groundBurst = (x, y) => {
    const w = tankWidth();
    fx("tank-flash", x, y, w * 0.5, [
      { transform: "scale(0.2)", opacity: 1 },
      { transform: "scale(1)", opacity: 0 },
    ], { duration: 350, easing: "ease-out" });
    for (let i = 0; i < 6; i++) {
      fx("tank-dust", x + rand(-0.1, 0.1) * w, y - rand(0, 0.05) * w, rand(0.25, 0.45) * w, [
        { transform: "translate(0, 0) scale(0.3)", opacity: 0.9 },
        { transform: `translate(${rand(-30, 30)}px, ${-rand(30, 80)}px) scale(1.7)`, opacity: 0 },
      ], { duration: rand(1100, 1600), delay: i * 50, easing: "ease-out" });
    }
    debris(x, y, 14, ["#6b5a3e", "#4a3d2a", "#8a7350", "#ffb347"], [180, 420], [-150, -30]);
    shake(0.5);
  };

  const startSmoke = (tank, heavy) => {
    clearInterval(smokeTimers.get(tank));
    const svg = tank.querySelector(".tank-svg");
    smokeTimers.set(tank, setInterval(() => {
      const rect = svg.getBoundingClientRect();
      const x = rect.left + rect.width * rand(0.35, 0.6);
      smokePuff(x, rect.top + rect.height * 0.35, rand(0.15, heavy ? 0.3 : 0.2) * rect.width, rand(-20, 20), rand(80, 150), rand(1400, 2000));
      if (heavy && Math.random() < 0.7) {
        fx("tank-fire", x, rect.top + rect.height * 0.5, rand(0.08, 0.16) * rect.width, [
          { transform: "scale(0.4)", opacity: 0.95 },
          { transform: `translate(${rand(-6, 6)}px, ${-rand(12, 32)}px) scale(1)`, opacity: 0 },
        ], { duration: rand(400, 700), easing: "ease-out" });
      }
    }, heavy ? 140 : 320));
  };

  const recoilFrom = (tank) => {
    tank.querySelector(".tank-jolt").animate([
      { transform: "none" },
      { transform: "translateX(-10px) rotate(3deg)", offset: 0.12 },
      { transform: "translateX(6px) rotate(-1.5deg)", offset: 0.35 },
      { transform: "translateX(-3px) rotate(0.8deg)", offset: 0.6 },
      { transform: "none" },
    ], { duration: 600, easing: "ease-out" });
  };

  const damage = (tank) => {
    recoilFrom(tank);
    tank.querySelector(".tank-svg").animate([
      { filter: "brightness(2.6) saturate(0.3)" },
      { filter: "brightness(0.85) saturate(0.8)" },
    ], { duration: 700, fill: "forwards" });
    startSmoke(tank, false);
  };

  const destroy = (tank) => {
    const svg = tank.querySelector(".tank-svg");
    const rect = svg.getBoundingClientRect();
    idleAnimations.get(tank)?.cancel();
    recoilFrom(tank);
    later(120, () => explode(rect.left + rect.width * 0.5, rect.top + rect.height * 0.45, 1.5));
    svg.animate([
      { filter: "brightness(3) saturate(0.2)" },
      { filter: "brightness(0.45) saturate(0.4)" },
    ], { duration: 900, fill: "forwards" });
    const landing = rand(165, 185);
    tank.querySelector(".tank-turret").animate([
      { transform: "translate(0, 0) rotate(0)" },
      { transform: `translate(45px, -150px) rotate(${landing * 0.55}deg)`, offset: 0.45, easing: "ease-in" },
      { transform: `translate(95px, -2px) rotate(${landing}deg)`, offset: 0.8, easing: "ease-out" },
      { transform: `translate(92px, -10px) rotate(${landing + 4}deg)`, offset: 0.9, easing: "ease-in" },
      { transform: `translate(95px, -2px) rotate(${landing}deg)` },
    ], { duration: 1500, fill: "forwards" });
    startSmoke(tank, true);
  };

  function later(ms, fn) {
    timers.push(setTimeout(fn, ms));
  }

  const fire = async (shooter, outcome) => {
    const target = opponent(shooter);
    const dir = isLeft(shooter) ? 1 : -1;
    const muzzle = shooter.querySelector(".tank-muzzle").getBoundingClientRect();
    const mx = dir > 0 ? muzzle.right : muzzle.left;
    const my = muzzle.top + muzzle.height / 2;
    const w = tankWidth();

    shooter.querySelector(".tank-barrel").animate([
      { transform: "translateX(0)" },
      { transform: "translateX(-16px)", offset: 0.1 },
      { transform: "translateX(0)" },
    ], { duration: 750, easing: "ease-out" });
    shooter.querySelector(".tank-jolt").animate([
      { transform: "none" },
      { transform: "translateX(-8px) rotate(-2.2deg)", offset: 0.14 },
      { transform: "translateX(2px) rotate(0.7deg)", offset: 0.5 },
      { transform: "none" },
    ], { duration: 700, easing: "ease-out" });
    shooter.querySelector(".tank-antenna").animate([
      { transform: "rotate(0)" },
      { transform: "rotate(14deg)", offset: 0.15 },
      { transform: "rotate(-9deg)", offset: 0.35 },
      { transform: "rotate(5deg)", offset: 0.55 },
      { transform: "rotate(-2deg)", offset: 0.75 },
      { transform: "rotate(0)" },
    ], { duration: 1100, easing: "ease-out" });
    fx("tank-flash", mx + dir * w * 0.08, my, w * 0.32, [
      { transform: "scale(0.2)", opacity: 1 },
      { transform: "scale(1.1)", opacity: 1, offset: 0.3 },
      { transform: "scale(1.3)", opacity: 0 },
    ], { duration: 220, easing: "ease-out" });
    for (let i = 0; i < 6; i++) {
      smokePuff(mx + dir * rand(0, 20), my, rand(0.1, 0.2) * w, dir * rand(30, 110), rand(20, 60), rand(1000, 1500), i * 30);
    }
    dust(shooter, 3);

    const targetRect = target.querySelector(".tank-svg").getBoundingClientRect();
    const centerX = targetRect.left + targetRect.width / 2;
    let tx = targetRect.left + targetRect.width * rand(0.42, 0.58);
    let ty = targetRect.top + targetRect.height * 0.55;
    let arcFactor = 0.07;
    if (outcome === "short") {
      tx = centerX - dir * targetRect.width * rand(0.7, 0.95);
      ty = targetRect.bottom - targetRect.height * 0.08;
    } else if (outcome === "over") {
      tx = centerX + dir * window.innerWidth * 0.5;
      ty = targetRect.top - targetRect.height * rand(0.3, 0.7);
      arcFactor = 0.12;
    }
    const dx = tx - mx;
    const dy = ty - my;
    const arc = Math.abs(dx) * arcFactor;
    const steps = 16;
    const frames = Array.from({ length: steps + 1 }, (_, i) => {
      const p = i / steps;
      const angle = Math.atan2(dy - 4 * arc * (1 - 2 * p), dx) * (180 / Math.PI);
      return {
        offset: p,
        transform: `translate(${mx + dx * p}px, ${my + dy * p - 4 * arc * p * (1 - p)}px) rotate(${angle}deg)`,
      };
    });
    const shell = document.createElement("div");
    shell.className = "tank-shell";
    layer.appendChild(shell);
    const flight = shell.animate(frames, { duration: Math.min(750, Math.max(380, Math.abs(dx) / 1.6)), easing: "linear", fill: "forwards" });
    await wait(flight.effect.getTiming().duration);
    shell.remove();
    if (stopped) return;
    if (outcome === "hit") explode(tx, ty);
    else if (outcome === "short") groundBurst(tx, ty);
  };

  const showResult = (winner, pick) => {
    const winnerSide = sideOf(winner);
    const score = readTankScore(scoreKey);
    let verdict = "Tokrat brez napovedi.";
    if (pick) {
      const correct = pick === winnerSide;
      score.total += 1;
      score.correct += correct ? 1 : 0;
      score.streak = correct ? score.streak + 1 : 0;
      writeTankScore(scoreKey, score);
      verdict = correct ? "Pravilna napoved! Bravo, Tilen." : "Tokrat ni šlo. Več sreče prihodnjič!";
    }
    layer.querySelector(".tank-chip")?.remove();
    const banner = document.createElement("div");
    banner.className = `tank-panel tank-result tank-result-${winnerSide}${pick && pick === winnerSide ? " is-correct" : ""}`;
    banner.innerHTML = `
      <div class="tank-panel-title">🏆 Zmagal je ${TANK_TEAMS[winnerSide].name} tank!</div>
      <div class="tank-panel-sub">${verdict}</div>
      <div class="tank-panel-score">${escapeHtml(tankScoreText(score))}</div>
      <button type="button" class="tank-panel-link" data-tank-close>Zapri</button>
    `;
    layer.appendChild(banner);
    banner.querySelector("[data-tank-close]").addEventListener("click", fadeOut);
  };

  const victory = (winner) => {
    const rect = winner.querySelector(".tank-svg").getBoundingClientRect();
    winner.querySelector(".tank-jolt").animate([
      { transform: "translateY(0)" },
      { transform: "translateY(-8px)", offset: 0.25 },
      { transform: "translateY(0)", offset: 0.5 },
      { transform: "translateY(-5px)", offset: 0.75 },
      { transform: "translateY(0)" },
    ], { duration: 900, easing: "ease-in-out" });
    winner.querySelector(".tank-barrel").animate([
      { transform: "rotate(0)" },
      { transform: "rotate(-12deg)", offset: 0.4 },
      { transform: "rotate(-12deg)", offset: 0.7 },
      { transform: "rotate(0)" },
    ], { duration: 1400, easing: "ease-in-out" });
    debris(rect.left + rect.width / 2, rect.top, 26, ["#ffd75e", "#24d6b0", "#ffffff", "#ff8a1e"], [260, 520], [-120, -60]);
  };

  let fading = false;
  function fadeOut() {
    if (fading) return;
    fading = true;
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, fill: "forwards" });
    later(720, cleanup);
  }

  const run = async () => {
    const pick = await new Promise((resolve) => {
      panel.addEventListener("click", (event) => {
        const button = event.target.closest("[data-tank-pick]");
        if (button) resolve(button.dataset.tankPick || null);
      });
      later(20000, () => resolve(null));
    });
    if (stopped) return;
    panel.classList.add("is-hidden");
    later(300, () => panel.remove());
    if (pick) {
      const chip = document.createElement("div");
      chip.className = `tank-chip tank-chip-${pick}`;
      chip.textContent = `Tvoja napoved: ${TANK_TEAMS[pick].name}`;
      layer.appendChild(chip);
    }
    await wait(500);

    const winner = Math.random() < 0.5 ? left : right;
    const loser = opponent(winner);
    const hp = new Map([[left, 2], [right, 2]]);
    let shooter = Math.random() < 0.5 ? left : right;
    let shots = 0;
    while (hp.get(loser) > 0) {
      const target = opponent(shooter);
      const hit = shooter === winner
        ? Math.random() < 0.6 || shots >= 6
        : hp.get(winner) > 1 && shots < 6 && Math.random() < 0.45;
      await fire(shooter, hit ? "hit" : Math.random() < 0.6 ? "short" : "over");
      if (stopped) return;
      if (hit) {
        hp.set(target, hp.get(target) - 1);
        if (hp.get(target) === 0) destroy(target);
        else damage(target);
      }
      shots += 1;
      shooter = target;
      await wait(hp.get(loser) === 0 ? 1500 : rand(700, 1000));
      if (stopped) return;
    }
    victory(winner);
    await wait(600);
    if (stopped) return;
    showResult(winner, pick);
    later(7000, fadeOut);
  };

  layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, fill: "forwards" });
  [left, right].forEach((tank) => {
    tank.querySelector(".tank-drive").animate([
      { transform: "translateX(-140%)" },
      { transform: "translateX(0)" },
    ], { duration: 1300, easing: "cubic-bezier(.2,.7,.3,1)", fill: "backwards" });
    tank.querySelector(".tank-jolt").animate([
      { transform: "translateY(0)" },
      { transform: "translateY(-1.5px) rotate(-0.4deg)" },
      { transform: "translateY(0)" },
    ], { duration: 220, iterations: 6 });
    idleAnimations.set(tank, tank.querySelector(".tank-svg").animate([
      { transform: "translateY(0)" },
      { transform: "translateY(-0.7px)" },
      { transform: "translateY(0)" },
    ], { duration: 140, iterations: Infinity, delay: 1300 }));
    tank.querySelectorAll(".tank-wheel").forEach((wheel) => wheel.animate([
      { transform: "rotate(0)" },
      { transform: "rotate(900deg)" },
    ], { duration: 1300, easing: "cubic-bezier(.2,.7,.3,1)" }));
    tank.querySelector(".tank-tread").animate([
      { strokeDashoffset: 0 },
      { strokeDashoffset: -160 },
    ], { duration: 1300, easing: "cubic-bezier(.2,.7,.3,1)" });
  });
  [80, 330, 600, 900].forEach((ms) => later(ms, () => { dust(left, 2); dust(right, 2); }));
  run();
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

function cloudPendingStorageKey() {
  return `financa-cloud-pending:${currentProfile?.id || "unknown"}`;
}

function markCloudSavePending() {
  if (!currentProfile) return;
  localStorage.setItem(cloudPendingStorageKey(), state.meta?.updatedAt || new Date().toISOString());
  cloudPendingSave = true;
}

function clearCloudSavePending() {
  if (!currentProfile) return;
  localStorage.removeItem(cloudPendingStorageKey());
  cloudPendingSave = false;
}

function hasPendingCloudSave() {
  if (!currentProfile) return false;
  if (localStorage.getItem(cloudPendingStorageKey())) return true;
  const localUpdated = timestampValue(state.meta?.updatedAt);
  const syncedLocal = timestampValue(state.meta?.cloudSync?.localUpdatedAt);
  const fallbackSync = timestampValue(currentProfileLastSync());
  const baseline = syncedLocal || fallbackSync;
  return Boolean(hasMeaningfulFinancialData(state) && localUpdated && baseline && localUpdated > baseline + 1000);
}

function googleSheetsConfig() {
  const serverManaged = hasServerManagedCloudEndpoint();
  const profileId = currentProfile?.id || "";
  const profileConfig = profileId && backendConfig.configByProfile && typeof backendConfig.configByProfile === "object"
    ? backendConfig.configByProfile[profileId] || {}
    : {};
  const config = {
    enabled: false,
    endpoint: "",
    syncKey: "",
    lastSyncAt: "",
    ...backendConfig,
    ...profileConfig,
    lastSyncAt: backendConfig.lastSyncByProfile?.[profileId] || profileConfig.lastSyncAt || "",
  };
  return {
    ...config,
    enabled: serverManaged ? true : config.enabled,
    configByProfile: backendConfig.configByProfile || {},
    lastSyncByProfile: backendConfig.lastSyncByProfile || {},
  };
}

function saveGoogleSheetsConfigForCurrentProfile(values = {}) {
  if (!currentProfile) return;
  const profileId = currentProfile.id;
  const nextProfileConfig = {
    ...(backendConfig.configByProfile?.[profileId] || {}),
    enabled: true,
    endpoint: String(values.endpoint || "").trim(),
    syncKey: normalizeSecret(values.syncKey),
  };
  backendConfig = {
    ...backendConfig,
    configByProfile: {
      ...(backendConfig.configByProfile || {}),
      [profileId]: nextProfileConfig,
    },
  };
  saveBackendConfig();
}

function hasServerManagedCloudEndpoint() {
  return !window.financaCloud?.request && location.protocol === "https:";
}

function canUseCloudEndpoint(config = googleSheetsConfig()) {
  return Boolean(config.enabled && (config.endpoint || hasServerManagedCloudEndpoint()));
}

function cloudPayload() {
  const data = structuredClone(state);
  data.meta = {
    schemaVersion: DATA_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    ...(data.meta || {}),
  };
  delete data.meta.cloudSync;
  if (data.settings?.googleSheets) delete data.settings.googleSheets;
  return JSON.stringify(data);
}

function remoteStateSchema(data, fallback = {}) {
  return Number(
    data?.meta?.schemaVersion
      || data?.schemaVersion
      || fallback.schemaVersion
      || fallback.dataSchemaVersion
      || 0
  );
}

function assertCompatibleRemoteState(data, fallback = {}) {
  const schemaVersion = remoteStateSchema(data, fallback);
  if (schemaVersion > DATA_SCHEMA_VERSION) {
    throw new Error(`Podatki so bili shranjeni z novejso verzijo aplikacije (shema ${schemaVersion}). Posodobi PWA/EXE pred sinhronizacijo, da ne pride do izgube podatkov.`);
  }
}

function hasMeaningfulFinancialData(data = state) {
  const collections = ["incomes", "expenses", "transactions", "accounts", "investments", "liabilities", "taxes", "goals", "snapshots", "monthlyNotes", "importHistory", "categoryRules", "budgets", "recurringTransactions", "monthClosures", "analysisTargets"];
  return collections.some((key) => Array.isArray(data?.[key]) && data[key].length > 0);
}

function syncDataSummary(data = state) {
  return [
    `${(data.accounts || []).length} računov`,
    `${(data.expenses || []).length} stroškov`,
    `${(data.incomes || []).length} prihodkov`,
    `${(data.investments || []).length} investicij`,
    `${(data.liabilities || []).length} obveznosti`,
  ].join(", ");
}

function hasValidSyncKey(config = googleSheetsConfig()) {
  return Boolean(config.syncKey)
    && !String(config.syncKey).includes("TUKAJ_VNESI")
    && String(config.syncKey).length >= 12;
}

function hasServerManagedCloudAuth() {
  return hasServerManagedCloudEndpoint();
}

function canAuthenticateCloud(config = googleSheetsConfig()) {
  return Boolean(sessionCredentialHash || hasValidSyncKey(config) || hasServerManagedCloudAuth());
}

function googleSheetsEndpointError(endpoint) {
  if (!String(endpoint || "").trim()) {
    return hasServerManagedCloudEndpoint()
      ? ""
      : "Vnesi Apps Script Web app URL ali uporabi HTTPS objavo z okoljsko spremenljivko GOOGLE_APPS_SCRIPT_URL.";
  }
  try {
    const url = new URL(String(endpoint || "").trim());
    if (url.hostname.endsWith(".googleusercontent.com")) {
      return "Uporabljen je začasni preusmeritveni URL. V Apps Script odpri Deploy → Manage deployments in kopiraj Web app URL, ki se konča z /exec.";
    }
    if (url.protocol !== "https:" || url.hostname !== "script.google.com" || !url.pathname.endsWith("/exec")) {
      return "Vnesi Apps Script Web app URL oblike https://script.google.com/macros/s/.../exec.";
    }
    return "";
  } catch {
    return "URL spletne aplikacije ni veljaven.";
  }
}

function queueCloudSave() {
  const config = googleSheetsConfig();
  if (cloudAutoSyncPaused || !canUseCloudEndpoint(config)) return;
  if (!canAuthenticateCloud(config)) {
    cloudStatus = { state: "error", message: "Vnesi dejanski sinhronizacijski ključ, ne besedila TUKAJ_VNESI ..." };
    return;
  }
  const payload = cloudPayload();
  if (payload === lastCloudPayload && !hasPendingCloudSave()) return;
  cloudPendingSave = true;
  if (!cloudReady) {
    cloudStatus = { state: "pending", message: "Sprememba je shranjena lokalno in čaka na povezavo z Google Sheets." };
    return;
  }
  if (cloudSyncInFlight) {
    cloudStatus = { state: "pending", message: "Spremembe čakajo na konec trenutne sinhronizacije." };
    return;
  }
  clearTimeout(cloudSaveTimer);
  cloudStatus = { state: "pending", message: "Shranjujem spremembe v Google Sheets ..." };
  cloudSaveTimer = setTimeout(() => pushGoogleSheets({ quiet: true }), 250);
}

function retryableCloudError(error) {
  const message = String(error?.message || error || "").toLowerCase();
  return navigator.onLine !== false && ["odzval", "povezava", "fetch", "network", "timeout", "http 5"].some((part) => message.includes(part));
}

function scheduleCloudRetry() {
  clearTimeout(cloudRetryTimer);
  cloudRetryTimer = setTimeout(() => {
    cloudRetryTimer = null;
    cloudAutoSyncPaused = false;
    queueCloudSave();
  }, 5000);
}

async function sendCloudRequest(request) {
  const config = googleSheetsConfig();
  const endpointError = googleSheetsEndpointError(config.endpoint);
  if (endpointError) throw new Error(endpointError);
  const operation = window.financaCloud?.request
    ? window.financaCloud.request({ endpoint: config.endpoint, request })
    : fetch("/api/google-sheets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: config.endpoint, request }),
    });
  let response;
  try {
    response = await Promise.race([
      operation,
      new Promise((_, reject) => setTimeout(() => reject(new Error("Google Sheets se ni odzval v 45 sekundah.")), 45000)),
    ]);
  } catch (error) {
    const message = String(error?.message || error || "Povezava z Google Sheets ni uspela.")
      .replace(/^Error invoking remote method '[^']+': Error:\s*/i, "");
    throw new Error(message);
  }
  if (window.financaCloud?.request) return response;
  const text = await response.text().catch(() => "");
  let result = {};
  try {
    result = text ? JSON.parse(text) : {};
  } catch {
    const excerpt = text ? ` Odgovor: ${text.slice(0, 140)}` : "";
    throw new Error(`Vercel /api/google-sheets ni vrnil JSON odgovora (HTTP ${response.status}).${excerpt}`);
  }
  if (!response.ok || !result.ok) {
    throw new Error(result.error || `Povezava z Google Sheets ni uspela (HTTP ${response.status}).`);
  }
  return result;
}

async function remoteProfileLogin(credentialHash, enteredKey = "") {
  return sendCloudRequest({ action: "login", credentialHash, key: normalizeSecret(enteredKey) });
}

async function cloudRequest(action, data = null) {
  const config = googleSheetsConfig();
  if (!canAuthenticateCloud(config)) {
    throw new Error("Prijava za Google Sheets ni nastavljena.");
  }
  const cloudProfile = currentCloudProfile();
  if (!cloudProfile?.id) throw new Error("Trenutni profil nima veljavnega ID-ja za Google Sheets.");
  return sendCloudRequest({
    action,
    key: config.syncKey,
    credentialHash: sessionCredentialHash,
    profileId: cloudProfile.id,
    profile: { id: cloudProfile.id, name: cloudProfile.name, role: cloudProfile.role },
    data,
  });
}

async function syncProfileRegistry() {
  const config = googleSheetsConfig();
  if (!canAuthenticateCloud(config)) throw new Error("Prijava skrbnika ni veljavna.");
  if (profileRegistrySupported !== true) {
    const pulled = await pullProfileRegistry();
    if (pulled === null) {
      throw new Error("Backend ne podpira varne sinhronizacije profilov. Posodobi Apps Script in Vercel deployment.");
    }
  }
  profiles = normalizedProfilesForSync();
  saveProfiles();
  const cloudProfile = currentCloudProfile();
  if (!cloudProfile?.id) throw new Error("Trenutni profil nima veljavnega ID-ja za Google Sheets.");
  const cloudProfiles = profiles.map((profile) => ({
    ...profile,
    profileId: profile.id,
    ime: profile.name,
    vloga: profile.role,
  }));
  return sendCloudRequest({
    action: "profiles-save",
    key: config.syncKey,
    credentialHash: sessionCredentialHash,
    profileId: cloudProfile.id,
    profile: { id: cloudProfile.id, profileId: cloudProfile.id, name: cloudProfile.name, role: cloudProfile.role },
    profiles: cloudProfiles,
  });
}

function mergeProfileRegistries(remoteProfiles) {
  const merged = new Map();
  for (const profile of profiles || []) {
    const normalized = normalizeProfile(profile);
    if (normalized) merged.set(normalized.id, normalized);
  }
  for (const profile of remoteProfiles || []) {
    const normalized = normalizeProfile(profile);
    if (!normalized) continue;
    const local = merged.get(normalized.id);
    merged.set(normalized.id, {
      ...(local || {}),
      ...normalized,
      keyHash: normalized.keyHash || local?.keyHash || "",
    });
  }
  profiles = [...merged.values()];
  profiles = normalizedProfilesForSync();
  const refreshedCurrent = profiles.find((profile) => profile.id === currentProfile?.id);
  if (refreshedCurrent) currentProfile = { ...currentProfile, ...refreshedCurrent };
  saveProfiles();
  return profiles;
}

async function pullProfileRegistry() {
  if (currentProfile?.role !== "admin") return profiles;
  const config = googleSheetsConfig();
  if (!canAuthenticateCloud(config)) throw new Error("Prijava skrbnika ni veljavna.");
  const cloudProfile = currentCloudProfile();
  try {
    const result = await sendCloudRequest({
      action: "profiles-load",
      key: config.syncKey,
      credentialHash: sessionCredentialHash,
      profileId: cloudProfile.id,
    });
    profileRegistrySupported = true;
    lastRemoteProfileCount = Array.isArray(result.profiles) ? result.profiles.length : 0;
    return mergeProfileRegistries(result.profiles || []);
  } catch (error) {
    const message = String(error?.message || "");
    const unsupported = message.includes("Neznana akcija") || message.includes("Neveljavna zahteva za shranjevanje");
    if (unsupported) {
      profileRegistrySupported = false;
      return null;
    }
    throw error;
  }
}

async function testGoogleSheetsConnection() {
  cloudStatus = { state: "pending", message: "Preverjam povezavo ..." };
  render();
  try {
    const result = await cloudRequest("health");
    const version = result.scriptVersion ? ` · backend ${result.scriptVersion}` : "";
    cloudStatus = { state: "success", message: `Povezano: ${result.spreadsheetName || "Google Sheets"}${version}` };
    return result;
  } catch (error) {
    cloudAutoSyncPaused = true;
    const message = String(error.message || "Povezava ni uspela.");
    cloudStatus = {
      state: "error",
      message: message.includes("Ključ ni pravilen") || message.includes("Kljuc ni pravilen")
        ? "Sinhronizacijski ključ se ne ujema z Apps Script CONFIG.SYNC_KEY ali pa uporabljaš star Web App deployment."
        : message,
    };
    throw error;
  } finally {
    render();
  }
}

async function pullGoogleSheets({ confirmOverwrite = false, quiet = false } = {}) {
  if (confirmOverwrite && !confirm("Lokalne podatke zamenjam s podatki iz Google Sheets?")) return false;
  cloudSyncInFlight = true;
  if (!quiet) {
    cloudStatus = { state: "pending", message: "Prenašam podatke iz Google Sheets ..." };
    render();
  }
  try {
    const result = await cloudRequest("load");
    if (!result.data) {
      cloudStatus = { state: "error", message: `Google Sheet je povezan, vendar nima podatkov za profil "${currentProfile?.id || "neznan"}".` };
      return false;
    }
    assertCompatibleRemoteState(result.data, result);
    const localUpdated = timestampValue(state.meta?.updatedAt);
    const remoteUpdated = timestampValue(result.data?.meta?.updatedAt || result.updatedAt);
    const payloadDiffers = JSON.stringify(result.data) !== cloudPayload();
    if (!confirmOverwrite && hasMeaningfulFinancialData(state) && payloadDiffers && localUpdated > remoteUpdated + 1000) {
      cloudAutoSyncPaused = true;
      cloudStatus = { state: "error", message: "Lokalni podatki so novejši od podatkov v Sheets. Samodejni prenos je ustavljen; najprej ustvari varnostno kopijo in izberi smer sinhronizacije." };
      return null;
    }
    if (hasMeaningfulFinancialData(state) && payloadDiffers) createBackup("pred prenosom iz Sheets", state);
    const imported = importedState(result.data);
    state = imported;
    markStateSyncedWithCloud(result.updatedAt || result.data?.meta?.updatedAt || new Date().toISOString());
    lastCloudPayload = cloudPayload();
    clearCloudSavePending();
    localStorage.setItem(profileStorageKey(), JSON.stringify(state));
    cloudStatus = { state: "success", message: `Preneseno za profil "${currentProfile.id}": ${syncDataSummary(imported)}.` };
    return true;
  } catch (error) {
    cloudAutoSyncPaused = true;
    cloudStatus = { state: "error", message: error.message || "Prenos ni uspel." };
    if (!quiet) throw error;
    return null;
  } finally {
    cloudSyncInFlight = false;
    render();
  }
}

async function pushGoogleSheets({ confirmOverwrite = false, quiet = false } = {}) {
  if (confirmOverwrite && !confirm("Podatke iz te naprave pošljem v Google Sheets in prepišem tamkajšnje stanje?")) return false;
  if (!confirmOverwrite && !hasMeaningfulFinancialData(state)) {
    cloudAutoSyncPaused = true;
    cloudStatus = { state: "error", message: "Varnostno ustavljeno: praznega profila ne pošiljam v Google Sheets. Najprej prenesi podatke iz Sheets ali uporabi ročni izvoz." };
    render();
    return false;
  }
  if (!quiet) cloudAutoSyncPaused = false;
  cloudSyncInFlight = true;
  cloudPendingSave = false;
  clearTimeout(cloudSaveTimer);
  clearTimeout(cloudRetryTimer);
  let retryScheduled = false;
  if (!quiet) {
    cloudStatus = { state: "pending", message: "Shranjujem v Google Sheets ..." };
    render();
  }
  try {
    const freshness = await remoteFreshness();
    assertCompatibleRemoteState(null, freshness);
    if (freshness.isNewer) {
      if (!confirmOverwrite) {
        cloudAutoSyncPaused = true;
        cloudStatus = { state: "error", message: cloudConflictMessage(freshness) };
        return false;
      }
      const overwrite = confirm(`Google Sheets je novejši od te naprave (${formatSyncTime(freshness.updatedAt)}). Vseeno prepišem Sheets s podatki iz te naprave?`);
      if (!overwrite) return false;
    }
    const payload = cloudPayload();
    const result = await cloudRequest("save", JSON.parse(payload));
    markStateSyncedWithCloud(result.updatedAt || new Date().toISOString());
    lastCloudPayload = cloudPayload();
    clearCloudSavePending();
    localStorage.setItem(profileStorageKey(), JSON.stringify(state));
    cloudStatus = { state: "success", message: `Sinhronizirano ${formatSyncTime(backendConfig.lastSyncByProfile[currentProfile.id])}.` };
    return true;
  } catch (error) {
    markCloudSavePending();
    retryScheduled = retryableCloudError(error);
    cloudAutoSyncPaused = !retryScheduled;
    cloudStatus = { state: "error", message: error.message || "Shranjevanje ni uspelo." };
    if (retryScheduled) scheduleCloudRetry();
    return false;
  } finally {
    cloudSyncInFlight = false;
    if (cloudPendingSave && !cloudAutoSyncPaused && !retryScheduled) {
      setTimeout(() => queueCloudSave(), 0);
    }
    render();
  }
}

function formatSyncTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("sl-SI", { dateStyle: "short", timeStyle: "short" });
}

function timestampValue(value) {
  const time = new Date(value || "").getTime();
  return Number.isNaN(time) ? 0 : time;
}

function currentProfileLastSync() {
  return backendConfig.lastSyncByProfile?.[currentProfile?.id] || "";
}

function currentSyncedRemoteUpdatedAt() {
  return state.meta?.cloudSync?.remoteUpdatedAt || currentProfileLastSync();
}

function markStateSyncedWithCloud(remoteUpdatedAt) {
  const syncedRemote = remoteUpdatedAt || new Date().toISOString();
  state.meta = {
    ...(state.meta || {}),
    cloudSync: {
      remoteUpdatedAt: syncedRemote,
      localUpdatedAt: state.meta?.updatedAt || "",
      syncedAt: new Date().toISOString(),
    },
  };
  backendConfig.lastSyncByProfile = {
    ...(backendConfig.lastSyncByProfile || {}),
    [currentProfile.id]: syncedRemote,
  };
  saveBackendConfig();
}

async function remoteFreshness() {
  const result = await cloudRequest("health");
  const remoteTime = timestampValue(result.updatedAt);
  const syncedRemoteTime = timestampValue(currentSyncedRemoteUpdatedAt());
  const localUpdatedTime = timestampValue(state.meta?.updatedAt);
  const syncedLocalTime = timestampValue(state.meta?.cloudSync?.localUpdatedAt);
  const pendingSinceTime = timestampValue(localStorage.getItem(cloudPendingStorageKey()));
  const hasLocalChangesSinceSync = Boolean(
    pendingSinceTime || (localUpdatedTime && syncedLocalTime && localUpdatedTime > syncedLocalTime + 1000)
  );
  const remoteAdvancedSinceSync = Boolean(remoteTime && (!syncedRemoteTime || remoteTime > syncedRemoteTime + 1000));
  // Any remote change this device has not pulled yet blocks an automatic push, even if the local edit is
  // later: the push replaces the whole state and would silently drop the other device's changes.
  return {
    updatedAt: result.updatedAt || "",
    schemaVersion: remoteStateSchema(null, result),
    appVersion: result.appVersion || "",
    remoteAdvancedSinceSync,
    hasLocalChangesSinceSync,
    conflict: Boolean(remoteAdvancedSinceSync && hasLocalChangesSinceSync),
    isNewer: remoteAdvancedSinceSync,
  };
}

function cloudConflictMessage(freshness) {
  return freshness.conflict
    ? `Na drugi napravi so bile ${formatSyncTime(freshness.updatedAt)} shranjene spremembe, ki jih ta naprava še nima, tu pa imaš neposlane spremembe. Samodejna sinhronizacija je ustavljena, da se nič ne izgubi: izvozi JSON, nato izberi "Prenesi iz Sheets" (in ponovno vnesi spremembe s te naprave) ali "Pošlji v Sheets" (prepiše spremembe druge naprave).`
    : `Google Sheets je novejši od te naprave (${formatSyncTime(freshness.updatedAt)}). Najprej klikni "Prenesi iz Sheets".`;
}

async function initializeGoogleSheetsSync() {
  const config = googleSheetsConfig();
  if (!canUseCloudEndpoint(config) || !canAuthenticateCloud(config)) return initialGoogleSheetsSync();
  initialSyncRunning = true;
  try {
    await initialGoogleSheetsSync();
  } finally {
    initialSyncRunning = false;
    if (currentProfile) render();
  }
}

async function initialGoogleSheetsSync() {
  const config = googleSheetsConfig();
  if (!canUseCloudEndpoint(config) || !canAuthenticateCloud(config)) {
    cloudReady = true;
    cloudStatus = canUseCloudEndpoint(config)
      ? { state: "error", message: "Google Sheets je na voljo, vendar prijava še ni veljavna." }
      : { state: "local", message: "Google Sheets povezava ni nastavljena na tej napravi." };
    return;
  }
  cloudStatus = { state: "pending", message: "Povezujem Google Sheets ..." };
  render();
  try {
    if (currentProfile?.role === "admin" && canAuthenticateCloud(config)) {
      await pullProfileRegistry();
    }
    cloudReady = true;
    if (hasPendingCloudSave()) {
      const freshness = await remoteFreshness();
      if (freshness.isNewer) {
        cloudAutoSyncPaused = true;
        cloudStatus = { state: "error", message: cloudConflictMessage(freshness) };
        render();
        return;
      }
      await pushGoogleSheets({ quiet: true });
      return;
    }
    const loaded = await pullGoogleSheets({ quiet: true });
    if (loaded === false) {
      cloudAutoSyncPaused = false;
      cloudStatus = { state: "local", message: "Google Sheets je povezan. Ta profil še nima podatkov v backendu; prvi vnos jih bo ustvaril samodejno." };
      render();
    }
  } catch (error) {
    cloudReady = true;
    if (hasPendingCloudSave() && retryableCloudError(error)) {
      cloudAutoSyncPaused = false;
      cloudStatus = { state: "pending", message: "Lokalne spremembe čakajo na ponovno povezavo z Google Sheets." };
      scheduleCloudRetry();
    } else {
      cloudAutoSyncPaused = true;
      cloudStatus = { state: "error", message: error.message || "Začetna sinhronizacija z Google Sheets ni uspela." };
    }
    render();
  }
}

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
  const categories = visibleCategories(expenseCategories, income?.reimbursementCategory).filter((category) => !REIMBURSEMENT_IGNORED_EXPENSE_CATEGORIES.has(category));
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

function recentTransactions(limit = 10) {
  return [...(state.transactions || [])].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, limit);
}

// Income categories have no expense group; show them as income instead of "Drugo / za pregled".
function transactionGroupLabel(tx) {
  if (Number(tx.amount) > 0 && incomeCategories.includes(tx.category) && !expenseCategories.includes(tx.category)) return "Prihodki";
  return tx.categoryGroup || categoryGroupFor(tx.category);
}

function shortDate(value) {
  const [year, month, day] = String(value || "").split("-").map(Number);
  if (!year || !month || !day) return escapeHtml(value || "");
  return year === currentYear ? `${day}. ${month}.` : `${day}. ${month}. ${year}`;
}

// review: rows of the "Za pregled" card get the category picker; elsewhere review rows only show their status.
function modernTransactionsTable(rows, { review = false, monthHeaders = false } = {}) {
  if (!rows.length) return `<div class="empty">Ni transakcij.</div>`;
  let lastMonth = "";
  const body = rows.map((tx) => {
    const amount = Number(tx.amount || 0);
    const pending = tx.status === "za pregled";
    const statusPill = tx.status && !["pripravljeno", "za pregled", tx.category].includes(tx.status) ? `<span class="pill status-pill">${escapeHtml(tx.status)}</span>` : "";
    const confidence = pending || tx.confidence === "low" ? ` · ${escapeHtml(confidenceLevels[tx.confidence] || "Nejasno")}` : "";
    const category = review && pending
      ? `<span class="review-pick"><select data-review-category="${escapeAttr(tx.id)}" aria-label="Kategorija">${visibleCategories(importCategories, tx.category).map((c) => option(c, tx.category)).join("")}</select>${tx.category && tx.category !== "za pregled" ? `<button class="button secondary review-confirm" type="button" title="Potrdi kategorijo" aria-label="Potrdi kategorijo" data-review-confirm="${escapeAttr(tx.id)}">✓</button>` : ""}</span>`
      : `<span class="pill${pending ? " warning" : ""}">${escapeHtml(pending ? "za pregled" : tx.category || "za pregled")}</span>${tx.subcategory && !pending ? `<small class="muted">${escapeHtml(tx.subcategory)}</small>` : ""}`;
    const monthKey = String(tx.date || "").slice(0, 7);
    let header = "";
    if (monthHeaders && monthKey !== lastMonth) {
      lastMonth = monthKey;
      const [year, month] = monthKey.split("-").map(Number);
      header = year && month ? `<tr class="tx-month"><td colspan="7">${escapeHtml(monthLabel(month, year))}</td></tr>` : "";
    }
    return `${header}<tr class="${pending ? "review-row" : ""}">
      <td class="tx-date" title="${escapeAttr(tx.date || "")}">${shortDate(tx.date)}</td>
      <td class="tx-desc"><strong>${escapeHtml(tx.description || "")}</strong> ${statusPill}<small class="muted">${escapeHtml(tx.source || "")}${confidence}</small><small class="tx-mobile-meta">${shortDate(tx.date)} · ${escapeHtml(tx.account || "")} · ${escapeHtml(transactionGroupLabel(tx))}</small></td>
      <td class="tx-group">${escapeHtml(transactionGroupLabel(tx))}</td>
      <td class="tx-category">${category}</td>
      <td class="tx-account">${escapeHtml(tx.account || "")}</td>
      <td class="tx-amount"><strong class="${amount < 0 ? "negative" : "positive"}">${money(amount)}</strong></td>
      <td class="tx-menu">${rowActionMenu("transactions", tx.id, { allowRule: !tx.transferManaged && !tx.balanceAdjustment, allowDuplicate: !tx.balanceAdjustment, allowRecurring: !tx.transferManaged && !tx.balanceAdjustment })}</td>
    </tr>`;
  }).join("");
  return `<table class="tx-table"><thead><tr><th>Datum</th><th>Opis</th><th>Skupina</th><th>Kategorija</th><th>Račun</th><th class="tx-amount">Znesek</th><th></th></tr></thead><tbody>${body}</tbody></table>`;
}

function liabilityColumns() {
  return [["Rok", (r) => escapeHtml(r.dueDate ?? "")], ["Naziv", (r) => escapeHtml(r.name ?? "")], ["Znesek", (r) => money(r.amount)], ["Status", (r) => `<span class="pill">${escapeHtml(r.status ?? "")}</span>`], ["Kategorija", (r) => escapeHtml(r.category ?? "")], ["Opomba", (r) => escapeHtml(r.note || "")]];
}

function taxColumns() {
  return [["Datum", (r) => escapeHtml(r.date ?? "")], ["Naziv", (r) => escapeHtml(r.name ?? "")], ["Vrsta", (r) => escapeHtml(r.type ?? "")], ["Znesek", (r) => money(r.amount)], ["Status", (r) => `<span class="pill">${escapeHtml(r.status ?? "")}</span>`], ["Rok", (r) => escapeHtml(r.dueDate ?? "")], ["Opomba", (r) => escapeHtml(r.note || "")]];
}

function accountsView() {
  const data = monthlyData();
  return `<section class="grid metrics">
    ${metricCard(["Sredstva na računih", data.accountAssets, "računi in premoženje", "positive"])}
    ${metricCard(["Investicije", data.investmentAssets, "ločeno prištete pozicije", "positive"])}
    ${metricCard(["Odprte obveznosti", data.liabilities, "brez dvojnikov", "warning"])}
  </section>
  <div class="card" style="margin-top:14px"><div class="card-header"><h3>Računi in premoženje</h3></div><div class="card-body table-wrap">${table("accounts", data.countedAccounts, [["Naziv", (r) => escapeHtml(r.name ?? "")], ["Stanje", (r) => `<strong>${money(r.balance)}</strong>`], ["Vrsta", (r) => escapeHtml(r.type ?? "")], ["Opomba", (r) => escapeHtml(r.note || "")]])}</div></div>`;
}

function investmentsView() {
  const portfolioAccounts = investmentAccounts();
  const standalonePositions = netWorthBreakdown().investments;
  const accountValue = sum(portfolioAccounts, "balance");
  const positionValue = sum(standalonePositions, "currentValue");
  const current = accountValue + positionValue;
  const positionsWithCost = state.investments.filter((item) => Number(item.quantity || 0) > 0 && Number(item.averagePrice || 0) > 0);
  const invested = positionsWithCost.reduce((total, item) => total + Number(item.quantity) * Number(item.averagePrice), 0);
  const valuedPositions = sum(positionsWithCost, "currentValue");
  const returnMetric = positionsWithCost.length
    ? metricCard(["Donos pozicij", valuedPositions - invested, "samo pozicije z nakupno ceno", valuedPositions - invested >= 0 ? "positive" : "negative"])
    : unavailableMetric("Donos", "Dodaj prvo investicijsko pozicijo");
  const allocation = [
    ...portfolioAccounts.map((account) => [account.name, account.balance]),
    ...standalonePositions.map((position) => [position.type || position.name, position.currentValue]),
  ];
  return `<section class="grid metrics">
    ${metricCard(["Skupna vrednost", current, `${portfolioAccounts.length} investicijskih računov`, "positive"])}
    ${metricCard(["Dodano ta mesec", sum(state.investments.filter((i) => sameMonth(i)), "addedThisMonth"), monthLabel(filters.month, filters.year), "positive"])}
    ${returnMetric}
  </section>
  <section class="grid two-col" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Investicijski računi</h3></div><div class="card-body">${portfolioAccounts.length ? netWorthItems(portfolioAccounts, "balance") : `<div class="empty">IBKR ali Crypto dodaj v začetnem setupu.</div>`}</div></div>
    <div class="card"><div class="card-header"><h3>Razdelitev portfelja</h3></div><div class="card-body">${bars(allocation)}</div></div>
  </section>
  <section class="card" style="margin-top:14px">
    <div class="card-header"><h3>Posamezne pozicije</h3><span class="pill">ročni vnosi</span></div>
    <div class="card-body table-wrap">${table("investments", state.investments, [["Datum", (r) => escapeHtml(r.date ?? "")], ["Naziv", (r) => escapeHtml(r.name ?? "")], ["Ticker", (r) => escapeHtml(r.ticker ?? "")], ["Vrsta", (r) => escapeHtml(r.type ?? "")], ["Količina", (r) => escapeHtml(r.quantity ?? "")], ["Trenutna vrednost", (r) => money(r.currentValue)], ["Donos", (r) => Number(r.quantity || 0) && Number(r.averagePrice || 0) ? money(Number(r.currentValue || 0) - Number(r.quantity) * Number(r.averagePrice)) : "-"]])}</div>
  </section>`;
}

function investmentAccounts() {
  return dedupeFinancialItems(state.accounts || [], canonicalAssetKey).filter((item) =>
    ["ibkr", "crypto"].includes(canonicalAssetKey(item))
  );
}

function netWorthSourceHtml(data) {
  const sourceLabel = data.netWorthSource === "snapshot"
    ? `Posnetek za ${monthLabel(filters.month, filters.year)}`
    : "Trenutno stanje računov";
  const detail = data.netWorthSource === "snapshot"
    ? "Za izbran pretekli mesec aplikacija uporabi posnetek, shranjen ob zaključku meseca. Današnje spremembe računov tega meseca ne prepisujejo več."
    : "Za trenutni mesec aplikacija sešteje trenutna sredstva in odšteje odprte obveznosti.";
  return `<section class="card" style="margin-top:14px">
    <div class="card-header"><div><h3>Vir net worth izračuna</h3><p>${escapeHtml(detail)}</p></div><span class="pill">${escapeHtml(sourceLabel)}</span></div>
    <div class="card-body nw-breakdown">
      <div><span>Sredstva v izračunu</span><strong class="positive">${money(data.assets)}</strong></div>
      <div><span>Obveznosti v izračunu</span><strong class="negative">${money(data.liabilities)}</strong></div>
      <div><span>Neto vrednost</span><strong>${money(data.netWorth)}</strong></div>
    </div>
  </section>`;
}

function flatNetWorthWarning(rows) {
  const recent = rows.slice(-3).filter((item) => Number.isFinite(Number(item.netWorth)));
  if (recent.length < 3) return "";
  const values = recent.map((item) => Math.round(Number(item.netWorth || 0) * 100));
  if (new Set(values).size !== 1) return "";
  return `<div class="notice warning" style="margin-bottom:12px">Zadnji trije posnetki imajo enako neto vrednost (${money(recent[0].netWorth)}). To običajno pomeni, da so bili pretekli meseci zaključeni z istim trenutnim stanjem računov. Popravi vrednosti v tabeli "Mesečni posnetki", če poznaš dejanska stanja za te mesece.</div>`;
}

function netWorthView() {
  const data = monthlyData();
  const snapshotRows = netWorthHistory();
  return `<div class="actions" style="justify-content:flex-start;margin-bottom:14px"><button class="button" data-nav="setup">Posodobi najnovejše stanje</button><span class="pill">Izračun brez podvojenih zapisov</span></div>
  <section class="grid metrics">
    ${metricCard(["Sredstva", data.assets, `${money(data.accountAssets)} premoženje + ${money(data.investmentAssets)} investicije`, "positive"])}
    ${metricCard(["Obveznosti", data.liabilities, `${data.countedLiabilities.length} odprtih postavk`, "warning"])}
    ${metricCard(["Neto vrednost", data.netWorth, "sredstva minus obveznosti", data.netWorth >= 0 ? "positive" : "negative"])}
  </section>
  ${netWorthSourceHtml(data)}
  <section class="grid three-col" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Premoženje</h3><strong class="positive">${money(data.accountAssets)}</strong></div><div class="card-body">${netWorthItems(data.countedAccounts, "balance")}</div></div>
    <div class="card"><div class="card-header"><h3>Investicije</h3><strong class="positive">${money(data.investmentAssets)}</strong></div><div class="card-body">${netWorthItems(data.countedInvestments, "currentValue")}</div></div>
    <div class="card"><div class="card-header"><h3>Obveznosti</h3><strong class="negative">${money(data.liabilities)}</strong></div><div class="card-body">${netWorthItems(data.countedLiabilities, "amount")}</div></div>
  </section>
  <section class="grid two-col" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Gibanje neto vrednosti</h3></div><div class="card-body">${flatNetWorthWarning(snapshotRows)}${trendChart(snapshotRows.map((s) => [monthLabel(s.month, s.year), s.netWorth]))}</div></div>
    <div class="card"><div class="card-header"><h3>Mesečni posnetki</h3></div><div class="card-body table-wrap">${table("snapshots", sortedSnapshots(), [["Mesec", (r) => `${r.month}/${r.year}`], ["Sredstva", (r) => money(r.assets)], ["Obveznosti", (r) => money(r.liabilities)], ["Neto vrednost", (r) => money(r.netWorth)], ["Opomba", (r) => escapeHtml(r.note || "")]])}</div></div>
  </section>`;
}

function netWorthItems(items, key) {
  if (!items.length) return `<div class="empty">Ni postavk.</div>`;
  return `<div class="nw-breakdown">${items.map((item) => `<div><span>${escapeHtml(item.name || item.ticker || "Postavka")}</span><strong>${money(item[key])}</strong></div>`).join("")}</div>`;
}

function goalsView() {
  return `<div class="grid three-col">${state.goals.map((goal) => {
    const pct = Math.min(100, Number(goal.currentAmount || 0) / Math.max(1, Number(goal.targetAmount || 0)) * 100);
    return `<article class="card metric goal-card"><div class="card-inline-head"><span>${escapeHtml(goal.priority || "")} prioriteta</span>${rowActionMenu("goals", goal.id)}</div><strong>${escapeHtml(goal.name)}</strong><small>${money(goal.currentAmount)} od ${money(goal.targetAmount)} do ${escapeHtml(goal.dueDate || "")}</small><div class="progress" style="--value:${pct}%"><span></span></div><small>${NUMBER.format(pct)} %</small></article>`;
  }).join("")}</div>`;
}

function monthlyView() {
  const data = monthlyData();
  const note = state.monthlyNotes.find((n) => Number(n.month) === Number(filters.month) && Number(n.year) === Number(filters.year));
  const closure = monthClosure(filters.month, filters.year);
  const displayed = closure?.analytics ? { ...data, ...closure.analytics } : data;
  const expenseCategories = closure?.analytics?.expenseByCategory || groupBy(data.expenses, "category");
  const netWorthMetric = displayed.netWorthChange === null
    ? unavailableMetric("Sprememba neto vrednosti", "Potrebna sta dva zaključena meseca")
    : metricCard(["Sprememba neto vrednosti", displayed.netWorthChange, "glede na prejšnji zaključen mesec", displayed.netWorthChange >= 0 ? "positive" : "negative"]);
  return `${filterHtml("expenses")}
    <div class="month-close-bar ${closure ? "closed" : ""}">
      <div><strong>${closure ? "Mesec je zaključen" : "Mesec še ni zaključen"}</strong><span>${closure ? `Zaključeno ${formatSyncTime(closure.closedAt)}. Analitične številke so zaklenjene.${closure.recalculatedAt ? ` Popravljeno ${formatSyncTime(closure.recalculatedAt)}.` : ""}` : "Zaključek shrani neto vrednost, komentar in budgete ter pripravi naslednji mesec."}</span></div>
      ${closure
        ? `<span class="sync-badge success">Zaklenjeno</span>${currentProfile.role === "admin" ? `<button class="button secondary" type="button" data-action="rebuild-month-closure">Osveži zaključek</button><button class="button secondary" type="button" data-action="set-closure-net-worth">Popravi neto vrednost</button>` : ""}`
        : isFutureMonth(filters.month, filters.year)
          ? `<span class="sync-badge">Mesec se še ni začel</span>`
          : `<button class="button" type="button" data-action="close-month">Zaključi mesec</button>`}
    </div>
    <section class="grid metrics" style="margin-top:14px">
      ${metricCard(["Prihodki", displayed.incomeTotal, monthLabel(filters.month, filters.year), "positive"])}
      ${metricCard(["Stroški", displayed.expenseTotal, Number(displayed.reimbursedTotal || 0) > 0 ? `tvoj del · vrnjeno ${money(displayed.reimbursedTotal)}` : "skupaj", "negative"])}
      ${metricCard(["Prihranek", displayed.saved, `${NUMBER.format(displayed.savingsRate)} % savings rate`, displayed.saved >= 0 ? "positive" : "negative"])}
      ${metricCard(["Investirano", displayed.invested, "ta mesec", "positive"])}
      ${netWorthMetric}
    </section>
    <section class="grid two-col" style="margin-top:14px">
      <div class="card"><div class="card-header"><h3>Največje kategorije stroškov</h3></div><div class="card-body">${bars(expenseCategories)}</div></div>
      <div class="card"><div class="card-header"><h3>Poraba po tednih</h3><span class="pill">${monthLabel(filters.month, filters.year)}</span></div><div class="card-body">${weeklyColumnChart(data.expenses)}</div></div>
    </section>
    <section class="card" style="margin-top:14px"><div class="card-header"><h3>Komentar meseca</h3>${note ? `<button class="button secondary" data-edit="monthlyNotes:${note.id}">Uredi</button>` : `<button class="button" data-add="monthlyNotes">Dodaj komentar</button>`}</div><div class="card-body">${noteHtml(note)}</div></section>
    ${monthlyBudgetView(filters.month, filters.year)}`;
}

function monthClosure(month, year) {
  return (state.monthClosures || []).find((item) => Number(item.month) === Number(month) && Number(item.year) === Number(year)) || null;
}

function previousMonthPeriod(month, year) {
  return month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
}

function nextMonthPeriod(month, year) {
  return month === 12 ? { month: 1, year: year + 1 } : { month: month + 1, year };
}

function budgetRowsForMonth(month, year) {
  const closure = monthClosure(month, year);
  if (Array.isArray(closure?.budgets)) {
    return closure.budgets.map((locked) => {
      const budget = (state.budgets || []).find((item) => item.category === locked.category);
      const available = Number(locked.available || 0);
      const spent = Number(locked.spent || 0);
      return {
        ...(budget || {}),
        ...locked,
        id: budget?.id || "",
        base: Number(budget?.monthlyAmount || available),
        carry: Math.max(0, available - Number(budget?.monthlyAmount || available)),
        percent: available > 0 ? spent / available * 100 : 0,
      };
    });
  }
  const expenses = reportingExpenses(month, year);
  const previous = previousMonthPeriod(Number(month), Number(year));
  const previousClosure = monthClosure(previous.month, previous.year);
  return (state.budgets || []).map((budget) => {
    const base = Number(budget.monthlyAmount || 0);
    const prior = previousClosure?.budgets?.find((item) => item.category === budget.category);
    const carry = budget.rollover === "da" ? Math.max(0, Number(prior?.unused || 0)) : 0;
    const available = base + carry;
    const spent = sum(expenses.filter((item) => item.category === budget.category));
    const percent = available > 0 ? spent / available * 100 : 0;
    return { ...budget, base, carry, available, spent, unused: Math.max(0, available - spent), percent };
  });
}

function monthlyBudgetView(month, year) {
  const rows = budgetRowsForMonth(month, year);
  const locked = Boolean(monthClosure(month, year));
  return `<section class="card" style="margin-top:14px"><div class="card-header"><div><h3>Budgeti</h3><p>Poraba glede na načrt za ${monthLabel(month, year)}.</p></div>${locked ? `<span class="pill">Zaklenjeno</span>` : `<button class="button secondary" data-add="budgets">Dodaj budget</button>`}</div><div class="card-body">
    ${rows.length ? `<div class="budget-grid">${rows.map((row) => `<article class="budget-item ${row.percent >= 100 ? "over" : row.percent >= 80 ? "warning" : ""}">
      <div class="card-inline-head"><strong>${escapeHtml(row.category)}</strong>${!locked && row.id ? rowActionMenu("budgets", row.id) : ""}</div>
      <div class="budget-values"><span>${money(row.spent)} porabljeno</span><b>${money(row.available)}</b></div>
      <div class="progress" style="--value:${Math.min(100, row.percent)}%"><span></span></div>
      <small>${NUMBER.format(row.percent)} %${row.carry ? ` · prenos ${money(row.carry)}` : ""}${row.percent >= 100 ? " · budget presežen" : row.percent >= 80 ? " · približuješ se meji" : ""}</small>
    </article>`).join("")}</div>` : `<div class="empty">Dodaj prvi mesečni budget po kategoriji.</div>`}
  </div></section>`;
}

function isFutureMonth(month, year) {
  return Number(year) > currentYear || (Number(year) === currentYear && Number(month) > currentMonth);
}

function openMonthCloseModal() {
  if (monthClosure(filters.month, filters.year) || isFutureMonth(filters.month, filters.year)) return;
  modal = { collection: "closeMonth", title: "Zaključi mesec", item: { month: filters.month, year: filters.year } };
  render();
}

function closeMonth(values) {
  const month = Number(modal?.item?.month || filters.month);
  const year = Number(modal?.item?.year || filters.year);
  if (monthClosure(month, year) || isFutureMonth(month, year)) return closeModal();
  const differences = isOwnerProfile() ? monthEndBalanceDifferences(month, year, values) : [];
  if (differences.some((item) => Math.abs(item.difference) >= MONTH_END_WARNING)) {
    const lines = differences.map((item) => `${item.account.name}: v aplikaciji ${money(item.app)}, dejansko ${money(item.actual)} (razlika ${signed(item.difference)})`);
    if (!confirm(`Stanje se ne ujema z aplikacijo:\n${lines.join("\n")}\n\nNekaj verjetno manjka ali je zapisano dvakrat (preveri "Zdravje podatkov"). Zapišem uskladitev na ${differences[0].date} in zaključim mesec?`)) return;
  }
  if (differences.length) createBackup(`pred uskladitvijo ob zaključku ${month}/${year}`, state);
  const monthEndAdjustments = differences.length ? applyMonthEndAdjustments(differences, month, year) : [];
  const data = monthlyData(month, year);
  const analytics = analyticsMonthlyData(month, year, { ignoreClosure: true });
  const reconstructed = reconstructNetWorthAsOf(month, year);
  createBackup(`pred zaključkom ${month}/${year}`, state);
  const snapshot = {
    id: snapshotForMonth(month, year)?.id || crypto.randomUUID(),
    month, year,
    assets: reconstructed.assets,
    liabilities: reconstructed.liabilities,
    netWorth: reconstructed.netWorth,
    note: `Zaključek meseca ${monthLabel(month, year)}`,
  };
  replaceOrInsertRecord("snapshots", snapshot);
  setClosureBaseline(month, year, reconstructed);
  const existingNote = state.monthlyNotes.find((item) => Number(item.month) === month && Number(item.year) === year);
  const note = {
    ...(existingNote || {}),
    id: existingNote?.id || crypto.randomUUID(),
    month, year,
    good: values.good || existingNote?.good || "",
    bad: values.bad || existingNote?.bad || "",
    next: values.next || existingNote?.next || "",
  };
  replaceOrInsertRecord("monthlyNotes", note);
  state.monthClosures = [{
    id: crypto.randomUUID(), month, year, closedAt: new Date().toISOString(),
    analytics: {
      version: 2,
      incomeTotal: analytics.incomeTotal,
      expenseTotal: analytics.expenseTotal,
      saved: analytics.saved,
      savingsRate: analytics.savingsRate,
      invested: data.invested,
      netWorth: reconstructed.netWorth,
      expenseByGroup: groupByCategoryGroup(data.expenses),
      expenseByCategory: groupBy(data.expenses, "category"),
      expenseByKind: groupBy(data.expenses, "kind"),
      recurringExpenseByCategory: groupBy(data.expenses.filter((item) => item.kind !== "enkratni večji"), "category"),
      recurringExpenseTotal: sum(data.expenses.filter((item) => item.kind !== "enkratni večji")),
      reimbursedTotal: data.reimbursedTotal,
      incomeByType: ["reden", "sezonski", "izreden"].map((type) => [type, sum(data.incomes.filter((item) => incomeClassification(item) === type))]),
    },
    budgets: budgetRowsForMonth(month, year).map(({ category, available, spent, unused }) => ({ category, available, spent, unused })),
  }, ...(state.monthClosures || [])];
  if (monthEndAdjustments.length) {
    const closedKey = `${year}-${pad(month)}`;
    refreshClosedMonthsAfterCorrection(
      closedPeriodsForDates([lastDayOfMonth(month, year)]).filter((period) => period.key !== closedKey),
      `Uskladitev ob zaključku ${monthLabel(month, year)}`
    );
  }
  const next = nextMonthPeriod(month, year);
  filters.month = next.month;
  filters.year = next.year;
  save();
  modal = null;
  render();
}

function periodFromDate(value) {
  const [year, month] = String(value || "").split("-").map(Number);
  return year && month ? { month, year, key: `${year}-${pad(month)}` } : null;
}

function affectedClosedPeriods(previousDate, nextDate) {
  return closedPeriodsForDates([previousDate, nextDate]);
}

function liveBudgetRowsForMonth(month, year) {
  const expenses = reportingExpenses(month, year);
  const previous = previousMonthPeriod(Number(month), Number(year));
  const previousClosure = monthClosure(previous.month, previous.year);
  return (state.budgets || []).map((budget) => {
    const base = Number(budget.monthlyAmount || 0);
    const prior = previousClosure?.budgets?.find((item) => item.category === budget.category);
    const carry = budget.rollover === "da" ? Math.max(0, Number(prior?.unused || 0)) : 0;
    const available = base + carry;
    const spent = sum(expenses.filter((item) => item.category === budget.category));
    return { category: budget.category, available, spent, unused: Math.max(0, available - spent) };
  });
}

// The month's net worth as it was confirmed, moved only by what the correction changed in the
// reconstruction (baseline = the reconstruction the stored values belong to). History before a
// setup that set balances directly cannot be reconstructed, so it is never used as a whole.
function correctedClosureValues(existing, snapshot, reconstructed) {
  const base = closureBaselines.get(`${existing.year}-${existing.month}`);
  if (!base || !snapshot) return { assets: reconstructed.assets, liabilities: reconstructed.liabilities };
  return {
    assets: roundCents(Number(snapshot.assets || 0) + reconstructed.assets - Number(base.assets || 0)),
    liabilities: roundCents(Number(snapshot.liabilities || 0) + reconstructed.liabilities - Number(base.liabilities || 0)),
  };
}

// Baseline of each closed month: the reconstruction as the app last showed the data, i.e. before the
// action that is now correcting it. Taken on every render when the data changed.
const closureBaselines = new Map();
let closureBaselineKey = "";

function ensureClosureBaselines({ force = false } = {}) {
  const key = JSON.stringify([currentProfile?.id, state.meta?.updatedAt, state.meta?.revision, (state.monthClosures || []).length,
    (state.transactions || []).length, (state.expenses || []).length, (state.incomes || []).length,
    (state.liabilities || []).map((item) => `${item.amount}|${(item.history || []).length}`).join(",")]);
  if (!force && key === closureBaselineKey) return;
  closureBaselineKey = key;
  closureBaselines.clear();
  for (const closure of state.monthClosures || []) {
    const reconstructed = reconstructNetWorthAsOf(closure.month, closure.year);
    closureBaselines.set(`${closure.year}-${closure.month}`, { assets: reconstructed.assets, liabilities: reconstructed.liabilities });
  }
}

function setClosureBaseline(month, year, reconstructed) {
  closureBaselines.set(`${year}-${month}`, { assets: reconstructed.assets, liabilities: reconstructed.liabilities });
}

function rebuildMonthClosure(month, year, reason) {
  const existing = monthClosure(month, year);
  if (!existing) return false;
  const data = monthlyData(month, year);
  const analytics = analyticsMonthlyData(month, year, { ignoreClosure: true });
  const reconstructed = reconstructNetWorthAsOf(month, year);
  const values = correctedClosureValues(existing, snapshotForMonth(month, year), reconstructed);
  const snapshot = {
    id: snapshotForMonth(month, year)?.id || crypto.randomUUID(),
    month,
    year,
    assets: values.assets,
    liabilities: values.liabilities,
    netWorth: roundCents(values.assets - values.liabilities),
    note: `Popravljen zaključek meseca ${monthLabel(month, year)}`,
  };
  replaceOrInsertRecord("snapshots", snapshot);
  setClosureBaseline(month, year, reconstructed);
  replaceRecordById("monthClosures", existing.id, {
    ...existing,
    recalculatedAt: new Date().toISOString(),
    correctionLog: [
      ...(existing.correctionLog || []),
      { at: new Date().toISOString(), reason },
    ],
    analytics: {
      ...(existing.analytics || {}),
      version: 2,
      incomeTotal: analytics.incomeTotal,
      expenseTotal: analytics.expenseTotal,
      saved: analytics.saved,
      savingsRate: analytics.savingsRate,
      invested: data.invested,
      netWorth: snapshot.netWorth,
      expenseByGroup: groupByCategoryGroup(data.expenses),
      expenseByCategory: groupBy(data.expenses, "category"),
      expenseByKind: groupBy(data.expenses, "kind"),
      recurringExpenseByCategory: groupBy(data.expenses.filter((item) => item.kind !== "enkratni večji"), "category"),
      recurringExpenseTotal: sum(data.expenses.filter((item) => item.kind !== "enkratni večji")),
      reimbursedTotal: data.reimbursedTotal,
      incomeByType: ["reden", "sezonski", "izreden"].map((type) => [type, sum(data.incomes.filter((item) => incomeClassification(item) === type))]),
    },
    budgets: liveBudgetRowsForMonth(month, year),
  });
  return true;
}

function setClosedMonthNetWorth(month, year, assets, liabilities) {
  const existing = monthClosure(month, year);
  if (!existing) return false;
  const reconstructed = reconstructNetWorthAsOf(month, year);
  createBackup(`pred ročnim popravkom neto vrednosti ${month}/${year}`, state);
  const netWorth = roundCents(assets - liabilities);
  replaceOrInsertRecord("snapshots", {
    id: snapshotForMonth(month, year)?.id || crypto.randomUUID(),
    month, year, assets: roundCents(assets), liabilities: roundCents(liabilities), netWorth,
    note: `Ročno popravljena neto vrednost ${monthLabel(month, year)}`,
  });
  setClosureBaseline(month, year, reconstructed);
  replaceRecordById("monthClosures", existing.id, {
    ...existing,
    recalculatedAt: new Date().toISOString(),
    correctionLog: [...(existing.correctionLog || []), { at: new Date().toISOString(), reason: `Ročno vpisana neto vrednost ${money(netWorth)}` }],
    analytics: { ...(existing.analytics || {}), netWorth },
  });
  return true;
}

function refreshClosedMonthsAfterCorrection(periods, reason) {
  if (!periods.length || importDryRun) return;
  createBackup(`pred popravkom zaključenega meseca`, state);
  periods.forEach((period) => rebuildMonthClosure(period.month, period.year, reason));
  cloudStatus = { state: "local", message: `Popravek je posodobil ${periods.length} zaključenih mesecev. Spremembe čakajo na sinhronizacijo.` };
}

function noteHtml(note) {
  if (!note) return `<div class="empty">Za ta mesec še ni komentarja.</div>`;
  return `<p><strong>Kaj je šlo dobro</strong><br>${escapeHtml(note.good || "-")}</p><p><strong>Kaj je šlo slabo</strong><br>${escapeHtml(note.bad || "-")}</p><p><strong>Kaj popraviti</strong><br>${escapeHtml(note.next || "-")}</p>`;
}

function analyticsView() {
  const completedMonths = completedActivityMonths(6);
  const months = completedMonths;
  const monthData = completedMonths.map(([month, year]) => analyticsMonthlyData(month, year));
  const incomeSeries = months.map(([m, y]) => [monthLabel(m, y), recurringIncomeTotal(m, y)]);
  const expenseSeries = months.map(([m, y]) => [monthLabel(m, y), analyticsMonthlyData(m, y).expenseTotal]);
  const savingsSeries = months.map(([m, y]) => {
    const d = analyticsMonthlyData(m, y);
    return [monthLabel(m, y), d.savingsRate];
  }).filter(([, rate], index) => recurringIncomeTotal(months[index][0], months[index][1]) > 0);
  const completedKeys = new Set(completedMonths.map(([month, year]) => `${year}-${pad(month)}`));
  const nwSeries = netWorthHistory().filter((s) => completedKeys.has(`${s.year}-${pad(s.month)}`)).map((s) => [monthLabel(s.month, s.year), s.netWorth]);
  const averageIncome = average(monthData.map((item) => item.incomeTotal));
  const averageExpenses = average(monthData.map((item) => item.expenseTotal));
  const averageSavings = average(monthData.map((item) => item.saved));
  const latestCompleted = completedMonths[completedMonths.length - 1];
  const focusMonth = latestCompleted?.[0] || filters.month;
  const focusYear = latestCompleted?.[1] || filters.year;
  const structure = analyticsExpenseEntries(focusMonth, focusYear, "kind");
  return `<section class="grid metrics">
    ${metricCard(["Povp. redni prihodki", averageIncome, `${completedMonths.length} zaključenih mesecev · brez regresa`, "positive"])}
    ${metricCard(["Povp. stroški", averageExpenses, `${completedMonths.length} zaključenih mesecev`, "negative"])}
    ${metricCard(["Povp. prihranek", averageSavings, "na zaključen mesec brez regresa", averageSavings >= 0 ? "positive" : "negative"])}
    ${countCard("Zaključeni meseci", completedMonths.length, completedMonths.length >= 3 ? "forecast je na voljo" : "za forecast so potrebni 3", completedMonths.length >= 3 ? "positive" : "warning")}
  </section>
  <section class="grid two-col" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Redni prihodki po mesecih</h3><span class="pill">brez regresa</span></div><div class="card-body">${trendChart(incomeSeries)}</div></div>
    <div class="card"><div class="card-header"><h3>Stroški po mesecih</h3></div><div class="card-body">${trendChart(expenseSeries)}</div></div>
    <div class="card"><div class="card-header"><h3>Savings rate</h3></div><div class="card-body">${trendChart(savingsSeries, "%")}</div></div>
    <div class="card"><div class="card-header"><h3>Neto vrednost</h3></div><div class="card-body">${trendChart(nwSeries)}</div></div>
    <div class="card"><div class="card-header"><h3>Stroški po skupinah</h3><span class="pill">${latestCompleted ? monthLabel(focusMonth, focusYear) : "ni zaključenih mesecev"}</span></div><div class="card-body">${bars(analyticsExpenseGroupEntries(focusMonth, focusYear))}</div></div>
    <div class="card"><div class="card-header"><h3>Stroški po kategorijah</h3><span class="pill">podrobno</span></div><div class="card-body">${bars(analyticsExpenseEntries(focusMonth, focusYear, "category"))}</div></div>
    <div class="card"><div class="card-header"><h3>Struktura stroškov</h3><span class="pill">${latestCompleted ? monthLabel(focusMonth, focusYear) : "ni zaključenih mesecev"}</span></div><div class="card-body">${donutChart(structure)}</div></div>
  </section>
  <section class="card savings-goal-card" style="margin-top:14px">
    <div class="card-header"><div><h3>Cilj varčevanja</h3><p>Koliko rednih prihodkov privarčuješ in kaj bi zaprlo razliko do cilja.</p></div></div>
    <div class="card-body">${savingsGoalHtml()}</div>
  </section>
  <section class="analytics-deep" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Napoved denarnega toka</h3><span class="pill">3 / 6 / 12 mesecev</span></div><div class="card-body">${forecastHtml()}</div></div>
    <div class="card"><div class="card-header"><h3>Priporočena razporeditev</h3><span class="pill">zaključeni meseci</span></div><div class="card-body">${allocationGuidanceHtml()}</div></div>
  </section>
  <section class="card" style="margin-top:14px">
    <div class="card-header"><h3>Priložnosti za zmanjšanje porabe</h3><span class="pill">${completedMonths.length >= OWN_BASELINE_MIN_MONTHS ? "glede na tvojo običajno porabo" : completedMonths.length >= 3 ? "zadnji 3 zaključeni meseci" : "potrebni so 3 meseci"}</span></div>
    <div class="card-body">${spendingRecommendationsHtml()}</div>
  </section>
  <section class="card" style="margin-top:14px">
    <div class="card-header"><div><h3>Kje gre denar</h3><p>Trgovci in lokali po mesečnem znesku. Majhni pogosti nakupi se med kategorijami hitro izgubijo.</p></div></div>
    <div class="card-body">${merchantStatsHtml()}</div>
  </section>
  <section class="card" style="margin-top:14px">
    <div class="card-header"><div><h3>Zaznane naročnine</h3><p>Samodejno prepoznana mesečna plačila. Samo informativno.</p></div></div>
    <div class="card-body">${subscriptionsHtml()}</div>
  </section>
  <section class="grid two-col" style="margin-top:14px">
    <div class="card"><div class="card-header"><h3>Primerjava s povprečjem</h3></div><div class="card-body">${monthComparisonHtml()}</div></div>
    <div class="card"><div class="card-header"><h3>Nenavadna poraba</h3></div><div class="card-body">${expenseAnomaliesHtml()}</div></div>
    <div class="card"><div class="card-header"><h3>Vrste prihodkov</h3></div><div class="card-body">${incomeClassificationHtml()}</div></div>
    <div class="card"><div class="card-header"><h3>Lastni ciljni deleži</h3><button class="button secondary" data-add="analysisTargets">Dodaj cilj</button></div><div class="card-body">${analysisTargetsHtml()}</div></div>
  </section>`;
}

function monthComparisonHtml() {
  const months = completedActivityMonths(6);
  if (!months.length) return `<div class="empty">Primerjava bo na voljo po prvem zaključenem mesecu.</div>`;
  const latest = months[months.length - 1];
  const prior = months.slice(0, -1).slice(-3);
  if (!prior.length) return `<div class="empty">Za primerjavo sta potrebna vsaj dva zaključena meseca.</div>`;
  const current = analyticsMonthlyData(latest[0], latest[1]);
  const priorData = prior.map(([month, year]) => analyticsMonthlyData(month, year));
  const rows = [
    ["Redni prihodki", current.incomeTotal, average(priorData.map((item) => item.incomeTotal))],
    ["Stroški", current.expenseTotal, average(priorData.map((item) => item.expenseTotal))],
    ["Prihranek", current.saved, average(priorData.map((item) => item.saved))],
  ];
  return `<div class="comparison-list">${rows.map(([label, value, avg]) => {
    const diff = value - avg;
    return `<div><span>${label}<small>${monthLabel(latest[0], latest[1])}</small></span><strong>${money(value)}</strong><b class="${diff >= 0 ? "positive" : "negative"}">${signed(diff)}</b></div>`;
  }).join("")}</div>`;
}

function expenseAnomaliesHtml() {
  const months = completedActivityMonths(6);
  if (months.length < 3) return `<div class="empty">Za zaznavanje odstopanj so potrebni vsaj trije zaključeni meseci.</div>`;
  const [latestMonth, latestYear] = months[months.length - 1];
  const history = months.slice(0, -1).slice(-3);
  const current = new Map(analyticsExpenseEntries(latestMonth, latestYear, "category"));
  const categories = [...current.keys()];
  const anomalies = categories.map((category) => {
    const baseline = average(history.map(([month, year]) => analyticsExpenseCategoryTotal(month, year, category)));
    const value = Number(current.get(category) || 0);
    const increase = value - baseline;
    const ratio = baseline > 0 ? value / baseline : value > 50 ? Infinity : 1;
    return { category, value, baseline, increase, ratio };
  }).filter((item) => Math.abs(item.increase) >= 30 && (item.ratio >= 1.3 || item.ratio <= 0.7)).sort((a, b) => Math.abs(b.increase) - Math.abs(a.increase));
  if (!anomalies.length) return `<div class="notice-good">V zadnjem zaključenem mesecu ni večjih odstopanj.</div>`;
  return `<div class="recommendation-list">${anomalies.map((item) => `<div class="recommendation ${item.increase < 0 ? "good" : ""}"><div><strong>${escapeHtml(item.category)}</strong><span>${money(item.value)} proti povprečju ${money(item.baseline)}</span></div><b class="${item.increase >= 0 ? "negative" : "positive"}">${signed(item.increase)}</b></div>`).join("")}</div>
  <p class="analysis-note">Odstopanje se označi, ko je zadnji zaključeni mesec najmanj 30 € in 30 % nad ali pod povprečjem prejšnjih mesecev.</p>`;
}

function incomeClassificationHtml() {
  const months = completedActivityMonths(6).slice(-3);
  if (!months.length) return `<div class="empty">Razčlenitev bo na voljo po prvem zaključenem mesecu.</div>`;
  const rows = ["reden", "sezonski", "izreden"].map((type) => [
    type,
    months.reduce((total, [month, year]) => {
      const value = analyticsIncomeTypeEntries(month, year).find(([name]) => name === type)?.[1];
      return total + Number(value || 0);
    }, 0),
  ]);
  const total = rows.reduce((sum, [, value]) => sum + value, 0);
  const regular = Number(rows.find(([type]) => type === "reden")?.[1] || 0);
  const regularShare = total ? regular / total * 100 : 0;
  return `${bars(rows)}<p class="analysis-note">Redni prihodki predstavljajo ${NUMBER.format(regularShare)} % vseh prihodkov v obdobju. Regres je vedno uvrščen med sezonske prihodke in ne vpliva na mesečno povprečje ali napoved.</p>`;
}

function analysisTargetsHtml() {
  const targets = state.analysisTargets || [];
  if (!targets.length) return `<div class="empty">Brez lastnih ciljev se uporabljajo orientacijski privzeti deleži.</div>`;
  return `<div class="target-list">${targets.map((item) => `<div><span>${escapeHtml(item.category)}</span><strong>${NUMBER.format(item.targetShare)} %</strong>${rowActionMenu("analysisTargets", item.id)}</div>`).join("")}</div>`;
}

function average(values) {
  return values.length ? values.reduce((total, value) => total + Number(value || 0), 0) / values.length : 0;
}

function completedActivityMonths(limit = 6) {
  return recordedActivityMonths(limit + 1).filter(([month, year]) =>
    year < currentYear || (year === currentYear && month < currentMonth)
  ).slice(-limit);
}

function isRegresIncome(item) {
  const searchable = [item?.name, item?.category, item?.source, item?.note]
    .map((value) => String(value || "").toLocaleLowerCase("sl-SI"))
    .join(" ");
  return /(^|\s)regres(\s|$)/i.test(searchable);
}

// Money back from an investment (sold, refunded) is never regular income (new entries get the type
// "reden" by default, so that type says nothing here).
function incomeClassification(item) {
  if (isRegresIncome(item)) return "sezonski";
  if (item?.category === "investicije") return item?.incomeType === "sezonski" ? "sezonski" : "izreden";
  if (["reden", "sezonski", "izreden"].includes(item?.incomeType)) return item.incomeType;
  return "reden";
}

function recurringIncomeTotal(month, year) {
  return sum(reportingIncomes(month, year).filter((item) => incomeClassification(item) === "reden"));
}

function analyticsMonthlyData(month, year, { ignoreClosure = false } = {}) {
  const closure = !ignoreClosure ? monthClosure(month, year) : null;
  const data = monthlyData(month, year);
  if (closure?.analytics) {
    if (Number(closure.analytics.version || 0) >= 2) return { ...data, ...closure.analytics, locked: true };
    const incomeTotal = recurringIncomeTotal(month, year);
    const expenseTotal = Number(closure.analytics.expenseTotal ?? data.expenseTotal);
    const saved = incomeTotal - expenseTotal;
    return { ...data, ...closure.analytics, incomeTotal, expenseTotal, saved, savingsRate: incomeTotal ? saved / incomeTotal * 100 : 0, locked: true };
  }
  const incomeTotal = recurringIncomeTotal(month, year);
  const saved = incomeTotal - data.expenseTotal;
  return {
    ...data,
    incomeTotal,
    saved,
    savingsRate: incomeTotal ? saved / incomeTotal * 100 : 0,
  };
}

function analyticsExpenseEntries(month, year, key = "category") {
  const closure = monthClosure(month, year);
  if (closure?.analytics) {
    const locked = key === "kind" ? closure.analytics.expenseByKind : closure.analytics.expenseByCategory;
    if (Array.isArray(locked)) return locked;
  }
  return groupBy(reportingExpenses(month, year), key);
}

function analyticsExpenseGroupEntries(month, year) {
  const closure = monthClosure(month, year);
  if (Array.isArray(closure?.analytics?.expenseByGroup)) return closure.analytics.expenseByGroup;
  return groupByCategoryGroup(reportingExpenses(month, year));
}

function analyticsExpenseCategoryTotal(month, year, category) {
  return Number(analyticsExpenseEntries(month, year, "category").find(([name]) => name === category)?.[1] || 0);
}

function analyticsRecurringExpenseEntries(month, year) {
  const closure = monthClosure(month, year);
  if (Array.isArray(closure?.analytics?.recurringExpenseByCategory)) return closure.analytics.recurringExpenseByCategory;
  return groupBy(reportingExpenses(month, year).filter((item) => item.kind !== "enkratni večji"), "category");
}

function analyticsRecurringExpenseTotal(month, year) {
  const closure = monthClosure(month, year);
  if (closure?.analytics?.recurringExpenseTotal !== undefined) return Number(closure.analytics.recurringExpenseTotal || 0);
  return sum(reportingExpenses(month, year).filter((item) => item.kind !== "enkratni večji"));
}

function analyticsIncomeTypeEntries(month, year) {
  const closure = monthClosure(month, year);
  if (Number(closure?.analytics?.version || 0) >= 2 && Array.isArray(closure.analytics.incomeByType)) return closure.analytics.incomeByType;
  const incomes = reportingIncomes(month, year);
  return ["reden", "sezonski", "izreden"].map((type) => [type, sum(incomes.filter((item) => incomeClassification(item) === type))]);
}

function forecastHtml() {
  const months = completedActivityMonths(6);
  if (months.length < 3) {
    return `<div class="empty">Forecast bo na voljo po treh zaključenih mesecih. Trenutno jih je ${months.length}.</div>`;
  }
  const recent = months.slice(-6).map(([month, year]) => analyticsMonthlyData(month, year));
  const monthlyIncome = average(recent.map((item) => item.incomeTotal));
  const monthlyExpenses = average(recent.map((item) => item.expenseTotal));
  const monthlySurplus = monthlyIncome - monthlyExpenses;
  const historicalSurpluses = recent.map((item) => item.saved);
  const lowMonthly = Math.min(...historicalSurpluses);
  const highMonthly = Math.max(...historicalSurpluses);
  return `<div class="forecast-grid">
    ${[3, 6, 12].map((period) => `<div><span>Čez ${period} mesecev</span><strong class="${monthlySurplus >= 0 ? "positive" : "negative"}">${money(monthlySurplus * period)}</strong><small>zgodovinski razpon ${money(lowMonthly * period)} do ${money(highMonthly * period)}</small></div>`).join("")}
    <div><span>Pričakovani mesečni stroški</span><strong>${money(monthlyExpenses)}</strong><small>povprečje ${recent.length} zaključenih mesecev</small></div>
  </div><p class="analysis-note">Napoved uporablja samo redne prihodke in zaključene mesece. Razpon ni jamstvo, ampak pokaže najboljši in najslabši zgodovinski scenarij v uporabljenem obdobju.</p>`;
}

function trackedMonthsLabel(count) {
  if (count === 1) return "1 evidentirani mesec";
  if (count === 2) return "2 evidentirana meseca";
  return `${count} evidentiranih mesecev`;
}

function analyticsExpenseSample(months) {
  const selected = months.length ? months : recordedActivityMonths(1);
  const allocations = reimbursementAllocations();
  return selected.flatMap(([month, year]) => reportingExpenses(month, year, allocations));
}

const REVOLUT_BUDGET_IGNORED_CATEGORIES = new Set(["interni transfer", "investicije", "gotovina", "za pregled", "plačano za druge"]);

function isPaidFromAccount(expense, account) {
  if (expense.balanceAccountId) return expense.balanceAccountId === account.id;
  return findExpenseAccount(expense.account)?.id === account.id;
}

// Median of what was actually paid from Revolut per completed month (one-offs and transfers excluded).
function revolutBudget(months = completedActivityMonths(6)) {
  const revolut = accountByCanonicalKey("revolut");
  if (!revolut) return { value: 0, months: [] };
  const allocations = reimbursementAllocations();
  const monthly = months
    .map(([month, year]) => ({
      month,
      year,
      total: sum(reportingExpenses(month, year, allocations).filter((expense) =>
        expense.kind !== "enkratni večji"
        && !REVOLUT_BUDGET_IGNORED_CATEGORIES.has(expense.category)
        && isPaidFromAccount(expense, revolut)
      )),
    }))
    .filter((item) => item.total > 0);
  return { value: median(monthly.map((item) => item.total)), months: monthly };
}

function allocationGuidanceHtml() {
  const months = completedActivityMonths(6);
  if (!months.length) return `<div class="empty">Za priporočilo najprej dodaj prihodke in stroške.</div>`;
  const data = months.slice(-3).map(([month, year]) => analyticsMonthlyData(month, year));
  const monthlyIncome = average(data.map((item) => item.incomeTotal));
  const monthlyExpenses = average(months.slice(-3).map(([month, year]) => analyticsRecurringExpenseTotal(month, year)));
  if (!monthlyIncome && !monthlyExpenses) return `<div class="empty">Za priporočilo ni dovolj podatkov.</div>`;
  const discretionary = new Set(["restavracije/kava", "prosti čas", "naročnine", "oblačila", "potovanja", "spletni nakupi"]);
  const discretionaryMonthly = average(months.slice(-3).map(([month, year]) =>
    analyticsRecurringExpenseEntries(month, year).reduce((total, [category, value]) => total + (discretionary.has(category) ? Number(value || 0) : 0), 0)
  ));
  const essentialMonthly = Math.max(0, monthlyExpenses - discretionaryMonthly);
  const revolut = revolutBudget(months);
  const cashTarget = Math.min(300, Math.max(100, essentialMonthly / 4));
  const bankTarget = monthlyExpenses * 1.5;
  const reserveTarget = essentialMonthly * 3;
  const investTarget = Math.max(0, (monthlyIncome - monthlyExpenses) * 0.6);
  const actual = accountAllocation();
  const revolutHint = revolut.months.length
    ? `mediana porabe z Revoluta, ${revolut.months.length} ${revolut.months.length === 1 ? "mesec" : revolut.months.length === 2 ? "meseca" : revolut.months.length < 5 ? "meseci" : "mesecev"}`
    : "ni porabe z Revolut računa";
  const rows = [
    ["Revolut mesečni budget", revolut.value, revolutHint],
    ["Fizična gotovina", cashTarget, `trenutno ${money(actual.cash)}`],
    ["Operativno na banki", bankTarget, `trenutno ${money(actual.bank)}`],
    ["Varnostna rezerva", reserveTarget, `trenutno ${money(actual.savings)}`],
    ["Mesečno za investiranje", investTarget, "predlagano na mesec"],
  ];
  return `<div class="allocation-list">${rows.map(([label, target, hint]) => `<div>
    <span>${label}</span>
    <strong>${money(target)}</strong>
    <small>${escapeHtml(hint)}</small>
  </div>`).join("")}</div>
  <p class="analysis-note">Revolut budget je mediana stroškov, plačanih z Revolut računa, v zadnjih do šestih zaključenih mesecih (brez prenosov, investicij, gotovine in enkratnih večjih stroškov). Ostali predlogi uporabljajo zadnje tri zaključene mesece brez regresa in enkratnih večjih stroškov. Varnostna rezerva je ocenjena na tri mesece osnovnih stroškov.</p>`;
}

function accountAllocation() {
  const accounts = state.accounts || [];
  const byKey = (key) => sum(accounts.filter((item) => canonicalAssetKey(item) === key), "balance");
  return {
    bank: byKey("banka"),
    revolut: byKey("revolut"),
    cash: byKey("gotovina"),
    savings: byKey("varcevalni") + byKey(REVOLUT_SAVINGS_KEY),
    investments: sum(investmentAccounts(), "balance") + sum(netWorthBreakdown().investments, "currentValue"),
  };
}

// Categories above a share of monthly spending: fixed orientation shares, overridden by your own targets.
function shareSuggestions(sampleMonths, monthlyExpense, onlyTargets = false) {
  const thresholds = new Map(onlyTargets ? [] : [
    ["restavracije/kava", 0.08],
    ["prosti čas", 0.08],
    ["naročnine", 0.04],
    ["oblačila", 0.05],
    ["spletni nakupi", 0.06],
    ["potovanja", 0.15],
  ]);
  for (const target of state.analysisTargets || []) {
    const share = Number(target.targetShare || 0) / 100;
    if (target.category && share > 0) thresholds.set(target.category, share);
  }
  const categories = new Set(sampleMonths.flatMap(([month, year]) => analyticsRecurringExpenseEntries(month, year).map(([category]) => category)));
  return [...categories]
    .map((category) => {
      const values = sampleMonths.map(([month, year]) => Number(analyticsRecurringExpenseEntries(month, year).find(([name]) => name === category)?.[1] || 0));
      const value = average(values);
      const activeMonths = values.filter((item) => item > 0).length;
      const targetShare = thresholds.get(category);
      if (!targetShare || activeMonths < 2 || value <= monthlyExpense * targetShare) return null;
      return { category, value, saving: value - monthlyExpense * targetShare, share: value / monthlyExpense * 100, activeMonths };
    })
    .filter(Boolean)
    .sort((a, b) => b.saving - a.saving);
}

function shareSuggestionRow(item) {
  return `<div class="recommendation">
    <div><strong>${escapeHtml(item.category)}</strong><span>${NUMBER.format(item.share)} % mesečne porabe · povprečno ${money(item.value)} · prisotno ${item.activeMonths}/3 mesecev</span></div>
    <b>Možen prihranek ${money(item.saving)} / mesec</b>
  </div>`;
}

function spendingRecommendationsHtml() {
  const months = completedActivityMonths(6);
  if (months.length < 3) return `<div class="empty">Priporočila bodo na voljo po treh zaključenih mesecih. Trenutno jih je ${months.length}.</div>`;
  const sampleMonths = months.slice(-3);
  const monthlyExpense = average(sampleMonths.map(([month, year]) => analyticsRecurringExpenseTotal(month, year)));
  if (!monthlyExpense) return `<div class="empty">V izbranem obdobju ni stroškov.</div>`;
  const own = ownBaselineSuggestions(months);
  if (own) {
    const targeted = shareSuggestions(sampleMonths, monthlyExpense, true).filter((item) => !own.some((row) => row.category === item.category));
    if (!own.length && !targeted.length) {
      return `<div class="recommendation-list"><div class="recommendation good"><strong>Poraba je na tvoji običajni ravni</strong><span>Nobena kategorija v zadnjih treh mesecih ni izrazito nad tvojo mediano.</span></div></div>`;
    }
    return `<div class="recommendation-list">${own.map((item) => `<div class="recommendation">
      <div><strong>${escapeHtml(item.category)}</strong><span>zadnji 3 meseci povprečno ${money(item.value)} · običajno ${money(item.baseline)} na mesec</span></div>
      <b>Možen prihranek ${money(item.saving)} / mesec</b>
    </div>`).join("")}${targeted.map(shareSuggestionRow).join("")}</div>
    <p class="analysis-note">Vsaka kategorija se primerja s tvojo običajno porabo: mediano zadnjih ${months.length} zaključenih mesecev. Označena je, ko je povprečje zadnjih treh mesecev vsaj 15 % in 15 € nad njo. Stanovanje, davki in zavarovanja so izločeni.${targeted.length ? " Kategorije z lastnim ciljnim deležem se preverijo tudi po deležu." : ""}</p>`;
  }
  const suggestions = shareSuggestions(sampleMonths, monthlyExpense);
  if (!suggestions.length) {
    return `<div class="recommendation-list"><div class="recommendation good"><strong>Poraba je uravnotežena</strong><span>V pregledanih kategorijah ni izrazitega preseganja orientacijskih deležev.</span></div></div>`;
  }
  return `<div class="recommendation-list">${suggestions.map(shareSuggestionRow).join("")}</div>
  <p class="analysis-note">Metoda primerja povprečje največ zadnjih treh zaključenih mesecev s tvojimi ciljnimi deleži. Kjer lastnega cilja ni, se uporabijo orientacijski privzeti pragovi. Od ${OWN_BASELINE_MIN_MONTHS}. zaključenega meseca naprej se kategorije primerjajo s tvojo običajno porabo.</p>`;
}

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

async function loadRevolutCsv(file) {
  const parsed = await parseTransactionFileFromFile(file);
  const headers = parsed.headers;
  importDraft = {
    fileName: file.name,
    headers,
    rows: parsed.rows,
    account: parsed.suggestedAccount || "Revolut",
    sourceLabel: parsed.sourceLabel || "Revolut CSV",
    mapping: detectRevolutMapping(headers),
    transactions: [],
  };
  rebuildImportDraft();
  active = "imports";
  render();
}

async function parseTransactionFileFromFile(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isCompoundExcel = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (isCompoundExcel || /\.xls$/i.test(file.name || "")) {
    const parsedXls = parseLegacyXls(buffer);
    if (parsedXls.headers.length) return { ...parsedXls, sourceLabel: "Bančni XLS", suggestedAccount: defaultBankImportAccount() };
  }
  const text = new TextDecoder("utf-8").decode(bytes);
  return parseTransactionFile(text);
}

function defaultBankImportAccount() {
  return (state.accounts || []).find((account) => canonicalAssetKey(account) === "banka")?.name || "Banka";
}

function parseTransactionFile(text) {
  const trimmed = String(text || "").replace(/^\uFEFF/, "").trimStart();
  if (trimmed.startsWith("<")) {
    const parsedXml = parseSpreadsheetXml(trimmed);
    if (parsedXml.headers.length) return parsedXml;
  }
  return parseCsv(text);
}

function parseCsv(text) {
  const rows = [];
  let current = [];
  let value = "";
  let quoted = false;
  const normalizedText = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < normalizedText.length; i++) {
    const char = normalizedText[i];
    const next = normalizedText[i + 1];
    if (char === '"' && quoted && next === '"') {
      value += '"';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      current.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") i++;
      current.push(value);
      if (current.some((cell) => cell.trim() !== "")) rows.push(current);
      current = [];
      value = "";
    } else {
      value += char;
    }
  }
  current.push(value);
  if (current.some((cell) => cell.trim() !== "")) rows.push(current);
  const headers = rows.shift()?.map((h) => h.trim()) || [];
  return { headers, rows: rows.map((row) => Object.fromEntries(headers.map((header, index) => [header, (row[index] || "").trim()]))) };
}

function parseSpreadsheetXml(text) {
  const document = new DOMParser().parseFromString(text, "application/xml");
  if (document.querySelector("parsererror")) return { headers: [], rows: [] };
  const xmlRows = [...document.querySelectorAll("Row, ss\\:Row")];
  const tableRows = xmlRows.map((row) => [...row.querySelectorAll("Cell, ss\\:Cell")].map((cell) =>
    (cell.querySelector("Data, ss\\:Data")?.textContent || cell.textContent || "").trim()
  )).filter((row) => row.some((cell) => cell !== ""));
  const headers = tableRows.shift()?.map((header) => header.trim()) || [];
  return { headers, rows: tableRows.map((row) => Object.fromEntries(headers.map((header, index) => [header, (row[index] || "").trim()]))) };
}

function parseLegacyXls(arrayBuffer) {
  const workbook = extractCompoundWorkbookStream(arrayBuffer);
  if (!workbook?.length) return { headers: [], rows: [] };
  const records = biffRecords(workbook);
  const strings = parseBiffSharedStrings(records);
  const cells = new Map();
  for (const record of records) {
    const data = record.data;
    if (data.byteLength < 6) continue;
    const row = data.getUint16(0, true);
    const col = data.getUint16(2, true);
    if (record.type === 0x00fd && data.byteLength >= 10) {
      cells.set(`${row}:${col}`, strings[data.getUint32(6, true)] || "");
    } else if (record.type === 0x0203 && data.byteLength >= 14) {
      cells.set(`${row}:${col}`, data.getFloat64(6, true));
    } else if (record.type === 0x027e && data.byteLength >= 10) {
      cells.set(`${row}:${col}`, decodeBiffRk(data.getUint32(6, true)));
    } else if (record.type === 0x00bd && data.byteLength >= 10) {
      const firstCol = data.getUint16(2, true);
      const lastCol = data.getUint16(data.byteLength - 2, true);
      for (let offset = 4, currentCol = firstCol; currentCol <= lastCol && offset + 6 <= data.byteLength - 2; currentCol++, offset += 6) {
        cells.set(`${row}:${currentCol}`, decodeBiffRk(data.getUint32(offset + 2, true)));
      }
    } else if (record.type === 0x0204 && data.byteLength >= 8) {
      cells.set(`${row}:${col}`, parseBiffInlineString(data, 6));
    }
  }
  return tableFromCellMap(cells);
}

function extractCompoundWorkbookStream(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  if (bytes[0] !== 0xd0 || bytes[1] !== 0xcf || bytes[2] !== 0x11 || bytes[3] !== 0xe0) return null;
  const sectorSize = 1 << view.getUint16(30, true);
  const miniCutoff = view.getUint32(56, true);
  const firstDirSector = view.getInt32(48, true);
  const difat = [];
  for (let offset = 76; offset < 512; offset += 4) {
    const sid = view.getInt32(offset, true);
    if (sid >= 0) difat.push(sid);
  }
  const fat = [];
  for (const sid of difat) {
    const offset = compoundSectorOffset(sid, sectorSize);
    if (offset < 0 || offset + sectorSize > bytes.length) continue;
    for (let pos = offset; pos < offset + sectorSize; pos += 4) fat.push(view.getInt32(pos, true));
  }
  const dirBytes = readCompoundSectorChain(bytes, view, fat, firstDirSector, sectorSize);
  const entries = [];
  for (let offset = 0; offset + 128 <= dirBytes.length; offset += 128) {
    const entry = dirBytes.slice(offset, offset + 128);
    const nameLength = new DataView(entry.buffer, entry.byteOffset, entry.byteLength).getUint16(64, true);
    if (!nameLength) continue;
    const name = new TextDecoder("utf-16le").decode(entry.slice(0, Math.max(0, nameLength - 2))).replace(/\0/g, "");
    const type = entry[66];
    const entryView = new DataView(entry.buffer, entry.byteOffset, entry.byteLength);
    entries.push({
      name,
      type,
      start: entryView.getInt32(116, true),
      size: entryView.getUint32(120, true),
    });
  }
  const workbook = entries.find((entry) => /^(workbook|book)$/i.test(entry.name));
  if (!workbook) return null;
  if (workbook.size < miniCutoff) return null;
  return readCompoundSectorChain(bytes, view, fat, workbook.start, sectorSize).slice(0, workbook.size);
}

function compoundSectorOffset(sectorId, sectorSize) {
  return (sectorId + 1) * sectorSize;
}

function readCompoundSectorChain(bytes, view, fat, firstSector, sectorSize) {
  const chunks = [];
  const seen = new Set();
  let sector = firstSector;
  while (sector >= 0 && sector < fat.length && !seen.has(sector)) {
    seen.add(sector);
    const offset = compoundSectorOffset(sector, sectorSize);
    if (offset < 0 || offset + sectorSize > bytes.length) break;
    chunks.push(bytes.slice(offset, offset + sectorSize));
    sector = fat[sector];
  }
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

function biffRecords(bytes) {
  const records = [];
  for (let offset = 0; offset + 4 <= bytes.length;) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.byteLength - offset);
    const type = view.getUint16(0, true);
    const length = view.getUint16(2, true);
    offset += 4;
    if (offset + length > bytes.length) break;
    records.push({ type, data: new DataView(bytes.buffer, bytes.byteOffset + offset, length) });
    offset += length;
  }
  return records;
}

function parseBiffSharedStrings(records) {
  const result = [];
  const sstIndex = records.findIndex((record) => record.type === 0x00fc);
  if (sstIndex < 0) return result;
  const parts = [records[sstIndex].data];
  for (let index = sstIndex + 1; index < records.length && records[index].type === 0x003c; index++) parts.push(records[index].data);
  const reader = biffContinuationReader(parts, 8);
  const uniqueCount = records[sstIndex].data.byteLength >= 8 ? records[sstIndex].data.getUint32(4, true) : 0;
  for (let i = 0; i < uniqueCount && !reader.done(); i++) {
    const parsed = readBiffString(reader);
    result.push(parsed);
  }
  return result;
}

function biffContinuationReader(parts, startOffset = 0) {
  let part = 0;
  let offset = startOffset;
  function current() {
    return parts[part];
  }
  function nextPart() {
    part += 1;
    offset = 0;
    return part < parts.length;
  }
  return {
    done() {
      return part >= parts.length;
    },
    readByte() {
      while (!this.done() && offset >= current().byteLength) nextPart();
      if (this.done()) return 0;
      return current().getUint8(offset++);
    },
    readUInt16() {
      const lo = this.readByte();
      const hi = this.readByte();
      return lo | (hi << 8);
    },
    readUInt32() {
      return this.readByte() | (this.readByte() << 8) | (this.readByte() << 16) | (this.readByte() << 24);
    },
    continueForString() {
      if (!this.done() && offset >= current().byteLength && nextPart()) return this.readByte();
      return null;
    },
  };
}

function readBiffString(reader) {
  const length = reader.readUInt16();
  let flags = reader.readByte();
  let wide = Boolean(flags & 0x01);
  const richRuns = flags & 0x08 ? reader.readUInt16() : 0;
  const extSize = flags & 0x04 ? reader.readUInt32() : 0;
  const chars = [];
  for (let i = 0; i < length; i++) {
    const continuationFlags = reader.continueForString();
    if (continuationFlags !== null) {
      flags = continuationFlags;
      wide = Boolean(flags & 0x01);
    }
    if (wide) chars.push(reader.readUInt16());
    else chars.push(reader.readByte());
  }
  for (let i = 0; i < richRuns * 4; i++) reader.readByte();
  for (let i = 0; i < extSize; i++) reader.readByte();
  return String.fromCharCode(...chars);
}

function parseBiffInlineString(data, offset) {
  const length = data.getUint16(offset, true);
  const flags = data.getUint8(offset + 2);
  const wide = Boolean(flags & 0x01);
  let position = offset + 3;
  const chars = [];
  for (let i = 0; i < length && position < data.byteLength; i++) {
    if (wide) {
      if (position + 2 > data.byteLength) break;
      chars.push(data.getUint16(position, true));
      position += 2;
    } else {
      chars.push(data.getUint8(position));
      position += 1;
    }
  }
  return String.fromCharCode(...chars);
}

function decodeBiffRk(value) {
  const multiplied = value & 0x01;
  const isInteger = value & 0x02;
  let result;
  if (isInteger) {
    result = value >> 2;
  } else {
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    view.setUint32(0, 0, true);
    view.setUint32(4, value & 0xfffffffc, true);
    result = view.getFloat64(0, true);
  }
  return multiplied ? result / 100 : result;
}

function tableFromCellMap(cells) {
  const rows = [];
  for (const key of cells.keys()) {
    const [row, col] = key.split(":").map(Number);
    if (!rows[row]) rows[row] = [];
    rows[row][col] = cells.get(key);
  }
  const meaningfulRows = rows.filter((row) => row && row.some((cell) => cell !== undefined && String(cell).trim() !== ""));
  const headerIndex = meaningfulRows.findIndex((row) => looksLikeTransactionHeader(row));
  if (headerIndex < 0) return { headers: [], rows: [] };
  const headers = meaningfulRows[headerIndex].map((header, index) => String(header || `stolpec ${index + 1}`).trim());
  const dataRows = meaningfulRows.slice(headerIndex + 1).filter((row) => row.some((cell) => cell !== undefined && String(cell).trim() !== ""));
  return { headers, rows: dataRows.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ""]))) };
}

function looksLikeTransactionHeader(row) {
  const text = normalizeText((row || []).map((cell) => String(cell || "")).join(" "));
  const signals = ["datum", "knjizenja", "knjiženja", "znesek", "breme", "dobro", "namen", "opis", "prejemnik", "placnik", "plačnik", "valuta"];
  return signals.filter((signal) => text.includes(normalizeText(signal))).length >= 3;
}

function detectRevolutMapping(headers) {
  const find = (...needles) => headers.find((header) => {
    const normalized = normalizeText(header);
    return needles.some((needle) => normalized.includes(needle));
  }) || "";
  return {
    date: find("completed", "started", "date", "datum", "knjizenja", "knjiženja", "valute"),
    description: find("description", "opis", "namen", "opis placila", "opis plačila"),
    amount: find("amount", "znesek"),
    debit: find("debit", "breme", "odliv", "v breme"),
    credit: find("credit", "dobro", "priliv", "v dobro"),
    currency: find("currency", "valuta"),
    balance: find("balance", "stanje"),
    type: find("type", "tip", "vrsta"),
    reference: find("merchant", "reference", "counterparty", "prejemnik", "placnik", "plačnik", "naziv"),
    product: find("product", "produkt"),
    fee: find("fee", "provizija"),
    state: find("state", "status"),
  };
}

function rebuildImportDraft() {
  if (!importDraft) return;
  // Stored records that rows removed as duplicates stood for are taken (they stay statement rows).
  const usedManualTransfers = new Set((importDraft.droppedRows || []).map((row) => row.storedId).filter(Boolean));
  const pairedPocketRows = pairPocketRows();
  importDraft.transactions = importDraft.rows.map((row, index) => {
    const descriptionParts = [readMapped(row, "description"), readMapped(row, "reference")]
      .map((part) => String(part || "").trim())
      .filter(Boolean);
    const description = [...new Set(descriptionParts)].join(" · ") || "Bančna transakcija";
    const amount = importRowAmount(row);
    const type = readMapped(row, "type");
    const product = String(readMapped(row, "product") || "").trim();
    const learned = importDraft.transactions?.[index];
    const classification = learned?.manualChanged
      ? { category: learned.category, subcategory: learned.subcategory || "", confidence: "manual", source: "ročno potrjeno" }
      : categorizeTransaction(description, type, amount);
    const tx = {
      index,
      date: normalizeDate(readMapped(row, "date")),
      description,
      amount,
      currency: String(readMapped(row, "currency") || "EUR").trim(),
      balance: parseAmount(readMapped(row, "balance")),
      kind: type || (amount < 0 ? "strošek" : "prihodek"),
      product,
      reference: readMapped(row, "reference"),
      category: classification.category,
      categoryGroup: categoryGroupFor(classification.category),
      subcategory: classification.subcategory || "",
      confidence: classification.confidence,
      ruleSource: classification.source,
      account: isSavingsProduct(product) ? revolutSavingsAccount()?.name || REVOLUT_SAVINGS_NAME : importDraft.account || "Revolut",
      status: "pripravljeno",
      manualChanged: learned?.manualChanged || false,
      rememberRule: learned?.rememberRule || false,
    };
    // Money from/to a person is never an own-account transfer unless the user explicitly says so
    // (also when the category was chosen by hand or by a learned rule).
    const personTransfer = isPersonTransferText(description, type) && tx.category !== "interni transfer";
    if (!tx.date || !Number.isFinite(tx.amount) || tx.amount === 0) tx.status = "nepopolno";
    const rowState = normalizeText(readMapped(row, "state"));
    tx.startedAt = importRowStamp(row);
    tx.importState = rowState.trim();
    if (tx.status !== "nepopolno" && /(revert|declin|fail|cancel)/.test(rowState)) {
      tx.status = "preklicano";
      tx.ruleSource = "preklicana transakcija";
    } else if (tx.status !== "nepopolno" && /(pending|v teku|v obdelavi)/.test(rowState)) {
      // A card hold: the final amount can still change or the hold can be released.
      tx.status = "v teku";
      tx.ruleSource = "rezervacija v teku – uvozi se, ko jo Revolut zaključi";
    }
    if (SKIPPED_IMPORT_STATUSES.includes(tx.status) || personTransfer || tx.category === "obresti") {
      // Classified above; must not be turned into an internal transfer below.
    } else if (!tx.manualChanged && isPocketTransfer(tx)) {
      tx.status = "interni transfer";
      tx.category = "interni transfer";
      tx.categoryGroup = categoryGroupFor("interni transfer");
      tx.subcategory = "Revolut ↔ varčevanje";
      tx.confidence = "high";
      tx.pocket = isSavingsProduct(product) || !pairedPocketRows.has(index) ? "create" : "paired";
      tx.ruleSource = tx.pocket === "paired" ? "par prenosa na varčevanje" : "prenos na varčevanje";
      if (tx.pocket === "create" && (tx.manualTransferId = storedByImportKey(tx, usedManualTransfers) || storedPocketTransfer(tx, usedManualTransfers))) tx.status = "možen dvojnik";
    } else if (tx.status !== "nepopolno" && (tx.manualTransferId = matchingManualTransfer(tx, usedManualTransfers))) {
      tx.status = "možen dvojnik";
      tx.category = "interni transfer";
      tx.subcategory = "že ročno zabeležen prenos";
      tx.confidence = "high";
      tx.ruleSource = "ujemanje z ročnim prenosom";
    } else if (tx.status !== "nepopolno" && hasOppositeImportTransfer(tx, importDraft.rows, index)) {
      tx.status = "interni transfer";
      tx.category = "interni transfer";
      tx.subcategory = "ujemajoč prenos";
      tx.confidence = "high";
      tx.ruleSource = "ujemanje z nasprotno transakcijo";
    } else if (isCashWithdrawalTransfer(tx) && !accountByCanonicalKey("gotovina") && !(tx.manualChanged && tx.category === "interni transfer")) {
      tx.category = "gotovina";
      tx.categoryGroup = categoryGroupFor("gotovina");
      tx.subcategory = "dvig gotovine";
      tx.confidence = "high";
      tx.ruleSource = "dvig gotovine (ni računa Gotovina, zato strošek)";
    } else if (isInternalTransfer(tx)) {
      tx.status = "interni transfer";
      tx.category = "interni transfer";
      tx.subcategory = tx.subcategory && tx.subcategory !== "streaming" ? tx.subcategory : "med računi";
      tx.confidence = "high";
      tx.ruleSource = "prepoznan interni prenos";
    }
    if ((tx.confidence === "low" || tx.category === "za pregled" || tx.subcategory === "za pregled") && tx.status === "pripravljeno") tx.status = "za pregled";
    return tx;
  });
  markImportDuplicates(importDraft.transactions);
  matchImportReimbursements();
}

// Statuses of statement rows that never become a payment in the app.
const SKIPPED_IMPORT_STATUSES = ["nepopolno", "preklicano", "v teku"];

// A statement row's start time as "YYYY-MM-DD HH:MM", the same whether the cell says 2026-11-03 08:00:00,
// 2026-11-03T08:00 or 3.11.2026 8:00, or holds an Excel date number. A card hold, its final payment and
// its reversal share it. Seconds are left out, so payments in the same minute are counted, not matched
// one to one. Dates without a time give "".
function importRowStamp(row) {
  const value = readMapped(row, "date");
  const date = normalizeDate(value);
  if (!date) return "";
  const raw = String(value ?? "").trim();
  let seconds;
  if (/^\d{5}\.\d+$/.test(raw)) {
    seconds = Math.round((Number(raw) % 1) * 86400);
  } else {
    const time = raw.match(/[T\s](\d{1,2}):(\d{2})/);
    if (!time) return "";
    seconds = Number(time[1]) * 3600 + Number(time[2]) * 60;
  }
  return `${date} ${pad(Math.floor(seconds / 3600) % 24)}:${pad(Math.floor((seconds % 3600) / 60))}`;
}

// Two identical payments on one day are two payments. A row is already in the app when an imported
// record has the same key and start time; for records without a start time (older versions, files
// without times) the app must hold more such records than there are identical rows before this one in
// the file (rows dropped from the preview as duplicates still count). The very same statement line
// twice (every column equal) is one. Card holds: a REVERTED row takes out the imported record it
// released; a completed row replaces a hold with the same start time and another amount, or an older
// hold without a start time when that day lies fully inside this statement.
function markImportDuplicates(transactions) {
  const dropped = importDraft.droppedKeyCounts || {};
  const occurrences = new Map();
  const sameLine = new Set();
  const fileStamps = new Map(Object.entries(importDraft.droppedStampCounts || {}));
  const fileStampCount = (id) => fileStamps.get(id) || 0;
  const countIn = (key) => (occurrences.has(key) ? occurrences.get(key) : dropped[key] || 0);
  for (const tx of transactions) {
    tx.keyOccurrence = 0;
    tx.storedDuplicate = "";
    tx.removeStored = null;
    tx.replacesStored = null;
    if (SKIPPED_IMPORT_STATUSES.includes(tx.status) || tx.status === "možen dvojnik") continue;
    const key = transactionKey(tx);
    const row = importDraft.rows[tx.index];
    const rawBalance = String(readMapped(row, "balance") || "").trim();
    const lineKey = JSON.stringify(row);
    if ((rawBalance || tx.startedAt) && sameLine.has(lineKey)) {
      tx.status = "možen dvojnik";
      tx.confidence = "high";
      tx.ruleSource = "ponovljeno v tej datoteki";
      continue;
    }
    sameLine.add(lineKey);
    const stampId = `${key}|${tx.startedAt}`;
    if (tx.startedAt) fileStamps.set(stampId, fileStampCount(stampId) + 1);
    if (tx.startedAt && (storedKeyInfo(key).stamps.get(tx.startedAt) || 0) >= fileStampCount(stampId)) {
      tx.status = "možen dvojnik";
      tx.storedDuplicate = "stamp";
      tx.ruleSource = "že uvoženo";
      continue;
    }
    const occurrence = countIn(key);
    occurrences.set(key, occurrence + 1);
    tx.keyOccurrence = occurrence;
    if (isDuplicateTransaction(tx, occurrence)) {
      tx.status = "možen dvojnik";
      tx.storedDuplicate = "count";
      tx.ruleSource = "že uvoženo";
    }
  }
  const fileKeys = new Set(transactions.filter((tx) => !SKIPPED_IMPORT_STATUSES.includes(tx.status)).map((tx) => transactionKey(tx)));
  const usedRecords = new Set([...transactions.map((tx) => tx.manualTransferId), ...(importDraft?.droppedRows || []).map((row) => row.storedId)].filter(Boolean));
  for (const [tx, match] of storedLookalikes(transactions, fileKeys, usedRecords)) {
    tx.status = "možen dvojnik";
    tx.storedDuplicate = "lookalike";
    tx.lookalikeIds = match.ids;
    tx.ruleSource = match.otherAccount
      ? `že vneseno na računu ${match.account} – preveri, na katerem računu je res`
      : `že uvoženo kot "${match.description}"`;
  }
  const claimedStamps = new Map();
  const stampSurplus = (key, stamp) => {
    const id = `${key}|${stamp}`;
    return (storedKeyInfo(key, { importedOnly: true }).stamps.get(stamp) || 0) - fileStampCount(id) - (claimedStamps.get(id) || 0);
  };
  const claimStamp = (key, stamp) => claimedStamps.set(`${key}|${stamp}`, (claimedStamps.get(`${key}|${stamp}`) || 0) + 1);
  const claimedLegacy = new Map();
  const legacySurplus = (key) => storedKeyInfo(key, { importedOnly: true }).legacy - countIn(key) - (claimedLegacy.get(key) || 0);
  const claimLegacy = (key) => claimedLegacy.set(key, (claimedLegacy.get(key) || 0) + 1);
  for (const tx of transactions) {
    if (tx.status !== "preklicano") continue;
    const key = transactionKey(tx);
    if (tx.startedAt && stampSurplus(key, tx.startedAt) > 0) {
      claimStamp(key, tx.startedAt);
      tx.removeStored = { key, stamp: tx.startedAt };
    } else if (legacySurplus(key) > 0) {
      claimLegacy(key);
      tx.removeStored = { key, stamp: "" };
    } else {
      continue;
    }
    tx.ruleSource = "preklicano – prej uvoženo plačilo bo odstranjeno";
  }
  const inside = statementDaysInside(transactions);
  for (const tx of transactions) {
    if (SKIPPED_IMPORT_STATUSES.includes(tx.status) || tx.status === "možen dvojnik" || tx.pocket || tx.status === "interni transfer") continue;
    const candidates = importedHoldKeys(tx);
    let hold = tx.startedAt
      ? candidates.find((item) => item.stamp === tx.startedAt && stampSurplus(item.key, item.stamp) > 0)
      : null;
    if (hold) {
      claimStamp(hold.key, hold.stamp);
    } else if (inside(tx)) {
      hold = candidates.find((item) => !item.stamp && legacySurplus(item.key) > 0);
      if (hold) claimLegacy(hold.key);
    }
    if (!hold) continue;
    tx.replacesStored = { key: hold.key, stamp: hold.stamp };
    tx.ruleSource = `${tx.ruleSource ? `${tx.ruleSource}; ` : ""}zamenja prej uvoženo rezervacijo ${money(Math.abs(Number(hold.key.split("|")[1])))}`;
  }
}

// True when the row's day is strictly between the first and last day of this statement for its
// account, so every payment of that day is in the file.
function statementDaysInside(transactions) {
  const ranges = new Map();
  for (const tx of transactions) {
    if (!tx.date || tx.status === "nepopolno") continue;
    const account = normalizeText(tx.account || "Revolut");
    const range = ranges.get(account) || { first: tx.date, last: tx.date };
    if (tx.date < range.first) range.first = tx.date;
    if (tx.date > range.last) range.last = tx.date;
    ranges.set(account, range);
  }
  return (tx) => {
    const range = ranges.get(normalizeText(tx.account || "Revolut"));
    return Boolean(range) && tx.date > range.first && tx.date < range.last;
  };
}

// Words of a payment text without punctuation, for comparing texts Revolut changed between exports.
// Place names, generic payment words and numbers (card endings) say nothing about the shop.
const LOOKALIKE_COMMON_WORDS = new Set([
  "ljubljana", "maribor", "celje", "koper", "kranj", "slovenija", "slovenia", "card", "payment", "placilo", "nakup", "transfer",
  "trgovina", "store", "shop", "market", "center", "kavarna", "lekarna", "gostilna", "restavracija", "paypal", "google", "apple", "amazon",
]);

function plainDescription(text) {
  return normalizeText(text).replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function descriptionWords(text) {
  return plainDescription(text).split(" ").filter((word) => word.length >= 4 && !/^\d+$/.test(word) && !LOOKALIKE_COMMON_WORDS.has(word));
}

// 3: same text, or one contains the other; 1.x: x shared words; 0: unrelated.
function descriptionLikeness(a, b) {
  const first = plainDescription(a);
  const second = plainDescription(b);
  if (!first || !second) return 0;
  if (` ${first} `.includes(` ${second} `) || ` ${second} `.includes(` ${first} `)) return 3;
  const words = new Set(descriptionWords(a));
  const shared = new Set(descriptionWords(b).filter((word) => words.has(word))).size;
  return shared ? 1 + Math.min(shared, 9) / 10 : 0;
}

// Stored records that are statement rows under another key (see markImportDuplicates): same day,
// amount, currency and direction, and either the same account with a like text (Revolut renames
// shops between exports), a hand-made transfer to or from this account for a row that reads as a
// transfer, or the same text on another account. The best pairs are taken first; each record once.
function storedLookalikes(transactions, fileKeys, usedRecords) {
  const savingsName = normalizeText(revolutSavingsAccount()?.name || REVOLUT_SAVINGS_NAME);
  const rowsByLedgerId = new Map();
  for (const row of state.transactions || []) {
    for (const id of [row.linkedExpenseId, row.linkedIncomeId].filter(Boolean)) rowsByLedgerId.set(id, [...(rowsByLedgerId.get(id) || []), row.id]);
  }
  const bucket = (date, cents, currency) => `${date}|${cents}|${currency}`;
  const records = new Map();
  const add = (record) => {
    if (record.ids.some((id) => usedRecords.has(id)) || fileKeys.has(record.key)) return;
    const id = bucket(record.item.date, amountCents(record.amount), record.item.currency || "EUR");
    records.set(id, [...(records.get(id) || []), record]);
  };
  for (const item of state.transactions || []) {
    if (item.balanceAdjustment) continue;
    add({
      item, ids: [item.id, item.linkedExpenseId, item.linkedIncomeId].filter(Boolean), sign: Math.sign(Number(item.amount || item.balanceImpact || 0)),
      description: item.originalDescription || item.description, account: item.account || "", amount: item.amount || item.balanceImpact, key: storedTransactionKey(item),
    });
  }
  for (const [list, sign] of [[state.expenses || [], -1], [state.incomes || [], 1]]) {
    for (const item of list) {
      add({
        item, ids: [item.id, ...(rowsByLedgerId.get(item.id) || [])], sign,
        description: item.originalDescription || item.name, account: item.account || item.source || "", amount: item.originalAmount ?? item.amount, key: storedLedgerKey(item),
      });
    }
  }
  const pairs = [];
  transactions.forEach((tx, order) => {
    if (SKIPPED_IMPORT_STATUSES.includes(tx.status) || tx.status === "možen dvojnik" || tx.pocket) return;
    const account = normalizeText(tx.account || "Revolut");
    const sign = Math.sign(Number(tx.amount || 0));
    for (const record of records.get(bucket(tx.date, amountCents(tx.amount), tx.currency || "EUR")) || []) {
      const { item } = record;
      if (item.importStartedAt && tx.startedAt && item.importStartedAt !== tx.startedAt) continue;
      let score = 0;
      let otherAccount = false;
      if (item.transferManaged) {
        const sides = String(record.account).split(/→|->/).map((name) => normalizeText(name.trim()));
        const here = sides.length === 2 && sides[sign > 0 ? 1 : 0] === account && !sides.includes(savingsName);
        if (here && readsAsTransfer(tx)) score = 2;
      } else if (record.sign === sign) {
        if (normalizeText(record.account) === account) score = descriptionLikeness(record.description, tx.description);
        else if (normalizeText(record.description) === normalizeText(tx.description)) {
          score = 0.5;
          otherAccount = true;
        }
      }
      if (score) pairs.push({ tx, record, score, order, otherAccount });
    }
  });
  pairs.sort((a, b) => b.score - a.score || a.order - b.order);
  const matches = new Map();
  for (const { tx, record, otherAccount } of pairs) {
    if (matches.has(tx) || record.ids.some((id) => usedRecords.has(id))) continue;
    record.ids.forEach((id) => usedRecords.add(id));
    matches.set(tx, { description: record.description, account: record.account, otherAccount, ids: record.ids });
  }
  return matches;
}

// Imported payments on the same day with the same text, account and currency but another amount,
// as { key, stamp } (stamp "" for records without a start time).
function importedHoldKeys(tx) {
  const sameText = (item) => item.date === tx.date && normalizeText(item.description) === normalizeText(tx.description)
    && (item.currency || "EUR") === (tx.currency || "EUR") && normalizeText(item.account || "Revolut") === normalizeText(tx.account || "Revolut")
    && Math.abs(Number(item.amount)).toFixed(2) !== Math.abs(Number(tx.amount)).toFixed(2)
    && Math.sign(Number(item.amount)) === Math.sign(Number(tx.amount));
  const rows = (state.transactions || [])
    .filter((item) => isImportedPaymentRow(item))
    .map((item) => ({ date: item.date, description: item.originalDescription || item.description, amount: item.amount, currency: item.currency, account: item.account, stamp: item.importStartedAt || "" }));
  const ledger = [...(state.expenses || []).map((item) => ({ item, sign: -1 })), ...(state.incomes || []).map((item) => ({ item, sign: 1 }))]
    .filter(({ item }) => item.importSource)
    .map(({ item, sign }) => ({ date: item.date, description: item.originalDescription || item.name, amount: item.originalAmount ?? sign * Math.abs(Number(item.amount)), currency: item.currency, account: item.account || item.source, stamp: item.importStartedAt || "" }));
  const seen = new Set();
  return [...rows, ...ledger].filter(sameText).map((item) => ({ key: transactionKey(item), stamp: item.stamp }))
    .filter((item) => {
      const id = `${item.key}|${item.stamp}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
}

// Shows in the import preview which bill a payback most likely covers (also bills in the same file).
// The payback itself is linked in the dialog that opens after the import.
const REIMBURSEMENT_AUTO_CONFIRM_SCORE = 45;

function matchImportReimbursements() {
  const draftExpenses = importDraft.transactions
    .filter((tx) => tx.amount < 0 && tx.status === "pripravljeno" && !REIMBURSEMENT_IGNORED_EXPENSE_CATEGORIES.has(tx.category))
    .map((tx) => ({ id: `draft:${tx.index}`, date: tx.date, name: tx.description, amount: Math.abs(tx.amount), category: tx.category }));
  for (const tx of importDraft.transactions) {
    if (tx.manualChanged || tx.amount <= 0 || tx.category !== REIMBURSEMENT_CATEGORY || tx.status !== "za pregled") continue;
    const best = reimbursementCandidates({ date: tx.date, amount: tx.amount, name: tx.description, category: REIMBURSEMENT_CATEGORY }, 1, draftExpenses)[0];
    const label = best ? `${best.expense.name || "strošek"} (${best.expense.date})` : "";
    tx.ruleSource = best && best.score >= REIMBURSEMENT_AUTO_CONFIRM_SCORE
      ? `vračilo za: ${label}`
      : best && best.score >= 20 ? `morda vračilo za: ${label}` : "nakazilo osebe - ujemajočega računa ni";
  }
}

function readMapped(row, key) {
  return row[importDraft.mapping[key]] || "";
}

// Revolut's Balance column is "previous + Amount - Fee", so the fee belongs to the transaction.
function importRowAmount(row) {
  const rawAmount = readMapped(row, "amount");
  const amount = rawAmount !== "" && rawAmount !== null && rawAmount !== undefined
    ? parseAmount(rawAmount)
    : parseAmount(readMapped(row, "credit")) - Math.abs(parseAmount(readMapped(row, "debit")));
  return amount - Math.abs(parseAmount(readMapped(row, "fee")));
}

// Current-side savings transfers that have their savings-side row: same amount, opposite sign, within
// 2 days, each savings row used once, the closest pairs in time first (so a Current row without its
// savings row never takes another transfer's row). Savings rows removed from the preview as
// duplicates still count (their transfer is already in the app). Returns the paired row indexes.
function pairPocketRows() {
  const minutes = (stamp, date) => {
    const time = Date.parse(`${stamp ? stamp.replace(" ", "T") : `${date}T12:00`}:00Z`);
    return Number.isFinite(time) ? time / 60000 : 0;
  };
  const rowInfo = (row, index) => {
    if (!normalizeText(readMapped(row, "type")).includes("transfer")) return null;
    if (/(revert|declin|fail|cancel)/.test(normalizeText(readMapped(row, "state")))) return null;
    const amount = importRowAmount(row);
    const date = normalizeDate(readMapped(row, "date"));
    if (!date || !Number.isFinite(amount) || amount === 0) return null;
    return { index, amount, date, at: minutes(importRowStamp(row), date), savings: isSavingsProduct(readMapped(row, "product")) };
  };
  const rows = (importDraft.rows || []).map(rowInfo).filter(Boolean);
  const currents = rows.filter((row) => {
    if (row.savings || importDraft.transactions?.[row.index]?.manualChanged) return false;
    const source = importDraft.rows[row.index];
    const text = normalizeText(`${readMapped(source, "description") || ""} ${readMapped(source, "reference") || ""}`);
    return /(savings|vault|pocket|varcevanj)/.test(text);
  });
  const savingsRows = [
    ...rows.filter((row) => row.savings).map((row) => ({ id: `r${row.index}`, ...row })),
    ...(importDraft.droppedRows || []).map((row, index) => (row.savingsTransfer
      ? { id: `d${index}`, amount: row.amount, date: row.date, at: minutes(row.startedAt, row.date) } : null)).filter(Boolean),
  ];
  const pairs = [];
  for (const current of currents) {
    for (const saving of savingsRows) {
      if (Math.sign(saving.amount) === Math.sign(current.amount) || amountCents(saving.amount) !== amountCents(current.amount)) continue;
      if (daysBetweenDates(saving.date, current.date) > 2) continue;
      pairs.push({ current: current.index, saving: saving.id, gap: Math.abs(saving.at - current.at) });
    }
  }
  pairs.sort((a, b) => a.gap - b.gap || a.current - b.current);
  const paired = new Set();
  const usedSavings = new Set();
  for (const pair of pairs) {
    if (paired.has(pair.current) || usedSavings.has(pair.saving)) continue;
    paired.add(pair.current);
    usedSavings.add(pair.saving);
  }
  return paired;
}

// A stored record with this row's import key, used once (two same-day transfers share a key).
function storedByImportKey(tx, used) {
  const key = transactionKey(tx);
  const match = (state.transactions || []).find((item) => item.importKey === key && !used.has(item.id));
  if (!match) return "";
  used.add(match.id);
  return match.id;
}

// A stored transfer between Revolut and its savings account on the same day: this row is one of its
// sides (e.g. the other side was removed from the preview as a duplicate).

function storedPocketTransfer(tx, used) {
  const cents = amountCents(tx.amount);
  const savings = normalizeText(revolutSavingsAccount()?.name || REVOLUT_SAVINGS_NAME);
  const match = (state.transactions || []).find((item) =>
    item.transferManaged
    && !used.has(item.id)
    && item.date === tx.date
    && amountCents(item.amount || item.balanceImpact) === cents
    && String(item.account || "").split(/→|->/).map((name) => normalizeText(name.trim())).includes(savings)
    && transferAccountDirectionMatches(tx, item));
  if (!match) return "";
  used.add(match.id);
  return match.id;
}

// "Revolut varčevanje" must never fall back to the main Revolut account through name matching.
function statementAccount(reference) {
  const savings = revolutSavingsAccount();
  if (normalizeText(reference) === normalizeText(savings?.name || REVOLUT_SAVINGS_NAME)) return savings;
  return findExpenseAccount(reference);
}

function isRevolutAccountReference(reference) {
  if (normalizeText(reference) === normalizeText(revolutSavingsAccount()?.name || REVOLUT_SAVINGS_NAME)) return true;
  const account = findExpenseAccount(reference);
  return Boolean(account && ["revolut", REVOLUT_SAVINGS_KEY].includes(canonicalAssetKey(account)));
}

// Closing balance per Revolut account. Revolut lists each account's rows in completion order, so the
// last row in the file carries the closing Balance (row dates are start dates and can be out of order).
function statementBalances({ includeOtherAccounts = false } = {}) {
  if (!importDraft?.mapping?.balance) return [];
  // Taken before duplicates were dropped from the preview: the last row may have been one of them.
  if (importDraft.closingBalances) return importDraft.closingBalances[includeOtherAccounts ? "all" : "own"];
  const transactions = importDraft.transactions || [];
  const byAccount = new Map();
  importDraft.rows.forEach((row, index) => {
    const rawBalance = String(readMapped(row, "balance") || "").trim();
    const tx = transactions[index];
    if (!rawBalance || !tx?.date || SKIPPED_IMPORT_STATUSES.includes(tx.status)) return;
    if (normalizeText(tx.currency || "EUR") !== "eur" || (!includeOtherAccounts && !isRevolutAccountReference(tx.account))) return;
    if (!byAccount.has(tx.account)) byAccount.set(tx.account, []);
    byAccount.get(tx.account).push({ index, date: tx.date, balance: parseAmount(rawBalance) });
  });
  return [...byAccount].map(([account, rows]) => {
    const newestFirst = rows.length > 1 && rows[0].date > rows[rows.length - 1].date;
    const closing = newestFirst ? rows[0] : rows[rows.length - 1];
    const date = rows.reduce((latest, row) => (row.date > latest ? row.date : latest), rows[0].date);
    return { account, date, balance: closing.balance };
  });
}

// Review transactions are stored without touching balances; they will move the balance once confirmed.
function pendingReviewAmount(accountName, upToDate) {
  return (state.transactions || [])
    .filter((tx) =>
      tx.status === "za pregled"
      && !tx.linkedExpenseId
      && !tx.linkedIncomeId
      && normalizeText(tx.account) === normalizeText(accountName)
      && tx.date <= upToDate
    )
    .reduce((total, tx) => total + Number(tx.amount || 0), 0);
}

function normalizeText(value) {
  return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function parseAmount(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const cleaned = String(value || "").replace(/\s/g, "").replace("€", "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : 0;
}

function normalizeDate(value) {
  if (!value) return "";
  if (typeof value === "number" && Number.isFinite(value)) return excelSerialDate(value);
  const raw = String(value).trim();
  if (/^\d{5}(\.\d+)?$/.test(raw)) return excelSerialDate(Number(raw));
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const slMatch = raw.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (slMatch) return `${slMatch[3]}-${pad(slMatch[2])}-${pad(slMatch[1])}`;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function excelSerialDate(value) {
  const serial = Number(value);
  if (!Number.isFinite(serial) || serial < 1) return "";
  const utc = Date.UTC(1899, 11, 30) + Math.round(serial * 86400000);
  return new Date(utc).toISOString().slice(0, 10);
}

function categorizeTransaction(description, type, amount) {
  const text = normalizeText(`${description} ${type}`);
  const userRule = findUserCategoryRule(text, amount);
  if (userRule) {
    return { category: userRule.category, subcategory: userRule.subcategory || "", confidence: "high", source: `naučeno: ${userRule.keyword}` };
  }
  if (amount > 0 && isInterestText(description)) {
    return { category: "obresti", subcategory: "obresti", confidence: "high", source: "obresti" };
  }
  if (isPersonTransferText(description, type)) {
    return amount > 0
      ? { category: isCategoryHidden(REIMBURSEMENT_CATEGORY) ? "prihodki" : REIMBURSEMENT_CATEGORY, subcategory: "nakazilo osebe", confidence: "low", source: "nakazilo osebe" }
      : { category: "za pregled", subcategory: "nakazilo osebi", confidence: "low", source: "nakazilo osebi" };
  }
  const transferRule = matchRule(text, [
    rule("interni transfer", "banka -> Revolut", "high", "apple pay top-up", "apple pay topup", "apple pay deposit", "deposit by", "revolut top-up", "revolut topup", "card top-up", "card topup"),
    rule("interni transfer", "med računi", "low", "revolut transfer", "top-up", "top up", "topup", "bank transfer", "transfer", "nakazilo", "sepa", "to own account", "from own account", "savings", "varčevalni račun"),
    rule("gotovina", "dvig gotovine", "high", "atm", "bankomat", "cash withdrawal", "dvig gotovine", "withdrawal"),
  ]);
  if (transferRule) return transferRule;
  const incomeRule = amount > 0 ? matchRule(text, [
    rule("povračilo stroškov", "zavarovalnina", "high", "škoda", "skoda", "odškodnina", "odskodnina", "claim payout"),
    rule("plača", "plača", "high", "plača", "salary", "izplačilo plače", "osebni dohodek", "nakazilo delodajalca"),
    rule("študentsko delo", "študentsko delo", "high", "študentski servis", "e-študentski servis", "mjob", "študentsko delo"),
    rule("povračilo stroškov", "povračilo", "high", "povračilo", "refund", "cashback", "vračilo", "reimbursement"),
    rule("dividende", "dividende", "high", "dividend", "dividenda"),
    rule("obresti", "obresti", "high", "obresti", "interest"),
    rule("prihodki", "drugo", "low", "payment", "nakazilo"),
  ]) : null;
  if (incomeRule) return incomeRule;
  const systemRules = [
    rule("investicije", "broker", "medium", "ibkr", "interactive brokers", "trading 212", "trade republic", "revolut trading", "broker", "investment"),
    rule("investicije", "crypto", "medium", "binance", "coinbase", "kraken", "crypto"),
    rule("investicije", "ETF", "medium", "etf", "vwce", "stock", "delnice", "dividend", "dividende"),
    rule("davki", "dohodnina", "high", "furs", "finančna uprava", "dohodnina", "davek", "davki", "edavki", "durs"),
    rule("davki", "kapitalski dobički", "high", "kapitalski dobiček"),
    rule("davki", "prispevki", "high", "prispevki"),
    rule("davki", "globe", "high", "globa", "kazen"),
    rule("davki", "upravne takse", "high", "upravna taksa"),
    rule("gorivo", "bencinski servis", "high", "petrol", "omv", "shell", "mol", "ina", "eni", "agip", "tifon", "q max", "bs", "bencinski servis", "gas station", "service station", "fuel", "diesel", "petrol station"),
    rule("hrana", "živila", "high", "spar", "interspar", "mercator", "lidl", "hofer", "plodine", "konzum", "kaufland", "eurospin", "tuš", "tus", "e.leclerc", "leclerc", "jager", "fama", "mlinotest", "pekarna", "bakery", "market", "supermarket", "grocery", "živila", "zivila", "mesnica", "ribarnica"),
    rule("študij", "šolnina in fakulteta", "high", "fakulteta", "fakultet", "univerza", "university", "faculty", "šolnina", "solnina", "tuition", "vpisnina", "kotizacija", "študij", "studij"),
    rule("študij", "gradivo in tečaji", "high", "učbenik", "ucbenik", "skripta", "skripte", "coursera", "udemy", "edx"),
    rule("kozmetika", "drogerija", "high", "drogerie", "drogerija", "muller", "douglas", "sephora", "notino", "lush", "rossmann", "parfumerija", "parfumeri", "cosmetics", "kozmetika", "kozmeticn"),
    rule("kozmetika", "storitve", "high", "frizer", "frizerski", "barber", "manikura", "pedikura", "beauty salon", "kozmeticni salon"),
    rule("restavracije/kava", "gostinstvo", "high", "mcdonald", "burger king", "kfc", "subway", "wolt", "glovo", "ehrana", "bolt food", "restaurant", "restavracija", "gostilna", "pizzeria", "pizzerija", "kebab", "sushi", "grill", "fast food", "slaščičarna", "okrepčevalnica"),
    rule("restavracije/kava", "gostinstvo", "medium", "bar", "cafe", "café", "coffee", "kavarna", "bistro", "pub"),
    rule("stanovanje", "najemnina", "high", "najemnina", "rent"),
    rule("stanovanje", "stroški", "high", "upravnik", "spl", "domplan", "komunala", "snaga", "voka"),
    rule("stanovanje", "elektrika", "high", "elektro", "ece", "gen-i", "petrol elektrika", "energetika"),
    rule("stanovanje", "voda", "high", "vodovod", "kanalizacija"),
    rule("stanovanje", "internet", "medium", "internet", "telemach", "telekom", "t-2", "a1"),
    rule("stanovanje", "oprema doma", "medium", "ikea", "jysk", "harvey norman", "lesnina", "home", "furniture", "pohištvo"),
    rule("stanovanje", "vzdrževanje", "medium", "merkur", "bauhaus", "obi"),
    rule("avto", "servis", "medium", "avtoservis", "servis", "vulkanizer", "gume", "pnevmatike", "tyre", "tires", "mehanik", "avtodeli", "autodoc", "bartog", "gmt", "euroton", "motoroil", "olje", "filter", "battery", "akumulator"),
    rule("avto", "parkiranje", "high", "parking", "parkirišče", "easypark", "parkme", "urbana", "parkomat", "garage"),
    rule("avto", "cestnina", "high", "dars", "vinjeta", "toll", "cestnina"),
    rule("avto", "pranje", "high", "avtopralnica", "car wash", "pranje vozila"),
    rule("zavarovanja", "zavarovanje", "high", "triglav", "generali", "sava", "vzajemna", "adriatic slovenica", "grawe", "allianz", "wiener", "zavarovalnica", "insurance", "premija"),
    rule("naročnine", "telefon", "high", "telekom", "a1", "telemach", "t-2", "bob", "hot", "mobilna naročnina", "phone bill"),
    rule("naročnine", "streaming", "high", "netflix", "spotify", "youtube", "disney", "hbo", "max", "amazon prime", "apple", "icloud", "google", "chatgpt", "openai"),
    rule("naročnine", "software", "high", "microsoft", "adobe", "canva", "notion", "dropbox", "google workspace", "github", "cursor", "figma", "clickup"),
    rule("šport", "golf", "high", "golf", "cubo", "arboretum golf"),
    rule("šport", "tenis", "high", "tenis", "tennis"),
    rule("šport", "fitnes", "high", "fitnes", "fitness", "gym", "vadba"),
    rule("šport", "oprema", "medium", "šport", "sport", "decathlon", "hervis", "intersport", "extreme vital", "elan", "ski", "smučanje", "smuči", "karta", "članarina", "klub"),
    rule("zdravje", "lekarna", "high", "lekarna", "pharmacy", "apoteka"),
    rule("zdravje", "zdravnik", "high", "zdravnik", "ambulanta", "zdravstveni dom", "specialist", "medical", "clinic"),
    rule("zdravje", "zobozdravnik", "high", "zobozdravnik", "dentist", "dental"),
    rule("zdravje", "pregledi", "medium", "optika", "okulist"),
    rule("oblačila", "oblačila", "high", "zara", "h&m", "reserved", "about you", "zalando", "bestsecret", "peek & cloppenburg", "primark", "mango", "bershka", "pull&bear", "stradivarius", "clothing", "fashion"),
    rule("oblačila", "obutev", "high", "mass", "humanic", "deichmann", "nike", "adidas", "foot locker", "shoes", "obutev"),
    rule("potovanja", "nastanitev", "high", "booking", "airbnb", "hotel", "hostel", "apartment", "apartma"),
    rule("potovanja", "letalske karte", "high", "ryanair", "wizz air", "easyjet", "lufthansa", "turkish airlines", "austrian"),
    rule("potovanja", "prevoz", "medium", "flixbus", "goopti", "uber", "bolt", "taxi", "airport", "letališče"),
    rule("potovanja", "agencija", "medium", "collegium", "kompas", "turistična agencija", "travel"),
    rule("orodje/oprema", "orodje", "medium", "hilti", "makita", "dewalt", "bosch", "milwaukee", "metabo", "unior", "stihl", "husqvarna", "tool", "tools", "orodje", "vijaki", "svedri", "brusilka", "bormašina", "vrtalnik"),
    rule("orodje/oprema", "gradbeni material", "medium", "topdom", "m tehnika", "gradbeni material", "beton", "cement", "siporeks", "ytong"),
    rule("orodje/oprema", "zaščitna oprema", "medium", "zaščitna oprema", "rokavice"),
    rule("spletni nakupi", "za pregled", "medium", "amazon", "aliexpress", "ebay", "temu", "shein", "mimovrste", "big bang", "shoppster", "mall", "online purchase", "web shop", "spletna trgovina"),
    rule("bančni stroški", "provizija", "high", "fee", "commission", "provizija", "exchange fee", "card fee", "revolut fee", "bank charge"),
    rule("bančni stroški", "menjava valute", "high", "currency exchange"),
    rule("bančni stroški", "naročnina", "medium", "subscription fee"),
    rule("darila", "darila drugim", "medium", "darilo", "gift", "cvetličarna", "flowers", "birthday", "rojstni dan", "bon", "voucher"),
    rule("prosti čas", "kino", "high", "kino", "cinema", "cineplexx", "kolosej"),
    rule("prosti čas", "dogodki", "medium", "eventim", "mojekarte", "koncert", "festival"),
    rule("prosti čas", "igre", "medium", "steam", "playstation", "xbox", "nintendo", "game", "gaming"),
    rule("prosti čas", "zabava", "low", "klub", "party", "bowling", "escape room"),
  ];
  const matched = matchRule(text, systemRules);
  if (matched) return { category: matched.category, subcategory: matched.subcategory || "", confidence: matched.confidence, source: matched.source };
  const similar = findSimilarCategorizedTransaction(description, amount);
  if (similar) return similar;
  if (/(card payment|pos|payment|unknown|neznan)/.test(text) || normalizeText(description).length < 6) {
    return { category: "za pregled", subcategory: "", confidence: "low", source: "premalo informacij" };
  }
  return { category: "za pregled", subcategory: "", confidence: "low", source: "ni pravila" };
}

function rule(category, subcategory, confidence, ...keywords) {
  return { category, subcategory, confidence, keywords, source: "sistemsko pravilo" };
}

// Short keywords like "ina", "bar" or "mol" must match a whole word, otherwise "Marina" would be fuel.
function textHasKeyword(normalizedText, keyword) {
  const needle = normalizeText(keyword);
  if (needle.length > 3) return normalizedText.includes(needle);
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(normalizedText);
}

function matchRule(text, rules) {
  const normalized = normalizeText(text);
  const hidden = hiddenCategorySet();
  const matched = rules.find((item) => !hidden.has(item.category) && item.keywords.some((keyword) => textHasKeyword(normalized, keyword)));
  return matched ? { category: matched.category, subcategory: matched.subcategory, confidence: matched.confidence, source: matched.source } : null;
}

function findSimilarCategorizedTransaction(description, amount) {
  const token = suggestRuleKeyword(description);
  if (!token || token.length < 4) return null;
  const sourceItems = amount < 0 ? state.expenses : state.incomes;
  const found = sourceItems.find((item) => normalizeText(item.originalDescription || item.name || "").includes(normalizeText(token)) && item.category && item.category !== "za pregled");
  if (!found) return null;
  return { category: found.category, subcategory: found.subcategory || "", confidence: "medium", source: `podobno prejšnji: ${token}` };
}

function findUserCategoryRule(text, amount) {
  const direction = amount < 0 ? "stroški" : "prihodki";
  return (state.categoryRules || []).find((rule) => {
    const applies = !rule.appliesTo || rule.appliesTo === "oboje" || rule.appliesTo === direction;
    return applies && rule.keyword && !ruleIsIgnored(rule) && textHasWord(text, rule.keyword);
  });
}

function isInternalTransfer(tx) {
  const text = normalizeText(`${tx.description} ${tx.reference}`);
  return tx.category === "interni transfer" || tx.category === "gotovina" || isBankToRevolutTransfer(tx) || isTransferLikeText(text);
}

function isWithSaveTransfer(tx) {
  return normalizeText(`${tx.description} ${tx.reference} ${tx.kind}`).includes("withsave");
}

function importedSavingsTransfer(tx, sourceLabel, importId) {
  if (!isWithSaveTransfer(tx) || Number(tx.amount || 0) >= 0) return null;
  const fromAccount = findExpenseAccount(tx.account) || (state.accounts || []).find((account) => canonicalAssetKey(account) === "banka");
  const toAccount = roundUpSavingsAccount();
  const amount = Math.abs(Number(tx.amount || 0));
  if (!fromAccount || !toAccount || fromAccount.id === toAccount.id || amount <= 0) return null;
  const transfer = {
    id: crypto.randomUUID(),
    date: tx.date,
    description: tx.description || `withSAVE: ${fromAccount.name} → ${toAccount.name}`,
    amount,
    currency: tx.currency || "EUR",
    category: "interni transfer",
    subcategory: "withSAVE",
    account: `${fromAccount.name} → ${toAccount.name}`,
    type: "interni transfer",
    status: "interni transfer",
    source: sourceLabel,
    confidence: "high",
    importId,
    fileName: importDraft.fileName,
    originalDescription: tx.description,
    note: "Samodejni prenos z bančnega računa na varčevalni račun.",
    fromAccountId: fromAccount.id,
    toAccountId: toAccount.id,
    balanceImpact: amount,
    transferManaged: true,
    linkedIncomeId: "",
    linkedExpenseId: "",
  };
  state.accounts = (state.accounts || []).map((account) => {
    if (account.id === fromAccount.id) return { ...account, balance: Number(account.balance || 0) - amount };
    if (account.id === toAccount.id) return { ...account, balance: Number(account.balance || 0) + amount };
    return account;
  });
  return transfer;
}

const REVOLUT_SAVINGS_KEY = "revolut_varcevanje";
const REVOLUT_SAVINGS_NAME = "Revolut varčevanje";

// Revolut exports savings ("Deposit", vaults, pockets) in the same CSV as the main account ("Current").
function isSavingsProduct(product) {
  return /(deposit|savings|vault|pocket|varcevanj)/.test(normalizeText(product));
}

function revolutSavingsAccount() {
  return (state.accounts || []).find((account) => account.setupKey === REVOLUT_SAVINGS_KEY) || null;
}

function isPocketTransfer(tx) {
  if (!normalizeText(tx.kind).includes("transfer")) return false;
  return isSavingsProduct(tx.product) || /(savings|vault|pocket|varcevanj)/.test(normalizeText(tx.description));
}

function isInterestText(text) {
  return /(interest paid|net interest|obresti)/.test(normalizeText(text));
}

// "Transfer from MIHA KERN" / "To Miha Kern" are payments from or to other people, not own-account moves.
function isPersonTransferText(description, type) {
  const text = normalizeText(description);
  const kind = normalizeText(type);
  const personPattern = /^transfer from /.test(text) || (/^to /.test(text) && kind.includes("transfer"));
  if (!personPattern) return false;
  return !/(own account|lastni racun|savings|vault|pocket|top-?up|revolut|between accounts|to self|from self|varcevaln|eur current)/.test(text);
}

function isBankToRevolutTransfer(tx) {
  const text = normalizeText(`${tx.description} ${tx.reference} ${tx.kind}`);
  const accountText = normalizeText(tx.account || "");
  const revolutSide = text.includes("revolut") || accountText.includes("revolut");
  const topUp = /(apple pay top-?up|apple pay deposit|deposit by|revolut top-?up|card top-?up|top-?up|topup)/.test(text);
  const bankTransfer = /(sepa|nakazilo|transfer|prenos|placilni nalog|bank transfer)/.test(text);
  return revolutSide && (topUp || bankTransfer);
}

function importedManagedTransfer(tx, sourceLabel, importId, fromAccount, toAccount, subcategory, note) {
  const amount = Math.abs(Number(tx.amount || 0));
  if (!fromAccount || !toAccount || fromAccount.id === toAccount.id || amount <= 0) return null;
  const transfer = {
    id: crypto.randomUUID(),
    date: tx.date,
    description: tx.description || `Prenos: ${fromAccount.name} -> ${toAccount.name}`,
    amount,
    currency: tx.currency || "EUR",
    category: "interni transfer",
    subcategory,
    account: `${fromAccount.name} -> ${toAccount.name}`,
    type: "interni transfer",
    status: "interni transfer",
    source: sourceLabel,
    confidence: "high",
    importId,
    fileName: importDraft.fileName,
    originalDescription: tx.description,
    note,
    fromAccountId: fromAccount.id,
    toAccountId: toAccount.id,
    balanceImpact: amount,
    transferManaged: true,
    linkedIncomeId: "",
    linkedExpenseId: "",
  };
  state.accounts = (state.accounts || []).map((account) => {
    if (account.id === fromAccount.id) return { ...account, balance: Number(account.balance || 0) - amount };
    if (account.id === toAccount.id) return { ...account, balance: Number(account.balance || 0) + amount };
    return account;
  });
  return transfer;
}

function importedRevolutTransfer(tx, sourceLabel, importId) {
  if (!isBankToRevolutTransfer(tx)) return null;
  const currentAccount = findExpenseAccount(tx.account);
  const bankAccount = accountByCanonicalKey("banka");
  const revolutAccount = accountByCanonicalKey("revolut");
  const onRevolut = currentAccount ? canonicalAssetKey(currentAccount) === "revolut" : true;
  const revolutSide = onRevolut ? currentAccount || revolutAccount : revolutAccount;
  const otherSide = onRevolut ? bankAccount : currentAccount;
  const incoming = Number(tx.amount || 0) > 0;
  // Money in on Revolut came from the bank; money out of Revolut went to the bank (and the other way round on a bank statement).
  const fromAccount = onRevolut === incoming ? otherSide : revolutSide;
  const toAccount = onRevolut === incoming ? revolutSide : otherSide;
  const toRevolut = toAccount?.id === revolutSide?.id;
  return importedManagedTransfer(tx, sourceLabel, importId, fromAccount, toAccount,
    toRevolut ? "banka -> Revolut" : "Revolut -> banka",
    toRevolut ? "Samodejno prepoznan prenos z bancnega racuna na Revolut." : "Samodejno prepoznan prenos z Revoluta na bancni racun.");
}

function isCashWithdrawalTransfer(tx) {
  const text = normalizeText(`${tx.description} ${tx.reference} ${tx.kind} ${tx.category} ${tx.subcategory}`);
  return Number(tx.amount || 0) < 0
    && (tx.category === "gotovina" || /(atm|bankomat|cash withdrawal|dvig gotovine|withdrawal|gotovina)/.test(text));
}

function importedCashWithdrawalTransfer(tx, sourceLabel, importId) {
  if (!isCashWithdrawalTransfer(tx)) return null;
  const fromAccount = findExpenseAccount(tx.account) || accountByCanonicalKey("banka");
  const toAccount = accountByCanonicalKey("gotovina");
  return importedManagedTransfer(tx, sourceLabel, importId, fromAccount, toAccount, "dvig gotovine", "Samodejno prepoznan dvig gotovine.");
}

function isTransferLikeText(text) {
  return /(apple pay top-?up|revolut top-?up|card top-?up|top-up|top up|topup|own account|lastni racun|lastni račun|to self|from self|between accounts|savings vault|withsave|bank transfer|sepa|nakazilo|transfer|prenos)/.test(normalizeText(text));
}

function amountCents(value) {
  return Math.round(Math.abs(Number(value || 0)) * 100);
}

function daysBetweenDates(a, b) {
  const first = new Date(a || "").getTime();
  const second = new Date(b || "").getTime();
  if (!Number.isFinite(first) || !Number.isFinite(second)) return Infinity;
  return Math.abs(first - second) / 86400000;
}

function accountLooksLikeRevolut(account) {
  return canonicalAssetKey(account) === "revolut" || normalizeText(account?.name || account || "").includes("revolut");
}

function accountMatchesReference(account, reference) {
  const normalized = normalizeText(reference);
  if (!account || !normalized) return false;
  const accountKey = canonicalAssetKey(account);
  return normalizeText(account.name) === normalized
    || normalizeText(account.type) === normalized
    || accountKeyFromReference(reference) === accountKey
    || normalized.includes(normalizeText(account.name));
}

// Money in must land on the transfer's target account, money out must leave its source account:
// a Revolut card payment of 88 is not the bank -> Revolut top-up of 88 on the same day.
function transferSideAccount(transfer, side) {
  const names = String(transfer.account || "").split(/→|->/).map((part) => part.trim());
  const name = names.length === 2 ? (side === "from" ? names[0] : names[1]) : "";
  const byId = (state.accounts || []).find((account) => account.id === transfer[`${side}AccountId`]);
  if (byId && (!name || normalizeText(byId.name) === normalizeText(name))) return byId;
  return (name && findExpenseAccount(name)) || byId || null;
}

function transferAccountDirectionMatches(tx, transfer) {
  const fromAccount = transferSideAccount(transfer, "from");
  const toAccount = transferSideAccount(transfer, "to");
  const side = Number(tx.amount || 0) > 0 ? toAccount : Number(tx.amount || 0) < 0 ? fromAccount : null;
  if (!side) return false;
  return accountMatchesReference(side, tx.account) || (accountLooksLikeRevolut(side) && accountLooksLikeRevolut(tx.account));
}

// A card payment or money to/from a person is never one of the user's own transfers.
function canBeOwnTransfer(tx) {
  return !/card payment/.test(normalizeText(tx.kind)) && !isPersonTransferText(tx.description, tx.kind);
}

// A statement row that reads as a transfer: top-up, own account, cash withdrawal.
function readsAsTransfer(tx) {
  const text = normalizeText(`${tx.description} ${tx.reference || ""} ${tx.kind || ""}`);
  return (isTransferLikeText(text) || isBankToRevolutTransfer(tx) || isCashWithdrawalTransfer(tx) || text.includes("revolut")) && canBeOwnTransfer(tx);
}

// The id of a stored hand-made transfer that is this row (the closest in date); each transfer is one row.
function matchingManualTransfer(tx, used) {
  const cents = amountCents(tx.amount);
  if (!cents || !tx.date || !canBeOwnTransfer(tx)) return "";
  const match = (state.transactions || [])
    .filter((item) =>
      item.transferManaged
      && item.status === "interni transfer"
      && !used.has(item.id)
      && amountCents(item.amount || item.balanceImpact) === cents
      && daysBetweenDates(item.date, tx.date) <= 4
      && transferAccountDirectionMatches(tx, item))
    .sort((a, b) => daysBetweenDates(a.date, tx.date) - daysBetweenDates(b.date, tx.date))[0];
  if (!match) return "";
  used.add(match.id);
  return match.id;
}

function hasOppositeImportTransfer(tx, rows, currentIndex) {
  const cents = amountCents(tx.amount);
  if (!cents || !tx.date) return false;
  const currentText = normalizeText(`${tx.description} ${tx.reference} ${tx.kind}`);
  return (rows || []).some((row, index) => {
    if (index === currentIndex || isSavingsProduct(readMapped(row, "product"))) return false;
    const amount = parseAmount(readMapped(row, "amount"));
    if (!amount || Math.sign(amount) === Math.sign(tx.amount)) return false;
    if (amountCents(amount) !== cents) return false;
    const date = normalizeDate(readMapped(row, "date"));
    if (daysBetweenDates(date, tx.date) > 2) return false;
    const text = normalizeText(`${readMapped(row, "description")} ${readMapped(row, "reference")} ${readMapped(row, "type")}`);
    // Both sides must look like a transfer: a top-up of 88 and a card payment of 88 on the same
    // day are two real movements, not one transfer seen twice.
    return isTransferLikeText(currentText) && isTransferLikeText(text);
  });
}

function transactionKey(tx) {
  return [tx.date, Math.abs(Number(tx.amount || 0)).toFixed(2), normalizeText(tx.description), tx.currency || "EUR", normalizeText(tx.account || "Revolut")].join("|");
}

function storedTransactionKey(item) {
  return transactionKey({
    date: item.date,
    amount: item.amount,
    description: item.originalDescription || item.description,
    currency: item.currency || "EUR",
    account: item.account || "Revolut",
  });
}

function storedLedgerKey(item) {
  return transactionKey({
    date: item.date,
    amount: item.originalAmount ?? item.amount,
    description: item.originalDescription || item.name,
    currency: item.currency || "EUR",
    account: item.account || item.source || "Revolut",
  });
}

// Records the app holds with this key: start times, how many have none, and the total. An imported
// payment is stored as a transaction row and (once confirmed) as an expense or income, so the two
// lists are not added up. importedOnly: only records an import may remove.
function storedKeyInfo(targetKey, { importedOnly = false } = {}) {
  const rows = (state.transactions || []).filter((item) => (importedOnly ? isImportedPaymentRow(item) : !item.balanceAdjustment) && storedTransactionKey(item) === targetKey);
  const ledger = [...state.incomes, ...state.expenses].filter((item) => item.importSource && storedLedgerKey(item) === targetKey);
  const withoutStamp = (list) => list.filter((item) => !item.importStartedAt).length;
  const perStamp = (list) => list.reduce((counts, item) => (item.importStartedAt ? counts.set(item.importStartedAt, (counts.get(item.importStartedAt) || 0) + 1) : counts), new Map());
  const rowStamps = perStamp(rows);
  const ledgerStamps = perStamp(ledger);
  return {
    stamps: new Map([...new Set([...rowStamps.keys(), ...ledgerStamps.keys()])].map((stamp) => [stamp, Math.max(rowStamps.get(stamp) || 0, ledgerStamps.get(stamp) || 0)])),
    legacy: Math.max(withoutStamp(rows), withoutStamp(ledger)),
    total: Math.max(rows.length, ledger.length),
  };
}

// An imported card payment or income row (never a hand-entered one, a transfer or a balance correction).
function isImportedPaymentRow(item) {
  return Boolean(item.importId) && !item.balanceAdjustment && !item.transferManaged && item.type !== "interni transfer";
}


// For rows not matched by start time: is there a stored record without a start time left for it?
// occurrence: how many such identical rows come before this one in the statement.
function isDuplicateTransaction(tx, occurrence = 0) {
  const info = storedKeyInfo(transactionKey(tx));
  return (tx.startedAt ? info.legacy : info.total) > occurrence;
}

// Removes one earlier imported payment with this key (a released or replaced card hold), with its
// balance effect. Returns copies of what was removed so undoing the import can put it back.
function removeImportedByKey(key, stamp = "") {
  const clone = (item) => (item ? JSON.parse(JSON.stringify(item)) : null);
  const sameStamp = (item) => (item.importStartedAt || "") === stamp;
  const row = (state.transactions || []).find((item) => isImportedPaymentRow(item) && sameStamp(item) && storedTransactionKey(item) === key);
  if (row) {
    const snapshot = {
      transaction: clone(row),
      expense: clone((state.expenses || []).find((item) => item.id === row.linkedExpenseId)),
      income: clone((state.incomes || []).find((item) => item.id === row.linkedIncomeId)),
    };
    removeLinkedLedger(row);
    removeRecordById("transactions", row.id);
    return { date: row.date, description: row.originalDescription || row.description, amount: Number(row.amount), ...snapshot };
  }
  const expense = (state.expenses || []).find((item) => item.importSource && sameStamp(item) && storedLedgerKey(item) === key);
  if (expense) {
    const snapshot = { transaction: null, expense: clone(expense), income: null };
    deleteExpenseRecord(expense.id, false);
    return { date: expense.date, description: expense.originalDescription || expense.name, amount: -Math.abs(Number(expense.amount)), ...snapshot };
  }
  const income = (state.incomes || []).find((item) => item.importSource && sameStamp(item) && storedLedgerKey(item) === key);
  if (income) {
    const snapshot = { transaction: null, expense: null, income: clone(income) };
    deleteIncomeRecord(income.id, false);
    return { date: income.date, description: income.originalDescription || income.name, amount: Number(income.amount), ...snapshot };
  }
  return null;
}

// Undo: put back the payments an import removed, with their balance effect.
function restoreRemovedImports(entries) {
  for (const entry of entries || []) {
    if (entry.expense) upsertExpense(entry.expense, false, { silent: true });
    if (entry.income) upsertIncome(entry.income, false, { silent: true, deferReimbursementLink: true });
    if (entry.transaction) state.transactions = [entry.transaction, ...(state.transactions || [])];
  }
}

function ensureRevolutSavingsAccount() {
  const existing = revolutSavingsAccount();
  if (existing) return { account: existing, created: false };
  const savingsRows = (importDraft.transactions || [])
    .filter((tx) => isSavingsProduct(tx.product) && !SKIPPED_IMPORT_STATUSES.includes(tx.status))
    .sort((a, b) => a.date.localeCompare(b.date) || a.index - b.index);
  if (!savingsRows.length) return { account: null, created: false };
  const first = savingsRows[0];
  const firstBalance = String(readMapped(importDraft.rows[first.index], "balance") || "").trim();
  const opening = firstBalance ? Math.round((parseAmount(firstBalance) - first.amount) * 100) / 100 : 0;
  const account = {
    id: crypto.randomUUID(),
    name: REVOLUT_SAVINGS_NAME,
    type: "varčevalni račun",
    setupKey: REVOLUT_SAVINGS_KEY,
    balance: opening,
    note: "Ustvarjeno ob uvozu Revolut izpiska (varčevanje).",
    updatedAt: new Date().toISOString(),
  };
  state.accounts = [...(state.accounts || []), account];
  return { account, created: true };
}

// A visible ledger entry, so past months are not shifted when the live balance is corrected.
function restoreBalanceAdjustment(adjustment) {
  const impact = Number(adjustment?.balanceImpact || 0);
  if (!adjustment?.adjustmentAccountId || !impact) return;
  state.accounts = (state.accounts || []).map((account) =>
    account.id === adjustment.adjustmentAccountId ? { ...account, balance: Number(account.balance || 0) - impact } : account
  );
}

// Records of the statement's last day on this account that the statement does not hold and that came
// after its last row (by start time, or, without one, when the statement began on an earlier day):
// the statement was exported before them, so its closing balance does not include them.
function recordsAfterStatement(account, balance) {
  const { date } = balance;
  const statementRows = [
    ...(importDraft?.transactions || []).filter((tx) => !SKIPPED_IMPORT_STATUSES.includes(tx.status))
      .map((tx) => ({ account: tx.account, date: tx.date, startedAt: tx.startedAt || "", key: transactionKey(tx), lookalikeIds: tx.lookalikeIds })),
    ...(importDraft?.droppedRows || []),
  ].filter((row) => normalizeText(row.account) === normalizeText(balance.account));
  const rows = statementRows.filter((row) => row.date === date);
  const firstDate = statementRows.map((row) => row.date).sort()[0] || date;
  const lastStamp = rows.map((row) => row.startedAt).sort().at(-1) || "";
  const left = new Map();
  rows.forEach((row) => left.set(row.key, (left.get(row.key) || 0) + 1));
  const matched = new Set(rows.flatMap((tx) => tx.lookalikeIds || []));
  const here = (item) => item.balanceAccountId === account.id || normalizeText(item.account) === normalizeText(account.name);
  const afterLastRow = (item) => (item.importStartedAt
    ? Boolean(lastStamp) && item.importStartedAt > lastStamp
    : Boolean(item.importId || item.importSource) && firstDate < date);
  const later = new Set();
  const consume = (item, key) => {
    if (matched.has(item.id)) return;
    if (left.get(key)) left.set(key, left.get(key) - 1);
    else if (afterLastRow(item)) later.add(item.id);
  };
  [...(state.expenses || []), ...(state.incomes || [])].filter((item) => item.date === date && here(item)).forEach((item) => consume(item, storedLedgerKey(item)));
  (state.transactions || [])
    .filter((tx) => tx.date === date && tx.status === "za pregled" && !tx.linkedExpenseId && !tx.linkedIncomeId && here(tx))
    .forEach((tx) => consume(tx, storedTransactionKey(tx)));
  return later;
}

const STATEMENT_ADJUSTMENT_TEXT = "Uskladitev stanja z izpiskom";

// Earlier statement adjustments of these accounts inside the period this statement covers: it holds
// every movement of that period, so it is checked once, at its end, instead.
function removeCoveredAdjustments(balances) {
  const removed = [];
  const positions = [];
  const original = state.transactions || [];
  for (const item of balances) {
    const account = statementAccount(item.account);
    if (!account) continue;
    const dates = [
      ...(importDraft.transactions || []).filter((tx) => !SKIPPED_IMPORT_STATUSES.includes(tx.status)),
      ...(importDraft.droppedRows || []),
    ].filter((row) => normalizeText(row.account) === normalizeText(item.account)).map((row) => row.date).sort();
    if (!dates.length) continue;
    const covered = (tx) => tx.balanceAdjustment && tx.adjustmentAccountId === account.id
      && String(tx.description || "").startsWith(STATEMENT_ADJUSTMENT_TEXT)
      && tx.date > dates[0] && tx.date <= item.date;
    const found = (state.transactions || []).filter(covered);
    found.forEach(restoreBalanceAdjustment);
    removed.push(...found);
    positions.push(...found.map((tx) => original.indexOf(tx)));
    state.transactions = (state.transactions || []).filter((tx) => !covered(tx));
  }
  return { removed, positions };
}

// positions: where each was in the list before any was removed.
function restoreCoveredAdjustments(adjustments, positions = []) {
  const list = [...(state.transactions || [])];
  (adjustments || [])
    .map((adjustment, index) => ({ adjustment, at: positions[index] ?? 0 }))
    .sort((a, b) => a.at - b.at)
    .forEach(({ adjustment, at }) => {
      const impact = Number(adjustment.balanceImpact || 0);
      state.accounts = (state.accounts || []).map((account) =>
        account.id === adjustment.adjustmentAccountId ? { ...account, balance: Number(account.balance || 0) + impact } : account
      );
      list.splice(Math.min(at, list.length), 0, adjustment);
    });
  state.transactions = list;
}

function reconcileWithStatement(balances, sourceLabel, importId) {
  const adjustments = [];
  const report = [];
  for (const item of balances) {
    const account = statementAccount(item.account);
    if (!account) continue;
    const later = recordsAfterStatement(account, item);
    const laterRecords = [...(state.expenses || []), ...(state.incomes || []), ...(state.transactions || [])].filter((row) => later.has(row.id));
    const laterPending = (state.transactions || []).filter((tx) => later.has(tx.id)).reduce((total, tx) => total + Number(tx.amount || 0), 0);
    const pending = pendingReviewAmount(item.account, item.date) - laterPending;
    const appBalance = Number(reconstructAccountsAsOf(item.date, later).find((row) => row.id === account.id)?.balance || 0) + pending;
    const difference = Math.round((item.balance - appBalance) * 100) / 100;
    report.push({
      account: account.name, statement: item.balance, date: item.date, difference, pending,
      later: laterRecords.map((row) => `${row.originalDescription || row.name || row.description} ${money(Math.abs(Number(row.amount || 0)))}`),
    });
    if (Math.abs(difference) < 0.01) continue;
    state.accounts = state.accounts.map((row) => (row.id === account.id ? { ...row, balance: Number(row.balance || 0) + difference } : row));
    adjustments.push({
      id: crypto.randomUUID(),
      date: item.date,
      description: `Uskladitev stanja z izpiskom (${account.name})`,
      amount: difference,
      currency: "EUR",
      category: "interni transfer",
      categoryGroup: categoryGroupFor("interni transfer"),
      subcategory: "uskladitev stanja",
      account: account.name,
      type: "uskladitev",
      status: "uskladitev",
      source: sourceLabel,
      confidence: "high",
      importId,
      fileName: importDraft.fileName,
      note: `Stanje po izpisku ${money(item.balance)} na ${item.date}, v aplikaciji ${money(appBalance)}${pending ? ` (vključno z ${signed(pending)} transakcij za pregled)` : ""}.`,
      balanceAdjustment: true,
      adjustmentAccountId: account.id,
      balanceImpact: difference,
    });
  }
  return { adjustments, report };
}

// The preview runs the import on a copy of the data and keeps only the statement check.

function importBalancePreview() {
  if (!importDraft || importDraft.reconcile === false) return null;
  const key = JSON.stringify([currentProfile?.id, state.meta?.updatedAt, state.meta?.revision, (state.transactions || []).length, importDraft]);
  if (importPreviewCache.key === key) return importPreviewCache.report;
  const saved = { state, importDraft, cloudStatus };
  let report = null;
  try {
    state = structuredClone(saved.state);
    importDraft = structuredClone(saved.importDraft);
    importDryRun = true;
    confirmImportDraft();
    report = state.importHistory?.[0]?.reconciliation || null;
  } catch {
    report = null;
  } finally {
    importDryRun = false;
    ({ state, importDraft, cloudStatus } = saved);
  }
  importPreviewCache = { key, report };
  return report;
}

function confirmImportDraft() {
  if (!importDraft) return;
  if (!importDryRun) rebuildImportDraft();
  const sourceLabel = importDraft.sourceLabel || "Uvoz transakcij";
  const importId = crypto.randomUUID();
  const transactionRows = [];
  const incomeRows = [];
  const expenseRows = [];
  let skippedDuplicates = 0;
  let skippedTransfers = 0;
  const removedReleased = [];
  const savings = ensureRevolutSavingsAccount();
  for (const tx of importDraft.transactions) {
    if (tx.status === "možen dvojnik") {
      skippedDuplicates++;
      continue;
    }
    if (SKIPPED_IMPORT_STATUSES.includes(tx.status) || tx.pocket === "paired") {
      if (tx.pocket === "paired") skippedTransfers++;
      if (tx.removeStored) {
        const removed = removeImportedByKey(tx.removeStored.key, tx.removeStored.stamp);
        if (removed) removedReleased.push(removed);
      }
      continue;
    }
    if (tx.replacesStored) {
      const removed = removeImportedByKey(tx.replacesStored.key, tx.replacesStored.stamp);
      if (removed) removedReleased.push(removed);
    }
    if (tx.pocket === "create") {
      const revolut = accountByCanonicalKey("revolut");
      const toSavings = isSavingsProduct(tx.product) ? tx.amount > 0 : tx.amount < 0;
      const pocketTransfer = importedManagedTransfer(
        tx, sourceLabel, importId,
        toSavings ? revolut : savings.account,
        toSavings ? savings.account : revolut,
        "Revolut ↔ varčevanje",
        "Prenos med Revolut računom in varčevanjem."
      );
      if (pocketTransfer) {
        pocketTransfer.importKey = transactionKey(tx);
        transactionRows.push(pocketTransfer);
        skippedTransfers++;
        continue;
      }
    }
    if (tx.status === "interni transfer" && isWithSaveTransfer(tx)) {
      const savingsTransfer = importedSavingsTransfer(tx, sourceLabel, importId);
      if (savingsTransfer) {
        transactionRows.push(savingsTransfer);
        skippedTransfers++;
        continue;
      }
    }
    if (tx.status === "interni transfer" && isBankToRevolutTransfer(tx)) {
      const revolutTransfer = importedRevolutTransfer(tx, sourceLabel, importId);
      if (revolutTransfer) {
        transactionRows.push(revolutTransfer);
        skippedTransfers++;
        continue;
      }
    }
    if (tx.status === "interni transfer" && isCashWithdrawalTransfer(tx)) {
      const cashTransfer = importedCashWithdrawalTransfer(tx, sourceLabel, importId);
      if (cashTransfer) {
        transactionRows.push(cashTransfer);
        skippedTransfers++;
        continue;
      }
    }
    const transactionRow = {
      id: crypto.randomUUID(),
      date: tx.date,
      description: tx.description,
      amount: tx.amount,
      currency: tx.currency,
      category: tx.category,
      categoryGroup: tx.categoryGroup || categoryGroupFor(tx.category),
      subcategory: tx.subcategory || tx.reference || "",
      account: tx.account,
      type: tx.status === "interni transfer" ? "interni transfer" : tx.status === "za pregled" ? "za pregled" : tx.amount < 0 ? "strošek" : "prihodek",
      status: tx.status,
      source: sourceLabel,
      confidence: tx.confidence,
      importId,
      fileName: importDraft.fileName,
      originalDescription: tx.description,
      importStartedAt: tx.startedAt || "",
      importState: tx.importState || "",
      note: "",
    };
    transactionRows.push(transactionRow);
    if (tx.status !== "pripravljeno") {
      if (tx.status === "interni transfer") skippedTransfers++;
      continue;
    }
    if (tx.amount < 0) {
      expenseRows.push({
        id: crypto.randomUUID(),
        date: tx.date,
        name: tx.description,
        amount: Math.abs(tx.amount),
        category: tx.category,
        categoryGroup: tx.categoryGroup || categoryGroupFor(tx.category),
        subcategory: tx.subcategory || tx.reference || "",
        account: tx.account,
        kind: "variabilen",
        note: `Uvoženo iz ${sourceLabel} (${importDraft.fileName})`,
        currency: tx.currency,
        originalAmount: tx.amount,
        originalDescription: tx.description,
        importStartedAt: tx.startedAt || "",
        importState: tx.importState || "",
        importId,
        importSource: sourceLabel,
        importConfidence: tx.confidence,
      });
      transactionRow.linkedExpenseId = expenseRows[expenseRows.length - 1].id;
    } else if (tx.amount > 0) {
      incomeRows.push({
        id: crypto.randomUUID(),
        date: tx.date,
        name: tx.description,
        amount: tx.amount,
        category: tx.category === "drugo" ? "drugo" : tx.category,
        categoryGroup: tx.categoryGroup || categoryGroupFor(tx.category),
        source: tx.account,
        note: `Uvoženo iz ${sourceLabel} (${importDraft.fileName})`,
        currency: tx.currency,
        account: tx.account,
        originalAmount: tx.amount,
        originalDescription: tx.description,
        importStartedAt: tx.startedAt || "",
        importState: tx.importState || "",
        importId,
        importSource: sourceLabel,
        importConfidence: tx.confidence,
      });
      transactionRow.linkedIncomeId = incomeRows[incomeRows.length - 1].id;
    }
  }
  rememberSelectedRules(importDraft.transactions);
  // Before this import's rows are added, so undo finds the corrections' places again.
  const balances = importDraft.reconcile === false ? [] : statementBalances();
  const { removed: removedAdjustments, positions: removedAdjustmentPositions } = removeCoveredAdjustments(balances);
  state.transactions = [...transactionRows, ...(state.transactions || [])];
  let unmatchedAccountCount = 0;
  incomeRows.slice().reverse().forEach((row) => {
    const saved = upsertIncome(row, false, { silent: true, deferReimbursementLink: true });
    if (saved.account && !saved.balanceAccountId) unmatchedAccountCount += 1;
  });
  expenseRows.slice().reverse().forEach((row) => {
    const saved = upsertExpense(row, false, { silent: true });
    if (saved.account && !saved.balanceAccountId) unmatchedAccountCount += 1;
  });
  const reimbursementDates = incomeRows.flatMap((row) => reimbursementReportingDates(linkReimbursementById(row.id)));
  const reconciliation = importDraft.reconcile === false
    ? { adjustments: [], report: [] }
    : reconcileWithStatement(balances, sourceLabel, importId);
  const bankMessages = bankStatementMessages();
  state.transactions = [...reconciliation.adjustments, ...state.transactions];
  state.importHistory = [{
    id: importId,
    importedAt: new Date().toISOString(),
    fileName: importDraft.fileName,
    detected: importDraft.transactions.length,
    imported: incomeRows.length + expenseRows.length,
    skippedDuplicates,
    skippedTransfers,
    transactionIds: [...transactionRows, ...reconciliation.adjustments].map((row) => row.id),
    incomeIds: incomeRows.map((row) => row.id),
    expenseIds: expenseRows.map((row) => row.id),
    createdAccountIds: savings.created ? [savings.account.id] : [],
    reconciliation: reconciliation.report,
    removedReleased,
    removedAdjustments,
    removedAdjustmentPositions,
  }, ...(state.importHistory || [])];
  refreshClosedMonthsAfterCorrection(
    closedPeriodsForDates([...incomeRows, ...expenseRows, ...transactionRows, ...reconciliation.adjustments, ...removedReleased, ...removedAdjustments].map((row) => row.date).concat(reimbursementDates)),
    `Uvoz ${importDraft.fileName}`
  );
  importDraft = null;
  if (importDryRun) return;
  save();
  render();
  const messages = [];
  if (savings.created) messages.push(`Ustvarjen je nov račun "${savings.account.name}".`);
  if (removedReleased.length) {
    messages.push(`Odstranjenih ${removedReleased.length} prej uvoženih rezervacij (banka jih je preklicala ali zaključila z drugim zneskom): ${removedReleased.map((row) => `${row.description} ${money(Math.abs(row.amount))} (${row.date})`).join(", ")}.`);
  }
  if (removedAdjustments.length) {
    messages.push(`Prejšnje uskladitve z izpiskom so nadomeščene, ker ta izpisek pokriva njihovo obdobje: ${removedAdjustments.map((row) => `${signed(row.balanceImpact)} (${row.date})`).join(", ")}.`);
  }
  reconciliation.report.forEach((item) => {
    if (item.later?.length) messages.push(`${item.account}: v stanje izpiska se ne štejejo plačila z ${item.date}, opravljena po izvozu izpiska (izpisek jih nima): ${item.later.join(", ")}.`);
    const pendingNote = item.pending ? ` Transakcije za pregled (${signed(item.pending)}) se bodo upoštevale, ko jih potrdiš.` : "";
    messages.push(Math.abs(item.difference) < 0.01
      ? `${item.account}: stanje se ujema z izpiskom (${money(item.statement)} na ${item.date}).${pendingNote}`
      : `${item.account}: stanje usklajeno z izpiskom (${money(item.statement)} na ${item.date}), popravek ${signed(item.difference)}.${pendingNote}`);
  });
  messages.push(...bankMessages);
  if (unmatchedAccountCount > 0) {
    messages.push(`Opozorilo: ${unmatchedAccountCount} uvoženih vnosov ni bilo mogoče pripisati nobenemu računu (izbrani račun ne obstaja). Stanja teh računov se niso spremenila - preveri jih v seznamu transakcij.`);
  }
  if (messages.length) alert(messages.join("\n"));
  const paybacks = transactionRows
    .filter((tx) => tx.category === REIMBURSEMENT_CATEGORY && Number(tx.amount) > 0)
    .map((tx) => (tx.linkedIncomeId ? { kind: "income", id: tx.linkedIncomeId } : { kind: "tx", id: tx.id }));
  const importedIds = new Set(transactionRows.map((tx) => tx.id));
  const waiting = earlierPaybacksForNewBills(expenseRows)
    .filter((entry) => !importedIds.has(entry.id) && !paybacks.some((item) => item.id === entry.id));
  if (paybacks.length || waiting.length) openReimbursementDialog([...paybacks, ...waiting]);
}

function rememberSelectedRules(transactions) {
  const existing = new Set((state.categoryRules || []).map((rule) => normalizeText(rule.keyword)));
  const additions = transactions
    .filter((tx) => tx.rememberRule && tx.manualChanged && tx.category && tx.category !== "za pregled")
    .map((tx) => ({
      id: crypto.randomUUID(),
      keyword: suggestRuleKeyword(tx.description),
      category: tx.category,
      subcategory: tx.subcategory || "",
      appliesTo: tx.amount < 0 ? "stroški" : "prihodki",
      createdAt: new Date().toISOString().slice(0, 10),
    }))
    .filter((rule) => rule.keyword && !existing.has(normalizeText(rule.keyword)));
  state.categoryRules = [...additions, ...(state.categoryRules || [])];
}

function rememberRuleFromTransaction(id) {
  const tx = (state.transactions || []).find((item) => item.id === id);
  if (!tx || !tx.category || tx.category === "za pregled") return;
  const keyword = suggestRuleKeyword(tx.description);
  if (!keyword) return;
  const exists = (state.categoryRules || []).some((rule) => normalizeText(rule.keyword) === normalizeText(keyword));
  if (exists || !confirm(`Shranim pravilo "${keyword}" → "${tx.category}"?`)) return;
  state.categoryRules = [{
    id: crypto.randomUUID(),
    keyword,
    category: tx.category,
    subcategory: tx.subcategory || "",
    appliesTo: Number(tx.amount) < 0 ? "stroški" : "prihodki",
    createdAt: new Date().toISOString().slice(0, 10),
  }, ...(state.categoryRules || [])];
  save();
  render();
}

// Words that say nothing about the shop: a rule on them would catch unrelated payments
// ("LJUBLJANA" → every shop in Ljubljana, "TRANSFER" → money from people).
const RULE_IGNORED_WORDS = new Set([
  "card", "payment", "pos", "revolut", "transaction", "trgovina", "placilo", "nakup", "transfer", "from",
  "ljubljana", "maribor", "celje", "koper", "kranj", "slovenija", "slovenia", "dublin", "ireland",
]);

function suggestRuleKeyword(description) {
  const words = normalizeText(description).split(/[^a-z0-9čšžćđ]+/i).filter(Boolean);
  return (words.find((word) => word.length >= 4 && !RULE_IGNORED_WORDS.has(word)) || words.find((word) => !RULE_IGNORED_WORDS.has(word)) || "").toUpperCase();
}

function textHasWord(normalizedText, keyword) {
  const word = normalizeText(keyword).trim();
  if (!word) return false;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const before = /^[a-z0-9čšžćđ]/.test(word) ? "(^|[^a-z0-9čšžćđ])" : "";
  const after = /[a-zčšžćđ]$/.test(word) ? "(?![a-zčšžćđ])" : /[0-9]$/.test(word) ? "(?![0-9])" : "";
  return new RegExp(`${before}${escaped}${after}`).test(normalizedText);
}

function ruleIsIgnored(rule) {
  return RULE_IGNORED_WORDS.has(normalizeText(rule.keyword || "").trim());
}

function undoLastImport() {
  const [last, ...rest] = state.importHistory || [];
  if (!last) return;
  if (!confirm(`Razveljavim uvoz "${last.fileName}"?`)) return;
  const incomeIds = new Set(last.incomeIds || []);
  const expenseIds = new Set(last.expenseIds || []);
  const transactionIds = new Set(last.transactionIds || []);
  const undoneDates = [...(state.transactions || []), ...(state.incomes || []), ...(state.expenses || [])]
    .filter((item) => transactionIds.has(item.id) || incomeIds.has(item.id) || expenseIds.has(item.id))
    .map((item) => item.date);
  (state.transactions || [])
    .filter((item) => transactionIds.has(item.id) && item.transferManaged)
    .forEach((item) => restoreTransferBalance(item));
  (state.transactions || [])
    .filter((item) => transactionIds.has(item.id) && item.balanceAdjustment)
    .forEach((item) => restoreBalanceAdjustment(item));
  (state.transactions || [])
    .filter((item) => transactionIds.has(item.id))
    .forEach((item) => {
      if (item.linkedExpenseId) deleteExpenseRecord(item.linkedExpenseId);
      if (item.linkedIncomeId) deleteIncomeRecord(item.linkedIncomeId);
    });
  state.transactions = (state.transactions || []).filter((item) => !transactionIds.has(item.id));
  incomeIds.forEach((id) => deleteIncomeRecord(id));
  expenseIds.forEach((id) => deleteExpenseRecord(id));
  // Reverse order of removal: the corrections were taken out after the released holds.
  restoreCoveredAdjustments(last.removedAdjustments, last.removedAdjustmentPositions);
  restoreRemovedImports(last.removedReleased);
  const createdAccountIds = new Set(last.createdAccountIds || []);
  state.accounts = (state.accounts || []).filter((account) => !createdAccountIds.has(account.id));
  state.importHistory = rest;
  refreshClosedMonthsAfterCorrection(closedPeriodsForDates([...undoneDates, ...[...(last.removedReleased || []), ...(last.removedAdjustments || [])].map((entry) => entry.date)]), `Razveljavljen uvoz ${last.fileName}`);
  save();
  render();
}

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
      <div><h3>Kategorije stroškov</h3><p>Manj glavnih skupin, podrobnosti ostanejo v kategorijah in podkategorijah.</p></div>
      <span class="pill">${expenseCategoryGroups.length} skupin</span>
    </div>
    <div class="card-body">
      <div class="category-group-grid">${expenseCategoryGroups.map((group) => {
        const categories = Object.entries(expenseCategoryGroupMap).filter(([, mapped]) => mapped === group).map(([category]) => category);
        return `<article><strong>${escapeHtml(group)}</strong><span>${categories.map(escapeHtml).join(", ") || "-"}</span></article>`;
      }).join("")}</div>
    </div>
  </div>
  <div class="card">
    <div class="card-header">
      <div><h3>Migracija obstoječih zapisov</h3><p>Doda skupino kategorije obstoječim stroškom, transakcijam, budgetom in pravilom. Zneski, datumi, računi in opisi ostanejo nespremenjeni.</p></div>
      <span class="pill">${plan.totalChanges} sprememb</span>
    </div>
    <div class="card-body">
      <div class="category-migration-summary">
        <div><span>Stroški</span><strong>${plan.byCollection.expenses || 0}</strong></div>
        <div><span>Transakcije</span><strong>${plan.byCollection.transactions || 0}</strong></div>
        <div><span>Budgeti</span><strong>${plan.byCollection.budgets || 0}</strong></div>
        <div><span>Pravila</span><strong>${plan.byCollection.categoryRules || 0}</strong></div>
      </div>
      <div class="table-wrap" style="margin-top:14px">${categoryMigrationTable(plan)}</div>
      <div class="actions" style="margin-top:14px">
        <button class="button" type="button" data-action="apply-category-migration" ${plan.totalChanges ? "" : "disabled"}>Uporabi migracijo</button>
      </div>
      <p class="settings-note">Pred uporabo se ustvari lokalna varnostna kopija. Zaključeni meseci se po migraciji preračunajo samo po kategorijski strukturi.</p>
    </div>
  </div>`;
}

function categoryMigrationPlan() {
  const rows = [];
  const collections = ["expenses", "transactions", "budgets", "recurringTransactions", "analysisTargets", "categoryRules"];
  const byCollection = {};
  for (const collection of collections) {
    for (const item of state[collection] || []) {
      if (!item.category) continue;
      const categoryGroup = categoryGroupFor(item.category);
      if (item.categoryGroup === categoryGroup) continue;
      byCollection[collection] = (byCollection[collection] || 0) + 1;
      rows.push({
        collection,
        id: item.id,
        name: item.name || item.description || item.keyword || item.category,
        category: item.category,
        currentGroup: item.categoryGroup || "",
        nextGroup: categoryGroup,
      });
    }
  }
  return { rows, byCollection, totalChanges: rows.length };
}

function categoryMigrationTable(plan) {
  if (!plan.rows.length) return `<div class="notice-good">Vsi obstoječi zapisi že imajo pravilno skupino kategorije.</div>`;
  const previewRows = plan.rows.slice(0, 80);
  return `<table><thead><tr><th>Tip</th><th>Vnos</th><th>Kategorija</th><th>Trenutna skupina</th><th>Nova skupina</th></tr></thead><tbody>
    ${previewRows.map((row) => `<tr><td>${escapeHtml(collectionLabel(row.collection))}</td><td>${escapeHtml(row.name || "-")}</td><td>${escapeHtml(row.category)}</td><td>${escapeHtml(row.currentGroup || "-")}</td><td><strong>${escapeHtml(row.nextGroup)}</strong></td></tr>`).join("")}
  </tbody></table>${plan.rows.length > previewRows.length ? `<p class="settings-note">Prikazanih je prvih ${previewRows.length} od ${plan.rows.length} sprememb.</p>` : ""}`;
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
  if (!confirm(`Uporabim migracijo kategorij za ${plan.totalChanges} zapisov?`)) return;
  createBackup("pred migracijo kategorij", state);
  const collections = ["expenses", "transactions", "budgets", "recurringTransactions", "analysisTargets", "categoryRules"];
  for (const collection of collections) {
    state[collection] = (state[collection] || []).map((item) => item.category ? withCategoryGroup(item, { force: true }) : item);
  }
  refreshAllClosedMonthCategoryAnalytics("Migracija kategorij");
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

function bars(entries) {
  const rows = Array.isArray(entries[0]) ? entries : [];
  if (!rows.length) return `<div class="empty">Ni podatkov za prikaz.</div>`;
  const max = Math.max(...rows.map(([, value]) => Number(value || 0)), 1);
  return `<div class="bars">${rows.filter(([, value]) => Number(value) > 0).sort((a, b) => b[1] - a[1]).map(([label, value]) => `<div class="bar-row"><span>${escapeHtml(label)}</span><div class="bar" style="--value:${Math.max(2, value / max * 100)}%"><span></span></div><strong>${money(value)}</strong></div>`).join("")}</div>`;
}

function groupBy(items, key, valueKey = "amount") {
  const map = new Map();
  for (const item of items) map.set(item[key] || "drugo", (map.get(item[key] || "drugo") || 0) + Number(item[valueKey] || 0));
  return [...map.entries()];
}

function groupByCategoryGroup(items, valueKey = "amount") {
  const map = new Map();
  for (const item of items) {
    const group = item.categoryGroup || categoryGroupFor(item.category);
    map.set(group, (map.get(group) || 0) + Number(item[valueKey] || 0));
  }
  return [...map.entries()];
}

function lineChart(points, suffix = "") {
  if (!points.length) return `<div class="empty">Ni podatkov za graf.</div>`;
  const values = points.map(([, value]) => Number(value || 0));
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const rawRange = rawMax - rawMin;
  const padding = rawRange > 0 ? rawRange * 0.22 : Math.max(Math.abs(rawMax) * 0.015, 1);
  const min = rawMin - padding;
  const max = rawMax + padding;
  const w = 720;
  const h = 220;
  const coords = points.map(([, value], index) => {
    const x = points.length === 1 ? w / 2 : (index / (points.length - 1)) * w;
    const y = h - ((Number(value || 0) - min) / Math.max(0.0001, max - min)) * (h - 30) - 10;
    return [x, y];
  });
  return `<div class="chart"><svg viewBox="0 0 ${w} ${h + 36}" role="img" aria-label="Graf">
    <polyline fill="none" stroke="var(--accent)" stroke-width="4" points="${coords.map((p) => p.join(",")).join(" ")}" />
    ${coords.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="5" fill="var(--accent)" /><text x="${x}" y="${h + 24}" text-anchor="middle" fill="var(--muted)" font-size="11">${i === 0 || i === coords.length - 1 ? points[i][0].slice(0, 3) : ""}</text><text x="${x}" y="${Math.max(14, y - 10)}" text-anchor="middle" fill="var(--text)" font-size="12">${suffix ? NUMBER.format(points[i][1]) + suffix : money(points[i][1])}</text>`).join("")}
  </svg></div>`;
}

function trendChart(points, suffix = "") {
  return points.length >= 2
    ? lineChart(points, suffix)
    : `<div class="empty">Za trend sta potrebna vsaj dva meseca podatkov.</div>`;
}

function netWorthHistory() {
  const byMonth = new Map();
  for (const snapshot of [...(state.snapshots || [])].reverse()) {
    byMonth.set(`${snapshot.year}-${snapshot.month}`, { ...snapshot });
  }
  const current = monthlyData();
  byMonth.set(`${currentYear}-${currentMonth}`, {
    id: "current",
    month: currentMonth,
    year: currentYear,
    assets: current.assets,
    liabilities: current.liabilities,
    netWorth: current.netWorth,
    note: "Trenutni izračun",
  });
  return [...byMonth.values()]
    .sort((a, b) => Number(a.year) * 12 + Number(a.month) - (Number(b.year) * 12 + Number(b.month)));
}

function netWorthSeries() {
  return netWorthHistory().slice(-6).map((s) => [monthLabel(s.month, s.year), s.netWorth]);
}

function weeklyExpenseBars(expenses) {
  const weeks = [1, 2, 3, 4, 5].map((week) => [`${week}. teden`, 0]);
  for (const expense of expenses) {
    const parsedDay = Number(String(expense.date || "").split("-")[2]);
    const day = Number.isFinite(parsedDay) && parsedDay >= 1 ? parsedDay : 1;
    const week = Math.max(0, Math.min(4, Math.floor((day - 1) / 7)));
    weeks[week][1] += Number(expense.amount || 0);
  }
  return weeks.map(([label, value]) => [label, Math.max(0, value)]);
}

function columnChart(entries, formatValue = money) {
  if (!entries.length) return `<div class="empty">Ni podatkov za prikaz.</div>`;
  const max = Math.max(...entries.map(([, value]) => value), 1);
  const axisMax = Math.ceil(max / 100) * 100;
  return `<div class="column-chart">
    <div class="column-axis">${[1, 0.75, 0.5, 0.25, 0].map((ratio) => `<span>${money(axisMax * ratio).replace(",00", "")}</span>`).join("")}</div>
    <div class="columns">${entries.map(([label, value]) => `<div class="column-item"><strong>${formatValue(value)}</strong><div class="column-track"><span style="height:${Math.max(3, value / max * 100)}%"></span></div><small>${label}</small></div>`).join("")}</div>
  </div>`;
}

function weeklyColumnChart(expenses) {
  return columnChart(weeklyExpenseBars(expenses));
}

function monthlyExpenseColumns(limit = 6) {
  return recordedActivityMonths(limit).map(([month, year]) => [
    new Date(year, month - 1, 1).toLocaleDateString("sl-SI", { month: "short" }),
    Number(analyticsMonthlyData(month, year).expenseTotal || 0),
  ]);
}

function donutChart(entries) {
  const rows = (Array.isArray(entries[0]) ? entries : []).filter(([, value]) => Number(value) > 0).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return `<div class="empty">Ni podatkov za prikaz.</div>`;
  const total = rows.reduce((sum, [, value]) => sum + Number(value || 0), 0);
  let offset = 25;
  const colors = ["#2f8cff", "#24d6b0", "#ffc857", "#9b7cff", "#ff765f", "#8fa8be"];
  const segments = rows.map(([label, value], index) => {
    const pct = Number(value || 0) / total * 100;
    const segment = `<circle r="38" cx="50" cy="50" fill="none" stroke="${colors[index % colors.length]}" stroke-width="15" stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="${offset}" pathLength="100" />`;
    offset -= pct;
    return segment;
  }).join("");
  return `<div class="donut-wrap"><div class="donut"><svg viewBox="0 0 100 100">${segments}<circle r="28" cx="50" cy="50" fill="var(--surface)" /></svg><div><strong>${money(total)}</strong><span>Skupaj</span></div></div><div class="donut-legend">${rows.map(([label, value], index) => `<div><i style="background:${colors[index % colors.length]}"></i><span>${escapeHtml(label)}</span><strong>${money(value)}</strong><small>${NUMBER.format(value / total * 100)} %</small></div>`).join("")}</div></div>`;
}

function goalSummary() {
  if (!state.goals.length) return `<div class="empty">Ni ciljev.</div>`;
  return state.goals.map((goal) => {
    const pct = Math.min(100, Number(goal.currentAmount || 0) / Math.max(1, Number(goal.targetAmount || 0)) * 100);
    return `<div style="margin-bottom:14px"><strong>${escapeHtml(goal.name)}</strong><div class="progress" style="--value:${pct}%"><span></span></div><small>${NUMBER.format(pct)} %</small></div>`;
  }).join("");
}

function recordedActivityMonths(limit = 6) {
  const periods = new Set();
  for (const item of [...(state.incomes || []), ...(state.expenses || [])]) {
    const [year, month] = String(item.date || "").split("-").map(Number);
    if (year && month) periods.add(`${year}-${pad(month)}`);
  }
  return [...periods]
    .sort()
    .slice(-limit)
    .map((period) => {
      const [year, month] = period.split("-").map(Number);
      return [month, year];
    });
}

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
        ${formFields(modal.collection).map(([name, type, label, options]) => fieldHtml(name, type, label, current[name], options)).join("")}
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
  const categories = visibleCategories(expenseCategories, current.reimbursementCategory).filter((category) => !REIMBURSEMENT_IGNORED_EXPENSE_CATEGORIES.has(category));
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

function fieldHtml(name, type, label, value = "", options = []) {
  const cls = type === "textarea" ? "full" : "";
  const required = ["date", "name", "description", "amount", "account"].includes(name) ? "required" : "";
  if (type === "select") {
    const shown = name === "category" ? visibleCategories(options, value) : options;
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

render();
if (currentProfile) initializeGoogleSheetsSync();
