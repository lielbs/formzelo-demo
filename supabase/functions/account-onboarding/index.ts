import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { handleAccountOnboarding } from '../_shared/accountOnboarding.ts';
import { webAndAppOrigins } from '../_shared/origins.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// The web app and the iOS app (its screens call this function too): see _shared/origins.ts.
const allowedOrigin = webAndAppOrigins(Deno.env.get('FORMANGLE_APP_ORIGIN'));
const service = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve((request) => handleAccountOnboarding(request, {
  allowedOrigin,
  async target({ token, organizationId }) {
    const { data, error } = await service.rpc('server_invitation_onboarding_target', { invitation_token: token, expected_organization_id: organizationId });
    if (error) throw new Error('lookup failed');
    const row = data?.[0];
    return row ? { email: row.email, accountExists: row.account_exists } : null;
  },
  async createAccount({ email, password, acceptedPrivacyVersion }) {
    const { error } = await service.auth.admin.createUser({
      email, password, email_confirm: true,
      app_metadata: { privacy_version: acceptedPrivacyVersion, privacy_accepted_at: new Date().toISOString() },
    });
    if (error) throw new Error('account creation failed');
  },
  async consumeRecovery(token) {
    const { data, error } = await service.rpc('server_consume_password_recovery', { recovery_token: token });
    if (error) throw new Error('lookup failed');
    const row = data?.[0];
    return row ? { userId: row.user_id, email: row.email } : null;
  },
  async setPassword({ userId, password }) {
    const { error } = await service.auth.admin.updateUserById(userId, { password });
    if (error) throw new Error('password update failed');
  },
}));
