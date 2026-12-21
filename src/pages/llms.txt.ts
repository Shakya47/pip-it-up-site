import type { APIRoute } from 'astro';
import { docsData } from '../data/docsData';

export const GET: APIRoute = ({ site, url }) => {
  const docsUrl = new URL('/docs', site ?? url);
  const groups = docsData.map(({ title, sections }) =>
    [
      `## ${title}`,
      ...sections.map(({ id, title, summary }) => `- [${title}](${docsUrl}#${id}): ${summary}`),
    ].join('\n')
  );

  const body = [
    '# pip-it-up',
    '> Document Picture-in-Picture toolkit for moving interactive web UI into a floating window.',
    'Use @pip-it-up/core with vanilla JavaScript or @pip-it-up/react for React components and hooks. Start with Quickstart for installation and runnable examples.',
    `[Full documentation with examples and API defaults](${new URL('/llms-full.txt', docsUrl)})`,
    ...groups,
    '## Source and packages\n- [GitHub source](https://github.com/Shakya47/pip-it-up)\n- [Core package](https://www.npmjs.com/package/@pip-it-up/core)\n- [React package](https://www.npmjs.com/package/@pip-it-up/react)',
  ].join('\n\n');

  return new Response(`${body}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
