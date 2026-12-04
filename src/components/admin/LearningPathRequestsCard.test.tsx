import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LearningPathRequestsCard from "./LearningPathRequestsCard";
import type { LearningPath } from "@/lib/learningPaths";

describe("learning path request review", () => {
  it("opens review without confirming the requested track", () => {
    const path: LearningPath = { start_date: null, end_date: null, self_paced: false, enrollment_code: null, roster_enforcement: false, id: "path-1", name: "Research Foundations", description: "", created_by: "professor", requested_type_id: "research", type_id: null, status: "draft", created_at: "2026-12-04", updated_at: "2026-12-04" };
    const review = vi.fn();
    render(<LearningPathRequestsCard paths={[path]} types={[]} professors={[]} onReview={review} />);
    fireEvent.click(screen.getByRole("button", { name: "Review request for Research Foundations" }));
    expect(review).toHaveBeenCalledExactlyOnceWith(path);
    expect(path.type_id).toBeNull();
  });
});