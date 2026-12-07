import { beforeEach, describe, expect, it, vi } from "vitest";

const media = vi.hoisted(() => ({
  uploadImage: vi.fn(),
  resolveImage: vi.fn(),
}));
vi.mock("../src/services/media.service.ts", () => media);

const { hasInlineImages, moveInlineImages } =
  await import("../src/services/inline-media.service.ts");

const png = "data:image/png;base64,iVBORw0KGgo=";
const jpeg = "data:image/jpeg;base64,/9j/4AAQ";

describe("moving embedded images to storage", () => {
  beforeEach(() => {
    media.uploadImage.mockReset();
    media.resolveImage.mockReset();
    let n = 0;
    media.uploadImage.mockImplementation(
      async () => `storage://listing-media/site-media/${++n}.png`,
    );
    media.resolveImage.mockImplementation(
      async (_uid: unknown, ref: string) => `https://cdn.test/${ref.slice("storage://".length)}`,
    );
  });

  it("detects embedded images anywhere in a JSON value, but not other data URLs", () => {
    expect(hasInlineImages({ slides: [{ imageUrl: png }] })).toBe(true);
    expect(hasInlineImages(["x", { a: { b: jpeg } }])).toBe(true);
    expect(hasInlineImages({ imageUrl: "https://cdn.test/a.png", n: 1, ok: true })).toBe(false);
    expect(hasInlineImages({ svg: "data:image/svg+xml;base64,PHN2Zz4=" })).toBe(false);
    expect(hasInlineImages(null)).toBe(false);
  });

  it("uploads each distinct image once and stores its public URL in place", async () => {
    const result = await moveInlineImages(
      {
        title: "Hero",
        slides: [{ imageUrl: png }, { imageUrl: png }, { imageUrl: jpeg }],
        position: { x: 1 },
        note: "data:text/plain,hello",
      },
      "site-media",
    );
    expect(media.uploadImage).toHaveBeenCalledTimes(2);
    expect(media.uploadImage).toHaveBeenCalledWith("site-media", png, "public");
    expect(result).toEqual({
      title: "Hero",
      slides: [
        { imageUrl: "https://cdn.test/listing-media/site-media/1.png" },
        { imageUrl: "https://cdn.test/listing-media/site-media/1.png" },
        { imageUrl: "https://cdn.test/listing-media/site-media/2.png" },
      ],
      position: { x: 1 },
      note: "data:text/plain,hello",
    });
  });

  it("can keep storage references instead of URLs", async () => {
    const result = await moveInlineImages([{ coverImage: png }], "site-media", (ref) => ref);
    expect(result).toEqual([{ coverImage: "storage://listing-media/site-media/1.png" }]);
    expect(media.resolveImage).not.toHaveBeenCalled();
  });

  it("fails instead of saving a partial result when an upload fails", async () => {
    media.uploadImage.mockRejectedValueOnce(new Error("Storage down"));
    await expect(moveInlineImages({ a: png }, "site-media")).rejects.toThrow("Storage down");
  });
});
