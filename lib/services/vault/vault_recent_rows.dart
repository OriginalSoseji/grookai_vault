/// Selects the cards added during the current 30-day window, newest first.
abstract final class VaultRecentRows {
  static const window = Duration(days: 30);

  static List<Map<String, dynamic>> withinLast30Days(
    List<Map<String, dynamic>> rows, {
    DateTime? now,
  }) {
    final end = now ?? DateTime.now();
    final start = end.subtract(window);
    final datedRows =
        <({int index, DateTime createdAt, Map<String, dynamic> row})>[];
    for (var index = 0; index < rows.length; index += 1) {
      final row = rows[index];
      final createdAt = DateTime.tryParse((row['created_at'] ?? '').toString());
      if (createdAt == null ||
          createdAt.isBefore(start) ||
          createdAt.isAfter(end)) {
        continue;
      }
      datedRows.add((index: index, createdAt: createdAt, row: row));
    }
    datedRows.sort((a, b) {
      final byDate = b.createdAt.compareTo(a.createdAt);
      return byDate != 0 ? byDate : a.index.compareTo(b.index);
    });
    return List<Map<String, dynamic>>.unmodifiable(
      datedRows.map((entry) => entry.row),
    );
  }
}
