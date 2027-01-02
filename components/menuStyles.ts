// How a small menu looks: a sheet's (SheetsSidebar.tsx) and the top bar's (MoreMenu.tsx);
// and a tooltip: an error's reason (ResultView.tsx) and a variable's value (VariableMarks.tsx).

export const MENU_POPUP = 'min-w-36 rounded-md border border-border bg-popover p-1 text-sm shadow-xl outline-none max-h-(--available-height) overflow-y-auto';
/** An item. Its label goes in an element of its own: after an icon, a bare one starts
 *  with a space, and typing its first letter wouldn't find it. */
export const MENU_ITEM = 'flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 outline-none data-[highlighted]:bg-foreground/[0.07]';

export const TOOLTIP_POPUP = 'rounded-md border bg-popover px-2.5 py-1.5 text-sm text-popover-foreground shadow-md';
