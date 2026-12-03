#!/usr/bin/env node
/**
 * 把"我漏了什么"变成一个循环，而不是一次感慨。
 *
 * 输入（两个目录）：
 *   corpus/leaks/  —— 应当被标记的文本（漏报 = 规则缺口）
 *   corpus/clean/  —— 不应被标记的文本（误报 = 噪声）
 *
 * 输出：
 *   报告到 stdout，缺口服到 corpus/gaps.json
 *
 * 原则：只报告，自动改规则需要人（或下一次会话）判断 ——
 * 自动加正则会制造出更糟的误报。
 *
 * 用法：node find-gaps.mjs [--json]
 */
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scan } from "./engine.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const corpus = join(here, "corpus");

function readDir(sub) {
  const dir = join(corpus, sub);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => f.endsWith(".txt")).map(f => ({
    name: f,
    text: readFileSync(join(dir, f), "utf8"),
  }));
}

const leaks = readDir("leaks");
const clean = readDir("clean");
const gaps = { missed: [], falsePositives: [], corpus: { leaks: leaks.length, clean: clean.length } };

for (const c of leaks) {
  const res = scan(c.text);
  // 文件里用 `<<EXPECT:ruleId>>` 标注"这一条必须被某规则命中"
  const expects = [...c.text.matchAll(/<<EXPECT:([a-z_]+)>>/g)].map(m => m[1]);
  if (expects.length) {
    for (const want of expects) {
      if (!res.found.some(f => f.rule.id === want)) {
        gaps.missed.push({ file: c.name, expect: want, score: res.score, found: res.found.map(f => f.rule.id) });
      }
    }
  } else if (res.found.length === 0) {
    gaps.missed.push({ file: c.name, expect: "(any)", score: 0, found: [] });
  }
}

for (const c of clean) {
  const res = scan(c.text);
  if (res.found.length) {
    gaps.falsePositives.push({
      file: c.name,
      score: res.score,
      hits: res.found.map(f => ({ rule: f.rule.id, value: f.hits[0]?.value?.slice(0, 40) })),
    });
  }
}

const summary = {
  ...gaps,
  totals: {
    missed: gaps.missed.length,
    falsePositives: gaps.falsePositives.length,
  },
};

if (!existsSync(corpus)) mkdirSync(corpus, { recursive: true });
writeFileSync(join(corpus, "gaps.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log(`语料：${leaks.length} 条"应被标记"，${clean.length} 条"不应被标记"`);
  console.log(`漏报 ${gaps.missed.length} · 误报 ${gaps.falsePositives.length}\n`);
  for (const m of gaps.missed) console.log(`  漏报  ${m.file}  期望=${m.expect}  实际命中=${m.found.join(",") || "(无)"}`);
  for (const f of gaps.falsePositives) console.log(`  误报  ${f.file}  score=${f.score}  ${f.hits.map(h => h.rule + ":" + h.value).join(" | ")}`);
  if (!gaps.missed.length && !gaps.falsePositives.length) console.log("  没有发现缺口（语料覆盖到的地方）");
}

// 有缺口就非零退出，方便挂在 CI 上
process.exit(summary.totals.missed || summary.totals.falsePositives ? 1 : 0);