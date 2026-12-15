import { must, serve } from '../_shared/http.ts';

serve(async (_req, { db }) => must(await db.rpc('generate_daily_tasks')), { allowCron: true });
