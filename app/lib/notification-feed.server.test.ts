import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { feedConfigFor } from "~/lib/notification-feed.server";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

const configured = {
  KNOCK_PUBLIC_API_KEY: "pk_test_public",
  KNOCK_FEED_CHANNEL_ID: "feed-channel-id",
  KNOCK_SIGNING_KEY: privateKey,
};

function decodeSegment(segment: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf-8"));
}

describe("feedConfigFor", () => {
  it("gives the browser what it needs to read the user's Feed on Knock's EU region", async () => {
    const config = await feedConfigFor(42, configured);

    expect(config).toMatchObject({
      publicKey: "pk_test_public",
      host: "https://api.eu.knock.app",
      channelId: "feed-channel-id",
      userId: "42",
    });
  });

  it("uses KNOCK_BASE_URL as the host when it is set", async () => {
    const config = await feedConfigFor(42, {
      ...configured,
      KNOCK_BASE_URL: "https://knock.example.test",
    });

    expect(config?.host).toBe("https://knock.example.test");
  });

  it("signs an RS256 user token for that user, valid for one hour", async () => {
    const config = await feedConfigFor(42, configured);
    if (!config) throw new Error("expected a Feed config");

    const [header, payload, signature] = config.userToken.split(".");
    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${header}.${payload}`);
    expect(verifier.verify(publicKey, signature, "base64url")).toBe(true);

    expect(decodeSegment(header)).toMatchObject({ alg: "RS256" });
    const claims = decodeSegment(payload);
    expect(claims.sub).toBe("42");
    expect(Number(claims.exp) - Number(claims.iat)).toBe(3600);
  });

  it.each([
    "KNOCK_PUBLIC_API_KEY",
    "KNOCK_FEED_CHANNEL_ID",
    "KNOCK_SIGNING_KEY",
  ] as const)(
    "is null when %s is missing, so there is no bell",
    async (key) => {
      const env = { ...configured, [key]: undefined };

      expect(await feedConfigFor(42, env)).toBeNull();
    }
  );
});
