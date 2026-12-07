import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { pathDraftKey, readPathDraft, type DraftStepKey, type PathSetupDraft } from "@/lib/pathSetupDrafts";

export function usePathSetupDraft(pathId: string, step: DraftStepKey) {
  const { user } = useAuth();
  const key = pathDraftKey(user?.id ?? "", pathId, step);
  const [initial] = useState(() => {
    try {
      const raw = user ? localStorage.getItem(key) : null;
      return { draft: readPathDraft(raw, pathId, step), error: null as string | null, hasSaved: Boolean(raw) };
    } catch { return { draft: readPathDraft(null, pathId, step), error: "The saved draft could not be loaded. Saving a new draft will replace it on this device.", hasSaved: false }; }
  });
  const [error, setError] = useState<string | null>(initial.error);
  const [draft, setDraft] = useState<PathSetupDraft>(initial.draft);
  const [hasSaved, setHasSaved] = useState(initial.hasSaved);
  const [saved, setSaved] = useState(JSON.stringify(draft));
  const dirty = saved !== JSON.stringify(draft);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  function save() {
    if (!user) { setError("Sign in to save your draft."); return false; }
    try { localStorage.setItem(key, JSON.stringify(draft)); setSaved(JSON.stringify(draft)); setHasSaved(true); setError(null); return true; }
    catch { setError("Your draft could not be saved on this device. Export it to keep a copy."); return false; }
  }
  return { draft, setDraft, dirty, save, error, hasSaved };
}