export const Severity = Object.freeze({
  P0: 'P0',
  P1: 'P1',
  P2: 'P2',
  P3: 'P3'
});

export const severityRank = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3
};

export function compareSeverity(a, b) {
  return (severityRank[a] ?? 99) - (severityRank[b] ?? 99);
}
