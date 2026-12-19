/**
 * ton-contract-executor 0.5.2 loads vm-exec.wasm through fetch() when
 * WebAssembly.instantiateStreaming exists. Node 18+ defines fetch, but fetch()
 * rejects filesystem paths, and the rejected promise never falls back to fs.
 * Skip streaming for local paths so the executor reads the wasm file from disk.
 */
const fs = require('fs');
const path = require('path');

const target = path.join(__dirname, '..', 'node_modules', 'ton-contract-executor', 'dist', 'vm-exec', 'vm-exec.js');

if (!fs.existsSync(target)) {
    process.exit(0);
}

const original = '&&!isFileURI(wasmBinaryFile)&&typeof fetch=="function"';
const patched = '&&!isFileURI(wasmBinaryFile)&&wasmBinaryFile.indexOf("://")!==-1&&typeof fetch=="function"';

let source = fs.readFileSync(target, 'utf8');

if (source.includes(patched)) {
    process.exit(0);
}

if (!source.includes(original)) {
    console.warn('patch-ton-contract-executor: expected wasm loader pattern was not found');
    process.exit(0);
}

source = source.replace(original, patched);
fs.writeFileSync(target, source);
