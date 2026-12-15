import { useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold, Italic, Underline as UnderlineIcon, List, ListOrdered, Quote, Minus,
  Link2, Undo2, Redo2, Heading2, Heading3, Wand2,
} from "lucide-react";

// Turns an old plain-text description into editor content, so existing products open with their text.
function plainToDoc(text) {
  const blocks = String(text || "").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  if (!blocks.length) return null;
  return {
    type: "doc",
    content: blocks.map((block) => ({
      type: "paragraph",
      content: block.split("\n").flatMap((line, i) => (i ? [{ type: "hardBreak" }, { type: "text", text: line }] : [{ type: "text", text: line }])).filter((n) => n.type !== "text" || n.text),
    })),
  };
}

function ToolButton({ label, active, disabled, onClick, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active ? true : undefined}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition disabled:opacity-30 ${active ? "bg-mall-accent text-mall-900" : "text-cream/70 hover:bg-mall-700 hover:text-cream"}`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-cream/15" />;
}

// value: editor JSON (or null). fallbackText: the old plain description, used when there is no JSON yet.
// onChange(doc, isEmpty): doc is editor JSON, or null when the editor is empty.
export default function RichTextEditor({ id, value, fallbackText, onChange, onAutoFormat, placeholder = "Write the description. Use the buttons above for headings, bold text and lists." }) {
  const editorRef = useRef(null);
  const autoFormatRef = useRef(onAutoFormat);
  autoFormatRef.current = onAutoFormat;
  const [note, setNote] = useState("");

  // Sorts text into sections (headings, bullets, specifications, box contents). mode "replace" swaps the
  // whole description, "insert" adds the result where the cursor is.
  async function autoFormat(text, mode) {
    const ed = editorRef.current;
    if (!ed || !autoFormatRef.current) return false;
    setNote("Sorting into sections…");
    try {
      const doc = await autoFormatRef.current(text);
      if (doc && doc.content?.length) {
        if (mode === "replace") ed.chain().focus().setContent(doc, true).run();
        else ed.chain().focus().insertContent(doc.content).run();
      } else if (mode === "insert") {
        ed.chain().focus().insertContent(text).run();
      }
      setNote("Sorted into sections. Check the Highlights, Specifications and box lists below.");
      return true;
    } catch {
      setNote("Could not sort this text automatically.");
      if (mode === "insert") ed.chain().focus().insertContent(text).run();
      return false;
    }
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, codeBlock: false, code: false, strike: false }),
      Underline,
      Link.configure({ openOnClick: false, autolink: false, HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } }),
      Placeholder.configure({ placeholder }),
    ],
    content: value || plainToDoc(fallbackText) || "",
    editorProps: {
      // Plain text pasted from a supplier or marketplace is sorted automatically. Text copied from a
      // web page keeps its own formatting.
      handlePaste: (_view, event) => {
        const data = event.clipboardData;
        if (!data || !autoFormatRef.current) return false;
        if (data.getData("text/html")) return false;
        const text = data.getData("text/plain");
        const lineCount = text.split(/\r?\n/).filter((l) => l.trim()).length;
        if (!(lineCount >= 3 || /\\n/.test(text))) return false;
        event.preventDefault();
        autoFormat(text, "insert");
        return true;
      },
      attributes: {
        id: id || "",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Long description",
        class: "rich-editor min-h-[12rem] px-4 py-3 text-sm leading-relaxed text-cream outline-none",
      },
    },
    onUpdate: ({ editor: ed }) => {
      const empty = ed.isEmpty;
      onChange(empty ? null : ed.getJSON(), empty);
    },
  });

  editorRef.current = editor;
  if (!editor) return <div className="min-h-[12rem] rounded-xl border border-cream/10 bg-mall-800" />;

  function setLink() {
    const previous = editor.getAttributes("link").href || "";
    const url = window.prompt("Link address (https://…). Leave empty to remove the link.", previous);
    if (url === null) return;
    const clean = url.trim();
    if (!clean) { editor.chain().focus().extendMarkRange("link").unsetLink().run(); return; }
    if (!/^(https:\/\/|mailto:|tel:|\/)/i.test(clean)) { window.alert("Use a link starting with https://"); return; }
    editor.chain().focus().extendMarkRange("link").setLink({ href: clean }).run();
  }

  const chain = () => editor.chain().focus();

  return (
    <div className="overflow-hidden rounded-xl border border-cream/10 bg-mall-800 focus-within:border-mall-accent transition">
      <div role="toolbar" aria-label="Formatting" className="flex items-center gap-0.5 overflow-x-auto border-b border-cream/10 bg-mall-900/60 px-2 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ToolButton label="Heading" active={editor.isActive("heading", { level: 2 })} onClick={() => chain().toggleHeading({ level: 2 }).run()}><Heading2 size={18} /></ToolButton>
        <ToolButton label="Small heading" active={editor.isActive("heading", { level: 3 })} onClick={() => chain().toggleHeading({ level: 3 }).run()}><Heading3 size={18} /></ToolButton>
        <Divider />
        <ToolButton label="Bold" active={editor.isActive("bold")} onClick={() => chain().toggleBold().run()}><Bold size={17} /></ToolButton>
        <ToolButton label="Italic" active={editor.isActive("italic")} onClick={() => chain().toggleItalic().run()}><Italic size={17} /></ToolButton>
        <ToolButton label="Underline" active={editor.isActive("underline")} onClick={() => chain().toggleUnderline().run()}><UnderlineIcon size={17} /></ToolButton>
        <Divider />
        <ToolButton label="Bullet list" active={editor.isActive("bulletList")} onClick={() => chain().toggleBulletList().run()}><List size={18} /></ToolButton>
        <ToolButton label="Numbered list" active={editor.isActive("orderedList")} onClick={() => chain().toggleOrderedList().run()}><ListOrdered size={18} /></ToolButton>
        <ToolButton label="Quote" active={editor.isActive("blockquote")} onClick={() => chain().toggleBlockquote().run()}><Quote size={17} /></ToolButton>
        <ToolButton label="Divider line" onClick={() => chain().setHorizontalRule().run()}><Minus size={18} /></ToolButton>
        <ToolButton label="Link" active={editor.isActive("link")} onClick={setLink}><Link2 size={17} /></ToolButton>
        <Divider />
        {onAutoFormat ? (
          <ToolButton label="Auto-format: sort this text into sections" onClick={() => autoFormat(editor.getText({ blockSeparator: "\n" }), "replace")}><Wand2 size={17} /></ToolButton>
        ) : null}
        <ToolButton label="Undo" disabled={!editor.can().undo()} onClick={() => chain().undo().run()}><Undo2 size={17} /></ToolButton>
        <ToolButton label="Redo" disabled={!editor.can().redo()} onClick={() => chain().redo().run()}><Redo2 size={17} /></ToolButton>
      </div>
      <EditorContent editor={editor} />
      {note ? <p role="status" className="border-t border-cream/10 px-4 py-2 text-xs text-cream/50">{note}</p> : null}
    </div>
  );
}
