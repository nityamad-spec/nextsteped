import { describe, expect, it } from "vitest";
import { isPathMaterialStoragePath } from "../../supabase/functions/_shared/pathway-material-scope";

describe("pathway storage boundary", () => {
  it("accepts only the selected pathway and module storage prefix", () => {
    expect(isPathMaterialStoragePath("path-a/pathway/module-a/file-id/exercise.pdf", "path-a", "module-a")).toBe(true);
  });
  it("rejects another pathway even with an accessible metadata row", () => {
    expect(isPathMaterialStoragePath("path-b/pathway/module-a/file-id/exercise.pdf", "path-a", "module-a")).toBe(false);
  });
  it("rejects another module", () => {
    expect(isPathMaterialStoragePath("path-a/pathway/module-b/file-id/exercise.pdf", "path-a", "module-a")).toBe(false);
  });
  it("never downloads academic course files through the pathway service", () => {
    expect(isPathMaterialStoragePath("course-a/materials/exercise.pdf", "path-a", "module-a")).toBe(false);
  });
  it("rejects path traversal in an otherwise matching prefix", () => {
    expect(isPathMaterialStoragePath("path-a/pathway/module-a/../../course-a/file.pdf", "path-a", "module-a")).toBe(false);
  });
});