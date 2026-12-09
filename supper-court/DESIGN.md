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

Supper Court is a gift: one person opens it, and a small court argues about their dinner. The look is a
courtroom in December, warm wood and paper, not a legal-tech product. Every counsel owns one colour, and that
colour marks their turn in the feed, their pins on the map and their side of the verdict.

## Colors

- **Ground:** parchment for the page, paper for cards, walnut for the Judge's bench (the input panel) and the
  primary button. No gradients; one flat ground per surface.
- **Counsel accents** only mark speakers: a 3px rule on the left of a turn, the avatar disc, the map pin. Text
  stays ink.
- **No violet or lavender** anywhere.

## Typography

Fraunces is the voice of the court: the wordmark, the Clerk's ruling and the gift tag. Figtree carries the debate.
One heading scale. Body text 16px minimum on a phone.

## Layout

- Phone first, one column: bench → map → debate → verdict. At 960px and up, two columns: the bench and map on the
  left (sticky), the debate and verdict on the right.
- Equal left and right edges on every block; content max width 1120px.
- Tap targets at least 44px tall.

## Components

- **Gift tag (intro):** a wrapped box with a brass ribbon, "For {name}, from {from}", the note, one button
  "Open your gift". Unwraps once (ribbon lifts, lid slides), then never shows again in the session.
- **Bench:** mood field, three mode chips (Walk, Muni/BART, Rideshare) as toggles with pressed state, a range
  slider "How far will you go" with couch and adventure ends, the primary button "Call the court to order".
- **Turn card:** avatar disc (initials on accent), name, role in muted small text, streaming text. A blinking
  caret only while that turn streams.
- **Objection bar:** sticky at the bottom during a debate: a field and an "Object" button in tomato.
- **Verdict card:** a gavel tap on entry, the ruling in Fraunces, the side as a pill in that counsel's colour,
  the place, dish and list, a trip row (mode, minutes, leave by, cost), "Open in Google Maps" as the primary
  action and "Hear another case" as the secondary.
- **Buttons:** one shape. Primary walnut on paper text; secondary outlined. Hover steps 1px up and darkens;
  press sinks 1px and scales .985. Focus: 2px brass ring, 2px offset.

## Motion

Only three moments move on their own: the gift unwrapping, text streaming in, and the gavel with a short confetti
burst on the verdict. Nothing fades in on scroll. Under `prefers-reduced-motion` all of them rest and nothing stays
hidden.

## Copy

Plain and specific. Buttons are a verb and an object. Travel reads like a person talks: "a 12-minute walk". No em
dashes in the interface. Demo mode says so in one small pill.

## Known gaps

- Fonts load from Google Fonts; offline it falls back to Georgia and the system sans.
- Map tiles are OpenStreetMap's public tiles: fine for one gift, not for heavy traffic.
