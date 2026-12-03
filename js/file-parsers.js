// Reading statement files: CSV, spreadsheet XML and legacy XLS.
"use strict";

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
