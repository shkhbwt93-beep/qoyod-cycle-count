import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAdjustment, stockOf, toProductRow } from '../supabase/functions/_shared/qoyod.ts';

const settings = { qoyod_inventory_id: 1, qoyod_revenue_account_id: 2, qoyod_expense_account_id: 3 };
const product = { id: 4, buying_price: '2.5', inventories: [{ id: 1, stock: '5.0' }, { id: 3, stock: '2.0' }] };

test('stock is read per warehouse or summed', () => {
  assert.equal(stockOf(product, 1), 5);
  assert.equal(stockOf(product, null), 7);
  assert.equal(toProductRow({ ...product, name_ar: 'منتج', barcode: ' 62 ' }, 3, new Map()).system_qty, 2);
});

test('adjustment applies the variance to live stock', () => {
  const { target, body } = buildAdjustment(settings, product, -2, null, '2026-12-15', 'ab');
  assert.equal(target, 3);
  assert.deepEqual(body.inventory_adjustment.line_items, [{ product_id: 4, actual_quantity: 3, rate: 2.5 }]);
});

test('unsafe adjustments are refused', () => {
  assert.throws(() => buildAdjustment(settings, product, -9, null, 'd', 'r'), /سالب/);
  assert.throws(() => buildAdjustment({}, product, 1, null, 'd', 'r'), /إعدادات/);
  assert.throws(() => buildAdjustment(settings, { id: 1 }, 1, null, 'd', 'r'), /تكلفة/);
});
