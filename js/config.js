// Constants, categories, form field definitions, navigation and seed data.
"use strict";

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
const DATA_SCHEMA_VERSION = 3;

const now = new Date();
const currentYear = now.getFullYear();
const currentMonth = now.getMonth() + 1;
const pad = (value) => String(value).padStart(2, "0");
const iso = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`;

const incomeCategories = ["plača", "regres", "nadure", "študentsko delo", "povračilo stroškov", "vračilo deljenega stroška", "prodaja stvari", "dividende", "obresti", "prihodki", "interni transfer", "za pregled", "drugo"];
const expenseCategories = ["stanovanje", "hrana", "restavracije/kava", "avto", "prevoz", "zavarovanja", "zdravje", "šport", "prosti čas", "naročnine", "potovanja", "darila", "oblačila", "nega", "orodje/oprema", "študij", "davki", "bančni stroški", "investicije", "gotovina", "plačano za druge", "interni transfer", "za pregled", "drugo"];
// Subcategories offered for each expense category (own ones are added in state.settings.customSubcategories).
const expenseSubcategories = {
  stanovanje: ["najemnina", "elektrika", "voda", "stroški bloka", "internet", "oprema doma", "vzdrževanje"],
  hrana: ["živila", "pekarna"],
  "restavracije/kava": ["restavracija", "kava/bar", "dostava"],
  avto: ["gorivo", "parkiranje", "cestnina", "servis", "registracija", "pranje"],
  prevoz: ["taksi/Bolt", "javni prevoz"],
  zavarovanja: ["avto", "zdravstveno", "drugo"],
  zdravje: ["lekarna", "zdravnik", "zobozdravnik", "optika"],
  šport: ["golf", "tenis", "odbojka", "fitnes", "smučanje", "oprema"],
  "prosti čas": ["kino", "dogodki", "igre", "zabava"],
  naročnine: ["streaming", "programi/AI", "telefon", "domena"],
  potovanja: ["nastanitev", "letalske karte", "najem vozila", "prevoz na potovanju", "hrana na potovanju"],
  oblačila: ["oblačila", "obutev"],
  nega: ["drogerija", "frizer"],
  "orodje/oprema": ["orodje", "material", "elektronika"],
  študij: ["šolnina in fakulteta", "gradivo in tečaji"],
  davki: ["dohodnina", "kapitalski dobički", "prispevki", "globe", "upravne takse"],
  "bančni stroški": ["provizija", "menjava valute", "naročnina"],
  investicije: ["broker", "crypto", "ETF"],
};
// Categories of earlier versions and where their records go (Nastavitve → Kategorije → Prenos).
const RETIRED_EXPENSE_CATEGORIES = {
  gorivo: { category: "avto", subcategory: "gorivo" },
  telefon: { category: "naročnine", subcategory: "telefon" },
  kozmetika: { category: "nega", subcategory: "" },
  "spletni nakupi": { category: "drugo", subcategory: "" },
};
const expenseCategoryGroups = ["Bivanje", "Hrana", "Transport", "Zdravje in zavarovanja", "Življenjski slog", "Finance in davki", "Nakupi in oprema", "Izobraževanje", "Transferji", "Drugo / za pregled"];
const expenseCategoryGroupMap = {
  stanovanje: "Bivanje",
  hrana: "Hrana",
  "restavracije/kava": "Hrana",
  avto: "Transport",
  prevoz: "Transport",
  zavarovanja: "Zdravje in zavarovanja",
  zdravje: "Zdravje in zavarovanja",
  šport: "Življenjski slog",
  "prosti čas": "Življenjski slog",
  naročnine: "Življenjski slog",
  potovanja: "Življenjski slog",
  darila: "Življenjski slog",
  davki: "Finance in davki",
  investicije: "Finance in davki",
  "bančni stroški": "Finance in davki",
  oblačila: "Nakupi in oprema",
  nega: "Nakupi in oprema",
  študij: "Izobraževanje",
  "orodje/oprema": "Nakupi in oprema",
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

// The user's own subcategories per category ({ category: [names] }; from Google Sheets it can be JSON text).
function customSubcategories() {
  let own = state?.settings?.customSubcategories || {};
  if (typeof own === "string") {
    try { own = JSON.parse(own); } catch { own = {}; }
  }
  return own && typeof own === "object" && !Array.isArray(own) ? own : {};
}

// Subcategories offered for a category: the fixed ones, then the user's own.
function subcategoriesFor(category) {
  const own = customSubcategories()[category];
  return [...new Set([...(expenseSubcategories[category] || []), ...(Array.isArray(own) ? own : [])])];
}

function addCustomSubcategory(category, name) {
  const value = String(name || "").trim();
  if (!category || !value) return "";
  const existing = subcategoryInCategory(category, value);
  if (existing) return existing;
  const own = customSubcategories();
  state.settings.customSubcategories = { ...own, [category]: [...(Array.isArray(own[category]) ? own[category] : []), value] };
  return value;
}

// The category's own spelling of a subcategory ("Parkiranje" → "parkiranje"), or "" when it has none.
function subcategoryInCategory(category, subcategory) {
  const wanted = normalizeText(subcategory).trim();
  if (!wanted) return "";
  return subcategoriesFor(category).find((item) => normalizeText(item) === wanted) || "";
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
    ["subcategory", "subcategory-select", "Podkategorija"],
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
    ["subcategory", "subcategory-select", "Podkategorija"],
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
    ["subcategory", "subcategory-select", "Podkategorija"],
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
    { id: crypto.randomUUID(), date: iso(currentYear, currentMonth, 8), name: "Gorivo", amount: 120, category: "avto", subcategory: "gorivo", account: "Glavni bančni račun", kind: "variabilen", note: "" },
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
