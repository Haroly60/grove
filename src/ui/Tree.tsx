import { useEffect, useRef, useState } from 'react';
import { LABEL, zoomBox, type Shape, type TreeOut } from '../core/tree.ts';

const v = (t?: string) => (t ? `var(--${t})` : 'none');
type VB = [number, number, number, number];

function El({ s }: { s: Shape }) {
  const common = { fill: v(s.fill), stroke: s.stroke ? v(s.stroke) : undefined, strokeWidth: s.sw, opacity: s.opacity };
  return s.k === 'path' ? <path d={s.d} strokeLinejoin="round" {...common} /> : <circle cx={s.cx} cy={s.cy} r={s.r} {...common} />;
}

/** Плавный переход viewBox (DESIGN §8.3: 400 мс, ease-out; reduced-motion — сразу). */
function useAnimatedViewBox(target: VB): VB {
  const [cur, setCur] = useState<VB>(target);
  const curRef = useRef<VB>(target);
  const key = target.join(' ');
  useEffect(() => {
    const from = curRef.current, to = key.split(' ').map(Number) as VB;
    const instant = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = instant ? 1 : Math.min(1, (now - t0) / 400), e = 1 - (1 - k) ** 3;
      const next = from.map((x, i) => x + (to[i] - x) * e) as VB;
      curRef.current = next;
      setCur(next);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [key]);
  return cur;
}

export function Tree({ t, focus, onPick }: { t: TreeOut; focus: string | null; onPick: (id: string) => void }) {
  const [hover, setHover] = useState<string | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const [aspect, setAspect] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAspect(el.clientWidth / Math.max(1, el.clientHeight)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fb = focus ? t.branches.find((b) => b.id === focus) : undefined;
  const vb = useAnimatedViewBox(fb ? zoomBox(fb.box, aspect) : t.viewBox);
  const lit = fb ? fb.id : hover;

  return (
    <svg ref={ref} className="absolute inset-0 h-full w-full" viewBox={vb.join(' ')} preserveAspectRatio="xMidYMid meet" role="img">
      <g>{t.roots.map((s, i) => <El key={i} s={s} />)}</g>
      <El s={t.ground} />
      <g className="transition-opacity duration-200" opacity={lit ? 0.3 : 1}>
        {t.branches.flatMap((b) => b.halos.map((s, i) => <El key={b.id + i} s={s} />))}
      </g>
      {lit && t.branches.find((b) => b.id === lit)?.halos.map((s, i) => <El key={'lit' + i} s={s} />)}
      <g>{t.trunk.map((s, i) => <El key={i} s={s} />)}</g>
      {t.branches.map((b) => (
        <g
          key={b.id}
          className="cursor-pointer transition-opacity duration-200"
          opacity={lit && lit !== b.id ? 0.3 : 1}
          onMouseEnter={() => setHover(b.id)}
          onMouseLeave={() => setHover(null)}
          onClick={() => onPick(b.id)}
        >
          {b.shapes.map((s, i) => <El key={i} s={s} />)}
          <text x={b.label.x} y={b.label.y} textAnchor={b.label.anchor} fontSize={LABEL.name} fontWeight={600} fill="var(--fg)">
            {b.label.name}
          </text>
          <text x={b.label.x} y={b.label.y + LABEL.gap} textAnchor={b.label.anchor} fontSize={LABEL.today} fill={b.label.dormant ? 'var(--faint)' : 'var(--muted)'}>
            {b.label.today}
          </text>
          <path d={b.hit} stroke="transparent" strokeWidth={50} fill="none" />
        </g>
      ))}
    </svg>
  );
}
