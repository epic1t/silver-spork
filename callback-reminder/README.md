# Callback Reminder for Jira

A Brave / Chrome extension for service desk work: when you promise someone *"I'll call you back at 14:00"*, schedule it in two seconds and get an alarm you can't miss.

<p>
  <img src="docs/screenshot-light.png" width="330" alt="Light mode">
  <img src="docs/screenshot-dark.png" width="330" alt="Dark mode">
</p>

## Features

- **One shortcut** – open a Jira ticket, press `Alt+Shift+R`, type `14` and hit Enter
- **Auto-fills ticket details** – key, summary, reporter, request participants, organisation and phone (if a phone field exists) (read via the Jira REST API using your existing session; works with Jira Cloud and Data Center)
- **To-do list with live countdown** – TO DO / OVERDUE / DONE states, colour-coded
- **Corner alert** – compact card top right with ticket, reporter, organisation and phone number (one-click copy), alarm sound, snooze 5/15 min
- **Heads-up** 5 minutes before (optional)
- **Toolbar badge** shows time until the next call
- **Sound switcher** – built-in sounds or upload your own (MP3/WAV/OGG/M4A)
- **Never lose an entry** – what you type is kept when the popup closes; the pop-out button opens it as a window that stays open and follows the Jira ticket you switch to
- **Automatic backup** – every change is saved to `Downloads\CallbackReminder\callbacks-backup.json`; one-click restore in the settings
- **Call log** – every completed call with reporter, organisation and phone; CSV export for Excel
- **Light / dark mode**

Flexible time input: `14`, `14:30`, `1430`, `930`, `+15`, `+1h`. The +15 / +30 / +1h buttons add up, and the **Calendar** button picks another day. Without a picked day, times already past today roll over to tomorrow.

## Install

1. Download or clone this repository
2. Open `brave://extensions` (or `chrome://extensions`)
3. Enable **Developer mode** → **Load unpacked** → select the folder
4. Recommended: enable *Continue running background apps when Brave is closed* in `brave://settings/system`

## Tech

Manifest V3, no dependencies, no build step. Plain HTML/CSS/JS.
Data stays local in `chrome.storage.local`, mirrored to a backup file in your Downloads folder.

| File | Purpose |
|---|---|
| `background.js` | Alarms, notifications, alert window, sound control |
| `popup.*` | Main UI, Jira lookup, list |
| `alert.*` | Corner alert card |
| `options.*` | Sound settings |
| `offscreen.*` | Audio playback |
| `sounds.js` | Built-in sound list (`/sounds`) |
