import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:grookai_vault/main.dart' show chooseVaultCopyForRemoval;
import 'package:grookai_vault/services/vault/vault_card_service.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('vault quantity removal can archive by card id without anchor', () {
    final vault = File('lib/main_vault.dart').readAsStringSync();
    final manage = File(
      'lib/screens/vault/vault_manage_card_screen.dart',
    ).readAsStringSync();
    final service = File(
      'lib/services/vault/vault_card_service.dart',
    ).readAsStringSync();

    final incQty = RegExp(
      r'Future<void> _incQty[\s\S]*?\n  Future<bool> _delete',
    ).firstMatch(vault)!.group(0)!;
    final delete = RegExp(
      r'Future<bool> _delete[\s\S]*?\n  void _showVaultMutationError',
    ).firstMatch(vault)!.group(0)!;

    expect(
      incQty,
      contains("final cardId = (row['card_id'] ?? '').toString().trim();"),
    );
    expect(incQty, contains('if (_uid == null || cardId.isEmpty)'));
    expect(incQty, isNot(contains('vaultItemId.isEmpty || cardId.isEmpty')));
    expect(incQty, contains('VaultCardService.archiveOneVaultItem'));
    expect(
      incQty,
      contains(
        "_showVaultMutationError('Unable to update this card. Try again.')",
      ),
    );

    expect(
      delete,
      contains("final cardId = (row['card_id'] ?? '').toString().trim();"),
    );
    expect(delete, contains('if (_uid == null || cardId.isEmpty)'));
    expect(delete, isNot(contains('vaultItemId.isEmpty || cardId.isEmpty')));
    expect(
      delete,
      contains('final previousItems = _removeVaultRowOptimistically(row);'),
    );
    expect(
      delete,
      contains('_restoreVaultRowsAfterFailedDelete(previousItems);'),
    );
    expect(delete, contains('VaultCardService.archiveAllVaultItems'));
    expect(delete, contains('return true;'));
    expect(delete, contains('return false;'));
    expect(
      delete,
      contains(
        "_showVaultMutationError('Unable to remove this card. Try again.')",
      ),
    );

    expect(service, contains("'p_vault_item_id': _trimmedOrNull(vaultItemId)"));
    expect(manage, contains('Future<void> _removeAllCopies'));
    expect(manage, contains("title: const Text('Remove all copies?')"));
    expect(manage, contains('VaultCardService.archiveAllVaultItems'));
    expect(manage, contains("data.totalCopies > 1 ? 'Remove all copies'"));
    expect(manage, contains('Navigator.of(context).pop(true);'));
  });

  for (final platform in [TargetPlatform.android, TargetPlatform.iOS]) {
    testWidgets(
      'Remove the chosen raw copy beside a graded sibling on $platform',
      (tester) async {
        final copies = sampleRows().map(VaultManageCardCopy.fromJson).toList();
        VaultManageCardCopy? result;
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(platform: platform),
            home: Scaffold(
              body: Builder(
                builder: (context) => TextButton(
                  child: const Text('Choose'),
                  onPressed: () async {
                    result = await chooseVaultCopyForRemoval(context, copies);
                  },
                ),
              ),
            ),
          ),
        );
        await tester.tap(find.text('Choose'));
        await tester.pumpAndSettle();
        expect(
          tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
          isNull,
        );
        expect(find.textContaining('PSA'), findsOneWidget);
        await tester.tap(find.text('GVVI-EE000000-000002'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Remove copy'));
        await tester.pumpAndSettle();
        expect(result, same(copies[1]));
        expect(result!.isGraded, isFalse);
        await tester.tap(find.text('Choose'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Cancel'));
        await tester.pumpAndSettle();
        expect(result, isNull);
      },
    );
  }

  test(
    'Only the chosen instance goes through the exact Square-aware path',
    () async {
      final writes = <String>[];
      final rows = sampleRows();
      final client = await fixture(rows, writes);
      Future<bool> remove(
        Future<VaultManageCardCopy?> Function(List<VaultManageCardCopy>) pick,
      ) => VaultCardService.archiveOneVaultItem(
        client: client,
        userId: owner,
        cardId: parent,
        chooseCopy: pick,
      );

      expect(await remove((_) async => null), isFalse);
      expect(writes, isEmpty);
      expect(
        await remove((copies) async {
          expect(copies.first.cardPrintingId, isNotNull);
          return copies.first;
        }),
        isTrue,
      );
      expect(writes.single, rows.first['instance_id']);
      writes.clear();
      await expectLater(
        remove((copies) async {
          rows.first['cert_number'] = 'changed';
          return copies.first;
        }),
        throwsA(isA<Exception>()),
      );
      expect(writes, isEmpty);
      expect(
        await remove((copies) async {
          expect(copies.first.isGraded, isTrue);
          expect(copies[1].printingGvId, 'GV-RAW');
          return copies[1];
        }),
        isTrue,
      );
      expect(writes, [rows[1]['instance_id']]);
      await expectLater(
        remove((copies) async {
          final selected = copies.last;
          rows.removeLast();
          return selected;
        }),
        throwsA(isA<Exception>()),
      );
      expect(writes, [rows[1]['instance_id']]);
      rows.last['gv_vi_id'] = null;
      await expectLater(
        remove((_) async => fail('Unidentified copy offered')),
        throwsA(isA<Exception>()),
      );
      expect(writes, [rows[1]['instance_id']]);
    },
  );
}

const owner = 'ee000000-0000-4000-8000-000000000001';
const parent = 'ee000000-0000-4000-8000-000000000002';
List<Map<String, dynamic>> sampleRows() => [
  for (var i = 1; i <= 3; i++)
    {
      'instance_id': 'ee000000-0000-4000-8000-00000000001$i',
      'gv_vi_id': 'GVVI-EE000000-00000$i',
      'card_printing_id': i == 1
          ? null
          : 'ee000000-0000-4000-8000-00000000002$i',
      'condition_label': 'NM',
      'is_graded': i == 1,
      if (i == 1) ...{'grader': 'PSA', 'grade': '9'},
    },
];

Future<SupabaseClient> fixture(
  List<Map<String, dynamic>> rows,
  List<String> writes,
) async {
  final client = SupabaseClient(
    'https://fixture.invalid',
    'local-only',
    authOptions: const AuthClientOptions(autoRefreshToken: false),
    httpClient: MockClient((request) async {
      http.Response reply(Object data) => http.Response(
        jsonEncode(data),
        200,
        request: request,
        headers: {'content-type': 'application/json'},
      );
      switch (request.url.pathSegments.last) {
        case 'token':
          return reply({
            'access_token': 'local-only',
            'refresh_token': 'fixture',
            'token_type': 'bearer',
            'expires_in': 3600,
            'user': {
              'id': owner,
              'aud': 'authenticated',
              'role': 'authenticated',
              'app_metadata': {},
              'user_metadata': {},
              'created_at': '2026-12-01T00:00:00Z',
            },
          });
        case 'vault_mobile_card_copies_v1':
          expect(jsonDecode(request.body), {
            'p_card_print_id': parent,
            'p_vault_item_id': null,
          });
          return reply(
            (request.url.queryParameters['offset'] ?? '0') == '0' ? rows : [],
          );
        case 'vault_item_instances':
          expect(request.url.queryParameters['user_id'], 'eq.$owner');
          return reply([
            for (final row in rows)
              {
                'id': row['instance_id'],
                'card_printing_id': row['is_graded'] == true
                    ? 'ee000000-0000-4000-8000-000000000039'
                    : row['card_printing_id'],
              },
          ]);
        case 'card_printings':
          return reply([
            for (final row in rows.skip(1))
              {
                'id': row['card_printing_id'],
                'printing_gv_id': 'GV-RAW',
                'finish_key': 'normal',
              },
          ]);
        case 'vault_archive_exact_instance_v1':
          writes.add(jsonDecode(request.body)['p_instance_id'] as String);
          return reply({'ok': true});
        default:
          fail('Unexpected call to fixture');
      }
    }),
  );
  addTearDown(client.dispose);
  await client.auth.signInWithPassword(
    email: 'qa@fixture.invalid',
    password: 'synthetic-local-only',
  );
  return client;
}
