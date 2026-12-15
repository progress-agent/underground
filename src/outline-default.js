// Which real-outline set draws when the link does not say (D-076). Kept apart from
// outline-buildings.js, which must stay unloaded while the sets are off.
export function defaultOutlineSet(search = '', touch = false) {
  const query = new URLSearchParams(search), asked = query.get('outlines');
  if (asked !== null) return ['a', 'b'].includes(asked) ? asked : null;
  // The old-shape comparison (?bshape=square) stays a comparison of boxes alone.
  return touch || query.get('bshape') === 'square' ? null : 'a';
}
