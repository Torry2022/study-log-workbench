// Transient stale-position check shared with the device reader, never an identity or security token.
export function dayFingerprint(markdown: string): string {
  const text = markdown.replace(/\r\n?/g, "\n").trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}
