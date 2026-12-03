// 从 engine.mjs 生成 index.html 里的内嵌副本。
// 用法：node build.mjs            -> 把 engine.mjs 写进 index.html 的 ENGINE 区块并校验
//       node build.mjs --check    -> 只检查是否一致（CI 用）
//
// 为什么内嵌：单文件 HTML 才能双击就用、拖进任何静态托管就上线，不依赖外部请求。
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const enginePath = join(here, "engine.mjs");
const htmlPath = join(here, "index.html");

const BEGIN = "/* BEGIN ENGINE (generated from engine.mjs — do not edit here) */";
const END = "/* END ENGINE */";

let engine = readFileSync(enginePath, "utf8");
// 内联进 <script> 的副本必须去掉 ESM 的 export 关键字（否则浏览器 SyntaxError）。
// 同时保留一份反向检查：engine.mjs 里除了声明性的 export 外不能有 import。
if (/^\s*import\s/m.test(engine)) { console.error("FAIL engine.mjs 含 import，无法内联进单文件页面"); process.exit(1); }
const inlined = engine.replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, "");
const html = readFileSync(htmlPath, "utf8");

const b = html.indexOf(BEGIN);
const e = html.indexOf(END);
if (b < 0 || e < 0 || e < b) { console.error("FAIL index.html 缺少 ENGINE 区块标记"); process.exit(1); }

const current = html.slice(b + BEGIN.length, e).replace(/^\s+/, "").replace(/\s+$/, "");
const wanted = inlined.replace(/^\s+/, "").replace(/\s+$/, "");
const checkOnly = process.argv.includes("--check");

if (current === wanted) {
  console.log("OK index.html 内嵌引擎与 engine.mjs 逐字节一致");
} else if (checkOnly) {
  console.error("FAIL index.html 内嵌引擎已过期，请运行 node build.mjs");
  process.exit(1);
} else {
  const next = html.slice(0, b + BEGIN.length) + "\n" + wanted + "\n" + html.slice(e);
  writeFileSync(htmlPath, next, "utf8");
  console.log(`OK 已把 engine.mjs（${wanted.length} 字节）写入 index.html`);
}