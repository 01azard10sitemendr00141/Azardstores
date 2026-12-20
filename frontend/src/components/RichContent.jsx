import { Fragment } from "react";

// Shows a product description written in the admin editor. It only draws the
// building blocks listed here, and only safe links, so stored content can never inject code.
function safeHref(value) {
  const href = String(value || "").trim();
  if (/^https:\/\//i.test(href) || /^mailto:/i.test(href) || /^tel:/i.test(href)) return href;
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  return "";
}

function renderText(node, key) {
  let out = node.text;
  for (const mark of node.marks || []) {
    if (mark.type === "bold") out = <strong className="font-semibold text-cream">{out}</strong>;
    else if (mark.type === "italic") out = <em>{out}</em>;
    else if (mark.type === "underline") out = <u>{out}</u>;
    else if (mark.type === "link") {
      const href = safeHref(mark.attrs?.href);
      if (href) out = <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-mall-accent underline">{out}</a>;
    }
  }
  return <Fragment key={key}>{out}</Fragment>;
}

function renderNodes(nodes) {
  return (nodes || []).map((node, i) => renderNode(node, i));
}

function renderNode(node, key) {
  switch (node.type) {
    case "text": return renderText(node, key);
    case "hardBreak": return <br key={key} />;
    case "paragraph": return <p key={key} className="mb-3 last:mb-0">{renderNodes(node.content)}</p>;
    case "heading": {
      const Tag = node.attrs?.level === 3 ? "h4" : "h3";
      return <Tag key={key} className={`font-display text-cream ${Tag === "h3" ? "mb-2 mt-6 text-lg first:mt-0" : "mb-1.5 mt-4 text-base first:mt-0"}`}>{renderNodes(node.content)}</Tag>;
    }
    case "bulletList": return <ul key={key} className="mb-3 list-disc space-y-1.5 pl-5 marker:text-mall-accent">{renderNodes(node.content)}</ul>;
    case "orderedList": return <ol key={key} className="mb-3 list-decimal space-y-1.5 pl-5 marker:text-mall-accent">{renderNodes(node.content)}</ol>;
    case "listItem": return <li key={key} className="[&>p]:mb-0">{renderNodes(node.content)}</li>;
    case "blockquote": return <blockquote key={key} className="mb-3 border-l-2 border-mall-accent pl-4 text-cream/75">{renderNodes(node.content)}</blockquote>;
    case "horizontalRule": return <hr key={key} className="my-5 border-cream/10" />;
    default: return null;
  }
}

export default function RichContent({ doc, className = "" }) {
  if (!doc || doc.type !== "doc") return null;
  return <div className={`text-sm leading-relaxed text-cream/70 md:text-base ${className}`}>{renderNodes(doc.content)}</div>;
}
