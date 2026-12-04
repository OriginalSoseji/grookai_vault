import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/widgets/vault/vault_add_review_sheet.dart';

void main() {
  test('manual additions keep a manual draft title', () {
    expect(
      VaultAddReviewSource.manual.batchTitle('Eevee'),
      'Eevee · manual add',
    );
  });

  test('scanner additions retain their origin in a saved draft title', () {
    expect(
      VaultAddReviewSource.scanner.batchTitle('Eevee'),
      'Eevee · scan add',
    );
  });
}
