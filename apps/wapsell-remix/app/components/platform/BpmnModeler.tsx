import { useEffect, useRef, useState } from 'react';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 7 (D-GD-5: bpmn-js, Owner 2026-12-08) — a BPMN 2.0 modeler
 * (or viewer) on the page. bpmn-js only runs in the browser, so it is loaded on mount and never
 * on the server. Its licence requires the bpmn.io watermark to stay fully visible: nothing in this
 * component is drawn over the canvas.
 */

// OMG BPMN 2.0 XML namespace identifiers (they name the vocabulary; nothing is fetched from them).
const NS_MODEL = 'http://www.omg.org/spec/BPMN/20100524/MODEL'; // NOSONAR
const NS_DI = 'http://www.omg.org/spec/BPMN/20100524/DI'; // NOSONAR
const NS_DC = 'http://www.omg.org/spec/DD/20100524/DC'; // NOSONAR

/** A minimal valid diagram to start a process from scratch. */
export const EMPTY_BPMN = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  `<bpmn:definitions xmlns:bpmn="${NS_MODEL}" xmlns:bpmndi="${NS_DI}" xmlns:dc="${NS_DC}" id="Definitions_1" targetNamespace="https://wapsell.com/bpmn">`,
  '  <bpmn:process id="Process_1" isExecutable="false">',
  '    <bpmn:startEvent id="StartEvent_1" />',
  '  </bpmn:process>',
  '  <bpmndi:BPMNDiagram id="BPMNDiagram_1">',
  '    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">',
  '      <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1">',
  '        <dc:Bounds x="180" y="160" width="36" height="36" />',
  '      </bpmndi:BPMNShape>',
  '    </bpmndi:BPMNPlane>',
  '  </bpmndi:BPMNDiagram>',
  '</bpmn:definitions>',
].join(String.fromCharCode(10));

interface Instance {
  importXML(xml: string): Promise<{ warnings: unknown[] }>;
  saveXML(options: { format: boolean }): Promise<{ xml?: string }>;
  get(name: 'canvas'): { zoom(level: 'fit-viewport'): void };
  destroy(): void;
}

export function BpmnModeler({
  xml,
  readOnly = false,
  onSave,
  saving = false,
}: Readonly<{ xml: string; readOnly?: boolean; onSave?: (xml: string) => void; saving?: boolean }>) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<Instance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState(0);
  const [ready, setReady] = useState(false);
  const [autoLayout, setAutoLayout] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      // Modeler edits; NavigatedViewer only shows (pan and zoom).
      const mod = readOnly ? await import('bpmn-js/lib/NavigatedViewer') : await import('bpmn-js/lib/Modeler');
      if (cancelled || !host.current) return;
      const Ctor = mod.default as unknown as new (options: { container: HTMLElement }) => Instance;
      const bpmn = new Ctor({ container: host.current });
      instance.current = bpmn;
      try {
        let result;
        try {
          result = await bpmn.importXML(xml);
          setAutoLayout(false);
        } catch (first) {
          // A valid BPMN may carry no diagram (DI is optional): lay it out instead of failing.
          if (!(first instanceof Error) || !/no diagram to display/i.test(first.message)) throw first;
          const { layoutProcess } = await import('bpmn-auto-layout');
          result = await bpmn.importXML(await layoutProcess(xml));
          setAutoLayout(true);
        }
        if (cancelled) return;
        setWarnings(result.warnings.length);
        bpmn.get('canvas').zoom('fit-viewport');
        setError(null);
        setReady(true);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'No se pudo abrir el diagrama');
      }
    };
    void load();
    return () => {
      cancelled = true;
      instance.current?.destroy();
      instance.current = null;
      setReady(false);
    };
  }, [xml, readOnly]);

  const save = async () => {
    if (!instance.current || !onSave) return;
    const { xml: out } = await instance.current.saveXML({ format: true });
    if (out) onSave(out);
  };

  return (
    <div className="grid gap-2">
      <div
        ref={host}
        className="h-[480px] w-full overflow-hidden rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)]"
        aria-label={readOnly ? 'Diagrama BPMN' : 'Modelador BPMN'}
        role="application"
      />
      {error && <p role="alert" className="text-sm font-medium">No se pudo abrir el diagrama: {error}</p>}
      {autoLayout && (
        <p className="text-xs text-[color:var(--text-secondary)]">
          El archivo no traía las posiciones del dibujo: se acomodó automáticamente.
          {readOnly ? ' Abrilo en el modelador y guardalo para conservar este dibujo.' : ' Al guardar, la versión nueva lo conserva.'}
        </p>
      )}
      {warnings > 0 && <p className="text-xs text-[color:var(--text-secondary)]">El diagrama se abrió con {warnings} advertencias del formato.</p>}
      {!readOnly && onSave && (
        <div>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!ready || saving}
            className="rounded-full bg-[color:var(--action-primary)] px-5 py-2 text-sm font-semibold text-[color:var(--on-action-primary)] disabled:opacity-60"
          >
            {saving ? 'Guardando…' : 'Guardar como versión nueva'}
          </button>
        </div>
      )}
    </div>
  );
}
