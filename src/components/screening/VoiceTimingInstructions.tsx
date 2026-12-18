import { formatClock } from "@/lib/screeningRunner";

export default function VoiceTimingInstructions({ minutes, schedule }: { minutes: number; schedule: number[] }) {
  return <div className="space-y-2 rounded-md border p-3 text-sm">
    <p className="font-medium">This is a {minutes}-minute interview with {schedule.length} questions.</p>
    <p className="text-muted-foreground">Speaking allowances: {schedule.map((seconds, i) => `Question ${i + 1}: ${formatClock(seconds)}`).join(" · ")}.</p>
    <p className="text-muted-foreground">Each question’s time starts once the interviewer has finished asking it. Answer out loud, then click Next question when you are ready, or wait for the timer to run out. Silence does not move you on, and your countdown keeps running. The screen updates before asking the interviewer to move on; the next question gets its full allowance once it has been asked. Use Finish interview after the final answer.</p>
    {schedule.reduce((a, b) => a + b, 0) > minutes * 60 && <p className="text-destructive">These allowances total {formatClock(schedule.reduce((a, b) => a + b, 0))}, but the section ends after {minutes} minutes. Finish early where possible; the section timer takes priority.</p>}
  </div>;
}