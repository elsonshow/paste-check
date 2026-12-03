// 用 Chrome DevTools Protocol 在真实浏览器里跑 UI 端到端（不依赖 puppeteer，零依赖）。
// 做法：headless Chrome -> 取 webSocketDebuggerUrl -> Runtime.evaluate 点击「载入示例」并读回渲染结果。
// 运行：node e2e-ui.mjs
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// 跨平台：本机 Windows 的 Chrome/Edge，以及 Linux CI 上的 chromium（含 CHROME_BIN 覆盖）
const BROWSERS = [
  process.env.CHROME_BIN,
  process.env.CHROMIUM_BIN,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
].filter(Boolean);
const browser = BROWSERS.find(p => existsSync(p));
const PORT = 9333;
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (!browser) { console.log("SKIP 本机无 Chrome/Edge/Chromium"); process.exit(0); }
// CI 里没装浏览器应当失败，而不是悄悄跳过
if (process.env.CI && process.env.SKIP_ON_MISSING_BROWSER !== "1" && !browser) process.exit(1);

const profile = mkdtempSync(join(tmpdir(), "e2e-prof-"));
const proc = spawn(browser, [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
  "--allow-file-access-from-files",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  "about:blank"
], { stdio: "ignore" });

let wsUrl = null;
for (let i = 0; i < 60 && !wsUrl; i++) {
  await sleep(250);
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    if (r.ok) wsUrl = (await r.json()).webSocketDebuggerUrl;
  } catch { /* 还没起来 */ }
}
if (!wsUrl) { console.log("FAIL Chrome 调试端口未就绪"); proc.kill(); process.exit(1); }

const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
ws.addEventListener("message", ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
await new Promise((res, rej) => { ws.addEventListener("open", res); ws.addEventListener("error", rej); });

function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, m => m.error ? reject(new Error(m.error.message)) : resolve(m.result));
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "JS 异常");
  return r.result.value;
}

await send("Page.enable");
await send("Runtime.enable");
// 捕获页面自身的 JS 异常，失败时能直接看到原因
const pageErrors = [];
ws.addEventListener("message", ev => {
  const m = JSON.parse(ev.data);
  if (m.method === "Runtime.exceptionThrown") {
    const d = m.params.exceptionDetails;
    pageErrors.push(d.exception?.description || d.text);
  }
});
const pageUrl = pathToFileURL(join(here, "index.html")).href;
const loaded = new Promise(res => {
  const h = ev => { const m = JSON.parse(ev.data); if (m.method === "Page.loadEventFired") { ws.removeEventListener("message", h); res(); } };
  ws.addEventListener("message", h);
});
await send("Page.navigate", { url: pageUrl });
await Promise.race([loaded, sleep(5000)]);
await sleep(300);

let fail = 0;
const check = (name, ok, detail = "") => {
  if (!ok) { fail++; console.log(`FAIL ${name} ${detail}`); } else console.log(`PASS ${name} ${detail}`);
};

check("页面加载", await evaluate("document.readyState === 'complete'"));
check("标题正确", (await evaluate("document.title")).includes("Paste Check"));

// 真实点击「载入示例」
await evaluate("document.getElementById('demo').click(); true");
await sleep(200);

// 点击「复制清理后的文本」。无剪贴板权限时页面会回退成"把脱敏文本写回输入框并选中"，
// 我们据此拿到用户真正会得到的那段文本。
const res = await evaluate(`(async () => {
  const list = [...document.querySelectorAll('#out li')].map(li => ({
    name: li.querySelector('.name')?.textContent?.trim() || '',
    sev: li.querySelector('.sev')?.textContent?.trim() || '',
    hasWhy: !!li.textContent.includes('Why:')
  }));
  const before = document.getElementById('in').value;
  document.getElementById('copy').click();
  await new Promise(r => setTimeout(r, 400));
  const after = document.getElementById('in').value;
  const btn = document.getElementById('copy').textContent;
  return {
    score: document.getElementById('num').textContent,
    scoreColor: document.getElementById('num').style.color,
    barWidth: document.getElementById('bar').style.width,
    list,
    original: before,
    redacted: after,
    copyButtonText: btn
  };
})()`);

check("风险分是数字", /^\d+$/.test(res.score), `score=${res.score}`);
check("风险分 > 0", Number(res.score) > 0);
check("进度条有宽度", res.barWidth && res.barWidth !== "0%", `width=${res.barWidth}`);
check("命中条目 >= 8", res.list.length >= 8, `items=${res.list.length}`);
check("每条都有 Why 说明", res.list.every(x => x.hasWhy));
check("高风险条目存在", res.list.some(x => x.sev === "High risk"), res.list.map(x => x.sev).join(","));
check("列出了邮箱", res.list.some(x => /Email/i.test(x.name)));
check("列出了密钥", res.list.some(x => /API key|token/i.test(x.name)));
check("列出了身份证/ID", res.list.some(x => /ID number|card/i.test(x.name)));
check("界面是英文（海外买家可读）", res.list.every(x => !/[\u4e00-\u9fa5]/.test(x.name)));
check("脱敏移除邮箱", !res.redacted.includes("john.smith.dev@gmail.com"));
check("脱敏移除手机号", !res.redacted.includes("13812345678"));
check("脱敏移除密钥", !res.redacted.includes("sk-live-4f9a2b8c"));
check("脱敏保留正文", /backend engineer/.test(res.redacted) && /delving into/.test(res.redacted), res.redacted.slice(0, 60));
check("脱敏真的改变了文本", res.original !== res.redacted);
check("复制动作有反馈", res.copyButtonText !== "复制清理后的文本", `btn=${res.copyButtonText}`);

// 没有发出任何网络请求（用 Performance 资源计时判断）
const reqs = await evaluate("JSON.stringify(performance.getEntriesByType('resource').map(e=>e.name))");
const external = JSON.parse(reqs).filter(n => !n.startsWith("file://") && !n.startsWith("data:"));
check("没有外部网络请求", external.length === 0, external.join(","));

ws.close();
proc.kill();
if (pageErrors.length) {
  console.log("\n页面自身抛出的异常：");
  for (const e of pageErrors) console.log("  " + String(e).split("\n")[0]);
}
console.log(`\n端到端 ${fail === 0 ? "全部通过" : fail + " 项失败"} — 风险分 ${res.score}，命中 ${res.list.length} 类`);
if (fail || pageErrors.length) process.exitCode = 1;