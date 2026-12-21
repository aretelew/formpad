'use client';

// Asked once after signing in on a device that already has sheets: add them
// to the account, or keep them on this device only. It can't be dismissed
// without an answer, since sync waits for it (lib/sync/account.ts).

import QuestionDialog, { Answer } from './QuestionDialog';
import { answerImport } from './sheetSync';

export default function ImportSheetsDialog({ count }: { count: number | null }) {
  const one = count === 1;
  return (
    <QuestionDialog open={count !== null} title={`Add ${one ? '1 sheet' : `${count} sheets`} from this device to your account?`}
      actions={<>
        <Answer onClick={() => answerImport(false)}>Keep on this device only</Answer>
        <Answer tone="primary" onClick={() => answerImport(true)}>Add to account</Answer>
      </>}>
      {one
        ? 'It was made here before you signed in. Added, it is saved to your account and shows up on your other devices. Kept on this device only, it is set aside and comes back when you sign out.'
        : 'They were made here before you signed in. Added, they are saved to your account and show up on your other devices. Kept on this device only, they are set aside and come back when you sign out.'}
    </QuestionDialog>
  );
}
