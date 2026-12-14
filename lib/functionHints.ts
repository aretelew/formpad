type FunctionSignature = {
  name: string;
  params: string[];
  // How many leading params a call needs before it can be evaluated; the rest
  // are optional (round's places) or extra values (mean's value2).
  required: number;
};

const FUNCTION_SIGNATURES: FunctionSignature[] = [
  { name: 'nCr', params: ['n', 'r'], required: 2 },
  { name: 'nPr', params: ['n', 'r'], required: 2 },
  { name: 'mean', params: ['value1', 'value2'], required: 1 },
  { name: 'stdev', params: ['value1', 'value2'], required: 2 },
  { name: 'stdevp', params: ['value1', 'value2'], required: 1 },
  { name: 'round', params: ['value', 'places'], required: 1 },
  { name: 'floor', params: ['value'], required: 1 },
  { name: 'ceil', params: ['value'], required: 1 },
  { name: 'solve', params: ['equation', 'variable'], required: 2 },
  { name: 'simplify', params: ['expression'], required: 1 },
  { name: 'factor', params: ['expression'], required: 1 },
  { name: 'expand', params: ['expression'], required: 1 },
];

export type ParameterHint = {
  // The parameters still to show, in order.
  params: string[];
  // The hint carries on inside a call the user opened ("nCr(" + "n, r)"),
  // rather than following a bare function name ("nCr" + "(n, r)").
  continuesCall: boolean;
  // At least one argument is typed, so the hint starts with a comma.
  afterArgument: boolean;
  // Enough arguments are typed to evaluate the call.
  canEvaluate: boolean;
};

function compactLatex(latex: string) {
  return latex.replace(/\s+/g, '');
}

function endsWithName(text: string, name: string) {
  const lower = text.toLowerCase();
  const nameLower = name.toLowerCase();
  return lower.endsWith(`\\operatorname{${nameLower}}`) || lower.endsWith(nameLower);
}

// The call the input ends in: the innermost bracket still open at the end
// ("nCr(5"), or else a bracket pair that closes at the very end ("nCr\left(5\right)",
// MathQuill's form, whose closing bracket may only be a placeholder). Brackets
// are matched, so "x(round(" ends in x's call and "round(3)+1" in none.
function trailingCall(compact: string) {
  type Open = { start: number; contentStart: number };
  const stack: Open[] = [];
  let lastPair: { start: number; args: string; end: number } | null = null;

  for (let i = 0; i < compact.length; ) {
    const open = compact.startsWith('\\left(', i) ? 6 : compact[i] === '(' ? 1 : 0;
    const close = compact.startsWith('\\right)', i) ? 7 : compact[i] === ')' ? 1 : 0;
    if (open) {
      stack.push({ start: i, contentStart: i + open });
      i += open;
    } else if (close) {
      const opened = stack.pop();
      if (opened) lastPair = { start: opened.start, args: compact.slice(opened.contentStart, i), end: i + close };
      i += close;
    } else {
      i++;
    }
  }

  const innermostOpen = stack.at(-1);
  if (innermostOpen) {
    return { before: compact.slice(0, innermostOpen.start), args: compact.slice(innermostOpen.contentStart) };
  }
  if (lastPair && lastPair.end === compact.length) {
    return { before: compact.slice(0, lastPair.start), args: lastPair.args };
  }
  return null;
}

// Commas that separate this call's arguments, not ones inside nested brackets.
function countArgumentCommas(args: string) {
  let depth = 0;
  let commas = 0;
  for (let i = 0; i < args.length; ) {
    for (const [command, step] of [['\\left', 1], ['\\right', -1]] as const) {
      if (args.startsWith(command, i)) {
        depth += step;
        i += command.length;
        // Skip the delimiter after \left or \right: "(", or a command like "\{"
        i += args[i] === '\\' ? 2 : 1;
      }
    }
    const char = args[i];
    if (char === undefined) break;
    if ('({['.includes(char)) depth++;
    else if (')}]'.includes(char)) depth--;
    else if (char === ',' && depth === 0) commas++;
    i++;
  }
  return commas;
}

export function getParameterHint(latex: string): ParameterHint | null {
  const compact = compactLatex(latex);
  if (!compact) return null;

  const call = trailingCall(compact);
  if (call) {
    const signature = FUNCTION_SIGNATURES.find((s) => endsWithName(call.before, s.name));
    if (!signature) return null;
    if (!call.args) {
      return { params: signature.params, continuesCall: true, afterArgument: false, canEvaluate: signature.required === 0 };
    }
    const commas = countArgumentCommas(call.args);
    if (commas >= signature.params.length - 1) return null;
    return {
      params: signature.params.slice(commas + 1),
      continuesCall: true,
      afterArgument: true,
      canEvaluate: commas + 1 >= signature.required,
    };
  }

  const signature = FUNCTION_SIGNATURES.find((s) => endsWithName(compact, s.name));
  if (!signature) return null;
  return { params: signature.params, continuesCall: false, afterArgument: false, canEvaluate: false };
}

// The hint as text: "(n, r)" after a name, "n, r)" or ", r)" inside a call.
export function getFunctionParameterHint(latex: string) {
  const hint = getParameterHint(latex);
  if (!hint) return null;
  const params = hint.params.join(', ');
  if (!hint.continuesCall) return `(${params})`;
  return hint.afterArgument ? `, ${params})` : `${params})`;
}

// LaTeX for rendering a hint with MathQuill, so it looks exactly like the same
// characters typed into the field. The parameters always sit in \left( \right)
// so the brackets are MathQuill's drawn ones; when the hint continues a call,
// the opening bracket belongs to the field and the hint's own is hidden.
export function parameterHintLatex(hint: ParameterHint) {
  return `\\left(${hint.afterArgument ? ',' : ''}${hint.params.join(',')}\\right)`;
}

export const functionOperatorNames = FUNCTION_SIGNATURES.map((signature) => signature.name).join(' ');
