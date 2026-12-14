# grookai Objects — Flutter implementation

This directory contains the shared Memory, For Sale and Lot renderers used by
the application. The original `Memory & For Sale Cards - Codex Implementation
Plan.dc.html` explains the design's provenance; its PR1–PR5 checklist is a
historical plan, not the current implementation status.

Follow the [engineering rulebook](../../../docs/GROOKAI_RULEBOOK.md),
[active contracts](../../../docs/CONTRACT_INDEX.md),
[visual system](../../../docs/contracts/APP_VISUAL_SYSTEM_CONTRACT_V1.md) and
[brand and typography contract](../../../docs/contracts/BRAND_TYPOGRAPHY_CONTRACT_V1.md).

## Object and layout model

`GrookaiObject` carries `type`, `skin`, `layout`, `fields` and `metadata`, with
JSON serialization. `GrookaiObjectRenderer` takes the object, `showFront` and an
optional `onPrimaryAction`. It looks up the layout without per-type branching.
The registered layouts are `memory.v1`, `sale.v1` and `lot.v1`; an unknown layout
renders an unsupported-layout placeholder.

`MemoryCardData`, `SaleListingData` and `LotListingData` adapt the field map for
their layouts through `toFields()` / `fromFields()`. The renderer does not own
inventory, persistence, authorization or publishing behavior. Those boundaries
belong to the calling screens and services.

## Shared rendering

- [Object envelope](grookai_object.dart), [typed fields](grookai_object_models.dart)
  and [layout registry](grookai_object_layout_registry.dart).
- [Renderer](grookai_object_renderer.dart) and
  [400 × 560 frame](grookai_object_frame.dart).
- [Skin tokens](grookai_object_skin.dart) and
  [skin picker](grookai_object_skin_picker.dart): onyx, ivory and kraft are
  choices for an individual object, rather than a global application theme.
- [Shared atoms](grookai_object_atoms.dart), including `CardFooterBrand` and
  cached artwork with a fallback image and placeholder.
- [Memory](memory_card_widgets.dart), [single-card sale](sale_card_widgets.dart)
  and [lot](lot_card_widgets.dart) front/back layouts.

Fonts use bundled Roboto through `GvTypography`; the historical helper names
`monoLabel()` and `serifTitle()` do not select separate typefaces. The footer
loads the existing logo asset and uses the shared `GrookaiBrandText` wordmark.
Do not replace these with runtime font downloads or a placeholder emblem.

## Export and sharing

[GrookaiObjectFlattenedRenderer](grookai_object_flattened_renderer.dart) wraps one
selected side in a `RepaintBoundary` at the native frame size.
[GrookaiObjectDestinationExportRenderer](grookai_object_destination_export_renderer.dart)
provides destination layouts: Instagram Feed (360 × 450 logical pixels), Story
(360 × 640), eBay Listing (360 × 360) and Save Image (400 × 560).
The [destination sheet](grookai_object_share_destination_sheet.dart) lists the
destinations available for the object. eBay Listing accepts sale and lot objects.

[GrookaiObjectExportService](../../services/grookai_objects/grookai_object_export_service.dart)
validates the destination, captures the caller's painted boundary as PNG and
shares one or more PNGs through `share_plus`. The default capture pixel ratio is
3. The caller must mount the renderer for the requested destination and side
with the matching boundary key; passing a destination to the service does not
construct that renderer or composite both sides. Rendering one side also does
not implement an interactive flip control.

Destination names describe output shapes. Creating or sharing an image does not
prove a provider listing was published, a payment completed or inventory changed.

## Application integration and verification

Existing [Objects screens](../../screens/grookai_objects/) provide capture,
sale terms, lot pricing and collector-memory surfaces. Supporting services live
under [grookai Objects services](../../services/grookai_objects/) and
[collector memory service](../../services/vault/collector_memory_service.dart).
Vault multi-selection is wired in [main_vault.dart](../../main_vault.dart).
Their presence is implementation evidence; release acceptance must separately
verify the advertised workflow and its backend/runtime dependencies.

[Existing tests](../../../test/grookai_objects/) cover renderer goldens,
export behavior, adapters, inventory, listing services, memory screens,
artwork fallback, skin selection and Vault lot selection. Keep the brand and
typography checks intact. New object types require their own approved scope;
this README does not expand the three implemented layouts.
