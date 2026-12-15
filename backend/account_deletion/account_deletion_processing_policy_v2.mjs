import { createHash } from 'node:crypto';
import { buildDeletionDecision, classifyReference } from './account_deletion_policy_v1.mjs';
export const PROCESSING_PLAN_VERSION = 'ACCOUNT_DELETION_PROCESSING_PLAN_V2';
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function stable(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
}
export const digest = value => createHash('sha256').update(typeof value === 'string' ? value : stable(value)).digest('hex');
export function storageAttributionV2(rows, subject) {
  if (!UUID.test(subject) || !Array.isArray(rows) || rows.length > 1000) throw Error('storage_inventory_out_of_scope');
  const target = subject.toLowerCase(); const result = [];
  for (const row of rows) {
    if (!row || typeof row.bucket_id !== 'string' || typeof row.name !== 'string' || !row.name || row.name.length > 2048) throw Error('invalid_storage_inventory');
    const values = [row.owner, row.owner_id].filter(x => x !== null && x !== undefined && x !== '');
    const owners = values.map(x => String(x).toLowerCase());
    const pathMatches = row.name.startsWith(target + '/') || (row.bucket_id === 'profile-media' && row.name.startsWith('profiles/' + target + '/'));
    const ownerMatches = owners.includes(target);
    if (!ownerMatches && !pathMatches) continue;
    const profileOwner = row.bucket_id === 'profile-media' ? /^profiles\/([^/]+)\//.exec(row.name)?.[1]?.toLowerCase() : null;
    const conflict = owners.some(x => !UUID.test(x) || x !== target) || (profileOwner && profileOwner !== target);
    const attribution = conflict ? 'conflicting_owner_review_required' : owners.length === 0 ? 'ownerless_object_review_required' : 'verified_owner';
    result.push({ object_sha256: digest(row), bucket_sha256: digest(row.bucket_id), attribution });
  }
  return result.sort((a, b) => a.object_sha256.localeCompare(b.object_sha256));
}
export function referenceDispositionV2(row) {
  const legacy = classifyReference(row);
  if (row.schema_name === 'auth') return { ...legacy, processing_policy: row.delete_action === 'CASCADE' ? 'managed_Auth_cascade' : 'Auth_retention_review_required' };
  if (row.schema_name !== 'public') return { ...legacy, processing_policy: 'external_workspace_closeout_required' };
  if (row.table_name === 'public_profiles' && row.column_name === 'user_id' && row.delete_action === 'CASCADE') return { ...legacy, processing_policy: 'profile_cascade_eligible' };
  return { ...legacy, processing_policy: 'dedicated_retention_review_required' };
}
export function processingDecisionV2({ references, activeOwnedBinders, storage, targetExists, targetSoftDeleted }) {
  if (!targetExists || targetSoftDeleted) return 'independent_lifecycle_review_required';
  const legacy = buildDeletionDecision({ references: references.filter(x => x.schema_name === 'public'), activeOwnedBinders });
  if (!legacy.hard_delete_allowed) return legacy.decision;
  if (storage.some(x => x.attribution !== 'verified_owner')) return 'storage_attribution_review_required';
  if (references.some(x => x.row_count > 0 && !['managed_Auth_cascade', 'profile_cascade_eligible'].includes(referenceDispositionV2(x).processing_policy))) return 'dedicated_retention_review_required';
  return 'eligible_for_independent_hard_delete_review';
}
