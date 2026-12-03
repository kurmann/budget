// The one place where the version is written. index.html (?v=) and package.json must carry the same
// value; a test checks that. It also goes into the cassette as part of "Producer" in bag-info.txt.
export const VERSION = '0.2.0';

// "beta" is a display mark only, shown while the major version is 0. It is never part of the version,
// the tag, the changelog heading or the cassette.
export const PREVIEW = VERSION.startsWith('0.');
export const VERSION_LABEL = `v${VERSION}${PREVIEW ? ' beta' : ''}`;
