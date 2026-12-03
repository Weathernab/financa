// Google Sheets sync: pending saves, requests, pull/push, freshness and conflicts.
"use strict";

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
