---
"@lapis-notes/lapis-plugin-terminal": patch
---

Terminal settings registration no longer rewrites each setting at startup when the host already holds the same value, so hosts stop persisting their settings file several times while loading.
