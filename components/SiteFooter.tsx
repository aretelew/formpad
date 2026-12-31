// The dark footer that closes the legal pages: the links and the theme menu
// beside the copyright, over a large, faint formpad mark. The app has none.

import ContactLink from './legal/ContactLink';
import LegalLinks from './legal/LegalLinks';
import ThemeMenu from './ThemeMenu';

const LINK = '-my-2 rounded-sm py-2 text-sm text-white/70 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring';

export default function SiteFooter() {
  return (
    // One length, --footer-mark, is the mark's height and the footer's. The
    // mark's corner is a sixth of it, and the footer's top corners match.
    <footer className="relative overflow-hidden rounded-t-[calc(var(--footer-mark)/6)] bg-[#0e0e11] px-4 text-white [--footer-mark:7rem] sm:px-6 sm:[--footer-mark:max(5.5rem,min(7vw,10rem))] lg:px-8">
      {/* app/icon.svg's letter and cursor, without its tile. */}
      <svg aria-hidden viewBox="8 9 48 46" className="absolute bottom-0 left-0 h-(--footer-mark) w-auto">
        <path className="fill-white/15" d="M17.92 46.1L17.92 31.92L12 31.92L12 27.49L17.92 27.49L17.92 23.69Q17.92 20.87 19.8 19.19Q21.68 17.5 24.77 17.5L31.08 17.5L31.08 21.81L24.89 21.81Q23.95 21.81 23.38 22.34Q22.81 22.87 22.81 23.77L22.81 27.49L31.08 27.49L31.08 31.92L22.81 31.92L22.81 46.1Z" />
        <rect x="35.55" y="13.39" width="16.45" height="37.22" className="fill-primary" />
      </svg>

      <div className="pointer-events-none relative flex h-(--footer-mark) flex-col items-end justify-center gap-2 text-right sm:gap-3">
        {/* On a phone, kept clear of the mark. */}
        <nav aria-label="Footer" className="pointer-events-auto flex max-w-[calc(100%-7rem)] flex-wrap items-center justify-end gap-x-6 gap-y-2 sm:max-w-none">
          <LegalLinks linkClassName={LINK} />
          <ContactLink className={LINK} />
        </nav>
        <div className="pointer-events-auto flex items-center gap-3">
          <ThemeMenu className="-my-1.5 flex size-8 cursor-pointer items-center justify-center rounded-md text-white/50 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-ring" />
          <p className="text-[13px] text-white/50">© {new Date().getFullYear()} formpad</p>
        </div>
      </div>
    </footer>
  );
}
