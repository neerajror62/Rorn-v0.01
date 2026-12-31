# Common XML errors

| Message | Cause | Fix |
|---|---|---|
| unbound prefix | `android:` or `app:` used without its `xmlns` | Declare the namespace on the root element |
| mismatched tag | Closing tag differs from the opening one | Match the names and nesting |
| not well-formed | Raw `&` or `<` in text | Write `&amp;` or `&lt;` |
| duplicate attribute | Same attribute written twice | Remove one |
| AAPT: resource not found | Referenced string, color or drawable is missing | Add the resource or fix its name |
