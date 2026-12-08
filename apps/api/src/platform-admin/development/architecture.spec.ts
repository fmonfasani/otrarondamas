import { BadRequestException } from '@nestjs/common';
import { assertBpmn } from './architecture.service';

const NS = 'http://www.omg.org/spec/BPMN/20100524/MODEL'; // NOSONAR — XML namespace identifier
const valid = `<?xml version="1.0"?><bpmn:definitions xmlns:bpmn="${NS}" id="d"><bpmn:process id="p" /></bpmn:definitions>`;

describe('BPMN 2.0 upload check', () => {
  it('accepts a BPMN document with definitions and a process', () => {
    expect(assertBpmn(`  ${valid}  `)).toBe(valid);
    expect(assertBpmn(valid.replace(/bpmn:/g, ''))).toBeTruthy(); // default namespace prefix
  });

  it('refuses anything else', () => {
    expect(() => assertBpmn('<html><body>no</body></html>')).toThrow(BadRequestException);
    expect(() => assertBpmn(valid.replace(NS, 'http://example.test'))).toThrow(BadRequestException);
    expect(() => assertBpmn(valid.replace('<bpmn:process id="p" />', ''))).toThrow(
      BadRequestException,
    );
  });

  it('refuses DOCTYPE and entities', () => {
    expect(() => assertBpmn(`<!DOCTYPE x [<!ENTITY a "b">]>${valid}`)).toThrow(/DOCTYPE/);
  });
});
