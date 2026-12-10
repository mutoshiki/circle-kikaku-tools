// Ordinary shared projects, entered through the normal registration and Forms UI.
// This catalog only navigates; it never installs data into the current room.
export const SAMPLE_PROJECTS = Object.freeze([
  Object.freeze({ kind: 'form', label: 'フォーム連携', applicants: 25, people: 20, cars: 4,
    description: '実際の応募フォームに25人が回答し、20人を確定した企画です。',
    href: 'https://mutoshiki.github.io/circle-kikaku-tools/?room=E2D46028&view=participants' }),
  Object.freeze({ kind: 'manual', label: '手動登録', applicants: 0, people: 25, cars: 5,
    description: '25人を手動で登録した企画です。応募フォームは使っていません。',
    href: 'https://mutoshiki.github.io/circle-kikaku-tools/?room=FBC8FADC&view=participants' }),
]);

export function legacySampleRedirect(href) {
  const url = new URL(href);
  return url.searchParams.get('debugSample') === 'all-tools' ? SAMPLE_PROJECTS[0].href : null;
}
