// The familiar ring of spokes, one bright and the rest trailing off behind it.
// The ring turns a spoke at a time, so the spokes seem to brighten and dim in
// turn (.spinner in app/globals.css). Sized and colored by the text around it.

const SPOKES = 12;

export default function Spinner() {
  return (
    <span aria-hidden className="spinner inline-block size-[1em]">
      <svg viewBox="0 0 24 24" className="block size-full" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {Array.from({ length: SPOKES }, (_, i) => (
          <line
            key={i}
            x1="12"
            y1="2"
            x2="12"
            y2="6.5"
            transform={`rotate(${(i * 360) / SPOKES} 12 12)`}
            // The last is the brightest: the ring turns clockwise, leading with it.
            opacity={0.15 + 0.85 * (i / (SPOKES - 1)) ** 1.5}
          />
        ))}
      </svg>
    </span>
  );
}
