import { compile } from "html-to-text";
import { MAIL_BODY_LIMIT } from "@/lib/privateInboxPolicy";

export const EMPTY_MAIL_BODY = "텍스트 본문이 없습니다. 원본 메일함에서 확인해 주세요.";
const HTML_SCAN_LIMIT = 250_000;
const mailMarkup = /<\/?(?:html|head|body|table|thead|tbody|tr|td|th|p|br|div|span|b|strong|em|i|a|ul|ol|li|font|center|pre|blockquote|h[1-6]|hr|title|meta|link|style|script|iframe|svg|img|picture|source|noscript|template|object|video|audio)\b(?=[\s/>])/i;
const renderOnlyTags = ["head", "title", "style", "script", "iframe", "svg", "img", "picture", "noscript", "template", "object", "video", "audio", "[hidden]"];
const toText = compile({
  wordwrap: false,
  preserveNewlines: true,
  limits: { maxDepth: 50, maxChildNodes: 4000 },
  selectors: renderOnlyTags.map(selector => ({ selector, format: "skip" })),
});

/** Produce text without rendering email HTML, loading remote images, or mutating the original. */
export function mailBodyText(value: string, format: "auto" | "html" = "auto"): string {
  const base = value.slice(0, HTML_SCAN_LIMIT).replace(/<!--[\s\S]*?-->/g, "").replace(/<!--[\s\S]*$/, "");
  const text = format === "html" || mailMarkup.test(base) ? toText(base) : base;
  return text.replace(/\r\n?/g, "\n").replace(/\n[\t ]*\n(?:[\t ]*\n)+/g, "\n\n").trim().slice(0, MAIL_BODY_LIMIT);
}
