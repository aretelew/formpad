/** Handlers that make a button act on press without taking focus from the
 *  math field: on pointer down (whose default would move focus), and on a
 *  click with no pointer (detail 0), which is the keyboard's Enter or Space. */
export function pressHandlers(onPress: () => void) {
  return {
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); onPress(); },
    onClick: (e: React.MouseEvent) => { if (e.detail === 0) onPress(); },
  };
}
