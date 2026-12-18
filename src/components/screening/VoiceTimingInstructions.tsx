/** Rough share of the interview each answer should take, in whole minutes. */
export const minutesPerAnswer = (minutes: number, count: number) => Math.max(1, Math.round(minutes / Math.max(1, count)));

export default function VoiceTimingInstructions({ minutes, count }: { minutes: number; count: number }) {
  const per = minutesPerAnswer(minutes, count);
  return <div className="space-y-2 rounded-md border p-3 text-sm">
    <p className="font-medium">This is a {minutes}-minute live interview with {count} question{count === 1 ? "" : "s"}.</p>
    <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
      <li>It is one continuous conversation. The interviewer asks a question, listens, then moves to the next one.</li>
      <li>Spend roughly <strong>{per} minute{per === 1 ? "" : "s"}</strong> on each answer so you reach every question.</li>
      <li>The interviewer may ask one short follow-up.</li>
      <li>The interview ends when the interviewer closes it or the time runs out.</li>
    </ul>
  </div>;
}
