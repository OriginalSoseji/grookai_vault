import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/scanner_v5/scanner_v5_identity_service.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

Future<String> identify(String mode, int count) async {
  final client = MockClient((_) async {
    final payload = {
      'ok': true,
      'mode': mode,
      'candidates': List.generate(
        count,
        (i) => {
          'card_id': '00000000-0000-4000-8000-00000000000${i + 1}',
          'name': 'Synthetic card $i',
          'distance': i / 10,
        },
      ),
    };
    return http.Response(jsonEncode(payload), 200);
  });
  final service = ScannerV5IdentityService(
    client: client,
    endpoint: 'https://synthetic.invalid/identify',
  );
  try {
    final result = await service.identify(Uint8List(1));
    final ids = result.candidates.map((c) => c.cardId!.substring(35)).join();
    return '${result.mode}:$ids';
  } on ScannerV5ProtocolException {
    return 'rejected';
  } finally {
    service.dispose();
    client.close();
  }
}

void main() {
  for (final entry in const {
    0: 'rejected',
    1: 'embedding_only:1',
    2: 'embedding_only:12',
    3: 'embedding_only:123',
    4: 'rejected',
  }.entries) {
    test('visual candidate count ${entry.key}', () async {
      expect(await identify('embedding_only', entry.key), entry.value);
    });
  }
  test('unreadable result cannot contain a candidate', () async {
    expect(await identify('unreadable', 1), 'rejected');
  });
  test('unreadable result keeps the retake path', () async {
    expect(await identify('unreadable', 0), 'unreadable:');
  });
}
