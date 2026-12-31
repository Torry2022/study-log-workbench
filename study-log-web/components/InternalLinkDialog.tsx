"use client";

import { LinkPicker, type LinkQuery, type LinkTarget } from "@study-log/ui";
import { requestJson } from "@/lib/client-http";
import { buildInternalLinkMarkup } from "@/lib/internal-links";

function search({ query, date, headingsOnly, ignoreCase, offset }: LinkQuery, signal: AbortSignal) {
  const params = new URLSearchParams({
    query, editor: "1", limit: "40", ignoreCase: String(ignoreCase), scope: headingsOnly ? "heading" : "all"
  });
  if (date) params.set("date", date);
  if (offset) params.set("offset", String(offset));
  return requestJson<{ results: LinkTarget[]; hasMore?: boolean }>(`/api/links?${params}`, { signal });
}

async function verify(date: string, version: string, signal: AbortSignal) {
  const params = new URLSearchParams({ date, verify: version });
  const response = await requestJson<{ valid: boolean }>(`/api/links?${params}`, { signal });
  return response.valid === true;
}

export type InternalLinkDialogProps = {
  initialAlias: string;
  onClose: () => void;
  onInsert: (markdown: string) => void;
};

export function InternalLinkDialog(props: InternalLinkDialogProps) {
  return <LinkPicker {...props} search={search} verify={verify} format={buildInternalLinkMarkup} />;
}
