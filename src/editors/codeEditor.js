import { EditorView, basicSetup } from 'codemirror';
import { EditorState, Compartment } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { xml } from '@codemirror/lang-xml';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { markdown } from '@codemirror/lang-markdown';
import { sql } from '@codemirror/lang-sql';
import { getExtension } from '../utils/fileTypes.js';

export class CodeEditorController {
  constructor(container, onChange) {
    this.container = container;
    this.onChange = onChange;
    this.langComp = new Compartment();
    this.themeComp = new Compartment();
    this.wrapComp = new Compartment();
    this.isDark = true;
    this.isWrapped = true;

    this.view = new EditorView({
      state: EditorState.create({
        doc: '',
        extensions: [
          basicSetup,
          this.langComp.of([]),
          this.themeComp.of(oneDark),
          this.wrapComp.of(EditorView.lineWrapping),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && this.onChange) {
              this.onChange(update.state.doc.toString());
            }
          })
        ]
      }),
      parent: this.container
    });
  }

  getLanguageExtension(filename) {
    const ext = getExtension(filename);
    switch (ext) {
      case 'html':
      case 'htm':
      case 'svg':
        return html();
      case 'css':
      case 'scss':
      case 'less':
        return css();
      case 'js':
      case 'mjs':
      case 'cjs':
      case 'jsx':
        return javascript({ jsx: true });
      case 'ts':
      case 'tsx':
        return javascript({ typescript: true, jsx: ext === 'tsx' });
      case 'json':
        return json();
      case 'xml':
      case 'gradle':
        return xml();
      case 'py':
        return python();
      case 'java':
      case 'kt':
      case 'kts':
        return java();
      case 'md':
      case 'markdown':
        return markdown();
      case 'sql':
        return sql();
      default:
        return [];
    }
  }

  setDocument(content, filename) {
    const current = this.view.state.doc.toString();
    this.view.dispatch({
      changes: { from: 0, to: current.length, insert: content || '' },
      effects: this.langComp.reconfigure(this.getLanguageExtension(filename))
    });
  }

  getValue() {
    return this.view.state.doc.toString();
  }

  insertAtCursor(text) {
    const sel = this.view.state.selection.main;
    this.view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: text },
      selection: { anchor: sel.from + text.length },
      scrollIntoView: true
    });
    this.view.focus();
  }

  toggleTheme(isDark) {
    this.isDark = isDark;
    this.view.dispatch({
      effects: this.themeComp.reconfigure(isDark ? oneDark : [])
    });
  }

  toggleWrap() {
    this.isWrapped = !this.isWrapped;
    this.view.dispatch({
      effects: this.wrapComp.reconfigure(this.isWrapped ? EditorView.lineWrapping : [])
    });
    return this.isWrapped;
  }

  findNext(query) {
    if (!query) return false;
    const text = this.getValue();
    const cursor = this.view.state.selection.main.to;
    let idx = text.toLowerCase().indexOf(query.toLowerCase(), cursor);
    if (idx === -1) {
      idx = text.toLowerCase().indexOf(query.toLowerCase(), 0);
    }
    if (idx !== -1) {
      this.view.dispatch({
        selection: { anchor: idx, head: idx + query.length },
        scrollIntoView: true
      });
      this.view.focus();
      return true;
    }
    return false;
  }

  replaceOne(query, replacement) {
    if (!query) return false;
    const sel = this.view.state.selection.main;
    const selectedText = this.view.state.sliceDoc(sel.from, sel.to);
    if (selectedText.toLowerCase() === query.toLowerCase()) {
      this.view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: replacement }
      });
    }
    return this.findNext(query);
  }

  replaceAll(query, replacement) {
    if (!query) return 0;
    const text = this.getValue();
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'gi');
    const matches = text.match(regex);
    if (!matches) return 0;
    const updated = text.replace(regex, replacement);
    this.view.dispatch({
      changes: { from: 0, to: text.length, insert: updated }
    });
    return matches.length;
  }
}
