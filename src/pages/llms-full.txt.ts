import type { APIRoute } from 'astro';
import TurndownService from 'turndown';
import { docsData } from '../data/docsData';

export const GET: APIRoute = ({ site, url }) => {
  const docsUrl = new URL('/docs', site ?? url);
  const markdown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
  markdown.addRule('headings', {
    filter: ['h3', 'h4'],
    replacement: (content, node) => `\n\n${node.nodeName === 'H3' ? '####' : '#####'} ${content}\n\n`,
  });
  markdown.addRule('property', {
    filter: 'dt',
    replacement: (content) => `\n\n**${content}**\n\n`,
  });
  markdown.addRule('metadata', {
    filter: (node) => node.nodeName === 'SPAN' && node.parentNode?.nodeName === 'DD',
    replacement: (content) => `\n- ${content}\n`,
  });
  // Keep a label with each value, including cells containing unions with pipes.
  markdown.addRule('rows', {
    filter: 'tr',
    replacement: (_, node) => {
      const row = node as HTMLTableRowElement;
      if (row.parentNode?.nodeName === 'THEAD') return '';
      const headers = row.closest('table')!.querySelectorAll('th');
      const cells = Array.from(row.querySelectorAll('td'), (cell, index) => {
        const label = headers[index]?.textContent || 'Feature';
        return `- **${label}** ${markdown.turndown(cell.innerHTML)}`;
      });
      return `\n\n${cells.join('\n')}\n\n`;
    },
  });

  const chapters = docsData.map(({ title, sections }) => {
    const articles = sections.map((section) => {
      const content = markdown.turndown(section.content.replaceAll('href="#', `href="${docsUrl}#`));
      return `### [${section.title}](${docsUrl}#${section.id})\n\n${section.summary}\n\n${content}`;
    });
    return [`## ${title}`, ...articles].join('\n\n');
  });

  return new Response(['# pip-it-up', ...chapters].join('\n\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
