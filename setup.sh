#!/usr/bin/env bash
# Creates the project skeleton + backend, installs pinned dependencies and audits them.
# Existing files are kept; run with FORCE=1 to regenerate them.
set -euo pipefail
cd "$(dirname "$0")"

node -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' || { echo "Node >= 22 required"; exit 1; }
RELEASED_BEFORE="${RELEASED_BEFORE:-2026-12-08}"   # skip releases younger than a week

emit() { # emit <path>  (content on stdin)
  if [[ -f "$1" && "${FORCE:-0}" != 1 ]]; then cat >/dev/null; echo "keep  $1"; return; fi
  mkdir -p "$(dirname "$1")"; cat > "$1"; echo "write $1"
}

mkdir -p supabase/migrations supabase/functions/{_shared,generate-daily-tasks,sync-products,approve-and-sync} src public tests

emit .gitignore <<'EOF'
node_modules/
dist/
.env
.env.*
!.env.example
*.apk
release/
*.keystore
*.jks
supabase/.temp/
supabase/.branches/
EOF

emit .env.example <<'EOF'
# App (public values only). Never put the service_role key or the Qoyod key here.
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=
EOF

emit package.json <<'EOF'
{
  "name": "zebra-qoyod-system",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "node --test tests/*.test.mjs",
    "audit": "npm audit --omit=dev --audit-level=high"
  }
}
EOF

emit vite.config.js <<'EOF'
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Zebra devices often run an older Android System WebView.
export default defineConfig({ plugins: [react()], build: { target: 'chrome84', cssTarget: 'chrome84' } });
EOF

emit postcss.config.js <<'EOF'
export default { plugins: { tailwindcss: {}, autoprefixer: {} } };
EOF

emit tailwind.config.js <<'EOF'
export default { content: ['./index.html', './src/**/*.{js,jsx}'] };
EOF

emit capacitor.config.json <<'EOF'
{ "appId": "com.zebraqoyod.cyclecount", "appName": "الجرد الدوري", "webDir": "dist" }
EOF

emit index.html <<'EOF'
<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>الجرد الدوري</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
EOF

emit src/main.jsx <<'EOF'
import { createRoot } from 'react-dom/client';
import './index.css';

createRoot(document.getElementById('root')).render(<main className="p-6 text-center text-xl">الجرد الدوري</main>);
EOF

emit src/index.css <<'EOF'
@tailwind base;
@tailwind components;
@tailwind utilities;
EOF

emit supabase/config.toml <<'EOF'
project_id = "zebra-qoyod-system"

[auth]
enable_signup = false

[auth.email]
enable_signup = false

# These functions verify the caller themselves (cron secret or active admin).
[functions.generate-daily-tasks]
verify_jwt = false
[functions.sync-products]
verify_jwt = false
[functions.approve-and-sync]
verify_jwt = false
EOF

emit supabase/functions/_shared/http.ts <<'EOF'
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export const serviceClient = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

export type Db = ReturnType<typeof serviceClient>;
export type Caller = { db: Db; userId: string | null };

async function authorize(req: Request, db: Db, allowCron: boolean): Promise<string | null> {
  const secret = Deno.env.get('CRON_SECRET');
  if (allowCron && secret && req.headers.get('x-cron-secret') === secret) return null;
  const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
  if (!token) throw new HttpError(401, 'unauthorized');
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'unauthorized');
  const { data: profile } = await db.from('users_profiles')
    .select('role, is_active').eq('id', data.user.id).single();
  if (!profile?.is_active || profile.role !== 'admin') throw new HttpError(403, 'admin only');
  return data.user.id;
}

export function serve(handler: (req: Request, caller: Caller) => Promise<unknown>, { allowCron = false } = {}) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
    try {
      const db = serviceClient();
      const userId = await authorize(req, db, allowCron);
      return json(await handler(req, { db, userId }));
    } catch (e) {
      console.error(e);
      return json({ error: (e as Error).message }, e instanceof HttpError ? e.status : 500);
    }
  });
}

export function must<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}
EOF

emit supabase/functions/_shared/qoyod.ts <<'EOF'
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
EOF

emit supabase/functions/generate-daily-tasks/index.ts <<'EOF'
import { must, serve } from '../_shared/http.ts';

serve(async (_req, { db }) => must(await db.rpc('generate_daily_tasks')), { allowCron: true });
EOF

emit supabase/functions/sync-products/index.ts <<'EOF'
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
EOF

emit supabase/functions/approve-and-sync/index.ts <<'EOF'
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
EOF

cp schema.sql supabase/migrations/20261215000000_init.sql

echo "== installing (releases before $RELEASED_BEFORE, install scripts disabled)"
NPM="npm install --save-exact --ignore-scripts --no-fund --before=$RELEASED_BEFORE"
$NPM react@19 react-dom@19 lucide-react@1 @supabase/supabase-js@2
$NPM -D vite@8 @vitejs/plugin-react@6 tailwindcss@3 postcss@8 autoprefixer@10 supabase@2 @electric-sql/pglite@0

# Security exception to the age rule: 8.7.1 is the first line-8 CLI without the vulnerable node-tar.
CAP="npm install --save-exact --ignore-scripts --no-fund"
$CAP @capacitor/core@8.7.1 @capacitor/android@8.7.1
$CAP -D @capacitor/cli@8.7.1

echo "== android project"
npm run build
[[ -d android ]] || npx cap add android
npx cap sync android
MANIFEST=android/app/src/main/AndroidManifest.xml
# Keep session tokens out of device backups.
sed -i.bak 's/android:allowBackup="true"/android:allowBackup="false"/' "$MANIFEST" && rm "$MANIFEST.bak"

echo "== security audit"
npm audit --omit=dev --audit-level=high
npm audit --audit-level=high
echo "Manifest permissions:"; grep -o 'uses-permission android:name="[^"]*"' "$MANIFEST"
grep -o 'android:allowBackup="[^"]*"' "$MANIFEST"

if compgen -G "tests/*.test.mjs" >/dev/null; then echo "== tests"; npm test; fi
echo "Done."
