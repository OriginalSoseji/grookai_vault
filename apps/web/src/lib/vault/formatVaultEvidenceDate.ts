// Evidence dates use one stated calendar convention on server and client.
// This preserves an imported date-only midnight without depending on the host's
// time zone. Timestamp inputs retain their instant and are labelled as UTC.
export function formatVaultEvidenceDate(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return `${parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  })} (UTC)`;
}
