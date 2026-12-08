/** bpmn-auto-layout (bpmn.io, MIT) ships no types: it lays out a BPMN 2.0 XML that has no diagram (DI). */
declare module 'bpmn-auto-layout' {
  export function layoutProcess(xml: string): Promise<string>;
}
