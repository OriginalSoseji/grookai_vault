import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:grookai_vault/services/scanner_v5/scanner_v5_identity_service.dart';

void main() {
  Map<String, Object?> payload(String mode, {String? id}) => {
    'ok': true,
    'mode': mode,
    'candidates': mode == 'unreadable'
        ? []
        : [
            {
              'id': 'SYNTHETIC_VISUAL',
              'gv_id': 'SYNTHETIC_VISUAL',
              'card_id': id ?? '00000000-0000-4000-8000-000000000002',
              'distance': 0.1,
              'name': 'Synthetic fixture',
            },
          ],
    'latency_ms': {'total_ms': 1},
  };
  Future<ScannerV5IdentifyResult> request(Map<String, Object?> body) async {
    final client = MockClient((req) async {
      expect(req.method, 'POST');
      expect(req.url.host, 'synthetic.invalid');
      return http.Response(jsonEncode(body), 200);
    });
    final service = ScannerV5IdentityService(
      client: client,
      endpoint: 'https://synthetic.invalid/identify',
    );
    try {
      return await service.identify(Uint8List.fromList([1, 2, 3]));
    } finally {
      service.dispose();
      client.close();
    }
  }

  for (final mode in ['ocr_exact', 'fused']) {
    test('rejects $mode as production identity authority', () async {
      await expectLater(
        request(payload(mode)),
        throwsA(isA<ScannerV5ProtocolException>()),
      );
    });
  }
  test('preserves valid visual candidate and canonical UUID', () async {
    final result = await request(payload('embedding_only'));
    expect(result.mode, 'embedding_only');
    expect(
      result.candidates.single.cardId,
      '00000000-0000-4000-8000-000000000002',
    );
  });
  test('preserves explicit unreadable retake result', () async {
    final result = await request(payload('unreadable'));
    expect(result.candidates, isEmpty);
    expect(result.mode, 'unreadable');
  });
  test('keeps malformed canonical identity refusal', () async {
    await expectLater(
      request(payload('embedding_only', id: 'not-a-canonical-uuid')),
      throwsA(isA<ScannerV5ProtocolException>()),
    );
  });
}
