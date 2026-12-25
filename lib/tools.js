/* Fren-ly toolbox: reads files, makes files, music and formatted text. Nothing here talks to the internet. */
window.FT = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const xml = s => esc(String(s ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''));
  const dec = u => new TextDecoder().decode(u), enc = s => new TextEncoder().encode(s);

  /* ---------- reading ---------- */
  const unzip = (buf, want) => {
    let total = 0;
    return fflate.unzipSync(new Uint8Array(buf), { filter: f => {
      if (!want.test(f.name)) return false;
      total += f.originalSize; if (total > 8e7) throw Error('too big'); return true; } });
  };
  const dom = s => new DOMParser().parseFromString(s, 'application/xml');
  const kids = (n, name) => [...n.childNodes].filter(x => x.localName === name);
  const all = (n, name) => [...n.getElementsByTagName('*')].filter(x => x.localName === name);

  function docx(buf) {
    const z = unzip(buf, /^word\/(document|footnotes)\.xml$/), para = p => {
      let o = ''; for (const x of p.getElementsByTagName('*')) { if (x.localName === 't') o += x.textContent; else if (x.localName === 'tab') o += '\t'; else if (x.localName === 'br') o += '\n'; }
      const st = all(p, 'pStyle')[0]?.getAttribute('w:val') || '', h = /^Heading([1-6])$/i.exec(st); return (h ? '#'.repeat(+h[1]) + ' ' : all(p, 'numPr').length ? '- ' : '') + o; };
    const walk = b => [...b.childNodes].map(n => n.localName === 'p' ? para(n) : n.localName === 'tbl' ? kids(n, 'tr').map(r => '| ' + kids(r, 'tc').map(c => all(c, 'p').map(para).join(' ').trim()).join(' | ') + ' |').join('\n') : n.localName === 'sdt' ? all(n, 'p').map(para).join('\n') : '').join('\n');
    return Object.values(z).map(u => { const d = dom(dec(u)); return walk(all(d, 'body')[0] || d.documentElement); }).join('\n').replace(/\n{3,}/g, '\n\n');
  }
  function pptx(buf) {
    const z = unzip(buf, /^ppt\/(slides|notesSlides)\/[a-zA-Z]+\d+\.xml$/), num = s => +s.match(/(\d+)\.xml/)[1];
    return Object.keys(z).filter(k => /slides\/slide/.test(k)).sort((a, b) => num(a) - num(b)).map(k => `## Slide ${num(k)}\n` + all(dom(dec(z[k])), 'p').map(p => all(p, 't').map(t => t.textContent).join('')).filter(Boolean).join('\n')).join('\n\n');
  }
  function xlsx(buf) {
    const z = unzip(buf, /^xl\/(workbook|sharedStrings|styles|worksheets\/[^/]+)\.xml$|^xl\/_rels\/workbook\.xml\.rels$/), get = k => z[k] ? dom(dec(z[k])) : null;
    const ss = get('xl/sharedStrings.xml'), str = ss ? all(ss, 'si').map(s => all(s, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')) : [];
    const st = get('xl/styles.xml'), custom = {}; if (st) all(st, 'numFmt').forEach(f => custom[f.getAttribute('numFmtId')] = f.getAttribute('formatCode'));
    const xf = st ? kids(all(st, 'cellXfs')[0] || st, 'xf').map(x => +x.getAttribute('numFmtId')) : [];
    const isDate = s => { const id = xf[s]; return id >= 14 && id <= 22 || id >= 45 && id <= 47 || custom[id] && /[dmyhs]/i.test(custom[id].replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) && !/[#0]/.test(custom[id].replace(/s\.0+|\.0+$/g, '')); };
    const wb = get('xl/workbook.xml'), old = /date1904="(1|true)"/.test(dec(z['xl/workbook.xml'] || new Uint8Array())), rel = {}; all(get('xl/_rels/workbook.xml.rels') || dom('<a/>'), 'Relationship').forEach(r => rel[r.getAttribute('Id')] = r.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/'));
    const col = r => [...r.replace(/\d/g, '')].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
    return all(wb, 'sheet').map(s => {
      const d = get(rel[s.getAttribute('r:id')]); if (!d) return '';
      const rows = all(d, 'row').map(r => { const o = []; kids(r, 'c').forEach((c, i) => {
        const t = (c.getAttribute('t') || '').replace(/^n$/, ''), v = kids(c, 'v')[0]?.textContent ?? '', at = c.getAttribute('r') ? col(c.getAttribute('r')) : i;
        let x = t === 's' ? str[+v] ?? '' : t === 'inlineStr' ? all(c, 't').map(q => q.textContent).join('') : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
        if (!t && v !== '' && isDate(+c.getAttribute('s'))) { const n = new Date(Math.round((+v + (old ? 1462 : 0) - 25569) * 864e5)); if (!isNaN(n)) x = n.toISOString().slice(0, +v % 1 ? 16 : 10).replace('T', ' '); }
        else if (!t && /\.\d{10,}/.test(v)) x = String(+(+v).toPrecision(12));
        o[at] = /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; });
        return Array.from(o, x => x ?? '').join(','); }).filter(r => /[^,]/.test(r));
      return `=== ${s.getAttribute('name')}\n${rows.join('\n')}`; }).filter(Boolean).join('\n\n');
  }
  let pdfLib;
  async function pdf(buf, onPage) {
    pdfLib ??= import('./pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.mjs', document.baseURI).href; return m; });
    const doc = await (await pdfLib).getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise, out = [], n = Math.min(doc.numPages, 300);
    for (let i = 1; i <= n; i++) { onPage?.(i, n); const c = await (await doc.getPage(i)).getTextContent(); let s = '', y = null;
      for (const it of c.items) { if (it.str === undefined) continue; const ny = it.transform[5]; if (y !== null && Math.abs(ny - y) > 3 && !s.endsWith('\n')) s += '\n'; s += it.str + (it.hasEOL ? '\n' : ''); y = ny; } out.push(`[Page ${i}]\n${s.trim()}`); }
    const text = out.join('\n\n'), bare = text.replace(/\[Page \d+\]|\s/g, ''), pages = [];
    if (bare.length < 40 * Math.min(n, 5)) for (let i = 1; i <= Math.min(n, 3); i++) { const p = await doc.getPage(i), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: Math.min(3, 1500 / Math.max(v0.width, v0.height)) }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise; pages.push(await new Promise(r => c.toBlob(r, 'image/jpeg', .85))); }
    const total = doc.numPages; doc.loadingTask?.destroy?.(); return { text: pages.length ? '' : text, pages, total };
  }
  async function shrink(blob, max = 1600) {
    const u = URL.createObjectURL(blob); try { const im = new Image(); im.src = u; await im.decode(); const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, im.naturalWidth * k | 0); c.height = Math.max(1, im.naturalHeight * k | 0); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('image')), 'image/jpeg', .86)); } finally { URL.revokeObjectURL(u); } }
  /* any file -> {kind,text?,blob?,pages?} */
  async function read(f, tell) {
    const n = f.name || '', x = (n.match(/\.(\w+)$/)?.[1] || '').toLowerCase(), t = f.type || '';
    if (f.size > 4e7) throw Error('That file is over 40 MB.');
    if (t.startsWith('image/') && x !== 'svg' || /^(jpe?g|png|webp|gif|heic|heif|bmp|avif)$/.test(x)) return { kind: 'image', blob: await shrink(f).catch(() => { throw Error('This browser cannot open that picture.'); }) };
    if (t.startsWith('audio/') || /^(mp3|m4a|wav|ogg|opus|aac|flac|amr)$/.test(x)) return { kind: 'audio', blob: f };
    if (t.startsWith('video/') || /^(mp4|mov|webm|m4v)$/.test(x)) return { kind: 'video', blob: f };
    const b = await f.arrayBuffer();
    if (x === 'pdf' || t === 'application/pdf') { const p = await pdf(b, (i, m) => tell?.(`page ${i} of ${m}`)).catch(e => { throw Error(e?.name === 'PasswordException' ? 'That PDF has a password. Remove it first.' : 'That PDF would not open.'); }); return { kind: 'pdf', blob: f, ...p }; }
    if (/^(docx|docm|xlsx|xlsm|pptx|pptm)$/.test(x)) { try { return { kind: x[0] === 'x' ? 'sheet' : x[0] === 'p' ? 'slides' : 'doc', text: (x[0] === 'x' ? xlsx : x[0] === 'p' ? pptx : docx)(b) }; } catch { throw Error('That Office file would not open. It may have a password.'); } }
    if (/^(doc|xls|ppt|pages|numbers|key)$/.test(x)) throw Error(`Save the .${x} file as PDF or a newer Office format first.`);
    const u = new Uint8Array(b), s = dec(u); let odd = 0; for (const c of s.slice(0, 4000)) if (c === '\ufffd' || c < ' ' && !'\n\r\t'.includes(c)) odd++;
    if (odd > 40) throw Error("I can't read that kind of file.");
    return { kind: 'text', text: x === 'rtf' ? s.replace(/\\'[0-9a-f]{2}|\\[a-z]+-?\d* ?|[{}]/g, '') : s };
  }
  /* the parts of a long text that matter for the question */
  function pick(text, q, cap) {
    if (text.length <= cap) return text;
    const words = [...new Set((q.toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) || []))], size = 900, parts = []; for (let i = 0; i < text.length; i += size) parts.push(text.slice(i, i + size));
    const rank = parts.map((p, i) => { const l = p.toLowerCase(); return [words.reduce((a, w) => a + (l.includes(w) ? 1 + w.length / 8 : 0), 0) + (i < 2 ? 3 : 0) - i / parts.length, i]; }).sort((a, b) => b[0] - a[0]).slice(0, Math.floor(cap / size)).map(r => r[1]).sort((a, b) => a - b);
    return rank.map((n, i) => (i && rank[i - 1] !== n - 1 ? '\n[...skipped...]\n' : '') + parts[n]).join('') + `\n[Only the most relevant ${Math.round(100 * rank.length / parts.length)}% of this file is shown]`;
  }

  /* ---------- text with formatting ---------- */
  const inline = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,!?:;]|$)/g, '$1<i>$2</i>').replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const cells = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
  /* one parser for the screen, Word and PDF */
  function parse(t) {
    const L = t.replace(/\r/g, '').split('\n'), o = []; let m;
    for (let i = 0; i < L.length; i++) { const l = L[i];
      if (m = /^\s*(```|~~~)/.exec(l)) { const b = []; while (++i < L.length && !L[i].trim().startsWith(m[1])) b.push(L[i]); o.push({ k: 'code', t: b.join('\n') }); }
      else if (m = /^(#{1,6})\s+(.*)/.exec(l)) o.push({ k: 'h', n: m[1].length, t: m[2] });
      else if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?[\s:|-]+\|?\s*$/.test(L[i + 1] || '') && /-/.test(L[i + 1])) { const r = [cells(l)]; i++; while (/^\s*\|.*\|\s*$/.test(L[i + 1] || '')) r.push(cells(L[++i])); o.push({ k: 'table', r }); }
      else if (m = /^(\s*)([-*•]|\d+[.)])\s+(.*)/.exec(l)) o.push({ k: 'li', d: Math.min(3, m[1].length >> 1), num: /\d/.test(m[2]) ? m[2] : '', t: m[3] });
      else if (/^\s*([-*_])\1{2,}\s*$/.test(l)) o.push({ k: 'hr' });
      else if (m = /^>\s?(.*)/.exec(l)) o.push({ k: 'q', t: m[1] });
      else if (l.trim()) { const p = o.at(-1); if (p?.k === 'p' && L[i - 1]?.trim()) p.t += '\n' + l; else o.push({ k: 'p', t: l }); } }
    return o;
  }
  const md = t => parse(t).map(b => b.k === 'code' ? `<pre><code>${esc(b.t)}</code></pre>` : b.k === 'h' ? `<h${Math.min(6, b.n + 2)}>${inline(b.t)}</h${Math.min(6, b.n + 2)}>` : b.k === 'table' ? `<div class="tb"><table>${b.r.map((r, i) => '<tr>' + r.map(c => i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`).join('') + '</tr>').join('')}</table></div>` : b.k === 'li' ? `<div class="li" style="margin-left:${b.d * 18}px"><span>${b.num ? esc(b.num) : '•'}</span><div>${inline(b.t)}</div></div>` : b.k === 'hr' ? '<hr>' : b.k === 'q' ? `<blockquote>${inline(b.t)}</blockquote>` : `<p>${inline(b.t).replace(/\n/g, '<br>')}</p>`).join('');
  const plain = t => t.replace(/[*_`#>|]+/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/ {2,}/g, ' ').trim();
  /* split a reply into talk and things made */
  function blocks(t) {
    const o = [], L = t.split('\n'); let talk = [], m; const flush = () => { if (talk.join('').trim()) o.push({ k: 'md', t: talk.join('\n') }); talk = []; };
    for (let i = 0; i < L.length; i++) { m = /^\s*```(image|html|svg|music|file)\b(.*)$/.exec(L[i]); if (!m) { if (/^\s*```/.test(L[i])) { talk.push(L[i]); while (++i < L.length) { talk.push(L[i]); if (/^\s*```\s*$/.test(L[i])) break; } } else talk.push(L[i]); continue; }
      flush(); const b = []; let open = true; while (++i < L.length) { if (/^\s*```\s*$/.test(L[i])) { open = false; break; } b.push(L[i]); }
      const a = s => new RegExp(s + '\\s*=\\s*["\u201c]([^"\u201d]+)["\u201d]').exec(m[2])?.[1] || ''; o.push({ k: m[1] === 'svg' ? 'html' : m[1], title: a('title'), name: a('name'), body: b.join('\n'), open }); }
    flush(); return o;
  }

  /* ---------- making files ---------- */
  const zip = f => fflate.zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + v)])));
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PK = 'http://schemas.openxmlformats.org/package/2006/';
  const rels = l => `<Relationships xmlns="${PK}relationships">${l.map(([t, g], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${t}" Target="${g}"/>`).join('')}</Relationships>`;
  const types = l => `<Types xmlns="${PK}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${l.map(([p, t]) => `<Override PartName="${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join('')}</Types>`;
  function toDocx(t) {
    const run = (s, p = '') => s.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/).filter(Boolean).map(x => { const b = /^\*\*/.test(x), c = /^`/.test(x), v = b ? x.slice(2, -2) : c ? x.slice(1, -1) : x.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)'); return `<w:r><w:rPr>${b ? '<w:b/><w:bCs/>' : ''}${c ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>' : ''}${p}</w:rPr>${v.split('\n').map((q, i) => (i ? '<w:br/>' : '') + `<w:t xml:space="preserve">${xml(q)}</w:t>`).join('')}</w:r>`; }).join('');
    const P = (s, pp = '', rp = '') => `<w:p><w:pPr>${pp}</w:pPr>${run(s, rp)}</w:p>`, line = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b => `<w:${b} w:val="single" w:sz="4" w:color="999999"/>`).join('');
    const body = parse(t).map(b => b.k === 'h' ? P(b.t, `<w:pStyle w:val="Heading${Math.min(3, b.n)}"/>`) : b.k === 'li' ? P((b.num || '•') + '\u00a0\u00a0' + b.t, `<w:spacing w:after="60"/><w:ind w:left="${360 + b.d * 360}" w:hanging="300"/>`) : b.k === 'code' ? b.t.split('\n').map(l => P(l || ' ', '<w:spacing w:after="0"/>', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/>')).join('') : b.k === 'table' ? `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${line}</w:tblBorders></w:tblPr><w:tblGrid>${b.r[0].map(() => '<w:gridCol/>').join('')}</w:tblGrid>${b.r.map((r, i) => `<w:tr>${b.r[0].map((_, j) => `<w:tc><w:tcPr>${i ? '' : '<w:shd w:val="clear" w:color="auto" w:fill="FFF0C9"/>'}</w:tcPr>${P(i ? r[j] || '' : `**${(r[j] || ' ').replace(/\*/g, '')}**`, '<w:spacing w:after="40"/>')}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl><w:p/>` : b.k === 'hr' ? '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr></w:pPr></w:p>' : P(b.t, b.k === 'q' ? '<w:ind w:left="480"/>' : '')).join('');
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', H = (n, z) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="${z}"/><w:szCs w:val="${z}"/></w:rPr></w:style>`;
    return new Blob([zip({ '[Content_Types].xml': types([['/word/document.xml', 'wordprocessingml.document.main'], ['/word/styles.xml', 'wordprocessingml.styles']]), '_rels/.rels': rels([['officeDocument', 'word/document.xml']]), 'word/_rels/document.xml.rels': rels([['styles', 'styles.xml']]),
      'word/styles.xml': `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Nirmala UI"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${H(1, 36)}${H(2, 29)}${H(3, 25)}</w:styles>`,
      'word/document.xml': `<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1300" w:bottom="1300" w:left="1300" w:header="700" w:footer="700" w:gutter="0"/></w:sectPr></w:body></w:document>` })], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }
  function csv(t) { const R = [[]]; let c = '', q = false; for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"' && !c) q = true; else if (x === ',') { R.at(-1).push(c); c = ''; } else if (x === '\n') { R.at(-1).push(c); c = ''; R.push([]); } else if (x !== '\r') c += x; } R.at(-1).push(c); return R.filter(r => r.some(v => v.trim())); }
  function toXlsx(t) {
    const S = []; let cur = null; for (const l of t.split('\n')) { const m = /^===\s*(.+?)\s*=*$/.exec(l); if (m) S.push(cur = { n: m[1], b: [] }); else { if (!cur) S.push(cur = { n: 'Sheet1', b: [] }); cur.b.push(l); } }
    const seen = new Set(), sheets = S.map(s => { const tb = parse(s.b.join('\n')).find(b => b.k === 'table'), rows = tb ? tb.r : csv(s.b.join('\n')); let n = s.n.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || 'Sheet', k = n, i = 2; while (seen.has(k.toLowerCase())) k = n + ' ' + i++; seen.add(k.toLowerCase()); return { n: k, rows }; }).filter(s => s.rows.length);
    if (!sheets.length) sheets.push({ n: 'Sheet1', rows: [['']] });
    const A = i => { let s = ''; for (i++; i; i = (i - 1) / 26 | 0) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }, M = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const cell = (v, r, c) => { const at = `r="${A(c)}${r + 1}"${r ? '' : ' s="1"'}`, x = v.trim(); return x === '' ? '' : x[0] === '=' && x.length > 1 ? `<c ${at}><f>${xml(x.slice(1))}</f></c>` : /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(x) ? `<c ${at}><v>${x}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`; };
    const f = { '[Content_Types].xml': types([['/xl/workbook.xml', 'spreadsheetml.sheet.main'], ['/xl/styles.xml', 'spreadsheetml.styles'], ...sheets.map((_, i) => [`/xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet'])]), '_rels/.rels': rels([['officeDocument', 'xl/workbook.xml']]), 'xl/_rels/workbook.xml.rels': rels([...sheets.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`]), ['styles', 'styles.xml']]),
      'xl/workbook.xml': `<workbook ${M} xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>`,
      'xl/styles.xml': `<styleSheet ${M}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF0C9"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` };
    sheets.forEach((s, i) => { const w = Math.max(...s.rows.map(r => r.length)); f[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet ${M}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${Array.from({ length: w }, (_, c) => `<col min="${c + 1}" max="${c + 1}" width="${Math.min(50, Math.max(9, ...s.rows.map(r => (r[c]?.[0] === '=' ? 10 : r[c]?.length || 0) + 2)))}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => cell(v, y, x)).join('')}</row>`).join('')}</sheetData></worksheet>`; });
    return new Blob([zip(f)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const printPage = (title, t) => `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>body{font:12pt/1.55 Calibri,"Nirmala UI","Noto Sans",system-ui,sans-serif;color:#111;background:#fff;max-width:180mm;margin:12mm auto;padding:0 5mm}h3{font-size:20pt}h4{font-size:15pt}h3,h4,h5{line-height:1.2;margin:1.1em 0 .4em;break-after:avoid}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:5px 8px;text-align:left;vertical-align:top}th{background:#fff0c9}tr{break-inside:avoid}.li{display:flex;gap:8px;margin:4px 0}pre{white-space:pre-wrap;background:#f4f4f4;padding:10px}@page{margin:14mm}@media print{body{margin:0;max-width:none;padding:0}}</style></head><body>${md(t)}</body></html>`;
  function toFile(name, body) {
    const x = (name.match(/\.(\w+)$/)?.[1] || 'txt').toLowerCase();
    if (x === 'docx' || x === 'doc') return { name: name.replace(/\.doc$/i, '.docx'), blob: toDocx(body) };
    if (x === 'xlsx' || x === 'xls') return { name: name.replace(/\.xls$/i, '.xlsx'), blob: toXlsx(body) };
    if (x === 'pdf') return { name, print: printPage(name.replace(/\.pdf$/i, ''), body) };
    const T = { csv: 'text/csv', html: 'text/html', json: 'application/json', md: 'text/markdown', svg: 'image/svg+xml' }[x] || 'text/plain'; return { name, blob: new Blob([x === 'csv' ? '\ufeff' : '', body], { type: T + ';charset=utf-8' }) };
  }

  /* ---------- music: notes in, a WAV out ---------- */
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const hz = n => { const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(n); return m ? 440 * 2 ** ((NOTE[m[1].toUpperCase()] + (m[2] === '#') - (m[2] === 'b') + 12 * (+m[3] + 1) - 69) / 12) : 0; };
  function score(j) {
    const s = typeof j === 'string' ? JSON.parse(j.slice(j.indexOf('{'), j.lastIndexOf('}') + 1)) : j, beat = 60 / Math.min(220, Math.max(40, +s.bpm || 90)), ev = []; let len = 0;
    const tr = (s.tracks || []).slice(0, 8).map(t => { let at = 0; const l = []; for (const k of String(t.notes || '').match(/\[[^\]]+\]:?[\d./]*|[^\s,|[\]]+/g) || []) { const m = /^(\[[^\]]+\]|[^:]+)(?::([\d.]+)(?:\/(\d+))?)?$/.exec(k); if (!m) continue; const d = Math.min(32, Math.max(.0625, (m[2] ? +m[2] : 1) / (+m[3] || 1))); l.push({ at, d, n: m[1].replace(/[[\]]/g, '').trim().split(/[\s,]+/) }); at += d; if (l.length > 2000) break; } len = Math.max(len, at); return { sound: t.sound || 'piano', vol: Math.min(1, Math.max(.05, +t.vol || .7)), l, at }; });
    if (!len) throw Error('no notes'); len = Math.ceil(len / 4) * 4;
    const times = Math.max(1, Math.min(+s.loop || 1, Math.floor(150 / (len * beat)) || 1));
    for (let r = 0; r < times; r++) for (const t of tr) { if (!t.at) continue; for (let o = 0; o < len - .01; o += Math.ceil(t.at / 4) * 4) for (const e of t.l) if (o + e.at < len) ev.push({ t: (r * len + o + e.at) * beat, d: e.d * beat, n: e.n, s: t.sound, v: t.vol }); }
    return { ev: ev.filter(e => e.t < 180), sec: Math.min(180, len * times * beat) + 2.2, title: s.title || 'Tune' };
  }
  async function music(j, rate = 32000) {
    const { ev, sec, title } = score(j), X = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, Math.ceil(sec * rate), rate), out = X.createDynamicsCompressor(), dry = X.createGain(), wet = X.createGain(), rv = X.createConvolver();
    const ir = X.createBuffer(2, rate * 1.8 | 0, rate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; } rv.buffer = ir; wet.gain.value = .16; dry.gain.value = .55; dry.connect(out); wet.connect(rv); rv.connect(out); out.connect(X.destination);
    const nz = X.createBuffer(1, rate, rate), nd = nz.getChannelData(0); for (let i = 0; i < rate; i++) nd[i] = Math.random() * 2 - 1;
    const env = (t, a, p, h, r) => { const g = X.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p, t + a); g.gain.setTargetAtTime(p * .0001, t + Math.max(a, h), r); g.connect(dry); g.connect(wet); return g; };
    const osc = (ty, f, t, e, to, det = 0) => { const o = X.createOscillator(); o.type = ty; o.frequency.value = f; o.detune.value = det; o.connect(to); o.start(t); o.stop(e); return o; };
    const noise = (t, d, ty, f, p) => { const n = X.createBufferSource(), q = X.createBiquadFilter(), g = env(t, .001, p, .002, d); n.buffer = nz; q.type = ty; q.frequency.value = f; n.connect(q); q.connect(g); n.start(t, Math.random() * .5); n.stop(t + d * 7); };
    for (const { t, d, n, s, v } of ev) for (const k of n) {
      if (/drum|perc|tabla/i.test(s)) { if (/^[KT]/i.test(k)) { const g = env(t, .002, v * (/^T/i.test(k) ? .7 : 1), .01, .09), o = osc('sine', /^T/i.test(k) ? 210 : 130, t, t + .8, g); o.frequency.exponentialRampToValueAtTime(/^T/i.test(k) ? 100 : 42, t + .1); } else if (/^S/i.test(k)) { noise(t, .05, 'highpass', 1400, v * .55); osc('triangle', 190, t, t + .3, env(t, .001, v * .3, .01, .04)); } else if (/^C/i.test(k)) noise(t, .06, 'bandpass', 1300, v * .8); else if (/^O/i.test(k)) noise(t, .1, 'highpass', 7500, v * .28); else if (/^H/i.test(k)) noise(t, .018, 'highpass', 8000, v * .3); continue; }
      const f = hz(k); if (!f) continue; const p = v * .34 / Math.sqrt(n.length), e = t + d + 1.6;
      if (/bass/i.test(s)) { const q = X.createBiquadFilter(); q.frequency.value = 520; q.connect(env(t, .008, p * 1.5, d * .8, .06)); osc('sawtooth', f, t, e, q); osc('sine', f, t, e, q); }
      else if (/pad|string|choir/i.test(s)) { const q = X.createBiquadFilter(); q.frequency.value = 1500; q.connect(env(t, Math.min(.35, d / 3), p * .6, d, .25)); osc('sawtooth', f, t, e, q, -7); osc('sawtooth', f, t, e, q, 7); }
      else if (/flute|whistle|voice/i.test(s)) { const g = env(t, .05, p, d * .92, .07), o = osc('sine', f, t, e, g), l = X.createOscillator(), a = X.createGain(); l.frequency.value = 5.2; a.gain.value = f * .007; l.connect(a); a.connect(o.frequency); l.start(t + .15); l.stop(e); const h = X.createGain(); h.gain.value = .18; h.connect(g); osc('triangle', f * 2, t, e, h); }
      else if (/bell|glock|music ?box/i.test(s)) { osc('sine', f, t, t + 3, env(t, .002, p, .01, .5)); osc('sine', f * 2.76, t, t + 2, env(t, .002, p * .35, .01, .18)); }
      else if (/pluck|guitar|veena|sitar|harp/i.test(s)) { const q = X.createBiquadFilter(); q.Q.value = 2; q.frequency.setValueAtTime(f * 9, t); q.frequency.exponentialRampToValueAtTime(f * 1.5, t + .35); q.connect(env(t, .003, p, .02, .28)); osc('sawtooth', f, t, e + 1, q); }
      else { osc('triangle', f, t, e + 1, env(t, .004, p, .03, Math.min(.7, .2 + d * .3))); osc('sine', f * 2, t, e, env(t, .003, p * .3, .01, .18)); osc('sine', f * 3, t, e, env(t, .003, p * .12, .01, .09)); } }
    const b = await X.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1); let mx = .01; for (let i = 0; i < L.length; i += 3) mx = Math.max(mx, Math.abs(L[i]), Math.abs(R[i])); const k = 29000 / mx;
    const w = new DataView(new ArrayBuffer(44 + L.length * 4)), S = (o, s) => [...s].forEach((c, i) => w.setUint8(o + i, c.charCodeAt(0))); S(0, 'RIFF'); w.setUint32(4, 36 + L.length * 4, true); S(8, 'WAVEfmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, 2, true); w.setUint32(24, rate, true); w.setUint32(28, rate * 4, true); w.setUint16(32, 4, true); w.setUint16(34, 16, true); S(36, 'data'); w.setUint32(40, L.length * 4, true); for (let i = 0; i < L.length; i++) { w.setInt16(44 + i * 4, L[i] * k, true); w.setInt16(46 + i * 4, R[i] * k, true); }
    return { blob: new Blob([w], { type: 'audio/wav' }), title, sec: Math.round(sec), peak: mx };
  }
  /* made pages run sealed: no internet, no access to Fren-ly */
  const sealed = h => { const p = `<meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';img-src data: blob:;media-src data: blob:;font-src data:"><meta name="viewport" content="width=device-width,initial-scale=1">`; return /^\s*<svg/i.test(h) ? `<!DOCTYPE html>${p}<style>body{margin:0;display:grid;place-items:center;min-height:100vh}svg{max-width:100%;max-height:100vh;height:auto}</style>${h}` : /<head[^>]*>/i.test(h) ? h.replace(/<head[^>]*>/i, m => m + p) : /<html[^>]*>/i.test(h) ? h.replace(/<html[^>]*>/i, m => m + p) : `<!DOCTYPE html>${p}${h}`; };
  return { read, pick, md, plain, blocks, parse, toFile, toDocx, toXlsx, printPage, music, shrink, sealed, xlsx, docx };
})();
