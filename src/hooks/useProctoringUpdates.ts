import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

/** Data-free private doorbell; refetch on events and reconnects, never stream audit rows. */
export function useProctoringUpdates(scope: "course" | "pathway", entityId: string, reload: () => void) {
  const latestReload = useRef(reload);
  latestReload.current = reload;
  useEffect(() => {
    if (!entityId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscribed = false;
    const openedAt = Date.now();
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => latestReload.current(), 250);
    };
    const channel = supabase.channel(`proctoring:${scope}:${entityId}`, { config: { private: true } })
      .on("broadcast", { event: "changed" }, schedule)
      .subscribe(status => {
        if (status === "SUBSCRIBED") {
          // Close the fetch-to-subscribe gap; reconnects may have missed events too.
          if (subscribed || Date.now() - openedAt > 10000) schedule();
          subscribed = true;
        }
      });
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [scope, entityId]);
}