/** The formpad logo, as it sits in a top left corner: one drawing for each theme, of which one shows. */
export default function Wordmark() {
  return (
    <>
      <img src="/brand/formpad-wordmark-light.svg" alt="formpad" draggable={false} className="h-5 w-auto select-none dark:hidden" />
      <img src="/brand/formpad-wordmark-dark.svg" alt="formpad" draggable={false} className="hidden h-5 w-auto select-none dark:block" />
    </>
  );
}
