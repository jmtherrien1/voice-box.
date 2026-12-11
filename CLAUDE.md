# Voice Box

Jason's live voice changer for his stream (like Voicemod). A static website on Cloudflare
(Worker `voice-box`, static assets only, no server code). Separate from his other projects.
Everything runs in Chrome on his streaming PC: no OpenAI, no keys, no cost.

How it flows: real mic -> effects (Web Audio) -> "Send voice to" output, normally **CABLE Input**
(VB-Cable, already installed). OBS, Fortnite and Discord use **CABLE Output** as the mic.
"Normal" passes his plain voice through, so everything can stay on CABLE Output.

| File | What it does |
| --- | --- |
| `public/index.html`, `style.css` | The page: voice buttons, tweak sliders, levels, setup, hook-up help |
| `public/app.js` | Audio chain (pitch, ring mod robot, drive, filters, comb, echo, reverb, compressor), `VOICES` presets, number-key hotkeys (0-9, -), M to mute, device pickers (hides CABLE from the mic list so it can't loop), settings in localStorage `voicebox` |
| `public/shifter.js` | AudioWorklet pitch shifter (two crossfaded delay taps, vibrato for shaky/alien voices) |
| `tests/check.js` | `npm test`: runs the shifter in Node and checks pitch really moves; page ids exist |

Hotkeys only work while the tab is in front (browser limit).

Rules
- Work on a branch and open a pull request. Jason merges. Merging to main deploys (Workers Builds).
- Never send audio anywhere. No servers, no AI services unless Jason asks.
- Run `npm test` before every PR.
- Messages to Jason: plain words, one action per step, no em dashes.
