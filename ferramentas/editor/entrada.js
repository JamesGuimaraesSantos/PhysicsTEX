// Tudo o que o PhysicsTEX usa do CodeMirror 6, exposto como window.CM.
export { EditorState, EditorSelection, Compartment, StateEffect, StateField, Prec, RangeSetBuilder, Text, Transaction, Annotation } from '@codemirror/state';
export { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor,
  rectangularSelection, crosshairCursor, highlightSpecialChars, Decoration, ViewPlugin, WidgetType, gutter, GutterMarker,
  scrollPastEnd, hoverTooltip, showTooltip, tooltips, placeholder } from '@codemirror/view';
export { defaultKeymap, history, historyKeymap, indentWithTab, indentMore, indentLess, insertTab, toggleComment,
  undo, redo, selectLine, cursorLineDown, cursorLineUp, insertNewlineAndIndent, indentSelection } from '@codemirror/commands';
export { StreamLanguage, syntaxHighlighting, HighlightStyle, bracketMatching, indentOnInput, foldGutter, foldKeymap,
  foldService, indentUnit, codeFolding, foldAll, unfoldAll, syntaxTree, LanguageSupport, indentService, getIndentation } from '@codemirror/language';
export { stex } from '@codemirror/legacy-modes/mode/stex';
export { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap, acceptCompletion, completionStatus,
  startCompletion, closeCompletion, snippetCompletion, snippet, nextSnippetField, prevSnippetField, hasNextSnippetField,
  hasPrevSnippetField, clearSnippet, moveCompletionSelection, insertCompletionText, pickedCompletion,
  selectedCompletion } from '@codemirror/autocomplete';
export { search, searchKeymap, highlightSelectionMatches, openSearchPanel, closeSearchPanel, gotoLine, SearchQuery,
  setSearchQuery, findNext, findPrevious, replaceNext, replaceAll, selectNextOccurrence } from '@codemirror/search';
export { linter, setDiagnostics, lintGutter, lintKeymap, forEachDiagnostic, diagnosticCount } from '@codemirror/lint';
export { tags } from '@lezer/highlight';
