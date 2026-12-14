String vaultOwnedCopyCountLabel(int count) {
  final safeCount = count < 0 ? 0 : count;
  return '$safeCount ${safeCount == 1 ? 'copy' : 'copies'}';
}
