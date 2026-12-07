import { describe, it, expect } from "vitest";
import { businessWebsitePath } from "@/lib/utils";

describe("businessWebsitePath", () => {
  it("builds the public path for a normal slug", () => {
    expect(businessWebsitePath("alpha-consulting")).toBe("/b/alpha-consulting");
  });

  it("URL-encodes slugs with reserved characters", () => {
    expect(businessWebsitePath("café & co")).toBe("/b/caf%C3%A9%20%26%20co");
  });

  it("returns the /b/ prefix for an empty slug", () => {
    expect(businessWebsitePath("")).toBe("/b/");
  });
});
