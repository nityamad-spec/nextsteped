import { supabase } from "@/integrations/supabase/client";

export type ScreeningInviteCandidate = {
  id: string;
  full_name: string;
  email: string;
  access_code: string | null;
  invite_count?: number | null;
  status?: string;
};

export type ScreeningInviteTest = {
  title: string;
  description: string | null;
  status: string;
  duration_minutes: number;
  window_start: string | null;
  window_end: string | null;
  /** False when the test uses email + exam hall code sign-in; no invitations are sent for it. */
  require_access_code?: boolean;
};

type InviteDependencies = {
  queue: (test: ScreeningInviteTest, candidate: ScreeningInviteCandidate, idempotencyKey: string) => Promise<void>;
  track: (candidate: ScreeningInviteCandidate) => Promise<void>;
};

const defaultDependencies: InviteDependencies = {
  queue: async (test, candidate, idempotencyKey) => {
    const { data, error } = await supabase.functions.invoke("send-transactional-email", {
      body: {
        templateName: "screening-invite",
        recipientEmail: candidate.email,
        idempotencyKey,
        templateData: {
          candidateName: candidate.full_name,
          testName: test.title,
          description: test.description || undefined,
          candidateEmail: candidate.email,
          accessCode: candidate.access_code,
          durationMinutes: test.duration_minutes,
          opensAt: test.window_start || undefined,
          closesAt: test.window_end || undefined,
          isDraft: test.status === "draft",
        },
      },
    });
    if (error) throw error;
    if (!data?.success) {
      throw new Error(data?.reason === "email_suppressed" ? "This address has opted out of app emails." : "The invitation was not queued.");
    }
  },
  track: async (candidate) => {
    const { error } = await supabase.from("screening_candidates").update({
      invited_at: new Date().toISOString(),
      invite_count: (candidate.invite_count ?? 0) + 1,
    }).eq("id", candidate.id);
    if (error) throw error;
  },
};

/** Queue one email per eligible candidate, with at most five sends in flight. */
export async function sendScreeningInvites(
  input: {
    test: ScreeningInviteTest;
    candidates: ScreeningInviteCandidate[];
    batchId?: string;
    onProgress?: (done: number, total: number) => void;
  },
  dependencies: InviteDependencies = defaultDependencies,
) {
  // Owner rule: a test with student access codes switched off sends no invitation emails at all.
  const eligible = input.test.require_access_code === false ? [] : input.candidates.filter((candidate) => candidate.access_code && candidate.status !== "withdrawn");
  const skipped = input.candidates.length - eligible.length;
  const batchId = input.batchId ?? crypto.randomUUID();
  const queue = [...eligible];
  let done = 0;
  let sent = 0;
  const failures: { email: string; message: string }[] = [];
  input.onProgress?.(0, eligible.length);

  const sendOne = async (candidate: ScreeningInviteCandidate) => {
    try {
      await dependencies.queue(input.test, candidate, `screening-invite-${batchId}-${candidate.id}`);
      await dependencies.track(candidate);
      sent++;
    } catch (error) {
      failures.push({ email: candidate.email, message: error instanceof Error ? error.message : "Invite failed" });
    } finally {
      done++;
      input.onProgress?.(done, eligible.length);
    }
  };

  await Promise.all(Array.from({ length: Math.min(5, queue.length) }, async () => {
    while (queue.length) {
      const next = queue.shift();
      if (next) await sendOne(next);
    }
  }));

  return { sent, failed: failures.length, skipped, failures };
}
