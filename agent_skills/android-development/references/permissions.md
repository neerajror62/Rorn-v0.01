keywords: permission camera location manifest runtime
Permissions: manifest mein declare karein; camera, location jaisi permissions runtime par maangein.
Docs: https://developer.android.com/guide/topics/permissions/overview
---
User mana kare to app crash na ho, feature band rakhein.

```
val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> granted = ok }
Button(onClick = { ask.launch(Manifest.permission.CAMERA) }) { Text("Camera allow") }
```
