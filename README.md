# Ant Colony

A living ant colony sim for the browser. Dig a cross-section nest, set the queen's egg mix, and watch real pheromone trails form between food and home on the meadow above. Defend against spiders, rain floods and raids from a rival hill; grow through the seasons, and the colony keeps working while you are away (if it runs out of room with no plans left, the workers dig one Food Store by the queen on their own).

Three maps: the meadow; the desert (harder: rare flash floods, scorpions, hot summer sand, thirsty ants that eat more, leaner food); and the forest floor (rainy: frequent long soaks and centipedes, but shade keeps trails alive longer and autumn brings piles of leaves). With the Tunnel or Chamber tool, blue shading shows which tunnels a rain would flood.

Later on, burrowers (a mole, golden mole or shrew, depending on the map) dig in from the side of the map and eat brood, stores and ants until soldiers drive them off. A burrower in the soil is kept when you reload, and plays out its visit while you are away. Its run settles back into soil over a few minutes; drag Undo over the run to have the ants pack it shut sooner.

Play: https://zach-shirley.github.io/ant-colony/

- No build step: `index.html`, `style.css`, `src/sim.js` (simulation, runs in node too), `src/main.js` (rendering, input, UI).
- `tools/` holds headless balance and play-test scripts.

All rights reserved; source is public to read.
