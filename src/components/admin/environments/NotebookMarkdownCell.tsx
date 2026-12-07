import { useState } from 'react';
import { Eye, Pencil } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button } from '@/components/ui/button';

export default function NotebookMarkdownCell({ value, onChange, index, readOnly, onShiftEnter, onEscape }: {
  value: string; onChange: (value: string) => void; index: number; readOnly: boolean; onShiftEnter?: () => void; onEscape?: () => void;
}) {
  const [preview, setPreview] = useState(false);
  return <div className="min-w-0">
    <div className="flex justify-end gap-1 border-b px-3 py-1">
      <Button size="sm" variant={preview ? 'ghost' : 'secondary'} aria-pressed={!preview} onClick={() => setPreview(false)}><Pencil className="mr-2 h-4 w-4" />Edit</Button>
      <Button size="sm" variant={preview ? 'secondary' : 'ghost'} aria-pressed={preview} onClick={() => setPreview(true)}><Eye className="mr-2 h-4 w-4" />Preview</Button>
    </div>
    {preview ? <div aria-label={`Markdown preview cell ${index}`} className="prose prose-sm dark:prose-invert max-w-none min-h-32 overflow-x-auto break-words p-4 text-foreground prose-headings:text-foreground prose-a:text-primary prose-code:text-foreground prose-pre:bg-muted prose-pre:text-foreground">
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml>{value}</ReactMarkdown>
    </div> : <textarea aria-label={`Markdown text cell ${index}`} rows={Math.max(3, Math.min(25, value.split('\n').length))} className="block w-full resize-none overflow-y-auto bg-background p-4 font-mono text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" value={value} readOnly={readOnly} onChange={event => onChange(event.target.value)} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); onEscape?.(); }
      else if (event.key === 'Enter' && event.shiftKey) { event.preventDefault(); setPreview(true); onShiftEnter?.(); }
    }} />}
  </div>;
}