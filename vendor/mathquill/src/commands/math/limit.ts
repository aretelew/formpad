// formpad (not upstream): a limit, lim with x→0 below it, as `\lim_{x\to0}`. The
// arrow is part of it, with a slot on each side. Upstream has only the name,
// whose subscript the arrow had to be typed into.
//
// - Typing an arrow (-> or →) after the variable goes on to the other slot, so
//   a limit also types as it reads.
// - Backspace at the start of a slot goes back to the one before, or out of the
//   limit, and removes a limit that is empty.

class Limit extends MathCommand {
  ctrlSeq = '\\lim';
  ariaLabel = 'limit';
  textTemplate = ['lim_(', '->', ')'];
  mathspeakTemplate = ['Limit as', 'approaches', ', end limit'];
  domView = new DOMView(2, (blocks) =>
    h('span', { class: 'mq-limit mq-non-leaf' }, [
      h('var', { class: 'mq-operator-name mq-first' }, [h.text('lim')]),
      h('span', { class: 'mq-supsub mq-non-leaf mq-after-operator-name' }, [
        h('span', { class: 'mq-sub' }, [
          h.block('span', {}, blocks[0]),
          h('span', { class: 'mq-binary-operator' }, [h.entityText('&rarr;')]),
          h.block('span', {}, blocks[1])
        ]),
        h('span', { style: 'display:inline-block;width:0' }, [
          h.text(U_ZERO_WIDTH_SPACE)
        ])
      ])
    ])
  );

  latexRecursive(ctx: LatexContext) {
    this.checkCursorContextOpen(ctx);
    ctx.uncleanedLatex += this.ctrlSeq + '_{';
    this.getEnd(L).latexRecursive(ctx);
    ctx.uncleanedLatex += '\\to ';
    this.getEnd(R).latexRecursive(ctx);
    ctx.uncleanedLatex += '}';
    this.checkCursorContextClose(ctx);
  }

  /** What follows `\lim`: a subscript, whose first arrow is the limit's. With
   *  no arrow, or no subscript, the slots that leaves are empty. */
  parser(): Parser<MQNode | Fragment> {
    return Parser.optWhitespace
      .then(Parser.string('_'))
      .then(latexMathParser.block)
      .or(Parser.succeed(new MathBlock()))
      .map((subscript) => {
        this.createBlocks();
        var arrow = subscript.getEnd(L);
        while (arrow && !isArrow(arrow)) arrow = arrow[R];
        var before = arrow ? arrow[L] : subscript.getEnd(R);
        var after = arrow && arrow[R];
        if (after) {
          new Fragment(after, subscript.getEnd(R)).disown().adopt(this.blocks![1], 0, 0);
        }
        if (before) {
          new Fragment(subscript.getEnd(L), before).disown().adopt(this.blocks![0], 0, 0);
        }
        return this;
      });
  }

  finalizeTree() {
    var variable = this.getEnd(L);
    var target = this.getEnd(R);
    variable.ariaLabel = 'variable';
    target.ariaLabel = 'approaches';
    this.downInto = variable;
    [variable, target].forEach(function (slot) {
      slot.upOutOf = insLeftOfMeUnlessAtEnd;
      slot.deleteOutOf = function (dir: Direction, cursor: Cursor) {
        var other = this[dir];
        if (other) cursor.insAtDirEnd(-dir as Direction, other);
        else if (this.parent.isEmpty()) cursor.unwrapGramp();
        else cursor.insDirOf(dir, this.parent);
      };
    });
  }
}

LatexCmds.lim = Limit;

function isArrow(node: MQNode) {
  return node.ctrlSeq === '\\to ' || node.ctrlSeq === '\\rightarrow ';
}

/** Goes from a limit's variable to what it approaches, for an arrow typed
 *  there. Returns false in any other place. */
function passLimitArrow(cursor: Cursor) {
  var limit = cursor.parent.parent;
  if (!(limit instanceof Limit) || cursor.parent !== limit.getEnd(L)) return false;
  cursor.insAtLeftEnd(limit.getEnd(R));
  return true;
}
