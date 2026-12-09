const MTG_CATALOG_SUPERVISOR_VERSION = "MTG_CATALOG_SUPERVISOR_V1";

export function verifiedSupervisorDatabaseOptionsV1(connectionString, ca) {
  const url = new URL(connectionString);
  if (url.hostname !== 'aws-1-us-east-2.pooler.supabase.com' || url.port !== '5432' ||
      decodeURIComponent(url.username) !== 'postgres.ycdxbpibncqcchqiihfz' || url.pathname !== '/postgres') {
    throw new Error('Supervisor database endpoint differs from the verified production session pooler');
  }
  if (!ca?.includes('-----BEGIN CERTIFICATE-----')) throw new Error('Verified supervisor CA is required');
  for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) url.searchParams.delete(key);
  return { connectionString: url.href, ssl: { ca, rejectUnauthorized: true, servername: url.hostname },
    options: '-c default_transaction_read_only=on', connectionTimeoutMillis: 15_000,
    query_timeout: 65_000, statement_timeout: 60_000, application_name: MTG_CATALOG_SUPERVISOR_VERSION };
}

