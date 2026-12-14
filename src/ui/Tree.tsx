import { useState } from 'react';
import { LABEL, type Shape, type TreeOut } from '../core/tree.ts';

const v = (t?: string) => (t ? `var(--${t})` : 'none');

function El({ s }: { s: Shape }) {
  const common = { fill: v(s.fill), stroke: s.stroke ? v(s.stroke) : undefined, strokeWidth: s.sw, opacity: s.opacity };
  return s.k === 'path' ? <path d={s.d} strokeLinejoin="round" {...common} /> : <circle cx={s.cx} cy={s.cy} r={s.r} {...common} />;
}

export function Tree({ t }: { t: TreeOut }) {
  const [hover, setHover] = useState<string | null>(null);
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox={t.viewBox.join(' ')} preserveAspectRatio="xMidYMid meet" role="img">
      <g>{t.roots.map((s, i) => <El key={i} s={s} />)}</g>
      <El s={t.ground} />
      <g className="transition-opacity duration-200" opacity={hover ? 0.3 : 1}>
        {t.branches.flatMap((b) => b.halos.map((s, i) => <El key={b.id + i} s={s} />))}
      </g>
      <g>{t.trunk.map((s, i) => <El key={i} s={s} />)}</g>
      {t.branches.map((b) => (
        <g
          key={b.id}
          className="cursor-pointer transition-opacity duration-200"
          opacity={hover && hover !== b.id ? 0.3 : 1}
          onMouseEnter={() => setHover(b.id)}
          onMouseLeave={() => setHover(null)}
        >
          {b.shapes.map((s, i) => <El key={i} s={s} />)}
          <text x={b.label.x} y={b.label.y} textAnchor={b.label.anchor} fontSize={LABEL.name} fontWeight={600} fill="var(--fg)">
            {b.label.name}
          </text>
          <text
            x={b.label.x}
            y={b.label.y + LABEL.gap}
            textAnchor={b.label.anchor}
            fontSize={LABEL.today}
            fill={b.label.dormant ? 'var(--faint)' : 'var(--muted)'}
          >
            {b.label.today}
          </text>
          <path d={b.hit} stroke="transparent" strokeWidth={50} fill="none" />
        </g>
      ))}
    </svg>
  );
}
