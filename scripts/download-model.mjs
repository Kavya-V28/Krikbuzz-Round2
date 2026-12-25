import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
const path = "models/qwen.gguf";
const url =
  "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf";
const expected =
  "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db";
async function verify(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  if (hash.digest("hex") !== expected) throw Error("Qwen checksum mismatch");
}
await mkdir("models", { recursive: true });
if (!existsSync(path)) {
  const r = await fetch(url);
  if (!r.ok) throw Error("Model download HTTP " + r.status);
  await pipeline(r.body, createWriteStream(path + ".download"));
  await verify(path + ".download");
  await rename(path + ".download", path);
} else await verify(path);
console.log("Qwen 2.5 0.5B Instruct verified");
