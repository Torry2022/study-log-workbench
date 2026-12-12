const currency = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });

export function formatPlatformCredit(microCny: number): string {
  return microCny > 0 && microCny < 10_000 ? "不足 ¥0.01" : currency.format(microCny / 1_000_000);
}

export type PlatformModel = { id: string; name: string; blocked?: "member" | "site" | null };
export type ModelAccess = { models: PlatformModel[]; remainingMicroCny: number };

export function creditIssue(model: PlatformModel | undefined, remaining: number | null) {
  if (remaining === 0) return "本月暂无可用额度";
  if (model?.blocked === "site") return "服务额度暂时不足";
  if (model?.blocked === "member") return "剩余额度不足以使用此模型";
  return "";
}

export function selectModel(models: PlatformModel[], previous: string) {
  if (previous) return models.find(item => item.id === previous)?.id ?? "";
  return models.find(item => !item.blocked)?.id ?? models[0]?.id ?? "";
}
