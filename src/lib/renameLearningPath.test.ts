import { beforeEach, describe, expect, it, vi } from "vitest";
import { canRenameLearningPath, renameLearningPath } from "./renameLearningPath";

const mock = vi.hoisted(() => ({ from: vi.fn(), update: vi.fn(), eq: vi.fn(), select: vi.fn(), single: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mock.from } }));
const path = { id: "path-1", name: "Old name", created_by: "owner-1" };
beforeEach(() => {
  vi.clearAllMocks();
  mock.from.mockReturnValue(mock); mock.update.mockReturnValue(mock); mock.eq.mockReturnValue(mock); mock.select.mockReturnValue(mock);
  mock.single.mockResolvedValue({ data: { id: path.id, name: "New name" }, error: null });
});
describe("owner-only pathway rename", () => {
  it("allows the pathway owner", () => { expect(canRenameLearningPath(path, "owner-1")).toBe(true); });
  it("rejects collaborators before any write", async () => {
    await expect(renameLearningPath(path, "collaborator-1", "New name")).rejects.toThrow("Only the pathway owner");
    expect(mock.from).not.toHaveBeenCalled();
  });
  it("rejects signed-out requests before any write", async () => {
    await expect(renameLearningPath(path, undefined, "New name")).rejects.toThrow("Only the pathway owner");
    expect(mock.from).not.toHaveBeenCalled();
  });
  it("changes only the selected owner's name", async () => {
    await expect(renameLearningPath(path, "owner-1", "  New name  ")).resolves.toEqual({ id: "path-1", name: "New name" });
    expect(mock.update).toHaveBeenCalledWith({ name: "New name" });
    expect(mock.eq).toHaveBeenCalledWith("id", "path-1");
    expect(mock.eq).toHaveBeenCalledWith("created_by", "owner-1");
  });
  it("rejects an empty name without writing", async () => {
    await expect(renameLearningPath(path, "owner-1", "  ")).rejects.toThrow("Enter a learning path name");
    expect(mock.from).not.toHaveBeenCalled();
  });
  it("reports database rejection instead of claiming success", async () => {
    mock.single.mockResolvedValue({ data: null, error: new Error("permission denied") });
    await expect(renameLearningPath(path, "owner-1", "New name")).rejects.toThrow("permission denied");
  });
});