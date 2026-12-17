// formpad (not upstream): a derivative of any order, d^{n}/dx^{n} or
// ∂^{n}/∂x^{n}, as the keypad's dⁿ/dxⁿ key writes it.
//
// - Its two orders stay the same: an edit in one sets the other to match,
//   whichever one was typed in, as part of the same edit.
// - Tab goes from the top order to the variable (after the d at the bottom),
//   then to the bottom order, then out of the fraction; Shift-Tab goes back.
//
// A derivative here is a fraction whose top is d (or ∂) and an order, and
// whose bottom is d (or ∂), the variable (maybe none yet) and an order. A
// mixed partial, with more than one ∂ at the bottom, is left alone.

type Derivative = {
  frac: MQNode;
  /** The order's SupSub at the top and at the bottom. */
  top: SupSub;
  bottom: SupSub;
};

function isDifferential(node: NodeRef) {
  return (
    (node instanceof Letter && node.letter === 'd') ||
    (node instanceof MQSymbol && node.ctrlSeq === '\\partial ')
  );
}

/** An order: a superscript with no subscript, right after a d or ∂. */
function isOrderAfterD(node: NodeRef): node is SupSub {
  return (
    node instanceof SupSub &&
    !!node.sup &&
    !node.sub &&
    isDifferential(node[L])
  );
}

function derivativeOf(frac: NodeRef): Derivative | undefined {
  if (!(frac instanceof Fraction)) return undefined;
  var num = frac.getEnd(L);
  var den = frac.getEnd(R);
  var top = num.getEnd(R);
  var bottom = den.getEnd(R);
  // The top is exactly d^{n}; the bottom starts with d and ends with ^{n}.
  if (!isOrderAfterD(top) || top[L] !== num.getEnd(L)) return undefined;
  if (!(bottom instanceof SupSub) || !bottom.sup || bottom.sub) return undefined;
  if (!isDifferential(den.getEnd(L)) || den.getEnd(L) === bottom) return undefined;
  // One d at the bottom: a mixed partial, ∂³/∂y∂x², has orders that differ.
  for (var n: NodeRef = den.getEnd(L)[R]; n && n !== bottom; n = n[R]) {
    if (isDifferential(n)) return undefined;
  }
  return { frac: frac, top: top, bottom: bottom };
}

/** The derivative whose order the cursor is in: `here` is that order, and
 *  `other` the one kept the same as it. */
function derivativeOrderAround(cursor: Cursor) {
  var here = cursor.parent.parent;
  if (!(here instanceof SupSub) || cursor.parent !== here.sup) return;
  var d = derivativeOf(here.parent && here.parent.parent);
  if (!d || (here !== d.top && here !== d.bottom)) return;
  return { d: d, here: here, other: here === d.top ? d.bottom : d.top };
}

// The order an edit (typing, deleting, pasting) is in, noted as the edit
// starts, while the cursor is still in it. Typing notifies with no event.
var pendingEdit: { order: SupSub; cursor: Cursor } | undefined;
ControllerBase.onNotify(function (cursor, e) {
  var isEdit = e === 'edit' || e === undefined;
  var at = isEdit ? derivativeOrderAround(cursor) : undefined;
  pendingEdit = at && { order: at.here, cursor: cursor };
});

/** From a fraction's reflow, which an edit inside it runs on its way up to the
 *  root, before the root reports the edit: if the edit was in one of this
 *  derivative's orders, set the other one to match. That makes the copy part
 *  of the same edit, so the app (and undo) see one change. */
function syncDerivativeOrders(frac: MQNode) {
  if (!pendingEdit) return;
  // The edit may have made the fraction something other than a derivative.
  var d = derivativeOf(frac);
  var edited = pendingEdit.order;
  if (!d || (edited !== d.top && edited !== d.bottom)) return;
  var cursor = pendingEdit.cursor;
  pendingEdit = undefined;

  var latex = edited.sup!.latex();
  var dest = (edited === d.top ? d.bottom : d.top).sup!;
  if (dest.latex() === latex) return;
  // Only `dest` and what is in it: the edit's own reflow goes on up from here.
  dest.replaceContents(latexMathParser.parse(latex) as MathBlock);
  dest.finalizeContents(cursor.options, cursor);
  if (!dest.isEmpty()) dest.domFrag().removeClass('mq-empty');
}

/** Tab (dir R) or Shift-Tab (dir L) inside a derivative: moves the cursor and
 *  returns true, or returns false to leave it to MathQuill. */
function derivativeTab(cursor: Cursor, dir: Direction) {
  var order = derivativeOrderAround(cursor);
  if (order) {
    var d = order.d;
    if (order.here === d.top) {
      // Top order: on to the variable, or back out to the left.
      if (dir === R) cursor.insLeftOf(d.bottom);
      else cursor.insLeftOf(d.frac);
    } else {
      // Bottom order: out to the right, or back to the variable.
      if (dir === R) cursor.insRightOf(d.frac);
      else cursor.insLeftOf(d.bottom);
    }
    return true;
  }
  // The bottom, before its order: where the variable goes.
  var den = cursor.parent;
  var der = derivativeOf(den.parent);
  if (!der || den !== der.frac.getEnd(R) || cursor[L] === der.bottom) {
    return false;
  }
  if (dir === R) cursor.insAtRightEnd(der.bottom.sup!);
  else cursor.insAtRightEnd(der.top.sup!);
  return true;
}
