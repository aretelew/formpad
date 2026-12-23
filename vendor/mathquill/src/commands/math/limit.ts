// formpad (not upstream): a limit, lim with x→0 below it, as `\lim_{x\to0}`. The
// arrow is part of it, with a slot on each side. Upstream has only the name,
// whose subscript the arrow had to be typed into.
//
// - An arrow typed (-> or →), pasted or selected into the variable's slot
//   becomes the limit's own, and what follows it goes to the other slot.
// - Typing ( after what the variable approaches leaves the limit, as after a
//   log's base. So `lim x->0 (x+1)` types as it reads.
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

  createLeftOf(cursor: Cursor) {
    super.createLeftOf(cursor);
    // What was selected is now the variable, with the cursor in the other slot.
    var variable = this.getEnd(L);
    if (firstArrow(variable)) mergeLimitArrow(cursor.insAtRightEnd(variable));
  }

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
        var arrow = firstArrow(subscript);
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
    variable.writeLatex = function (cursor: Cursor, latex: string) {
      MathBlock.prototype.writeLatex.call(this, cursor, latex);
      mergeLimitArrow(cursor);
    };
    target.write = function (cursor: Cursor, ch: string) {
      var end = cursor[L];
      if (
        ch === '(' &&
        end &&
        !cursor[R] &&
        !cursor.selection &&
        !(end instanceof BinaryOperator) &&
        !endsFunctionName(end)
      ) {
        cursor.insRightOf(this.parent);
      }
      MathBlock.prototype.write.call(this, cursor, ch);
    };
  }
}

LatexCmds.lim = Limit;

function firstArrow(block: MQNode): NodeRef {
  var node = block.getEnd(L);
  while (node && !/^\\(to|rightarrow) $/.test(node.ctrlSeq || '')) node = node[R];
  return node;
}

/** If the cursor is in a limit's variable and there is an arrow there, makes it
 *  the limit's: what follows it, with the cursor, goes to the other slot. */
function mergeLimitArrow(cursor: Cursor) {
  var variable = cursor.parent;
  var limit = variable.parent;
  if (!(limit instanceof Limit) || variable !== limit.getEnd(L)) return;
  var arrow = firstArrow(variable);
  if (!arrow) return;

  var target = limit.getEnd(R);
  var cursorL = cursor[L];
  if (arrow[R]) {
    var after = new Fragment(arrow[R], variable.getEnd(R));
    after.domFrag().prependTo(target.domFrag().oneElement());
    after.disown().adopt(target, 0, target.getEnd(L));
  }
  if (!cursorL || cursorL === arrow) cursor.insAtLeftEnd(target);
  else cursor.insRightOf(cursorL);
  arrow.remove();
}
