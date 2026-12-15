// One uniform path for both road looks, no shader compile when switching.
// The atlas remains intact; Roads off restores its exact original contribution.
export const roadRasterWeight = {value: 1};
// Painted lines is the default (Jordan, 14Dec26m, D-076); ?roadlook=2 or the HUD keeps Plain.
export function roadLook(value) { return Number(value) === 2 ? 2 : 3; }
