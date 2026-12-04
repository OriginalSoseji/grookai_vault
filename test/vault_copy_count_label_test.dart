import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/vault/vault_copy_count_label.dart';

void main() {
  test('copy count label uses singular and plural collector language', () {
    expect(vaultOwnedCopyCountLabel(1), '1 copy');
    expect(vaultOwnedCopyCountLabel(4), '4 copies');
  });

  test('copy count label clamps invalid negative counts', () {
    expect(vaultOwnedCopyCountLabel(-2), '0 copies');
  });
}
