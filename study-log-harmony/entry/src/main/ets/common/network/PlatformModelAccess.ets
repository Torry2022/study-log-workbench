export interface PlatformModel { id: string; name: string; blocked?: string | null; }
export interface ModelAccess { models: PlatformModel[]; remainingMicroCny: number; }

export function selectPlatformModel(models: PlatformModel[], previous: string): string {
  if (models.some((model: PlatformModel) => model.id === previous)) return previous;
  const available = models.find((model: PlatformModel) => !model.blocked);
  return available?.id || models[0]?.id || '';
}

export function modelIssue(models: PlatformModel[], selected: string, remaining: number): string {
  if (!models.length) return '暂无可用模型，请联系管理员分配';
  const model = models.find((item: PlatformModel) => item.id === selected);
  if (!model) return '请选择模型';
  if (remaining === 0) return '本月暂无可用额度';
  if (model.blocked === 'site') return '服务额度暂时不足';
  if (model.blocked === 'member') return '剩余额度不足以使用此模型';
  return '';
}
