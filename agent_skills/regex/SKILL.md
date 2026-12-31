---
name: regex
description: Regular expressions for validation and search (15 recipes). Use whenever the user needs a pattern to check or find text such as email, phone, date or URL.
---

# regex

## When to use
Use whenever the user needs a pattern to check or find text such as email, phone, date or URL.

## Workflow
1. Find the recipe: `python scripts/find.py <words>`, or read `references/skills.txt`.
2. Adapt names to the user's case and explain what will change.

## Rules
- A pattern checks the shape only: a matching date or email may still not exist.
- Test with both a matching and a non-matching input.

## Quality
Entries were each verified against a matching and a non-matching sample (Python re).
