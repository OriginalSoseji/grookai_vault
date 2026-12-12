import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/vault/vault_recent_rows.dart';

void main() {
  const now = '2026-11-24T12:00:00Z';
  final fixedNow = DateTime.parse(now);

  test('keeps the inclusive 30-day boundary and sorts newest first', () {
    final rows = VaultRecentRows.withinLast30Days([
      {'id': 'old', 'created_at': '2026-10-25T11:59:59Z'},
      {'id': 'boundary', 'created_at': '2026-10-25T12:00:00Z'},
      {'id': 'newer', 'created_at': '2026-11-20T12:00:00Z'},
      {'id': 'newest', 'created_at': '2026-11-24T11:59:00Z'},
    ], now: fixedNow);

    expect(rows.map((row) => row['id']), ['newest', 'newer', 'boundary']);
    expect(() => rows.add({'id': 'mutation'}), throwsUnsupportedError);
  });

  test('ignores malformed, missing, and future timestamps', () {
    final rows = VaultRecentRows.withinLast30Days([
      {'id': 'invalid', 'created_at': 'yesterday-ish'},
      {'id': 'missing'},
      {'id': 'future', 'created_at': '2026-11-24T12:00:01Z'},
      {'id': 'current', 'created_at': now},
    ], now: fixedNow);

    expect(rows.map((row) => row['id']), ['current']);
  });
}
