# Media

Brand assets for Kestrel videos. Not deployed with the site (see `.vercelignore`).

## Music: `kestrel-dark.m4a`

The house track for Kestrel videos. Original, made from scratch in `music.py` (no samples), so it is
free of third-party rights and covered by this repo's MIT license.

- 39.5 s, 120 BPM, D minor (Dm, Bb, Gm, A), mastered to about -14 LUFS
- Sections: riser 0 to 4 s, drop and groove 4 to 30.5 s, breakdown 30.5 to 35 s, final hit at 35 s, fade out
- Tom fills land half a second before each cut at 9, 14, 20.5, 25.5 and 30.5 s

To make a new length or move the cuts, edit `DUR` and `CUTS` at the top of `music.py`, then:

```
python3 media/music.py dark   # writes /tmp/vid/music_dark.wav
```

`music.py` also has the `cinematic` and `lofi` versions that were tried for the first promo.

## Video kit: `video-kit/`

How the first promo (40 s, 1920x1080, 30 fps) was made:

- `capture.py` films the real dashboard with live data from `/api/scan`
- `stage.html` holds the animated scenes; every frame is drawn from a time value, so renders are exact
- `render.py preview 0:2.5 3:1.0` draws stills to check; `render.py full` writes one mp4 per scene

- `explainer-stage.html` holds the scenes of "How Kestrel works" (49.5 s). Its music was made with
  `KESTREL_DUR=49.5 KESTREL_CUTS=4,11,18,24.5,32,39,45 python3 media/music.py dark`

- `launch-stage.html` is the $KESTREL launch teaser (27.5 s), music:
  `KESTREL_DUR=27.5 KESTREL_CUTS=3.5,7.5,12.5,18,23 python3 media/music.py dark`

Join the scenes with ffmpeg's concat demuxer and `-c copy`, then add the music with `-c:v copy`.

- `live-stage.html` is the "$KESTREL is live on Pons" video (25.5 s), music:
  `KESTREL_DUR=25.5 KESTREL_CUTS=3,7,11.5,16.5,21 python3 media/music.py dark`

- `burn-stage.html` is the 11,701,141 $KESTREL burn video (21 s), music:
  `KESTREL_DUR=21 KESTREL_CUTS=3,8,12.5,16.5 python3 media/music.py dark`

- `update-stage.html` is the 8 Dec 2026 update video (25.5 s), music:
  `KESTREL_DUR=25.5 KESTREL_CUTS=3,7.5,12,17,21.5 python3 media/music.py dark`

- `update2-stage.html` is the 9 Dec 2026 update video (22 s), music:
  `KESTREL_DUR=22 KESTREL_CUTS=3,8.5,13.5,18 python3 media/music.py dark`

- `trade1-stage.html` is the first live trade video ($QUBT, 21.5 s), music:
  `KESTREL_DUR=22 KESTREL_CUTS=3,8,13,17.5 python3 media/music.py dark`

- `holders-stage.html` is the holder features video (26.5 s), music:
  `KESTREL_DUR=26.5 KESTREL_CUTS=3,8,13,17.5,22.5 python3 media/music.py dark`

- `roundtrip-stage.html` is the first round trip video ($QUBT, -0.04 USDG, 27 s), music:
  `KESTREL_DUR=27 KESTREL_CUTS=3,8,13,18,23 python3 media/music.py dark`

- `update3-stage.html` is the 9 Dec update video: trades, status, security, paper experiment (26.5 s), music:
  `KESTREL_DUR=26.5 KESTREL_CUTS=3,8,13,18,22.5 python3 media/music.py dark`

- `guards-stage.html` is "How the guards work" with real examples (29.5 s), music:
  `KESTREL_DUR=29.5 KESTREL_CUTS=3,7.5,12,16.5,21,25.5 python3 media/music.py dark`

- `lab-stage.html` is the early access and Agent Lab video (26.5 s), music:
  `KESTREL_DUR=26.5 KESTREL_CUTS=3,8,13,18,22.5 python3 media/music.py dark`

- `hey-stage.html` is the HEY Research verified builder video (21.5 s), music:
  `KESTREL_DUR=21.5 KESTREL_CUTS=3,8,13,17.5 python3 media/music.py dark`
