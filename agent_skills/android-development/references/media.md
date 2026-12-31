keywords: video audio media exoplayer transformer editor player
Media3: ExoPlayer se playback, Transformer se trim aur export.
Docs: https://developer.android.com/media/media3
---
Screen band hote waqt player.release() zaroor karein.

```
val player = ExoPlayer.Builder(context).build()
player.setMediaItem(MediaItem.fromUri(uri))
player.prepare()
player.play()
```
