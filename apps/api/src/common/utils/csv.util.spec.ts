import { buildCsv, escapeCsvCell } from './csv.util';

describe('csv.util', () => {
  it('neutralizes Excel formula injection prefixes', () => {
    expect(escapeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-2+3')).toBe("'-2+3");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('produces UTF-8 BOM CSV with escaped quotes and commas', () => {
    const buf = buildCsv(['ID', 'Title'], [['BR-001', 'Approve "PR", > 50,000 ETB']]);
    const text = buf.toString('utf8');
    expect(text.startsWith('\uFEFFID,Title\r\n')).toBe(true);
    expect(text).toContain('"Approve ""PR"", > 50,000 ETB"');
  });
});
