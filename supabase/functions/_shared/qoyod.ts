// Qoyod API v2.0 (https://apidoc.qoyod.com)
export type Settings = {
  qoyod_api_key: string | null;
  qoyod_base_url: string;
  auto_sync_enabled: boolean;
  qoyod_inventory_id: number | null;
  qoyod_revenue_account_id: number | null;
  qoyod_expense_account_id: number | null;
};

export type QoyodProduct = {
  id: number;
  sku: string | null;
  barcode: string | null;
  name_ar: string | null;
  name_en: string | null;
  category_id: number | null;
  type: string;
  buying_price: string | number | null;
  inventories?: { id: number; stock: string | number }[];
};

export class QoyodError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function qoyod<T = any>(s: Settings, path: string, body?: unknown): Promise<T> {
  if (!s.qoyod_api_key) throw new QoyodError(0, 'مفتاح قيود غير مضبوط');
  const res = await fetch(s.qoyod_base_url + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'API-KEY': s.qoyod_api_key, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  if (!res.ok) throw new QoyodError(res.status, `Qoyod ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

// Pagination is not documented for list endpoints; follow it only if the response announces it.
export async function listAll<T>(s: Settings, resource: string): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const res = await qoyod(s, page === 1 ? `/${resource}` : `/${resource}?page=${page}`);
    rows.push(...(res[resource] ?? []));
    pages = res.pagination?.totalPages ?? 1;
  }
  return rows;
}

// Quantity of one warehouse, or the sum of all when none is configured.
export const stockOf = (p: QoyodProduct, inventoryId: number | null) =>
  (p.inventories ?? [])
    .filter((i) => inventoryId == null || Number(i.id) === Number(inventoryId))
    .reduce((sum, i) => sum + (Number(i.stock) || 0), 0);

export const toProductRow = (p: QoyodProduct, inventoryId: number | null, categories: Map<number, string>) => ({
  qoyod_product_id: p.id,
  sku: p.sku || null,
  barcode: p.barcode?.trim() || null,
  name: p.name_ar || p.name_en || `#${p.id}`,
  category: categories.get(p.category_id!) ?? null,
  system_qty: stockOf(p, inventoryId),
  unit_cost: Number(p.buying_price) || null,
  is_active: true,
});

export const isStocked = (p: QoyodProduct) => p.type === 'Product' || p.type === 'RawMaterial';

// actual_quantity is the resulting total, so apply the counted difference to the live stock:
// sales made between the count and the approval are preserved.
export function buildAdjustment(
  s: Settings, product: QoyodProduct, variance: number, unitCost: number | null, date: string, ref: string,
) {
  if (!s.qoyod_inventory_id || !s.qoyod_revenue_account_id || !s.qoyod_expense_account_id) {
    throw new QoyodError(0, 'أكمل إعدادات قيود: المستودع وحساب الإيراد وحساب المصروف');
  }
  const rate = Number(product.buying_price) || unitCost;
  if (!rate || rate <= 0) throw new QoyodError(0, 'لا يوجد سعر تكلفة للمنتج في قيود');
  const target = Math.round((stockOf(product, s.qoyod_inventory_id) + variance) * 1e4) / 1e4;
  if (target < 0) throw new QoyodError(0, 'الفرق يجعل رصيد قيود سالباً، أعد الجرد');
  return {
    target,
    body: {
      inventory_adjustment: {
        inventory_id: s.qoyod_inventory_id,
        revenue_account_id: s.qoyod_revenue_account_id,
        expense_account_id: s.qoyod_expense_account_id,
        date,
        description: `جرد دوري ${ref}`,
        line_items: [{ product_id: product.id, actual_quantity: target, rate }],
      },
    },
  };
}
