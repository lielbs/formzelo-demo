import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { apnsConfigFrom, runPushNotifications } from '../_shared/apns.ts';

const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const config = apnsConfigFrom((name) => Deno.env.get(name));

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  try {
    const result = await runPushNotifications({
      async rpc(fn, args) {
        const { data, error } = await service.rpc(fn, args);
        if (error) throw new Error(`${fn} failed`);
        return data;
      },
      fetch,
      config,
    });
    // Counts only: no tokens, names or text in the logs.
    console.log(JSON.stringify({ job: 'push-notifications', ...result }));
    return Response.json(result);
  } catch (e) {
    console.error(JSON.stringify({ job: 'push-notifications', error: e instanceof Error ? e.message : 'error' }));
    return Response.json({ error: 'failed' }, { status: 500 });
  }
});
