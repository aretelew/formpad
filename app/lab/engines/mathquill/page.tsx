import EngineHarness from '../EngineHarness';
import { readParams } from '../shared';

// Embedded by /lab/engines in an iframe; ?font= and ?tex= come from there.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { font, tex } = await readParams(searchParams);
  return <EngineHarness engine="mathquill" font={font} tex={tex} />;
}
