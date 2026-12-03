# Paste Check

See what your text gives away before you paste it: emails, phone numbers, ID and card numbers,
API keys, internal hostnames, local paths, salary figures, and phrasing that reads as machine-written.

**Live:** https://elsonshow.github.io/paste-check/

Everything runs locally in the browser. There is no network code in the page at all - the test suite checks that.

## Use

Open `index.html`. No install, no signup, works offline.

## Rules

14 rule families (high / medium / low risk). The ruleset lives in `engine.mjs` as a plain array -
readable, extendable, auditable.

## Known limits

1. Rules only catch known shapes; zero hits does not mean safe.
2. No semantic judgement - it does not know who the text is going to.
3. Name detection is deliberately conservative.
4. Chinese ID checksum is not validated.
5. Images are not scanned.

## Verify

```bash
node build.mjs --check   # embedded engine matches engine.mjs
node selftest.mjs        # 12 static + 28 behavioural assertions
node e2e-ui.mjs          # 18 assertions in a real Chrome, incl. zero network requests
```

## License

MIT
