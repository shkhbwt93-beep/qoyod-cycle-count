import { HttpError, must, serve } from '../_shared/http.ts';
import { buildAdjustment, qoyod, QoyodError, type Settings } from '../_shared/qoyod.ts';

// Body: { count_id }. Approves the count, then posts the Qoyod adjustment when sending is enabled.
serve(async (req, { db, userId }) => {
  const { count_id } = await req.json().catch(() => ({}));
  if (typeof count_id !== 'string') throw new HttpError(400, 'count_id required');

  must(await db.from('inventory_counts')
    .update({ admin_status: 'approved', approved_by: userId, approved_at: new Date().toISOString() })
    .eq('id', count_id).eq('admin_status', 'pending_approval'));

  const count = must(await db.from('inventory_counts')
    .select('*, products(id, qoyod_product_id, unit_cost)').eq('id', count_id).maybeSingle()) as any;
  if (!count) throw new HttpError(404, 'count not found');
  if (count.admin_status !== 'approved') throw new HttpError(409, 'السجل مرفوض');
  if (count.synced_to_qoyod) return { approved: true, sync_status: count.sync_status };

  const patch = async (values: Record<string, unknown>) =>
    must(await db.from('inventory_counts').update(values).eq('id', count_id));

  if (Number(count.variance) === 0) {
    await patch({ sync_status: 'not_needed', synced_to_qoyod: true });
    return { approved: true, sync_status: 'not_needed' };
  }

  const s = must(await db.from('system_settings').select('*').eq('id', 1).single()) as Settings;
  if (!s.auto_sync_enabled) return { approved: true, sync_status: 'not_sent', note: 'إرسال التسويات معطّل' };
  if (!count.products.qoyod_product_id) throw new HttpError(400, 'المنتج غير مربوط بقيود');

  // Atomic claim: only one request can post this adjustment.
  const claimed = must(await db.from('inventory_counts').update({ sync_status: 'sending', sync_error: null })
    .eq('id', count_id).in('sync_status', ['not_sent', 'failed']).select('id'));
  if (!claimed?.length) {
    throw new HttpError(409, 'التسوية قيد الإرسال أو نتيجتها غير مؤكدة، تحقق منها في قيود');
  }

  let posted = false;
  try {
    const res = await qoyod(s, `/products/${count.products.qoyod_product_id}`);
    const product = Array.isArray(res.product) ? res.product[0] : res.product;
    if (!product) throw new QoyodError(0, 'المنتج غير موجود في قيود');
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
    const { body, target } = buildAdjustment(
      s, product, Number(count.variance), count.products.unit_cost, today, count_id.slice(0, 8));

    posted = true;
    const out = await qoyod(s, '/inventory_adjustments', body);
    await patch({
      sync_status: 'sent', synced_to_qoyod: true,
      qoyod_adjustment_id: out.inventory_adjustment?.id ?? null,
    });
    must(await db.from('products').update({ system_qty: target }).eq('id', count.products.id));
    return { approved: true, sync_status: 'sent' };
  } catch (e) {
    // A 4xx is a definite rejection. Timeouts and 5xx after the POST may have been applied: never auto-retry.
    const rejected = e instanceof QoyodError && e.status >= 400 && e.status < 500;
    const sync_status = !posted || rejected ? 'failed' : 'unknown';
    await db.from('inventory_counts')
      .update({ sync_status, sync_error: (e as Error).message }).eq('id', count_id).eq('sync_status', 'sending');
    throw new HttpError(502, (e as Error).message);
  }
});
