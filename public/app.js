import {
  STORAGE_KEY, emptyState, loadState, saveState, computeTotals, startNewMonth, formatMoney, toAmount,
} from "./logic.mjs";
import { device, panel } from "./device.mjs";
import { validateBackupState, createBackup, parseBackup, restoreBackup, RECOVERY_KEY, MAX_BACKUP_BYTES } from "./backup.mjs";
import { APP_ICON_DATA_URI, FAVICON_DATA_URI } from "./logo-data.mjs";
import { APPLE_ICON_DATA_URI } from "./icon-data.mjs";

for (const img of document.querySelectorAll("[data-app-icon]")) img.src = APP_ICON_DATA_URI;
document.getElementById("favicon").href = FAVICON_DATA_URI;
document.getElementById("apple-icon").href = APPLE_ICON_DATA_URI;

let state = loadState(localStorage);
let baseline = localStorage.getItem(STORAGE_KEY);
let unsaved = false;
let draft = false;
document.addEventListener('input', e => { if(e.target.closest('form')) draft = true; });
document.addEventListener('submit', () => { draft = false; }, true);
const editing = { commitments: null, debts: null, expenses: null };
const $ = (id) => document.getElementById(id);
const currency = () => state.settings.currency;
const money = (amount) => formatMoney(amount, currency());
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

let toastTimer;
function toast(message, isError = false) {
  const el = $("toast");
  el.textContent = message;
  el.classList.toggle("error", isError);
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3200);
}

function persist(message) {
  try {
    if(baseline !== localStorage.getItem(STORAGE_KEY)) {
      unsaved=true;
      toast("تغير السجل في تبويب آخر. صدّر نسختك ثم أعد التحميل.",true);
      return;
    }
    saveState(localStorage, state);
    baseline=localStorage.getItem(STORAGE_KEY);
    unsaved=false; draft=false;
    if (message) toast(message);
  } catch {
    unsaved=true;
    toast("تعذّر الحفظ على الجهاز. تحقق من مساحة التخزين.", true);
  }
  render();
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function renderSummary() {
  const totals = computeTotals(state);
  const remainingEl = $("remaining");
  remainingEl.textContent = money(totals.remaining);
  remainingEl.classList.toggle("negative", totals.remaining < 0);
  $("daily-share").textContent = totals.days
    ? `نصيب اليوم ${money(totals.dailyShare)} على ${totals.days} يوم حتى الراتب القادم`
    : "أدخل تاريخ الراتب القادم لحساب نصيب اليوم";
  $("sum-salary").textContent = money(totals.salary);
  $("sum-commitments").textContent = money(totals.commitmentsTotal);
  $("sum-debts").textContent = money(totals.debtsTotal);
  $("sum-expenses").textContent = money(totals.expensesTotal);
}

function itemHtml(kind, item, meta, amount) {
  const paidBadge = "paid" in item
    ? `<span class="badge ${item.paid ? "paid" : ""}">${item.paid ? "مدفوع" : "غير مدفوع"}</span>`
    : "";
  const paidBtn = "paid" in item
    ? `<button type="button" class="btn btn-ghost btn-small" data-action="toggle-paid" data-kind="${kind}" data-id="${escapeHtml(item.id)}">${item.paid ? "إلغاء الدفع" : "تعليم كمدفوع"}</button>`
    : "";
  return `<li class="item ${item.paid ? "paid" : ""}">
    <div class="item-main">
      <span class="item-name">${escapeHtml(item.name)}</span>
      ${meta ? `<span class="item-meta">${meta}</span>` : ""}
    </div>
    ${paidBadge}
    <span class="item-amount">${escapeHtml(money(amount))}</span>
    <div class="item-actions">
      ${paidBtn}
      <button type="button" class="btn btn-ghost btn-small" data-action="edit" data-kind="${kind}" data-id="${escapeHtml(item.id)}">تعديل</button>
      <button type="button" class="btn btn-danger btn-small" data-action="delete" data-kind="${kind}" data-id="${escapeHtml(item.id)}">حذف</button>
    </div>
  </li>`;
}

function renderLists() {
  $("commitments-list").innerHTML = state.commitments
    .map((item) => itemHtml("commitments", item, "", item.amount)).join("");
  $("commitments-empty").classList.toggle("hidden", state.commitments.length > 0);

  $("debts-list").innerHTML = state.debts
    .map((item) => itemHtml("debts", item, `إجمالي المتبقي: ${escapeHtml(money(item.remaining))}`, item.monthly)).join("");
  $("debts-empty").classList.toggle("hidden", state.debts.length > 0);

  $("expenses-list").innerHTML = state.expenses
    .map((item) => itemHtml("expenses", item, item.date ? `التاريخ: ${escapeHtml(item.date)}` : "", item.amount)).join("");
  $("expenses-empty").classList.toggle("hidden", state.expenses.length > 0);
}

function renderSettings() {
  $("salary").value = state.settings.salary || "";
  $("currency").value = state.settings.currency;
  $("salary-date").value = state.settings.salaryDate;
  $("next-salary-date").value = state.settings.nextSalaryDate;
}

function render() {
  renderSummary();
  renderLists();
}

$("settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const nextDate = $("next-salary-date").value;
  const salaryDate = $("salary-date").value;
  if (salaryDate && nextDate && nextDate < salaryDate) {
    toast("تاريخ الراتب القادم قبل تاريخ نزول الراتب. صحّح التاريخين.", true);
    return;
  }
  state.settings = {
    salary: toAmount($("salary").value),
    currency: $("currency").value,
    salaryDate,
    nextSalaryDate: nextDate,
  };
  persist("حُفظت إعدادات الراتب");
});

const forms = {
  commitments: {
    form: "commitment-form", submit: "commitment-submit", cancel: "commitment-cancel",
    addLabel: "إضافة التزام",
    read: () => ({ name: $("commitment-name").value.trim(), amount: toAmount($("commitment-amount").value), paid: false }),
    fill: (item) => { $("commitment-name").value = item.name; $("commitment-amount").value = item.amount; },
  },
  debts: {
    form: "debt-form", submit: "debt-submit", cancel: "debt-cancel",
    addLabel: "إضافة دين",
    read: () => ({
      name: $("debt-name").value.trim(),
      monthly: toAmount($("debt-monthly").value),
      remaining: toAmount($("debt-remaining").value),
      paid: false,
    }),
    fill: (item) => {
      $("debt-name").value = item.name;
      $("debt-monthly").value = item.monthly;
      $("debt-remaining").value = item.remaining;
    },
  },
  expenses: {
    form: "expense-form", submit: "expense-submit", cancel: "expense-cancel",
    addLabel: "تسجيل مصروف",
    read: () => ({
      name: $("expense-name").value.trim(),
      amount: toAmount($("expense-amount").value),
      date: $("expense-date").value,
    }),
    fill: (item) => {
      $("expense-name").value = item.name;
      $("expense-amount").value = item.amount;
      $("expense-date").value = item.date || "";
    },
  },
};

function resetForm(kind) {
  const cfg = forms[kind];
  editing[kind] = null;
  $(cfg.form).reset();
  if (kind === "expenses") $("expense-date").value = new Date().toISOString().slice(0, 10);
  $(cfg.submit).textContent = cfg.addLabel;
  $(cfg.cancel).classList.add("hidden");
}

for (const [kind, cfg] of Object.entries(forms)) {
  $(cfg.form).addEventListener("submit", (event) => {
    event.preventDefault();
    const values = cfg.read();
    const amountField = kind === "debts" ? "monthly" : "amount";
    if (!values.name || values[amountField] <= 0) {
      toast("أدخل الاسم ومبلغًا أكبر من صفر.", true);
      return;
    }
    if (editing[kind]) {
      const item = state[kind].find((i) => i.id === editing[kind]);
      if (item) Object.assign(item, values, { paid: item.paid });
      persist("حُفظ التعديل");
    } else {
      state[kind].push({ id: newId(), ...values });
      persist("أُضيف بنجاح");
    }
    resetForm(kind);
  });
  $(cfg.cancel).addEventListener("click", () => resetForm(kind));
}

document.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  const { action, kind, id } = btn.dataset;
  const item = state[kind]?.find((i) => i.id === id);
  if (!item) return;
  if (action === "toggle-paid") {
    item.paid = !item.paid;
    persist(item.paid ? "عُلّم كمدفوع" : "أُلغي تعليم الدفع");
  } else if (action === "edit") {
    editing[kind] = id;
    forms[kind].fill(item);
    $(forms[kind].submit).textContent = "حفظ التعديل";
    $(forms[kind].cancel).classList.remove("hidden");
    $(forms[kind].form).scrollIntoView({ behavior: "smooth", block: "center" });
  } else if (action === "delete") {
    if (!confirm(`حذف «${item.name}» نهائيًا؟`)) return;
    state[kind] = state[kind].filter((i) => i.id !== id);
    if (editing[kind] === id) resetForm(kind);
    persist("حُذف بنجاح");
  }
});

function downloadBackup(text, prefix = "3bot-salary-backup") {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${prefix}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // مهلة مناسبة للمتصفحات المحمولة قبل تحرير عنوان الملف.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function updateRecoveryButton() {
  try {
    $("download-recovery").classList.toggle("hidden", !localStorage.getItem(RECOVERY_KEY));
  } catch {
    $("download-recovery").classList.add("hidden");
  }
}

$("export-backup").addEventListener("click", () => {
  try {
    downloadBackup(createBackup(state));
    toast("تم تجهيز النسخة الاحتياطية للتنزيل.");
  } catch {
    toast("تعذّر تصدير النسخة الاحتياطية. لم تتغير بياناتك.", true);
  }
});

$("download-recovery").addEventListener("click", () => {
  try {
    const saved = localStorage.getItem(RECOVERY_KEY);
    if (!saved) throw new Error();
    parseBackup(saved);
    downloadBackup(saved, "3bot-salary-before-import");
    toast("تم تجهيز نسخة ما قبل الاستيراد للتنزيل.");
  } catch {
    toast("تعذّر تنزيل نسخة ما قبل الاستيراد.", true);
  }
});

$("import-backup").addEventListener("click", () => {
  $("backup-file").value = "";
  $("backup-file").click();
});

$("backup-file").addEventListener("change", async () => {
  const file = $("backup-file").files?.[0];
  if (!file) return;
  const button = $("import-backup");
  button.disabled = true;
  try {
    if (file.size > MAX_BACKUP_BYTES) throw new Error("الملف أكبر من الحد المسموح (8 ميغابايت).");
    const imported = parseBackup(await file.text());
    const counts = (s) => `${s.commitments.length} التزام، ${s.debts.length} دين، ${s.expenses.length} مصروف`;
    if (!confirm(`استيراد نسخة احتياطية؟\nالنسخة: ${counts(imported)}.\nالبيانات الحالية: ${counts(state)}.\nسيتم استبدال جميع البيانات الحالية وإعدادات الراتب. ستُحفظ نسخة محلية قابلة للتنزيل من البيانات الحالية قبل الاستبدال.`)) return;
    try {
      state = restoreBackup(localStorage, imported, state);
      baseline=localStorage.getItem(STORAGE_KEY); unsaved=false; draft=false;
    } catch {
      toast("تعذّر حفظ نسخة الأمان أو البيانات المستوردة. لم تُستبدل بياناتك الحالية.", true);
      return;
    }
    for (const kind of Object.keys(forms)) resetForm(kind);
    renderSettings();
    render();
    updateRecoveryButton();
    toast("تم استيراد النسخة الاحتياطية بنجاح.");
  } catch (error) {
    toast(error instanceof Error ? error.message : "تعذّر قراءة النسخة الاحتياطية.", true);
  } finally {
    $("backup-file").value = "";
    button.disabled = false;
  }
});

$("new-month-btn").addEventListener("click", () => {
  const ok = confirm(
    "بدء شهر جديد؟ سيُمسح سجل المصاريف، وتعود الالتزامات والأقساط لغير مدفوع، وتُنقص الأقساط المدفوعة من متبقي الديون.",
  );
  if (!ok) return;
  state = startNewMonth(state);
  persist("بدأ شهر جديد. حدّث تواريخ الراتب عند الحاجة.");
});

renderSettings();
updateRecoveryButton();
resetForm("expenses");
render();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

function applySynced(raw,doc) {
  if(unsaved || draft || Object.values(editing).some(Boolean)) throw Error('retry')
  state=doc; baseline=raw; renderSettings(); render()
}
window.addEventListener('storage',e=>{
  if(e.key!==STORAGE_KEY || !e.newValue)return
  try { applySynced(e.newValue,validateBackupState(JSON.parse(e.newValue))) }
  catch { toast('تغيّر السجل في تبويب آخر. احفظ مسودتك قبل إعادة التحميل.',true) }
})
device({
  kind:'salary',empty:emptyState(),validate:validateBackupState,
  read(){
    const raw=localStorage.getItem(STORAGE_KEY)
    if(unsaved || draft || raw!==baseline || Object.values(editing).some(Boolean))throw Error('retry')
    return {raw,doc:raw===null?emptyState():JSON.parse(raw)}
  },
  write(s,d){
    if(localStorage.getItem(STORAGE_KEY)!==s.raw || draft || unsaved || Object.values(editing).some(Boolean))throw Error('retry')
    const raw=JSON.stringify(d)
    localStorage.setItem(STORAGE_KEY,raw)
    applySynced(raw,d)
  }
})
panel($('suite-sync'))
