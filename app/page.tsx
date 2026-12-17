import Calculator from '@/components/Calculator';

export default function Page() {
  return (
    <div className="relative flex items-center justify-center w-full h-screen p-4">
      {/* Only where it fits beside the 780px calculator, not over it. */}
      <img src="/brand/formpad-wordmark-dark.svg" alt="formpad"
        className="hidden lg:block absolute top-6 left-6 h-5 w-auto select-none" draggable={false} />
      <Calculator />
    </div>
  );
}
