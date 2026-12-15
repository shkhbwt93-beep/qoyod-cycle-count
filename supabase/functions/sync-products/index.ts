import { HttpError, must, serve } from '../_shared/http.ts';
import { isStocked, listAll, type QoyodProduct, type Settings, toProductRow } from '../_shared/qoyod.ts';

serve(async (_req, { db, userId }) => {
  const s = must(await db.from('system_settings').select('*').eq('id', 1).single()) as Settings;
  if (!s.qoyod_api_key) {
    if (userId) throw new HttpError(400, 'أدخل مفتاح قيود أولاً');
    return { skipped: 'no api key' };
  }
  try {
    const [products, categories] = await Promise.all([
      listAll<QoyodProduct>(s, 'products'),
      listAll<{ id: number; name: string }>(s, 'categories'),
    ]);
    const names = new Map(categories.map((c) => [c.id, c.name]));
    const rows = products.filter(isStocked).map((p) => toProductRow(p, s.qoyod_inventory_id, names));
    if (!rows.length) throw new Error('قيود أعادت قائمة منتجات فارغة');

    for (let i = 0; i < rows.length; i += 500) {
      must(await db.from('products').upsert(rows.slice(i, i + 500), { onConflict: 'qoyod_product_id' }));
    }

    // Retire products that no longer exist in Qoyod.
    const seen = new Set(rows.map((r) => r.qoyod_product_id));
    const stale: string[] = [];
    for (let from = 0; ; from += 1000) {
      const page = must(await db.from('products').select('id, qoyod_product_id')
        .eq('is_active', true).not('qoyod_product_id', 'is', null).order('id').range(from, from + 999))!;
      stale.push(...page.filter((p) => !seen.has(p.qoyod_product_id)).map((p) => p.id));
      if (page.length < 1000) break;
    }
    for (let i = 0; i < stale.length; i += 100) {
      must(await db.from('products').update({ is_active: false }).in('id', stale.slice(i, i + 100)));
    }

    must(await db.from('system_settings')
      .update({ last_sync_at: new Date().toISOString(), last_sync_error: null }).eq('id', 1));
    return { synced: rows.length, retired: stale.length };
  } catch (e) {
    await db.from('system_settings').update({ last_sync_error: (e as Error).message }).eq('id', 1);
    throw e;
  }
}, { allowCron: true });
