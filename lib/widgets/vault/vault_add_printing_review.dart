import 'package:flutter/material.dart';

import 'vault_printing_picker.dart';

/// An unknown finish is an explicit ownership choice, never a new printing.
class VaultAddPrintingSelection {
  const VaultAddPrintingSelection.exact(VaultPrintingChoice choice)
    : printing = choice;
  const VaultAddPrintingSelection.unassigned() : printing = null;

  final VaultPrintingChoice? printing;
  String? get printingId => printing?.id;
  String? get finishLabel => printing?.label;
  bool get isUnassigned => printing == null;
}

/// Failed lookups propagate. Only two successful empty reads around explicit
/// consent can produce an unassigned choice; no write is performed here.
Future<VaultAddPrintingSelection?> resolveVaultAddPrinting({
  required Future<List<VaultPrintingChoice>> Function() load,
  required Future<VaultPrintingChoice?> Function() choose,
  required Future<bool> Function() confirmUnassigned,
  required VoidCallback assertActorUnchanged,
  String? preferredPrintingId,
}) async {
  assertActorUnchanged();
  final options = await load();
  assertActorUnchanged();
  final preferred = (preferredPrintingId ?? '').trim();
  if (preferred.isNotEmpty) {
    final matches = options.where(
      (choice) => choice.id == preferred || choice.printingGvId == preferred,
    );
    if (matches.length != 1) {
      throw StateError('The selected variant is unavailable. Choose it again.');
    }
    return VaultAddPrintingSelection.exact(matches.single);
  }
  if (options.isEmpty) {
    final confirmed = await confirmUnassigned();
    assertActorUnchanged();
    if (!confirmed) return null;
    final latest = await load();
    assertActorUnchanged();
    if (latest.isNotEmpty) {
      throw StateError(
        'Verified variants are now available. Choose the exact one before adding.',
      );
    }
    return const VaultAddPrintingSelection.unassigned();
  }
  if (options.length == 1) {
    return VaultAddPrintingSelection.exact(options.single);
  }
  final chosen = await choose();
  assertActorUnchanged();
  if (chosen == null) return null;
  final matches = options.where((choice) => choice.id == chosen.id);
  if (matches.length != 1) {
    throw StateError(
      'The selected variant changed. Review the available choices.',
    );
  }
  return VaultAddPrintingSelection.exact(matches.single);
}

Future<bool> confirmUnassignedVaultPrinting(BuildContext context) async {
  return await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Add with printing unassigned?'),
          content: const Text(
            'This card is cataloged, but its finishes are not verified yet. '
            'Your copy will be saved as Printing unassigned, without an exact '
            'finish or market value.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('Add unassigned copy'),
            ),
          ],
        ),
      ) ??
      false;
}
