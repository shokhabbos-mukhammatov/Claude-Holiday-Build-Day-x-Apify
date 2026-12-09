---
version: 1
name: Supper Court
description: >-
  A cozy holiday courtroom on a phone. Parchment ground, walnut bench, brass details, and four counsel
  each with one accent colour. A serif speaks for the court (wordmark, ruling); a friendly sans carries the
  debate. Warm, a little theatrical, never a dashboard.

colors:
  parchment: "#F4EDE1"     # page ground
  paper: "#FBF7F0"         # cards
  walnut: "#3B2618"        # bench panel, primary button
  walnut-soft: "#5A3A26"
  ink: "#2A211B"           # text
  muted: "#6E5E50"         # secondary text (AA on parchment)
  hairline: "#E2D6C3"
  brass: "#B08A3E"         # rules, focus ring on dark
  tony: "#B8402B"          # tomato: counsel for eating out
  nonna: "#3F6B2E"         # basil: counsel for cooking in
  penny: "#8A6614"         # brass, darkened for text contrast
  mo: "#2F5D8A"            # transit blue: the witness
  clerk: "#2A211B"

typography:
  display: { fontFamily: "Fraunces, Georgia, serif", weights: [600, 700], use: "wordmark, ruling, section titles" }
  body: { fontFamily: "Figtree, system-ui, sans-serif", weights: [400, 500, 600], use: "everything else" }
  scale: { ruling: 28px/1.2, title: 22px/1.25, name: 15px/1.3, body: 16px/1.5, small: 13px/1.4 }

radius: { card: 14px, chip: 999px, button: 12px }
space: [4, 8, 12, 16, 24, 32, 48]
motion:
  ease: "cubic-bezier(.2,.8,.2,1)"
  enter: "cubic-bezier(.22,1,.36,1)"
  hover: 150ms in, 120ms out; press 90ms
---

## Overview

Supper Court is a gift. One person opens it, and a small court argues about their dinner. The look is a courtroom
in December, with warm wood and paper. Each character owns one colour. That colour marks the character's turns in
the feed, pins on the map and side of the verdict.

## Colors

- The page ground is parchment. Cards are paper. The Judge's bench, which holds the inputs, is walnut, and so is
  the primary button. Each surface has one flat colour and no gradient.
- A character's accent tints the turn card's background and border, fills the avatar disc and colours the map pin.
  Text stays ink.
- The palette has no violet or lavender.
- Browser surfaces use the palette too. Text selection is brass, the text caret is brass, scrollbars are parchment
  and tan, and numbers use tabular figures.

## Typography

Fraunces speaks for the court. It sets the wordmark, the Clerk's ruling and the gift tag. Figtree sets the debate.
There is one heading scale. Body text is at least 16px on a phone, and headings wrap balanced.

## Layout

- On a phone the page is one column, in this order: bench, map, debate, verdict.
- At 960px and wider the page has two columns. The bench and map stay in the left column, and the debate and verdict
  fill the right.
- Every block shares the same left and right edges. Content is at most 1120px wide.
- Tap targets are at least 44px tall.
- No label sits above a heading. The heading carries its own weight.
- No card has a coloured bar down one side.

## Components

- The gift tag shows a wrapped box with a brass ribbon, "For {name}", "from {from}", the note and one button, "Open
  your gift". The ribbon lifts and the lid slides once. The tag does not return in the same tab.
- The bench has the mood field, three toggle chips for Walk, Muni/BART and Rideshare, a "How far will you go" slider
  with Couch and Adventure at its ends, and the primary button "Call the court to order". The inputs are disabled
  while a debate runs.
- A turn card shows an avatar disc with initials, the name, the role in small muted text and the streaming text. A
  caret blinks only while that turn streams.
- A grey Clerk card stands in while the court gathers evidence and while it writes the ruling.
- The objection bar is fixed to the bottom of the screen during a debate. It holds a field and a tomato "Object"
  button.
- The verdict card starts with the gavel beside the ruling, set in Fraunces. Below it come the side as a pill in that
  character's colour, the place, the dish, the list, a row of trip facts, "Open in Google Maps" as the primary action
  and "Hear another case" as the secondary.
- Buttons share one shape. The primary is walnut, and the secondary is outlined. On hover a button rises 1px. On
  press it sinks 1px and scales to .985. Focus shows a 2px brass ring with a 2px offset.

## Motion

Three things move on their own: the gift unwrapping, text streaming in, and the gavel tap with a short confetti
burst on the verdict. Nothing fades in on scroll. Under `prefers-reduced-motion` all motion stops and all content
stays visible.

## Copy

Copy follows the unslop rules. Buttons are a verb and an object. Travel reads the way a person says it, for example
"a 12-minute walk". The interface has no em dashes. A small label marks demo mode.

## Known gaps

- Fonts load from Google Fonts. Offline, the page falls back to Georgia and the system sans.
- Map tiles come from OpenStreetMap's public server. That suits one gift but not heavy traffic.
- If the map library fails to load, the map card hides and the debate still works.
