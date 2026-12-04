// Import: duplicates, transfers, categorization rules, statement reconciliation, confirm and undo.
"use strict";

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
        const sides = transferSides(record).map(normalizeText);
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
    return SAVINGS_TEXT.test(text);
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
    && transferSides(item).map(normalizeText).includes(savings)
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
  // withPAY can be to or from anyone for anything: no rule decides it, the user does.
  if (isWithPayText(description)) {
    return amount > 0
      ? { category: isCategoryHidden(REIMBURSEMENT_CATEGORY) ? "prihodki" : REIMBURSEMENT_CATEGORY, subcategory: "", confidence: "low", source: "withPAY" }
      : { category: "za pregled", subcategory: "", confidence: "low", source: "withPAY" };
  }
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
  const matched = matchRule(text, SYSTEM_EXPENSE_RULES);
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

// Expense categories from payment texts; the first rule that matches wins (so specific ones come first).
const SYSTEM_EXPENSE_RULES = [
  rule("investicije", "broker", "medium", "ibkr", "interactive brokers", "trading 212", "trade republic", "revolut trading", "broker", "investment"),
  rule("investicije", "crypto", "medium", "binance", "coinbase", "kraken", "crypto"),
  rule("investicije", "ETF", "medium", "etf", "vwce", "stock", "delnice", "dividend", "dividende"),
  rule("davki", "dohodnina", "high", "furs", "finančna uprava", "dohodnina", "davek", "davki", "edavki", "durs"),
  rule("davki", "kapitalski dobički", "high", "kapitalski dobiček"),
  rule("davki", "prispevki", "high", "prispevki"),
  rule("davki", "globe", "high", "globa", "kazen"),
  rule("davki", "upravne takse", "high", "upravna taksa"),
  rule("avto", "gorivo", "high", "petrol", "omv", "shell", "mol", "ina", "eni", "agip", "tifon", "q max", "bs", "bencinski servis", "gas station", "service station", "fuel", "diesel", "petrol station"),
  rule("hrana", "pekarna", "high", "pekarna", "bakery", "mlinotest"),
  rule("hrana", "živila", "high", "spar", "interspar", "mercator", "lidl", "hofer", "plodine", "konzum", "kaufland", "eurospin", "tuš", "tus", "e.leclerc", "leclerc", "jager", "fama", "market", "supermarket", "grocery", "živila", "zivila", "mesnica", "ribarnica"),
  rule("študij", "šolnina in fakulteta", "high", "fakulteta", "fakultet", "univerza", "university", "faculty", "šolnina", "solnina", "tuition", "vpisnina", "kotizacija", "študij", "studij"),
  rule("študij", "gradivo in tečaji", "high", "učbenik", "ucbenik", "skripta", "skripte", "coursera", "udemy", "edx"),
  rule("nega", "drogerija", "high", "drogerie", "drogerija", "muller", "mueller", "douglas", "sephora", "notino", "lush", "rossmann", "parfumerija", "parfumeri", "cosmetics", "kozmetika", "kozmeticn"),
  rule("nega", "frizer", "high", "frizer", "frizerski", "barber", "manikura", "pedikura", "beauty salon", "kozmeticni salon"),
  rule("restavracije/kava", "dostava", "high", "wolt", "glovo", "ehrana", "bolt food", "uber eats"),
  rule("restavracije/kava", "restavracija", "high", "mcdonald", "burger king", "kfc", "subway", "restaurant", "restavracija", "gostilna", "pizzeria", "pizzerija", "kebab", "sushi", "grill", "fast food", "slaščičarna", "okrepčevalnica"),
  rule("restavracije/kava", "kava/bar", "medium", "bar", "cafe", "café", "coffee", "kavarna", "bistro", "pub"),
  rule("potovanja", "najem vozila", "high", "rent a car", "rent-a-car", "car rental", "sixt", "hertz", "europcar", "avis"),
  rule("stanovanje", "najemnina", "high", "najemnina", "rent"),
  rule("stanovanje", "stroški bloka", "high", "upravnik", "spl", "domplan", "komunala", "snaga", "voka"),
  rule("stanovanje", "elektrika", "high", "elektro", "ece", "gen-i", "petrol elektrika", "energetika"),
  rule("stanovanje", "voda", "high", "vodovod", "kanalizacija"),
  rule("stanovanje", "internet", "medium", "internet", "telemach", "telekom", "t-2", "a1"),
  rule("stanovanje", "oprema doma", "medium", "ikea", "jysk", "harvey norman", "lesnina", "home", "furniture", "pohištvo"),
  rule("stanovanje", "vzdrževanje", "medium", "merkur", "bauhaus", "obi"),
  rule("avto", "servis", "medium", "avtoservis", "servis", "vulkanizer", "gume", "pnevmatike", "tyre", "tires", "mehanik", "avtodeli", "autodoc", "bartog", "gmt", "euroton", "motoroil", "olje", "filter", "battery", "akumulator"),
  rule("avto", "parkiranje", "high", "parking", "parkirišče", "parkirnina", "easypark", "parkme", "urbana", "parkomat", "garage"),
  rule("avto", "cestnina", "high", "dars", "vinjeta", "toll", "cestnina"),
  rule("avto", "registracija", "high", "registracija vozila", "tehnični pregled", "tehnicni pregled"),
  rule("avto", "pranje", "high", "avtopralnica", "car wash", "pranje vozila"),
  rule("zavarovanja", "", "high", "triglav", "generali", "sava", "vzajemna", "adriatic slovenica", "grawe", "allianz", "wiener", "zavarovalnica", "insurance", "premija"),
  rule("naročnine", "telefon", "high", "telekom", "a1", "telemach", "t-2", "bob", "hot", "mobilna naročnina", "phone bill"),
  rule("naročnine", "programi/AI", "high", "chatgpt", "openai", "anthropic", "claude", "microsoft", "adobe", "canva", "notion", "dropbox", "google workspace", "github", "cursor", "figma", "clickup"),
  rule("naročnine", "streaming", "high", "netflix", "spotify", "youtube", "disney", "hbo", "max", "amazon prime", "apple", "icloud", "google"),
  rule("naročnine", "domena", "high", "domena", "domain", "godaddy", "namecheap", "hostinger"),
  rule("šport", "golf", "high", "golf", "cubo", "arboretum golf"),
  rule("šport", "tenis", "high", "tenis", "tennis"),
  rule("šport", "odbojka", "high", "odbojka", "odbojkarski", "volleyball", "volley"),
  rule("šport", "fitnes", "high", "fitnes", "fitness", "gym", "vadba"),
  rule("šport", "smučanje", "medium", "ski", "smučanje", "smuči", "smucanje", "smuci"),
  rule("šport", "oprema", "medium", "šport", "sport", "decathlon", "hervis", "intersport", "extreme vital", "elan", "karta", "članarina", "klub"),
  rule("zdravje", "lekarna", "high", "lekarna", "pharmacy", "apoteka"),
  rule("zdravje", "zdravnik", "high", "zdravnik", "ambulanta", "zdravstveni dom", "specialist", "medical", "clinic"),
  rule("zdravje", "zobozdravnik", "high", "zobozdravnik", "dentist", "dental"),
  rule("zdravje", "optika", "medium", "optika", "okulist"),
  rule("oblačila", "oblačila", "high", "zara", "h&m", "reserved", "about you", "zalando", "bestsecret", "peek & cloppenburg", "primark", "mango", "bershka", "pull&bear", "stradivarius", "clothing", "fashion"),
  rule("oblačila", "obutev", "high", "mass", "humanic", "deichmann", "nike", "adidas", "foot locker", "shoes", "obutev"),
  rule("potovanja", "nastanitev", "high", "booking", "airbnb", "hotel", "hostel", "apartment", "apartma"),
  rule("potovanja", "letalske karte", "high", "ryanair", "wizz air", "easyjet", "lufthansa", "turkish airlines", "austrian"),
  rule("prevoz", "taksi/Bolt", "medium", "uber", "bolt", "taxi", "taksi"),
  rule("prevoz", "javni prevoz", "medium", "slovenske zeleznice", "slovenske železnice", "arriva", "nomago", "lpp"),
  rule("potovanja", "prevoz na potovanju", "medium", "flixbus", "goopti", "airport", "letališče"),
  rule("potovanja", "", "medium", "collegium", "kompas", "turistična agencija", "travel"),
  rule("orodje/oprema", "orodje", "medium", "hilti", "makita", "dewalt", "bosch", "milwaukee", "metabo", "unior", "stihl", "husqvarna", "tool", "tools", "orodje", "vijaki", "svedri", "brusilka", "bormašina", "vrtalnik", "zaščitna oprema", "rokavice"),
  rule("orodje/oprema", "material", "medium", "topdom", "m tehnika", "gradbeni material", "beton", "cement", "siporeks", "ytong"),
  rule("orodje/oprema", "elektronika", "medium", "big bang", "mimovrste", "elektronika", "electronics"),
  rule("bančni stroški", "provizija", "high", "fee", "commission", "provizija", "exchange fee", "card fee", "revolut fee", "bank charge"),
  rule("bančni stroški", "menjava valute", "high", "currency exchange"),
  rule("bančni stroški", "naročnina", "medium", "subscription fee"),
  rule("darila", "", "medium", "darilo", "gift", "cvetličarna", "flowers", "birthday", "rojstni dan", "bon", "voucher"),
  rule("prosti čas", "kino", "high", "kino", "cinema", "cineplexx", "kolosej"),
  rule("prosti čas", "dogodki", "medium", "eventim", "mojekarte", "koncert", "festival"),
  rule("prosti čas", "igre", "medium", "steam", "playstation", "xbox", "nintendo", "game", "gaming"),
  rule("prosti čas", "zabava", "low", "klub", "party", "bowling", "escape room"),
];

// The subcategory of a record whose category is set by hand: what the rules above say for its text
// when they point to that category, else the old subcategory if the new category has it.
function subcategoryForCategory(description, category, previous = "") {
  const matched = matchRule(description, SYSTEM_EXPENSE_RULES);
  if (matched?.category === category && matched.subcategory) return matched.subcategory;
  return subcategoryInCategory(category, previous);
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
  // A payment filed under a retired category goes where that category went (online shops: to review).
  const retired = RETIRED_EXPENSE_CATEGORIES[found.category];
  if (found.category === "spletni nakupi") return null;
  const category = retired ? retired.category : found.category;
  const subcategory = retired?.subcategory || (retired ? subcategoryInCategory(category, found.subcategory) : found.subcategory || "");
  return { category, subcategory, confidence: "medium", source: `podobno prejšnji: ${token}` };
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
  const fromAccount = findExpenseAccount(tx.account) || accountByCanonicalKey("banka");
  return importedManagedTransfer(tx, sourceLabel, importId, fromAccount, roundUpSavingsAccount(), "withSAVE",
    "Samodejni prenos z bančnega računa na varčevalni račun.", { label: "withSAVE", arrow: "→" });
}

const REVOLUT_SAVINGS_KEY = "revolut_varcevanje";
const REVOLUT_SAVINGS_NAME = "Revolut varčevanje";
// Words of a savings transfer's text (vault, pocket, savings account).
const SAVINGS_TEXT = /(savings|vault|pocket|varcevanj)/;

// Revolut exports savings ("Deposit", vaults, pockets) in the same CSV as the main account ("Current").
function isSavingsProduct(product) {
  return /(deposit|savings|vault|pocket|varcevanj)/.test(normalizeText(product));
}

function revolutSavingsAccount() {
  return (state.accounts || []).find((account) => account.setupKey === REVOLUT_SAVINGS_KEY) || null;
}

function isPocketTransfer(tx) {
  if (!normalizeText(tx.kind).includes("transfer")) return false;
  return isSavingsProduct(tx.product) || SAVINGS_TEXT.test(normalizeText(tx.description));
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

// A transfer between two own accounts made from a statement row, with its balance effect.
function importedManagedTransfer(tx, sourceLabel, importId, fromAccount, toAccount, subcategory, note, { label = "Prenos", arrow = "->" } = {}) {
  const amount = Math.abs(Number(tx.amount || 0));
  if (!fromAccount || !toAccount || fromAccount.id === toAccount.id || amount <= 0) return null;
  const transfer = {
    id: crypto.randomUUID(),
    date: tx.date,
    description: tx.description || `${label}: ${fromAccount.name} ${arrow} ${toAccount.name}`,
    amount,
    currency: tx.currency || "EUR",
    category: "interni transfer",
    subcategory,
    account: `${fromAccount.name} ${arrow} ${toAccount.name}`,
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
  changeBalances([fromAccount.id, -amount], [toAccount.id, amount]);
  return transfer;
}

// A move between Revolut and its savings account (one row of the pair makes it).
function importedPocketTransfer(tx, sourceLabel, importId, savingsAccount) {
  const revolut = accountByCanonicalKey("revolut");
  const toSavings = isSavingsProduct(tx.product) ? tx.amount > 0 : tx.amount < 0;
  const transfer = importedManagedTransfer(tx, sourceLabel, importId,
    toSavings ? revolut : savingsAccount, toSavings ? savingsAccount : revolut,
    "Revolut ↔ varčevanje", "Prenos med Revolut računom in varčevanjem.");
  if (transfer) transfer.importKey = transactionKey(tx);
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
  const names = transferSides(transfer);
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
  changeBalances([adjustment.adjustmentAccountId, -impact]);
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
      changeBalances([adjustment.adjustmentAccountId, Number(adjustment.balanceImpact || 0)]);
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
    changeBalances([account.id, difference]);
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
    // A move between own accounts becomes a transfer with both balances (each maker checks its own kind).
    const ownTransfer = (tx.pocket === "create" && importedPocketTransfer(tx, sourceLabel, importId, savings.account))
      || (tx.status === "interni transfer" && (importedSavingsTransfer(tx, sourceLabel, importId)
        || importedRevolutTransfer(tx, sourceLabel, importId)
        || importedCashWithdrawalTransfer(tx, sourceLabel, importId)));
    if (ownTransfer) {
      transactionRows.push(ownTransfer);
      skippedTransfers++;
      continue;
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
    .map((tx) => categoryRuleFrom(tx, suggestRuleKeyword(tx.description)))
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
  state.categoryRules = [categoryRuleFrom(tx, keyword), ...(state.categoryRules || [])];
  save();
  render();
}

// A learned rule: payments with this word get the transaction's category.
function categoryRuleFrom(tx, keyword) {
  return {
    id: crypto.randomUUID(),
    keyword,
    category: tx.category,
    subcategory: tx.subcategory || "",
    appliesTo: Number(tx.amount) < 0 ? "stroški" : "prihodki",
    createdAt: new Date().toISOString().slice(0, 10),
  };
}

// Words that say nothing about the shop: a rule on them would catch unrelated payments
// ("LJUBLJANA" → every shop in Ljubljana, "TRANSFER" → money from people, "PLAČANO" → every withPAY).
const RULE_IGNORED_WORDS = new Set([
  "card", "payment", "pos", "revolut", "transaction", "trgovina", "placilo", "nakup", "transfer", "from", "placano", "withpay",
  "ljubljana", "maribor", "celje", "koper", "kranj", "slovenija", "slovenia", "dublin", "ireland",
]);

// A withPAY payment (PLAČANO Z #WITHPAY) can go to anyone for anything: it gives no rule and no match.
function isWithPayText(description) {
  return normalizeText(description).includes("withpay");
}

function suggestRuleKeyword(description) {
  if (isWithPayText(description)) return "";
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
