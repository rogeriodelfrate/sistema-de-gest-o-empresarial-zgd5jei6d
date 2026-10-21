import fs from 'node:fs'

const buf = fs.readFileSync('src/assets/contratocon-001-f825a.pdf')
const text = buf.toString('latin1')

// Search for 'xref'
const xrefIdx = text.lastIndexOf('xref\n')
console.log('xrefIdx:', xrefIdx)

// Find startxref
const startxrefIdx = text.lastIndexOf('startxref\n')
console.log('startxref line:', text.slice(startxrefIdx, startxrefIdx + 40))

// Print the xref table
console.log('xref table content:\n', text.slice(xrefIdx, startxrefIdx))
