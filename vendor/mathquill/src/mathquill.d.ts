declare namespace MathQuill {
  /** The global MathQuill object */
  interface MathQuill {
    getInterface(version: 1): v1.API;
    getInterface(version: 2): v1.API;
    getInterface(version: 3): v3.API;
  }

  type Direction = -1 | 1;

  namespace v3 {
    type HandlersWithDirection = v1.HandlersWithDirection;
    type HandlersWithoutDirection = v1.HandlersWithoutDirection;
    type HandlerOptions = v1.HandlerOptions<BaseMathQuill>;
    type EmbedOptions = v1.EmbedOptions;
    type EmbedOptionsData = v1.EmbedOptionsData;

    type Config = Omit<v1.Config, 'substituteKeyboardEvents' | 'handlers'> & {
      handlers?: HandlerOptions;
    };

    type ExportedLatexSelection = {
      latex: string;
      startIndex: number;
      endIndex: number;
    };

    interface BaseMathQuill {
      id: number;
      data: { [key: string]: any };
      revert: () => HTMLElement;
      reflow: () => void;
      el: () => HTMLElement;
      getAriaLabel(): string;
      html: () => string;
      mathspeak: () => string;
      text(): string;
      selection(selection: ExportedLatexSelection): this;
      selection(): ExportedLatexSelection;
      domNodeToSpan(dom: Element): ExportedLatexSelection | undefined;
      //chainable methods
      config(opts: Config): this;
      latex(latex: string): this;
      latex(): string;
      setAriaLabel(str: string): this;
      blur(): this;
      focus(): this;
      select(): this;
    }

    interface EditableMathQuill extends BaseMathQuill {
      moveToRightEnd: () => EditableMathQuill;
      moveToLeftEnd: () => EditableMathQuill;
      cmd: (latex: string) => EditableMathQuill;
      write: (latex: string) => EditableMathQuill;
      keystroke: (key: string, evt?: KeyboardEvent) => EditableMathQuill;
      typedText: (text: string) => EditableMathQuill;
      clearSelection: () => EditableMathQuill;
      getAriaPostLabel: () => string;
      setAriaPostLabel: (str: string, timeout?: number) => EditableMathQuill;
      ignoreNextMousedown: (func: () => boolean) => EditableMathQuill;
      clickAt: (x: number, y: number, el: HTMLElement) => EditableMathQuill;
      isUserSelecting: () => boolean;
      /** formpad: what surrounds the cursor (services/cursorContext.ts). */
      cursorContext: () => CursorContext;
      /**
       * formpad: whether all of `latex` can be read. If not, `write` writes
       * nothing, but still deletes the selection.
       */
      canRead: (latex: string) => boolean;
      /**
       * formpad: the size of the innermost matrix the cursor is in; null
       * outside one (commands/math/matrix.ts).
       */
      matrixSize: () => { rows: number; columns: number } | null;
      /**
       * formpad: changes the size of that matrix, or outside one, puts in an
       * empty matrix that size.
       */
      setMatrixSize: (rows: number, columns: number) => EditableMathQuill;
    }

    // formpad: what surrounds the cursor, from MathQuill's tree.
    interface CursorLetter {
      ch: string;
      /** The letter's rendered element, e.g. to line a popup up with. */
      el: HTMLElement;
    }
    interface CursorCall {
      /** The recognised name's letters right before the `(`; empty if none. */
      name: CursorLetter[];
      /** Commas before the cursor inside the parentheses, at their level. */
      argIndex: number;
    }
    interface CursorContext {
      /** The ( … ) groups around the cursor, innermost first. */
      calls: CursorCall[];
      /** The run of letters right before the cursor, in order. */
      lettersBefore: CursorLetter[];
      /** Whether a letter follows the cursor (it is inside a word). */
      letterAfter: boolean;
    }

    interface API {
      (el: HTMLElement): BaseMathQuill | null;

      StaticMath(el: null | undefined): null;
      StaticMath(el: HTMLElement, config?: Config): BaseMathQuill;

      MathField(el: null | undefined): null;
      MathField(el: HTMLElement, config?: Config): EditableMathQuill;

      InnerMathField(el: null | undefined): null;
      InnerMathField(el: HTMLElement, config?: Config): EditableMathQuill;

      TextField?: {
        (el: null | undefined): null;
        (el: HTMLElement, config?: Config): EditableMathQuill;
      };

      L: -1;
      R: 1;
      config(options: Config): void;
      registerEmbed(
        name: string,
        options: (data: v1.EmbedOptionsData) => v1.EmbedOptions
      ): void;
    }
  }

  namespace v1 {
    interface Config<$ = DefaultJquery> {
      ignoreNextMousedown?: (_el: MouseEvent) => boolean;
      substituteTextarea?: () => HTMLElement;
      substituteKeyboardEvents?: (
        textarea: $,
        controller: unknown
      ) => {
        select: (text: string) => void;
      };

      restrictMismatchedBrackets?: boolean | 'none';
      typingSlashCreatesNewFraction?: boolean;
      charsThatBreakOutOfSupSub?: string;
      sumStartsWithNEquals?: boolean;
      autoSubscriptNumerals?: boolean;
      supSubsRequireOperand?: boolean;
      spaceBehavesLikeTab?: boolean;
      typingAsteriskWritesTimesSymbol?: boolean;
      typingSlashWritesDivisionSymbol?: boolean;
      typingPercentWritesPercentOf?: boolean;
      resetCursorOnBlur?: boolean | undefined;
      tabindex?: number;
      leftRightIntoCmdGoes?: 'up' | 'down';
      enableDigitGrouping?: boolean;
      tripleDotsAreEllipsis?: boolean;
      mouseEvents?: boolean;
      maxDepth?: number;
      disableCopyPaste?: boolean;
      statelessClipboard?: boolean;
      onPaste?: () => void;
      onCut?: () => void;
      overridePaste?: (event?: ClipboardEvent) => boolean;
      overrideCopy?: (event?: ClipboardEvent) => boolean;
      overrideCut?: (event?: ClipboardEvent) => boolean;
      overrideTypedText?: (text: string) => void;
      overrideKeystroke?: (key: string, event: KeyboardEvent) => void;
      autoOperatorNames?: string;
      infixOperatorNames?: string;
      prefixOperatorNames?: string;
      autoCommands?: string;
      logAriaAlerts?: boolean;
      autoParenthesizedFunctions?: string;
      quietEmptyDelimiters?: string;
      disableAutoSubstitutionInSubscripts?: boolean | { except: string };
      interpretTildeAsSim?: boolean;
      handlers?: HandlerOptions<BaseMathQuill<$>>;
      askIfShouldIgnoreMousemove?: (
        evt: MouseEvent,
        rootElt: HTMLElement
      ) => boolean;
    }

    interface Handler<MQClass> {
      (mq: MQClass): void;
      (dir: Direction, mq: MQClass): void;
    }

    type HandlersWithDirection = 'moveOutOf' | 'deleteOutOf' | 'selectOutOf';
    type HandlersWithoutDirection =
      | 'reflow'
      | 'enter'
      | 'upOutOf'
      | 'downOutOf'
      | 'edited'
      | 'edit'
      // formpad: after anything that may have moved the cursor (services/cursorContext.ts)
      | 'cursorMove';
    type HandlerOptions<MQClass = unknown> = Partial<
      {
        [K in HandlersWithDirection]: (dir: Direction, mq: MQClass) => void;
      } & {
        [K in HandlersWithoutDirection]: (mq: MQClass) => void;
      }
    >;
    type HandlerName = keyof HandlerOptions;

    interface BaseMathQuill<$ = DefaultJquery> {
      id: number;
      data: { [key: string]: any };
      revert: () => $;
      latex(latex: string): void;
      latex(): string;
      reflow: () => void;
      el: () => HTMLElement;
      getAriaLabel: () => string;
      setAriaLabel: (str: string) => void;
      html: () => string;
      mathspeak: () => string;
      text(): string;
      blur: () => void;
      focus: () => void;
    }

    interface EditableMathQuill extends BaseMathQuill {
      select: () => void;
      moveToRightEnd: () => void;
      cmd: (latex: string) => void;
      write: (latex: string) => void;
      keystroke: (key: string, evt?: KeyboardEvent) => void;
      typedText: (text: string) => void;
      clearSelection: () => void;
      getAriaPostLabel: () => string;
      setAriaPostLabel: (str: string, timeout?: number) => void;
      ignoreNextMousedown: (func: () => boolean) => void;
      clickAt: (x: number, y: number, el: HTMLElement) => void;
    }

    interface EmbedOptions {
      latex?: () => string;
      text?: () => string;
      htmlString?: string;
    }
    type EmbedOptionsData = any;

    interface API {
      (el: HTMLElement): BaseMathQuill | null;

      StaticMath(el: null | undefined): null;
      StaticMath(el: HTMLElement, config?: Config): BaseMathQuill;

      MathField(el: null | undefined): null;
      MathField(el: HTMLElement, config?: Config): EditableMathQuill;

      InnerMathField(el: null | undefined): null;
      InnerMathField(el: HTMLElement, config?: Config): EditableMathQuill;

      TextField?: {
        (el: null | undefined): null;
        (el: HTMLElement, config?: Config): EditableMathQuill;
      };

      L: -1;
      R: 1;
      config(options: Config): void;
      registerEmbed(
        name: string,
        options: (data: EmbedOptionsData) => EmbedOptions
      ): void;
    }
  }

  interface DefaultJquery {
    (el: HTMLElement): DefaultJquery;
    length: number;
    [index: number]: HTMLElement | undefined;
  }
}
