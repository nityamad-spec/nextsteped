import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ScreeningTestRename from "./ScreeningTestRename";

const mocks = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn(), select: vi.fn(), single: vi.fn(), toast: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ update: mocks.update }) } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.setQueryData(["screening-tests"], [{ id: "test-id", title: "Original", status: "published" }, { id: "other", title: "Other" }]);
  render(<QueryClientProvider client={client}><ScreeningTestRename testId="test-id" title="Original" /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Rename screening test" }));
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.update.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ select: mocks.select });
  mocks.select.mockReturnValue({ single: mocks.single });
  mocks.single.mockResolvedValue({ data: { id: "test-id", title: "New name" }, error: null });
});

describe("screening quick rename", () => {
  it("saves a trimmed title only and updates the selected test without changing its state", async () => {
    const client = setup();
    expect(screen.getByLabelText("Test name")).toHaveValue("Original");
    fireEvent.change(screen.getByLabelText("Test name"), { target: { value: "  New name  " } });
    fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith({ title: "Screening test renamed" }));
    expect(mocks.update).toHaveBeenCalledWith({ title: "New name" });
    expect(mocks.eq).toHaveBeenCalledWith("id", "test-id");
    expect(client.getQueryData(["screening-tests"])).toEqual([{ id: "test-id", title: "New name", status: "published" }, { id: "other", title: "Other" }]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("refuses whitespace-only names and cancels without saving", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Test name"), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: /^Save$/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/ }));
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("keeps the entered name open when the server rejects the save", async () => {
    mocks.single.mockResolvedValue({ data: null, error: new Error("Permission denied") });
    setup();
    fireEvent.change(screen.getByLabelText("Test name"), { target: { value: "New name" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Could not rename test", description: "Permission denied" })));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Test name")).toHaveValue("New name");
  });
});