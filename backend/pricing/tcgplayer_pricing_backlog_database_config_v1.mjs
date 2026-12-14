import { marketPipelineDatabaseConfigV1 } from './market_pipeline_database_config_v1.mjs';

// Use the existing canonical transport guard. URL text must never decide whether
// remote TLS is enabled, and pg URL SSL options must not replace verified TLS.
export function tcgplayerPricingBacklogDatabaseConfigV1(connectionString, environment = process.env) {
  return {
    ...marketPipelineDatabaseConfigV1(connectionString, environment, {
      readOnly: true,
      applicationName: 'tcgplayer_pricing_backlog_v1_read_only',
    }),
    connectionTimeoutMillis: 15_000,
    statement_timeout: 120_000,
    query_timeout: 125_000,
  };
}
