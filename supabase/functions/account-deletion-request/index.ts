import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { requireUser } from '../_shared/auth.ts';
import { createDeletionRequestHandler } from '../../../backend/account_deletion/account_deletion_request_v1.mjs';
import { createDeletionRequestStore } from '../../../backend/account_deletion/account_deletion_request_store_v1.mjs';

function createStore() {
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SECRET_KEY');
    if (!url || !key) throw new Error('server_misconfigured');
    return createDeletionRequestStore(createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    }));
}
const handle = createDeletionRequestHandler({
  authenticate: async (request: Request) => (await requireUser(request)).userId,
  createStore,
  recordFailure: (event: Parameters<ReturnType<typeof createDeletionRequestStore>['recordFailure']>[0]) => createStore().recordFailure(event),
  reportFailure: (event: { code: string; requestId: string }) => console.error(JSON.stringify(event)),
});
Deno.serve(handle);
