// Static SVG stays sharp as the map zooms, without animated shadows or filters.
export default function TokenTurnRing() {
  return <svg className="token-turn-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle className="token-turn-ring-edge" cx="50" cy="50" r="46" pathLength="100" strokeDasharray="20 5" strokeDashoffset="10" />
    <circle className="token-turn-ring-color" cx="50" cy="50" r="46" pathLength="100" strokeDasharray="20 5" strokeDashoffset="10" />
  </svg>;
}
