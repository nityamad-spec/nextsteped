import { describe, it, expect } from "vitest";
import { parseRosterCsv, codesToCsv } from "./screeningRoster";

describe("parseRosterCsv", () => {
  it("parses aliases, quoted fields and tags", () => {
    const r = parseRosterCsv('Name,Email,Roll Number,College\n"Rao, Asha",ASHA@x.com,R1,IIT;CSE\n');
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toEqual({ full_name: "Rao, Asha", email: "asha@x.com", candidate_ref: "R1", tags: ["IIT", "CSE"] });
  });
  it("rejects missing headers, bad emails and duplicates", () => {
    expect(parseRosterCsv("name,phone\nA,1").errors.length).toBe(1);
    const r = parseRosterCsv("name,email\nA,bad\nB,b@x.com\nC,B@x.com");
    expect(r.rows.map((x) => x.email)).toEqual(["b@x.com"]);
    expect(r.errors).toHaveLength(2);
  });
  it("exports only rows with a fresh code", () => {
    expect(codesToCsv([{ full_name: "A", email: "a@x.com", candidate_ref: null, access_code: "ABC" }, { full_name: "B", email: "b@x.com", candidate_ref: null, access_code: null }]))
      .toBe("name,email,candidate_id,access_code\nA,a@x.com,,ABC");
  });
});
