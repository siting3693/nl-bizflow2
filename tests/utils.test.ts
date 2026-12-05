import { describe, expect, it } from "vitest";
import { safeInternalPath } from "@/lib/utils";

describe("safeInternalPath", () => {
  it("preserves same-site paths, queries and fragments", () => {
    expect(safeInternalPath("/owner?tab=profile#details", "/")).toBe(
      "/owner?tab=profile#details"
    );
  });

  it("rejects external and protocol-relative destinations", () => {
    expect(safeInternalPath("https://example.test", "/")).toBe("/");
    expect(safeInternalPath("//example.test/path", "/")).toBe("/");
    expect(safeInternalPath("/\\\\example.test", "/")).toBe("/");
  });
});
