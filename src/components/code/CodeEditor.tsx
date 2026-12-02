import { lazy, Suspense } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

const MonacoCodeEditor = lazy(() => import("./MonacoCodeEditor"));

export interface CodeEditorProps {
  value: string;
  onChange: (v: string) => void;
  language: string;
  readOnly?: boolean;
  ariaLabel: string;
  /** CSS height for Monaco; use "100%" inside flex panes. */
  height?: string | number;
  placeholder?: string;
  className?: string;
  id?: string;
}

/** Monaco on desktop/tablet; plain textarea on phones (< 768px). */
export default function CodeEditor({ value, onChange, language, readOnly, ariaLabel, height = "100%", placeholder, className, id }: CodeEditorProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly}
        spellCheck={false}
        aria-label={ariaLabel}
        placeholder={placeholder}
        style={{ height }}
        className={cn("w-full resize-none bg-background px-4 py-3 font-mono text-base leading-6 text-foreground outline-none whitespace-pre", className)}
      />
    );
  }

  return (
    <div id={id} className={cn("w-full overflow-hidden", className)} style={{ height }}>
      <Suspense fallback={<div className="h-full w-full animate-pulse bg-muted/40" />}>
        <MonacoCodeEditor value={value} onChange={onChange} language={language} readOnly={readOnly} ariaLabel={ariaLabel} height="100%" />
      </Suspense>
    </div>
  );
}
