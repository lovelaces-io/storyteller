/** Make text safe inside HTML. Records come from places you can't trust, so every value goes through this. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * A small stylesheet for the HTML views. Every rule is scoped under
 * `.storyreader`, and colors come from custom properties you can override.
 */
export const styles = `.storyreader {
  --sr-ok: #3fb950; --sr-snag: #d29922; --sr-failed: #f85149; --sr-muted: #8b949e;
  font: 13px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.storyreader ol, .storyreader ul { list-style: none; margin: 0; padding: 0; }
.storyreader .sr-chapter > ol { padding-left: 1.5em; }
.storyreader .sr-at, .storyreader .sr-meta, .storyreader .sr-ref, .storyreader .sr-took, .storyreader .sr-where { color: var(--sr-muted); }
.storyreader .sr-at { display: inline-block; min-width: 4.5em; text-align: right; margin-right: 1em; }
.storyreader .sr-ok { color: var(--sr-ok); }
.storyreader .sr-snag { color: var(--sr-snag); }
.storyreader .sr-failed { color: var(--sr-failed); }
.storyreader .sr-why { padding-left: 5.5em; color: var(--sr-snag); }
.storyreader .sr-stop { color: var(--sr-failed); }
.storyreader summary { cursor: pointer; }
.storyreader table { border-collapse: collapse; }
.storyreader td { padding: 0 1em 0 0; white-space: nowrap; }
.storyreader h3 { font-size: inherit; margin: 1em 0 0; }
`;
