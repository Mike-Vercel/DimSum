import { describe, expect, it } from "vitest";
import { siteOrigins } from "./env";

describe("site addresses", () => {
  it("lists APP_URL first, then its aliases", () => {
    expect(
      siteOrigins({
        APP_URL: "https://dimsum.impatto.agency",
        APP_ALIASES: " https://dim-sum-two.vercel.app/ , not a url,https://dimsum.impatto.agency",
      }),
    ).toEqual(["https://dimsum.impatto.agency", "https://dim-sum-two.vercel.app"]);
    expect(siteOrigins({ APP_URL: "http://localhost:3000", APP_ALIASES: undefined })).toEqual([
      "http://localhost:3000",
    ]);
  });
});
