"use client";

import { useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { ChevronRight, Settings, type LucideIcon } from "lucide-react";
import { Dialog, type DialogHandle } from "./Dialog";

type Props<T extends string> = {
  ref?: Ref<DialogHandle>;
  sections: readonly { id: T; label: string; Icon: LucideIcon }[];
  page: string;
  selected: T;
  quick?: boolean;
  onSelect: (id: T) => void;
  onBack?: () => void;
  beforeClose?: () => boolean;
  onClose: () => void;
  children: ReactNode;
};

export function SettingsWindow<T extends string>({ ref, sections, page, selected, quick, onSelect,
  onBack, onClose, beforeClose, children }: Props<T>) {
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [page]);
  return <Dialog ref={ref} kind="settings" title="设置" icon={Settings} onClose={onClose}
    quick={quick} page={page} beforeClose={beforeClose} onBack={onBack}
    backdropClass="settings-dialog-backdrop" className="settings-dialog">
    <div className="settings-dialog-layout">
      <nav className="settings-nav" aria-label="设置分类">{sections.map(({ id, label, Icon }) =>
        <button key={id} type="button" aria-current={selected === id ? "page" : undefined} onClick={() => onSelect(id)}>
          <Icon size={17} />{label}<span aria-hidden="true"><ChevronRight size={16} /></span>
        </button>)}
      </nav>
      <div ref={content} className="ui-dialog-content settings-dialog-content">{children}</div>
    </div>
  </Dialog>;
}
