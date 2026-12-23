// formpad: canRead(), in publicapi.ts
suite('formpad: canRead', function () {
  const $ = window.test_only_jquery;
  var mq;
  setup(function () {
    mq = MQ.MathField($('<span></span>').appendTo('#mock')[0]);
  });

  test('says whether all of some LaTeX can be written', function () {
    ['', 'x+1', '\\frac{1}{2}', '\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}'].forEach(
      function (latex) {
        assert.equal(mq.canRead(latex), true, latex);
      }
    );
    ['\\foo', '1+\\foo{2}', '\\frac{1}{2', '\\left(1', '}'].forEach(function (latex) {
      assert.equal(mq.canRead(latex), false, latex);
    });
  });

  test('leaves the field and its selection alone', function () {
    mq.latex('1+2').select();
    mq.canRead('x');
    mq.canRead('\\foo');
    assert.equal(mq.latex(), '1+2');
    mq.write('x');
    assert.equal(mq.latex(), 'x', 'still selected');
  });
});
