import { test, expect } from '@playwright/test';
import ts from 'typescript';
import { resolve } from 'node:path';
import { docsData } from '../src/data/docsData';

test('standalone documentation examples compile against installed packages', () => {
  const examples = new Map<string, string>();
  const sections = docsData.flatMap((group) => group.sections);
  for (const [id, marker] of [
    ['quickstart', 'function Notepad'],
    ['quickstart', 'Missing notepad markup'],
    ['element-registration', 'instance.registerElements'],
    ['vanilla-route-persistence', 'function onRouteChange'],
    ['react-hooks', 'function CustomVideo'],
    ['electron-recipe', 'registerPipItUpWindowHandler'],
    ['electron-recipe', 'attachPipItUpWindowHooks'],
    ['registry-api', 'registerPip('],
    ['react-hooks', 'function Player()'],
    ['monaco-recipe', 'function MonacoDemo'],
    ['tiptap-recipe', 'function TiptapDemo'],
    ['nextjs-recipe', 'function ClientOnlyButton'],
    ['electron-recipe', 'function FloatingPanel'],
  ]) {
    const section = sections.find((entry) => entry.id === id)!;
    const blocks = Array.from(section.content.matchAll(/<pre[^>]*><code>([\s\S]*?)<\/code><\/pre>/g));
    const source = blocks.find((block) => block[1].includes(marker))![1]
      .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
    expect(source).not.toMatch(/<PipTrigger>\s*<button/);
    const mainProcess = source.includes('@pip-it-up/core/electron');
    const context = mainProcess ? `
      import type { WindowOpenDetails, WindowOpenResult } from '@pip-it-up/core/electron';
      declare const mainWindow: { webContents: {
        setWindowOpenHandler(handler: (details: WindowOpenDetails) => WindowOpenResult): void;
      } };
    ` : '';
    examples.set(resolve(`${id}-${examples.size}.tsx`), context + source);
  }

  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  };
  const host = ts.createCompilerHost(options);
  const readFile = host.readFile;
  host.readFile = (path) => examples.get(path) ?? readFile(path);
  const program = ts.createProgram([...examples.keys()], options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  expect(ts.formatDiagnostics(diagnostics, host)).toBe('');
});
