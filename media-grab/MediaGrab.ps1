<#
  MediaGrab
  Paste a link (YouTube, Shorts, Instagram Reels, Facebook, TikTok, X, ...),
  choose a format, get the file.

  yt-dlp  = finds and downloads the media from the link
  ffmpeg  = converts / merges it into the format you picked
  Both are downloaded into .\bin on first run. No admin rights needed.
#>

$ErrorActionPreference = 'Stop'
$ProgressPreference    = 'SilentlyContinue'   # Invoke-WebRequest is very slow with the progress bar in PS 5.1
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
try { [System.Net.WebRequest]::DefaultWebProxy.Credentials = [System.Net.CredentialCache]::DefaultNetworkCredentials } catch {}

$Root     = $PSScriptRoot
$Bin      = Join-Path $Root 'bin'
$YtDlp    = Join-Path $Bin 'yt-dlp.exe'
$FFmpeg   = Join-Path $Bin 'ffmpeg.exe'
$Settings = Join-Path $Root 'settings.json'

$YtDlpUrl  = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
$FFmpegUrl = 'https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip'

$Formats = @(
    @{ Key = 'mp4';  Kind = 'video'; Header = 'VIDEO'; Label = 'MP4    plays everywhere (recommended)' }
    @{ Key = 'mkv';  Kind = 'video'; Label = 'MKV    best quality, any codec' }
    @{ Key = 'webm'; Kind = 'video'; Label = 'WEBM   web format' }
    @{ Key = 'mov';  Kind = 'video'; Label = 'MOV    Apple / video editing' }
    @{ Key = 'mp3';  Kind = 'audio'; Header = 'AUDIO'; Label = 'MP3    plays everywhere (recommended)' }
    @{ Key = 'm4a';  Kind = 'audio'; Label = 'M4A    AAC, smaller than MP3' }
    @{ Key = 'wav';  Kind = 'audio'; Label = 'WAV    uncompressed, big files' }
    @{ Key = 'flac'; Kind = 'audio'; Label = 'FLAC   lossless' }
    @{ Key = 'opus'; Kind = 'audio'; Label = 'OPUS   very small, good quality' }
    @{ Key = 'ogg';  Kind = 'audio'; Label = 'OGG    Vorbis' }
)

$Qualities = @(
    @{ Key = 'best'; Label = 'Best available' }
    @{ Key = '1080'; Label = '1080p  Full HD' }
    @{ Key = '720';  Label = '720p   HD' }
    @{ Key = '480';  Label = '480p' }
    @{ Key = '360';  Label = '360p   smallest' }
)

$Browsers = @(
    @{ Key = 'firefox'; Label = 'Firefox   (most reliable)' }
    @{ Key = 'edge';    Label = 'Edge' }
    @{ Key = 'chrome';  Label = 'Chrome' }
    @{ Key = 'brave';   Label = 'Brave' }
    @{ Key = 'skip';    Label = 'Skip' }
)

# ---------------------------------------------------------------- helpers

function Write-Title([string]$Text) {
    Write-Host ''
    Write-Host "  $Text" -ForegroundColor Cyan
}

function Write-Info([string]$Text)  { Write-Host "  $Text" -ForegroundColor DarkGray }
function Write-Warn([string]$Text)  { Write-Host "  $Text" -ForegroundColor Yellow }
function Write-Good([string]$Text)  { Write-Host "  $Text" -ForegroundColor Green }

function Read-Menu([string]$Title, [array]$Items, [int]$Default = 1) {
    Write-Title $Title
    for ($i = 0; $i -lt $Items.Count; $i++) {
        if ($Items[$i].Header) { Write-Host "   $($Items[$i].Header)" -ForegroundColor DarkGray }
        Write-Host ('   [{0,2}] {1}' -f ($i + 1), $Items[$i].Label)
    }
    while ($true) {
        $in = Read-Host "  Choose 1-$($Items.Count) (Enter = $Default)"
        if ([string]::IsNullOrWhiteSpace($in)) { return $Items[$Default - 1] }
        $n = 0
        if ([int]::TryParse($in, [ref]$n) -and $n -ge 1 -and $n -le $Items.Count) { return $Items[$n - 1] }
        $hit = $Items | Where-Object { $_.Key -eq $in.Trim().ToLower() } | Select-Object -First 1
        if ($hit) { return $hit }          # typing "mp3" works too
        Write-Warn 'Invalid choice.'
    }
}

function Read-YesNo([string]$Question, [bool]$Default = $true) {
    $hint = if ($Default) { 'Y/n' } else { 'y/N' }
    $in = Read-Host "  $Question ($hint)"
    if ([string]::IsNullOrWhiteSpace($in)) { return $Default }
    return $in.Trim().ToLower().StartsWith('y')
}

function Get-Settings {
    if (Test-Path $Settings) {
        try { return Get-Content $Settings -Raw | ConvertFrom-Json } catch {}
    }
    return [pscustomobject]@{ OutDir = (Join-Path $env:USERPROFILE 'Downloads\MediaGrab') }
}

function Save-Settings($Cfg) {
    $Cfg | ConvertTo-Json | Set-Content -Path $Settings -Encoding UTF8
}

# ---------------------------------------------------------------- tools

function Install-Tools {
    if (-not (Test-Path $Bin)) { New-Item -ItemType Directory -Path $Bin | Out-Null }

    if (-not (Test-Path $YtDlp)) {
        Write-Info 'First run: downloading yt-dlp ...'
        Invoke-WebRequest -Uri $YtDlpUrl -OutFile $YtDlp -UseBasicParsing
    }
    elseif ((Get-Item $YtDlp).LastWriteTime -lt (Get-Date).AddDays(-7)) {
        # Sites change often; an old yt-dlp is the #1 reason downloads break.
        Write-Info 'Checking yt-dlp for updates ...'
        & $YtDlp -U | Out-Null
        (Get-Item $YtDlp).LastWriteTime = Get-Date
    }

    if (-not (Test-Path $FFmpeg)) {
        Write-Info 'First run: downloading ffmpeg (large, only once) ...'
        $zip = Join-Path $env:TEMP 'mediagrab-ffmpeg.zip'
        $tmp = Join-Path $env:TEMP 'mediagrab-ffmpeg'
        Invoke-WebRequest -Uri $FFmpegUrl -OutFile $zip -UseBasicParsing
        if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
        Expand-Archive -Path $zip -DestinationPath $tmp -Force
        Get-ChildItem -Path $tmp -Recurse -Include 'ffmpeg.exe', 'ffprobe.exe' | Copy-Item -Destination $Bin -Force
        Remove-Item $zip, $tmp -Recurse -Force
        if (-not (Test-Path $FFmpeg)) { throw 'ffmpeg.exe not found in the downloaded archive.' }
    }
}

# ---------------------------------------------------------------- yt-dlp arguments

function Get-YtDlpArgs($Fmt, $Quality, [string]$OutDir, [bool]$Playlist, [string]$Browser) {
    $a = @('--ignore-config', '--no-mtime', '--ffmpeg-location', $Bin, '-P', $OutDir)

    if ($Playlist) {
        $a += @('--yes-playlist', '-o', '%(playlist_title).80B/%(playlist_index)03d - %(title).150B.%(ext)s')
    } else {
        $a += @('--no-playlist', '-o', '%(title).150B [%(id)s].%(ext)s')
    }

    if ($Fmt.Kind -eq 'audio') {
        $codec = if ($Fmt.Key -eq 'ogg') { 'vorbis' } else { $Fmt.Key }
        $a += @('-f', 'ba/b', '-x', '--audio-format', $codec, '--audio-quality', '0')
        if ($Fmt.Key -in @('mp3', 'm4a', 'flac')) { $a += @('--embed-thumbnail', '--embed-metadata') }
    }
    else {
        # -S = sort preference. res:720 = "best up to 720p" (short side, so vertical Reels work too)
        $sort = @()
        if ($Quality.Key -ne 'best') { $sort += "res:$($Quality.Key)" }
        switch ($Fmt.Key) {
            'mp4'  { $sort += @('vcodec:h264', 'acodec:aac'); $a += @('--merge-output-format', 'mp4') }
            'mov'  { $sort += @('vcodec:h264', 'acodec:aac'); $a += @('--merge-output-format', 'mp4', '--remux-video', 'mov') }
            'webm' { $sort += @('vcodec:vp9', 'acodec:opus'); $a += @('--recode-video', 'webm') }
            'mkv'  { $a += @('--merge-output-format', 'mkv') }
        }
        if ($sort.Count) { $a += @('-S', ($sort -join ',')) }
        $a += '--embed-metadata'
    }

    if ($Browser) { $a += @('--cookies-from-browser', $Browser) }
    return $a
}

# ---------------------------------------------------------------- main

$Host.UI.RawUI.WindowTitle = 'MediaGrab'
Clear-Host
Write-Host ''
Write-Host '  =============================================' -ForegroundColor DarkCyan
Write-Host '   MediaGrab   link  ->  MP4 / MP3 / WAV / ...' -ForegroundColor White
Write-Host '  =============================================' -ForegroundColor DarkCyan

try {
    Install-Tools
} catch {
    Write-Warn "Could not download the tools: $($_.Exception.Message)"
    Write-Info  'If a firewall/proxy blocks GitHub, put yt-dlp.exe and ffmpeg.exe manually into:'
    Write-Info  "  $Bin"
    Read-Host '  Press Enter to close'
    exit 1
}

$cfg = Get-Settings

while ($true) {
    Write-Title 'Paste link(s)   (several: separate with spaces   |   Enter = quit)'
    $in = Read-Host '  Link'
    if ([string]::IsNullOrWhiteSpace($in)) { break }

    $urls = @($in -split '\s+' | Where-Object { $_ -match '^https?://' })
    if (-not $urls.Count) { Write-Warn 'That is not a link (must start with http:// or https://).'; continue }

    $fmt     = Read-Menu 'Output format' $Formats 1
    $quality = if ($fmt.Kind -eq 'video') { Read-Menu 'Quality' $Qualities 1 } else { $null }

    $playlist = $false
    if ($urls | Where-Object { $_ -match 'list=|/playlist' }) {
        Write-Host ''
        $playlist = Read-YesNo 'This link belongs to a playlist. Download the WHOLE playlist?' $false
    }

    Write-Title "Save to: $($cfg.OutDir)"
    $dir = Read-Host '  Enter = keep, or paste another folder'
    if (-not [string]::IsNullOrWhiteSpace($dir)) {
        $cfg.OutDir = $dir.Trim().Trim('"')
        Save-Settings $cfg
    }
    if (-not (Test-Path $cfg.OutDir)) { New-Item -ItemType Directory -Path $cfg.OutDir -Force | Out-Null }

    $browser = $null
    while ($true) {
        Write-Host ''
        $ytArgs = (Get-YtDlpArgs $fmt $quality $cfg.OutDir $playlist $browser) + '--' + $urls
        & $YtDlp @ytArgs
        if ($LASTEXITCODE -eq 0) { break }

        Write-Host ''
        Write-Warn 'Download failed.'
        if ($browser) { break }
        Write-Info 'Instagram / Facebook often need you to be logged in.'
        Write-Info 'MediaGrab can use the login from your browser (close that browser first).'
        $b = Read-Menu 'Retry with browser login?' $Browsers 1
        if ($b.Key -eq 'skip') { break }
        $browser = $b.Key
    }

    if ($LASTEXITCODE -eq 0) {
        Write-Host ''
        Write-Good "Done. Saved to $($cfg.OutDir)"
        $next = Read-Host '  Enter = next link   |   O = open folder   |   Q = quit'
        if ($next -match '^[oO]') { Start-Process explorer.exe $cfg.OutDir }
        if ($next -match '^[qQ]') { break }
    }
}
