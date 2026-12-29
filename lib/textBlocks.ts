import { mergeAttributes } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Heading from "@tiptap/extension-heading";
import HorizontalRule from "@tiptap/extension-horizontal-rule";

// The two blocks a writer can dress: the scene break and the subheading. The
// choice is saved in the text itself, so readers and exports see it too.

// What stands between two scenes. An empty mark is a plain short line.
export const BREAK_MARKS = ["* * *", "• • •", "····", "⁂", "❦", "~ ~ ~", "◆ ◇ ◆", ""] as const;
export const BREAK_MARK_MAX = 24;

export const HEADING_LOOKS = [
  { id: "", label: "Sade" },
  { id: "center", label: "Ortada" },
  { id: "caps", label: "Büyük harf" },
  { id: "italic", label: "Eğik" },
  { id: "underline", label: "Altı çizgili" },
  { id: "ornament", label: "Süslü" },
] as const;

const attribute = (name: string, data: string) => ({
  [name]: {
    default: "",
    parseHTML: (element: HTMLElement) => element.getAttribute(data) ?? "",
    renderHTML: (attrs: Record<string, unknown>) => (attrs[name] ? { [data]: String(attrs[name]) } : {}),
  },
});

export const SceneBreak = HorizontalRule.extend({
  addAttributes() {
    return attribute("mark", "data-mark");
  },
  renderHTML({ HTMLAttributes }) {
    return ["hr", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, { class: "scene-break" })];
  },
});

export const StyledHeading = Heading.extend({
  addAttributes() {
    return { ...this.parent?.(), ...attribute("look", "data-look") };
  },
});

// StarterKit with these two in place of its own.
export const textKit = () => [StarterKit.configure({ heading: false, horizontalRule: false }), StyledHeading, SceneBreak];
