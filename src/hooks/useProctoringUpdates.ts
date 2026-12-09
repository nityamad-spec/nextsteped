import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

/** Data-free private doorbell; refetch on events and reconnects, never stream audit rows. */
export function useProctoringUpdates(scope: "course" | "pathway", entityId: string, reload: () => void) {
  useEffect(() => {
    if (!entityId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscribed = false;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(reload, 250);
    };
    const channel = supabase.channel(`proctoring:${scope}:${entityId}`, { config: { private: true } })
      .on("broadcast", { event: "changed" }, schedule)
      .subscribe(status => {
        if (status === "SUBSCRIBED") {
          // Close the fetch-to-subscribe gap; reconnects may have missed events too.
          if (subscribed) schedule();
          subscribed = true;
        }
      });
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [scope, entityId, reload]);
}