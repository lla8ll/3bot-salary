import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyState, STORAGE_KEY, loadState, saveState, computeTotals } from "../public/logic.mjs";
import { BACKUP_FORMAT, BACKUP_VERSION, RECOVERY_KEY, MAX_BACKUP_BYTES, createBackup, parseBackup, restoreBackup } from "../public/backup.mjs";

const sample = () => ({
  settings: { salary: 12500.50, currency: "ر.س", salaryDate: "2026-12-27", nextSalaryDate: "2027-01-27" },
  commitments: [{ id: "c1", name: "إيجار", amount: 3000, paid: true }],
  debts: [{ id: "d1", name: "قسط سيارة", monthly: 1000, remaining: 12000, paid: false }],
  expenses: [{ id: "e1", name: "مقاضي", amount: 212.39, date: "2026-12-27" }],
});
function storage() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}
const wrapped = (state) => JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, state });

test("تصدير واستيراد كامل لكل الحقول وحالات الدفع والتواريخ والمبالغ", () => {
  const original = sample();
  const file = createBackup(original, new Date("2026-12-27T12:00:00Z"));
  const envelope = JSON.parse(file);
  assert.equal(envelope.format, BACKUP_FORMAT);
  assert.equal(envelope.version, BACKUP_VERSION);
  assert.equal(envelope.exportedAt, "2026-12-27T12:00:00.000Z");
  assert.deepEqual(parseBackup(file), original);
  assert.deepEqual(parseBackup("\uFEFF" + file), original);
});

test("نقل البيانات فعليًا بين مخزنين مستقلين كما يحدث عند تغيير النطاق", () => {
  const oldDomain = storage(), newDomain = storage();
  saveState(oldDomain, sample());
  const exported = createBackup(loadState(oldDomain));
  restoreBackup(newDomain, parseBackup(exported), loadState(newDomain));
  assert.deepEqual(loadState(newDomain), loadState(oldDomain));
  assert.deepEqual(computeTotals(loadState(newDomain)), computeTotals(loadState(oldDomain)));
  assert.deepEqual(parseBackup(newDomain.getItem(RECOVERY_KEY)), emptyState());
});

test("حفظ البيانات السابقة كاملة قبل استبدالها دون المساس بمفتاح التخزين", () => {
  const target = storage();
  saveState(target, sample());
  restoreBackup(target, emptyState(), loadState(target));
  assert.deepEqual(loadState(target), emptyState());
  assert.deepEqual(parseBackup(target.getItem(RECOVERY_KEY)), sample());
});

test("رفض JSON التالف والملفات غير الخاصة بالتطبيق والإصدارات المجهولة", () => {
  for (const file of ["", "{bad", "null", "[]", JSON.stringify(sample()),
    JSON.stringify({ format: BACKUP_FORMAT, version: 99, state: sample() })]) {
    assert.throws(() => parseBackup(file));
  }
});

test("رفض البيانات الناقصة والمبالغ السالبة والتواريخ غير الصالحة وحالات الدفع غير المنطقية", () => {
  const mutations = [
    (s) => delete s.expenses,
    (s) => { s.debts = {}; },
    (s) => { s.settings.salary = -1; },
    (s) => { s.settings.salary = "100"; },
    (s) => { s.settings.salary = 1.001; },
    (s) => { s.settings.currency = "<svg onload=alert(1)>"; },
    (s) => { s.settings.salaryDate = "2026-02-31"; },
    (s) => { s.settings.nextSalaryDate = "2026-01-01"; },
    (s) => { s.commitments[0].paid = "false"; },
    (s) => { s.expenses[0].name = ""; },
    (s) => { s.expenses[0].id = 'a" onclick="alert(1)'; },
    (s) => { s.commitments.push({ ...s.commitments[0] }); },
    (s) => { s.debts[0].remaining = -100; },
  ];
  for (const mutate of mutations) {
    const invalid = sample(); mutate(invalid);
    assert.throws(() => parseBackup(wrapped(invalid)));
  }
});

test("رفض الملف الكبير قبل التحليل", () => {
  assert.throws(() => parseBackup("x".repeat(MAX_BACKUP_BYTES + 1)), /8/);
});

test("فشل حفظ نسخة الأمان لا يغيّر البيانات الحالية", () => {
  const target = storage();
  saveState(target, sample());
  const originalSet = target.setItem;
  target.setItem = (k, v) => {
    if (k === RECOVERY_KEY) throw new Error("quota");
    originalSet(k, v);
  };
  assert.throws(() => restoreBackup(target, emptyState(), sample()));
  assert.deepEqual(loadState(target), sample());
  assert.equal(target.getItem(RECOVERY_KEY), null);
});

test("فشل الكتابة النهائية يحفظ البيانات الأصلية ويعيد نسخة الأمان السابقة", () => {
  const target = storage();
  saveState(target, sample());
  const previousRecovery = createBackup(emptyState());
  target.setItem(RECOVERY_KEY, previousRecovery);
  const originalSet = target.setItem;
  target.setItem = (k, v) => {
    if (k === STORAGE_KEY) throw new Error("quota");
    originalSet(k, v);
  };
  assert.throws(() => restoreBackup(target, emptyState(), sample()));
  assert.deepEqual(loadState(target), sample());
  assert.equal(target.getItem(RECOVERY_KEY), previousRecovery);
});

test("رفض الاستيراد إذا تغيّرت بيانات التخزين بعد فتح التبويب", () => {
  const target = storage();
  saveState(target, sample());
  const stale = emptyState();
  assert.throws(() => restoreBackup(target, emptyState(), stale), /تغيّرت/);
  assert.deepEqual(loadState(target), sample());
  assert.equal(target.getItem(RECOVERY_KEY), null);
});

test("فشل التحقق لا يكتب أي بيانات أو لقطة احتياطية", () => {
  const target = storage();
  saveState(target, sample());
  const invalid = sample(); delete invalid.settings.currency;
  assert.throws(() => restoreBackup(target, invalid, sample()));
  assert.deepEqual(loadState(target), sample());
  assert.equal(target.getItem(RECOVERY_KEY), null);
});
