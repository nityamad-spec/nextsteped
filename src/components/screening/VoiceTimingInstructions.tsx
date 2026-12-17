import { formatClock } from "@/lib/screeningRunner";

export default function VoiceTimingInstructions({ minutes, schedule }: { minutes: number; schedule: number[] }) {
  return <div className="space-y-2 rounded-md border p-3 text-sm">
    <p className="font-medium">This is a {minutes}-minute interview with {schedule.length} questions.</p>
    <p className="text-muted-foreground">Speaking allowances: {schedule.map((seconds, i) => `Question ${i + 1}: ${formatClock(seconds)}`).join(" · ")}.</p>
    <p className="text-muted-foreground">Click Next question when finished, or the on-screen timer advances automatically. Say “next question” aloud to move the interviewer forward; the button controls your on-screen pacing, not the interviewer.</p>
    {schedule.reduce((a, b) => a + b, 0) > minutes * 60 && <p className="text-destructive">These allowances total {formatClock(schedule.reduce((a, b) => a + b, 0))}, but the section ends after {minutes} minutes. Finish early where possible; the section timer takes priority.</p>}
  </div>;
}