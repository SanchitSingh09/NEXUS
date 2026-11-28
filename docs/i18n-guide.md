# Contributor Guide: Internationalisation (i18n) — NEXUS Match

1. **Adding UI Strings:** Add the English source key to `src/lib/i18n/catalogues/en.json` using ICU `{placeholder}` syntax (never string concatenation). Add translations to `hi.json`, `pa.json`, and `pseudo.json`.
2. **CI Check:** Run `python3 scripts/check_i18n.py` to verify zero missing keys and exact placeholder parity.
3. **Adding a Language:** Add the entry to `ai-service/config/languages.yaml` with `support_tier: "experimental"`, add its font stack, create its catalogue, run `python3 -m eval.run_multilingual --split test`, and obtain native-speaker sign-off before promoting to `supported`.
