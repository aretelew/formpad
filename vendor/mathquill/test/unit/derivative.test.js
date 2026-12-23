// formpad: services/derivative.ts
suite('formpad: derivatives', function () {
  const $ = window.test_only_jquery;
  var mq;
  setup(function () {
    mq = MQ.MathField($('<span></span>').appendTo('#mock')[0]);
  });

  /** The nth derivative as the keypad writes it, with the cursor in its top order. */
  function nthDerivative() {
    return mq.latex('').write('\\frac{d^{}}{d^{}}').keystroke('Left Left');
  }
  function boxes() {
    return mq.el().querySelectorAll('.mq-variable-missing').length;
  }

  test('an order typed at the top is copied to the bottom', function () {
    nthDerivative().typedText('5');
    assert.equal(mq.latex(), '\\frac{d^{5}}{d^{5}}');
  });

  test('without a variable, keys lead to where it goes', function () {
    [
      'Tab',
      'Right',
      'Down',
      'Left Right Right',
      'Tab Up Down',
      'Tab Tab Down',
      'Tab Tab Left Left',
      'Tab Tab Tab Left',
      'Tab Home',
      'Tab End',
      'Tab Ctrl-Left',
      'Tab Ctrl-Right',
      'Down Meta-Left',
      'Right Right Right Backspace'
    ].forEach(function (keys) {
      nthDerivative().typedText('5').keystroke(keys).typedText('p');
      assert.equal(mq.latex(), '\\frac{d^{5}}{dp^{5}}', keys);
    });
  });

  test('without a variable, up leads to the top order', function () {
    ['Tab Up', 'Tab Tab Up', 'Tab Left'].forEach(function (keys) {
      nthDerivative().typedText('5').keystroke(keys).typedText('1');
      assert.equal(mq.latex(), '\\frac{d^{51}}{d^{51}}', keys);
    });
  });

  test('without a variable, right goes through the bottom order and out', function () {
    nthDerivative().typedText('5').keystroke('Right Right').typedText('1');
    assert.equal(mq.latex(), '\\frac{d^{51}}{d^{51}}');
    nthDerivative().typedText('5').keystroke('Right Right Right').typedText('x');
    assert.equal(mq.latex(), '\\frac{d^{5}}{d^{5}}x');
  });

  test('with a variable, the arrows move as in any fraction', function () {
    mq.latex('\\frac{d^{5}}{dp^{5}}').keystroke('Left').typedText('q');
    assert.equal(mq.latex(), '\\frac{d^{5}}{dp^{5}q}');
  });

  test('a box shows only while the variable is missing', function () {
    nthDerivative().typedText('5');
    assert.equal(boxes(), 1, 'without a variable');
    mq.keystroke('Tab').typedText('p');
    assert.equal(boxes(), 0, 'with one');
    mq.keystroke('Backspace');
    assert.equal(boxes(), 1, 'with it deleted');
    mq.latex('\\frac{d^{2}}{d^{2}}');
    assert.equal(boxes(), 1, 'as loaded');
    ['\\frac{d}{d}', '\\frac{d^{2}}{d^{2}x}', '\\frac{x^{2}}{x^{2}}'].forEach(
      function (latex) {
        mq.latex(latex);
        assert.equal(boxes(), 0, latex);
      }
    );
  });
});
