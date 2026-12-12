export function formatPlatformCredit(microCny: number): string {
  return microCny > 0 && microCny < 10000 ? '不足 ¥0.01' : '¥' + (microCny / 1000000).toFixed(2);
}
