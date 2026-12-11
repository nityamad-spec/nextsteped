export interface RosterRow { full_name: string; email: string; candidate_ref: string | null; tags: string[] }
export interface RosterParseResult { rows: RosterRow[]; errors: string[] }

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const HEADER_ALIASES: Record<string, keyof RosterRow> = {
  name: "full_name", full_name: "full_name", fullname: "full_name", candidate_name: "full_name",
  email: "email", email_address: "email",
  candidate_id: "candidate_ref", candidate_ref: "candidate_ref", roll_number: "candidate_ref", roll_no: "candidate_ref", applicant_id: "candidate_ref", id: "candidate_ref",
  tags: "tags", tag: "tags", group: "tags", college: "tags", branch: "tags",
};

/** Splits one CSV line, honouring double-quoted fields. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/** Parses a roster CSV (header row required: name, email; optional candidate_id, tags). */
export function parseRosterCsv(text: string): RosterParseResult {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const errors: string[] = [];
  if (lines.length < 2) return { rows: [], errors: ["The file needs a header row and at least one candidate."] };
  const headers = splitCsvLine(lines[0]).map((h) => HEADER_ALIASES[h.toLowerCase().replace(/[\s-]+/g, "_")]);
  if (!headers.includes("full_name") || !headers.includes("email")) {
    return { rows: [], errors: ["The header row must include a name column and an email column."] };
  }
  const seen = new Set<string>();
  const rows: RosterRow[] = [];
  lines.slice(1).forEach((line, idx) => {
    const lineNo = idx + 2;
    const cells = splitCsvLine(line);
    const row: RosterRow = { full_name: "", email: "", candidate_ref: null, tags: [] };
    headers.forEach((key, i) => {
      const v = cells[i] ?? "";
      if (!key || !v) return;
      if (key === "tags") row.tags.push(...v.split(/[;|]/).map((t) => t.trim()).filter(Boolean));
      else if (key === "candidate_ref") row.candidate_ref = row.candidate_ref ?? v;
      else row[key] = v;
    });
    row.email = row.email.toLowerCase();
    if (!row.full_name) return errors.push(`Line ${lineNo}: missing name.`);
    if (!EMAIL.test(row.email)) return errors.push(`Line ${lineNo}: invalid email "${row.email}".`);
    if (seen.has(row.email)) return errors.push(`Line ${lineNo}: duplicate email ${row.email}.`);
    seen.add(row.email);
    rows.push(row);
  });
  return { rows, errors };
}

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export function codesToCsv(rows: { full_name: string; email: string; candidate_ref: string | null; access_code: string | null }[]): string {
  return ["name,email,candidate_id,access_code", ...rows.filter((r) => r.access_code).map((r) =>
    [r.full_name, r.email, r.candidate_ref ?? "", r.access_code ?? ""].map(csvCell).join(","))].join("\n");
}
