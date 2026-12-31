---
name: sql
description: SQLite queries for tables, select, join, group, upsert, window functions (25 recipes). Use whenever the user asks for SQL, SQLite or Room query help.
---

# sql

## When to use
Use whenever the user asks for SQL, SQLite or Room query help.

## Workflow
1. Find the recipe: `python scripts/find.py <words>`, or read `references/skills.txt`.
2. Adapt names to the user's case and explain what will change.

## Rules
- Always pass user values as parameters (`?`), never by joining strings.
- Back up data before `UPDATE` or `DELETE`, and never omit `WHERE` by accident.

## Quality
Entries were verified with SQLite.
