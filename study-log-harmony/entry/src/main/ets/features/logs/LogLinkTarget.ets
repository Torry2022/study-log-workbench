export interface LogOutlineHeading {
  id: string;
  text: string;
  level: number;
  line: number;
}

export function logOutline(content: string): LogOutlineHeading[] {
  const headings: LogOutlineHeading[] = [];
  const used: Map<string, number> = new Map<string, number>();
  let fenceMarker = '';
  let fenceLength = 0;
  content.split('\n').forEach((line: string, lineIndex: number) => {
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fenceMarker) {
      if (fence && fence[1][0] === fenceMarker && fence[1].length >= fenceLength && !fence[2].trim()) {
        fenceMarker = '';
      }
      return;
    }
    if (fence && (fence[1][0] !== '`' || !fence[2].includes('`'))) {
      fenceMarker = fence[1][0];
      fenceLength = fence[1].length;
      return;
    }
    const match = /^ {0,3}(#{2,6})[ \t]+(.+?)\s*$/.exec(line);
    if (!match) return;
    match[2] = match[2].replace(/[ \t]+#+[ \t]*$/, '');
    const title = match[2]
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/<\/?[^>]+>/g, '')
      .replace(/[*_~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (title && !/^\d{4}-\d{2}-\d{2}$/.test(title)) {
      const rawId = title.normalize('NFKC').toLowerCase()
        .replace(/[`*_~()[\]{}<>，。、“”‘’：；！？]/g, '')
        .replace(/\s+/g, '-').replace(/[^\w\u3400-\u9fff-]+/g, '-')
        .replace(/-+/g, '-').replace(/^-|-$/g, '') || 'section';
      const count = used.get(rawId) || 0;
      used.set(rawId, count + 1);
      headings.push({ id: count === 0 ? rawId : `${rawId}-${count + 1}`,
        text: title, level: match[1].length, line: lineIndex });
    }
  });
  return headings;
}

export class LinkChoice {
  title: string = '';
  index: number = -1;
  excerpt: string = '';
}

function sectionText(heading: string): string {
  return heading.replace(/\s+/g, ' ').trim().replace(/^\d+[.、)]\s*/, '');
}

// A plain title can also be a generated slug. Never use that coincidence to
// silently pick the first of several matching sections.
export function linkChoices(content: string, heading: string): LinkChoice[] {
  const sections = logOutline(content).filter((item: LogOutlineHeading) => item.level === 3);
  const exact = sections.filter((item: LogOutlineHeading) => item.text === heading);
  const matching = sections.filter((item: LogOutlineHeading) => sectionText(item.text) === sectionText(heading));
  const candidates = exact.length && sectionText(heading) !== heading ? exact :
    matching.length ? matching : sections.filter((item: LogOutlineHeading) => item.id === heading);
  const lines = content.split('\n');
  return candidates.map((item: LogOutlineHeading): LinkChoice => {
    const choice = new LinkChoice();
    choice.title = item.text;
    choice.index = sections.indexOf(item);
    const end = sections[choice.index + 1]?.line ?? lines.length;
    choice.excerpt = lines.slice(item.line + 1, end).join(' ').replace(/\s+/g, ' ').trim().slice(0, 54);
    return choice;
  });
}

export function chooseLink(content: string, heading: string): Promise<LinkChoice | undefined> {
  const choices = linkChoices(content, heading);
  if (choices.length === 1) return Promise.resolve(choices[0]);
  return new Promise<LinkChoice | undefined>((resolve) => {
    const stay = (): void => resolve(undefined);
    if (!choices.length) {
      AlertDialog.show({ title: '未找到原小节', message: '当天日志中没有找到对应小节，是否查看当天的日志？',
        primaryButton: { value: '留在原处', action: stay },
        secondaryButton: { value: '查看当天', action: () => resolve(new LinkChoice()) }, cancel: stay });
      return;
    }
    const options = choices.map((choice: LinkChoice): SheetInfo => {
      return { title: '第 ' + (choice.index + 1) + ' 节\n' + (choice.excerpt || choice.title), action: () => resolve(choice) };
    });
    ActionSheet.show({ title: '请选择小节', message: '当天有多个同名小节，请核对原文。',
      sheets: options, confirm: { value: '留在原处', action: stay }, cancel: stay });
  });
}
