import { open, realpath } from "node:fs/promises";
import { isAbsolute, sep } from "node:path";
import { mediaLimit, mediaSource, type MediaKind } from "../pi-bot/sdk";

/** Only consider paths from the authenticated get_* API, never the incoming message. */
export async function readShared(root: string, path: string, kind: MediaKind) {
  try {
    if (!isAbsolute(root) || !isAbsolute(path)) throw Error();
    const base = await realpath(root);
    const file = await realpath(path);
    if (base === sep || !file.startsWith(base + sep)) throw Error();
    const f = await open(file, "r");
    try {
      const stat = await f.stat();
      if (!stat.isFile() || stat.size <= 0 || stat.size > mediaLimit)
        throw Error();
      if (
        process.platform === "linux" &&
        !(await realpath("/proc/self/fd/" + f.fd)).startsWith(base + sep)
      )
        throw Error();
      const bytes = Buffer.alloc(stat.size);
      const { bytesRead } = await f.read(bytes, 0, bytes.length, 0);
      if (bytesRead !== bytes.length) throw Error();
      const mime =
        kind === "file"
          ? "application/octet-stream"
          : Bun.file(file).type.split(";")[0] ||
            { audio: "audio/mpeg", image: "image/jpeg", video: "video/mp4" }[
              kind
            ];
      return mediaSource(
        "data:" + mime + ";base64," + bytes.toString("base64"),
        kind,
      );
    } finally {
      await f.close();
    }
  } catch {
    throw Error("无法读取共享媒体，请检查专用目录、格式及文件大小");
  }
}
