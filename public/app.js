const $ = (id) => document.getElementById(id),
  today = () => new Date().toLocaleDateString("sv-SE"),
  money = (n) =>
    (n / 100).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
const cats = {
  Income: [
    "Hair styling",
    "Braids",
    "Wash & treatment",
    "Relaxing",
    "Colouring",
    "Wig installation",
    "Custom wig sale",
    "Other income",
  ],
  Expense: [
    "Fixed salary",
    "Wig materials",
    "Hair products",
    "Rent",
    "Utilities",
    "Equipment",
    "Maintenance",
    "Transport",
    "Marketing",
    "Other expense",
  ],
};
let data = [],
  visible = [],
  kind,
  id,
  currentTab = "stock",
  stockReceipt = false;
const cost = (m) => Math.round(m.qty * m.price),
  gh = (n) => "GH₵ " + money(n);
function breakdown(x) {
  return (x.materials || [])
    .map(
      (m) =>
        m.name +
        " · " +
        m.qty +
        " " +
        m.unit +
        (m.qty > 1 && m.unit.length > 2 ? "s" : "") +
        " × " +
        gh(m.price) +
        " = " +
        gh(cost(m)),
    )
    .join("\n");
}
function snapshot(x) {
  return {
    charge: x.charge || 0,
    day: x.day,
    kind: x.kind,
    category: x.category,
    amount: x.amount,
    method: x.method,
    note: x.note,
    materials: x.materials || [],
  };
}
function line(parent, tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}
function addMaterial(m = {}) {
  const box = line($("items"), "div", "");
  box.className = "item";
  box.innerHTML =
    '<label>Material<input class=mat list=names required maxlength=80 pattern=".*\\S.*" placeholder="e.g. Braiding extensions"></label><div class=grid><label>Quantity<input class=qty type=number required min=.01 max=9999 step=.01></label><label>Unit<select class=unit><option>pack</option><option>bundle</option><option>piece</option><option>g</option><option>ml</option><option>unit</option></select></label><label>Cost/unit GH₵<input type=number class=price required min=0 step=.01 max=999999></label></div><section><span></span><button type=button>Remove</button></section>';
  box.querySelector(".mat").value = m.name || "";
  box.querySelector(".qty").value = m.qty || 1;
  box.querySelector(".unit").value = m.unit || "pack";
  box.querySelector(".price").value = m.price == null ? "" : m.price / 100;
  box.querySelector("button").onclick = () => {
    box.remove();
    preview();
  };
  box.oninput = preview;
  preview();
  if (!m.name) box.querySelector("input").focus();
}
function materials() {
  return Array.from($("items").children, (b) => ({
    name: b.querySelector(".mat").value.trim(),
    qty: Number(b.querySelector(".qty").value),
    unit: b.querySelector(".unit").value,
    price: Math.round(Number(b.querySelector(".price").value) * 100),
  }));
}
function figures() {
  const amt = Math.round(Number($("amount").value) * 100),
    charge =
      kind === "Income" ? Math.round(Number($("charge").value) * 100) : 0;
  const feeMode = kind === "Income" && $("modePrice").value === "fee";
  const amount = amt + (feeMode ? charge : 0);
  return { amount, charge, fee: amount - charge, feeMode };
}
function splitText(x) {
  return (
    "Service " +
    gh(x.amount - (x.charge || 0)) +
    " + materials " +
    gh(x.charge || 0)
  );
}
function preview() {
  const ms = materials();
  let total = 0;
  ms.forEach((m, i) => {
    total += cost(m);
    $("items").children[i].querySelector("span").textContent = gh(cost(m));
  });
  if (stockReceipt)
    $("amount").value = total ? (total / 100).toFixed(2) : "";
  const { amount, charge, fee, feeMode } = figures();
  $("amountLabel").textContent =
    stockReceipt
      ? "Stock purchase total (GH₵)"
      : kind === "Expense"
      ? "Amount spent (GH₵)"
      : feeMode
        ? "Service fee only (GH₵)"
        : "Total received (GH₵)";
  $("amount").min = feeMode ? "0" : "0.01";
  $("hint").textContent = feeMode
    ? "This charge will be added to the service fee."
    : "This charge is part of the total above.";
  $("amount").setCustomValidity(
    stockReceipt && ms.length && total <= 0
      ? "Stock purchase total must be greater than GH₵0."
      : "",
  );
  const error =
    fee < 0
      ? "Materials charge cannot exceed the total received."
      : amount > 99999999999
        ? "Total exceeds the allowed maximum."
        : feeMode && amount === 0
          ? "Enter a service fee or materials charge."
          : "";
  $("charge").setCustomValidity(error);
  $("split").textContent =
    kind === "Income"
      ? error || splitText({ amount, charge }) + "\nTotal income  " + gh(amount)
      : "";

  $("estimate").textContent = ms.length
    ? stockReceipt
      ? "Stock received value " + gh(total)
      : "Salon cost " +
        gh(total) +
        ($("amount").value ? "\nAfter salon cost " + gh(amount - total) : "")
    : "";
}
$("amount").oninput = preview;
$("charge").oninput = preview;
$("modePrice").onchange = preview;
function review() {
  const edits = data
    .flatMap((r) => (r.edits || []).map((e) => ({ r, e })))
    .sort((a, b) => b.e.at.localeCompare(a.e.at));
  $("edits").replaceChildren();
  $("nedit").textContent = edits.length;
  if (!edits.length) $("edits").textContent = "No edits yet.";
  const fields = (x) => ({
    Date: x.day,
    Description: x.category,
    Amount: gh(x.amount),
    "Materials charged": gh(x.charge || 0),
    "Service fee": x.kind === "Income" ? gh(x.amount - (x.charge || 0)) : "—",
    "Paid by": x.method,
    Notes: x.note || "—",
    Materials: breakdown(x) || "—",
  });
  for (const { r, e } of edits) {
    const box = line($("edits"), "div", "");
    box.className = "log";
    line(box, "strong", e.after.category + (r.deleted ? " (deleted)" : ""));
    line(box, "small", new Date(e.at).toLocaleString("en-GB"));
    line(box, "p", "Reason: " + e.reason);
    const before = fields(e.before),
      after = fields(e.after);
    for (const f in before)
      if (before[f] !== after[f])
        line(box, "p", f + " · " + before[f] + " → " + after[f]);
    const details = line(box, "details", "");
    line(details, "summary", "Original entry and revision");
    for (const [label, v] of [
      ["Original", r.edits[0].before],
      ["Before this edit", e.before],
      ["After this edit", e.after],
    ]) {
      line(
        details,
        "p",
        label +
          "\n" +
          [describe(v), v.note, breakdown(v)].filter(Boolean).join("\n"),
      );
    }
  }
  const services = visible.filter((x) => x.kind === "Income" && x.charge);
  $("charged").textContent = gh(services.reduce((a, x) => a + x.charge, 0));
  $("chargeRows").replaceChildren();
  for (const x of services) {
    const row = line($("chargeRows"), "section", "");
    line(row, "span", x.day + " · " + x.category);
    line(row, "span", gh(x.charge));
  }
  if (!services.length)
    $("chargeRows").textContent = "No materials charges for this period.";
  const groups = new Map();
  let total = 0;
  for (const x of visible.filter((r) => r.kind === "Income"))
    for (const m of x.materials || []) {
      const key = m.name.toLowerCase() + "|" + m.unit;
      if (!groups.has(key))
        groups.set(key, { name: m.name, unit: m.unit, q: 0, v: 0 });
      const g = groups.get(key);
      g.q += Math.round(m.qty * 100);
      g.v += cost(m);
      total += cost(m);
    }
  $("usage").replaceChildren();
  $("used").textContent = gh(total);
  for (const g of groups.values()) {
    const row = line($("usage"), "section", "");
    line(
      row,
      "span",
      g.name +
        " · " +
        g.q / 100 +
        " " +
        g.unit +
        (g.q > 100 && g.unit.length > 2 ? "s" : ""),
    );
    line(row, "span", gh(g.v));
  }
  if (!groups.size)
    $("usage").textContent =
      "Add materials when recording income to see usage here.";
}
function quantity(q) {
  return String(Number((q / 100).toFixed(2)));
}
function renderStock() {
  const groups = new Map();
  for (const x of data) {
    if (x.deleted || !["Income", "Expense"].includes(x.kind)) continue;
    const direction = x.kind === "Expense" ? 1 : -1;
    for (const m of x.materials || []) {
      const key = m.name.trim().toLowerCase() + "|" + m.unit;
      if (!groups.has(key))
        groups.set(key, {
          name: m.name.trim(),
          unit: m.unit,
          received: 0,
          used: 0,
        });
      const group = groups.get(key);
      const qty = Math.round(m.qty * 100);
      if (direction > 0) group.received += qty;
      else group.used += qty;
    }
  }
  $("stockRows").replaceChildren();
  $("stockEmpty").hidden = groups.size > 0;
  for (const group of [...groups.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const row = $("stockRows").insertRow();
    row.insertCell().textContent = group.name;
    row.insertCell().textContent = group.unit;
    row.insertCell().textContent = quantity(group.received);
    row.insertCell().textContent = quantity(group.used);
    const available = row.insertCell();
    available.textContent = quantity(group.received - group.used);
    if (group.received < group.used) {
      available.className = "negative-stock";
      available.setAttribute("aria-label", "Below zero: " + available.textContent);
    }
  }
}
function renderTransactions() {
  const type = currentTab === "Income" ? "Income" : "Expense";
  $("transactionTitle").textContent = type === "Income" ? "Income" : "Expenses";
  $("addIncome").hidden = type !== "Income";
  $("addExpense").hidden = type !== "Expense";
  const rows = visible.filter((x) => x.kind === type);
  $("rows").replaceChildren();
  $("empty").hidden = !!rows.length;
  $("empty").textContent =
    type === "Income"
      ? "No income entries for this month. Choose Add Income to get started."
      : "No expense entries for this month. Choose Add Expense to get started.";
  for (const x of rows) {
    let row = $("rows").insertRow();
    row.insertCell().textContent = x.day;
    let c = row.insertCell();
    c.textContent = x.category;
    c.appendChild(document.createElement("small")).textContent = x.note;
    if (x.charge) line(c, "small", splitText(x));
    if (x.materials?.length) line(c, "small", breakdown(x));
    row.insertCell().textContent = x.method;
    let btn = row.insertCell().appendChild(document.createElement("button"));
    btn.textContent = (x.kind === "Income" ? "+" : "−") + money(x.amount);
    btn.style.color = x.kind === "Income" ? "#226444" : "#a34132";
    btn.onclick = () => openEntry(x.kind, x);
  }
}
function setTab(tab) {
  currentTab = tab;
  const stock = tab === "stock";
  $("stockPanel").hidden = !stock;
  $("transactionsPanel").hidden = stock;
  for (const button of document.querySelectorAll("[role=tab]")) {
    const selected = button.dataset.tab === tab;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  $("transactionsPanel").setAttribute(
    "aria-labelledby",
    tab === "Income" ? "incomeTab" : "expenseTab",
  );
  if (!stock) renderTransactions();
}
function validMaterials(ms) {
  return (
    ms === undefined ||
    (Array.isArray(ms) &&
      ms.every(
        (m) =>
          typeof m.name === "string" &&
          m.name.trim() &&
          m.name.length <= 80 &&
          ["pack", "bundle", "piece", "g", "ml", "unit"].includes(m.unit) &&
          Number.isFinite(m.qty) &&
          m.qty > 0 &&
          m.qty <= 9999 &&
          Number.isSafeInteger(m.price) &&
          m.price >= 0 &&
          m.price <= 99999900,
      ))
  );
}
function validSnapshot(v) {
  return (
    v &&
    (v.charge === undefined ||
      (Number.isSafeInteger(v.charge) &&
        v.charge >= 0 &&
        v.charge <= v.amount)) &&
    ["day", "kind", "category", "method", "note"].every(
      (k) => typeof v[k] === "string",
    ) &&
    Number.isSafeInteger(v.amount) &&
    validMaterials(v.materials)
  );
}

function render() {
  renderDeleted();
  let list = data
    .filter((x) => !x.deleted && x.day.startsWith($("period").value))
    .sort(
      (a, b) =>
        b.day.localeCompare(a.day) || (b.created || 0) - (a.created || 0),
    );
  let sum = (k, m) =>
      list.reduce(
        (s, x) => s + (x.kind === k && (!m || x.method === m) ? x.amount : 0),
        0,
      ),
    i = sum("Income"),
    e = sum("Expense");
  $("totals").innerHTML = [
    ["Net cash flow", i - e],
    ["Income", i],
    ["Expenses", e],
  ]
    .map(
      ([t, v]) =>
        "<article><small>" +
        t +
        "</small><b>GH₵ " +
        money(v) +
        "</b></article>",
    )
    .join("");
  visible = list;
  review();

  renderTransactions();
  renderStock();
}
$("period").oninput = render;
for (const tab of document.querySelectorAll("[role=tab]")) {
  tab.onclick = () => setTab(tab.dataset.tab);
  tab.onkeydown = (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...document.querySelectorAll("[role=tab]")];
    const index = tabs.indexOf(tab);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? tabs.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) %
            tabs.length;
    tabs[next].focus();
    setTab(tabs[next].dataset.tab);
  };
}
function openEntry(k, x, receiveStock = false) {
  kind = k;
  id = x?.id;
  stockReceipt = k === "Expense" && (receiveStock || !!x?.materials?.length);
  $("entry").reset();
  $("pricing").hidden = $("chargeLabel").hidden = k !== "Income";
  $("charge").disabled = k !== "Income";
  $("charge").value = x?.charge ? x.charge / 100 : "";
  $("title").textContent = (id ? "Edit " : "New ") + k.toLowerCase();
  $("del").hidden = !id;
  $("desc").textContent =
    k === "Income"
      ? "Service performed or item sold"
      : stockReceipt
        ? "Stock purchase description"
        : "Expense description";
  $("category").placeholder =
    k === "Income"
      ? "e.g. Waist-length knotless braids"
      : stockReceipt
        ? "e.g. Hair products"
        : "e.g. January salary";
  if (stockReceipt && !x) $("category").value = "Stock purchase";
  $("options").replaceChildren(
    ...[
      ...new Set([
        ...cats[k],
        ...(k === "Expense" ? ["Stock purchase"] : []),
        ...data
          .filter((r) => !r.deleted && r.kind === k)
          .map((r) => r.category),
      ]),
    ].map((c) => new Option(c, c)),
  );
  $("day").value = x?.day || today();
  if (x) {
    for (let f of ["category", "method", "note"]) $(f).value = x[f];
    $("amount").value = x.amount / 100;
  }
  $("amountLabel").textContent =
    k === "Income" ? "Amount received (GH₵)" : "Amount spent (GH₵)";
  $("why").hidden = !id;
  $("editReason").disabled = !id;
  $("supplies").hidden = k !== "Income" && !stockReceipt;
  $("materialHeading").textContent = stockReceipt
    ? "Stock received"
    : "Materials used (optional)";
  $("materialHelp").textContent = stockReceipt
    ? "Enter the quantity received and cost per unit. The calculated total is recorded as an expense."
    : "Enter what the salon spent per unit, separate from the client charge above. Record purchases separately as expenses. For a deposit and balance, add materials only once.";
  $("addMat").textContent = stockReceipt ? "＋ Add stock item" : "＋ Add material";
  $("amount").readOnly = stockReceipt;
  $("items").replaceChildren();
  $("names").replaceChildren(
    ...[
      ...new Set([
        "Braiding extensions",
        "Curls",
        ...data.flatMap((r) => (r.materials || []).map((m) => m.name)),
      ]),
    ].map((v) => new Option(v, v)),
  );
  for (const m of x?.materials || []) addMaterial(m);
  if (stockReceipt && !x?.materials?.length) addMaterial();
  preview();
  $("popup").showModal();
  $("popup").scrollTop = 0;
}
function openStockEntry() {
  openEntry("Expense", null, true);
}
async function change(x) {
  x.materials = materials();
  if (id) {
    const old = data.find((r) => r.id === id),
      before = snapshot(old),
      after = snapshot(x);
    if (JSON.stringify(before) === JSON.stringify(after)) {
      alert("No changes to save.");
      return;
    }
    x.edits = [
      ...(old.edits || []),
      {
        before,
        after,
        reason: $("editReason").value.trim(),
        at: new Date().toISOString(),
      },
    ];
  }
  let next = data.filter((r) => r.id !== id);
  if (x)
    next.push({
      ...x,
      id: id || crypto.randomUUID(),
      created: data.find((r) => r.id === id)?.created || Date.now(),
    });
  await persist(next);
  if (x) $("period").value = x.day.slice(0, 7);
  render();
  $("popup").close();
}
$("entry").onsubmit = async (ev) => {
  ev.preventDefault();
  $("save").disabled = true;
  try {
    await change({
      kind,
      day: $("day").value,
      category: $("category").value.trim(),
      amount: figures().amount,
      charge: figures().charge,
      method: $("method").value,
      note: $("note").value,
    });
  } catch (e) {
    alert(e);
  } finally {
    $("save").disabled = false;
  }
};
function describe(r) {
  return (
    r.day +
    " · " +
    r.category +
    " · " +
    r.kind +
    " · GH₵ " +
    money(r.amount) +
    " · " +
    r.method +
    (r.charge ? " · " + splitText(r) : "")
  );
}
$("del").onclick = () => {
  $("summary").textContent = describe(data.find((r) => r.id === id));
  $("reason").value = "";
  $("removeBox").showModal();
};
$("removeForm").onsubmit = async (ev) => {
  ev.preventDefault();
  const reason = $("reason").value.trim();
  if (!reason) return;
  try {
    await persist(
      data.map((r) =>
        r.id === id
          ? { ...r, deleted: { reason, at: new Date().toISOString() } }
          : r,
      ),
    );
    $("removeBox").close();
    $("popup").close();
    render();
  } catch (e) {
    alert(e);
  }
};
function renderDeleted() {
  const items = data
    .filter((x) => x.deleted)
    .sort((a, b) => Date.parse(b.deleted.at) - Date.parse(a.deleted.at));
  $("count").textContent = items.length;
  $("archive").replaceChildren();
  if (!items.length) $("archive").textContent = "No deleted entries.";
  for (const x of items) {
    const row = $("archive").appendChild(document.createElement("section"));
    const box = row.appendChild(document.createElement("div"));
    box.textContent = describe(x);
    if (x.materials?.length) line(box, "small", breakdown(x));
    if (x.note)
      box.appendChild(document.createElement("small")).textContent = x.note;
    box.appendChild(document.createElement("p")).textContent =
      "Reason: " + x.deleted.reason;
    box.appendChild(document.createElement("small")).textContent =
      "Deleted " + new Date(x.deleted.at).toLocaleString("en-GB");
    const restore = row.appendChild(document.createElement("button"));
    restore.textContent = "Restore";
    restore.onclick = async () => {
      try {
        const { deleted, ...record } = x;
        await persist(data.map((r) => (r.id === x.id ? record : r)));
        $("period").value = x.day.slice(0, 7);
        render();
      } catch (e) {
        alert(e);
      }
    };
  }
}
function backupAll() {
  downloadFile("Conniecomes-" + today() + ".json", JSON.stringify(data));
  $("backup").textContent = "Keep the downloaded backup file in a safe place.";
}
function downloadFile(name, content) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function csv() {
  downloadFile(
    "Transactions.csv",
    "\uFEFFDate,Type,Category,Amount GHS,Method,Notes,Materials,Material cost GHS,Materials charged GHS,Service fee GHS\r\n" +
      visible
        .map((x) =>
          [
            x.day,
            x.kind,
            x.category,
            (x.amount / 100).toFixed(2),
            x.method,
            x.note,
            breakdown(x),
            (
              (x.materials || []).reduce((a, m) => a + cost(m), 0) / 100
            ).toFixed(2),
            ((x.charge || 0) / 100).toFixed(2),
            x.kind === "Income"
              ? ((x.amount - (x.charge || 0)) / 100).toFixed(2)
              : "",
          ]
            .map(
              (v) =>
                '"' +
                v.replace(/^([\s]*[=+@-])/, "'$1").replaceAll('"', '""') +
                '"',
            )
            .join(","),
        )
        .join("\r\n"),
  );
}
$("file").onchange = async (ev) => {
  try {
    if (!onlineReady) throw Error("Sync online before restoring a backup.");
    if (data.length)
      throw Error("Import requires an empty ledger to avoid duplicates.");
    let entries = JSON.parse(await ev.target.files[0].text());
    if (
      !Array.isArray(entries) ||
      !entries.every(
        (x) =>
          validSnapshot(x) &&
          (!x.edits ||
            (Array.isArray(x.edits) &&
              x.edits.every(
                (e) =>
                  typeof e.reason === "string" &&
                  typeof e.at === "string" &&
                  Number.isFinite(Date.parse(e.at)) &&
                  validSnapshot(e.before) &&
                  validSnapshot(e.after),
              ))) &&
          ["Income", "Expense"].includes(x.kind) &&
          typeof x.category === "string" &&
          x.category.trim() &&
          x.category.length <= 160 &&
          (!x.deleted ||
            (typeof x.deleted.reason === "string" &&
              x.deleted.reason.trim() &&
              Number.isFinite(Date.parse(x.deleted.at)))) &&
          Number.isSafeInteger(x.amount) &&
          x.amount > 0 &&
          x.amount <= 99999999999 &&
          typeof x.note === "string" &&
          x.note.length <= 200 &&
          ["Cash", "MoMo", "Bank", "Card"].includes(x.method) &&
          new Date(x.day).toISOString().slice(0, 10) === x.day,
      )
    )
      throw Error("Invalid backup");
    if (!confirm("Import " + entries.length + " records?")) return;
    entries = entries.map((x, i) => ({ ...x, id: crypto.randomUUID() }));
    await persist(entries);
    render();
  } catch (e) {
    alert(e);
  } finally {
    ev.target.value = "";
  }
};
