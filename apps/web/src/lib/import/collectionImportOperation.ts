// Older APIs accept only preview and save. Paired aliases may have changed
// meaning, including on a pending request restored from a previous version.
// The server independently parses the CSV and verifies every selected target.
export function collectionImportOperation(
  action: "preview" | "save",
  csv: string,
  reviewed?: readonly (number | null)[],
) {
  // Inspect the full input conservatively, including multiline quoted headers.
  const paired = (/quantity/i.test(csv) && /qty/i.test(csv)) ||
    (/variance/i.test(csv) && /finish/i.test(csv));
  if (!paired) return action;
  if (action === "preview") return "preview-reviewed";
  return reviewed === undefined ? "retry-pending" : "save-reviewed";
}
