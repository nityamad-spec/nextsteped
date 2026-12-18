/** Rough share of the interview each answer should take, in whole minutes. */
export const minutesPerAnswer = (minutes: number, count: number) => Math.max(1, Math.round(minutes / Math.max(1, count)));

export default function VoiceTimingInstructions({ minutes, count, mode = "live" }: { minutes: number; count: number; mode?: "live" | "recorded" }) {
  const per = minutesPerAnswer(minutes, count);
  const each = <strong>{per} minute{per === 1 ? "" : "s"}</strong>;
  if (mode === "recorded") return <div className="space-y-2 rounded-md border p-3 text-sm">
    <p className="font-medium">You will record a spoken answer to {count} question{count === 1 ? "" : "s"} in {minutes} minutes.</p>
    <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
      <li>Questions appear one at a time. Read the question, press <strong>Start recording</strong> and speak your answer.</li>
      <li>Spend roughly {each} on each answer. Each recording stops by itself at its time limit.</li>
      <li>Press <strong>Stop</strong> when you finish, wait for “Recording saved”, then press <strong>Next</strong>.</li>
      <li>You cannot go back to an earlier question.</li>
    </ul>
  </div>;
  return <div className="space-y-2 rounded-md border p-3 text-sm">
    <p className="font-medium">This is a {minutes}-minute live interview with {count} question{count === 1 ? "" : "s"}.</p>
    <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
      <li>It is one continuous conversation. The interviewer asks a question, listens, then moves to the next one.</li>
      <li>Spend roughly {each} on each answer so you reach every question.</li>
      <li>The interviewer may ask one short follow-up.</li>
      <li>The interview ends when the interviewer closes it or the time runs out.</li>
    </ul>
  </div>;
}
