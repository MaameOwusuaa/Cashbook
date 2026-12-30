const enc = new TextEncoder(),
  text = new TextDecoder(),
  json = JSON.stringify;
let db,
  token,
  vault,
  base = [],
  opened = false,
  onlineReady = false,
  saving = false,
  syncing = false,
  dirty = false,
  retry,
  conflict,
  epoch = 0;
$("period").value = today().slice(0, 7);
const bytes64 = (b) => {
  let out = "";
  for (let i = 0; i < b.length; i += 16384)
    out += String.fromCharCode(...b.subarray(i, i + 16384));
  return btoa(out);
};
async function derive(password) {
  token = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", enc.encode("access:" + password)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  const raw = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  vault = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: enc.encode("conniecomes-cashbook-v1"),
      iterations: 600000,
    },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function seal(value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    vault,
    enc.encode(json(value)),
  );
  return bytes64(iv) + bytes64(new Uint8Array(payload));
}
async function unseal(payload) {
  try {
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    return JSON.parse(
      text.decode(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: bytes.slice(0, 12) },
          vault,
          bytes.slice(12),
        ),
      ),
    );
  } catch {
    throw Error("Unable to unlock records. Check the original password.");
  }
}
function disk(value) {
  return new Promise((resolve, reject) => {
    const txn = db.transaction("book", value ? "readwrite" : "readonly"),
      store = txn.objectStore("book");
    const r = value ? store.put(value, "vault") : store.get("vault");
    txn.oncomplete = () => resolve(r.result);
    txn.onabort = () =>
      reject(Error("Device storage failed. Back up your records."));
  });
}
async function api(body) {
  const localApi =
    ["localhost", "127.0.0.1"].includes(location.hostname) &&
    location.port !== "8000";
  const r = await fetch(
    localApi ? "http://127.0.0.1:8000/api/book" : "/api/book",
    {
      method: "POST",
      cache: "no-store",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: json(body),
      signal: AbortSignal.timeout(45000),
    },
  );
  const v = await r.json().catch(() => ({}));
  if (!r.ok || (!v.ok && !Object.hasOwn(v, "value")))
    throw Error(v.error || "Sync unavailable. Check hosting settings.");
  return v;
}
function status(msg = "") {
  $("mode").textContent = dirty
    ? "Pending sync"
    : onlineReady
      ? "Synced"
      : "Offline";
  $("intro").textContent =
    msg ||
    (dirty
      ? "Saved on this device. Waiting to sync."
      : onlineReady
        ? "Saved on this device and in the cloud."
        : "Working offline. Reconnect to sync.");
}
async function commit(rows, baseline) {
  if (saving) throw Error("Saving another change. Please try again.");
  saving = true;
  try {
    await disk(await seal({ rows, baseline }));
    data = rows;
    base = baseline;
    epoch++;
    dirty = json(rows) !== json(baseline);
    render();
    status();
  } finally {
    saving = false;
  }
}
async function persist(next) {
  if (conflict) throw Error("Resolve the sync conflict first.");
  await commit(next, base);
  queueSync();
}
function queueSync(ms = 650) {
  clearTimeout(retry);
  retry = setTimeout(sync, ms);
}
function showConflict(local, remote) {
  conflict = { local, remote };
  const box = $("warning");
  const summary = (r) =>
    [
      describe(r),
      r.note,
      breakdown(r),
      r.deleted ? "Deleted: " + r.deleted.reason : "Active",
      r.edits?.at(-1)?.reason,
    ]
      .filter(Boolean)
      .join(" • ");
  box.replaceChildren();
  line(box, "h3", "One entry changed on two devices");
  line(box, "p", "Here: " + summary(local));
  line(box, "p", "Cloud: " + summary(remote));
  for (const keep of [true, false]) {
    const button = line(
      box,
      "button",
      keep ? "Keep this device’s entry" : "Use cloud entry",
    );
    button.onclick = async () => {
      try {
        const replace = (rows) => [
          ...rows.filter((r) => r.id !== local.id),
          remote,
        ];
        await commit(keep ? data : replace(data), replace(base));
        conflict = null;
        box.replaceChildren();
        queueSync(0);
      } catch (e) {
        alert(e.message);
      }
    };
  }
  status("Resolve the two versions above to finish syncing.");
}
function editing() {
  return !!document.querySelector("dialog[open]");
}
async function sync() {
  if (!opened || syncing || saving || conflict) return;
  if (editing()) {
    queueSync(4000);
    return;
  }
  if (!navigator.onLine) {
    onlineReady = false;
    status();
    return;
  }
  syncing = true;
  const start = epoch;
  const stale = () => epoch !== start || saving || editing();
  try {
    const { etag, value } = await api({ action: "read" });
    if (!value && base.length)
      throw Error(
        "Cloud copy missing. Local records preserved. Check the site before continuing.",
      );
    const remote = value ? await unseal(value) : [];
    if (!Array.isArray(remote)) throw Error("Cloud data unavailable.");
    if (stale()) {
      queueSync();
      return;
    }
    const old = new Map(base.map((r) => [r.id, r])),
      merged = new Map(remote.map((r) => [r.id, r]));
    for (const r of data) {
      const previous = old.get(r.id),
        cloud = merged.get(r.id);
      if (previous && !cloud)
        throw Error("Cloud copy is incomplete. Back up and check your site.");
      if (json(previous) === json(r)) continue;
      if (cloud && json(cloud) !== json(previous) && json(cloud) !== json(r)) {
        showConflict(r, cloud);
        return;
      }
      merged.set(r.id, r);
    }
    const rows = [...merged.values()];
    if (json(rows) !== json(remote)) {
      const payload = await seal(rows);
      if (stale()) {
        queueSync();
        return;
      }
      await api({ action: "save", etag, value: payload });
    }
    onlineReady = true;
    if (stale()) {
      queueSync();
      return;
    }
    if (dirty || json(rows) !== json(data)) await commit(rows, rows);
    status();
  } catch (e) {
    onlineReady = false;
    status(
      (dirty ? "Changes pending. " : "") +
        (e instanceof TypeError
          ? "Cannot connect. Retrying automatically."
          : e.message),
    );
  } finally {
    syncing = false;
    if (dirty && !conflict) queueSync(epoch !== start ? 900 : 90000);
  }
}
$("login").onsubmit = async (e) => {
  e.preventDefault();
  $("unlock").disabled = true;
  $("info").textContent = "Opening cashbook…";
  try {
    await derive($("pass").value);
    const saved = await disk();
    if (saved) {
      const { rows, baseline } = await unseal(saved);
      data = rows;
      base = baseline;
      dirty = json(rows) !== json(baseline);
    } else {
      const { value } = await api({ action: "read" });
      const rows = value ? await unseal(value) : [];
      onlineReady = true;
      await commit(rows, rows);
    }
    $("pass").value = "";
    opened = true;
    $("gate").hidden = true;
    $("desk").hidden = false;
    render();
    status();
    if (saved) sync();
  } catch (err) {
    $("info").textContent =
      err instanceof TypeError
        ? "First sign-in needs a connection to the server."
        : err.message;
  } finally {
    $("unlock").disabled = false;
  }
};
$("refresh").onclick = sync;
$("lock").onclick = () => {
  if (!saving) location.reload();
};
window.addEventListener("online", () => queueSync(50));
window.addEventListener("offline", () => {
  onlineReady = false;
  status();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && opened) queueSync(200);
});
async function prepare() {
  if (!isSecureContext || !navigator.locks || !("serviceWorker" in navigator))
    throw Error(
      "Open the HTTPS site in Chrome, or use the local development server.",
    );
  await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  await navigator.locks.request(
    "conniecomes-book",
    { ifAvailable: true },
    async (lock) => {
      if (!lock) {
        $("info").textContent = "Close the other cashbook tab and reload.";
        return;
      }
      const req = indexedDB.open("ConniecomesPrivate", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("book");
      req.onsuccess = () => {
        db = req.result;
        $("unlock").disabled = false;
        $("info").textContent =
          "Use your salon password. First sign-in on each device requires internet.";
      };
      req.onerror = () => {
        $("info").textContent = "Enable browser storage and reload.";
      };
      await new Promise(() => {});
    },
  );
}
prepare().catch((e) => ($("info").textContent = e.message));
