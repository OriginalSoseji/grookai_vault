import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { readAuthEnv, requireUser } from '../_shared/auth.ts';
import { createDeletionRequestHandler } from '../../../backend/account_deletion/account_deletion_request_v1.mjs';
import { createDeletionRequestStore } from '../../../backend/account_deletion/account_deletion_request_store_v1.mjs';

function createStore() {
    const env = readAuthEnv();
    if (!env) throw new Error('server_misconfigured');
    return createDeletionRequestStore(createClient(env.supabaseUrl, env.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }));
}
const handle = createDeletionRequestHandler({
  authenticate: async (request: Request) => (await requireUser(request)).userId,
  createStore,
  recordFailure: (event: Parameters<ReturnType<typeof createDeletionRequestStore>['recordFailure']>[0]) => createStore().recordFailure(event),
  reportFailure: (event?: { code: string; requestId: string }) => console.error(JSON.stringify(event)),
});
Deno.serve(handle);
