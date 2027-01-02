import React, { useEffect, useRef } from 'react';
import { monaco, CITRU_THEME, languageForPath } from './monacoSetup';
import type { ActiveFile } from './IDELayout';

interface MonacoPaneProps {
    activeFile: ActiveFile;
    openFiles: ActiveFile[];
    wordWrap: boolean;
    onSave: (content: string) => Promise<boolean> | boolean | void;
    onFileDirtyChange: (path: string, dirty: boolean) => void;
    onCursorChange: (line: number, col: number) => void;
    saveRef: React.MutableRefObject<(() => void) | null>;
}

/**
 * Monaco editor surface. One model per open file, so switching tabs keeps
 * unsaved edits, undo history and cursor state per file; closing a tab
 * disposes its model.
 */
const MonacoPane: React.FC<MonacoPaneProps> = ({
    activeFile, openFiles, wordWrap, onSave, onFileDirtyChange, onCursorChange, saveRef,
}) => {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
    const modelsRef = useRef(new Map<string, monaco.editor.ITextModel>());
    const savedRef = useRef(new Map<string, string>());
    const propsRef = useRef({ onSave, onFileDirtyChange, onCursorChange });
    propsRef.current = { onSave, onFileDirtyChange, onCursorChange };
    const activePathRef = useRef(activeFile.path);
    activePathRef.current = activeFile.path;

    const getOrCreateModel = (file: ActiveFile) => {
        let model = modelsRef.current.get(file.path);
        if (!model || model.isDisposed()) {
            const uri = monaco.Uri.parse(`citrusaas:///${file.path.split('/').map(encodeURIComponent).join('/')}`);
            model = monaco.editor.getModel(uri) || monaco.editor.createModel(file.content, languageForPath(file.path), uri);
            modelsRef.current.set(file.path, model);
            if (!savedRef.current.has(file.path)) savedRef.current.set(file.path, file.content);
            model.onDidChangeContent(() => {
                const dirty = model!.getValue() !== savedRef.current.get(file.path);
                propsRef.current.onFileDirtyChange(file.path, dirty);
            });
        }
        return model;
    };

    const saveActive = async () => {
        const editor = editorRef.current;
        const model = editor?.getModel();
        if (!editor || !model) return;
        const path = activePathRef.current;
        const content = model.getValue();
        const ok = await propsRef.current.onSave(content);
        if (ok !== false) {
            savedRef.current.set(path, content);
            propsRef.current.onFileDirtyChange(path, false);
        }
    };
    saveRef.current = () => { void saveActive(); };

    // Create the editor once.
    useEffect(() => {
        if (!hostRef.current) return;
        const editor = monaco.editor.create(hostRef.current, {
            theme: CITRU_THEME,
            automaticLayout: true,
            fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: 13.5,
            lineHeight: 22,
            tabSize: 2,
            insertSpaces: true,
            detectIndentation: false,
            autoIndent: 'advanced',
            formatOnPaste: false,
            minimap: { enabled: true, scale: 1, showSlider: 'mouseover' },
            lineNumbers: 'on',
            renderLineHighlight: 'line',
            bracketPairColorization: { enabled: true },
            guides: { indentation: true, bracketPairs: true, highlightActiveIndentation: true },
            wordWrap: wordWrap ? 'on' : 'off',
            scrollBeyondLastLine: false,
            smoothScrolling: true,
            cursorBlinking: 'smooth',
            'semanticHighlighting.enabled': true,
            padding: { top: 12, bottom: 12 },
            scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
        });
        editorRef.current = editor;

        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => { void saveActive(); });
        const cursorSub = editor.onDidChangeCursorPosition((e) => {
            propsRef.current.onCursorChange(e.position.lineNumber, e.position.column);
        });
        // Share the current selection with the AI panel as context.
        const selectionSub = editor.onDidChangeCursorSelection((e) => {
            const model = editor.getModel();
            const text = model && !e.selection.isEmpty() ? model.getValueInRange(e.selection) : '';
            window.dispatchEvent(new CustomEvent('editorSelection', { detail: text }));
        });
        // AI "Apply to file" replaces the model even when it was dirty.
        const onAiApply = (e: Event) => {
            const { path, content } = (e as CustomEvent).detail || {};
            const model = modelsRef.current.get(path);
            if (model && !model.isDisposed() && typeof content === 'string') {
                savedRef.current.set(path, content);
                model.setValue(content);
                propsRef.current.onFileDirtyChange(path, false);
            }
        };
        window.addEventListener('aiApplyFile', onAiApply);

        return () => {
            cursorSub.dispose();
            selectionSub.dispose();
            window.removeEventListener('aiApplyFile', onAiApply);
            editor.dispose();
            editorRef.current = null;
            for (const model of modelsRef.current.values()) model.dispose();
            modelsRef.current.clear();
            savedRef.current.clear();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Word wrap toggle.
    useEffect(() => {
        editorRef.current?.updateOptions({ wordWrap: wordWrap ? 'on' : 'off' });
    }, [wordWrap]);

    // Dispose models for closed tabs; sync externally-reloaded content for
    // clean (non-dirty) open files.
    useEffect(() => {
        const openPaths = new Set(openFiles.map((f) => f.path));
        for (const [path, model] of [...modelsRef.current.entries()]) {
            if (!openPaths.has(path)) {
                model.dispose();
                modelsRef.current.delete(path);
                savedRef.current.delete(path);
            }
        }
        for (const file of openFiles) {
            const model = modelsRef.current.get(file.path);
            if (model && !model.isDisposed()
                && model.getValue() === savedRef.current.get(file.path)
                && file.content !== model.getValue()) {
                savedRef.current.set(file.path, file.content);
                model.setValue(file.content);
                onFileDirtyChange(file.path, false);
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openFiles]);

    // Switch the visible model when the active tab changes.
    useEffect(() => {
        const editor = editorRef.current;
        if (!editor) return;
        const model = getOrCreateModel(activeFile);
        if (editor.getModel() !== model) editor.setModel(model);
        const pos = editor.getPosition();
        onCursorChange(pos?.lineNumber ?? 1, pos?.column ?? 1);
        editor.focus();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeFile.path]);

    return <div ref={hostRef} className="min-h-0 min-w-0 flex-1" aria-label={`Editor for ${activeFile.name}`} />;
};

export default MonacoPane;
