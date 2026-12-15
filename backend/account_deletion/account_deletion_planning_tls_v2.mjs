import fs from 'node:fs';
import { createHash, X509Certificate } from 'node:crypto';
const HOST = 'db.ycdxbpibncqcchqiihfz.supabase.co';
const CA_SHA256 = '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7';
export function deletionPlanningDatabaseConfigV2(value) {
  let url;
  try { url = new URL(value); } catch { throw Error('deletion_database_route_rejected'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== HOST ||
      (url.port && url.port !== '5432') || url.pathname !== '/postgres' || url.username !== 'postgres' || !url.password || url.hash) {
    throw Error('deletion_database_route_rejected');
  }
  for (const [key, item] of url.searchParams) {
    if (key !== 'sslmode' || !['require', 'verify-ca', 'verify-full'].includes(item)) throw Error('deletion_database_options_rejected');
  }
  if (url.searchParams.getAll('sslmode').length > 1) throw Error('deletion_database_options_rejected');
  const ca = fs.readFileSync(new URL('../../scripts/contracts/certs/supabase-prod-ca-2021.crt', import.meta.url));
  const canonicalPem = ca.toString('utf8').replaceAll('\r\n', '\n');
  if (createHash('sha256').update(canonicalPem).digest('hex') !== CA_SHA256) throw Error('deletion_CA_pin_mismatch');
  const cert = new X509Certificate(ca);
  if (!cert.ca || Date.now() < Date.parse(cert.validFrom) || Date.now() >= Date.parse(cert.validTo)) throw Error('deletion_CA_not_current');
  let password;
  try { password = decodeURIComponent(url.password); } catch { throw Error('deletion_database_route_rejected'); }
  return { host: HOST, port: 5432, user: 'postgres', password, database: 'postgres',
    ssl: { ca: ca.toString('utf8'), rejectUnauthorized: true, servername: HOST },
    options: '-c default_transaction_read_only=on -c statement_timeout=60000 -c lock_timeout=5000',
    application_name: 'grookai_account_deletion_planning_v2', connectionTimeoutMillis: 15000, query_timeout: 65000 };
}
