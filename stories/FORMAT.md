# Story format

One story = one JSON file in `stories/`, named `NNN-short-slug.json`. Render it with:

```
bash engine/setup.sh                       # once per fresh workspace
python3 engine/render3d.py stories/NNN-slug.json --stills   # quick look (PNG frames in .work/)
python3 engine/render3d.py stories/NNN-slug.json            # full 3D render -> videos/NNN-slug.mp4 (~11 min)
```

## Fields

```json
{
  "id": "001-strict-granny",            // same as the file name without .json
  "title": "Grandma's Weird Rules",      // shown on the title card and used as YouTube title base
  "series": "blockChaos",                // small text above each scene header
  "category": "scary",                   // "scary" or "funny": the idea's tag; decides the YouTube playlist
  "part_of": "001-strict-granny",        // only for sequels: the id of the earlier part
  "hook": "Narrator line on the title card (one sentence, a question or a promise).",
  "scenes": [
    {
      "setting": "granny_room",          // see settings below
      "caption": "RULE NUMBER ONE",      // optional header text for this scene (max ~26 chars)
      "ui": "RULES BROKEN: 0/13",        // optional game-style badge top-left
      "cast": ["kid", "granny"],         // 1-4 characters, left to right
      "lines": [
        {"who": "granny", "text": "Welcome, sweetie!"},
        {"who": "kid", "text": "Wait... what time is it?", "actions": ["scared"]},
        {"who": "granny", "text": "You looked at the clock.", "actions": ["evil", "red", "shake"], "stamp": "RULE BROKEN!"},
        {"who": "narrator", "text": "Narration appears as a caption bar."}
      ]
    }
  ],
  "outro": "Narrator line on the end card (ask viewers to comment / subscribe).",
  "youtube": {"title": "...", "description": "...", "tags": ["..."]},
  "pinned_comment": "One line the owner can paste and pin under the video (tease next part / ask a question, 1-2 emoji)."
}
```

Optional per line: `"pause": 0.5` (seconds of silence before the line), `"speed": 1.1`, `"stamp": "BIG TEXT"`.

**Characters (`who` / `cast`)**: kid (the viewer, "YOU"), granny, grandpa, mom, dad, baby, sister, brother, friend,
teacher, neighbor, stranger. `narrator` can speak in any scene without being in the cast.

**Settings**: living_room, granny_room, bedroom_night, kids_room, kitchen, school, basement, outside.

**Actions** (on a line; the visual ones stay on for the rest of that scene):
- speaker only: `glow` (glowing eyes, deeper voice), `evil` (evil grin + echo voice), `glitch` (fake / glitching),
  `float`, `jump`, `grow`, `scared`
- whole scene: `red` (room turns red and warps), `dark` (lights dim), `chaos` (furniture flies, baby floats), `shake`

## Writing rules (what works on Shorts now, and keeps the channel monetizable)
- **The hook is everything.** Most viewers decide in the first 2-3 seconds. The `hook` is spoken right away, 5-12
  words, and states the premise or a threat: "In this world, ..." / "POV: ..." / "Never ... or ...".
  The title card shows `title`, so make the title a short, punchy promise (2-5 words).
- 30-50 seconds total: hook, 2-3 scenes, outro. Lines short (max ~12 words). 8-14 lines total. No slow intros.
- One clear rule or threat, raised stakes in every scene, then a twist in the last scene.
- End on a cliffhanger or a choice for the comments ("Would you open the door? Yes or no?"). If the idea says
  "Part 2", reference part 1 in the hook and ask "Part 3?" in the outro.
- Mix emotions: spooky + funny works best; an occasional sad/sweet twist makes people share.
- YouTube title: hook-style, under 70 chars, 1 emoji max. Description: 2 lines of story tease, the comment
  question, a subscribe line, then 3-6 hashtags including #shorts.
- Use each idea in `ideas.md` once; mark it `[x]` with the story id when used. Never reuse a plot.
- Family-friendly spooky/funny: no gore, no real people, no brand names, no copyrighted characters.
