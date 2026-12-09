---
version: 3
name: Supper Court
description: >-
  A diner at night. Booth-green room with tufted vinyl, a cherry vinyl header with chrome trim, and bright guest
  checks on the counter. The cast stands at the counter as photo portraits; whoever has the floor lights up, talks
  in a speech bubble and points an arc at the person they are arguing with.

colors:
  room: "#123B2E"         # page ground, booth green (radial light from the top, diamond tufting)
  room-deep: "#0C2B21"
  vinyl: "#B5212A"        # header band, primary button, objection bar, counter top
  vinyl-deep: "#8E1820"   # button edge
  chrome: "#C9D1CF"       # trim, map frame, name plates
  mustard: "#E8B23A"      # ribbon, active plate, Object button, slider thumb, focus on the room
  cream: "#EEF2E6"        # text on the room
  slip: "#F4F7EE"         # check paper: bench, debate, verdict, popups, bubble
  print: "#1D4A37"        # printed ink on the check
  graphite: "#22261F"     # text on paper
  muted: "#4A5850"
  carbon: "#B8301F"       # check number and total
  tony: "#B8301F"
  nonna: "#2F6B24"
  penny: "#8A5E00"
  mo: "#1D5690"

typography:
  display: { fontFamily: "League Gothic", use: "wordmark, headings, names, plates, buttons, map tags, totals" }
  body: { fontFamily: "Libre Franklin", weights: [400, 500, 600, 700] }
  hand: { fontFamily: "Kalam", use: "what a person writes: mood, order lines, times, notes, objections" }

radius: { slip: 2px, control: 4px, bubble: 12px }
motion:
  ease: "cubic-bezier(.2,.8,.2,1)"
  out: "cubic-bezier(.16,1,.3,1)"
---

## Overview

The room is dark and the paper is bright. Everything the court writes sits on check paper; everything around it is
the diner: green booth vinyl, a cherry counter, chrome trim. Contrast: cream on room 10.9:1, cream on vinyl 6.1:1,
all text on paper is AA.

## Cast

Five Pexels stock photos (Pexels license, credited in the page footer), cropped to 256px squares in
`public/cast/{mo,tony,nonna,penny,clerk}.jpg` and shown as circles ringed in each counsel's colour. Muni Mo is a bus
driver at the wheel, Tony a sharp young guy, Nonna a grandma in party sunglasses, Penny a woman in glasses with
her arms crossed, the Clerk an old man in a top hat and bow tie. The Judge's rows use the gavel. To recast, replace
a file with any square photo you have the rights to and update the footer credit.

## Components

- Gift: a CSS 3D box (cherry vinyl, mustard ribbon and bow) sways in place. "Open your gift" wiggles it, flips the lid
  off and raises a check reading "Reserved / {name}" out of the box, then the room fades in.
- Counter scene: sticky above the debate. The speaker lifts and their plate turns mustard; the rest dim. A speech
  bubble streams the tail of their words with its tail over the speaker. A dotted arc in the speaker's colour runs to
  whoever they argue with (Tony and Nonna at each other, Penny at both), and the target leans back. An objection
  bangs the gavel, shakes the counter and holds the bubble in cherry for three seconds.
- Debate: ruled rows on a check, portrait, name, role, text. Tony steps in from the right, Nonna and Mo from the
  left, Penny from below; the Judge's objection slams in on a carbon tint.
- Map: OPNVKarte tiles show the real Muni and BART lines, in a chrome frame. Pins are order-ticket tags with the
  minutes, tilted by side; tapping one opens a check-paper popup. The winner's tag rings and its popup opens.
- Verdict: the torn-off check, ticket table, stamp, gavel tap; the total counts up like a register.
- Desktop: the left column scrolls until the map is in view, then sticks there.

## Motion

Gift opening, counsel entrances, the speaker lift, arcs marching, gavel bang, verdict slide, stamp, count-up. All of
it stops under `prefers-reduced-motion`, and all content stays visible.

## Known gaps

- Fonts come from Google Fonts; map tiles from memomaps.de (keyless, fair use, attribution shown).
- Pins close to home can overlap at the default zoom.
