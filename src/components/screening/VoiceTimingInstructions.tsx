import { formatClock } from "@/lib/screeningRunner";

export default function VoiceTimingInstructions({ minutes, schedule }: { minutes: number; schedule: number[] }) {
  return <div className="space-y-2 rounded-md border p-3 text-sm">
    <p className="font-medium">This is a {minutes}-minute interview with {schedule.length} questions.</p>
    <p className="text-muted-foreground">Speaking allowances: {schedule.map((seconds, i) => `Question ${i + 1}: ${formatClock(seconds)}`).join(" · ")}.</p>
    <p className="text-muted-foreground">Each question’s time starts once the interviewer has finished asking it. Answer out loud; after your answer and 4 seconds of silence, the screen asks the interviewer to move on. Next question is an optional skip; when your time runs out, the interviewer is also asked to move on.</p>
    {schedule.reduce((a, b) => a + b, 0) > minutes * 60 && <p className="text-destructive">These allowances total {formatClock(schedule.reduce((a, b) => a + b, 0))}, but the section ends after {minutes} minutes. Finish early where possible; the section timer takes priority.</p>}
  </div>;
}