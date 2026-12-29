# ChaosBlocks video factory

This repo makes short animated "block world" story videos for the YouTube channel **blockChaos**
(shown as BlockChaosTV; owner: blockchaostv). Videos are 1080x1920 Shorts with voiced characters, rendered by code.
YouTube is reached through the **Windsor.ai for Social Media** connector, account `236660`.

## Upload backlog first (one video per day)
The Windsor plan allows **1 YouTube upload per day** (resets at midnight Pacific). `uploads.json` records every
story that is on YouTube. Before making a new video, check it: if a `videos/NNN-slug.mp4` exists whose id is not in
`uploads.json`, **do not make a new video today**. Instead upload the oldest such video (steps 7-8 below, with the
title/description/tags from its story's `youtube` block), add it to `uploads.json` (id, YouTube video id, date),
commit + push, and tell the owner. A new video is made only on a day with no backlog.
After every successful upload, add the story to `uploads.json` in the same commit.

## Make one new video
1. `bash engine/setup.sh` (installs packages, the voice model and the 3D engine's npm packages; safe to re-run).

2. **Pick the story from real performance** (the "smarter stories" step):
   - Pull per-video stats with the Windsor connector: `get_data`, connector `youtube`, fields
     `["video", "video_title", "views", "engaged_views"]`, `date_preset` `last_28dT`. Match videos to stories by
     title (each story's `youtube.title`). If the pull fails or has no rows yet, skip to the default rule below.
   - Write a short summary to `stats/latest.md` (date, each video's views, scary vs funny average).
   - **Sequel rule:** if a video has at least 2x the median views of the channel's videos and at least 1,000 views,
     and no story has `"part_of"` set to its id, make a Part 2 of it now: add a new idea line at the top of the
     unchecked list in `ideas.md` (same category tag, "Part 2" in the text) and use it.
   - **Category rule:** otherwise compare the average views of `scary` and `funny` stories. Take the first unchecked
     idea of the better category, but if the last 2 stories were both that category, take the other one (variety
     keeps the channel from looking templated). With no data yet, take the first unchecked idea.
   - **Refill:** if fewer than 8 ideas are unchecked, add 6 new original ideas in the style of the best-performing
     videos (new plots, never copies), tagged [scary] or [funny].

3. Write `stories/NNN-slug.json` following `stories/FORMAT.md` (NNN = next number after the highest existing file in
   `stories/`). Set `category` to the idea's tag, `part_of` for sequels, and include the `youtube` block and
   `pinned_comment`.
4. `python3 engine/render3d.py stories/NNN-slug.json --stills` and look at a few PNGs (`still3d_*.png`) in `.work/NNN-slug/`
   (text readable, characters in frame, camera not blocked). Fix the story if something looks wrong.
5. `python3 engine/render3d.py stories/NNN-slug.json` -> `videos/NNN-slug.mp4`. The 3D render takes about 11 minutes, longer
   than one shell call allows: start it in the background (`nohup ... > .work/render.log 2>&1 &`) and check the log every
   few minutes until it prints `OK`. (The old 2D renderer `engine/render_story.py` still works as a fallback if the 3D one fails.)
6. Mark the idea `[x] (NNN-slug)` in `ideas.md`, commit story + video + ideas.md + stats, push to `main`.
7. The public file URL is `https://raw.githubusercontent.com/blockchaostv/chaosblocks-videos/main/videos/NNN-slug.mp4`.
8. After the upload, if `playlists.json` has an ID for the story's `category`, add the new video to that
   playlist with the connector action `youtube_add_video_to_playlist`. Empty ID = skip.

## Rules
- The channel name is **blockChaos** (not "ChaosBlocks"): use it for `series`, in descriptions ("Subscribe to blockChaos"),
  in tags (`blockchaos`) and in pinned comments.
- Never reuse a plot. Family-friendly spooky/funny only. No real people, brands or copyrighted characters.
- Uploads to YouTube are **public** right away (owner decision 2026-12-22). Never set publish_at.
- Do not commit `engine/models/` or `.work/` (see .gitignore). Keep each video under 50 MB.
