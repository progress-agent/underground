# Building clearance, 11 December 2026

The default UGB2 rectangles can be refitted against the entire corrected road
network, including services/other roads and rail beds. The method retains every
building and its height/base fields. It changes only packed plan coordinates,
area, aspect and angle. No runtime fitting or additional building geometry is
introduced.

A candidate remains within its true outline's oriented bounding frame, with
its centre inside or on the outline. It retains area within B1's existing 1%
tolerance and orientation within 1 degree. Its fraction inside the real outline
cannot fall below that of the old packed rectangle. Either side stays at least
half its former length; source conflicts that cannot meet these conditions are
retained rather than collapsed or deleted. The search covers the full envelope
of every allowed fit, so it also considers roads beyond the original footprint's
axis-aligned query box. Independent whole-city measurement remains the gate. Refits also preserve the
clearance of existing station pavilions and usable exits. The station compiler
selects its unchanged layout from the pinned preview boxes and records the active
clearance payload hash separately; this prevents a geometry repair from silently
redesigning a station.

The input is a pinned, unmodified UGB2 bake. In the lane's local surface overlay:

```
node scripts/buildings/trim-clearance.mjs --reference /absolute/preview/public/data/surface/baked --evidence /absolute/scratch/building-refit.json
node scripts/verify-bake.mjs
```

The guard refuses writes through symlinks, into the main surface store, or outside
the checkout. The script patches only `buildings.bin` and `meta.json`; all other
existing surface payloads remain byte-identical. It preserves sparse source
identity wherever suppression or a reservoir anchor depends on it. Repeating
with the same pinned reference and source network produces identical bytes.

The unreviewed outline sets remain on their original preview rectangle inputs:
the script also copies the reference payload/metadata into `outline-preview/`,
with a deterministic gzip copy. Only `?outlines=a|b` requests that copy. The
existing outline geometry and matcher are untouched. The default and
`?outlines=0` request the refitted payload; `?bshape=square` retains its original
comparison payload. The early fetch reservations follow the same choice, so a
trial does not download both versions. No trial is rebuilt or re-defaulted.

Whole-bake verification retains its original area, orientation, population and
vertical checks. For a clearance bake, it replaces the old untrimmed-centre
assumption with independent source-outline bounds/coverage checks. It reconstructs
the original packed rectangle from the source and codec, without using either
clearance search function. Capture and measurement artefacts belong in scratch.

Refitting can uncover a station wall behind a road. Station visibility therefore
queries the actual resident road triangles, including bridge height at the current
Master value, the current LOD index and the near-tile fragment mask. The query is
private to station occlusion; roads remain unpickable. Its weak attribute cache
does not retain unloaded geometry. The station pixel test uses the same lens
coordinate correction as the production pointer, with its 95% bound unchanged.

Building/road data: © OpenStreetMap contributors, ODbL 1.0; existing Microsoft
footprint attribution is unchanged. Matching tolerances are mathematical fitting
bounds, not new claims of surveyed building or carriageway dimensions.

Existing station exit points, including fallback exits, and their clear 10 m
forward fans remain protected during a refit. The fan uses the exit audit's
11 rays at five-degree intervals from minus 25 to plus 25 degrees. Its full
bounds enter the spatial query, so a rectangle need not touch the exit point
to be rejected. This preserves the pinned station layouts. A source box that
already blocks an exit does not prevent unrelated road-clearance improvements,
and station-suppressed boxes retain their existing treatment.
