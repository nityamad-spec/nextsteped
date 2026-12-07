import { Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parseSkills, scaleMax, type AcademicProfile, type ProfileSettings, type Scale } from "@/lib/academicProfile";
import { useState } from "react";

type Props = { value: AcademicProfile; onChange: (p: AcademicProfile) => void; settings: ProfileSettings; disabled?: boolean };

const req = (on: boolean) => (on ? <span className="text-destructive"> *</span> : <span className="text-xs text-muted-foreground"> (optional)</span>);

const MarkRow = ({ label, score, scale, required, disabled, onScore, onScale, children }: {
  label: string; score: number | null; scale: Scale; required: boolean; disabled?: boolean;
  onScore: (v: number | null) => void; onScale: (s: Scale) => void; children?: React.ReactNode;
}) => (
  <div className="space-y-1.5">
    <Label>{label}{req(required)}</Label>
    <div className="flex flex-wrap gap-2">
      {children}
      <Input type="number" inputMode="decimal" step="0.01" min={0} max={scaleMax(scale)} className="w-32" disabled={disabled} aria-label={`${label} marks`}
        value={score ?? ""} onChange={(e) => onScore(e.target.value === "" ? null : Number(e.target.value))} placeholder={scale === "cgpa" ? "e.g. 8.4" : "e.g. 86"} />
      <Select value={scale} onValueChange={(v) => onScale(v as Scale)} disabled={disabled}>
        <SelectTrigger className="w-36" aria-label={`${label} scale`}><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="percentage">Percentage</SelectItem><SelectItem value="cgpa">CGPA (out of 10)</SelectItem></SelectContent>
      </Select>
    </div>
  </div>
);

export default function AcademicProfileForm({ value: p, onChange, settings: s, disabled }: Props) {
  const set = (patch: Partial<AcademicProfile>) => onChange({ ...p, ...patch });
  const [skillText, setSkillText] = useState(p.technical_skills.join(", "));
  return (
    <div className="space-y-6">
      {s.instructions && <p className="whitespace-pre-wrap rounded-md bg-muted p-3 text-sm">{s.instructions}</p>}
      <fieldset className="space-y-4">
        <legend className="mb-2 font-semibold">Educational qualifications</legend>
        <MarkRow label="10th grade" score={p.tenth_score} scale={p.tenth_scale} required={s.require_tenth} disabled={disabled}
          onScore={(v) => set({ tenth_score: v })} onScale={(v) => set({ tenth_scale: v })} />
        <MarkRow label={p.intermediate_kind === "diploma" ? "Diploma" : "Intermediate"} score={p.intermediate_score} scale={p.intermediate_scale} required={s.require_intermediate} disabled={disabled}
          onScore={(v) => set({ intermediate_score: v })} onScale={(v) => set({ intermediate_scale: v })}>
          <Select value={p.intermediate_kind} onValueChange={(v) => set({ intermediate_kind: v as AcademicProfile["intermediate_kind"] })} disabled={disabled}>
            <SelectTrigger className="w-36" aria-label="Intermediate or Diploma"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="intermediate">Intermediate</SelectItem><SelectItem value="diploma">Diploma</SelectItem></SelectContent>
          </Select>
        </MarkRow>
        <MarkRow label="B.Tech" score={p.btech_score} scale={p.btech_scale} required={s.require_btech} disabled={disabled}
          onScore={(v) => set({ btech_score: v })} onScale={(v) => set({ btech_scale: v })} />
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="skills">Technical skills{req(s.require_skills)}</Label>
        <Textarea id="skills" rows={2} disabled={disabled} value={skillText} placeholder="Java, Python, SQL, React"
          onChange={(e) => { setSkillText(e.target.value); set({ technical_skills: parseSkills(e.target.value) }); }} />
        <p className="text-xs text-muted-foreground">Separate skills with commas.</p>
      </div>
      <div className="space-y-2">
        <Label>Certifications completed{req(s.require_certifications)}</Label>
        {p.certifications.map((c, i) => (
          <div key={i} className="flex flex-wrap gap-2">
            <Input className="min-w-40 flex-1" placeholder="Certification name" aria-label={`Certification ${i + 1} name`} disabled={disabled} value={c.name} maxLength={150}
              onChange={(e) => set({ certifications: p.certifications.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
            <Input className="w-40" placeholder="Issued by" aria-label={`Certification ${i + 1} issuer`} disabled={disabled} value={c.issuer} maxLength={100}
              onChange={(e) => set({ certifications: p.certifications.map((x, j) => (j === i ? { ...x, issuer: e.target.value } : x)) })} />
            <Input className="w-24" placeholder="Year" aria-label={`Certification ${i + 1} year`} disabled={disabled} value={c.year} maxLength={4}
              onChange={(e) => set({ certifications: p.certifications.map((x, j) => (j === i ? { ...x, year: e.target.value } : x)) })} />
            <Button variant="ghost" size="icon" disabled={disabled} aria-label="Remove certification" onClick={() => set({ certifications: p.certifications.filter((_, j) => j !== i) })}><Trash2 /></Button>
          </div>
        ))}
        <Button variant="outline" size="sm" disabled={disabled || p.certifications.length >= 30} onClick={() => set({ certifications: [...p.certifications, { name: "", issuer: "", year: "" }] })}><Plus />Add certification</Button>
      </div>
    </div>
  );
}
