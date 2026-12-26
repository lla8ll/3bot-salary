import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyState, normalizeState, computeTotals, daysUntil, startNewMonth,
  loadState, saveState, STORAGE_KEY,
} from "../public/logic.mjs";

function sampleState() {
  return {
    settings: { salary: 10000, salaryDate: "2026-01-27", nextSalaryDate: "2026-02-27", currency: "ر.س" },
    commitments: [
      { id: "c1", name: "إيجار", amount: 3000, paid: true },
      { id: "c2", name: "كهرباء", amount: 500, paid: false },
    ],
    debts: [
      { id: "d1", name: "قسط", monthly: 1000, remaining: 12000, paid: true },
      { id: "d2", name: "بطاقة", monthly: 250, remaining: 900, paid: false },
    ],
    expenses: [
      { id: "e1", name: "مقاضي", amount: 400, date: "2026-01-28" },
      { id: "e2", name: "بنزين", amount: 150, date: "2026-01-29" },
    ],
  };
}

test("المتبقي = الراتب − الالتزامات − أقساط الديون − المصاريف", () => {
  const totals = computeTotals(sampleState(), new Date(2026, 0, 28));
  assert.equal(totals.commitmentsTotal, 3500);
  assert.equal(totals.debtsTotal, 1250);
  assert.equal(totals.expensesTotal, 550);
  assert.equal(totals.remaining, 4700);
});

test("نصيب اليوم = المتبقي ÷ الأيام حتى الراتب القادم", () => {
  const totals = computeTotals(sampleState(), new Date(2026, 0, 28));
  assert.equal(totals.days, 30);
  assert.equal(totals.dailyShare, 156.67);
});

test("الأيام بحد أدنى يوم واحد وnull دون تاريخ صالح", () => {
  assert.equal(daysUntil("2026-01-28", new Date(2026, 0, 28)), 1);
  assert.equal(daysUntil("2026-01-01", new Date(2026, 0, 28)), 1);
  assert.equal(daysUntil("", new Date(2026, 0, 28)), null);
  assert.equal(daysUntil("غير صالح", new Date(2026, 0, 28)), null);
});

test("بدء شهر جديد يمسح المصاريف ويعيد المدفوع وينقص الأقساط المدفوعة", () => {
  const next = startNewMonth(sampleState());
  assert.deepEqual(next.expenses, []);
  assert.ok(next.commitments.every((c) => c.paid === false));
  assert.equal(next.debts[0].remaining, 11000);
  assert.equal(next.debts[0].paid, false);
  assert.equal(next.debts[1].remaining, 900);
});

test("متبقي الدين لا ينزل عن الصفر عند بدء شهر جديد", () => {
  const state = sampleState();
  state.debts[0].remaining = 400;
  assert.equal(startNewMonth(state).debts[0].remaining, 0);
});

test("الحالة الفارغة تبدأ دون أي بيانات", () => {
  const totals = computeTotals(emptyState(), new Date(2026, 0, 28));
  assert.equal(totals.remaining, 0);
  assert.equal(totals.dailyShare, null);
});

test("التطبيع يرفض القيم السالبة والفاسدة", () => {
  const state = normalizeState({
    settings: { salary: -5, currency: "" },
    commitments: [{ id: "x", name: "أ", amount: "abc", paid: "yes" }, { name: "" }],
    debts: "ليست مصفوفة",
    expenses: null,
  });
  assert.equal(state.settings.salary, 0);
  assert.equal(state.settings.currency, "ر.س");
  assert.equal(state.commitments.length, 1);
  assert.equal(state.commitments[0].amount, 0);
  assert.equal(state.commitments[0].paid, false);
  assert.deepEqual(state.debts, []);
  assert.deepEqual(state.expenses, []);
});

test("الحفظ والتحميل من التخزين المحلي بمفتاح واضح", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  saveState(storage, sampleState());
  assert.ok(store.has(STORAGE_KEY));
  const loaded = loadState(storage);
  assert.equal(loaded.settings.salary, 10000);
  assert.equal(loaded.commitments.length, 2);
  store.set(STORAGE_KEY, "{فاسد");
  assert.deepEqual(loadState(storage), emptyState());
});
