import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { pageWindow } from "@/lib/use-page";
import { Pagination } from "./pagination";

describe("pagination", () => {
  it("shows the first, the last and the pages around the current one", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(1, 4)).toEqual([1, 2, 3, 4]);
    expect(pageWindow(5, 10)).toEqual([1, "gap", 4, 5, 6, "gap", 10]);
    // A one-page gap shows the page instead of an ellipsis.
    expect(pageWindow(3, 10)).toEqual([1, 2, 3, 4, "gap", 10]);
    expect(pageWindow(10, 10)).toEqual([1, "gap", 9, 10]);
  });

  it("hides itself when everything fits on one page", () => {
    const { container } = render(<Pagination label="Jobs" page={1} pageSize={25} total={25} onPage={() => {}} />); // prettier-ignore
    expect(container).toBeEmptyDOMElement();
  });

  it("says which items are showing and moves between pages", () => {
    const onPage = vi.fn();
    render(<Pagination label="Library pages" page={2} pageSize={50} total={228} onPage={onPage} />); // prettier-ignore
    const nav = screen.getByRole("navigation", { name: "Library pages" });
    expect(nav).toHaveTextContent("51–100 of 228");
    expect(screen.getByRole("button", { name: "Page 2" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Page 5" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPage.mock.calls).toEqual([[3], [5], [1]]);
  });

  it("can't go past either end, and clamps a page that no longer exists", () => {
    render(<Pagination label="Jobs" page={9} pageSize={25} total={60} onPage={() => {}} />);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByRole("navigation")).toHaveTextContent("51–60 of 60");
  });
});
