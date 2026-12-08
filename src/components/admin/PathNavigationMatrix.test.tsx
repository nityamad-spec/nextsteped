import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import PathNavigationMatrix from "./PathNavigationMatrix";
import { defaultPathRules } from "@/lib/learningPathNavigation";
import { defaultStudentSections } from "@/lib/studentPathNavigation";

describe("admin student access controls", () => {
  it("updates only student permissions when disabling job listings", () => {
    const onChange = vi.fn(), onStudentChange = vi.fn();
    render(<PathNavigationMatrix rules={defaultPathRules(["job_listings"])} steps={[{ step_key: "job_listings", display_name: "Target Role & Job Listings" }]} saving={false} onChange={onChange} onSave={vi.fn()} studentAllowed={defaultStudentSections()} onStudentChange={onStudentChange} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Target Role & Job Listings: Student" }));
    expect(onStudentChange).toHaveBeenCalledWith(["learning-path", "daily-dsa", "pathway-diagnostics", "capstone", "communication"]);
    expect(onChange).not.toHaveBeenCalled();
  });
  it("does not permit student enablement when the path section is off", () => {
    const onStudentChange = vi.fn();
    render(<PathNavigationMatrix rules={defaultPathRules([])} steps={[{ step_key: "communication", display_name: "Communication" }]} saving={false} onChange={vi.fn()} onSave={vi.fn()} studentAllowed={[]} onStudentChange={onStudentChange} />);
    const toggle = screen.getByRole("checkbox", { name: "Communication: Student" });
    fireEvent.click(toggle);
    expect(onStudentChange).not.toHaveBeenCalled();
  });
});