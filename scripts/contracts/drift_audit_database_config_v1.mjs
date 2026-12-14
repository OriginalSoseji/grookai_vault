import fs from 'node:fs';
import {createHash, X509Certificate} from 'node:crypto';

const HOST = 'db.ycdxbpibncqcchqiihfz.supabase.co';
const CA_SHA256 = '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7';
const SQL_SHA256 = '5ce63c47105edb42234deea212e8663958531f29b378ecc9392b7f1b12f2655e';
const fail = code => { const error = new Error(code); error.code = code; throw error; };

export function contractsDriftDatabaseConfigV1(connectionString) {
  if (typeof connectionString !== 'string' || !connectionString) fail('DRIFT_DATABASE_URL_REQUIRED');
  let url;
  try { url = new URL(connectionString); } catch { fail('DRIFT_DATABASE_ROUTE_REJECTED'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== HOST ||
      (url.port && url.port !== '5432') || url.pathname !== '/postgres' ||
      url.username !== 'postgres' || !url.password || url.hash) fail('DRIFT_DATABASE_ROUTE_REJECTED');
  for (const [key, value] of url.searchParams) {
    if (key !== 'sslmode' || !['require', 'verify-ca', 'verify-full'].includes(value)) fail('DRIFT_DATABASE_OPTIONS_REJECTED');
  }
  if (url.searchParams.getAll('sslmode').length > 1) fail('DRIFT_DATABASE_OPTIONS_REJECTED');
  let password;
  try { password = decodeURIComponent(url.password); } catch { fail('DRIFT_DATABASE_ROUTE_REJECTED'); }
  const ca = fs.readFileSync(new URL('./certs/supabase-prod-ca-2021.crt', import.meta.url));
  if (createHash('sha256').update(ca).digest('hex') !== CA_SHA256) fail('DRIFT_CA_PIN_MISMATCH');
  const certificate = new X509Certificate(ca);
  if (!certificate.ca || Date.now() < Date.parse(certificate.validFrom) || Date.now() >= Date.parse(certificate.validTo)) fail('DRIFT_CA_NOT_CURRENT');
  return {
    host:HOST, port:5432, user:'postgres', password, database:'postgres',
    ssl:{ca:ca.toString('utf8'), rejectUnauthorized:true, servername:HOST},
    options:'-c default_transaction_read_only=on -c statement_timeout=60000 -c lock_timeout=5000',
    application_name:'grookai_contracts_drift_readonly_v1',
    connectionTimeoutMillis:15000, query_timeout:65000,
  };
}

export async function executeReadOnlyContractsDriftV1(client, sql) {
  if (typeof sql !== 'string' || createHash('sha256').update(sql).digest('hex') !== SQL_SHA256) fail('DRIFT_SQL_PIN_MISMATCH');
  let transaction = false;
  try {
    await client.connect();
    if (!client.connection?.stream?.encrypted || client.connection.stream.authorized !== true) fail('DRIFT_VERIFIED_TLS_REQUIRED');
    const startup = (await client.query("select current_setting('default_transaction_read_only') as startup_read_only, current_setting('transaction_read_only') as transaction_read_only, current_database() as database, current_user as role")).rows[0];
    if (startup?.startup_read_only !== 'on' || startup.transaction_read_only !== 'on' || startup.database !== 'postgres' || startup.role !== 'postgres') fail('DRIFT_STARTUP_READONLY_REQUIRED');
    await client.query('begin isolation level repeatable read read only'); transaction = true;
    const state = (await client.query("select current_setting('transaction_read_only') as transaction_read_only, (select ssl from pg_stat_ssl where pid = pg_backend_pid()) as tls")).rows[0];
    if (state?.transaction_read_only !== 'on' || state.tls !== true) fail('DRIFT_TRANSACTION_READONLY_TLS_REQUIRED');
    const maturity = (await client.query('select (select count(*) from public.card_prints)::text as card_prints, (select count(*) from public.sets)::text as sets, (select count(*) from public.card_print_traits)::text as card_print_traits')).rows[0];
    if (!maturity || !['card_prints','sets','card_print_traits'].every(key => /^\d+$/.test(String(maturity[key])))) fail('DRIFT_CANONICAL_MATURITY_REQUIRED');
    if (BigInt(maturity.card_prints) < 40000n || BigInt(maturity.sets) < 150n || BigInt(maturity.card_print_traits) < 5000n) fail('DRIFT_CANONICAL_MATURITY_REQUIRED');
    const result = await client.query(sql);
    await client.query('rollback'); transaction = false;
    return {...result, transport:{canonical_project:'ycdxbpibncqcchqiihfz', host:HOST, verified_tls:true, startup_read_only:true, transaction_read_only:true, snapshot:'repeatable read; rolled back', maturity}};
  } finally {
    if (transaction) { try { await client.query('rollback'); } catch {} }
    await client.end();
  }
}
