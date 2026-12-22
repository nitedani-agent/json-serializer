export { escapeHtmlScript }
export type { HtmlScriptSafe }

type HtmlScriptSafe =
  | boolean
  | {
      /**
       * Escape `<` so that a value containing `</script>` can't break out of the `<script>` tag (XSS safety).
       *
       * https://github.com/brillout/json-serializer/pull/19
       *
       * @default true
       */
      escapeScripts?: boolean
      /**
       * Escape `/` so that Google doesn't crawl URLs inside JSON inlined in HTML.
       *
       * https://github.com/vikejs/vike/pull/2603
       *
       * @default true
       */
      escapeURLs?: boolean
    }

function escapeHtmlScript(serialized: string, htmlScriptSafe: HtmlScriptSafe): string {
  // No `parse()` counterpart is needed: `\u003c` and `\/` are standard JSON escapes that `JSON.parse()` decodes back to `<` and `/`, so the round-trip stays transparent (only the serialized string changes).
  if (htmlScriptSafe) {
    // Escape `<` (XSS safety): https://github.com/brillout/json-serializer/pull/19
    if (htmlScriptSafe === true || htmlScriptSafe.escapeScripts !== false) {
      serialized = serialized.replaceAll('<', '\\u003c')
    }
    // Escape `/` (anti-crawl): https://github.com/vikejs/vike/pull/2603
    if (htmlScriptSafe === true || htmlScriptSafe.escapeURLs !== false) {
      serialized = serialized.replaceAll('/', '\\/')
    }
  }

  return serialized
}
