import { corsHeaders, corsJson } from "../_shared/cors.ts";
import { matchesCollectrMtgIdentity } from "./mtg_identity.ts";
import { matchesCollectrPokemonName } from "./pokemon_name.ts";
import { collectrPokemonNamedFinish } from "./pokemon_named_finish.ts";
import { matchesCollectrPokemonEdition } from "./pokemon_edition.ts";
import { collectrSetTargets } from "./set_scope.ts";
import {
  ImportValidationError,
  field,
  jsonbByteSize,
  normalize,
  number,
  parseCsv,
  aliasReviewRequired,
  previousCardEvidence,
  reviewedCardCounts,
  setName,
  type SourceRow,
  text,
} from "./source.ts";
export type Client = {
  from: (name: string) => any;
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: any; error: any }>;
};
export type Dependencies = {
  requireUser: (request: Request) => Promise<{ userId: string; sb: Client }>;
  createServiceRoleClient: () => Client;
};
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const object = (value: unknown): value is Record<string, any> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const validId = (id: unknown): id is string =>
  typeof id === "string" && uuid.test(id);
export type Selection = {
  sourceIndices: number[];
  cardId: string;
  gvId: string;
  cardPrintingId: string | null;
};
export type Target = Selection & {
  finishKey: string | null;
  desiredQuantity: number;
  condition: string;
  acquisitionCost: number | null;
  createdAt: string | null;
  createdAtDateOnly: boolean;
  notes: string | null;
};
export async function body(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new ImportValidationError("invalid_request");
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 2097152) {
        await reader.cancel();
        throw new ImportValidationError("import_size_limit");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}
const sourceSignature = (row: SourceRow) =>
  JSON.stringify(Object.fromEntries(
    Object.entries(row)
      .filter(([key]) => !["quantity", "qty"].includes(text(key).toLowerCase()))
      .sort(([a], [b]) => a.localeCompare(b)),
  ));
export function selections(raw: unknown, count: number): Selection[] {
  if (!Array.isArray(raw) || raw.length > 5000) {
    throw new ImportValidationError("invalid_import_targets");
  }
  const used = new Set<number>();
  return raw.map((row) => {
    if (
      !object(row) || !validId(row.cardId) || typeof row.gvId !== "string" ||
      !row.gvId || row.gvId.length > 200 ||
      !(row.cardPrintingId == null || validId(row.cardPrintingId)) ||
      !Array.isArray(row.sourceIndices) || row.sourceIndices.length === 0 ||
      row.sourceIndices.length > count
    ) throw new ImportValidationError("invalid_import_targets");
    const indices = row.sourceIndices.map((index: unknown) => {
      if (
        typeof index !== "number" || !Number.isInteger(index) || index < 0 ||
        index >= count || used.has(index)
      ) throw new ImportValidationError("invalid_import_source_indices");
      used.add(index);
      return index;
    }).sort((a: number, b: number) => a - b);
    return {
      sourceIndices: indices,
      cardId: row.cardId.toLowerCase(),
      gvId: row.gvId,
      cardPrintingId: row.cardPrintingId?.toLowerCase() ?? null,
    };
  });
}
export async function resolveTargets(
  client: Client,
  source: SourceRow[],
  selected: Selection[],
): Promise<Target[]> {
  const targets: Target[] = [];
  let total = 0;
  const byCard = new Map<string, any>(), byPrinting = new Map<string, any>();
  const ids = [...new Set(selected.map((r) => r.cardId))].sort();
  for (let start = 0; start < ids.length; start += 100) {
    const chunk = ids.slice(start, start + 100);
    let after: string | null = null;
    while (true) {
      let query = client.from("card_prints").select(
        "id,gv_id,name,number,set_code,variant_key,printed_identity_modifier,identity_domain,rarity,sets(name,game)",
      ).in("id", chunk);
      if (after !== null) query = query.gt("id", after);
      const { data, error } = await query.order("id").limit(500);
      if (error || !Array.isArray(data)) throw new Error("catalog_unavailable");
      if (data.length === 0) break;
      for (const row of data) {
        if (!validId(row.id) || (after !== null && row.id <= after)) {
          throw new Error("catalog_pagination_failed");
        }
        byCard.set(row.id, row);
        after = row.id;
      }
    }
    let offset = 0;
    const seen = new Set<string>();
    while (true) {
      const { data, error } = await client.rpc(
        "get_public_card_printing_options_v1",
        { p_card_print_ids: chunk, p_limit: 1000, p_offset: offset },
      );
      if (error || !Array.isArray(data)) {
        throw new Error("printing_catalog_unavailable");
      }
      if (data.length === 0) break;
      for (const row of data) {
        if (!validId(row.id) || seen.has(row.id)) {
          throw new Error("printing_pagination_failed");
        }
        seen.add(row.id);
        byPrinting.set(row.id, row);
      }
      offset += data.length;
    }
  }
  const identityIds = [...new Set(selected.filter(selection => {
    const base = normalize(source[selection.sourceIndices[0]]);
    return base.game === "mtg" && base.name !== text(byCard.get(selection.cardId)?.name ?? "").toLowerCase();
  }).map(selection => selection.cardId))].sort();
  const identities = new Map<string, Record<string, any>[]>();
  for (let start = 0; start < identityIds.length; start += 100) {
    const chunk = identityIds.slice(start, start + 100);
    let after: string | null = null;
    while (true) {
      let query = client.from("card_print_identity").select(
        "id,card_print_id,identity_domain,identity_key_version,is_active,set_code_identity,printed_number,identity_payload",
      ).in("card_print_id", chunk).eq("is_active", true);
      if (after !== null) query = query.gt("id", after);
      const {data, error} = await query.order("id").limit(500);
      if (error || !Array.isArray(data)) throw new Error("catalog_identity_unavailable");
      if (!data.length) break;
      for (const identity of data) {
        if (!validId(identity.id) || (after !== null && identity.id <= after) || !chunk.includes(identity.card_print_id)) throw new Error("catalog_identity_pagination_failed");
        const group = identities.get(identity.card_print_id) ?? [];
        group.push(identity);
        identities.set(identity.card_print_id, group);
        after = identity.id;
      }
    }
  }
  for (const selectedRow of selected) {
    const original = source[selectedRow.sourceIndices[0]],
      base = normalize(original),
      signature = sourceSignature(original);
    let desired = 0;
    for (const index of selectedRow.sourceIndices) {
      if (sourceSignature(source[index]) !== signature) {
        throw new ImportValidationError("import_metadata_conflict");
      }
      desired += normalize(source[index]).quantity;
    }
    total += desired;
    if (total > 50000) throw new ImportValidationError("import_quantity_limit");
    const card = byCard.get(selectedRow.cardId),
      set = Array.isArray(card?.sets) ? card.sets[0] : card?.sets;
    const namedFinish = base.game === "pokemon" ? collectrPokemonNamedFinish(base.name) : null;
    if (
      !card || card.gv_id !== selectedRow.gvId || !object(set) ||
      (base.game && set.game !== base.game) ||
      (base.game === "pokemon" && !matchesCollectrPokemonEdition({ editionKey: base.editionKey, card })) ||
      (namedFinish ? !matchesCollectrPokemonName({sourceName: namedFinish.name,
        sourceNumber: base.number, game: base.game, card}) : (text(card.name ?? "").toLowerCase() !== base.name &&
        !matchesCollectrPokemonName({sourceName: base.name, sourceNumber: base.number,
          game: base.game, card}) &&
        !matchesCollectrMtgIdentity({sourceName: base.name, sourceNumber: base.number, sourceFinishKey: base.finishKey,
          game: base.game, card, identities: identities.get(card.id) ?? []}))) ||
      !collectrSetTargets(base.set, base.game, base.number, base.name, field(original, "card number", "number")).includes(setName(set.name ?? "", base.game)) ||
      number(card.number ?? "") !== base.number
    ) throw new ImportValidationError("import_card_identity_mismatch");
    let finishKey = base.finishKey;
    if (finishKey === null) {
      const options = [...byPrinting.values()].filter(option =>
        option.card_print_id === card.id && option.finish_is_active === true);
      if (options.length !== 1 || options[0].id !== selectedRow.cardPrintingId) {
        throw new ImportValidationError("import_printing_requires_review");
      }
      finishKey = options[0].finish_key;
    }
    if (finishKey !== null) {
      const printing = byPrinting.get(selectedRow.cardPrintingId ?? "");
      if (
        !printing || printing.card_print_id !== card.id ||
        printing.finish_key !== finishKey ||
        printing.finish_is_active !== true
      ) throw new ImportValidationError("import_printing_identity_mismatch");
      if (
        [...byPrinting.values()].filter((option) =>
          option.card_print_id === card.id &&
          option.finish_key === finishKey &&
          option.finish_is_active === true
        ).length !== 1
      ) throw new ImportValidationError("import_printing_requires_review");
    } else if (selectedRow.cardPrintingId !== null) {
      throw new ImportValidationError("import_finish_requires_review");
    }
    targets.push({
      ...selectedRow,
      finishKey,
      desiredQuantity: desired,
      condition: base.condition,
      acquisitionCost: base.acquisitionCost,
      createdAt: base.createdAt,
      createdAtDateOnly: base.createdAtDateOnly,
      notes: base.notes,
    });
  }
  return targets;
}
export function createCollectionImportHandler(dependencies: Dependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }
    if (request.method !== "POST") {
      return corsJson(405, { error: "method_not_allowed" });
    }
    let auth: Awaited<ReturnType<Dependencies["requireUser"]>>;
    try {
      auth = await dependencies.requireUser(request);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      const unauthorized = ["missing_bearer_token", "invalid_jwt"].includes(
        code ?? "",
      );
      return corsJson(unauthorized ? 401 : 503, {
        error: unauthorized ? "sign_in_required" : "import_unavailable",
      });
    }
    let recovered: Record<string, any> | null = null;
    let requestId: string,
      sourceSha256: string,
      sourceRows: SourceRow[],
      targets: Target[];
    try {
      const input = await body(request);
      if (!object(input) || input.ownerUserId !== auth.userId) {
        return corsJson(409, { error: "import_account_changed" });
      }
      if (!validId(input.requestId) || typeof input.csvText !== "string") {
        throw new ImportValidationError("invalid_request");
      }
      requestId = input.requestId;
      sourceRows = parseCsv(input.csvText);
      const protectedInput = input.reviewedTargets !== undefined;
      if (protectedInput && (input.targets !== undefined || !Array.isArray(input.reviewedCardQuantities))) {
        throw new ImportValidationError("invalid_import_targets");
      }
      const selected = selections(protectedInput ? input.reviewedTargets : input.targets, sourceRows.length);
      sourceSha256 = Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(input.csvText),
          ),
        ),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      const earlier = input.reviewedCardQuantities === undefined &&
        selected.some(s => s.sourceIndices.some(i => aliasReviewRequired(sourceRows[i])));
      if (earlier) {
        // V2 has no receipt RPC. Use only the immutable success for this owner,
        // request and source. Missing evidence must never enter the write path.
        const saved = await dependencies.createServiceRoleClient()
          .from("vault_collection_import_receipts_v2")
          .select("user_id,request_id,status,result")
          .eq("user_id", auth.userId).eq("request_id", requestId)
          .maybeSingle();
        if (saved.error) throw new Error("receipt_unavailable");
        if (saved.data === null) throw new ImportValidationError("import_quantity_review_required");
        if (saved.data.user_id !== auth.userId || saved.data.request_id !== requestId ||
          saved.data.result?.requestId !== requestId) throw new Error("receipt_mismatch");
        // A failed receipt is terminal for this owner and UUID. Do not mistake
        // it for a missing response or replay a changed count using that UUID.
        if (saved.data.status === "failed" && saved.data.result.success === false &&
          ["vault_paused", "import_failed"].includes(saved.data.result.error)) {
          return corsJson(422, { error: saved.data.result.error, requestId });
        }
        if (saved.data.status !== "succeeded" || saved.data.result?.success !== true ||
          saved.data.result?.sourceSha256 !== sourceSha256) throw new Error("receipt_mismatch");
        recovered = saved.data.result;
        const evidence = sourceRows.slice();
        for (const s of selected) {
          for (const i of s.sourceIndices) evidence[i] = previousCardEvidence(sourceRows[i]);
        }
        targets = await resolveTargets(auth.sb, evidence, selected);
      } else {
        reviewedCardCounts(sourceRows, selected, input.reviewedCardQuantities);
        targets = await resolveTargets(auth.sb, sourceRows, selected);
      }
      if (
        jsonbByteSize(sourceRows) + jsonbByteSize(targets) > 2097152
      ) throw new ImportValidationError("import_size_limit");
    } catch (error) {
      if (error instanceof ImportValidationError) {
        return corsJson(400, { error: error.message });
      }
      if (error instanceof SyntaxError) {
        return corsJson(400, { error: "invalid_request" });
      }
      return corsJson(503, { error: "catalog_unavailable" });
    }
    try {
      const { data, error } = recovered !== null ? { data: recovered, error: null } : await dependencies.createServiceRoleClient().rpc(
        "admin_import_vault_collection_v2",
        {
          p_user_id: auth.userId,
          p_request_id: requestId,
          p_source_sha256: sourceSha256,
          p_source_rows: sourceRows,
          p_targets: targets,
        },
      );
      if (error || !object(data) || data.requestId !== requestId) {
        return corsJson(503, {
          error: "import_outcome_unconfirmed",
          requestId,
        });
      }
      if (data.success !== true) {
        return corsJson(data.error === "import_request_conflict" ? 409 : 422, {
          error: data.error === "vault_paused"
            ? "vault_paused"
            : data.error === "import_request_conflict"
            ? "import_request_conflict"
            : "import_failed",
          requestId,
        });
      }
      if (
        data.sourceSha256 !== sourceSha256 ||
        data.sourceRows !== sourceRows.length ||
        !Number.isSafeInteger(data.reviewRows) || data.reviewRows < 0 ||
        data.reviewRows > sourceRows.length ||
        !Number.isSafeInteger(data.importedCards) || data.importedCards < 0 ||
        data.importedCards >
          targets.reduce((sum, row) => sum + row.desiredQuantity, 0) ||
        !Number.isSafeInteger(data.importedEntries) ||
        data.importedEntries < 0 || data.importedEntries > targets.length ||
        !Array.isArray(data.targets) || data.targets.length !== targets.length
      ) {
        return corsJson(503, {
          error: "import_outcome_unconfirmed",
          requestId,
        });
      }
      const expected = new Map(
        targets.map((row) => [JSON.stringify(row.sourceIndices), row]),
      );
      const returnedIds = new Set<string>();
      for (const target of data.targets) {
        if (
          !object(target) || !Array.isArray(target.sourceIndices) ||
          !Array.isArray(target.instanceIds)
        ) {
          return corsJson(503, {
            error: "import_outcome_unconfirmed",
            requestId,
          });
        }
        const key = JSON.stringify(target.sourceIndices),
          row = expected.get(key);
        if (
          !row || target.cardId !== row.cardId ||
          target.cardPrintingId !== row.cardPrintingId ||
          target.instanceIds.length !== row.desiredQuantity ||
          target.instanceIds.some((id: unknown) => !validId(id)) ||
          new Set(target.instanceIds).size !== target.instanceIds.length
        ) {
          return corsJson(503, {
            error: "import_outcome_unconfirmed",
            requestId,
          });
        }
        for (const id of target.instanceIds) {
          if (returnedIds.has(id)) {
            return corsJson(503, {
              error: "import_outcome_unconfirmed",
              requestId,
            });
          }
          returnedIds.add(id);
        }
        expected.delete(key);
      }
      return corsJson(200, recovered !== null ? { ...data, priorCardAliases: true } : data);
    } catch {
      return corsJson(503, { error: "import_outcome_unconfirmed", requestId });
    }
  };
}
