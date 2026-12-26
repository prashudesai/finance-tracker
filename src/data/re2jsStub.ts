/**
 * Stands in for `re2js` in real builds. Firestore brings it, at about 160 KB, only to match text
 * patterns in pipeline queries, which this app never makes. Should one ever be added, this says
 * why it fails; removing the alias in `vite.config.ts` brings the real one back.
 */
export const RE2JS = {
  compile(): never {
    throw new Error('Firestore pattern matching is left out of this build. See re2jsStub.ts.');
  },
};
