import defaultRoles from '../../prisma/default-roles.json';
import { PERMISSIONS, effectivePermissions, grantedBy } from './permissions';

describe('permissions.ts', () => {
  it('una vista incluye la lectura de su pantalla', () => {
    expect(grantedBy('reports.read')).toEqual(['reports.read', 'view.reports']);
    expect(effectivePermissions(['view.reports'])).toEqual(['view.reports', 'reports.read']);
  });

  it('ninguna vista da permisos de acción', () => {
    for (const permission of PERMISSIONS.filter((name) => !name.endsWith('.read'))) {
      expect(grantedBy(permission)).toEqual([permission]);
    }
  });

  it.each(defaultRoles)('$code no gana permisos por sus vistas', ({ permissions }) => {
    expect([...effectivePermissions(permissions)].sort()).toEqual([...permissions].sort());
  });
});
