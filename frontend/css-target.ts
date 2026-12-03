// The browsers the stylesheets are minified for (vite build.cssTarget, all three configs). It is es2022's own list, written out so the CSS
// minifier keeps both forms of a prefixed property that some of these browsers know only prefixed (Safari before 18: -webkit-backdrop-filter)
// and others only unprefixed (Chromium: backdrop-filter). A pair must be written prefixed first: lightningcss reads an unprefixed form followed
// by its prefixed twin as one property set twice and keeps only the last (tests/css-build.test.ts).
export const CSS_TARGET = ['chrome94', 'edge94', 'safari16.4', 'ios16.4', 'firefox93', 'opera80'];
