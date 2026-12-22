// The faces of the keypad's root keys: what MathQuill draws for \sqrt{\ } and
// \sqrt[n]{\ }, written out, so the server can send them and they don't start
// out blank while MathQuill loads. MathQuill's stylesheet, always loaded, draws
// them. If its markup for roots changes (vendor/mathquill), change this too.

export default function RootLabel({ index }: { index?: string }) {
  const root = (
    <span className="mq-non-leaf mq-sqrt-container">
      <span className="mq-scaled mq-sqrt-prefix">
        <span className="mq-sqrt-shape">
          <svg className="mq-sqrt-tick" viewBox="0 0 950 600"><path d="M30 80 L173 80 L320 600 L342 678" /></svg>
          <svg className="mq-sqrt-rise" preserveAspectRatio="none" viewBox="0 0 950 1000"><path d="M234.5 1150 L890 0 L1000 0" /></svg>
        </span>
      </span>
      <span className="mq-non-leaf mq-sqrt-stem"><span>&nbsp;</span></span>
    </span>
  );
  return (
    // Inert, as the Keypad's MathLabel: only a picture.
    <span inert>
      <span className="mq-math-mode">
        <span className="mq-root-block mq-has-spacing-bug" aria-hidden>
          {index === undefined ? root : (
            <span className="mq-nthroot-container mq-non-leaf">
              <sup className="mq-nthroot mq-non-leaf"><var>{index}</var></sup>
              {root}
            </span>
          )}
        </span>
      </span>
    </span>
  );
}
