const currency = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });

export function formatPlatformCredit(microCny: number): string {
  return microCny > 0 && microCny < 10_000 ? "不足 ¥0.01" : currency.format(microCny / 1_000_000);
}
