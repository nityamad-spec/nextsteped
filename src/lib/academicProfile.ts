export type Scale = "percentage" | "cgpa";
export type Certification = { name: string; issuer: string; year: string };
export type AcademicProfile = {
  tenth_score: number | null; tenth_scale: Scale;
  intermediate_kind: "intermediate" | "diploma"; intermediate_score: number | null; intermediate_scale: Scale;
  btech_score: number | null; btech_scale: Scale;
  technical_skills: string[]; certifications: Certification[];
};
export type ProfileSettings = {
  instructions: string; require_tenth: boolean; require_intermediate: boolean; require_btech: boolean;
  require_skills: boolean; require_certifications: boolean;
};

export const DEFAULT_SETTINGS: ProfileSettings = {
  instructions: "", require_tenth: true, require_intermediate: true, require_btech: true, require_skills: true, require_certifications: false,
};
export const emptyProfile = (): AcademicProfile => ({
  tenth_score: null, tenth_scale: "percentage", intermediate_kind: "intermediate", intermediate_score: null, intermediate_scale: "percentage",
  btech_score: null, btech_scale: "cgpa", technical_skills: [], certifications: [],
});

export const scaleMax = (s: Scale) => (s === "cgpa" ? 10 : 100);
export const formatScore = (score: number | null | undefined, scale: Scale | null | undefined) =>
  score == null ? "—" : scale === "cgpa" ? `${score} CGPA` : `${score}%`;

/** Split a comma/newline list into unique trimmed skills (case-insensitive). */
export function parseSkills(text: string): string[] {
  const seen = new Set<string>();
  return text.split(/[,\n]/).map((s) => s.trim()).filter((s) => {
    const k = s.toLowerCase();
    if (!s || s.length > 60 || seen.has(k)) return false;
    seen.add(k); return true;
  }).slice(0, 50);
}

/** Returns a list of problems; empty means the profile can be submitted. */
export function validateProfile(p: AcademicProfile, s: ProfileSettings): string[] {
  const errors: string[] = [];
  const mark = (label: string, score: number | null, scale: Scale, required: boolean) => {
    if (score == null) { if (required) errors.push(`${label} marks are required`); return; }
    if (!Number.isFinite(score) || score < 0 || score > scaleMax(scale)) errors.push(`${label} must be between 0 and ${scaleMax(scale)} for ${scale === "cgpa" ? "CGPA" : "percentage"}`);
  };
  mark("10th grade", p.tenth_score, p.tenth_scale, s.require_tenth);
  mark(p.intermediate_kind === "diploma" ? "Diploma" : "Intermediate", p.intermediate_score, p.intermediate_scale, s.require_intermediate);
  mark("B.Tech", p.btech_score, p.btech_scale, s.require_btech);
  if (s.require_skills && p.technical_skills.length === 0) errors.push("Add at least one technical skill");
  if (s.require_certifications && p.certifications.length === 0) errors.push("Add at least one certification");
  p.certifications.forEach((c, i) => {
    if (!c.name.trim()) errors.push(`Certification ${i + 1} needs a name`);
    if (c.year && !/^(19|20)\d{2}$/.test(c.year.trim())) errors.push(`Certification ${i + 1} year must be a 4-digit year`);
  });
  return errors;
}

/** Student must fill the profile once they've completed any diagnostic round, the step is on, and nothing is saved yet. */
export const needsProfile = (required: boolean, completedRounds: number, hasProfile: boolean) => required && completedRounds > 0 && !hasProfile;
