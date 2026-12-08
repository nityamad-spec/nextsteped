export type PathEnrollment = {
  id: string; name: string; status: string; type_id: string | null;
  self_paced: boolean; start_date: string | null; end_date: string | null;
  roster_enforcement: boolean;
};

export function pathEnrollmentError(path: PathEnrollment, today = new Date().toISOString().slice(0, 10)): string | null {
  if (path.status !== "published" || !path.type_id) return "This learning path hasn't been published yet. Please contact your instructor.";
  if (!path.self_paced) {
    if (!path.start_date || !path.end_date) return "Enrollment dates haven't been configured for this learning path.";
    if (today < path.start_date) return `Enrollment for this learning path opens on ${path.start_date}.`;
    if (today > path.end_date) return "Enrollment has closed for this learning path.";
  }
  return null;
}

export function pathRosterError(restricted: boolean, listed: boolean): string | null {
  return restricted && !listed ? "Your email isn't on this learning path's approved roster. Please contact your instructor." : null;
}

export const PATH_ENROLLMENT_COLUMNS = "id,name,status,type_id,self_paced,start_date,end_date,roster_enforcement";
