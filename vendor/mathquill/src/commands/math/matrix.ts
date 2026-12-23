// formpad (not upstream): a matrix, an editable grid of cells in square
// brackets, as `\begin{bmatrix}1&2\\ 3&4\end{bmatrix}`.
//
// - Arrows and Tab go from cell to cell, along a row and on to the next; Up and
//   Down stay in the column.
// - Typing `,` goes to the next cell of the row and `;` to the next row,
//   adding a column or a row at the end, so `1,2;3,4` types a matrix.
// - Backspace in an empty cell removes its row, or else its column, if all of
//   that is empty; an empty matrix goes whole.
// - setMatrixSize, for the app's size grid, puts in a matrix of a size, or
//   changes the size of the one the cursor is in.

type MatrixDimension = 'row' | 'column';

class Matrix extends DelimsNode {
  /** The cells, row by row. */
  blocks: MatrixCell[];
  columns: number;
  private grid: HTMLElement;
  /** How many cells to start with. */
  private cellCount: number;

  constructor(rows: number, columns: number) {
    super();
    this.columns = columns;
    this.cellCount = rows * columns;
  }

  numBlocks() {
    return this.blocks ? this.blocks.length : this.cellCount;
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
  // What changes the size, below, does it with these two, then calls resized()
  // once: each call is an edit, and so an undo step.
  private addLine(dimension: MatrixDimension, cursor: Cursor) {
    var row = dimension === 'row';
    var count = row ? this.columns : this.rows();
    // Where the first new cell goes, and how far on each next one is, with
    // those before it in place.
    var at = row ? this.blocks.length : this.columns;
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
  }
  /** Removes a row or column, which the cursor must not be in. */
  private removeLine(dimension: MatrixDimension, index: number) {
    var removed = this.line(dimension, index);
    this.blocks = this.blocks.filter((cell) => removed.indexOf(cell) < 0);
    removed.forEach((cell) => cell.remove());
    if (dimension === 'column') this.columns -= 1;
  }
  /** Adds an empty row or column at the end. */
  grow(dimension: MatrixDimension, cursor: Cursor) {
    this.addLine(dimension, cursor);
    this.resized();
  }
  /** Removes the row or column `cell` is in, the cursor going to the one before it, or else after. */
  removeLineOf(cell: MatrixCell, dimension: MatrixDimension, cursor: Cursor) {
    var index = this.lineOf(cell, dimension);
    var across = this.line(dimension, index).indexOf(cell);
    var beside = this.line(dimension, index > 0 ? index - 1 : 1);
    cursor.insAtRightEnd(beside[across]);
    this.removeLine(dimension, index);
    this.resized();
  }
  /** Adds or removes rows and columns at the end; the cursor, in `cell`, stays
   *  there, or goes to the nearest cell left. */
  resize(rows: number, columns: number, cell: MatrixCell, cursor: Cursor) {
    var row = Math.min(this.lineOf(cell, 'row'), rows - 1);
    var column = Math.min(this.lineOf(cell, 'column'), columns - 1);
    var nearest = this.blocks[row * this.columns + column];
    if (nearest !== cell) cursor.insAtRightEnd(nearest);
    this.setLineCount('row', rows, cursor);
    this.setLineCount('column', columns, cursor);
    this.resized();
  }
  private setLineCount(
    dimension: MatrixDimension,
    count: number,
    cursor: Cursor
  ) {
    while (this.lineCount(dimension) < count) {
      this.addLine(dimension, cursor);
    }
    while (this.lineCount(dimension) > count) {
      this.removeLine(dimension, this.lineCount(dimension) - 1);
    }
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
    cursor.clearSelection().show();
    if (next === matrix.lineCount(dimension)) {
      matrix.grow(dimension, cursor);
    }
    var acrossTo = dimension === 'row' ? 0 : matrix.lineOf(this, 'row');
    cursor.insAtRightEnd(matrix.line(dimension, next)[acrossTo]);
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
          return matrix.removeLineOf(this, dimensions[i], cursor);
        }
      }
    }
    this.moveOutOf(dir, cursor);
  }
}

/** The cell the cursor is in, of the innermost matrix around it. */
function matrixCellAround(cursor: Cursor): MatrixCell | undefined {
  var node: NodeRef = cursor.parent;
  while (node && !(node instanceof MatrixCell)) node = node.parent;
  return node ? (node as MatrixCell) : undefined;
}

/** Gives the matrix the cursor is in this many rows and columns, or outside
 *  one, puts in an empty matrix that size, over any selection. */
function setMatrixSize(cursor: Cursor, rows: number, columns: number) {
  var cell = matrixCellAround(cursor);
  if (cell) {
    cursor.clearSelection().show();
    cell.parent.resize(rows, columns, cell, cursor);
  } else if (!cursor.isTooDeep()) {
    var matrix = new Matrix(rows, columns);
    if (cursor.selection) matrix.replaces(cursor.replaceSelection());
    matrix.createLeftOf(cursor.show());
  }
}

LatexCmds.begin = LatexCmds.matrix = () => new Matrix(2, 2);
