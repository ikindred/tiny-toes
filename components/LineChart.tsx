type Pt = { x: number; y: number; label: string };

export default function LineChart({ title, unit, points, color = "#c9356b" }: {
  title: string; unit: string; points: Pt[]; color?: string;
}) {
  const W = 326, H = 132, P = 26;
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = (hi - lo) * 0.15 || hi * 0.1 || 1;
  const y0 = lo - pad, y1 = hi + pad;
  const sx = (x: number) => (x1 === x0 ? W / 2 : P + ((x - x0) / (x1 - x0)) * (W - 2 * P));
  const sy = (y: number) => H - P - ((y - y0) / (y1 - y0)) * (H - 2 * P);
  const line = points.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
  const area = `${line} L${sx(points[points.length - 1].x).toFixed(1)},${H - P} L${sx(points[0].x).toFixed(1)},${H - P} Z`;
  return (
    <div className="space-y-0.5">
      <p className="text-xs font-extrabold text-muted">{title} ({unit})</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${title} over time: ${points.map((p) => `${p.label} ${p.y} ${unit}`).join(", ")}`}>
        <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="#f6e1d8" strokeWidth="2" strokeLinecap="round" />
        {points.length > 1 && <path d={area} fill={color} fillOpacity="0.13" />}
        {points.length > 1 && <path d={line} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={sx(p.x)} cy={sy(p.y)} r="5" fill={color} stroke="#fff" strokeWidth="2.5">
              <title>{`${p.label}: ${p.y} ${unit}`}</title>
            </circle>
            <text x={sx(p.x)} y={sy(p.y) - 11} fontSize="11" fontWeight="800" fill="#3b2f3a" textAnchor="middle">{p.y}</text>
            {(i === 0 || i === points.length - 1 || points.length <= 5) && (
              <text x={sx(p.x)} y={H - 8} fontSize="10" fontWeight="700" fill="#6f6070" textAnchor="middle">{p.label}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
