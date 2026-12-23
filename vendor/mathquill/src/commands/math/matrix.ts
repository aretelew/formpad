// formpad (not upstream): a matrix, an editable grid of cells in square
// brackets, as `\begin{bmatrix}1&2\\ 3&4\end{bmatrix}`.
//
// - Arrows and Tab go from cell to cell, along a row and on to the next; Up and
//   Down stay in the column.
// - Typing `,` goes to the next cell of the row and `;` to the next row,
//   adding a column or a row at the end, so `1,2;3,4` types a matrix.
// - Backspace in an empty cell removes its row, or else its column, if all of
//   that is empty; an empty matrix goes whole.
// - resizeMatrix, for the app's keys, adds or removes a row or a column where
//   the cursor is.

type MatrixDimension = 'row' | 'column';

class Matrix extends DelimsNode {
  /** The cells, row by row. */
  blocks: MatrixCell[];
  columns = 2;
  private grid: HTMLElement;

  numBlocks() {
    return this.blocks ? this.blocks.length : 4;
  }
  rows() {
    return this.blocks.length / this.columns;
  }

  createBlocks() {
    var cells: MatrixCell[] = [];
    for (var i = this.numBlocks(); i > 0; i -= 1) cells.push(new MatrixCell());
    this.setCells(cells, this.columns);
  }
  private setCells(cells: MatrixCell[], columns: number) {
    this.blocks = cells;
    this.columns = columns;
    for (var i = 0; i < cells.length; i += 1) {
      cells[i].adopt(this, this.getEnd(R), 0);
    }
    this.linkColumns();
  }
  /** Up and Down go to the cell above and below. */
  private linkColumns() {
    for (var i = 0; i < this.blocks.length; i += 1) {
      this.blocks[i].upOutOf = this.blocks[i - this.columns];
      this.blocks[i].downOutOf = this.blocks[i + this.columns];
    }
  }

  /** What follows `\begin`. */
  parser(): Parser<MQNode | Fragment> {
    var string = Parser.string;
    var regex = Parser.regex;

    // A cell ends at &, \\ or \end, which latexMathParser takes for symbols.
    var cell = regex(/^(?!\s*(?:&|\\\\|\\end(?![a-zA-Z])))/)
      .then(latexMathParser.block)
      .many()
      .skip(Parser.optWhitespace)
      .map(function (parts) {
        var joined = new MatrixCell();
        parts.forEach(function (part) {
          part.children().adopt(joined, joined.getEnd(R), 0);
        });
        return joined;
      });
    function separated<T>(item: Parser<T>, separator: string): Parser<T[]> {
      return item.then(function (first) {
        return string(separator)
          .then(item)
          .many()
          .map(function (rest) {
            return [first].concat(rest);
          });
      });
    }
    var rows = separated(separated(cell, '&'), '\\\\');

    return Parser.optWhitespace
      .then(regex(/^\{[bp]?matrix\}/))
      .then((environment) => rows.skip(string('\\end' + environment)))
      .map((rows) => {
        // A \\ may end the last row too.
        var last = rows[rows.length - 1];
        if (rows.length > 1 && last.length === 1 && last[0].isEmpty()) {
          rows.pop();
        }
        var columns = Math.max.apply(
          null,
          rows.map((row) => row.length)
        );
        var cells: MatrixCell[] = [];
        rows.forEach(function (row) {
          while (row.length < columns) row.push(new MatrixCell());
          cells = cells.concat(row);
        });
        this.setCells(cells, columns);
        return this;
      });
  }

  html() {
    var symbols = { [L]: SVG_SYMBOLS['['], [R]: SVG_SYMBOLS[']'] };
    var bracket = (side: Direction) =>
      h(
        'span',
        {
          style: 'width:' + symbols[side].width,
          class:
            'mq-scaled mq-paren mq-bracket-' + (side === L ? 'l' : 'r')
        },
        [symbols[side].html()]
      );
    this.domView = new DOMView(this.numBlocks(), (cells) => {
      this.grid = h(
        'span',
        {
          class: 'mq-matrix-cells',
          style:
            'margin-left:' +
            symbols[L].width +
            ';margin-right:' +
            symbols[R].width
        },
        cells.map(matrixCellElement)
      ) as HTMLElement;
      this.layOut();
      return h('span', { class: 'mq-non-leaf mq-bracket-container mq-matrix' }, [
        bracket(L),
        this.grid,
        bracket(R)
      ]);
    });
    return super.html();
  }
  private layOut() {
    this.grid.style.gridTemplateColumns = 'repeat(' + this.columns + ', auto)';
  }

  latexRecursive(ctx: LatexContext) {
    this.checkCursorContextOpen(ctx);
    ctx.uncleanedLatex += '\\begin{bmatrix}';
    this.blocks.forEach((cell, i) => {
      // The space keeps \\ apart from a letter after it: `\\left` would read
      // as \left to anything that looks for one.
      if (i > 0) ctx.uncleanedLatex += i % this.columns ? '&' : '\\\\ ';
      cell.latexRecursive(ctx);
    });
    ctx.uncleanedLatex += '\\end{bmatrix}';
    this.checkCursorContextClose(ctx);
  }
  private joinRows(
    method: 'text' | 'mathspeak',
    row: (cells: string, index: number) => string
  ) {
    var out: string[] = [];
    for (var i = 0; i < this.rows(); i += 1) {
      var cells = this.blocks.slice(i * this.columns, (i + 1) * this.columns);
      out.push(row(cells.map((cell) => cell[method]()).join(', '), i));
    }
    return out;
  }
  text() {
    return '[' + this.joinRows('text', (row) => '[' + row + ']').join(', ') + ']';
  }
  mathspeak() {
    return (
      this.rows() +
      ' by ' +
      this.columns +
      ' matrix. ' +
      this.joinRows(
        'mathspeak',
        (row, i) => 'Row ' + (i + 1) + ': ' + row + '.'
      ).join(' ')
    );
  }

  // Only for a point outside the cells: one in a cell is the cell's to seek.
  seek(clientX: number, cursor: Cursor) {
    var bounds = getBoundingClientRect(this.domFrag().oneElement());
    if (clientX < (bounds.left + bounds.right) / 2) cursor.insLeftOf(this);
    else cursor.insRightOf(this);
  }

  /** The row or column, by number, that `cell` is in. */
  lineOf(cell: MatrixCell, dimension: MatrixDimension) {
    var i = this.blocks.indexOf(cell);
    return dimension === 'row'
      ? Math.floor(i / this.columns)
      : i % this.columns;
  }
  lineCount(dimension: MatrixDimension) {
    return dimension === 'row' ? this.rows() : this.columns;
  }
  /** The cells of a row or column. */
  line(dimension: MatrixDimension, index: number) {
    return this.blocks.filter(
      (cell) => this.lineOf(cell, dimension) === index
    );
  }
  /** Adds an empty row or column before the one at `index`, or at the end. */
  insertLine(dimension: MatrixDimension, index: number, cursor: Cursor) {
    var row = dimension === 'row';
    var count = row ? this.columns : this.rows();
    // Where the first new cell goes, and how far on each next one is, with
    // those before it in place.
    var at = row ? index * this.columns : index;
    var step = row ? 1 : this.columns + 1;
    for (var n = 0; n < count; n += 1, at += step) {
      var cell = new MatrixCell();
      var next = this.blocks[at];
      cell.adopt(this, this.blocks[at - 1] || 0, next || 0);
      this.grid.insertBefore(
        matrixCellElement(cell),
        next ? next.domFrag().oneElement() : null
      );
      this.blocks.splice(at, 0, cell);
      cell.blur(cursor);
    }
    if (!row) this.columns += 1;
    this.resized();
  }
  /** Removes a row or column, which the cursor must not be in. */
  removeLine(dimension: MatrixDimension, index: number) {
    var removed = this.line(dimension, index);
    this.blocks = this.blocks.filter((cell) => removed.indexOf(cell) < 0);
    removed.forEach((cell) => cell.remove());
    if (dimension === 'column') this.columns -= 1;
    this.resized();
  }
  private resized() {
    this.linkColumns();
    this.layOut();
    this.bubble(function (node) {
      node.reflow();
      return undefined;
    });
  }
}

function matrixCellElement(cell: MathBlock) {
  return h.block('span', { class: 'mq-matrix-cell mq-non-leaf' }, cell);
}

class MatrixCell extends MathBlock {
  parent: Matrix;
  ariaLabel = 'cell';

  write(cursor: Cursor, ch: string) {
    if (ch === ',') this.goToNext('column', cursor);
    else if (ch === ';') this.goToNext('row', cursor);
    else super.write(cursor, ch);
  }
  /** To the next cell of the row, or the start of the next row, made if there is none. */
  private goToNext(dimension: MatrixDimension, cursor: Cursor) {
    var matrix = this.parent;
    var next = matrix.lineOf(this, dimension) + 1;
    cursor.clearSelection();
    if (next === matrix.lineCount(dimension)) {
      matrix.insertLine(dimension, next, cursor);
    }
    var acrossTo = dimension === 'row' ? 0 : matrix.lineOf(this, 'row');
    cursor.insAtRightEnd(matrix.line(dimension, next)[acrossTo]);
  }

  /** Removes the row or column this cell is in, the cursor going to the one before it, or else after. */
  removeLine(dimension: MatrixDimension, cursor: Cursor) {
    var matrix = this.parent;
    var index = matrix.lineOf(this, dimension);
    var across = matrix.line(dimension, index).indexOf(this);
    cursor.insAtRightEnd(
      matrix.line(dimension, index > 0 ? index - 1 : 1)[across]
    );
    matrix.removeLine(dimension, index);
  }

  deleteOutOf(dir: Direction, cursor: Cursor) {
    var matrix = this.parent;
    if (dir === L && matrix.isEmpty()) {
      cursor.insRightOf(matrix);
      cursor[L] = matrix.remove()[L];
      return;
    }
    if (dir === L) {
      var dimensions: MatrixDimension[] = ['row', 'column'];
      for (var i = 0; i < dimensions.length; i += 1) {
        var line = matrix.line(
          dimensions[i],
          matrix.lineOf(this, dimensions[i])
        );
        if (
          matrix.lineCount(dimensions[i]) > 1 &&
          line.every((cell) => cell.isEmpty())
        ) {
          return this.removeLine(dimensions[i], cursor);
        }
      }
    }
    this.moveOutOf(dir, cursor);
  }
}

/** Adds (by 1) a row or column after the one the cursor is in, or removes (by
 *  -1) that one; nothing outside a matrix, or if it's the only one. */
function resizeMatrix(cursor: Cursor, dimension: MatrixDimension, by: 1 | -1) {
  var node: NodeRef = cursor.parent;
  while (node && !(node instanceof MatrixCell)) node = node.parent;
  if (!node) return;
  var cell = node as MatrixCell;
  var matrix = cell.parent;
  if (by < 0) {
    if (matrix.lineCount(dimension) > 1) cell.removeLine(dimension, cursor);
    return;
  }
  var index = matrix.lineOf(cell, dimension);
  var across = matrix.line(dimension, index).indexOf(cell);
  matrix.insertLine(dimension, index + 1, cursor);
  cursor.insAtRightEnd(matrix.line(dimension, index + 1)[across]);
}

LatexCmds.begin = LatexCmds.matrix = () => new Matrix();
