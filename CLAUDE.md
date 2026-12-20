# ChaosBlocks video factory

This repo makes short animated "block world" story videos for the YouTube channel **ChaosBlocks**
(owner: blockchaostv). Videos are 1080x1920 Shorts with voiced characters, rendered by code.

## Make one new video
1. `bash engine/setup.sh` (installs packages and the voice model; safe to re-run).
2. Open `ideas.md`, take the first unchecked idea. Write `stories/NNN-slug.json` following `stories/FORMAT.md`
   (NNN = next number after the highest existing file in `stories/`). Make it original, with a twist and a
   comment question at the end. Include the `youtube` block (title <= 100 chars, description with #shorts).
3. `python3 engine/render_story.py stories/NNN-slug.json --stills` and look at a few PNGs in `.work/NNN-slug/`
   (text readable, characters in frame). Fix the story if something looks wrong.
4. `python3 engine/render_story.py stories/NNN-slug.json` -> `videos/NNN-slug.mp4` (about 3 minutes).
5. Mark the idea `[x] (NNN-slug)` in `ideas.md`, commit story + video + ideas.md, push to `main`.
6. The public file URL is `https://raw.githubusercontent.com/blockchaostv/chaosblocks-videos/main/videos/NNN-slug.mp4`.

## Rules
- Never reuse a plot. Family-friendly spooky/funny only. No real people, brands or copyrighted characters.
- Uploads to YouTube are always **private**; the owner reviews and publishes them himself.
- Do not commit `engine/models/` or `.work/` (see .gitignore). Keep each video under 50 MB.
