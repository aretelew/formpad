// formpad: commands/math/limit.ts
suite('formpad: limits', function () {
  const $ = window.test_only_jquery;
  var mq;
  setup(function () {
    mq = MQ.MathField($('<span></span>').appendTo('#mock')[0], {
      autoCommands: 'lim',
      autoOperatorNames: 'sin'
    });
  });
  function assertLatex(latex, message) {
    assert.equal(mq.latex(), latex, message);
  }

  test('typing lim makes one, with the cursor in the variable', function () {
    mq.typedText('lim');
    assertLatex('\\lim_{\\to}');
    mq.typedText('x').keystroke('Tab').typedText('0').keystroke('Tab').typedText('x');
    assertLatex('\\lim_{x\\to0}x');
  });

  test('an arrow typed after the variable goes past the one there', function () {
    mq.typedText('limx->0');
    assertLatex('\\lim_{x\\to0}');
    mq.latex('').cmd('\\lim').typedText('x').cmd('\\to').typedText('0');
    assertLatex('\\lim_{x\\to0}');
    mq.latex('').typedText('x->0');
    assertLatex('x\\to0', 'outside a limit');
  });

  test('an arrow pasted or selected into the variable becomes the one there', function () {
    mq.cmd('\\lim').write('x\\to0').typedText('1');
    assertLatex('\\lim_{x\\to01}');
    mq.latex('x\\to0').select().cmd('\\lim').typedText('1');
    assertLatex('\\lim_{x\\to01}');
    mq.latex('x').select().cmd('\\lim').typedText('1');
    assertLatex('\\lim_{x\\to1}', 'without an arrow');
    mq.latex('\\lim_{xy\\to0}').keystroke('Ctrl-Home Right Right').typedText('->1');
    assertLatex('\\lim_{x\\to1y0}', 'typed in the middle');
  });

  test('a ( typed after what it approaches leaves the limit', function () {
    [
      ['limx->0(y', '\\lim_{x\\to0}\\left(y\\right)'],
      ['limx->a(y', '\\lim_{x\\to a}\\left(y\\right)'],
      ['limx->(y', '\\lim_{x\\to\\left(y\\right)}'],
      ['limx->-(y', '\\lim_{x\\to-\\left(y\\right)}'],
      ['limx->sin(y', '\\lim_{x\\to\\sin\\left(y\\right)}']
    ].forEach(function (pair) {
      mq.latex('').typedText(pair[0]);
      assertLatex(pair[1]);
    });
  });

  test('left and right go through both slots', function () {
    mq.latex('\\lim_{x\\to0}').keystroke('Left Left Left').typedText('y');
    assertLatex('\\lim_{xy\\to0}');
    mq.keystroke('Right').typedText('1').keystroke('Right Right').typedText('z');
    assertLatex('\\lim_{xy\\to10}z');
  });

  test('backspace goes from one slot to the other, then removes the limit', function () {
    mq.typedText('limx->0').keystroke('Backspace Backspace').typedText('y');
    assertLatex('\\lim_{xy\\to}');
    mq.keystroke('Backspace Backspace');
    assertLatex('\\lim_{\\to}');
    mq.keystroke('Backspace');
    assertLatex('');
  });

  test('backspace at the start of a filled one leaves it whole', function () {
    mq.latex('2\\lim_{x\\to0}').keystroke('Ctrl-Home Right Right Backspace');
    assertLatex('2\\lim_{x\\to0}');
    mq.keystroke('Backspace');
    assertLatex('\\lim_{x\\to0}');
  });

  test('reads any subscript, and writes it with an arrow', function () {
    [
      ['\\lim_{x\\to0}x'],
      ['\\lim_{x\\to0^{+}}\\frac{1}{x}'],
      ['\\lim_{x\\to\\infty}x'],
      ['\\lim_{\\to}'],
      ['\\lim_{x\\to0,y\\to0}x'],
      ['\\lim_{x \\rightarrow 0} x', '\\lim_{x\\to0}x'],
      ['\\lim_x', '\\lim_{x\\to}'],
      ['\\lim x', '\\lim_{\\to}x'],
      ['2\\lim_{ }x', '2\\lim_{\\to}x']
    ].forEach(function (pair) {
      mq.latex(pair[0]);
      assertLatex(pair[1] || pair[0]);
    });
  });
});
