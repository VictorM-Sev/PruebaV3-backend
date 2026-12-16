// FE-01: el inventario de llamadas del frontend (docs/fe-01-inventario.md)
// debe seguir alineado con packages/contracts/openapi.yaml.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

const contractYaml = read('../openapi.yaml');
const inventory = read('../../../docs/fe-01-inventario.md');

// Los parámetros de ruta se comparan sin nombre: /media/{id} == /media/{token}.
const normalize = (method, path) => `${method.toUpperCase()} ${path.replace(/\{[^}]+\}/g, '{}')}`;

function contractEndpoints() {
  const endpoints = new Set();
  let currentPath = null;
  for (const line of contractYaml.split(/\r?\n/)) {
    const pathMatch = line.match(/^ {2}(\/\S*):\s*$/);
    if (pathMatch) {
      currentPath = pathMatch[1];
      continue;
    }
    const methodMatch = line.match(/^ {4}(get|post|put|patch|delete):\s*$/);
    if (methodMatch && currentPath) endpoints.add(normalize(methodMatch[1], currentPath));
    if (/^\S/.test(line)) currentPath = null;
  }
  return endpoints;
}

// Filas de tabla del inventario con su estado y las llamadas que nombran.
function inventoryRows() {
  return inventory
    .split(/\r?\n/)
    .filter((line) => line.startsWith('|'))
    .map((line) => {
      const calls = [];
      for (const [, methods, path] of line.matchAll(/`((?:GET|POST|PUT|PATCH|DELETE)(?:\/(?:GET|POST|PUT|PATCH|DELETE))*) (\/[^\s`]*)`/g)) {
        for (const method of methods.split('/')) calls.push(normalize(method, path));
      }
      const status = /\|\s*OK\s*\|/.test(line) ? 'OK' : line.includes('**FALTA**') ? 'FALTA' : null;
      return { line, calls, status };
    })
    .filter((row) => row.calls.length > 0);
}

const contract = contractEndpoints();
const rows = inventoryRows();

test('el contrato se puede leer', () => {
  assert.ok(contract.size >= 8, `se esperaban al menos 8 endpoints y hay ${contract.size}`);
});

test('cada llamada marcada OK existe en el contrato', () => {
  const ok = rows.filter((row) => row.status === 'OK').flatMap((row) => row.calls);
  assert.ok(ok.length > 0, 'el inventario no tiene llamadas OK');
  for (const call of ok) assert.ok(contract.has(call), `${call} está marcada OK pero no existe en openapi.yaml`);
});

test('cada llamada marcada FALTA sigue sin existir en el contrato', () => {
  const missing = rows.filter((row) => row.status === 'FALTA').flatMap((row) => row.calls);
  // Puede no haber ninguna: significa que el contrato ya cubre todo el frontend.
  for (const call of missing) {
    assert.ok(!contract.has(call), `${call} ya existe en openapi.yaml: actualiza docs/fe-01-inventario.md`);
  }
});

test('cada endpoint del contrato aparece en el inventario', () => {
  const mentioned = new Set(rows.flatMap((row) => row.calls));
  for (const endpoint of contract) {
    assert.ok(mentioned.has(endpoint), `${endpoint} no aparece en docs/fe-01-inventario.md`);
  }
});
