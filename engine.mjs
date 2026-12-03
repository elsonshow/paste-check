// 痕迹清除器 · 检测引擎（纯函数，无 DOM、无网络）
// 这个文件就是发布的代码：index.html 用内联副本，selftest 直接 import 本文件，
// 再由 build.mjs 校验两者逐字节一致，防止"测的和发的不一样"。

export const RULES = [
  {id:"email", name:"邮箱地址", en:"Email address", sev:"high",
   re:/\b[\w.%+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g,
   why:"可被搜索引擎与爬虫绑定到你的真实身份，且常与其他平台的账号复用。",
   whyEn:"Search engines and scrapers link it to your real identity, and the same address is usually reused across accounts."},
  {id:"phone", name:"中国大陆手机号", en:"CN mobile number", sev:"high",
   re:/(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d{9}(?!\d)/g,
   why:"可直接定位到人；粘贴到公开页面等于公开联系方式。",
   whyEn:"Pins you to a person. Pasting it in public is the same as publishing your contact details."},
  {id:"idcard", name:"身份证号（18 位）", en:"Chinese ID number", sev:"high",
   re:/(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)/g,
   why:"高敏感个人信息，泄露后可用于实名冒用。绝不要出现在任何公开文本里。",
   whyEn:"Highly sensitive. Leaked, it enables identity fraud. Never belongs in public text."},
  {id:"bankcard", name:"疑似银行卡号", en:"Possible card / account number", sev:"high",
   re:/(?<!\d)(?:\d[ -]?){15,19}(?!\d)/g,
   why:"16–19 位连续数字，可能是银行卡号。请确认后删除。",
   whyEn:"A run of 16–19 digits, likely a card or account number. Confirm and remove.",
   guard:m=>{const d=m.replace(/[ -]/g,"");return d.length>=16&&d.length<=19&&!isPhoneLike(d)&&!isDateLike(d)&&!isIdCardLike(d)}},
  {id:"apikey", name:"疑似密钥 / Token", en:"API key or token", sev:"high",
   re:/\b(?:sk-|ghp_|gho_|ghs_|github_pat_|xox[baprs]-|AKIA|AIza|eyJhbGciOi)[A-Za-z0-9_\-]{8,}/g,
   why:"看到这种前缀基本就是真的凭证。立刻去对应平台吊销并重新生成，而不是只从文本里删掉。",
   whyEn:"This prefix pattern is almost always a live credential. Revoke and rotate it at the provider — deleting it from the text is not enough."},
  {id:"ipv4", name:"内网/公网 IP", en:"IP address", sev:"mid",
   re:/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g,
   why:"暴露你的网络拓扑或服务器位置；工单里贴 IP 还常附带主机名与路径。",
   whyEn:"Reveals your network layout or server location; tickets with an IP usually carry hostnames and paths too."},
  {id:"wechat_id", name:"疑似微信号", en:"WeChat ID", sev:"mid",
   re:/(?:微信|wechat|wx|vx)\s*[:：]?\s*([a-zA-Z][a-zA-Z0-9_-]{5,19})/gi,
   why:"把微信和你的其他公开身份连起来是社工的常用第一步。",
   whyEn:"Linking it to your other public identities is the usual first step in social engineering.",
   keepGroup:1},
  {id:"amount", name:"具体金额/工资数字", en:"Salary or price figure", sev:"mid",
   re:/(?:工资|薪资|月薪|年薪|报价|预算|成交|收入)\D{0,4}[\d,.，]+\s*(?:元|块|万|k|K|w|W|美元|USD|\$)|(?:salary|my rate|quote|budget|sold for)\D{0,6}\$?[\d,.]+\s*(?:k|K|usd|USD)?/g,
   why:"薪资与报价一旦公开，会影响后续议价，也可能违反你与对方的保密约定。",
   whyEn:"Once a salary or quote is public it weakens your next negotiation, and it may breach a confidentiality term."},
  {id:"company_internal", name:"内部/未公开措辞", en:"Internal-only wording", sev:"mid",
   re:/(?:内部资料|内部文件|内部系统|内网地址|未公开|不要外传|保密|仅限内部|絶対不要|confidential|internal only|do not share|not public yet)/gi,
   why:"这些词本身说明文本来源于内部环境，部分公司的保密条款明确禁止外传。",
   whyEn:"These words date the text to an internal context, and many employment terms ban sharing it."},
  {id:"file_path", name:"本机完整路径 / 用户名", en:"Local path or username", sev:"mid",
   re:/(?:[A-Za-z]:\\Users\\[^\\\s]+|\/home\/[^\/\s]+|\/Users\/[^\/\s]+)/g,
   why:"路径里的用户名就是你本机账户名，很多截图事故都从这里开始。",
   whyEn:"The path contains your machine account name — the usual start of screenshot incidents."},
  {id:"token_like", name:"长随机字符串", en:"Long random string", sev:"mid",
   re:/\b(?=[A-Za-z0-9_\-]{24,}\b)(?=.*[A-Z])(?=.*[a-z])(?=.*\d)[A-Za-z0-9_\-]{24,}\b/g,
   why:"看起来像哈希/会话/许可证。粘贴前请确认它不是有效凭证。",
   whyEn:"Looks like a hash, session key or licence. Confirm it is not a live credential before pasting."},
  {id:"real_name", name:"中文姓名（疑似）", en:"Real name in plain text", sev:"low",
   re:/(?:我是|我叫|——|--)\s*([\u4e00-\u9fa5]{2,4})(?:[，,。.\s]|$)|(?:my name is|i am|i'm)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)/gi,
   why:"「我是张三」这种自述在公开贴里很常见，但一旦与公司/职位绑定就等于署名。",
   whyEn:"Self-introduction is normal, but paired with a company or role it becomes a signature.",
   // 自述本身不算问题：只有当"同一段文本里还有单位/职位线索"时才值得提醒
   requiresContext:/(?:公司|同事|老板|领导|经理|总监|部门|工号|在职|离职|招聘|面试|所在|团队|职位|岗位|工位|邮箱|公司名|合同|入职|上班)/},
  {id:"ai_phrase", name:"AI / 套话痕迹", en:"AI-writing tell", sev:"low",
   re:/(?:作为一个|综上所述|首先[，,].{0,20}其次|值得注意的是|总而言之|让我们|探索|赋能|闭环|抓手|底层逻辑)|\b(?:as an AI|delve into|it'?s worth noting|in conclusion|in today'?s fast-paced|leverage|synerg|seamless)\b/gi,
   why:"这些措辞会让读者（和平台）第一时间判定为模板或机器生成，降低可信度。",
   whyEn:"These phrasings make readers (and platforms) read the text as template or machine output, which costs credibility."},
  {id:"redundant_punct", name:"过度标点", en:"Over-punctuation", sev:"low",
   re:/[!！]{2,}|[?？]{2,}|……{2,}|\.{4,}/g,
   why:"多个感叹号是机器与营销文案的共同特征。"}
];

export const SEV_WEIGHT = {high:34, mid:12, low:4};
export const SEV_ORDER  = {high:0, mid:1, low:2};

export function isPhoneLike(d){ return /^1[3-9]\d{9}$/.test(d); }
export function isDateLike(d){ return /^(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])/.test(d); }
// 18 位身份证：6 位地区 + 生日 + 顺序码 + 校验位。避免把身份证重复报成银行卡。
export function isIdCardLike(d){ return /^[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]$/.test(d); }

export function mask(s){
  if (s.length <= 6) return s;
  return s.slice(0,3) + "…" + s.slice(-2);
}

export function scan(text){
  const found = [];
  for (const r of RULES){
    if (!r.re) continue;
    // requiresContext: 只有当整段文本里还有上下文线索时才报，避免把"我是老王"当成泄露
    if (r.requiresContext && !new RegExp(r.requiresContext.source, r.requiresContext.flags).test(text)) continue;
    const hits = [];
    const re = new RegExp(r.re.source, r.re.flags.includes("g") ? r.re.flags : r.re.flags + "g");
    let m, guardCount = 0;
    while ((m = re.exec(text)) !== null && guardCount++ < 500){
      if (r.guard && !r.guard(m[0], m)) continue;
      // keepGroup: 只高亮/脱敏捕获组（例如微信号只标记 ID 本身，不标记"微信:"这两个字）
      if (r.keepGroup){
        const g = m[r.keepGroup];
        if (g === undefined || g === "") continue;
        const idx = m.index + m[0].indexOf(g);
        if (idx >= 0) hits.push({value:g, index:idx});
      } else {
        hits.push({value:m[0], index:m.index});
      }
      if (m.index === re.lastIndex) re.lastIndex++;   // 防零宽匹配死循环
    }
    if (hits.length) found.push({rule:r, hits});
  }
  // emoji 密度（不是正则计数）
  const emoji = text.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) || [];
  const chars = [...text.replace(/\s/g, "")].length;
  if (chars >= 50 && emoji.length >= 3 && (emoji.length / chars) > 3/200){
    found.push({rule:{id:"emoji_density", name:"高密度 emoji", en:"High emoji density", sev:"low",
      why:"emoji 密度 > 每 200 字 3 个时，读者更容易判定为营销内容。",
      whyEn:"Above three emoji per 200 characters, readers read the text as marketing."},
      hits:[{value:`${emoji.length} 个 emoji / ${chars} 字`, index:0}]});
  }
  found.sort((a,b)=>SEV_ORDER[a.rule.sev]-SEV_ORDER[b.rule.sev]);
  let score = 0;
  for (const f of found) score += SEV_WEIGHT[f.rule.sev] * Math.min(3, f.hits.length) / (f.rule.sev === "low" ? 2 : 1);
  return {found, score:Math.min(100, Math.round(score)), chars};
}

export function redacted(text, found, label){
  const tag = label === "en" ? (id => `[removed:${id}]`) : (id => `[已移除:${id}]`);
  const spans = [];
  for (const f of found){
    for (const h of f.hits){
      if (f.rule.id === "emoji_density") continue;
      spans.push({start:h.index, end:h.index + h.value.length, id:f.rule.id});
    }
  }
  spans.sort((a,b)=>b.start-a.start);
  let out = text, last = Infinity;
  for (const s of spans){
    if (s.end > last) continue;   // 重叠区间跳过
    out = out.slice(0,s.start) + tag(s.id) + out.slice(s.end);
    last = s.start;
  }
  return out;
}