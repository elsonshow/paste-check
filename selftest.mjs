// 自测：直接 import engine.mjs（发布的就是它），再校验 index.html 的内嵌副本一致。
// 运行：node selftest.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "index.html"), "utf8");
const engineSrc = readFileSync(join(here, "engine.mjs"), "utf8");

// ---------- 1) 静态约束：必须是零服务器的单文件 ----------
// 只匹配"可执行的调用"，不匹配说明文字里提到的词
const must = [
  ["没有 fetch 调用",       !/\bfetch\s*\(/.test(html)],
  ["没有 XMLHttpRequest",   !/new\s+XMLHttpRequest/.test(html)],
  ["没有 WebSocket",        !/new\s+WebSocket/.test(html)],
  ["没有 sendBeacon",       !/sendBeacon/.test(html)],
  ["没有外部脚本",           !/<script[^>]+src=/i.test(html)],
  ["没有外部样式表",         !/<link[^>]+rel=["']?stylesheet/i.test(html)],
  ["没有 iframe",           !/<iframe/i.test(html)],
  ["没有外链图片",           !/<img[^>]+src=["']https?:/i.test(html)],
  ["只有一个 <script> 块",  (html.match(/<script/g) || []).length === 1],
  ["文件小于 60KB",          Buffer.byteLength(html, "utf8") < 60 * 1024]
];

// ---------- 2) 内嵌副本必须与 engine.mjs 逐字节一致 ----------
const b = html.indexOf("/* BEGIN ENGINE");
const e = html.indexOf("/* END ENGINE */");
let embeddedOk = false;
if (b >= 0 && e > b) {
  const firstNl = html.indexOf("\n", b);
  const embedded = html.slice(firstNl + 1, e).trim();
  // 内嵌副本 = engine.mjs 去掉 export 关键字；同时不允许残留 export/import
  const expected = engineSrc.trim().replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, "");
  embeddedOk = embedded === expected
    && !/^\s*(?:export|import)\s/m.test(embedded);
}
must.push(["内嵌引擎与 engine.mjs 一致", embeddedOk]);
must.push(["engine.mjs 可被 build --check 验证", (() => {
  const r = spawnSync(process.execPath, [join(here, "build.mjs"), "--check"], { encoding: "utf8" });
  return r.status === 0;
})()]);

const staticResults = must.map(([n, ok]) => [n, ok]);

// ---------- 3) 行为断言 ----------
const { scan, redacted } = await import("./engine.mjs");
const asserts = [];
const t = (name, fn) => { try { fn(); asserts.push([name, true]); }
  catch (err) { asserts.push([name, false, err.message]); } };
const eq = (a, b2, msg) => { if (a !== b2) throw new Error(`${msg || ""} 期望 ${JSON.stringify(b2)}，实际 ${JSON.stringify(a)}`); };
const has = (res, id) => res.found.some(f => f.rule.id === id);
const need = (res, id) => { if (!has(res, id)) throw new Error(`未命中 ${id}`); };

const SAMPLE = [
  "大家好，我是王磊。作为一个做了三年后端的工程师，我最近在探索一个赋能团队的内部系统。",
  "有问题可以发我邮箱 wanglei.dev@qq.com，或者加微信 wx: wanglei_2026。",
  "服务器在 192.168.31.24，本地路径 C:\\Users\\wanglei\\projects\\api",
  "我现在的工资是 38000 元，报价 12000 元起。",
  "测试用的 key 是 sk-live-4f9a2b8c7d1e6f0a3b5c，AKIAQ3EGS2XYZZKEY1",
  "身份证 110101199003071234，手机 13812345678。",
  "值得注意的一点是……首先，这个方案；其次，它很稳！！！总而言之，闭环了！！"
].join("\n");

t("命中邮箱",        () => need(scan(SAMPLE), "email"));
t("命中手机号",      () => need(scan(SAMPLE), "phone"));
t("命中身份证",      () => need(scan(SAMPLE), "idcard"));
t("命中密钥前缀",    () => need(scan(SAMPLE), "apikey"));
t("命中内网 IP",     () => need(scan(SAMPLE), "ipv4"));
t("命中本机路径",    () => need(scan(SAMPLE), "file_path"));
t("命中微信号",      () => need(scan(SAMPLE), "wechat_id"));
t("命中工资金额",    () => need(scan(SAMPLE), "amount"));
t("命中 AI 套话",    () => need(scan(SAMPLE), "ai_phrase"));
t("命中过度标点",    () => need(scan(SAMPLE), "redundant_punct"));

t("干净文本 0 分",   () => eq(scan("今天的天气很好，我去公园走了一圈。").score, 0));
t("分数随风险上升",  () => { if (!(scan(SAMPLE).score > scan("我叫张三。").score)) throw new Error("高分不高于低分"); });
t("分数上限 100",    () => { if (scan(SAMPLE.repeat(20)).score > 100) throw new Error("超过 100"); });
t("高风险排前面",    () => { const f = scan(SAMPLE).found; if (f.length && f[0].rule.sev !== "high") throw new Error("排序错误"); });

// 误报控制
t("不误报 10 位数字", () => { if (has(scan("订单号 1234567890 已发货"), "bankcard")) throw new Error("误报 bankcard"); });
t("身份证不重复报成银行卡", () => {
  const r = scan("身份证 110101199003071234");
  if (!has(r, "idcard")) throw new Error("未命中 idcard");
  if (has(r, "bankcard")) throw new Error("身份证被同时报成银行卡");
});
t("真银行卡仍能命中", () => { if (!has(scan("卡号 6222021234567890123"), "bankcard")) throw new Error("漏报 bankcard"); });
t("微信号只标记 ID 本身", () => {
  const r = scan("加微信 wx: wanglei_2026 聊");
  const f = r.found.find(x => x.rule.id === "wechat_id");
  if (!f) throw new Error("未命中 wechat_id");
  if (f.hits[0].value !== "wanglei_2026") throw new Error(`命中值=${f.hits[0].value}`);
});
t("微信号脱敏保留前缀", () => {
  const src = "加微信 wx: wanglei_2026 聊";
  const o = redacted(src, scan(src).found);
  if (o.includes("wanglei_2026")) throw new Error("未脱敏");
  if (!o.includes("wx:")) throw new Error("前缀被误删");
});
t("不误报日期",       () => { if (has(scan("项目 20260307 上线"), "bankcard")) throw new Error("误报 bankcard"); });
t("不误报普通年份",   () => eq(scan("共 2026 年 12 月").found.filter(f => f.rule.sev === "high").length, 0));
t("普通邮箱应命中",   () => need(scan("联系 support@example.com"), "email"));

// 脱敏
t("脱敏移除邮箱",     () => { const r = SAMPLE; const o = redacted(r, scan(r).found); if (o.includes("wanglei.dev@qq.com")) throw new Error("仍含邮箱"); });
t("脱敏移除手机号",   () => { const r = SAMPLE; const o = redacted(r, scan(r).found); if (o.includes("13812345678")) throw new Error("仍含手机号"); });
t("脱敏移除密钥",     () => { const r = SAMPLE; const o = redacted(r, scan(r).found); if (o.includes("sk-live-4f9a2b8c")) throw new Error("仍含密钥"); });
t("脱敏保留正文",     () => { const r = SAMPLE; const o = redacted(r, scan(r).found); if (!o.includes("大家好")) throw new Error("正文被破坏"); });
t("脱敏可重复执行",   () => { const r = SAMPLE; const o = redacted(r, scan(r).found); redacted(o, scan(o).found); });

// 抗死循环
t("喜欢引擎不卡死",   () => { const t0 = Date.now(); scan("a".repeat(5000) + "!".repeat(500) + "@"); if (Date.now() - t0 > 2000) throw new Error("太慢"); });

// ---------- 汇总 ----------
let fail = 0;
for (const [n, ok] of staticResults) { if (!ok) { fail++; console.log(`FAIL 静态 ${n}`); } else console.log(`PASS 静态 ${n}`); }
for (const [n, ok, msg] of asserts) { if (!ok) { fail++; console.log(`FAIL ${n} — ${msg}`); } else console.log(`PASS ${n}`); }
console.log(`\n静态约束 ${staticResults.filter(r => r[1]).length}/${staticResults.length} · 行为断言 ${asserts.filter(a => a[1]).length}/${asserts.length}`);
if (fail) { console.log(`结果：${fail} 项失败`); process.exitCode = 1; } else console.log("结果：全部通过");