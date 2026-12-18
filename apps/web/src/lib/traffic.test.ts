import { describe, expect, it } from "vitest";
import { BOT_UA, classifyVisit, deviceOf, sourceLabel } from "./traffic";

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const IG =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 345.0.0.34.92 (iPhone14,5; iOS 17_5; it_IT)";
const TT =
  "Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36 trill_370103 BytedanceWebview/d8a21c6";
const OWN = ["dimsum.impatto.agency", "dim-sum-two.vercel.app"];

describe("where visitors come from", () => {
  it("short links win: /qr, /ig and /tt with a campaign", () => {
    expect(
      classifyVisit({ utmSource: "qr", utmMedium: "locandina", userAgent: CHROME, ownHosts: OWN }),
    ).toMatchObject({
      source: "qr",
      medium: "locandina",
      campaign: null,
    });
    expect(
      classifyVisit({ utmSource: "IG", utmCampaign: "Natale 2026!", userAgent: CHROME, ownHosts: OWN }),
    ).toMatchObject({ source: "instagram", campaign: "natale-2026" });
    // A QR scanned inside Instagram is still the poster, but the app is remembered.
    expect(classifyVisit({ utmSource: "qr", userAgent: IG, ownHosts: OWN })).toMatchObject({
      source: "qr",
      inApp: "instagram",
    });
  });

  it("recognises the Instagram and TikTok in-app browsers without any link", () => {
    expect(classifyVisit({ userAgent: IG, ownHosts: OWN })).toMatchObject({
      source: "instagram",
      medium: "app",
    });
    expect(classifyVisit({ userAgent: TT, ownHosts: OWN })).toMatchObject({
      source: "tiktok",
      inApp: "tiktok",
    });
  });

  it("uses the referring site, ignoring the site's own pages", () => {
    const from = (referrer: string) => classifyVisit({ referrer, userAgent: CHROME, ownHosts: OWN }).source;
    expect(from("https://l.instagram.com/?u=x")).toBe("instagram");
    expect(from("https://www.tiktok.com/@dimsumpalermo")).toBe("tiktok");
    expect(from("https://www.google.it/")).toBe("google");
    expect(from("android-app://com.google.android.googlequicksearchbox/")).toBe("google");
    expect(from("https://lm.facebook.com/")).toBe("facebook");
    expect(from("https://example.org/blog")).toBe("other");
    expect(from("https://dimsum.impatto.agency/menu")).toBe("direct");
    expect(from("not a url")).toBe("direct");
  });

  it("labels, devices and bots", () => {
    expect(sourceLabel("qr")).toBe("Locandina (QR)");
    expect(sourceLabel("newsletter")).toBe("Newsletter");
    expect(deviceOf(IG)).toBe("mobile");
    expect(deviceOf(CHROME)).toBe("desktop");
    expect(
      deviceOf("Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 Chrome/131 Safari/537.36"),
    ).toBe("tablet");
    expect(BOT_UA.test("facebookexternalhit/1.1")).toBe(true);
    expect(BOT_UA.test("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(BOT_UA.test(IG)).toBe(false);
  });
});

describe("the four boxes of Statistiche", () => {
  it("poster, Instagram and TikTok on their own, everything else is the website", async () => {
    const { groupOf, platformOf } = await import("./traffic");
    expect(
      ["qr", "instagram", "tiktok", "direct", "google", "whatsapp", "facebook", "newsletter"].map(groupOf),
    ).toEqual(["qr", "instagram", "tiktok", "web", "web", "web", "web", "web"]);
    // The Instagram browser and Safari of the same iPhone are the same system.
    expect(platformOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Instagram 345.0")).toBe("ios");
    expect(
      platformOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Version/17.5 Mobile Safari/604.1"),
    ).toBe("ios");
    expect(platformOf("Mozilla/5.0 (Linux; Android 10; K) Chrome/131 Mobile Safari/537.36")).toBe("android");
  });
});
