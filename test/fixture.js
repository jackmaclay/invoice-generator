'use strict';
const fs = require('fs');
const JSZip = require('jszip');

// A stand-in for the real Word template: same structure, made-up name and bank details.
const run = (text, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const para = (text, props = '', ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${text === '' ? '' : run(text, props)}</w:p>`;
const cell = (text, w, shade = '') => `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="${w}"/>${shade}</w:tcPr>${para(text)}</w:tc>`;
const bold = '<w:b/><w:bCs/>';
const table = (grid, rows, borders = true) => `<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="9000"/>${borders
  ? '<w:tblBorders><w:top w:val="single" w:color="auto" w:sz="4"/><w:left w:val="single" w:color="auto" w:sz="4"/><w:bottom w:val="single" w:color="auto" w:sz="4"/><w:right w:val="single" w:color="auto" w:sz="4"/><w:insideH w:val="single" w:color="auto" w:sz="4"/><w:insideV w:val="single" w:color="auto" w:sz="4"/></w:tblBorders>' : ''}</w:tblPr>`
  + `<w:tblGrid>${grid.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>`;
const tr = (cells) => `<w:tr>${cells}</w:tr>`;
const label = (text) => `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="5500"/></w:tcPr>${para(text, bold)}</w:tc>`;
const value = (text) => `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="3500"/></w:tcPr>${para(text)}</w:tc>`;
const kv = (k, v) => tr(label(k) + value(v));

function documentXml(name = 'Test Person') {
  const shade = '<w:shd w:fill="EEEEEE" w:val="clear"/>';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + para('INVOICE', `${bold}<w:sz w:val="40"/><w:szCs w:val="40"/>`)
    + para(name, '<w:color w:val="555555"/><w:sz w:val="22"/><w:szCs w:val="22"/>', '<w:spacing w:after="300"/>')
    + table([5500, 3500], kv('Invoice number:', '[Invoice number]') + kv('Invoice date:', '[Date]') + kv('Bill to:', '[Client contact, Client company]') + kv('Project:', '[Project name]'), false)
    + para('') + para('Work performed', bold)
    + table([1030, 5830, 650, 670, 820], tr(['Date', 'Description', 'Hours', 'Rate', 'Amount'].map((t, i) => cell(t, [1030, 5830, 650, 670, 820][i], shade)).join(''))
      + tr(['[DD/MM/YYYY]', '[Description of work]', '[0.0]', '[£0.00]', '[£0.00]'].map((t, i) => cell(t, [1030, 5830, 650, 670, 820][i])).join('')))
    + para('')
    + table([5500, 3500], kv('Total hours', '[0.0]') + kv('Total due', '[£0.00]'), false)
    + para('') + para('Payment details', bold)
    + table([5500, 3500], kv('Account name:', 'Test Account') + kv('Account number:', '12345678') + kv('Sort code:', '11-22-33'), false)
    + para('') + para('Thanks,') + para('Test')
    + '<w:sectPr><w:pgSz w:w="11906" w:h="16838" w:orient="portrait"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';
}

async function buildTemplate(file) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', documentXml());
  fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  return file;
}

module.exports = { buildTemplate };
