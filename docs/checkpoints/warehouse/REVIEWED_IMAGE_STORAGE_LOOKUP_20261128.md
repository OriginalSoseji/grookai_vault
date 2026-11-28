# Reviewed image Storage lookup repair — November 28, 2026

The real founder execution approval was received for the original 33 reviewed
League Reverse images. The registered run passed its read-only scope check,
then stopped on its first missing derived-object lookup. No derived objects,
warehouse approvals, stages or canonical image updates were created. Read-only
reconciliation verified all 33 originals and independently listed all 33 empty
derived directories. The approved failed attempt and every original review stay
retained; they must not be reset or replayed.

The locked SDK's binary download path returns `StorageUnknownError("{}")` for
this ordinary missing object. Its retained underlying response is HTTP400 with
Storage `statusCode: "404"`, `not_found` and `NoSuchKey`. The official JSON object
information API correctly returns `StorageApiError`, status400/statusCode404.
The original worker required an explicit404 and therefore correctly stopped
when the binary SDK error hid that information.

Use the official SDK object-information API before downloading a derived image.
Only an explicit Storage API404 with HTTP400/404 means absence. Every other
metadata error stops. Existing objects still require full byte readback; failed
downloads remain uncertainty. Original and copied bytes, private-bucket checks,
no-overwrite uploads, one upload attempt and independent reconciliation remain
unchanged. No dependency, identity, pricing, schema or write ceiling changes.

Regression tests use the actual locked SDK with controlled HTTP responses,
including the previously missed wrapper behavior, permissions, server errors,
contradictory status fields, malformed bodies and failed existing-object reads.
The owned PostgreSQL harness also exercises the metadata guard in the complete
33-image composition. Source release and a fresh source-bound execution version
remain required; unchanged visual confirmations must not be requested again.

Current operator evidence is retained in
`C:/grookai_vault_operator_artifacts/reviewed_image_storage_repair_20261128/`.
The original approval/Storage reconciliation is under
`C:/grookai_vault_operator_artifacts/founder_reviewed_image_publication_release_20261127/`.
