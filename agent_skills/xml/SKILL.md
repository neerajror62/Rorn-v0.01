---
name: xml
description: Android XML for layouts, views, resources, drawables, animations and AndroidManifest (42 recipes), plus validation. Use whenever the user mentions XML, a layout, strings or colors files, a drawable or the manifest, or pastes an XML error.
---

# Android XML

## When to use
Writing or fixing Android XML. For Jetpack Compose UI, use the android-development skill.

## Workflow
1. Find the recipe name in `references/index.md`, then read only that entry from `references/skills.txt` (`⏎` marks a new line).
2. Start a new file from `assets/` when one matches.
3. Replace sample names (`@string/...`, `@color/...`) and add the resources they point to.
4. Run `python scripts/validate.py <path>`.
5. For an error message, look it up in `references/errors.md`.

## Rules
Follow `references/best-practices.md`.

## Limits
The validator checks that XML is well formed. It does not check Android attribute names or missing resources; only a Gradle build does.

## Files
- `references/`: index, recipes, best practices, errors (basics.md is the short starter example)
- `scripts/validate.py`, `scripts/find.py`
- `assets/`: starter layout, strings, colors, theme, manifest and drawable
