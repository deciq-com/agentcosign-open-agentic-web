# What ten real shops told a buying agent

This is the per-shop record behind the two numbers in the README. On 24 December 2026 each
shop was asked through the interface it publishes for buying agents (UCP): one search, then
two questions about the first three docks its own search returned.

- Search: "USB-C docking station that runs two 4K 60Hz displays"
- Question 1: "Can any of these run two monitors at 4K 60 Hz at the same time? Say which ones."
- Question 2: "Which of these docks can run two external displays at 4K 60 Hz at the same time
  from a USB-C (DisplayPort Alt Mode) laptop?"

The shops are lettered, not named, and product names are replaced by "dock 1" to "dock 3" in
the order the shop's search returned them. The answers are summarised, not quoted, because
each shop's wording names its products. "Confirmed" means the shop's answer said at least one
of the three docks does what the question asks.

| Shop | Question 1 | What the shop said | Question 2 | What the shop said |
| --- | --- | --- | --- | --- |
| A | Confirmed | All three run two 4K 60 Hz displays; one needs a DisplayPort 1.4 laptop, two need a display driver. | Confirmed | Same three, with the same conditions. |
| B | Not confirmed | Its information does not confirm any of the three. Dock 1 is for several displays, but two at 4K 60 Hz is not specified; docks 2 and 3 lack the spec too. | Not confirmed | No listing gives the resolution, refresh rate or two-display setup the question needs. |
| C | Confirmed | Dock 3 runs two displays above 4K at 60 Hz. Dock 1 takes two 4K displays but 60 Hz is not specified; dock 2 takes three displays, rate not specified. | Not confirmed | None is confirmed from a USB-C DisplayPort Alt Mode laptop: dock 3's two displays are stated for other ports. |
| D | Confirmed | Dock 1 explicitly runs two at 4K 60 Hz. Dock 2 takes two 4K displays, 60 Hz not specified; dock 3 mentions two displays only. | Not confirmed | DisplayPort Alt Mode support is not stated for any of the three. |
| E | Not confirmed | Dock 1 takes two 4K displays, 60 Hz not specified. Dock 2 takes three 4K displays, 60 Hz on two not specified. Dock 3 gives 4K 60 Hz only with one output in use. | Not confirmed | Dock 1 is the only one specified for two 4K displays at once; 60 Hz on both is not confirmed for any. |
| F | Not confirmed | All three take two 4K displays at once, and 60 Hz is not specified for any of them. | Not confirmed | 60 Hz and DisplayPort Alt Mode are not specified for any of them. |
| G | Confirmed | Dock 1 is specified for two displays at 4K 60 Hz. Docks 2 and 3 have no display information. | Not confirmed | Dock 1 runs two at 4K 60 Hz, but whether it works from a DisplayPort Alt Mode laptop is not specified. |
| H | Confirmed | Dock 1 runs two 4K 60 Hz displays. Dock 2 takes two 4K displays; dock 3 takes two displays at different rates. | Confirmed | Dock 1, given a full-featured USB-C port. Dock 3 is not established. |
| I | Not confirmed | Dock 1 states two displays at a lower resolution only. Dock 2 states three at 1080p. Dock 3 takes two 4K displays, 60 Hz on both not specified. | Not confirmed | Dock 3 is the only one described with two 4K displays; neither 60 Hz nor DisplayPort Alt Mode is confirmed. |
| J | Confirmed | All three run two 4K 60 Hz displays, given a laptop with the needed video output. | Confirmed | All three, given DisplayPort Alt Mode and enough bandwidth. |

Not confirmed: 4 of 10 on question 1 (B, E, F, I) and 7 of 10 on question 2 (B, C, D, E, F, G, I).

## How the eighteen became ten

We tried 18 shops, picked by hand from brands that make laptop accessories. Six returned an
error or published no profile an agent could read. Two more could be read but sell no docks.
The remaining ten are the table above.

## What this is and is not

- Each answer was written by the shop's own assistant from its own listings. It was asked once
  per question and read by hand.
- A "not confirmed" dock may well do what the shopper needs. The point is that the shop could
  not say so, and an agent that keeps its shopper's rule has to leave it.
- Ten shops and one need do not show how common the gap is.
- The visit was read-only: three calls to each shop, no carts, no checkouts.

To ask any shops yourself:

```shell
node check/ask_shops.mjs example-shop.com another-shop.com
```
