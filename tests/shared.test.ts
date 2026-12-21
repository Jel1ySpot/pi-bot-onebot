import { test, expect } from "bun:test";
import { mkdtemp, mkdir, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveMedia } from "../src/protocol";
test("shared directory rejects unrelated files and symlinks outside", async () => {
  const temp = await mkdtemp(join(tmpdir(), "ob-shared-"));
  const root = join(temp, "shared");
  const part = { type: "audio" as const, ref: "opaque" };
  try {
    await mkdir(root);
    const good = root + "/a.mp3",
      outside = temp + "/bad.mp3";
    await Bun.write(good, "abc");
    await Bun.write(outside, "x");
    await symlink(outside, root + "/b.mp3");
    expect(await resolveMedia(part, async () => ({ file: good }), root)).toBe(
      "data:audio/mpeg;base64,YWJj",
    );
    for (const file of [outside, root + "/b.mp3"])
      await expect(
        resolveMedia(part, async () => ({ file }), root),
      ).rejects.toThrow();
    await expect(
      resolveMedia(part, async () => ({ file: good })),
    ).rejects.toThrow();
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
