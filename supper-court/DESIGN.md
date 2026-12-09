---
version: 2
name: Supper Court
description: >-
  A diner guest check. Printed forest-green ink on pale green check stock, pencil entries in a hand face,
  carbon red for the check number and the total. The bench is a fresh check, the debate is written line by line
  on it, and the verdict tears off the pad as a filled-in check.

colors:
  check: "#E3ECD9"        # page ground: guest-check stock
  slip: "#F4F7EE"         # one sheet of the pad: bench, map card, verdict, gift
  print: "#1D4A37"        # printed ink: headers, rules, labels, primary button, objection bar
  print-soft: "#2A604A"   # hover of print
  rule: "#A9C2AF"         # printed hairlines (decoration only, never text)
  graphite: "#22261F"     # text
  muted: "#4A5850"        # secondary text, 6.2:1 on check
  carbon: "#B8301F"       # check number, total, slider thumb, focus ring, Object button
  tony: "#B8301F"         # counsel for eating out
  nonna: "#2F6B24"        # counsel for cooking in
  penny: "#8A5E00"        # cost cross-examiner
  mo: "#1D5690"           # the witness, Muni blue

typography:
  display: { fontFamily: "League Gothic", use: "wordmark, headings, speaker names, buttons, check header, total" }
  body: { fontFamily: "Libre Franklin", weights: [400, 500, 600, 700], use: "debate text, labels, data" }
  hand: { fontFamily: "Kalam", use: "what a person writes on the check: the mood, the order lines, times, the note, objections" }
  labels: "Libre Franklin 600, 11px, uppercase, 0.08em tracking, print colour: only the printed field names of the check"

radius: { slip: 2px, control: 4px }
space: [4, 8, 12, 16, 20, 24, 40]
motion:
  ease: "cubic-bezier(.2,.8,.2,1)"
  out: "cubic-bezier(.16,1,.3,1)"
---

## Overview

Supper Court is a gift: one person opens it and a small court argues about their dinner. The interface is the order
pad from a diner. Everything printed (labels, rules, headers) is forest ink. Everything written (the Judge's mood,
what to order, the times) is pencil in Kalam. Carbon red is kept for what a server circles: the check number and the
total.

## Colors

- The page ground is check stock. Sheets (`.slip`) are a lighter stock with a 1px printed rule, a soft lifted shadow
  and a perforated top edge.
- A counsel's colour sets only their name in the debate, their map pin and the verdict stamp. Text stays graphite.
- State: the Judge's objection row is a full carbon tint, never a side bar.
- Browser surfaces: selection is a print tint, the caret is carbon, scrollbars use rule on check, numbers are tabular.

## Typography

League Gothic is the printed voice: uppercase for the wordmark, the check header, speaker names and buttons; mixed
case for the bench and verdict headings. Libre Franklin carries reading text. Kalam appears only where a person would
write by hand. Body text is 16px or more, measure at most 64ch.

## Layout

- Phone: one column, in this order: bench, map, debate, verdict. From 960px: bench and map in a sticky 400px left
  column, debate and verdict on the right.
- The debate is ruled rows, not cards: name and role on the left from 720px, text on the right.
- No label above a heading, no side bars, no stat-tile rows, no confetti.

## Components

- Gift: a check slip headed "Reserved" with the check number, the recipient's name huge, "from …", the handwritten
  note and "Open your gift". It slides up and away once per tab.
- Bench: a check with a printed strip (Table, Guests, Server), the heading, the mood on ruled lines, mode toggles as
  printed tick boxes, a printed scale with a carbon thumb, and "Call the court to order".
- Verdict: a torn-off check. Header "Guest check" and number, gavel and ruling, an "Eat out"/"Cook in" rubber stamp,
  the place, the dish in pencil, a ticket table (order lines, food estimate, round trip, a double-ruled carbon total),
  Leave by and Arrive in pencil, the reasons, "Open in Google Maps" and "Hear another case".
- Objection bar: print green, a slip-coloured input in Kalam and a carbon "Object" button.
- Buttons: one shape, 4px radius. Primary print, secondary print outline. Hover rises 1px, press sinks 1px.
  Focus is a 2px carbon ring with 2px offset.

## Motion

One authored moment: the verdict slides off the pad with a slight turn, the gavel taps, and the stamp lands.
Streaming text shows a caret in the speaker's colour. Under `prefers-reduced-motion` nothing moves.

## Known gaps

- Fonts come from Google Fonts. Offline, display falls back to Arial Narrow and the hand face to the system script.
- Map tiles are Esri's keyless Light Gray Canvas (base and labels), tinted green by a CSS filter. Three pins close to home can overlap at the default zoom.
