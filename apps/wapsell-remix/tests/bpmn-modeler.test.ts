import { describe, expect, it } from 'vitest';
import { EMPTY_BPMN } from '../app/components/platform/BpmnModeler';

describe('BPMN modeler starting diagram', () => {
  it('meets the API upload rules: BPMN namespace, definitions, a process, no DOCTYPE', () => {
    expect(EMPTY_BPMN).toContain('http://www.omg.org/spec/BPMN/20100524/MODEL');
    expect(EMPTY_BPMN).toMatch(/<([\w-]+:)?definitions[\s>]/);
    expect(EMPTY_BPMN).toMatch(/<([\w-]+:)?process[\s>]/);
    expect(EMPTY_BPMN).not.toMatch(/<!DOCTYPE|<!ENTITY/i);
    expect(EMPTY_BPMN.split('\n')).toHaveLength(13);
  });

  it('carries its diagram layout, so it opens drawn', () => {
    expect(EMPTY_BPMN).toContain('<bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1">');
  });
});
