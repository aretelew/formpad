// formpad (not upstream): what surrounds the cursor, read from MathQuill's own
// tree rather than its rendered HTML, and a `cursorMove` handler to say when it
// may have changed. formpad's signature help uses both (`cursorContext()` on an
// editable field).

/** Fires `cursorMove` once after each operation that can move the cursor or
 *  change the content: typing, deleting, arrow keys, clicks and drags, and API
 *  calls. Every such operation notifies the controller as it starts; the
 *  handler runs in a microtask, once the operation (and the DOM) is done. It
 *  may fire when the cursor ended up where it was. */
var cursorMoveQueued = new WeakSet<ControllerBase>();
ControllerBase.onNotify(function (cursor) {
  var ctrlr = cursor.controller;
  if (cursorMoveQueued.has(ctrlr)) return;
  cursorMoveQueued.add(ctrlr);
  queueMicrotask(function () {
    cursorMoveQueued.delete(ctrlr);
    ctrlr.handle('cursorMove');
  });
});

function cursorLetter(node: Letter): MathQuill.v3.CursorLetter {
  return { ch: node.letter, el: node.domFrag().oneElement() };
}

/** The run of letters right before `node` (cursor[L] or a command's [L]), in
 *  order; only those of a recognised name like `round` if operatorNamesOnly. */
function lettersEndingAt(node: NodeRef, operatorNamesOnly: boolean) {
  var letters: MathQuill.v3.CursorLetter[] = [];
  for (
    var n = node;
    n instanceof Letter && (!operatorNamesOnly || n.isPartOfOperator);
    n = n[L]
  ) {
    letters.unshift(cursorLetter(n));
  }
  return letters;
}

function commasEndingAt(node: NodeRef) {
  var commas = 0;
  for (var n = node; n; n = n[L]) if (n.ctrlSeq === ',') commas++;
  return commas;
}

function cursorContext(ctrlr: ControllerBase): MathQuill.v3.CursorContext {
  var cursor = ctrlr.cursor;
  var calls: MathQuill.v3.CursorCall[] = [];
  // Walk out from the cursor: `block` is the block we're in, `left` the node
  // just left of where the cursor sits in it.
  var block = cursor.parent;
  var left: NodeRef = cursor[L];
  while (block) {
    var cmd = block.parent;
    if (!cmd) break;
    if (cmd instanceof Bracket && cmd.sides[L].ch === '(') {
      calls.push({
        name: lettersEndingAt(cmd[L], true),
        argIndex: commasEndingAt(left)
      });
    }
    left = cmd[L];
    block = cmd.parent;
  }
  return {
    calls: calls,
    lettersBefore: lettersEndingAt(cursor[L], false),
    letterAfter: cursor[R] instanceof Letter
  };
}
