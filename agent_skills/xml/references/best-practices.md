# Android XML best practices

- Put user-facing text in `res/values/strings.xml`; hard-coded text cannot be translated.
- Use `dp` for sizes and `sp` for text so system font scaling works.
- Give informative images a `contentDescription`; use `@null` for decorative ones.
- Keep touch targets at least 48dp.
- Avoid deeply nested layouts; prefer one ConstraintLayout.
- Set `android:exported` explicitly on components with an intent filter (required from Android 12).
- Keep cleartext traffic disabled.
