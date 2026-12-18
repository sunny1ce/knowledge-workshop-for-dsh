/** Keep links in slides, notes and course navigation consistent. */
export function demoHref(demo) {
  if (demo.type !== 'html') return `demo.html#${demo.id}`;
  return demo.resources?.length ? `demos/${demo.id}/index.html` : `demos/${demo.id}.html`;
}
