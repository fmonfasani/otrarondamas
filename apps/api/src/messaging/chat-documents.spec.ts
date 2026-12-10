import { DOCX, isServableChatFile, sniffChatFile, XLSX } from './chat-files';

/** A minimal Office file: the ZIP signature and the entry names the sniffer looks for. */
const office = (...entries: string[]) =>
  Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(entries.join('\0'))]);

describe('chat documents (composer stage 1)', () => {
  it('accepts Word and Excel by their parts', () => {
    const docx = office('[Content_Types].xml', 'word/document.xml');
    const xlsx = office('[Content_Types].xml', 'xl/workbook.xml');
    expect(sniffChatFile(docx, { name: 'Presupuesto.DOCX' })).toMatchObject({
      mimeType: DOCX,
      ext: 'docx',
      type: 'FILE',
    });
    expect(sniffChatFile(xlsx, { name: 'lista.xlsx' })).toMatchObject({ mimeType: XLSX });
    expect(isServableChatFile(DOCX)).toBe(true);
  });

  it('refuses macros, a renamed zip and a workbook named as a document', () => {
    const macro = office('[Content_Types].xml', 'word/document.xml', 'word/vbaProject.bin');
    expect(sniffChatFile(macro, { name: 'a.docx' })).toBeNull();
    expect(sniffChatFile(office('virus.exe'), { name: 'a.docx' })).toBeNull();
    const xlsx = office('[Content_Types].xml', 'xl/workbook.xml');
    expect(sniffChatFile(xlsx, { name: 'a.docx' })).toBeNull();
    expect(sniffChatFile(office('[Content_Types].xml'), { name: 'a.zip' })).toBeNull();
  });

  it('accepts UTF-8 text and CSV only by name, never binary', () => {
    expect(
      sniffChatFile(Buffer.from('producto;precio\nyerba;3500\n'), { name: 'p.csv' }),
    ).toMatchObject({
      mimeType: 'text/csv',
    });
    expect(sniffChatFile(Buffer.from('hola ñandú'), { name: 'nota.txt' })).toMatchObject({
      mimeType: 'text/plain',
    });
    expect(sniffChatFile(Buffer.from('hola'), { name: 'nota.html' })).toBeNull();
    expect(sniffChatFile(Buffer.from([0x68, 0x00, 0x69]), { name: 'a.txt' })).toBeNull();
    expect(sniffChatFile(Buffer.from([0xc3, 0x28]), { name: 'a.txt' })).toBeNull();
    // Without a name (product photos, link previews) only media and PDF are recognized.
    expect(sniffChatFile(Buffer.from('hola'))).toBeNull();
  });
});
