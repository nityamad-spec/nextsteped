import { formatClock } from "@/lib/screeningRunner";

export default function VoiceTimingInstructions({ minutes, schedule }: { minutes: number; schedule: number[] }) {
  return <div className="space-y-2 rounded-md border p-3 text-sm">
    <p className="font-medium">This is a {minutes}-minute interview with {schedule.length} questions.</p>
    <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
      <li>Answer within the time shown for each question. Timing starts after it is asked.</li>
      <li>Done? Click <strong>Next question</strong>; use <strong>Finish interview</strong> for the last answer.</li>
      <li>Quiet? The timer keeps running. You move on when time runs out.</li>
    </ul>
    <p className="text-muted-foreground">Time per question: {schedule.map((seconds, i) => `Q${i + 1}: ${formatClock(seconds)}`).join(" · ")}.</p>
    {schedule.reduce((a, b) => a + b, 0) > minutes * 60 && <p className="text-destructive">These allowances total {formatClock(schedule.reduce((a, b) => a + b, 0))}, but the section ends after {minutes} minutes. Finish early where possible; the section timer takes priority.</p>}
  </div>;
}