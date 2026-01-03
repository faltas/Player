export function matchPhysicalToLogicalDisplays(physicalDisplays, logicalScreens) {

  // 1. Ordina i display fisici: prima il primary, poi gli altri
  const sortedPhysical = [...physicalDisplays].sort((a, b) => {
    if (a.isPrimary && !b.isPrimary) return -1;
    if (!a.isPrimary && b.isPrimary) return 1;
    return a.id - b.id;
  });

  // 2. Ordina gli screen logici per "screen_index" o per ID
  const sortedLogical = [...logicalScreens].sort((a, b) => {
    if (a.screen_index != null && b.screen_index != null) {
      return a.screen_index - b.screen_index;
    }
    return a.id - b.id;
  });

  // 3. Costruisci il matching
  const result = [];

  for (let i = 0; i < sortedPhysical.length; i++) {
    const physical = sortedPhysical[i];
    const logical = sortedLogical[i] || null;

    result.push({
      physical,
      logical,
      status: logical ? "matched" : "unassigned"
    });
  }

  return result;
}
