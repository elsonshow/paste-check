# Paste Check

See what your text gives away before you paste it.

**Live:** https://elsonshow.github.io/paste-check/

Emails, phone numbers, ID and card numbers, API key prefixes, internal hostnames,
local paths with your username, salary figures — plus a few phrasings that make
readers assume a bot wrote it. Every finding explains why it matters.

## The one claim that matters

"Runs locally" is a claim you cannot verify from the outside. So there is
**zero network code in the page** — no `fetch`, no `XMLHttpRequest`, no
`WebSocket`, no `sendBeacon`. The test suite greps for those APIs and fails if
anyone adds one, and it also drives the whole tool in a real headless Chrome.

## Use it

Open https://elsonshow.github.io/paste-check/ — no install, no signup, works offline once loaded.
Or open `index.html` locally; it is a single self-contained file.

## Rules

14 rule families. The ruleset is a plain array in `engine.mjs`: readable,
extendable, auditable. Nothing is hidden.

### What it does not do

The tool publishes its own blind spots. Generated from the ruleset, not hand-written:

**https://elsonshow.github.io/paste-check/limits.json**

## Found a gap? That changes the rules

The most valuable contribution is **a piece of text the rules get wrong** — either
something that should have been flagged and wasn't, or something harmless that got
flagged.

Open an issue with the [rule-gap template](.github/ISSUE_TEMPLATE/rule-gap.md).
**Redact the sensitive part first** — the shape is what matters, not the value.

If you want to send it as a snippet instead:

```bash
# create corpus/leaks/my-case.txt with a shape like this:
#   token is ghp_ABCdef123..., running on /Users/me/projects/x
# then:
node find-gaps.mjs
```

The reporter tells you which expectations are unmet, and writes
`corpus/gaps.json`. It deliberately does **not** edit the rules —
auto-generating regex creates worse false positives. A human (or a later session)
decides.

## Verify

```bash
node build.mjs --check    # the inlined engine matches engine.mjs byte for byte
node selftest.mjs         # 12 static + 28 behavioural assertions
node e2e-ui.mjs           # 18 assertions in a real Chrome, incl. zero network requests
node find-gaps.mjs        # corpus sweep: missed vs false positives
node gen-limits.mjs       # regenerate limits.json from the ruleset
```

## Known limits (short version)

Rules only catch known shapes. Zero hits does not mean safe. No semantic
judgement, no image scanning, no ID checksum validation.

## License

MIT