# MediaGrab

A small Windows tool for turning links into files: paste a YouTube, Instagram, Facebook or TikTok link, *choose MP4, MP3, WAV or another format*, and get the file in your Downloads folder.

<p>
  <img src="docs/screenshot-format.png" width="410" alt="Choosing the output format">
  <img src="docs/screenshot-download.png" width="410" alt="Download finished">
</p>

## Features

- **Paste and go** – double-click, paste a link, pick a format, press Enter
- **Works almost everywhere** – YouTube videos and Shorts, Instagram Reels, Facebook, TikTok, X, Twitch clips, SoundCloud and [1000+ other sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md)
- **Video formats** – MP4, MKV, WEBM, MOV in Best / 1080p / 720p / 480p / 360p
- **Audio formats** – MP3, M4A, WAV, FLAC, OPUS, OGG
- **Plays everywhere** – MP4 prefers H.264, so files open in any player
- **Cover art included** – MP3 / M4A / FLAC get thumbnail and title embedded
- **Several links at once** – separate them with spaces
- **Playlist-aware** – asks before downloading a whole playlist
- **Login-only content** – Instagram / Facebook downloads can retry with your browser's login
- **Remembers your folder** – default `Downloads\MediaGrab`
- **Stays working** – updates yt-dlp automatically once a week

Quality is matched on the short side of the video, so vertical Reels and Shorts are picked correctly.

## Install

1. Download or clone this repository
2. Double-click **`MediaGrab.bat`**
3. On the first start, [yt-dlp](https://github.com/yt-dlp/yt-dlp) and [ffmpeg](https://ffmpeg.org) are downloaded into `bin\` (once)

No installation, no admin rights, no Python.

## Troubleshooting

| Problem | Fix |
|---|---|
| Instagram / Facebook download fails | Choose *Retry with browser login* → **Firefox** works best (close the browser first) |
| Tools can't be downloaded (proxy / firewall) | Put `yt-dlp.exe` and `ffmpeg.exe` manually into `bin\` |
| A site suddenly stops working | Delete `bin\yt-dlp.exe` to force a fresh download |

## Tech

Plain PowerShell 5.1+, no dependencies to install. Built on top of yt-dlp (finds and downloads the media) and ffmpeg (converts and merges).

| File | Purpose |
|---|---|
| `MediaGrab.bat` | Launcher, double-click to start |
| `MediaGrab.ps1` | Menus, tool setup, builds the yt-dlp command |
| `bin\` | yt-dlp.exe + ffmpeg.exe (created on first run, not in the repo) |
| `settings.json` | Last used output folder (created on first run) |

Only download content you have the rights to.
