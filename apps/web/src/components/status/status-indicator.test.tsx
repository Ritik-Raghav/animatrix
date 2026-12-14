import type { SystemStatus } from "@animatrix/shared";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { mockFetchJson, renderWithApp } from "@/test/render";
import { StatusIndicator } from "./status-indicator";

function status(overrides: Partial<SystemStatus> = {}): SystemStatus {
  const now = new Date().toISOString();
  return {
    status: "up",
    mode: "full",
    version: "0.1.0",
    checkedAt: now,
    components: {
      api: { name: "api", status: "up" },
      database: { name: "database", status: "up", latencyMs: 2 },
      redis: { name: "redis", status: "up", latencyMs: 1 },
      workers: { name: "workers", status: "up", count: 1 },
    },
    workers: [],
    ...overrides,
  };
}

describe("StatusIndicator", () => {
  it("says all services are running", async () => {
    mockFetchJson(200, status());
    renderWithApp(<StatusIndicator />);
    expect(
      await screen.findByRole("button", { name: "System status: All services running" }),
    ).toBeInTheDocument();
  });

  it("shows a degraded state when no worker is running", async () => {
    mockFetchJson(
      200,
      status({
        status: "degraded",
        components: {
          ...status().components,
          workers: { name: "workers", status: "degraded", count: 0 },
        },
      }),
    );
    renderWithApp(<StatusIndicator />);
    expect(
      await screen.findByRole("button", { name: "System status: Some services need attention" }),
    ).toBeInTheDocument();
  });

  it("says the API is unreachable when the request fails", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    renderWithApp(<StatusIndicator />);
    // The status query retries once (after about 1 s) before reporting the failure.
    expect(
      await screen.findByRole(
        "button",
        { name: "System status: API unreachable" },
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
  });

  it("opens a component breakdown", async () => {
    mockFetchJson(
      200,
      status({
        components: {
          ...status().components,
          database: { name: "database", status: "down", error: "connection refused" },
        },
        status: "down",
      }),
    );
    renderWithApp(<StatusIndicator />);
    await userEvent.click(await screen.findByRole("button", { name: /System status/ }));
    expect(await screen.findByText("connection refused")).toBeInTheDocument();
    expect(screen.getByText("Database")).toBeInTheDocument();
  });
});
