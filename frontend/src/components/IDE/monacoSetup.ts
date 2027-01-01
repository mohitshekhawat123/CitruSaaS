// Monaco (the VS Code editor core), bundled locally — no CDN at runtime.
// Only the languages CitruSaaS projects actually use are registered, and
// this module is lazy-loaded with the IDE editor pane so landing/dashboard
// visitors never download it.
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/editor/edcore.main';

// Rich language services (IntelliSense, diagnostics, semantic tokens)
import 'monaco-editor/esm/vs/language/typescript/monaco.contribution';
import 'monaco-editor/esm/vs/language/json/monaco.contribution';
import 'monaco-editor/esm/vs/language/css/monaco.contribution';
import 'monaco-editor/esm/vs/language/html/monaco.contribution';

// Syntax highlighting for the rest
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution';
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution';
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution';
import 'monaco-editor/esm/vs/basic-languages/java/java.contribution';
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution';
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution';
import 'monaco-editor/esm/vs/basic-languages/html/html.contribution';
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution';
import 'monaco-editor/esm/vs/basic-languages/scss/scss.contribution';
import 'monaco-editor/esm/vs/basic-languages/less/less.contribution';
import 'monaco-editor/esm/vs/basic-languages/shell/shell.contribution';
import 'monaco-editor/esm/vs/basic-languages/yaml/yaml.contribution';
import 'monaco-editor/esm/vs/basic-languages/dockerfile/dockerfile.contribution';
import 'monaco-editor/esm/vs/basic-languages/sql/sql.contribution';
import 'monaco-editor/esm/vs/basic-languages/php/php.contribution';
import 'monaco-editor/esm/vs/basic-languages/go/go.contribution';
import 'monaco-editor/esm/vs/basic-languages/rust/rust.contribution';
import 'monaco-editor/esm/vs/basic-languages/xml/xml.contribution';
import 'monaco-editor/esm/vs/basic-languages/ini/ini.contribution';
import 'monaco-editor/esm/vs/basic-languages/graphql/graphql.contribution';

import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import CssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import HtmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';

self.MonacoEnvironment = {
    getWorker(_workerId: string, label: string) {
        switch (label) {
            case 'typescript':
            case 'javascript':
                return new TsWorker();
            case 'json':
                return new JsonWorker();
            case 'css':
            case 'scss':
            case 'less':
                return new CssWorker();
            case 'html':
            case 'handlebars':
            case 'razor':
                return new HtmlWorker();
            default:
                return new EditorWorker();
        }
    },
};

// Let JS files use JSX and don't flag missing node_modules types as errors —
// project dependencies live on the server, not in the browser.
const tsDefaults = monaco.languages.typescript.typescriptDefaults;
const jsDefaults = monaco.languages.typescript.javascriptDefaults;
for (const defaults of [tsDefaults, jsDefaults]) {
    defaults.setCompilerOptions({
        target: monaco.languages.typescript.ScriptTarget.ESNext,
        module: monaco.languages.typescript.ModuleKind.ESNext,
        moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
        jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
        allowJs: true,
        allowNonTsExtensions: true,
        esModuleInterop: true,
        strict: false,
    });
    defaults.setDiagnosticsOptions({
        noSemanticValidation: true,
        noSyntaxValidation: false,
    });
    defaults.setEagerModelSync(true);
}

export const CITRU_THEME = 'citrusaas-dark';

// VS Code Dark+ token colours on the CitruSaaS canvas (#0B0F14 / #111827),
// so imports, keywords, strings and logic are easy to tell apart.
monaco.editor.defineTheme(CITRU_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
        { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'C586C0' },
        { token: 'keyword.control', foreground: 'C586C0' },
        { token: 'storage', foreground: '569CD6' },
        { token: 'string', foreground: 'CE9178' },
        { token: 'string.escape', foreground: 'D7BA7D' },
        { token: 'number', foreground: 'B5CEA8' },
        { token: 'regexp', foreground: 'D16969' },
        { token: 'type', foreground: '4EC9B0' },
        { token: 'type.identifier', foreground: '4EC9B0' },
        { token: 'class', foreground: '4EC9B0' },
        { token: 'interface', foreground: '4EC9B0' },
        { token: 'namespace', foreground: '4EC9B0' },
        { token: 'function', foreground: 'DCDCAA' },
        { token: 'method', foreground: 'DCDCAA' },
        { token: 'variable', foreground: '9CDCFE' },
        { token: 'variable.parameter', foreground: '9CDCFE' },
        { token: 'property', foreground: '9CDCFE' },
        { token: 'parameter', foreground: '9CDCFE' },
        { token: 'constant', foreground: '4FC1FF' },
        { token: 'enumMember', foreground: '4FC1FF' },
        { token: 'operator', foreground: 'D4D4D4' },
        { token: 'delimiter', foreground: 'D4D4D4' },
        { token: 'tag', foreground: '569CD6' },
        { token: 'attribute.name', foreground: '9CDCFE' },
        { token: 'attribute.value', foreground: 'CE9178' },
        { token: 'metatag', foreground: '569CD6' },
        { token: 'key', foreground: '9CDCFE' },
        { token: 'value', foreground: 'CE9178' },
        { token: 'invalid', foreground: 'F44747' },
    ],
    colors: {
        'editor.background': '#0B0F14',
        'editor.foreground': '#D4D4D4',
        'editorLineNumber.foreground': '#475569',
        'editorLineNumber.activeForeground': '#CBD5E1',
        'editorCursor.foreground': '#F97316',
        'editor.selectionBackground': '#264F78',
        'editor.inactiveSelectionBackground': '#1E3A5F',
        'editor.lineHighlightBackground': '#111827',
        'editorIndentGuide.background1': '#1F2937',
        'editorIndentGuide.activeBackground1': '#334155',
        'editorWhitespace.foreground': '#263449',
        'editorBracketMatch.background': '#2A1A08',
        'editorBracketMatch.border': '#F97316',
        'editorGutter.background': '#0B0F14',
        'editorWidget.background': '#111827',
        'editorWidget.border': '#263449',
        'editorSuggestWidget.background': '#111827',
        'editorSuggestWidget.border': '#263449',
        'editorSuggestWidget.selectedBackground': '#2A1A08',
        'editorHoverWidget.background': '#111827',
        'editorHoverWidget.border': '#263449',
        'minimap.background': '#0D1219',
        'scrollbarSlider.background': '#26344988',
        'scrollbarSlider.hoverBackground': '#334155AA',
        'scrollbarSlider.activeBackground': '#F9731688',
        'editor.findMatchBackground': '#F9731655',
        'editor.findMatchHighlightBackground': '#F9731622',
    },
});

const EXTENSION_LANGUAGES: Record<string, string> = {
    ts: 'typescript', mts: 'typescript', cts: 'typescript',
    tsx: 'typescript',
    js: 'javascript', mjs: 'javascript', cjs: 'javascript',
    jsx: 'javascript',
    json: 'json', jsonc: 'json',
    html: 'html', htm: 'html',
    css: 'css', scss: 'scss', less: 'less',
    md: 'markdown', mdx: 'markdown',
    py: 'python',
    java: 'java',
    cpp: 'cpp', cc: 'cpp', cxx: 'cpp', c: 'cpp', h: 'cpp', hpp: 'cpp',
    sh: 'shell', bash: 'shell', zsh: 'shell',
    yml: 'yaml', yaml: 'yaml',
    sql: 'sql',
    php: 'php',
    go: 'go',
    rs: 'rust',
    xml: 'xml', svg: 'xml',
    ini: 'ini', env: 'ini', toml: 'ini',
    graphql: 'graphql', gql: 'graphql',
    txt: 'plaintext',
};

const FILENAME_LANGUAGES: Record<string, string> = {
    '.env': 'ini',
    '.env.example': 'ini',
    '.gitignore': 'ini',
    '.dockerignore': 'ini',
    'dockerfile': 'dockerfile',
    'makefile': 'plaintext',
    'readme.md': 'markdown',
};

export function languageForPath(path: string): string {
    const name = (path.split('/').pop() || '').toLowerCase();
    if (FILENAME_LANGUAGES[name]) return FILENAME_LANGUAGES[name];
    if (name.startsWith('.env')) return 'ini';
    if (name.startsWith('dockerfile')) return 'dockerfile';
    const ext = name.includes('.') ? name.split('.').pop() || '' : '';
    return EXTENSION_LANGUAGES[ext] || 'plaintext';
}

export { monaco };
