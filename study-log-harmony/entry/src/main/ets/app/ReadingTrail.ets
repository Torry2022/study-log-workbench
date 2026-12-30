export class ReadingStep {
  label: string = '';
  tab: number = -1;
  date: string = '';
  position: string = '';
  split: boolean = false;
  restoreSearch?: () => void;
}

// Window-local only. Never consume a return point before its destination has opened.
export class ReadingTrail {
  private steps: ReadingStep[] = [];
  private pending?: ReadingStep;
  private target: string = '';
  private current: string = '';

  fromSearch(target: string, restore: () => void): void {
    const step = new ReadingStep();
    step.label = '返回搜索结果';
    step.restoreSearch = restore;
    this.begin(target, step);
  }

  fromTab(target: string, tab: number, label: string): void {
    const step = new ReadingStep();
    step.tab = tab;
    step.label = label;
    this.begin(target, step);
  }

  fromLog(target: string, date: string, position: string, split: boolean): void {
    const step = new ReadingStep();
    step.date = date;
    step.position = position;
    step.split = split;
    step.label = '返回';
    this.begin(target, step);
  }

  private begin(target: string, step: ReadingStep): void {
    this.pending = step;
    this.target = target;
  }

  top(): ReadingStep | undefined { return this.steps[this.steps.length - 1]; }
  label(): string { return this.top()?.label || ''; }
  waiting(date: string): boolean { return !!date && this.target === date; }
  busy(): boolean { return this.target.length > 0; }

  returnTo(step: ReadingStep): void {
    if (step === this.top()) this.begin(step.date, step);
  }

  document(date: string): void {
    if (this.current && date !== this.current && !this.waiting(date)) this.clear();
  }

  opened(date: string): void {
    const step = this.pending;
    if (!step || !this.waiting(date)) return;
    if (step === this.top()) this.steps.pop();
    else {
      if (!step.date || step.date !== this.current) this.steps = [];
      this.steps.push(step);
    }
    this.current = date;
    this.pending = undefined;
    this.target = '';
  }

  failed(date: string): ReadingStep | undefined {
    if (!this.waiting(date)) return undefined;
    const step = this.pending;
    this.pending = undefined;
    this.target = '';
    if (step?.restoreSearch) step.restoreSearch();
    return step;
  }

  clear(): void {
    this.steps = [];
    this.pending = undefined;
    this.current = '';
    this.target = '';
  }
}
