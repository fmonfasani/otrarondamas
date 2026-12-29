import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyleKit } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { MAIL_FONTS, MAIL_SIZES } from '~/utils/platform-mail';

/**
 * SSD-MAIL-001 v0.4 — the mail editor: format, fonts, sizes, color, lists, quote, links and
 * alignment. What is written goes in a hidden field as HTML; the API keeps only its allowed list
 * of tags and styles, whatever the browser sends.
 */
type Props = {
  /** The form field that carries the HTML. */
  name: string;
  label: string;
  /** What the editor starts with (signature, quoted mail). */
  initialHtml: string;
  /** When it changes, the editor starts again from `initialHtml` if nothing was written yet. */
  resetKey?: string;
  minHeight?: string;
};

const tool =
  'rounded-lg border border-[color:var(--border-default)] px-2 py-1 text-sm aria-pressed:bg-[color:var(--text-primary)] aria-pressed:text-[color:var(--surface-card)]';
const select = 'rounded-lg border border-[color:var(--border-default)] px-2 py-1 text-sm';

export function MailEditor({
  name,
  label,
  initialHtml,
  resetKey,
  minHeight = '12rem',
}: Readonly<Props>) {
  const [html, setHtml] = useState(initialHtml);
  const [touched, setTouched] = useState(false);
  const labelId = useId();
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        code: false,
        codeBlock: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: 'https',
          protocols: ['http', 'https', 'mailto'],
        },
      }),
      TextStyleKit.configure({ lineHeight: false }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ],
    content: initialHtml,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-labelledby': labelId,
        class: 'mail-editor max-w-none rounded-b-xl px-3 py-2 focus:outline-none',
        style: `min-height:${minHeight}`,
      },
    },
    onUpdate: ({ editor: current }) => {
      setHtml(current.getHTML());
      setTouched(true);
    },
  });

  // Another mailbox chosen: its signature replaces the first one, while nothing was written.
  useEffect(() => {
    if (!editor || touched) return;
    editor.commands.setContent(initialHtml, { emitUpdate: false });
    setHtml(initialHtml);
  }, [resetKey, editor]);

  return (
    <div className="grid gap-1 text-sm">
      <span id={labelId}>{label}</span>
      <div className="rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)]">
        {editor ? <Toolbar editor={editor} /> : null}
        <EditorContent editor={editor} />
        {editor ? null : <div className="px-3 py-2" style={{ minHeight }} aria-hidden="true" />}
      </div>
      <input type="hidden" name={name} value={html} />
    </div>
  );
}

function Toolbar({ editor }: Readonly<{ editor: Editor }>) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      link: e.isActive('link'),
      font: (e.getAttributes('textStyle').fontFamily as string | undefined) ?? '',
      size: (e.getAttributes('textStyle').fontSize as string | undefined) ?? '',
      color: (e.getAttributes('textStyle').color as string | undefined) ?? '#1f2937',
      align:
        (['left', 'center', 'right'] as const).find((a) => e.isActive({ textAlign: a })) ?? 'left',
    }),
  });
  const chain = () => editor.chain().focus();
  const toggleLink = () => {
    if (state.link) {
      chain().extendMarkRange('link').unsetLink().run();
      return;
    }
    const href = globalThis.prompt('Dirección del enlace (https://… o mailto:…)')?.trim();
    if (!href) return;
    if (!/^(https?:\/\/|mailto:)/i.test(href)) {
      globalThis.alert('El enlace tiene que empezar con https:// o mailto:');
      return;
    }
    chain().extendMarkRange('link').setLink({ href }).run();
  };
  return (
    <div
      role="toolbar"
      aria-label="Formato"
      className="flex flex-wrap items-center gap-1 border-b border-[color:var(--border-default)] p-2"
    >
      <label className="sr-only" htmlFor={`${editor.instanceId}-font`}>
        Tipografía
      </label>
      <select
        id={`${editor.instanceId}-font`}
        className={select}
        value={state.font}
        onChange={(event) =>
          event.target.value
            ? chain().setFontFamily(event.target.value).run()
            : chain().unsetFontFamily().run()
        }
      >
        <option value="">Tipografía</option>
        {MAIL_FONTS.map(([value, text]) => (
          <option key={value} value={value} style={{ fontFamily: value }}>
            {text}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor={`${editor.instanceId}-size`}>
        Tamaño
      </label>
      <select
        id={`${editor.instanceId}-size`}
        className={select}
        value={state.size}
        onChange={(event) =>
          event.target.value
            ? chain().setFontSize(event.target.value).run()
            : chain().unsetFontSize().run()
        }
      >
        <option value="">Tamaño</option>
        {MAIL_SIZES.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      <Tool label="Negrita" pressed={state.bold} onClick={() => chain().toggleBold().run()}>
        <strong>N</strong>
      </Tool>
      <Tool label="Cursiva" pressed={state.italic} onClick={() => chain().toggleItalic().run()}>
        <em>K</em>
      </Tool>
      <Tool
        label="Subrayado"
        pressed={state.underline}
        onClick={() => chain().toggleUnderline().run()}
      >
        <u>S</u>
      </Tool>
      <Tool label="Tachado" pressed={state.strike} onClick={() => chain().toggleStrike().run()}>
        <s>T</s>
      </Tool>
      <label className={`${tool} flex items-center gap-1`} title="Color del texto">
        <span className="sr-only">Color del texto</span>
        <span aria-hidden="true">A</span>
        <input
          type="color"
          className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
          value={state.color}
          onChange={(event) => chain().setColor(event.target.value).run()}
        />
      </label>
      <Tool
        label="Lista con viñetas"
        pressed={state.bullet}
        onClick={() => chain().toggleBulletList().run()}
      >
        •
      </Tool>
      <Tool
        label="Lista numerada"
        pressed={state.ordered}
        onClick={() => chain().toggleOrderedList().run()}
      >
        1.
      </Tool>
      <Tool label="Cita" pressed={state.quote} onClick={() => chain().toggleBlockquote().run()}>
        ❝
      </Tool>
      <Tool
        label={state.link ? 'Quitar enlace' : 'Enlace'}
        pressed={state.link}
        onClick={toggleLink}
      >
        🔗
      </Tool>
      {(
        [
          ['left', 'Alinear a la izquierda', '⇤'],
          ['center', 'Centrar', '↔'],
          ['right', 'Alinear a la derecha', '⇥'],
        ] as const
      ).map(([align, text, mark]) => (
        <Tool
          key={align}
          label={text}
          pressed={state.align === align}
          onClick={() => chain().setTextAlign(align).run()}
        >
          {mark}
        </Tool>
      ))}
      <Tool label="Quitar formato" onClick={() => chain().unsetAllMarks().clearNodes().run()}>
        ⌫
      </Tool>
    </div>
  );
}

function Tool({
  label,
  pressed,
  onClick,
  children,
}: Readonly<{ label: string; pressed?: boolean; onClick: () => void; children: ReactNode }>) {
  return (
    <button
      type="button"
      className={tool}
      aria-label={label}
      title={label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      onClick={onClick}
    >
      <span aria-hidden="true">{children}</span>
    </button>
  );
}
