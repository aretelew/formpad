// formpad (not upstream): a derivative of any order, d^{n}/dx^{n} or
// ∂^{n}/∂x^{n}, as the keypad's dⁿ/dxⁿ key writes it.
//
// - Its two orders stay the same: an edit in one sets the other to match,
//   whichever one was typed in, as part of the same edit.
// - Tab goes from the top order to the variable (after the d at the bottom),
//   then to the bottom order, then out of the fraction; Shift-Tab goes back.
// - Until it has a variable, a box shows where one goes, and that is where the
//   arrows and a click in the bottom put the cursor. Anywhere else there, the
//   variable would be typed where it doesn't belong: dⁿx, xdⁿ.
//
// Those need an order at the top and the bottom, and one d at the bottom: a
// mixed partial, whose orders differ, is left alone. Typing / after a
// derivative of any kind leaves it out of the new fraction.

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

/** If `node` is a fraction with exactly d (or ∂) on top, with or without an
 *  order, and d (or ∂) first at the bottom, as in a derivative of any kind:
 *  its top order and its bottom. */
function differentialFraction(node: NodeRef) {
  if (!(node instanceof Fraction)) return undefined;
  var dTop = node.getEnd(L).getEnd(L);
  var den = node.getEnd(R);
  if (!isDifferential(dTop) || !isDifferential(den.getEnd(L))) return undefined;
  var top = dTop[R];
  if (top && (!isOrder(top) || top[R])) return undefined;
  return { frac: node, top: top, den: den };
}

/** Whether `node` is d/dx, of any order or a mixed partial, with its variable
 *  in: one still without (d/d) may yet be a fraction of numbers. */
function isDerivativeOperator(node: NodeRef): boolean {
  var d = differentialFraction(node);
  return !!d && d.den.getEnd(L) !== d.den.getEnd(R);
}

function derivativeOf(frac: NodeRef): Derivative | undefined {
  var d = differentialFraction(frac);
  if (!d || !d.top) return undefined;
  var bottom = d.den.getEnd(R);
  if (!isOrder(bottom)) return undefined;
  // One d at the bottom: a mixed partial, ∂³/∂y∂x², has orders that differ.
  for (var n = bottom[L]; n && n[L]; n = n[L]) {
    if (isDifferential(n)) return undefined;
  }
  return { frac: d.frac, top: d.top, bottom: bottom };
}

/** The d (or ∂) at the bottom, if the variable that goes after it is missing. */
function dWithoutVariable(d: Derivative) {
  var first = d.bottom[L];
  return first && !first[L] ? first : undefined;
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
  showVariableSlot(frac, d);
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

/** Puts a box after the d at the bottom while its variable is missing (the app's
 *  CSS draws it), and removes it from any other. */
function showVariableSlot(frac: MQNode, d: Derivative | undefined) {
  var before = d && dWithoutVariable(d);
  (frac.getEnd(R) as MQNode).eachChild(function (child) {
    child.domFrag().toggleClass('mq-variable-missing', child === before);
    return undefined;
  });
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

/** Left or right in a derivative without its variable: from one Tab stop to the
 *  next. Returns false to leave it to MathQuill, in any other place or within
 *  an order. */
function stepWithoutVariable(cursor: Cursor, dir: Direction) {
  var at = tabStopAround(cursor);
  if (cursor.selection || !at || !dWithoutVariable(at.d)) return false;
  if (at.stop !== 2 && cursor[dir]) return false;
  return derivativeTab(cursor, dir);
}

/** Up or down in a derivative without its variable: down from the top to where
 *  the variable goes, up from the bottom to the top order. Returns false to
 *  leave it to MathQuill. */
function crossWithoutVariable(cursor: Cursor, dir: 'up' | 'down') {
  var block = cursor.parent;
  if (isOrder(block.parent)) block = block.parent.parent;
  var d = derivativeOf(block.parent);
  if (cursor.selection || !d || !dWithoutVariable(d)) return false;
  if (block !== d.frac.getEnd(dir === 'down' ? L : R)) return false;
  if (dir === 'down') cursor.insLeftOf(d.bottom);
  else cursor.insAtRightEnd(d.top.sup!);
  return true;
}

/** After an arrow or a click put the cursor in the bottom of a derivative
 *  without its variable: moves it to where the variable goes. */
function seekMissingVariable(cursor: Cursor) {
  var d = derivativeOf(cursor.parent.parent);
  if (d && dWithoutVariable(d) && cursor.parent === d.frac.getEnd(R)) {
    cursor.insLeftOf(d.bottom);
  }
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
