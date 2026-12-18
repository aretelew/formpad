import { notFound } from 'next/navigation';
import SidebarLab from './SidebarLab';

// Lab only: /lab/sidebar in `npm run dev`, a 404 in production builds.
export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <SidebarLab />;
}
