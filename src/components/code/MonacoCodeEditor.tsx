import { useEffect, useRef, useState } from "react";
import Editor, { loader, type OnMount } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import { lintPython } from "./pythonLint";

// Bundle Monaco locally (no CDN).
(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
};
loader.config({ monaco });

const PY_KEYWORDS = ["and","as","assert","break","class","continue","def","del","elif","else","except","False","finally","for","from","global","if","import","in","is","lambda","None","nonlocal","not","or","pass","raise","return","True","try","while","with","yield"];
const PY_BUILTINS = ["abs","all","any","bool","dict","enumerate","filter","float","input","int","isinstance","len","list","map","max","min","open","print","range","reversed","round","set","sorted","str","sum","tuple","type","zip"];

let pyProviderRegistered = false;
function registerPython() {
  if (pyProviderRegistered) return;
  pyProviderRegistered = true;
  monaco.languages.registerCompletionItemProvider("python", {
    provideCompletionItems: (model, position) => {
      const word = model.getWordUntilPosition(position);
      const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
      return {
        suggestions: [
          ...PY_KEYWORDS.map((k) => ({ label: k, kind: monaco.languages.CompletionItemKind.Keyword, insertText: k, range })),
          ...PY_BUILTINS.map((b) => ({ label: b, kind: monaco.languages.CompletionItemKind.Function, insertText: b, range })),
        ],
      };
    },
  });
}

function cssHsl(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!v) return fallback;
  const el = document.createElement("div");
  el.style.color = v.startsWith("#") || v.startsWith("rgb") || v.startsWith("hsl") ? v : `hsl(${v})`;
  document.body.appendChild(el);
  const rgb = getComputedStyle(el).color;
  el.remove();
  const m = rgb.match(/\d+(\.\d+)?/g);
  if (!m) return fallback;
  return "#" + m.slice(0, 3).map((n) => Math.round(+n).toString(16).padStart(2, "0")).join("");
}

function defineThemes() {
  const bg = cssHsl("--background", "#ffffff");
  const fg = cssHsl("--foreground", "#111111");
  const muted = cssHsl("--muted", "#f3f4f6");
  const mutedFg = cssHsl("--muted-foreground", "#6b7280");
  const dark = document.documentElement.classList.contains("dark");
  monaco.editor.defineTheme("nextstep", {
    base: dark ? "vs-dark" : "vs",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": bg,
      "editor.foreground": fg,
      "editorLineNumber.foreground": mutedFg,
      "editor.lineHighlightBackground": muted,
      "editorGutter.background": bg,
    },
  });
  return "nextstep";
}

export interface MonacoCodeEditorProps {
  value: string;
  onChange: (v: string) => void;
  language: string;
  readOnly?: boolean;
  ariaLabel: string;
  height?: string | number;
  lineHeight?: number;
  onShiftEnter?: () => void;
  onEscape?: () => void;
}

export default function MonacoCodeEditor({ value, onChange, language, readOnly, ariaLabel, height = "100%", lineHeight, onShiftEnter, onEscape }: MonacoCodeEditorProps) {
  const keys = useRef({ onShiftEnter, onEscape });
  keys.current = { onShiftEnter, onEscape };
  const [theme, setTheme] = useState("vs");
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

  useEffect(() => {
    setTheme(defineThemes());
    const obs = new MutationObserver(() => {
      defineThemes();
      monaco.editor.setTheme("nextstep");
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  // Syntax hints (Python only), debounced
  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (!model) return;
    const t = setTimeout(() => {
      const markers = language === "python"
        ? lintPython(value).map((i) => ({
            severity: monaco.MarkerSeverity.Error,
            message: i.message,
            startLineNumber: i.line,
            endLineNumber: i.line,
            startColumn: i.startCol,
            endColumn: Math.max(i.endCol, i.startCol + 1),
          }))
        : [];
      monaco.editor.setModelMarkers(model, "nextstep-lint", markers);
    }, 400);
    return () => clearTimeout(t);
  }, [value, language]);

  const onMount: OnMount = (editor) => {
    editorRef.current = editor;
    registerPython();
    // Notebook shortcuts; only fire when the caller passes handlers.
    // addCommand is shared across all editors on the page, so listen per editor instead.
    editor.onKeyDown((e) => {
      if (e.keyCode === monaco.KeyCode.Enter && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && keys.current.onShiftEnter) {
        e.preventDefault(); e.stopPropagation();
        keys.current.onShiftEnter();
      } else if (e.keyCode === monaco.KeyCode.Escape && keys.current.onEscape) {
        const dom = editor.getDomNode();
        if (dom?.querySelector(".suggest-widget.visible, .find-widget.visible")) return;
        e.preventDefault(); e.stopPropagation();
        keys.current.onEscape();
      }
    });
  };

  const fontFamily = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim()
    || "ui-monospace, SFMono-Regular, Menlo, monospace";

  return (
    <Editor
      height={height}
      language={language}
      value={value}
      theme={theme}
      onChange={(v) => onChange(v ?? "")}
      onMount={onMount}
      loading={<div className="h-full w-full animate-pulse bg-muted/40" />}
      options={{
        ariaLabel,
        readOnly,
        minimap: { enabled: false },
        tabSize: 4,
        insertSpaces: true,
        automaticLayout: true,
        scrollBeyondLastLine: false,
        fontSize: 16,
        ...(lineHeight ? { lineHeight } : {}),
        fontFamily,
        wordBasedSuggestions: "currentDocument",
        padding: { top: 12 },
        renderLineHighlight: readOnly ? "none" : "line",
      }}
    />
  );
}

let editorPreloaded = false;
/**
 * Fetches the parts of the editor that normally load on first use (its background worker and the syntax
 * colouring for each language) while there is a connection, so the editor still opens if the connection drops later.
 */
export function preloadEditor(languages: string[] = ["python", "cpp", "java", "javascript", "go", "rust"]) {
  if (editorPreloaded) return;
  editorPreloaded = true;
  try {
    const worker = new EditorWorker();
    setTimeout(() => worker.terminate(), 5000);
    for (const id of languages) monaco.editor.createModel("", id).dispose();
  } catch { /* the editor loads these itself when it opens */ }
}
