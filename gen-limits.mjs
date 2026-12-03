// 工具自身的真实限制 —— 从 engine.mjs 的规则表生成，不手写。
// 生成物：dist-limits.json（给 README 与 /limits 页面用）
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { RULES } = await import(new URL("./engine.mjs", import.meta.url).href);

// 只会出现在 en/whyEn 里，避免规则表本身被当成"有人在写中文"而自我命中
const out = RULES.map(r => ({
  id: r.id,
  label: r.en,
  risk: r.sev,
  // 规则能匹配什么（用英文描述，来自 spec 本身）
  matches: {
    email: "anything shaped like local@domain.tld",
    phone: "11-digit mainland-CN mobile numbers, optional +86",
    idcard: "18-char Chinese ID: 6-digit region + birth date + sequence + check char",
    bankcard: "16-19 consecutive digits, excluding mobile/date/ID shapes",
    apikey: "known credential prefixes: sk-, ghp_, gho_, ghs_, github_pat_, xox[baprs]-, AKIA, AIza, JWT header",
    ipv4: "four dotted decimal groups",
    wechat_id: "the token right after 'wechat' / 'wx' / 'vx' / the Chinese word for WeChat",
    amount: "salary, rate, quote, budget or sold-for figures",
    company_internal: "explicit internal-only wording (confidential, internal only, do not share, ...)",
    file_path: "Windows C:\\Users\\<name> and Unix /home/<name>, /Users/<name>",
    token_like: "24+ chars mixing upper, lower and digits",
    real_name: "self-introduction / 'my name is' patterns",
    ai_phrase: "a fixed list of stock phrasings (delving, it's worth noting, leverage, ...)",
    redundant_punct: "repeated ! ? . or ellipsis runs",
  }[r.id] || "(unspecified)",
  // 规则匹配不了什么 —— 这是这份"限制清单"的核心
  blindSpots: {
    email: "obfuscated forms (name [at] domain), addresses split across lines",
    phone: "international numbers outside +86, numbers with spaces inside",
    idcard: "IDs typed with dashes/spaces, HK/Macau/Taiwan formats, check digit NOT validated",
    bankcard: "cards with unusual grouping, IBAN, crypto addresses",
    apikey: "credentials with no known prefix (most of them)",
    ipv4: "IPv6 entirely",
    wechat_id: "IDs written without a keyword, QR codes, anything in an image",
    amount: "figures without a nearby keyword ('185k' alone)",
    company_internal: "internal facts stated without any of those words",
    file_path: "relative paths, hostnames, docker-style mounts",
    token_like: "short secrets, base64 blobs, private keys in a different shape",
    real_name: "names in prose, signatures, email local-parts",
    ai_phrase: "any phrasing not on the list",
    redundant_punct: "clean punctuation that is still machine-made",
  }[r.id] || "(unspecified)",
}));

writeFileSync(join(here, "dist-limits.json"), JSON.stringify({ generatedAt: new Date().toISOString(), ruleCount: out.length, rules: out }, null, 2) + "\n", "utf8");
console.log(`OK 生成 dist-limits.json（${out.length} 条规则，含盲区说明）`);
for (const r of out) console.log(`  ${r.risk.padEnd(4)} ${r.label}`);