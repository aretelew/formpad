// formpad (not upstream): a derivative of any order, d^{n}/dx^{n} or
// ∂^{n}/∂x^{n}, as the keypad's dⁿ/dxⁿ key writes it.
//
// - Its two orders stay the same: an edit in one sets the other to match,
//   whichever one was typed in, as part of the same edit.
// - Tab goes from the top order to the variable (after the d at the bottom),
//   then to the bottom order, then out of the fraction; Shift-Tab goes back.
//
// Typing / after any derivative leaves it out of the new fraction
// (isDerivativeOperator). For the orders and Tab, a derivative is a fraction
// whose top is d (or ∂) and an order, and whose bottom is d (or ∂), the
// variable (maybe none yet) and an order. A mixed partial, with more than one
// ∂ at the bottom, is left alone.

type Derivative = {
  frac: MQNode;
  /** The order's SupSub at the top and at the bottom. */
  top: SupSub;
  bottom: SupSub;
};

function isDifferential(node: NodeRef): node is MQNode {
  return (
    (node instanceof Letter && node.letter === 'd') ||
    (node instanceof MQSymbol && node.ctrlSeq === '\\partial ')
  );
}

/** An order: a superscript with no subscript. */
function isOrder(node: NodeRef): node is SupSub {
  return node instanceof SupSub && !!node.sup && !node.sub;
}

/** d/dx, or one of any order or a mixed partial: a fraction whose top is
 *  exactly d (or ∂), with or without an order, and whose bottom is d (or ∂)
 *  and what it's taken by. */
function isDerivativeOperator(node: NodeRef): boolean {
  if (!(node instanceof Fraction)) return false;
  var dTop = node.getEnd(L).getEnd(L);
  var dBottom = node.getEnd(R).getEnd(L);
  if (!isDifferential(dTop) || !isDifferential(dBottom)) return false;
  var afterTop = dTop[R];
  return !!dBottom[R] && (!afterTop || (isOrder(afterTop) && !afterTop[R]));
}

function derivativeOf(frac: NodeRef): Derivative | undefined {
  if (!(frac instanceof Fraction)) return undefined;
  var num = frac.getEnd(L);
  var den = frac.getEnd(R);
  var dTop = num.getEnd(L);
  var dBottom = den.getEnd(L);
  var top = num.getEnd(R);
  var bottom = den.getEnd(R);
  // The top is exactly d^{n}; the bottom is d, the variable and ^{n}.
  if (!isDifferential(dTop) || !isOrder(top) || top[L] !== dTop) return undefined;
  if (!isDifferential(dBottom) || !isOrder(bottom)) return undefined;
  // One d at the bottom: a mixed partial, ∂³/∂y∂x², has orders that differ.
  var n: NodeRef = dBottom[R];
  while (n && n !== bottom) {
    if (isDifferential(n)) return undefined;
    n = n[R];
  }
  return { frac: frac, top: top, bottom: bottom };
}

// Each derivative's orders as last seen, to tell which one an edit changed.
var ordersSeen = new WeakMap<MQNode, { top: string; bottom: string }>();

/** From a fraction's reflow, which every edit inside it runs on its way up to
 *  the root, before the root reports the edit: if one order changed since the
 *  last reflow, set the other to match. That makes the copy part of the same
 *  edit, so the app (and undo) see one change. A derivative seen for the first
 *  time (just written, pasted, or restored by undo) is left as it is. */
function syncDerivativeOrders(frac: MQNode) {
  var d = derivativeOf(frac);
  if (!d) {
    ordersSeen.delete(frac);
    return;
  }
  var now = { top: d.top.sup!.latex(), bottom: d.bottom.sup!.latex() };
  var seen = ordersSeen.get(frac);
  ordersSeen.set(frac, now);
  if (!seen || now.top === now.bottom) return;
  var topChanged = now.top !== seen.top;
  if (topChanged === (now.bottom !== seen.bottom)) return; // neither, or both

  var latex = topChanged ? now.top : now.bottom;
  var dest = (topChanged ? d.bottom : d.top).sup!;
  var cursor = controllerOf(frac).cursor;
  // Only `dest` and what is in it: the edit's own reflow goes on up from here.
  dest.replaceContents(latexMathParser.parse(latex) as MathBlock);
  dest.finalizeContents(cursor.options, cursor);
  if (!dest.isEmpty()) dest.domFrag().removeClass('mq-empty');
  ordersSeen.set(frac, { top: latex, bottom: latex });
}

function controllerOf(node: MQNode) {
  var n: MQNode = node;
  while (!ControllerBase.isControllerRoot(n)) n = n.parent as MQNode;
  return n.controller;
}

/** Tab (dir R) or Shift-Tab (dir L) inside a derivative: moves the cursor to
 *  the next or previous stop and returns true, or returns false to leave it
 *  to MathQuill. */
function derivativeTab(cursor: Cursor, dir: Direction) {
  var at = tabStopAround(cursor);
  if (!at) return false;
  var d = at.d;
  var stops = [
    function () { cursor.insLeftOf(d.frac); }, // out, to the left
    function () { cursor.insAtRightEnd(d.top.sup!); }, // the top order
    function () { cursor.insLeftOf(d.bottom); }, // the variable
    function () { cursor.insAtRightEnd(d.bottom.sup!); }, // the bottom order
    function () { cursor.insRightOf(d.frac); } // out, to the right
  ];
  stops[at.stop + (dir === R ? 1 : -1)]();
  return true;
}

/** Which of a derivative's Tab stops the cursor is at: in the top order (1),
 *  in the bottom before its order, where the variable goes (2), or in the
 *  bottom order (3). */
function tabStopAround(cursor: Cursor) {
  var block = cursor.parent;
  var supsub = block.parent;
  if (supsub instanceof SupSub && block === supsub.sup) {
    var d = derivativeOf(supsub.parent && supsub.parent.parent);
    if (d && supsub === d.top) return { d: d, stop: 1 };
    if (d && supsub === d.bottom) return { d: d, stop: 3 };
    return undefined;
  }
  var der = derivativeOf(block.parent);
  if (der && block === der.frac.getEnd(R) && cursor[L] !== der.bottom) {
    return { d: der, stop: 2 };
  }
  return undefined;
}
